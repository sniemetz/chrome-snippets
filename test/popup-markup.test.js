import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../extension/popup/popup.html", import.meta.url), "utf8");

// A <label> forwards clicks to its first labelable descendant, and the chip "x" buttons are labelable:
// a label around the chips turns any click in the tag field into "remove the first tag".
test("the tag chips are not inside a <label>", () => {
  const labels = html.match(/<label\b[\s\S]*?<\/label>/g) ?? [];
  assert.ok(labels.length > 0);
  for (const l of labels) assert.ok(!l.includes('id="chips"'), l);
});

test("the tag input still has a label", () => {
  assert.match(html, /<label for="tagInput"/);
});

test("the type dropdown offers Markdown after Rich text", () => {
  const sel = html.match(/<select id="typeSelect"[\s\S]*?<\/select>/)[0];
  assert.match(sel, /<option value="rich"[^>]*>[^<]*<\/option>\s*<option value="md" data-i18n="typeMd">Markdown<\/option>/);
});

test("the second copy button is labelled Copy as code", () => {
  assert.match(html, /<button id="copyRawBtn"[^>]*data-i18n="btnCopyAsCode"/);
});


test("the HTML toolbar host sits next to the Markdown one, above the textarea", () => {
  assert.match(html, /<div id="mdHost" class="md-host" hidden><\/div>\s*<div id="htmlHost" class="md-host" hidden><\/div>\s*<textarea id="content">/);
});

test("the Add snippet type picker offers the four types and Cancel", () => {
  const m = html.match(/<div id="typeModal"[\s\S]*?<\/main>|<div id="typeModal"[\s\S]*$/)[0];
  for (const ty of ["text", "html", "rich", "md"]) assert.match(m, new RegExp(`data-type="${ty}"`));
  assert.match(m, /id="typeModalCancel"/);
});

test("the attachments pane is a sibling panel next to the tags and sync panels; the form has only the button", () => {
  const editor = html.match(/<form id="editor"[\s\S]*?<\/form>/)[0];
  assert.ok(!editor.includes('id="attachments"'), "#attachments section must be gone");
  assert.match(editor, /<button[^>]*id="attachBtn"/);
  assert.match(html, /<div id="tagsPanel"[^>]*><\/div>\s*<div id="syncPanel"[^>]*><\/div>\s*<section id="attachPane"/);
});

test("the pane has back control, Add button, hidden multi file input and progress list, with fallback text", () => {
  const sec = html.match(/<section id="attachPane"[\s\S]*?<\/section>/)[0];
  assert.match(sec, /hidden/);
  assert.match(sec, /<button[^>]*id="attachBack"[^>]*data-i18n-aria-label="attachmentsBack"/);
  assert.match(sec, /data-i18n="attachmentsTitle">Attachments</);
  assert.match(sec, /<button[^>]*id="attachmentAdd"[^>]*data-i18n="attachmentAdd"[^>]*>Upload attachments</);
  const input = sec.match(/<input[^>]*id="attachmentFile"[^>]*>/)?.[0];
  assert.ok(input, "file input missing");
  assert.match(input, /type="file"/);
  assert.match(input, /\bmultiple\b/);
  assert.match(input, /\bhidden\b/);
  assert.match(sec, /id="attachmentsProgress"/);
  assert.match(sec, /id="attachmentsList"/);
});

test("the slide-in respects prefers-reduced-motion", () => {
  const css = readFileSync(new URL("../extension/popup/popup.css", import.meta.url), "utf8");
  assert.match(css, /prefers-reduced-motion/);
});
