# Mobile PWA Milestone 3 (rich text) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Android web app edits and creates Rich text snippets (with paste from web pages), converts to and from Rich, and shows rich snippets formatted.

**Architecture:** Reuse the extension's `createRichEditor` (contenteditable + execCommand toolbar, sanitizing every read and write) through the `pwa/lib` symlink; it is shared code outside the `pwa/` sink guard, and a new guard test lets only `pwa/js/editor.js` import it. The pure editor model gains the `rich` type; a new `rich-view.js` renders `parseRich` output with `createElement` and text nodes only.

**Tech Stack:** Plain ES modules, `node --test` (no DOM in tests), the extension's `sanitize.js` / `html-capture.js` / `rich-editor.js`.

**Spec:** `docs/superpowers/specs/2026-12-18-mobile-pwa-rich-design.md` (read it first; it builds on `2026-12-18-mobile-pwa-write-design.md`, shipped as milestone 2).

## Global Constraints

- Nothing under `extension/` changes; the extension stays at 1.6.1 (no version bump).
- Snippet files in Dropbox stay exactly as the extension writes them; never change that format. Rich content is stored as `sanitizeRich` output.
- Outside `pwa/lib`, no file in `pwa/` uses `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `srcdoc`, `createContextualFragment`, `DOMParser` (existing guard stays unchanged). `rich-editor.js` is imported by exactly one `pwa/js` file: `editor.js`.
- Opening a rich snippet and leaving it unchanged never rewrites it: Save stays disabled, content is byte-identical in Dropbox.
- Milestone 2 rules stay: names unique case-insensitively, content required, Save only when changed, two-step Delete, unsaved changes ask before discarding.
- All UI strings in `pwa/js/strings.js`; every key must be used (guard test). English text for toolbar (`rt*`) and notice keys is copied from `extension/_locales/en/messages.json`.
- No Claude attribution lines in commits (user rule); add files by name, never `git add -A`.
- Work on branch `pwa-m3`. Merge to master (which deploys) only at the gate in Task 4, after Sven agrees.

## Review Focus

1. A rich snippet opened and cancelled, or saved without edits, is byte-identical in Dropbox afterwards (Tasks 1, 3).
2. Pasted page HTML (scripts, `on*` attributes, `javascript:` links, styles, images) is sanitized before it reaches the store (Task 1).
3. Rich to text and back, and text to rich and back, keep the content a user expects; notices appear once (Task 1).
4. A hostile rich snippet from Dropbox renders as inert text and links, never as script or unknown attributes (Task 2).
5. The sink guard still holds for the rest of `pwa/` and only `editor.js` imports the rich editor (Task 3).

## File Structure

- Modify: `scripts/build-pwa.js` (SHARED), `pwa/js/editor-state.js`, `pwa/js/editor.js`, `pwa/js/strings.js`, `pwa/app.js`, `pwa/index.html`, `pwa/style.css`, `test/pwa-editor-state.test.js`, `test/pwa-guards.test.js`.
- Create: `pwa/js/rich-view.js`, `test/pwa-rich-roundtrip.test.js`, `test/pwa-rich-view.test.js`.

---

### Task 1: Shared modules and the rich editor model

**Files:**
- Modify: `scripts/build-pwa.js`, `pwa/js/editor-state.js`, `test/pwa-editor-state.test.js`
- Create: `test/pwa-rich-roundtrip.test.js`

**Interfaces:**
- Produces:
  - `SHARED` additionally lists `"rich-editor.js"` and `"html-capture.js"` (their other imports are already listed).
  - `createEditor` (`pwa/js/editor-state.js`): `types` becomes `["text", "html", "md", "rich"]`; `canEdit` is always true (remove the property's rich exclusion; `app.js` `openEditor` drops its `!editor.canEdit` check and the "turned rich" comment). Nothing else changes: the model keeps the stored content in `form.content` until the screen calls `setContent`, so an untouched rich snippet is not dirty and a rename or tag change saves the stored bytes unchanged. `setType` already uses `convertContent` / `switchNotice`.

- [ ] **Step 1: Write failing tests.**
  - `test/pwa-editor-state.test.js`: replace "rich snippets cannot be edited" with `rich snippets can be edited`: `canEdit` true, `startEdit()` true, `mode` "edit". In "a type outside the picker is ignored" use `"bogus"` instead of `"rich"`. Add: `types` equals `["text","html","md","rich"]`; text `"line one\nline two"` to rich gives `form.content === "<p>line one</p><p>line two</p>"` and notice `"noticeToRich"`; that rich content back to text gives notice `"noticeFromRich"` and content `"line one\n\nline two"` (the extension's real conversion puts a blank line between paragraphs); rich to html gives `"noticeRichToHtml"` and the same markup; md `<div class="x">hi</div>` to rich gives `"noticeToRichLossy"` and content `"<p>hi</p>"`; an existing rich snippet stored as the non-normalized string `"<P>a</P>"`: `dirty()` false and `saveDisabled()` true after `startEdit()`; after only `setName("B")` it saves and the stored content is still exactly `"<P>a</P>"` (an untouched content field is never rewritten); after `setContent("<p>b</p>")` it is dirty; saving rich with `setContent("")` returns `CONTENT_REQUIRED`.
  - `test/pwa-rich-roundtrip.test.js` (Review Focus 2 and 3): for a list of fixtures (nested lists, headings, links, a table with colspan, sizes, a page paste with `<script>`, `onclick=`, `javascript:` href, `<style>`, `<img onerror>`) plus every string literal passed to `sanitizeRich` in `test/rich-hostile.test.js` that is easy to reuse, assert `sanitizeRich(sanitizeRich(x)) === sanitizeRich(x)` (`../extension/lib/sanitize.js`); assert `richInsert({ html: <hostile page html>, text: "t" })` (`../extension/lib/html-capture.js`) returns an object whose `html` contains none of `<script`, `onclick`, `onerror`, `javascript:`, `<style`, `<img`.
- [ ] **Step 2: Run** `node --test test/pwa-editor-state.test.js test/pwa-rich-roundtrip.test.js`; expected FAIL (types, canEdit).
- [ ] **Step 3: Implement.** `TYPES` gets `"rich"`; `canEdit` returns true; add the two names to `SHARED`; update `app.js` `openEditor` as described under Produces.
- [ ] **Step 4: Run** `npm test`; all pass (the build closure test confirms the allowlist).
- [ ] **Step 5: Commit.**

### Task 2: Formatted view for rich snippets

**Files:**
- Create: `pwa/js/rich-view.js`, `test/pwa-rich-view.test.js`
- Modify: `pwa/app.js`, `pwa/index.html`, `pwa/style.css`

**Interfaces:**
- Produces: `renderRich(container: Element, html: string, doc: Document = document): void` replaces the container's children with nodes built from `parseRich(html)` (`../lib/sanitize.js`): `createElement(tag)` for `p h1 h2 h3 b i u ul ol li br hr a span table thead tbody tfoot tr th td`, `doc.createTextNode` for text; `a` gets `href` (value from the node's `attrs.href`), `rel="noopener noreferrer"`, `target="_blank"`; `span` gets `style="font-size:<attrs.px>px"`; `table` gets `style="border-collapse:collapse"`; `td`/`th` get `style="border:1px solid #999;padding:4px 8px"` plus `colspan` / `rowspan` from `attrs`; nothing else is ever set.
- Consumes: `parseRich` node shape `{ text } | { tag, attrs?, children }`.

- [ ] **Step 1: Write failing tests** (`test/pwa-rich-view.test.js`) with a minimal fake `doc` (`createElement(tag)` returns `{ tag, attrs, children, setAttribute(k, v), append(...kids) }`, `createTextNode(s)` returns `{ text: s }`, container has `replaceChildren(...kids)`): a formatted sample (`<h1>T</h1><p>a <b>b</b> <i>i</i> <u>u</u></p><ul><li>x</li></ul><hr>`) renders the expected tag tree; a link `<a href="https://e.x">l</a>` has `href`, `rel`, `target`; a `javascript:` link renders as text without `href`; `<script>alert(1)</script><p>ok</p>` renders only the `p`; a table with `colspan="2"` renders `table > tbody > tr > td` with `colspan` and the fixed styles; text containing `<b>` characters (as `&lt;b&gt;`) is a text node with the literal characters; empty or non-string input renders nothing. Review Focus 4.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** `renderRich`; the module uses no sink words.
- [ ] **Step 4: Wire the detail view.** `index.html`: add `<div id="detailRich" class="rich-view" hidden></div>` next to `#detailContent`. `app.js` `renderDetail`: for `sn.type === "rich"` hide `#detailContent`, show `#detailRich` and call `renderRich($("detailRich"), sn.content)`; for other types the reverse (`detailText` still feeds `#detailContent`). `style.css`: `.rich-view` styles (margins on p/h1-h3/ul/ol like the extension's `.rt-surface` rules, link colour, `hr`, table).
- [ ] **Step 5: Run** `npm test`; all pass. Local smoke (as in milestone 2): seed a rich snippet with a heading, list, link and table; the detail view shows it formatted; no console errors.
- [ ] **Step 6: Commit.**

### Task 3: Rich editing on the phone

**Files:**
- Modify: `pwa/js/editor.js`, `pwa/js/strings.js`, `pwa/app.js`, `pwa/index.html`, `pwa/style.css`, `test/pwa-guards.test.js`

**Interfaces:**
- Consumes: `createRichEditor(host: Element, { onInput(): void, onPaste?(): void, t(key): string }): { getHtml(): string, setHtml(html: string): void, setReadOnly(on: boolean): void, focus(): void, destroy(): void }` from `../lib/rich-editor.js` (uses the global `document`; never mount it in Node tests); `editor.types` (Task 1).
- Produces: `mountEditor` (same signature) now handles type `rich`. One `div.rt-host` holds the rich surface, created once at mount and shown or hidden by `syncType` (which also hides the textarea and the md/html toolbar hosts for rich; add `rich` there). `TYPE_LABEL` gets `rich: t("typeRich")`.
  - Local helper `readContent(): string` returns `area.value` unless the type is rich; for rich it returns `rich.getHtml()` once the surface has been touched (the surface fired `onInput`, or the content was just converted into it), otherwise `editor.form.content` (the stored bytes). It replaces every `editor.setContent(area.value)` call: in `save()`, in `cancel()` and in the `typeSel` change handler.
  - `onInput` of the rich surface: mark the surface touched, `editor.setContent(rich.getHtml())`, update Save.
  - Loading a rich snippet: `rich.setHtml(editor.form.content)`, no touched flag, no `setContent` (so it is not dirty).
  - Switching type: `editor.setContent(readContent())`, `editor.setType(to)`, then fill the destination: for rich `rich.setHtml(editor.form.content)` and mark touched; otherwise `area.value = editor.form.content`.
  - `unmount` calls `rich.destroy()` before `root.replaceChildren()`; `onReload` already unmounts and mounts a new editor.

- [ ] **Step 1: Write the failing guard test** (`test/pwa-guards.test.js`): scanning every `.js` and `.html` file under `pwa/` except `lib/` and `spike/`, exactly one mentions `rich-editor` and it is `js/editor.js`; every `pwa/` file outside `pwa/lib` still passes the sink regex (existing test). Run; expected FAIL (no importer yet).
- [ ] **Step 2: Strings.** Add to `strings.js` the 25 toolbar keys the rich editor uses (`rtBold rtItalic rtUnderline rtFormat rtParagraph rtH1 rtH2 rtH3 rtBulletList rtNumberList rtLink rtUnlink rtLinkPrompt rtLinkApply rtLinkInvalid rtSize rtSizeSmall rtSizeNormal rtSizeLarge rtSizeLarger rtSizeHuge rtClear rtIndent rtOutdent rtRule`, i.e. every `t("rt…")` in `extension/lib/rich-editor.js`) and `noticeToRich noticeToRichLossy noticeFromRich noticeRichToHtml`, texts copied from the extension locale; remove `richNoEdit`. In `editor.js` build a literal-`t()` table for the `rt*` keys (same pattern as `TB`) and pass `(k) => RT[k]`; in `app.js` extend `NOTICES` with the four notice keys.
- [ ] **Step 3: Implement the DOM** in `editor.js` as described under Produces. The rich host joins the existing `pointerdown` loop (`for (const h of [mdHost, htmlHost])`) with the same `e.target.closest("button")` test (selects and the link input are left alone so they still work); the shared editor already prevents `mousedown`.
- [ ] **Step 4: Enable Edit for rich** in `app.js` / `index.html`: `#editBtn` is never disabled for rich; remove `#richNote` and its code. `style.css`: copy the extension's `.rt-*` rules (bar, button, select, link row, surface and its content rules), with buttons and selects at least 40 px high, the bar wrapping, and the surface `min-height: 40vh` and scrolling with the page.
- [ ] **Step 5: Run** `npm test`; all pass (string guard, import guard, sink guard). Build and smoke in desktop Chrome with seeded data: create a Rich snippet (type, Bold, list, link), simulate a paste of hostile HTML (dispatch a `paste` event with a `DataTransfer` carrying `text/html`) and confirm the surface shows sanitized content; edit an existing rich snippet and see the change in the detail view; open a rich snippet and Cancel: no discard prompt and Save disabled; text to rich and rich to text with notices; no console errors.
- [ ] **Step 6: Commit.**

### Task 4: Docs and acceptance (gate)

**Files:**
- Modify: `docs/spec.md` (row 23), `README.md` (Android section), `docs/superpowers/specs/2026-12-18-mobile-pwa-rich-design.md` (status line)

- [ ] **Step 1:** README Android section: replace the "Rich text snippets are view-only" bullet with rich editing (create, edit, paste from a page keeps formatting, convert to and from Rich text, formatted view); keep the backup advice. `docs/spec.md` row 23: rich snippets editable and formattable on the phone via the shared rich editor; remove "Rich snippets view-only (milestone 3)". Design status line: "Shipped".
- [ ] **Step 2: Commit.** **Gate:** ask Sven, then merge `pwa-m3` to master and push (deploys).
- [ ] **Step 3 (Sven, phone):** paste a formatted page selection into a new Rich snippet (long-press Paste); edit a number in an existing rich snippet and see it in the extension after sync; Bold, list and link from the toolbar with the keyboard open; text to rich and rich to text with notices; open a rich snippet and cancel, and save unchanged (identical in the extension); the toolbar and keyboard fit the screen. If the toolbar is a problem, the follow-up is to hide it and keep typing and paste.
- [ ] **Step 4:** record the result; milestone 3 is done.

## Self-review notes

- Review of this plan by a reviewer found three blockers, now fixed: the three `area.value` read sites (`readContent`), a baseline-rewriting `normalizeContent` (removed: the model keeps stored bytes until the surface is touched), and a wrong text round-trip expectation (the real conversion gives a blank line between paragraphs).
- Spec coverage: build allowlist and model (Task 1), formatted view (2), editor screen, toolbar strings, pointerdown wrapper, `readContent`, guards (3), docs and phone acceptance (4). Anti-goal "unchanged rich is never rewritten" is pinned by the stored-bytes tests (1) and the Cancel / unchanged-Save checks (3, 4).
- The surface itself cannot run in Node; Tasks 3 and 4 cover it by smoke test and phone acceptance, as the spec says.
- `Snippet` = `{ id, name, content, tags, type, created, modified }`; rich `content` is `sanitizeRich` output.
