import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chunkPages,
  chunkSummaries,
  estimateTokens,
  pdfChunkTokenBudget,
} from "./chunking.js";

test("chunks text within the context budget and retains page references", () => {
  const pages = [1, 2, 3].map((pageNumber) => ({
    pageNumber,
    text: `${"repeated source words ".repeat(1_000)} unique-page-${pageNumber}`,
  }));
  const chunks = chunkPages(pages, 600);

  assert.ok(chunks.length > 3);
  assert.ok(chunks.every((chunk) => estimateTokens(chunk) <= 600));
  for (const pageNumber of [1, 2, 3]) {
    assert.ok(chunks.some((chunk) => chunk.includes(`Page ${pageNumber}:`)));
    assert.ok(
      chunks.some((chunk) => chunk.includes(`unique-page-${pageNumber}`)),
    );
  }
});

test("splits oversized model summaries before a consolidation request", () => {
  const summaries = [
    `Summary details ${"preserved finding ".repeat(1_000)}`,
    "A brief summary with original page references.",
  ];
  const chunks = chunkSummaries(summaries, 600);

  assert.ok(chunks.length > summaries.length);
  assert.ok(chunks.every((chunk) => estimateTokens(chunk) <= 600));
  assert.ok(chunks.some((chunk) => chunk.includes("original page references")));
});

test("derives a conservative token budget from the configured context size", () => {
  const previous = process.env.OPENWORKER_CONTEXT_TOKENS;
  process.env.OPENWORKER_CONTEXT_TOKENS = "4096";
  try {
    assert.equal(pdfChunkTokenBudget(), 596);
  } finally {
    if (previous === undefined) delete process.env.OPENWORKER_CONTEXT_TOKENS;
    else process.env.OPENWORKER_CONTEXT_TOKENS = previous;
  }
});
