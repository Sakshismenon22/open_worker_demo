import "dotenv/config";
import express from "express";
import multer from "multer";
import { once } from "node:events";
import { resolve } from "node:path";
import { OpenWorkerAdapter } from "./openworker/openworkerAdapter.js";
import { MAX_PDF_PAGES, maxPdfUploadBytes } from "./pdf/pdfProcessor.js";
import {
  MAX_PDF_INSTRUCTION_BYTES,
  PdfSummaryService,
} from "./pdf/pdfSummaryService.js";
import type { TaskInput } from "./lib/types.js";

const app = express();
const adapter = new OpenWorkerAdapter();
const pdfSummaries = new PdfSummaryService(adapter);
const port = Number(process.env.PORT ?? 4352);
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxPdfUploadBytes(),
    files: 1,
    fields: 0,
    parts: 1,
  },
});

app.use(express.json({ limit: "64kb" }));

app.get("/api/health", (_request, response) => {
  response.json({
    ...adapter.readiness,
    pdf: {
      maxPages: MAX_PDF_PAGES,
      maxUploadBytes: maxPdfUploadBytes(),
    },
  });
});

app.post("/api/tasks", async (request, response) => {
  try {
    const body: unknown = request.body;
    if (!isTaskInput(body)) {
      response
        .status(400)
        .json({ error: "Provide a task instruction and source text." });
      return;
    }
    const task = await adapter.startTask(body);
    response.status(201).json(task);
  } catch (error) {
    response.status(409).json({ error: messageOf(error) });
  }
});

app.get("/api/tasks/:runId/events", (request, response) => {
  response.setHeader("Content-Type", "text/event-stream");
  response.setHeader("Cache-Control", "no-cache, no-transform");
  response.setHeader("Connection", "keep-alive");
  response.flushHeaders();

  let unsubscribe: (() => void) | undefined;
  try {
    unsubscribe = adapter.subscribe(request.params.runId, (update) => {
      response.write(`event: update\ndata: ${JSON.stringify(update)}\n\n`);
      if (update.kind === "result") response.end();
    });
  } catch (error) {
    response.write(
      `event: update\ndata: ${JSON.stringify({ kind: "error", error: messageOf(error) })}\n\n`,
    );
    response.end();
  }

  response.on("close", () => unsubscribe?.());
});

app.delete("/api/tasks/:runId", async (request, response) => {
  try {
    if (request.query.cancel === "true") {
      await adapter.cancelTask(request.params.runId);
      response.status(202).json({ accepted: true });
      return;
    }
    adapter.forgetTask(request.params.runId);
    response.status(204).end();
  } catch (error) {
    response.status(409).json({ error: messageOf(error) });
  }
});

app.post("/api/pdf/uploads", receivePdf, async (request, response) => {
  if (!request.file) {
    response.status(400).json({ error: "Select a PDF file to upload." });
    return;
  }
  try {
    const upload = await pdfSummaries.validateUpload(
      request.file.buffer,
      request.file.originalname,
    );
    response.status(201).json(upload);
  } catch (error) {
    const message = messageOf(error);
    response.status(pdfValidationStatus(message)).json({ error: message });
  }
});

app.delete("/api/pdf/uploads/:uploadId", (request, response) => {
  pdfSummaries.removeUpload(request.params.uploadId);
  response.status(204).end();
});

app.post("/api/pdf/uploads/:uploadId/search", (request, response) => {
  const body: unknown = request.body;
  if (!isDocumentSearchInput(body)) {
    response.status(400).json({ error: "Provide a document search query." });
    return;
  }

  try {
    response.json(
      pdfSummaries.searchUpload(request.params.uploadId, body.query),
    );
  } catch (error) {
    const message = messageOf(error);
    const status = message.includes("validated PDF is no longer available")
      ? 404
      : 400;
    response.status(status).json({ error: message });
  }
});

app.post("/api/pdf/uploads/:uploadId/summary", (request, response) => {
  const instruction = getPdfSummaryInstruction(request.body);
  if (instruction === undefined) {
    response.status(400).json({
      error: "The optional PDF request must be a string.",
    });
    return;
  }
  if (
    Buffer.byteLength(instruction.trim(), "utf8") > MAX_PDF_INSTRUCTION_BYTES
  ) {
    response.status(400).json({
      error: `The additional PDF request must be no more than ${MAX_PDF_INSTRUCTION_BYTES} UTF-8 bytes.`,
    });
    return;
  }

  try {
    response
      .status(202)
      .json(pdfSummaries.startSummary(request.params.uploadId, instruction));
  } catch (error) {
    response.status(409).json({ error: messageOf(error) });
  }
});

app.get("/api/pdf/summaries/:runId/status", (request, response) => {
  try {
    response.json(pdfSummaries.getStatus(request.params.runId));
  } catch (error) {
    response.status(404).json({ error: messageOf(error) });
  }
});

app.get("/api/pdf/summaries/:runId/events", (request, response) => {
  response.setHeader("Content-Type", "text/event-stream");
  response.setHeader("Cache-Control", "no-cache, no-transform");
  response.setHeader("Connection", "keep-alive");
  response.flushHeaders();
  let unsubscribe: (() => void) | undefined;
  response.on("close", () => unsubscribe?.());
  try {
    unsubscribe = pdfSummaries.subscribe(request.params.runId, (update) => {
      response.write(`event: update\ndata: ${JSON.stringify(update)}\n\n`);
      if (update.kind === "result") response.end();
    });
    if (response.writableEnded) unsubscribe();
  } catch (error) {
    response.write(
      `event: update\ndata: ${JSON.stringify({ kind: "error", error: messageOf(error) })}\n\n`,
    );
    response.end();
  }
});

app.get("/api/pdf/summaries/:runId", (request, response) => {
  try {
    response.json(pdfSummaries.getSummary(request.params.runId));
  } catch (error) {
    response.status(409).json({ error: messageOf(error) });
  }
});

app.get("/api/pdf/summaries/:runId/download", async (request, response) => {
  try {
    const summary = pdfSummaries.getSummary(request.params.runId);
    const pdf = await pdfSummaries.downloadReport(request.params.runId);
    response
      .type("application/pdf")
      .attachment(`${downloadBaseName(summary.filename)}-summary.pdf`)
      .send(pdf);
  } catch (error) {
    response.status(409).json({ error: messageOf(error) });
  }
});

app.delete("/api/pdf/summaries/:runId", (request, response) => {
  try {
    pdfSummaries.cancel(request.params.runId);
    response.status(202).json({ accepted: true });
  } catch (error) {
    response.status(409).json({ error: messageOf(error) });
  }
});

function receivePdf(
  request: express.Request,
  response: express.Response,
  next: express.NextFunction,
): void {
  pdfUpload.single("file")(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        response.status(413).json({
          error: `The PDF exceeds the ${formatUploadLimit()} upload limit.`,
        });
        return;
      }
      response.status(400).json({ error: "The PDF upload could not be read." });
      return;
    }
    next(error);
  });
}

function pdfValidationStatus(message: string): number {
  if (/upload limit/iu.test(message)) return 413;
  if (/maximum is 70|too many validated documents/iu.test(message)) return 422;
  return 400;
}

function formatUploadLimit(): string {
  const megabytes = maxPdfUploadBytes() / (1024 * 1024);
  return `${Number(megabytes.toFixed(2))} MB`;
}

function downloadBaseName(filename: string): string {
  return (
    filename
      .replace(/\.pdf$/iu, "")
      .replace(/[^a-zA-Z0-9._-]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 100) || "document"
  );
}

if (process.env.NODE_ENV === "production") {
  const staticDirectory = resolve("dist");
  app.use(express.static(staticDirectory));
  app.get("*", (_request, response) => {
    response.sendFile(resolve(staticDirectory, "index.html"));
  });
}

const server = app.listen(port, "127.0.0.1");
let listening = false;
try {
  await once(server, "listening");
  listening = true;
} catch (error) {
  if (
    error instanceof Error &&
    "code" in error &&
    error.code === "EADDRINUSE"
  ) {
    console.error(
      `OpenWorker server could not start: port ${port} is already in use. Stop the other server or set PORT to a free port.`,
    );
    process.exitCode = 1;
  } else {
    throw error;
  }
}

if (listening) {
  console.log(`OpenWorker Task Demo listening at http://127.0.0.1:${port}`);
  await adapter.initialize();
}

async function shutdown(): Promise<void> {
  server.close();
  await adapter.shutdown();
}

if (listening) {
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

function isTaskInput(value: unknown): value is TaskInput {
  if (typeof value !== "object" || value === null) return false;
  return (
    "instruction" in value &&
    typeof value.instruction === "string" &&
    "sourceText" in value &&
    typeof value.sourceText === "string"
  );
}

function isDocumentSearchInput(value: unknown): value is { query: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "query" in value &&
    typeof value.query === "string"
  );
}

function getPdfSummaryInstruction(value: unknown): string | undefined {
  if (value === undefined) return "";
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  if (!("instruction" in value)) return "";
  return typeof value.instruction === "string" ? value.instruction : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected server error occurred.";
}
