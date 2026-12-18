// Formatted, read-only view of a rich snippet. Built from the sanitizer's parse tree with createElement and text nodes only:
// no HTML string ever reaches the page. Only the attributes the sanitizer allows are set.
import { parseRich } from "../lib/sanitize.js";

const TABLE_STYLE = "border-collapse:collapse";
const CELL_STYLE = "border:1px solid #999;padding:4px 8px"; // the sanitizer's own fixed styles

function build(node, doc) {
  if (node.text !== undefined) return doc.createTextNode(node.text);
  const e = doc.createElement(node.tag);
  const attrs = node.attrs ?? {};
  if (node.tag === "a") {
    e.setAttribute("href", attrs.href);
    e.setAttribute("rel", "noopener noreferrer");
    e.setAttribute("target", "_blank");
  } else if (node.tag === "span") {
    e.setAttribute("style", `font-size:${attrs.px}px`);
  } else if (node.tag === "table") {
    e.setAttribute("style", TABLE_STYLE);
  } else if (node.tag === "td" || node.tag === "th") {
    e.setAttribute("style", CELL_STYLE);
    for (const k of ["colspan", "rowspan"]) if (attrs[k]) e.setAttribute(k, attrs[k]);
  }
  e.append(...(node.children ?? []).map((c) => build(c, doc)));
  return e;
}

export function renderRich(container, html, doc = document) {
  container.replaceChildren(...parseRich(html).map((n) => build(n, doc)));
}
