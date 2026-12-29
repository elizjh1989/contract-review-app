// Asks the Azure AI Foundry agent through our server function (netlify/functions/foundry.mjs).
// The key and endpoint stay on the server.
(function () {
  const TIMEOUT_MS = 65000; // Netlify stops a function after 60 seconds
  const CODE_KEY = "foundry-access-code";

  // Asked once per browser tab.
  function accessCode() {
    let code = sessionStorage.getItem(CODE_KEY);
    if (!code) {
      code = (window.prompt("Enter the access code for the Foundry agent") || "").trim();
      if (code) sessionStorage.setItem(CODE_KEY, code);
    }
    return code;
  }

  function failure(message, trace) {
    const err = new Error(message);
    err.trace = trace;
    return err;
  }

  // One agent run. `withContract` adds the uploaded PDF's text to the question.
  async function call(question, withContract) {
    const notSent = (err) => Object.assign(err, { notSent: true });
    const code = accessCode();
    if (!code) throw notSent(new Error("An access code is needed to use the Foundry agent."));
    let content = question;
    let sent = "none sent";
    if (withContract) {
      const pdf = await window.PdfView.getText().catch((err) => { throw notSent(err); });
      content = "CONTRACT TEXT:\n" + pdf.text + "\n\nQUESTION: " + question;
      sent = pdf.pages + " pages, " + pdf.chars.toLocaleString() + " chars";
    }

    const started = performance.now();
    let res;
    try {
      res = await fetch("/api/foundry", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-access-code": code },
        body: JSON.stringify({ content }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw failure(err.name === "TimeoutError"
        ? "The Foundry agent took too long to answer."
        : "Couldn't reach the Foundry agent. The request didn't get through.");
    }
    const body = await res.json().catch(() => null);
    const trace = {
      "HTTP status": String(res.status),
      "Latency": ((performance.now() - started) / 1000).toFixed(1) + " s",
      "Contract text": sent,
    };
    if (res.status === 401) sessionStorage.removeItem(CODE_KEY);
    if (!res.ok) {
      const reason = body && typeof body.error === "string" ? " " + body.error : "";
      throw failure("Couldn't reach the Foundry agent (HTTP " + res.status + ")." + reason, trace);
    }

    const output = Array.isArray(body && body.output) ? body.output : [];
    const text = output
      .filter((item) => item.type === "message")
      .flatMap((item) => item.content || [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text)
      .join("\n") || (body && body.output_text) || "";
    const usage = (body && body.usage) || {};
    trace["Tokens"] = usage.total_tokens
      ? usage.total_tokens + " (" + usage.input_tokens + " in, " + usage.output_tokens + " out)"
      : "not reported";
    trace["Response id"] = (body && body.id) || "not reported";
    trace["Request id"] = res.headers.get("x-request-id") || "not reported";
    if (!text) throw failure("The Foundry agent returned no answer.", trace);
    // Strip file-search citation markers such as 【4:0†source】.
    return { text: text.replace(/【[^】]*】/g, ""), trace, output };
  }

  // Parse a JSON object, also when it is wrapped in ``` fences.
  function parseJson(text) {
    try {
      const value = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
      return value && typeof value === "object" ? value : null;
    } catch (_) {
      return null;
    }
  }

  // A chat question, shaped like the n8n answers: { response, citation[], reasoning }.
  async function ask(question, hasPdf) {
    const { text, trace } = await call(question, hasPdf);
    const json = parseJson(text);
    const data = json && typeof json.response === "string" ? json : { response: text };
    return {
      response: data.response,
      citation: Array.isArray(data.citation) ? data.citation.filter((c) => typeof c === "string") : [],
      reasoning: typeof data.reasoning === "string" ? data.reasoning : "",
      trace,
    };
  }

  const SAVE_PROMPT =
    "Extract the contract name, service provider, customer, start date and end date (YYYY-MM-DD) " +
    "from the contract text, then save them using insertContractDetails with the fields contract_name, " +
    "service_provider, customer, start_date and end_date. Omit any field that isn't in the contract " +
    "instead of sending an empty string. Call the tool once. Reply with only this JSON: " +
    '{"saved": true or false, "contract_name": "", "service_provider": "", "customer": "", "start_date": "", "end_date": ""}';

  // Ask the agent to save the contract's details with its own tool.
  async function saveDetails() {
    const { text, trace, output } = await call(SAVE_PROMPT, true);
    const values = parseJson(text);
    // Don't trust the words alone: the run must also show a tool call.
    // Azure reports the tool as an "mcp_call" named <tool>___insertContractDetails.
    const usedTool = output.some(
      (item) => /insertContractDetails/.test(item.name || "") && item.status === "completed" && !item.error);
    return { values, text, trace, confirmed: usedTool && !!values && values.saved === true };
  }

  // Collapsible receipt shown under Foundry results.
  function traceElement(trace) {
    const details = document.createElement("details");
    details.className = "reasoning trace";
    const summary = document.createElement("summary");
    summary.textContent = "Trace";
    const list = document.createElement("dl");
    Object.entries(trace).forEach(([key, value]) => {
      const dt = document.createElement("dt");
      dt.textContent = key;
      const dd = document.createElement("dd");
      dd.textContent = value;
      list.append(dt, dd);
    });
    details.append(summary, list);
    return details;
  }

  window.Foundry = { configured: true, ask, saveDetails, traceElement };
})();
