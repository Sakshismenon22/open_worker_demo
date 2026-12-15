import {
  AlertCircle,
  Check,
  Clipboard,
  Download,
  FileCheck2,
  FileText,
  FileUp,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { Readiness } from "../lib/openworker/types";
import { usePdfSummary } from "../hooks/usePdfSummary";
import { EventLog } from "./EventLog";
import { ExecutionStatus } from "./ExecutionStatus";

type Props = {
  readiness?: Readiness;
  onBusyChange: (busy: boolean) => void;
};

export function PdfSummaryWorkspace({ readiness, onBusyChange }: Props) {
  const pdf = usePdfSummary();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchAnswer, setSearchAnswer] = useState("");
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const busy =
    pdf.uploading ||
    pdf.status === "starting" ||
    pdf.status === "running";
  const maxBytes = readiness?.pdf?.maxUploadBytes;
  const maxPages = readiness?.pdf?.maxPages ?? 70;

  useEffect(
    () => onBusyChange(busy || Boolean(pdf.upload || pdf.summary)),
    [busy, onBusyChange, pdf.summary, pdf.upload],
  );

  async function selectFile(file?: File) {
    if (!file) return;
    setLocalError(undefined);
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setLocalError("Choose a PDF file. Other file formats are not supported.");
      return;
    }
    if (maxBytes && file.size > maxBytes) {
      setLocalError(
        `This file exceeds the ${formatBytes(maxBytes)} upload limit.`,
      );
      return;
    }
    await pdf.validateUpload(file);
  }

  async function copyReport() {
    if (!pdf.summary) return;
    try {
      await navigator.clipboard.writeText(pdf.summary.report);
      setCopyError(undefined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (cause) {
      setCopyError(
        cause instanceof Error
          ? cause.message
          : "The report could not be copied.",
      );
    }
  }

  async function searchPdf() {
    const query = searchQuery.trim();
    if (!query) {
      setSearchError("Enter a keyword or short phrase.");
      return;
    }
    setSearching(true);
    setSearchError("");
    setSearchAnswer("");
    try {
      setSearchAnswer(await pdf.searchPdf(query));
    } catch (cause) {
      setSearchError(
        cause instanceof Error
          ? cause.message
          : "The PDF search could not be completed.",
      );
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="dashboard-grid">
      <div className="left-column">
        <section className="panel pdf-upload-panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">
                <FileUp size={14} /> PDF DOCUMENT
              </div>
              <h2>Upload a document to summarise</h2>
            </div>
            <span className="step-number">01</span>
          </div>

          <div className="capability-note">
            <ShieldCheck size={17} />
            <p>
              PDFs are validated and extracted on this server. Files are not
              retained; only extracted text is held temporarily while the report
              is generated.
            </p>
          </div>

          <input
            ref={inputRef}
            className="visually-hidden"
            type="file"
            accept=".pdf,application/pdf"
            aria-label="Choose a PDF file"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              void selectFile(file);
              event.currentTarget.value = "";
            }}
          />

          {!pdf.upload ? (
            <div
              className={`pdf-dropzone ${dragging ? "is-dragging" : ""} ${busy ? "is-busy" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                if (!busy) void selectFile(event.dataTransfer.files[0]);
              }}
            >
              <div className="dropzone-icon">
                {pdf.uploading ? (
                  <LoaderCircle className="spin" size={23} />
                ) : (
                  <Upload size={23} />
                )}
              </div>
              <strong>
                {pdf.uploading
                  ? pdf.uploadPhase
                  : "Drag and drop your PDF here"}
              </strong>
              <span>
                {pdf.uploading
                  ? "Uploading and validating securely on the server"
                  : `PDF only · Up to ${maxPages} pages · ${maxBytes ? formatBytes(maxBytes) : "size limit configured by server"}`}
              </span>
              {!pdf.uploading && (
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                >
                  Browse files
                </button>
              )}
              {pdf.uploading && (
                <div className="upload-progress">
                  <progress max={100} value={pdf.uploadProgress} />
                  <span>{pdf.uploadProgress}% uploaded</span>
                </div>
              )}
            </div>
          ) : (
            <div className="validated-pdf">
              <div className="validated-icon">
                <FileCheck2 size={21} />
              </div>
              <div className="validated-details">
                <strong title={pdf.upload.filename}>
                  {pdf.upload.filename}
                </strong>
                <span>
                  {formatBytes(pdf.upload.size)} · {pdf.upload.pageCount}{" "}
                  {pdf.upload.pageCount === 1 ? "page" : "pages"} · Validated
                </span>
              </div>
              {!busy && (
                <div className="validated-actions">
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    title="Replace PDF"
                  >
                    <RefreshCw size={15} />
                    <span>Replace</span>
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => void pdf.removeUpload()}
                    title="Remove PDF"
                  >
                    <X size={15} />
                    <span>Remove</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {pdf.upload && (
            <div className="pdf-tool-panel">
              <div className="pdf-tool-heading">
                <span className="pdf-tool-icon">
                  <Search size={14} />
                </span>
                <div>
                  <strong>PDF tool: search_pdf_text</strong>
                  <span>The PDF agent can search this document internally.</span>
                </div>
              </div>
              <div className="pdf-tool-controls">
                <input
                  type="text"
                  value={searchQuery}
                  maxLength={200}
                  disabled={busy || searching || readiness?.ready !== true}
                  placeholder="Search for a keyword or phrase"
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void searchPdf();
                  }}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={
                    busy ||
                    searching ||
                    readiness?.ready !== true ||
                    !searchQuery.trim()
                  }
                  onClick={() => void searchPdf()}
                >
                  {searching ? (
                    <LoaderCircle className="spin" size={14} />
                  ) : (
                    <Search size={14} />
                  )}
                  {searching ? "Searching..." : "Search"}
                </button>
              </div>
              {searchError && (
                <p className="pdf-tool-error" role="alert">
                  {searchError}
                </p>
              )}
              {searchAnswer && (
                <div className="pdf-tool-answer" aria-live="polite">
                  <ReactMarkdown>{searchAnswer}</ReactMarkdown>
                </div>
              )}
            </div>
          )}

          {(localError || pdf.uploadError) && (
            <div className="pdf-error" role="alert">
              <AlertCircle size={15} />
              <span>{localError ?? pdf.uploadError}</span>
            </div>
          )}

          {pdf.upload && pdf.upload.pagesWithoutText.length > 0 && (
            <div className="pdf-warning">
              <AlertCircle size={15} />
              <span>
                No text could be extracted from page
                {pdf.upload.pagesWithoutText.length === 1 ? "" : "s"}{" "}
                {pdf.upload.pagesWithoutText.join(", ")}. Those pages may be
                image-based and will be identified as unavailable; OCR is not
                supported.
              </span>
            </div>
          )}

          {readiness?.ready !== true && (
            <p className="form-hint error-hint">
              {readiness?.error ??
                "Configure AZURE_FOUNDRY_API_KEY, AZURE_FOUNDRY_BASE_URL, and AZURE_FOUNDRY_MODEL on the server to summarise PDFs."}
            </p>
          )}
          {readiness?.ready === true && readiness.model && (
            <p className="form-hint">
              PDF summaries are generated with {readiness.model}.
            </p>
          )}

          <div className="form-actions">
            {pdf.status === "running" ? (
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void pdf.cancelSummary()}
                disabled={pdf.cancelRequested}
              >
                {pdf.cancelRequested ? "Cancelling..." : "Cancel summary"}
              </button>
            ) : (
              <button
                className="button button-primary"
                type="button"
                onClick={() => void pdf.startSummary()}
                disabled={
                  readiness?.ready !== true ||
                  !pdf.upload ||
                  pdf.status !== "idle" ||
                  pdf.uploading
                }
              >
                <Sparkles size={16} />
                {pdf.status === "starting" ? "Starting..." : "Summarise PDF"}
              </button>
            )}
            {pdf.status !== "idle" && !busy && (
              <button
                className="button button-quiet"
                type="button"
                onClick={() => void pdf.reset()}
              >
                <RefreshCw size={14} />
                Summarise another document
              </button>
            )}
          </div>
          {pdf.status === "failed" && (
            <p className="form-hint">
              The PDF text is cleared after each summary attempt. Review the
              error above, address it, then upload the document again to retry.
            </p>
          )}
        </section>

        <section className="panel result-panel pdf-report-panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">
                <FileText size={14} /> SUMMARY REPORT
              </div>
              <h2>Document summary</h2>
            </div>
            {pdf.summary && (
              <div className="result-actions">
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => void copyReport()}
                  title="Copy summary"
                >
                  {copied ? <Check size={15} /> : <Clipboard size={15} />}
                  <span>{copied ? "Copied" : "Copy summary"}</span>
                </button>
                <a
                  className="icon-button"
                  href={`/api/pdf/summaries/${encodeURIComponent(pdf.summary.runId)}/download`}
                  title="Download summary as PDF"
                >
                  <Download size={15} />
                  <span>Download PDF</span>
                </a>
              </div>
            )}
          </div>

          {pdf.summary ? (
            <>
              <div className="report-document-info">
                <FileText size={16} />
                <div>
                  <strong>{pdf.summary.filename}</strong>
                  <span>
                    {pdf.summary.pageCount} pages
                    {pdf.summary.title ? ` · ${pdf.summary.title}` : ""}
                  </span>
                </div>
              </div>
              {copyError && <p className="copy-error">{copyError}</p>}
              <div className="markdown-output pdf-report-content" aria-live="polite">
                <ReactMarkdown>{pdf.summary.report}</ReactMarkdown>
              </div>
            </>
          ) : (
            <div className="result-placeholder">
              <div className="placeholder-mark">
                {pdf.status === "running" ? (
                  <LoaderCircle className="spin" size={18} />
                ) : (
                  <FileText size={17} />
                )}
              </div>
              <span>
                {pdf.status === "running"
                  ? "The worker is preparing your structured report."
                  : pdf.status === "failed" || pdf.status === "cancelled"
                    ? (pdf.error ?? "The report could not be completed.")
                    : "Your validated document summary will appear here."}
              </span>
            </div>
          )}
        </section>
      </div>

      <div className="right-column">
        <ExecutionStatus
          status={pdf.status}
          runId={pdf.runId}
          startedAt={pdf.startedAt}
          endedAt={pdf.endedAt}
          error={pdf.error}
        />
        <EventLog events={pdf.events} status={pdf.status} />
      </div>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

