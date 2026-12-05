// Clipboard writes for extension pages (popup, manager). The palette repeats this logic inline (it cannot import).
const blob = (text, type) => new Blob([text], { type });

// HTML flavour: text/html = content, text/plain = opts.plain (default: the content, for html snippets).
// "plain" = HTML was not possible, plain text was copied.
export async function copyHtml(content, { plain = content, clipboard = globalThis.navigator?.clipboard, Item = globalThis.ClipboardItem } = {}) {
  try {
    if (!Item) throw new Error("no ClipboardItem");
    await clipboard.write([new Item({ "text/html": blob(content, "text/html"), "text/plain": blob(plain, "text/plain") })]);
    return "html";
  } catch {
    try {
      await clipboard.writeText(plain);
      return "plain";
    } catch {
      return "failed";
    }
  }
}

export async function copyRaw(content, { clipboard = globalThis.navigator?.clipboard } = {}) {
  try {
    await clipboard.writeText(content);
    return true;
  } catch {
    return false;
  }
}
