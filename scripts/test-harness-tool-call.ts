import "dotenv/config";
import { OpenWorkerAdapter } from "../server/openworker/openworkerAdapter.js";

process.env.AZURE_FOUNDRY_MODEL ??= "gpt-5.2-codex";

const adapter = new OpenWorkerAdapter();

try {
  await adapter.initialize();
  const result = await adapter.runHarnessToolTest();
  console.log(JSON.stringify(result, null, 2));

  if (result.toolEvents.length > 0) {
    console.log("PASS: Harness emitted tool_started/tool_finished events.");
  } else if (result.providerDiagnostics.length > 0) {
    console.log(
      "PROVIDER RESULT: The request reached the provider but no tool event was emitted.",
    );
  } else {
    console.log("NO TOOL EVENT: The Harness run finished without tool events.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await adapter.shutdown();
}
