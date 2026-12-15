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

  const endpoint = toResponsesUrl(baseUrl);
  const tool = {
    type: "function",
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
  } as const;

  const input: Array<Record<string, unknown>> = [
    {
      role: "user",
      content:
        "Call get_document_info for the filename quarterly-report.pdf.",
    },
  ];

  const first = await responsesRequest(endpoint, apiKey, {
    model,
    input,
    tools: [tool],
    tool_choice: "required",
    max_output_tokens: 300,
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

  input.push({
    type: "function_call",
    call_id: toolCall.id,
    name: toolCall.function.name,
    arguments: toolCall.function.arguments,
  });
  input.push({
    type: "function_call_output",
    call_id: toolCall.id,
    output: JSON.stringify(toolResult),
  });

  const final = await responsesRequest(endpoint, apiKey, {
    model,
    input,
    max_output_tokens: 300,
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

async function responsesRequest(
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

  const output = Array.isArray(payload.output) ? payload.output : [];
  const toolCalls = output
    .filter(
      (item): item is Record<string, unknown> =>
        isObject(item) && item.type === "function_call",
    )
    .map((item) => ({
      id: typeof item.call_id === "string" ? item.call_id : "",
      function: {
        name: typeof item.name === "string" ? item.name : "",
        arguments:
          typeof item.arguments === "string" ? item.arguments : "{}",
      },
    }));
  const content = output
    .flatMap((item) =>
      isObject(item) && Array.isArray(item.content) ? item.content : [],
    )
    .filter(
      (item): item is Record<string, unknown> =>
        isObject(item) && item.type === "output_text",
    )
    .map((item) => (typeof item.text === "string" ? item.text : ""))
    .join("");

  return {
    ok: true as const,
    status: response.status,
    statusText: response.statusText,
    finishReason:
      typeof payload.status === "string" ? payload.status : null,
    content: content || null,
    toolCalls,
    assistantMessage: {} as Record<string, unknown>,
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

function toResponsesUrl(rawBaseUrl: string): string {
  const base = rawBaseUrl.trim().replace(/\/+$/u, "");
  if (/\/openai\/responses(?:\?|$)/iu.test(base)) return base;
  const url = new URL(base);
  url.pathname = url.pathname.replace(/\/+$/u, "").replace(/\/openai\/v1$/u, "/openai");
  if (!url.pathname.endsWith("/openai")) {
    url.pathname = "/openai";
  }
  url.pathname = `${url.pathname}/responses`;
  url.search = "?api-version=2025-04-01-preview";
  return url.toString();
}
