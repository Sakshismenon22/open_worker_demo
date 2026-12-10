import assert from "node:assert/strict";
import { test } from "node:test";
import { searchDocumentPages } from "./documentSearch.js";

test("ranks matching PDF pages and returns bounded excerpts with page numbers", () => {
  const pages = [
    {
      pageNumber: 1,
      text: "The contract includes an ordinary notice period and other terms.",
    },
    {
      pageNumber: 2,
      text: "Contract renewal includes a 60-day notice period and early cancellation terms.",
    },
    { pageNumber: 3, text: "The warranty lasts for one year." },
  ];

  const result = searchDocumentPages(pages, "contract renewal notice", 2);

  assert.deepEqual(
    result.matches.map((match) => match.pageNumber),
    [2, 1],
  );
  assert.match(result.matches[0].excerpt, /60-day notice period/u);
  assert.deepEqual(result.matches[0].matchedTerms, [
    "contract",
    "renewal",
    "notice",
  ]);
  assert.equal(result.matches.length, 2);
});

test("returns no matches and rejects invalid queries or result limits", () => {
  assert.deepEqual(
    searchDocumentPages(
      [{ pageNumber: 1, text: "Unrelated content." }],
      "renewal",
    ),
    { matches: [] },
  );
  assert.throws(() => searchDocumentPages([], "  "), /search query/u);
  assert.throws(
    () => searchDocumentPages([], "x".repeat(201)),
    /search query/u,
  );
  assert.throws(() => searchDocumentPages([], "renewal", 6), /result limit/u);
});

test("keeps long-page search results to a short excerpt", () => {
  const text = `${"Background information. ".repeat(60)}Renewal requires written notice. ${"Additional terms. ".repeat(60)}`;
  const result = searchDocumentPages([{ pageNumber: 8, text }], "renewal");

  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].pageNumber, 8);
  assert.match(result.matches[0].excerpt, /Renewal requires written notice/u);
  assert.ok(result.matches[0].excerpt.length <= 488);
});
