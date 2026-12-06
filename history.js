(function () {
  // Chat history panel: contracts list -> one contract's conversation.
  // Reads from Supabase `chat_messages` (anon key, SELECT policy only).
  const $ = (id) => document.getElementById(id);
  const dialog = $("history-dialog");
  const title = $("hist-title");
  const backBtn = $("hist-back");
  const views = { loading: $("hist-loading"), empty: $("hist-empty"), error: $("hist-error"), list: $("hist-list"), convo: $("hist-convo") };
  const errorText = $("hist-error-text");
  let retryAction = null;
  let token = 0; // ignore results of superseded requests

  function show(name) {
    Object.entries(views).forEach(([k, el]) => (el.hidden = k !== name));
  }

  function formatTime(iso) {
    const d = new Date(iso);
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay
      ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) +
        ", " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function fail(action) {
    retryAction = action;
    errorText.textContent = "We couldn't load your chat history. Check your connection and try again.";
    show("error");
  }

  async function showList() {
    const my = ++token;
    title.textContent = "Chat history";
    backBtn.hidden = true;
    show("loading");
    try {
      // Newest rows first; only the two columns needed. Grouped client-side.
      const rows = await window.SB.select(
        "chat_messages", "select=contract_name,created_at&order=created_at.desc&limit=1000", "history");
      if (my !== token) return;
      const groups = new Map();
      rows.forEach((r) => {
        const g = groups.get(r.contract_name);
        if (g) g.count++;
        else groups.set(r.contract_name, { name: r.contract_name, count: 1, last: r.created_at });
      });
      if (!groups.size) return show("empty");
      const list = views.list;
      list.replaceChildren();
      [...groups.values()].forEach((g) => { // already ordered by most recent activity
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hist-item";
        const name = document.createElement("span");
        name.className = "hist-item__name";
        name.textContent = g.name;
        const meta = document.createElement("span");
        meta.className = "hist-item__meta";
        meta.textContent = g.count + (g.count === 1 ? " question" : " questions") + " · " + formatTime(g.last);
        btn.append(name, meta);
        btn.addEventListener("click", () => showConversation(g.name));
        li.appendChild(btn);
        list.appendChild(li);
      });
      show("list");
    } catch (err) {
      console.warn("History list failed:", err);
      if (my === token) fail(showList);
    }
  }

  async function showConversation(name) {
    const my = ++token;
    title.textContent = name;
    backBtn.hidden = false;
    show("loading");
    try {
      // Latest 200 rows, then shown oldest-first.
      const rows = await window.SB.select(
        "chat_messages",
        "select=question,response,citation,reasoning,created_at&contract_name=eq." +
          encodeURIComponent(name) + "&order=created_at.desc&limit=200",
        "history");
      if (my !== token) return;
      if (!rows.length) return show("empty");
      rows.reverse();
      views.convo.replaceChildren();
      window.ContractChat.renderRows(rows, views.convo);
      show("convo");
      views.convo.scrollTop = 0;
    } catch (err) {
      console.warn("History conversation failed:", err);
      if (my === token) fail(() => showConversation(name));
    }
  }

  $("history-btn").addEventListener("click", () => { dialog.showModal(); showList(); }); // refetch on every open
  $("hist-close").addEventListener("click", () => dialog.close());
  backBtn.addEventListener("click", showList);
  $("hist-retry").addEventListener("click", () => retryAction && retryAction());
  dialog.addEventListener("mousedown", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => { token++; $("history-btn").focus(); });
})();
