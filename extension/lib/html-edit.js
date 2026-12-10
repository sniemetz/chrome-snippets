// Pure text edits for the HTML code toolbar: { text, start, end } in, { text, start, end } out. No DOM. Inserts tags; nothing is rendered or sanitized.
import { clamp, out, nlOf, lineStartOf } from "./md-edit.js";

const pair = (tag) => [`<${tag}>`, `</${tag}>`];
const INLINE = { bold: pair("strong"), italic: pair("em"), underline: pair("u"), strike: pair("del"), code: pair("code"), p: pair("p"), quote: pair("blockquote"), codeblock: ["<pre><code>", "</code></pre>"] };
const HEADINGS = { h1: pair("h1"), h2: pair("h2"), h3: pair("h3") };

// Wrap the selection in `target`. If it is already wrapped (inside the selection or right around it) by a pair of `group`: the same pair is removed, another one is swapped.
function wrapPair(s, target, group = [target]) {
  const { text, start, end } = s;
  const sel = text.slice(start, end);
  const [open, close] = target;
  for (const g of group) {
    const [o, c] = g;
    let inner, from, to;
    if (sel.length >= o.length + c.length && sel.startsWith(o) && sel.endsWith(c)) { inner = sel.slice(o.length, sel.length - c.length); from = start; to = end; }
    else if (start >= o.length && text.slice(start - o.length, start) === o && text.slice(end, end + c.length) === c) { inner = sel; from = start - o.length; to = end + c.length; }
    else continue;
    if (g === target) return out(text.slice(0, from) + inner + text.slice(to), from, from + inner.length);
    return out(text.slice(0, from) + open + inner + close + text.slice(to), from + open.length, from + open.length + inner.length);
  }
  for (const g of group) { // the caret or selection sits inside an element of the group: toggle or swap that element, never nest a second one
    const [o, c] = g;
    const io = start >= o.length ? text.lastIndexOf(o, start - o.length) : -1;
    const ic = io < 0 ? -1 : text.indexOf(c, Math.max(end, io + o.length));
    if (io < 0 || ic < 0 || text.slice(io + o.length, start).includes(c)) continue;
    const inner = text.slice(io + o.length, ic);
    const swapped = g === target ? inner : open + inner + close;
    const shift = g === target ? -o.length : open.length - o.length;
    return out(text.slice(0, io) + swapped + text.slice(ic + c.length), start + shift, end + shift);
  }
  if (start === end) return out(text.slice(0, start) + open + close + text.slice(end), start + open.length);
  return out(text.slice(0, start) + open + sel + close + text.slice(end), start + open.length, end + open.length);
}

const lineEndOf = (text, at) => {
  const nlAt = text.indexOf("\n", at);
  return nlAt === -1 ? text.length : text[nlAt - 1] === "\r" ? nlAt - 1 : nlAt;
};
function rule(s) {
  const { text, end } = s;
  const lineStart = lineStartOf(text, end);
  const lineEnd = lineEndOf(text, end);
  if (text.slice(lineStart, lineEnd).trim() === "") return out(text.slice(0, lineStart) + "<hr>" + text.slice(lineEnd), lineStart + 4);
  const ins = nlOf(text) + "<hr>";
  return out(text.slice(0, lineEnd) + ins + text.slice(lineEnd), lineEnd + ins.length);
}

const TABLE = "<table>\n  <thead>\n    <tr><th>Header</th><th>Header</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>Cell</td><td>Cell</td></tr>\n  </tbody>\n</table>";
function table(s) {
  const { text, start, end } = s;
  const nl = nlOf(text);
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before === "" || before.endsWith("\n") ? "" : nl;
  const tail = after === "" || after.startsWith("\n") || after.startsWith("\r\n") ? "" : nl;
  const tpl = TABLE.replace(/\n/g, nl);
  const head = before + lead;
  const at = head.length + tpl.indexOf("Header");
  return out(head + tpl + tail + after, at, at + "Header".length);
}

export function applyHtml(action, selection) {
  const s = clamp(selection);
  if (Object.hasOwn(INLINE, action)) return wrapPair(s, INLINE[action]);
  if (Object.hasOwn(HEADINGS, action)) return wrapPair(s, HEADINGS[action], Object.values(HEADINGS));
  if (action === "ul" || action === "ol" || action === "task") return listAction(s, action);
  if (action === "br") return out(s.text.slice(0, s.end) + "<br>" + s.text.slice(s.end), s.end + 4);
  if (action === "rule") return rule(s);
  if (action === "table") return table(s);
  return out(s.text, s.start, s.end);
}

// Shift+Enter: a <br> and a newline in place of the selection.
export function htmlLineBreak(selection) {
  const { text, start, end } = clamp(selection);
  const ins = "<br>" + nlOf(text);
  return out(text.slice(0, start) + ins + text.slice(end), start + ins.length);
}

const escAttr = (v) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escText = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const replaceSel = (selection, insert) => {
  const { text, start, end } = clamp(selection);
  return out(text.slice(0, start) + insert + text.slice(end), start + insert.length);
};
export function linkHtml(selection, url) {
  const { text, start, end } = clamp(selection);
  const label = text.slice(start, end) || escText(url);
  return replaceSel({ text, start, end }, `<a href="${escAttr(url)}">${label}</a>`);
}
export function imageHtml(selection, alt, url) {
  return replaceSel(selection, `<img src="${escAttr(url)}" alt="${escAttr(alt)}">`);
}

// ----- Lists: one item per line (<li>…</li>), 2-space indent, as the toolbar writes them. Anything else is left alone. -----
const CHECKBOX = '<input type="checkbox" disabled> ';
const LI_FULL = /^<li\b[^>]*>[\s\S]*<\/li>$/;
const TAG_LINE = /^\s*<\/?(ul|ol|li)\b/;
const indentOf = (l) => /^ */.exec(l)[0].length;
const pad = (n, s) => " ".repeat(n) + s;

// ul / ol / task buttons. A selected list block is swapped (ul <-> ol), unwrapped (same button) or has its checkboxes toggled (task); other lines become items.
function listAction(s, kind) {
  const { text, start, end } = s;
  const nl = nlOf(text);
  const from = lineStartOf(text, start);
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const to = lineEndOf(text, last);
  const lines = text.slice(from, to).split(/\r?\n/);
  const filled = lines.filter((l) => l.trim());
  const base = indentOf(lines[0]);
  const tag = kind === "ol" ? "ol" : "ul";
  const done = (rows, caret) => {
    const block = rows.join(nl);
    return out(text.slice(0, from) + block + text.slice(to), caret ?? from, caret ?? from + block.length);
  };
  const first = filled[0]?.trim() ?? "";
  const block = /^<(ul|ol)\b[^>]*>$/.exec(first);
  if (block && filled.length >= 2 && filled.at(-1).trim() === `</${block[1]}>`) {
    const middle = filled.slice(1, -1);
    if (!middle.every((l) => LI_FULL.test(l.trim()))) return out(text, start, end); // nested or irregular lists: left alone
    if (kind === "task") {
      const allBoxed = middle.every((l) => l.includes(CHECKBOX));
      return done(filled.map((l, i) => (i === 0 || i === filled.length - 1 ? l : allBoxed ? l.replace(CHECKBOX, "") : l.replace(/^(\s*<li\b[^>]*>)/, `$1${CHECKBOX}`))));
    }
    if (kind === block[1]) return done(middle.map((l) => pad(base, l.trim().replace(/^<li\b[^>]*>([\s\S]*)<\/li>$/, "$1"))));
    return done(filled.map((l, i) => (i === 0 ? l.replace(`<${block[1]}`, `<${tag}`) : i === filled.length - 1 ? l.replace(`</${block[1]}>`, `</${tag}>`) : l)));
  }
  if (filled.some((l) => TAG_LINE.test(l) && !LI_FULL.test(l.trim()))) return out(text, start, end); // a partly selected list: nothing sensible to wrap
  const box = kind === "task" ? CHECKBOX : "";
  if (!filled.length) {
    const rows = [pad(base, `<${tag}>`), pad(base + 2, `<li>${box}</li>`), pad(base, `</${tag}>`)];
    return done(rows, from + rows[0].length + nl.length + base + 2 + 4 + box.length);
  }
  const items = filled.map((l) => { const t = l.trim(); return pad(base + 2, LI_FULL.test(t) ? t : `<li>${box}${t}</li>`); });
  return done([pad(base, `<${tag}>`), ...items, pad(base, `</${tag}>`)]);
}

// Tags in `s` open and close evenly, and `s` does not end inside a tag. Void elements need no closing tag.
const VOID = new Set(["br", "hr", "img", "input", "wbr"]);
function inlineBalanced(s) {
  if (s.lastIndexOf("<") > s.lastIndexOf(">")) return false;
  const stack = [];
  for (const m of s.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*>/g)) {
    const name = m[2].toLowerCase();
    if (VOID.has(name)) continue;
    if (!m[1]) stack.push(name);
    else if (stack.pop() !== name) return false;
  }
  return stack.length === 0;
}

export function htmlListEnter(selection) {
  const { text, start, end } = clamp(selection);
  if (start !== end) return null;
  const from = lineStartOf(text, start);
  const lineEnd = lineEndOf(text, start);
  const line = text.slice(from, lineEnd);
  const m = /^( *)<li>(<input[^>]*type="checkbox"[^>]*>\s*)?/.exec(line);
  const closeAt = line.lastIndexOf("</li>");
  if (!m || closeAt < 0) return null;
  const contentStart = from + m[0].length;
  const contentEnd = from + closeAt;
  if (start < contentStart || start > contentEnd) return null;
  if ((line.match(/<li\b/g) ?? []).length !== 1 || !inlineBalanced(text.slice(contentStart, start))) return null; // several items, or the caret is inside an inline tag
  if (text.slice(contentStart, contentEnd).trim() === "") return out(text.slice(0, from) + text.slice(lineEnd), from); // empty item: the list ends
  const head = text.slice(from, start) + "</li>" + nlOf(text) + m[1] + "<li>" + (m[2] ? CHECKBOX : "");
  return out(text.slice(0, from) + head + text.slice(start), from + head.length);
}

// Tab nests a single-line item under the previous item (a nested list inside its <li>); Shift+Tab undoes that for the last item of a nested list.
// null: not an item line. Unchanged selection: the key is handled but nothing can move.
export function htmlListTab(selection, outdent = false) {
  const { text, start, end } = clamp(selection);
  const nl = nlOf(text);
  const lines = text.split(/\r?\n/);
  let idx = 0, pos = 0;
  for (; idx < lines.length - 1; idx++) { if (start <= pos + lines[idx].length) break; pos += lines[idx].length + nl.length; }
  const m = /^( *)<li>([\s\S]*)<\/li>\s*$/.exec(lines[idx]);
  if (!m) return null;
  const unchanged = out(text, start, end);
  const n = m[1].length;
  const item = lines[idx].trim();
  const isClose = (l, k) => /^ *<\/(ul|ol)>\s*$/.test(l ?? "") && indentOf(l) === k;
  const isLiClose = (l, k) => /^ *<\/li>\s*$/.test(l ?? "") && indentOf(l) === k;
  let rows, at;
  if (!outdent) {
    let prev = -1;
    for (let j = idx - 1; j >= 0; j--) { if (!lines[j].trim()) continue; const k = indentOf(lines[j]); if (k > n) continue; if (k === n) prev = j; break; }
    if (prev < 0) return unchanged;
    const P = lines[prev];
    if (isLiClose(P, n)) { // the previous item already has a nested list: join it
      const closeAt = prev - 1;
      if (!isClose(lines[closeAt], n + 2)) return unchanged;
      rows = [...lines.slice(0, closeAt), pad(n + 4, item), ...lines.slice(closeAt, idx), ...lines.slice(idx + 1)];
      at = closeAt;
    } else {
      const pm = /^ *<li>([\s\S]*)<\/li>\s*$/.exec(P);
      if (!pm) return unchanged;
      let tag = "ul";
      for (let j = prev - 1; j >= 0; j--) { const lm = /^ *<(ul|ol)\b/.exec(lines[j]); if (lm && indentOf(lines[j]) < n) { tag = lm[1]; break; } }
      rows = [...lines.slice(0, prev), pad(n, `<li>${pm[1]}`), pad(n + 2, `<${tag}>`), pad(n + 4, item), pad(n + 2, `</${tag}>`), pad(n, "</li>"), ...lines.slice(idx + 1)];
      at = prev + 2;
    }
  } else {
    if (n < 4) return unchanged;
    let q = idx + 1;
    while (q < lines.length && !lines[q].trim()) q++;
    const after = q + 1;
    if (!isClose(lines[q], n - 2) || !isLiClose(lines[after], n - 4)) return unchanged; // only the last item of a nested list
    let o = idx - 1;
    while (o >= 0 && !(indentOf(lines[o]) === n - 2 && /^ *<(ul|ol)\b[^>]*>\s*$/.test(lines[o]))) { if (lines[o].trim() && indentOf(lines[o]) < n - 2) return unchanged; o--; }
    const parent = lines[o - 1] ?? "";
    if (o < 1 || indentOf(parent) !== n - 4 || !/^ *<li>/.test(parent) || parent.includes("</li>")) return unchanged;
    if (o === idx - 1) { // the only nested item: the nested list disappears
      rows = [...lines.slice(0, o - 1), pad(n - 4, parent.trim() + "</li>"), pad(n - 4, item), ...lines.slice(after + 1)];
      at = o;
    } else {
      rows = [...lines.slice(0, idx), ...lines.slice(idx + 1, after + 1), pad(n - 4, item), ...lines.slice(after + 1)];
      at = after;
    }
  }
  // The caret keeps its place inside the item: same distance from the item's text, shifted by the indent change.
  const col = Math.max(0, Math.min(start - pos + (rows[at].length - lines[idx].length), rows[at].length));
  const caret = rows.slice(0, at).join(nl).length + (at > 0 ? nl.length : 0) + col;
  return out(rows.join(nl), caret);
}
