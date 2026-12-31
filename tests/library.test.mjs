// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { App } from "../js/app.js";
import { Visitor } from "../js/visitor.js";
import { Library } from "../js/library.js";
import { Gap } from "../js/acts.js";
import { CitationLinks, AnswerNotice, PartnerNumbers } from "../site.js";
import { PhoneLinks } from "../js/phone-links.js";
import { GeminiProxy } from "../proxy/src/index.js";

const read = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url)));
const library = new Library(read("constitution.json"), read("changes.json"), read("acts.json"));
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
  const link = (text) => [...text.matchAll(CitationLinks.PATTERN)].map((m) => CitationLinks.target(m[2], m[3]));
  assert.deepEqual(link("Section 35, Section 35(4), Section 35(7)(a) and Section 317A(7)"), ["#s35", "#s35-4", "#s35-7", "#s317A-7"]);
});

test("an answer that stopped early is noticed", () => {
  assert.equal(AnswerNotice.isCut("stop", 'It says "a State Police Service shall, within the State for which it is established'), true);
  assert.equal(AnswerNotice.isCut("length", "Whole sentence."), true);
  assert.equal(AnswerNotice.isCut("content_filter", "Whole sentence."), true);
  assert.equal(AnswerNotice.isCut(null, "Whole sentence."), true);
  assert.equal(AnswerNotice.isCut("stop", 'It says "one day".'), false);
});

test("an answer with Sixth Alteration wording must say where it comes from", () => {
  assert.equal(AnswerNotice.needsSource("Section 214(3) (Sixth Alteration Bill, 2026, clause 16)"), true);
  assert.equal(AnswerNotice.needsSource("The Sixth Alteration... the gazetted Act has not been seen."), false);
  assert.equal(AnswerNotice.needsSource("Section 35(4)"), false);
  assert.equal(AnswerNotice.needsSource("Hello! I can explain the Sixth Alteration on state police."), false);
});

test("a rename shows only on a subsection that uses the renamed words", () => {
  assert.deepEqual(library.getSection("35", "4").later_changes, []);
  assert.equal(library.getSection("35", "7").later_changes.length, 1);
  assert.equal(library.getSection("35").later_changes.length, 1);
});

test("the search the researcher is told to use finds 214(2) with its conditions", () => {
  const hit = library.search("state police service established").results.slice(0, 3).find((r) => r.cite === "Section 214(2)");
  assert.ok(cites(hit?.limits).includes("Section 214(3)"));
});

/**
 * A stand-in for Gemini: each model gives its listed statuses in turn, after its delay.
 */
function models(script) {
  const asked = [];
  const ask = async (model, signal, neutral) => {
    asked.push(model + (neutral ? "*" : ""));
    const step = script[model].shift();
    await new Promise((resolve) => setTimeout(resolve, step.ms || 0));
    if (step.fail) {
      throw new Error("network");
    }
    return new Response(step.status === 200 ? `${model}${step.cut ? "" : ' "finish_reason":"stop"'}` : model, { status: step.status });
  };
  const run = async () => {
    const response = await GeminiProxy.firstReply(["main", "backup"], ask, 30);
    return [response.status, (await response.text()).split(" ")[0], asked.join(" ")];
  };
  return run();
}

test("the backup model answers when the main one cannot, and only then", async () => {
  GeminiProxy.LAST_TRY_DELAY_MS = 0;
  assert.deepEqual(await models({ main: [{ status: 200 }], backup: [] }), [200, "main", "main"]);
  assert.deepEqual(await models({ main: [{ status: 503 }], backup: [{ status: 200 }] }), [200, "backup", "main backup*"]);
  assert.deepEqual(await models({ main: [{ status: 429 }], backup: [{ status: 200 }] }), [200, "backup", "main backup*"]);
  assert.deepEqual(await models({ main: [{ fail: true }], backup: [{ status: 200 }] }), [200, "backup", "main backup*"]);
  // Slow: the first usable reply wins, whichever model gives it.
  assert.deepEqual(await models({ main: [{ status: 200, ms: 200 }], backup: [{ status: 200 }] }), [200, "backup", "main backup*"]);
  assert.deepEqual(await models({ main: [{ status: 200, ms: 60 }], backup: [{ status: 503 }] }), [200, "main", "main backup*"]);
  // Neither can: one last try, then the main model's own status.
  assert.deepEqual(await models({ main: [{ status: 503 }, { status: 200 }], backup: [{ status: 503 }] }), [200, "main", "main backup* main"]);
  assert.deepEqual(await models({ main: [{ status: 503 }, { status: 503 }], backup: [{ status: 503 }] }), [503, "main", "main backup* main"]);
  // Out of quota for the minute: wait, then ask both again.
  GeminiProxy.MINUTE_DELAY_MS = 0;
  assert.deepEqual(await models({ main: [{ status: 429 }, { status: 429 }], backup: [{ status: 429 }, { status: 200 }] }), [200, "backup", "main backup* main backup*"]);
  assert.equal(GeminiProxy.isDaily("GenerateRequestsPerDayPerProjectPerModel-FreeTier"), true);
  assert.equal(GeminiProxy.isDaily("GenerateRequestsPerMinutePerProjectPerModel-FreeTier"), false);
});

test("a refused signature is replaced, and the visitor's messages stay as they were", async () => {
  assert.deepEqual(await models({ main: [{ status: 400 }, { status: 200 }], backup: [] }), [200, "main", "main main*"]);
  const messages = [{ role: "user", content: "q" }, { role: "assistant", tool_calls: [{ id: "a", extra_content: { google: { thought_signature: "x" } } }] }];
  const neutral = GeminiProxy.neutralSignatures(messages);
  assert.equal(neutral[1].tool_calls[0].extra_content.google.thought_signature, GeminiProxy.NEUTRAL_SIGNATURE);
  assert.equal(messages[1].tool_calls[0].extra_content.google.thought_signature, "x");
  assert.equal(neutral[0], messages[0]);
});

test("a phone number is trusted only when it is in Legal Aid Finder's data, read after it answers", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(url);
    return new Response('{"phones": ["08059890539"], "number": "112", "minimum_wage": 70000}');
  });
  const trace = new EventTarget();
  const say = (origin) => trace.dispatchEvent(Object.assign(new Event("event"), { detail: { kind: "agent_result", origin, text: "0805 000 0000" } }));
  const partner = new PartnerNumbers({ trace });
  say("civic-library.pages.dev");
  assert.equal(asked.length, 0);
  say(PartnerNumbers.HOST);
  await partner.loading;
  assert.equal(asked.length, 2);
  const parts = PhoneLinks.parts("08059890539, 0805 000 0000, Section 112", partner.numbers).filter((p) => p.number);
  assert.deepEqual(parts.map((p) => p.known), [true, false]);
});

test("the partner is named the same in the manifest, the network and the headers", () => {
  const manifest = read("../agent-manifest.json");
  assert.deepEqual(manifest.allowed_peers, [`https://${PartnerNumbers.HOST}`]);
  const network = JSON.stringify(read("../civic_library.network.json"));
  assert.ok(network.includes(`https://${PartnerNumbers.HOST}/legal_aid_finder`));
  const headers = readFileSync(new URL("../_headers", import.meta.url), "utf8");
  for (const rule of ["connect-src", "frame-src"]) {
    assert.match(headers, new RegExp(`${rule} [^;]*https://${PartnerNumbers.HOST}`));
  }
});

test("a question about a landlord is told the library does not hold tenancy law", () => {
  for (const text of ["My landlord don lock me out for Ibadan", "Can I be evicted without notice?", "My landlord threatened me over rent"]) {
    assert.ok(Gap.of(text), text);
    assert.match(Gap.mark(text, library.searchActs(text)).not_held, /holds only the one for Lagos/);
  }
  assert.equal(Gap.of("My landlord in Surulere locked me out"), null);
  assert.equal(Gap.of("My landlord locked me out", "Lagos"), null);
  for (const text of ["My husband threw me out", "My wife evicted me from our house", "Can the police detain me?", "What is Section 43?", "My parents want to marry me off"]) {
    assert.equal(Gap.of(text), null, text);
  }
});

test("the page's note about a gap is in Pidgin when the question is", () => {
  assert.match(Gap.noteFor("My landlord don lock me out for Ibadan"), /na only Lagos own dey this library/);
  assert.match(Gap.noteFor("My landlord locked me out in Ibadan"), /holds only the one for Lagos/);
  assert.equal(Gap.noteFor("Can the police detain me?"), null);
});

test("a claim that bail is free is given as the Police's own words, not the law's", () => {
  const fix = (text, pidgin = false) => AnswerNotice.plainBail(text, {}, pidgin);
  assert.equal(fix("Police bail is free, and officers cannot make you pay money to let someone go."), AnswerNotice.BAIL);
  assert.equal(fix("Your friend's brother should be released on bail, and bail is free by law. The police must act within 24 hours."), `${AnswerNotice.BAIL} The police must act within 24 hours.`);
  assert.equal(fix("Bail na free for Naija.", true), AnswerNotice.BAIL_PIDGIN);
  assert.equal(fix("Bail suppose dey free for station.", true), AnswerNotice.BAIL_PIDGIN);
  for (const text of ["Call 112. It is free.", "They can help you for free. The station can grant bail."]) {
    assert.equal(fix(text), text);
  }
});

test("yes or no opens an answer only when that was the question", () => {
  const open = (text, asked) => AnswerNotice.plainOpening(text, asked);
  for (const asked of ["I was sacked without notice.", "I was sacked without notice. What does the law say?", "Police don hold my brother. Wetin law talk?", "How do I get a refund?"]) {
    assert.equal(open("Generally yes: your employer must give notice.", asked), "Your employer must give notice.", asked);
  }
  for (const asked of ["Can the police detain me for days?", "I was sacked without notice. Is that allowed?", "My boss sacked me, can he do that?", "Police fit hold person for five days?"]) {
    assert.equal(open("Generally no: you must be taken to court.", asked), "Generally no: you must be taken to court.", asked);
  }
  assert.equal(open("No person may be tortured.", "Tell me about torture"), "No person may be tortured.");
});

test("a visitor is told when Legal Aid Finder was declined, blocked or failed", () => {
  const tool = "legal_aid_finder";
  assert.equal(PartnerNumbers.trouble(tool, "The user declined to contact legal-aid-finder.pages.dev."), PartnerNumbers.DECLINED);
  assert.equal(PartnerNumbers.trouble(tool, "Error from tool 'legal_aid_finder': Failed to fetch"), PartnerNumbers.FAILED);
  assert.equal(PartnerNumbers.trouble(tool, "Skipped Legal Aid Finder: a limit was reached."), PartnerNumbers.FAILED);
  assert.equal(PartnerNumbers.trouble(tool, "Call the Legal Aid Council on 0805 989 0539."), "");
  assert.equal(PartnerNumbers.trouble("website_get_section", "Error from tool"), "");
});

test("too many steps is not blamed on the connection", async () => {
  const { ChatManners } = await import("../js/chat-manners.js");
  assert.equal(ChatManners.trouble("⚠️ Agent civic_librarian used all 12 of its steps on tool calls and gave no answer.").text, "This question took too many steps. Try a shorter one.");
  assert.match(ChatManners.trouble("⚠️ Could not reach https://example.org (CORS)").text, /Check your connection/);
  const google = (rest) => ChatManners.trouble(`⚠️ The AI provider at generativelanguage.googleapis.com ${rest}`).text;
  assert.match(google('refused the request (HTTP 400). It said: "Please pass a valid API key"'), /^Google did not accept your key\./);
  assert.match(google('refused the request (HTTP 403). Check the key and the model in ⚙ AI model settings. It said: "Requests from referer <empty> are blocked."'), /did not accept your key/);
  assert.match(google('has reached its limit (HTTP 429). Wait a minute and try again.'), /key has reached its limit/);
  assert.match(google('refused the request (HTTP 404). It said: "models/x is not found"'), /cannot use the model/);
  const limit = ChatManners.trouble('⚠️ The AI provider at generativelanguage.googleapis.com has reached its limit (HTTP 429). Wait. It said: "You exceeded your current quota, please check your plan."');
  assert.deepEqual([limit.said, limit.free, limit.text.includes("quota")], ["You exceeded your current quota, please check your plan.", true, false]);
  assert.match(ChatManners.trouble("⚠️ The AI provider at civic-library-proxy.civic-library.workers.dev is busy or unavailable (HTTP 503).").text, /free AI is very busy/);
  assert.doesNotMatch(ChatManners.trouble("⚠️ agent 'x' not found").text, /connection/);
});

test("a report by email does not name the laws on violence, because sent mail stays on the phone", async () => {
  const { App } = await import("../js/app.js");
  const report = (...open) => decodeURIComponent(App.reportAddress("a@b.c", ...open));
  assert.match(report("Section 35", "", "s35"), /a mistake in Section 35.*#s35/s);
  assert.doesNotMatch(report("Violence Against Persons Act Section 19", "vapp", "vapp-19"), /viol|vapp/i);
});

test("made-up quotes are taken out, and near ones lose their quotation marks", () => {
  const madeUp = '"(a) in the case of a person arrested or detained in custody upon reasonable suspicion of having committed a criminal offence, other than an offence punishable with death, within a period of one day; or"';
  const near = '"in any other case, within a period of two days or such longer period as in the circumstances may be considered by the court to be reasonable."';
  const right = '"a period of two days or such longer period as in the circumstances may be considered by the court to be reasonable"';
  const fix = (text) => AnswerNotice.withoutWrong(text, AnswerNotice.misquotes(text, library));
  assert.equal(fix(`See ${madeUp}`), `See ${AnswerNotice.REMOVED}`);
  assert.equal(fix(`The police must bring you to court. Section 35(5): ${madeUp}`), "The police must bring you to court. Section 35(5).");
  assert.equal(fix(near), near.slice(1, -1));
  assert.equal(fix(right), right);
});

test("the list of AI models leaves out what cannot answer, and puts the site's own first", async () => {
  const { ModelChoice } = await import("../js/model-choice.js");
  const host = "generativelanguage.googleapis.com";
  const data = ["models/gemini-3.8-flash", "models/gemini-embedding-2", "models/gemini-3.8-flash-tts", "models/gemini-3.5-flash-lite", "models/veo-3"].map((id) => ({ id }));
  assert.deepEqual(ModelChoice.suitable({ data }, host), ["models/gemini-3.5-flash-lite", "models/gemini-3.8-flash"]);
  assert.equal(ModelChoice.isProvider("https://civic-library-proxy.civic-library.workers.dev/v1"), false);
  assert.equal(ModelChoice.refusal(host, 400, [{ error: { message: "Bad key abc123" } }], "abc123"), `${host} did not accept this key (400). It said: "Bad key [key removed]"`);
});

test("the section that protects a child says it does not settle punishment", () => {
  const { results } = library.searchActs("my teacher beats me, I am a child").laws ? { results: library.searchActs("my teacher beats me, I am a child").laws.flatMap((law) => law.results) } : library.searchActs("my teacher beats me, I am a child");
  const eleven = results.find((x) => x.cite.startsWith("Child's Rights Act Section 11"));
  assert.match(eleven.note, /^Only for a question about ordinary punishment\. If anyone is injured.*does not name beating/s);
});

test("an answer that rests on general principles is noticed", () => {
  assert.equal(AnswerNotice.isUnbacked("Under general legal principles, a landlord cannot do this."), true);
  assert.equal(AnswerNotice.isUnbacked("E dey generally illegal to lock person out."), true);
  assert.equal(AnswerNotice.isUnbacked("Generally no: you must be taken to court within one or two days (Section 35(4))."), false);
  assert.equal(AnswerNotice.isUnbacked("Beating a child is generally not allowed. See Child's Rights Act Section 11."), false);
  assert.equal(AnswerNotice.isUnbacked('Section 6 speaks of "the common law powers of a court".'), false);
});

test("a quote that is not word for word is noticed", () => {
  const right = 'Section 34(1)(a): "no person shall be subject to torture or to inhuman or degrading treatment". It is "a period of one day ... within a radius of forty kilometres".';
  assert.deepEqual(AnswerNotice.wrongQuotes(right, library), []);
  const wrong = 'It says "accordingly no person shall be subjected to torture or to inhuman or degrading treatment."';
  assert.equal(AnswerNotice.wrongQuotes(wrong, library).length, 1);
});

test("an agent's first step must look something up, and later steps may answer", () => {
  const tool = (name) => ({ type: "function", function: { name } });
  const tools = [tool("website_get_section"), tool("render_cruse")];
  const body = (role, list = tools) => GeminiProxy.buildUpstreamBody({ messages: [{ role, content: "x" }], tools: list, tool_choice: "auto" }, "m", 10);
  assert.equal(body("user").tool_choice, "required");
  assert.deepEqual(body("user").tools.map((t) => t.function.name), ["website_get_section"]);
  assert.equal(body("tool").tool_choice, "auto");
  assert.equal(body("tool").tools.length, 2);
  assert.equal(body("user", [tool("render_cruse")]).tool_choice, "auto");
});

test("lettered paragraphs start new lines without changing a word of the law", () => {
  let split = 0;
  for (const section of library.sections) {
    for (const part of section.subsections.length ? section.subsections : [{ text: section.text }]) {
      const pieces = App.lines(part.text);
      assert.equal(pieces.map((p) => p.text).join(""), part.text);
      split += pieces.length > 1 ? 1 : 0;
    }
  }
  assert.ok(split > 100, `only ${split} provisions were split`);
  const time = library.getSection("35", "5").text;
  assert.deepEqual(App.lines(time).filter((p) => p.item).map((p) => p.text.slice(0, 3)), ["(a)", "(b)"]);
  assert.equal(App.lines("as in paragraph (a) of this subsection and paragraph (b) of it").length, 1);
});

test("a reply that breaks off is asked for again, and never passed on when a whole one exists", async () => {
  GeminiProxy.LAST_TRY_DELAY_MS = 0;
  assert.deepEqual(await models({ main: [{ status: 200, cut: true }], backup: [{ status: 200 }] }), [200, "backup", "main backup*"]);
  assert.deepEqual(await models({ main: [{ status: 200, cut: true }, { status: 200 }], backup: [{ status: 503 }] }), [200, "main", "main backup* main"]);
  assert.equal(GeminiProxy.isComplete('data: {"choices":[{"delta":{"content":"call 0800 or"},"finish_reason":null}]}'), false);
});

test("an answer that ends mid-sentence is noticed even when the model says it finished", () => {
  assert.equal(AnswerNotice.isCut("stop", "call toll-free on 0800 647 2428 or"), true);
  assert.equal(AnswerNotice.isCut("stop", "Call 0803 532 0951"), false);
});

test("the table of states holds every letter of the First Schedule's list, in its state's row", () => {
  const { before, rows, after } = JSON.parse(readFileSync(new URL("../data/states.json", import.meta.url), "utf8"));
  const letters = (text) => [...text.toLowerCase().replace(/[^a-z0-9]/g, "")].sort().join("");
  const schedule = library.schedules.find((x) => x.id === "sch-first").text;
  const table = rows.map((r) => r.state + r.areas + r.capital).join("");
  assert.equal(letters(`${before}State Local Government Areas Capital City${table}${after}`), letters(schedule));
  assert.equal(rows.length, 36);
  assert.match(rows.find((r) => r.state === "Akwa Ibom").areas, /^Abak, .*, Uyo$/);
});

test("quotation marks come off a section's name, and stay on the Constitution's words", () => {
  const same = (text) => assert.equal(CitationLinks.unquoted(text), text);
  assert.equal(CitationLinks.unquoted('under "Section 28(1)". See “Section 28(2)”.'), "under Section 28(1). See Section 28(2).");
  assert.equal(CitationLinks.unquoted('"Sections 35(4) and (5)", "Section 35(7)(a)," and "Section 35 and Section 36"'), "Sections 35(4) and (5), Section 35(7)(a), and Section 35 and Section 36");
  const named = '"Section 214(2) (Sixth Alteration Bill, 2026, clause 16)" provides: "There shall be established for each State of the Federation a State Police Service"';
  assert.match(CitationLinks.unquoted(named), /^Section 214\(2\) \(Sixth Alteration Bill, 2026, clause 16\) provides: "There/);
  assert.deepEqual(AnswerNotice.wrongQuotes(named, library), []);
  same('"subject to section 28(1) of this Constitution"');
  same('Section 35(4): "a reasonable time" under Section 35(5) means "one day"');
  same('"Section 35 of this Constitution applies"');
});

test("the consumer Act keeps the shape and the words of the gazette", () => {
  const act = library.act("FCCPA");
  assert.deepEqual(act.sections.map((s) => s.number), [...Array.from({ length: 168 }, (_, i) => String(1 + i)), "S1", "S2"]);
  for (const s of act.sections) {
    assert.ok(s.title && s.pdf_page && s.subsections.every((p) => p.text), s.number);
  }
  assert.match(act.section("132").text, /Within three months after the delivery of any goods to a consumer/);
  assert.match(act.section("167").text, /undertaking/);
});

test("consumer questions find the sections on refunds, prices and complaints", () => {
  const found = (q) => library.searchActs(q).laws[0].results.map((r) => r.cite);
  const fake = found("A shop sold me a fake phone and won't refund me");
  assert.equal(fake[0], "FCCPA Section 122");
  assert.ok(fake.includes("FCCPA Section 132(2)"));
  assert.match(found("They charged me more than the displayed price")[0], /^FCCPA Section 115/);
  assert.match(found("How do I complain?")[0], /^FCCPA Section 146/);
  assert.match(found("They refuse to give me a receipt")[0], /^FCCPA Section 118/);
  assert.match(found("I want a refund for faulty goods")[0], /^FCCPA Section 13[02]/);
  assert.equal(library.searchActs("").ok, false);
});

test("a section of the Act is read with the Act's own citation, address and gazette page", () => {
  const read = library.getActSection("FCCPA", "132", "2");
  assert.equal(read.cite, "FCCPA Section 132(2)");
  assert.equal(read.link, "#fccpa-132-2");
  assert.match(read.source_page, /FCCPA-2018\.pdf#page=\d+$/);
  assert.equal(library.getActSection("FCCPA", "169").ok, false);
  const fccpa = library.act("FCCPA");
  assert.equal(fccpa.sections.length, 168 + 2);
  assert.match(fccpa.section("29").text, /powers stated in subsection \(3\) \(c\), \(d\) and \(e\) of this section/);
  assert.match(fccpa.section("69").text, /a fine not exceeding ₦5,000,000\.00 or both the fine and imprisonment/);
  assert.match(fccpa.section("107").text, /attempt to influence or conspire to influence upward/);
  assert.match(fccpa.section("167").text, /“dealer” means a person who buys goods or services for resale;/);
  assert.equal(library.getActSection("CAMA", "1").ok, false);
});

test("a citation links to the law it names", () => {
  CitationLinks.acts = library.acts;
  const link = (text) => [...text.matchAll(CitationLinks.PATTERN)].map((m) => CitationLinks.addressOf(m, CitationLinks.lawOf(m, text)));
  assert.deepEqual(link("FCCPA Section 122 and Section 132(2). Section 36(1) of the Constitution."), ["#fccpa-122", "#fccpa-132-2", "#s36-1"]);
  assert.deepEqual(link("Section 122 of the Federal Competition and Consumer Protection Act, 2018"), ["#fccpa-122"]);
  assert.deepEqual(link("The FCCPA protects you. See Section 131(1)."), ["#fccpa-131-1"]);
  assert.deepEqual(link("Section 35(4)"), ["#s35-4"]);
  assert.deepEqual(link("Section 66 of the Evidence Act"), [""]);
  assert.deepEqual(link("Police Act Section 35(2) and Section 62(1), then Anti-Torture Act Section 7(1)."), ["#police-35-2", "#police-62-1", "#torture-7-1"]);
  assert.deepEqual(link("Section 36 of the Nigeria Police Act, 2020 and Section 35(4) of the Constitution"), ["#police-36", "#s35-4"]);
  assert.deepEqual(link("The Police Act says so in Section 35(2). The Anti-Torture Act adds Section 7(1)."), ["#police-35-2", "#torture-7-1"]);
  for (const act of library.acts) {
    // Not every law starts at Section 1: the library holds only part of one.
    const { number } = act.sections[1];
    assert.deepEqual(link(`${act.short} Section ${number}`), [`#${act.id}-${number}`]);
  }
  assert.deepEqual(link("Child’s Rights Act Section 28(1) and Section 21 of the Child's Right Act"), ["#child-28-1", "#child-21"]);
  assert.deepEqual(link("Lagos Domestic Violence Law Section 2(1) and Section 15 of the Lagos State Protection Against Domestic Violence Law"), ["#lagos-2-1", "#lagos-15"]);
  assert.deepEqual(link("Lagos Child's Rights Law Section 20, Section 27 of the Child's Rights Law of Lagos State, and Child's Rights Act Section 21"), ["#lagoschild-20", "#lagoschild-27", "#child-21"]);
  assert.deepEqual(link("Lagos State Child’s Rights Law Section 10(1)"), ["#lagoschild-10-1"]);
  assert.deepEqual(link("Lagos Child's Rights Law Schedule 1, paragraph 2"), ["#lagoschild-S1"]);
  assert.deepEqual(link("The Second Schedule and Schedule 4"), [""]);
  assert.deepEqual(link("Lagos Child's Rights Law Schedule 1 Section 3(1)(b) and Section 3(2). Lagos Child's Rights Law Section 13(2)"), ["#lagoschild-S1", "", "", "#lagoschild-13-2"]);
  assert.deepEqual(link("Section 1 of Schedule 1 to the Lagos Child's Rights Law"), ["", "#lagoschild-S1"]);
  assert.deepEqual(link("VAPP Act Section 19(1) and Section 28 of the Violence Against Persons (Prohibition) Act"), ["#vapp-19-1", "#vapp-28"]);
  assert.deepEqual(link("Freedom of Information Act, 2011 Section 4, FOI Act Section 20 and Section 34(1) of the Nigeria Data Protection Act"), ["#foi-4", "#foi-20", "#ndpa-34-1"]);
  assert.equal(CitationLinks.unescaped('Section 21: \\"No person\\" and \\\\"valid\\\\"'), 'Section 21: "No person" and "valid"');
  assert.equal(CitationLinks.unquoted('See "FCCPA Section 122".'), "See FCCPA Section 122.");
  CitationLinks.acts = [];
});

test("the Police Act and the Anti-Torture Act keep the shape and the words of the certified copies", () => {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const police = library.act("Police Act");
  assert.deepEqual(police.sections.map((s) => s.number), [...range(1, 142), "S1"]);
  assert.match(police.section("7").text, /shall hold office for four years\./);
  assert.match(police.section("108").text, /a fine not exceeding ₦10,000\./);
  assert.match(police.section("S1").text, /\(i\) The Inspector-General of Police;/);
  assert.equal(police.section("S1").text.match(/\((?:x{0,2}(?:ix|iv|v?i{0,3}))\) /g).length, 26);
  assert.match(library.getActSection("Police Act", "18").note, /18\(8A\)/);
  assert.equal(library.getActSection("Police Act", "36").note, undefined);
  const top = (query) => library.searchActs(query).laws.find((l) => l.law === "Nigeria Police Act, 2020").results[0].section;
  assert.equal(top("I want to complain about a police officer"), "133");
  assert.equal(top("How long can the IGP serve?"), "7");
  assert.equal(top("Can a police officer run a business?"), "95");
  assert.ok(["120", "124"].includes(top("What can a traffic warden do?")));
  assert.equal(police.section("36").text, "A person shall not be arrested in place of a suspect.");
  assert.equal(police.section("32").subsections[1].text, "A person shall not be arrested merely on a civil wrong or breach of contract.");
  const torture = library.act("Anti-Torture Act");
  assert.deepEqual(torture.sections.map((s) => s.number), range(1, 14));
  assert.match(torture.section("9").text, /not exceeding 25 years/);
  assert.equal(library.getActSection("Anti-Torture Act", "5", "1").part, "");
});

test("the Labour Act keeps its words, and says who it covers", () => {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const labour = library.act("Labour Act");
  assert.deepEqual(labour.sections.map((s) => s.number), [...range(1, 92), "S1"]);
  assert.match(labour.section("11").text, /\(d\) one month, where the contract had continued for five years or more\./);
  assert.match(labour.section("54").text, /not less than fifty per cent of the wages/);
  assert.match(labour.section("91").text, /persons exercising administrative, executive, technical or professional functions/);
  const work = (query) => library.searchActs(query, 3).laws.find((l) => l.law === "Labour Act").results.map((r) => r.section);
  assert.ok(work("an agent wants to take me to work abroad").some((n) => Number(n) >= 23 && Number(n) <= 48));
  assert.deepEqual(library.searchActs("If I report my boss to the labour officer, will he know it was me?", 1).laws.map((l) => l.law + " " + l.results[0].section), ["Labour Act 77"]);
  assert.equal(work("tricked into working abroad")[0], "45");
  assert.ok(work("I was sacked without notice").includes("11"));
  assert.ok(work("they have not paid my salary").some((n) => ["1", "15", "81"].includes(n)));
  assert.match(labour.section("77").text, /absolutely confidential the source of any complaint/);
  assert.match(library.getActSection("Labour Act", "11", "2").who_it_covers, /manual or clerical work/);
  assert.match(library.searchActs("I was sacked without notice").laws[0].who_it_covers, /manual or clerical work/);
  assert.match(library.getActSection("Labour Act", "59").note, /Child's Rights Act/);
  assert.equal(library.getActSection("Labour Act", "11").note, undefined);
  assert.equal(labour.noteFor("91"), undefined);
  assert.match(library.getActSection("Labour Act", "59").note, /See Child's Rights Act Section 28\.$/);
  assert.match(library.getActSection("Labour Act", "91").definition, /^“worker” means .*technical or professional functions/);
  const first = (q) => library.searchActs(q).laws[0].results.map((r) => r.section);
  assert.equal(first("I was sacked without notice")[0], "11");
  assert.ok(first("my boss has not paid my salary for three months").includes("15"));
  assert.ok(first("maternity leave when pregnant").includes("54"));
  assert.ok(first("sick leave").includes("16"));
  assert.ok(first("can my employer deduct money from my salary").includes("5"));
});

test("the Child's Rights Act keeps its words, and says the state's own version applies", () => {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const child = library.act("Child’s Rights Act");
  assert.deepEqual(child.sections.map((s) => s.number), range(1, 278));
  assert.match(child.section("21").text, /^No person under the age of 18 years is capable of contracting a valid marriage/);
  assert.match(child.section("28").text, /\(d\) employed as a domestic help outside his own home or family environment\./);
  assert.match(child.section("277").text, /“child” means, a person under the age of eighteen years;/);
  assert.match(library.getActSection("Child's Rights Act", "21").who_it_covers, /check your state's law\.$/);
  const first = (q) => library.searchActs(q).laws.find((l) => l.law.startsWith("Child")).results.map((r) => r.section);
  assert.equal(first("child marriage of a 15 year old girl")[0], "21");
  assert.ok(first("house help is 12 years old").slice(0, 3).includes("28"));
  assert.ok(first("my son was arrested by police he is 14").includes("211"));
  assert.ok(first("who gets custody after divorce").includes("69"));
  assert.ok(first("girl expelled from school because she is pregnant").includes("15"));
  assert.equal(library.booksFor("Is my child a Nigerian citizen")[0], library);
});

test("the Freedom of Information Act is whole, with the page the signed copy lacks", () => {
  const foi = library.act("FOI Act");
  assert.deepEqual(foi.sections.map((s) => s.number), Array.from({ length: 32 }, (_, i) => String(i + 1)));
  assert.match(foi.section("4").text, /within 7 days after the application is received/);
  assert.match(foi.section("20").text, /within 30 days after the public institution denies/);
  assert.match(foi.section("27").text, /\(a\) a violation of any law, rule or regulation/);
  assert.match(library.getActSection("FOI Act", "1").who_it_covers, /applies in every state/);
  const first = (q) => library.searchActs(q).laws[0].results.map((r) => r.section);
  assert.ok(first("how long do they have to answer my FOI request").includes("4"));
  assert.ok(first("what does an FOI request cost").includes("8"));
  assert.ok(first("ministry refused my request for documents").includes("7"));
});

test("the Data Protection Act keeps its words, and finds the right that fits", () => {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const data = library.act("Data Protection Act");
  assert.deepEqual(data.sections.map((s) => s.number), [...range(1, 66), "S1"]);
  assert.match(data.getSection("Schedule 1", "3").text, /^3\. The quorum at a meeting of the Council/);
  assert.doesNotMatch(data.getSection("Schedule 1", "3").text, /4\. The quorum/);
  assert.equal(data.section("26").subsections[2].text, "Silence or inactivity of the data subject shall not constitute consent.");
  assert.match(data.section("40").text, /within 72 hours of becoming aware of a breach/);
  assert.ok(!data.sections.some((s) => /No\. 37 A|A 7\d\d/.test(s.text)));
  const first = (q) => library.searchActs(q).laws[0].results.map((r) => r.section);
  assert.equal(first("stop spam messages")[0], "36");
  assert.equal(first("how do I get a company to delete my data")[0], "34");
  assert.equal(first("can I sue for a data breach")[0], "51");
  assert.equal(first("who do I complain to about my personal data")[0], "46");
});

test("the Violence Against Persons Act is whole, says where it applies, and says whom to call", () => {
  const vapp = library.act("VAPP Act");
  assert.deepEqual(vapp.sections.map((s) => s.number), Array.from({ length: 48 }, (_, i) => String(i + 1)));
  assert.match(vapp.section("1").text, /\(b\) in all other cases, to a minimum of 12 years imprisonment without an option of fine/);
  assert.match(vapp.section("19").subsections[0].text, /not exceeding 3 years or to a fine not exceeding N200,000\.00 or both\.$/);
  assert.match(vapp.section("24").text, /not exceeding N1,000,000\.00 or both/);
  assert.equal(vapp.section("47").text, "This Act applies only to the Federal Capital Territory, Abuja.");
  assert.match(vapp.pageUrl(vapp.section("32")), /556d5eb14\.pdf#page=15$/);
  assert.match(vapp.pageUrl(vapp.section("33")), /556d5f574\.pdf#page=1$/);
  assert.match(library.getActSection("VAPP Act", "19").who_it_covers, /only in the Federal Capital Territory/);
  const search = (q) => library.searchActs(q).laws;
  const first = (q) => search(q).find((l) => l.law.startsWith("Violence")).results.map((r) => r.section);
  assert.match(search("my husband beats me")[0].urgent, /call 112/);
  assert.deepEqual(search("my husband beats me in Abuja").map((l) => l.law), [vapp.name]);
  assert.equal(first("my husband beats me")[0], "19");
  assert.equal(first("my husband threw me out of the house")[0], "9");
  assert.equal(first("how do I get a protection order")[0], "28");
  assert.equal(first("does the VAPP act apply in Lagos")[0], "47");
  assert.ok(first("my ex keeps following me and calling me").includes("17"));
  assert.ok(library.booksFor("police beat my husband").some((b) => b.id === "police"));
});

test("the Lagos law is whole, and answers for Lagos only", () => {
  const lagos = library.act("Lagos Domestic Violence Law");
  assert.deepEqual(lagos.sections.map((s) => s.number), Array.from({ length: 19 }, (_, i) => String(i + 1)));
  assert.match(lagos.section("2").text, /within 72 hours submit the application/);
  assert.match(lagos.section("5").text, /may not be less than 8 days after service/);
  assert.match(lagos.section("15").text, /a fine of N100,000 or imprisonment for a period not exceeding five years/);
  assert.match(library.getActSection("Protection Against Domestic Violence Law of Lagos State", "18").definition, /house maids, domestic servants or staff/);
  const laws = (q, state = "") => library.searchActs(q, 5, state).laws.map((l) => l.law.split(" ")[0]);
  const q = "my husband beats me";
  assert.deepEqual(laws(q, "Lagos"), ["Protection"]);
  assert.deepEqual(laws(`${q}, I live in Ikeja`), ["Protection"]);
  assert.deepEqual(laws(q, "Abuja"), ["Violence"]);
  assert.deepEqual(laws(q, "Kano"), ["Violence"]);
  assert.deepEqual(laws(q), ["Violence", "Protection"]);
  assert.deepEqual(laws("I was sacked in Lagos without notice"), ["Labour"]);
  const first = (words) => library.searchActs(words, 5, "Lagos").laws.find((l) => l.law.startsWith("Protection")).results.map((r) => r.section);
  assert.ok(first(q).some((n) => ["1", "18"].includes(n)));
  assert.ok(first("how do I get a protection order").includes("2"));
  assert.ok(first("he broke the protection order").includes("15"));
  assert.ok(first("which court for domestic violence").includes("12"));
});

test("the Lagos law on children stands in for the federal Act in Lagos only", () => {
  const lagos = library.act("Lagos Child's Rights Law");
  assert.equal(lagos.section("20").text, "A child will not be capable of contracting a valid marriage. Accordingly, a marriage so contracted will be null and void and of no effect whatsoever.");
  assert.match(lagos.section("210").text, /section 27 of this Law will be guilty of an offence and liable on conviction to imprisonment for life/);
  const laws = (q, state = "") => library.searchActs(q, 5, state).laws.map((l) => l.law);
  const q = "can a 15 year old be married off";
  const has = (list, name) => list.some((l) => l.startsWith(name));
  assert.ok(has(laws(q, "Lagos"), "Child's Rights Law of Lagos") && !has(laws(q, "Lagos"), "Child's Rights Act"));
  assert.ok(has(laws(q, "Kano"), "Child's Rights Act") && !has(laws(q, "Kano"), "Child's Rights Law"));
  assert.ok(has(laws(q), "Child's Rights Act") && !has(laws(q), "Child's Rights Law"));
  const first = (words, n) => assert.ok(library.searchActs(words, 5, "Lagos").laws.find((l) => l.law.startsWith("Child's Rights Law")).results.slice(0, 3).some((r) => n.includes(r.section)), words);
  first(q, ["20", "21"]);
  first("my teacher beats me at school", ["10"]);
  first("can my child sell things on the street", ["26"]);
  first("police arrested my 14 year old son", ["197", "198"]);
  first("who gets custody of my child after divorce", ["62", "64", "65"]);
  first("the father does not pay for his child", ["13", "62"]);
  first("does my child have a right to go to school", ["14"]);
  first("a man slept with a 14 year old girl", ["27"]);
  first("how do I adopt a child", ["115", "116", "118", "119", "120", "121"]);
  first("who can foster a child", ["92", "93", "94", "95", "96", "97"]);
  first("a child is in danger and needs protection now", ["37", "38", "39", "41"]);
  first("can the court order a paternity test for my child", ["57", "58", "59"]);
  assert.equal(lagos.sections.length, 263 + 11);
  first("the father refuses to pay for the upkeep of his child", ["13", "62", "S1"]);
  const one = library.getActSection("Lagos Child's Rights Law", "Schedule 1", "2");
  assert.equal(one.cite, "Lagos Child's Rights Law Schedule 1, paragraph 2");
  assert.match(one.text, /^2\.\n\(1\) If on an application by a person who has attained the age of eighteen/);
  assert.match(library.getActSection("Lagos Child's Rights Law", "Schedule 1").note, /its text is cut/);
  assert.equal(library.getActSection("Lagos Child's Rights Law", "Schedule 12").ok, false);
  assert.equal(library.getActSection("Labour Act", "Schedule 2").ok, false);
  assert.deepEqual(lagos.section("207").subsections.at(-1), { label: "", text: "(2) In this section, a ‘‘fit and proper person’’ includes an appropriate authority." });
  assert.deepEqual(lagos.section("116").chapter, { number: "", title: "Adoption", range: "115 to 135" });
  assert.match(lagos.getSection("10").note, /ordinary punishment/);
  assert.match(lagos.getSection("20").note, /is a crime.* See Lagos Child's Rights Law Section 10\./);
});

test("a quote may leave out a list's letters, and nothing else", () => {
  const wrong = (quote) => AnswerNotice.wrongQuotes(`"${quote}"`, library).length;
  assert.equal(wrong("an order requiring either or both parents of a child— to make to the applicant for the benefit of the child"), 0);
  assert.equal(wrong("an order requiring the father of a child— to make to the applicant for the benefit of the child"), 1);
});

test("each Act's next step names sections it has", () => {
  for (const act of library.acts.filter((a) => a.next)) {
    const cited = [...act.next.matchAll(/Sections? (\d+)(?:\(\d+\))?(?: and (\d+))?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
    assert.ok(cited.length && cited.every((n) => act.section(n)), act.short);
    assert.equal(act.search("complain").what_next, act.next);
  }
});

test("questions about the police find the rule, and only the laws on the subject", () => {
  const found = (q) => library.searchActs(q).laws.map(({ law, results }) => [law, results.map((r) => r.cite)]);
  const first = (q, law = "Nigeria Police Act, 2020") => found(q).find(([name]) => name === law)[1];
  assert.ok(first("Can the police arrest my brother in place of me?").includes("Police Act Section 36"));
  assert.ok(first("Police arrested me because I owe money on a contract").includes("Police Act Section 32(2)"));
  assert.ok(first("How do I complain about a police officer?").some((c) => /Section 13[134]/.test(c)));
  assert.ok(first("Police beat me to confess", "Anti-Torture Act, 2017").some((c) => /Section [24]/.test(c)));
  assert.deepEqual(found("The shop refused a refund").map(([law]) => law), ["Federal Competition and Consumer Protection Act, 2018"]);
  assert.deepEqual(library.booksFor("arrested by police").map((b) => b.id || "constitution"), ["constitution", "police"]);
  assert.deepEqual(library.booksFor("fake phone refund").map((b) => b.id || "constitution"), ["fccpa", "constitution"]);
});

test("the Lagos Tenancy Law keeps its words, says where it applies, and finds the rule that fits", () => {
  const law = library.act("Lagos Tenancy Law");
  assert.deepEqual(law.sections.map((s) => s.number), Array.from({ length: 49 }, (_, i) => String(i + 1)));
  assert.match(law.section("13").text, /\(b\) one \(1\) month’s notice for a monthly tenant; .*\(e\) six months notice for a yearly tenant/);
  assert.match(law.section("44").text, /attempts to forcibly eject or forcibly ejects a tenant/);
  assert.match(law.section("4").text, /new or would be tenant rent in excess of one \(1\) year/);
  assert.match(law.scope.text, /does not cover Apapa, Ikeja GRA, Ikoyi or Victoria Island/);
  assert.match(library.getActSection("Lagos Tenancy Law", "25").note, /substantial repair/);
  const first = (query) => library.searchActs(query, 4, "Lagos").laws.find((l) => l.law.startsWith("Tenancy")).results.map((r) => r.section);
  for (const [query, section] of [["how many months quit notice should my landlord give me", "13"], ["my landlord locked me out of my flat", "44"], ["landlord wants to throw me out", "44"],
    ["my landlord increased my rent by 100 percent", "37"], ["landlord is asking for two years rent in advance", "4"], ["landlord refused to give me receipt for my rent", "5"],
    ["agent is asking for agency fee and agreement fee on the rent", "11"], ["landlord cut my light because of rent", "8"], ["who should repair the leaking roof, landlord or tenant", "8"],
    ["my landlord refused to collect my rent", "29"], ["my tenant owes me rent for eight months", "13"], ["can a landlord seize my property over rent", "8"], ["caution fee refund from my landlord", "10"]]) {
    assert.ok(first(query).slice(0, 3).includes(section), `${query}: ${first(query)}`);
  }
  assert.ok(!library.searchActs("landlord locked me out in Kano").laws.some((l) => l.law.startsWith("Tenancy")));
});

test("marriage and divorce questions reach the Matrimonial Causes Act, which leaves out customary and Muslim marriages", () => {
  const act = library.act("Matrimonial Causes Act");
  assert.equal(act.sections.length, 115 + 3);
  const sections = (query) => library.searchActs(query).laws.find((l) => l.law === "Matrimonial Causes Act")?.results.map((r) => r.section) || [];
  assert.equal(sections("I want to divorce my husband")[0], "15");
  assert.equal(sections("who gets custody of the children after divorce")[0], "71");
  assert.equal(sections("who keeps the house after divorce")[0], "72");
  assert.equal(sections("my husband married another woman after our court wedding")[0], "3");
  assert.deepEqual(sections("my husband beats me"), []);
  assert.match(library.getActSection("Matrimonial Causes Act", "114", "6").text, /Muslim rites or with any customary law/);
  assert.match(library.getActSection("Matrimonial Causes Act", "15").who_it_covers, /does not apply to a Muslim or customary marriage/);
  assert.match(library.getActSection("Matrimonial Causes Act", "15", "2").text, /at least three years immediately preceding/);
});

test("noise in Lagos is answered from its own law, and elsewhere the library says it does not hold one", () => {
  const laws = (query, place) => Visitor.search(library, { query }, place, false).laws;
  const lagos = laws("church uses speakers all night in Lagos", "Lagos");
  assert.match(lagos[0].law, /^Environmental Management/);
  assert.equal(lagos[0].results[0].section, "177");
  assert.ok(!laws("church uses speakers all night in Kano", "other").some((l) => l.law.startsWith("Environmental")));
  assert.equal(Gap.of("noise from a church in Kano").law, "environment law, on noise");
  assert.equal(Gap.of("noise from a church in Lagos"), null);
  assert.match(library.getActSection("Lagos Environment Law", "132", "1").text, /complaint made by any person/);
  assert.equal(library.searchActs("my boss refused to pay me").laws.some((l) => l.law.startsWith("Environmental")), false);
});

test("injury at work and pension questions reach the laws that cover every employee, managers too", () => {
  const first = (query) => library.searchActs(query).laws[0];
  assert.match(first("I fell at work and broke my leg will they pay me").law, /^Employee's Compensation/);
  assert.equal(first("I had an accident on my way to work").results[0].cite, "Employee's Compensation Act Section 7(2)");
  assert.equal(first("my company deducts pension but does not pay it into my PFA").results[0].section, "11");
  assert.equal(first("can I withdraw my pension I lost my job").results[0].cite, "Pension Reform Act Section 7(2)");
  assert.ok(!library.searchActs("my boss sacked me without notice").laws.some((l) => /Pension|Compensation/.test(l.law)));
  assert.match(library.getActSection("Pension Reform Act", "11", "3").text, /7 working days/);
  assert.match(library.getActSection("Employee's Compensation Act", "4", "1").text, /within 14 days/);
  assert.match(library.getActSection("Employee's Compensation Act", "7", "2").note, /^The company does not pay this money itself/);
  assert.match(library.getActSection("Lagos Environment Law", "132", "7").note, /five days/);
});
