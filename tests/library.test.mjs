// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Library } from "../js/library.js";
import { CitationLinks, CutAnswerNotice } from "../site.js";
import { GeminiProxy } from "../proxy/src/index.js";

const read = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url)));
const library = new Library(read("constitution.json"), read("changes.json"));
const cites = (list) => (list || []).map((x) => x.cite);

test("a subsection comes with the subsections that limit or define it", () => {
  assert.deepEqual(cites(library.getSection("35", "4").limits), ["Section 35(5)", "Section 35(7)"]);
  const police = cites(library.getSection("214", "2").limits);
  assert.ok(police.includes("Section 214(3)") && police.includes("Section 214(4)"));
  assert.deepEqual(library.getSection("33", "1").limits, []);
});

test("a subsection of another section is not taken for one of its own", () => {
  assert.equal(Library.namesSubsection("under subsection (4) of section 36 of this Constitution", "(4)"), false);
  assert.equal(Library.namesSubsection("under subsections (1) and (4) of this section", "(4)"), true);
});

test("the arrest question brings the capital-offence exception with it", () => {
  const found = library.search("Can the police detain me for days without taking me to court?");
  assert.equal(found.results[0].cite, "Section 35(4)");
  assert.ok(cites(found.results[0].limits).includes("Section 35(7)"));
  assert.match(found.results[0].text, /two months/);
});

test("the state police question brings the starting conditions with it", () => {
  const top = library.search("Can a state now have its own police?").results.slice(0, 3);
  assert.ok(top.some((r) => r.cite === "Section 214(3)" || cites(r.limits).includes("Section 214(3)")));
});

test("bail finds section 35 only through the word itself", () => {
  const { results } = library.search("bail");
  assert.equal(results[0].section, "35");
  for (const r of results) {
    assert.ok(r.related || /bail/i.test(r.text || r.snippet), `${r.cite} has neither the word nor a label`);
  }
});

test("a result found through a related word says which", () => {
  const first = library.search("can the police search my phone").results[0];
  assert.equal(first.section, "37");
  assert.ok(first.related.includes("telephone"));
});

test("search links to the exact subsection, and old wording to its section", () => {
  assert.equal(library.search("bail").results[0].link, "#s35-4");
  for (const r of library.search("Inspector-General of Police", 12).results.filter((x) => x.note)) {
    assert.equal(r.link, `#s${r.section}`);
  }
});

test("no section starts with words from its own title, and 105(1) is whole", () => {
  assert.match(library.getSection("105", "1").text, /^A House of Assembly shall stand dissolved/);
  assert.equal(library.getSection("241").title, "Appeals as of right from the Federal High Court or a High Court");
});

test("highlighting marks the matching words and keeps the text", () => {
  const text = "A person released on bail, or in custody.";
  const pieces = library.highlight(text, "bail");
  assert.equal(pieces.map((p) => p.text).join(""), text);
  assert.deepEqual(pieces.filter((p) => p.hit).map((p) => p.text), ["bail"]);
});

test("citations link to the subsection they name", () => {
  const link = (text) => [...text.matchAll(CitationLinks.PATTERN)].map((m) => CitationLinks.target(m[1], m[2]));
  assert.deepEqual(link("Section 35, Section 35(4), Section 35(7)(a) and Section 317A(7)"), ["#s35", "#s35-4", "#s35-7", "#s317A-7"]);
});

test("an answer that stopped early is noticed", () => {
  assert.equal(CutAnswerNotice.isCut("stop", 'It says "a State Police Service shall, within the State for which it is established'), true);
  assert.equal(CutAnswerNotice.isCut("length", "Whole sentence."), true);
  assert.equal(CutAnswerNotice.isCut("content_filter", "Whole sentence."), true);
  assert.equal(CutAnswerNotice.isCut(null, "Whole sentence."), true);
  assert.equal(CutAnswerNotice.isCut("stop", 'It says "one day".'), false);
});

test("the proxy retries a 503, and gives up after its last try", async () => {
  const run = async (statuses) => {
    let calls = 0;
    const response = await GeminiProxy.fetchWithRetry("u", {}, async () => new Response("x", { status: statuses[calls++] }), [0, 0]);
    return [response.status, calls];
  };
  assert.deepEqual(await run([200]), [200, 1]);
  assert.deepEqual(await run([503, 200]), [200, 2]);
  assert.deepEqual(await run([503, 503, 503]), [503, 3]);
  assert.deepEqual(await run([429]), [429, 1]);
});
