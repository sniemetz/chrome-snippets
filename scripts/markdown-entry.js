// Bundle entry: micromark + GFM, with raw HTML and all link protocols allowed (Markdown snippets are not sanitized by design).
import { micromark } from "micromark";
import { gfm, gfmHtml } from "micromark-extension-gfm";

export function markdownToHtml(src) {
  return micromark(String(src ?? ""), {
    extensions: [gfm()],
    htmlExtensions: [gfmHtml()],
    allowDangerousHtml: true,
    allowDangerousProtocol: true,
  });
}
