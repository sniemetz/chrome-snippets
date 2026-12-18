// Editor model for one snippet (pure logic, no DOM): form, dirty check, type switch, save with the store's rules,
// and what to do when the snippet changes underneath (a sync pull).
import { StoreError } from "../lib/store.js";
import { convertContent, switchNotice } from "../lib/type-convert.js";
import { formDirty } from "../lib/dirty.js";
import { classifyExternalChange } from "../lib/editor-sync.js";
import { normalizeTags, allTags } from "../lib/tags.js";
import { normalizeType } from "../lib/snippet-type.js";

const TYPES = ["text", "html", "md", "rich"];
const CODES = new Set(["NAME_REQUIRED", "CONTENT_REQUIRED", "DUPLICATE_NAME", "NOT_FOUND"]);
const lc = (s) => s.toLowerCase();

const formOf = (sn) => ({ name: sn.name, content: sn.content, type: normalizeType(sn.type), tags: [...sn.tags] });

// snippet: a full snippet (opens in "view") or null (a new snippet, opens in "new").
export function createEditor({ store, snippet = null, t, now = Date.now }) {
  let current = snippet; // the stored snippet as last loaded or saved; null while new
  let baseline = snippet ? formOf(snippet) : { name: "", content: "", type: "text", tags: [] };
  let mode = snippet ? "view" : "new";
  let deleted = false; // deleted elsewhere while open

  const form = { ...baseline, tags: [...baseline.tags] };
  const dirty = () => formDirty(form, baseline, mode === "view" ? "none" : mode);
  const saved = (sn) => {
    current = sn;
    baseline = formOf(sn);
    mode = "view";
    deleted = false;
    return { ok: true, snippet: sn };
  };

  // The store validates add and update; upsertMany does not, so re-creating a deleted snippet applies the same rules here.
  async function recreate() {
    const name = form.name.trim();
    if (!name) return { ok: false, code: "NAME_REQUIRED" };
    if (!form.content) return { ok: false, code: "CONTENT_REQUIRED" };
    const metas = await store.listMeta();
    if (metas.some((m) => m.id !== current.id && lc(m.name) === lc(name))) return { ok: false, code: "DUPLICATE_NAME" };
    const sn = { id: current.id, name, content: form.content, tags: normalizeTags(form.tags, allTags(metas)), type: form.type, created: current.created, modified: now() };
    await store.upsertMany([sn]);
    return saved(sn);
  }

  return {
    get mode() { return mode; },
    get canEdit() { return true; },
    types: TYPES,
    form,

    setName(v) { form.name = v; },
    setContent(v) { form.content = v; },
    setTags(v) { form.tags = [...v]; },
    setType(to) {
      if (!TYPES.includes(to) || to === form.type) return { notice: null };
      const from = form.type;
      const old = form.content;
      const { content, lossy } = convertContent(from, to, old);
      form.type = to;
      form.content = content;
      return { notice: switchNotice(from, to, old, lossy, t) };
    },

    startEdit() {
      if (mode !== "view" || !this.canEdit) return false;
      mode = "edit";
      return true;
    },
    cancel() { return mode !== "view" && dirty() ? "needs-confirm" : "closed"; },
    dirty,
    saveDisabled() {
      if (mode === "view") return true;
      return !form.content || (!dirty() && !deleted); // empty content cannot be saved (a type switch can leave nothing)
    },

    async save() {
      if (mode === "view") return { ok: false, code: "NOT_FOUND" };
      try {
        if (deleted) return await recreate();
        return saved(mode === "new" ? await store.add(form) : await store.update(current.id, form));
      } catch (err) {
        if (err instanceof StoreError && CODES.has(err.code)) return { ok: false, code: err.code };
        throw err;
      }
    },

    // Attachments of the stored snippet (fresh from the store: they change outside the form).
    async attachments() {
      return current ? (await store.get(current.id))?.attachments ?? [] : [];
    },

    // del(id): the attachments API's deleteSnippet (removes the files too); without it the snippet alone goes.
    async remove(del) {
      if (!current) return;
      if (del) await del(current.id); else await store.remove(current.id);
    },

    // currentMeta: the open snippet's meta now, undefined when it is gone.
    externalChange(currentMeta) {
      if (!current) return "none";
      const r = classifyExternalChange(current, currentMeta, dirty());
      deleted = r === "notice-deleted";
      return r;
    },
  };
}
