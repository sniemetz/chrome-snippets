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

test("the attachments section sits inside #editor below .contentbox, with English fallback text", () => {
  const editor = html.match(/<form id="editor"[\s\S]*?<\/form>/)[0];
  const sec = editor.match(/<section id="attachments"[\s\S]*?<\/section>/)?.[0];
  assert.ok(sec, "#attachments section missing in #editor");
  assert.ok(editor.indexOf('id="attachments"') > editor.indexOf('class="grow contentbox"'));
  assert.match(sec, /hidden/);
  for (const m of sec.matchAll(/<(\w+)[^>]*data-i18n(?:-\w+)?="[^"]+"[^>]*>([^<]*)</g)) assert.ok(m[2].trim(), m[0]);
  assert.match(sec, /data-i18n="attachmentsTitle">Attachments</);
});

test("the attachments section has the Add button, a hidden multi file input and a progress list, with fallback text", () => {
  const sec = html.match(/<section id="attachments"[\s\S]*?<\/section>/)[0];
  assert.match(sec, /<button[^>]*id="attachmentAdd"[^>]*data-i18n="attachmentAdd"[^>]*>Add attachment</);
  const input = sec.match(/<input[^>]*id="attachmentFile"[^>]*>/)?.[0];
  assert.ok(input, "file input missing");
  assert.match(input, /type="file"/);
  assert.match(input, /\bmultiple\b/);
  assert.match(input, /\bhidden\b/);
  assert.match(sec, /id="attachmentsProgress"/);
});
