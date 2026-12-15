import "dotenv/config";
import { runModelToolTest } from "../server/toolTestService.js";

process.env.AZURE_FOUNDRY_MODEL ??= "gpt-5.2-codex";

try {
  const result = await runModelToolTest();
  console.log(JSON.stringify(result, null, 2));

  if (result.firstTurn.toolCall) {
    console.log(
      `PASS: The model emitted a tool call for ${result.firstTurn.toolCall.name}.`,
    );
  } else {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
