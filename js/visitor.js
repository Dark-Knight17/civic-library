// What the visitor has said in this chat about where they are. Some laws apply in one state only,
// and free help is listed by state, so a guess gives the wrong law and the wrong phone numbers.
import { Act } from "./acts.js";

/**
 * Reads the visitor's own messages, never the assistant's.
 */
export class Visitor {
  /**
   * Large towns that name their state, beside the places in Act.PLACES.
   */
  static TOWNS = /\b(?:aba|umuahia|owerri|onitsha|awka|nnewi|warri|asaba|sapele|benin city|benin|auchi|uyo|eket|ikot ekpene|calabar|ogoja|yenagoa|makurdi|gboko|otukpo|maiduguri|yola|mubi|jalingo|damaturu|dutse|birnin kebbi|gusau|zaria|kafanchan|minna|suleja|bida|lafia|keffi|karu|mararaba|lokoja|okene|ilorin|offa|osogbo|oshogbo|ile[- ]?ife|ilesa|ogbomosho|ogbomoso|iseyin|akure|ado[- ]?ekiti|abeokuta|ijebu[- ]?ode|sagamu|shagamu|ota|lafenwa|abakaliki|nsukka|bukuru|bonny)\b/i;

  /**
   * The assistant's question about the state.
   */
  static ASKED = /\b(?:which|what) state\b|state (?:are )?you\b|which state you dey/i;

  /**
   * What the page adds when an answer forgot to ask.
   */
  static QUESTION = "Which state are you in? Tell me, and I can check what your state's law adds and who can help you for free there.";
  static PIDGIN = "Which state you dey? Tell me, make I check wetin your state law add and who fit help you free for there.";

  /**
   * The areas of Lagos that section 1(3) of the Tenancy Law leaves out.
   */
  static NO_TENANCY_LAW = /\b(?:ikoyi|victoria island|v\.?i\.?(?=[\s,.?!]|$)|apapa|ikeja gra|gra,? ikeja)/i;
  static LEFT_OUT = "The Lagos Tenancy Law does not cover Apapa, Ikeja GRA, Ikoyi or Victoria Island (Lagos Tenancy Law Section 1(3)). So its rules on rent, notice and eviction do not apply there, and this library does not hold the law that does.";

  /**
   * A sentence that asks for the state.
   */
  static ASKING = /\s*[^.?!:\n]*\bwhich state (?:(?:are )?you\b|you dey)[^.?!\n]*\?/gi;

  /**
   * Work out the visitor's place from the messages, the newest first.
   *
   * :param said: The visitor's messages, oldest first.
   * :param asked: True when the assistant's last answer before the newest message asked for the state.
   * :return: "Lagos", "Abuja", "other" for any other state, or "" when none was named.
   */
  static placeIn(said, asked = false) {
    for (const text of [...said].reverse()) {
      const place = Act.placeOf(text) || (Visitor.TOWNS.test(text) ? "other" : "");
      if (place) {
        return place;
      }
    }
    // A short reply to the question is a place this list does not know, unless it says no.
    const last = (said.at(-1) || "").trim();
    return asked && last && last.split(/\s+/).length <= 3 && !/\b(?:no|not|don't|dont|why|what|thanks?|thank|ok|okay|yes|help)\b/i.test(last) ? "other" : "";
  }

  /**
   * The visitor's place in the chat on this page.
   *
   * :return: As placeIn(), or null when there is no chat to read, such as in a test or for another site's agent.
   */
  static place() {
    const messages = typeof document === "undefined" ? [] : [...document.querySelectorAll("#ns-msgs > .ns-msg.user, #ns-msgs > .ns-msg.bot:not(.ns-consent)")];
    const mine = messages.filter((m) => m.matches(".user"));
    if (!mine.length) {
      return null;
    }
    const before = messages.slice(0, messages.indexOf(mine.at(-1))).filter((m) => m.matches(".bot")).at(-1);
    return Visitor.placeIn(mine.map((m) => m.textContent), Visitor.ASKED.test(before?.textContent || ""));
  }

  /**
   * Whether the visitor's own words put them in an area of Lagos that its Tenancy Law leaves out.
   *
   * :param said: The visitor's messages. Left out, they are read from the chat on this page.
   * :return: True when they do.
   */
  static leftOut(said = typeof document === "undefined" ? [] : [...document.querySelectorAll("#ns-msgs > .ns-msg.user")].map((m) => m.textContent)) {
    return said.some((text) => Visitor.NO_TENANCY_LAW.test(text));
  }

  /**
   * Take the question about the state out of an answer: every time when the state is known, and all
   * but the last time when it is not.
   *
   * :param answer: The answer's element.
   * :param known: Whether the visitor has named a place.
   */
  static askOnce(answer, known) {
    const walker = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      if (walker.currentNode.data.search(Visitor.ASKING) >= 0) {
        nodes.push(walker.currentNode);
      }
    }
    for (const node of known ? nodes : nodes.slice(0, -1)) {
      node.data = node.data.replace(Visitor.ASKING, "").trimStart();
      const block = node.parentElement.closest("p, li");
      if (block && !block.textContent.trim()) {
        block.remove();
      }
    }
  }

  /**
   * Keep a state's own laws out of a search until the visitor has named that state, and tell the agents to ask.
   *
   * :param library: The loaded Library.
   * :param args: The search's arguments, from the agent.
   * :param place: The visitor's place, from place().
   * :param leftOut: Whether they are where the Tenancy Law does not apply, from leftOut().
   * :return: The search's result.
   */
  static search(library, args, place = Visitor.place(), leftOut = Visitor.leftOut()) {
    if (place === null) {
      return library.searchActs(args.query, args.limit || 4, args.state || "");
    }
    const query = place === "Lagos" ? args.query : args.query.replace(/\blagos(?: state)?\b/gi, " ").trim() || args.query;
    const found = library.searchActs(query, args.limit || 4, place === "other" ? "Kano" : place);
    if (found.ok && place !== "Lagos") {
      found.laws = found.laws.filter((law) => !law.law.includes("Lagos State"));
    }
    if (found.ok && leftOut && Act.TOPICS.rent.test(args.query)) {
      found.laws = found.laws.filter((law) => !law.law.startsWith("Tenancy"));
      return { not_held: `${Visitor.LEFT_OUT} Say this first, and cite only Section 1(3). Give no other section of that Law and no limit on rent or notice from it. Do not say who is right. Say that what the tenancy agreement says matters most, then offer to ask Legal Aid Finder: the Citizens' Mediation Bureau helps anyone living in Lagos.`, ...found };
    }
    return place || !found.ok
      ? found
      : { ask_state: "The visitor has not named a state. Do not guess one, and do not say what any state's own law says. Answer from these federal laws, then end by asking which state they are in, so that you can check that state's law and find free help there.", ...found };
  }

  /**
   * Refuse a Lagos law to an agent whose visitor is not in Lagos.
   *
   * :param act: The Act's short name.
   * :param place: The visitor's place, from place().
   * :param section: The section asked for.
   * :param leftOut: Whether they are where the Tenancy Law does not apply, from leftOut().
   * :return: The refusal, or null.
   */
  static refuse(act, place = Visitor.place(), section = "", leftOut = Visitor.leftOut()) {
    if (leftOut && act.includes("Tenancy") && section !== "1") {
      return { ok: false, reason: Visitor.LEFT_OUT };
    }
    if (place === null || place === "Lagos" || !act.startsWith("Lagos")) {
      return null;
    }
    return { ok: false, reason: `This is a law of Lagos State only, and the visitor has ${place ? "named another state" : "not named a state. Do not guess: ask which state they are in"}. ${act.includes("Tenancy") ? "The library holds no other tenancy law." : "Use the federal Act: the Child's Rights Act or the VAPP Act."}` };
  }

  /**
   * Whether an answer should have asked for the state and did not.
   *
   * :param asked: The visitor's newest message.
   * :param answer: The answer's text.
   * :param earlier: The earlier answers' text: the question is asked once.
   * :param place: The visitor's place.
   * :return: The question to add, or "".
   */
  static question(asked, answer, earlier, place) {
    const about = /\b(?:Child's Rights Act|VAPP Act|tenancy law|your state)\b/.test(answer) || /\b(?:i|i'm|me|my|we|us|our|dem|them)\b/i.test(asked);
    if (place !== "" || !about || Visitor.ASKED.test(answer) || Visitor.ASKED.test(earlier)) {
      return "";
    }
    return /\b(?:dey|don|wetin|abeg|no fit|una|dem|pikin|oga)\b/i.test(asked) ? Visitor.PIDGIN : Visitor.QUESTION;
  }
}
