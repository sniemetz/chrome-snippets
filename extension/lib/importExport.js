import { normalizeTags, allTags } from "./tags.js";
import { k } from "./i18n.js";
import { normalizeType } from "./snippet-type.js";
import { normalizeAttachments } from "./attachments-model.js";

// Ids from files become sync file names (<id>.json): only canonical UUIDs are trusted.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validId = (id) => typeof id === "string" && UUID_RE.test(id);

export function exportJson(snippets) {
  const out = snippets.map(({ id, name, content, tags, type, created, modified, attachments }) => ({
    id, name, content, tags, type: normalizeType(type), created, modified,
    ...(attachments?.length ? { attachments } : {}),
  }));
  return JSON.stringify({ version: 1, snippets: out }, null, 2);
}

export function exportFilename(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `snippets-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.json`;
}

const withAttachments = (raw) => {
  const a = normalizeAttachments(raw);
  return a.length ? { attachments: a } : {};
};

export function parseFile(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, error: "BAD_JSON" };
  }
  if (!obj || obj.version !== 1) return { ok: false, error: "BAD_VERSION" };
  if (!Array.isArray(obj.snippets)) return { ok: false, error: "NO_SNIPPET_LIST" };
  const snippets = [];
  for (const [i, e] of obj.snippets.entries()) {
    const bad = (reason) => ({ ok: false, error: "BAD_ENTRY", entry: i + 1, reason });
    if (!e || typeof e !== "object") return bad("NOT_OBJECT");
    if (typeof e.name !== "string" || !e.name.trim()) return bad("NAME_MISSING");
    if (typeof e.content !== "string" || !e.content) return bad("CONTENT_MISSING");
    if (!Array.isArray(e.tags) || e.tags.some((t) => typeof t !== "string")) return bad("TAGS_INVALID");
    snippets.push({
      ...(validId(e.id) ? { id: e.id } : {}),
      name: e.name.trim(),
      content: e.content,
      tags: e.tags,
      type: normalizeType(e.type),
      created: Number.isFinite(e.created) ? e.created : 0,
      modified: Number.isFinite(e.modified) ? e.modified : 0,
      ...withAttachments(e.attachments),
    });
  }
  return { ok: true, snippets };
}

// Keeps an entry's own id (so sync sees the same snippet again) unless it is missing or already taken.
function build(entries, known, { now, uuid }, takenIds = new Set()) {
  const t = now();
  return entries.map((e) => {
    const id = validId(e.id) && !takenIds.has(e.id) ? e.id : uuid();
    takenIds.add(id);
    return {
      id,
      name: e.name,
      content: e.content,
      tags: normalizeTags(e.tags, known),
      type: normalizeType(e.type),
      created: e.created || t,
      modified: e.modified || t,
      ...withAttachments(e.attachments),
    };
  });
}

function dedupe(entries, taken) {
  const seen = new Set(taken);
  const kept = [];
  let skipped = 0;
  for (const e of entries) {
    const k = e.name.toLowerCase();
    if (seen.has(k)) { skipped++; continue; }
    seen.add(k);
    kept.push(e);
  }
  return { kept, skipped };
}

export function mergeAdditive(existing, incoming, opts) {
  const { kept, skipped } = dedupe(incoming, existing.map((s) => s.name.toLowerCase()));
  const known = allTags(existing);
  const added = build(kept, known, opts, new Set(existing.map((s) => s.id)));
  // tags added by earlier incoming entries also set spelling for later ones
  const all = [...existing];
  for (const s of added) {
    s.tags = normalizeTags(s.tags, allTags(all));
    all.push(s);
  }
  return { snippets: all, added: added.length, skipped };
}

export function restoreList(incoming, opts) {
  const { kept } = dedupe(incoming, []);
  const out = [];
  for (const s of build(kept, [], opts)) {
    s.tags = normalizeTags(s.tags, allTags(out));
    out.push(s);
  }
  return out;
}


// Text for a parseFile failure (codes -> localized message). The entry number is a substitution.
const IMPORT_ERRORS = { BAD_JSON: k("importBadJson"), BAD_VERSION: k("importBadVersion"), NO_SNIPPET_LIST: k("importNoList") };
const ENTRY_ERRORS = {
  NOT_OBJECT: k("importEntryNotObject"), NAME_MISSING: k("importEntryNameMissing"),
  CONTENT_MISSING: k("importEntryContentMissing"), TAGS_INVALID: k("importEntryTagsInvalid"),
};
export function importErrorMessage(res, t) {
  if (res.error === "BAD_ENTRY") return t(ENTRY_ERRORS[res.reason] ?? k("importBadJson"), [String(res.entry)]);
  return t(IMPORT_ERRORS[res.error] ?? k("importBadJson"));
}
