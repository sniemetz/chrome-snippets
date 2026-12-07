// Plain-text derivation for "rich" content (spec: blocks separated by a blank line, "- " and "1." markers, links "text (url)").
import { parseRich } from "./sanitize.js";
export { decodeEntities, escapeHtml } from "./entities.js";

// Source whitespace collapses to one space like rendered HTML; nbsp survives until the end of the block.
function inline(nodes) {
  return raw(nodes).replace(/\n +/g, "\n").replace(/\u00a0/g, " ");
}
function raw(nodes) {
  let s = "";
  for (const n of nodes) {
    if (n.text !== undefined) s += n.text.replace(/[ \t\r\n]+/g, " ");
    else if (n.tag === "br") s += "\n";
    else if (n.tag === "a") {
      const t = raw(n.children);
      s += t.trim() === n.attrs.href ? n.attrs.href : `${t} (${n.attrs.href})`;
    } else s += raw(n.children);
  }
  return s;
}

// Nested lists are indented 2 spaces per level.
function listLines(list, out, depth = 0) {
  const pad = "  ".repeat(depth);
  list.children.forEach((li, i) => {
    const marker = list.tag === "ol" ? `${i + 1}. ` : "- ";
    out.push(pad + marker + inline(li.children.filter((c) => c.tag !== "ul" && c.tag !== "ol")).trim());
    for (const c of li.children) if (c.tag === "ul" || c.tag === "ol") listLines(c, out, depth + 1);
  });
}

// One line per row, cells joined with " | ".
function tableLines(table, out) {
  for (const part of table.children) {
    for (const row of part.tag === "tr" ? [part] : part.children) {
      out.push(row.children.map((c) => inline(c.children).replace(/\n+/g, " ").trim()).join(" | "));
    }
  }
}

export function toPlain(html) {
  const blocks = [];
  for (const b of parseRich(html)) {
    if (b.tag === "ul" || b.tag === "ol") { const l = []; listLines(b, l); blocks.push(l.join("\n")); }
    else if (b.tag === "table") { const l = []; tableLines(b, l); blocks.push(l.join("\n")); }
    else if (b.tag === "hr") blocks.push("---");
    else blocks.push(inline(b.children));
  }
  return blocks.map((s) => s.split("\n").map((l) => l.trimEnd()).join("\n").trim()).filter(Boolean).join("\n\n");
}
