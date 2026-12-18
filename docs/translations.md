# Translations

ChromeSnippets uses `chrome.i18n`. The UI follows the browser's UI language; any language not listed below shows English.
Source of truth: `extension/_locales/en/messages.json`. Design: `docs/superpowers/specs/2026-11-28-i18n-design.md`.

## Status

| Language | Folder | Status | Date |
|---|---|---|---|
| English | `en` | Source | - |
| German | `de` | Machine-drafted, pending review by the owner | 2026-11-28 |
| Japanese | `ja` | Machine-drafted, unreviewed | 2026-11-28 |
| Romanian | `ro` | Machine-drafted, unreviewed | 2026-11-28 |
| Spanish | `es` | Machine-drafted, unreviewed | 2026-11-28 |
| French | `fr` | Machine-drafted, unreviewed | 2026-11-28 |
| Portuguese (Brazil) | `pt_BR` | Machine-drafted, unreviewed | 2026-11-28 |
| Finnish | `fi` | Machine-drafted, unreviewed | 2026-11-28 |
| Italian | `it` | Machine-drafted, unreviewed | 2026-11-28 |
| Dutch | `nl` | Machine-drafted, unreviewed | 2026-11-28 |
| Hungarian | `hu` | Machine-drafted, unreviewed | 2026-11-28 |

1.7.0 (attachments): 35 `attachment*` keys added and `largeWarning` reworded (threshold now 10 kB), machine-drafted 2026-12-18. The Android web app has its own tables: English in `pwa/js/strings.js`, the 10 other languages in `pwa/js/locales/*.js` (all 171 strings machine-drafted 2026-12-18, unreviewed; not in `translations.csv`). The language follows `navigator.languages`, English fallback, `pt-*` maps to pt-BR; `test/pwa-locales.test.js` checks keys and `{placeholders}`. 1.6.1: `rtLinkPrompt`, `rtLinkInvalid` reworded for mailto (machine-drafted 2026-12-16), `titleAddType` added (machine-drafted 2026-12-16), `btnFullWidth`, `btnBackToList` added, machine-drafted 2026-12-15. 1.6 (Markdown): `typeMd`, `md*` (toolbar), `noticeMdToHtml`, `noticeToMd`, `btnCopyAsCode`, `btnPasteAsCode`, `paletteCodePill` added and `copyFlavourTip` reworded, machine-drafted 2026-12-09; `btnCopyRaw`, `btnCopyHtml`, `btnCopyAsText`, `btnPasteRaw`, `btnPasteAsText`, `copyRichTip`, `paletteRawPill`, `paletteTextPill` removed. HTML toolbar: `htmlUnderline`, `htmlLineBreak`, `htmlParagraph` added, machine-drafted 2026-12-10 (other labels reuse the `md*` keys). 1.5: `rtRule`, `btnMaximize`, `btnRestoreSize` added and `typeText` changed to "Plain text", machine-drafted 2026-12-07. 1.4.1: `rtSizeLarger`, `rtIndent`, `rtOutdent` added, machine-drafted 2026-12-05. 1.4 (Rich type): 31 keys (`rt*`, `typeRich`, `btnCopyAsText`, `btnPasteAsText`, `copyRichTip`, `notice*Rich*`, `noticeFromRich`, `paletteTextPill`) were machine-drafted for all languages on 2026-12-04, unreviewed; es/hu/it were not run through the shortening review.

Machine-drafted means written by an AI model without a native speaker's review. Mistakes are likely in tone and word choice.

## Term for "snippet" (glossary)

`de` Snippet, `ja` スニペット, `ro` fragment, `es` fragmento, `fr` extrait, `pt_BR` trecho, `fi` pätkä, `it` frammento, `nl` snippet, `hu` részlet.
The product name "Snippets" inside menu texts stays untranslated where it names the extension.

## Fixing or reporting a string

- Edit the message in `extension/_locales/<lang>/messages.json` (keep placeholders such as `$COUNT$` exactly as in English), or
- export all strings with `node scripts/l10n-export.js`, edit `docs/l10n/translations.csv`, and apply it with `node scripts/l10n-import.js <file.csv>`, or
- open an issue on the repository with the language, the key and the better text.

`npm test` checks that every language has the same keys and placeholders as English.
