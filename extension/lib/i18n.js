// Localization helpers. Keys are always static string literals so tests can scan for them:
// t("key"), k("key") in lookup tables, data-i18n* attributes, __MSG_key__ in the manifest.

// Marks a message key in a lookup table (returns the key unchanged).
export const k = (key) => key;

// Builds t(key, subs?) from a getMessage function; an empty or missing message yields the key.
export function createT(getMessage) {
  return (key, subs) => getMessage(key, subs) || key;
}

// Bound to chrome.i18n; resolved lazily so this module imports under node.
export const t = (key, subs) => createT((...a) => globalThis.chrome?.i18n?.getMessage(...a))(key, subs);

// Fills elements marked with data-i18n (text), -placeholder, -title and -aria-label.
export function applyI18n(root, tr = t) {
  for (const el of root.querySelectorAll("[data-i18n]")) el.textContent = tr(el.getAttribute("data-i18n"));
  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = tr(el.getAttribute("data-i18n-placeholder"));
  for (const el of root.querySelectorAll("[data-i18n-title]")) el.title = tr(el.getAttribute("data-i18n-title"));
  for (const el of root.querySelectorAll("[data-i18n-aria-label]")) el.setAttribute("aria-label", tr(el.getAttribute("data-i18n-aria-label")));
}
