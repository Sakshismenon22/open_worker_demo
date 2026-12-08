import { ChevronDown, List, Radio } from "lucide-react";
import { useState } from "react";
import type { TaskEvent } from "../lib/openworker/types";

type Props = {
  events: TaskEvent[];
  status: string;
};

export function EventLog({ events, status }: Props) {
  const [expanded, setExpanded] = useState<string>();
  return (
    <section className="panel event-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">
            <Radio size={14} /> LIVE ACTIVITY
          </div>
          <h2>
            Worker events <span className="count-badge">{events.length}</span>
          </h2>
        </div>
        {status === "running" && (
          <span className="live-indicator">
            <i /> LIVE
          </span>
        )}
      </div>

      {events.length === 0 ? (
        <div className="empty-state">
          <List size={23} />
          <strong>No events yet</strong>
          <span>Start a task to see its event stream.</span>
        </div>
      ) : (
        <div className="event-list">
          {events.map((event) => {
            const isExpanded = expanded === event.id;
            return (
              <article className="event-row" key={event.id}>
                <span className={`event-dot event-${event.type}`} />
                <div className="event-content">
                  <div className="event-topline">
                    <time>
                      {new Date(event.timestamp).toLocaleTimeString()}
                    </time>
                    <span className="event-type">
                      {event.type.replaceAll("_", " ")}
                    </span>
                    <button
                      className="expand-button"
                      type="button"
                      aria-label={
                        isExpanded
                          ? "Collapse event payload"
                          : "Expand event payload"
                      }
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpanded(isExpanded ? undefined : event.id)
                      }
                    >
                      <ChevronDown
                        className={isExpanded ? "rotated" : ""}
                        size={15}
                      />
                    </button>
                  </div>
                  <p>{event.message}</p>
                  {isExpanded && (
                    <pre className="json-payload">
                      {JSON.stringify(event.payload ?? {}, null, 2)}
                    </pre>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
