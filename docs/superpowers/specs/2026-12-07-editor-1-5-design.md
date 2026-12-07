# Editor rework (1.5) (design)

Date: 2026-12-07. Branch: `editor-1-5`. Baseline: 1.4.1 released. Status: approved 2026-12-07. Markdown moves to 1.6.

## Intent
- Give the editor room, and make the type choice and the Rich text toolbar simpler.

## Scope

### 1. Type dropdown
- A `<select>` replaces the type radios: **Plain text / HTML code / Rich text** (1.6 adds **Markdown**).
- `typeText` changes from "Text" to "Plain text" in all locales. Stored values (`text`, `html`, `rich`) do not change.
- Same behaviour as the radios: not usable in view mode; switching converts the content and shows the notice; accessible name = `labelType`.

### 2. One link button
- Cursor or selection inside a link: the address row opens prefilled, with **Apply** and **Remove**.
- Otherwise: the row opens empty, with **Apply** (collapsed cursor inserts the address as the link text).
- Esc closes the row. The separate Unlink button goes away; its string labels **Remove**.

### 3. Rule and tables
- New toolbar button: horizontal rule. No table button (tables arrive by paste).
- Allowlist adds `hr`, `table`, `thead`, `tbody`, `tfoot`, `tr`, `th`, `td`.
  - Cells hold inline content only; blocks, lists and nested tables inside a cell are flattened to lines. **[call]**
  - `colspan` / `rowspan` kept when an integer from 2 to 100; every other attribute is dropped. **[call]**
  - `caption` and `colgroup` are unwrapped or dropped. **[call]**
- Plain text: one line per row, `cell | cell`; rule = `---`.
- Applies wherever the sanitizer runs (editor, paste, clipboard, palette, HTML code to Rich text).
- A 1.4 build strips tables and rules when it shows or copies such a snippet; the stored content stays intact unless it is re-saved there.

### 4. Full-width editing
- While editing (Edit or New), popup and manager: the list, header (icon, search, tag filter, Close) and footer buttons are hidden; the editor uses all the space.
- Save or Cancel brings everything back. Esc keeps the unsaved-changes prompt.
- View mode (a selected snippet, not editing) is unchanged.
- Status messages and the Save-row prompts stay visible.

### 5. Maximize (manager window only)
- Button in the bottom-right corner of the editing area, shown while editing. Hidden in the toolbar popup.
- Click: remember the window bounds, then resize to at most 1024 x 800 (limited by the screen), centred. A dimension already larger is not shrunk. **[call]**
- Click again, Save or Cancel: restore the remembered bounds.
- Uses `chrome.windows` on our own window: no new permission. The size calculation is a pure, tested function.

## Non-goals
- Table editing (insert, add or remove rows and columns). Parked.
- Markdown (1.6). Images in Rich text.

## Approaches
| Topic | Chosen | Rejected |
|---|---|---|
| Table authoring | Paste only | Insert-only button (frustrating without row/column editing); full table editing (too much work now) |
| Maximize | Resize the manager window | In-page overlay (cannot exceed the window); popup button that opens the manager (hand-over of unsaved text) |

## Testing
- Unit: sanitizer (tables, rule, hostile attributes, idempotence), plain text, maximize size function.
- Manual (browser): dropdown, link row, rule button, pasting a table from Word and a web page, full-width in popup and manager, maximize and restore.

## Recorded for 1.6 (Markdown)
- Converter: micromark, bundled. No editor library: textarea plus a small syntax toolbar.
- Output goes through an extended allowlist: rich set plus code, code block, quote, strikethrough, and images (`http`/`https`, only `src` and `alt`, no `data:`).
- Accepted risk: a remote image loads where it is pasted. An imported or synced snippet can carry one the user has not seen in the source.

## Open items
- O1: **DECIDED (b), 2026-12-07:** the sanitizer writes one fixed style on `table` (`border-collapse:collapse`) and on `th` / `td` (`border:1px solid #999;padding:4px 8px`). Incoming styles are still dropped.
- O2: **DECIDED, 2026-12-07:** full-width editing hides the whole header and footer, including the "Add snippet" text.

## Parked ideas
- **Maximize from the toolbar popup** (parked 2026-12-07). The popup cannot grow, so it would open the manager and hand over the edit through `chrome.storage.session` (as `pendingNew` does today).
  - Carried: name, content, tags, type, snippet id, unsaved state. Lost: undo history, cursor, selection, scroll.
  - Edge cases: suppress the popup's autosave of a new draft during the hand-over; a manager already holding unsaved edits needs the prompt; the popup keeps the text until the manager confirms receipt. Estimate: about half a day.
  - Cheaper variant: enable the button only without unsaved changes and open the manager on that snippet in edit mode.
