# Attachments spike results

Page: local-only `spike/attachments.html` (untracked), Dropbox app key from the throwaway test app, code-paste PKCE sign-in. Date: 2026-12-18. Run by Sven; log relayed.

| # | Question | Result |
|---|----------|--------|
| 1 | Scopes | Token has `account_info.read`, `files.content.read`, `files.content.write`, `files.metadata.read`: enough for upload, temp link and space check. |
| 2 | `users/get_space_usage` | Works from the browser: `allocation.allocated` 9,932,111,872 B, `used` 6,610,062,959 B (individual account). D7 confirmed. |
| 3 | Temp link per type (pdf, png, txt, html, zip) | HEAD (CORS allowed) returns `Content-Disposition: attachment; filename="..."` for every type; `Content-Type` on HEAD was `application/json` (not informative). Result: always a download, never inline. D1 changed accordingly; Sven accepts download. |
| 4 | Missing file | `get_temporary_link` gives 409 `path/not_found`: same body shape `remove()` already handles. D15 confirmed. |
| 5 | Chunked upload, 20 MB, 8 MB chunks | start, 1 append, finish: server size 20,971,520 = expected, 5.1 s (about 4 MB/s). D6 confirmed. |
| 6 | Wrong offset on `append_v2` | 409 `incorrect_offset` with `correct_offset` (1024 in the test). Resync after a failed chunk is possible. |
| 7 | Not run | Autorename on duplicate name; upload of a real/own file; root listing after upload (no impact: `dropbox.js list()` already skips non-`file` entries). Android file picker still open (to be done with the PWA). |

Cleanup: Sven deletes `/spike-attachments` in the app folder via the page.
