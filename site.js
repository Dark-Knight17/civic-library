// Mounts the assistant inside the existing page. Load it with:
//   <script type="module" src="site.js"></script>
// The page needs the mount markup from assistant-section.html.
// Every action on this site only reads, so no action needs the confirmation dialog, and
// this file does not import the page script.
import { Library } from "./js/library.js";
import { Act, Gap } from "./js/acts.js";
import { PhoneLinks } from "./js/phone-links.js";
import { ChatManners } from "./js/chat-manners.js";
import { AgentSteps } from "./js/agent-steps.js";
import { ModelChoice } from "./js/model-choice.js";
import { NextStep } from "./js/next-step.js";
import { Visitor } from "./js/visitor.js";

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before each irreversible action, it shows its own
 * confirmation dialog, written for the visitor.
 */
export class AssistantMount {
  /**
   * The first chat message once the visitor has a key: what the assistant can do here.
   */
  static GREETING = "Ask about your rights, your job, your children, or something you bought. I answer from the law and name each section, so you can open it and check. I'm not a lawyer.";

  /**
   * The confirmation dialog's words for each irreversible action. Name each button after
   * what it does, so that "Cancel" never has two meanings. With no irreversible action,
   * leave this empty.
   */
  static DIALOGS = {};

  /**
   * How long the assistant may take to load before the page says why, in milliseconds.
   */
  static SLOW_MS = 8000;
  static SLOW_WORDS = "Still loading. Your connection may be slow. You can use \"Search the text\" now.";

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    const slow = setTimeout(AssistantMount.saySlow, AssistantMount.SLOW_MS);
    try {
      // Load the runtime here, so a missing or broken runtime is reported too.
      const { boot } = await import("./runtime/index.js");
      const library = await Library.load();
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.classList.toggle("quiet", !needsKey);
      document.querySelector("#agent-app").toggleAttribute("data-needs-key", needsKey);
      status.textContent = needsKey
        ? "Assistant needs your AI provider key. Add it below, under \"How this assistant works\"."
        : "Assistant connected to this page.";
      if (!needsKey) {
        AssistantMount.greet();
        StarterQuestions.show(booted.engine);
      }
      new AgentSteps();
      new ModelChoice();
      AssistantMount.renameUnsaved();
      new ChatManners(([question]) => MatchingSections.list(library, question));
      CitationLinks.acts = library.acts;
      CitationLinks.watch(document.querySelector("#agent-app"));
      const partner = new PartnerNumbers(booted.engine);
      AnswerNotice.watch(booted.engine, library, partner);
      PhoneLinks.watch(document.querySelector("#agent-app"), partner.numbers, () => (partner.loaded ? null : partner.loading));
      return booted.engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.classList.remove("quiet");
      status.textContent = "The assistant could not load. Reload the page to try again.";
      document.querySelector("#agent-app").hidden = true;
      console.error("Assistant startup failed", error);
      return null;
    } finally {
      clearTimeout(slow);
    }
  }

  /**
   * On a slow connection, say so and name what works in the meantime.
   */
  static saySlow() {
    for (const place of document.querySelectorAll("#chat-loading, #assistant-status")) {
      place.textContent = AssistantMount.SLOW_WORDS;
    }
  }

  /**
   * Tell whether the chat needs the visitor's key before it can answer. This is the same
   * test as the runtime's "API key required" badge in runtime/ui.js.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
   */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Replace the runtime's general first chat message with GREETING. "New chat" keeps the
   * first message, so the greeting stays for the whole visit.
   */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Call the settings' empty entry "Not saved" instead of "Custom / unsaved". The runtime
   * redraws the list when a setup is saved or deleted, so this renames it each time.
   */
  static renameUnsaved() {
    const list = document.querySelector("#ns-profile");
    if (!list) {
      return;
    }
    const rename = () => {
      const blank = list.querySelector('option[value=""]');
      if (blank && blank.textContent !== "Not saved") {
        blank.textContent = "Not saved";
      }
    };
    rename();
    new MutationObserver(rename).observe(list, { childList: true });
  }

  /**
   * Ask the visitor to confirm actions before they run. One of this page's actions listed
   * in DIALOGS gets this page's dialog. Anything else, such as a partner site's action,
   * gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation, each with action, origin, effect
   *   and arguments.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason, when its own check refuses the action, or when a
   *   chat form bundles one of this page's DIALOGS actions with other actions.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    // This page's dialog shows one action with its details and runs the site's own check.
    // A chat form that bundles such an action with others would skip both, so nothing
    // runs.
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    // A partner's action can have the same name as one of this page's. It gets the
    // runtime's dialog, which names the partner's origin, and this page's check never runs.
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        // A dialog would offer a button that cannot work. The runtime runs nothing
        // and gives the agent this reason as an "Error from tool" message.
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask the visitor, with the runtime's consent card, whether to contact a partner site.
   * Focus the card while it waits, then put focus back in the chat.
   *
   * :param info: What the card shows, such as the partner's label and host and the request.
   * :return: The card's answer, unchanged: "allow", "always" or "decline". The runtime
   *   allows the call when this returns nothing.
   */
  static async consent(info) {
    // Help is listed by state. Without one from the visitor, the request would hold a guess.
    if (Visitor.place() === "") {
      PartnerNumbers.noState = true;
      return "decline";
    }
    // defaultConsent() adds the card at once. The card has no role, and the stylesheet
    // hides the status line while it waits, so name the card and focus its title.
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    // Answering the card removes its buttons, so focus may fall to the page body.
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Name the newest consent card after its title, for screen readers. Move focus to that
   * title when focus is in the chat or on the page body, not from the page's own form.
   */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    // A visitor typing in the page's own form keeps focus, and their keystrokes.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    // tabIndex -1 lets the title take focus. Enter cannot activate a title, so a stray
    // Enter answers nothing.
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action: its words from DIALOGS, the readable
   * details and the exact call. This is plain data, so tests can check it.
   *
   * :param item: An action waiting for confirmation, with action, origin, effect and
   *   arguments.
   * :return: The title, sentence, button labels, details, exact call text and the
   *   site's refusal, if any.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      // The dialog then opens the exact call, and the visitor decides.
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Give the readable details of one irreversible action, such as items, total, name,
   * email and what undoing it would cost, from the page's own read-only operations, so
   * no rule is copied here. When the operation's own check refuses the call, return
   * {refusal: reason}, and review() opens no dialog.
   *
   * :param action: The action name.
   * :param args: The action's arguments.
   * :return: Details by label, {refusal: reason}, or {} when the action has none.
   */
  static reviewDetails(action, args) {
    // This site has no irreversible action, so there are no details to add.
    return {};
  }

  /**
   * Open the confirmation dialog: a question, a plain sentence, the readable details,
   * the exact call under "Technical details", and two buttons.
   *
   * :param content: What the dialog says, from dialogContent().
   * :param resolve: Receives true when the visitor confirms, and false otherwise.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      // Without readable details, open the exact call, so the visitor still sees it.
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Remove the closed dialog and report the visitor's choice.
   *
   * :param dialog: The dialog that just closed.
   * :param resolve: Receives true when the visitor pressed the confirm button.
   */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /**
   * Put focus back in the chat input when a dialog or the consent card left it on the
   * page body. A chat form disables its controls when it is sent, so focus can fall to
   * the body, and the next Tab would start at the top of the page.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

/**
 * Offers the network's sample questions as buttons under the greeting. styles.css hides them
 * once the visitor has sent a message, and New chat brings them back.
 */
export class StarterQuestions {
  /**
   * How many of the manifest's sample_queries to offer.
   */
  static COUNT = 4;

  /**
   * Add the buttons above the message box.
   *
   * :param engine: The runtime's engine, whose manifest lists the sample questions.
   */
  static show(engine) {
    const questions = engine.top?.manifest?.networks?.[0]?.sample_queries || [];
    const bar = document.querySelector("#agent-app .ns-inputbar");
    if (!bar || !questions.length) {
      return;
    }
    const group = document.createElement("div");
    group.className = "starters";
    group.setAttribute("role", "group");
    group.setAttribute("aria-labelledby", "starters-label");
    group.append(Object.assign(document.createElement("p"), { id: "starters-label", textContent: "Or try one of these" }));
    for (const question of questions.slice(0, StarterQuestions.COUNT)) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = question;
      button.addEventListener("click", ChatManners.ask.bind(ChatManners, question));
      group.append(button);
    }
    bar.before(group);
  }
}

/**
 * Adds what an answer leaves out: that it stopped early, because half a rule can mislead, that a
 * quote is not the exact wording, or where its Sixth Alteration wording comes from. A model can
 * stop at its length limit, at a provider's filter on long quotes, or when the connection drops.
 */
export class AnswerNotice {
  /**
   * The finish reasons of a model reply that ended by itself.
   */
  static COMPLETE = new Set(["stop", "tool_calls"]);
  static TEXT = "This answer stopped early, so part of it is missing. Open the sections it names to read them in full, or ask again.";
  static QUOTE_TEXT = "The AI misquoted the law here, so we took out its wrong words or their quotation marks. Open the section to read the real wording.";
  static REMOVED = "[words removed: they are not in the law]";
  static SOURCE_TEXT = "The Sixth Alteration wording here is from the Bill as sent to the State Houses of Assembly. We have not yet seen the Act as published in the Official Gazette.";

  static UNBACKED_TEXT = "Part of this answer rests on general ideas about the law, not on a section you can open. Do not rely on that part.";

  /**
   * Words a model uses when it states a rule without a section behind it.
   */
  static UNBACKED = /\b(?:(?:general|basic|broad|established) (?:legal |law )?(?:principles?|rules?)|legal principles?|principles? of (?:law|fairness|justice|natural justice)|common law|(?:in|under) most states)\b/i;

  /**
   * Words that state a rule loosely. They are fine beside a section, and a guess without one.
   */
  static LOOSE = /\bgenerally (?:illegal|unlawful|against the law|not allowed|considered)\b/i;

  /**
   * A sentence that says bail is free. That is what the Police say, and no section here does, so
   * the page gives each its own source: icirnigeria.org/police-warn-officers-public-against-paying-for-bail (2026).
   */
  static FREE_BAIL = /[^.?!:\n"“”]*\b(?:bail (?:is|na|be|must be|should be|suppose (?:be|dey)|dey|supposed to be) (?:\w+ )?free|free bail)\b[^.?!\n"“”]*[.!]?/gi;
  static BAIL = "The Nigeria Police itself says that bail is free and that no officer should ask for money for it. The Police Act names no fee to pay to an officer. It speaks of a written promise to come back, which can have an amount in it.";
  static BAIL_PIDGIN = "Nigeria Police themselves talk say bail na free, and say no officer suppose ask for money for am. The Police Act no mention any money wey person go pay officer. E talk about paper wey person go sign say e go come back, and amount fit dey inside.";

  /**
   * Put what the law says about bail in place of a claim that it is free, once.
   *
   * :param text: A piece of the answer.
   * :param state: Remembers across pieces whether it has been said, in state.said.
   * :param pidgin: Whether the visitor wrote in Pidgin.
   * :return: The corrected text.
   */
  static plainBail(text, state, pidgin) {
    return text.replace(AnswerNotice.FREE_BAIL, (claim) => {
      const right = state.said ? "" : `${/^\s/.test(claim) ? " " : ""}${pidgin ? AnswerNotice.BAIL_PIDGIN : AnswerNotice.BAIL}`;
      state.said = true;
      return right;
    });
  }

  /**
   * Check each answer when its turn ends.
   *
   * :param engine: The runtime's engine, whose trace reports each model reply.
   * :param library: The loaded Library, to check quotes against, or null.
   * :param numbers: The PartnerNumbers, to say when a partner's numbers could not be checked, or null.
   */
  static watch(engine, library = null, numbers = null) {
    const bar = document.querySelector("#agent-app .ns-inputbar");
    if (!bar || !engine.trace?.addEventListener) {
      return;
    }
    let last;
    let partner = "";
    let askedPartner = false;
    engine.trace.addEventListener("event", (event) => {
      if (event.detail.kind === "tool_result") {
        partner = PartnerNumbers.trouble(event.detail.tool, event.detail.preview) || partner;
        askedPartner ||= PartnerNumbers.TOOL.test(event.detail.tool);
      }
      if (event.detail.kind === "model_call" && event.detail.phase === "end") {
        last = event.detail;
      }
    });
    new MutationObserver(() => {
      const answer = [...document.querySelectorAll("#ns-msgs > .ns-msg.bot")].pop();
      if (bar.dataset.turnActive === "false" && (last?.status === "error" || answer?.matches(".trouble") || answer?.textContent.startsWith("⚠️"))) {
        // No answer came, so there is no law, quote or partner's reply in it to check.
        partner = "";
        askedPartner = false;
        last = undefined;
        return;
      }
      if (bar.dataset.turnActive === "false" && partner && answer) {
        const text = partner;
        // Added after ChatManners has looked at the last message, which must still be the answer.
        queueMicrotask(() => AnswerNotice.add(answer, `${text} `).append(AnswerNotice.helpLink("Open Legal Aid Finder yourself.")));
      }
      if (bar.dataset.turnActive === "false" && askedPartner && !partner && answer) {
        numbers?.loading?.then(() => numbers.failed && AnswerNotice.add(answer, `${PartnerNumbers.UNCHECKED} `).append(AnswerNotice.helpLink("Open Legal Aid Finder yourself.")));
      }
      if (bar.dataset.turnActive === "false") {
        partner = "";
        askedPartner = false;
      }
      if (bar.dataset.turnActive === "false" && last && answer) {
        const message = [...document.querySelectorAll("#ns-msgs > .ns-msg.user")].pop();
        const asked = message?.textContent || "";
        if (message && last.status !== "error" && (message.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_PRECEDING)) {
          // The AI sent nothing back, so the last answer is an earlier one. Leave that alone, and never leave silence.
          message.parentElement.append(NextStep.silent(asked, Visitor.place()));
          last = undefined;
          return;
        }
        AnswerNotice.fixOpening(answer, asked);
        if (last.status !== "error" && AnswerNotice.isCut(last.finishReason, answer.textContent)) {
          AnswerNotice.add(answer, AnswerNotice.TEXT);
        }
        if (AnswerNotice.needsSource(answer.textContent)) {
          AnswerNotice.add(answer, AnswerNotice.SOURCE_TEXT);
        }
        if (library && AnswerNotice.fixQuotes(answer, library)) {
          AnswerNotice.add(answer, AnswerNotice.QUOTE_TEXT);
        }
        const earlier = [...document.querySelectorAll("#ns-msgs > .ns-msg.bot")].slice(1).filter((m) => m !== answer).map((m) => m.textContent).join("\n");
        Visitor.askOnce(answer, Boolean(Visitor.place()));
        const state = {};
        const walker = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          walker.currentNode.data = AnswerNotice.plainBail(walker.currentNode.data, state, Gap.PIDGIN.test(asked));
          walker.currentNode.data = NextStep.tidy(walker.currentNode.data, Visitor.place(), Visitor.ASKED.test(answer.textContent));
          walker.currentNode.data = NextStep.backup(walker.currentNode.data, state, Gap.PIDGIN.test(asked), Visitor.place());
          walker.currentNode.data = library ? AnswerNotice.rightSections(walker.currentNode.data, library) : walker.currentNode.data;
        }
        if (last.status !== "error") {
          NextStep.add(answer, asked, Visitor.place());
        }
        const question = last.status !== "error" && Visitor.question(asked, answer.textContent, earlier, Visitor.place());
        if (question) {
          answer.append(Object.assign(document.createElement("p"), { textContent: question }));
        }
        if (last.status !== "error" && Visitor.leftOut() && Act.TOPICS.rent.test(asked) && !/does not (?:cover|apply)|no (?:cover|dey apply)/i.test(answer.textContent.slice(0, 400))) {
          answer.prepend(Object.assign(document.createElement("p"), { textContent: Visitor.LEFT_OUT }));
        }
        const gap = last.status !== "error" && Gap.noteFor(asked, Visitor.place() || "");
        if (gap) {
          AnswerNotice.add(answer, `${gap} `).append(AnswerNotice.helpLink());
        }
        if (AnswerNotice.isUnbacked(answer.textContent)) {
          AnswerNotice.add(answer, AnswerNotice.UNBACKED_TEXT);
        }
        last = undefined;
      }
    }).observe(bar, { attributes: true, attributeFilter: ["data-turn-active"] });
  }

  /**
   * Tell whether an answer stopped early: the model said so, or the text ends inside a quote or a sentence.
   *
   * :param finishReason: The finish reason of the last model reply.
   * :param text: The answer's text.
   * :return: True when part of it is missing.
   */
  static isCut(finishReason, text) {
    const quotes = (text.match(/["“”]/g) || []).length;
    return !AnswerNotice.COMPLETE.has(finishReason)
      || (quotes % 2 === 1 && /[\w,;]\s*$/.test(text))
      || /(?:[,;:]|\s(?:or|and|the|an?|to|of|on|at|in|for|with|by|call))\s*$/i.test(text);
  }

  /**
   * Tell whether an answer leans on general principles. The agents are told not to, because the site
   * promises a section for every rule, but a model can still do it. The law's own words, in quotation
   * marks, do not count.
   *
   * :param text: The answer's text.
   * :return: True when it does.
   */
  static isUnbacked(text) {
    const own = text.replace(/["“][^"“”]*["”]/g, "");
    return AnswerNotice.UNBACKED.test(own) || (AnswerNotice.LOOSE.test(own) && !/\bsections?\s*\d/i.test(own));
  }

  /**
   * Tell whether a message asks something that yes or no can answer, in English or Pidgin.
   *
   * :param text: The visitor's message.
   * :return: True when it does.
   */
  static asksYesNo(text) {
    return /(?:^|[.!?,;:\n]\s*)(?:(?:so|and|but|then|please|abeg|hello|hi) )*(?:can|could|may|must|should|shall|will|would|is|isn't|are|aren't|am|was|were|do|does|don't|doesn't|did|has|have)\b(?! been)/i.test(text.trim())
      || /\b(?:fit|suppose|allowed|legal|illegal|right|abi)\b[^.!]*\?\s*$/i.test(text) && !/\b(?:what|which|who|how|when|where|why|wetin|who dey|how far)\b/i.test(text);
  }

  /**
   * Take "Generally yes" or "Generally no" off an answer to something that was not a yes or no
   * question, where it confuses: "I was sacked without notice" has nothing to say yes to.
   *
   * :param text: The answer's opening words.
   * :param asked: The visitor's message.
   * :return: The words without it.
   */
  static plainOpening(text, asked) {
    if (AnswerNotice.asksYesNo(asked)) {
      return text;
    }
    return text.replace(/^\s*(?:generally|usually|mostly)?,?\s*(?:yes|no)\s*[:,.;\u2013\u2014-]\s*(?:but\s+|because\s+)?(\S)/i, (_, first) => first.toUpperCase());
  }

  /**
   * Put the plain opening in the first words of an answer.
   *
   * :param answer: The answer's chat bubble.
   * :param asked: The visitor's message.
   */
  static fixOpening(answer, asked) {
    const first = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT, (n) => (n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)).nextNode();
    if (first) {
      const plain = AnswerNotice.plainOpening(first.nodeValue, asked);
      if (plain !== first.nodeValue) {
        first.nodeValue = plain;
      }
    }
  }

  /**
   * A link to who can help when the library cannot.
   *
   * :param text: The link's words.
   * :return: The link.
   */
  static helpLink(text = "Find free legal help in your state.") {
    return Object.assign(document.createElement("a"), { href: "https://legal-aid-finder.pages.dev/", textContent: text });
  }

  /**
   * Tell whether an answer quotes or cites Sixth Alteration wording without saying where it comes from. The
   * agents are told to say it, but a model can forget, and the reader must know.
   *
   * :param text: The answer's text.
   * :return: True when the note is missing.
   */
  static needsSource(text) {
    return /Sixth Alteration/i.test(text) && /["“]|clause \d/i.test(text) && !/gazett/i.test(text);
  }

  /**
   * Find the quotes in an answer that are not in the Constitution word for word. The agents are
   * told to copy the text, but a model can quote from memory. Short quotes are skipped, because
   * people also put quotation marks around single terms.
   *
   * :param text: The answer's text.
   * :param library: The loaded Library.
   * :return: The quotes that do not match.
   */
  static wrongQuotes(text, library) {
    return AnswerNotice.misquotes(text, library).map((x) => x.piece);
  }

  /**
   * How much of a wrong quote must stand in the law in one unbroken run for it to pass as a loose
   * retelling. Less than that is made up, even when it uses the law's phrases.
   */
  static CLOSE = 0.6;

  /**
   * How much of some words stands in the law in one unbroken run.
   *
   * :param words: The words, plain. The corpus must be ready.
   * :return: The length of the longest run it holds, as a share of all the words.
   */
  static closeness(words) {
    const list = words.split(" ");
    let longest = 0;
    for (let start = 0; start + longest < list.length; start += 1) {
      while (start + longest < list.length && AnswerNotice.corpus.includes(` ${list.slice(start, start + longest + 1).join(" ")} `)) {
        longest += 1;
      }
    }
    return longest / list.length;
  }

  /**
   * Take wrong quotes out of an answer, so nobody reads made-up words as the law. A quote that is
   * nearly right stays as a retelling, without its quotation marks.
   *
   * :param answer: The answer's chat bubble, before its citations are linked.
   * :param library: The loaded Library.
   * :return: True when there was a wrong quote.
   */
  static fixQuotes(answer, library) {
    const wrong = AnswerNotice.misquotes(answer.textContent, library);
    const walker = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      nodes.push(walker.currentNode);
    }
    for (const node of nodes) {
      const before = node.nodeValue;
      node.nodeValue = AnswerNotice.withoutWrong(before, wrong);
      const item = node.parentElement?.closest("li, p");
      if (node.nodeValue !== before && item?.textContent.trim() === AnswerNotice.REMOVED && item.previousElementSibling?.textContent.trim() === AnswerNotice.REMOVED) {
        // One note is enough for a list of wrong quotes.
        item.remove();
      }
    }
    return wrong.length > 0;
  }

  /**
   * Correct a citation whose exact quote stands in another section of the same law.
   *
   * :param text: A piece of the answer.
   * :param library: The loaded Library.
   * :return: The text, with the section that holds the quote where only one does.
   */
  static rightSections(text, library) {
    const plain = (x) => x.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    return text.replace(/Section (\d+[A-Z]*)((?:\([^)\s]+\))*)(:\s*["“])([^"“”]+)(?=["”])/g, (whole, number, parts, colon, quote, at) => {
      const words = plain(quote.split(/\.{3}|…|\[[^\]]*\]/).sort((a, b) => b.length - a.length)[0]);
      const act = library.acts.find((a) => text.slice(0, at).trimEnd().endsWith(a.short));
      if (words.split(" ").length < 8 || (!act && /\b(?:Act|Law|FCCPA)\s*$/.test(text.slice(0, at)))) {
        return whole;
      }
      const { sections } = act || library;
      const holds = (p) => ` ${plain(p.text)} `.includes(` ${words} `);
      const found = sections.filter((s) => (s.subsections || []).some(holds));
      if (found.length !== 1 || String(found[0].number) === number) {
        return whole;
      }
      return `Section ${found[0].number}${found[0].subsections.find(holds).label || ""}${colon}${quote}`;
    });
  }

  /**
   * A text without its wrong quotes.
   *
   * :param text: The text.
   * :param wrong: What misquotes() gave.
   * :return: The text, with made-up quotes replaced and near ones unmarked.
   */
  static withoutWrong(text, wrong) {
    const madeUp = (quote) => wrong.some((x) => x.quote === quote) && !wrong.filter((x) => x.quote === quote).every((x) => x.close);
    // After its citation, at the end of a line, a made-up quote goes without a trace: the notice below the answer tells of it.
    const ended = text.replace(/(\S): ["“]([^"“”]+)["”]\.?(?=\s*$)/, (whole, before, quote) => (/\d|\)/.test(before) && madeUp(quote) ? `${before}.` : whole));
    return ended.replace(/["“]([^"“”]+)["”]/g, (whole, quote) => {
      const found = wrong.filter((x) => x.quote === quote);
      if (!found.length) {
        return whole;
      }
      return found.every((x) => x.close) ? quote : AnswerNotice.REMOVED;
    });
  }

  /**
   * Find the quotes that are not the law's words.
   *
   * :param text: The answer's text.
   * :param library: The loaded Library.
   * :return: For each, its whole quote, the wrong piece, and whether it is close to the law.
   */
  static misquotes(text, library) {
    const plain = (x) => x.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    AnswerNotice.corpus ||= ` ${plain(JSON.stringify([library.sections, library.schedules, library.changes, library.acts.map((a) => a.sections)]))} `;
    // A quote may leave out the letters of a list, "(a)" or "(ii)", but no other word.
    const bare = (x) => plain(x.replace(/\((?:[a-z]|[ivx]{2,5})\)/g, " "));
    AnswerNotice.bareCorpus ||= ` ${bare(JSON.stringify([library.sections, library.schedules, library.acts.map((a) => a.sections)]))} `;
    const wrong = [];
    // A section's name in quotation marks is not a quote.
    for (const [, quote] of CitationLinks.unquoted(text).matchAll(/["“]([^"“”]+)["”]/g)) {
      // Words in square brackets are the writer's own, and "..." marks a cut.
      for (const piece of quote.split(/\.{3}|…|\[[^\]]*\]/)) {
        const words = plain(piece);
        if (words.split(" ").length >= 6 && !AnswerNotice.corpus.includes(` ${words} `) && !AnswerNotice.bareCorpus.includes(` ${bare(piece)} `)) {
          wrong.push({ quote, piece: piece.trim(), close: AnswerNotice.closeness(words) >= AnswerNotice.CLOSE });
        }
      }
    }
    return wrong;
  }

  /**
   * Put a notice under an answer.
   *
   * :param answer: The answer's chat bubble.
   * :param text: The notice.
   * :return: The notice's element.
   */
  static add(answer, text) {
    const note = document.createElement("p");
    note.className = "cut-notice";
    note.setAttribute("role", "status");
    note.textContent = text;
    answer.after(note);
    return note;
  }
}

/**
 * What the library can offer without the AI: the sections its own search finds for a question.
 */
export class MatchingSections {
  /**
   * Words that ask for a person to help, not for the law.
   */
  static HELP = /\bwho (?:can|could|will|go|fit|go fit) help|\bfree (?:legal )?(?:help|aid|lawyers?)\b|\blegal aid\b|\blawyers?\b/i;

  /**
   * How many sections to offer.
   */
  static COUNT = 4;

  /**
   * List the sections that match a question.
   *
   * :param library: The loaded Library.
   * :param question: The visitor's question.
   * :return: The elements to show, or none when nothing matches.
   */
  static list(library, question) {
    const gap = Gap.noteFor(question, Visitor.place() || "");
    if (gap) {
      const note = Object.assign(document.createElement("p"), { textContent: `${gap} ` });
      note.append(AnswerNotice.helpLink());
      return [note];
    }
    if (MatchingSections.HELP.test(question)) {
      const place = Act.placeOf(question) === "Lagos" ? "#lagos" : "";
      const note = Object.assign(document.createElement("p"), { textContent: "To find who to call without the AI: " });
      note.append(Object.assign(document.createElement("a"), { href: `https://legal-aid-finder.pages.dev/${place}`, textContent: place ? "see free legal help in Lagos" : "choose your state on Legal Aid Finder" }), ".");
      return [note];
    }
    // The best of each law in turn, so that a question about the police shows both the
    // Constitution and the Police Act.
    // Renting is a matter for the state's law, so the Constitution only adds noise there.
    const books = library.booksFor(question);
    const renting = books.filter((book) => book.topic === "rent");
    // For a visitor's own trouble only the rights in Chapter IV can help: word matches elsewhere, on judges or public money, mislead.
    const own = /\b(?:i|i'm|me|my|we|us|our|he|him|his|she|her|dem|them|they)\b/i.test(question);
    const useful = (book, found) => (own && book === library ? found.filter((r) => r.chapter?.number === "IV" || library.section?.(r.section)?.chapter?.number === "IV") : found);
    const lists = (renting.length ? renting : books).map((book) => useful(book, book.search(question, MatchingSections.COUNT * 2).results || []));
    const results = Array.from({ length: MatchingSections.COUNT }, (_, i) => lists.map((l) => l[i])).flat().filter(Boolean).slice(0, MatchingSections.COUNT);
    if (!results.length) {
      return [];
    }
    const list = document.createElement("ul");
    for (const { link, cite, title } of results) {
      const item = document.createElement("li");
      item.append(Object.assign(document.createElement("a"), { className: "cite-link", href: link, textContent: cite }), `: ${title}`);
      list.append(item);
    }
    return [Object.assign(document.createElement("p"), { textContent: "These sections match your words. Open one to read it:" }), list];
  }
}

/**
 * Turns the citations the assistant writes, such as "Section 35(4)" or "s. 40", into
 * links that open that section in the page's reader. The runtime only links full web
 * addresses, in a new tab, so this runs on the rendered messages instead.
 */
export class CitationLinks {
  /**
   * A citation: "Section"/"Sections"/"s."/"S."/"Schedule" and a number, with an optional subsection.
   */
  static NAMES = "FCCPA|Police Act|Anti-Torture Act|(?:Lagos (?:State )?)?Child['’]?s Rights? Law|Child['’]?s Rights? Act|VAPP Act|Violence Against Persons (?:\\(Prohibition\\) )?Act|Lagos Domestic Violence Law|(?:Lagos State )?Protection Against Domestic Violence Law|(?:Lagos (?:State )?)?Tenancy Law|Matrimonial Causes Act|(?:Lagos (?:State )?)?Environment(?:al)? Law|Labour Act|Employees?['’]?s?['’]? Compensation Act|Pension Reform Act|FOI Act|Freedom of Information Act|Data Protection Act";
  static PATTERN = new RegExp(String.raw`\b(?:(${CitationLinks.NAMES})(?:, \d{4},?)?\s+)?(?:[Ss]ections?|[Ss]\.|Schedule)\s*(\d{1,3}[A-Z]?)((?:\(\d+[A-Z]?\))?(?:\s*\([a-z]{1,4}\))?)`, "g");

  /**
   * An Act's citation that starts a list, such as "FCCPA Section 122 and ", at the end of a text.
   */
  static LISTED = new RegExp(String.raw`\b(${CitationLinks.NAMES})(?:, \d{4},?)?\s+[Ss]ections?\s[^.;:A-Z]*(?:[Ss]ections?[^.;:A-Z]*)*$`);

  /**
   * The Acts the library holds, whose sections have the same numbers as the Constitution's. NAMES has
   * their short names, and tests/library.test.mjs checks that none is missing.
   */
  static acts = [];

  /**
   * Which law a citation is from. "FCCPA Section 122" and "Section 122 of the FCCPA" say so.
   * In a list such as "FCCPA Section 122 and Section 132", the name covers them all.
   * Without a name, it is the Constitution's, unless the message only speaks of an Act.
   *
   * :param match: A match of PATTERN.
   * :param message: The whole message's text.
   * :return: The Act, null for the Constitution, or undefined for a law the library does not hold.
   */
  static lawOf(match, message) {
    const after = match.input.slice(match.index + match[0].length, match.index + match[0].length + 90);
    const named = after.match(/^,?\s*(?:of|in|under)?\s*(?:the\s+)?((?:[A-Z][\w'’-]*\s+(?:(?:and|of|the)\s+)?)*(?:Act|Law)\b|FCCPA|Constitution)/)?.[1] || "";
    const listed = match.input.slice(0, match.index).match(CitationLinks.LISTED)?.[1];
    const tidy = (text) => text.replace(/’/g, "'").replace("Child's Right Act", "Child's Rights Act").replace("Child's Right Law", "Child's Rights Law").replace("Lagos State Child's", "Lagos Child's").replace("Persons Act", "Persons (Prohibition) Act").replace("Lagos State Protection", "Protection").replace("Lagos State Tenancy", "Lagos Tenancy");
    const is = (name, a) => Boolean(name) && (tidy(name) === a.short || (name.length > 3 && a.name.includes(tidy(name))));
    const act = CitationLinks.acts.find((a) => is(match[1], a) || (!match[1] && !named && is(listed, a)) || is(named, a));
    if (act) {
      return act;
    }
    if (/ (?:Act|Law)$/.test(named) && !named.includes("Alteration")) {
      return undefined;
    }
    if (named === "Constitution" || /Constitution/.test(message)) {
      return null;
    }
    // The Act named last before the citation, or else the first one named after it.
    const before = message.slice(0, message.indexOf(match[0]));
    const at = (text, a) => Math.max(...[a.short, a.name.split(",")[0]].map((name) => tidy(text).lastIndexOf(name)));
    const mentioned = CitationLinks.acts.filter((a) => at(message, a) >= 0);
    return mentioned.sort((a, b) => at(before, b) - at(before, a))[0] || null;
  }

  /**
   * Quotation marks around nothing but citations, such as "Section 28(1)" or "Sections 35 and 36".
   */
  static QUOTED = (() => {
    const part = String.raw`\([0-9A-Za-z]{1,4}\)`;
    const cite = String.raw`(?:(?:${CitationLinks.NAMES})\s+)?(?:[Ss]ections?|[Ss]\.)\s*\d{1,3}[A-Z]?(?:\s*${part})*`;
    const more = String.raw`(?:,\s*(?:and\s+)?|\s+(?:and|or|to)\s+)(?:${cite}|${part}|\d{1,3}[A-Z]?(?:\s*${part})*)`;
    // The clause of a later Bill can follow, as in "Section 214(3) (Sixth Alteration Bill, 2026, clause 16)".
    const bill = String.raw`(?:\s*\([^()"“”]*(?:Alteration|clause)[^()"“”]*\))?`;
    return new RegExp(`["“](${cite}(?:${more})*${bill}[.,;]?)["”]`, "g");
  })();

  /**
   * Take the quotation marks off citations. They belong around the Constitution's words, and a
   * model sometimes puts them around a section's name.
   *
   * :param text: The answer's text.
   * :return: The text without them.
   */
  static unquoted(text) {
    return text.replace(CitationLinks.QUOTED, "$1");
  }

  /**
   * Take off the backslashes a model sometimes copies from a tool's result, as in \\"No person\\".
   *
   * :param text: The answer's text.
   * :return: The text without them.
   */
  static unescaped(text) {
    return text.replace(/\\+(?=["'“”‘’])/g, "");
  }

  /**
   * The page address a citation opens. "Section 35(7)(a)" opens subsection (7), because
   * paragraphs have no address of their own.
   *
   * :param section: The section number, such as "35".
   * :param rest: What follows it, such as "(7)(a)", or "".
   * :param act: The Act it is from, or null for the Constitution.
   * :return: The address, such as "#s35-7".
   */
  static target(section, rest, act = null) {
    const subsection = (rest || "").match(/^\((\d+[A-Z]?)\)/);
    return `#${act ? `${act.id}-` : "s"}${section}${subsection ? `-${subsection[1]}` : ""}`;
  }

  /**
   * The page address of a citation, if the library holds what it names. Only an Act's Schedules have
   * numbers: the Constitution's are the First to the Seventh.
   *
   * :param match: A match of PATTERN.
   * :param act: The law it is from, as lawOf() gives it.
   * :return: The address, or "".
   */
  static addressOf(match, act) {
    // "Schedule 1 Section 2(1)" and "Section 2 of Schedule 1" are the Schedule's own paragraphs, not the
    // law's sections. The Schedule itself is linked beside them.
    const inSchedule = /Schedule\s*\d+[\s,:]+(?:(?:sections?|paragraphs?)\s*[\d()a-z]+(?:[\s,]|and\b|or\b)*)*$/i.test(match.input.slice(0, match.index))
      || /^\s*(?:of|in|to)\s+(?:the\s+)?Schedule\s*\d/i.test(match.input.slice(match.index + match[0].length));
    if (inSchedule) {
      return "";
    }
    const schedule = /Schedule\s*\d/.test(match[0]);
    const number = schedule ? `S${match[2]}` : match[2];
    if (act === undefined || (schedule && !act) || (act && !act.section(number))) {
      return "";
    }
    return CitationLinks.target(number, schedule ? "" : match[3], act);
  }

  /**
   * Link citations in bot messages now and whenever the chat changes.
   *
   * :param root: The assistant's container.
   */
  static watch(root) {
    if (!root) {
      return;
    }
    let queued = false;
    const run = () => {
      queued = false;
      for (const msg of root.querySelectorAll(".ns-msg.bot")) {
        CitationLinks.link(msg);
      }
    };
    new MutationObserver(() => {
      if (!queued) {
        queued = true;
        setTimeout(run, 250);
      }
    }).observe(root, { childList: true, subtree: true, characterData: true });
  }

  /**
   * Wrap each citation in one message's text in a link.
   *
   * :param element: A rendered bot message.
   */
  static link(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.parentElement.closest("code, pre") && CitationLinks.unescaped(node.nodeValue) !== node.nodeValue) {
        node.nodeValue = CitationLinks.unescaped(node.nodeValue);
      }
      if (!node.parentElement.closest("a, code, pre, .ns-consent") && CitationLinks.PATTERN.test(node.nodeValue)) {
        nodes.push(node);
      }
      CitationLinks.PATTERN.lastIndex = 0;
    }
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      node.nodeValue = CitationLinks.unquoted(node.nodeValue);
      let end = 0;
      for (const match of node.nodeValue.matchAll(CitationLinks.PATTERN)) {
        const act = CitationLinks.lawOf(match, element.textContent);
        const address = CitationLinks.addressOf(match, act);
        if (!address) {
          continue;
        }
        fragment.append(node.nodeValue.slice(end, match.index));
        const a = document.createElement("a");
        a.className = "cite-link";
        a.href = address;
        a.textContent = match[0];
        a.title = `Open ${match[0]} in the reader`;
        fragment.append(a);
        end = match.index + match[0].length;
      }
      fragment.append(node.nodeValue.slice(end));
      node.replaceWith(fragment);
    }
  }
}

/**
 * Reads Legal Aid Finder's own list of phone numbers once its assistant has answered, so that
 * PhoneLinks can remove a number that either assistant got wrong. Nothing is read before the
 * visitor has agreed to contact that site.
 */
export class PartnerNumbers {
  /**
   * What the visitor reads when the partner did not help.
   */
  static DECLINED = "You chose not to contact Legal Aid Finder, so this answer has nothing from it.";
  static FAILED = "Legal Aid Finder did not answer, so this answer has nothing from it.";
  static UNCHECKED = "We could not check the phone numbers in this answer with Legal Aid Finder, so we removed them.";

  /**
   * The partner's name among the agents' tools.
   */
  static TOOL = /legal_aid_finder/;

  /**
   * Read from an agent's tool result whether the partner failed.
   *
   * :param tool: The tool's name.
   * :param result: The start of its result, as the runtime writes it.
   * :return: What to tell the visitor, or "" when it answered or was not asked.
   */
  static trouble(tool, result) {
    if (!PartnerNumbers.TOOL.test(tool)) {
      return "";
    }
    if (/^The user declined/.test(result)) {
      const noState = PartnerNumbers.noState;
      PartnerNumbers.noState = false;
      return noState ? "" : PartnerNumbers.DECLINED;
    }
    return /^(?:Error\b|Skipped\b)/.test(result) || !result.trim() ? PartnerNumbers.FAILED : "";
  }

  /**
   * The partner's host, as the runtime's trace names it, and its public data files.
   */
  static HOST = "legal-aid-finder.pages.dev";

  /**
   * True after the page stopped a request because the visitor had named no state.
   */
  static noState = false;
  static FILES = ["data/directory.json", "data/providers.json"];

  /**
   * Wait for the partner's first answer.
   *
   * :param engine: The runtime's engine, whose trace reports each agent's reply.
   */
  constructor(engine) {
    this.numbers = new Set();
    this.loading = null;
    this.loaded = false;
    this.failed = false;
    engine.trace?.addEventListener?.("event", (event) => {
      // After a failure, the partner's next answer is a chance to read them again.
      if ((!this.loading || this.failed) && event.detail.kind === "agent_result" && event.detail.origin === PartnerNumbers.HOST) {
        this.failed = false;
        this.loaded = false;
        this.loading = this.load();
      }
    });
  }

  /**
   * Read the numbers. When a file cannot be read, no number can be checked, so PhoneLinks removes them all.
   */
  async load() {
    try {
      const files = await Promise.all(PartnerNumbers.FILES.map(async (file) => {
        const response = await fetch(`https://${PartnerNumbers.HOST}/${file}`);
        if (!response.ok) {
          throw new Error(`${file}: ${response.status}`);
        }
        return response.text();
      }));
      // Every whole number in the files' quotes is a phone number: "08059890539", "6472", "112".
      for (const match of files.join("\n").matchAll(/"(\d{3,11})"/g)) {
        this.numbers.add(match[1]);
      }
      this.loaded = true;
    } catch (error) {
      console.warn("Could not read Legal Aid Finder's numbers", error);
      this.failed = true;
      this.loaded = true;
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
