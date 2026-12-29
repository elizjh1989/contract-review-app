// Local stand-in for Netlify: serves the app and runs the Foundry function.
// Usage: node --env-file=.env dev-server.mjs
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import handler from "./netlify/functions/foundry.mjs";

const TYPES = { html: "text/html", js: "text/javascript", css: "text/css" };

createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/api/foundry") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const out = await handler(new Request("http://localhost" + path, {
      method: req.method,
      headers: req.headers,
      body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
    }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(Buffer.from(await out.arrayBuffer()));
  }
  const name = path === "/" ? "index.html" : path.slice(1);
  try {
    if (!/^[\w-]+\.(html|js|css)$/.test(name) || name === "foundry-config.js") throw new Error();
    const file = readFileSync(new URL(name, import.meta.url));
    res.writeHead(200, { "Content-Type": TYPES[name.split(".").pop()] });
    res.end(file);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(8888, "127.0.0.1", () => console.log("http://localhost:8888"));
