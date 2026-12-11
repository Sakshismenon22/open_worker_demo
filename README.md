# OpenWorker Document Workspace

A local React/Vite dashboard with PDF summarisation and the original text-task workflow. PDF validation, extraction, and summarisation run in the Node server; the browser only calls this app's HTTP/SSE API.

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
- An OmniRoute API key, a running OmniRoute gateway, and a model ID supported by that gateway.
- NVIDIA OpenShell with a reachable gateway using the Docker runtime. On
  Windows, OpenShell currently runs through WSL 2 and Docker Desktop; this
  OpenShell deployment path is experimental.
- Text-based PDFs for the initial PDF workflow. OCR for scanned documents is not available.

## Setup

```powershell
npm install
Copy-Item .env.example .env
```

Set these values in `.env`:

```dotenv
OMNIROUTE_API_KEY=your-key
OMNIROUTE_BASE_URL=http://127.0.0.1:20128/v1
OPENWORKER_MODEL=openai/gpt-oss-120b
```

OmniRoute's default local gateway listens at `http://127.0.0.1:20128/v1`.
Change `OMNIROUTE_BASE_URL` if your gateway uses a different address, and set
`OPENWORKER_MODEL` to a concrete model ID supported by that gateway. The
example uses `openai/gpt-oss-120b`, verified with the Harness Responses API;
using an explicit ID avoids automatic routing to an incompatible provider.
Keep the API key only in the server-side `.env`; do not use a `VITE_` variable
for it.

Optional server-side PDF/model limits:

```dotenv
PDF_MAX_UPLOAD_BYTES=15728640
OPENWORKER_CONTEXT_TOKENS=8192
PDF_MODEL_REQUEST_TIMEOUT_MS=120000
PDF_PROCESSING_TIMEOUT_MS=1800000
```

`PDF_MAX_UPLOAD_BYTES` defaults to 15 MiB and is capped at 100 MiB. The PDF
limit is 70 pages. Set `OPENWORKER_CONTEXT_TOKENS` to a conservative context
window supported by the configured model; it defaults to 8192. Chunking
reserves context for the prompt and model output. Each model call has a
two-minute timeout by default, and a complete document workflow has a
30-minute timeout by default.

Install and start OpenShell using its
[official installation guide](https://docs.nvidia.com/openshell/latest/about/installation/).
On Windows, install Docker Desktop, enable its WSL 2 integration for your
Linux distribution, then install OpenShell inside that WSL distribution. Check
that `docker version` and `openshell status` work there before starting this
app. The Harness uses the OpenShell gateway selected by the OpenShell CLI
configuration; it does not start a generic Docker container itself.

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
- Harness state is stored in `.openworker-state-openshell/` to preserve
  existing durable state. The previous `.openworker-state/` directory remains
  untouched.
- The embedded Harness starts with its native sandbox disabled. The analytics
  tool separately provisions a task-scoped OpenShell sandbox for Python;
  OmniRoute model requests and agent execution remain in the trusted embedded
  Harness runtime and are not redirected to NVIDIA NIM.
- Both agents can call `analytics.execute_python` for source-scoped analysis.
  The PDF agent invokes it for numerical or statistical work requested in the
  optional PDF instruction field, not for a standard summary.
- OpenShell applies the gateway's active policy to sandboxed tool execution.
  With no custom/global policy, its restrictive default gives the workload
  read-write access to its working directory and `/tmp`, read-only access to
  required system paths, and no outbound network access. The model connection
  is made by the trusted Harness process, so the sandbox does not need
  OmniRoute network access.
- Model-facing PDF search is disabled during summarisation. The separate
  Document Search panel still searches the active upload's extracted text in
  this Node.js application and does not access the filesystem or network.
- The text and PDF agents can call `analytics.execute_python`. On its first
  invocation for a task, the server creates a detached `python:3.12-slim`
  OpenShell sandbox with 1 CPU and 512 MiB of memory. It passes only that task's
  source text or extracted PDF pages to Python as the `data` variable. The
  generated Python code is limited to 16 KiB, input data to 4 MiB, execution to
  30 seconds, and combined command output to 16 KiB. No model credentials are
  passed to the sandbox.
- The Harness agent loop and model requests remain in the trusted Node/Harness
  runtime; only the explicitly invoked Python analytics code runs in the
  OpenShell sandbox. The app requests sandbox deletion when the task completes,
  fails, or is cancelled. If analytics is never invoked, no sandbox is created.
  Sandbox creation, execution output, and cleanup events appear in the task
  activity log when the agent invokes analytics. A standard summary with no
  additional analysis request does not create a sandbox.
  On Windows, the CLI runs through WSL distribution `Ubuntu` by default; set
  `OPENWORKER_OPENSHELL_WSL_DISTRO` if OpenShell is installed in another
  distribution.

## PDF summarisation workflow

1. Choose **PDF summariser**, then drag-and-drop or browse for a PDF.
2. The server checks the PDF signature and structure, rejects unreadable,
   encrypted, empty, oversized, or over-70-page documents, and extracts text
   page by page. A PDF with no extractable text receives an explicit OCR-not-
   available message. Pages with no text are identified in the report.
3. Use **Document Search** to find literal keywords in the extracted text and
   inspect matching passages with their original page numbers. Search is
   available while the validated upload is active; text is cleared after a
   summary attempt.
4. Optionally enter a calculation or analysis request; leave it blank for a
   standard summary. After successful validation, select **Summarise PDF**.
   Text is split using
   a conservative token estimate and the configured model context window. The
   Harness processes chunks sequentially, then consolidates the chunk summaries
   before generating a paraphrased report of up to 250 words. Its headings are
   selected to fit the document rather than following a fixed template. The
   PDF agent uses the temporary OpenShell Python sandbox when the request calls
   for numerical or statistical analysis. It does not call document search;
   use the separate **Document Search** panel to find passages manually.
   Browse the report tabs to inspect sections.
5. Follow real server processing stages and SDK events in the live activity
   panel. Copy the report or download it as a PDF. Use **Summarise another
   document** to clear the current workspace.

The upload endpoint keeps the PDF in request memory only; extracted text is
kept in memory only until processing completes, or for up to 15 minutes while
waiting for a summary. Completed in-memory report records expire after one
hour. The Harness maintains its own session state in
`.openworker-state-openshell` as described above. No uploaded PDF is written
to a temporary file or logged by the app.

The server exposes:

- `POST /api/pdf/uploads` — upload, validate, and extract a PDF.
- `POST /api/pdf/uploads/:uploadId/search` — search a validated upload for
  literal keywords and return matching excerpts with page numbers.
- `DELETE /api/pdf/uploads/:uploadId` — discard a validated upload.
- `POST /api/pdf/uploads/:uploadId/summary` — start its Harness summary job.
- `GET /api/pdf/summaries/:runId/status` and `/events` — processing status and
  Server-Sent Events.
- `GET /api/pdf/summaries/:runId` — retrieve the completed report.
- `GET /api/pdf/summaries/:runId/download` — download the report as a PDF.
- `DELETE /api/pdf/summaries/:runId` — interrupt a running summary.

## SDK integration

`server/openworker/openworkerAdapter.ts` is the only module that directly calls the Harness SDK. It starts the Harness, configures OmniRoute's OpenAI-compatible Responses endpoint with a server-side environment credential, registers the sandbox analytics tool, and creates separate text-task and PDF agents. Manual PDF search is handled by the PDF service against only the active upload's extracted text; it returns bounded excerpts with page numbers and has no filesystem or network access. Each prompt gets a fresh session/run, whose events and result are consumed by the server; cancellation uses the session API. The browser-side adapter in `src/lib/openworker/openworkerAdapter.ts` only talks to this app's API.

The Harness starts with native sandboxing disabled; the analytics tool
separately provisions a task-scoped Python sandbox through the OpenShell CLI
and requests its deletion during task cleanup. OpenShell's gateway owns the
container runtime and active filesystem/network policy. The model loop, model
requests, and PDF search callback remain in the trusted Node/Harness process.
Review the active OpenShell policy on the gateway before relying on it in a
deployment.

PDF extraction uses PDF.js on the server with PDF JavaScript evaluation
disabled. The report download is generated locally by PDFKit; neither step adds
another model provider or calls an external PDF service. The browser never
receives the OmniRoute API key.

To support webpage automation later, configure a trusted browser-capable MCP server and explicitly register/select its documented tools. This demo intentionally does not invent a browser API or connect to an unspecified MCP service.

## Quality checks

```powershell
npm run lint
npm run format:check
npm run build
npm test
```
