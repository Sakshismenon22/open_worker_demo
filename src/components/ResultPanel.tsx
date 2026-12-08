import { Check, Clipboard, Download, FileOutput } from "lucide-react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { TaskResult } from "../lib/openworker/types";

type Props = {
  result?: TaskResult;
};

export function ResultPanel({ result }: Props) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const output = typeof result?.output === "string" ? result.output : "";

  async function copyResult() {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopyError(undefined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      setCopyError(
        error instanceof Error
          ? error.message
          : "The result could not be copied.",
      );
    }
  }

  function downloadResult() {
    if (!output) return;
    const file = new Blob([output], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "openworker-result.md";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel result-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">
            <FileOutput size={14} /> OUTPUT
          </div>
          <h2>Task result</h2>
        </div>
        {output && (
          <div className="result-actions">
            <button
              type="button"
              className="icon-button"
              onClick={() => void copyResult()}
              title="Copy result"
            >
              {copied ? <Check size={16} /> : <Clipboard size={16} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={downloadResult}
              title="Download Markdown"
            >
              <Download size={16} />
              <span>Download</span>
            </button>
          </div>
        )}
      </div>
      {!result ? (
        <div className="result-placeholder">
          <div className="placeholder-mark">✳</div>
          <span>Your completed task will appear here.</span>
        </div>
      ) : output ? (
        <>
          {copyError && <p className="copy-error">{copyError}</p>}
          <div className="markdown-output">
            <ReactMarkdown>{output}</ReactMarkdown>
          </div>
          <details className="raw-result">
            <summary>Raw SDK result JSON</summary>
            <pre>{JSON.stringify(result.raw ?? result, null, 2)}</pre>
          </details>
        </>
      ) : (
        <div className="result-placeholder">
          <span>
            {result.error ??
              `Task ${result.status}. No text output was returned.`}
          </span>
          <details className="raw-result">
            <summary>Raw SDK result JSON</summary>
            <pre>{JSON.stringify(result.raw ?? result, null, 2)}</pre>
          </details>
        </div>
      )}
    </section>
  );
}
