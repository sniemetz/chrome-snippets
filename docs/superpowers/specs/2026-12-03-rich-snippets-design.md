# Rich snippets, layout and list rework (design)

Date: 2026-12-03. Size: three releases. Status: P1 released (1.2.0); P2 released (1.3.0); P3 split: 1.4 `rich` (design `2026-12-04-rich-type-design.md`, plan `docs/superpowers/plans/2026-12-04-rich-type-1-4.md`, implemented on branch `rich-snippets-1-4`, manual checks open), 1.5 `md` (not designed). Released baseline: 1.3.0.

## Intent
- Make the manager roomier and the list more useful (1.2.0).
- Let a snippet carry formatting: paste or copy it as HTML into rich editors, as plain text everywhere else (1.3).
- Optionally author snippets in Markdown (1.4).
- Use case behind it: one place to keep text that needs light formatting (email signatures, boilerplate), pasteable into any app.

## Releases
| Release | Scope |
|---|---|
| 1.2.0 (P1) | Layout and list. No data change. |
| 1.3 (P2) | `type` field (`text` / `html`), clipboard flavours, palette changes, paste-capture. |
| 1.4 (P3) | `md` type, editor library, MD to HTML converter. Go/no-go after 1.3 usage. |

## P1: layout and list (1.2.0)
- Manager window: CSS `min-width: 600px; min-height: 445px` on `body`; below that it scrolls. No API sets a window minimum. Default window stays 600 x 445. Toolbar popup stays fixed (Chrome does not let users resize it).
- Left panel `min-width: 40%`; right panel takes the rest and grows with the window.
- Textarea: no resize handle (decided; the window resize does the job, and a manual drag would override the flex sizing).
- List row: the 60-char preview is replaced by the tags row, wrapping, capped at 2 lines (`line-clamp`); no tags = name only. The `preview` field stays in `meta` because the palette keeps showing it.
- Hover (native `title`): `Full name (tag A, tag B, tag C)`; no tags = name only. Browser delay (about 0.5-1 s) is accepted.

## P2: types and clipboard (1.3)
### Data
- New optional field `type`: `text` (default) or `html`. Missing = `text`.
- Format stays `version: 1`, additive. Old builds ignore the field and reset it if they re-save the snippet (content stays intact). Web Store auto-update makes this negligible. README gets a 1.3 note.
- Add `type` in: `snippet-file.js` (`parseSnippetFile`), `importExport.js` (`exportJson`, `parseFile`, `build`), `store.js` (`meta`, `get`). `meta` carries it so the palette knows which buttons to show. Tests for each.
- `html` is stored verbatim and edited as plain text. It is never rendered in our UI and never normalized by an editor.

### Clipboard model
| Action | `text/plain` | `text/html` |
|---|---|---|
| text snippet, any copy/paste | content | none |
| html snippet, "HTML" | content (the code) | content |
| html snippet, "raw" | content | none |
- Labels: **Copy HTML / Copy raw** (name the clipboard flavour, not the snippet type). **Raw** inserts at the caret when an editable field has focus (**Paste raw**), otherwise it copies (**Copy raw**). **HTML never inserts** (decision O6 = b, 2026-12-04): it always copies, and the user presses Ctrl+V in the target (Ctrl+Shift+V pastes plain). The toast says so. Tooltip: "HTML: rich editors show it formatted. raw: plain text only."
- Plain apps get the code; rich apps get formatting. Ctrl+Shift+V in the target app forces plain.
- Row Copy button on an html snippet = HTML flavour. Editor pane shows the explicit pair.
- "Add as snippet" from a page selection stays plain text (`selectionText`).

### Editor
- Type control: radio group in the `contenthead` row next to the Content label. Options: Text (default), HTML. Read-only in view mode like the other fields.
- Paste-capture: in an html-type editor, Ctrl+V with `text/html` on the clipboard stores that HTML; otherwise plain text. A notice (existing `editorNotice`) says what happened and that Ctrl+Z undoes it. Plain-only paste is Ctrl+Shift+V (to verify, see spikes).
- Cleanup is minimal (GIGO): keep only the fragment between `StartFragment` and `EndFragment` when present. No `mso-*` stripping. The existing 20 kB size warning applies.

### Palette (modal dialog)
- Collapsed (default): click or Enter acts and closes. Text snippets: Enter inserts the text. Html snippets: Enter = Copy HTML (toast "Copied. Press Ctrl+V"; focus goes back to the field so Ctrl+V lands there), Shift+Enter = Paste raw (inserts the code), plus a "raw" pill on the highlighted non-text row. See O1.
- Expanded ("show raw content" pill): a right pane shows the selected snippet's content in a read-only textarea (plain text only, nothing is rendered in the host page) plus the paste/copy buttons. Click only selects and loads; Enter and the buttons act. Arrow keys move the highlight and the pane follows. Collapsing returns to click-to-insert.
- Size: wide enough for two panes, never larger than the viewport.
- Insert path: `execCommand('insertText')` only (raw, text snippets). The HTML flavour is never inserted: `navigator.clipboard.write` with both flavours, then the target app's own paste (Chrome sanitizes it on native paste; spike 2). If a raw insert did nothing (no editable focus, blocked frame, value unchanged) fall back to the clipboard and show the existing toast.
- HTML copy in a frame where the Clipboard API is blocked: select-and-copy of a rendered node (works, but carries inlined styles) or copy plain and say so.

### Why `execCommand` stays
- Deprecated on paper, implemented everywhere, and the only way to insert into a foreign editor so that its own undo, input events and model see the change. `setRangeText` works only for `input`/`textarea`. Direct `Range` edits bypass framework editors. The Clipboard API writes the clipboard; it does not insert. The clipboard fallback is the escape hatch if Chrome ever removes it.

## P3: Markdown (1.4)
- `type: md`. Stored as MD source. Clipboard: `text/plain` = raw MD, `text/html` = converted HTML. Conversion runs in the service worker (can import modules); `snippet-content` returns both.
- Editor with toolbar and raw view, optional maximize overlay. Vendored library (MV3 blocks remote scripts, so no CDN). Candidates, sizes unverified: JotDown (<20 KB), tiny-markdown-editor (<70 KB), OverType (~117 KB), markdown-text-editor (~57 KB gz). Decision deferred.
- Costs: toolbar strings in 11 locales, dark theme, manual updates of the vendored file.
- Go/no-go after 1.3: the value is "an editable, formattable snippet I can keep and paste anywhere"; judge it from real use.

### P3 alternative: `rich` type (WYSIWYG, authored in our editor) - recorded 2026-12-04, undecided
Compared with Markdown at the go/no-go after 1.3. Not exclusive: both could ship.
- **Idea:** types are flags on the stored text. `html` = code, never rendered (as in 1.3). `rich` = HTML written by our own minimal editor, so it may be rendered and edited visually. The user never edits `rich` as source.
- **Why the old non-goal ("WYSIWYG normalizes markup") does not apply:** the stored markup is the editor's own output. It would only bite for HTML from elsewhere, which stays `html` (code).
- **Flag is a claim, not a guarantee:** import files, Dropbox sync and hand-edited JSON can set `type: rich` on any text. So one allowlist pass (the editor's validation routine) runs whenever content is loaded into the editor or rendered. MV3 CSP already blocks inline scripts and handlers in extension pages; the allowlist guards remote loads, links and layout.
- **Minimal toolbar:** bold, italic, underline, paragraph and h1-h3, lists, link, font size. Allowlist: `p`, `h1`-`h3`, `b`, `i`, `u`, `ul`, `ol`, `li`, `br`, `a` (http/https only), `span` with a `font-size` style. Everything else is dropped, including `img`. Pasting into the editor passes the same allowlist (native `contenteditable` paste is already sanitized by Chrome; spike 2).
- **Images:** none in v1 (dropped). A mail-style "show images" button is possible later.
- **Clipboard (differs from `html`):** `text/html` = the stored HTML; `text/plain` = readable text derived from it (paragraphs as lines), not the code. Buttons would read "Copy" (rich + text) and "Copy as text"; an optional "Copy HTML code" for the source. Markdown shares this shape (plain = MD source).
- **Foreign HTML:** a 1.3 `html` snippet can become `rich` only through an explicit "open in editor" action that visibly normalizes. Not needed for v1.
- **Costs:** the editor (vendored library, or a small `contenteditable` toolbar using `execCommand` in our own page), the allowlist, toolbar strings in 11 locales, dark theme, a plain-text derivation step.
- **Choose by editing style:** `rich` = see formatting while editing; Markdown = predictable source. Decide after real use of 1.3.

## Non-goals
- No rendering or preview of HTML in our UI (too messy). Editability concerns point to MD.
- No WYSIWYG for the `html` (code) type: it would normalize pasted markup. A separate `rich` type with its own editor is a P3 option (see above).
- No new permissions (no `clipboardRead`).
- No `insertHTML` into pages (O6 = b).
- No version bump of the data format.

## Open items
- O1: **DECIDED (A), 2026-12-04**: html snippets: Enter = Copy HTML (then the user presses Ctrl+V), Shift+Enter = Paste raw; text snippets: Enter inserts.
- O2: **SETTLED, 2026-12-04**: Palette scope: keep the shortcut working on any page, with best-effort insert or copy fallback. Option: no special handling for Docs body or Word online; those users use the toolbar popup.
- O3: Rich "Add as snippet (HTML)" from a page selection (via `executeScript` and `getSelection`): parked.
- O4: **DECIDED, 2026-12-04**: machine translations added for the 13 new strings; labels Text / HTML / Copy HTML / Copy raw / Paste raw / raw. Release naming of the type label (Text / HTML) and its i18n strings; check against the pending string-shortening review.
- O5: ~~numbering~~ settled: 1.2.0 shipped (P1); P2 = 1.3, P3 = 1.4.
- O6: **DECIDED (b), 2026-12-04**: never `insertHTML`; clipboard plus the user's Ctrl+V. Options were: How the HTML flavour reaches a `contenteditable` (spike 2): (a) sanitize in the injected function, then `insertHTML` (needs an allow-list sanitizer; `Element.setHTML` exists in Chrome 158 but strips `style` and is missing in Chrome 102); (b) never `insertHTML`: write the clipboard and have the user press Ctrl+V (Chrome sanitizes on native paste; also the only route for Docs/Word); (c) both: `insertHTML` only for content that passes a strict allow-list, else (b). Decide before the P2 plan.
- O7: **DECIDED (A), 2026-12-04**: store the captured HTML as is (GIGO); only the wrapper extraction applies. An optional "Clean formatting" button in the HTML editor is parked.

## P2 spike results (2026-12-03, Chrome 158, headless, Linux)
Method: local test pages on two origins, real mouse and key events through DevTools. Not tested: Word/Docs/Gmail (need login), Windows/macOS clipboard.

| # | Question | Result |
|---|---|---|
| 1 | Does Ctrl+Shift+V paste omit `text/html`? | Yes. Ctrl+V: `types` = `text/plain`, `text/html`. Ctrl+Shift+V: `text/plain` only, html empty. The paste-capture rule works: Ctrl+V captures HTML, Ctrl+Shift+V pastes plain. (Tested via the editing commands `paste` / `pasteAndMatchStyle`; do one real-keyboard check.) |
| 2 | Does `insertHTML` strip scripts and handlers? | **No.** `insertHTML` keeps `onerror`, `onclick`, `javascript:` hrefs, `<script>`, `<iframe>`; an `<img onerror>` and an `onclick` actually ran in the page. The same HTML sent through the clipboard and a native Ctrl+V is sanitized by Chrome (handlers, script, js: href removed; iframe emptied; styles kept as inline). A style tag is dropped by `insertHTML` but inlined by paste. See O6. |
| 3 | Is `activeTab` valid after the modal? | **Moot.** The modal is injected once and inserts or copies from inside the page; no later `executeScript` call needs `activeTab`. It only mattered for the dropped manager-window round trip. |
| 4 | Target matrix | Generic targets done. `insertText`/`insertHTML` return true everywhere. In `input` and `textarea`, `insertHTML` inserts the *text content with tags dropped* (not the code), so plain fields must always use `insertText`. In `contenteditable` both work. Real sites (Gmail, Docs body/title, Word online, Outlook web, Slack, Notion): manual, see the checklist below. Docs title with `insertText` already confirmed by the user. |
| 5 | `StartFragment` markers on Linux? | **No markers.** Copying rendered content out of a Chrome page gives `text/html` with computed styles inlined on every element (about 1 KB per element: font-family, font-size, colour, ...). Content written with `clipboard.write` comes back wrapped as `<html><head></head><body>...</body></html>`. Capture rule: take what is between `StartFragment`/`EndFragment` if present; else the `<body>` inner HTML if wrapped; else as is. Windows/Word markers unverified. The inline styles inflate size (the 20 kB warning trips earlier) and carry the source page's fonts. |
| 6 | `navigator.clipboard.write` with two flavours | Works in the top frame with only a user gesture (no permission prompt). In a cross-origin iframe without `allow="clipboard-write"` it throws `NotAllowedError` (permissions policy); with `allow` and for same-origin frames it works. The `execCommand('copy')` of a selected rendered node still works in the blocked iframe, but its HTML has the inlined-style bloat (see 5), so it is the degraded fallback. The existing plain `copyFallback` already handles the blocked case. |

### Consequences for the design
- Stored HTML is never passed to `insertHTML` (O6 = b): an imported or synced snippet could otherwise run script in the host page. The HTML flavour goes through the clipboard and the target's native paste.
- Plain fields and `contenteditable`: raw via `insertText` only.
- In a frame where `clipboard.write` is blocked, "Copy HTML" degrades: try the select-and-copy trick (styled HTML) or copy plain and say so.

### Manual checklist (real sites; run after the P2 build)
For each target, with one HTML snippet (bold, link, table) and one plain snippet: palette Enter and Shift+Enter, and the fallback Copy plus Ctrl+V and Ctrl+Shift+V.
Targets: Gmail compose, Docs title, Docs body, Word online, Outlook web, Slack, Notion, a plain `input`/`textarea`. Record insert / fallback / garbled per target. Also one real-keyboard Ctrl+Shift+V check in the snippet editor, and Word desktop pasting from a copied HTML snippet.

## Parked ideas
- HTML preview in a sandboxed iframe (`sandbox`, CSP `<meta>`, no scripts, no remote loads).
- `html` (code) type with WYSIWYG: replaced by the `rich` type option under P3.
- Rich "Add as snippet" (see O3).
- "Clean formatting" button for captured HTML (see O7).
