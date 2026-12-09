# HTML code toolbar Implementation Plan

> Executed natively (inline). Spec: addendum in `docs/superpowers/specs/2026-12-09-markdown-1-6-design.md`.

**Goal:** a syntax toolbar for the HTML code type, reusing the Markdown toolbar shell.
**Architecture:** shared shell `lib/syntax-toolbar.js` (extracted from `md-toolbar.js`, which stays as a thin wrapper); pure edits in `lib/html-edit.js`; `lib/html-toolbar.js` supplies the HTML button spec; popup shows the bar for `html`.

## Global Constraints
- HTML code stays unsanitized and never rendered. Tags: strong, em, u, del, h1-h3, ul/ol/li, blockquote, code, pre, a, img, hr, table, br, p.
- All locales get new keys: `htmlUnderline`, `htmlLineBreak`, `htmlParagraph` (other labels reuse the `md*` keys). Static `t("key")` calls.
- No Claude attribution; add files by name.

## Tasks (one commit each)
1. `html-edit.js` wrap / swap / insert actions + link / image (tests: `test/html-edit.test.js`).
2. `html-edit.js` lists: wrap, swap, unwrap, `htmlListEnter`, `htmlListTab` with tag-balance checks.
3. Extract `syntax-toolbar.js` from `md-toolbar.js` (spec object: buttons, apply, link, image, enter, tab, shiftEnter); `md-toolbar.test.js` passes unchanged.
4. `html-toolbar.js` + popup wiring (`#htmlHost`, type `html`, read-only, keys) + locale keys + docs.

## Review Focus
- Tag balance after every edit; nested Tab / Shift+Tab round trip returns the original text.
- Toolbar hidden for other types and in view mode; link row closes on type switch.
- Existing HTML paste capture (`Ctrl+V` of formatted text) still works with the toolbar present.
