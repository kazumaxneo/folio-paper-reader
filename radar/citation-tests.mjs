import assert from "node:assert/strict";
import { citation, parseMarkers, numbered } from "./src/citations.mjs";

const source = {
  title: "Sequence & line <A>.",
  authors: "Test JA, Example BB.",
  journal: "Test Journal",
  date: "2026-12-01",
  doi: "https://doi.org/10.1234/eX.1",
  volume: "3",
  issue: "1",
  pages: "1–9",
  abstract: "PRIVATE",
  notes: "PRIVATE",
  summary: "PRIVATE",
};
const a = citation(source);
const b = citation({ ...source, doi: "", pmid: 88123, title: "タイトル 2" });
const c = citation({ ...source, doi: "10.1234/EX.1", journal: "Altered" });
assert.equal(a.id, c.id);
assert.notEqual(a.id, b.id);
assert.match(a.ref, /2026;3\(1\):1–9\. doi:10.1234\/eX.1/);
assert.match(b.ref, /PMID 88123$/);
assert.match(a.html, /&amp; line &lt;A&gt;/);
assert.ok(!JSON.stringify(a).includes("PRIVATE"));
const marks = parseMarkers(
  "手入力 [1] " + a.text + b.text + "\n再引用" + a.text,
);
assert.deepEqual(
  numbered(marks).sequence.map((v) => v.number),
  [1, 2, 1],
);
assert.equal(numbered(marks).refs.length, 2);
assert.throws(() => parseMarkers(a.text.slice(0, -1)));
assert.throws(() => parseMarkers("[[PR:invalid" + a.text));
assert.throws(() => numbered([{ id: a.id }]));
const earlier = new Map([
  [a.id, a.ref],
  [b.id, b.ref],
]);
assert.equal(numbered([{ id: b.id }, ...marks], earlier).refs[0].ref, b.ref);
assert.equal(numbered([{ id: a.id }], earlier).refs.length, 1);
assert.equal(numbered([], earlier).refs.length, 0);
assert.equal(
  citation({ ...source, authors: "A, B, C, D, E, F, G." }).ref.split(" et al.")
    .length,
  2,
);
console.log(
  "Word citation markers, privacy, numbering, deduplication and removal OK",
);
