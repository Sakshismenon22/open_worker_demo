import { useCallback, useEffect, useRef, useState } from "react";
import { openWorkerAdapter } from "../lib/openworker/openworkerAdapter";
import type {
  Readiness,
  TaskEvent,
  TaskInput,
  TaskResult,
  TaskStatus,
} from "../lib/openworker/types";

export function useOpenWorkerTask() {
  const [readiness, setReadiness] = useState<Readiness>();
  const [status, setStatus] = useState<TaskStatus>("idle");
  const [runId, setRunId] = useState<string>();
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [result, setResult] = useState<TaskResult>();
  const [error, setError] = useState<string>();
  const [startedAt, setStartedAt] = useState<string>();
  const [endedAt, setEndedAt] = useState<string>();
  const [cancelRequested, setCancelRequested] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    void openWorkerAdapter
      .getReadiness()
      .then(setReadiness)
      .catch((cause: unknown) =>
        setReadiness({
          configured: false,
          ready: false,
          error: errorOf(cause),
        }),
      );
  }, []);

  const startTask = useCallback(
    async (input: TaskInput) => {
      if (status === "starting" || status === "running") return;
      generation.current += 1;
      const taskGeneration = generation.current;
      setStatus("starting");
      setError(undefined);
      setResult(undefined);
      setEvents([]);
      setRunId(undefined);
      setCancelRequested(false);
      setStartedAt(new Date().toISOString());
      setEndedAt(undefined);

      try {
        const task = await openWorkerAdapter.startTask(input, {
          onEvent: (event) => {
            if (generation.current === taskGeneration) {
              setEvents((current) => [...current, event]);
            }
          },
          onResult: (taskResult) => {
            if (generation.current !== taskGeneration) return;
            setResult(taskResult);
            setStatus(taskResult.status);
            setError(taskResult.error);
            setEndedAt(new Date().toISOString());
          },
          onError: (cause) => {
            if (generation.current !== taskGeneration) return;
            setError(cause.message);
          },
          onStatus: (nextStatus) => {
            if (generation.current === taskGeneration) setStatus(nextStatus);
          },
        });
        if (generation.current === taskGeneration) setRunId(task.runId);
      } catch (cause) {
        if (generation.current === taskGeneration) {
          setStatus("failed");
          setError(errorOf(cause));
          setEndedAt(new Date().toISOString());
        }
      }
    },
    [status],
  );

  const cancelTask = useCallback(async () => {
    if (!runId || status !== "running" || cancelRequested) return;
    try {
      await openWorkerAdapter.cancelTask(runId);
      setCancelRequested(true);
    } catch (cause) {
      setError(errorOf(cause));
    }
  }, [cancelRequested, runId, status]);

  const reset = useCallback(async () => {
    if (status === "starting" || status === "running") return;
    if (runId) {
      try {
        await openWorkerAdapter.resetTask(runId);
      } catch (cause) {
        setError(errorOf(cause));
        return;
      }
    }
    generation.current += 1;
    setStatus("idle");
    setRunId(undefined);
    setEvents([]);
    setResult(undefined);
    setError(undefined);
    setStartedAt(undefined);
    setEndedAt(undefined);
    setCancelRequested(false);
  }, [runId, status]);

  return {
    readiness,
    status,
    runId,
    events,
    result,
    error,
    startedAt,
    endedAt,
    cancelRequested,
    startTask,
    cancelTask,
    reset,
  };
}

function errorOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected error occurred.";
}
