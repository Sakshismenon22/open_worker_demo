import {
  BookOpen,
  FileText,
  Github,
  ShieldCheck,
  WandSparkles,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { EventLog } from "./components/EventLog";
import { ExecutionStatus } from "./components/ExecutionStatus";
import { Header } from "./components/Header";
import { PdfSummaryWorkspace } from "./components/PdfSummaryWorkspace";
import { ResultPanel } from "./components/ResultPanel";
import { TaskForm } from "./components/TaskForm";
import { ToolCallWorkspace } from "./components/ToolCallWorkspace";
import { useOpenWorkerTask } from "./hooks/useOpenWorkerTask";

export default function App() {
  const task = useOpenWorkerTask();
  const [mode, setMode] = useState<"pdf" | "text" | "tool">("pdf");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [toolBusy, setToolBusy] = useState(false);
  const taskBusy = task.status === "starting" || task.status === "running";
  const canSwitch = !taskBusy && !pdfBusy && !toolBusy;

  return (
    <div className="app-shell">
      <Header readiness={task.readiness} />
      <main className="main-content">
        <section className="intro">
          <div className="intro-copy">
            <span className="intro-tag">
              <span /> OPENWORKER DOCUMENT WORKSPACE
            </span>
            <h1>
              Turn documents
              <br />
              <em>into insight.</em>
            </h1>
            <p>
              Summarise PDFs with server-side extraction and your configured
              OpenWorker model.
            </p>
          </div>
          <div className="intro-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit-core">
              <BookOpen size={27} />
            </div>
            <span className="orbit-spark spark-one">✳</span>
            <span className="orbit-spark spark-two">✦</span>
          </div>
        </section>

        <div className="mode-switch" role="tablist" aria-label="Task type">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "pdf"}
            className={mode === "pdf" ? "mode-tab is-selected" : "mode-tab"}
            disabled={!canSwitch}
            onClick={() => setMode("pdf")}
          >
            <FileText size={15} /> PDF summariser
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "text"}
            className={mode === "text" ? "mode-tab is-selected" : "mode-tab"}
            disabled={!canSwitch}
            onClick={() => setMode("text")}
          >
            <WandSparkles size={15} /> Text task
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "tool"}
            className={mode === "tool" ? "mode-tab is-selected" : "mode-tab"}
            disabled={!canSwitch}
            onClick={() => setMode("tool")}
          >
            <Wrench size={15} /> Tool call test
          </button>
        </div>

        {mode === "pdf" ? (
          <PdfSummaryWorkspace
            readiness={task.readiness}
            onBusyChange={setPdfBusy}
          />
        ) : mode === "text" ? (
          <div className="dashboard-grid">
            <div className="left-column">
              <TaskForm
                status={task.status}
                ready={task.readiness?.ready === true}
                readinessError={task.readiness?.error}
                cancelRequested={task.cancelRequested}
                onStart={(input) => void task.startTask(input)}
                onCancel={() => void task.cancelTask()}
                onReset={() => void task.reset()}
              />
              <ResultPanel result={task.result} />
            </div>
            <div className="right-column">
              <ExecutionStatus
                status={task.status}
                runId={task.runId}
                startedAt={task.startedAt}
                endedAt={task.endedAt}
                error={task.error}
              />
              <EventLog events={task.events} status={task.status} />
            </div>
          </div>
        ) : (
          <ToolCallWorkspace
            readiness={task.readiness}
            onBusyChange={setToolBusy}
          />
        )}
      </main>
      <footer className="footer">
        <span>
          <ShieldCheck size={14} /> Credentials stay on the local server
        </span>
        <a
          href="https://openworker.com/docs/sdk/server/"
          target="_blank"
          rel="noreferrer"
        >
          OpenWorker SDK docs <Github size={13} />
        </a>
      </footer>
    </div>
  );
}
