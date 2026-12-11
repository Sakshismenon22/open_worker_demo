import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SandboxedAnalyticsSession,
  type OpenShellCommandRunner,
} from "./sandboxAnalytics.js";
import type {
  SandboxAnalyticsData,
  SandboxExecutionResult,
} from "../lib/types.js";

test("creates on first execution, passes task data, then deletes the sandbox", async () => {
  const calls: Array<{ args: string[]; input: string | undefined }> = [];
  const runCommand: OpenShellCommandRunner = async (args, input) => {
    calls.push({ args, input });
    if (args[1] === "exec") {
      return { exitCode: 0, stdout: "count=3\n", stderr: "" };
    }
    return { exitCode: 0, stdout: "", stderr: "" };
  };
  const data: SandboxAnalyticsData = {
    kind: "text",
    sourceText: "red, blue, red",
  };
  const results: SandboxExecutionResult[] = [];
  const created: string[] = [];
  const session = new SandboxedAnalyticsSession(
    data,
    (result) => results.push(result),
    runCommand,
    (sandboxName) => created.push(sandboxName),
  );

  assert.equal(session.sandboxName.startsWith("ana-"), true);
  const result = await session.executePython(
    "print(data['sourceText'].count('red'))",
  );

  assert.deepEqual(
    calls.map(({ args }) => args[1]),
    ["create", "exec"],
  );
  assert.deepEqual(JSON.parse(calls[1]?.input ?? "{}"), {
    code: "print(data['sourceText'].count('red'))",
    data,
  });
  assert.equal(result.status, "completed");
  assert.equal(result.stdout, "count=3\n");
  assert.deepEqual(created, [session.sandboxName]);
  assert.deepEqual(results, [result]);
  assert.equal(await session.dispose(), true);
  assert.equal(calls[2]?.args[1], "delete");
});

test("does not create or report deletion for a task that never runs analytics", async () => {
  let commandCount = 0;
  const created: string[] = [];
  const session = new SandboxedAnalyticsSession(
    { kind: "text", sourceText: "unused" },
    () => {},
    async () => {
      commandCount += 1;
      return { exitCode: 0, stdout: "", stderr: "" };
    },
    (sandboxName) => created.push(sandboxName),
  );

  assert.equal(await session.dispose(), false);
  await assert.rejects(
    session.executePython("print('late')"),
    /already been deleted/u,
  );
  assert.equal(commandCount, 0);
  assert.deepEqual(created, []);
});

test("records failed Python exits and still deletes the sandbox", async () => {
  const results: SandboxExecutionResult[] = [];
  const runCommand: OpenShellCommandRunner = async (args) =>
    args[1] === "exec"
      ? { exitCode: 1, stdout: "", stderr: "ValueError: bad input" }
      : { exitCode: 0, stdout: "", stderr: "" };
  const session = new SandboxedAnalyticsSession(
    { kind: "pdf", pages: [{ pageNumber: 1, text: "example" }] },
    (result) => results.push(result),
    runCommand,
  );

  const result = await session.executePython("raise ValueError('bad input')");
  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /ValueError/u);
  assert.equal(results.length, 1);
  assert.equal(await session.dispose(), true);
});

test("rejects oversized analytics data before invoking OpenShell", async () => {
  let commandCount = 0;
  const session = new SandboxedAnalyticsSession(
    { kind: "text", sourceText: "x".repeat(4 * 1024 * 1024 + 1) },
    () => {},
    async () => {
      commandCount += 1;
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  );

  await assert.rejects(
    session.executePython("print(len(data['sourceText']))"),
    /sandbox analytics limit/u,
  );
  assert.equal(commandCount, 0);
  assert.equal(await session.dispose(), false);
});
