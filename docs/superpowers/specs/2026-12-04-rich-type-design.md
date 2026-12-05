# Rich type (1.4) and Markdown type (1.5) (design)

Date: 2026-12-04. Branch: `rich-snippets-1-4`. Baseline: 1.3.0 released. Parent spec: `2026-12-03-rich-snippets-design.md` (P3 sections). Status: draft, awaiting approval.

## Intent
- Keep formatted text (signatures, boilerplate) that the user edits visually and pastes as rich text into rich apps and as readable plain text everywhere else.
- 1.3 `html` is code the user maintains by hand. `rich` is authored in our own editor. `md` (1.5) is authored as source.

## Goals
- 1.4: type `rich`, own WYSIWYG editor, allowlist sanitizer, derived plain text, palette/popup support.
- Build the shared pipeline once (flavour model, sanitizer, plain derivation) so 1.5 `md` is a thin addition.
- No new permissions. No change to data format `version: 1` (additive `type` value).

## Non-goals / anti-goals
- No images (dropped by the allowlist). No tables, colours, fonts, alignment.
- No rendering of the `html` (code) type. No WYSIWYG for it.
- No `insertHTML` into host pages (decision O6 = b, 1.3). Rich is never inserted as HTML.
- Anti-goal: a stored `rich` snippet (imported, synced, hand-edited JSON) must never run script or load remote content.

## Approaches (decided 2026-12-04)
| | Scope | Result |
|---|---|---|
| A | One release, rich + md | Rejected: larger test surface. |
| **B** | 1.4 rich, 1.5 md | **Chosen.** Rich carries the shared pipeline; md decision is revisited after real use. |
| C | md first | Rejected: converter and sanitizer built before any WYSIWYG value is seen. |

Editor choices (user: OK for now):
- Rich editor: own `contenteditable` plus toolbar using `execCommand` in our page. No library.
- md (1.5, not designed here): textarea plus small syntax toolbar plus a vendored converter only. No full editor library.

## Data
- `type` gains `rich`. `normalizeType` returns `text | html | rich`; unknown still reads `text`. Add `rich` in the places that already carry `type`: `snippet-type.js`, `store.js`, `snippet-file.js`, `importExport.js`, `dropbox.js`, `sync-engine.js` (compare), `messages.js` (`snippet-content` returns `type`).
- Stored `content` for `rich` = sanitized HTML fragment (allowlist output), not a full document.
- Old builds (1.3) read an unknown type as `text` and show the HTML as text; content stays intact. README notes it.

## Flavour model (shared)
New module (e.g. `lib/flavours.js`), pure and tested:
- `flavours(type, content)` returns `{ plain, html|null }`.
  - `text`: plain = content, html = null.
  - `html`: plain = content, html = content (unchanged from 1.3).
  - `rich`: html = `sanitize(content)`, plain = `toPlain(html)`.
- Clipboard, popup copy, palette read only this. 1.5 adds `md` here.

## Sanitizer (shared, `lib/sanitize.js`)
- Allowlist: `p`, `h1`-`h3`, `b`, `i`, `u`, `ul`, `ol`, `li`, `br`, `a`, `span`.
- `a`: `href` only, http/https only; add `rel="noopener noreferrer"`; drop other attributes.
- `span`: only `style="font-size:Npx"` where N is one of the four preset values; anything else unwrapped.
- Everything else: element dropped, children kept (text survives); `script`/`style` dropped with content; all other attributes removed; `img` dropped.
- Normalisation: `strong`->`b`, `em`->`i`, `div`->`p`, bare top-level text wrapped in `p`.
- Runs: on load into the editor, on render, on paste into the editor, on every clipboard write, on import/sync read of a `rich` snippet. One routine, tested against a hostile-input list (handlers, `javascript:` href, nested svg, style tags, comments, entities).
- Implementation: DOM-free tokenizer (no DOM APIs), so it runs in node tests and in the service worker. The overlay cannot import modules, so `snippet-content` returns the sanitized html and derived plain for `rich`; the page never sanitizes. (Changed in the plan, 2026-12-04.)

## Plain-text derivation (decided)
- Blocks (`p`, `h1`-`h3`, list) separated by a blank line.
- `ul` items `- text`, `ol` items `1. text`, one per line; nested lists not supported (flattened).
- `br` = newline. Links: `text (url)`; when text equals url, just the url.
- Inline formatting dropped. Trailing whitespace trimmed.

## Editor
- Revised 2026-12-05 (1.4.1): nested lists via Tab / Shift+Tab inside a list item and Indent / Outdent toolbar buttons (outside lists Tab still moves focus); a list placed directly in a list joins the previous item; plain text indents nested items 2 spaces per level (was: flattened).
- Revised 2026-12-05 (1.4.1): five size presets Small 12 / Normal 14 / Large 16 / Larger 20 / Huge 28 px; Normal is an explicit 14px span; the editor shows unsized text at 14px.
- Type control: the 1.3 radio group gains **Rich** (Text / HTML / Rich).
- Rich editing surface: `contenteditable` div replacing the textarea when type = rich. Read-only (non-editable, rendered) in view mode like the other fields.
- Toolbar (buttons with title tooltips): Bold, Italic, Underline, Paragraph/H1/H2/H3 (select), Bullet list, Numbered list, Link (inline prompt row, http/https only, Remove link), Size (4 presets: Small / Normal / Large / Huge, stored as px values chosen in the plan), Clear formatting.
- Keyboard: Ctrl+B / I / U.
- Paste into the editor: native contenteditable paste, then sanitize on `input`. Ctrl+Shift+V pastes plain.
- Dirty/Save/size-warning (20 kB) use the sanitized HTML string.
- Dark theme: editor surface follows the page theme; content colours are not stored, so it adapts.
- Type switching (decided: convert with notice; the notice says what changed and that Cancel restores the original; Ctrl+Z is not promised because a programmatic swap drops the undo stack):
  - text -> rich: each line becomes a `p`, text escaped.
  - rich -> text: derived plain text.
  - html -> rich: sanitized through the allowlist (visible loss, said in the notice).
  - rich -> html: stored HTML as code.

## Clipboard
| Action | `text/plain` | `text/html` |
|---|---|---|
| rich, "Copy" | derived plain | sanitized HTML |
| rich, "Copy as text" | derived plain | none |
- Same fallback as 1.3 when `clipboard.write` is blocked: plain copy and say so (the select-and-copy trick is not used: sanitized output is what we want to send).
- Row Copy on a rich snippet = "Copy" (both flavours).

## Palette and popup
- Collapsed: Enter = Copy (toast "Copied. Press Ctrl+V"; focus back to the field), Shift+Enter = Paste as text (insert derived plain via `insertText`). Pill label "text" on the highlighted rich row (analogue to "raw").
- Expanded pane: read-only textarea showing the derived plain text; buttons Copy / Paste as text.
- Popup editor pane buttons: Copy, Copy as text.
- Never `insertHTML`.

## i18n
- New keys: type label Rich; toolbar tooltips and size/heading names; link prompt; Copy as text / Paste as text / pill; conversion notices. Machine translation for the 10 non-English locales with English-length options, same process as 1.3 (shortening review for es/hu/it).

## Constraints
- MV3: no remote scripts, extension-page CSP blocks inline handlers. `execCommand` is deprecated on paper but kept (parent spec rationale); only our own page uses it for editing.
- `contenteditable` produces browser-specific markup (`div`, `span style`, `font`); the sanitizer normalises it.
- Chrome minimum version as in the manifest (spike results were on 158).

## Testing
- Unit (node): sanitizer hostile list, `toPlain`, flavour model, `normalizeType`, conversions, import/export/sync carry `rich`, messages, list-row/editor-ui mode selection.
- Manual: toolbar in the extension window and popup; paste from Word / Docs / web into the rich editor; copy to Gmail, Docs, Word online, Outlook web, Slack, Notion, plain field. Fold into the open 1.3 real-site checklist.

## Release 1.5 (md) - outline only
- `type: md`; flavours: plain = MD source, html = converted then sanitized by the same allowlist. Textarea plus syntax toolbar, vendored converter (size to verify). Separate design before it starts.

## Left to the builder
- Exact preset px values; toolbar icons/layout; sanitizer internals; module split; naming of locale keys.

## Open items
- O1: Parked: "Copy HTML code" for rich source. O2: Parked: image support (mail-style "show images"). O3: Parked: html -> rich "open in editor" beyond the plain conversion.
- O4: Builder to confirm the editor in the popup (fixed size) has room for the toolbar; fall back to a compact toolbar if not.
