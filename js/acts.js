// Acts of the National Assembly that the library holds beside the Constitution, from data/acts.json.
// Each has its own section numbers, so its citations and addresses carry its short name: "FCCPA
// Section 122" or "Police Act Section 35", and #fccpa-122. The Constitution's are "Section 122" and #s122.
import { Library } from "./library.js";

/**
 * One Act: the same search and reading as the Constitution's, over the Act's own sections.
 */
export class Act {
  /**
   * Everyday words that show which Act a question is about, by the Act's topic in data/acts.json.
   */
  static TOPICS = {
    goods: /\b(?:consumers?|customers?|refunds?|refunded|return(?:ed|ing)? (?:it|the|my|goods|item)|fake|faulty|defective|damaged (?:goods|product|item)|expired|receipts?|warrant(?:y|ies)|guarantees?|overcharg\w*|sold me|(?:i|we) (?:bought|ordered|paid for)|shops?|shopkeepers?|sellers?|supermarkets?|vendors?|products?|goods|advert\w*|price tags?|displayed price|hidden charges?|bad service|deliver(?:y|ed))\b/i,
    police: /\b(?:police\w*|polis|officers?|dpo|sars|constables?|arrest\w*|detain\w*|detention|custody|cell|handcuff\w*|bail|bailed|warrants?|checkpoints?|road ?blocks?|stop and search|search(?:ed|ing)? (?:me|my|us|our|him|his|her|the house)|bribes?|extort\w*|statement|missing person|protest\w*|rally|procession|fingerprints?|torture\w*|beat(?:en|ing)?)\b/i,
    torture: /\b(?:tortur\w*|beat(?:en|ing)?|slapp?\w*|brutal\w*|confess\w*|electric shock\w*|blindfold\w*|solitary|strip(?:ped)? naked|degrading|inhuman\w*|maltreat\w*|ill-treat\w*|sars)\b/i,
  };

  /**
   * What everyday words mean in an Act, by its topic, before the Library's PLAIN_WORDS. Keys are
   * stems. An empty meaning leaves the word out, because nearly every section has it.
   */
  static WORDS = {
    police: {
      police: [], officer: [], suspect: [], people: [], person: [], station: ["station"],
      brother: ["lieu"], sister: ["lieu"], relative: ["lieu", "relative"], family: ["lieu", "relative"], father: ["lieu"], mother: ["lieu"], wife: ["lieu"], husband: ["lieu"], son: ["lieu"], friend: ["lieu"], instead: ["lieu"], place: ["lieu"],
      debt: ["civil", "contract"], owe: ["civil", "contract"], loan: ["civil", "contract"], rent: ["civil", "contract"], money: ["civil", "contract"], landlord: ["civil", "contract"], business: ["civil", "contract"],
      complain: ["complaint", "misconduct"], report: ["report", "complaint"], bribe: ["misconduct", "complaint"], bribery: ["misconduct", "complaint"], extort: ["misconduct", "complaint"], sar: ["misconduct", "torture"],
      phone: ["search", "suspicion"], checkpoint: ["stop", "vehicle"], roadblock: ["stop", "vehicle"], car: ["vehicle"], bag: ["search"], dress: ["dress", "hairstyle"], dreadlock: ["hairstyle"], tattoo: ["hairstyle", "attributes"], yahoo: ["stereotyped"],
      arrest: ["arrest"], detain: ["detained", "bail"], hold: ["detained", "bail"], cell: ["detained", "bail"], long: ["hours"], day: ["hours"], days: ["hours"], jail: ["detained", "bail"], prison: ["detained", "bail"], search: ["search"],
      beat: ["torture", "humane"], torture: ["torture", "humane"], slap: ["torture", "humane"], brutality: ["torture", "misconduct"], handcuff: ["handcuffed", "restraint"],
      refuse: ["refuse", "released"], protest: ["procession", "rally"], rally: ["rally", "procession"], permit: ["notifies"], lawyer: ["practitioner"], write: ["statement"], silent: ["silent"], talk: ["silent"],
      woman: ["sex"], women: ["sex"], female: ["sex"], male: ["sex"], man: ["sex"], right: ["rights"], rights: ["rights"], kill: ["killed", "wounded"], shot: ["shot", "wounded"], lost: ["lost"], fake: ["pretends"],
    },
    torture: {
      police: [], officer: ["superior"], person: [], arrest: ["arrested"], beat: ["beatings"], slap: ["striking", "beatings"], brutality: ["beatings", "cruel"], confess: ["confession"], force: ["confession"],
      complain: ["complain", "complaint"], report: ["complain", "complaint"], doctor: ["doctor", "examination"], hospital: ["doctor", "examination", "medical"], lawyer: ["assistance"], help: ["assistance"],
      punishment: ["penalties", "imprisonment"], jail: ["penalties", "imprisonment"], prison: ["imprisonment"], sue: ["compensation", "remedies"], money: ["compensation"], order: ["order"], torture: ["torture"],
    },
  };

  /**
   * Index an Act.
   *
   * :param data: One entry of data/acts.json.
   */
  constructor(data) {
    Object.assign(this, { id: data.id, short: data.short, name: data.name, shelf: data.shelf, holds: data.holds, source: data.source, open: data.open, topic: data.topic });
    this.sections = data.sections.map((s) => ({
      ...s, chapter: s.part, part: null, subheading: null, alterations: [],
      text: s.subsections.map((p) => `${p.label} ${p.text}`.trim()).join(" "),
    }));
    this.index = new Library({ source: data.source, sections: this.sections, schedules: [], plainWords: Act.WORDS[data.topic] }, { changes: [] });
  }

  /**
   * Tell whether a question is about this Act's subject.
   *
   * :param query: The question.
   * :return: True when it uses the subject's everyday words.
   */
  covers(query) {
    return Act.TOPICS[this.topic].test(query);
  }

  /**
   * The Act that answers a question before the Constitution does: the one on things bought. The
   * Constitution comes first on the police, since every other law must follow it.
   */
  get leads() {
    return this.topic === "goods";
  }

  /**
   * The words for a section's part, such as "Part XV: Consumers' Rights", or "" without parts.
   *
   * :param section: The section.
   * :return: The words.
   */
  static partName(section) {
    return section.chapter.number ? `Part ${section.chapter.number}: ${section.chapter.title}` : "";
  }

  /**
   * Find one section.
   *
   * :param number: The number, such as "122".
   * :return: The section, or undefined.
   */
  section(number) {
    return this.index.byNumber.get(String(number));
  }

  /**
   * The Act's citation of a section, such as "FCCPA Section 122".
   *
   * :param cite: The section, such as "Section 122" or "Section 131(1)".
   * :return: The citation.
   */
  cite(cite) {
    return `${this.short} ${cite}`;
  }

  /**
   * The page address of a section, such as "#fccpa-131-1".
   *
   * :param number: The section number.
   * :param label: The subsection label, such as "(1)", or "".
   * :return: The address's hash.
   */
  link(number, label = "") {
    return `#${this.id}-${number}${label ? `-${label.replace(/[()]/g, "")}` : ""}`;
  }

  /**
   * The page of the source's scan that a section is on.
   *
   * :param section: The section.
   * :return: The address.
   */
  pageUrl(section) {
    return `${this.source.url}#page=${section.pdf_page}`;
  }

  /**
   * Find the sections that best match a question.
   *
   * :param query: The question or keywords.
   * :param limit: How many results to return.
   * :return: As Library.search(), with this Act's citations and addresses.
   */
  search(query, limit = 6) {
    const found = this.index.search(query, limit);
    if (!found.ok) {
      return found;
    }
    return { ok: true, law: this.name, query, results: found.results.map(({ chapter, version, score, later_changes: _, ...r }) => this.own({
      ...r, part: Act.partName(this.section(r.section)), link: this.link(r.section, r.subsection),
    })) };
  }

  /**
   * Read one section, or one subsection.
   *
   * :param number: The section number.
   * :param subsection: Optional subsection, such as "1".
   * :return: The section, or {ok: false, reason}.
   */
  getSection(number, subsection = "") {
    const found = this.index.getSection(number, subsection);
    if (!found.ok) {
      return this.section(number) ? { ok: false, reason: found.reason }
        : { ok: false, reason: `The library does not hold section ${number} of the ${this.name}. ${this.holds} Use website_search_acts to find the right one.` };
    }
    const { chapter, part: _, version, link, alterations, later_changes: none, ...rest } = found;
    const section = this.section(found.section);
    return this.own({
      ...rest, law: this.name, part: Act.partName(section), source_page: this.pageUrl(section),
      link: this.link(found.section, subsection ? `(${subsection.replace(/[()\s]/g, "")})` : ""),
      ...(section.extract ? { note: "These are only some of this section's definitions." } : {}),
    });
  }

  /**
   * Give a result this Act's citations.
   *
   * :param result: A search result or a section, from the shared code.
   * :return: The same, with cite and limits naming the Act.
   */
  own(result) {
    const out = { ...result, cite: this.cite(result.cite) };
    if (out.text) {
      out.text = out.text.replace("website_get_section", "website_get_act_section");
    }
    if (out.limits) {
      out.limits = out.limits.map((l) => ({ ...l, cite: this.cite(l.cite) }));
    }
    return out;
  }
}
