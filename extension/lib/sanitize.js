// Allowlist sanitizer for "rich" snippets. DOM-free (a small scanner), so it runs in node tests and in the service worker.
// Output only ever contains: p h1-h3 b i u ul ol li br hr a(href http/https/mailto + rel) span(font-size preset)
// table thead tbody tfoot tr th td (fixed border styles written here; colspan/rowspan 2-100). Idempotent.
import { decodeEntities } from "./entities.js";

export const SIZE_PRESETS = { small: 12, normal: 14, large: 16, larger: 20, huge: 28 };
const SIZES = new Set(Object.values(SIZE_PRESETS));

const ALIAS = { strong: "b", em: "i", div: "p" };
const BLOCK = new Set(["p", "h1", "h2", "h3"]);
const LIST = new Set(["ul", "ol"]);
const INLINE = new Set(["b", "i", "u", "a", "span"]);
const SECTION = new Set(["thead", "tbody", "tfoot"]);
const CELL = new Set(["td", "th"]);
const TABLE_STYLE = "border-collapse:collapse";
const CELL_STYLE = "border:1px solid #999;padding:4px 8px";
const VOID = new Set(["br", "img", "input", "hr", "meta", "link", "source", "area", "base", "col", "embed", "wbr", "track", "param"]);
const RAW_SKIP = new Set(["script", "style"]);
const MAX_DEPTH = 40; // deeper nesting is flattened (content kept, extra tags dropped): bounds recursion on hostile input
const MAX_TAG = 2048; // a tag longer than this is treated as text: bounds the per-tag scan
const ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function attrsOf(s) {
  const o = {};
  for (const m of s.matchAll(ATTR)) o[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? "";
  return o;
}

function cleanHref(v) {
  const h = decodeEntities(v).replace(/[\u0000- \u007f-\u009f]/g, "");
  return /^(https?:\/\/|mailto:)[^\s]+$/i.test(h) ? h : null;
}

function cleanSpan(v) {
  if (!/^\d{1,3}$/.test(v ?? "")) return null;
  return +v >= 2 && +v <= 100 ? +v : null;
}

function cleanSize(v) {
  const m = /^\s*font-size\s*:\s*(\d{1,3})px\s*;?\s*$/i.exec(v);
  return m && SIZES.has(+m[1]) ? +m[1] : null;
}

// Tree nodes: { text } | { tag, attrs?, children }. `skip` nodes (unknown or rejected tags) are transparent.
function parse(html) {
  const root = { tag: "#root", children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const add = (n) => top().children.push(n);
  const text = (s) => { if (s) add({ text: decodeEntities(s) }); };
  const isFlow = (n) => n.skip || INLINE.has(n.tag) || BLOCK.has(n.tag);
  const closeWhile = (pred) => { while (stack.length > 1 && pred(top())) stack.pop(); };

  const lower = html.toLowerCase();
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) { text(html.slice(i)); break; }
    if (lt > i) text(html.slice(i, lt));
    i = lt;
    if (html.startsWith("<!--", i)) {
      const e = html.indexOf("-->", i + 4);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (html[i + 1] === "!" || html[i + 1] === "?") {
      const e = html.indexOf(">", i);
      i = e < 0 ? n : e + 1;
      continue;
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/.exec(html.slice(i, i + 40));
    if (!m) { text("<"); i += 1; continue; }
    // find the closing ">" outside quotes
    let j = i + m[0].length;
    let q = "";
    const limit = Math.min(n, i + MAX_TAG);
    for (; j < limit; j++) {
      const c = html[j];
      if (q) { if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (c === ">") break;
    }
    if (j >= limit) { text("<"); i += 1; continue; } // no end of tag within the limit: plain text
    const closing = !!m[1];
    const raw = m[2].toLowerCase();
    const attrStr = html.slice(i + m[0].length, j);
    const selfClose = /(^|[\s"'])\/\s*$/.test(attrStr); // "/>" ends the tag; a "/" inside an unquoted value (href=x/) does not
    i = j + 1;

    if (closing) {
      const name = ALIAS[raw] ?? raw;
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].orig === raw || stack[k].tag === name) { stack.length = k; break; }
      }
      continue;
    }
    if (RAW_SKIP.has(raw)) {
      const e = lower.indexOf("</" + raw, i);
      if (e < 0) { i = n; } else { const g = html.indexOf(">", e); i = g < 0 ? n : g + 1; }
      continue;
    }
    if (raw === "br") { add({ tag: "br" }); continue; }
    if (raw === "hr") { closeWhile(isFlow); add({ tag: "hr", children: [] }); continue; }
    if (VOID.has(raw) || selfClose) continue;

    const tag = ALIAS[raw] ?? raw;
    const a = attrsOf(attrStr);
    let node;
    if (tag === "table") {
      closeWhile(isFlow);
      node = { tag, orig: raw, children: [] };
    } else if (SECTION.has(tag)) {
      closeWhile((x) => isFlow(x) || CELL.has(x.tag) || x.tag === "tr" || SECTION.has(x.tag));
      node = { tag, orig: raw, children: [] };
    } else if (tag === "tr") {
      closeWhile((x) => isFlow(x) || CELL.has(x.tag) || x.tag === "tr");
      node = { tag, orig: raw, children: [] };
    } else if (CELL.has(tag)) {
      closeWhile((x) => isFlow(x) || CELL.has(x.tag));
      node = { tag, orig: raw, attrs: { colspan: cleanSpan(a.colspan), rowspan: cleanSpan(a.rowspan) }, children: [] };
    } else if (BLOCK.has(tag)) {
      closeWhile(isFlow);
      node = { tag, orig: raw, children: [] };
    } else if (LIST.has(tag)) {
      closeWhile(isFlow);
      node = { tag, orig: raw, children: [] };
    } else if (tag === "li") {
      closeWhile((x) => isFlow(x) || x.tag === "li");
      node = { tag, orig: raw, children: [] };
    } else if (tag === "b" || tag === "i" || tag === "u") {
      node = { tag, orig: raw, children: [] };
    } else if (tag === "a") {
      const href = a.href === undefined ? null : cleanHref(a.href);
      node = href ? { tag, orig: raw, attrs: { href }, children: [] } : { skip: true, orig: raw, tag: "#skip", children: [] };
    } else if (tag === "span") {
      const px = a.style === undefined ? null : cleanSize(a.style);
      node = px ? { tag, orig: raw, attrs: { px }, children: [] } : { skip: true, orig: raw, tag: "#skip", children: [] };
    } else {
      node = { skip: true, orig: raw, tag: "#skip", children: [] };
    }
    if (stack.length >= MAX_DEPTH) continue; // too deep: the tag is dropped, its content flows into the current element
    add(node);
    stack.push(node);
  }
  return root;
}

const isWs = (s) => /^[\s ]*$/.test(s);
const isInline = (n) => n.text !== undefined || n.tag === "br" || INLINE.has(n.tag) || n.skip;

// Flatten transparent nodes so only real tags remain.
function flat(children) {
  const out = [];
  for (const c of children) {
    if (c.skip) out.push(...flat(c.children));
    else out.push(c);
  }
  return out;
}

// Inline content: text, br, b/i/u/a/span. Block tags and rules met here are unwrapped, with a line break before and
// after them; source whitespace next to such a break is dropped, so words are never glued and no blank lines appear.
function inlineOf(children) {
  const out = [];
  let pending = false; // a break is owed before the next real content
  const blank = (n) => n.text !== undefined && isWs(n.text);
  const trimTail = () => { while (out.length && blank(out[out.length - 1])) out.pop(); };
  const push = (n) => {
    if (pending) {
      if (blank(n)) return;
      if (n.tag !== "br") out.push({ tag: "br" });
      pending = false;
    }
    out.push(n);
  };
  for (const c of flat(children)) {
    if (c.text !== undefined || c.tag === "br") push(c);
    else if (INLINE.has(c.tag)) {
      const kids = inlineOf(c.children);
      if (kids.length) push({ ...c, children: kids });
    } else if (c.tag === "hr") {
      trimTail();
      pending = out.length > 0;
    } else {
      const kids = inlineOf(c.children);
      if (!kids.some((k) => !blank(k))) continue;
      trimTail();
      if (out.length && out[out.length - 1].tag !== "br") out.push({ tag: "br" });
      out.push(...kids);
      pending = true;
    }
  }
  return out;
}

function hasContent(kids) {
  return kids.some((k) => k.tag === "br" || (k.text !== undefined ? !isWs(k.text) : hasContent(k.children)));
}

function blockify(children, ctx) {
  const out = [];
  let run = [];
  const flush = () => {
    const kids = inlineOf(run);
    if (hasContent(kids)) out.push(ctx === "list" ? { tag: "li", children: kids } : { tag: "p", children: kids });
    run = [];
  };
  for (const c of flat(children)) {
    if (isInline(c)) { run.push(c); continue; }
    if (BLOCK.has(c.tag)) {
      if (ctx === "list") { run.push(...c.children); flush(); continue; }
      flush();
      const kids = inlineOf(c.children);
      if (hasContent(kids)) out.push({ tag: c.tag, children: kids });
    } else if (LIST.has(c.tag)) {
      if (ctx === "list") { // a list directly inside a list (Chrome's indent): nest it in the previous item
        flush();
        const l = normList(c);
        if (!l.children.length) continue;
        const prev = out[out.length - 1];
        if (prev && prev.tag === "li") prev.children.push(l); else out.push({ tag: "li", children: [l] });
        continue;
      }
      flush();
      const l = normList(c);
      if (l.children.length) out.push(l);
    } else if (c.tag === "hr") {
      flush();
      if (ctx === "root") out.push(c);
    } else if (c.tag === "table") {
      if (ctx === "list") { flush(); run.push(c); flush(); continue; }
      flush();
      out.push(...normTable(c));
    } else if (SECTION.has(c.tag) || c.tag === "tr" || CELL.has(c.tag)) { // table parts outside a table: unwrapped
      flush();
      out.push(...blockify(c.children, ctx));
    } else if (c.tag === "li") {
      if (ctx === "list") { flush(); const li = normLi(c); if (li) out.push(li); }
      else { flush(); const kids = inlineOf(c.children); if (hasContent(kids)) out.push({ tag: "p", children: kids }); }
    }
  }
  flush();
  return out;
}

function normLi(li) {
  const kids = [];
  let run = [];
  const flush = () => { const k = inlineOf(run); if (k.length) kids.push(...k); run = []; };
  for (const c of flat(li.children)) {
    if (LIST.has(c.tag)) { flush(); const l = normList(c); if (l.children.length) kids.push(l); } else run.push(c);
  }
  flush();
  return hasContent(kids.filter((k) => !LIST.has(k.tag))) || kids.some((k) => LIST.has(k.tag)) ? { tag: "li", children: kids } : null;
}

// Returns the blocks for one <table>: stray content (loose text, caption) as paragraphs first, then the table if it has rows.
function normTable(t) {
  const strays = [];
  const cell = (c) => ({ tag: c.tag, attrs: c.attrs, children: inlineOf(c.children) });
  const rowsOf = (nodes) => {
    const rows = [];
    let loose = []; // cells without a row
    const close = () => { if (loose.length) rows.push({ tag: "tr", children: loose }); loose = []; };
    for (const c of flat(nodes)) {
      if (c.tag === "tr") {
        close();
        const cells = [];
        for (const x of flat(c.children)) if (CELL.has(x.tag)) cells.push(cell(x)); else strays.push(x);
        if (cells.length) rows.push({ tag: "tr", children: cells });
      } else if (CELL.has(c.tag)) loose.push(cell(c));
      else strays.push(c);
    }
    close();
    return rows;
  };
  const parts = [];
  let direct = [];
  const flushDirect = () => { parts.push(...rowsOf(direct)); direct = []; };
  for (const c of flat(t.children)) {
    if (SECTION.has(c.tag)) {
      flushDirect();
      const rows = rowsOf(c.children);
      if (rows.length) parts.push({ tag: c.tag, children: rows });
    } else direct.push(c);
  }
  flushDirect();
  const before = blockify(strays, "root");
  return parts.length ? [...before, { tag: "table", children: parts }] : before;
}

function normList(l) {
  return { tag: l.tag, children: blockify(l.children, "list") };
}

export function parseRich(html) {
  if (typeof html !== "string") return [];
  return blockify(parse(html).children, "root");
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ /g, "&nbsp;");
const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function out(node) {
  if (node.text !== undefined) return esc(node.text);
  if (node.tag === "br") return "<br>";
  if (node.tag === "hr") return "<hr>";
  const inner = node.children.map(out).join("");
  if (node.tag === "a") return `<a href="${escAttr(node.attrs.href)}" rel="noopener noreferrer">${inner}</a>`;
  if (node.tag === "span") return `<span style="font-size:${node.attrs.px}px">${inner}</span>`;
  if (node.tag === "table") return `<table style="${TABLE_STYLE}">${inner}</table>`;
  if (CELL.has(node.tag)) {
    const spans = ["colspan", "rowspan"].map((k) => (node.attrs[k] ? ` ${k}="${node.attrs[k]}"` : "")).join("");
    return `<${node.tag} style="${CELL_STYLE}"${spans}>${inner}</${node.tag}>`;
  }
  return `<${node.tag}>${inner}</${node.tag}>`;
}

export function sanitizeRich(html) {
  return parseRich(html).map(out).join("");
}
