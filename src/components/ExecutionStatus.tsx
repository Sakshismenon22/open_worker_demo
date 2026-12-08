import {
  Activity,
  Check,
  CircleAlert,
  Clock3,
  LoaderCircle,
  Timer,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { TaskStatus } from "../lib/openworker/types";

type Props = {
  status: TaskStatus;
  runId?: string;
  startedAt?: string;
  endedAt?: string;
  error?: string;
};

const labels: Record<TaskStatus, string> = {
  idle: "Idle",
  starting: "Starting",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function ExecutionStatus({
  status,
  runId,
  startedAt,
  endedAt,
  error,
}: Props) {
  const [now, setNow] = useState(Date.now());
  const active = status === "starting" || status === "running";

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  const elapsed = startedAt
    ? Math.max(
        0,
        Math.floor(
          ((endedAt ? Date.parse(endedAt) : now) - Date.parse(startedAt)) /
            1000,
        ),
      )
    : undefined;
  const Icon =
    status === "completed"
      ? Check
      : status === "failed"
        ? CircleAlert
        : active
          ? LoaderCircle
          : Clock3;

  return (
    <section className="panel status-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">
            <Activity size={14} /> EXECUTION
          </div>
          <h2>Task status</h2>
        </div>
        <span className={`status-pill status-${status}`}>
          <Icon className={active ? "spin" : ""} size={14} />
          {labels[status]}
        </span>
      </div>

      <div
        className="status-track"
        aria-label={`Task is ${labels[status].toLowerCase()}`}
      >
        <span
          className={`status-track-fill ${active ? "is-active" : status}`}
        />
      </div>

      <div className="status-details">
        <div className="detail-item">
          <span>Task ID</span>
          <strong className={runId ? "mono" : "muted"}>
            {runId
              ? `${runId.slice(0, 16)}${runId.length > 16 ? "..." : ""}`
              : "—"}
          </strong>
        </div>
        <div className="detail-item">
          <span>
            <Clock3 size={13} /> Started
          </span>
          <strong>
            {startedAt ? new Date(startedAt).toLocaleTimeString() : "—"}
          </strong>
        </div>
        <div className="detail-item">
          <span>
            <Check size={13} /> Finished
          </span>
          <strong>
            {endedAt ? new Date(endedAt).toLocaleTimeString() : "—"}
          </strong>
        </div>
        <div className="detail-item">
          <span>
            <Timer size={13} /> Elapsed
          </span>
          <strong>{elapsed === undefined ? "—" : `${elapsed}s`}</strong>
        </div>
      </div>
      {error && (
        <div className="error-banner">
          <CircleAlert size={16} />
          {error}
        </div>
      )}
    </section>
  );
}
