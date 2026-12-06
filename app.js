(function () {
  // Webhook URLs live in config.js (not committed to git).
  const CONFIG = window.APP_CONFIG || {};
  const INGEST_URL = CONFIG.INGEST_WEBHOOK_URL || ""; // takes the PDF once, after upload
  const CHAT_URL = CONFIG.CHAT_WEBHOOK_URL || ""; // takes just the message, per turn
  const ZOOM_MIN = 0.5;
  const ZOOM_MAX = 2;
  const ZOOM_STEP = 0.25;

  const $ = (id) => document.getElementById(id);
  const dropzone = $("dropzone");
  const fileInput = $("file-input");
  const frame = $("pdf-frame");
  const viewer = $("pdf-viewer");
  const errorEl = $("upload-error");
  const clearBtn = $("clear-btn");
  const toolbar = $("toolbar");
  const zoomIn = $("zoom-in");
  const zoomOut = $("zoom-out");
  const zoomReset = $("zoom-reset");
  const zoomLabel = $("zoom-label");
  const form = $("chat-form");
  const input = $("chat-input");
  const messages = $("messages");
  const suggestions = $("suggestions");
  const docHeader = $("doc-header");
  const fileName = $("file-name");
  const fileMeta = $("file-meta");
  const docStatus = $("doc-status");
  const aiStatus = $("ai-status");
  const openTab = $("open-tab");
  const frontDoor = $("front-door");
  const chatEmpty = $("chat-empty");
  const uploadBtn = $("upload-btn");
  const workspace = document.querySelector(".workspace");

  const sendBtn = form.querySelector("button[type=submit]");

  let objectUrl = null;
  let currentFile = null;
  let busy = false;
  let ready = false; // true once the contract has been ingested successfully
  let ingestId = 0; // identifies the latest upload so stale results are ignored
  let ingestFailed = false; // presentation only: drives the status badges
  let asked = false; // presentation only: suggestions disappear after the first question
  let zoom = 1;

  function setBadge(el, label, kind) {
    el.textContent = label;
    el.className = "badge" + (kind ? " badge--" + kind : "");
  }

  // Status badges mirror the real upload / indexing / chat state.
  function refreshStatus() {
    if (!currentFile) {
      setBadge(docStatus, "", "");
      setBadge(aiStatus, "Upload a contract first", "");
    } else if (ingestFailed) {
      setBadge(docStatus, "Index failed", "danger");
      setBadge(aiStatus, "Not ready", "danger");
    } else if (!ready) {
      setBadge(docStatus, "Indexing…", "info");
      setBadge(aiStatus, "Indexing…", "info");
    } else {
      setBadge(docStatus, "Indexed", "success");
      if (busy) setBadge(aiStatus, "Thinking…", "info");
      else setBadge(aiStatus, "Ready", "success");
    }
  }

  function updateChatState() {
    const enabled = ready && !busy;
    input.disabled = !ready;
    sendBtn.disabled = !enabled;
    suggestions.hidden = !ready || asked; // only offered once a contract is indexed
    suggestions.querySelectorAll("button").forEach((b) => (b.disabled = !enabled));
    input.placeholder = ready
      ? "Ask a question about the contract…"
      : "Upload a contract to start chatting";
    refreshStatus();
  }

  // Grow the composer with its content (up to about six lines).
  function autosize() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 144) + "px";
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function formatSize(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function applyZoom() {
    // Render the viewer at 1/zoom of the frame size, then scale it, so the
    // PDF viewer's own scrolling keeps working at every zoom level.
    viewer.style.width = 100 / zoom + "%";
    viewer.style.height = 100 / zoom + "%";
    viewer.style.transform = "scale(" + zoom + ")";
    zoomLabel.textContent = Math.round(zoom * 100) + "%";
    zoomOut.disabled = zoom <= ZOOM_MIN;
    zoomIn.disabled = zoom >= ZOOM_MAX;
  }

  function setZoom(value) {
    zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
    applyZoom();
  }

  function loadFile(file) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showError("Please upload a PDF file.");
      return;
    }
    showError("");
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    currentFile = file;
    viewer.src = objectUrl;
    frame.hidden = false;
    frontDoor.hidden = true;
    toolbar.hidden = false;
    docHeader.hidden = false;
    clearBtn.hidden = false;
    loadPriorHistory(contractName());
    fileName.textContent = file.name;
    fileName.title = file.name;
    fileMeta.textContent = "PDF · " + formatSize(file.size);
    openTab.href = objectUrl;
    uploadBtn.title = uploadBtn.ariaLabel = "Replace contract";
    setZoom(1);
    ingest(file);
  }

  // Send the PDF once to the ingestion webhook (binary form-data, field "data").
  async function ingest(file) {
    const id = ++ingestId;
    ready = false;
    ingestFailed = false;
    updateChatState();
    const status = addMessage("Indexing contract…", "notice");
    status.classList.add("indexing");

    try {
      if (!INGEST_URL) {
        throw new Error("No ingestion webhook URL set. Copy config.example.js to config.js and add your URLs.");
      }
      const body = new FormData();
      body.append("data", file, file.name);
      const res = await fetch(INGEST_URL, { method: "POST", body });
      if (!res.ok) throw new Error("Indexing failed (HTTP " + res.status + ").");
      if (id !== ingestId) return status.remove(); // a newer upload replaced this one
      status.classList.remove("indexing");
      status.textContent = "Contract indexed — ask a question";
      ready = true;
    } catch (err) {
      status.remove();
      if (id !== ingestId) return;
      ingestFailed = true;
      const failed = err instanceof TypeError
        ? "Couldn't reach the indexing webhook. Check your connection and that the n8n workflow is listening, then upload the contract again."
        : err.message + " Please upload the contract again.";
      addMessage(failed, "error");
    } finally {
      if (id === ingestId) {
        updateChatState();
        if (ready) input.focus();
      }
    }
  }

  function clearFile() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    currentFile = null;
    ingestId++; // discard any ingestion still in flight
    ready = false;
    ingestFailed = false;
    updateChatState();
    viewer.removeAttribute("src");
    frame.hidden = true;
    frontDoor.hidden = false;
    toolbar.hidden = true;
    docHeader.hidden = true;
    clearBtn.hidden = true;
    openTab.removeAttribute("href");
    uploadBtn.title = uploadBtn.ariaLabel = "Upload contract";
    fileInput.value = "";
  }

  fileInput.addEventListener("change", () => loadFile(fileInput.files[0]));
  clearBtn.addEventListener("click", clearFile);
  zoomIn.addEventListener("click", () => setZoom(zoom + ZOOM_STEP));
  zoomOut.addEventListener("click", () => setZoom(zoom - ZOOM_STEP));
  zoomReset.addEventListener("click", () => setZoom(1));

  // Keyboard access for the label-based upload controls.
  [dropzone, uploadBtn].forEach((el) =>
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput.click();
      }
    })
  );

  // Mobile: switch between the document and the assistant.
  document.querySelectorAll(".switcher__btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      workspace.dataset.view = btn.dataset.view;
      document.querySelectorAll(".switcher__btn").forEach((b) =>
        b.setAttribute("aria-pressed", String(b === btn))
      );
    })
  );

  ["dragenter", "dragover"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    })
  );
  dropzone.addEventListener("drop", (e) => loadFile(e.dataTransfer.files[0]));

  // `container` defaults to the live chat; the history views pass their own.
  function addMessage(text, who, container) {
    const el = document.createElement("div");
    el.className = "msg " + who;
    el.textContent = text;
    if (!container) chatEmpty.hidden = true;
    const target = container || messages;
    target.appendChild(el);
    target.scrollTop = target.scrollHeight;
    return el;
  }

  const CHEVRON =
    '<svg class="source__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  // Assistant reply: answer, then sources and reasoning as separate blocks.
  // Text is always inserted with textContent (never innerHTML).
  function addAssistantReply(data, container) {
    const el = document.createElement("div");
    el.className = "msg bot reply";

    const mark = document.createElement("span");
    mark.className = "ai-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/></svg>';
    el.appendChild(mark);

    const answer = document.createElement("div");
    answer.className = "reply-answer";
    answer.textContent = data.response;
    el.appendChild(answer);

    if (data.citation.length) {
      const block = document.createElement("div");
      block.className = "reply-block";
      const label = document.createElement("div");
      label.className = "reply-label";
      label.textContent = "Sources (" + data.citation.length + ")";
      block.appendChild(label);

      data.citation.forEach((c, i) => {
        const source = document.createElement("div");
        source.className = "source";

        const row = document.createElement("button");
        row.type = "button";
        row.className = "source__row";
        const open = data.citation.length === 1; // a single source starts expanded
        row.setAttribute("aria-expanded", String(open));

        const idx = document.createElement("span");
        idx.className = "source__idx";
        idx.textContent = String(i + 1);
        const preview = document.createElement("span");
        preview.className = "source__preview";
        preview.textContent = c;
        row.append(idx, preview);
        row.insertAdjacentHTML("beforeend", CHEVRON);

        const body = document.createElement("div");
        body.className = "source__body";
        body.textContent = c;
        body.hidden = !open;

        row.addEventListener("click", () => {
          const next = row.getAttribute("aria-expanded") !== "true";
          row.setAttribute("aria-expanded", String(next));
          body.hidden = !next;
        });

        source.append(row, body);
        block.appendChild(source);
      });
      el.appendChild(block);
    }

    if (data.reasoning) {
      const block = document.createElement("div");
      block.className = "reply-block";
      const details = document.createElement("details");
      details.className = "reasoning";
      const summary = document.createElement("summary");
      summary.textContent = "Show model reasoning";
      const p = document.createElement("div");
      p.className = "reasoning__text";
      p.textContent = data.reasoning;
      details.append(summary, p);
      block.appendChild(details);
      el.appendChild(block);
    }

    const target = container || messages;
    target.appendChild(el);
    target.scrollTop = target.scrollHeight;
  }

  // ---------- Supabase: contract name, saving, prior history ----------
  // Contract name = uploaded file name without extension, trimmed.
  function contractName() {
    const name = currentFile ? currentFile.name.replace(/\.[^./\\]+$/, "").trim() : "";
    return name || "Untitled contract";
  }

  // Fire-and-forget: never awaited by the chat, never shown to the user.
  function saveChat(name, question, data) {
    try {
      Promise.resolve(
        window.SB.insert("chat_messages", {
          contract_name: name,
          question: question,
          response: data.response,
          citation: data.citation.length ? data.citation : null,
          reasoning: data.reasoning || null,
        }, "save")
      ).catch((err) => console.warn("Chat history not saved:", err));
    } catch (err) {
      console.warn("Chat history not saved:", err);
    }
  }

  // Render rows from `chat_messages` as live-looking question/answer pairs.
  function renderRows(rows, container) {
    rows.forEach((r) => {
      addMessage(r.question, "user", container);
      addAssistantReply(
        { response: r.response, citation: r.citation || [], reasoning: r.reasoning || "" },
        container
      );
    });
  }

  let historyBlock = null; // holds prior messages at the top of the live chat
  let historyFor = null; // contract name whose history is already in the chat

  // When a contract is opened, bring back its earlier conversation.
  async function loadPriorHistory(name) {
    if (name === historyFor) return; // this session's messages are already shown
    historyFor = name;
    if (historyBlock) historyBlock.remove();
    const block = (historyBlock = document.createElement("div"));
    block.className = "history-block";
    messages.insertBefore(block, chatEmpty.nextSibling);
    try {
      const rows = await window.SB.select(
        "chat_messages",
        "select=question,response,citation,reasoning,created_at&contract_name=eq." +
          encodeURIComponent(name) + "&order=created_at.desc&limit=200",
        "history"
      );
      if (block !== historyBlock || !rows.length) return block.remove();
      chatEmpty.hidden = true;
      rows.reverse();
      addMessage("Earlier conversation about this contract", "notice", block);
      renderRows(rows, block);
      addMessage("New session", "notice", block);
      messages.scrollTop = messages.scrollHeight;
    } catch (err) {
      console.warn("Could not load prior chat history:", err);
      if (block === historyBlock) block.remove();
      historyFor = null; // allow a retry on the next upload
    }
  }

  window.ContractChat = { addMessage, addAssistantReply, renderRows, contractName };

  // Validate / normalise the webhook JSON to { response, citation[], reasoning }.
  function normalise(payload) {
    if (Array.isArray(payload)) payload = payload[0];
    if (!payload || typeof payload !== "object" || typeof payload.response !== "string") {
      throw new Error("Unexpected response format from the webhook.");
    }
    return {
      response: payload.response,
      citation: Array.isArray(payload.citation)
        ? payload.citation.filter((c) => typeof c === "string")
        : [],
      reasoning: typeof payload.reasoning === "string" ? payload.reasoning : "",
    };
  }

  // Chat turns send only the message; the contract was indexed at upload time.
  async function askWebhook(message) {
    if (!CHAT_URL) {
      throw new Error("No chat webhook URL set. Copy config.example.js to config.js and add your URLs.");
    }
    const body = new FormData();
    body.append("message", message);

    const res = await fetch(CHAT_URL, { method: "POST", body });
    if (!res.ok) throw new Error("The webhook returned an error (HTTP " + res.status + ").");
    const text = await res.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch (_) {
      throw new Error("The webhook did not return valid JSON.");
    }
    return normalise(payload);
  }

  async function send(text, isRetry) {
    if (busy || !ready) return;
    busy = true;
    updateChatState();
    if (!isRetry) addMessage(text, "user");
    asked = true;
    suggestions.hidden = true;

    const typing = document.createElement("div");
    typing.className = "msg bot typing";
    typing.setAttribute("aria-label", "Assistant is typing");
    typing.innerHTML = "<span></span><span></span><span></span>";
    messages.appendChild(typing);
    messages.scrollTop = messages.scrollHeight;

    const name = contractName(); // the contract this question belongs to
    try {
      const data = await askWebhook(text);
      typing.remove();
      addAssistantReply(data);
      saveChat(name, text, data); // after display; failures are silent
    } catch (err) {
      typing.remove();
      const failed = err instanceof TypeError
        ? "Couldn't reach the webhook. Check your connection and that the n8n workflow is listening, then try again."
        : err.message;
      const errEl = addMessage(failed, "error");
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "retry";
      retry.textContent = "Retry";
      retry.addEventListener("click", () => {
        if (busy) return;
        errEl.remove();
        send(text, true); // same message, same request path
      });
      errEl.append(document.createElement("br"), retry);
    } finally {
      busy = false;
      updateChatState();
      if (ready) input.focus();
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || !ready) return;
    input.value = "";
    autosize();
    send(text);
  });

  // Enter sends, Shift+Enter inserts a new line.
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener("input", autosize);

  suggestions.addEventListener("click", (e) => {
    const btn = e.target.closest(".suggestion");
    if (btn) send(btn.textContent);
  });

  updateChatState(); // chat starts disabled until a contract is indexed
})();
