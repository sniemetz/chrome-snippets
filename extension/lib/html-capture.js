// Cleanup for HTML pasted into an html snippet (O7 = A: store as is, GIGO). Only the clipboard wrapper is removed.
const START = "<!--StartFragment-->";
const END = "<!--EndFragment-->";

export function extractFragment(html) {
  const s = String(html ?? "");
  const a = s.indexOf(START);
  const b = s.indexOf(END);
  if (a >= 0 && b > a) return s.slice(a + START.length, b);
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(s);
  return body ? body[1] : s;
}

// null = no usable HTML: let the browser paste the plain text.
export function capturePaste({ html } = {}) {
  const fragment = extractFragment(html);
  return fragment.trim() ? { html: fragment } : null;
}
