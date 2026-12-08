import type {
  Readiness,
  TaskCallbacks,
  TaskInput,
  TaskUpdate,
  WorkerTaskAdapter,
} from "./types";

export const openWorkerAdapter: WorkerTaskAdapter & {
  getReadiness(): Promise<Readiness>;
} = {
  async getReadiness() {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error("Could not check the OpenWorker server.");
    return (await response.json()) as Readiness;
  },

  async startTask(input: TaskInput, callbacks: TaskCallbacks) {
    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = (await response.json()) as { runId?: string; error?: string };
    if (!response.ok || !body.runId) {
      throw new Error(body.error ?? "Could not start the task.");
    }

    callbacks.onStatus("running");
    const stream = new EventSource(
      `/api/tasks/${encodeURIComponent(body.runId)}/events`,
    );
    stream.addEventListener("update", (message: MessageEvent<string>) => {
      const update = JSON.parse(message.data) as TaskUpdate;
      if (update.kind === "status") callbacks.onStatus(update.status);
      else if (update.kind === "event") callbacks.onEvent(update.event);
      else if (update.kind === "error")
        callbacks.onError(new Error(update.error));
      else {
        callbacks.onResult(update.result);
        stream.close();
      }
    });
    stream.onerror = () => {
      callbacks.onError(
        new Error(
          "The event stream disconnected. Reconnecting; the task may still be running.",
        ),
      );
    };

    return { runId: body.runId };
  },

  async cancelTask(runId: string) {
    await request(
      `/api/tasks/${encodeURIComponent(runId)}?cancel=true`,
      "DELETE",
    );
  },

  async resetTask(runId: string) {
    await request(`/api/tasks/${encodeURIComponent(runId)}`, "DELETE");
  },
};

async function request(url: string, method: "DELETE"): Promise<void> {
  const response = await fetch(url, { method });
  if (response.ok) return;
  const body = (await response.json()) as { error?: string };
  throw new Error(body.error ?? "The request could not be completed.");
}
