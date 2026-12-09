import type { ExtractedPage } from "./pdfProcessor.js";

const TOKENS_PER_BYTE = 1 / 3;
const MAX_SOURCE_TOKENS = 5_000;

export function pdfChunkTokenBudget(): number {
  const context = Number(process.env.OPENWORKER_CONTEXT_TOKENS ?? 8192);
  const contextTokens =
    Number.isSafeInteger(context) && context >= 4096 ? context : 8192;
  return Math.max(
    512,
    Math.min(
      MAX_SOURCE_TOKENS,
      Math.floor(contextTokens * 0.45),
      contextTokens - 3_500,
    ),
  );
}

export function estimateTokens(text: string): number {
  return Math.ceil(Buffer.byteLength(text, "utf8") * TOKENS_PER_BYTE);
}

export function chunkPages(
  pages: ExtractedPage[],
  maxTokens: number,
): string[] {
  const chunks: string[] = [];
  let current = "";
  const maxBytes = Math.max(256, Math.floor(maxTokens / TOKENS_PER_BYTE));

  for (const page of pages) {
    if (!page.text) continue;
    for (const pageText of splitAtWords(page.text, maxBytes - 80)) {
      const block = `Page ${page.pageNumber}:\n${pageText}`;
      const separator = current ? "\n\n" : "";
      if (
        current &&
        estimateTokens(`${current}${separator}${block}`) > maxTokens
      ) {
        chunks.push(current);
        current = "";
      }
      current = current ? `${current}\n\n${block}` : block;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function chunkSummaries(
  summaries: string[],
  maxTokens: number,
): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const [index, summary] of summaries.entries()) {
    const parts = splitAtWords(
      summary,
      Math.max(256, Math.floor(maxTokens / TOKENS_PER_BYTE) - 80),
    );
    for (const [partIndex, part] of parts.entries()) {
      const label =
        parts.length > 1
          ? `Summary ${index + 1}, part ${partIndex + 1}:\n`
          : `Summary ${index + 1}:\n`;
      const block = `${label}${part}`;
      const combined = current ? `${current}\n\n${block}` : block;
      if (current && estimateTokens(combined) > maxTokens) {
        chunks.push(current);
        current = block;
      } else {
        current = combined;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function splitAtWords(text: string, maxBytes: number): string[] {
  const words = text.match(/\S+\s*/gu) ?? [];
  const parts: string[] = [];
  let current = "";

  for (const word of words) {
    if (Buffer.byteLength(word, "utf8") > maxBytes) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      let fragment = "";
      for (const character of word) {
        if (Buffer.byteLength(fragment + character, "utf8") > maxBytes) {
          parts.push(fragment.trim());
          fragment = "";
        }
        fragment += character;
      }
      current = fragment;
      continue;
    }

    if (current && Buffer.byteLength(current + word, "utf8") > maxBytes) {
      parts.push(current.trim());
      current = "";
    }
    current += word;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
