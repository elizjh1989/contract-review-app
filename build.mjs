// Copies only the app's own files into dist/, so local contracts and keys are never published.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const html = readFileSync("index.html", "utf8");
const assets = [...html.matchAll(/(?:src|href)="([\w-]+\.(?:js|css))(?:\?[^"]*)?"/g)].map((m) => m[1]);

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
for (const file of ["index.html", ...assets]) {
  if (file !== "config.js") cpSync(file, "dist/" + file);
}

// Browser settings. Everything here is visible to visitors, so no secret keys.
const names = ["INGEST_WEBHOOK_URL", "CHAT_WEBHOOK_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY"];
const settings = Object.fromEntries(names.map((n) => [n, process.env[n] || ""]));
writeFileSync("dist/config.js", "window.APP_CONFIG = " + JSON.stringify(settings) + ";\n");
