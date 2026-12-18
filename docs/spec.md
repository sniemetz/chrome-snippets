# ChromeSnippets - spec

Status: ready for implementation planning. Name: "ChromeSnippets".
Mockups: `docs/mockup/snippets_main.png`, `snippets_rightclick_no_selection.png`, `snippets_rightclick_selection.png`.

## 1. Goal

Chrome extension (Manifest V3). Save text snippets with name and tags. Search them. Paste them into any editable field.

## 2. Scope

### In v1
- Manager UI (list, search, tag filter, edit, add, delete, copy).
- Context menu: Paste snippet, Add as snippet, Open Snippets.
- In-page paste modal (search, click or Enter to insert).
- Export, Import (additive), Restore (wipe, then add). JSON only.
- Keyboard commands (unbound by default).
- Light and dark theme (system).

### Backlog (not in v1)
- ~~Cloud sync~~ replaced by Dropbox sync (an earlier local-folder backend was removed) (`docs/superpowers/specs/2026-11-21-cloud-sync-design.md`). Drive API sync stays out of scope.
- Keyboard navigation in the toolbar popup (search autofocus, focusable rows, Enter copies).
- Tag registry and options page (configured tag dropdown). A simple tag manager (rename, delete) is done in the window view.
- CSV export/import.
- Most-recently-used ordering (needs `lastUsed` field).
- Modal at click point (needs broad content script; permission warning).
- Chrome Web Store submission.

## 3. Decisions

| # | Topic | Decision |
|---|---|---|
| 1 | Storage | `chrome.storage.local` with `unlimitedStorage`. Split keys: `meta` (array of id, name, tags, preview, created, modified) + one `c:<id>` key per content. Content is read only to edit, paste or search (and for Export). Behind one module `lib/store.js`. |
| 2 | Tags | `tags: string[]`. Chips input with autocomplete (`<datalist>` or equivalent) from existing tags. Tag list derived from snippets, no registry. Case-insensitive match on save reuses the existing spelling. A tag never contains a comma (the list text and the input use it as the separator): `normalizeTags` turns commas into spaces, on typing, import, store writes and sync reads (1.2.0). |
| 3 | Paste flyout | In-page overlay built with `scripting.executeScript` and Shadow DOM. Permission `activeTab`. Not available on restricted pages (`chrome://`, Web Store), the Chrome location bar or DevTools panels (extension menus do not appear there). In a cross-origin iframe without host permission the modal opens on the top page instead and picking copies ("Copied. Press Ctrl+V"); with the opt-in site permission it inserts directly. Failures flash a `!` badge on the toolbar icon. |
| 4 | Menu items | "Paste snippet": `contexts: ["editable"]`. "Add as snippet": `contexts: ["selection"]`. "Open Snippets": `contexts: ["all"]`. Selection inside a field shows both Add and Paste. Paste over a selection replaces it. |
| 5 | Manager surface | `chrome.windows.create({type: "popup"})`, about 600 x 445 px, same HTML page as the toolbar popup but a different view (`?view=window`; see 5.1). Selection passed via `storage.session` (`pendingNew`). Toolbar icon uses `default_popup` (list + editor view, no Data/Tags). |
| 6 | Name rules | Name required. Unique, case-insensitive. Inline error on duplicate, no overwrite. Content required. No max length; saving above 10 kB asks for confirmation ("Save anyway"), never blocks. |
| 7 | Search | Case-insensitive substring on name, content, tags. 200 ms debounce. No minimum length. Tag dropdown filter in manager combines with search (AND). |
| 8 | List | Alphabetical by name, case-insensitive. Manager row = name + tags (wrapping, max 2 lines; no tags = name only); hover shows `Full name (tag A, tag B)`. Modal rows = name + first 60 chars of content, newlines as spaces (the `preview` in `meta`). Modal rows also show the tags on the name line (right-aligned, muted, one line, at most 40% of the row; the name ellipsizes first) and have the same hover title as the manager (added 2026-12-03). Same order in both. (Manager rows changed 2026-12-03, 1.2.0.) |
| 9 | Export/import | JSON: `{ "version": 1, "snippets": [{ "name", "content", "tags", "created", "modified" }] }`. File `snippets-YYYY-MM-DD.json`. |
| 10 | Import | Additive. Skip names that exist (case-insensitive). Status line: "N added, M skipped". |
| 11 | Restore | Validate file first. Invalid file changes nothing. Inline confirm: "Replace X snippets with Y from file?" (Cancel, Replace). Then wipe and add. |
| 12 | Data UI | "Data" menu button in top bar, left of Close: Export, Import, Restore. |
| 13 | Commands | `_execute_action` and "Open paste modal". No default keys. User binds at `chrome://extensions/shortcuts`. Modal command inserts into the focused field. |
| 14 | Paste failure | Insert at caret (`execCommand('insertText')`). If it returns false or the value is unchanged: copy to clipboard, toast "Copied. Press Ctrl+V". Needs `clipboardWrite`. Fallback to copy-only if inserts prove unreliable. |
| 15 | Modal position | Centered in viewport, on a dim modal backdrop. Backdrop click or Esc closes. Focus trapped in search box. Target field focus and caret saved on open, restored before insert. No content script, no host permissions. |
| 16 | Theme | Follow `prefers-color-scheme`. Light and dark tokens for manager and modal. |
| 17 | Window handling | One manager window. "Open Snippets" focuses it. `windowId` kept in `storage.session`. "Add as snippet" reuses it. Unsaved edits: inline prompt (discard or keep editing). |
| 18 | Live data | Manager and modal read storage on open. Manager listens to `storage.onChanged`. |
| 19 | Icons | Placeholder icon made in the build. Sizes 16, 32, 48, 128 in `extension/icons/`. |
| 20 | Distribution | Load unpacked. |
| 21 | Folder sync | Removed. Was a local-folder backend (File System Access); replaced by Dropbox sync (row 22). |
| 22 | Dropbox sync | Dropbox app folder, `/<uuid>.json` per snippet, OAuth PKCE code-paste flow (no redirect URI; Dropbox shows a code the user pastes; embedded public app key; pending verifier in `chrome.storage.local` `dropboxPending`, 15 min), tokens in `chrome.storage.local` (`dropboxAuth`), no restart prompt. Design: `docs/superpowers/specs/2026-11-21-cloud-sync-design.md`. Setup: nothing to configure (README). |
| 23 | Android web app | PWA in `pwa/`, deployed to GitHub Pages (`https://sniemetz.github.io/chrome-snippets/`) by `.github/workflows/pages.yml` (`scripts/build-pwa.js` assembles the site; `pwa/lib` is a symlink to `extension/lib`, so the shared modules are one copy). Same Dropbox app and folder as row 22; sign-in is the redirect flow (PKCE + `state`, `redirect_uri` = the page URL, registered on the app; the extension sends none). Runs the extension's own `createStore` and `runSync` (shared modules) on an IndexedDB key/value area (DB v2; `meta`, `c:<id>`, `sync`, tokens), serialised with `navigator.locks`; two-way sync with the same guard and conflict rules. Search, tap-to-copy (Copy = HTML + plain, Copy as text = plain); create, edit, delete text/HTML/Markdown snippets, tags and Manage tags; push after save/delete when online, pull on open/Refresh/`online`; sync status line and mass-change dialog. Rich snippets: formatted read-only view built from `parseRich` nodes (`js/rich-view.js`, no `innerHTML`); create, edit and paste via the extension's own `createRichEditor` (`lib/rich-editor.js`, imported only by `js/editor.js`, content sanitized by `sanitizeRich` on every read and write; the form keeps the stored string until the surface is touched, so rename/tag edits never rewrite content); type switches use `convertContent`. Deleted-elsewhere-while-editing: Save re-creates the snippet with its id. Snippet text only ever reaches the DOM as text. Design: `docs/superpowers/specs/2026-12-17-mobile-pwa-design.md` and `2026-12-18-mobile-pwa-write-design.md`; spike results in the same folder. |
| 24 | Attachments (1.7.0) | Files attached to a snippet, stored in Dropbox at `<app folder>/attachments/<snippetId>/<file>` and listed in an `attachments` manifest inside the snippet JSON (pointers only; Export writes pointers, not files). Add (multiple files, one after another, per-file progress, space check), open (a temporary Dropbox link opened in a browser tab), delete (file, then manifest), remove stale entry; deleting a snippet deletes its folder after a prompt. Sync: `attachments` always comes from the remote JSON on conflict. Extension and PWA. All devices should run 1.7.0: older versions drop the manifest on their next save. Design: `docs/superpowers/specs/2026-12-18-attachments-design.md`. |

## 4. Permissions

`contextMenus`, `storage`, `unlimitedStorage`, `activeTab`, `scripting`, `clipboardWrite`, plus `alarms` and `idle` (sync: periodic runs and wake-up detection). Required host permissions: `https://api.dropboxapi.com/*`, `https://content.dropboxapi.com/*` (Dropbox sync only). No content scripts.

Optional (opt-in per site, `optional_host_permissions`: `https://*/*`, `http://*/*`): requested at runtime for one origin through the menu item "Allow Snippets on this site". Needed to insert into a cross-origin iframe (UI rework, 2026-11-17: Workfront inside an Adobe wrapper). Remove a granted site at `chrome://extensions` > ChromeSnippets > Details > Site access.

## 5. UI

### 5.1 Manager (mockup `snippets_main.png`, with deltas; reworked 2026-11-17)
Two views of the same page (`popup/popup.html`):
- **Window view** (`?view=window`, opened by "Open Snippets", "Add as snippet" and the toolbar popup's "Open manager" button), opens at 600 x 445 px content and can be resized (1.2.0): the panels grow with the window, the list panel is 40% wide, and below 600 x 445 the page scrolls (no API sets a window minimum). The toolbar popup stays 600 x 445.
- **Toolbar popup** (no parameter, 600 x 445 px): the same list and editor as the window (updated 2026-11-18; the content of one snippet is loaded on select, never the library). No Data or Tags buttons and no Close; an "Open manager" button replaces them, because a toolbar popup closes on focus loss (file picker, click outside) and would drop unsaved edits during Import/Restore. The window opens centered on the last focused browser window (a service worker cannot read the mouse position). The row Copy button copies and closes the popup.

Window view layout:
- Top bar: title, search box, tag filter dropdown, Close.
- Left wrapper: snippet list (name + tags) with New and Delete under it. Each row has a small Copy button (both views): it copies the content and shows "Copied!" on the button (the toolbar popup then closes); a click on the rest of the row selects the snippet.
- Right wrapper (same border/radius/padding as the left): Name, tag chips, "Content" label, text area, and under it the button row: "Copy content" pill (copies the text area's current text, same "Copied!" feedback) on the left, Edit or Cancel + Save on the right.
- Save is disabled until name, tags or content differ from what was loaded (New mode: enabled once anything is typed; prefilled "Add as snippet" is enabled).
- Footer (below the wrappers): Data menu (opens upward) and Tags buttons on the left. No `confirm()` dialog. Editor prompts (unsaved changes, large-size "Save anyway", "Add selected text?") replace the Save row in the right wrapper; the Delete confirmation stays in place on the New/Delete buttons.
- Editor states (2026-11-28; details in `docs/superpowers/specs/2026-11-28-edit-mode-design.md`): an existing snippet opens read-only (fields `readonly`, tag editing hidden; the name and tag input are also `inert`, so they take no focus or caret, 1.2.0; the content stays selectable for copying) with an **Edit** button. Edit focuses the content and shows **Cancel** + **Save**; Save returns to read-only. The right wrapper is tinted like the selected list row whenever a snippet is selected or a new one is open. "Copy content" is a pill at the left of the Save row, shown in view mode only (hidden while editing, for a new snippet, and while a prompt shows; 1.2.0). A new snippet opens editing (Cancel + Save). Cancel and Esc (order: tag suggestions, Delete "Really?", cancel) leave editing; if fields differ from what was loaded (new: any content), "Unsaved changes. Keep editing / Discard" appears first. Cancel on a new snippet empties the pane and leaves "Add snippet" mode; it never autosaves. Autosave of new drafts (blur/pagehide) is unchanged.
- Tag manager (footer "Tags", opens in the right wrapper): every tag with its snippet count; Rename (merges into an existing tag, case-insensitive, existing spelling wins; case-only change allowed) and Delete (inline confirm), applied to all snippets. Reads and writes metadata only.
- Right wrapper content hidden until a snippet or "New" is selected. Placeholder text: "Select a snippet or click New". (User-confirmed.)

### 5.2 Add as snippet (mockup `snippets_rightclick_selection.png`)
- Opens the manager with an empty "New" form. Content = selection. Cursor in Name.
- Heading "Add snippet". Cancel replaces Close.

### 5.3 Paste modal (mockup `snippets_rightclick_no_selection.png`)
- Search box (focused), list of snippets (name + preview).
- Arrow keys move, Enter or click inserts, Esc closes.
- Opens with names, tags and 60-char previews only. Typing asks the service worker to search (name, tags, content). Picking fetches that one snippet's content.
- HTML snippets (1.3, design `docs/superpowers/specs/2026-12-03-rich-snippets-design.md`): Enter or click = **Copy HTML** (both clipboard flavours; toast "Press Ctrl+V"; the target app pastes and sanitizes), Shift+Enter or the **raw** pill on the highlighted row = insert the code as plain text (`insertText`; copy when no editable field has focus). HTML is never inserted with `insertHTML`. "show raw content" opens a right pane with the selected snippet's content in a read-only textarea plus its buttons; a click then only selects.
- Rich snippets (1.4, design `docs/superpowers/specs/2026-12-04-rich-type-design.md`): Enter or click = **Copy** (`text/html` sanitized + `text/plain` derived; toast "Press Ctrl+V"), Shift+Enter or the **text** pill = insert the derived plain text. The service worker answers `snippet-content` with `{ content: plain, html: sanitized, type: "rich" }`; the page never sanitizes. Expanded pane shows the plain text with **Copy** / **Paste as text**.
- Blocked Clipboard API (cross-origin frame): Copy HTML falls back to plain text and the toast says so.

## 6. Data model

```json
{ "id": "uuid", "name": "string", "content": "string", "tags": ["string"], "type": "text", "created": 0, "modified": 0 }
```

- `type` (1.3, optional, additive; format stays version 1): `text` (default) or `html`; missing or unknown = `text`. An `html` snippet is stored verbatim, edited as plain text and never rendered. Copy: text = `text/plain`; html "Copy HTML" = `text/html` + `text/plain` (the code); html "Copy raw" = `text/plain`. The editor has a type dropdown (Plain text / HTML code / Rich text, 1.5; radios before) next to the Content label; in an html snippet Ctrl+V with HTML on the clipboard stores that HTML as source text (only the clipboard wrapper is removed; Ctrl+Z undoes it; Ctrl+Shift+V pastes plain). View mode shows **Copy HTML** + **Copy raw** for html snippets; the list row Copy = HTML. Older builds ignore `type` and drop it when they re-save a snippet (content stays).
- `type: "rich"` (1.4): content is a sanitized HTML fragment written by the editor (`lib/rich-editor.js`: contenteditable + toolbar). Allowlist (`lib/sanitize.js`, DOM-free): `p h1-h3 b i u ul ol li br a(http/https href, rel) span(font-size 12/14/16/20/28px: Small/Normal/Large/Larger/Huge; unsized text shows as Normal)`; everything else is dropped (no images). Stored content is never rewritten on import or sync; it is sanitized at every use (editor load, clipboard, `snippet-content`). Lists nest with Tab / Shift+Tab or the Indent / Outdent buttons (1.4.1). Copy: **Copy** = `text/html` + `text/plain` (derived: blank line between blocks, `- ` / `1.` markers, nested items indented 2 spaces per level, links `text (url)`), **Copy as text** = `text/plain`. Search and previews use the derived text. Switching the type in the editor converts the content (text -> rich: one paragraph per line; html -> rich: sanitized; rich -> text: derived plain; rich -> html: kept as code) and shows a notice; 1.3 builds read `rich` as `text`.
- 1.5 editor (design `docs/superpowers/specs/2026-12-07-editor-1-5-design.md`): Rich text allowlist also keeps `hr` and `table thead tbody tfoot tr th td` (fixed thin-border styles written by the sanitizer, `colspan`/`rowspan` 2-100, cells inline only); plain text writes rows as `cell | cell` and a rule as `---`. One Link button (insert, edit, remove), a rule button, no table button. While editing, list, header and footer are hidden (popup and manager). Manager window only: a button enlarges the window to at most 1024 x 800 and restores it on a second click, Save or Cancel.
- 1.6 Markdown (design `docs/superpowers/specs/2026-12-09-markdown-1-6-design.md`): `type: "md"`, content = Markdown source, never rendered in the app; HTML is made at copy and insert time by bundled micromark + GFM (`lib/markdown.js`, vendored by `npm run build:markdown`), with raw HTML and all link protocols passed through and **no sanitizer** (same as HTML code; accepted risks: hand-edited, imported or synced files can carry active HTML, remote images load where pasted). Editor: textarea + syntax toolbar (`lib/md-toolbar.js`, pure edits in `lib/md-edit.js`) while editing. Copy scheme for rich, html, md: **Copy** = `text/html` + `text/plain` (rich: flattened text; html: the code; md: the source), **Copy as code** = `text/plain` = the stored source; modal: Enter = formatted, Shift+Enter / **code** pill = insert the source; `snippet-content` answers `{ content: stored source, type, html, plain }` (rich and md; html and plain made in the service worker). This replaces "Copy as text" / "Copy raw" / the "text" and "raw" pills above. Switching: md -> html renders once; md -> rich renders and sanitizes (lossy notice when markup is dropped); text, html or rich -> md and md -> text keep the content. Markdown textarea lists (`listEnter` / `listTab` in `lib/md-edit.js`): Enter continues bullets, numbers (+1), tasks (unchecked) and quotes, an empty item ends the list; Tab indents to the previous item's marker width (content column, so the result is valid Markdown) and renumbers a nested numbered item to 1; Shift+Tab goes to the previous shallower level; Tab outside a list moves focus. Menus: "Open Snippets" and "Add as snippet" use `documentUrlPatterns` web + `chrome://*/*` (accepted by Chrome 158; whether the item shows on chrome:// pages is for a manual check), so they are absent in our own pages. HTML code toolbar (design addendum 2026-12-10 in the same spec): `lib/html-edit.js` (pure), `lib/html-toolbar.js`, shared shell `lib/syntax-toolbar.js` (spec object: buttons, apply, link, image, enter, shiftEnter, tab). Previews and search use `plainText()` (`lib/plain-text.js`), never the renderer. 1.5 builds read `md` as `text`.
- Stored split (decided 2026-11-16, for libraries of ~400 snippets of up to 200 kB): `meta` = `[{ id, name, tags, type, preview, created, modified }]`, `c:<id>` = content. The export format (decision 9) is unchanged.

## 7. Structure

- `extension/manifest.json`
- `extension/background/sw.js`: menus, commands, window handling, injection.
- `extension/popup/`: manager page.
- `extension/lib/`: `store.js`, `filter.js`, `tags.js`, `importExport.js`, overlay code.
- `test/`: `node --test` on `lib/`.

## 8. Testing and gotchas

- `npm test` covers `lib/` logic: store, filter, tags, import/export validation. The user does UI checks.
- After changes to `background/` or `lib/` used by the service worker: reload the extension on `chrome://extensions`.
- The Chrome tool cannot open `chrome://` pages.
- Incognito: off until the user enables it. Note in README.
- Min Chrome: 102 (`chrome.storage.session`).

## 8a. Localization (2026-11-28)

Details: `docs/superpowers/specs/2026-11-28-i18n-design.md`; language status: `docs/translations.md`.

- `chrome.i18n` with `extension/_locales/<lang>/messages.json`; `default_locale` is `en`. The UI follows the browser language; no in-extension picker. Locales: en, de, ja, ro, es, fr, pt_BR, fi, it, nl, hu.
- Only German is reviewed; the rest are machine-drafted (see `docs/translations.md`).
- `lib/` returns codes, never display text; the UI layer translates with `t(key, substitutions)` (`lib/i18n.js`). Static HTML text uses `data-i18n*` attributes. Text stored in `chrome.storage` is a code, not text.
- No counts inside sentences: numbers are shown as `label: number` or in a separate element.
- Context menus are rebuilt on install and browser start; the paste modal receives its strings at injection (`options.strings`).
- `npm test` guards: keys used exist in `en`, no unused keys, strict key and placeholder parity across locales, no hard-coded English UI strings in converted files, a length report for long translated labels.
- CSV round trip for translators: `node scripts/l10n-export.js` (writes `docs/l10n/translations.csv`) and `node scripts/l10n-import.js <file.csv>`.

## 9. Open points for the plan

- ~~Storage shape~~: decided, plain array.
- OPEN, manual check pending: verify `execCommand('insertText')` on `input`, `textarea`, `contenteditable`, and iframes (`frameId` from the menu click).
