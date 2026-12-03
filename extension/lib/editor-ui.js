// Pure rules for the snippet editor's view/edit states (see docs/superpowers/specs/2026-11-28-edit-mode-design.md).
// mode: "none" | "edit" | "new". A new snippet always counts as editing.
export function editorUi({ mode, editing, dirty, deletedExternally = false }) {
  if (mode === "none") return { readonly: true, buttons: "none", saveDisabled: true, tint: false };
  const isEditing = mode === "new" || editing;
  return {
    readonly: !isEditing,
    buttons: isEditing ? "cancel-save" : "edit",
    saveDisabled: !dirty && !deletedExternally,
    tint: true, // any open snippet (selected or new) tints the pane
  };
}

// "Copy content" is a view-mode action; while editing, the text field's own select-and-copy does the job.
export function copyButtonVisible(ui, promptShown) {
  return ui.buttons === "edit" && !promptShown;
}

// What Esc does at document level. Tag suggestions handle their own Esc first (they stop propagation).
export function escapeAction({ deleteArmed = false, promptShown = false, editing = false }) {
  if (deleteArmed) return "disarm-delete";
  if (editing && !promptShown) return "cancel-edit";
  return "none";
}
