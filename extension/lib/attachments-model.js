// Attachment manifest: [{ name, id, size }] in the snippet JSON. Names come from files and become
// Dropbox paths, so every name is checked before it is trusted or used to build a path.
const MAX_NAME = 255;
const UNSAFE_CHARS = /[\/\\\u0000-\u001f\u007f]/;

export function isSafeName(name) {
  return typeof name === "string" && name.length > 0 && name.length <= MAX_NAME
    && name !== "." && name !== ".." && !UNSAFE_CHARS.test(name);
}

const validEntry = (e) => !!e && typeof e === "object" && isSafeName(e.name)
  && typeof e.id === "string" && Number.isFinite(e.size) && e.size >= 0;

export function normalizeAttachments(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const e of raw) {
    if (!validEntry(e)) continue;
    const key = e.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: e.name, id: e.id, size: e.size });
  }
  return out;
}

export function attachmentPath(snippetId, name) {
  if (!isSafeName(snippetId)) throw new Error("unsafe snippet id");
  if (!isSafeName(name)) throw new Error("unsafe attachment name");
  return `/attachments/${snippetId}/${name}`;
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentRows(attachments, { linked, online }) {
  const can = !!linked && !!online;
  return attachments.map((a) => ({ name: a.name, sizeText: formatSize(a.size), canOpen: can, canDelete: can }));
}
