# OpenWorker Task Demo

A local React/Vite dashboard for running a text-processing task with the official OpenWorker Harness SDK. The task runs in a Node server; the browser only calls this app's HTTP/SSE API.

## Why the task accepts text instead of a URL

The requested Panel SDK page links to OpenWorker's Harness SDK documentation. The documented Web app track starts a server-side Harness, creates an agent/session, sends text or attachments, and streams a run. The SDK supports MCP integrations, but the documentation does not provide a built-in browser or webpage-fetch tool or a standard browser event set. This demo therefore follows the closest documented, tool-free flow: provide source text and an instruction, then stream a concise Markdown summary. It does not claim to fetch or inspect a URL.

References:

- [OpenWorker Web app guide](https://openworker.com/docs/sdk/server/)
- [SDK versions and installation](https://openworker.com/docs/sdk/releases/)
- [Models and credentials](https://openworker.com/docs/sdk/providers/)
- [Streaming and cancellation](https://openworker.com/docs/sdk/streaming/)
- [Tools and MCP](https://openworker.com/docs/sdk/tools/)

## Requirements

- Node.js 22.12 or later (the SDK supports Node.js 20+, while the complete Web example requires 22.12+).
- A Groq API key and a model ID available to that key.

## Setup

```powershell
npm install
Copy-Item .env.example .env
```

Set these values in `.env`:

```dotenv
GROQ_API_KEY=your-key
OPENWORKER_MODEL=your-exact-model-id
```

Then start the app:

```powershell
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Node API listens on `http://127.0.0.1:4352`.

## Production build

```powershell
npm run build
$env:NODE_ENV = "production"
npm start
```

The production server serves the built UI and API on `http://127.0.0.1:4352`. It binds to loopback and has no authentication; do not expose it directly to a network. Add application authentication and authorization before any shared or public deployment. Keep `.env` private and never place provider credentials in Vite variables or browser code.

## Behavior

- Each task gets a fresh SDK session and a unique SDK run ID.
- The backend rejects concurrent runs, validates the instruction and source text, and caps combined input at 30,000 UTF-8 bytes.
- Worker events are streamed over Server-Sent Events. Event timestamps are the server's receipt times; the SDK journal event ID is preserved in each event ID.
- Cancel calls the SDK's `session.cancel()`. Reset clears the displayed task and its in-memory event record; a later task creates a new session. It does not delete durable Harness history.
- SDK state is stored in `.openworker-state/`.
- The agent has no tools. The event panel still displays the actual SDK event stream, including tool summaries if the selected runtime ever emits them.

## SDK integration

`server/openworker/openworkerAdapter.ts` is the only module that directly calls the Harness SDK. It starts the Harness, configures Groq's OpenAI-compatible Chat Completions endpoint with a server-side environment credential, creates a tool-free agent, starts a new session/run, consumes the documented run event stream, reads the final result, and cancels through the session API. Inline comments link those choices to the official documentation. The browser-side adapter in `src/lib/openworker/openworkerAdapter.ts` only talks to this app's API.

To support webpage automation later, configure a trusted browser-capable MCP server and explicitly register/select its documented tools. This demo intentionally does not invent a browser API or connect to an unspecified MCP service.

## Quality checks

```powershell
npm run lint
npm run format:check
npm run build
```
