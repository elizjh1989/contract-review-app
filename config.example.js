// Copy this file to "config.js" and put your own n8n webhook URLs below.
// config.js is ignored by git so your URLs stay private.
window.APP_CONFIG = {
  // Ingestion webhook: receives the PDF once, right after upload
  INGEST_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-ingest-id",
  // Chat webhook: receives just the typed message, per turn
  CHAT_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-chat-id",
};
