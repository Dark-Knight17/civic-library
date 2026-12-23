// Acts of the National Assembly that the library holds beside the Constitution, from data/acts.json.
// Each has its own section numbers, so its citations and addresses carry its short name: "FCCPA
// Section 122" and #fccpa-122. The Constitution's are "Section 122" and #s122.
import { Library } from "./library.js";

/**
 * One Act: the same search and reading as the Constitution's, over the Act's own sections.
 */
export class Act {
  /**
   * Everyday words that show a question is about something bought or paid for.
   */
  static CONSUMER = /\b(?:consumers?|customers?|refunds?|refunded|return(?:ed|ing)? (?:it|the|my|goods|item)|fake|faulty|defective|damaged (?:goods|product|item)|expired|receipts?|warrant(?:y|ies)|guarantees?|overcharg\w*|sold me|(?:i|we) (?:bought|ordered|paid for)|shops?|shopkeepers?|sellers?|supermarkets?|vendors?|products?|goods|advert\w*|price tags?|displayed price|hidden charges?|bad service|deliver(?:y|ed))\b/i;

  /**
   * Index an Act.
   *
   * :param data: One entry of data/acts.json.
   */
  constructor(data) {
    Object.assign(this, { id: data.id, short: data.short, name: data.name, shelf: data.shelf, holds: data.holds, source: data.source });
    this.sections = data.sections.map((s) => ({
      ...s, chapter: s.part, part: null, subheading: null, alterations: [],
      text: s.subsections.map((p) => `${p.label} ${p.text}`.trim()).join(" "),
    }));
    this.index = new Library({ source: data.source, sections: this.sections, schedules: [] }, { changes: [] });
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
   * The gazette page a section is on.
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
      ...r, part: chapter.replace("Chapter", "Part"), link: this.link(r.section, r.subsection),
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
      ...rest, law: this.name, part: chapter.replace("Chapter", "Part"), source_page: this.pageUrl(section),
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
