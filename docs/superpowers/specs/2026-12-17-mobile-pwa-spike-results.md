# Mobile PWA spike results

Page: https://sniemetz.github.io/chrome-snippets/spike/ . Device: Sven's Android phone, Chrome. Date: 2026-12-17. Results relayed by Sven in words (the log lives on the phone).

| # | Question | Result |
|---|----------|--------|
| 1 | Code-paste sign-in (real app) | **Not usable on Android**: Dropbox's code page cannot be selected or copied (long-press and Desktop site both fail). Not tested further. |
| 2 | Redirect flow (throwaway app `g5pgtzhyv4yvdpf`), normal Chrome tab | **Works.** Redirect landed on the spike page, verifier present in localStorage, token exchange 200, refresh token received. Second run showed no approval prompt (Dropbox remembers the earlier grant; expected). |
| 2b | Redirect flow from the installed app (needed manifest + service worker on the spike; Chrome had to be refreshed a few times to offer Install) | **Works.** `display-mode: standalone`; after Dropbox the redirect landed in the installed app window (not a Chrome tab), verifier present, token exchange OK. Dropbox showed no approval page (grant remembered); our spike page then appeared in desktop-style view inside the app window, Chrome's "Desktop site" is not set for our origin (only for dropbox.com), so the cause is unknown; check again with the real PWA (it has a viewport meta). |
| 3 | CORS: list, download, upload, delete from the browser | **Works** (`delete ok`; run against the throwaway app folder, which is empty, so download was not exercised). |
| 4 | Clipboard HTML + plain | `copy HTML+plain` returned `html`. Gmail offers a choice on paste and pastes correctly (bold and link). Messages pastes plain text only (expected). **Copy plain only** works. |
| 5 | `persist()` | `false` in a normal Chrome tab; **`true` in the installed app** (before: false). Persistence granted once installed. |
| 6 | contenteditable editing | First run: Bold closed the keyboard (buttons took focus). **After the fix (keep focus on pointerdown/mousedown): Bold works, keyboard stays open, List gives a bullet, selection can be set and extended; focus stayed in the editor (all logs true).** Rich editor looks feasible on Android; keep milestone 3 in scope. |

Installed-app API test (button 3): `delete ok` again.

Live Dropbox app (2026-12-17, Sven): redirect URI added; the extension was unlinked and relinked by code-paste afterwards and **works**, so a registered redirect URI does not break the no-`redirect_uri` flow.

## Verdicts so far

- Installed PWA: redirect flow lands back in the app, storage persistence granted (`persist()` true), API works. Installability needs manifest + service worker (the shell must have them; the plan's Task 8 does).
- Sign-in: redirect flow only. Code-paste is dropped for the PWA (it also removes the "clunky" fallback).
- Redirect URI on the live Dropbox app: registered and the extension re-tested OK (see above). README's "Add NO redirect URI" line needs updating at release (for developers registering their own app).
- Browser-side Dropbox access (CORS) is fine.
- Copy design (Copy = HTML+plain, Copy as text = plain) is confirmed on Android.
- Download of real snippet files from the browser was not exercised (throwaway folder is empty); `read` is the same `fetch` path with a header, risk low, check again in milestone 1 against the real folder.
