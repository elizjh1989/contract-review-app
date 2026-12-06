// Minimal Supabase REST client (PostgREST) using only the anon key from
// config.js. No library, no build step. Exposes window.SB.
(function () {
  const CONFIG = window.APP_CONFIG || {};
  const URL_BASE = (CONFIG.SUPABASE_URL || "").replace(/\/+$/, "");
  const KEY = CONFIG.SUPABASE_ANON_KEY || "";

  // Debug hook for testing failure paths: ?simulate=feedback,save,history
  const simulate = (new URLSearchParams(location.search).get("simulate") || "").split(",");

  async function request(path, options, simulateKey) {
    if (simulate.includes(simulateKey)) throw new Error("Simulated " + simulateKey + " failure");
    if (!URL_BASE || !KEY) throw new Error("Supabase is not configured (see config.example.js).");
    const res = await fetch(URL_BASE + "/rest/v1/" + path, {
      ...options,
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", ...(options.headers || {}) },
    });
    if (!res.ok) throw new Error("Supabase request failed (HTTP " + res.status + ")");
    return res;
  }

  window.SB = {
    // Insert one row; nothing is read back (return=minimal).
    async insert(table, row, simulateKey) {
      await request(table, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(row) }, simulateKey);
    },
    // GET with a PostgREST query string, e.g. "select=a,b&order=created_at.desc&limit=10".
    async select(table, query, simulateKey) {
      const res = await request(table + "?" + query, { method: "GET" }, simulateKey);
      return res.json();
    },
  };
})();
