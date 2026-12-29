// Key Legal Terms and Risk Analysis tabs, review wizard and reasoning drawer.
// Everything here is session-only and built from sample data (analysis-data.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const DATA = window.ANALYSIS_DATA;
  const workspace = document.querySelector(".workspace");
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const tabBar = $("tabs");
  const sample = $("sample-label");
  const panels = { chat: $("panel-chat"), terms: $("panel-terms"), risks: $("panel-risks") };
  const messages = $("messages");
  const drawer = $("drawer");
  const wizard = $("wizard");
  const toast = $("toast");

  let result = null; // output of getAnalysis()
  let fileName = "";
  let chatScroll = 0;
  let timer = null;
  let riskFilter = "all";
  let drawerOpener = null;
  let saving = false; // one save at a time, so a click can't add two rows
  let saveResult = null; // element describing the last save
  let maybeSaved = false; // the last attempt may have added a row without confirming it

  // Tiny DOM helper. Text always goes in through text nodes, never innerHTML.
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
    });
    el.append(...children.filter((c) => c != null && c !== false));
    return el;
  }
  const button = (label, onclick, kind = "secondary", extra = {}) =>
    h("button", { type: "button", class: "btn btn--" + kind, onclick, ...extra }, label);

  let toastTimer;
  function notify(msg) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 5000);
  }

  // ---------- Tabs ----------
  function showTab(name) {
    if (!panels.chat.hidden) chatScroll = messages.scrollTop;
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    Object.entries(panels).forEach(([key, p]) => (p.hidden = key !== name));
    if (name === "chat") messages.scrollTop = chatScroll;
    closeDrawer();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => showTab(t.dataset.tab));
    t.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      showTab(next.dataset.tab);
      next.focus();
    });
  });

  // ---------- Jumping into the PDF ----------
  async function jump(page, clause) {
    if (window.matchMedia("(max-width: 767px)").matches) {
      document.querySelector('.switcher__btn[data-view="document"]').click();
    }
    const outcome = await window.PdfView.goTo(page, clause);
    if (outcome === "notfound") notify("Page " + page + " opened, but this sample clause isn't in the document.");
    if (outcome === "unavailable") notify("Page " + page + " opened. Highlighting is unavailable.");
  }
  const pageChip = (page, clause) => h("button", { type: "button", class: "chip", onclick: () => jump(page, clause) }, "Page " + page);

  // ---------- Accordion ----------
  let uid = 0;
  function accordion(heading, build) {
    const id = "acc-" + ++uid;
    const body = h("div", { class: "card__body", id, hidden: true });
    const head = h("button", { type: "button", class: "card__head", "aria-expanded": "false", "aria-controls": id }, ...heading);
    head.addEventListener("click", () => {
      const open = body.hidden;
      head.setAttribute("aria-expanded", String(open));
      body.hidden = !open;
    });
    body.append(...build());
    return h("div", { class: "card" }, head, body);
  }

  // ---------- Empty and loading states ----------
  function placeholder(panel) {
    panel.textContent = "";
    panel.append(h("div", { class: "analysis-empty" },
      h("p", null, "Review this contract to see its key legal terms and risks."),
      button("Review Contract", () => openWizard(), "primary")));
  }
  function analysing(panel) {
    panel.textContent = "";
    panel.append(h("div", { class: "analysis-empty", role: "status" }, h("span", { class: "spinner" }), h("p", null, "Analysing…")));
  }

  // ---------- Key Legal Terms ----------
  function csvCell(value) {
    let v = String(value);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // stop spreadsheets running it as a formula
    return '"' + v.replace(/"/g, '""') + '"';
  }
  function exportCsv() {
    const rows = [["Term", "Value", "Pages"], ...result.terms.map((t) => [t.name, t.value, t.pages.join(", ")])];
    const blob = new Blob(["\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" });
    const a = h("a", { href: URL.createObjectURL(blob), download: "key-terms-sample.csv" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function termCard(t) {
    const value = h("span", { class: "card__value" }, t.value);
    const detail = h("p", { class: "card__text" }, t.value);
    const editor = h("form", { class: "edit-row", hidden: true },
      h("input", { class: "input", "aria-label": "New value for " + t.name }),
      h("button", { type: "submit", class: "btn btn--primary" }, "Save"));
    editor.addEventListener("submit", (e) => {
      e.preventDefault();
      const next = editor.firstChild.value.trim();
      if (next) {
        t.value = next;
        value.textContent = detail.textContent = next;
      }
      editor.hidden = true;
    });
    const card = accordion([h("span", { class: "card__title" }, t.name), value], () => [
      h("div", { class: "reply-label" }, "Clause value"),
      detail,
      h("div", { class: "reply-label" }, "Page number"),
      h("div", { class: "chips" }, ...(t.pages.length ? t.pages.map((p) => pageChip(p, t.clause)) : [h("span", { class: "muted" }, "None")])),
      h("div", { class: "card__actions" },
        button("Edit", () => {
          editor.hidden = false;
          editor.firstChild.value = t.value;
          editor.firstChild.focus();
        }),
        button("View Justification", (e) => openDrawer({
          name: t.name, answer: t.value, reasoning: t.justification,
          citations: t.pages.map((page) => ({ page, text: t.clause })),
        }, e.currentTarget))),
      editor,
    ]);
    card.dataset.search = (t.name + " " + t.value).toLowerCase();
    return card;
  }

  // ---------- Save to Supabase (the agent does the saving with its own tool) ----------
  function saveButton() {
    const off = saving || !window.Foundry.configured;
    return button(saving ? "Saving…" : "Save to Supabase", save, "secondary", { id: "save-btn", disabled: off });
  }
  async function save() {
    if (saving) return;
    if (maybeSaved && !window.confirm("The last attempt may already have saved this contract. Check your contracts table first.\n\nSave anyway? This could add a duplicate row.")) return;
    saving = true;
    saveResult = null;
    const file = fileName;
    renderTerms();
    let card;
    try {
      const r = await window.Foundry.saveDetails();
      maybeSaved = !r.confirmed;
      const fields = [["Contract name", "contract_name"], ["Service provider", "service_provider"], ["Customer", "customer"], ["Start date", "start_date"], ["End date", "end_date"]];
      card = h("div", { class: "summary", role: "status" },
        h("div", { class: "reply-label" }, r.confirmed ? "Agent reports saved" : "Save could not be confirmed"),
        r.values
          ? h("ul", null, ...fields.map(([label, key]) => h("li", null, label + ": " + (r.values[key] || "not found"))))
          : h("p", { class: "card__text" }, r.text),
        !r.confirmed && h("p", { class: "muted" }, "Check the table before trying again, to avoid a duplicate row."),
        window.Foundry.traceElement(r.trace));
    } catch (err) {
      // These statuses mean the request was refused, so nothing ran.
      maybeSaved = !["400", "401", "403", "404", "429"].includes(err.trace && err.trace["HTTP status"]) && !err.notSent;
      card = h("div", { class: "inline-error", role: "alert" },
        h("p", null, err.message),
        maybeSaved && h("p", null, "It may already have saved. Check your contracts table before retrying."),
        button("Retry", save),
        err.trace && window.Foundry.traceElement(err.trace));
    }
    saving = false;
    if (file !== fileName) { card = null; maybeSaved = false; } // a different contract is open now
    saveResult = card;
    if (result) renderTerms();
  }

  function searchField(label, onInput) {
    return h("input", { type: "search", class: "input", placeholder: label, "aria-label": label, oninput: onInput });
  }

  function renderTerms() {
    const panel = panels.terms;
    panel.textContent = "";
    const cards = result.terms.map(termCard);
    const none = h("p", { class: "muted", hidden: cards.length > 0 }, "No key terms to show.");
    const summary = h("div", { class: "summary", hidden: true });
    const search = searchField("Search key terms...", () => {
      const q = search.value.trim().toLowerCase();
      cards.forEach((c) => (c.hidden = !c.dataset.search.includes(q)));
      none.hidden = cards.some((c) => !c.hidden);
    });
    panel.append(
      h("div", { class: "analysis-actions" },
        button("Export As Excel", exportCsv),
        saveButton(),
        button("Manage Key Terms", () => openWizard()),
        button("Generate Summary", () => {
          summary.hidden = false;
          summary.textContent = "";
          summary.append(h("div", { class: "reply-label" }, "Sample summary"),
            h("ul", null, ...result.terms.map((t) => h("li", null, t.name + ": " + t.value))));
        })),
      saveResult, summary, search, none, ...cards);
  }

  // ---------- Risk Analysis ----------
  function riskCard(r) {
    const badge = h("span", { class: "badge badge--" + (r.status === "risk" ? "danger" : "success") }, r.status === "risk" ? "Risk" : "Favourable");
    const icon = (label, path, onclick) => {
      const b = h("button", { type: "button", class: "icon-round", "aria-label": label, title: label, onclick });
      b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + "</svg>"; // fixed markup only
      return b;
    };
    const card = accordion([h("span", { class: "card__title" }, r.title), badge], () => [
      h("span", { class: "topic" }, r.topic),
      h("p", { class: "card__text" }, r.explanation),
      h("div", { class: "card__actions" },
        icon("Show clause in document", '<path d="M12 17v5"/><path d="M8 3h8l-1 7 3 3v2H6v-2l3-3z"/>', () => jump(r.page, r.citations[0].text)),
        icon("Original AI reasoning", '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/>', (e) => openDrawer({
          name: r.title, answer: r.explanation, reasoning: r.reasoning, citations: r.citations,
          consequences: r.consequences, solution: r.solution,
        }, e.currentTarget))),
    ]);
    card.dataset.search = (r.title + " " + r.topic).toLowerCase();
    card.dataset.status = r.status;
    return card;
  }

  function renderRisks() {
    const panel = panels.risks;
    panel.textContent = "";
    riskFilter = "all";
    const cards = result.risks.map(riskCard);
    const none = h("p", { class: "muted", hidden: true }, "No findings match.");
    const apply = () => {
      const q = search.value.trim().toLowerCase();
      cards.forEach((c) => (c.hidden = !c.dataset.search.includes(q) || (riskFilter !== "all" && c.dataset.status !== riskFilter)));
      none.hidden = cards.some((c) => !c.hidden);
    };
    const search = searchField("Search by key term...", apply);
    const filters = [["risk", "Risk"], ["favourable", "Favourable"]].map(([key, label]) => {
      const count = result.risks.filter((r) => r.status === key).length;
      const b = h("button", { type: "button", class: "filter filter--" + key, "aria-pressed": "false" }, label + " " + count);
      b.addEventListener("click", () => {
        riskFilter = riskFilter === key ? "all" : key;
        filters.forEach((f) => f.setAttribute("aria-pressed", String(f === b && riskFilter === key)));
        apply();
      });
      return b;
    });
    panel.append(
      h("div", { class: "analysis-actions" }, button("View Playbook", () => openWizard(true))),
      search, h("div", { class: "chips" }, ...filters), none, ...cards);
  }

  // ---------- Reasoning drawer ----------
  function openDrawer(item, opener) {
    drawerOpener = opener;
    const tagCard = (tag, colour, ...content) => h("section", { class: "reason-card" }, h("span", { class: "tag tag--" + colour }, tag), ...content);
    const reasoning = h("p", { class: "card__text" }, item.reasoning);
    const edit = button("Edit AI Reasoning", () => {
      const editing = reasoning.getAttribute("contenteditable") !== "true";
      reasoning.setAttribute("contenteditable", String(editing));
      edit.textContent = editing ? "Done editing" : "Edit AI Reasoning";
      if (editing) reasoning.focus();
      else item.save = reasoning.textContent;
    });
    const back = h("button", { type: "button", class: "tool-btn", "aria-label": "Back", title: "Back", onclick: closeDrawer }, "←");
    drawer.textContent = "";
    drawer.append(
      h("header", { class: "drawer__head" }, back, h("h3", { class: "modal__title" }, "Original AI Reasoning")),
      h("div", { class: "drawer__body" },
        h("p", { class: "muted" }, "Created on " + result.created.toLocaleString() + " · Sample analysis"),
        h("div", null, edit),
        h("div", { class: "chips" }, h("span", { class: "tag tag--blue" }, "AI Reasoning"), h("span", { class: "muted" }, fileName + " · Clause: " + item.name)),
        tagCard("Answer", "blue", h("p", { class: "card__text" }, item.answer)),
        h("div", { class: "reply-label" }, "AI generated"),
        tagCard("Reasoning", "red", reasoning),
        tagCard("Citations", "green", ...(item.citations.length
          ? item.citations.map((c) => h("button", { type: "button", class: "citation", onclick: () => jump(c.page, c.text) }, "Page " + c.page + ": " + c.text))
          : [h("p", { class: "muted" }, "No clause to cite.")])),
        item.consequences && tagCard("Consequences", "red", h("p", { class: "card__text" }, item.consequences)),
        item.solution && tagCard("Solution", "green", h("p", { class: "card__text" }, item.solution))));
    drawer.hidden = false;
    back.focus();
  }
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    if (drawerOpener && drawerOpener.offsetParent) drawerOpener.focus();
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !wizard.open) closeDrawer();
  });

  // ---------- Wizard (a modal <dialog>, so focus is trapped and Esc closes) ----------
  const allTerms = DATA.categories.flatMap((c) => c.terms);
  let chosen = new Set(allTerms.map((t) => t.id));
  let contractType = "NDA";
  let playbook = "Standard NDA Playbook";

  function select(label, options, value, onchange, disabled) {
    const el = h("select", { class: "input", disabled }, ...options.map((o) => h("option", { value: o, selected: o === value }, o)));
    el.addEventListener("change", () => onchange(el.value));
    return h("label", { class: "field" }, h("span", { class: "field__label" }, label), el);
  }

  function openWizard(readOnly) {
    let draft = new Set(chosen);
    let category = 0;
    let clauseIndex = 0;
    let termFilter = "";
    let clauseFilter = "";

    const title = h("h2", { class: "modal__title", id: "wizard-title" }, readOnly ? "Playbook" : "Review Contract");
    const body = h("div", { class: "modal__body" });
    const footer = h("footer", { class: "wizard__foot" });
    const steps = h("ol", { class: "wizard__steps" });

    const playbookNames = () => Object.keys(DATA.playbooks).filter((n) => DATA.playbooks[n].type === contractType);
    const setType = (type) => {
      contractType = type;
      playbook = playbookNames()[0];
    };

    function frame(step) {
      steps.textContent = "";
      ["Key Legal Terms", "Choose Playbook"].forEach((name, i) =>
        steps.append(h("li", { "aria-current": step === i + 1 ? "step" : false }, (i + 1) + ". " + name)));
      steps.hidden = !!readOnly;
      body.textContent = "";
      footer.textContent = "";
    }

    function stepOne(focusId) {
      frame(1);
      const cat = DATA.categories[category];
      const count = (c) => c.terms.filter((t) => draft.has(t.id)).length;
      const list = h("div", { class: "wizard__list" });
      const drawList = () => {
        list.textContent = "";
        DATA.categories.forEach((c, i) => {
          if (!c.name.toLowerCase().includes(termFilter)) return;
          list.append(h("button", { type: "button", id: "cat-" + i, class: "wizard__item", "aria-pressed": String(i === category), onclick: () => { category = i; stepOne("cat-" + i); } },
            h("span", null, c.name), h("span", { class: "muted" }, count(c) + "/" + c.terms.length)));
        });
      };
      drawList();
      const check = (id, label, checked, onchange) => {
        const box = h("input", { type: "checkbox", id, checked });
        box.addEventListener("change", () => onchange(box.checked));
        return h("label", { class: "check" }, box, label);
      };
      const next = button("Continue", () => stepTwo(), "primary", { disabled: draft.size === 0 });
      body.append(
        h("p", { class: "banner" }, "Choose the key legal terms you want extracted from the contract. All terms are on by default."),
        select("Contract type", ["NDA", "MSA"], contractType, setType),
        h("div", { class: "wizard__cols" },
          h("div", null,
            searchField("Search categories", (e) => { termFilter = e.target.value.trim().toLowerCase(); drawList(); }),
            list),
          h("div", { class: "wizard__list" },
            check("all-terms", "Enable all the key terms", draft.size === allTerms.length, (on) => { draft = new Set(on ? allTerms.map((t) => t.id) : []); stepOne("all-terms"); }),
            ...cat.terms.map((t) => check("term-" + t.id, t.name, draft.has(t.id), (on) => { on ? draft.add(t.id) : draft.delete(t.id); stepOne("term-" + t.id); })))));
      footer.append(button("Cancel", () => wizard.close()), next);
      if (focusId && $(focusId)) $(focusId).focus();
    }

    function stepTwo(focusId) {
      frame(2);
      const clauses = DATA.playbooks[playbook].clauses;
      const list = h("div", { class: "wizard__list" });
      const wording = h("div", { class: "wizard__wording" });
      const draw = () => {
        list.textContent = "";
        clauses.forEach((c, i) => {
          if (!c.name.toLowerCase().includes(clauseFilter)) return;
          list.append(h("button", { type: "button", id: "cl-" + i, class: "wizard__item", "aria-pressed": String(i === clauseIndex), onclick: () => { clauseIndex = i; draw(); $("cl-" + i).focus(); } }, c.name));
        });
        wording.textContent = "";
        wording.append(h("div", { class: "reply-label" }, "Standard wording"), h("p", { class: "card__text" }, clauses[clauseIndex].wording));
      };
      draw();
      body.append(
        h("p", { class: "banner" }, "A playbook is your company's standard terms that the AI reviews the contract against."),
        h("div", { class: "field-row" },
          select("Contract type", ["NDA", "MSA"], contractType, (v) => { setType(v); clauseIndex = 0; stepTwo(); }, readOnly),
          select("Playbook", playbookNames(), playbook, (v) => { playbook = v; clauseIndex = 0; stepTwo(); }, readOnly)),
        h("div", { class: "wizard__cols" },
          h("div", null, searchField("Search clauses", (e) => { clauseFilter = e.target.value.trim().toLowerCase(); draw(); }), list),
          wording));
      if (readOnly) footer.append(button("Close", () => wizard.close(), "primary"));
      else footer.append(button("Back", () => stepOne()), button("Start Analysis", () => { chosen = draft; wizard.close(); analyse(); }, "primary"));
      if (focusId && $(focusId)) $(focusId).focus();
    }

    wizard.textContent = "";
    wizard.append(h("div", { class: "modal__panel" },
      h("header", { class: "modal__header" },
        h("div", { class: "modal__heading" }, title, h("span", { class: "muted wizard__file" }, fileName)),
        h("button", { type: "button", class: "tool-btn", "aria-label": "Close", title: "Close", onclick: () => wizard.close() }, "✕")),
      steps, body, footer));
    readOnly ? stepTwo() : stepOne();
    wizard.showModal();
  }

  function analyse() {
    clearTimeout(timer);
    closeDrawer();
    result = null;
    analysing(panels.terms);
    analysing(panels.risks);
    timer = setTimeout(() => {
      result = window.getAnalysis([...chosen], playbook);
      result.created = new Date();
      sample.hidden = false;
      renderTerms();
      renderRisks();
    }, 900);
  }

  // ---------- Contract lifecycle ----------
  function reset() {
    clearTimeout(timer);
    result = null;
    saveResult = null;
    maybeSaved = false;
    chosen = new Set(allTerms.map((t) => t.id));
    contractType = "NDA";
    playbook = "Standard NDA Playbook";
    sample.hidden = true;
    toast.hidden = true;
    if (wizard.open) wizard.close();
    showTab("chat");
    chatScroll = 0;
    placeholder(panels.terms);
    placeholder(panels.risks);
  }
  document.addEventListener("contract:loaded", (e) => {
    fileName = e.detail.name;
    reset();
    tabBar.hidden = false;
    workspace.classList.add("has-contract");
  });
  document.addEventListener("contract:cleared", () => {
    fileName = "";
    reset();
    tabBar.hidden = true;
    workspace.classList.remove("has-contract");
  });
})();
