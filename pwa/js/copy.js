// What a tap on Copy / Copy as text puts on the clipboard. Android pastes one clipboard entry and the target app
// picks the format, so the choice is made here, at copy time.
import { flavours } from "../lib/flavours.js";
import { copyHtml, copyRaw } from "../lib/clipboard.js";
import { normalizeType } from "../lib/snippet-type.js";

// Copy and Copy as text only differ for these types; for plain text snippets the second button is not offered.
export const hasFormatting = (type) => ["html", "rich", "md"].includes(normalizeType(type));

// mode "copy": text/html + text/plain (plain text only when the type has no HTML flavour); mode "text": text/plain only.
// Returns "html" | "plain" | "failed". deps = { clipboard, Item } for tests.
export async function copySnippet(snippet, mode, deps = {}) {
  const f = flavours(snippet.type, snippet.content);
  if (mode === "copy" && f.html != null) return copyHtml(f.html, { plain: f.plain, ...deps });
  return (await copyRaw(f.plain, deps)) ? "plain" : "failed";
}
