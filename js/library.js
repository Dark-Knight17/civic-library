// The civic library's data and rules: the Constitution's text, search, sections,
// schedules and the change log. It reads no page and changes nothing, so the page
// (js/app.js), the assistant's actions (site-actions.js) and other sites' calls
// (bridge/bridge-actions.js) all use this one module and give the same answers.

import { Act } from "./acts.js";

/**
 * Words that carry no meaning for search.
 */
const STOPWORDS = new Set((
  "a an and are as at be been by can could do does for from had has have he her his how i if in into is it its " +
  "me my no not of on or our shall should so than that the their them then there these they this those to was " +
  "we were now own what when where which who whom why will with would you your any all such other may person persons " +
  "section sections subsection constitution nigeria nigerian federal republic government"
).split(" "));

/**
 * Everyday words people use, mapped to the words the Constitution uses for them.
 * Keys and values are stems, as stem() returns them.
 */
const PLAIN_WORDS = {
  police: ["police", "arrest", "detain", "detention", "custody"],
  arrest: ["arrest", "detain", "detention", "custody"],
  detain: ["detain", "detention", "arrest", "custody"],
  jail: ["detention", "imprisonment", "custody", "prison"],
  prison: ["imprisonment", "detention", "prison"],
  phone: ["telephone", "correspondence", "communication", "privacy"],
  privacy: ["privacy", "private", "correspondence", "home", "telephone"],
  house: ["home", "property", "premise"],
  search: ["search", "privacy", "home"],
  protest: ["assembly", "assemble", "association", "peaceful"],
  rally: ["assembly", "assemble", "peaceful"],
  union: ["association", "trade", "union"],
  speech: ["expression", "opinion", "press", "information"],
  press: ["press", "expression", "media", "newspaper"],
  journalist: ["press", "media", "expression", "information"],
  religion: ["religion", "conscience", "thought", "belief"],
  church: ["religion", "worship"],
  mosque: ["religion", "worship"],
  tribe: ["ethnic", "community", "origin", "discrimination"],
  ethnic: ["ethnic", "community", "origin", "discrimination"],
  women: ["sex", "discrimination"],
  woman: ["sex", "discrimination"],
  gender: ["sex", "discrimination"],
  discriminate: ["discrimination", "disability", "sex", "ethnic"],
  disabled: ["disability", "disabled"],
  land: ["immovable", "property", "acquisition", "land"],
  property: ["property", "immovable", "acquisition"],
  compensation: ["compensation", "acquisition", "apology"],
  lawyer: ["practitioner", "counsel"],
  trial: ["trial", "hearing", "court", "tribunal"],
  torture: ["torture", "inhuman", "degrading", "dignity"],
  beat: ["torture", "inhuman", "degrading", "dignity"],
  beaten: ["torture", "inhuman", "degrading", "dignity"],
  slap: ["torture", "inhuman", "degrading", "dignity"],
  confess: ["torture", "silent"],
  slavery: ["slavery", "servitude", "forced", "labour"],
  kill: ["life", "death", "force"],
  death: ["life", "death", "sentence"],
  move: ["movement", "reside"],
  travel: ["movement", "passport", "leave", "enter"],
  vote: ["vote", "election", "electoral", "register"],
  election: ["election", "electoral", "vote", "candidate"],
  president: ["president"],
  governor: ["governor"],
  impeach: ["removal", "misconduct", "impeachment"],
  immunity: ["immunity", "proceeding"],
  emergency: ["emergency", "proclamation"],
  job: ["employment", "work", "labour"],
  work: ["work", "employment", "labour"],
  wage: ["wage", "living"],
  school: ["education", "educational"],
  education: ["education", "educational"],
  health: ["health", "medical"],
  food: ["food", "security"],
  citizen: ["citizenship", "citizen"],
  passport: ["passport", "citizenship", "movement"],
  marry: ["married", "marriage", "spouse"],
  marriage: ["married", "marriage", "spouse"],
  tax: ["tax", "taxation", "revenue"],
  money: ["revenue", "fund", "account"],
  state: ["state"],
  local: ["local", "council"],
  court: ["court", "tribunal", "judicial"],
  take: ["acquisition", "acquire", "compulsorily", "possession"],
  seize: ["acquisition", "compulsorily", "possession", "forfeiture"],
  become: ["qualification", "qualified", "elect"],
  qualify: ["qualification", "qualified", "elect"],
  eligible: ["qualification", "qualified", "elect"],
  contest: ["qualification", "elect", "candidate"],
  age: ["age", "attain", "year"],
  amend: ["alteration", "alter"],
  amendment: ["alteration", "alter"],
  change: ["alteration", "alter"],
  rights: ["right", "fundamental"],
  right: ["right", "fundamental"],
  refund: ["refund", "return"],
  fake: ["mislead", "false", "deceptive", "defective"],
  faulty: ["defective", "defect", "quality"],
  broken: ["defective", "defect", "failed"],
  damag: ["defective", "defect", "damage"],
  expir: ["unsafe", "hazard", "defective"],
  receipt: ["record", "transaction"],
  shop: ["supplier"],
  seller: ["supplier"],
  sold: ["supplied", "supplier"],
  bought: ["purchase", "delivery"],
  buy: ["purchase"],
  overcharge: ["price", "displayed", "higher"],
  overcharg: ["price", "displayed", "higher"],
  advert: ["advertisement", "representation", "mislead"],
  warranty: ["warranty", "guarantee"],
  guarantee: ["guarantee", "warranty"],
  complain: ["complaint", "enforce"],
  prove: ["proof", "onus"],
  prov: ["proof", "onus"],
  service: ["services"],
  price: ["prices"],
};

/**
 * The Acts that altered the 1999 Constitution, in order. The base text includes the
 * first five; later ones are in data/changes.json.
 */
const ALTERATIONS = ["First Alteration", "Second Alteration", "Third Alteration", "Fourth Alteration", "Fifth Alteration"];

/**
 * The longest text get_section returns at once. Longer sections are cut, with a note
 * to ask for one subsection.
 */
const MAX_TEXT = 6000;

/**
 * How many search results carry their full text and limits, so an agent need not read them
 * again, and the longest text one of them, or one limit, may carry.
 */
const FULL_TEXT_RESULTS = 3;
const MAX_RESULT_TEXT = 2000;

/**
 * Cut a word down to a simple stem, so "arrested", "arrests" and "arrest" match.
 *
 * :param word: A lower-case word.
 * :return: Its stem.
 */
function stem(word) {
  if (word.length <= 4) {
    return word;
  }
  for (const end of ["ations", "ation", "ings", "ing", "ies", "ied", "ed", "es", "s"]) {
    if (word.endsWith(end) && word.length - end.length >= 3) {
      const base = word.slice(0, -end.length);
      if (end === "ies" || end === "ied") {
        return base + "y";
      }
      return base;
    }
  }
  return word;
}

/**
 * Split text into search stems, leaving out words that carry no meaning.
 *
 * :param text: Any text.
 * :return: The list of stems.
 */
function tokens(text) {
  return (String(text).toLowerCase().match(/[a-z][a-z'-]*|\d+[a-z]?/g) || [])
    .map((w) => w.replace(/'s$/, "").replace(/['-]/g, ""))
    .filter((w) => w && !STOPWORDS.has(w))
    .map(stem);
}

/**
 * Write a section number in the library's own form, such as "35" or "16A".
 *
 * :param value: A number as a visitor or agent wrote it, such as "s. 35", "Section 16a".
 * :return: The normalised number, or "" when there is none.
 */
function sectionNumber(value) {
  const match = String(value || "").match(/(\d+)\s*([a-z])?/i);
  return match ? match[1] + (match[2] || "").toUpperCase() : "";
}

/**
 * The Constitution's text and the change log, with search over them.
 *
 * Create it with Library.load(), which fetches the data files once per page.
 */
export class Library {
  /**
   * Where the data files are, next to this module's folder.
   */
  static CONSTITUTION_URL = new URL("../data/constitution.json", import.meta.url).href;
  static CHANGES_URL = new URL("../data/changes.json", import.meta.url).href;
  static ACTS_URL = new URL("../data/acts.json", import.meta.url).href;

  /**
   * The one loading promise, so the page, the actions and the bridge share one copy.
   */
  static loading = null;

  /**
   * Fetch the data files and build the library, once.
   *
   * :return: A promise of the Library.
   */
  static load() {
    if (!Library.loading) {
      Library.loading = Promise.all([
        fetch(Library.CONSTITUTION_URL).then(Library.json),
        fetch(Library.CHANGES_URL).then(Library.json),
        fetch(Library.ACTS_URL).then(Library.json),
      ]).then((files) => new Library(...files));
      // A failed load may be tried again later, such as after the network comes back.
      Library.loading.catch(() => {
        Library.loading = null;
      });
    }
    return Library.loading;
  }

  /**
   * Read a fetch response as JSON, or fail with its status.
   *
   * :param response: The fetch response.
   * :return: A promise of the parsed JSON.
   */
  static json(response) {
    if (!response.ok) {
      throw new Error(`Could not load ${response.url} (${response.status}).`);
    }
    return response.json();
  }

  /**
   * Build the search index from the parsed data.
   *
   * :param constitution: The parsed data/constitution.json.
   * :param changes: The parsed data/changes.json.
   * :param acts: The parsed data/acts.json.
   */
  constructor(constitution, changes, acts = {}) {
    this.acts = (acts.acts || []).map((data) => new Act(data));
    this.source = constitution.source;
    // An Act's own meanings for everyday words, before PLAIN_WORDS. An empty one leaves the word out.
    this.plainWords = new Map(Object.entries(constitution.plainWords || {}).map(([word, meanings]) => [stem(word), meanings]));
    this.sections = constitution.sections;
    this.schedules = constitution.schedules;
    this.changes = (changes.changes || []).map((c) => ({ ...c, short: Library.shortName(c) }));
    this.byNumber = new Map(this.sections.map((s) => [s.number, s]));
    this.newSections = this.collectNewSections();
    this.buildIndex();
  }

  /**
   * The sections that later changes substitute or insert, as section objects the reader
   * and search can use. Each has a "version" naming the change and clause it comes from.
   *
   * :return: A Map of section number to section.
   */
  collectNewSections() {
    const found = new Map();
    for (const change of this.changes) {
      for (const clause of change.clauses || []) {
        const ns = clause.new_section;
        if (!ns) {
          continue;
        }
        const old = this.byNumber.get(ns.number);
        // An inserted section sits in the same chapter and part as the section before it.
        const neighbour = old || this.byNumber.get(String(parseInt(ns.number, 10)));
        found.set(ns.number, {
          number: ns.number,
          title: ns.title,
          chapter: neighbour?.chapter || null,
          part: neighbour?.part || null,
          subsections: ns.subsections,
          text: ns.subsections.map((p) => `${p.label} ${p.text}`.trim()).join(" "),
          alterations: [],
          version: { change: change.short, title: change.title, clause: clause.clause, kind: ns.kind,
            assented: change.assented, text_status_note: change.text_status_note, source: Library.textSource(change) },
        });
      }
    }
    return found;
  }

  /**
   * A short name for a change, such as "Sixth Alteration (2026)".
   *
   * :param change: A change-log entry.
   * :return: The short name.
   */
  static shortName(change) {
    const m = String(change.title).match(/\((\w+ Alteration)\)\s+(?:Act|Bill),\s+(\d{4})/);
    return m ? `${m[1]} (${m[2]})` : change.title;
  }

  /**
   * The address of the document a change's wording comes from.
   *
   * :param change: A change-log entry.
   * :return: The URL, or "".
   */
  static textSource(change) {
    const src = (change.sources || []).find((x) => x.role === "text") || (change.sources || [])[0];
    return src ? src.url : "";
  }

  /**
   * Index each subsection (or each section without subsections) for BM25 search. An aside counts only
   * by its weight when words are counted, so an Act's official sections hardly change how the others rank.
   */
  buildIndex() {
    this.docs = [];
    this.df = new Map();
    for (const section of [...this.sections, ...this.newSections.values()]) {
      const titleTokens = tokens(section.title);
      const parts = section.subsections.length
        ? section.subsections
        : [{ label: "", text: section.text }];
      for (const part of parts) {
        const counts = new Map();
        const words = tokens(part.text);
        for (const w of words) {
          counts.set(w, (counts.get(w) || 0) + 1);
        }
        // The title describes every part of its section, so it counts three times.
        for (const w of titleTokens) {
          counts.set(w, (counts.get(w) || 0) + 3);
        }
        const doc = { section, label: part.label, text: part.text, counts, length: words.length + 3 * titleTokens.length };
        this.docs.push(doc);
        for (const w of counts.keys()) {
          this.df.set(w, (this.df.get(w) || 0) + (section.aside || 1));
        }
      }
    }
    this.count = this.docs.reduce((n, d) => n + (d.section.aside || 1), 0);
    this.avgLength = this.docs.reduce((n, d) => n + d.length * (d.section.aside || 1), 0) / this.count;
  }

  /**
   * Turn a question into groups of search stems: each of the visitor's words, with the
   * Constitution's words for it. A group scores once, by its best stem, and an added
   * word weighs less than the visitor's own.
   *
   * :param query: The question or keywords.
   * :return: A list of groups, each a Map of stem to weight.
   */
  queryGroups(query) {
    const groups = [];
    const common = [];
    const seen = new Set();
    for (const w of tokens(query)) {
      if (seen.has(w)) {
        continue;
      }
      seen.add(w);
      const mine = this.plainWords.get(w);
      const group = new Map([[w, 1]]);
      for (const extra of mine || (Object.hasOwn(PLAIN_WORDS, w) ? PLAIN_WORDS[w] : [])) {
        const s = stem(extra);
        if (!group.has(s)) {
          group.set(s, mine ? 0.9 : 0.6);
        }
      }
      (mine && !mine.length ? common : groups).push(group);
    }
    return groups.length ? groups : common;
  }

  /**
   * All the stems of a question, with their weights, for snippets and schedule lines.
   *
   * :param query: The question or keywords.
   * :return: A Map of stem to weight.
   */
  queryTerms(query) {
    const terms = new Map();
    for (const group of this.queryGroups(query)) {
      for (const [t, wt] of group) {
        terms.set(t, Math.max(terms.get(t) || 0, wt));
      }
    }
    return terms;
  }

  /**
   * Find the sections and subsections that best match a question.
   *
   * :param query: The question or keywords, in plain words.
   * :param limit: How many results to return, 1 to 15.
   * :param chapter: Optional chapter number in Roman numerals, such as "IV", to search only in it.
   * :return: {ok, query, results}, each result with section, title, subsection, chapter, snippet and link.
   *   The first few also have their full text and limits. A result found only through a related word
   *   says so in related. Or {ok: false, reason} when the query has no searchable words.
   */
  search(query, limit = 6, chapter = "") {
    const groups = this.queryGroups(query);
    if (!groups.length) {
      return { ok: false, reason: "The search needs at least one meaningful word, such as 'arrest' or 'freedom of expression'." };
    }
    const terms = this.queryTerms(query);
    const n = this.count;
    const k1 = 1.2;
    const b = 0.75;
    const scored = [];
    for (const doc of this.docs) {
      if (chapter && doc.section.chapter?.number !== chapter) {
        continue;
      }
      let score = 0;
      let matched = 0;
      let own = 0;
      const related = [];
      for (const group of groups) {
        let best = 0;
        for (const [term, weight] of group) {
          const tf = doc.counts.get(term);
          if (!tf) {
            continue;
          }
          if (weight === 1) {
            own += 1;
          } else {
            related.push(term);
          }
          const df = this.df.get(term) || 0;
          const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
          best = Math.max(best, weight * idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * doc.length / this.avgLength)));
        }
        if (best > 0) {
          matched += 1;
          score += best;
        }
      }
      if (score > 0) {
        // Parts that match more of the visitor's words rank higher, and wording that a later
        // change replaced ranks lower. So does a section that an Act marks as an aside.
        const replaced = !doc.section.version && this.newSections.has(doc.section.number);
        scored.push({ doc, own, related, first: own > 0 && !doc.section.aside, score: score * (1 + matched / groups.length) * (replaced ? 0.5 : 1) * (doc.section.aside || 1) });
      }
    }
    // For one word, every part that uses it, asides apart, comes before parts with only a related word. With
    // more words, the score decides, because the related word can be the one that matters.
    const ownFirst = groups.length === 1;
    scored.sort((a, b2) => (ownFirst ? b2.first - a.first : 0) || b2.score - a.score);
    const results = [];
    const seen = new Set();
    for (const { doc, score, own, related } of scored) {
      const key = doc.section.number + doc.label;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const result = {
        section: doc.section.number,
        title: doc.section.title,
        subsection: doc.label,
        cite: Library.cite(doc.section.number, doc.label),
        chapter: Library.chapterName(doc.section),
        version: doc.section.version
          ? `${doc.section.version.kind === "inserted" ? "Inserted" : "Substituted"} by the ${doc.section.version.change}, clause ${doc.section.version.clause}`
          : "Text as altered to 2023",
        snippet: Library.snippet(doc.text, terms),
        link: Library.link(doc.section.number, doc.label),
        score: Math.round(score * 100) / 100,
      };
      if (!own) {
        result.related = Library.wordsFor(`${doc.section.title} ${doc.text}`, new Set(related));
      }
      const replaced = !doc.section.version && this.newSections.get(doc.section.number);
      if (replaced) {
        result.note = `This is the old wording. The ${replaced.version.change} replaced the whole section; read the new wording with website_get_section.`;
        result.link = `#s${doc.section.number}`;
      } else if (results.length < FULL_TEXT_RESULTS) {
        result.text = Library.cut(doc.text);
        const limits = Library.limitsFor(doc.section, doc.label);
        if (limits.length) {
          result.limits = limits;
        }
        if (doc.section.version) {
          result.text_status_note = doc.section.version.text_status_note;
        } else {
          const later = this.laterChanges(`s${doc.section.number}`, doc.label);
          if (later.length) {
            result.later_changes = later;
          }
        }
      }
      results.push(result);
      if (results.length >= Math.min(Math.max(limit, 1), 15)) {
        break;
      }
    }
    return { ok: true, query, results };
  }

  /**
   * Give a section's full text, or one subsection, with its alteration history and any
   * later change that may affect it.
   *
   * :param number: The section number, such as "35" or "16A".
   * :param subsection: Optional subsection label, such as "4" or "(4)".
   * :return: The section, or {ok: false, reason} when there is no such section or subsection.
   */
  getSection(number, subsection = "") {
    const key = sectionNumber(number);
    const section = this.byNumber.get(key);
    const inserted = !section && this.newSections.get(key);
    if (inserted) {
      return this.insertedSection(inserted, subsection);
    }
    const substitute = section && this.newSections.get(key);
    if (substitute) {
      return this.substitutedSection(section, substitute, subsection);
    }
    if (!section) {
      return { ok: false, reason: `There is no section ${number || "(blank)"} in the 1999 Constitution. Sections run from 1 to 320; some have a letter, such as 16A. Use website_search_constitution to find the right one.` };
    }
    const label = subsection ? `(${String(subsection).replace(/[()\s]/g, "").toUpperCase()})` : "";
    const result = {
      ok: true,
      section: section.number,
      title: section.title,
      chapter: Library.chapterName(section),
      part: section.part ? `Part ${section.part.number}: ${section.part.title}` : "",
      version: "Text as altered to 2023",
      link: `#s${section.number}`,
      source_page: this.pageUrl(section.pdf_page),
      alterations: section.alterations.map((a) => a.note),
      later_changes: this.laterChanges(`s${section.number}`, label),
    };
    if (label) {
      const part = section.subsections.find((p) => p.label.toUpperCase() === label);
      if (!part) {
        const labels = section.subsections.map((p) => p.label).filter(Boolean);
        return { ok: false, reason: labels.length
          ? `Section ${section.number} has subsections ${labels.join(", ")}, not ${label}.`
          : `Section ${section.number} has no numbered subsections. Ask for the whole section.` };
      }
      result.cite = Library.cite(section.number, part.label);
      result.link = Library.link(section.number, part.label);
      result.text = part.text;
      result.limits = Library.limitsFor(section, part.label);
      return result;
    }
    result.cite = Library.cite(section.number, "");
    result.subsections = section.subsections.map((p) => p.label).filter(Boolean);
    if (section.text.length > MAX_TEXT) {
      result.text = section.text.slice(0, MAX_TEXT);
      result.note = `The section is long, so its text is cut after ${MAX_TEXT} characters. Ask for one subsection: ${result.subsections.join(", ")}.`;
      result.limits = Library.limitsFor(section, "");
    } else {
      result.text = section.text;
    }
    return result;
  }

  /**
   * Give a section that a later change replaced, such as section 214: the new wording
   * first, as the current text, with the replaced 2023 wording for comparison.
   *
   * :param oldSection: The section as altered to 2023.
   * :param s: The new section, from collectNewSections().
   * :param subsection: Optional subsection label.
   * :return: The section, or {ok: false, reason}.
   */
  substitutedSection(oldSection, s, subsection) {
    const label = subsection ? `(${String(subsection).replace(/[()\s]/g, "").toUpperCase()})` : "";
    const result = {
      ok: true,
      section: s.number,
      title: s.title,
      chapter: Library.chapterName(s),
      version: `Substituted by the ${s.version.change}, clause ${s.version.clause}`,
      link: `#s${s.number}`,
      source: s.version.source,
      text_status_note: s.version.text_status_note,
      old_wording: {
        version: "Text as altered to 2023, replaced by the new wording",
        title: oldSection.title,
        source_page: this.pageUrl(oldSection.pdf_page),
        alterations: oldSection.alterations.map((a) => a.note),
      },
      // Other clauses of the same change that touch this section, such as a new subheading.
      later_changes: this.laterChanges(`s${s.number}`)
        .map(({ replaced_by: _, ...rest }) => rest)
        .filter((c) => c.clauses || c.renamed_terms),
    };
    if (label) {
      const part = s.subsections.find((p) => p.label.toUpperCase() === label);
      if (!part) {
        return { ok: false, reason: `Section ${s.number}, as substituted by the ${s.version.change}, has subsections ${s.subsections.map((p) => p.label).join(", ")}, not ${label}.` };
      }
      result.cite = Library.cite(s.number, part.label);
      result.link = Library.link(s.number, part.label);
      result.text = part.text;
      result.limits = Library.limitsFor(s, part.label);
      const oldPart = oldSection.subsections.find((p) => p.label.toUpperCase() === label);
      result.old_wording.text = oldPart ? oldPart.text : `The 2023 wording had no subsection ${label}.`;
      return result;
    }
    result.cite = Library.cite(s.number, "");
    result.subsections = s.subsections;
    result.old_wording.text = oldSection.text;
    return result;
  }

  /**
   * Give a section that a later change inserted, such as section 317A.
   *
   * :param s: The inserted section, from collectNewSections().
   * :param subsection: Optional subsection label.
   * :return: The section, or {ok: false, reason}.
   */
  insertedSection(s, subsection) {
    const result = {
      ok: true,
      section: s.number,
      title: s.title,
      chapter: Library.chapterName(s),
      version: `Inserted by the ${s.version.change}, clause ${s.version.clause}`,
      link: `#s${s.number}`,
      source: s.version.source,
      text_status_note: s.version.text_status_note,
    };
    if (subsection) {
      const label = `(${String(subsection).replace(/[()\s]/g, "").toUpperCase()})`;
      const part = s.subsections.find((p) => p.label.toUpperCase() === label);
      if (!part) {
        return { ok: false, reason: `Section ${s.number} has subsections ${s.subsections.map((p) => p.label).join(", ")}, not ${label}.` };
      }
      result.cite = Library.cite(s.number, part.label);
      result.link = Library.link(s.number, part.label);
      result.text = part.text;
      result.limits = Library.limitsFor(s, part.label);
      return result;
    }
    result.cite = Library.cite(s.number, "");
    result.subsections = s.subsections;
    return result;
  }

  /**
   * Read one of the seven Schedules, such as the lists of what the federal and state
   * legislatures may make laws on, or the oaths. With a query, give only the lines that match.
   *
   * :param name: The schedule, such as "Second Schedule".
   * :param query: Optional words to find, such as "police".
   * :return: {ok, schedule, lines or text, alterations, later_changes}, or {ok: false, reason}.
   */
  getSchedule(name, query = "") {
    const id = "sch-" + String(name).toLowerCase().split(/\s+/)[0];
    const schedule = this.schedules.find((s) => s.id === id);
    if (!schedule) {
      return { ok: false, reason: `There is no ${name}. The Constitution has the First to the Seventh Schedule.` };
    }
    const result = {
      ok: true,
      schedule: schedule.name,
      source_page: this.pageUrl(schedule.pdf_page),
      alterations: schedule.alterations.map((a) => a.note),
      later_changes: this.laterChanges(schedule.name),
    };
    const lines = schedule.text.split("\n");
    if (query) {
      const terms = this.queryTerms(query);
      const hits = [];
      lines.forEach((line, i) => {
        const words = new Set(tokens(line));
        if ([...terms.keys()].some((t) => words.has(t))) {
          hits.push(lines.slice(Math.max(0, i - 1), i + 2).join(" "));
        }
      });
      result.matches = hits.slice(0, 25);
      if (!hits.length) {
        result.note = `No line of the ${schedule.name} mentions that. Try other words, or read it without a query.`;
      }
    } else {
      const text = lines.join("\n");
      result.text = text.slice(0, MAX_TEXT);
      if (text.length > MAX_TEXT) {
        result.note = "The schedule is long, so its text is cut. Read it again with a query to find specific items.";
      }
    }
    return result;
  }

  /**
   * List the changes made to the Constitution: the five Alterations in the base text,
   * with the sections each one changed, and later changes from the change log.
   *
   * :param alteration: Optional: "First Alteration" to "Fifth Alteration", or "later" for
   *   changes after the base text. Leave blank for a summary of all.
   * :return: {ok, base_text, alterations or changes}.
   */
  listChanges(alteration = "") {
    const base = {
      ok: true,
      base_text: `${this.source.edition}.`,
      later_changes: this.changes.map(Library.changeSummary),
    };
    if (!alteration) {
      base.alterations = ALTERATIONS.map((name) => {
        const touched = this.sections.filter((s) => s.alterations.some((a) => a.alteration === name));
        const years = new Set(touched.flatMap((s) => s.alterations.filter((a) => a.alteration === name).map((a) => a.year)));
        return {
          alteration: name,
          year: [...years].filter(Boolean).join(", "),
          sections_changed: touched.map((s) => `${s.number} (${s.title})`),
        };
      });
      return base;
    }
    if (alteration === "later" || this.changes.some((c) => c.short.startsWith(alteration))) {
      base.later_changes = this.changes
        .filter((c) => alteration === "later" || c.short.startsWith(alteration))
        .map((c) => ({
          ...Library.changeSummary(c),
          explanatory_memorandum: c.explanatory_memorandum || [],
          clauses: (c.clauses || []).map((cl) => ({ clause: cl.clause, heading: cl.heading, changes: cl.targets.map(Library.refName) })),
          how_to_read: "For the exact wording a clause gives a provision, read that section with website_get_section (or the Schedule with website_get_schedule); its later_changes hold the clause text.",
        }));
      return base;
    }
    const notes = [];
    for (const item of [...this.sections, ...this.schedules]) {
      for (const a of item.alterations) {
        if (a.alteration === alteration) {
          notes.push({ where: item.number ? `Section ${item.number}: ${item.title}` : item.name, note: a.note, link: item.number ? `#s${item.number}` : "" });
        }
      }
    }
    base.alteration = alteration;
    base.changes = notes;
    return base;
  }

  /**
   * Find one of the Acts.
   *
   * :param id: Its id or short name, such as "fccpa" or "FCCPA".
   * :return: The Act, or undefined.
   */
  act(id) {
    const name = String(id).toLowerCase().replace(/’/g, "'");
    return this.acts.find((a) => a.id === name || a.short.toLowerCase() === name || a.shelf.toLowerCase() === name || a.name.toLowerCase().split(",")[0] === name);
  }

  /**
   * The laws to look in for a question, the first to answer it first. An Act counts when the
   * question is about its subject.
   *
   * :param query: The question.
   * :return: The Library and the Acts, each with search().
   */
  booksFor(query) {
    const about = Act.forPlace(this.acts.filter((a) => a.covers(query)), query);
    return [...about.filter((a) => a.leads), this, ...about.filter((a) => !a.leads)];
  }

  /**
   * Search the Acts on the question's subject, or every Act when it names none of their subjects.
   *
   * :param query: The question or keywords.
   * :param limit: How many results to return from each.
   * :param state: The state the question is from, when known.
   * :return: {ok, laws}, each law with its results, or {ok: false, reason}.
   */
  searchActs(query, limit = 5, state = "") {
    const about = Act.forPlace(this.acts.filter((a) => a.covers(query)), `${state} ${query}`);
    // With no Act on the subject, search them all, but never another state's own law.
    const all = Act.placeOf(`${state} ${query}`) ? Act.forPlace(this.acts, `${state} ${query}`) : this.acts;
    const laws = (about.length ? about : all).map((a) => a.search(query, limit));
    return laws.every((l) => l.ok) ? { ok: true, laws: laws.map(({ ok, query: _, ...law }) => law) } : laws.find((l) => !l.ok);
  }

  /**
   * Read a section of an Act.
   *
   * :param id: The Act's id or short name.
   * :param number: The section number.
   * :param subsection: Optional subsection.
   * :return: The section, or {ok: false, reason}.
   */
  getActSection(id, number, subsection = "") {
    const act = this.act(id);
    return act ? act.getSection(number, subsection) : { ok: false, reason: `The library does not hold that Act. It holds: ${this.acts.map((a) => a.name).join(", ")}.` };
  }

  /**
   * Facts about the library itself: what it holds, how current it is, and its limits.
   *
   * :return: The facts.
   */
  info() {
    return {
      ok: true,
      holds: "The full text of the Constitution of the Federal Republic of Nigeria, 1999: 320 sections in eight chapters and seven schedules, with notes on which Alteration Act changed each provision.",
      also_holds: this.acts.map((a) => ({ law: a.name, cited_as: a.short, holds: a.holds, edition: a.source.edition, source_copy: a.source.url })),
      edition: this.source.edition,
      publisher: this.source.publisher,
      text_current_to: "The main text is current to the Fifth Alteration (2023). Later changes are included clause by clause, next to each provision they change, with how sure the library is of their wording.",
      later_changes: this.changes.map(Library.changeSummary),
      source_copy: this.source.copy_url,
      does_not_hold: [
        "Other Acts of the National Assembly, such as the Electoral Act or the Evidence Act",
        "State laws and bye-laws, such as a state's own criminal procedure law, apart from the Lagos laws on domestic violence, children's rights and tenancy, and part of its environment law",
        "Court judgments and how courts have read a section",
        "Bills still before the National Assembly",
      ],
      who_can_help: "Legal Aid Finder lists free legal help in every state: https://legal-aid-finder.pages.dev/",
      not_legal_advice: "The library explains what the law says. It is not a lawyer and gives no legal advice for a person's own case.",
    };
  }

  /**
   * The later changes to one section or schedule, with the exact wording each clause gives it.
   *
   * :param ref: "s214" for a section, or a schedule's name such as "Second Schedule".
   * :param label: For a section, an optional subsection label such as "(2)", to give only
   *   that subsection of a substituted section.
   * :return: For each change that touches it: the change, its status and source, and either
   *   replaced_by (the new wording of a substituted section) or clauses (the text of each
   *   clause that alters it), and renamed_terms when the change renames words it uses.
   */
  laterChanges(ref, label = "") {
    const out = [];
    const oldText = ref.startsWith("s")
      ? this.byNumber.get(ref.slice(1))?.text || ""
      : this.schedules.find((x) => x.name === ref)?.text || "";
    // For one subsection, a rename matters only when that subsection uses the renamed words.
    const part = label && ref.startsWith("s")
      ? this.byNumber.get(ref.slice(1))?.subsections.find((p) => p.label.toUpperCase() === label.toUpperCase())
      : null;
    const read = part ? part.text : oldText;
    for (const change of this.changes) {
      const clauses = (change.clauses || []).filter((c) => c.targets.includes(ref));
      const renames = change.renamed_terms && change.renamed_terms.terms.some((t) => read.includes(t));
      if (!clauses.length && !renames) {
        continue;
      }
      const entry = {
        change: change.short,
        title: change.title,
        assented: change.assented,
        text_status: change.text_status,
        text_status_note: change.text_status_note,
        source: Library.textSource(change),
      };
      const other = [];
      for (const c of clauses) {
        const ns = c.new_section;
        if (ns && ns.kind === "substituted") {
          const subs = label ? ns.subsections.filter((p) => p.label.toUpperCase() === label) : ns.subsections;
          entry.replaced_by = {
            clause: c.clause,
            cite: `${change.short}, clause ${c.clause}`,
            title: ns.title,
            subsections: subs,
          };
          if (label && !subs.length) {
            entry.replaced_by.note = `The new section ${ns.number} has subsections ${ns.subsections.map((p) => p.label).join(", ")}; none is ${label}.`;
          }
        } else {
          other.push({ clause: c.clause, cite: `${change.short}, clause ${c.clause}`, heading: c.heading, text: c.text.join("\n") });
        }
      }
      if (other.length) {
        entry.clauses = other;
      }
      if (renames && !entry.replaced_by) {
        entry.renamed_terms = change.renamed_terms.note;
      }
      out.push(entry);
    }
    return out;
  }

  /**
   * A short form of one change-log entry, for tool results.
   *
   * :param change: The change-log entry.
   * :return: Its name, date, summary, how sure the wording is, what it changes, and its sources.
   */
  static changeSummary(change) {
    return {
      change: change.short || Library.shortName(change),
      title: change.title,
      assented: change.assented,
      summary: change.summary,
      text_status: change.text_status,
      text_status_note: change.text_status_note,
      changes: (change.affects || []).map((a) => Library.refName(a.ref)),
      renamed_terms: change.renamed_terms ? change.renamed_terms.note : "",
      sources: (change.sources || []).map((x) => ({ role: x.role || "", url: x.url })),
    };
  }

  /**
   * A readable name for a reference, such as "Section 214" for "s214".
   *
   * :param ref: "s<number>" or a schedule's name.
   * :return: The name.
   */
  static refName(ref) {
    return /^s\d/.test(ref) ? `Section ${ref.slice(1)}` : ref;
  }

  /**
   * The address of a page of the source PDF.
   *
   * :param page: The PDF page number.
   * :return: The URL.
   */
  pageUrl(page) {
    return `${this.source.copy_url}#page=${page}`;
  }

  /**
   * Write a citation, such as "Section 35(4)".
   *
   * :param number: The section number.
   * :param label: The subsection label, such as "(4)", or "".
   * :return: The citation.
   */
  static cite(number, label) {
    return `Section ${number}${label || ""}`;
  }

  /**
   * The page address of a section, or of one of its subsections, such as "#s35-4".
   *
   * :param number: The section number.
   * :param label: The subsection label, such as "(4)", or "".
   * :return: The address's hash.
   */
  static link(number, label) {
    return `#s${number}${label ? `-${label.replace(/[()]/g, "")}` : ""}`;
  }

  /**
   * The subsections that must be read together with one subsection, because they limit it,
   * define its words or set a condition for it. For section 35(4), that is 35(5), which says
   * what "a reasonable time" is, and 35(7), which leaves out capital offences.
   *
   * A subsection counts when it names the one asked for ("subsection (4)"), or when it opens
   * with words that limit the section as a whole.
   *
   * :param section: The section, with its subsections.
   * :param label: The subsection asked for, such as "(4)", or "" for the section as a whole.
   * :return: The list of {cite, text}, empty when there are none.
   */
  static limitsFor(section, label) {
    const found = [];
    for (const p of section.subsections) {
      if (!p.label || p.label === label) {
        continue;
      }
      const general = /^(?:Nothing in this section|Notwithstanding|Unless and until)\b/.test(p.text)
        || (/^No\b/.test(p.text) && /\b(?:unless|until)\b/.test(p.text));
      if (general || (label && Library.namesSubsection(p.text, label))) {
        found.push({ cite: Library.cite(section.number, p.label), text: Library.cut(p.text) });
      }
    }
    return found;
  }

  /**
   * Tell whether a provision names one of its own section's subsections, as in "subsection (4)
   * of this section" or "subsections (1) and (4)". "Subsection (4) of section 36" is another
   * section's, so it does not count.
   *
   * :param text: The provision.
   * :param label: The subsection label, such as "(4)".
   * :return: True when it does.
   */
  static namesSubsection(text, label) {
    const list = /\bsubsections?\s+((?:\(\w+\)|\s|,|and|or|to)+)(of\s+section\s+\d)?/gi;
    for (const match of text.matchAll(list)) {
      if (!match[2] && match[1].toUpperCase().includes(label.toUpperCase())) {
        return true;
      }
    }
    return false;
  }

  /**
   * Cut a long text for a search result, saying so.
   *
   * :param text: The text.
   * :return: The text, or its start and a note to read the rest.
   */
  static cut(text) {
    return text.length > MAX_RESULT_TEXT
      ? `${text.slice(0, MAX_RESULT_TEXT)} … [cut: read the rest with website_get_section]`
      : text;
  }

  /**
   * The words of a text that match search stems, as the text writes them.
   *
   * :param text: The text.
   * :param stems: The set of stems.
   * :return: Up to three different words, in lower case.
   */
  static wordsFor(text, stems) {
    const found = new Set();
    for (const word of text.toLowerCase().match(/[a-z][a-z'-]*/g) || []) {
      const t = tokens(word)[0];
      if (t && stems.has(t)) {
        found.add(word);
      }
      if (found.size === 3) {
        break;
      }
    }
    return [...found];
  }

  /**
   * Split a text into pieces, marking the words that match a query, for highlighting.
   *
   * :param text: The text.
   * :param query: The visitor's query.
   * :return: The list of {text, hit}, in order.
   */
  highlight(text, query) {
    const terms = this.queryTerms(query);
    return text.split(/([A-Za-z][A-Za-z'’-]*)/).filter(Boolean).map((piece) => {
      const t = tokens(piece)[0];
      return { text: piece, hit: !!t && terms.has(t) };
    });
  }

  /**
   * The chapter a section is in, such as "Chapter IV: Fundamental Rights".
   *
   * :param section: The section.
   * :return: The chapter's name.
   */
  static chapterName(section) {
    return section.chapter ? `Chapter ${section.chapter.number}: ${section.chapter.title}` : "";
  }

  /**
   * A short piece of text around the first of the visitor's own words, or else around the
   * first related word.
   *
   * :param text: The text.
   * :param terms: A Map of search stem to weight, 1 for the visitor's own words.
   * :return: About 320 characters of the text.
   */
  static snippet(text, terms) {
    const words = text.split(/\s+/);
    const weights = words.map((w) => terms.get(tokens(w)[0]) || 0);
    let first = weights.indexOf(1);
    if (first < 0) {
      first = Math.max(0, weights.findIndex((w) => w > 0));
    }
    const start = Math.max(0, first - 12);
    let out = words.slice(start, start + 55).join(" ");
    if (start > 0) {
      out = "… " + out;
    }
    if (start + 55 < words.length) {
      out += " …";
    }
    return out;
  }
}

export { tokens, sectionNumber, ALTERATIONS };
