// Attachment orchestrator: all Dropbox work for snippet attachments.
// Shared by extension UI and PWA. No DOM, no chrome.* APIs.
import { normalizeAttachments } from "./attachments-model.js";
import { withSnippetLock } from "./snippet-lock.js";

export class AttachmentError extends Error {
  constructor(code, extra = {}) {
    super(code);
    this.name = "AttachmentError";
    this.code = code;
    Object.assign(this, extra);
  }
}

export function createAttachments({ folder, store, isOnline = () => navigator.onLine, isLinked = async () => true }) {
  const chains = new Map();
  function serialize(id, fn) {
    const prev = chains.get(id) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => {});
    chains.set(id, tail);
    tail.then(() => { if (chains.get(id) === tail) chains.delete(id); });
    return run;
  }

  async function requireRemote() {
    if (!(await isLinked())) throw new AttachmentError("NOT_LINKED");
    if (!isOnline()) throw new AttachmentError("OFFLINE");
  }

  // Read fresh remote JSON (pushing the local snippet first if the remote has none),
  // change only `attachments`, write, mirror into the store. `modified` is never touched.
  // Holds the per-snippet lock (shared with sync) for read -> write -> setAttachments; never held during uploads.
  function updateManifest(id, change) {
    return withSnippetLock(id, async () => {
      let remote;
      try {
        remote = await folder.read(id);
      } catch (err) {
        if (!err?.notFound) throw err;
        const local = await store.get(id);
        if (!local) throw new AttachmentError("SNIPPET_GONE");
        await folder.write(local);
        remote = local;
      }
      const attachments = normalizeAttachments(change(normalizeAttachments(remote.attachments)));
      await folder.write({ ...remote, attachments });
      await store.setAttachments(id, attachments);
      return attachments;
    });
  }

  const lc = (s) => String(s).toLowerCase();

  return {
    add(snippetId, files, hooks = {}) {
      const { onFile, onProgress, signal } = hooks;
      return serialize(snippetId, async () => {
        await requireRemote();
        const { used, allocated } = await folder.spaceUsage();
        const needed = files.reduce((n, f) => n + (f.size || 0), 0);
        if (Number.isFinite(allocated)) {
          const free = allocated - used;
          if (needed > free) throw new AttachmentError("NO_SPACE", { needed, free });
        }
        const added = [];
        const failed = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          if (signal?.aborted) { failed.push({ name: f.name, code: "ABORTED" }); onFile?.(i, "failed", { code: "ABORTED" }); continue; }
          onFile?.(i, "start");
          let entry;
          try {
            entry = await folder.uploadAttachment(snippetId, f, { onProgress: (sent, total) => onProgress?.(i, sent, total), signal });
          } catch (err) {
            const code = err?.code === "NO_SPACE" ? "NO_SPACE" : "UPLOAD_FAILED";
            failed.push({ name: f.name, code });
            onFile?.(i, "failed", { code });
            continue;
          }
          try {
            await updateManifest(snippetId, (list) => [...list, entry]);
          } catch (err) {
            try { await folder.removeAttachment(snippetId, entry.name); } catch { /* best effort */ }
            if (err instanceof AttachmentError && err.code === "SNIPPET_GONE") throw err;
            failed.push({ name: f.name, code: "MANIFEST_FAILED" });
            onFile?.(i, "failed", { code: "MANIFEST_FAILED" });
            continue;
          }
          added.push(entry);
          onFile?.(i, "done", entry);
        }
        return { added, failed };
      });
    },

    remove(snippetId, name) {
      return serialize(snippetId, async () => {
        await requireRemote();
        await folder.removeAttachment(snippetId, name);
        await updateManifest(snippetId, (list) => list.filter((a) => lc(a.name) !== lc(name)));
      });
    },

    dropEntry(snippetId, name) {
      return serialize(snippetId, async () => {
        await requireRemote();
        await updateManifest(snippetId, (list) => list.filter((a) => lc(a.name) !== lc(name)));
      });
    },

    async link(snippetId, name) {
      await requireRemote();
      try {
        return await folder.attachmentLink(snippetId, name);
      } catch (err) {
        if (err?.notFound) throw new AttachmentError("FILE_MISSING");
        throw err;
      }
    },

    deleteSnippet(snippetId, { unlinkedOk = false } = {}) {
      return serialize(snippetId, async () => {
      const sn = await store.get(snippetId);
      if (sn?.attachments?.length) {
        const linked = await isLinked();
        if (linked && !isOnline()) throw new AttachmentError("OFFLINE");
        if (!linked) {
          if (!unlinkedOk) throw new AttachmentError("NOT_LINKED");
        } else {
          await folder.removeAttachments(snippetId);
        }
      }
      await store.remove(snippetId);
      });
    },
  };
}
