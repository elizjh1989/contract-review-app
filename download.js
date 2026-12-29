(function () {
  // Download Responses: exports the visitor's saved chats from Supabase
  // `chat_messages` as config.json (oldest first, without id or created_at).
  const $ = (id) => document.getElementById(id);
  const dialog = $("download-dialog");
  const openBtn = $("download-btn");
  const statusEl = $("dl-status");
  const errorEl = $("dl-error");
  const presets = $("dl-presets");
  const PAGE = 1000; // Supabase returns at most 1000 rows per request
  let total = 0;
  let busy = false;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  function setBusy(on) {
    busy = on;
    presets.querySelectorAll("button").forEach((b) => {
      const n = b.dataset.n === "all" ? total : Number(b.dataset.n);
      b.disabled = on || n > total;
    });
  }

  function render() {
    if (total === 0) {
      statusEl.textContent = "There are no saved responses yet. Ask a question about a contract first, then try again.";
      presets.hidden = true;
      return;
    }
    statusEl.textContent = total + (total === 1 ? " saved response." : " saved responses.") + " How many of the most recent do you want to download?";
    presets.hidden = false;
    setBusy(false);
  }

  async function open() {
    total = 0;
    busy = false;
    showError("");
    presets.hidden = true;
    statusEl.textContent = "Checking saved responses…";
    dialog.showModal();
    try {
      total = await window.SB.count("chat_messages");
      render();
    } catch (err) {
      console.warn("Could not count saved responses:", err);
      statusEl.textContent = "";
      showError("We couldn't load your saved responses. Check your connection, close this window and try again.");
    }
  }

  // Newest `limit` rows, fetched in pages, returned oldest first.
  async function fetchRecent(limit) {
    const rows = [];
    while (rows.length < limit) {
      const size = Math.min(PAGE, limit - rows.length);
      const page = await window.SB.select(
        "chat_messages",
        "select=question,response,citation,reasoning&order=created_at.desc&limit=" + size + "&offset=" + rows.length
      );
      if (!Array.isArray(page)) throw new Error("Unexpected response from Supabase.");
      rows.push(...page);
      if (page.length < size) break;
    }
    return rows.reverse().map((r) => ({
      question: r.question,
      response: r.response,
      citation: Array.isArray(r.citation) ? r.citation : [],
      reasoning: typeof r.reasoning === "string" ? r.reasoning : "",
    }));
  }

  function saveFile(data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "config.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function pick(n) {
    if (busy) return;
    const limit = n === "all" ? total : Number(n);
    showError("");
    setBusy(true);
    statusEl.textContent = "Preparing your download…";
    try {
      const data = await fetchRecent(limit);
      if (!data.length) throw new Error("No rows returned.");
      saveFile(data);
      dialog.close();
    } catch (err) {
      console.warn("Download failed:", err);
      showError("We couldn't download your responses, so no file was created. Check your connection and try again.");
      render();
    }
  }

  openBtn.addEventListener("click", open);
  presets.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && !b.disabled) pick(b.dataset.n);
  });
  [$("dl-close"), $("dl-cancel")].forEach((b) => b.addEventListener("click", () => !busy && dialog.close()));
  dialog.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });
  dialog.addEventListener("mousedown", (e) => { if (e.target === dialog && !busy) dialog.close(); });
  dialog.addEventListener("close", () => openBtn.focus());
})();
