import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Library } from "../js/library.js";
import { NextStep } from "../js/next-step.js";
import { Visitor } from "../js/visitor.js";
import { AnswerNotice } from "../site.js";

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

test("an answer gives the next step when the assistant left it out, as seen in 100 real questions", () => {
  const next = (asked, answer = "") => NextStep.of(asked, answer, Visitor.placeIn([asked]));
  assert.deepEqual(next("My sister is stranded in Libya, the person that took her there promised her work").call, ["naptip"]);
  assert.deepEqual(next("A man in Lagos keeps assaulting a small girl of 12 and we have video").call, ["dsva"]);
  assert.deepEqual(next("My uncle dey touch me, I be 14").call, ["naptip"]);
  assert.deepEqual(next("My wife beats me in Lagos", "Call DSVA on 0800 033 3333.").call, []);
  assert.deepEqual(next("Police beat me in Lagos").call, []);
  assert.equal(next("They want to beat a boy accused of stealing in our street").danger, true);
  assert.equal(next("My landlord locked me out in Lagos").help, "https://legal-aid-finder.pages.dev/#lagos/housing");
  assert.equal(next("My landlord locked me out in Lagos", "Call the Mediation Bureau: 0816 162 3237").help, "");
  assert.equal(next("My landlord locked me out in Kano").help, "");
  assert.equal(next("Can police arrest a youth corper?").help, "");
});

test("an answer does not ask again for a place already named, or end on half an offer", () => {
  assert.equal(NextStep.tidy("Do this.\n(I know you mentioned Lagos, but please confirm so I can check for free help providers).", "Lagos", false), "Do this.");
  assert.equal(NextStep.tidy("I can then check your state's law and who can help you for free.", "other", false), "");
  assert.equal(NextStep.tidy("Which state are you in? I can then check your state's law.", "", true), "Which state are you in? I can then check your state's law.");
  assert.equal(NextStep.tidy("Section 37(1): > \"an existing tenant\"", "Lagos", false), "Section 37(1): \"an existing tenant\"");
  assert.equal(NextStep.tidy("(You must pay.)", "Lagos", false), "(You must pay.)");
  assert.equal(NextStep.tidy("Say in plain words: There is one ground for divorce.", "Lagos", false), "There is one ground for divorce.");
});

test("a quote found in another section gets that section's number", () => {
  const quote = "\"it shall be unlawful for a landlord to eject a tenant from any premises pending the determination of the action.\"";
  assert.equal(AnswerNotice.rightSections(`Lagos Tenancy Law Section 4(1): ${quote}`, library), `Lagos Tenancy Law Section 37(4): ${quote}`);
  const right = "Section 35(4): \"brought before a court of law within a reasonable time\"";
  assert.equal(AnswerNotice.rightSections(right, library), right);
});

test("an answer that names 112 says what to do when nobody answers, once", () => {
  const state = {};
  assert.equal(NextStep.backup("If you are in danger now, call 112. It is free. Then rest.", state, false, "Lagos"), "If you are in danger now, call 112. It is free. If nobody answers, call 767, Lagos's own free line, or go to the nearest hospital or police station. Then rest.");
  assert.equal(NextStep.backup("Call 112. It is free.", state, false, "Lagos"), "Call 112. It is free.");
  assert.doesNotMatch(NextStep.backup("Make you call 112. E free.", {}, true, "other"), /767/);
  assert.equal(NextStep.backup("Section 112 covers it.", {}, false, ""), "Section 112 covers it.");
});

test("silence from the AI about an abused child still gets who to call and which law, as seen on the live site", () => {
  const say = (asked, place) => NextStep.words(asked, place).map((p) => p.map((x) => (Array.isArray(x) ? x[1] : x)).join("")).join("\n");
  const lagos = say("A man in Lagos keeps assaulting a small girl of 12 and we have video", "Lagos");
  for (const words of [/112/, /767/, /0800 033 3333/, /Do not send it to anyone else/, /Lagos Child's Rights Law Section 27/]) {
    assert.match(lagos, words);
  }
  const elsewhere = say("My uncle dey touch me, I be 14", "");
  assert.match(elsewhere, /627/);
  assert.match(elsewhere, /Child's Rights Act Section 31/);
  assert.doesNotMatch(elsewhere, /Lagos/);
  assert.doesNotMatch(say("How do I register a company?", ""), /112/);
  for (const act of ["Lagos Child's Rights Law 27", "Child's Rights Act 31", "Lagos Domestic Violence Law 1", "VAPP Act 28"]) {
    const [, name, number] = act.match(/^(.*) (\d+)$/);
    assert.equal(library.getActSection(name, number).ok, true, act);
  }
});
