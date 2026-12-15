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

export type ToolTestResult = {
  model: string;
  endpoint: string;
  firstTurn: {
    status: number;
    finishReason: string | null;
    content: string | null;
    toolCall?: {
      id: string;
      name: string;
      arguments: string;
      parsedArguments: unknown;
    };
  };
  toolResult: {
    filename: string;
    pageCount: number;
    status: string;
  } | null;
  finalTurn: {
    status: number;
    finishReason: string | null;
    content: string | null;
  } | null;
};

export type HarnessToolTestResult = {
  model: string;
  status: TaskStatus;
  finalOutput?: string;
  failure?: string;
  providerDiagnostics: unknown[];
  toolEvents: Array<{
    type: string;
    message: string;
    qualifiedName?: string;
  }>;
};

export type Readiness = {
  model?: string;
  configured: boolean;
  ready: boolean;
  error?: string;
  pdf?: {
    maxPages: number;
    maxUploadBytes: number;
  };
};
