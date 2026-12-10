import type {
  DocumentSearchMatch,
  DocumentSearchResult,
} from "../lib/types.js";
import type { ExtractedPage } from "./pdfProcessor.js";

const MAX_QUERY_CHARACTERS = 200;
const MAX_RESULTS = 5;
const MAX_EXCERPT_CHARACTERS = 480;
const STOP_WORDS = new Set(
  "a an and are as at be by for from how in is it of on or that the to was were what when where which who with".split(
    " ",
  ),
);

export function searchDocumentPages(
  pages: ExtractedPage[],
  query: string,
  maxResults = MAX_RESULTS,
): DocumentSearchResult {
  const normalizedQuery = query
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/gu, " ");
  if (!normalizedQuery || query.length > MAX_QUERY_CHARACTERS) {
    throw new Error(
      `The document search query must be between 1 and ${MAX_QUERY_CHARACTERS} characters.`,
    );
  }
  if (
    !Number.isSafeInteger(maxResults) ||
    maxResults < 1 ||
    maxResults > MAX_RESULTS
  ) {
    throw new Error(
      `The document search result limit must be between 1 and ${MAX_RESULTS}.`,
    );
  }

  const allTerms = [...new Set(normalizedQuery.match(/[\p{L}\p{N}]+/gu) ?? [])];
  const significantTerms = allTerms.filter((term) => !STOP_WORDS.has(term));
  const terms = significantTerms.length > 0 ? significantTerms : allTerms;
  if (terms.length === 0) return { matches: [] };

  const termSet = new Set(terms);
  const candidates: Array<DocumentSearchMatch & { score: number }> = [];
  for (const page of pages) {
    const text = page.text.normalize("NFKC").replace(/\s+/gu, " ").trim();
    const matched = new Set<string>();
    let firstMatch = -1;
    for (const token of text.matchAll(/[\p{L}\p{N}]+/gu)) {
      const term = token[0].toLowerCase();
      if (!termSet.has(term)) continue;
      matched.add(term);
      if (firstMatch < 0) firstMatch = token.index ?? 0;
    }
    if (matched.size === 0) continue;

    candidates.push({
      pageNumber: page.pageNumber,
      excerpt: makeExcerpt(text, firstMatch),
      matchedTerms: terms.filter((term) => matched.has(term)),
      score:
        matched.size / terms.length +
        (text.toLowerCase().includes(normalizedQuery) ? 0.1 : 0),
    });
  }

  candidates.sort(
    (left, right) =>
      right.score - left.score || left.pageNumber - right.pageNumber,
  );
  return {
    matches: candidates.slice(0, maxResults).map((candidate) => ({
      pageNumber: candidate.pageNumber,
      excerpt: candidate.excerpt,
      matchedTerms: candidate.matchedTerms,
    })),
  };
}

function makeExcerpt(text: string, matchIndex: number): string {
  const desiredStart = Math.max(0, matchIndex - 160);
  const start = Math.min(
    desiredStart,
    Math.max(0, text.length - MAX_EXCERPT_CHARACTERS),
  );
  const end = Math.min(text.length, start + MAX_EXCERPT_CHARACTERS);
  return `${start > 0 ? "... " : ""}${text.slice(start, end).trim()}${end < text.length ? " ..." : ""}`;
}
