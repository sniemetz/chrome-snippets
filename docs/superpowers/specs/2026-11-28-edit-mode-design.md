# Edit mode for the snippet editor (design)

Date: 2026-11-28. Size: small change. Status: awaiting approval.

## Intent
- Stop accidental edits: an existing snippet opens read-only; editing is a deliberate act.
- Make the open snippet obvious: tinted right pane whenever a snippet is selected or a new one is open (revised 2026-11-28; editing is shown by unmuted fields and Cancel/Save).
- Keep all prompts about the snippet next to the snippet.

## Goals / non-goals
- Goals: view/edit split, Edit / Save / Cancel buttons, in-pane prompts, editing tint. Both views (manager window and toolbar popup).
- Non-goals: autosave of edits (still never), changes to sync, tags panel, list, or Delete.
- Anti-goal: select-and-copy from a snippet must keep working in view mode.

## Approaches
- A (chosen): add an `editing` flag next to `mode` (`none | edit | new`); derive UI from a pure function.
- B: separate view and edit forms. Rejected: duplicates markup and focus handling.
- C: real `disabled` fields. Rejected: text cannot be selected.

## Design
- State: `mode` (none | edit | new) + `editing` (bool). `new` is always editing. `edit` starts with `editing = false`. New snippets have no Edit button.
- View mode: name and content `readonly` (muted style); chips and tag input inert (no remove, no add). "Copy content" works. Row shows **Edit**.
- Edit click: `editing = true`, row shows **Cancel** (left) and **Save**; focus the content textarea. Save stays disabled until fields change (as today).
- Save: saves, returns to view mode with the saved values. Cancel: resets to `baseline`, returns to view mode. For `new`: row shows **Cancel** + **Save** (see "Cancel, Esc and leaving").
- Prompts move from the footer into the Save row; they replace the buttons while shown:
  - "Unsaved changes." [Keep editing] [Discard] (`guardUnsaved`)
  - "Unsaved changes. Add selected text?" [Keep editing] [Discard]
  - Large-size warning [Cancel] [Save anyway]
  - Keep editing / Cancel restores the buttons. Footer no longer shows editor prompts. The footer confirm row (`footConfirm`) is removed if nothing else uses it.
  - If a prompt is triggered while the editor is hidden (Tags/Sync panel), it needs no slot: `guardUnsaved` only fires when dirty, i.e. the editor is visible.
- Tint (revised 2026-11-28): `.right` gets the `--sel` background whenever a snippet is selected or a new one is open (view and editing); off for the empty pane and the Tags/Sync panels. Chips get a border so they stay visible on it.
- Copy content (revised 2026-11-28): a pill button (like the list Copy button) at the left end of the Save row; Edit / Cancel + Save stay on the right. Hidden while a prompt is shown. Replaces the link above the textarea.
- Cancel vs Discard: Cancel leaves editing, stays on the snippet. Discard abandons the edits and proceeds to the action that triggered the prompt.
- `guardUnsaved` / `isDirty` unchanged: view mode is never dirty, so no prompt there.
- External change (`storage.onChanged`):
  - view mode: refresh as today.
  - editing and clean: refresh values, stay in editing.
  - editing and dirty: notice, as today.
  - deleted elsewhere: notice and auto-enter editing so Save (re-create) is reachable.
- Autosave of new drafts: unchanged; after it, the snippet shows in view mode.
- Pure helper in `lib/` (e.g. `editorUi({mode, editing, dirty})` -> `{readonly, buttons, tint}`) with unit tests; popup glue stays untested, checked by hand.
- Docs: add "Editor states" to `docs/spec.md`.

## Cancel, Esc and leaving (decided 2026-11-28)
- **New snippet:** the row shows **Cancel** left of **Save**. Cancel drops the draft (no autosave) and shows the empty pane (`setEditor("none")`). It also leaves add mode (title "Snippets", queued text dropped), like the header Cancel.
- **Esc** while editing = Cancel. Order: close tag suggestions, then disarm Delete "Really?", then cancel editing.
- **Revised 2026-12-05, reverted 2026-12-15:** the Cancel button briefly discarded at once. Now Cancel, Esc and the other leave actions all follow the one rule below: no prompt when nothing changed (or a new snippet with no name and no content, tags ignored), otherwise the prompt.
- **One rule for Cancel, Esc, list click, New, Close, Tags, Sync, "Add selected text":**
  - clean (`!isDirty()`): proceed at once.
  - dirty: show [Keep editing] [Discard] in the Save row.
- What "dirty" means (existing `isDirty()`, strict compare to `baseline`):
  - new snippet: any field has content (including a space or a half-typed tag). Empty = clean.
  - "Add snippet" (prefilled text): baseline is empty, so always dirty.
  - existing snippet: any difference from the loaded values is dirty, even if all fields were emptied. Typing the original values back makes it clean.
- Autosave of new drafts (blur/pagehide) is unchanged; an explicit Cancel/Discard never autosaves.

## Left to the builder
- Exact CSS (muted readonly style, chip shade, tint transition).
