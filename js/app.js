// The civic library's page: search, browse by chapter, read a section, and see what
// changed. The page's own search box and the assistant (site-actions.js) use the same
// Library methods, so both give the same answers.
import { Library, sectionNumber } from "./library.js";

/**
 * Runs the library page. One instance, App.page, exists per page.
 */
export class App {
  /**
   * The page object that the page, site-actions.js and site.js share. Set once below.
   */
  static page = null;

  /**
   * Find the page's elements.
   *
   * :param library: The loaded Library.
   */
  constructor(library) {
    this.library = library;
    this.reader = document.querySelector("#reader");
    this.results = document.querySelector("#search-results");
    this.searchForm = document.querySelector("#search-form");
    this.searchInput = document.querySelector("#search-input");
    this.chapters = document.querySelector("#chapter-list");
    this.changes = document.querySelector("#change-list");
    this.currency = document.querySelector("#currency-note");
  }

  /**
   * Load the data, draw the page and follow the address's #section.
   *
   * :return: A promise of the page object.
   */
  static async start() {
    try {
      const library = await Library.load();
      App.page = new App(library);
      App.page.draw();
      return App.page;
    } catch (error) {
      document.querySelector("#load-error").hidden = false;
      console.error("The library could not load", error);
      return null;
    }
  }

  /**
   * Draw the chapter list and the change log, and wire up search and links.
   */
  draw() {
    this.drawCurrency();
    this.drawChapters();
    this.drawChanges();
    this.searchForm.addEventListener("submit", this.onSearch.bind(this));
    window.addEventListener("hashchange", this.followHash.bind(this));
    this.followHash();
  }

  /**
   * Say how current the text is, and flag later changes.
   */
  drawCurrency() {
    const later = this.library.changes.length;
    this.currency.textContent = later
      ? `Text current to the Fifth Alteration (2023). ${later} later change${later > 1 ? "s" : ""} tracked below.`
      : "Text current to the Fifth Alteration (2023).";
  }

  /**
   * List the chapters, each opening to its sections.
   */
  drawChapters() {
    const groups = new Map();
    for (const s of this.library.sections) {
      const key = s.chapter ? s.chapter.number : "";
      if (!groups.has(key)) {
        groups.set(key, { chapter: s.chapter, sections: [] });
      }
      groups.get(key).sections.push(s);
    }
    for (const { chapter, sections } of groups.values()) {
      const details = document.createElement("details");
      if (chapter?.number === "IV") {
        details.open = true;
      }
      const summary = document.createElement("summary");
      summary.innerHTML = "";
      const num = document.createElement("span");
      num.className = "chapter-num";
      num.textContent = `Chapter ${chapter?.number || ""}`;
      const title = document.createElement("span");
      title.textContent = chapter?.title || "";
      summary.append(num, title);
      const list = document.createElement("ol");
      list.className = "section-list";
      for (const s of sections) {
        list.append(this.sectionLink(s));
      }
      details.append(summary, list);
      this.chapters.append(details);
    }
    const schedules = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Schedules";
    const list = document.createElement("ul");
    list.className = "section-list";
    for (const sch of this.library.schedules) {
      const item = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#${sch.id}`;
      a.textContent = sch.name;
      item.append(a);
      list.append(item);
    }
    schedules.append(summary, list);
    this.chapters.append(schedules);
  }

  /**
   * A list item that links to a section.
   *
   * :param s: The section.
   * :return: The list item.
   */
  sectionLink(s) {
    const item = document.createElement("li");
    const a = document.createElement("a");
    a.href = `#s${s.number}`;
    const n = document.createElement("span");
    n.className = "sec-num";
    n.textContent = s.number;
    a.append(n, document.createTextNode(s.title));
    if (s.alterations.length) {
      const mark = document.createElement("span");
      mark.className = "altered-dot";
      mark.title = "Changed by an Alteration Act";
      mark.setAttribute("aria-label", "changed by an Alteration Act");
      a.append(mark);
    }
    item.append(a);
    return item;
  }

  /**
   * Draw the change log: later changes first, then each Alteration with its sections.
   */
  drawChanges() {
    const summary = this.library.listChanges();
    for (const change of this.library.changes) {
      const li = document.createElement("li");
      li.className = "change later";
      const head = document.createElement("p");
      head.className = "change-head";
      head.innerHTML = "";
      const date = document.createElement("time");
      date.dateTime = change.assented;
      date.textContent = new Date(change.assented + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      const name = document.createElement("strong");
      name.textContent = change.title;
      head.append(date, name);
      const text = document.createElement("p");
      text.textContent = change.summary;
      const status = document.createElement("p");
      status.className = "status-note";
      status.textContent = change.text_status_note;
      const sources = document.createElement("p");
      sources.className = "sources";
      sources.append("Sources: ");
      change.sources.forEach((src, i) => {
        const a = document.createElement("a");
        a.href = src.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = src.title;
        sources.append(a);
        if (i < change.sources.length - 1) {
          sources.append(" · ");
        }
      });
      li.append(head, text, status, sources);
      this.changes.append(li);
    }
    for (const alt of [...summary.alterations].reverse()) {
      const li = document.createElement("li");
      li.className = "change";
      const details = document.createElement("details");
      const head = document.createElement("summary");
      head.textContent = `${alt.alteration} (${alt.year}): ${alt.sections_changed.length} sections`;
      const list = document.createElement("ul");
      list.className = "inline-list";
      for (const label of alt.sections_changed) {
        const number = label.split(" ")[0];
        const item = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#s${number}`;
        a.textContent = `s. ${number}`;
        a.title = label;
        item.append(a);
        list.append(item);
      }
      details.append(head, list);
      li.append(details);
      this.changes.append(li);
    }
  }

  /**
   * Run the page's own search.
   *
   * :param event: The form's submit event.
   */
  onSearch(event) {
    event.preventDefault();
    this.showResults(this.search(this.searchInput.value));
  }

  /**
   * Search the Constitution: the same call the assistant's search tool makes.
   *
   * :param query: The words to find.
   * :return: The Library's search result.
   */
  search(query) {
    return this.library.search(query, 8);
  }

  /**
   * Show search results under the search box.
   *
   * :param found: A Library search result.
   */
  showResults(found) {
    this.results.replaceChildren();
    if (!found.ok) {
      const p = document.createElement("p");
      p.textContent = found.reason;
      this.results.append(p);
      return;
    }
    if (!found.results.length) {
      const p = document.createElement("p");
      p.textContent = "Nothing in the Constitution matches those words. Try other words, or ask the assistant below.";
      this.results.append(p);
      return;
    }
    const list = document.createElement("ol");
    for (const r of found.results) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = r.link;
      a.textContent = `${r.cite}: ${r.title}`;
      const snip = document.createElement("p");
      snip.textContent = r.snippet;
      li.append(a, snip);
      list.append(li);
    }
    this.results.append(list);
  }

  /**
   * Open the section or schedule the address names, such as #s35 or #sch-second.
   */
  followHash() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (/^s\d+[A-Za-z]?$/.test(hash)) {
      this.showSection(hash.slice(1));
    } else if (hash.startsWith("sch-")) {
      this.showSchedule(hash);
    }
  }

  /**
   * Show one section in the reader, with its history and any later change.
   *
   * :param number: The section number.
   * :return: True when the section exists.
   */
  showSection(number) {
    const s = this.library.byNumber.get(sectionNumber(number));
    if (!s) {
      return false;
    }
    const facts = this.library.getSection(s.number);
    this.reader.replaceChildren();
    const where = document.createElement("p");
    where.className = "eyebrow";
    where.textContent = [facts.chapter, facts.part].filter(Boolean).join(" · ");
    const h = document.createElement("h2");
    h.id = "reader-heading";
    h.tabIndex = -1;
    h.textContent = `Section ${s.number}. ${s.title}`;
    this.reader.append(where, h);
    for (const change of facts.later_changes) {
      const warn = document.createElement("p");
      warn.className = "later-warning";
      warn.textContent = `May be affected by ${change.title} (signed ${change.assented}). ${change.summary} Its official text is not in this library yet.`;
      this.reader.append(warn);
    }
    if (s.subsections.length) {
      for (const p of s.subsections) {
        const para = document.createElement("p");
        para.className = "provision";
        para.id = `s${s.number}-${p.label.replace(/[()]/g, "")}`;
        if (p.label) {
          const label = document.createElement("span");
          label.className = "sub-label";
          label.textContent = p.label;
          para.append(label);
        }
        para.append(p.text);
        this.reader.append(para);
      }
    } else {
      const para = document.createElement("p");
      para.className = "provision";
      para.textContent = s.text;
      this.reader.append(para);
    }
    this.appendHistory(s.alterations, facts.source_page);
    this.reader.hidden = false;
    this.reader.scrollIntoView({ behavior: "smooth", block: "start" });
    h.focus({ preventScroll: true });
    return true;
  }

  /**
   * Show a schedule in the reader.
   *
   * :param id: The schedule's id, such as "sch-second".
   */
  showSchedule(id) {
    const sch = this.library.schedules.find((x) => x.id === id);
    if (!sch) {
      return;
    }
    this.reader.replaceChildren();
    const h = document.createElement("h2");
    h.tabIndex = -1;
    h.textContent = sch.name;
    this.reader.append(h);
    for (const change of this.library.laterChanges(sch.name)) {
      const warn = document.createElement("p");
      warn.className = "later-warning";
      warn.textContent = `Changed by ${change.title} (signed ${change.assented}). ${change.summary} Its official text is not in this library yet.`;
      this.reader.append(warn);
    }
    const pre = document.createElement("div");
    pre.className = "schedule-text";
    pre.textContent = sch.text;
    this.reader.append(pre);
    this.appendHistory(sch.alterations, this.library.pageUrl(sch.pdf_page));
    this.reader.hidden = false;
    this.reader.scrollIntoView({ behavior: "smooth", block: "start" });
    h.focus({ preventScroll: true });
  }

  /**
   * Add the alteration notes and the source link under the text.
   *
   * :param alterations: The provision's alteration notes.
   * :param sourceUrl: The link to its page in the source PDF.
   */
  appendHistory(alterations, sourceUrl) {
    if (alterations.length) {
      const h = document.createElement("h3");
      h.textContent = "History";
      const list = document.createElement("ul");
      list.className = "history";
      for (const a of alterations) {
        const li = document.createElement("li");
        li.textContent = a.note;
        list.append(li);
      }
      this.reader.append(h, list);
    }
    const src = document.createElement("p");
    src.className = "sources";
    const a = document.createElement("a");
    a.href = sourceUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "See this page in the source PDF ↗";
    src.append(a);
    this.reader.append(src);
  }
}

await App.start();
