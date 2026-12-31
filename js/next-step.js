// What an answer needs besides the law: who to call now, or where to look for free help. The agents
// are told to give this, but a model can leave it out, and it matters most to the people most at risk.
import { Act, Gap } from "./acts.js";

/**
 * Works out the next step from the visitor's own words.
 */
export class NextStep {
  /**
   * Legal Aid Finder's address.
   */
  static FINDER = "https://legal-aid-finder.pages.dev/";

  /**
   * People about to be hurt by a crowd, or being hurt now.
   */
  static DANGER = /\b(?:jungle justice|lynch\w*|mob (?:attack|action|justice)|(?:want to|wan|going to|about to) (?:beat|kill|burn)|(?:are|dey) (?:beating|killing|burning) (?:people|him|her|them|me|us)|bleeding)\b/i;

  /**
   * A person taken away for work or sex by a trick, or about to be.
   */
  static TRAFFICKED = /\b(?:traffick\w*|stranded (?:in|for)\b|(?:agents?|jobs?|work)\b.{0,40}\babroad|abroad (?:job|work))/i;

  /**
   * Harm of the kind the violence lines take. Other laws cover officers, landlords and strangers in the street.
   */
  static ABUSE = /\b(?:rap(?:e|ed|ing)|defil\w*|molest\w*|incest|nudes?|sexual\w*|dey touch(?:ing)? me|sleep with (?:me|him|her)|marry (?:\w+ ){0,3}(?:[1-9]|1[0-7])[- ]years?[- ]old|(?:touch(?:es|ed|ing)?|abus(?:es|ed|ing)) (?:me|my (?:son|daughter|child))|(?:assault\w*|maltreat\w*|abus\w*|beat\w*|flog\w*|starv\w*) (?:\w+ ){0,3}(?:child|girl|boy|son|daughter|baby|house ?(?:help|girl|boy)|maid)|(?:husband|wife|spouse|boyfriend|girlfriend|partner|my ex|uncle|auntie|stepfather|step-?mother) (?:\w+ ){0,3}(?:beat\w*|hit\w*|slap\w*|abus\w*|stalk\w*|threat\w*|rap\w*|forc\w*))\b/i;
  static OTHERS = /\b(?:police\w*|officers?|thugs?|accused of|jungle justice)\b/i;

  /**
   * The assistant asking the visitor to confirm a place they have already named.
   */
  static CONFIRM = /\s*\([^()]*(?:\b(?:you|don) (?:have )?mention(?:ed)?|was named)\b[^()]*\)\.?/gi;

  /**
   * An offer left hanging when the question before it was taken out.
   */
  static HANGING = /\s*(?:What next: )?I can then (?:check|ask|find|look)[^.?!\n]*[.?!]/gi;

  /**
   * The line to call 112, which does not always answer, and what to do then.
   */
  static EMERGENCY = /\b(call (?:am for )?112[^.\n]*\.(?: (?:It is|It's|E|Na) free\.)?)(?! If nobody)/i;

  /**
   * What to do when 112 does not answer. Lagos has a second free line of its own, 767.
   *
   * :param place: The visitor's place.
   * :param pidgin: Whether the visitor wrote in Pidgin.
   * :return: The words, starting with a space.
   */
  static unanswered(place, pidgin) {
    const lagos = place === "Lagos";
    return pidgin
      ? ` If nobody pick, ${lagos ? "call 767, Lagos own free line, or " : ""}go the nearest hospital or police station.`
      : ` If nobody answers, ${lagos ? "call 767, Lagos's own free line, or " : ""}go to the nearest hospital or police station.`;
  }

  /**
   * Say what to do when 112 does not answer, once.
   *
   * :param text: A piece of the answer.
   * :param state: Remembers across pieces whether it has been said, in state.emergency.
   * :param pidgin: Whether the visitor wrote in Pidgin.
   * :param place: The visitor's place.
   * :return: The text, with the next thing to do.
   */
  static backup(text, state, pidgin, place) {
    if (state.emergency || !NextStep.EMERGENCY.test(text)) {
      return text;
    }
    state.emergency = true;
    return text.replace(NextStep.EMERGENCY, `$1${NextStep.unanswered(place, pidgin)}`);
  }

  /**
   * The problem on Legal Aid Finder that each subject here goes with, the first that fits.
   */
  static PROBLEMS = [["housing", "rent"], ["work", "work"], ["arrest", "police"], ["family", "marriage"], ["family", "children"], ["consumer", "goods"], ["other", "nuisance"]];

  /**
   * Choose what to add to an answer.
   *
   * :param asked: The visitor's newest message.
   * :param answer: The answer's text.
   * :param place: "Lagos", "Abuja", "other", or "" when no state was named.
   * :return: {danger, call, help}: each true or false, "call" the lines to name, and "help" the link to Legal Aid Finder or "".
   */
  static of(asked, answer, place) {
    const digits = answer.replace(/[^\d]+/g, " ").replace(/(\d) (?=\d)/g, "$1");
    const danger = NextStep.DANGER.test(asked) && !/\b112\b/.test(answer);
    const abuse = NextStep.ABUSE.test(asked) && !NextStep.OTHERS.test(asked) && !NextStep.DANGER.test(asked);
    const trafficked = NextStep.TRAFFICKED.test(asked);
    const call = [];
    if (abuse && place === "Lagos" && !digits.includes("08000333333")) {
      call.push("dsva");
    }
    if ((trafficked || (abuse && !call.length && place !== "Lagos")) && !/\b627\b/.test(answer)) {
      call.push("naptip");
    }
    const told = /(?:\d[ -]?){10,}/.test(answer) || /legal aid finder/i.test(answer) || Boolean(Gap.of(asked, place));
    const mine = /\b(?:i|i'm|me|my|we|us|our)\b/i.test(asked);
    const problem = NextStep.PROBLEMS.find(([, topic]) => Act.TOPICS[topic].test(asked))?.[0];
    const help = !place || told || call.length || !mine ? "" : `${NextStep.FINDER}${place === "Lagos" ? `#lagos${problem ? `/${problem}` : ""}` : ""}`;
    return { danger, trafficked, call, help };
  }

  /**
   * Add the next step to an answer on the page.
   *
   * :param answer: The answer's element.
   * :param asked: The visitor's newest message.
   * :param place: The visitor's place.
   */
  static add(answer, asked, place) {
    const pidgin = Gap.PIDGIN.test(asked);
    const { danger, trafficked, call, help } = NextStep.of(asked, answer.textContent, place);
    const line = (...parts) => {
      const p = Object.assign(document.createElement("p"), { className: "next-step" });
      p.append(...parts);
      return p;
    };
    // PhoneLinks leaves its own links alone. These numbers are fixed here, from the same directory.
    const link = (href, textContent) => Object.assign(document.createElement("a"), { href, textContent, className: href.startsWith("tel:") ? "phone-link" : "" });
    if (danger) {
      answer.prepend(line(pidgin ? "If e dey happen now, call " : "If this is happening now, call ", link("tel:112", "112"), `${pidgin ? ". E free." : ". It is free."}${NextStep.unanswered(place, pidgin)}`));
    }
    if (call.length) {
      const [lead, end] = pidgin ? ["To talk to person wey fit help now, call ", ". E free, day and night."] : ["To talk to someone who can help now, call ", ". It is free, day and night."];
      const who = call[0] === "dsva"
        ? ["Lagos State's Domestic and Sexual Violence Agency on ", link("tel:08000333333", "0800 033 3333")]
        : [`NAPTIP, the government agency ${trafficked ? "against human trafficking" : "that takes reports of abuse and violence"}, on `, link("tel:627", "627")];
      answer.append(line(lead, ...who, end));
    } else if (help) {
      answer.append(line(pidgin ? "To see who fit help you free: " : "To see who can help you for free: ", link(help, place === "Lagos" ? "free legal help in Lagos" : "choose your state on Legal Aid Finder"), "."));
    }
  }

  /**
   * Take out words that ask again for a place the visitor has named, and offers left hanging.
   *
   * :param text: A piece of the answer.
   * :param place: The visitor's place.
   * :param asks: Whether the answer still asks which state they are in.
   * :return: The text without them.
   */
  static tidy(text, place, asks) {
    const plain = text.replace(/: > (?=["“])/g, ": ");
    const named = place ? plain.replace(NextStep.CONFIRM, "") : plain;
    return asks ? named : named.replace(NextStep.HANGING, "");
  }
}
