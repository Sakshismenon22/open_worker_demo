import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import type {
  SandboxAnalyticsData,
  SandboxExecutionResult,
} from "../lib/types.js";

const SANDBOX_IMAGE = "python:3.12-slim";
const SANDBOX_CPU = "1";
const SANDBOX_MEMORY = "512Mi";
const SANDBOX_LIFETIME_SECONDS = 7_200;
const PYTHON_TIMEOUT_SECONDS = 30;
const SANDBOX_CREATE_TIMEOUT_MS = 120_000;
const SANDBOX_EXEC_TIMEOUT_MS = 45_000;
const SANDBOX_DELETE_TIMEOUT_MS = 30_000;
const MAX_CODE_BYTES = 16 * 1024;
const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const MAX_EXECUTION_OUTPUT_BYTES = 16 * 1024;
const MAX_CLI_OUTPUT_BYTES = 256 * 1024;

const PYTHON_BOOTSTRAP = [
  "import json, sys",
  "payload = json.load(sys.stdin)",
  "namespace = {'data': payload['data']}",
  "exec(compile(payload['code'], '<analytics>', 'exec'), namespace, namespace)",
].join("\n");

type OpenShellCommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

type OpenShellCommandOptions = {
  timeoutMs: number;
  maxOutputBytes: number;
  signal?: AbortSignal;
};

export type OpenShellCommandRunner = (
  args: string[],
  input: string | undefined,
  options: OpenShellCommandOptions,
) => Promise<OpenShellCommandResult>;

export class SandboxedAnalyticsSession {
  readonly sandboxName = `ana-${randomUUID().replaceAll("-", "").slice(0, 14)}`;
  private createAttempted = false;
  private createPromise: Promise<void> | undefined;
  private disposePromise: Promise<boolean> | undefined;

  constructor(
    private readonly data: SandboxAnalyticsData,
    private readonly onExecution: (result: SandboxExecutionResult) => void,
    private readonly runCommand: OpenShellCommandRunner = runOpenShellCli,
    private readonly onSandboxCreated: (sandboxName: string) => void = () => {},
  ) {}

  async executePython(
    code: string,
    signal?: AbortSignal,
  ): Promise<SandboxExecutionResult> {
    if (this.disposePromise) {
      throw new Error("The sandbox for this task has already been deleted.");
    }
    if (!code.trim() || Buffer.byteLength(code, "utf8") > MAX_CODE_BYTES) {
      throw new Error(
        `Python code must be between 1 and ${MAX_CODE_BYTES} UTF-8 bytes.`,
      );
    }
    if (signal?.aborted) {
      throw new Error("Sandbox Python execution was cancelled.");
    }

    if (estimateDataBytes(this.data) > MAX_INPUT_BYTES) {
      throw new Error(
        `The task data exceeds the ${MAX_INPUT_BYTES}-byte sandbox analytics limit.`,
      );
    }
    const input = JSON.stringify({ code, data: this.data });
    if (Buffer.byteLength(input, "utf8") > MAX_INPUT_BYTES) {
      throw new Error(
        `The task data exceeds the ${MAX_INPUT_BYTES}-byte sandbox analytics limit.`,
      );
    }

    const startedAt = Date.now();
    try {
      await this.ensureSandbox(signal);
      const command = await this.runCommand(
        [
          "sandbox",
          "exec",
          this.sandboxName,
          "--timeout",
          String(PYTHON_TIMEOUT_SECONDS),
          "--no-tty",
          "--",
          "python3",
          "-I",
          "-c",
          PYTHON_BOOTSTRAP,
        ],
        input,
        {
          timeoutMs: SANDBOX_EXEC_TIMEOUT_MS,
          maxOutputBytes: MAX_EXECUTION_OUTPUT_BYTES,
          signal,
        },
      );
      const result: SandboxExecutionResult = {
        sandboxName: this.sandboxName,
        status: command.exitCode === 0 ? "completed" : "failed",
        exitCode: command.exitCode,
        stdout: command.stdout,
        stderr: command.stderr,
        durationMs: Date.now() - startedAt,
      };
      this.onExecution(result);
      return result;
    } catch (error) {
      const result: SandboxExecutionResult = {
        sandboxName: this.sandboxName,
        status: signal?.aborted ? "cancelled" : "failed",
        exitCode: null,
        stdout: "",
        stderr: errorMessage(error),
        durationMs: Date.now() - startedAt,
      };
      this.onExecution(result);
      throw error;
    }
  }

  dispose(): Promise<boolean> {
    if (!this.disposePromise) {
      this.disposePromise = this.deleteSandbox();
    }
    return this.disposePromise;
  }

  private ensureSandbox(signal?: AbortSignal): Promise<void> {
    if (!this.createPromise) {
      this.createPromise = this.createSandbox(signal);
    }
    return this.createPromise;
  }

  private async createSandbox(signal?: AbortSignal): Promise<void> {
    this.createAttempted = true;
    const result = await this.runCommand(
      [
        "sandbox",
        "create",
        "--name",
        this.sandboxName,
        "--detach",
        "--from",
        SANDBOX_IMAGE,
        "--cpu",
        SANDBOX_CPU,
        "--memory",
        SANDBOX_MEMORY,
        "--timeout",
        "120",
        "--",
        "sh",
        "-c",
        `sleep ${SANDBOX_LIFETIME_SECONDS}`,
      ],
      undefined,
      {
        timeoutMs: SANDBOX_CREATE_TIMEOUT_MS,
        maxOutputBytes: MAX_CLI_OUTPUT_BYTES,
        signal,
      },
    );
    if (result.exitCode !== 0) {
      throw commandFailure("sandbox creation", result);
    }
    this.onSandboxCreated(this.sandboxName);
  }

  private async deleteSandbox(): Promise<boolean> {
    if (!this.createAttempted) return false;
    if (this.createPromise) {
      try {
        await this.createPromise;
      } catch {
        // A failed create may still have allocated a sandbox; try deleting by its known name.
      }
    }
    const result = await this.runCommand(
      ["sandbox", "delete", this.sandboxName],
      undefined,
      {
        timeoutMs: SANDBOX_DELETE_TIMEOUT_MS,
        maxOutputBytes: MAX_CLI_OUTPUT_BYTES,
      },
    );
    if (
      result.exitCode !== 0 &&
      !/not found|requested entity was not found/iu.test(
        `${result.stdout}\n${result.stderr}`,
      )
    ) {
      throw commandFailure("sandbox deletion", result);
    }
    return result.exitCode === 0;
  }
}

function runOpenShellCli(
  args: string[],
  input: string | undefined,
  options: OpenShellCommandOptions,
): Promise<OpenShellCommandResult> {
  const command =
    process.platform === "win32"
      ? {
          executable: "wsl.exe",
          args: [
            "--distribution",
            process.env.OPENWORKER_OPENSHELL_WSL_DISTRO ?? "Ubuntu",
            "--exec",
            "/usr/bin/openshell",
            ...args,
          ],
        }
      : { executable: "openshell", args };

  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error("OpenShell operation was cancelled."));
      return;
    }

    const child = spawn(command.executable, command.args, {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputBytes = 0;
    let outputLimitExceeded = false;
    let timedOut = false;
    let aborted = false;
    let settled = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs);
    const abort = () => {
      aborted = true;
      child.kill();
    };

    const cleanup = () => {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", abort);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const collect = (target: Buffer[]) => (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > options.maxOutputBytes) {
        outputLimitExceeded = true;
        child.kill();
        return;
      }
      target.push(chunk);
    };

    child.stdout.on("data", collect(stdout));
    child.stderr.on("data", collect(stderr));
    child.on("error", (error: Error) => fail(error));
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (aborted) {
        reject(new Error("OpenShell operation was cancelled."));
      } else if (timedOut) {
        reject(
          new Error(
            `OpenShell operation exceeded its ${Math.ceil(options.timeoutMs / 1000)}-second timeout.`,
          ),
        );
      } else if (outputLimitExceeded) {
        reject(
          new Error(
            `OpenShell output exceeded the ${options.maxOutputBytes}-byte limit.`,
          ),
        );
      } else {
        resolve({
          exitCode: code ?? 1,
          stdout: Buffer.concat(stdout).toString("utf8"),
          stderr: Buffer.concat(stderr).toString("utf8"),
        });
      }
    });

    options.signal?.addEventListener("abort", abort, { once: true });
    child.stdin.on("error", (error: Error) => {
      if (aborted || timedOut || outputLimitExceeded) return;
      child.kill();
      fail(error);
    });
    child.stdin.end(input);
  });
}

function estimateDataBytes(data: SandboxAnalyticsData): number {
  if (data.kind === "text") {
    return Buffer.byteLength(data.sourceText, "utf8") + 64;
  }
  return data.pages.reduce(
    (total, page) =>
      total +
      Buffer.byteLength(page.text, "utf8") +
      String(page.pageNumber).length +
      48,
    64,
  );
}

function commandFailure(
  operation: string,
  result: OpenShellCommandResult,
): Error {
  const details = [result.stderr.trim(), result.stdout.trim()]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_CLI_OUTPUT_BYTES);
  return new Error(
    `OpenShell ${operation} failed with exit code ${result.exitCode}.${details ? ` ${details}` : ""}`,
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An unexpected OpenShell execution error occurred.";
}
