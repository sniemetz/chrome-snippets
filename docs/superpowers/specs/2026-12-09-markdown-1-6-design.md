# Markdown snippets (1.6): design

Date: 2026-12-09. Baseline: 1.5.0 released (GitHub only, not in the Web Store). Status: draft, awaiting approval. 1.6 is the next release.

## Intent
- Users know Markdown, or copy it from elsewhere. They want to store it as written and paste it as formatted text.
- "Paste as Markdown" inside Rich text was rejected: too complex, and it cannot carry extended syntax.
- Markdown is stored and edited as source. It is never rendered in the app, only converted to HTML at copy or insert time.

## Goals
- New snippet type `md`, label "Markdown" in the type dropdown.
- Edit as source in a textarea with a small syntax toolbar.
- Copy and insert give rendered HTML, or the source ("as code").
- One consistent Copy / Copy as code scheme for Rich, HTML code and Markdown.

## Non-goals and anti-goals
- No rendered preview, no WYSIWYG for Markdown.
- No HTML → Markdown converter. No editor library.
- Anti-goal: Markdown must never be rendered inside our own pages (manager, popup, modal pane).

## Syntax and conversion
- Library: micromark, bundled (MV3 allows no remote scripts). Dialect: CommonMark + GFM (tables, strikethrough, task lists, autolinks).
- Raw inline and block HTML inside the Markdown is passed through. Link protocols are not restricted.
- **No sanitizer for Markdown**, same as HTML code (stored and copied as written, GIGO). Rich text keeps its sanitizer.
- Accepted risks (user decision, 2026-12-09):
  - A hand-edited, imported or synced file can carry active HTML or `javascript:` links. The user is responsible for what they store.
  - A remote image loads where the HTML is pasted.
- This replaces the "extended allowlist" line in "Recorded for 1.6" of `2026-12-07-editor-1-5-design.md`.

## Storage and compatibility
- Content is stored as the Markdown source. Stored `type` value: `md`. The HTML is never stored.
- Import, export, sync and file parse: `normalizeType` accepts `md`.
- A 1.5 build reads an unknown or missing `type` as `text` (verified in `snippet-type.js`, `importExport.js`, `snippet-file.js`). It shows the Markdown source as plain text. Re-saving there resets the type to `text`, and sync carries that back. Accepted; a hand-made file without a type is the user's own business.
- Whether a missing `type` is written back to storage on import is not verified. Left to the builder to check; no behaviour change required.

## Editor
- Textarea (monospace, like HTML code) plus a toolbar that only inserts or wraps Markdown characters.
- Toolbar, in order: **B** *I* ~~S~~ | heading (H1 / H2 / H3 dropdown) | bullet list, numbered list, task list | quote | inline code, code block | link, image | rule | table (2×2 template).
- With a selection the markers wrap it. Without one they are inserted with the cursor between them.
- Link and image use one address row like Rich text's link row, with Apply and Esc:
  - link: address (a selection becomes the link text)
  - image: alt text and address (a selection prefills the alt text); inserts `![alt](url)`
- Ctrl+B and Ctrl+I.
- Underline has no Markdown form; users type `<u>`.
- Paste into the editor: plain text, like the textarea of HTML code. (HTML capture on Ctrl+V as for HTML code: builder decides if it fits; see "Left to the builder".)
- Focus style, view mode and full-width editing follow the existing editor rules.

## Copy and insert (all rendered types)

| Type | Button 1 | Button 2 | Modal Enter | Modal Shift+Enter / pill |
|---|---|---|---|---|
| Plain | Copy | none | text | none |
| Rich | Copy | **Copy as code** (HTML source) | formatted | **code** |
| HTML code | Copy | **Copy as code** (was "Copy raw") | formatted | **code** (was "raw") |
| Markdown | Copy | **Copy as code** (Markdown source) | formatted | **code** |

- Copy puts `text/html` plus `text/plain` on the clipboard. Rich: plain = flattened text. HTML code: plain = the code. Markdown: HTML = micromark output, plain = the Markdown source.
- Copy as code puts `text/plain` only (the stored source).
- Rich loses its "Copy as text" button and the "text" pill. Flattened text is still available through the plain-paste shortcut or by selecting and copying the text in the view.
- "Paste as code" in the modal pane follows the same wording.
- Not released in the Web Store, so the relabelling affects one user. It goes into the 1.6 notes. All 11 locales change.

## Type switching
Content is kept as written unless listed.

| From → To | Result |
|---|---|
| Plain → HTML, Markdown | unchanged |
| Plain → Rich | wrap each line in `<p>`, escape `& < >` (today) |
| HTML → Plain, Markdown | unchanged |
| HTML → Rich | sanitize (today), notice if lossy |
| Rich → Plain | flatten (today) |
| Rich → HTML, Markdown | unchanged (HTML is valid Markdown; no converter) |
| Markdown → Plain | unchanged |
| Markdown → HTML | rendered once with micromark |
| Markdown → Rich | rendered once, then sanitized |

- Existing notices apply; new notices for Markdown → HTML / Rich and for Rich / HTML → Markdown ("content kept as HTML code").
- Cancel restores the original content and type.

## Approaches
| Topic | Chosen | Rejected |
|---|---|---|
| Authoring | Markdown type: source in a textarea | "Paste as Markdown" in Rich text (complex, no extended syntax); WYSIWYG Markdown editor library (size, dependency) |
| Viewing | Source only | Rendered preview or source/preview toggle (renders in our page, needs a sanitizer there) |
| Syntax | CommonMark + GFM + raw HTML | CommonMark only (no tables); GFM without raw HTML (no underline, no `<br>`) |
| Safety | No sanitizer, same as HTML code | Sanitizer for Markdown output (user decided GIGO) |
| Rich → Markdown | Keep HTML unchanged | Converter (colour, underline, size, `colspan` have no Markdown form; edge cases) |
| Rich "plain" copy | Drop "Copy as text"; add Copy as code | Keep both (crowded row) |

## Testing
- Unit: `normalizeType` with `md`; conversion table (including Markdown → HTML and Markdown → Rich, tables, task lists, raw HTML); clipboard flavours for all four types; toolbar string insertion (wrap, no selection, heading, table template, image row); import/export/sync round trip of `type: "md"`.
- Manual: toolbar in popup and manager; Copy into Gmail and Docs; Copy as code into a plain box; modal Enter and pill; type switching with Cancel; 1.5 build reading a 1.6 snippet; all locales load.

## Decided after the reviewer check (user, 2026-12-09)
- **Markdown → Rich:** the Rich sanitizer is not extended. Markup Rich cannot hold (code blocks, quotes, strikethrough, images, h4–h6, task checkboxes) is dropped, with the "unsupported markup was removed" notice (`noticeToRichLossy`). Cancel restores the original.

## Calls made while writing (reviewer check, 2026-12-09)
- **[call] Rich/HTML → Markdown fidelity:** the HTML is re-rendered by micromark at copy time. Indented lines, `*` / `_` in text and blank lines inside an HTML block can render differently. Accepted; the switch notice says so. No refusal, no extra logic.
- **[call] Task lists:** copy HTML keeps micromark's `<input type=checkbox disabled>`. Gmail and Docs may drop it. Ship as is; check in the manual test and revisit if it fails.
- **[call] Build:** a dev-only bundling step (esbuild) that produces one vendored, committed ES module for micromark + GFM. The extension itself stays zero-tooling at runtime and in tests. Builder confirms size and the exact command, and documents it in the README.

## Left to the builder
- Exact toolbar icons and tooltips, table template text, heading dropdown wording.
- Whether HTML capture on Ctrl+V (as for HTML code) also applies to the Markdown textarea. Default: plain paste only.
- Bundling micromark and its GFM extension (`micromark-extension-gfm`) without a build step, if the project has none. Check the size and the existing vendoring approach.
- Translations: machine translations in all 11 locales, shortened where the UI needs it (previous practice).
- README and version bump to 1.6.0.

## Parked
- Rich → Markdown converter. Rendered preview. Image upload or embedding.

## Addendum 2026-12-10: toolbar for HTML code (decided with the user; same branch, own commits)
- Intent: HTML code is edited as source too; the toolbar inserts tags the way the Markdown toolbar inserts syntax. Nothing is rendered; HTML code stays unsanitized.
- Buttons: everything the Markdown toolbar has, with semantic tags: **B** `<strong>`, **I** `<em>`, **U** `<u>` (new), **S** `<del>`, headings `<h1>`–`<h3>`, bullet `<ul>`, numbered `<ol>`, task list (`<li><input type="checkbox" disabled> …`), quote `<blockquote>`, inline code `<code>`, code block `<pre><code>`, link `<a href>`, image `<img src alt>`, rule `<hr>`, table template; plus **Line break** `<br>` and **Paragraph** `<p>` (new).
- Inline and block tags wrap the selection (caret between the tags when nothing is selected); the same tag around the selection is removed; a different heading level swaps. Lists wrap the selected lines as `<li>` items, one per line, 2-space indent; a selected list block swaps `<ul>` ↔ `<ol>` or unwraps. Attribute values are escaped (`& " < >`); selected text is left as typed.
- Keys: Ctrl+B / Ctrl+I; **Enter** on a single-line `<li>…</li>` starts the next item (splits at the caret; an empty item is removed); **Tab / Shift+Tab** on such a line nest and unnest it by moving it into a nested list inside the previous item (Shift+Tab only for the last item of a nested list; otherwise unchanged); Tab on any other line moves focus; **Shift+Enter** inserts `<br>` + newline. Plain **Enter** elsewhere is a newline (HTML ignores it). Works for lists the toolbar writes (one item per line, 2-space indent); other shapes are left alone.
- Out of scope: multi-line `<li>` items, attributes on list tags beyond what is typed, toggling a list per line.
- Tests: pure edit functions (including tag balance after every list nesting) and the shared toolbar shell with a fake DOM.
