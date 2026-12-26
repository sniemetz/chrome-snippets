# ChromeSnippets

Chrome extension (Manifest V3). Save, search, and paste text snippets. Sync across devices via dropbox connection.

- [On Chrome Web Store](https://chromewebstore.google.com/detail/chromesnippets/djnmbdagifoojbpaojnlchcfbdbclakn)
- [Latest release (1.7.2)](https://github.com/sniemetz/chrome-snippets/releases/latest): zip with the extension, for loading unpacked
- License: MIT (`LICENSE`)
- Privacy policy: [`docs/privacy-policy.md`](docs/privacy-policy.md) (no tracking; data stays on your device unless you turn on sync)

## Install from here (load unpacked)

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Click "Load unpacked" and select the `extension/` folder.

## Use

- Toolbar icon: popup with the list and the editor (same 600 x 445 layout as the window's default size). Each row has a **Copy** button: it copies the content, shows "Copied!" and closes the popup. Click the rest of the row to edit. The popup has no Data or Tags buttons: **Open manager** opens the full window (centered on your browser window). A toolbar popup closes when it loses focus, so unsaved edits there are lost.
- Manager window (right-click > **Open Snippets**, or "Open manager"): same list with a **Copy** button per row (copies and shows "Copied!"). **Copy content** copies the text in the editor. **Save** is enabled only after a change.
- **Data** menu (bottom left): Export, Import (adds, skips existing names), Restore (replaces all). **Tags**: rename or delete a tag across all snippets.
- Right-click in an editable field: **Paste snippet** (opens the modal).
- Right-click in an editable field inside an iframe from another site (for example Workfront inside a wrapper page): Paste snippet opens the modal on the top page and copies the snippet; press Ctrl+V. For direct insertion right-click inside that iframe and use **Allow Snippets on this site** once (the item appears only inside iframes) (Chrome asks for permission for that site only). Remove it at `chrome://extensions` > ChromeSnippets > Details > Site access.
- Right-click on selected text: **Add as snippet**.
- A `!` on the toolbar icon for 3 seconds means the action failed on this page.
- **Auto-save of new snippets:** a new entry with a name and content is saved when the toolbar popup loses focus, or when the manager window closes. A taken name becomes `Name (2)` (or the next free number) and "Saved automatically" shows. Entries without a name or content are dropped. Edits to existing snippets are never auto-saved.
- **Name check:** the name of a new snippet is checked while you type ("A snippet with this name exists").
- **Delete** asks in place: **New** becomes **Cancel** and **Delete** becomes **Really?**. It reverts on Esc, on clicking elsewhere, or when you edit.
- **Tag suggestions:** matching existing tags appear while you type in the tag field. Tab or Down moves into the list, Up/Down move through it, Enter adds the tag, Esc closes the list.

## Sync between devices

Sync uses **Dropbox** (sign-in, nothing to install). Turn it on in manager > **Sync**.

- Sign-in (nothing to configure): manager > **Sync** > **Sign in to Dropbox...**, a small Dropbox window opens next to the manager: allow access, copy the code it shows, paste it into the field in the Sync panel, click **Connect**. No redirect URI; PKCE with an embedded public app key. If the manager closes meanwhile, reopen manager > Sync: the paste field comes back (the pending sign-in is kept for 15 min, then start again). In the toolbar popup, the paused "Sign in" button opens the manager directly on Sync for the paste step. A network error keeps the field: press **Connect** again.
- Scopes: `files.content.read`, `files.content.write`, `files.metadata.read`, `account_info.read`.
- Storage: Dropbox app folder only (`Apps/ChromeSnippets/`), one `/<uuid>.json` per snippet (plain text, not encrypted).
- Tokens: `chrome.storage.local` key `dropboxAuth`. Sync keeps running after Chrome restarts, no prompt.
- Schedule, merge, conflict and guard rules: see below.
- Access revoked or token invalid: banner "Sign in to Dropbox again" with a **Sign in** button.
- **Unlink** revokes the token at Dropbox and clears it locally. Your snippets and the Dropbox files stay. Linking again is a fresh first link: snippets deleted on either side since the last sync come back.
- Limits:
  - A wrong or expired code needs a new **Sign in to Dropbox...** (each code works once, with the verifier of the latest attempt).
  - Switching Dropbox account by signing in again is not supported: **Unlink** first.

## Android web app

Chrome on Android has no extensions, so there is a small web app (PWA) that syncs with the same Dropbox folder:

`https://sniemetz.github.io/chrome-snippets/`

- Open the link in Chrome on Android, then menu > **Install app** (it opens like an app, works offline).
- **Sign in with Dropbox** (same account as the extension's sync). Your snippets are copied to this device; **Refresh** syncs both ways. The status line under the title shows the last sync, offline, or "sign in again".
- Type to search (name, tags, content). **Tap a snippet to open its details**, with **Copy** (formatted where the snippet has formatting) and **Copy as text** (plain text only). Tap the accent-coloured `⧉` button at the right of a row to copy it directly.
- **+ New** adds a snippet (Plain text, HTML or Markdown). Open a snippet (tap its row) and tap **Edit** to change or delete it (**Delete** asks twice). Switching type converts the content and may show a notice. Tags: type and press Enter; menu > **Manage tags** renames (merging tags that differ only by case) or deletes a tag everywhere.
- Saves sync to Dropbox right away when online; offline edits wait for the next open or **Refresh**. If both sides changed a snippet, the newer edit wins. A sync that would change many snippets at once asks first (**Dropbox version** or **This device**).
- **Rich text** snippets can be created, edited and shown formatted on the phone: pick the type Rich text, type, use the toolbar (bold, italic, underline, headings, size, lists, indent, link, rule, clear formatting), or paste formatted text from a web page (long-press Paste; only the supported formatting is kept, no images). Switching a snippet to or from Rich text converts the content and shows a notice. Opening a rich snippet and saving only a new name or tags leaves its content untouched.
- The phone now writes to your Dropbox folder: keep a backup copy of the `ChromeSnippets` folder (for example a Dropbox folder copy) before first use.
- Menu > **Sign out** removes the saved snippets and the token from that device.
- Snippets and the token are stored unencrypted in the browser on the device (see the privacy policy).

### Developer setup (own Dropbox app only)

Not needed for normal use: the extension ships with a public app key. To use your own app:

1. At dropbox.com/developers/apps: **Create app** > Scoped access > **App folder**. Enable the 4 scopes above and click **Submit** BEFORE the first sign-in (changing scopes later invalidates tokens). Keep **Allow public clients (PKCE)** enabled. The extension sends no redirect URI, so it needs none (the shared app also has the Android web app's page URL registered, see below; for your own copy of the web app, register its URL and change `APP_KEY` and the host in `pwa/app.js`).
2. Put the **App key** into `DROPBOX_APP_KEY` in `extension/lib/dropbox-config.js` (public client id, no secret) and reload the extension.

### How sync behaves

- Sync runs in the background: 2 seconds after a change, every 15 min (choose 15 min, 30 min, 1 h, 2 h, 6 h or 12 h), when the computer wakes or unlocks, at browser start, and on **Sync now**.
- Deleting a snippet on one device deletes it on the others. If you edit a snippet on one device and delete it on another, the edit wins.
- Safety guard: if many snippets would be deleted or overwritten at once (more than 5 and 20%, or Dropbox is suddenly empty), sync stops and asks: **Dropbox wins**, **This device wins** or **Cancel**. The choice applies only to the conflicting snippets; everything else is merged. Restoring a smaller library triggers this; **This device wins** mirrors the restore into Dropbox. Export files contain snippet ids, so restoring your own export keeps the same snippets (older export files still restore, with new ids).
- First link merges: nothing is deleted. Two snippets with the same name and the same content become one. Same name, different content: both stay, one is renamed `Name (2)` (the same one on every device).
- The same snippet edited on two devices: the newest edit wins.
- A `!` on the toolbar icon means sync needs you: **Sign in** (access lost) or a conflict decision.

## Languages

The interface follows the browser's language: English, German, Japanese, Romanian, Spanish, French, Brazilian Portuguese, Finnish, Italian, Dutch and Hungarian. Other languages show English. The  translations are machine-drafted and may contain mistakes. See `docs/translations.md` for the status of each language and how to fix a string (edit `extension/_locales/<lang>/messages.json`, or use `node scripts/l10n-export.js` and `node scripts/l10n-import.js <file.csv>` to edit all languages in a spreadsheet).

All translations in one editable file: [docs/l10n/translations.csv](docs/l10n/translations.csv). Send your updates via pull request or ticket.

## Keyboard shortcuts

No default keys. Bind them at `chrome://extensions/shortcuts`:

- "Open Snippets" (toolbar action)
- "Open paste modal" (inserts into the focused field)

## Notes
- 1.7.2: the toolbar popup search box has its clear (✕) button at the far right of the field.

- 1.7.1: the toolbar popup opens with the caret in the search box; the manager does too, unless it opens on something specific (a snippet's attachments, the Sync panel, selected text to add).
- 1.7.0: **attachments**. Attach files to a snippet (button in the form that opens a side pane; popup, manager and Android web app). Files are uploaded to your Dropbox (`attachments/` in the app folder) and opened from a temporary link in a new tab; Dropbox sign-in is required. Deleting a snippet asks whether to delete its files too. **Update all your devices to 1.7.0:** older versions drop the attachment list from a snippet on their next save. The large-snippet warning now starts at 10 kB.
- 1.6.1: the button over the text area now also works in view mode (popup and manager): it shows the snippet full width without editing and goes back to the list (the button turns light blue while on; **Esc** also goes back). While editing in the manager it still maximizes the window. **Esc** no longer closes the toolbar popup when it cancels an edit. **Cancel** now asks before discarding unsaved changes, like Esc; a new snippet with no name and no content (tags ignored) leaves at once. Toasts have a light green / red background. The Dropbox sign-in window closes as soon as the link is saved. Sync now identifies the linked Dropbox account by its account id, not by name or email (a link made earlier adopts the id once at the next sign-in). While a Dropbox sign-in is needed, the Sync panel hides the stale status and results and greys out **Sync now** and **Check every** (and **Unlink** while the code field is open; Cancel brings it back).
- 1.6.0: new type **Markdown**. You write Markdown source (a toolbar inserts the syntax: bold, italic, strikethrough, headings, lists, task list, quote, code, link, image, rule, table); nothing is rendered in the app. **Copy** puts the rendered HTML on the clipboard (with the Markdown as plain text beside it), **Copy as code** copies the Markdown source only. Syntax is CommonMark + GitHub tables, strikethrough and task lists; raw HTML inside the Markdown is passed through. Markdown and HTML code are **not sanitized** (what you store is what you paste; a remote image loads where it is pasted). Rich text and HTML code now also use **Copy** + **Copy as code** (the buttons "Copy as text" and "Copy raw" and the "text" / "raw" pills are gone; in the modal the pill is **code**). Switching a Markdown snippet to HTML code or Rich text renders it once (Rich drops what it cannot hold, with a notice); Cancel restores it. Builds before 1.6 show a Markdown snippet as plain text. In a Markdown snippet **Enter** continues a list item (an empty item ends the list; numbers count up; task items start unchecked), **Tab** / **Shift+Tab** nest and unnest it (a nested numbered item restarts at 1, as Markdown requires). The right-click items "Open Snippets" and "Add as snippet" no longer appear inside the popup and manager; they still show on web pages and `chrome://` pages. HTML code snippets get the same toolbar while editing, inserting semantic tags (`strong`, `em`, `u`, `del`, headings, lists, `blockquote`, `code`, `pre`, `a`, `img`, `hr`, `table`) plus **Line break** (`<br>`) and **Paragraph** (`<p>`); Enter continues a list item, Tab / Shift+Tab nest it (lists the toolbar writes: one item per line), Shift+Enter inserts `<br>`. The renderer is bundled once (`npm run build:markdown`, development only; the extension needs no build to run).
- 1.5.0: the type is a dropdown (**Plain text / HTML code / Rich text**). While editing, the editor takes the whole popup or window; Save or Cancel brings the list back. In the manager window a button at the bottom right of the editing area enlarges the window (up to 1024 x 800) and puts it back. Rich text keeps tables (pasted; thin borders) and horizontal rules (new button); one **Link** button inserts, edits and removes links.
- 1.4.1: Rich text lists can be nested (Tab / Shift+Tab in a list item, or the Indent / Outdent buttons); "Copy as text" indents nested items. Font sizes are now Small 12 / Normal 14 / Large 16 / Larger 20 / Huge 28 px. Smaller list indent; the "Type" label before the type choices is gone.
- 1.4.0: search matches name, tags and (for queries of 2+ characters) content; a spinner in the search box shows while a search takes noticeable time. New type **Rich text**: edit formatted text visually (bold, italic, underline, headings, lists (nest with Tab / Shift+Tab), links, 5 font sizes). **Copy** pastes it formatted into rich apps (press Ctrl+V; Ctrl+Shift+V pastes plain text), **Copy as text** copies readable plain text. In the paste modal, Enter copies it (then Ctrl+V), Shift+Enter or the **text** pill inserts the plain text. Only the supported formatting is kept (no images). Builds before 1.4 show a Rich snippet as text. Switching the type converts the content; Cancel restores the original.
- 1.3.0: snippets have a **type**, Text or HTML (radio in the editor). HTML snippets are stored as code (never rendered); **Copy HTML** puts formatted HTML plus the code on the clipboard (rich editors paste it formatted, Ctrl+Shift+V pastes the code), **Copy raw** copies the code only. In an HTML snippet, Ctrl+V of formatted text stores its HTML. The paste modal: Enter or click on an HTML snippet copies it as HTML (then press Ctrl+V), Shift+Enter or the **raw** pill inserts the code, and **show raw content** opens a pane with the full text. Older versions ignore the type and reset it when they re-save a snippet (the content stays).
- 1.2.0: the manager window can be resized (the panels grow with it) and its list shows each snippet's tags instead of a content preview. Hover a row to see the full name and tags.
- Minimum Chrome: 102 (Manifest V3, `chrome.storage.session`).
- Large libraries: the list and the modal only load names, tags and a 60-char preview (the modal shows the preview, the manager list shows tags). Full content is read to edit, paste or search a snippet. Export reads everything.
- Snippet size: no hard limit. Saving a snippet above 10 kB asks "Save anyway?" (large snippets slow search, sync and pasting). Import accepts any size.
- Incognito: off until you enable it for this extension on `chrome://extensions`.
- The modal cannot open on restricted pages (`chrome://`, Chrome Web Store): **Paste snippet** opens the manager window instead, where you can copy a snippet. Extension context menus do not appear in the Chrome location bar or in DevTools panels; use the toolbar popup there (click a snippet, then Ctrl+V).
- After you change files in `extension/background/` or `extension/lib/`, reload the extension on `chrome://extensions`.

## Tests

`npm test` runs `node --test` on `extension/lib/` logic and the manifest. UI is checked by hand.
