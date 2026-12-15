import { test } from "node:test";
import assert from "node:assert/strict";
import { editorUi, escapeAction, copyButtons, maxButton } from "../extension/lib/editor-ui.js";

test("no snippet open: read-only, no buttons, no tint", () => {
  assert.deepEqual(editorUi({ mode: "none", editing: false, dirty: false }),
    { readonly: true, buttons: "none", saveDisabled: true, tint: false, focus: false });
});
test("existing snippet in view mode: read-only with Edit, tinted (selected)", () => {
  assert.deepEqual(editorUi({ mode: "edit", editing: false, dirty: false }),
    { readonly: true, buttons: "edit", saveDisabled: true, tint: true, focus: false });
});
test("editing, clean: Cancel + Save, Save disabled, tinted", () => {
  assert.deepEqual(editorUi({ mode: "edit", editing: true, dirty: false }),
    { readonly: false, buttons: "cancel-save", saveDisabled: true, tint: true, focus: true });
});
test("editing, dirty: Save enabled", () => {
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: true }).saveDisabled, false);
});
test("deleted elsewhere: Save enabled even when clean (re-create)", () => {
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: false, deletedExternally: true }).saveDisabled, false);
});
test("new snippet counts as editing even if the flag is false", () => {
  assert.deepEqual(editorUi({ mode: "new", editing: false, dirty: false }),
    { readonly: false, buttons: "cancel-save", saveDisabled: true, tint: true, focus: true });
});
test("Esc disarms Delete first", () => assert.equal(escapeAction({ deleteArmed: true, editing: true }), "disarm-delete"));
test("Esc cancels editing", () => assert.equal(escapeAction({ editing: true }), "cancel-edit"));
test("Esc is ignored while a prompt is shown", () => assert.equal(escapeAction({ editing: true, promptShown: true }), "none"));
test("Esc does nothing in view mode", () => assert.equal(escapeAction({ editing: false }), "none"));
test("Esc still disarms Delete while a prompt is shown", () => assert.equal(escapeAction({ deleteArmed: true, promptShown: true }), "disarm-delete"));

test("Copy content shows in view mode only", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), false, "text"), "content");
});
test("Copy content is hidden while editing or adding a new snippet", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: true, dirty: false }), false, "text"), "none");
  assert.equal(copyButtons(editorUi({ mode: "new", editing: false, dirty: false }), false, "text"), "none");
});
test("Copy content is hidden while a prompt shows or nothing is open", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), true, "text"), "none");
  assert.equal(copyButtons(editorUi({ mode: "none", editing: false, dirty: false }), false, "text"), "none");
});
test("html snippet in view mode gets the Copy + Copy as code pair; none while editing or prompting", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), false, "html"), "pair");
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: true, dirty: false }), false, "html"), "none");
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), true, "html"), "none");
});
test("a missing or unknown type shows the single Copy content button", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), false, undefined), "content");
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), false, "markdown"), "content");
});

test("copyButtons: rich snippets get the pair, like html", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), false, "rich"), "pair");
});

test("editorUi.focus is true exactly while editing", () => {
  assert.equal(editorUi({ mode: "new", editing: false, dirty: false }).focus, true);
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: false }).focus, true);
  assert.equal(editorUi({ mode: "edit", editing: false, dirty: false }).focus, false);
  assert.equal(editorUi({ mode: "none", editing: false, dirty: false }).focus, false);
});

test("copyButtons: md snippets get the pair, like html and rich", () => {
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: false, dirty: false }), false, "md"), "pair");
  assert.equal(copyButtons(editorUi({ mode: "edit", editing: true, dirty: false }), false, "md"), "none");
});

test("Save stays disabled while the content is empty, even when the form is dirty (md -> rich can leave nothing)", () => {
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: true, contentEmpty: true }).saveDisabled, true);
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: true, contentEmpty: false }).saveDisabled, false);
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: true }).saveDisabled, false);
});

test("fullView in view mode: full width but still read-only with Edit", () => {
  const ui = editorUi({ mode: "edit", editing: false, dirty: false, fullView: true });
  assert.equal(ui.focus, true);
  assert.equal(ui.readonly, true);
  assert.equal(ui.buttons, "edit");
});
test("fullView with nothing open gives no full width", () => {
  assert.equal(editorUi({ mode: "none", editing: false, dirty: false, fullView: true }).focus, false);
});
test("editing without fullView is still full width", () => {
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: false, fullView: false }).focus, true);
});
test("maxButton: view mode toggles the pane, with or without a resizable window", () => {
  assert.deepEqual(maxButton({ mode: "edit", editing: false, canResize: false }), { visible: true, action: "pane" });
  assert.deepEqual(maxButton({ mode: "edit", editing: false, canResize: true }), { visible: true, action: "pane" });
});
test("maxButton: editing resizes the window, only where that is possible", () => {
  assert.deepEqual(maxButton({ mode: "edit", editing: true, canResize: true }), { visible: true, action: "window" });
  assert.deepEqual(maxButton({ mode: "edit", editing: true, canResize: false }), { visible: false, action: null });
  assert.deepEqual(maxButton({ mode: "new", editing: false, canResize: true }), { visible: true, action: "window" });
  assert.deepEqual(maxButton({ mode: "new", editing: false, canResize: false }), { visible: false, action: null });
});
test("maxButton: nothing open, no button", () => {
  assert.deepEqual(maxButton({ mode: "none", editing: false, canResize: true }), { visible: false, action: null });
});
test("Esc leaves full-width view", () => assert.equal(escapeAction({ fullView: true }), "leave-full-view"));
test("Esc disarms Delete before leaving full-width view", () => assert.equal(escapeAction({ fullView: true, deleteArmed: true }), "disarm-delete"));
test("Esc cancels editing before leaving full-width view", () => assert.equal(escapeAction({ fullView: true, editing: true }), "cancel-edit"));
test("Esc ignored in full-width view while a prompt shows", () => assert.equal(escapeAction({ fullView: true, promptShown: true }), "none"));
