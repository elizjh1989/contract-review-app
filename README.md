# Contract Review App

A contract review web app built with plain HTML, CSS and JavaScript (no frameworks, no build step).
Upload a PDF contract, read it in the viewer, and ask questions about it in the assistant panel.
Answers come from an n8n agentic RAG workflow and show the contract clauses they rely on.

## Features

- **Three-zone workspace:** a navigation rail, a contract viewer that takes most of the width, and an assistant panel. The viewer and the chat scroll independently.
- **Contract viewer:** file header with name, size and a live status badge (Indexing, Indexed or Index failed), a toolbar with zoom (50%–200%), Reset and Open in new tab, and the PDF shown as a sheet on a desk.
- **Upload flow:** drag and drop or browse. The PDF is sent once to an ingestion webhook and the chat stays disabled until indexing succeeds. Replace or remove the contract from the rail.
- **Structured answers:** each reply shows the answer, then expandable **Sources** rows (numbered, with the exact clause text), then a collapsed **Show model reasoning** section. Sources and reasoning appear only when the response includes them.
- **Chat details:** suggested questions once a contract is indexed, a typing indicator, Enter to send and Shift+Enter for a new line, and a Retry button when a request fails.
- **Responsive:** side by side on desktop and tablet, and a Document / Assistant switcher on phones.

## Run it locally

1. Clone or download this repository.
2. Copy `config.example.js` to `config.js` and replace the placeholders with your own n8n webhook URLs:

   ```js
   window.APP_CONFIG = {
     INGEST_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-ingest-id",
     CHAT_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-chat-id",
     SUPABASE_URL: "https://your-project-ref.supabase.co",
     SUPABASE_ANON_KEY: "your-anon-or-publishable-key", // anon key only, never service_role
   };
   ```

   `config.js` is listed in `.gitignore`, so your URLs are never committed. Use the production URLs (`/webhook/`) with the workflow published, or the test URLs (`/webhook-test/`) after clicking **Execute workflow** in n8n for each request.
3. Open `index.html` in a browser (Chrome or Edge recommended for the built-in PDF viewer).
4. Upload a contract PDF, wait for "Contract indexed", then ask a question.

## Supabase (feedback and chat history)

Tables `feedback` (insert-only) and `chat_messages` with RLS enabled. Each browser signs in as an anonymous Supabase user, and `supabase/security.sql` makes every visitor see only their own chat history. **Run that file once** and turn on *Allow anonymous sign-ins* (Authentication → Sign In / Providers) first. Until then the app falls back to the plain anon key and the old open policies.

Each question/answer is saved silently after it is shown. The **Chat history** button lists saved contracts (newest first, exact counts from the `chat_contracts` view) and reopens their conversations. A contract's earlier messages are restored when you upload a file with the same name.

## n8n webhook requirements

The app uses two webhooks, and both must allow cross-origin requests (**Allowed Origins (CORS)** set to `*`, or your site's address).

**Ingestion webhook** (called once, right after a PDF is uploaded)

- accepts a **POST** with the PDF as binary form-data in a field named `data`, plus a `document_id` field (a SHA-256 fingerprint of the PDF). Use it to namespace the vector store so two users or tabs never see each other's contract
- replies with a success status once the contract is indexed. The chat stays disabled until it does. The store holds one contract at a time and is rewritten on every upload.

**Chat webhook** (called on every message)

- accepts a **POST** with multipart form data containing the question in `message` and the same `document_id` used at ingestion. Filter retrieval by it
- reads the question as `body.message` inside the workflow (for example `{{ $json.body.message }}`), not `chatInput`
- responds (via a Respond to Webhook node, with a `Content-Type: application/json` header) with JSON only, in exactly this shape:

  ```json
  {
    "response": "final answer based only on the contract",
    "citation": ["exact clause text with its section or page"],
    "reasoning": "1-2 sentences on how the citations support the response"
  }
  ```

If the contract doesn't contain the answer, `response` is "This information is not mentioned in the contract.", `citation` is `[]` and `reasoning` is `""`.

## Foundry agent and Netlify

The "Foundry Agent" option calls `/api/foundry`, a Netlify function (`netlify/functions/foundry.mjs`), so the Azure key stays on the server.

Set these in `.env` locally, and in Netlify's environment variables for the live site:

| Name | Value |
|---|---|
| `AZURE_API_KEY` | Your Foundry API key (secret) |
| `AZURE_AGENT_ENDPOINT` | The agent's endpoint URL |
| `APP_ACCESS_CODE` | A long code you choose. Visitors must enter it to use the agent (secret) |

To run locally: `node --env-file=.env dev-server.mjs`, then open http://localhost:8888. To test: `node --test test/*.mjs`.

On Netlify, the n8n and Supabase features also need `INGEST_WEBHOOK_URL`, `CHAT_WEBHOOK_URL`, `SUPABASE_URL` and `SUPABASE_ANON_KEY`. These four are visible to anyone who visits the site. An agent reply must finish within 60 seconds.

## Design

The interface follows a token-based design system: a deep blue navigation rail, a blue brand colour for actions, an orange accent used only for citation markers, Inter type, a 4px spacing grid, and 4/6/8/12px corner radii. The PDF sits in the browser's built-in viewer, so page thumbnails and page-number navigation are not available, and citations are not clickable because the workflow does not return page numbers.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Design tokens and styling for the three-zone workspace |
| `app.js` | Upload, indexing, PDF preview, zoom, and webhook chat logic |
| `supabase.js` | Minimal Supabase REST client (anonymous sign-in, 15 s timeout) |
| `supabase/security.sql` | One-time database migration: per-visitor history, size limits |
| `feedback.js` | Feedback dialog, validation and submit |
| `history.js` | Chat history panel |
| `config.example.js` | Template for your private `config.js` |
