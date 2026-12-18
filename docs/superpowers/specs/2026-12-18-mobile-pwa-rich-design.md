# Mobile PWA milestone 3: rich text on Android (design)

Builds on `2026-12-17-mobile-pwa-design.md` and `2026-12-18-mobile-pwa-write-design.md` (milestone 2, shipped). Status: implemented on `pwa-m3`, pending phone acceptance.

## Intent

Sven keeps snippets as small notes. On the phone he needs to fix a changed ID or phone number, add or remove a line, and paste content copied from a web page into a Rich text snippet. Today rich snippets are view-only on the phone, shown as plain text, and cannot be created.

## Goals

- Edit an existing rich snippet on the phone, keeping its formatting.
- Create rich snippets; paste from a web page keeps its formatting (sanitized), as in the extension.
- Switch a snippet to or from Rich text with the extension's conversion rules and notices.
- Show rich snippets formatted (not as plain text) in the detail view.
- Copy and Copy as text behave as today.

## Non-goals

- Anything under `extension/` (no extension change, no version bump; stays 1.6.1).
- New editor features beyond the extension's toolbar. No table button (the extension has none; tables arrive by paste), no image paste or drag and drop.
- Sanitizer or conversion rule changes.

## Anti-goals (a failure even if it works)

- Unsanitized HTML reaching storage, Dropbox or the page.
- A rich snippet that is opened and left unchanged being rewritten (it must round-trip byte for byte; Save stays disabled).
- Weakening the HTML-sink guard for the rest of `pwa/`.

## Constraints

- Android Chrome: soft keyboard, selection handles, toolbar next to the keyboard. The spike showed Bold and lists work and focus stays in the editor only when `pointerdown` is also prevented on toolbar buttons (the shared toolbar prevents `mousedown` only).
- `document.execCommand` is deprecated but works in Chrome on Android; the extension relies on it too.
- Milestone 2 rules stay: names unique, content required, Save only when changed, two-step Delete, rich content never altered by sync.

## Approaches

Scope (picked by Sven: A):

- **A. Full reuse of the extension's rich editor (chosen):** edit, create, paste, conversions, full toolbar, formatted view. Most Android testing. Sven: "if the toolbar is a problem we'll tackle it" (fallback: hide the toolbar, keep typing and paste).
- B. Edit existing rich snippets only: rejected, no create and no paste (Sven pastes page content into Rich).
- C. Edit rich as plain text: rejected, destroys formatting.

Where the HTML sink lives:

- **(i) Reuse `extension/lib/rich-editor.js` through `pwa/lib` (chosen).** It is shared code that already sanitizes every read and write (`sanitizeRich`). `pwa/lib` is outside the `pwa/` guard, so no exception is needed for the guard itself; a new guard test restricts who may import it.
- (ii) An exception entry in the guard for a new `pwa/js` file: rejected, it would put an `innerHTML` use inside the guarded area for no gain.

## Design

1. **Build:** add `rich-editor.js` and `html-capture.js` to `SHARED` in `scripts/build-pwa.js` (their other imports are already there). The closure test covers it.
2. **Editor model (`editor-state.js`):** `TYPES` becomes `["text", "html", "md", "rich"]`; `canEdit` is true for rich. `convertContent` and `switchNotice` already handle rich (notices `noticeToRich`, `noticeToRichLossy`, `noticeFromRich`, `noticeRichToHtml`; English text copied from `extension/_locales/en/messages.json`). Empty rich content: the surface reports `""` when it holds no text, which fails the content rule.
3. **No false changes:** the form keeps the stored content string until the rich surface is touched (it fires `input`, or content is converted into it). An untouched rich snippet is not dirty, Save stays disabled, and a rename or tag change saves the stored bytes unchanged. Only a content edit writes the surface's sanitized `getHtml()` back.
4. **Editor screen (`editor.js`):** for type rich the textarea is hidden and the rich surface is shown; switching type moves the content between textarea and surface (`getHtml` / `setHtml`). The surface's `onInput` feeds `editor.setContent(getHtml())`. Toolbar host gets a `pointerdown` handler that prevents default on buttons (wrapper, shared module untouched). The 22 `rt*` strings are copied from the extension locale into `strings.js`, passed to the editor through a literal-`t()` table so the string guard sees them (same pattern as the md/html toolbar keys).
5. **Formatted view (`js/rich-view.js`):** `renderRich(container, html, doc)` builds DOM nodes from `parseRich(html)` with `createElement` and `textContent` only (tags come from the sanitizer's allowlist; links get `rel="noopener noreferrer"` and open in a new tab; tables use the sanitizer's styles). Used by the detail view for rich snippets; plain `detailText` remains for other types and for Copy as text.
6. **Guards:** existing guard unchanged. New test: `rich-editor.js` is imported by exactly one file under `pwa/js` (`editor.js`); `rich-view.js` and everything else stay free of the sink words.
7. **Removed:** the Edit-disabled note and `richNoEdit` string; `canEdit` false for rich in tests becomes true.

## Testing

- Unit (Node): editor-state with rich (switch text to rich and back with notices, lossy notice, empty rich content rejected, untouched rich not dirty given a normalizing read-back), `renderRich` against a minimal fake `document` (every allowlisted tag, no script or attribute passthrough, link attributes), build closure, import guard.
- Not unit-testable in Node (no DOM): the contenteditable surface itself. Covered by local desktop smoke and the phone acceptance.
- Review focus for the final review: (1) rich opened and closed or saved unchanged is byte-identical in Dropbox; (2) pasted page HTML is sanitized before it reaches the store; (3) switching rich to text and back keeps the content the user expects; (4) the sink guard still holds for the rest of `pwa/`.

## Phone acceptance (Sven)

Paste a formatted page selection into a new Rich snippet (long-press Paste); edit a number inside an existing rich snippet and see it in the extension after sync; Bold, list and link from the toolbar with the keyboard open; text to rich and rich to text with notices; open a rich snippet and cancel or save unchanged (stays identical); toolbar and keyboard fit on the phone screen.

## Left to the builder

- Toolbar layout on a narrow screen (wrap or scroll sideways) and the `rt-*` CSS (copy from the extension's styles, enlarge targets to 44 px).
- Exact fake-`document` shape for the `renderRich` tests.
- Whether the rich surface scrolls inside the pane or the page scrolls.

## Open risks

- Android contenteditable quirks (IME composition, selection handles) may need fixes found only on the device; the toolbar fallback above limits the damage.
- A snippet whose content is edited is written as `getHtml()` (sanitized); the builder adds an idempotence test (`sanitizeRich(sanitizeRich(x)) === sanitizeRich(x)`) over fixtures to show extension-written files are fixed points.
- Rich to text conversion puts a blank line between paragraphs (the extension's existing rule); text to rich and back is therefore not an exact round trip.

## Follow-up (not in milestone 3): text to rich line breaks

Text to rich currently makes one `<p>` per line, and rich to text puts a blank line between paragraphs, so text, rich, text turns `a⏎b` into `a⏎⏎b`. Kept as is for now (matches the extension; pinned by `test/type-convert.test.js` and `test/plain.test.js`).

Sven's preferred rule: a single line break becomes `<br>` inside one paragraph; consecutive line breaks (a blank line) start a new `<p>`. Then `a⏎b` round-trips as `a⏎b` and `a⏎⏎b` as `a⏎⏎b`. The change lives in `convertContent` (`extension/lib/type-convert.js`) and, as shared code, applies to both the extension and the PWA. It changes extension source, so it needs an extension release (1.6.2) and updated tests, plus a PWA deploy. Check `toPlain` renders `<br>` as a single newline (it does) and that Copy and preview text stay unchanged.

## Parked: per-keystroke sanitize on large rich snippets

Every input in the rich editor re-sanitizes the whole snippet (the extension does the same) so that Save and Cancel follow the real content, including when an edit is reverted. Measured on desktop: ~3 ms at 1 KB, 7 ms at 14 KB, 126 ms at 139 KB, 10.7 s at 693 KB (worse than linear); a phone is slower. Not a problem for note-sized snippets, so parked. If a real snippet ever lags: debounce the read, or use a "touched" flag and read the HTML only at Save. The flag would stop Save and Cancel from switching back when an edit is reverted, which Sven likes, so prefer debouncing.
