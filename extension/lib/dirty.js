import { normalizeType } from "./snippet-type.js";
// Compares editor forms: used to enable Save only when something changed.
export function formsEqual(a, b) {
  return (
    a.name === b.name &&
    a.content === b.content &&
    normalizeType(a.type) === normalizeType(b.type) &&
    a.tags.length === b.tags.length &&
    a.tags.every((t, i) => t === b.tags[i])
  );
}

// Whether the editor holds unsaved changes. On a new snippet with no name and no content, type and tags alone are not
// a change (nothing to save yet); everywhere else they count.
export function formDirty(form, baseline, mode) {
  if (mode === "none") return false;
  if (mode === "new" && !form.name && !form.content) return false;
  return !formsEqual(form, baseline);
}
