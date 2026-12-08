import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { OpenWorkerAdapter } from "./openworker/openworkerAdapter.js";
import type { TaskInput } from "./lib/types.js";

const app = express();
const adapter = new OpenWorkerAdapter();
const port = Number(process.env.PORT ?? 4352);

app.use(express.json({ limit: "64kb" }));

app.get("/api/health", (_request, response) => {
  response.json(adapter.readiness);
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

if (process.env.NODE_ENV === "production") {
  const staticDirectory = resolve("dist");
  app.use(express.static(staticDirectory));
  app.get("*", (_request, response) => {
    response.sendFile(resolve(staticDirectory, "index.html"));
  });
}

await adapter.initialize();

const server = app.listen(port, "127.0.0.1", () => {
  console.log(`OpenWorker Task Demo listening at http://127.0.0.1:${port}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await adapter.shutdown();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());

function isTaskInput(value: unknown): value is TaskInput {
  if (typeof value !== "object" || value === null) return false;
  return (
    "instruction" in value &&
    typeof value.instruction === "string" &&
    "sourceText" in value &&
    typeof value.sourceText === "string"
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected server error occurred.";
}
