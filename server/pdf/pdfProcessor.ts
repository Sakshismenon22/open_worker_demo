import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export type ExtractedPage = {
  pageNumber: number;
  text: string;
};

export type ExtractedPdf = {
  pageCount: number;
  pages: ExtractedPage[];
  pagesWithoutText: number[];
  title?: string;
};

export const MAX_PDF_PAGES = 70;
const DEFAULT_MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_CONFIGURED_UPLOAD_BYTES = 100 * 1024 * 1024;

export function maxPdfUploadBytes(): number {
  const configured = Number(process.env.PDF_MAX_UPLOAD_BYTES);
  if (!Number.isSafeInteger(configured) || configured < 1) {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  return Math.min(configured, MAX_CONFIGURED_UPLOAD_BYTES);
}

export async function extractPdf(buffer: Buffer): Promise<ExtractedPdf> {
  if (buffer.length === 0) {
    throw new Error("The uploaded PDF is empty.");
  }
  if (buffer.length > maxPdfUploadBytes()) {
    throw new Error(
      `The PDF exceeds the ${formatBytes(maxPdfUploadBytes())} upload limit.`,
    );
  }
  if (!buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
    throw new Error("The uploaded file is not a valid PDF.");
  }

  let loadingTask: ReturnType<typeof getDocument> | undefined;
  let document: Awaited<ReturnType<typeof getDocument>["promise"]> | undefined;
  try {
    loadingTask = getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      verbosity: 0,
    });
    document = await loadingTask.promise;

    if (document.numPages === 0) {
      throw new Error("The PDF contains no pages.");
    }
    if (document.numPages > MAX_PDF_PAGES) {
      throw new Error(
        `This PDF has ${document.numPages} pages. The maximum is ${MAX_PDF_PAGES}.`,
      );
    }

    const pages: ExtractedPage[] = [];
    const pagesWithoutText: number[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .flatMap((item) => {
          if (!("str" in item) || typeof item.str !== "string") return [];
          return [`${item.str}${item.hasEOL ? "\n" : " "}`];
        })
        .join("")
        .split(/\r?\n/u)
        .map((line) => line.replace(/\s+/gu, " ").trim())
        .filter(Boolean)
        .join("\n");
      pages.push({ pageNumber, text });
      if (!text) pagesWithoutText.push(pageNumber);
      page.cleanup();
    }

    if (pagesWithoutText.length === pages.length) {
      throw new Error(
        "No extractable text was found. This PDF may be scanned or image-based; OCR support is not available yet.",
      );
    }
    const metadata = await document.getMetadata();
    const titleValue = Object.entries(metadata.info).find(
      ([key]) => key === "Title",
    )?.[1];
    const title =
      typeof titleValue === "string"
        ? titleValue
            .replace(/\p{Cc}/gu, "")
            .trim()
            .slice(0, 200)
        : "";
    return {
      pageCount: document.numPages,
      pages,
      pagesWithoutText,
      ...(title ? { title } : {}),
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("This PDF has ")) {
      throw error;
    }
    if (
      error instanceof Error &&
      error.message.startsWith("The PDF contains")
    ) {
      throw error;
    }
    if (
      error instanceof Error &&
      error.message.startsWith("No extractable text")
    ) {
      throw error;
    }
    if (isPasswordError(error)) {
      throw new Error(
        "This PDF is password-protected and cannot be processed without its password.",
      );
    }
    if (error instanceof Error && error.message.startsWith("The PDF")) {
      throw error;
    }
    throw new Error(
      "The PDF is corrupted, unreadable, or uses an unsupported structure.",
    );
  } finally {
    await (document?.destroy() ?? loadingTask?.destroy());
  }
}

export function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 1024 * 1024 ? 1 : 2)} MB`;
}

function isPasswordError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "PasswordException" ||
    /password|encrypted pdf/iu.test(error.message)
  );
}
