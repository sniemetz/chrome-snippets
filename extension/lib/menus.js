// Context menus, created through one function so install, update and browser start all build the same set.
// contextMenus: chrome.contextMenus (or a fake); t: translate function. removeAll first, so there are no duplicates.
export function createMenus(contextMenus, t) {
  return new Promise((resolve) => {
    contextMenus.removeAll(() => {
      // Not offered on chrome://, extension pages etc. (injection is impossible there; "Open Snippets" still shows).
      const web = ["http://*/*", "https://*/*", "file:///*"];
      contextMenus.create({ id: "paste", title: t("menuPaste"), contexts: ["editable"], documentUrlPatterns: web });
      // Only inside nested iframes: the top page is already covered by activeTab.
      contextMenus.create({ id: "allow", title: t("menuAllowSite"), contexts: ["frame"], documentUrlPatterns: web });
      contextMenus.create({ id: "add", title: t("menuAddSnippet"), contexts: ["selection"] });
      contextMenus.create({ id: "open", title: t("menuOpenSnippets"), contexts: ["all"] });
      resolve();
    });
  });
}

// Texts the injected palette needs (it cannot call t itself).
export const paletteStrings = (t) => ({
  searchPlaceholder: t("paletteSearch"), noMatches: t("paletteNoMatches"), noSnippets: t("paletteNoSnippets"),
  copiedPaste: t("paletteCopied"), copyFailed: t("copyFailed"), notFound: t("paletteNotFound"), unavailable: t("paletteUnavailable"),
  copiedHtml: t("paletteCopiedHtml"), copiedPlainOnly: t("paletteCopiedPlainOnly"), rawPill: t("paletteRawPill"), textPill: t("paletteTextPill"), pasteAsText: t("btnPasteAsText"), copyRich: t("btnCopyContent"),
  showRaw: t("paletteShowRaw"), hideRaw: t("paletteHideRaw"), pasteRaw: t("btnPasteRaw"), copyHtml: t("btnCopyHtml"), pasteSnippet: t("menuPaste"),
});
