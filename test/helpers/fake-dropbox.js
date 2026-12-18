// In-memory Dropbox HTTP API (the endpoints dropbox.js uses) with failure injection.
const NAME_RE = /^\/([0-9a-f-]{36}\.json)$/;
const res = (status, body, headers = {}) => {
  const text = typeof body === "string" ? body : JSON.stringify(body ?? {});
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (k) => headers[k] ?? headers[k.toLowerCase()] ?? null },
    json: async () => JSON.parse(text), text: async () => text,
  };
};

export function fakeDropbox({ pageSize = 2000 } = {}) {
  let clockSec = 1_700_000_000;
  let tokenVersion = 1;
  const files = new Map(); // "/<id>.json" -> { text, server_modified }
  const calls = []; // { url, auth, arg, body }
  const failures = []; // queued: status number, { status, headers }, or "network"
  const stamp = () => new Date(++clockSec * 1000).toISOString().replace(".000Z", "Z");
  const meta = (path, f) => ({ ".tag": "file", name: path.slice(1), path_lower: path, server_modified: f.server_modified, size: f.size ?? f.text.length });

  const sessions = new Map(); // session_id -> { parts, offset }
  const byteLen = (b) => (b == null ? 0 : b.size ?? b.byteLength ?? b.length);
  // add-mode commit: autorename to "name (1).ext" when the path is taken
  const commit = (p, autorename, body) => {
    let target = p;
    for (let i = 1; files.has(target) && autorename; i++) target = p.replace(/(\.[^./]*)?$/, (ext) => ` (${i})${ext ?? ""}`);
    const rec = { text: body, server_modified: stamp(), size: byteLen(body) };
    files.set(target, rec);
    return { ".tag": "file", name: target.slice(target.lastIndexOf("/") + 1), id: `id:${files.size}`, path_lower: target, server_modified: rec.server_modified, size: rec.size };
  };

  const d = {
    files, calls, sessions, insufficientSpace: false,
    account: { account_id: "dbid:AAA", name: { display_name: "Ada" }, email: "ada@example.com" },
    currentToken: () => `tok${tokenVersion}`,
    expireToken() { tokenVersion++; },
    failNext(status, headers = {}) { failures.push(status === "network" ? "network" : { status, headers }); },
    put(id, text) { files.set(`/${id}.json`, { text, server_modified: stamp() }); },
    async fetch(url, init = {}) {
      const h = init.headers || {};
      const call = { url, contentType: h["Content-Type"], auth: h.Authorization, arg: h["Dropbox-API-Arg"] ? JSON.parse(h["Dropbox-API-Arg"]) : null, body: init.body };
      calls.push(call);
      if (call.auth !== `Bearer ${d.currentToken()}`) return res(401, { error_summary: "expired_access_token/" });
      const f = failures.shift();
      if (f === "network") throw new TypeError("Failed to fetch");
      if (f) return res(f.status, { error_summary: "injected" }, f.headers);
      const path = new URL(url).pathname;
      const body = typeof init.body === "string" && h["Content-Type"] !== "application/octet-stream" && init.body ? JSON.parse(init.body) : {};
      if (path === "/2/files/list_folder" || path === "/2/files/list_folder/continue") {
        const all = [...files].map(([p, v]) => meta(p, v));
        const start = path.endsWith("continue") ? Number(body.cursor) : 0;
        const entries = all.slice(start, start + pageSize);
        // a folder entry is always present to prove non-file entries are ignored
        if (start === 0) entries.push({ ".tag": "folder", name: "sub", path_lower: "/sub" });
        const end = start + pageSize;
        return res(200, { entries, cursor: String(end), has_more: end < all.length });
      }
      if (path === "/2/files/upload") {
        const m = NAME_RE.exec(call.arg.path) || call.arg.path.startsWith("/attachments/");
        if (!m) return res(409, { error_summary: "path/malformed_path/" });
        if (d.insufficientSpace) return res(409, { error_summary: "insufficient_space/..", error: { ".tag": "insufficient_space" } });
        if (call.arg.mode === "add") return res(200, commit(call.arg.path, call.arg.autorename, call.body));
        const rec = { text: call.body, server_modified: stamp(), size: byteLen(call.body) };
        files.set(call.arg.path, rec);
        return res(200, meta(call.arg.path, rec));
      }
      if (path === "/2/files/upload_session/start") {
        const id = `sess${sessions.size + 1}`;
        sessions.set(id, { parts: [call.body], offset: byteLen(call.body) });
        return res(200, { session_id: id });
      }
      if (path === "/2/files/upload_session/append_v2" || path === "/2/files/upload_session/finish") {
        const s = sessions.get(call.arg.cursor.session_id);
        if (!s) return res(409, { error_summary: "not_found/", error: { ".tag": "not_found" } });
        if (d.insufficientSpace) return res(409, { error_summary: "insufficient_space/..", error: { ".tag": "insufficient_space" } });
        if (call.arg.cursor.offset !== s.offset) return res(409, { error_summary: "incorrect_offset/..", error: { ".tag": "incorrect_offset", correct_offset: s.offset } });
        s.parts.push(call.body);
        s.offset += byteLen(call.body);
        if (path.endsWith("append_v2")) return res(200, null);
        sessions.delete(call.arg.cursor.session_id);
        return res(200, commit(call.arg.commit.path, call.arg.commit.autorename, new Blob(s.parts)));
      }
      if (path === "/2/files/download") {
        const rec = files.get(call.arg.path);
        return rec ? res(200, rec.text) : res(409, { error_summary: "path/not_found/" });
      }
      if (path === "/2/files/delete_v2") {
        const prefix = body.path + "/";
        const hit = [...files.keys()].filter((p) => p === body.path || p.startsWith(prefix));
        if (!hit.length) return res(409, { error_summary: "path_lookup/not_found/.." });
        for (const p of hit) files.delete(p);
        return res(200, { metadata: {} });
      }
      if (path === "/2/files/get_temporary_link") {
        const rec = files.get(body.path);
        if (!rec) return res(409, { error_summary: "path/not_found/.." });
        return res(200, { link: rec.link ?? `https://dl.example.com/tmp${encodeURI(body.path)}`, metadata: meta(body.path, rec) });
      }
      if (path === "/2/users/get_space_usage") {
        if (init.body != null || h["Content-Type"]) return res(400, { error_summary: "no-arg endpoint must have no body or Content-Type" });
        const sp = d.space ?? { used: 0, allocated: 1e12 };
        return res(200, { used: sp.used, allocation: sp.allocated == null ? { ".tag": "team", used: sp.used } : { ".tag": "individual", allocated: sp.allocated } });
      }
      if (path === "/2/users/get_current_account") {
        if (init.body != null || h["Content-Type"]) return res(400, { error_summary: "no-arg endpoint must have no body or Content-Type" });
        return res(200, d.account);
      }
      return res(404, { error_summary: "unknown endpoint" });
    },
  };
  d.fetch = d.fetch.bind(d);
  return d;
}
