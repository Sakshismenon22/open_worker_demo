import {
  AlertCircle,
  Braces,
  Check,
  LoaderCircle,
  Play,
  RotateCcw,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import type {
  HarnessToolTestResult,
  Readiness,
  ToolTestResult,
} from "../lib/openworker/types";

type Props = {
  readiness?: Readiness;
  onBusyChange: (busy: boolean) => void;
};

export function ToolCallWorkspace({ readiness, onBusyChange }: Props) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ToolTestResult>();
  const [error, setError] = useState<string>();
  const [harnessRunning, setHarnessRunning] = useState(false);
  const [harnessResult, setHarnessResult] =
    useState<HarnessToolTestResult>();
  const [harnessError, setHarnessError] = useState<string>();

  async function runToolTest() {
    if (running) return;
    setRunning(true);
    onBusyChange(true);
    setError(undefined);
    setResult(undefined);

    try {
      const response = await fetch("/api/tool-test", { method: "POST" });
      const body = (await response.json()) as
        | ToolTestResult
        | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in body
            ? body.error ?? "The tool-call test failed."
            : "The tool-call test failed.",
        );
      }
      setResult(body as ToolTestResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The test failed.");
    } finally {
      setRunning(false);
      onBusyChange(false);
    }
  }

  function reset() {
    setResult(undefined);
    setError(undefined);
    setHarnessResult(undefined);
    setHarnessError(undefined);
  }

  async function runHarnessToolTest() {
    if (harnessRunning) return;
    setHarnessRunning(true);
    onBusyChange(true);
    setHarnessError(undefined);
    setHarnessResult(undefined);
    try {
      const response = await fetch("/api/harness-tool-test", {
        method: "POST",
      });
      const body = (await response.json()) as
        | HarnessToolTestResult
        | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in body
            ? body.error ?? "The Harness tool test failed."
            : "The Harness tool test failed.",
        );
      }
      setHarnessResult(body as HarnessToolTestResult);
    } catch (cause) {
      setHarnessError(
        cause instanceof Error ? cause.message : "The Harness test failed.",
      );
    } finally {
      setHarnessRunning(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="dashboard-grid">
      <div className="left-column">
        <section className="panel tool-test-panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">
                <Wrench size={14} /> TOOL CALL TEST
              </div>
              <h2>Test provider function calling</h2>
            </div>
            <span className="step-number">03</span>
          </div>

          <div className="capability-note">
            <Braces size={17} />
            <p>
              Sends a minimal Chat Completions function-call request to the
              configured model, executes a local mock tool result, and sends that
              result back to the model.
            </p>
          </div>

          {!readiness?.ready && (
            <p className="form-hint error-hint">
              {readiness?.error ??
                "Configure AZURE_FOUNDRY_API_KEY, AZURE_FOUNDRY_BASE_URL, and AZURE_FOUNDRY_MODEL on the server."}
            </p>
          )}

          <div className="form-actions">
            <button
              className="button button-primary"
              type="button"
              onClick={() => void runToolTest()}
              disabled={running || readiness?.configured !== true}
            >
              {running ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Play size={16} />
              )}
              {running ? "Running tool test..." : "Run tool-call test"}
            </button>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => void runHarnessToolTest()}
              disabled={
                running ||
                harnessRunning ||
                readiness?.ready !== true
              }
            >
              {harnessRunning ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Wrench size={16} />
              )}
              {harnessRunning
                ? "Running through Harness..."
                : "Run through OpenWorker Harness"}
            </button>
            {(result || error || harnessResult || harnessError) && (
              <button
                className="button button-quiet"
                type="button"
                onClick={reset}
                disabled={running || harnessRunning}
              >
                <RotateCcw size={14} />
                Reset
              </button>
            )}
          </div>

          {error && (
            <div className="pdf-error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}
          {harnessError && (
            <div className="pdf-error" role="alert">
              <AlertCircle size={15} />
              <span>{harnessError}</span>
            </div>
          )}
        </section>

        {result && (
          <section className="panel result-panel tool-result-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">
                  <Check size={14} /> TOOL CALL SUCCESS
                </div>
                <h2>Provider response</h2>
              </div>
            </div>

            <div className="tool-test-meta">
              <span>
                <strong>Model</strong>
                {result.model}
              </span>
            </div>

            <div className="tool-turn">
              <span className="tool-turn-label">1. First turn</span>
              <div className="tool-turn-meta">
                <span>Status {result.firstTurn.status}</span>
                <span>Finish: {result.firstTurn.finishReason ?? "unknown"}</span>
              </div>
              {result.firstTurn.toolCall ? (
                <pre>{JSON.stringify({
                  id: result.firstTurn.toolCall.id,
                  name: result.firstTurn.toolCall.name,
                  arguments: result.firstTurn.toolCall.parsedArguments,
                }, null, 2)}</pre>
              ) : (
                <p>No tool call was emitted.</p>
              )}
            </div>

            {result.toolResult && (
              <div className="tool-turn">
                <span className="tool-turn-label">2. Local tool result</span>
                <pre>{JSON.stringify(result.toolResult, null, 2)}</pre>
              </div>
            )}

            {result.finalTurn && (
              <div className="tool-turn">
                <span className="tool-turn-label">3. Final model response</span>
                <div className="tool-turn-meta">
                  <span>Status {result.finalTurn.status}</span>
                  <span>Finish: {result.finalTurn.finishReason ?? "unknown"}</span>
                </div>
                <div className="tool-final-content">
                  {result.finalTurn.content ?? "No final text returned."}
                </div>
              </div>
            )}
          </section>
        )}
        {harnessResult && (
          <section className="panel result-panel tool-result-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">
                  <Wrench size={14} /> OPENWORKER HARNESS
                </div>
                <h2>Harness tool-call trace</h2>
              </div>
            </div>
            <div className="tool-test-meta">
              <span>
                <strong>Model</strong>
                {harnessResult.model}
              </span>
              <span>
                <strong>Status</strong>
                {harnessResult.status}
              </span>
            </div>
            <div className="tool-turn">
              <span className="tool-turn-label">Provider diagnostics</span>
              <pre>
                {harnessResult.providerDiagnostics.length > 0
                  ? JSON.stringify(harnessResult.providerDiagnostics, null, 2)
                  : "None"}
              </pre>
            </div>
            <div className="tool-turn">
              <span className="tool-turn-label">Tool events</span>
              {harnessResult.toolEvents.length > 0 ? (
                harnessResult.toolEvents.map((event, index) => (
                  <div className="tool-turn-meta" key={`${event.type}-${index}`}>
                    <span>{event.type}</span>
                    <span>{event.qualifiedName ?? event.message}</span>
                  </div>
                ))
              ) : (
                <p>No Harness tool_started or tool_finished events were observed.</p>
              )}
            </div>
            {harnessResult.failure && (
              <div className="tool-turn">
                <span className="tool-turn-label">Failure</span>
                <div className="pdf-error">{harnessResult.failure}</div>
              </div>
            )}
            {harnessResult.finalOutput && (
              <div className="tool-turn">
                <span className="tool-turn-label">Final model response</span>
                <div className="tool-final-content">
                  {harnessResult.finalOutput}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      <div className="right-column">
        <section className="panel status-panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">
                <Wrench size={14} /> TEST STATUS
              </div>
              <h2>Execution</h2>
            </div>
          </div>
          <div className="status-copy">
            <span
              className={
                running || harnessRunning ? "status-dot running" : "status-dot"
              }
            />
            {running || harnessRunning
              ? "Waiting for the provider..."
              : result
                ? harnessResult
                  ? "Both tool tests completed"
                  : "Direct tool call completed"
                : harnessResult
                  ? "Harness tool test completed"
                : error
                  ? "Tool call failed"
                  : "Ready"}
          </div>
        </section>
      </div>
    </div>
  );
}
