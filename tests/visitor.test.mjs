import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Library } from "../js/library.js";
import { Visitor } from "../js/visitor.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const library = new Library(read("constitution"), read("changes"), read("acts"));

test("the visitor's state comes only from the visitor's own words", () => {
  assert.equal(Visitor.placeIn(["my husband beats me and have forced sex with me"]), "");
  assert.equal(Visitor.placeIn(["my husband beats me", "I dey Oshodi"]), "Lagos");
  assert.equal(Visitor.placeIn(["Police arrested me in Lagos", "sorry, I mean Kano"]), "other");
  assert.equal(Visitor.placeIn(["my landlord locked me out for Aba"]), "other");
  assert.equal(Visitor.placeIn(["my boss sacked me", "Gboko"], true), "other");
  assert.equal(Visitor.placeIn(["my boss sacked me", "thank you"], true), "");
  assert.equal(Visitor.placeIn(["my boss sacked me", "rice farm"]), "");
});

test("no Lagos law is given until the visitor names Lagos, whatever the agent guesses", () => {
  const args = { query: "husband beats wife Lagos", state: "Lagos" };
  const laws = (place) => Visitor.search(library, args, place).laws.map((l) => l.law);
  assert.ok(!laws("").concat(laws("other")).some((l) => l.includes("Lagos")));
  assert.ok(laws("").some((l) => l.startsWith("Violence Against Persons")));
  assert.ok(laws("Lagos")[0].includes("Lagos State"));
  assert.match(Visitor.search(library, args, "").ask_state, /Do not guess/);
  assert.equal(Visitor.search(library, args, "Lagos").ask_state, undefined);
  assert.equal(Visitor.refuse("Lagos Domestic Violence Law", "").ok, false);
  assert.equal(Visitor.refuse("Lagos Domestic Violence Law", "Lagos"), null);
  assert.equal(Visitor.refuse("Police Act", ""), null);
});

test("the Tenancy Law is kept from a visitor in the areas it leaves out", () => {
  for (const text of ["I live in Ikoyi and my landlord raised my rent", "my flat is on V.I, landlord wants me out", "shop rent at Apapa", "landlord in Ikeja GRA"]) {
    assert.ok(Visitor.leftOut([text]), text);
  }
  assert.ok(!Visitor.leftOut(["my landlord in Ikeja", "I have a visitor", "Section VI"].slice(0, 2)));
  const args = { query: "landlord raised my rent" };
  const found = Visitor.search(library, args, "Lagos", true);
  assert.match(found.not_held, /does not cover Apapa, Ikeja GRA, Ikoyi or Victoria Island/);
  assert.ok(!found.laws.some((l) => l.law.startsWith("Tenancy")));
  assert.ok(Visitor.search(library, args, "Lagos", false).laws.some((l) => l.law.startsWith("Tenancy")));
  assert.equal(Visitor.refuse("Lagos Tenancy Law", "Lagos", "37", true).ok, false);
  assert.equal(Visitor.refuse("Lagos Tenancy Law", "Lagos", "1", true), null);
  assert.equal(Visitor.refuse("Lagos Tenancy Law", "Lagos", "37", false), null);
});

test("an answer that forgot to ask for the state gets the question once", () => {
  const add = (asked, answer, earlier = "", place = "") => Visitor.question(asked, answer, earlier, place);
  assert.equal(add("my husband left us", "Child's Rights Act Section 14"), Visitor.QUESTION);
  assert.equal(add("my oga never pay me, wetin I go do", "Labour Act Section 15"), Visitor.PIDGIN);
  assert.equal(add("my husband left us", "Which state are you in?"), "");
  assert.equal(add("my husband left us", "Section 14", "Which state are you in?"), "");
  assert.equal(add("my husband left us in Kano", "Section 14", "", "other"), "");
  assert.equal(add("What does Section 35 say?", "It protects liberty."), "");
});
