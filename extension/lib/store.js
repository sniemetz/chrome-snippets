import { normalizeTags, allTags } from "./tags.js";
import { previewOf, sortSnippets, MIN_CONTENT_QUERY } from "./filter.js";
import { normalizeType } from "./snippet-type.js";
import { normalizeAttachments } from "./attachments-model.js";

// Storage layout (chrome.storage.local):
//   "meta"   -> [{ id, name, tags, type, preview, created, modified, attachments }]   (type: "text" | "html" | "rich", missing = "text")
//   "c:<id>" -> content string
// Content is read only to edit (get), paste (get) or search (search), never to list.
const META = "meta";
const ck = (id) => `c:${id}`;
const CHUNK = 25;
const lc = (s) => s.toLowerCase();

export class StoreError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = "StoreError";
    this.code = code;
  }
}

const toMeta = (s) => ({
  id: s.id, name: s.name, tags: s.tags, type: normalizeType(s.type), preview: previewOf(normalizeType(s.type), s.content), created: s.created, modified: s.modified,
  attachments: normalizeAttachments(s.attachments),
});

// Every write is a read-modify-write of the whole `meta` list. The service worker (sync) and extension
// pages both write, so writes are serialized: across contexts with Web Locks, else within this context.
let memChain = Promise.resolve();
const memLock = (fn) => {
  const run = memChain.then(fn);
  memChain = run.catch(() => {});
  return run;
};
const defaultLock = (fn) => (globalThis.navigator?.locks ? navigator.locks.request("snippet-store", fn) : memLock(fn));
const WRITES = ["add", "update", "remove", "renameTag", "deleteTag", "replaceAll", "addMany", "upsertMany", "removeMany", "setAttachments"];

export function createStore(
  area = globalThis.chrome?.storage?.local,
  { now = Date.now, uuid = () => crypto.randomUUID(), lock = defaultLock } = {},
) {
  const readMeta = async () => ((await area.get(META))[META] ?? []).map((m) => ({ ...m, type: normalizeType(m.type), attachments: normalizeAttachments(m.attachments) }));

  function validate(metas, { name, content, tags, type }, selfId) {
    const n = String(name ?? "").trim();
    if (!n) throw new StoreError("NAME_REQUIRED");
    if (!content) throw new StoreError("CONTENT_REQUIRED");
    const lower = lc(n);
    if (metas.some((m) => m.id !== selfId && lc(m.name) === lower)) throw new StoreError("DUPLICATE_NAME");
    return { name: n, content, tags: normalizeTags(tags ?? [], allTags(metas)), type: normalizeType(type) };
  }

  // Reads content for ids in bounded chunks; calls visit(id, content) and keeps nothing.
  async function scanContent(ids, visit) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const slice = ids.slice(i, i + CHUNK);
      const got = await area.get(slice.map(ck));
      for (const id of slice) visit(id, got[ck(id)] ?? "");
    }
  }

  const api = {
    listMeta: async () => sortSnippets(await readMeta()),

    // Full snippets. Reads ALL content: used only by Export.
    async list() {
      const metas = await readMeta();
      const content = new Map();
      await scanContent(metas.map((m) => m.id), (id, c) => content.set(id, c));
      return metas.map((m) => ({ id: m.id, name: m.name, content: content.get(m.id), tags: m.tags, type: normalizeType(m.type), created: m.created, modified: m.modified, attachments: normalizeAttachments(m.attachments) }));
    },

    async get(id) {
      const got = await area.get([META, ck(id)]);
      const m = (got[META] ?? []).find((x) => x.id === id);
      if (!m) return undefined;
      return { id: m.id, name: m.name, content: got[ck(id)] ?? "", tags: m.tags, type: normalizeType(m.type), created: m.created, modified: m.modified, attachments: normalizeAttachments(m.attachments) };
    },

    async search({ query = "", tag = "" } = {}) {
      const metas = await readMeta();
      const t = lc(tag);
      const q = lc(query);
      const pool = metas.filter((m) => !t || m.tags.some((x) => lc(x) === t));
      if (!q) return sortSnippets(pool);
      const hit = new Set();
      const rest = [];
      for (const m of pool) {
        if (lc(m.name).includes(q) || m.tags.some((x) => lc(x).includes(q)) || normalizeAttachments(m.attachments).some((a) => lc(a.name).includes(q))) hit.add(m.id);
        else rest.push(m.id);
      }
      if (q.length >= MIN_CONTENT_QUERY) await scanContent(rest, (id, c) => { if (lc(c).includes(q)) hit.add(id); });
      return sortSnippets(pool.filter((m) => hit.has(m.id)));
    },

    async add(input) {
      const metas = await readMeta();
      const t = now();
      const snippet = { id: uuid(), ...validate(metas, input), attachments: normalizeAttachments(input.attachments), created: t, modified: t };
      await area.set({ [META]: [...metas, toMeta(snippet)], [ck(snippet.id)]: snippet.content });
      return snippet;
    },

    async update(id, input) {
      const metas = await readMeta();
      const i = metas.findIndex((m) => m.id === id);
      if (i < 0) throw new StoreError("NOT_FOUND");
      const updated = { id, created: metas[i].created, ...validate(metas, input, id), attachments: normalizeAttachments(metas[i].attachments), modified: now() };
      metas[i] = toMeta(updated);
      await area.set({ [META]: metas, [ck(id)]: updated.content });
      return updated;
    },

    // Meta only: attachment changes never touch `modified` or content.
    async setAttachments(id, attachments) {
      const metas = await readMeta();
      const i = metas.findIndex((m) => m.id === id);
      if (i < 0) return false;
      metas[i] = { ...metas[i], attachments: normalizeAttachments(attachments) };
      await area.set({ [META]: metas });
      return true;
    },

    async remove(id) {
      await area.set({ [META]: (await readMeta()).filter((m) => m.id !== id) });
      await area.remove(ck(id));
    },

    // Tag operations rewrite `meta` only; no content key is read or written.
    async renameTag(from, to) {
      const target = String(to ?? "").trim();
      if (!target) throw new StoreError("TAG_REQUIRED");
      const metas = await readMeta();
      const f = lc(String(from ?? "").trim());
      const merged = allTags(metas).find((t) => lc(t) === lc(target) && lc(t) !== f);
      const next = merged ?? target;
      let changed = 0;
      const out = metas.map((m) => {
        if (!m.tags.some((x) => lc(x) === f)) return m;
        changed++;
        return { ...m, tags: normalizeTags(m.tags.map((x) => (lc(x) === f ? next : x)), []), modified: now() };
      });
      if (changed) await area.set({ [META]: out });
      return changed;
    },

    async deleteTag(tag) {
      const t = lc(String(tag ?? "").trim());
      const metas = await readMeta();
      let changed = 0;
      const out = metas.map((m) => {
        if (!m.tags.some((x) => lc(x) === t)) return m;
        changed++;
        return { ...m, tags: m.tags.filter((x) => lc(x) !== t), modified: now() };
      });
      if (changed) await area.set({ [META]: out });
      return changed;
    },

    async replaceAll(snippets) {
      const old = await readMeta();
      const entries = { [META]: snippets.map(toMeta) };
      for (const s of snippets) entries[ck(s.id)] = s.content;
      await area.set(entries);
      const keep = new Set(snippets.map((s) => s.id));
      const orphans = old.filter((m) => !keep.has(m.id)).map((m) => ck(m.id));
      if (orphans.length) await area.remove(orphans);
    },

    async addMany(snippets) {
      const entries = { [META]: [...(await readMeta()), ...snippets.map(toMeta)] };
      for (const s of snippets) entries[ck(s.id)] = s.content;
      await area.set(entries);
    },

    // Sync support: verbatim writes (id, created, modified kept as given); caller has validated.
    async upsertMany(snippets) {
      const metas = await readMeta();
      const entries = {};
      for (const sn of snippets) {
        const i = metas.findIndex((m) => m.id === sn.id);
        if (i >= 0) metas[i] = toMeta(sn);
        else metas.push(toMeta(sn));
        entries[ck(sn.id)] = sn.content;
      }
      entries[META] = metas;
      await area.set(entries);
    },

    async removeMany(ids) {
      const drop = new Set(ids);
      const metas = await readMeta();
      const gone = metas.filter((m) => drop.has(m.id)).map((m) => ck(m.id));
      if (!gone.length) return;
      await area.set({ [META]: metas.filter((m) => !drop.has(m.id)) });
      await area.remove(gone);
    },
  };
  for (const name of WRITES) {
    const fn = api[name];
    api[name] = (...args) => lock(() => fn(...args));
  }
  return api;
}
