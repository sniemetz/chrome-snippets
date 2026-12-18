// Dropbox app-folder adapter with the list/read/write/remove/permission interface used by sync-engine.js.
import { normalizeType } from "./snippet-type.js";
import { parseSnippetFile, FolderReadError } from "./snippet-file.js";
import { DropboxAuthError } from "./dropbox-auth.js";
import { attachmentPath, normalizeAttachments } from "./attachments-model.js";

const API = "https://api.dropboxapi.com/2";
const CONTENT = "https://content.dropboxapi.com/2";
const NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/;

export const ATTACHMENT_CHUNK = 8 * 1024 * 1024;

export const MAX_RESYNCS = 5;

// Dropbox-API-Arg must be ASCII: characters above 0x7e travel as \uXXXX escapes (still valid JSON).
const apiArg = (o) => JSON.stringify(o).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

const abortError = () => new DOMException("Upload aborted", "AbortError");

class DropboxHttpError extends Error {
  constructor(status, body) {
    super(`Dropbox request failed (${status})`);
    this.name = "DropboxHttpError";
    this.status = status;
    this.body = body;
  }
}

export function createDropbox({ fetch, auth, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const path = (id) => `/${id}.json`;

  // One request with the retry rules: 401 -> force-refresh once; 429 -> wait Retry-After once;
  // 5xx / network error -> retry once. DropboxAuthError from auth propagates unchanged.
  async function call(url, { headers = {}, body } = {}) {
    let refreshed = false, rateLimited = false, retried = false;
    let token = await auth.accessToken();
    for (;;) {
      let res;
      try {
        res = await fetch(url, { method: "POST", headers: { ...headers, Authorization: `Bearer ${token}` }, body });
      } catch (err) {
        if (retried) throw err;
        retried = true;
        continue;
      }
      if (res.ok) return res;
      if (res.status === 401) {
        if (refreshed) throw new DropboxAuthError("Dropbox rejected the access token");
        refreshed = true;
        token = await auth.accessToken({ force: true });
        continue;
      }
      if (res.status === 429 && !rateLimited) {
        rateLimited = true;
        const raw = res.headers?.get?.("Retry-After");
        const secs = raw == null || String(raw).trim() === "" ? NaN : Number(raw);
        await sleep((Number.isFinite(secs) && secs >= 0 ? secs : 1) * 1000);
        continue;
      }
      if (res.status >= 500 && !retried) {
        retried = true;
        continue;
      }
      let text = "";
      try { text = await res.text(); } catch { /* ignore */ }
      throw new DropboxHttpError(res.status, text);
    }
  }
  // No-argument RPC endpoints take no body and no Content-Type.
  const rpc = (endpoint, payload) => payload === undefined
    ? call(`${API}${endpoint}`)
    : call(`${API}${endpoint}`, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const isNotFound = (err) => err instanceof DropboxHttpError && err.status === 409 && String(err.body).includes("not_found");
  const removePath = async (p) => {
    try {
      await rpc("/files/delete_v2", { path: p });
    } catch (err) {
      if (isNotFound(err)) return;
      throw err;
    }
  };
  const asRead = (err, what) => {
    if (err instanceof DropboxAuthError || err instanceof FolderReadError) return err;
    const wrapped = new FolderReadError(`${what} failed: ${err?.message ?? err}`);
    if (isNotFound(err)) wrapped.notFound = true;
    wrapped.transport = true; // network / HTTP failure, as opposed to an invalid file (callers may retry later instead of skipping)
    return wrapped;
  };

  return {
    // Local check only: no network.
    async permission() { return (await auth.hasLink()) ? "granted" : "denied"; },

    async list() {
      const out = [];
      try {
        let res = await rpc("/files/list_folder", { path: "", limit: 2000 });
        for (;;) {
          const page = await res.json();
          for (const e of page.entries ?? []) {
            if (e[".tag"] !== "file" || !NAME_RE.test(e.name)) continue;
            out.push({ id: e.name.slice(0, -5), fileModified: Date.parse(e.server_modified), size: e.size });
          }
          if (!page.has_more) break;
          res = await rpc("/files/list_folder/continue", { cursor: page.cursor });
        }
      } catch (err) {
        throw asRead(err, "list");
      }
      return out;
    },

    async read(id) {
      let text;
      try {
        const res = await call(`${CONTENT}/files/download`, { headers: { "Dropbox-API-Arg": apiArg({ path: path(id) }) } });
        text = await res.text();
      } catch (err) {
        throw asRead(err, "read");
      }
      const sn = parseSnippetFile(text);
      if (sn.id !== id) throw new FolderReadError("id does not match file name");
      return sn;
    },

    async write(sn) {
      const attachments = normalizeAttachments(sn.attachments);
      const res = await call(`${CONTENT}/files/upload`, {
        headers: {
          "Dropbox-API-Arg": apiArg({ path: path(sn.id), mode: "overwrite", mute: true }),
          "Content-Type": "application/octet-stream",
        },
        body: JSON.stringify({ version: 1, id: sn.id, name: sn.name, content: sn.content, tags: sn.tags, type: normalizeType(sn.type), created: sn.created, modified: sn.modified, ...(attachments.length ? { attachments } : {}) }, null, 2),
      });
      return { fileModified: Date.parse((await res.json()).server_modified) };
    },

    async remove(id) {
      await removePath(path(id));
    },

    async attachmentLink(snippetId, name) {
      try {
        const res = await rpc("/files/get_temporary_link", { path: attachmentPath(snippetId, name) });
        const link = (await res.json()).link;
        if (typeof link !== "string" || !link.startsWith("https://")) throw new Error("Dropbox returned no https link");
        return link;
      } catch (err) {
        if (isNotFound(err)) err.notFound = true;
        throw err;
      }
    },

    async removeAttachment(snippetId, name) {
      await removePath(attachmentPath(snippetId, name));
    },

    // Whole folder; the id is validated through attachmentPath.
    async removeAttachments(snippetId) {
      await removePath(attachmentPath(snippetId, "x").slice(0, -2));
    },

    // allocated is Infinity when there is no top-level number (team accounts): callers skip the pre-check.
    async spaceUsage() {
      const u = await (await rpc("/users/get_space_usage")).json();
      const a = u?.allocation?.allocated;
      return { used: Number(u?.used) || 0, allocated: Number.isFinite(a) ? a : Infinity };
    },

    // Single call up to ATTACHMENT_CHUNK, else an upload session (first chunk goes in start).
    // Resolves with the server's name (after autorename). Rejects NO_SPACE / AbortError.
    async uploadAttachment(snippetId, file, { onProgress, signal } = {}) {
      const target = attachmentPath(snippetId, file.name);
      const total = file.size;
      const octet = "application/octet-stream";
      const arg = (o) => ({ "Dropbox-API-Arg": apiArg(o), "Content-Type": octet });
      const checkAbort = () => { if (signal?.aborted) throw abortError(); };
      const send = async (endpoint, o, body) => {
        try {
          return await call(`${CONTENT}/files/${endpoint}`, { headers: arg(o), body });
        } catch (err) {
          if (err instanceof DropboxHttpError && err.status === 409 && String(err.body).includes("insufficient_space")) err.code = "NO_SPACE";
          throw err;
        }
      };
      const commit = { path: target, mode: "add", autorename: true, mute: true };
      let reported = 0;
      const progress = (n) => { reported = Math.max(reported, n); onProgress?.(reported, total); };
      let meta;
      checkAbort();
      if (total <= ATTACHMENT_CHUNK) {
        meta = await (await send("upload", commit, file)).json();
        progress(total);
      } else {
        const sessionId = (await (await send("upload_session/start", { close: false }, file.slice(0, ATTACHMENT_CHUNK))).json()).session_id;
        let sent = ATTACHMENT_CHUNK;
        let resynced = false, resyncs = 0;
        progress(sent);
        for (;;) {
          checkAbort();
          const last = total - sent <= ATTACHMENT_CHUNK;
          const chunk = file.slice(sent, last ? total : sent + ATTACHMENT_CHUNK);
          const cursor = { session_id: sessionId, offset: sent };
          try {
            if (last) {
              meta = await (await send("upload_session/finish", { cursor, commit }, chunk)).json();
              progress(total);
              break;
            }
            await send("upload_session/append_v2", { cursor, close: false }, chunk);
            sent += chunk.size;
            resynced = false;
            progress(sent);
          } catch (err) {
            let correct;
            if (!resynced && err instanceof DropboxHttpError && err.status === 409) {
              try { correct = JSON.parse(err.body)?.error?.correct_offset; } catch { /* not JSON */ }
            }
            if (!Number.isInteger(correct) || correct < 0 || correct > total || resyncs >= MAX_RESYNCS) throw err;
            resynced = true;
            resyncs++;
            sent = correct;
          }
        }
      }
      return { name: meta.name, id: meta.id, size: meta.size };
    },

    // The account id is the identity; the name is for display only (names and emails are not unique).
    async account() {
      const a = await (await rpc("/users/get_current_account")).json();
      return { id: a?.account_id || "", name: a?.name?.display_name || a?.email || "" };
    },
  };
}
