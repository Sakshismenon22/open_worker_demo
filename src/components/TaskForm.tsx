import {
  ArrowUpRight,
  FileText,
  RotateCcw,
  Square,
  WandSparkles,
} from "lucide-react";
import type { FormEvent } from "react";
import type { TaskStatus } from "../lib/openworker/types";

type Props = {
  status: TaskStatus;
  ready: boolean;
  readinessError?: string;
  cancelRequested: boolean;
  onStart: (input: { instruction: string; sourceText: string }) => void;
  onCancel: () => void;
  onReset: () => void;
};

const DEFAULT_INSTRUCTION =
  "Summarize the supplied text in concise Markdown, including its title and main headings when present.";

export function TaskForm({
  status,
  ready,
  readinessError,
  cancelRequested,
  onStart,
  onCancel,
  onReset,
}: Props) {
  const busy = status === "starting" || status === "running";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    onStart({
      instruction: String(formData.get("instruction") ?? ""),
      sourceText: String(formData.get("sourceText") ?? ""),
    });
  }

  return (
    <section className="panel task-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">
            <WandSparkles size={14} /> TASK SETUP
          </div>
          <h2>Give your worker a task</h2>
        </div>
        <span className="step-number">01</span>
      </div>

      <div className="capability-note">
        <FileText size={17} />
        <p>
          This demo uses the SDK&apos;s documented text-input workflow. It does
          not fetch URLs or provide a browser tool.
        </p>
      </div>

      <form className="task-form" onSubmit={submit}>
        <label htmlFor="instruction">Task instruction</label>
        <textarea
          id="instruction"
          name="instruction"
          defaultValue={DEFAULT_INSTRUCTION}
          maxLength={4000}
          rows={3}
          required
          disabled={busy}
          placeholder="Describe what the worker should do with your text"
        />

        <div className="label-row">
          <label htmlFor="sourceText">Source text</label>
          <span>Paste the content you want the worker to process</span>
        </div>
        <textarea
          id="sourceText"
          name="sourceText"
          className="source-input"
          maxLength={28000}
          rows={9}
          required
          disabled={busy}
          placeholder={
            "Paste text here...\n\nFor example, copied article text or notes."
          }
        />

        <div className="form-actions">
          <button
            className="button button-primary"
            type="submit"
            disabled={!ready || busy}
          >
            <ArrowUpRight size={17} />
            {status === "starting" ? "Starting..." : "Start task"}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={onCancel}
            disabled={status !== "running" || cancelRequested}
          >
            <Square size={14} fill="currentColor" />
            {cancelRequested ? "Cancelling..." : "Cancel"}
          </button>
          <button
            className="button button-quiet"
            type="button"
            onClick={onReset}
            disabled={busy}
          >
            <RotateCcw size={15} />
            Reset
          </button>
        </div>
        {!ready && readinessError && (
          <p className="form-hint error-hint">{readinessError}</p>
        )}
        {!ready && !readinessError && (
          <p className="form-hint">
            Add <code>AZURE_FOUNDRY_API_KEY</code>,{" "}
            <code>AZURE_FOUNDRY_BASE_URL</code>, and{" "}
            <code>AZURE_FOUNDRY_MODEL</code>{" "}
            to <code>.env</code>, then restart the server.
          </p>
        )}
      </form>
    </section>
  );
}
