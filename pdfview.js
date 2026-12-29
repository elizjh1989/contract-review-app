// PDF viewer built on pdf.js (canvas + text layer) so clauses can be highlighted.
// Falls back to the browser's own viewer if pdf.js cannot load.
// Exposes window.PdfView.
(function () {
  const CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  const LIB_SRI = "sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==";
  const WORKER_SRI = "sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw==";

  const $ = (id) => document.getElementById(id);
  const pagesEl = $("pdf-pages");
  const iframe = $("pdf-viewer");
  const loading = $("pdf-loading");
  const note = $("pdf-note");
  const pageInput = $("page-input");
  const pageTotal = $("page-total");
  const searchBox = $("search-box");
  const searchInput = $("search-input");
  const searchStatus = $("search-status");

  let lib = null; // promise for the loaded library
  let doc = null;
  let pages = []; // { el, rendered (promise or null) }
  let token = 0; // bumps on every load/clear so stale work is dropped
  let zoom = 1;
  let current = 1;
  let mark = null; // { page, text } currently highlighted
  let ready = Promise.resolve();
  let fallbackUrl = "";
  let observer = null;
  let loadError = ""; // why pdf.js failed, if it did
  let textCache = null; // the current PDF's text, read once
  let lastWidth = 0;

  function addScript(name, integrity) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = CDN + name;
      s.integrity = integrity;
      s.crossOrigin = "anonymous";
      s.onload = resolve;
      s.onerror = () => {
        s.remove();
        reject(new Error("pdf.js could not be downloaded"));
      };
      document.head.appendChild(s);
    });
  }

  function loadLibrary() {
    if (lib) return lib;
    lib = addScript("pdf.min.js", LIB_SRI).then(async () => {
      const pdfjs = window.pdfjsLib;
      // Opened from file://, the browser won't start a pdf.js worker. Loading the
      // worker as an ordinary script makes pdf.js run it on the page itself.
      if (location.protocol === "file:") {
        await addScript("pdf.worker.min.js", WORKER_SRI);
        return pdfjs;
      }
      try {
        const res = await fetch(CDN + "pdf.worker.min.js", { integrity: WORKER_SRI });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const blob = new Blob([await res.text()], { type: "text/javascript" });
        pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      } catch (err) {
        console.warn("Blob worker unavailable, running pdf.js on the page:", err);
        await addScript("pdf.worker.min.js", WORKER_SRI);
      }
      return pdfjs;
    });
    lib.catch(() => (lib = null)); // allow a retry on the next upload
    return lib;
  }

  function reset() {
    token++;
    if (observer) observer.disconnect();
    if (doc) doc.destroy();
    doc = null;
    pages = [];
    mark = null;
    textCache = null;
    loadError = "";
    current = 1;
    fallbackUrl = "";
    pagesEl.textContent = "";
    pageTotal.textContent = "";
    pageInput.value = "";
    note.hidden = true;
    searchStatus.textContent = "";
    searchInput.value = "";
    searchBox.hidden = true;
  }

  function load(file, url) {
    reset();
    const mine = token;
    loading.hidden = false;
    pagesEl.hidden = false;
    iframe.hidden = true;
    iframe.removeAttribute("src");
    ready = (async () => {
      try {
        const pdfjs = await loadLibrary();
        const data = new Uint8Array(await file.arrayBuffer());
        const loaded = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
        if (mine !== token) return loaded.destroy();
        doc = loaded;
        pageTotal.textContent = "/ " + doc.numPages;
        pageInput.value = "1";
        pageInput.max = String(doc.numPages);
        await layout();
      } catch (err) {
        if (mine !== token) return;
        console.error("pdf.js failed:", err);
        loadError = (err && (err.message || err.name)) || "viewer error";
        fallbackUrl = url;
        pagesEl.hidden = true;
        iframe.hidden = false;
        iframe.src = url;
        note.textContent = "Highlighting is unavailable for this file (" + (err && err.message ? err.message : "viewer error") + ").";
        note.hidden = false;
      } finally {
        if (mine === token) loading.hidden = true;
      }
    })();
  }

  // Create one placeholder per page; pages render as they scroll into view.
  async function layout() {
    const mine = token;
    const keep = current;
    if (observer) observer.disconnect();
    const first = await doc.getPage(1);
    if (mine !== token) return;
    const base = first.getViewport({ scale: 1 });
    lastWidth = pagesEl.clientWidth || 600;
    const scale = (Math.max(lastWidth - 32, 200) / base.width) * zoom;
    pagesEl.textContent = "";
    pages = [];
    observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && render(Number(e.target.dataset.page))),
      { root: pagesEl, rootMargin: "400px" }
    );
    for (let n = 1; n <= doc.numPages; n++) {
      const el = document.createElement("div");
      el.className = "pdf-page";
      el.dataset.page = String(n);
      el.style.width = base.width * scale + "px";
      el.style.height = base.height * scale + "px";
      pagesEl.appendChild(el);
      pages.push({ el, scale, rendered: null });
      observer.observe(el);
    }
    if (keep > 1) pages[keep - 1].el.scrollIntoView({ block: "start" });
  }

  function render(n) {
    const page = pages[n - 1];
    if (!page) return Promise.resolve();
    if (page.rendered) return page.rendered;
    const mine = token;
    const source = doc;
    page.rendered = (async () => {
      const pdfPage = await source.getPage(n);
      if (mine !== token || pages[n - 1] !== page) return;
      const viewport = pdfPage.getViewport({ scale: page.scale });
      const ratio = window.devicePixelRatio || 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      const layer = document.createElement("div");
      layer.className = "textLayer";
      layer.style.setProperty("--scale-factor", String(page.scale));
      page.el.style.width = viewport.width + "px";
      page.el.style.height = viewport.height + "px";
      page.el.textContent = "";
      page.el.append(canvas, layer);
      await pdfPage.render({ canvasContext: canvas.getContext("2d"), viewport, transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0] }).promise;
      const spans = [];
      await window.pdfjsLib.renderTextLayer({ textContentSource: await pdfPage.getTextContent(), container: layer, viewport, textDivs: spans }).promise;
      page.spans = spans;
      if (mark && mark.page === n) paint(page, mark.text);
    })().catch((err) => {
      if (mine === token) console.warn("Page " + n + " did not render:", err);
      page.rendered = null;
    });
    return page.rendered;
  }

  // Compare on letters and digits only, so spacing, line breaks, hyphens and
  // quote styles never stop a match.
  const squash = (s) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

  // The whole text, else the longest run of 4 or more words that appears.
  function locate(haystack, text) {
    const words = text.split(/\s+/).filter(Boolean);
    for (let size = words.length; size >= Math.min(4, words.length) && size > 0; size--) {
      for (let i = 0; i + size <= words.length; i++) {
        const needle = squash(words.slice(i, i + size).join(" "));
        if (!needle) continue;
        const at = haystack.indexOf(needle);
        if (at !== -1) return [at, at + needle.length];
      }
    }
    return null;
  }

  function unpaint() {
    pagesEl.querySelectorAll("mark").forEach((m) => {
      const span = m.parentElement;
      span.textContent = span.textContent;
    });
  }

  function paint(page, text) {
    if (!page.spans) return null;
    let hay = "";
    const map = []; // for each squashed character: [span index, offset in span]
    page.spans.forEach((span, s) => {
      let offset = 0;
      for (const ch of span.textContent) {
        for (const out of squash(ch)) {
          hay += out;
          map.push([s, offset, offset + ch.length]);
        }
        offset += ch.length;
      }
    });
    const hit = locate(hay, text);
    if (!hit) return null;
    const ranges = new Map();
    for (let i = hit[0]; i < hit[1]; i++) {
      const [s, from, to] = map[i];
      const r = ranges.get(s);
      if (r) r[1] = to;
      else ranges.set(s, [from, to]);
    }
    let firstMark = null;
    ranges.forEach(([from, to], s) => {
      const span = page.spans[s];
      const value = span.textContent;
      const m = document.createElement("mark");
      m.textContent = value.slice(from, to);
      span.textContent = "";
      span.append(value.slice(0, from), m, value.slice(to));
      firstMark = firstMark || m;
    });
    return firstMark;
  }

  function setCurrent(n) {
    current = n;
    pageInput.value = String(n);
  }

  // Jump to a page and, if text is given, highlight it. Resolves to
  // "ok", "notfound" or "unavailable".
  async function goTo(n, text) {
    await ready;
    if (fallbackUrl) {
      iframe.src = "about:blank";
      setTimeout(() => (iframe.src = fallbackUrl + "#page=" + n), 0);
      return "unavailable";
    }
    if (!doc) return "unavailable";
    n = Math.min(doc.numPages, Math.max(1, Math.round(n) || 1));
    setCurrent(n);
    unpaint();
    mark = text ? { page: n, text } : null;
    const page = pages[n - 1];
    const already = !!page.spans;
    await render(n);
    let target = null;
    if (text) target = already ? paint(page, text) : page.el.querySelector("mark");
    if (target) target.scrollIntoView({ block: "center" });
    else page.el.scrollIntoView({ block: "start" });
    return !text || target ? "ok" : "notfound";
  }

  async function search(query) {
    await ready;
    if (!doc) {
      searchStatus.textContent = "Search unavailable";
      return;
    }
    const needle = squash(query);
    if (!needle) return;
    searchStatus.textContent = "Searching…";
    const mine = token;
    // Start after the current match so Enter again moves on.
    const start = mark && mark.text === query ? mark.page + 1 : current;
    for (let i = 0; i < doc.numPages; i++) {
      const n = ((start - 1 + i) % doc.numPages) + 1;
      const content = await (await doc.getPage(n)).getTextContent();
      if (mine !== token) return;
      if (squash(content.items.map((it) => it.str).join("")).includes(needle)) {
        await goTo(n, query);
        searchStatus.textContent = "Page " + n;
        return;
      }
    }
    searchStatus.textContent = "No match";
  }

  // All the PDF's text, page by page, for sending to an agent.
  async function getText() {
    await ready;
    if (!doc) throw new Error("Couldn't read the PDF's text" + (loadError ? ": " + loadError : "") + ". Reload the page and upload it again.");
    if (textCache) return textCache;
    const source = doc;
    const parts = [];
    let chars = 0;
    for (let n = 1; n <= source.numPages; n++) {
      const content = await (await source.getPage(n)).getTextContent();
      const text = content.items.map((it) => it.str + (it.hasEOL ? "\n" : "")).join("");
      chars += text.trim().length;
      parts.push("[Page " + n + "]\n" + text);
    }
    if (source !== doc) throw new Error("The contract changed. Please ask again.");
    if (!chars) throw new Error("This PDF has no readable text (it may be a scan).");
    return (textCache = { text: parts.join("\n"), pages: source.numPages, chars });
  }

  function setZoom(value) {
    if (value === zoom) return;
    zoom = value;
    if (doc) layout();
  }

  let resizeTimer;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const w = pagesEl.clientWidth;
      if (doc && w && Math.abs(w - lastWidth) > 8) layout();
    }, 150);
  }).observe(pagesEl);

  pagesEl.addEventListener("scroll", () => {
    const middle = pagesEl.scrollTop + pagesEl.clientHeight / 3;
    const found = pages.findIndex((p) => p.el.offsetTop + p.el.offsetHeight > middle);
    if (found !== -1 && document.activeElement !== pageInput) setCurrent(found + 1);
  });

  $("page-prev").addEventListener("click", () => goTo(current - 1));
  $("page-next").addEventListener("click", () => goTo(current + 1));
  $("page-form").addEventListener("submit", (e) => {
    e.preventDefault();
    goTo(Number(pageInput.value));
  });
  $("search-toggle").addEventListener("click", () => {
    searchBox.hidden = !searchBox.hidden;
    if (!searchBox.hidden) searchInput.focus();
  });
  searchBox.addEventListener("submit", (e) => {
    e.preventDefault();
    search(searchInput.value.trim());
  });

  window.PdfView = {
    load,
    clear() {
      reset();
      iframe.removeAttribute("src");
      ready = Promise.resolve();
    },
    setZoom,
    goTo,
    getText,
  };
})();
