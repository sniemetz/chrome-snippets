# Mobile PWA spike results

Page: https://sniemetz.github.io/chrome-snippets/spike/ . Device: Sven's Android phone, Chrome. Date: 2026-12-17. Results relayed by Sven in words (the log lives on the phone).

| # | Question | Result |
|---|----------|--------|
| 1 | Code-paste sign-in (real app) | **Not usable on Android**: Dropbox's code page cannot be selected or copied (long-press and Desktop site both fail). Not tested further. |
| 2 | Redirect flow (throwaway app `g5pgtzhyv4yvdpf`), normal Chrome tab | **Works.** Redirect landed on the spike page, verifier present in localStorage, token exchange 200, refresh token received. Second run showed no approval prompt (Dropbox remembers the earlier grant; expected). |
| 2b | Redirect flow from the installed (home-screen) app | **Not yet tested.** This decides whether the redirect lands in the app or a Chrome tab. |
| 3 | CORS: list, download, upload, delete from the browser | **Works** (`delete ok`; run against the throwaway app folder, which is empty, so download was not exercised). |
| 4 | Clipboard HTML + plain | `copy HTML+plain` returned `html`. Gmail offers a choice on paste and pastes correctly (bold and link). Messages pastes plain text only (expected). **Copy plain only** works. |
| 5 | `persist()` | `false` in a normal Chrome tab (before and after). Chrome grants it more readily to installed apps; **recheck installed**. |
| 6 | contenteditable editing | **Not reported yet.** |

## Verdicts so far

- Sign-in: redirect flow only. Code-paste is dropped for the PWA (it also removes the "clunky" fallback).
- Registering the redirect URI on the live Dropbox app is now required for the PWA. Needs Sven's approval and a re-test of the extension's sign-in afterwards (README says "no redirect URI"; Dropbox documents `redirect_uri` as optional for the code flow, unverified on the live app).
- Browser-side Dropbox access (CORS) is fine.
- Copy design (Copy = HTML+plain, Copy as text = plain) is confirmed on Android.
- Download of real snippet files from the browser was not exercised (throwaway folder is empty); `read` is the same `fetch` path with a header, risk low, check again in milestone 1 against the real folder.
