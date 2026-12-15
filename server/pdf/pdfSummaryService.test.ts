import assert from "node:assert/strict";
import { test } from "node:test";
import PDFDocument from "pdfkit";
import {
  PdfSummaryService,
  type PdfPromptRunner,
  type PdfSummaryRunner,
} from "./pdfSummaryService.js";
import { extractPdf } from "./pdfProcessor.js";
import type { PdfWorkflowTools } from "../lib/types.js";

test("summarises multi-chunk PDFs and produces a downloadable report", async () => {
  const prompts: string[] = [];
  let searchedPages: number[] = [];
  const runner = fakeRunner(
    async (prompt) => {
      prompts.push(prompt);
      if (prompt.startsWith("Summarise this excerpt")) {
        return "Supported findings include the documented facts and original source pages.";
      }
      if (prompt.startsWith("Synthesize these notes")) {
        return "Consolidated facts preserve the source page references.";
      }
      if (prompt.startsWith("Create a concise, synthesized report")) {
        return "## Summary\nA test document.\n\n## Key points\nSupported summary.";
      }
      throw new Error("Unexpected model prompt.");
    },
    (tools) => {
      searchedPages = tools
        .searchDocument("First page important record 599", 5)
        .matches.map((match) => match.pageNumber);
    },
  );
  const service = new PdfSummaryService(runner);
  const previous = process.env.OPENWORKER_CONTEXT_TOKENS;
  process.env.OPENWORKER_CONTEXT_TOKENS = "4096";
  try {
    const upload = await service.validateUpload(
      await createLargeTextPdf(),
      "sample-report.pdf",
    );
    const { runId } = service.startSummary(upload.uploadId);
    const events: string[] = [];
    service.subscribe(runId, (update) => {
      if (update.kind === "progress") events.push(update.stage);
    });

    await waitForJob(service, runId);
    const summary = service.getSummary(runId);
    assert.equal(summary.filename, "sample-report.pdf");
    assert.match(summary.report, /## Summary/u);
    assert.equal(searchedPages[0], 1);
    const chunkPrompts = prompts.filter((prompt) =>
      prompt.startsWith("Summarise this excerpt"),
    );
    assert.match(chunkPrompts[0] ?? "", /in your own words/iu);
    assert.match(chunkPrompts[0] ?? "", /preserving every material fact/iu);
    const reportPrompt = prompts.find((prompt) =>
      prompt.startsWith("Create a concise, synthesized report"),
    );
    assert.ok(reportPrompt);
    assert.match(reportPrompt, /paraphrase the source/iu);
    assert.match(reportPrompt, /distinct material points/iu);
    assert.match(reportPrompt, /document-specific headings/iu);
    assert.ok(
      chunkPrompts.length > 1,
      `Expected multiple input chunks, received ${chunkPrompts.length} (${chunkPrompts.map((prompt) => prompt.length).join(", ")} characters).`,
    );
    assert.ok(
      prompts.some((prompt) => prompt.startsWith("Synthesize these notes")),
    );
    assert.ok(events.includes("Generating final report"));
    const reportPdf = await service.downloadReport(runId);
    assert.equal(reportPdf.subarray(0, 5).toString("ascii"), "%PDF-");
    const extractedReport = await extractPdf(reportPdf);
    assert.match(extractedReport.pages[0].text, /PDF Summary Report/u);
  } finally {
    if (previous === undefined) delete process.env.OPENWORKER_CONTEXT_TOKENS;
    else process.env.OPENWORKER_CONTEXT_TOKENS = previous;
  }
});

test("completes summary jobs for 5, 50, and 70 page documents", async () => {
  for (const pageCount of [5, 50, 70]) {
    const service = new PdfSummaryService(
      fakeRunner(async (prompt) => {
        if (prompt.startsWith("Create a concise, synthesized report")) {
          return "## Summary\nValidated test report.";
        }
        return "Supported content appears on the original pages.";
      }),
    );
    const upload = await service.validateUpload(
      await createPagedPdf(pageCount),
      `pages-${pageCount}.pdf`,
    );
    const { runId } = service.startSummary(upload.uploadId);
    await waitForJob(service, runId);

    assert.equal(service.getStatus(runId).status, "completed");
    assert.equal(service.getSummary(runId).pageCount, pageCount);
  }
});

test("searches a validated upload and rejects it after it is removed", async () => {
  const service = new PdfSummaryService(
    fakeRunner(async () => "This prompt is not used by document search."),
  );
  const upload = await service.validateUpload(
    await createPagedPdf(5),
    "searchable.pdf",
  );

  const search = service.searchUpload(upload.uploadId, "Page 3");
  assert.equal(search.matches[0].pageNumber, 3);
  assert.deepEqual(search.matches[0].matchedTerms, ["page", "3"]);

  service.removeUpload(upload.uploadId);
  assert.throws(
    () => service.searchUpload(upload.uploadId, "summary"),
    /validated PDF is no longer available/u,
  );
});

test("provides PDF search through the agent workflow while the upload is active", async () => {
  const runner: PdfSummaryRunner = {
    async runWorkflow<T>(
      work: (prompt: PdfPromptRunner) => Promise<T>,
      tools: PdfWorkflowTools,
    ): Promise<T> {
      return work(async () => {
        const result = tools.searchDocument("Page 3", 5);
        return JSON.stringify(result);
      });
    },
  };
  const service = new PdfSummaryService(runner);
  const upload = await service.validateUpload(
    await createPagedPdf(5),
    "agent-search.pdf",
  );

  const result = await service.searchPdfWithAgent(
    upload.uploadId,
    "Page 3",
  );
  assert.match(result.answer, /pageNumber/u);

  service.removeUpload(upload.uploadId);
  await assert.rejects(
    () => service.searchPdfWithAgent(upload.uploadId, "Page 3"),
    /validated PDF is no longer available/u,
  );
});

test("turns model-provider failures into actionable errors", async () => {
  const service = new PdfSummaryService(
    fakeRunner(async () => {
      throw new Error("429 rate limit");
    }),
  );
  const upload = await service.validateUpload(await createPdf(), "failure.pdf");
  const { runId } = service.startSummary(upload.uploadId);

  await waitForJob(service, runId);
  assert.deepEqual(service.getStatus(runId).status, "failed");
  assert.equal(
    service.getStatus(runId).error,
    "The model provider rate limit was reached. Please try again shortly.",
  );
});

test("explains model and provider failures", async () => {
  const cases = [
    {
      cause: "model auto not found",
      expected: /AZURE_FOUNDRY_MODEL is supported/u,
    },
    {
      cause: "connect ECONNREFUSED 127.0.0.1:20128",
      expected: /AZURE_FOUNDRY_BASE_URL is reachable/u,
    },
    {
      cause: "The model provider safety filter blocked this PDF request.",
      expected: /safety filter blocked this PDF request/u,
    },
  ];

  for (const { cause, expected } of cases) {
    const service = new PdfSummaryService(
      fakeRunner(async () => {
        throw new Error(cause);
      }),
    );
    const upload = await service.validateUpload(
      await createPdf(),
      "failure.pdf",
    );
    const { runId } = service.startSummary(upload.uploadId);

    await waitForJob(service, runId);
    assert.match(service.getStatus(runId).error ?? "", expected);
  }
});

function fakeRunner(
  runPrompt: PdfPromptRunner,
  inspectTools?: (tools: PdfWorkflowTools) => void,
): PdfSummaryRunner {
  return {
    runWorkflow<T>(
      work: (prompt: PdfPromptRunner) => Promise<T>,
      tools: PdfWorkflowTools,
    ): Promise<T> {
      inspectTools?.(tools);
      return work(runPrompt);
    },
  };
}

async function waitForJob(
  service: PdfSummaryService,
  runId: string,
): Promise<void> {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const status = service.getStatus(runId).status;
    if (status !== "running") return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  assert.fail("PDF summary did not finish in time.");
}

async function createPdf(): Promise<Buffer> {
  return createDocument((document) => {
    document.fontSize(10).text("Test document content.", 55, 60, {
      lineBreak: false,
    });
  });
}

async function createPagedPdf(pageCount: number): Promise<Buffer> {
  return createDocument((document) => {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      if (pageNumber > 1) document.addPage();
      document.fontSize(10).text(`Page ${pageNumber} summary source.`, 55, 60, {
        lineBreak: false,
      });
    }
  });
}

async function createLargeTextPdf(): Promise<Buffer> {
  return createDocument((document) => {
    writeLongTextPage(document, "First page");
    document.addPage();
    writeLongTextPage(document, "Second page");
  });
}

function writeLongTextPage(
  document: InstanceType<typeof PDFDocument>,
  prefix: string,
): void {
  for (let index = 0; index < 600; index += 1) {
    document
      .fontSize(10)
      .text(`${prefix} important record ${index}. `, 55, 60, {
        lineBreak: false,
      });
  }
}

async function createDocument(
  writeContent: (document: InstanceType<typeof PDFDocument>) => void,
): Promise<Buffer> {
  const document = new PDFDocument();
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.once("error", reject);
    document.once("end", () => resolve(Buffer.concat(chunks)));
    writeContent(document);
    document.end();
  });
}
