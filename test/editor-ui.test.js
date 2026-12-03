import { test } from "node:test";
import assert from "node:assert/strict";
import { editorUi, escapeAction, copyButtonVisible } from "../extension/lib/editor-ui.js";

test("no snippet open: read-only, no buttons, no tint", () => {
  assert.deepEqual(editorUi({ mode: "none", editing: false, dirty: false }),
    { readonly: true, buttons: "none", saveDisabled: true, tint: false });
});
test("existing snippet in view mode: read-only with Edit, tinted (selected)", () => {
  assert.deepEqual(editorUi({ mode: "edit", editing: false, dirty: false }),
    { readonly: true, buttons: "edit", saveDisabled: true, tint: true });
});
test("editing, clean: Cancel + Save, Save disabled, tinted", () => {
  assert.deepEqual(editorUi({ mode: "edit", editing: true, dirty: false }),
    { readonly: false, buttons: "cancel-save", saveDisabled: true, tint: true });
});
test("editing, dirty: Save enabled", () => {
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: true }).saveDisabled, false);
});
test("deleted elsewhere: Save enabled even when clean (re-create)", () => {
  assert.equal(editorUi({ mode: "edit", editing: true, dirty: false, deletedExternally: true }).saveDisabled, false);
});
test("new snippet counts as editing even if the flag is false", () => {
  assert.deepEqual(editorUi({ mode: "new", editing: false, dirty: false }),
    { readonly: false, buttons: "cancel-save", saveDisabled: true, tint: true });
});
test("Esc disarms Delete first", () => assert.equal(escapeAction({ deleteArmed: true, editing: true }), "disarm-delete"));
test("Esc cancels editing", () => assert.equal(escapeAction({ editing: true }), "cancel-edit"));
test("Esc is ignored while a prompt is shown", () => assert.equal(escapeAction({ editing: true, promptShown: true }), "none"));
test("Esc does nothing in view mode", () => assert.equal(escapeAction({ editing: false }), "none"));
test("Esc still disarms Delete while a prompt is shown", () => assert.equal(escapeAction({ deleteArmed: true, promptShown: true }), "disarm-delete"));

test("Copy content shows in view mode only", () => {
  assert.equal(copyButtonVisible(editorUi({ mode: "edit", editing: false, dirty: false }), false), true);
});
test("Copy content is hidden while editing or adding a new snippet", () => {
  assert.equal(copyButtonVisible(editorUi({ mode: "edit", editing: true, dirty: false }), false), false);
  assert.equal(copyButtonVisible(editorUi({ mode: "new", editing: false, dirty: false }), false), false);
});
test("Copy content is hidden while a prompt shows or nothing is open", () => {
  assert.equal(copyButtonVisible(editorUi({ mode: "edit", editing: false, dirty: false }), true), false);
  assert.equal(copyButtonVisible(editorUi({ mode: "none", editing: false, dirty: false }), false), false);
});
