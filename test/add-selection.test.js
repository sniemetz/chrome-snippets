import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSelection, contentForType } from "../extension/lib/add-selection.js";

test("formatted selection suggests Rich and keeps sanitized html", () => {
  const s = analyzeSelection({ text: "Hello world", html: "<div>Hello <b>world</b></div>" });
  assert.equal(s.suggested, "rich");
  assert.match(s.rich, /<b>world<\/b>/);
});
test("plain paragraphs suggest Plain and no rich copy", () => {
  const s = analyzeSelection({ text: "a\nb", html: "<p>a</p><p>b</p>" });
  assert.equal(s.suggested, "text");
  assert.equal(s.rich, "");
});
test("no html readable suggests Plain", () => {
  assert.equal(analyzeSelection({ text: "hi", html: "" }).suggested, "text");
  assert.equal(analyzeSelection({ text: "hi" }).suggested, "text");
});
test("visible markup source suggests HTML", () => {
  assert.equal(analyzeSelection({ text: "<p>hi <b>x</b></p>", html: "<span>&lt;p&gt;hi</span>" }).suggested, "html");
});
test("a stray < in prose is not markup", () => {
  assert.equal(analyzeSelection({ text: "if a < b then c > d", html: "" }).suggested, "text");
});
test("only the rich copy is sanitized; the html copy stays as selected", () => {
  const raw = '<div class="c"><b onclick="e()">x</b></div>';
  const s = analyzeSelection({ text: "x", html: raw });
  assert.equal(s.html, raw);
  assert.ok(!/onclick|class/i.test(s.rich));
});
test("content per type", () => {
  const sel = analyzeSelection({ text: "Hello world", html: "<p>Hello <b>world</b></p>" });
  assert.match(contentForType("rich", sel), /<b>world<\/b>/);
  assert.equal(contentForType("html", sel), "<p>Hello <b>world</b></p>");
  assert.equal(contentForType("text", sel), "Hello world");
  assert.equal(contentForType("md", sel), "Hello world");
});
test("tags without formatting (p, br): HTML still gets the code", () => {
  const sel = analyzeSelection({ text: "a\nb", html: "<p>a</p><p>b</p>" });
  assert.equal(contentForType("html", sel), "<p>a</p><p>b</p>");
  assert.equal(sel.suggested, "text");
});
test("no tags at all: Rich wraps plain lines, HTML keeps the text", () => {
  const sel = analyzeSelection({ text: "a\nb", html: "a\nb" });
  assert.equal(contentForType("rich", sel), "<p>a</p><p>b</p>");
  assert.equal(contentForType("html", sel), "a\nb");
});
