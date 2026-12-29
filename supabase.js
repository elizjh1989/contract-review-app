// Minimal Supabase REST client (PostgREST). No library, no build step.
// Exposes window.SB.
//
// Each browser signs in as an anonymous Supabase user (no email, no password) so
// the database can give every visitor access to only their own chat history
// (see supabase/security.sql). If anonymous sign-ins are not enabled on the
// project, it falls back to the plain anon key and works as before.
(function () {
  const CONFIG = window.APP_CONFIG || {};
  const URL_BASE = (CONFIG.SUPABASE_URL || "").replace(/\/+$/, "");
  const KEY = CONFIG.SUPABASE_ANON_KEY || "";
  const TIMEOUT_MS = 15000;
  const SESSION_KEY = "contractReview.session";

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (_) { return null; }
  }
  function writeSession(s) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (_) { /* storage blocked */ }
  }

  async function authCall(path, body) {
    const res = await fetch(URL_BASE + "/auth/v1/" + path, {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const err = new Error("Auth failed (HTTP " + res.status + ")");
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  let anonDisabled = false; // set once a sign-up fails so we don't retry on every request
  let pending = null; // de-duplicates simultaneous sign-ins

  async function freshSession(old) {
    let s;
    try {
      s = old && old.refresh_token
        ? await authCall("token?grant_type=refresh_token", { refresh_token: old.refresh_token })
        : await authCall("signup", {});
    } catch (err) {
      // A timeout or server hiccup must not replace the user: their history would be lost to them.
      if (![400, 401, 403].includes(err.status)) throw err;
      s = await authCall("signup", {}); // refresh token no longer valid: start a new anonymous user
    }
    const session = {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
    };
    writeSession(session);
    return session;
  }

  async function getToken() {
    if (anonDisabled) return KEY;
    const s = readSession();
    if (s && s.access_token && s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    try {
      pending = pending || freshSession(s).finally(() => (pending = null));
      return (await pending).access_token;
    } catch (err) {
      // Only a refusal means sign-ins are off. Anything else: fail now, try again next time.
      if (![400, 401, 403, 422].includes(err.status)) throw err;
      console.warn("Anonymous sign-in unavailable, using the anon key:", err);
      anonDisabled = true;
      return KEY;
    }
  }

  async function request(path, options) {
    if (!URL_BASE || !KEY) throw new Error("Supabase is not configured (see config.example.js).");
    const token = await getToken();
    const res = await fetch(URL_BASE + "/rest/v1/" + path, {
      ...options,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { apikey: KEY, Authorization: "Bearer " + token, "Content-Type": "application/json", ...(options.headers || {}) },
    });
    if (!res.ok) throw new Error("Supabase request failed (HTTP " + res.status + ")");
    return res;
  }

  window.SB = {
    // Insert one row; nothing is read back (return=minimal).
    async insert(table, row) {
      await request(table, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(row) });
    },
    // Exact number of rows the signed-in visitor can see, read from the Content-Range header.
    async count(table) {
      const res = await request(table + "?select=question&limit=1", { method: "GET", headers: { Prefer: "count=exact" } });
      const m = /\/(\d+)$/.exec(res.headers.get("content-range") || "");
      if (!m) throw new Error("Could not read the row count.");
      return Number(m[1]);
    },
    // GET with a PostgREST query string, e.g. "select=a,b&order=created_at.desc&limit=10".
    async select(table, query) {
      const res = await request(table + "?" + query, { method: "GET" });
      return res.json();
    },
  };
})();
