import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeRich } from "../extension/lib/sanitize.js";
import { richInsert } from "../extension/lib/html-capture.js";

const HOSTILE_PAGE = '<div onclick="x()"><script>alert(1)</script><style>p{}</style><p style="color:red" onmouseover="y()">Hi <a href="javascript:alert(1)">bad</a> <a href="https://e.x/p">ok</a><img src="a.png" onerror="z()"></p></div>';
const FIXTURES = [
  "<p>plain</p>",
  "<h1>T</h1><h2>S</h2><p>a <b>b</b> <i>i</i> <u>u</u></p>",
  "<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol><li>1</li></ol>",
  '<p><a href="https://e.x">l</a> <a href="mailto:a@b.c">m</a></p>',
  '<p><span style="font-size:20px">big</span></p>',
  '<table><thead><tr><th colspan="2">h</th></tr></thead><tbody><tr><td>1</td><td rowspan="2">2</td></tr></tbody></table>',
  "<p>a<br>b</p><hr><p>c</p>",
  HOSTILE_PAGE,
  "<P>UPPER</P><STRONG>s</STRONG><em>e</em>",
];

test("sanitizeRich is idempotent over the fixtures (extension-written files are fixed points)", () => {
  for (const x of FIXTURES) assert.equal(sanitizeRich(sanitizeRich(x)), sanitizeRich(x), x);
});

test("pasted page HTML is sanitized before it can reach the editor or the store", () => {
  const ins = richInsert({ html: HOSTILE_PAGE, text: "t" });
  assert.ok(ins && typeof ins.html === "string");
  for (const bad of ["<script", "onclick", "onerror", "onmouseover", "javascript:", "<style", "<img", "color:red"]) {
    assert.ok(!ins.html.toLowerCase().includes(bad), bad);
  }
  assert.match(ins.html, /https:\/\/e\.x\/p/);
});
