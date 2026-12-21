// The civic library's data and rules: the Constitution's text, search, sections,
// schedules and the change log. It reads no page and changes nothing, so the page
// (js/app.js), the assistant's actions (site-actions.js) and other sites' calls
// (bridge/bridge-actions.js) all use this one module and give the same answers.

/**
 * Words that carry no meaning for search.
 */
const STOPWORDS = new Set((
  "a an and are as at be been by can could do does for from had has have he her his how i if in into is it its " +
  "me my no not of on or our shall should so than that the their them then there these they this those to was " +
  "we were what when where which who whom why will with would you your any all such other may person persons " +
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
  bail: ["bail", "custody", "release"],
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
  lawyer: ["legal", "practitioner", "counsel"],
  trial: ["trial", "hearing", "court", "tribunal"],
  torture: ["torture", "inhuman", "degrading", "dignity"],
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
      ]).then(([constitution, changes]) => new Library(constitution, changes));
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
   */
  constructor(constitution, changes) {
    this.source = constitution.source;
    this.sections = constitution.sections;
    this.schedules = constitution.schedules;
    this.changes = changes.changes || [];
    this.byNumber = new Map(this.sections.map((s) => [s.number, s]));
    this.buildIndex();
  }

  /**
   * Index each subsection (or each section without subsections) for BM25 search.
   */
  buildIndex() {
    this.docs = [];
    this.df = new Map();
    for (const section of this.sections) {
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
          this.df.set(w, (this.df.get(w) || 0) + 1);
        }
      }
    }
    this.avgLength = this.docs.reduce((n, d) => n + d.length, 0) / this.docs.length;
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
    const seen = new Set();
    for (const w of tokens(query)) {
      if (seen.has(w)) {
        continue;
      }
      seen.add(w);
      const group = new Map([[w, 1]]);
      for (const extra of PLAIN_WORDS[w] || []) {
        const s = stem(extra);
        if (!group.has(s)) {
          group.set(s, 0.6);
        }
      }
      groups.push(group);
    }
    return groups;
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
   * :return: {ok, query, results}, each result with section, title, subsection, chapter, snippet and link;
   *   or {ok: false, reason} when the query has no searchable words.
   */
  search(query, limit = 6, chapter = "") {
    const groups = this.queryGroups(query);
    if (!groups.length) {
      return { ok: false, reason: "The search needs at least one meaningful word, such as 'arrest' or 'freedom of expression'." };
    }
    const terms = this.queryTerms(query);
    const n = this.docs.length;
    const k1 = 1.2;
    const b = 0.75;
    const scored = [];
    for (const doc of this.docs) {
      if (chapter && doc.section.chapter?.number !== chapter) {
        continue;
      }
      let score = 0;
      let matched = 0;
      for (const group of groups) {
        let best = 0;
        for (const [term, weight] of group) {
          const tf = doc.counts.get(term);
          if (!tf) {
            continue;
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
        // Parts that match more of the visitor's words rank higher.
        scored.push({ doc, score: score * (1 + matched / groups.length) });
      }
    }
    scored.sort((a, b2) => b2.score - a.score);
    const results = [];
    const seen = new Set();
    for (const { doc, score } of scored) {
      const key = doc.section.number + doc.label;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      results.push({
        section: doc.section.number,
        title: doc.section.title,
        subsection: doc.label,
        cite: Library.cite(doc.section.number, doc.label),
        chapter: Library.chapterName(doc.section),
        snippet: Library.snippet(doc.text, terms),
        link: `#s${doc.section.number}`,
        score: Math.round(score * 100) / 100,
      });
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
    if (!section) {
      return { ok: false, reason: `There is no section ${number || "(blank)"} in the 1999 Constitution. Sections run from 1 to 320; some have a letter, such as 16A. Use website_search_constitution to find the right one.` };
    }
    const result = {
      ok: true,
      section: section.number,
      title: section.title,
      chapter: Library.chapterName(section),
      part: section.part ? `Part ${section.part.number}: ${section.part.title}` : "",
      link: `#s${section.number}`,
      source_page: this.pageUrl(section.pdf_page),
      alterations: section.alterations.map((a) => a.note),
      later_changes: this.laterChanges(`s${section.number}`),
    };
    if (subsection) {
      const label = `(${String(subsection).replace(/[()\s]/g, "").toUpperCase()})`;
      const part = section.subsections.find((p) => p.label.toUpperCase() === label);
      if (!part) {
        const labels = section.subsections.map((p) => p.label).filter(Boolean);
        return { ok: false, reason: labels.length
          ? `Section ${section.number} has subsections ${labels.join(", ")}, not ${label}.`
          : `Section ${section.number} has no numbered subsections. Ask for the whole section.` };
      }
      result.cite = Library.cite(section.number, part.label);
      result.text = part.text;
      return result;
    }
    result.cite = Library.cite(section.number, "");
    result.subsections = section.subsections.map((p) => p.label).filter(Boolean);
    if (section.text.length > MAX_TEXT) {
      result.text = section.text.slice(0, MAX_TEXT);
      result.note = `The section is long, so its text is cut after ${MAX_TEXT} characters. Ask for one subsection: ${result.subsections.join(", ")}.`;
    } else {
      result.text = section.text;
    }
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
    if (alteration === "later") {
      base.later_changes = this.changes;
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
   * Facts about the library itself: what it holds, how current it is, and its limits.
   *
   * :return: The facts.
   */
  info() {
    return {
      ok: true,
      holds: "The full text of the Constitution of the Federal Republic of Nigeria, 1999: 320 sections in eight chapters and seven schedules, with notes on which Alteration Act changed each provision.",
      edition: this.source.edition,
      publisher: this.source.publisher,
      text_current_to: "The Fifth Alteration (2023). Later changes are listed separately, with how sure the library is of their wording.",
      later_changes: this.changes.map(Library.changeSummary),
      source_copy: this.source.copy_url,
      does_not_hold: [
        "Acts of the National Assembly other than the Constitution, such as the Police Act or the Electoral Act",
        "State laws and bye-laws",
        "Court judgments and how courts have read a section",
        "Bills still before the National Assembly",
      ],
      not_legal_advice: "The library explains what the Constitution says. It is not a lawyer and gives no legal advice for a person's own case.",
    };
  }

  /**
   * The later changes from the change log that name a section or schedule.
   *
   * :param ref: "s214" for a section, or a schedule's name such as "Second Schedule".
   * :return: A short summary of each later change that may affect it.
   */
  laterChanges(ref) {
    return this.changes
      .filter((c) => c.affects.some((a) => a.ref === ref))
      .map((c) => ({ ...Library.changeSummary(c), certainty: c.affects.find((a) => a.ref === ref).certainty }));
  }

  /**
   * A short form of one change-log entry, for tool results.
   *
   * :param change: The change-log entry.
   * :return: Its title, date, summary, how sure the wording is, and its sources.
   */
  static changeSummary(change) {
    return {
      title: change.title,
      assented: change.assented,
      summary: change.summary,
      text_status: change.text_status,
      text_status_note: change.text_status_note,
      sources: change.sources.map((s) => s.url),
    };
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
   * The chapter a section is in, such as "Chapter IV: Fundamental Rights".
   *
   * :param section: The section.
   * :return: The chapter's name.
   */
  static chapterName(section) {
    return section.chapter ? `Chapter ${section.chapter.number}: ${section.chapter.title}` : "";
  }

  /**
   * A short piece of text around the first words that match.
   *
   * :param text: The text.
   * :param terms: The search stems.
   * :return: About 320 characters of the text.
   */
  static snippet(text, terms) {
    const words = text.split(/\s+/);
    let first = 0;
    for (let i = 0; i < words.length; i += 1) {
      const t = tokens(words[i])[0];
      if (t && terms.has(t)) {
        first = i;
        break;
      }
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
