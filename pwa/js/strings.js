// All UI text in one place, so locales can be added later. Keys are checked against app.js and index.html by test/pwa-guards.test.js.
export const STRINGS = {
  appName: "Snippets",
  signInTitle: "Sign in to see your snippets",
  signInBody: "This connects to the ChromeSnippets folder in your Dropbox. Snippets are read from there and kept on this device.",
  signInButton: "Sign in with Dropbox",
  signingIn: "Signing in…",
  signInFailed: "Sign-in failed. Please try again.",
  signInDenied: "Dropbox access was not granted.",
  refresh: "Refresh",
  refreshing: "Refreshing…",
  search: "Search snippets",
  allTags: "All tags",
  empty: "No snippets yet. Add snippets in the Chrome extension, then refresh.",
  noMatch: "No matches.",
  selectPrompt: "Select a snippet to view it.",
  more: "Showing the first {n}. Refine the search to see more.",
  copy: "Copy",
  copyAsText: "Copy as text",
  copied: "Copied",
  copiedPlain: "Copied as plain text",
  copyFailed: "Copy failed",
  typeText: "Plain text",
  typeRich: "Rich text",
  typeHtml: "HTML",
  typeMd: "Markdown",
  details: "Details",
  back: "Back",
  menu: "Menu",
  signedInAs: "Signed in as",
  signOut: "Sign out",
  confirmSignOut: "Sign out and remove the saved snippets from this device?",
  offline: "Dropbox could not be reached. Showing saved snippets.",
  reauth: "Dropbox access has ended. Sign in again to refresh.",
  updateAvailable: "A new version is available.",
  update: "Update",
};

export const t = (key, vars = {}) => {
  const s = STRINGS[key];
  if (s === undefined) throw new Error(`Unknown string: ${key}`);
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
};
