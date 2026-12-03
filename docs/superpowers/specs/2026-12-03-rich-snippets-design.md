# Rich snippets, layout and list rework (design)

Date: 2026-12-03. Size: three releases. Status: draft, awaiting approval. Released baseline: 1.1.0.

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
- Labels: **Copy HTML / Copy raw** (name the clipboard flavour, not the snippet type); **Paste HTML / Paste raw** when an editable field has focus, otherwise **Copy...** because the user pastes themselves. Tooltip: "HTML: rich editors show it formatted. raw: plain text only."
- Plain apps get the code; rich apps get formatting. Ctrl+Shift+V in the target app forces plain.
- Row Copy button on an html snippet = HTML flavour. Editor pane shows the explicit pair.
- "Add as snippet" from a page selection stays plain text (`selectionText`).

### Editor
- Type control: radio group in the `contenthead` row next to the Content label. Options: Text (default), HTML. Read-only in view mode like the other fields.
- Paste-capture: in an html-type editor, Ctrl+V with `text/html` on the clipboard stores that HTML; otherwise plain text. A notice (existing `editorNotice`) says what happened and that Ctrl+Z undoes it. Plain-only paste is Ctrl+Shift+V (to verify, see spikes).
- Cleanup is minimal (GIGO): keep only the fragment between `StartFragment` and `EndFragment` when present. No `mso-*` stripping. The existing 20 kB size warning applies.

### Palette (modal dialog)
- Collapsed (default): unchanged speed. Click or Enter inserts and closes. For html snippets the default action follows the snippet's type: Enter = HTML, Shift+Enter = raw, plus a "raw" pill on the highlighted non-text row. (Reverses an earlier Enter = raw idea; see O1.)
- Expanded ("show raw content" pill): a right pane shows the selected snippet's content in a read-only textarea (plain text only, nothing is rendered in the host page) plus the paste/copy buttons. Click only selects and loads; Enter and the buttons act. Arrow keys move the highlight and the pane follows. Collapsing returns to click-to-insert.
- Size: wide enough for two panes, never larger than the viewport.
- Insert path: `execCommand('insertText')` for raw; `insertHTML` for HTML into a `contenteditable`; plain inputs always get raw. If nothing was inserted (no editable focus, blocked frame, value unchanged) fall back to the clipboard and show the existing toast.
- Fallback for HTML: try `navigator.clipboard.write` with both flavours; if refused, copy plain and say so.

### Why `execCommand` stays
- Deprecated on paper, implemented everywhere, and the only way to insert into a foreign editor so that its own undo, input events and model see the change. `setRangeText` works only for `input`/`textarea`. Direct `Range` edits bypass framework editors. The Clipboard API writes the clipboard; it does not insert. The clipboard fallback is the escape hatch if Chrome ever removes it.

## P3: Markdown (1.4)
- `type: md`. Stored as MD source. Clipboard: `text/plain` = raw MD, `text/html` = converted HTML. Conversion runs in the service worker (can import modules); `snippet-content` returns both.
- Editor with toolbar and raw view, optional maximize overlay. Vendored library (MV3 blocks remote scripts, so no CDN). Candidates, sizes unverified: JotDown (<20 KB), tiny-markdown-editor (<70 KB), OverType (~117 KB), markdown-text-editor (~57 KB gz). Decision deferred.
- Costs: toolbar strings in 11 locales, dark theme, manual updates of the vendored file.
- Go/no-go after 1.3: the value is "an editable, formattable snippet I can keep and paste anywhere"; judge it from real use.

## Non-goals
- No rendering or preview of HTML in our UI (too messy). Editability concerns point to MD.
- No WYSIWYG for HTML (it would normalize the stored markup).
- No new permissions (no `clipboardRead`).
- No version bump of the data format.

## Open items
- O1: Palette Enter default per type: this draft uses Enter = HTML for html snippets. Confirm when writing the P2 plan.
- O2: Palette scope: keep the shortcut working on any page, with best-effort insert or copy fallback. Option: no special handling for Docs body or Word online; those users use the toolbar popup.
- O3: Rich "Add as snippet (HTML)" from a page selection (via `executeScript` and `getSelection`): parked.
- O4: Release naming of the type label (Text / HTML) and its i18n strings; check against the pending string-shortening review.
- O5: Existing 1.1.0 repo manifest; confirm 1.2.0 / 1.3 / 1.4 numbering when tagging.

## P2 verification spikes (before the plan)
1. Does Ctrl+Shift+V fire `paste` without `text/html`? (decides paste-capture rule)
2. Does `insertHTML` into a page `contenteditable` strip scripts and event handlers?
3. Is `activeTab` still valid for a clipboard write after the modal is used?
4. Target matrix, manual: Gmail compose, Docs title, Docs body, Word online, Outlook web, Slack, Notion, a plain `input`/`textarea`. Record insert vs fallback for HTML and raw.
5. Does Chrome's `text/html` include `StartFragment`/`EndFragment` markers on Linux? Check Word and web-page samples.
6. Can `navigator.clipboard.write` with two flavours run inside the injected modal on a normal page and in a cross-origin iframe?

## Parked ideas
- HTML preview in a sandboxed iframe (`sandbox`, CSP `<meta>`, no scripts, no remote loads).
- `html` type with WYSIWYG.
- Rich "Add as snippet" (see O3).
