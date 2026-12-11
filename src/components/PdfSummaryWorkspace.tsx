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
  const [summaryInstruction, setSummaryInstruction] = useState("");
  const [activeReportTab, setActiveReportTab] = useState(0);
  const busy =
    pdf.uploading ||
    pdf.searching ||
    pdf.status === "starting" ||
    pdf.status === "running";
  const canSearch =
    Boolean(pdf.upload) &&
    pdf.status === "idle" &&
    !pdf.uploading &&
    !pdf.searching;
  const maxBytes = readiness?.pdf?.maxUploadBytes;
  const maxPages = readiness?.pdf?.maxPages ?? 70;
  const reportSections = pdf.summary
    ? splitReportSections(pdf.summary.report)
    : [];
  const selectedReportTab = Math.min(
    activeReportTab,
    Math.max(reportSections.length - 1, 0),
  );
  const activeSection = reportSections[selectedReportTab];

  useEffect(
    () => onBusyChange(busy || Boolean(pdf.upload || pdf.summary)),
    [busy, onBusyChange, pdf.summary, pdf.upload],
  );

  useEffect(() => setActiveReportTab(0), [pdf.summary?.runId]);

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

          <div className="task-form pdf-instruction-form">
            <label htmlFor="pdf-instruction">
              Additional request (optional)
            </label>
            <textarea
              id="pdf-instruction"
              name="pdf-instruction"
              maxLength={4000}
              rows={3}
              value={summaryInstruction}
              disabled={busy}
              onChange={(event) =>
                setSummaryInstruction(event.currentTarget.value)
              }
              placeholder="For example, calculate the average of the reported values."
              aria-describedby="pdf-instruction-hint"
            />
            <p className="form-hint" id="pdf-instruction-hint">
              Leave blank for a standard summary. Request calculations or
              statistical analysis here to use sandboxed Python when needed.
            </p>
          </div>

          {readiness?.ready !== true && (
            <p className="form-hint error-hint">
              {readiness?.error ??
                "Configure OMNIROUTE_API_KEY and OPENWORKER_MODEL on the server to summarise PDFs."}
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
                onClick={() => void pdf.startSummary(summaryInstruction)}
                disabled={
                  readiness?.ready !== true ||
                  !pdf.upload ||
                  pdf.status !== "idle" ||
                  pdf.uploading ||
                  pdf.searching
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

        <section className="panel document-search-panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">
                <Search size={14} /> DOCUMENT SEARCH
              </div>
              <h2>Find passages in your PDF</h2>
            </div>
          </div>
          <p className="document-search-description">
            Search extracted text for keywords and see matching excerpts with
            their original page numbers. This does not require a model request.
          </p>
          <form
            className="document-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              void pdf.searchDocument(searchQuery);
            }}
          >
            <label htmlFor="document-search-query">Keywords or phrase</label>
            <div className="document-search-controls">
              <input
                id="document-search-query"
                className="document-search-input"
                type="search"
                value={searchQuery}
                maxLength={200}
                disabled={!canSearch}
                placeholder="e.g. renewal terms"
                onChange={(event) => setSearchQuery(event.currentTarget.value)}
              />
              <button
                className="button button-primary"
                type="submit"
                disabled={!canSearch || !searchQuery.trim()}
              >
                {pdf.searching ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Search size={15} />
                )}
                {pdf.searching ? "Searching..." : "Search"}
              </button>
            </div>
          </form>
          <p className="form-hint document-search-hint">
            {pdf.upload
              ? "Search is available before summarising. Extracted text is cleared after a summary attempt."
              : "Upload a PDF first to search its extracted text."}
          </p>
          {pdf.searchError && (
            <div className="pdf-error" role="alert">
              <AlertCircle size={15} />
              <span>{pdf.searchError}</span>
            </div>
          )}
          {pdf.searchResults &&
            (pdf.searchResults.length > 0 ? (
              <ol className="document-search-results" aria-live="polite">
                {pdf.searchResults.map((match, index) => (
                  <li
                    className="document-search-result"
                    key={`${match.pageNumber}-${index}`}
                  >
                    <div className="document-search-result-heading">
                      <strong>Page {match.pageNumber}</strong>
                      <span>Matched: {match.matchedTerms.join(", ")}</span>
                    </div>
                    <p>{match.excerpt}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="document-search-empty" aria-live="polite">
                No matching passages found. Try different keywords.
              </p>
            ))}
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
              <div
                className="report-tabs"
                role="group"
                aria-label="Summary sections"
              >
                {reportSections.map((section, index) => (
                  <button
                    key={`${index}-${section.title}`}
                    id={`report-tab-${index}`}
                    type="button"
                    className="report-tab"
                    aria-pressed={selectedReportTab === index}
                    aria-controls="active-report-section"
                    onClick={() => setActiveReportTab(index)}
                  >
                    {section.title}
                  </button>
                ))}
              </div>
              {activeSection && (
                <section
                  id="active-report-section"
                  className="report-tab-panel"
                  aria-labelledby={`report-tab-${selectedReportTab}`}
                  aria-live="polite"
                >
                  <h3 className="report-section-heading">
                    {activeSection.title}
                  </h3>
                  <div className="markdown-output">
                    <ReactMarkdown>{activeSection.content}</ReactMarkdown>
                  </div>
                </section>
              )}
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

function splitReportSections(
  report: string,
): Array<{ title: string; content: string }> {
  const sections: Array<{ title: string; content: string }> = [];
  let title = "Summary";
  let lines: string[] = [];

  for (const line of report.split(/\r?\n/u)) {
    const heading = line.match(/^##\s+(.+?)\s*#*\s*$/u);
    if (heading) {
      const content = lines.join("\n").trim();
      if (content) sections.push({ title, content });
      title = heading[1].trim();
      lines = [];
    } else {
      lines.push(line);
    }
  }

  const content = lines.join("\n").trim();
  if (content) sections.push({ title, content });

  return sections.length > 0
    ? sections
    : [{ title: "Summary", content: report.trim() }];
}
