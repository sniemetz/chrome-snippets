// Marks a message key for the i18n guard scan (shared with the PWA, so no import of lib/i18n.js).
const k = (key) => key;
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

const ERROR_KEYS = {
  OFFLINE: k("attachmentErrorOffline"), NOT_LINKED: k("attachmentErrorNotLinked"), FILE_MISSING: k("attachmentErrorFileMissing"),
  SNIPPET_GONE: k("attachmentErrorSnippetGone"), MANIFEST_FAILED: k("attachmentErrorManifestFailed"), NO_SPACE: k("attachmentErrorNoSpace"),
  UPLOAD_FAILED: k("attachmentErrorUploadFailed"), ABORTED: k("attachmentErrorAborted"),
};
// Message key for an AttachmentError code; unknown or missing codes get the generic message.
export function attachmentErrorKey(code) {
  return Object.hasOwn(ERROR_KEYS, code) ? ERROR_KEYS[code] : k("attachmentErrorGeneric");
}

// What deleting a snippet needs: plain remove, a confirm that also deletes the files, a warning that files remain
// in Dropbox (not linked), or a block (linked but offline: the folder cannot be deleted).
export function deletePlan(attachments, { linked, online }) {
  if (!attachments || attachments.length === 0) return "plain";
  if (!linked) return "warn-unlinked";
  return online ? "prompt" : "blocked-offline";
}

// Label of the form button that opens the attachments pane: Add (none), "1 attachment", "N attachments".
export function attachmentsButton(count) {
  if (count <= 0) return { key: k("attachmentsButtonAdd"), count: 0 };
  return { key: count === 1 ? k("attachmentsButtonOne") : k("attachmentsButtonMany"), count };
}

// Hand-off from the toolbar popup: the snippet id in session storage, or null for anything else.
export function parseOpenAttachments(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}
