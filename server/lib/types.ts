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

export type DocumentSearchMatch = {
  pageNumber: number;
  excerpt: string;
  matchedTerms: string[];
};

export type DocumentSearchResult = {
  matches: DocumentSearchMatch[];
};

export type SandboxAnalyticsData =
  | { kind: "text"; sourceText: string }
  | { kind: "pdf"; pages: Array<{ pageNumber: number; text: string }> };

export type SandboxExecutionResult = {
  sandboxName: string;
  status: "completed" | "failed" | "cancelled";
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
};

export type PdfWorkflowTools = {
  searchDocument: (query: string, maxResults: number) => DocumentSearchResult;
  analyticsData?: SandboxAnalyticsData;
  onSandboxEvent?: (event: TaskEvent) => void;
};
