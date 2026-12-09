import { normalizeType } from "./snippet-type.js";
// Pure rules for the snippet editor's view/edit states (see docs/superpowers/specs/2026-11-28-edit-mode-design.md).
// mode: "none" | "edit" | "new". A new snippet always counts as editing.
export function editorUi({ mode, editing, dirty, deletedExternally = false, contentEmpty = false }) {
  if (mode === "none") return { readonly: true, buttons: "none", saveDisabled: true, tint: false, focus: false };
  const isEditing = mode === "new" || editing;
  return {
    readonly: !isEditing,
    buttons: isEditing ? "cancel-save" : "edit",
    saveDisabled: contentEmpty || (!dirty && !deletedExternally), // empty content cannot be saved (a type switch can leave nothing)
    tint: true, // any open snippet (selected or new) tints the pane
    focus: isEditing, // full-width editing: list, header and footer are hidden
  };
}

// Copy buttons are a view-mode action; while editing, the text field's own select-and-copy does the job.
// "content" = the single Copy content pill; "pair" = Copy HTML + Copy raw (html snippets), Copy + Copy as text (rich).
export function copyButtons(ui, promptShown, type) {
  if (ui.buttons !== "edit" || promptShown) return "none";
  return normalizeType(type) === "text" ? "content" : "pair";
}

// What Esc does at document level. Tag suggestions handle their own Esc first (they stop propagation).
export function escapeAction({ deleteArmed = false, promptShown = false, editing = false }) {
  if (deleteArmed) return "disarm-delete";
  if (editing && !promptShown) return "cancel-edit";
  return "none";
}
