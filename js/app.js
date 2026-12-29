// The civic library's page: search, browse by chapter, read a section, and see what
// changed. The page's own search box and the assistant (site-actions.js) use the same
// Library methods, so both give the same answers.
import { Library, sectionNumber } from "./library.js";
import { Act } from "./acts.js";

/**
 * Runs the library page. One instance, App.page, exists per page.
 */
export class App {
  /**
   * The page object that the page, site-actions.js and site.js share. Set once below.
   */
  static page = null;

  /**
   * The width from which the book sits beside the desk, as in styles.css.
   */
  static WIDE = "(min-width: 60em)";

  /**
   * Find the page's elements.
   *
   * The tabs, the search box and the other pages work at once. The books follow when they arrive.
   */
  constructor() {
    this.library = null;
    this.reader = document.querySelector("#reader");
    this.results = document.querySelector("#search-results");
    this.searchForm = document.querySelector("#search-form");
    this.searchInput = document.querySelector("#search-input");
    this.chapters = document.querySelector("#chapter-list");
    this.changes = document.querySelector("#change-list");
    this.currency = document.querySelector("#currency-note");
    this.contents = document.querySelector("#contents");
    // The Act that is open, or null for the Constitution.
    this.act = null;
    this.page = document.querySelector("#book-page");
    this.title = document.title;
    // Every section and schedule in the order of the book, for Previous and Next.
    this.order = [];
  }

  /**
   * Load the data, draw the page and follow the address's #section.
   *
   * :return: A promise of the page object.
   */
  static async start() {
    App.page = new App();
    App.page.wake();
    const loading = document.querySelector("#book-loading");
    try {
      App.page.library = await Library.load();
      loading.remove();
      document.querySelector("#contents").hidden = false;
      App.page.draw();
      return App.page;
    } catch (error) {
      loading.remove();
      App.page.say("");
      document.querySelector("#load-error").hidden = false;
      document.querySelector("#contents").hidden = true;
      document.querySelector("#search-form").hidden = true;
      console.error("The library could not load", error);
      return null;
    }
  }

  /**
   * Wire up what does not need the books, and open the page that the address names.
   */
  wake() {
    this.wireTabs();
    this.searchForm.addEventListener("submit", this.onSearch.bind(this));
    const turn = () => {
      if (this.library) {
        this.followHash();
      } else {
        this.showPage(location.hash === "#about" ? "about" : "home", location.hash);
      }
    };
    window.addEventListener("hashchange", turn);
    turn();
  }

  /**
   * Draw the chapter list and the change log, and wire up the links.
   */
  draw() {
    this.drawCurrency();
    this.drawChapters();
    this.drawShelf();
    this.drawChanges();
    this.wireBook();
    document.addEventListener("click", this.onLinkClick.bind(this));
    this.turnTo("");
    if (document.body.dataset.view === "home") {
      this.showPage("home", location.hash);
    }
    this.followHash();
    if (this.waiting) {
      this.answerSearch();
    }
  }

  /**
   * Say how current the text is, and flag later changes.
   */
  drawCurrency() {
    const later = this.library.changes.map((c) => c.short);
    this.currency.textContent = later.length
      ? `Up to date to the Fifth Alteration (2023), with the ${later.join(" and ")} shown on each section it changes.`
      : "Up to date to the Fifth Alteration (2023).";
  }

  /**
   * List the chapters, each opening to its sections.
   */
  drawChapters() {
    const groups = new Map();
    const all = [...this.library.sections];
    for (const added of this.library.newSections.values()) {
      if (!this.library.byNumber.has(added.number)) {
        // An inserted section, such as 317A, goes right after the section it follows.
        const at = all.findIndex((x) => x.number === String(parseInt(added.number, 10)));
        all.splice(at + 1, 0, added);
      }
    }
    this.order = [...all.map((s) => `s${s.number}`), ...this.library.schedules.map((x) => x.id)];
    for (const s of all) {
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
   * Draw the shelf, which switches between the books, and the contents of each Act.
   */
  drawShelf() {
    const shelf = document.querySelector("#shelf");
    const book = (id, name) => {
      const a = document.createElement("a");
      a.href = `#${id}`;
      a.dataset.book = id;
      a.textContent = name;
      if (id === "contents") {
        a.setAttribute("aria-current", "true");
      }
      shelf.append(a);
    };
    book("contents", "The Constitution");
    for (const act of this.library.acts) {
      book(act.id, act.shelf);
      const box = document.createElement("div");
      box.className = "act-contents";
      box.dataset.book = act.id;
      box.hidden = true;
      const title = Object.assign(document.createElement("h2"), { textContent: act.name, tabIndex: -1 });
      const note = Object.assign(document.createElement("p"), { className: "muted", textContent: `${act.short === act.shelf ? "" : `Cited as ${act.short}. `}${act.holds}` });
      const nav = document.createElement("nav");
      nav.setAttribute("aria-label", "Parts and sections");
      const parts = new Map();
      let start = null;
      for (const s of act.sections) {
        // A law printed without parts can have headings of the library's own, which have no number.
        const part = s.chapter.number || s.chapter.title;
        if (!parts.has(part)) {
          const details = document.createElement("details");
          details.open = part === act.open;
          const summary = document.createElement("summary");
          summary.append(Object.assign(document.createElement("span"), { className: "chapter-num", textContent: s.chapter.number ? `Part ${s.chapter.number}` : s.chapter.range }), Object.assign(document.createElement("span"), { textContent: s.chapter.title }));
          const list = Object.assign(document.createElement("ol"), { className: "section-list" });
          details.append(summary, list);
          if (details.open && parts.size) {
            start = App.startAt(summary, s.chapter.title);
          }
          nav.append(part ? details : list);
          parts.set(part, list);
        }
        const item = document.createElement("li");
        const a = document.createElement("a");
        a.href = act.link(s.number);
        a.append(Object.assign(document.createElement("span"), { className: "sec-num", textContent: s.number.replace("S", "") }), s.title);
        item.append(a);
        parts.get(part).append(item);
      }
      box.append(title, note, ...App.scopeNote(act), ...(start ? [start] : []), nav);
      this.contents.append(box);
    }
  }

  /**
   * A button to the part of an Act that most people need, when other parts come before it.
   *
   * :param summary: The part's heading, which opens and closes it.
   * :param title: The part's title.
   * :return: The button, in a paragraph.
   */
  static startAt(summary, title) {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "quiet", textContent: `Go to ${title}` });
    button.addEventListener("click", () => {
      summary.parentElement.open = true;
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ block: "start" });
    });
    const p = Object.assign(document.createElement("p"), { className: "start-at" });
    p.append(button);
    return p;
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
    if (s.version || this.library.laterChanges(`s${s.number}`).some((c) => c.clauses || c.replaced_by)) {
      const mark = document.createElement("span");
      mark.className = "altered-dot later";
      mark.setAttribute("role", "img");
      mark.title = "Changed by the Sixth Alteration (2026)";
      mark.setAttribute("aria-label", "changed by the Sixth Alteration, 2026");
      a.append(mark);
    } else if (s.alterations.length) {
      const mark = document.createElement("span");
      mark.className = "altered-dot";
      mark.setAttribute("role", "img");
      mark.title = "Changed by an Alteration Act, 2010 to 2023";
      mark.setAttribute("aria-label", "changed by an Alteration Act, 2010 to 2023");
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
      this.changes.append(this.laterChangeCard(change));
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
        a.textContent = number;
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
   * A timeline card for a change made after the base text: what it does, which provisions
   * it changes, how sure the wording is, and its sources.
   *
   * :param change: The change-log entry.
   * :return: The list item.
   */
  laterChangeCard(change) {
    const li = document.createElement("li");
    li.className = "change later";
    const head = document.createElement("p");
    head.className = "change-head";
    const date = document.createElement("time");
    date.dateTime = change.assented;
    date.textContent = `Signed ${new Date(change.assented + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
    const name = document.createElement("strong");
    name.textContent = change.title;
    head.append(date, name);
    const text = document.createElement("p");
    text.textContent = change.summary;
    li.append(head, text);

    if (change.explanatory_memorandum?.length) {
      const memo = document.createElement("details");
      const sum = document.createElement("summary");
      sum.textContent = "The Bill's explanatory memorandum";
      memo.append(sum);
      for (const para of change.explanatory_memorandum) {
        const p = document.createElement("p");
        p.className = "memo";
        p.textContent = para;
        memo.append(p);
      }
      li.append(memo);
    }

    const label = document.createElement("p");
    label.className = "list-label";
    label.textContent = `Sections and schedules it changes (${change.affects.length})`;
    const list = document.createElement("ul");
    list.className = "inline-list";
    for (const a of change.affects) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      if (a.ref.startsWith("s")) {
        link.href = `#${a.ref}`;
        link.textContent = a.ref.slice(1);
      } else {
        link.href = `#sch-${a.ref.split(" ")[0].toLowerCase()}`;
        link.textContent = a.ref;
      }
      link.title = `Clause ${a.clauses.join(", ")}`;
      item.append(link);
      list.append(item);
    }
    li.append(label, list);

    if (change.renamed_terms) {
      const renamed = document.createElement("p");
      renamed.className = "memo";
      renamed.textContent = change.renamed_terms.note;
      li.append(renamed);
    }
    const status = document.createElement("p");
    status.className = "status-note";
    status.textContent = change.text_status_note;
    li.append(status, this.sourceLine(change.sources));
    return li;
  }

  /**
   * A line of source links, each labelled with what it is a source for.
   *
   * :param sources: The change's sources, each with role, title and url.
   * :return: The paragraph.
   */
  sourceLine(sources) {
    const roles = { text: "Wording", assent: "Signing reported by" };
    const line = document.createElement("p");
    line.className = "sources";
    for (const role of ["text", "assent"]) {
      const group = sources.filter((x) => (x.role || "text") === role);
      if (!group.length) {
        continue;
      }
      const span = document.createElement("span");
      span.className = "source-group";
      span.append(`${roles[role]}: `);
      group.forEach((src, i) => {
        const a = document.createElement("a");
        a.href = src.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = src.title;
        span.append(a);
        if (i < group.length - 1) {
          span.append(", ");
        }
      });
      line.append(span);
    }
    return line;
  }

  /**
   * Run the page's own search.
   *
   * :param event: The form's submit event.
   */
  onSearch(event) {
    event.preventDefault();
    if (!window.matchMedia(App.WIDE).matches) {
      // Put the phone's keyboard away, so it does not cover the results.
      this.searchInput.blur();
    }
    if (!this.library) {
      this.waiting = true;
      const ring = Object.assign(document.createElement("span"), { className: "spinner", ariaHidden: "true" });
      document.querySelector("#found").replaceChildren(ring, "Opening the books, then searching");
      return;
    }
    this.answerSearch();
  }

  /**
   * Show what the books say about the words in the search box.
   */
  answerSearch() {
    const number = this.searchInput.value.trim().match(/^(?:sections?|sec|s)?[.\s]*(\d{1,3}[a-z]?)$/i);
    if (number) {
      this.showNumber(number[1].toUpperCase());
      return;
    }
    this.showResults(this.search(this.searchInput.value), this.searchInput.value);
    this.showActResults(this.searchInput.value);
  }

  /**
   * Answer a search for a section's number with that section.
   *
   * :param number: The number, such as "35".
   */
  showNumber(number) {
    const section = this.library.getSection(number);
    this.say(section.ok ? "1 section found" : `There is no section ${number}. The Constitution ends at section ${this.library.sections.at(-1).number}.`);
    this.results.replaceChildren();
    const acts = this.library.acts.filter((act) => act.section(number));
    if (section.ok || acts.length) {
      const list = document.createElement("ol");
      const add = (href, text) => {
        const li = document.createElement("li");
        li.append(Object.assign(document.createElement("a"), { href, textContent: text }));
        list.append(li);
      };
      if (section.ok) {
        add(`#s${section.section}`, `Section ${section.section}: ${section.title}`);
      }
      acts.forEach((act) => add(act.link(number), `${act.cite(`Section ${number}`)}: ${act.section(number).title}`));
      this.say(list.children.length === 1 ? "1 section found" : `${list.children.length} sections with that number`);
      this.results.append(list);
    }
  }

  /**
   * Say above the results what the search found.
   *
   * :param text: The words.
   */
  say(text) {
    document.querySelector("#found").textContent = text;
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
   * Add what the Acts on the question's subject say to the search results. When the Constitution has
   * nothing, every Act is searched.
   *
   * :param query: The words searched for.
   */
  showActResults(query) {
    const inConstitution = [...this.results.children];
    const books = inConstitution.length ? this.library.booksFor(query) : this.library.acts;
    if (books.length > 1) {
      // Fewer of the Constitution's, so that the other laws are in reach.
      [...this.results.querySelectorAll("ol > li")].slice(4).forEach((li) => li.remove());
    }
    const heading = (text) => Object.assign(document.createElement("h2"), { className: "law", textContent: text });
    const parts = books.map((book) => {
      if (book === this.library) {
        return [heading("The Constitution"), ...inConstitution];
      }
      const found = book.search(query, 4);
      return found.ok && found.results.length ? [heading(book.shelf), this.resultList(found.results, query)] : null;
    }).filter(Boolean);
    if (parts.length > 1) {
      this.say("The closest matches in each law");
    } else if (parts.length && !inConstitution.length) {
      this.say("The closest matches");
    }
    if (parts.length > 1 || !inConstitution.length) {
      const urgent = inConstitution.length && books.find((book) => book.urgent);
      this.results.replaceChildren(...(urgent ? [App.urgentNote(urgent)] : []), ...parts.flat());
    }
  }

  /**
   * Show search results under the search box.
   *
   * :param found: A Library search result.
   * :param query: The words searched for, to mark them in the results.
   */
  showResults(found, query) {
    this.results.replaceChildren();
    if (!found.ok) {
      this.say(found.reason);
      return;
    }
    if (!found.results.length) {
      this.say("Nothing in the Constitution matches those words. Try other words, or ask the question instead.");
      return;
    }
    this.say(found.results.length === 1 ? "1 match" : `The ${found.results.length} closest matches`);
    this.results.append(this.resultList(found.results, query));
  }

  /**
   * A list of search results.
   *
   * :param results: The results, from the Library or an Act.
   * :param query: The words searched for.
   * :return: The list.
   */
  resultList(results, query) {
    const list = document.createElement("ol");
    for (const r of results) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = r.link;
      a.append(`${r.cite}: `, ...this.marked(r.title, query));
      const snip = document.createElement("p");
      snip.append(...this.marked(r.snippet, query));
      li.append(a);
      if (r.related) {
        const why = document.createElement("span");
        why.className = "related-tag";
        why.textContent = `Related: ${r.related.join(", ")}`;
        li.append(" ", why);
      }
      li.append(snip);
      list.append(li);
    }
    return list;
  }

  /**
   * Text with the words that match a query marked.
   *
   * :param text: The text.
   * :param query: The words searched for.
   * :return: The list of nodes and strings to append.
   */
  marked(text, query) {
    return this.library.highlight(text, query).map((piece) => {
      if (!piece.hit) {
        return piece.text;
      }
      const mark = document.createElement("mark");
      mark.textContent = piece.text;
      return mark;
    });
  }

  /**
   * Open the section again when a visitor clicks the link the address already shows, because
   * the browser sends no hashchange event then.
   *
   * :param event: The click event.
   */
  onLinkClick(event) {
    const link = event.target.closest?.("a[href^='#']");
    if (link && (link.getAttribute("href") === location.hash || (link.getAttribute("href") === "#" && !location.hash))) {
      this.followHash();
    }
  }

  /**
   * Show what the address names: a section (#s35), a subsection (#s35-4), a schedule
   * (#sch-second), the contents (#contents), the list of what changed in
   * the Constitution (#changes), or the other page (#about).
   */
  followHash() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash === "about") {
      this.showPage(hash);
      return;
    }
    const wasHome = document.body.dataset.view === "home";
    this.showPage("home", hash);
    if (hash === "changes") {
      document.querySelector("#not-found").hidden = true;
      this.showContents(true);
      const log = document.querySelector("#changes");
      log.open = true;
      log.scrollIntoView({ block: "start" });
      log.querySelector("summary").focus({ preventScroll: true });
      return;
    }
    const place = hash.match(/^s(\d+[A-Za-z]?)(?:-(\d+[A-Za-z]?))?$/);
    const act = this.library.acts.find((a) => hash === a.id || hash.startsWith(`${a.id}-`));
    if (act) {
      const [, number = "", subsection = ""] = hash.split("-");
      document.querySelector("#not-found").hidden = true;
      if (!number) {
        this.showContents(true, act);
      } else if (!this.showActSection(act, number.toUpperCase(), subsection)) {
        this.showContents(true, act);
        this.sayMissing(`The library does not hold section ${number} of this Act. Choose from the contents below.`);
      }
      return;
    }
    const opened = place ? this.showSection(place[1], place[2] || "") : hash.startsWith("sch-") && this.showSchedule(hash);
    const missing = !opened && (place || hash.startsWith("sch-"));
    document.querySelector("#not-found").hidden = true;
    if (missing) {
      this.sayMissing(`There is no ${place ? `section ${place[1]}` : "such schedule"} in the Constitution. Choose from the contents below.`);
    }
    if (!opened && (missing || hash === "contents" || !wasHome || !this.reader.hidden)) {
      this.showContents(hash === "contents" || Boolean(missing));
    }
  }

  /**
   * Say above the contents that the address names something the library does not have.
   *
   * :param text: The words.
   */
  sayMissing(text) {
    Object.assign(document.querySelector("#not-found"), { textContent: text, hidden: false });
  }

  /**
   * Show one of the site's two pages and mark it in the menu.
   *
   * :param view: "home" or "about".
   * :param hash: What the address names on the home page, if anything.
   */
  showPage(view, hash = "") {
    const moved = document.body.dataset.view !== view;
    document.body.dataset.view = view;
    for (const page of document.querySelectorAll("[data-page]")) {
      page.hidden = page.dataset.page !== view;
    }
    for (const link of document.querySelectorAll(".site-head nav a")) {
      if (link.dataset.view === view) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    }
    document.title = view === "home" ? this.title : `${document.querySelector(`#${view}-heading`).textContent} | Civic Library`;
    if (view !== "home") {
      document.body.classList.remove("reading");
    }
    if (moved && !hash) {
      window.scrollTo(0, 0);
      document.querySelector(view === "home" ? "#main" : `#${view}-heading`).focus({ preventScroll: true });
    }
  }

  /**
   * Switch between asking and searching, by click or with the arrow keys.
   */
  wireTabs() {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const choose = (tab) => {
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      }
      tab.focus();
    };
    for (const tab of tabs) {
      tab.addEventListener("click", () => {
        choose(tab);
        if (tab.id === "tab-search") {
          this.searchInput.focus();
        }
      });
      tab.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          choose(tabs[1 - tabs.indexOf(tab)]);
        }
      });
    }
  }

  /**
   * Wire up the book's Back button, for phones, and the address to copy.
   */
  wireBook() {
    document.querySelector("#book-close").addEventListener("click", this.close.bind(this));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && document.body.classList.contains("reading")) {
        this.close();
      }
    });
    // Remember where the reader came from, to go back to the same answer or result.
    document.addEventListener("click", (event) => {
      const link = event.target.closest?.("a.cite-link, a[href^='#s'], .results a, .section-list a, .inline-list a");
      if (link && !link.closest(".book-bar, .reader")) {
        this.from = link;
      }
    });
    document.querySelector("#mcp-copy").addEventListener("click", async () => {
      const said = document.querySelector("#mcp-said");
      try {
        await navigator.clipboard.writeText(document.querySelector("#mcp-url").textContent);
        said.textContent = "Copied";
        setTimeout(() => {
          said.textContent = "";
        }, 4000);
      } catch {
        said.textContent = "Select the address and copy it";
      }
    });
  }

  /**
   * Close the section that covers a phone's screen, and return to the link that opened it.
   */
  close() {
    const from = this.from;
    history.pushState(null, "", from?.closest("#changes") ? "#changes" : location.pathname + location.search);
    this.followHash();
    from?.scrollIntoView({ block: "center" });
    from?.focus({ preventScroll: true });
  }

  /**
   * Show a book's table of contents.
   *
   * :param focus: True to move to it, when the visitor asked for it.
   * :param act: The Act, or null for the Constitution.
   */
  showContents(focus, act = null) {
    this.act = act;
    const open = act ? act.id : "contents";
    for (const box of this.contents.querySelectorAll("div[data-book]")) {
      box.hidden = box.dataset.book !== open;
    }
    for (const link of document.querySelectorAll("#shelf a")) {
      if (link.dataset.book === open) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    }
    this.reader.hidden = true;
    this.contents.hidden = false;
    document.body.classList.remove("reading");
    this.turnTo("");
    document.title = act ? `${act.name} | Civic Library` : this.title;
    this.page.scrollTop = 0;
    if (focus) {
      this.contents.querySelector(`div[data-book="${open}"] h2`).focus({ preventScroll: true });
      if (!window.matchMedia(App.WIDE).matches) {
        document.querySelector(".book").scrollIntoView();
      }
    }
  }

  /**
   * A line that reports a mistake in what is open, by email.
   *
   * :param name: What is open, such as "Section 35".
   * :param act: The open Act's id, or "" for the Constitution.
   * :param id: Its address on this page.
   * :return: The line.
   */
  static reportLine(name, act, id) {
    const line = Object.assign(document.createElement("p"), { className: "sources" });
    line.append(Object.assign(document.createElement("a"), { href: App.reportAddress(document.querySelector("#contact-email").textContent, name, act, id), textContent: "Report a mistake on this page" }));
    return line;
  }

  /**
   * The email link that reports a mistake. A sent email stays on the phone, so it does not name the
   * laws on violence, for someone whose phone is checked at home.
   *
   * :param email: Who reads the reports.
   * :param name: What is open.
   * :param act: The open Act's id, or "".
   * :param id: Its address on this page.
   * :return: The mailto address.
   */
  static reportAddress(email, name, act, id) {
    const quiet = ["vapp", "lagos", "child", "lagoschild"].includes(act);
    const subject = quiet ? "Civic Library: a mistake" : `Civic Library: a mistake in ${name}`;
    const body = quiet ? "What is wrong, and in which section?\n\n" : `Page: https://civic-library.pages.dev/#${id}\n\nWhat is wrong?\n\n`;
    return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  /**
   * Point Previous and Next at the neighbours of what is open.
   *
   * :param id: The open section's or schedule's address, such as "s35", or "" for the contents.
   */
  turnTo(id) {
    const order = this.act ? this.act.sections.map((s) => `${this.act.id}-${s.number}`) : this.order;
    const name = (x) => (x.startsWith("sch-") ? this.library.schedules.find((s) => s.id === x).name
      : this.act ? this.act.cite(`Section ${x.split("-")[1]}`) : `Section ${x.slice(1)}`);
    const at = order.indexOf(id);
    const point = (selector, neighbour, word) => {
      const link = document.querySelector(selector);
      if (!neighbour) {
        link.removeAttribute("href");
        return;
      }
      link.href = `#${neighbour}`;
      link.setAttribute("aria-label", `${word}: ${name(neighbour)}`);
    };
    if (id) {
      this.reader.append(App.reportLine(name(id), this.act?.id || "", id));
    }
    point("#book-prev", at > 0 ? order[at - 1] : "", "Previous");
    point("#book-next", at >= 0 ? order[at + 1] : "", "Next");
    const contents = document.querySelector("#book-contents");
    // The Act's name is left out on a phone, where the section names it just below.
    const bar = document.querySelector("#book-where");
    if (id && this.act) {
      bar.replaceChildren(Object.assign(document.createElement("span"), { className: "law-name", textContent: `${this.act.short} ` }), Act.place(id.split("-")[1]));
    } else {
      bar.textContent = id ? name(id) : "";
    }
    contents.href = this.act ? `#${this.act.id}` : "#contents";
    if (id) {
      contents.removeAttribute("aria-current");
    } else {
      contents.setAttribute("aria-current", "true");
    }
  }

  /**
   * Whom to call in danger, with a link that dials the number.
   *
   * :param act: An Act with an urgent line.
   * :return: The note.
   */
  static urgentNote(act) {
    const note = Object.assign(document.createElement("p"), { className: "scope urgent" });
    const [before, after] = act.urgent.split("112");
    note.append(before, Object.assign(document.createElement("a"), { href: "tel:112", textContent: "112" }), after);
    return note;
  }

  /**
   * What to read first: whom to call in danger, and who an Act covers when that is not everyone, with
   * a link to its definition.
   *
   * :param act: The Act.
   * :param number: The open section, or "" for the contents.
   * :return: The notes, or none.
   */
  static scopeNote(act, number = "") {
    const urgent = act.urgent ? [App.urgentNote(act)] : [];
    if (!act.scope || (number && number === act.scope.section)) {
      return urgent;
    }
    const note = Object.assign(document.createElement("p"), { className: "scope", textContent: `${act.scope.text} ` });
    if (act.scope.section) {
      note.append(Object.assign(document.createElement("a"), { href: act.link(act.scope.section), textContent: act.scope.link }));
    }
    return [...urgent, note];
  }

  /**
   * Show one section of an Act in the reader.
   *
   * :param act: The Act.
   * :param number: The section number.
   * :param subsection: Optional subsection to go to.
   * :return: True when the library holds the section.
   */
  showActSection(act, number, subsection = "") {
    const section = act.section(number);
    if (!section) {
      return false;
    }
    this.act = act;
    const where = Object.assign(document.createElement("p"), { className: "where", textContent: [act.name, Act.partName(section)].filter(Boolean).join(", ") });
    const h = Object.assign(document.createElement("h2"), { id: "reader-heading", tabIndex: -1, textContent: `${Act.place(section.number)}. ${section.title}` });
    const note = act.noteFor(number);
    const aside = note ? [Object.assign(document.createElement("p"), { className: "scope", textContent: `${note.text} ` })] : [];
    if (note?.see) {
      aside[0].append(Object.assign(document.createElement("a"), { href: `#${note.see.id}-${note.see.section}`, textContent: `Read ${note.see.act} Section ${note.see.section}` }));
    }
    this.reader.replaceChildren(where, h, ...App.scopeNote(act, number), ...aside, this.column("", section.subsections, { address: `${act.id}-${section.number}` }));
    this.appendHistory([], act.pageUrl(section));
    this.reader.querySelector(".sources a").textContent = "See this page in the official copy";
    const target = subsection && document.getElementById(`${act.id}-${section.number}-${subsection}`);
    if (target) {
      target.classList.add("cited");
    }
    this.turnTo(`${act.id}-${section.number}`);
    document.title = `${act.cite(`Section ${section.number}`)}. ${section.title} | Civic Library`;
    this.reveal(target || h);
    return true;
  }

  /**
   * Show one section in the reader. A section the Sixth Alteration replaced shows the new
   * wording beside the 2023 wording; one it amended shows the 2023 text beside the
   * clauses that change it; an inserted one shows its new text.
   *
   * :param number: The section number.
   * :param subsection: Optional subsection to go to, such as "4". When the section has no such
   *   subsection, the reader opens at the top.
   * :return: True when the section exists.
   */
  showSection(number, subsection = "") {
    const facts = this.library.getSection(number);
    if (!facts.ok) {
      return false;
    }
    this.act = null;
    const old = this.library.byNumber.get(facts.section);
    this.reader.replaceChildren();
    const where = document.createElement("p");
    where.className = "where";
    where.textContent = [facts.chapter, facts.part].filter(Boolean).join(", ");
    const h = document.createElement("h2");
    h.id = "reader-heading";
    h.tabIndex = -1;
    h.textContent = `Section ${facts.section}. ${facts.title}`;
    this.reader.append(where, h);

    if (facts.old_wording || !old) {
      // Replaced or inserted: the new wording is the current text.
      const badge = document.createElement("p");
      badge.className = "version-badge";
      badge.textContent = facts.version;
      this.reader.append(badge);
      const newCol = this.column("New wording", facts.subsections, { section: facts.section });
      if (facts.old_wording) {
        const oldCol = this.column("2023 wording (replaced)", old.subsections.length ? old.subsections : [{ label: "", text: old.text }], { faded: true });
        this.reader.append(this.compare(newCol, oldCol));
      } else {
        this.reader.append(newCol);
      }
      for (const change of facts.later_changes || []) {
        this.reader.append(this.clausePanel(change));
      }
      this.appendStatus(facts.text_status_note, facts.source);
      if (old) {
        this.appendHistory(old.alterations, facts.old_wording.source_page, "History of the 2023 wording");
      }
    } else {
      const text = this.column(facts.later_changes.some((c) => c.clauses) ? "2023 wording" : "", old.subsections.length ? old.subsections : [{ label: "", text: old.text }], { section: facts.section });
      const changed = facts.later_changes.filter((c) => c.clauses);
      if (changed.length) {
        const side = document.createElement("div");
        changed.forEach((c) => side.append(this.clausePanel(c)));
        this.reader.append(this.compare(text, side));
      } else {
        this.reader.append(text);
      }
      for (const c of facts.later_changes.filter((x) => x.renamed_terms && !x.clauses)) {
        this.reader.append(this.renamePanel(c));
      }
      if (changed.length) {
        this.appendStatus(changed[0].text_status_note, changed[0].source);
      }
      this.appendHistory(old.alterations, facts.source_page);
    }
    const target = subsection && document.getElementById(`s${facts.section}-${subsection.toUpperCase()}`);
    if (target) {
      target.classList.add("cited");
    }
    this.turnTo(`s${facts.section}`);
    document.title = `${h.textContent} | Civic Library`;
    this.reveal(target || h);
    return true;
  }

  /**
   * Show a schedule in the reader, beside the clauses of any later change to it.
   *
   * :param id: The schedule's id, such as "sch-second".
   * :return: True when the schedule exists.
   */
  showSchedule(id) {
    const sch = this.library.schedules.find((x) => x.id === id);
    if (!sch) {
      return false;
    }
    this.act = null;
    this.reader.replaceChildren();
    const h = document.createElement("h2");
    h.id = "reader-heading";
    h.tabIndex = -1;
    h.textContent = sch.name;
    this.reader.append(h);
    const text = document.createElement("div");
    text.className = "schedule-text";
    text.textContent = sch.text;
    if (sch.id === "sch-first") {
      App.drawStates(text);
    }
    const later = this.library.laterChanges(sch.name).filter((c) => c.clauses);
    if (later.length) {
      const col = document.createElement("div");
      const label = document.createElement("h3");
      label.className = "col-label";
      label.textContent = "2023 wording";
      col.append(label, text);
      const side = document.createElement("div");
      later.forEach((c) => side.append(this.clausePanel(c)));
      this.reader.append(this.compare(col, side));
      this.appendStatus(later[0].text_status_note, later[0].source);
    } else {
      this.reader.append(text);
    }
    this.appendHistory(sch.alterations, this.library.pageUrl(sch.pdf_page));
    this.turnTo(sch.id);
    document.title = `${sch.name} | Civic Library`;
    this.reveal(h);
    return true;
  }

  /**
   * Draw the First Schedule's list of states as the table it is in print. If the table cannot
   * load, the plain text stays.
   *
   * :param text: The element that holds the schedule's text.
   */
  static async drawStates(text) {
    try {
      const response = await fetch(new URL("../data/states.json", import.meta.url));
      const { before, rows, after } = await response.json();
      const table = document.createElement("table");
      table.className = "states";
      const cells = (tag, scope, words) => words.map((word, i) => {
        const cell = document.createElement(i ? tag : "th");
        if (cell.tagName === "TH") {
          cell.scope = scope;
        }
        cell.textContent = word;
        return cell;
      });
      const head = table.createTHead().insertRow();
      head.append(...cells("th", "col", ["State", "Local Government Areas", "Capital City"]));
      const body = table.createTBody();
      for (const row of rows) {
        body.insertRow().append(...cells("td", "row", [row.state, row.areas, row.capital]));
      }
      text.replaceChildren(before, table, after);
    } catch (error) {
      console.warn("The table of states could not load", error);
    }
  }

  /**
   * A column of provisions with an optional label.
   *
   * :param label: The column's label, or "".
   * :param parts: The subsections, each with label and text.
   * :param faded: True to show it as replaced wording.
   * :param address: The section's own address, when it is not the Constitution's.
   * :param section: The section number, to give each subsection an address such as #s35-4. Left out
   *   for replaced wording, so an address always means the current text.
   * :return: The column element.
   */
  column(label, parts, { faded = false, section = "", address = section && `s${section}` } = {}) {
    const col = document.createElement("div");
    col.className = faded ? "col replaced" : "col";
    if (label) {
      const h = document.createElement("h3");
      h.className = "col-label";
      h.textContent = label;
      col.append(h);
    }
    for (const p of parts) {
      const para = document.createElement("p");
      para.className = p.heading ? "provision heading" : p.form ? "provision form" : "provision";
      if (p.label && address) {
        para.id = `${address}-${p.label.replace(/[()]/g, "")}`;
        para.tabIndex = -1;
      }
      if (p.label) {
        const span = document.createElement("span");
        span.className = "sub-label";
        span.textContent = p.label;
        para.append(span);
      }
      for (const piece of App.lines(p.text)) {
        para.append(piece.item ? Object.assign(document.createElement("span"), { className: piece.sub ? "item sub" : "item", textContent: piece.text }) : piece.text);
      }
      col.append(para);
    }
    return col;
  }

  /**
   * Split a provision before its lettered paragraphs, (a), (b) and so on, so each can start a new
   * line. Only the layout changes: the pieces join back into the exact text.
   *
   * :param text: The provision's text.
   * :return: The pieces, each with text, and item true for a lettered paragraph.
   */
  static lines(text) {
    const cuts = [];
    let next = "a";
    for (const match of text.matchAll(/ \(([a-z])\) /g)) {
      const before = text.slice(0, match.index);
      // "paragraph (a) of this subsection" and "subsection (1) (a)" only refer to a paragraph.
      if (match[1] !== next || /(paragraphs?|subsections?|sections?|\)|\([a-z]\) (?:and|or|to))$/i.test(before) || /^\W*(of this|of sub|of para|and \()/.test(text.slice(match.index + match[0].length))) {
        continue;
      }
      cuts.push(match.index + 1);
      next = String.fromCharCode(next.charCodeAt(0) + 1);
    }
    if (cuts.length < 2) {
      return App.subLines({ text });
    }
    return [{ text: text.slice(0, cuts[0]) }, ...cuts.map((at, i) => ({ text: text.slice(at, cuts[i + 1]), item: true }))].flatMap(App.subLines);
  }

  /**
   * Split a piece at its own numbered list, "(i) ... (ii) ...", so that each has its own line.
   *
   * :param piece: A piece from lines().
   * :return: The pieces, with sub set on the numbered ones.
   */
  static subLines(piece) {
    const cuts = [];
    for (const number of App.ROMAN) {
      const at = piece.text.indexOf(`(${number}) `, cuts.at(-1) || 0);
      if (at < 0 && number === "xx") {
        continue; // The Police Act's list of ranks is printed without one.
      }
      if (at < 0 || (at > 0 && !/[—:;,.] (?:and |or )?$/.test(piece.text.slice(0, at)))) {
        break;
      }
      cuts.push(at);
    }
    if (cuts.length < 2) {
      return [piece];
    }
    const items = cuts.map((at, i) => ({ text: piece.text.slice(at, cuts[i + 1]), item: true, sub: true }));
    return cuts[0] ? [{ ...piece, text: piece.text.slice(0, cuts[0]) }, ...items] : items;
  }

  /**
   * The numbers of a list inside a lettered paragraph.
   */
  static ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv",
    "xvi", "xvii", "xviii", "xix", "xx", "xxi", "xxii", "xxiii", "xxiv", "xxv", "xxvi", "xxvii"];

  /**
   * Put two columns side by side (stacked on narrow screens).
   *
   * :param left: The first column.
   * :param right: The second column.
   * :return: The grid element.
   */
  compare(left, right) {
    const grid = document.createElement("div");
    grid.className = "compare";
    grid.append(left, right);
    return grid;
  }

  /**
   * A panel quoting the clauses of a later change that alter this provision.
   *
   * :param change: One entry of later_changes, with clauses.
   * :return: The panel.
   */
  clausePanel(change) {
    const panel = document.createElement("aside");
    panel.className = "clause-panel";
    const h = document.createElement("h3");
    h.className = "col-label";
    h.textContent = `Changed by the ${change.change}`;
    panel.append(h);
    for (const c of change.clauses || []) {
      const label = document.createElement("p");
      label.className = "clause-label";
      label.textContent = `Clause ${c.clause}: ${c.heading}`;
      panel.append(label);
      for (const para of c.text.split("\n")) {
        const p = document.createElement("p");
        p.className = "clause-text";
        p.textContent = para;
        panel.append(p);
      }
    }
    if (change.renamed_terms) {
      const p = document.createElement("p");
      p.className = "memo";
      p.textContent = change.renamed_terms;
      panel.append(p);
    }
    return panel;
  }

  /**
   * A note that a later change renames terms this provision uses.
   *
   * :param change: One entry of later_changes, with renamed_terms.
   * :return: The note.
   */
  renamePanel(change) {
    const p = document.createElement("p");
    p.className = "later-warning";
    p.textContent = `${change.change}: ${change.renamed_terms}`;
    return p;
  }

  /**
   * Add how sure the new wording is, and a link to where it comes from.
   *
   * :param note: The change's text_status_note.
   * :param url: The address of the document its wording comes from.
   */
  appendStatus(note, url) {
    const p = document.createElement("p");
    p.className = "status-note";
    p.append(note + " ");
    if (url) {
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "Read the Bill";
      p.append(a);
    }
    this.reader.append(p);
  }

  /**
   * Show the reader, move the page to a place in it and put focus there. Only the book moves, so
   * the answer or search that led here stays where it was.
   *
   * :param place: The reader's heading, or the subsection that was cited.
   */
  reveal(place) {
    this.contents.hidden = true;
    this.reader.hidden = false;
    document.body.classList.add("reading");
    const go = () => {
      const offset = place.getBoundingClientRect().top - this.page.getBoundingClientRect().top + this.page.scrollTop;
      this.page.scrollTop = place.classList.contains("cited") ? Math.max(0, offset - 70) : 0;
    };
    go();
    // The law's typeface loads with the first section opened, and moves the lines when it arrives.
    if (document.fonts.status === "loading") {
      document.fonts.ready.then(() => place.isConnected && go());
    }
    place.focus({ preventScroll: true });
  }

  /**
   * Add the alteration notes and the source link under the text.
   *
   * :param alterations: The provision's alteration notes.
   * :param sourceUrl: The link to its page in the source PDF.
   * :param heading: The heading over the notes.
   */
  appendHistory(alterations, sourceUrl, heading = "History") {
    if (alterations.length) {
      const h = document.createElement("h3");
      h.textContent = heading;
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
    a.textContent = "See this page in the source PDF";
    src.append(a);
    this.reader.append(src);
  }
}

if (typeof document !== "undefined") {
  await App.start();
}
