import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import handler from "../netlify/functions/foundry.mjs";

const ENV = { AZURE_API_KEY: "test-key", AZURE_AGENT_ENDPOINT: "https://x.services.ai.azure.com/agents/a/v1/", APP_ACCESS_CODE: "open-sesame" };
let calls;

beforeEach(() => {
  Object.assign(process.env, ENV);
  calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response('{"ok":true}', { status: 200, headers: { "apim-request-id": "req-1" } });
  };
});

const request = (body = { content: "hi" }, code = "open-sesame", method = "POST") =>
  new Request("http://localhost/api/foundry", {
    method,
    headers: { "x-access-code": code },
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });

test("forwards the question with the server's key", async () => {
  const res = await handler(request({ content: "hi", model: "other", instructions: "x" }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-request-id"), "req-1");
  assert.equal(calls[0].url, "https://x.services.ai.azure.com/agents/a/v1/responses?api-version=2025-05-15-preview");
  assert.equal(calls[0].opts.headers["api-key"], "test-key");
  assert.deepEqual(JSON.parse(calls[0].opts.body), { input: [{ role: "user", content: "hi" }] });
});

test("rejects a wrong access code without calling Azure", async () => {
  assert.equal((await handler(request({ content: "hi" }, "nope"))).status, 401);
  assert.equal(calls.length, 0);
});

test("stays closed when a setting is missing", async () => {
  for (const name of Object.keys(ENV)) {
    Object.assign(process.env, ENV);
    delete process.env[name];
    assert.equal((await handler(request())).status, 503, name);
  }
  assert.equal(calls.length, 0);
});

test("rejects other methods and bad bodies", async () => {
  assert.equal((await handler(request(undefined, "open-sesame", "GET"))).status, 405);
  for (const body of ["not json", "null", {}, { content: "" }, { content: 5 }]) {
    assert.equal((await handler(request(body))).status, 400);
  }
  assert.equal((await handler(request({ content: "a".repeat(600001) }))).status, 413);
  assert.equal(calls.length, 0);
});

test("reports an unreachable agent", async () => {
  globalThis.fetch = async () => { throw new Error("boom"); };
  assert.equal((await handler(request())).status, 502);
});
