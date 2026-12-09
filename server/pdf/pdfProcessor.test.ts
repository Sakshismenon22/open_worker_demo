import assert from "node:assert/strict";
import { test } from "node:test";
import PDFDocument from "pdfkit";
import { extractPdf } from "./pdfProcessor.js";

test("extracts text and original page numbers from 5, 50, and 70 page PDFs", async () => {
  for (const pageCount of [5, 50, 70]) {
    const extracted = await extractPdf(await createPdf(pageCount));
    assert.equal(extracted.pageCount, pageCount);
    assert.equal(extracted.pages.length, pageCount);
    assert.deepEqual(extracted.pagesWithoutText, []);
    assert.match(extracted.pages[0].text, /Page 1 content/u);
    assert.match(
      extracted.pages[pageCount - 1].text,
      new RegExp(`Page ${pageCount} content`, "u"),
    );
  }
});

test("rejects PDFs over 70 pages", async () => {
  await assert.rejects(
    extractPdf(await createPdf(71)),
    /has 71 pages\. The maximum is 70/u,
  );
});

test("rejects non-PDF, corrupted, and empty uploads", async () => {
  await assert.rejects(
    extractPdf(Buffer.from("not a PDF")),
    /not a valid PDF/u,
  );
  await assert.rejects(
    extractPdf(Buffer.from("%PDF-1.7\ncorrupt structure")),
    /corrupted, unreadable/u,
  );
  await assert.rejects(extractPdf(Buffer.alloc(0)), /PDF is empty/u);
});

test("rejects password-protected PDFs with a clear error", async () => {
  const encrypted = await createPdf(1, { userPassword: "test-password" });
  await assert.rejects(
    extractPdf(encrypted),
    /password-protected and cannot be processed/u,
  );
});

test("reports scanned documents and identifies blank pages", async () => {
  const scanned = await createPdf(3, { blank: true });
  await assert.rejects(
    extractPdf(scanned),
    /OCR support is not available yet/u,
  );

  const mixed = await extractPdf(
    await createPdf(3, { blankPages: new Set([2]) }),
  );
  assert.deepEqual(mixed.pagesWithoutText, [2]);
});

test("enforces the configured upload-size limit", async () => {
  const previous = process.env.PDF_MAX_UPLOAD_BYTES;
  process.env.PDF_MAX_UPLOAD_BYTES = "1";
  try {
    await assert.rejects(extractPdf(await createPdf(1)), /upload limit/u);
  } finally {
    if (previous === undefined) delete process.env.PDF_MAX_UPLOAD_BYTES;
    else process.env.PDF_MAX_UPLOAD_BYTES = previous;
  }
});

async function createPdf(
  pageCount: number,
  options: {
    blank?: boolean;
    blankPages?: Set<number>;
    userPassword?: string;
  } = {},
): Promise<Buffer> {
  const document = new PDFDocument({
    userPassword: options.userPassword,
  });
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.once("error", reject);
    document.once("end", () => resolve(Buffer.concat(chunks)));
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      if (pageNumber > 1) document.addPage();
      if (!options.blank && !options.blankPages?.has(pageNumber)) {
        document
          .fontSize(10)
          .text(`Page ${pageNumber} content for PDF extraction.`, 55, 60, {
            lineBreak: false,
          });
      }
    }
    document.end();
  });
}
