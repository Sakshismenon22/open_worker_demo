import assert from "node:assert/strict";
import { test } from "node:test";
import PDFDocument from "pdfkit";
import {
  PdfSummaryService,
  type PdfPromptRunner,
  type PdfSummaryRunner,
} from "./pdfSummaryService.js";
import { extractPdf } from "./pdfProcessor.js";

test("summarises multi-chunk PDFs and produces a downloadable report", async () => {
  const prompts: string[] = [];
  const runner = fakeRunner(async (prompt) => {
    prompts.push(prompt);
    if (prompt.startsWith("Summarise this excerpt")) {
      return "Supported findings include the documented facts and original source pages.";
    }
    if (prompt.startsWith("Consolidate these summaries")) {
      return "Consolidated facts preserve the source page references.";
    }
    if (prompt.startsWith("Create a structured summary report")) {
      return "## A. Document Overview\nA test document.\n\n## B. Executive Summary\nSupported summary.";
    }
    throw new Error("Unexpected model prompt.");
  });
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
    assert.match(summary.report, /A\. Document Overview/u);
    const chunkPrompts = prompts.filter((prompt) =>
      prompt.startsWith("Summarise this excerpt"),
    );
    assert.ok(
      chunkPrompts.length > 1,
      `Expected multiple input chunks, received ${chunkPrompts.length} (${chunkPrompts.map((prompt) => prompt.length).join(", ")} characters).`,
    );
    assert.ok(
      prompts.some((prompt) =>
        prompt.startsWith("Consolidate these summaries"),
      ),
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
        if (prompt.startsWith("Create a structured summary report")) {
          return "## A. Document Overview\nValidated test report.";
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

function fakeRunner(runPrompt: PdfPromptRunner): PdfSummaryRunner {
  return {
    runWorkflow<T>(work: (prompt: PdfPromptRunner) => Promise<T>): Promise<T> {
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
