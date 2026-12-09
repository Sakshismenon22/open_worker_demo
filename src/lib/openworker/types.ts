export type TaskInput = {
  instruction: string;
  sourceText: string;
};

export type TaskStatus =
  "idle" | "starting" | "running" | "completed" | "failed" | "cancelled";

export type TaskEvent = {
  id: string;
  type: string;
  timestamp: string;
  message: string;
  payload?: unknown;
};

export type TaskResult = {
  runId: string;
  status: "completed" | "failed" | "cancelled";
  output?: unknown;
  error?: string;
  raw?: unknown;
};

export type TaskUpdate =
  | { kind: "status"; status: TaskStatus }
  | { kind: "event"; event: TaskEvent }
  | { kind: "result"; result: TaskResult }
  | { kind: "error"; error: string };

export type TaskCallbacks = {
  onEvent: (event: TaskEvent) => void;
  onResult: (result: TaskResult) => void;
  onError: (error: Error) => void;
  onStatus: (status: TaskStatus) => void;
};

export type WorkerTaskAdapter = {
  startTask(
    input: TaskInput,
    callbacks: TaskCallbacks,
  ): Promise<{ runId: string }>;
  cancelTask(runId: string): Promise<void>;
  resetTask(runId: string): Promise<void>;
};

export type Readiness = {
  configured: boolean;
  ready: boolean;
  error?: string;
  pdf?: {
    maxPages: number;
    maxUploadBytes: number;
  };
};
