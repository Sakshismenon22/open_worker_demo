import { Activity, CircleAlert, CircleCheck, Sparkles } from "lucide-react";
import type { Readiness } from "../lib/openworker/types";

type Props = {
  readiness?: Readiness;
};

export function Header({ readiness }: Props) {
  const ready = readiness?.ready === true;
  const failed = Boolean(readiness?.error);
  const label = ready
    ? (readiness?.model ? `SDK ready · ${readiness.model}` : "SDK ready")
    : failed
      ? "SDK unavailable"
      : "Setup required";
  const StatusIcon = ready ? CircleCheck : failed ? CircleAlert : Activity;

  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="OpenWorker Task Demo home">
        <span className="brand-mark">
          <Sparkles size={19} />
        </span>
        <span>
          OpenWorker <b>Task Demo</b>
        </span>
      </a>
      <div
        className={`connection ${ready ? "is-ready" : failed ? "is-error" : ""}`}
      >
        <StatusIcon size={15} />
        <span>{label}</span>
      </div>
    </header>
  );
}
