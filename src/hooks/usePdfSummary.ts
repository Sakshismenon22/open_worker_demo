import { useCallback, useEffect, useRef, useState } from "react";
import type { TaskEvent, TaskStatus } from "../lib/openworker/types";

export type ValidatedPdf = {
  uploadId: string;
  filename: string;
  title?: string;
  size: number;
  pageCount: number;
  pagesWithoutText: number[];
};

export type DocumentSearchMatch = {
  pageNumber: number;
  excerpt: string;
  matchedTerms: string[];
};

type PdfSummary = {
  runId: string;
  filename: string;
  title?: string;
  pageCount: number;
  report: string;
};

type PdfUpdate =
  | {
      kind: "progress";
      stage: string;
      progress: number;
      message: string;
    }
  | { kind: "event"; event: TaskEvent }
  | {
      kind: "result";
      status: "completed" | "failed" | "cancelled";
      report?: string;
      error?: string;
    }
  | { kind: "error"; error: string };

export function usePdfSummary() {
  const [upload, setUpload] = useState<ValidatedPdf>();
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadPhase, setUploadPhase] = useState("");
  const [uploadError, setUploadError] = useState<string>();
  const [searchResults, setSearchResults] = useState<DocumentSearchMatch[]>();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string>();
  const [status, setStatus] = useState<TaskStatus>("idle");
  const [runId, setRunId] = useState<string>();
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [summary, setSummary] = useState<PdfSummary>();
  const [error, setError] = useState<string>();
  const [cancelRequested, setCancelRequested] = useState(false);
  const [startedAt, setStartedAt] = useState<string>();
  const [endedAt, setEndedAt] = useState<string>();
  const stream = useRef<EventSource>();

  useEffect(() => () => stream.current?.close(), []);

  const validateUpload = useCallback(
    async (file: File) => {
      setUploading(true);
      setUploadProgress(0);
      setUploadPhase("Uploading document");
      setUploadError(undefined);

      try {
        const validated = await uploadFile(file, (progress) => {
          setUploadProgress(progress);
          if (progress === 100) {
            setUploadPhase("Validating PDF and extracting text");
          }
        });
        const previous = upload;
        setUpload(validated);
        setSearchResults(undefined);
        setSearchError(undefined);
        setUploadPhase("PDF validated and text extracted");
        if (previous) {
          try {
            await removeValidatedUpload(previous.uploadId);
          } catch (cause) {
            setUploadError(errorOf(cause));
          }
        }
      } catch (cause) {
        setUploadError(errorOf(cause));
      } finally {
        setUploading(false);
      }
    },
    [upload],
  );

  const removeUpload = useCallback(async () => {
    if (upload) {
      try {
        await removeValidatedUpload(upload.uploadId);
      } catch (cause) {
        setUploadError(errorOf(cause));
      }
    }
    setUpload(undefined);
    setSearchResults(undefined);
    setSearchError(undefined);
    setUploadPhase("");
    setUploadProgress(0);
  }, [upload]);

  const searchDocument = useCallback(
    async (query: string) => {
      if (!upload || status !== "idle" || searching) return;
      setSearching(true);
      setSearchError(undefined);
      setSearchResults(undefined);

      try {
        const response = await fetch(
          `/api/pdf/uploads/${encodeURIComponent(upload.uploadId)}/search`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query }),
          },
        );
        const body = (await response.json()) as {
          matches?: DocumentSearchMatch[];
          error?: string;
        };
        if (!response.ok || !Array.isArray(body.matches)) {
          throw new Error(body.error ?? "The document search failed.");
        }
        setSearchResults(body.matches);
      } catch (cause) {
        setSearchError(errorOf(cause));
      } finally {
        setSearching(false);
      }
    },
    [searching, status, upload],
  );

  const startSummary = useCallback(
    async (instruction: string) => {
      if (!upload || searching || status === "starting" || status === "running")
        return;
      stream.current?.close();
      setStatus("starting");
      setError(undefined);
      setSummary(undefined);
      setEvents([]);
      setRunId(undefined);
      setCancelRequested(false);
      setStartedAt(new Date().toISOString());
      setEndedAt(undefined);

      try {
        const response = await fetch(
          `/api/pdf/uploads/${encodeURIComponent(upload.uploadId)}/summary`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ instruction }),
          },
        );
        const body = (await response.json()) as {
          runId?: string;
          error?: string;
        };
        if (!response.ok || !body.runId) {
          throw new Error(body.error ?? "Could not start the PDF summary.");
        }

        const currentRunId = body.runId;
        setRunId(currentRunId);
        setStatus("running");
        const source = new EventSource(
          `/api/pdf/summaries/${encodeURIComponent(currentRunId)}/events`,
        );
        stream.current = source;
        source.addEventListener("update", (message: MessageEvent<string>) => {
          try {
            const update = JSON.parse(message.data) as PdfUpdate;
            if (update.kind === "progress") {
              setEvents((current) => [
                ...current,
                {
                  id: eventId(),
                  type: "pdf_stage",
                  timestamp: new Date().toISOString(),
                  message: update.message,
                  payload: {
                    stage: update.stage,
                    progress: update.progress,
                  },
                },
              ]);
            } else if (update.kind === "event") {
              setEvents((current) => [...current, update.event]);
            } else if (update.kind === "error") {
              setError(update.error);
            } else {
              if (update.status === "completed" && update.report) {
                setSummary({
                  runId: currentRunId,
                  filename: upload.filename,
                  ...(upload.title ? { title: upload.title } : {}),
                  pageCount: upload.pageCount,
                  report: update.report,
                });
              }
              setStatus(update.status);
              setError(update.error);
              setEndedAt(new Date().toISOString());
              source.close();
              setEvents((current) => [
                ...current,
                {
                  id: eventId(),
                  type: "pdf_result",
                  timestamp: new Date().toISOString(),
                  message:
                    update.status === "completed"
                      ? "The summary report is ready."
                      : (update.error ?? `PDF summary ${update.status}.`),
                },
              ]);
            }
          } catch (cause) {
            setError(errorOf(cause));
          }
        });
        source.onerror = () => {
          setError(
            "The progress stream disconnected. It will reconnect while processing continues.",
          );
        };
      } catch (cause) {
        setStatus("failed");
        setError(errorOf(cause));
        setEndedAt(new Date().toISOString());
      }
    },
    [searching, status, upload],
  );

  const cancelSummary = useCallback(async () => {
    if (!runId || status !== "running" || cancelRequested) return;
    try {
      const response = await fetch(
        `/api/pdf/summaries/${encodeURIComponent(runId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(
          body.error ?? "The PDF summary could not be cancelled.",
        );
      }
      setCancelRequested(true);
    } catch (cause) {
      setError(errorOf(cause));
    }
  }, [cancelRequested, runId, status]);

  const reset = useCallback(async () => {
    if (status === "starting" || status === "running") return;
    stream.current?.close();
    await removeUpload();
    setStatus("idle");
    setRunId(undefined);
    setEvents([]);
    setSummary(undefined);
    setError(undefined);
    setCancelRequested(false);
    setStartedAt(undefined);
    setEndedAt(undefined);
  }, [removeUpload, status]);

  return {
    upload,
    uploading,
    uploadProgress,
    uploadPhase,
    uploadError,
    searchResults,
    searching,
    searchError,
    validateUpload,
    removeUpload,
    searchDocument,
    status,
    runId,
    events,
    summary,
    error,
    cancelRequested,
    startedAt,
    endedAt,
    startSummary,
    cancelSummary,
    reset,
  };
}

function uploadFile(
  file: File,
  onProgress: (progress: number) => void,
): Promise<ValidatedPdf> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/pdf/uploads");
    request.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    request.upload.onload = () => onProgress(100);
    request.onerror = () =>
      reject(
        new Error("The PDF upload failed. Check your connection and retry."),
      );
    request.onabort = () => reject(new Error("The PDF upload was cancelled."));
    request.onload = () => {
      let body: ValidatedPdf & { error?: string };
      try {
        body = JSON.parse(request.responseText) as ValidatedPdf & {
          error?: string;
        };
      } catch {
        reject(new Error("The server returned an unreadable upload response."));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(body.error ?? "The PDF could not be validated."));
        return;
      }
      resolve(body);
    };
    const form = new FormData();
    form.append("file", file);
    request.send(form);
  });
}

async function removeValidatedUpload(uploadId: string): Promise<void> {
  const response = await fetch(
    `/api/pdf/uploads/${encodeURIComponent(uploadId)}`,
    { method: "DELETE" },
  );
  if (!response.ok) {
    throw new Error(
      "The uploaded document could not be removed from the server.",
    );
  }
}

function errorOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected PDF processing error occurred.";
}

function eventId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
