# Contract Review App

A simple contract review prototype built with plain HTML, CSS and JavaScript (no frameworks, no build step).
Upload a PDF contract, read it on the left, and ask questions about it in the chat on the right.
Answers come from an n8n workflow and include the supporting contract clauses.

## Features

- **Three-zone workspace:** navigation rail, a dominant contract viewer with its own header and toolbar, and an assistant panel, each scrolling independently
- **PDF upload:** drag and drop or browse, with zoom controls (50%–200%) and a replace/remove option
- **Chat with your contract:** sends the uploaded PDF and your question to an n8n webhook
- **Cited answers:** shows the answer, the contract clauses that support it, and a short reasoning note
- **Suggested questions** to get started, a typing indicator, and clear error messages

## Run it locally

1. Clone or download this repository.
2. Copy `config.example.js` to `config.js` and replace the placeholders with your own n8n webhook URLs:

   ```js
   window.APP_CONFIG = {
     INGEST_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-ingest-id",
     CHAT_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-chat-id",
   };
   ```

   `config.js` is listed in `.gitignore`, so your URL is never committed.
3. Open `index.html` in a browser (Chrome or Edge recommended for the built-in PDF viewer).
4. Upload a contract PDF, type a question and click **Send**.

## n8n webhook requirements

The app uses two webhooks, and both must allow cross-origin requests (**Allowed Origins (CORS)** set to `*`, or your site's address).

**Ingestion webhook** (called once, right after a PDF is uploaded)

- accepts a **POST** with the PDF as binary form-data in a field named `data`
- replies with a success status once the contract is indexed. The chat stays disabled until it does. The store holds one contract at a time and is rewritten on every upload.

**Chat webhook** (called on every message)

- accepts a **POST** with multipart form data containing only the question in a field named `message`
- responds (via a Respond to Webhook node) with JSON only, in exactly this shape:

  ```json
  {
    "response": "final answer based only on the contract",
    "citation": ["exact clause text with its section or page"],
    "reasoning": "1-2 sentences on how the citations support the response"
  }
  ```

If the contract doesn't contain the answer, `response` is "This information is not mentioned in the contract.", `citation` is `[]` and `reasoning` is `""`.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Design tokens and styling (three-zone workspace) |
| `app.js` | Upload, PDF preview, zoom and webhook chat logic |
| `config.example.js` | Template for your private `config.js` |
