import { test } from "node:test";
import assert from "node:assert/strict";
import {
  exportJson, exportFilename, parseFile, mergeAdditive, restoreList,
} from "../extension/lib/importExport.js";

let n = 0;
const opts = { now: () => 5000, uuid: () => `id${++n}` };
const sn = (name, content = "x", tags = []) => ({ id: "i", name, content, tags, type: "text", created: 1, modified: 2 });

test("round trip: parseFile(exportJson(x)) equals x including ids", () => {
  const x = [{ ...sn("a", "c1", ["t"]), id: "aaaaaaaa-0000-4000-8000-000000000001" }, { ...sn("b", "c2"), id: "bbbbbbbb-0000-4000-8000-000000000002" }];
  const r = parseFile(exportJson(x));
  assert.equal(r.ok, true);
  assert.deepEqual(r.snippets, x);
});
test("exportJson has version 1 and keeps the id", () => {
  const o = JSON.parse(exportJson([{ ...sn("a"), id: "aaaaaaaa-0000-4000-8000-000000000001" }]));
  assert.equal(o.version, 1);
  assert.equal(o.snippets[0].id, "aaaaaaaa-0000-4000-8000-000000000001");
});
test("parseFile: an old export without ids still parses (no id)", () => {
  const r = parseFile('{"version":1,"snippets":[{"name":"a","content":"x","tags":[]}]}');
  assert.equal(r.ok, true);
  assert.equal(r.snippets[0].id, undefined);
});
test("restoreList keeps ids; missing or duplicate ids get a fresh one", () => {
  const incoming = [
    { ...sn("a"), id: "aaaaaaaa-0000-4000-8000-000000000001" }, { ...sn("b"), id: "aaaaaaaa-0000-4000-8000-000000000001" }, { ...sn("c"), id: undefined }, { ...sn("d"), id: "bbbbbbbb-0000-4000-8000-000000000002" },
  ];
  const out = restoreList(incoming, { now: () => 5000, uuid: () => "fresh" });
  assert.deepEqual(out.map((s) => s.id), ["aaaaaaaa-0000-4000-8000-000000000001", "fresh", "fresh", "bbbbbbbb-0000-4000-8000-000000000002"]);
});
test("mergeAdditive: an incoming id that already exists gets a fresh id", () => {
  const existing = [{ ...sn("Foo"), id: "aaaaaaaa-0000-4000-8000-000000000001" }];
  const r = mergeAdditive(existing, [{ ...sn("Bar"), id: "aaaaaaaa-0000-4000-8000-000000000001" }, { ...sn("Baz"), id: "cccccc00-0000-4000-8000-000000000003" }], { now: () => 5000, uuid: () => "fresh" });
  assert.deepEqual(r.snippets.map((s) => s.id), ["aaaaaaaa-0000-4000-8000-000000000001", "fresh", "cccccc00-0000-4000-8000-000000000003"]);
});
test("exportFilename uses local date", () => {
  assert.equal(exportFilename(new Date(2026, 10, 16)), "snippets-2026-11-16.json");
});
for (const [label, text] of [
  ["not json", "nope"],
  ["wrong version", '{"version":2,"snippets":[]}'],
  ["snippets not array", '{"version":1,"snippets":{}}'],
  ["missing content", '{"version":1,"snippets":[{"name":"a","tags":[]}]}'],
  ["tags not array", '{"version":1,"snippets":[{"name":"a","content":"x","tags":"x"}]}'],
  ["empty name", '{"version":1,"snippets":[{"name":"  ","content":"x","tags":[]}]}'],
]) {
  test(`parseFile rejects ${label}`, () => assert.equal(parseFile(text).ok, false));
}
test("parseFile accepts empty list and fills missing times", () => {
  assert.equal(parseFile('{"version":1,"snippets":[]}').ok, true);
  const r = parseFile('{"version":1,"snippets":[{"name":" a ","content":"x","tags":[]}]}');
  assert.equal(r.snippets[0].name, "a");
  assert.equal(r.snippets[0].created, 0);
});
test("mergeAdditive skips existing and in-file duplicates, first wins", () => {
  const existing = [sn("Foo")];
  const incoming = [sn("foo"), sn("Bar", "first"), sn("BAR", "second")];
  const r = mergeAdditive(existing, incoming, opts);
  assert.equal(r.added, 1);
  assert.equal(r.skipped, 2);
  assert.deepEqual(r.snippets.map((x) => x.name), ["Foo", "Bar"]);
  assert.equal(r.snippets[1].content, "first");
  assert.equal(typeof r.snippets[1].id, "string");
});
test("mergeAdditive normalises incoming tags against existing", () => {
  const r = mergeAdditive([sn("a", "x", ["Work"])], [sn("b", "y", ["work"])], opts);
  assert.deepEqual(r.snippets[1].tags, ["Work"]);
});
test("mergeAdditive fills zero times with now", () => {
  const r = mergeAdditive([], [{ name: "a", content: "x", tags: [], created: 0, modified: 0 }], opts);
  assert.equal(r.snippets[0].created, 5000);
});
test("restoreList assigns ids, dedupes names first-wins, unifies tag spelling", () => {
  const r = restoreList([sn("a", "1", ["Work"]), sn("A", "2"), sn("b", "3", ["work"])], opts);
  assert.deepEqual(r.map((x) => x.name), ["a", "b"]);
  assert.deepEqual(r[1].tags, ["Work"]);
  assert.ok(r.every((x) => typeof x.id === "string"));
});

test("parseFile/restoreList/mergeAdditive ignore ids that are not UUIDs (they become file names)", () => {
  const r = parseFile('{"version":1,"snippets":[{"id":"../evil","name":"a","content":"x","tags":[]},{"id":"__proto__","name":"b","content":"x","tags":[]}]}');
  assert.equal(r.ok, true);
  const out = restoreList(r.snippets.map((s) => ({ ...s, id: s.id ?? "../evil" })), { now: () => 5000, uuid: () => "fresh" });
  assert.deepEqual(out.map((s) => s.id), ["fresh", "fresh"]);
  const m = mergeAdditive([], [{ ...sn("c"), id: "../x" }], { now: () => 5000, uuid: () => "fresh2" });
  assert.equal(m.snippets[0].id, "fresh2");
});

test("parseFile returns codes, not display text", () => {
  assert.deepEqual(parseFile("not json"), { ok: false, error: "BAD_JSON" });
  assert.deepEqual(parseFile('{"version":2,"snippets":[]}'), { ok: false, error: "BAD_VERSION" });
  assert.deepEqual(parseFile('{"version":1}'), { ok: false, error: "NO_SNIPPET_LIST" });
  assert.deepEqual(parseFile('{"version":1,"snippets":[1]}'), { ok: false, error: "BAD_ENTRY", entry: 1, reason: "NOT_OBJECT" });
  assert.deepEqual(parseFile('{"version":1,"snippets":[{"name":"a","content":"x","tags":[]},{"name":" ","content":"x","tags":[]}]}'),
    { ok: false, error: "BAD_ENTRY", entry: 2, reason: "NAME_MISSING" });
  assert.equal(parseFile('{"version":1,"snippets":[{"name":"a","tags":[]}]}').reason, "CONTENT_MISSING");
  assert.equal(parseFile('{"version":1,"snippets":[{"name":"a","content":"x","tags":"x"}]}').reason, "TAGS_INVALID");
});

import { importErrorMessage } from "../extension/lib/importExport.js";
import { makeT } from "./helpers/i18n.js";
test("importErrorMessage turns codes into localized text; the entry number is a substitution", () => {
  const t = makeT("en");
  assert.equal(importErrorMessage({ ok: false, error: "BAD_JSON" }, t), "File is not valid JSON");
  assert.equal(importErrorMessage({ ok: false, error: "BAD_VERSION" }, t), "Unsupported file version");
  assert.equal(importErrorMessage({ ok: false, error: "NO_SNIPPET_LIST" }, t), "File has no snippet list");
  assert.equal(importErrorMessage({ ok: false, error: "BAD_ENTRY", entry: 4, reason: "NAME_MISSING" }, t), "Entry 4: name missing");
  assert.equal(importErrorMessage({ ok: false, error: "BAD_ENTRY", entry: 2, reason: "TAGS_INVALID" }, t), "Entry 2: tags must be a list of text");
});

test("mergeAdditive: commas in imported tags become spaces", () => {
  const r = mergeAdditive([], [sn("a", "x", ["p,q"])], opts);
  assert.deepEqual(r.snippets[0].tags, ["p q"]);
});

test("exportJson includes type; parseFile keeps html", () => {
  const x = [{ ...sn("a", "<b>x</b>"), type: "html", id: "aaaaaaaa-0000-4000-8000-000000000001" }];
  assert.equal(JSON.parse(exportJson(x)).snippets[0].type, "html");
  assert.equal(parseFile(exportJson(x)).snippets[0].type, "html");
});
test("parseFile maps a missing or bogus type to text and does not reject", () => {
  const mk = (extra) => JSON.stringify({ version: 1, snippets: [{ name: "a", content: "c", tags: [], ...extra }] });
  assert.equal(parseFile(mk({})).snippets[0].type, "text");
  assert.equal(parseFile(mk({ type: "markdown" })).snippets[0].type, "text");
  assert.equal(parseFile(mk({ type: 5 })).ok, true);
});
test("mergeAdditive and restoreList preserve type", () => {
  const inc = [{ ...sn("h", "<b>"), type: "html" }];
  assert.equal(mergeAdditive([], inc, opts).snippets[0].type, "html");
  assert.equal(restoreList(inc, opts)[0].type, "html");
});

test("exportJson and parseFile round-trip type rich", () => {
  const x = [{ ...sn("r", "<p>x</p>"), type: "rich", id: "aaaaaaaa-0000-4000-8000-000000000002" }];
  assert.equal(JSON.parse(exportJson(x)).snippets[0].type, "rich");
  assert.equal(parseFile(exportJson(x)).snippets[0].type, "rich");
});

test("exportJson and parseFile round-trip type md", () => {
  const x = [{ ...sn("m", "# T"), type: "md", id: "aaaaaaaa-0000-4000-8000-000000000003" }];
  assert.equal(JSON.parse(exportJson(x)).snippets[0].type, "md");
  assert.equal(parseFile(exportJson(x)).snippets[0].type, "md");
});

test("attachments survive export and import (normalized); absent key stays absent", () => {
  const id = "aaaaaaaa-0000-4000-8000-000000000001";
  const att = [{ name: "a.pdf", id: "id:1", size: 5 }];
  const o = JSON.parse(exportJson([{ ...sn("a"), id, attachments: att }, { ...sn("b"), id: "bbbbbbbb-0000-4000-8000-000000000002", attachments: [] }]));
  assert.deepEqual(o.snippets[0].attachments, att);
  assert.equal("attachments" in o.snippets[1], false);
  const text = JSON.stringify({ version: 1, snippets: [{ ...sn("a"), id, attachments: [...att, { name: "../x", id: "i", size: 1 }] }] });
  assert.deepEqual(parseFile(text).snippets[0].attachments, att);
  const [built] = restoreList(parseFile(text).snippets, opts);
  assert.deepEqual(built.attachments, att);
});
