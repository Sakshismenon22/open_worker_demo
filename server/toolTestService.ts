export type ToolTestCall = {
  id: string;
  name: string;
  arguments: string;
  parsedArguments: unknown;
};

export type ToolTestResult = {
  model: string;
  
  firstTurn: {
    status: number;
    finishReason: string | null;
    content: string | null;
    toolCall?: ToolTestCall;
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

type ToolCall = {
  id: string;
  function: {
    name: string;
    arguments: string;
  };
};

export async function runModelToolTest(): Promise<ToolTestResult> {
  const apiKey = process.env.AZURE_FOUNDRY_API_KEY;
  const baseUrl = process.env.AZURE_FOUNDRY_BASE_URL;
  const model = process.env.AZURE_FOUNDRY_MODEL;

  if (!apiKey || !baseUrl || !model) {
    throw new Error(
      "Set AZURE_FOUNDRY_API_KEY, AZURE_FOUNDRY_BASE_URL, and AZURE_FOUNDRY_MODEL in .env.",
    );
  }

  const endpoint = toChatCompletionsUrl(baseUrl);
  const tool = {
    type: "function",
    function: {
      name: "get_document_info",
      description: "Get basic information about a local document.",
      parameters: {
        type: "object",
        properties: {
          filename: {
            type: "string",
            description: "Name of the document.",
          },
        },
        required: ["filename"],
        additionalProperties: false,
      },
    },
  } as const;

  const messages: Array<Record<string, unknown>> = [
    {
      role: "system",
      content:
        "You are a tool-testing assistant. If a function is available, call it when the user requests document information.",
    },
    {
      role: "user",
      content:
        "Call get_document_info for the filename quarterly-report.pdf.",
    },
  ];

  const first = await chatCompletions(endpoint, apiKey, {
    model,
    messages,
    tools: [tool],
    tool_choice: "required",
    max_tokens: 300,
  });
  if (!first.ok) {
    throw new Error(providerError("First tool-call turn", first));
  }

  const toolCall = first.toolCalls[0];
  if (!toolCall) {
    throw new Error(
      "The model accepted the request but did not emit a tool call.",
    );
  }

  let parsedArguments: unknown = {};
  try {
    parsedArguments = JSON.parse(toolCall.function.arguments);
  } catch {
    parsedArguments = {};
  }

  const filename =
    isObject(parsedArguments) && typeof parsedArguments.filename === "string"
      ? parsedArguments.filename
      : "quarterly-report.pdf";
  const toolResult = {
    filename,
    pageCount: 12,
    status: "ready",
  };

  messages.push(first.assistantMessage);
  messages.push({
    role: "tool",
    tool_call_id: toolCall.id,
    content: JSON.stringify(toolResult),
  });

  const final = await chatCompletions(endpoint, apiKey, {
    model,
    messages,
    max_tokens: 300,
  });
  if (!final.ok) {
    throw new Error(providerError("Tool-result turn", final));
  }

  return {
    model,
   
    firstTurn: {
      status: first.status,
      finishReason: first.finishReason,
      content: first.content,
      toolCall: {
        id: toolCall.id,
        name: toolCall.function.name,
        arguments: toolCall.function.arguments,
        parsedArguments,
      },
    },
    toolResult,
    finalTurn: {
      status: final.status,
      finishReason: final.finishReason,
      content: final.content,
    },
  };
}

async function chatCompletions(
  endpoint: string,
  apiKey: string,
  body: Record<string, unknown>,
) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    payload = { raw: text };
  }

  if (!response.ok) {
    return {
      ok: false as const,
      status: response.status,
      statusText: response.statusText,
      finishReason: null,
      content: null,
      toolCalls: [] as ToolCall[],
      assistantMessage: {} as Record<string, unknown>,
      error: payload.error ?? payload,
    };
  }

  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  const choice =
    choices.length > 0 && isObject(choices[0])
      ? choices[0]
      : {};
  const assistantMessage = isObject(choice.message) ? choice.message : {};
  const toolCalls = Array.isArray(assistantMessage.tool_calls)
    ? (assistantMessage.tool_calls as ToolCall[])
    : [];

  return {
    ok: true as const,
    status: response.status,
    statusText: response.statusText,
    finishReason:
      typeof choice.finish_reason === "string" ? choice.finish_reason : null,
    content:
      typeof assistantMessage.content === "string"
        ? assistantMessage.content
        : null,
    toolCalls,
    assistantMessage,
  };
}

function providerError(stage: string, response: {
  status: number;
  statusText: string;
  error: unknown;
}): string {
  return `${stage} failed (${response.status} ${response.statusText}): ${messageOf(response.error)}`;
}

function messageOf(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return "Unknown provider error";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toChatCompletionsUrl(rawBaseUrl: string): string {
  const base = rawBaseUrl.trim().replace(/\/+$/u, "");
  if (/\/chat\/completions$/iu.test(base)) return base;
  return `${base}/chat/completions`;
}
