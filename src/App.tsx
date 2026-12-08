import { BookOpen, Github, ShieldCheck } from "lucide-react";
import { EventLog } from "./components/EventLog";
import { ExecutionStatus } from "./components/ExecutionStatus";
import { Header } from "./components/Header";
import { ResultPanel } from "./components/ResultPanel";
import { TaskForm } from "./components/TaskForm";
import { useOpenWorkerTask } from "./hooks/useOpenWorkerTask";

export default function App() {
  const task = useOpenWorkerTask();

  return (
    <div className="app-shell">
      <Header readiness={task.readiness} />
      <main className="main-content">
        <section className="intro">
          <div className="intro-copy">
            <span className="intro-tag">
              <span /> HARNESS SDK PLAYGROUND
            </span>
            <h1>
              Make busywork
              <br />
              <em>worker work.</em>
            </h1>
            <p>
              Run a text-processing task and follow every step from start to
              result.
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
