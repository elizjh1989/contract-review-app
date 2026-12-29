// Calls the Azure AI Foundry agent so the key never reaches the browser.
// Needs AZURE_API_KEY, AZURE_AGENT_ENDPOINT and APP_ACCESS_CODE.
import { createHash, timingSafeEqual } from "node:crypto";

const API_VERSION = "2025-05-15-preview";
const MAX_CHARS = 600000;

export const config = {
  path: "/api/foundry",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

const reply = (status, error) => Response.json({ error }, { status });
const digest = (value) => createHash("sha256").update(value).digest();

export default async function handler(req) {
  const { AZURE_API_KEY: key, AZURE_AGENT_ENDPOINT: endpoint, APP_ACCESS_CODE: code } = process.env;
  if (req.method !== "POST") return reply(405, "Use POST.");
  if (!key || !endpoint || !code) return reply(503, "The server isn't set up.");
  if (!timingSafeEqual(digest(req.headers.get("x-access-code") || ""), digest(code))) {
    return reply(401, "Wrong access code.");
  }
  const content = (await req.json().catch(() => null))?.content;
  if (typeof content !== "string" || !content) return reply(400, "Send a question.");
  if (content.length > MAX_CHARS) return reply(413, "The contract is too long to send.");

  try {
    // Only the question is forwarded: the agent keeps its own model and instructions.
    const res = await fetch(endpoint.replace(/\/+$/, "") + "/responses?api-version=" + API_VERSION, {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": key },
      body: JSON.stringify({ input: [{ role: "user", content }] }),
    });
    return new Response(await res.text(), {
      status: res.status,
      headers: {
        "Content-Type": "application/json",
        "x-request-id": res.headers.get("apim-request-id") || res.headers.get("x-request-id") || "",
      },
    });
  } catch {
    return reply(502, "Couldn't reach the Foundry agent.");
  }
}
