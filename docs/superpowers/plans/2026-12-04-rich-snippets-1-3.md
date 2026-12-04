# Rich Snippets 1.3 (P2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Snippets get a `type` (`text` | `html`); html snippets copy as an HTML clipboard flavour (with the code as plain text) or as raw text; the editor captures pasted HTML; the palette gets Enter/Shift+Enter rules, a raw pill and an expanded raw-content pane.

**Architecture:** `type` is an optional additive field carried through every whitelisted data path (format stays `version: 1`). HTML is stored verbatim, edited as plain text, never rendered and never passed to `insertHTML`. The HTML flavour only ever goes through `navigator.clipboard.write` and the target's native Ctrl+V. Palette code stays self-contained (no imports), so small helpers are duplicated inline there.

**Tech Stack:** Chrome MV3 extension, plain ES modules, `node --test` (`npm test`). UI glue (popup, service worker) is checked by hand; `lib/`, `copy.js` and the overlay (fake DOM) are unit-tested.

**Spec:** `docs/superpowers/specs/2026-12-03-rich-snippets-design.md` (decisions O1 = A, O2 = settled, O6 = b, O7 = A; spike results). Baseline: 1.2.0, 328 tests.

## Global Constraints

- Types: exactly `text` (default) and `html`. Missing, empty or unknown value = `text`.
- Data format stays `version: 1`; `type` is additive. No `clipboardRead`, no new permissions, no `insertHTML`.
- Clipboard model: text snippet, any copy = `text/plain` only. Html snippet, "HTML" = `text/html` (content) + `text/plain` (content). Html snippet, "raw" = `text/plain` only.
- Labels: **Copy HTML / Copy raw / Paste raw**; type radio **Text / HTML**, default Text. Tooltip: "HTML: rich editors show it formatted. raw: plain text only."
- HTML never inserts. Raw inserts via `execCommand('insertText')` when an editable field has focus, else copies.
- Capture cleanup: keep only the fragment between `<!--StartFragment-->` and `<!--EndFragment-->`; else the `<body>` inner HTML if wrapped; else as is. No other cleaning (O7 = A). The existing 20 kB warning applies.
- Palette: html snippet Enter = Copy HTML (toast says press Ctrl+V; focus returns to the field), Shift+Enter = raw. Expanded pane shows raw text in a read-only textarea only; click selects, Enter/buttons act. "Add as snippet" from a page selection stays `text`.
- Every key used in code must exist in all 11 locales (`test/i18n-guards.test.js`).
- Reload the extension on `chrome://extensions` before any manual check.

## Review Focus

- Unknown or non-string `type` in an imported, synced or stored record: must read as `text`, never throw (Task 2).
- A `type`-only change on one device with equal `modified`: sync must not treat the files as the same (Task 2).
- Stored HTML containing `<script>` or `onerror=`: the palette pane and the editor must show it as text only; nothing is set through `innerHTML` (Task 7, Task 4).
- Clipboard API blocked or `ClipboardItem` missing (cross-origin frame): Copy HTML degrades to plain copy plus a toast saying so, never silent failure (Tasks 3, 6).
- Raw insert that changes nothing (no editable focus, blocked frame): falls back to copy with the existing toast (Task 6).
- Metas without `type` (all existing snippets) behave exactly as before in the palette and list (Tasks 2, 6).

## File Structure

- Create `extension/lib/snippet-type.js`: `normalizeType`, `isHtml`.
- Create `extension/lib/html-capture.js`: `extractFragment`, `capturePaste`.
- Create `extension/lib/clipboard.js`: `copyHtml`, `copyRaw` (page-side helpers for popup/manager).
- Modify `extension/lib/{store,importExport,snippet-file,dropbox,sync-engine,messages,editor-ui,dirty,overlay,menus}.js`, `extension/popup/{popup.html,popup.css,popup.js,copy.js}`, `extension/background/sw.js` (only to pass `type: "text"` implicitly: no change expected), all `extension/_locales/*/messages.json`, `README.md`, `docs/spec.md`, `docs/translations.md`, `extension/manifest.json`.
- Tests: new `test/{snippet-type,html-capture,clipboard}.test.js`; extend `store`, `importExport`, `snippet-file`, `sync-engine`, `messages`, `editor-ui`, `dirty`, `copy`, `overlay`, `manifest` tests.

## String keys (English; Task 1 adds all of them)

| Key | English |
|---|---|
| `labelType` | Type |
| `typeText` | Text |
| `typeHtml` | HTML |
| `btnCopyHtml` | Copy HTML |
| `btnCopyRaw` | Copy raw |
| `btnPasteRaw` | Paste raw |
| `copyFlavourTip` | HTML: rich editors show it formatted. raw: plain text only. |
| `noticeHtmlCaptured` | Pasted as HTML. Ctrl+Z undoes it. Ctrl+Shift+V pastes plain text. |
| `paletteCopiedHtml` | Copied as HTML. Press Ctrl+V to paste. |
| `paletteCopiedPlainOnly` | Copied as plain text (formatting is blocked here). Press Ctrl+V. |
| `paletteRawPill` | raw |
| `paletteShowRaw` | show raw content |
| `paletteHideRaw` | hide raw content |

---

### Task 1: Strings in all locales

**Files:**
- Modify: `extension/_locales/*/messages.json` (11 folders), `docs/translations.md`
- Test: `test/i18n-guards.test.js` (existing, must stay green)

**Interfaces:**
- Produces: the 13 keys above in every locale. Later tasks reference them by key only.

- [ ] **Step 1: Add the 13 keys to `en/messages.json`** with the English text from the table (same entry shape as `copyContentTip`: `message` plus `description`).
- [ ] **Step 2: Add the same 13 keys to the other 10 locales with the English text as a provisional value.** Real translations follow in Task 8 via `scripts/l10n-export.js` / `l10n-import.js`.
- [ ] **Step 3: Run** `npm test`. Expected: all 328 pass (parity guard sees equal key sets; unused-key guard, if any, is satisfied or the keys are listed as pending in `docs/translations.md`; if the guard fails on unused keys, add a one-line ruling to the ledger and let Tasks 4-7 land first, then run again).
- [ ] **Step 4: Commit** `i18n: add 1.3 string keys (English placeholders)`.

---

### Task 2: `type` through every data path

**Files:**
- Create: `extension/lib/snippet-type.js`; Test: `test/snippet-type.test.js`
- Modify: `extension/lib/store.js` (`toMeta`, `list`, `get`, `validate`, `add`, `update`, `upsertMany` via `toMeta`), `extension/lib/importExport.js` (`exportJson`, `parseFile`, `build`), `extension/lib/snippet-file.js` (`parseSnippetFile`), `extension/lib/dropbox.js` (push body, line ~109), `extension/lib/sync-engine.js` (`same` compare, line ~108), `extension/lib/messages.js`
- Test: `test/{store,importExport,snippet-file,sync-engine,messages}.test.js`

**Interfaces:**
- Produces: `normalizeType(v: unknown): "text" | "html"`; `isHtml(snippetOrMeta): boolean`. Store `add`/`update` accept `{ name, content, tags, type? }` and return objects with `type`. `listMeta()` items and `get(id)` carry `type`. `snippet-content` response is `{ content: string | null, type: "text" | "html" }`.
- Consumes: nothing from earlier tasks.

- [ ] **Step 1: Write failing tests.**
  - `snippet-type`: `normalizeType("html") === "html"`; `"text"`, `undefined`, `null`, `""`, `"md"`, `"HTML"`, `5`, `{}` all give `"text"`; `isHtml({type:"html"})` true, `isHtml({})` false, `isHtml(undefined)` false.
  - `store`: `add({..., type:"html"})` then `get` and `listMeta` both show `type: "html"`; `add` without type gives `"text"`; `update` can change text to html and bumps `modified`; a meta stored without `type` (pre-1.3 data) reads back as `"text"` from `listMeta` and `get`; `list()` (export path) includes `type`; `upsertMany` keeps `type`.
  - `importExport`: `exportJson` output entries contain `type`; `parseFile` keeps `type: "html"`, maps a missing or bogus type to `"text"` and does not reject it; `mergeAdditive` and `restoreList` preserve `type`; a version-1 file from 1.2.0 (no `type`) imports as text.
  - `snippet-file`: `parseSnippetFile` returns `type`, bogus value gives `"text"`.
  - `dropbox` push body (use the existing fake in `test/helpers/fake-dropbox.js` or the dropbox test's fetch stub): the uploaded JSON contains `type`.
  - `sync-engine`: equal `modified`, name, content, tags but different `type` is not "same" (it pushes, per the existing rule); equal type stays "same".
  - `messages`: `snippet-content` returns `{ content: "BODY", type: "html" }` for an html snippet and `type: "text"` when the stub has no type; unknown id still `{ content: null, type: "text" }`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL for the missing field or module (not for typos).
- [ ] **Step 3: Implement** `extension/lib/snippet-type.js` exporting `normalizeType` and `isHtml` per the interface.
- [ ] **Step 4: Thread `type` through the listed functions.** Always write the normalized value (`type: normalizeType(input.type)`); read paths normalize too, so old data without the field works. `exportJson`'s field list gains `type`; `parseFile` and `parseSnippetFile` normalize instead of validating (never a `BAD_ENTRY`). `messages.js`: `snippet-content` returns `type: normalizeType(s?.type)`.
- [ ] **Step 5: Run** `npm test`. Expected: all pass (previous 328 plus new).
- [ ] **Step 6: Commit** `feat: snippet type field through store, import/export, sync`.

---

### Task 3: Capture and clipboard helpers

**Files:**
- Create: `extension/lib/html-capture.js`, `extension/lib/clipboard.js`; Tests: `test/html-capture.test.js`, `test/clipboard.test.js`

**Interfaces:**
- Produces:
  - `extractFragment(html: string): string`
  - `capturePaste(data: { html?: string, text?: string }): { html: string } | null` (null = no usable HTML, let the browser paste plain text)
  - `copyHtml(content: string, env?: { clipboard?: Clipboard, Item?: typeof ClipboardItem }): Promise<"html" | "plain" | "failed">` writes `text/html` + `text/plain` (both = content); if `Item` is missing or `write` rejects, falls back to `writeText(content)` and returns `"plain"`; if that rejects returns `"failed"`.
  - `copyRaw(content: string, env?): Promise<boolean>` = `writeText`.

- [ ] **Step 1: Write failing tests.**
  - `extractFragment`: input with `<html><body><!--StartFragment--><b>x</b><!--EndFragment--></body></html>` gives `<b>x</b>`; body-wrapped without markers (`<html><head></head><body><p>a</p></body></html>`) gives `<p>a</p>`; bare `<b>x</b>` unchanged; empty string gives empty; markers win over body.
  - `capturePaste`: `{html:"<b>x</b>", text:"x"}` gives `{html:"<b>x</b>"}`; `{html:"", text:"x"}` and `{text:"x"}` give null; html that is only whitespace after extraction gives null.
  - `copyHtml` with a fake clipboard recording `write(items)`: one item with both types, each a Blob whose text equals the content; returns `"html"`. With `Item` undefined: `writeText` called, returns `"plain"`. With `write` rejecting `NotAllowedError`: `writeText` called, returns `"plain"`. With both rejecting: `"failed"`. `copyRaw` calls only `writeText`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** both modules per the interfaces. `extractFragment` uses string search for the two comment markers, then a `<body ...>...</body>` regex; no DOM parsing.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: HTML capture and clipboard helpers`.

---

### Task 4: Editor type radio and paste-capture

**Files:**
- Modify: `extension/popup/popup.html` (radio group in `.contenthead`), `popup.css`, `popup.js` (`readForm`, `setEditor`, `applyEditorUi`, `doSave`, `recreate`, paste handler), `extension/lib/dirty.js`
- Test: `test/dirty.test.js`

**Interfaces:**
- Consumes: `normalizeType` (Task 2), `capturePaste` (Task 3), keys `labelType`, `typeText`, `typeHtml`, `noticeHtmlCaptured` (Task 1).
- Produces: `readForm()` returns `{ name, content, tags, type }`; `formsEqual` compares `type`; `baseline` carries `type`.

- [ ] **Step 1: Write failing tests** in `test/dirty.test.js`: forms equal except `type` are not equal; equal with the same `type` are equal; a baseline without `type` and a form with `type: "text"` are treated equal (missing = text).
- [ ] **Step 2: Run** `npm test`. Expected: the first new test FAILS.
- [ ] **Step 3: Implement** `formsEqual` with `normalizeType` on both sides.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: UI glue** (no unit test, manual check below).
  - `popup.html`: two radios `name="type"` (`value="text"` checked, `value="html"`) with labels `typeText` / `typeHtml`, placed after the Content label in `.contenthead`. Radios use `inert` in view mode (same rule as name and tag input), disabled never.
  - `popup.js`: `setEditor` sets the radio from `snippet.type` (new = `text`) and baseline `type`; `readForm` reads it; `doSave`, `recreate` and the draft path pass `type`; `applyEditorUi` applies `inert` to the radio group.
  - Paste handler on `#content`: only when the html radio is selected and the editor is editable, read `event.clipboardData.getData("text/html")`; `capturePaste({html, text})`; if non-null, `preventDefault()`, insert the fragment with `document.execCommand("insertText", false, fragment)` (keeps native undo; never `innerHTML`), then `showNotice(t("noticeHtmlCaptured"))`. If null, do nothing (native plain paste). Typing or Ctrl+Shift+V never triggers capture (Ctrl+Shift+V paste event carries no `text/html`).
  - CSS: compact inline radio row aligned right in `.contenthead`; readable in dark.
- [ ] **Step 6: Manual check** (reload extension): new snippet, pick HTML, copy rich text from a web page, Ctrl+V in Content: stored fragment appears as source text, notice shows, Ctrl+Z undoes. Ctrl+Shift+V inserts plain. Text type: Ctrl+V plain as before. Radio is not focusable in view mode; changing it enables Save; Save and reopen keeps it.
- [ ] **Step 7: Commit** `feat: editor type radio and HTML paste capture`.

---

### Task 5: Copy buttons in popup and manager

**Files:**
- Modify: `extension/lib/editor-ui.js`, `extension/popup/copy.js`, `extension/popup/popup.js`, `extension/popup/popup.html`, `extension/popup/popup.css`
- Test: `test/editor-ui.test.js`, `test/copy.test.js`

**Interfaces:**
- Consumes: `copyHtml`, `copyRaw` (Task 3), `normalizeType` (Task 2), keys `btnCopyHtml`, `btnCopyRaw`, `copyFlavourTip`, `paletteCopiedPlainOnly` (Task 1).
- Produces: `copyButtons(ui, promptShown, type): "none" | "content" | "pair"` in `editor-ui.js` ("content" = the existing single Copy content pill, "pair" = Copy HTML + Copy raw). `copyWithFeedback(store, id, labelEl, opts)` gains `opts.flavour?: "html" | "raw"`; default for an html snippet is `"html"`, for a text snippet plain copy. `copyButtonVisible` is removed; its callers use `copyButtons`.

- [ ] **Step 1: Write failing tests.**
  - `editor-ui`: view mode (`ui.buttons === "edit"`), no prompt: text gives `"content"`, html gives `"pair"`; editing or prompt shown or mode none gives `"none"` for both types.
  - `copy`: `copyWithFeedback` on an html snippet writes both flavours (fake `ClipboardItem` and clipboard) and flashes the existing "Copied!"; with `flavour: "raw"` only `writeText`; on a text snippet only `writeText`; when the html write falls back to plain, the label flashes `paletteCopiedPlainOnly` text instead of "Copied!"; failure flashes `copyFailed`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL (`copyButtons` undefined, flavour ignored).
- [ ] **Step 3: Implement** `copyButtons` and the `copy.js` changes (use `copyHtml`/`copyRaw`; keep `copyTextWithFeedback` for text).
- [ ] **Step 4: UI glue.** Add `#copyRawBtn` beside `#copyBtn` in `popup.html`. `applyEditorUi` sets labels and visibility from `copyButtons(...)`: pair shows `#copyBtn` as "Copy HTML" and `#copyRawBtn` as "Copy raw", both titled `copyFlavourTip`; content keeps today's label. Editor copy click copies from the editor's current content (not the store) with the matching flavour. The row Copy button (list) copies by id with the default flavour (html snippet = HTML flavour). The list needs `type` from metas (already in `listMeta`).
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Manual check:** html snippet row Copy then Ctrl+V into Gmail/Docs body gives formatted text; Ctrl+Shift+V gives the code; editor pair buttons work; text snippet unchanged; popup closes after row copy as before.
- [ ] **Step 7: Commit** `feat: Copy HTML / Copy raw in popup and manager`.

---

### Task 6: Palette actions (Enter, Shift+Enter, raw pill, fallbacks)

**Files:**
- Modify: `extension/lib/overlay.js`, `extension/lib/menus.js` (`paletteStrings`: add `copiedHtml`, `copiedPlainOnly`, `rawPill`, `showRaw`, `hideRaw`, `pasteRaw`)
- Test: `test/overlay.test.js`, `test/menus.test.js`

**Interfaces:**
- Consumes: metas now carry `type` (Task 2); `snippet-content` returns `{content, type}` (Task 2); keys from Task 1.
- Produces: inside `openPalette`, `choose(m, mode: "default" | "raw")`. Behaviour:
  - text snippet, either mode: `insert(content)` as today.
  - html snippet, `"default"`: `copyHtmlFlavour(content)` then toast `S.copiedHtml`; `"raw"`: `insert(content)` (raw insert, falls back to plain copy plus the existing toast).
  - `copyHtmlFlavour` is an inline duplicate of `copyHtml` semantics (Task 3): both flavours via `navigator.clipboard.write`; on missing `ClipboardItem` or rejection, plain copy and toast `S.copiedPlainOnly`; on total failure `S.copyFailed`. Focus returns to the target field afterwards (same as `copyFallback`).
  - Enter = `choose(shown[idx], "default")`, Shift+Enter = `choose(shown[idx], "raw")`. Click on a row = default. The highlighted row of an html snippet shows a `raw` pill (class `pill`, text `S.rawPill`); clicking it = raw; mousedown on the pill must not trigger the row click.
  - Non-html rows show no pill. `copyOnly` mode: raw never inserts (copies), default as above.

- [ ] **Step 1: Write failing tests** (fake DOM env in `overlay.test.js`; extend `env()` with a fake `ClipboardItem` and `clipboard.write`):
  - text meta: Enter inserts via `insertText` (unchanged), no pill element in the row.
  - html meta: Enter writes both flavours via `clipboard.write` (Blob types `text/html` and `text/plain`), does NOT call `execCommand("insertText")` and never `insertHTML`; toast text is `S.copiedHtml`.
  - html meta: Shift+Enter calls `insertText` with the raw content when an editable target is focused; with no editable target it copies plain and toasts the existing copied text.
  - html meta, highlighted row has exactly one pill; a non-highlighted html row has none; clicking the pill acts as raw.
  - `clipboard.write` rejecting (and `ClipboardItem` undefined in a second test): falls back to `writeText`, toast `S.copiedPlainOnly`.
  - Metas without `type` behave as text.
  - `menus.test.js`: `paletteStrings` exposes the new strings.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL for the missing behaviour.
- [ ] **Step 3: Implement** in `overlay.js` (self-contained, no imports) and extend `paletteStrings`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: palette Enter/Shift+Enter and raw pill for html snippets`.

---

### Task 7: Palette expanded pane

**Files:**
- Modify: `extension/lib/overlay.js`
- Test: `test/overlay.test.js`

**Interfaces:**
- Consumes: `choose(m, mode)`, `S.showRaw`, `S.hideRaw`, `S.pasteRaw`, `S.rawPill` (Task 6), content from `snippet-content`.
- Produces: an expand toggle (pill, `S.showRaw` / `S.hideRaw`) in the palette header. Expanded: panel is wide enough for two panes (`min(900px, 94vw)`, never over the viewport); left list, right pane with a read-only `textarea` holding the selected snippet's content and buttons: html snippet = **Copy HTML** (`S.copiedHtml` path) and **Paste raw**; text snippet = **Paste** (default). In expanded mode a row click only selects and loads content; Enter acts as the collapsed rules say; ArrowUp/Down move the highlight and the pane follows. Content loads through `snippet-content` (latest request wins; stale responses ignored, like `seq` in `search`).

- [ ] **Step 1: Write failing tests:**
  - Toggle on: a `textarea` with `readOnly` true appears; its `value` equals the content fetched for the selected row; toggle off removes it.
  - Expanded: clicking a row does not insert or copy (no `execCommand`, no clipboard call) and loads that row's content into the pane; Enter then acts per Task 6 rules.
  - Arrow keys change the pane content to the new selection (two sequential snippet-content calls, final value matches the last).
  - Stale response: first fetch resolves after the second; pane shows the second.
  - HTML-looking content (`<script>alert(1)</script><img onerror=x>`) appears only in `textarea.value`; no node anywhere in the fake tree has `innerHTML` assigned (make the FakeEl `innerHTML` a throwing setter for this test).
  - Pane buttons: html gives Copy HTML and Paste raw; text gives Paste.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** in `overlay.js`; CSS for the two-pane layout in the existing style block (dark variant included).
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Manual check** (reload): collapsed and expanded flows on a plain page, an `input`, a `contenteditable`, and inside a cross-origin iframe (copy-only).
- [ ] **Step 6: Commit** `feat: palette expanded raw-content pane`.

---

### Task 8: Translations, docs, version 1.3.0

**Files:**
- Modify: `extension/_locales/*/messages.json` (real translations for the 13 keys), `docs/l10n/translations.csv`, `docs/translations.md`, `docs/spec.md`, `README.md`, `extension/manifest.json`, `docs/superpowers/specs/2026-12-03-rich-snippets-design.md` (status), `test/manifest.test.js` if it pins the version

- [ ] **Step 1: Translations.** Run `node scripts/l10n-export.js`, translate the 13 pending keys (glossary in `docs/translations.md`; "HTML" and "raw" labels short, matching the `btnCopyContent` style; check the pending string-shortening review first, O4), run `node scripts/l10n-import.js <file.csv>`. Mark the 13 keys machine-drafted in `docs/translations.md`.
- [ ] **Step 2: Docs.** `docs/spec.md`: type field, clipboard model, editor radio and paste-capture, palette rules (Enter/Shift+Enter, raw pill, expanded pane). `README.md`: "1.3" note (new optional `type` field; an older build ignores it and resets it on re-save, content intact), Use section lines for Copy HTML / raw and the palette, "Latest release" link after the release. Spec status line: P2 implemented; manual real-site checklist still open.
- [ ] **Step 3: Version.** `manifest.json` version `1.3.0`; adjust the manifest test if it pins the number.
- [ ] **Step 4: Run** `npm test`. Expected: all pass (about 328 plus the new tests).
- [ ] **Step 5: Commit** `docs: 1.3 translations, spec, README, version 1.3.0`.

---

## Self-Review

- Spec coverage: data (T2), clipboard model (T3, T5, T6), editor radio and capture and notice (T4), cleanup rule (T3), row Copy = HTML (T5), palette Enter/Shift+Enter, pill, expanded pane, fallbacks, no `insertHTML` (T6, T7), strings (T1, T8), docs and version (T8). "Add as snippet" stays text: `saveDraft` in `sw.js` passes no `type`, `store.add` defaults to text (covered by T2 test).
- Not in scope: O3 rich "Add as snippet", "Clean formatting" button, md type (1.4), HTML rendering.
- Manual real-site checklist (spec) runs after Task 8; it is the user's step.
- Interface names used across tasks: `normalizeType`, `isHtml`, `extractFragment`, `capturePaste`, `copyHtml`, `copyRaw`, `copyButtons`, `choose(m, mode)`; each is defined in exactly one earlier task.
