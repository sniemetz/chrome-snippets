import { normalizeType } from "./snippet-type.js";
// Pure rules for the snippet editor's view/edit states (see docs/superpowers/specs/2026-11-28-edit-mode-design.md).
// mode: "none" | "edit" | "new". A new snippet always counts as editing.
export function editorUi({ mode, editing, dirty, deletedExternally = false, contentEmpty = false, fullView = false }) {
  if (mode === "none") return { readonly: true, buttons: "none", saveDisabled: true, tint: false, focus: false };
  const isEditing = mode === "new" || editing;
  return {
    readonly: !isEditing,
    buttons: isEditing ? "cancel-save" : "edit",
    saveDisabled: contentEmpty || (!dirty && !deletedExternally), // empty content cannot be saved (a type switch can leave nothing)
    tint: true, // any open snippet (selected or new) tints the pane
    focus: isEditing || fullView, // full width: list, header and footer are hidden (editing, or the view-mode toggle)
  };
}

// Copy buttons are a view-mode action; while editing, the text field's own select-and-copy does the job.
// "content" = the single Copy content pill; "pair" = Copy + Copy as code (html, rich and md snippets).
export function copyButtons(ui, promptShown, type) {
  if (ui.buttons !== "edit" || promptShown) return "none";
  return normalizeType(type) === "text" ? "content" : "pair";
}

// What Esc does at document level. Tag suggestions handle their own Esc first (they stop propagation).
export function escapeAction({ deleteArmed = false, promptShown = false, editing = false, fullView = false }) {
  if (deleteArmed) return "disarm-delete";
  if (editing && !promptShown) return "cancel-edit";
  if (fullView && !editing && !promptShown) return "leave-full-view";
  return "none";
}

// The one overlay button over the text area. View mode: toggles full-width view ("pane").
// Editing: resizes the window ("window"), only where the window can be resized (the manager).
export function maxButton({ mode, editing, canResize }) {
  if (mode === "none") return { visible: false, action: null };
  if (mode === "new" || editing) return canResize ? { visible: true, action: "window" } : { visible: false, action: null };
  return { visible: true, action: "pane" };
}
