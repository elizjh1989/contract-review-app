// Copy this file to "config.js" and fill in your own values.
// config.js is ignored by git so your URLs stay private.
window.APP_CONFIG = {
  // Ingestion webhook: receives the PDF once, right after upload
  INGEST_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-ingest-id",
  // Chat webhook: receives just the typed message, per turn
  CHAT_WEBHOOK_URL: "https://your-instance.app.n8n.cloud/webhook/your-chat-id",
  // Supabase: project URL and the anon / publishable key ONLY.
  // Never put a service_role key in frontend code.
  SUPABASE_URL: "https://your-project-ref.supabase.co",
  SUPABASE_ANON_KEY: "your-anon-or-publishable-key",
};
