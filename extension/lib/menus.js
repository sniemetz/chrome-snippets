// Context menus, created through one function so install, update and browser start all build the same set.
// contextMenus: chrome.contextMenus (or a fake); t: translate function. removeAll first, so there are no duplicates.
// Calls run one after another: the service worker builds the menus at start and again on onStartup, and two
// interleaved removeAll/create rounds would create each id twice ("Cannot create item with duplicate id").
let queue = Promise.resolve();
export function createMenus(contextMenus, t) {
  queue = queue.then(() => buildMenus(contextMenus, t));
  return queue;
}

function buildMenus(contextMenus, t) {
  return new Promise((resolve) => {
    contextMenus.removeAll(() => {
      // Paste and Allow are not offered on chrome://, extension pages etc. (injection is impossible there).
      const web = ["http://*/*", "https://*/*", "file:///*"];
      contextMenus.create({ id: "paste", title: t("menuPaste"), contexts: ["editable"], documentUrlPatterns: web });
      // Only inside nested iframes: the top page is already covered by activeTab.
      contextMenus.create({ id: "allow", title: t("menuAllowSite"), contexts: ["frame"], documentUrlPatterns: web });
      // Web pages and chrome:// pages, but not our own popup and manager (chrome-extension://). Chrome has no "all except" filter.
      const shown = [...web, "chrome://*/*"];
      contextMenus.create({ id: "add", title: t("menuAddSnippet"), contexts: ["selection"], documentUrlPatterns: shown });
      contextMenus.create({ id: "open", title: t("menuOpenSnippets"), contexts: ["all"], documentUrlPatterns: shown });
      resolve();
    });
  });
}

// Texts the injected palette needs (it cannot call t itself).
export const paletteStrings = (t) => ({
  searchPlaceholder: t("paletteSearch"), noMatches: t("paletteNoMatches"), noSnippets: t("paletteNoSnippets"),
  copiedPaste: t("paletteCopied"), copyFailed: t("copyFailed"), notFound: t("paletteNotFound"), unavailable: t("paletteUnavailable"),
  copiedHtml: t("paletteCopiedHtml"), copiedPlainOnly: t("paletteCopiedPlainOnly"), codePill: t("paletteCodePill"), pasteAsCode: t("btnPasteAsCode"), copyRich: t("btnCopyContent"),
  showRaw: t("paletteShowRaw"), hideRaw: t("paletteHideRaw"), pasteSnippet: t("menuPaste"),
});
