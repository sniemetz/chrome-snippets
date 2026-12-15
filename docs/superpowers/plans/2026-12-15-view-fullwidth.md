# Full-width view mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A button in view mode (popup + manager) toggles full-width view without editing; in edit mode (manager only) the same button keeps toggling window maximize.

**Architecture:** Add a `fullView` flag to the pure `editorUi` rules and a pure `maxButton` rule; `popup.js` holds the flag and routes the one `maxBtn` click by mode. Two new i18n keys label the view-mode meaning.

**Tech Stack:** MV3 extension, plain ES modules, `node --test`, `chrome.i18n` (11 locales).

**Spec:** `docs/superpowers/specs/2026-12-15-view-fullwidth-design.md`. Branch: `bugfix-1-6-1`.

## Global Constraints
- No Claude attribution lines in commits (user rule).
- View-mode button never resizes the window. Edit-mode button in the popup: hidden.
- `fullView` is not persisted across popup reopen.
- Edit from list: unchanged (auto full-width, back to list on Save/Cancel).
- Machine-translated labels in all 11 locales; keys and placeholders in parity (`test/i18n-guards.test.js`).
- Reload the extension on `chrome://extensions` before any manual check.
- Add files by name; never `git add -A`.

## Review Focus
- Snippet deleted elsewhere or closed while in full-width view: `fullView` must clear, list returns (Task 3 manual + Task 1 test: mode `none` gives `focus: false` even with `fullView`).
- "Add as snippet" arrives while in full-width view: new editor opens as from-list (Task 3: `setEditor` clears `fullView` for `none`/`new`).
- Sync refresh (`setEditor("edit", s, { editing })`) while in full-width view must keep it (Task 3).
- Esc in view full-width view with Delete armed: disarm first, leave second (Task 1 test).
- Edit started from full-width view then Cancel with unsaved prompt: prompt flow unchanged, ends in full-width view (Task 3 manual).

## File Structure
- Modify `extension/lib/editor-ui.js`: `fullView` in `editorUi`, new `maxButton`, `fullView` in `escapeAction`.
- Modify `test/editor-ui.test.js`.
- Modify `extension/popup/popup.js`: flag, click routing, label, restore trigger, Esc.
- Modify `extension/_locales/*/messages.json` (11), `docs/translations.md`, `docs/l10n/translations.csv`.

---

### Task 1: Pure rules

**Files:** Modify `extension/lib/editor-ui.js`, `test/editor-ui.test.js`.

**Interfaces:**
- Produces: `editorUi({ mode, editing, dirty, deletedExternally?, contentEmpty?, fullView? = false })` — result `focus` is `isEditing || fullView` for any mode except `"none"` (always `false`).
- Produces: `maxButton({ mode, editing, canResize }) -> { visible: boolean, action: "pane" | "window" | null }`. `mode "none"`: invisible, `null`. Viewing (`mode "edit"`, not editing): visible, `"pane"`. Editing or `mode "new"`: visible with `"window"` only if `canResize`, else invisible, `null`.
- Produces: `escapeAction({ deleteArmed?, promptShown?, editing?, fullView? })` adds result `"leave-full-view"` when `fullView && !editing && !promptShown && !deleteArmed`; existing results and priority unchanged.

- [ ] **Step 1: Write failing tests** in `test/editor-ui.test.js`:
  - `editorUi({mode:"edit",editing:false,dirty:false,fullView:true}).focus === true`, and `.readonly === true`, `.buttons === "edit"`.
  - `editorUi({mode:"none",editing:false,dirty:false,fullView:true}).focus === false`.
  - `editorUi({mode:"edit",editing:true,dirty:false,fullView:false}).focus === true` (unchanged).
  - `maxButton` table: view+canResize false → `{visible:true,action:"pane"}`; view+canResize true → same; editing+canResize true → `{visible:true,action:"window"}`; editing+canResize false → `{visible:false,action:null}`; `mode "new"` follows editing; `mode "none"` → `{visible:false,action:null}`.
  - `escapeAction({fullView:true})` → `"leave-full-view"`; `({fullView:true,deleteArmed:true})` → `"disarm-delete"`; `({fullView:true,editing:true})` → `"cancel-edit"`; `({fullView:true,promptShown:true})` → `"none"`.
- [ ] **Step 2:** Run `node --test test/editor-ui.test.js`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement per Interfaces in `extension/lib/editor-ui.js` (keep existing exports and the `mode "none"` early return).
- [ ] **Step 4:** Run `node --test test/editor-ui.test.js`. Expected: all PASS.
- [ ] **Step 5:** Commit: `git add extension/lib/editor-ui.js test/editor-ui.test.js && git commit -m "editor-ui: fullView flag, maxButton rule, Esc leaves full-width view"`

### Task 2: Labels (i18n)

**Files:** Modify `extension/_locales/{en,de,ja,ro,es,fr,pt_BR,fi,it,nl,hu}/messages.json`, `docs/translations.md`, `docs/l10n/translations.csv`.

**Interfaces:** Produces keys `btnFullWidth`, `btnBackToList`, inserted right after `btnRestoreSize` in each file. `en` entries carry a `description` (matches `btnMaximize` style); other locales carry `message` only.

| lang | btnFullWidth | btnBackToList |
|---|---|---|
| en | Full width | Back to list |
| de | Volle Breite | Zurück zur Liste |
| ja | 全幅表示 | リストに戻る |
| ro | Lățime completă | Înapoi la listă |
| es | Ancho completo | Volver a la lista |
| fr | Pleine largeur | Retour à la liste |
| pt_BR | Largura total | Voltar à lista |
| fi | Koko leveys | Takaisin luetteloon |
| it | Larghezza intera | Torna all'elenco |
| nl | Volledige breedte | Terug naar lijst |
| hu | Teljes szélesség | Vissza a listához |

en descriptions: `btnFullWidth` "Tooltip of the button over the text area in view mode: hide the list and show the snippet full width."; `btnBackToList` "Tooltip of the same button in full-width view: show the list again."

- [ ] **Step 1:** Add the keys with a one-off node script (not committed); keep each file's 2-space JSON formatting and trailing newline.
- [ ] **Step 2:** Run `node --test test/i18n-guards.test.js test/i18n.test.js`. Expected: PASS (keys exist in all locales; the "used in code" guard only needs them once Task 3 lands, so they may be unused here).
- [ ] **Step 3:** Run `node scripts/l10n-export.js`; confirm `docs/l10n/translations.csv` gains exactly the two rows' worth of changes (`git diff --stat`).
- [ ] **Step 4:** In `docs/translations.md`, extend the version-notes paragraph: "1.6.1: `btnFullWidth`, `btnBackToList` added, machine-drafted 2026-12-15."
- [ ] **Step 5:** Commit the 11 locale files, `docs/translations.md`, `docs/l10n/translations.csv` with `git add` by name: `git commit -m "i18n: labels for full-width view button"`

### Task 3: Wire `popup.js`

**Files:** Modify `extension/popup/popup.js` (lines ~29, 205-247, 286, 555-560).

**Interfaces:** Consumes `editorUi`, `maxButton`, `escapeAction` from Task 1; keys from Task 2.

- [ ] **Step 1:** Add module state `let fullView = false;` next to `let mode`.
- [ ] **Step 2:** In `applyEditorUi`: pass `fullView` to `editorUi`; replace `if (!ui.focus) maximizer?.restore()` with `if (ui.readonly) maximizer?.restore()` (restore when editing ends, not when full-width ends); replace `showMaxButton(ui.focus)` with `showMaxButton(ui)`.
- [ ] **Step 3:** Rewrite `showMaxButton`: use `maxButton({ mode, editing, canResize: !!maximizer })`; set `hidden` from `!visible`; label by action: `"pane"` → `t(fullView ? "btnBackToList" : "btnFullWidth")`; `"window"` → existing `btnRestoreSize` / `btnMaximize` by `maximizer.active`. Set `title` and `aria-label` as today.
- [ ] **Step 4:** Click handler: compute `maxButton(...)` action; `"pane"` → `fullView = !fullView; applyEditorUi();`; `"window"` → `await maximizer.toggle(); applyEditorUi();`; `null` → return.
- [ ] **Step 5:** In `setEditor`, after `mode = m;` add `if (m === "none" || m === "new") fullView = false;` (leave it untouched for `"edit"`, so sync refresh and Save/Cancel keep full-width view).
- [ ] **Step 6:** Esc handler: pass `fullView` to `escapeAction`; on `"leave-full-view"` set `fullView = false; applyEditorUi();`.
- [ ] **Step 7:** Run `npm test`. Expected: all pass (the i18n "used keys" guard now sees both new keys in code).
- [ ] **Step 8:** Commit: `git add extension/popup/popup.js && git commit -m "popup: full-width view toggle in view mode"`

### Task 4: Manual verification (user)
Reload the extension, then:
- [ ] Popup: select snippet → button visible → full width, footer buttons are Copy / Copy as code / Edit → button or Esc returns to list. Edit from full-width: no button; Save/Cancel → full-width view.
- [ ] Manager: same flow; in Edit the button maximizes the window; Save/Cancel restores size and stays full-width view.
- [ ] Edit started from the list: unchanged (auto full-width, back to list).
- [ ] Delete the open snippet from another window while in full-width view: list returns.
- [ ] Delete button reachable and armed state + Esc order in full-width view.
- [ ] Tooltip texts per mode; one non-English locale spot check.

## Self-review
- Spec decisions 1-5 → Tasks 1 (rules), 3 (flag, no persistence, button routing, restore trigger). Labels → Task 2. Testing section → Task 1 unit + Task 4 manual.
- Names consistent: `fullView`, `maxButton`, `"leave-full-view"`, `btnFullWidth`, `btnBackToList`.
