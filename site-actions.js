// Registers the civic library's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Every action here only reads. Each wraps a method of the shared Library in
// js/library.js, which the page's own search and reader use too, so the assistant
// and the page give the same answers.
import { Act, Gap } from "./js/acts.js";
import { Library, ALTERATIONS } from "./js/library.js";
import { Visitor } from "./js/visitor.js";

/**
 * The seven Schedules, by name.
 */
const SCHEDULES = ["First Schedule", "Second Schedule", "Third Schedule", "Fourth Schedule", "Fifth Schedule", "Sixth Schedule", "Seventh Schedule"];

/**
 * Describes the library's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.searchAction());
    actions.register(SiteActions.sectionAction());
    actions.register(SiteActions.scheduleAction());
    actions.register(SiteActions.changesAction());
    actions.register(SiteActions.infoAction());
    actions.register(SiteActions.searchActsAction());
    actions.register(SiteActions.actSectionAction());
  }

  /**
   * Describe the search over the Constitution's text.
   *
   * :return: The action definition.
   */
  static searchAction() {
    return {
      name: "search_constitution",
      description: "Search the full text of Nigeria's 1999 Constitution (as altered to 2023) for the sections and subsections that match a question. Returns citations such as 'Section 35(4)', titles, chapters and short snippets, best match first. The first three results also have the provision's full text, which you may quote without reading it again, its later_changes, and limits: the other subsections that limit it, define its words or set a condition for it. Always read limits before you answer: they can reverse the answer. not_held means the law that answers the question is not in the library: say so first. A result with related was found only through a related word. For any other result, read the provision with website_get_section before quoting it. Search again with other words if the results do not fit, for example the Constitution's own terms ('personal liberty', 'expression', 'assembly', 'compulsory acquisition').",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 2, maxLength: 200, description: "Plain words for what to find, such as 'police detention without charge' or 'freedom of religion'." },
          limit: { type: "integer", minimum: 1, maximum: 12, description: "How many results to return. Default 6." },
          chapter: { type: "string", enum: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"], description: "Search only one chapter. Chapter IV is Fundamental Rights; II is Fundamental Objectives; III is Citizenship." },
        },
      },
      execute: SiteActions.search,
    };
  }

  /**
   * Search through the shared library.
   *
   * :param args: The validated arguments.
   * :return: A promise of the search result.
   */
  static async search(args) {
    const library = await Library.load();
    return Gap.mark(args.query, library.search(args.query, args.limit || 6, args.chapter || ""), Visitor.place() || "");
  }

  /**
   * Describe reading one section.
   *
   * :return: The action definition.
   */
  static sectionAction() {
    return {
      name: "get_section",
      description: "Read the exact current text of one section of the Constitution, or one of its subsections, with its chapter, version, history and source link. For a section the Sixth Alteration (2026) replaced (214, 215, 216) or inserted (317A), the text is the new wording, and old_wording holds the replaced 2023 wording. For a section it amended, later_changes holds the exact text of each clause that changes it, and renamed_terms when it renames words the section uses. When you ask for one subsection, limits holds the other subsections that limit it, define its words or set a condition for it: always read them, because they can reverse the answer. Quote only from this result, and cite new wording with its clause, using text_status_note.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["section"],
        properties: {
          section: { type: "string", minLength: 1, maxLength: 12, description: "The section number, such as '35', '16A' or '317A'." },
          subsection: { type: "string", minLength: 1, maxLength: 6, description: "Optional subsection, such as '4' or '1A'. Leave out for the whole section." },
        },
      },
      execute: SiteActions.section,
    };
  }

  /**
   * Read a section through the shared library.
   *
   * :param args: The validated arguments.
   * :return: A promise of the section, or {ok: false, reason}.
   */
  static async section(args) {
    const library = await Library.load();
    return library.getSection(args.section, args.subsection || "");
  }

  /**
   * Describe reading one Schedule.
   *
   * :return: The action definition.
   */
  static scheduleAction() {
    return {
      name: "get_schedule",
      description: "Read one of the Constitution's seven Schedules. First: states and local government areas. Second: the Exclusive and Concurrent Legislative Lists (what the National Assembly and state Houses may make laws on). Third: federal and state bodies such as INEC and the Police Service Commission. Fourth: functions of local government councils. Fifth: Code of Conduct for public officers. Sixth: election tribunals. Seventh: oaths. Give a query to get only the matching items, which is best for the long Second and Third Schedules. later_changes holds the exact text of any later clause that changes the Schedule, such as the Sixth Alteration's new items on police.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["schedule"],
        properties: {
          schedule: { type: "string", enum: SCHEDULES, description: "Which Schedule." },
          query: { type: "string", maxLength: 120, description: "Optional words to find, such as 'police' or 'railways'." },
        },
      },
      execute: SiteActions.schedule,
    };
  }

  /**
   * Read a schedule through the shared library.
   *
   * :param args: The validated arguments.
   * :return: A promise of the schedule, or {ok: false, reason}.
   */
  static async schedule(args) {
    const library = await Library.load();
    return library.getSchedule(args.schedule, args.query || "");
  }

  /**
   * Describe listing the changes to the Constitution.
   *
   * :return: The action definition.
   */
  static changesAction() {
    return {
      name: "list_changes",
      description: "List how the Constitution has changed. With no alteration: a summary of the First to Fifth Alterations (2010 to 2023) with the sections each changed, plus later changes. With 'First Alteration' to 'Fifth Alteration': the note for every provision it changed. With 'Sixth Alteration' or 'later': the change's summary, its Bill's explanatory memorandum, every clause with the provisions it changes, how sure the library is of its wording (text_status_note) and its sources. For a clause's exact wording, read the provision with website_get_section or website_get_schedule.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          alteration: { type: "string", enum: [...ALTERATIONS, "Sixth Alteration", "later"], description: "Optional: one Alteration, or 'later' for every change after 2023." },
        },
      },
      execute: SiteActions.changes,
    };
  }

  /**
   * List changes through the shared library.
   *
   * :param args: The validated arguments.
   * :return: A promise of the change list.
   */
  static async changes(args) {
    const library = await Library.load();
    return library.listChanges(args.alteration || "");
  }

  /**
   * Describe the search over the Acts.
   *
   * :return: The action definition.
   */
  static searchActsAction() {
    return {
      name: "search_acts",
      description: "Search the Acts the library holds beside the Constitution. Now: the Federal Competition and Consumer Protection Act, 2018 (FCCPA), on refunds, faulty or fake goods, bad service, prices, receipts, adverts, unfair terms and complaints; the Police Act, 2020, on arrest, search, statements, bail, warrants, protests, missing persons, complaints about officers, and how the Force is run; the Anti-Torture Act, 2017; the Child's Rights Act, 2003, on child marriage, child work, abuse, schooling, custody and children accused of an offence; the Child's Rights Law of Lagos State, 2007, on the same for a child in Lagos; the Violence Against Persons (Prohibition) Act, 2015 (VAPP Act), on domestic violence, rape, stalking, threats, harmful traditions and protection orders; the Protection Against Domestic Violence Law of Lagos State, 2007; the Tenancy Law of Lagos State, 2011, on rent, notice to quit, eviction and what landlords and tenants owe each other, in Lagos only; the Matrimonial Causes Act, on divorce, separation, void marriages, custody, maintenance and property after a registry or church marriage; part of the Environmental Management and Protection Law of Lagos State, 2017 (Lagos Environment Law), on noise, smoke, smells, refuse, drains and other nuisances; the Labour Act, on pay, deductions, notice, sacking, leave, maternity, hours, redundancy, apprentices, domestic workers, recruiting agents and jobs abroad; the Employee's Compensation Act, 2010, on injury, illness and death from work, for any kind of employee; the Pension Reform Act, 2014, on pension contributions, withdrawals and complaints; the Freedom of Information Act, 2011, on asking public bodies for records; and the Data Protection Act, 2023, on personal data, privacy, consent, leaks and unwanted marketing. It searches only the Acts on the question's subject. Results have citations such as 'FCCPA Section 122' or 'FOI Act Section 4', best match first. The first three have the full text, which you may quote, and limits, the other subsections that change it. who_it_covers says who or where an Act covers when that is not everyone, urgent says whom to call in danger, what_next says how to act on the right, ask_state means the visitor has not said where they are, so end by asking, and not_held means the law that answers the question is not in the library: say so first.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 2, maxLength: 200, description: "Plain words for what to find, such as 'refund for defective goods' or 'price higher than displayed'." },
          limit: { type: "integer", minimum: 1, maximum: 12, description: "How many results to return from each Act. Default 4." },
          state: { type: "string", maxLength: 40, description: "The visitor's state, such as 'Lagos', whenever they gave it. Some laws apply in one state only." },
        },
      },
      execute: async (args) => Gap.mark(args.query, Visitor.search(await Library.load(), args), Visitor.place() ?? Act.placeOf(args.state || "")),
    };
  }

  /**
   * Describe reading one section of an Act.
   *
   * :return: The action definition.
   */
  static actSectionAction() {
    return {
      name: "get_act_section",
      description: "Read the exact text of one section of an Act, or one subsection. FCCPA sections most asked about: 122 (return goods for a full refund), 132 (three months to return faulty goods), 131 (right to good quality), 130 (bad service), 115 (displayed price), 118 (receipt), 120 (cancel a booking), 125 (misleading claims), 127 and 129 (unfair terms), 136 (injury or damage), 145 (the seller must prove), 146 (how to complain), 167 (definitions). Police Act: 32 (no arrest over a debt or contract), 34 (handcuffs), 35 (rights on arrest), 36 (no arrest in place of someone else), 37 (humane treatment), 38 (arrest without a warrant), 43 (taken to a station), 49 to 51 and 54 (stop and search), 59 (search warrant), 60 (statements), 62 to 64 (bail), 83 (protests), 90 (missing persons), 131 and 133 (complaints about officers). Anti-Torture Act: 2 (what torture is), 4 (forced confessions), 5 and 6 (complaints), 7 (doctor), 9 (penalties). Labour Act: 5 (deductions), 7 (written terms), 11 (notice), 13 (hours and rest), 15 (when pay is due), 16 (sick leave), 18 (annual leave), 20 (redundancy), 23, 39, 40, 45 and 47 (recruiting agents and jobs abroad), 54 (maternity), 59 (children), 73 (forced labour), 81 (complaints), 91 (who is a worker). Child's Rights Act: 11 (dignity), 42 to 50 (protecting a child in danger), 63 (paternity tests), 83 and 84 (guardians), 100 to 105 (fostering), 126 to 133 (adoption), 14 (parental care and maintenance), 15 (education), 21 to 23 (child marriage), 28 (work), 30 (hawking, begging, trafficking), 31 and 32 (sexual abuse), 69 (custody), 210 to 212 (arrest and detention), 221 (no prison, flogging or death penalty). Lagos Child's Rights Law, for a child in Lagos: 10 (dignity), 13 (parental care and maintenance), 14 (education), 20 and 21 (child marriage), 25 (work), 26 (hawking, begging, trafficking), 27 and 28 (sexual abuse), 37 to 40 (protecting a child in danger), 57 (paternity tests), 62 to 66 (custody), 74 to 76 (guardians), 92 to 96 (fostering), 116 to 122 (adoption), 142 (free lawyer), 196 to 198 (arrest and detention), 207 (no prison, flogging or death penalty), 210 (penalties), and Schedule 1 (orders for a parent to pay for a child). VAPP Act: 1 (rape), 4 and 18 (threats), 6 (female circumcision), 9 (thrown out of home), 14 (emotional abuse), 15 (widows), 16 (abandoned family), 17 (stalking), 19 (spousal battery), 28 to 31 (protection orders), 32 (what the police must do), 38 (victims' rights), 46 (definitions), 47 (where it applies). Lagos Domestic Violence Law: 2 (apply for protection), 3 (police and health workers must help), 4 (arrest), 5 (interim order), 7 (what an order can do), 12 (which court), 15 (penalties), 18 (who and what it covers). Lagos Tenancy Law: 1 (areas left out), 4 (rent in advance), 5 (receipt), 6 (a tenant's rights), 7 and 8 (duties of tenant and landlord), 10 (deposits and service charges), 11 (agent's and lawyer's fees), 13 (how long a notice is), 16 (the seven days' notice after it), 18 (how a notice is given), 25 (when a court can order a tenant out), 29 (a landlord who refuses rent), 37 (unreasonable increase), 44 (forcing a tenant out is an offence). Matrimonial Causes Act: 2 (which court), 3 (void marriages), 15 and 16 (grounds for divorce), 28 (when a court may refuse), 30 (first two years), 33 (marrying again), 39 (judicial separation), 56 to 58 (when a divorce is final), 70 (maintenance), 71 (custody), 72 (property), 73 (what orders a court can make), 114 (marriages left out), and Schedule 3 (taking maintenance from pay). Lagos Environment Law: 118 (parties and trading on roads), 120 (burning refuse), 124 and 177 (noise and loudspeakers), 125 (drains), 129 (what a nuisance is), 130 (notice to stop it), 132 (taking it to court yourself), 137 (litter), 195 and 521 (penalties). Employee's Compensation Act: 4 (tell the employer in 14 days), 5 (what the employer must report), 6 (apply in one year), 7 (injury, also on the way to work), 8 (mental stress), 9 (disease), 13 (cannot sign it away), 14 (no deductions), 17 (death), 21 to 25 (what is paid), 26 (treatment), 55 (appeal), 73 (who is an employee). Pension Reform Act: 2 (who is covered), 4 (rates and life insurance), 7 and 16 (taking money out), 8 (death), 11 (paying in within 7 working days, and the penalty), 13 (changing company), 84 (minimum pension), 99 (penalties), 106 and 107 (complaints and court). FOI Act: 1 (the right), 3 (how to ask), 4 (7 days), 6 (extension), 7 (refusal), 8 (fees), 11, 12 and 14 to 17 (what may be refused), 20 (court within 30 days). Data Protection Act: 25 and 26 (lawful use and consent), 30 (sensitive data), 34 (see, correct, delete), 35 (withdraw consent), 36 (object, marketing), 40 (breaches), 46 (complaints), 51 (damages).",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["act", "section"],
        properties: {
          act: { type: "string", enum: ["FCCPA", "Police Act", "Anti-Torture Act", "Child's Rights Act", "Lagos Child's Rights Law", "VAPP Act", "Lagos Domestic Violence Law", "Lagos Tenancy Law", "Matrimonial Causes Act", "Lagos Environment Law", "Labour Act", "Employee's Compensation Act", "Pension Reform Act", "FOI Act", "Data Protection Act"], description: "Which Act." },
          section: { type: "string", minLength: 1, maxLength: 12, description: "The section number, such as '122', or a Schedule of the Lagos Child's Rights Law or the Matrimonial Causes Act, such as 'Schedule 1'." },
          subsection: { type: "string", minLength: 1, maxLength: 6, description: "Optional subsection, such as '2', or a Schedule's paragraph." },
        },
      },
      execute: async (args) => Visitor.refuse(args.act, undefined, args.section) || (await Library.load()).getActSection(args.act, args.section, args.subsection || ""),
    };
  }

  /**
   * Describe reading the library's own facts.
   *
   * :return: The action definition.
   */
  static infoAction() {
    return {
      name: "get_library_info",
      description: "Read what this library holds and does not hold, which edition its text is, how current it is, and its note that it gives no legal advice. Call it when the visitor asks about anything outside the Constitution's text, such as another Act, a state law, a court case or a bill, or asks how current the text is.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: SiteActions.info,
    };
  }

  /**
   * Read the library's facts.
   *
   * :return: A promise of the facts.
   */
  static async info() {
    const library = await Library.load();
    return library.info();
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
export { SiteActions };
