// Pure text edits for the HTML code toolbar: { text, start, end } in, { text, start, end } out. No DOM. Inserts tags; nothing is rendered or sanitized.
import { clamp, out, nlOf } from "./md-edit.js";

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
  if (start === end) return out(text.slice(0, start) + open + close + text.slice(end), start + open.length);
  return out(text.slice(0, start) + open + sel + close + text.slice(end), start + open.length, end + open.length);
}

const lineEndOf = (text, at) => {
  const nlAt = text.indexOf("\n", at);
  return nlAt === -1 ? text.length : text[nlAt - 1] === "\r" ? nlAt - 1 : nlAt;
};
function rule(s) {
  const { text, end } = s;
  const lineStart = text.lastIndexOf("\n", end - 1) + 1;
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
  if (action in INLINE) return wrapPair(s, INLINE[action]);
  if (action in HEADINGS) return wrapPair(s, HEADINGS[action], Object.values(HEADINGS));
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
