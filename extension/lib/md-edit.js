// Pure text edits for the Markdown toolbar: { text, start, end } in, { text, start, end } out. No DOM.
const WRAP = { bold: "**", italic: "*", strike: "~~", code: "`" };
const HEADING = { h1: "# ", h2: "## ", h3: "### " };
const LIST = { ul: () => "- ", task: () => "- [ ] ", quote: () => "> ", ol: (n) => `${n}. ` };
// A line's list or quote marker, after its indent. The first match wins, so a task item is not read as a bullet.
const KINDS = [["task", /^( *)- \[[ xX]\] /], ["ul", /^( *)[-*+] /], ["ol", /^( *)\d{1,9}[.)] /], ["quote", /^( *)(?:> ?)+/]];
const markerOf = (line) => { for (const [kind, re] of KINDS) { const m = re.exec(line); if (m) return { kind, indent: m[1], len: m[0].length }; } return null; };
const TABLE = "| Header | Header |\n| --- | --- |\n| Cell | Cell |";

const clamp = ({ text, start, end }) => {
  const n = text.length;
  const a = Math.min(Math.max(Number(start) || 0, 0), n);
  const b = Math.min(Math.max(Number(end) || 0, 0), n);
  return { text, start: Math.min(a, b), end: Math.max(a, b) };
};
const nlOf = (text) => (text.includes("\r\n") ? "\r\n" : "\n");
const out = (text, start, end = start) => ({ text, start, end });

// "*" and "**" share a character: the run of stars around the selection says which are on. Odd run = italic, 2 or more = bold.
function wrapStars(s, m) {
  const { text, start, end } = s;
  let l = 0;
  while (text[start - 1 - l] === "*") l++;
  let r = 0;
  while (text[end + r] === "*") r++;
  const n = Math.min(l, r);
  const on = m === "*" ? n % 2 === 1 : n >= 2;
  if (!on) return out(text.slice(0, start) + m + text.slice(start, end) + m + text.slice(end), start + m.length, end + m.length);
  return out(text.slice(0, start - m.length) + text.slice(start, end) + text.slice(end + m.length), start - m.length, end - m.length);
}

function wrap(s, m) {
  const { text, start, end } = s;
  const sel = text.slice(start, end);
  if ((m === "*" || m === "**") && start !== end && !(sel.length >= 2 * m.length && sel.startsWith(m) && sel.endsWith(m))) return wrapStars(s, m);
  if (start === end) return out(text.slice(0, start) + m + m + text.slice(end), start + m.length);
  if (text.slice(start - m.length, start) === m && text.slice(end, end + m.length) === m && start >= m.length) {
    return out(text.slice(0, start - m.length) + sel + text.slice(end + m.length), start - m.length, end - m.length);
  }
  if (sel.length >= 2 * m.length && sel.startsWith(m) && sel.endsWith(m)) {
    return out(text.slice(0, start) + sel.slice(m.length, -m.length) + text.slice(end), start, end - 2 * m.length);
  }
  return out(text.slice(0, start) + m + sel + m + text.slice(end), start + m.length, end + m.length);
}

// The lines the selection touches: [from, to) in text. A selection ending right after a newline does not touch the next line.
function lineRange({ text, start, end }) {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const nl = text.indexOf("\n", last);
  return [from, nl === -1 ? text.length : nl];
}

function perLine(s, edit) {
  const { text, start, end } = s;
  const [from, to] = lineRange(s);
  const lines = text.slice(from, to).split("\n");
  const next = edit(lines);
  const block = next.join("\n");
  const result = text.slice(0, from) + block + text.slice(to);
  if (start === end) return out(result, Math.max(from, start + block.length - (to - from)));
  return out(result, from, from + block.length);
}

// Lists and quotes act per line: the indent stays, an existing marker (of any kind) is swapped, the same kind again removes it.
function prefixLines(s, kind) {
  return perLine(s, (lines) => {
    const blank = (l) => l.replace(/\r$/, "") === "";
    const filled = lines.filter((l) => !blank(l));
    const targets = filled.length ? filled : lines;
    if (targets.every((l) => markerOf(l)?.kind === kind)) return lines.map((l) => { const m = markerOf(l); return m ? m.indent + l.slice(m.len) : l; });
    let n = 0;
    return lines.map((l) => {
      if (lines.length > 1 && blank(l)) return l;
      const m = markerOf(l);
      const indent = m ? m.indent : /^ */.exec(l)[0];
      return indent + LIST[kind](++n) + l.slice(m ? m.len : indent.length);
    });
  });
}

function heading(s, action) {
  const prefix = HEADING[action];
  return perLine(s, (lines) => {
    const has = (l) => l.startsWith(prefix) && !l.startsWith(prefix + "#");
    if (lines.every(has)) return lines.map((l) => l.slice(prefix.length));
    return lines.map((l) => prefix + l.replace(/^#{1,6} /, ""));
  });
}

// Newlines needed so that `before` ends with a blank line (or is empty).
const blankBefore = (before, nl) => (before.trim() === "" ? "" : before.endsWith(nl + nl) ? "" : before.endsWith(nl) ? nl : nl + nl);
const lineBreakAfter = (after, nl) => (after === "" || after.startsWith("\n") || after.startsWith("\r\n") ? "" : nl);

function codeBlock(s) {
  const { text, start, end } = s;
  const nl = nlOf(text);
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before === "" || before.endsWith("\n") ? "" : nl;
  const head = before + lead + "```" + nl;
  return out(head + text.slice(start, end) + nl + "```" + lineBreakAfter(after, nl) + after, head.length, head.length + (end - start));
}

function rule(s) {
  const { text, end } = s;
  const nl = nlOf(text);
  const lineStart = text.lastIndexOf("\n", end - 1) + 1;
  const nlAt = text.indexOf("\n", end);
  const lineEnd = nlAt === -1 ? text.length : text[nlAt - 1] === "\r" ? nlAt - 1 : nlAt;
  if (text.slice(lineStart, lineEnd).trim() === "") {
    return out(text.slice(0, lineStart) + "---" + text.slice(lineEnd), lineStart + 3);
  }
  const ins = nl + nl + "---" + nl;
  return out(text.slice(0, lineEnd) + ins + text.slice(lineEnd), lineEnd + ins.length - nl.length);
}

function table(s) {
  const { text, start, end } = s;
  const nl = nlOf(text);
  const before = text.slice(0, start);
  const after = text.slice(end);
  const head = before + blankBefore(before, nl);
  const tpl = TABLE.replace(/\n/g, nl);
  return out(head + tpl + lineBreakAfter(after, nl) + after, head.length + 2, head.length + 2 + "Header".length);
}

export function applyMd(action, selection) {
  const s = clamp(selection);
  if (action in WRAP) return wrap(s, WRAP[action]);
  if (action in HEADING) return heading(s, action);
  if (action in LIST) return prefixLines(s, action);
  if (action === "codeblock") return codeBlock(s);
  if (action === "rule") return rule(s);
  if (action === "table") return table(s);
  return out(s.text, s.start, s.end);
}

const replaceSel = (selection, insert) => {
  const { text, start, end } = clamp(selection);
  return out(text.slice(0, start) + insert + text.slice(end), start + insert.length);
};
export function linkMd(selection, url) {
  const { text, start, end } = clamp(selection);
  const label = text.slice(start, end) || url;
  return replaceSel({ text, start, end }, `[${label}](${url})`);
}
export function imageMd(selection, alt, url) {
  return replaceSel(selection, `![${alt}](${url})`);
}

// ----- Lists: Enter continues the item, Tab / Shift+Tab nest it. Each returns a new { text, start, end }, or null when the key should do its normal thing. -----
const ITEM_RE = /^( *)((?:[-*+]|\d{1,9}[.)]))( +)(\[[ xX]\] )?/;
const QUOTE_RE = /^( *)((?:> ?)+)/;
const lineBounds = (text, at) => {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const nlAt = text.indexOf("\n", at);
  const to = nlAt === -1 ? text.length : nlAt;
  return [from, text[to - 1] === "\r" && to > from ? to - 1 : to, to];
};
// Width of the marker, i.e. the column where a nested item must start (CommonMark: content column of the parent).
const markerWidth = (m) => m[2].length + (m[3].length <= 4 ? m[3].length : 1);

export function listEnter(selection) {
  const { text, start, end } = clamp(selection);
  if (start !== end) return null;
  const [from, to, rawTo] = lineBounds(text, start);
  const line = text.slice(from, to);
  const item = ITEM_RE.exec(line);
  const quote = item ? null : QUOTE_RE.exec(line);
  const prefix = (item ?? quote)?.[0];
  if (prefix === undefined || start < from + prefix.length) return null;
  const atEnd = start >= to;
  if (atEnd && line.slice(prefix.length).trim() === "") { // empty item: end the list
    return out(text.slice(0, from) + text.slice(to), from);
  }
  let next = prefix;
  if (item) {
    const m = item[2];
    const marker = /\d/.test(m) ? `${parseInt(m, 10) + 1}${m.slice(-1)}` : m;
    next = item[1] + marker + item[3] + (item[4] ? "[ ] " : "");
  }
  const nl = nlOf(text);
  const ins = nl + next;
  return out(text.slice(0, start) + ins + text.slice(start), start + ins.length);
}

export function listTab(selection, outdent = false) {
  const { text, start, end } = clamp(selection);
  const [from] = lineBounds(text, start);
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const [, , selTo] = lineBounds(text, last);
  const lines = text.slice(from, selTo).split("\n");
  const items = lines.map((l) => ITEM_RE.exec(l));
  if (!items.some(Boolean)) return null;
  // Previous list lines above `from`, nearest first, as { indent, width }.
  const above = text.slice(0, from).split("\n").reverse().map((l) => ITEM_RE.exec(l)).filter(Boolean).map((m) => ({ indent: m[1].length, width: markerWidth(m) }));
  const seen = [...above];
  let delta0 = 0;
  const next = lines.map((l, i) => {
    const m = items[i];
    if (!m) return l;
    const cur = m[1].length;
    let target = cur;
    if (outdent) {
      const shallower = seen.find((p) => p.indent < cur);
      target = shallower ? shallower.indent : 0;
    } else {
      let deeper = null;
      for (const p of seen) { if (p.indent <= cur) break; deeper = deeper === null ? p.indent : Math.min(deeper, p.indent); }
      const prev = seen[0];
      if (deeper !== null) target = deeper;
      else if (prev && prev.indent === cur) target = cur + prev.width;
    }
    seen.unshift({ indent: target, width: markerWidth(m) });
    let body = l.slice(cur);
    if (!outdent && target > cur && /^\d/.test(m[2]) && parseInt(m[2], 10) !== 1) body = "1" + body.slice(m[2].length - 1); // a nested numbered list only starts at 1
    const nextLine = " ".repeat(target) + body;
    if (i === 0) delta0 = nextLine.length - l.length;
    return nextLine;
  });
  const block = next.join("\n");
  const result = text.slice(0, from) + block + text.slice(selTo);
  if (start === end) return out(result, Math.max(from, start + delta0));
  return out(result, Math.max(from, start + delta0), end + (block.length - (selTo - from)));
}
