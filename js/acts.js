// Acts of the National Assembly that the library holds beside the Constitution, from data/acts.json.
// Each has its own section numbers, so its citations and addresses carry its short name: "FCCPA
// Section 122" or "Police Act Section 35", and #fccpa-122. The Constitution's are "Section 122" and #s122.
import { Library } from "./library.js";

/**
 * The note on child marriage in Lagos, whose penalty stands in another section than the rule.
 */
const GIVEN_AWAY = {
  text: "Giving a child away to be married, or agreeing to it, is a crime. So is receiving the child. The prison term is seven years.",
  see: { act: "Lagos Child's Rights Law", id: "lagoschild", section: "10" },
};

// The Police Act (Amendment) Act, 2024: placng.org has the Bill, and it was signed that year.
const TENURE = { text: "This is the 2020 text. A 2024 change, section 18(8A), which is not in this copy, lets an Inspector-General of Police finish the four-year term even after 35 years of service or the age of 60." };

/**
 * The note on children's work, and the section it points to.
 */
const CHILDREN = {
  text: "The Child's Rights Act is stricter on children's work, and nearly every state has passed its own version of it. Do not read this section as permission for a child to work.",
  see: { act: "Child's Rights Act", id: "child", section: "28" },
};

/**
 * Subjects people ask about whose law the library does not hold. A search then says so before its
 * results, because sections that only sound close would make an answer look better grounded than it is.
 */
export class Gap {
  static ALL = [{
    about: /\b(?:landlords?|landlady|landladies|tenan(?:ts?|cy|cies)|rent(?:s|ed|ing|al)?|evict\w*|quit notice|notice to quit|house agents?|caretakers?)\b/i,
    law: "tenancy law",
    held: "Lagos",
    note: "Renting a home is governed by each state's own tenancy law, and the library holds only the one for Lagos. For any other state, it cannot say whether a landlord or a tenant is right about rent, notice, a lockout or eviction.",
    pidgin: "Each state get im own tenancy law, and na only Lagos own dey this library. For any other state, e no fit talk whether na landlord or tenant dey right for rent, notice, lockout or eviction.",
  }, {
    about: /\b(?:nois(?:e|y)|loud(?:ly)? (?:music|speakers?)|loud ?speakers?|speakers? (?:all|at|every) \w+|uses? speakers?)\b/i,
    law: "environment law, on noise",
    held: "Lagos",
    note: "Noise from a neighbour, a church, a mosque or a bar is mostly a matter for each state's own environment law, and the library holds only the one for Lagos. For any other state, it cannot say what the limit or the penalty is.",
    pidgin: "Noise from neighbour, church, mosque or bar na matter for each state own environment law, and na only Lagos own dey this library. For any other state, e no fit talk wetin be the limit or the fine.",
  }];

  /**
   * Words that show a message is in Nigerian Pidgin.
   */
  static PIDGIN = /\b(?:don|dey|wetin|abeg|una|dem|sabi|comot|no fit|no get|na (?:so|the|my|landlord)|make i|wey)\b/i;

  /**
   * Find the gap a question falls in.
   *
   * :param question: The question or keywords.
   * :param place: The visitor's place, when it is known from elsewhere, as Act.placeOf() gives it.
   * :return: The gap, or null. Lagos has no gap, because its law is here. Being put out of the home by a spouse is abuse, which the library covers.
   */
  static of(question, place = "") {
    const gap = Gap.ALL.find((g) => g.about.test(question) && g.held !== (place || Act.placeOf(question)));
    return gap && !Act.TOPICS.violence.test(question) && !/\b(?:husband|wife|spouse|in-?laws?)\b/i.test(question) ? gap : null;
  }

  /**
   * The gap in the visitor's own words, for the page to show.
   *
   * :param question: The visitor's message.
   * :param place: The visitor's place, when it is known.
   * :return: The note in Pidgin when they wrote in it, or in English. Null when there is no gap.
   */
  static noteFor(question, place = "") {
    const gap = Gap.of(question, place);
    return gap && (Gap.PIDGIN.test(question) ? gap.pidgin : gap.note);
  }

  /**
   * Put the gap in front of a search's results, for the agents.
   *
   * :param question: The question or keywords.
   * :param found: The search's result.
   * :param place: The visitor's place, when it is known.
   * :return: The result, with not_held first when the question falls in a gap.
   */
  static mark(question, found, place = "") {
    const gap = Gap.of(question, place);
    return gap
      ? { not_held: `${gap.note} Say this first. Do not say who is right, and do not offer the sections below as support unless one is directly about what was asked, such as an arrest by the police. Tell the visitor in the language they wrote in. In Pidgin: ${gap.pidgin}`, ...found }
      : found;
  }
}

/**
 * One Act: the same search and reading as the Constitution's, over the Act's own sections.
 */
export class Act {
  /**
   * Everyday words that show which Act a question is about, by the Act's topic in data/acts.json.
   */
  static TOPICS = {
    work: /\b(?:jobs?|employ\w*|workers?|workplace|at work|working (?:hours|days?)|my work|wages?|salar(?:y|ies)|unpaid|sack(?:ed|ing)?|fired|dismiss\w*|resign\w*|retrench\w*|redundan\w*|lay ?offs?|laid off|boss|oga|madam|(?:sick|maternity|annual|casual) leave|on leave|maternity|pregnan\w*|overtime|apprentic\w*|house ?(?:helps?|girls?|boys?|maids?)|maids?|nann(?:y|ies)|domestic (?:staff|servants?|workers?)|child labour|forced labour|trade unions?|labour|gratuity|notice pay|probation|recruit(?!\w* (?:\w+ ){0,3}(?:police|army))\w*|work(?:ing)? (?:abroad|overseas|outside nigeria)|labour officers?)\b/i,
    goods: /\b(?:consumers?|customers?|refunds?|refunded|return(?:ed|ing)? (?:it|the|my|goods|item)|fake|faulty|defective|damaged (?:goods|product|item)|expired|receipts?|warrant(?:y|ies)|guarantees?|overcharg\w*|sold me|(?:i|we) (?:bought|ordered|paid for)|shops?|shopkeepers?|sellers?|supermarkets?|vendors?|products?|goods|advert\w*|price tags?|displayed price|hidden charges?|bad service|deliver(?:y|ed))\b/i,
    police: /\b(?:police\w*|polis|(?<!labour )officers?|dpo|sars|constables?|arrest\w*|detain\w*|detention|custody(?!.*(?:divorce|child))|cell|handcuff\w*|bail|bailed|warrants?|checkpoints?|road ?blocks?|stop and search|search(?:ed|ing)? (?:me|my|us|our|him|his|her|the house)|bribes?|extort\w*|statement|missing person|protest\w*|rally|procession|fingerprints?|torture\w*|beat(?:en|ing)?)\b/i,
    children: /^(?!.*citizen).*(?:\b(?:child(?:ren|hood)?|kids?|minors?|juveniles?|under-?age|teen\w*|toddlers?|my (?:son|daughter|baby)|schools?|pupils?|custody (?:after|of)|gets? custody|hawk(?:ing|ers?)|betroth\w*|immuni[sz]\w*|guardians?|borstal|adopt(?:s|ed|ing|ion|ive)?|foster\w*|orphan\w*|cr[eè]che|day ?care|paternity|dna test)\b|\b(?:[1-9]|1[0-7])[- ]?years?[- ]olds?\b)/i,
    violence: /^(?!.*landlord).*\b(?:threw me out|throws? me out|locked me out|(?:maid|house ?help|house ?girl|house ?boy) (?:\w+ ){0,3}(?:beaten|beat|slapped|abused|burnt|starved)|(?:beats?|beating|slaps?|burnt|starves?) (?:\w+ ){0,3}(?:maid|house ?help|house ?girl|house ?boy)|domestic (?:violence|abuse)|violen(?:ce|t)|vapp|rap(?:e|ed|ist|ing)|defil\w*|assault\w*|molest\w*|(?:sexual|sexually) \w+|sex for (?:grades|marks)|harass\w*|stalk\w*|threat\w*|intimidat\w*|blackmail\w*|acid|batter(?:ed|y|ing|s)?|(?:husband|wife|spouse|boyfriend|girlfriend|partner|in-?laws?) (?:\w+ ){0,3}(?:beats?|beating|slaps?|slapped|hits?|kicks?|abus\w+|threw|throws?|lock\w*|abandon\w*|refuses?)|(?:beaten|beats?|slapped|hit|abused|thrown out|chased out) (?:\w+ ){0,3}(?:husband|wife|spouse|boyfriend|girlfriend|partner)|protection orders?|restraining orders?|circumcis\w*|genital|fgm|widow\w*|harmful tradition\w*|abandon\w* (?:\w+ ){0,3}(?:family|wife|husband|children)|incest|indecent|drugged|spiked|my ex|(?:keeps?|kept) (?:following|calling))\b/i,
    injury: /\b(?:nsitf|employees?['’]?s? compensation|workmen['’]?s compensation|occupational (?:disease|injury)|(?:injur\w*|accident|wounded|hurt|burnt|electrocuted|disabled|died|killed|fell|cut (?:off )?(?:my|his|her)|lost (?:my|his|her) (?:finger|fingers|hand|leg|arm|eye|sight)) (?:\w+ ){0,7}(?:work|duty|site|factory|workplace|office|job|machine)|(?:work|duty|site|factory|workplace|machine) (?:\w+ ){0,7}(?:injur\w*|accident|wounded|burnt|cut (?:off )?(?:my|his|her)|lost (?:my|his|her) (?:finger|fingers|hand|leg|arm|eye|sight)|died|killed))\b/i,
    pension: /\b(?:pensions?|pensioners?|pencom|pfas?|rsa|retire(?:d|ment|es?)?|retiring|gratuity|group life)\b/i,
    marriage: /\b(?:divorc\w*|annul\w*|adulter\w*|cheat(?:s|ed|ing)? on (?:me|him|her)|matrimonial|bigam\w*|alimony|judicial separation|separated? from my|end (?:my|our|the) marriage|(?:leave|left) my (?:husband|wife|marriage)|(?:husband|wife) (?:\w+ ){0,3}(?:left me|cheat\w*|abandon\w*|disappeared)|(?:maintenance|upkeep|support) (?:from|for) (?:my|me|the|a|his|her)|(?:share|split) (?:our|the) (?:property|house)|(?:get|have|lose|child|full) custody|custody (?:of|after)|(?:court|registry|church|white) (?:wedding|marriage)|marriage (?:certificate|is (?:not )?valid)|second wife|already married|married (?:twice|another|someone else)|marry (?:again|another|my cousin))\b/i,
    nuisance: /\b(?:nois\w+|loud\w*|speakers? (?:all|at|every|in the) \w+|uses? speakers?|megaphones?|public address|generators?|nuisance|smok(?:e|y|ing)|fumes|smell(?:s|ing|y)?|stink\w*|stench|blocked (?:drains?|gutters?)|drainages?|gutters?|sewage|soak ?away|rubbish|waste (?:bin|disposal|dump\w*)|dump(?:s|ed|ing)? (?:\w+ ){0,3}(?:refuse|waste|dirt|rubbish)|refuse (?:dump|heap|bin|disposal)|heap of refuse|litter\w*|lawma|lasepa|lagesc|environmental (?:health|sanitation|law)|sanitation|pollut\w*|(?:goats?|cattle|cows?|dogs?) (?:\w+ ){0,4}(?:compound|road|street|roam\w*)|block(?:s|ed|ing)? (?:the|our) (?:road|street)|burn(?:s|ing)? (?:refuse|waste|tyres?|rubbish))\b/i,
    rent: /\b(?:landlords?|landlady|landladies|tenan(?:ts?|cy|cies)|rent(?:s|ed|ing|al)?|evict\w*|quit notice|notice to quit|house agents?|caretakers?|agency fees?|agreement fees?|caution fees?|service charges?|sub-?let\w*)\b/i,
    records: /\b(?:freedom of information|foia?|official secrets?|classified|whistle ?blow\w*|transparency|public (?:records?|information|documents?|funds?)|access (?:to )?(?:information|records)|(?:request|ask|apply|application|want)\w* (?:\w+ ){0,3}(?:information|records?|documents?)|(?:information|records?|documents?) (?:from|held by) (?:\w+ ){0,3}(?:government|ministry|agency|council|office|institution)|(?:government|ministry|council|agency|state|public|project) (?:records?|documents?|contracts?|spending|information|expenditure)|how (?:much )?(?:\w+ ){1,5}(?:spent|spends?)|refuse\w* (?:\w+ ){0,3}(?:information|records?|documents?))\b/i,
    data: /\b(?:personal (?:data|information|details)|data (?:protection|privacy|breach\w*|subjects?|controllers?)|my (?:personal )?(?:data|bvn|nin|photos?|pictures?|phone number|number|contacts|details|information|medical records?)|bvn|privacy|leak(?:ed|ing|s)?|hacked|loan apps?|spam|unsubscribe|(?:promotional|marketing|unwanted) (?:messages?|texts?|sms|calls?|emails?)|track(?:ing|s|ed)? (?:me|my)|cookies|ndpc|facial recognition)\b/i,
    torture: /\b(?:tortur\w*|beat(?:en|ing)?|slapp?\w*|brutal\w*|confess\w*|electric shock\w*|blindfold\w*|solitary|strip(?:ped)? naked|degrading|inhuman\w*|maltreat\w*|ill-treat\w*|sars)\b/i,
  };

  /**
   * Places that show which state a question is from, for the laws that apply in one state only.
   */
  static PLACES = {
    Lagos: /\b(?:lagos|ikeja|lekki|surulere|ikorodu|badagry|epe|yaba|ajah|mushin|alimosho|agege|oshodi|isolo|festac|ojota|ikoyi|victoria island|eti-?osa|kosofe|somolu|shomolu|ojodu|ikotun|egbeda|gbagada|magodo|ogba|ilupeju|obalende|sangotedo|lastma|lascopa)\b/i,
    Abuja: /\b(?:abuja|fct|federal capital territory|gwagwalada|kubwa|nyanya|wuse|garki|bwari|kuje|abaji|kwali)\b/i,
    other: /\b(?:abia|adamawa|akwa ibom|anambra|bauchi|bayelsa|benue|borno|cross river|delta|ebonyi|edo|ekiti|enugu|gombe|imo|jigawa|kaduna|kano|katsina|kebbi|kogi|kwara|nasarawa|niger state|ogun|ondo|osun|oyo|ibadan|plateau|jos|rivers|port harcourt|sokoto|taraba|yobe|zamfara)\b/i,
  };

  /**
   * Violence at home, which is not about the police or torture unless officers come into it.
   */
  static HOME = /\b(?:husband|wife|spouse|boyfriend|girlfriend|fianc[eé]e?|partner|in-?laws?|domestic|marriage|maid|house ?help|house ?girl|house ?boy|madam)\b/i;
  static OFFICERS = /\b(?:police\w*|officers?|sars|arrest\w*|detain\w*|detention|custody|cell|bail|soldiers?|army)\b/i;

  /**
   * What everyday words mean in an Act, by its topic, before the Library's PLAIN_WORDS. Keys are
   * stems. An empty meaning leaves the word out, because nearly every section has it.
   */
  static WORDS = {
    goods: {
      complain: ["enforce", "seek"], report: ["enforce", "seek", "complaint"], receipt: ["receipt", "sales", "record"], merge: ["merger"], cartel: ["conspire", "undertakings"], monopoly: ["monopoly", "dominant"],
    },
    work: {
      worker: [], work: [], person: [], people: [], job: ["employment"], refuse: ["payable", "due"], employ: ["employment"], company: ["employer"], boss: [], oga: [], madam: ["employer", "domestic"],
      sack: ["terminate", "notice", "week"], fired: ["terminate", "notice", "week"], fire: ["terminate", "notice", "week"], dismiss: ["terminate", "notice", "week", "dismissal"], resign: ["terminate", "notice"], quit: ["terminate", "notice"], terminate: ["terminate", "notice"], notice: ["notice", "week"], retrench: ["redundancy"], redundant: ["redundancy"], laid: ["redundancy"], layoff: ["redundancy"],
      salary: ["wages", "payable", "due"], pay: ["wages"], paid: ["payable", "due", "interval"], unpaid: ["wages", "payable"], money: ["wages"], owe: ["payable", "due"], late: ["payable", "due"], delay: ["payable", "due"], month: [], three: [], two: [], fine: ["fines", "deduction"], cut: ["deduction"], deduct: ["deduction", "deductions"], damage: ["loss", "injury"],
      leave: ["holiday", "holidays"], holiday: ["holiday", "holidays"], vacation: ["holiday", "holidays"], annual: ["holiday", "holidays"], sick: ["sick", "illness"], ill: ["sick", "illness"], hospital: ["illness", "medical"],
      pregnant: ["confinement", "maternity", "pregnancy"], pregnancy: ["confinement", "maternity", "pregnancy"], maternity: ["maternity", "confinement"], baby: ["confinement", "nursing"], birth: ["confinement", "maternity"], breastfeed: ["nursing"], breastfeeding: ["nursing"],
      hour: ["hours"], long: ["hours"], weekend: ["rest"], sunday: ["rest"], break: ["rest", "interval"], rest: ["rest"], night: ["night"],
      child: ["child", "young"], children: ["child", "young"], kid: ["child", "young"], age: ["age"], old: ["age"], school: ["technical", "schools"], maid: ["domestic"], nanny: ["domestic"], househelp: ["domestic"], housegirl: ["domestic"], houseboy: ["domestic"], housemaid: ["domestic"], help: [], house: ["domestic"],
      letter: ["written", "statement"], offer: ["written", "statement"], contract: ["contract"], write: ["written", "statement"], complain: ["complaint"], report: ["complaint"], sue: ["complaint", "court"], court: ["court", "complaint"],
      manager: ["administrative", "professional"], professional: ["administrative", "professional"], teacher: ["administrative", "professional"], banker: ["administrative", "professional"], agent: ["agency", "recruiter", "recruit"], recruit: ["recruiter", "recruit"], recruitment: ["recruiter", "recruit"], recruiter: ["recruiter", "recruit"], abroad: ["outside", "foreign"], oversea: ["outside", "foreign"], overseas: ["outside", "foreign"], dubai: ["outside", "foreign"], trick: ["fraud", "misrepresentation"], deceive: ["fraud", "misrepresentation"], lie: ["fraud", "misrepresentation"], scam: ["fraud", "misrepresentation"], secret: ["confidential", "source"], anonymous: ["confidential", "source"], confidentiality: ["confidential", "source"], woman: ["woman", "women"], women: ["woman", "women"], injure: ["injuries", "injury"], accident: ["injuries", "injury"], force: ["forced"], join: ["union"],
    },
    children: {
      child: [], children: [], kid: [], minor: [], person: [], people: [], old: ["age"], year: [], law: [], right: [], rights: [], son: [], daughter: [], my: [],
      marry: ["marriage", "betroth"], marriage: ["marriage", "betrothal"], wedding: ["marriage"], married: ["marriage", "betroth"], marri: ["marriage", "betroth"], husband: ["marriage"], bride: ["marriage"],
      work: ["labour", "employed"], job: ["labour", "employed"], maid: ["domestic", "employed", "help"], househelp: ["domestic", "employed", "help"], housegirl: ["domestic", "employed", "help"], houseboy: ["domestic", "employed", "help"], house: ["domestic", "employed"], nanny: ["domestic", "employed", "help"], labour: ["labour"], factory: ["industrial"],
      sell: ["hawking", "sell"], hawk: ["hawking"], hawker: ["hawking"], street: ["hawking", "streets"], beg: ["begging"], almajiri: ["begging"], traffic: ["trafficking", "sell"],
      school: ["school"], fee: ["free", "education"], teacher: ["school", "education"], pregnant: ["pregnant", "education"], expel: ["education", "pregnant"],
      beat: ["dignity", "injury", "abuse"], flog: ["dignity", "corporal", "subjected"], flogg: ["dignity", "corporal", "subjected"], beaten: ["dignity", "injury", "abuse"], cane: ["dignity", "corporal", "subjected"], punish: ["punishment", "corporal"], abuse: ["abuse", "abuses"], rape: ["rape", "intercourse"], rap: ["rape", "intercourse"], defile: ["rape", "intercourse"], sex: ["intercourse", "sexual"], sleep: ["intercourse", "sexual"], slept: ["intercourse", "sexual"], man: [], girl: [], boy: [], adopt: ["adoption", "adopt"], starv: ["neglect", "maltreatment"], hungry: ["neglect", "maltreatment"], neglect: ["neglect", "maltreatment"], lock: ["neglect", "maltreatment"], adoption: ["adoption"], foster: ["fostering", "foster"], orphan: ["guardian", "orphan"], creche: ["day", "minder"], daycare: ["day", "minder"], paternity: ["blood", "samples", "scientific"], dna: ["blood", "samples", "scientific"], danger: ["emergency", "protection"], unsafe: ["emergency", "protection"], molest: ["sexual", "abuses"], touch: ["sexual", "abuses"],
      police: ["apprehension", "detention"], arrest: ["apprehension", "detention", "arresting"], detain: ["detention"], cell: ["detention"], prison: ["imprisoned", "punishment"], jail: ["imprisoned", "punishment"], steal: ["offence", "offender"], court: ["court"], lawyer: ["legal", "counsel"],
      custody: ["custody"], divorce: ["custody"], father: ["father", "custody"], mother: ["mother", "custody"], maintain: ["maintenance"], support: ["maintenance", "periodical"], upkeep: ["maintenance", "periodical"], abandon: ["maintenance", "care"], money: ["maintenance"],
      vaccine: ["immunisation", "immunised"], vaccination: ["immunisation", "immunised"], immunise: ["immunisation"], immunize: ["immunisation"], hospital: ["health"], sick: ["health"], doctor: ["health"], kidnap: ["remove", "abduction"], take: ["remove", "custody"], tattoo: ["tattoo"], mark: ["mark"], drug: ["narcotic"], soldier: ["armed", "recruited"], phone: ["privacy"], photo: ["photograph", "publish"], picture: ["photograph", "publish"], loan: ["contract", "loan"], contract: ["contract"], inherit: ["estate", "intestate"],
    },
    violence: {
      person: [], people: [], law: [], my: [], act: [], man: [], woman: ["woman"], victim: ["victim"],
      husband: ["spouse", "spousal"], wife: ["spouse", "spousal"], partner: ["spouse", "relationship"], boyfriend: ["relationship"], girlfriend: ["relationship"], marriage: ["spouse"], marital: ["spouse", "rape"],
      beat: ["batters", "battery"], beats: ["batters", "battery"], beaten: ["batters", "battery"], hit: ["batters", "battery"], slap: ["batters", "battery"], slapp: ["batters", "battery"], kick: ["batters", "battery"], batter: ["batters", "battery"], domestic: ["battery", "domestic"], abuse: ["abuse", "battery"],
      rape: ["rape", "penetrates"], raped: ["rape", "penetrates"], rapist: ["rape", "register"], rap: ["rape", "penetrates"], defile: ["rape"], molest: ["sexual", "assault"], consent: ["consent"], drugg: ["stupefying", "administers"], spike: ["stupefying", "administers"], spik: ["stupefying", "administers"],
      harass: ["harassment", "stalks"], harassment: ["harassment", "stalks"], stalk: ["stalks", "stalking"], follow: ["stalks", "stalking"], threat: ["intimidates", "fear", "threat"], threaten: ["intimidates", "fear", "threat"], blackmail: ["intimidates", "threat"], insult: ["emotional", "insults"], shout: ["emotional", "insults"], emotional: ["emotional"],
      acid: ["chemical", "substance"], lecturer: ["examination", "intimidation"], grade: ["examination"], mark: ["examination"], boss: ["employment", "examination"], job: ["employment"],
      home: ["home", "evicts"], house: ["home", "evicts"], evict: ["evicts"], throw: ["evicts"], thrown: ["evicts"], threw: ["evicts"], chase: ["evicts"], chas: ["evicts"], lock: ["liberty", "evicts"], out: [], money: ["financial", "economic"], feed: ["sustenance", "abandons"], abandon: ["abandons", "sustenance"], family: ["family", "friends"], friend: ["family", "friends"],
      circumcision: ["circumcision", "mutilation"], circumcise: ["circumcision", "mutilation"], fgm: ["circumcision", "mutilation"], genital: ["genital", "mutilation"], widow: ["widow", "widowhood"], widowhood: ["widow", "widowhood"], tradition: ["traditional"], shave: ["widow"], inheritance: ["inheritance"], phone: ["damage", "property"], destroy: ["damage", "property"],
      protect: ["protection", "application"], protection: ["protection", "application"], order: ["order"], restrain: ["protection", "application"], court: ["court"], police: ["police"], report: ["police", "complaint"], complain: ["police", "complaint"], help: ["rights", "assistance"], right: ["rights"], hospital: ["medical", "assistance"], shelter: ["shelter", "assistance"], compensation: ["compensation"], election: ["political"], punishment: ["imprisonment"], jail: ["imprisonment"], state: ["applies", "territory"], lago: ["applies", "territory"], apply: ["applies", "territory"],
    },
    rent: {
      house: [], flat: [], apartment: [], shop: ["business"], my: [], want: [], give: [], gave: [], sent: [], ask: [], asking: [], lagos: [], state: [], law: [],
      quit: ["notice", "quit"], notice: ["notice", "month"], pack: ["quit", "eject"], leave: ["quit", "notice"], evict: ["eject", "possession"], evicted: ["eject", "possession"], eviction: ["eject", "possession"], throw: ["eject", "ejects"], threw: ["eject", "ejects"], chase: ["eject", "ejects"], pursue: ["eject", "ejects"],
      lock: ["eject", "access", "seize"], locked: ["eject", "access", "seize"], padlock: ["eject", "access", "seize"], key: ["eject", "access"], property: ["property"], belongings: ["seize", "property"], seize: ["seize", "property"],
      light: ["common", "facility", "disturb"], electricity: ["common", "facility", "disturb"], water: ["common", "facility", "disturb"], power: ["common", "facility", "disturb"], cut: ["restrict", "disturb"], disconnect: ["restrict", "disturb"], roof: ["external", "demolishes"], disturb: ["disturb", "disturbance"], enter: ["privacy", "view"], privacy: ["privacy"],
      rent: [], landlord: [], percent: [], collect: ["accept", "refuses"], months: ["month", "notice"], room: ["privacy"], permission: ["privacy", "view"],
      increase: ["increase", "unreasonable"], increased: ["increase", "unreasonable"], increas: ["increase", "unreasonable"], increment: ["increase", "unreasonable"], raise: ["increase", "unreasonable"], hike: ["increase", "unreasonable"], double: ["increase", "unreasonable"], high: ["increase", "unreasonable"], new: ["increase"],
      advance: ["excess", "year"], year: ["year", "yearly"], two: ["excess"], upfront: ["excess"], receipt: ["receipt"], agent: ["professional", "fees"], agency: ["professional", "fees"], agreement: ["agreement"], commission: ["professional", "fees"], caution: ["security", "deposit"], deposit: ["security", "deposit"], service: ["charges", "facilities"],
      owe: ["arrears"], owing: ["arrears"], arrears: ["arrears"], late: ["arrears"], repair: ["repairs", "repair"], leak: ["repairs", "repair"], leaking: ["external", "repairs"], fix: ["repairs", "repair"], thugs: ["threatens", "forcibly"], threaten: ["threatens", "molests"], beat: ["threatens", "molests"], force: ["forcibly"], expire: ["expired", "expiration"], court: ["court", "possession"], settle: ["mediation"],
    },
    home: {
      person: [], people: [], law: [], my: [], lago: [], man: [], woman: [], state: [], victim: ["complainant"],
      husband: ["domestic", "violence"], wife: ["domestic", "violence"], partner: ["domestic", "relationship"], boyfriend: ["dating", "relationship"], girlfriend: ["dating", "relationship"], marriage: ["married"],
      beat: ["violence", "physical"], beats: ["violence", "physical"], beaten: ["violence", "physical"], hit: ["violence", "physical"], slap: ["violence", "physical"], slapp: ["violence", "physical"], kick: ["violence", "physical"], abuse: ["abuse", "violence"], rape: ["rape", "violence"], rap: ["rape", "violence"],
      domestic: [], violence: [], order: [], protection: ["protection", "apply"], protect: ["protection", "apply"], restrain: ["protection", "apply"], apply: ["apply", "application"], get: ["apply"], friend: ["behalf", "consent"], neighbour: ["behalf", "consent"], sister: ["behalf", "consent"], behalf: ["behalf"],
      police: ["police", "arrest"], arrest: ["arrest", "warrant"], report: ["police", "assistance"], refuse: ["refuse", "prosecution"], ignore: ["refuse", "prosecution"], help: ["assistance", "shelter"], hospital: ["medical", "shelter"], shelter: ["shelter"],
      home: ["residence", "entering"], house: ["residence", "entering"], throw: ["residence", "preventing"], thrown: ["residence", "preventing"], threw: ["residence", "preventing"], lock: ["residence", "preventing"], rent: ["rent"], money: ["economic", "monetary"], child: ["child", "custody"], children: ["child", "custody"], custody: ["custody", "child"],
      follow: ["stalking", "following"], stalk: ["stalking", "following"], keep: ["repeatedly"], calling: ["telephone", "calls"], call: ["telephone", "calls"], insult: ["insults", "emotional"], threat: ["threat", "intimidation"], threaten: ["threat", "intimidation"], acid: ["acid"], maid: ["maids", "servants"], gun: ["arm", "weapon"], knife: ["weapon", "dangerous"], weapon: ["weapon", "dangerous"],
      court: ["jurisdiction"], long: ["hours", "days"], punishment: ["offence", "imprisonment"], jail: ["offence", "imprisonment"], disobey: ["contravenes", "offence"], disobeys: ["contravenes", "offence"], broke: ["contravenes", "offence"], broken: ["contravenes", "offence"], break: ["contravenes", "offence"], breaks: ["contravenes", "offence"], address: ["address"], secret: ["address", "identity"],
    },
    injury: {
      person: [], people: [], law: [], my: [], act: [], job: [], office: ["workplace"], site: ["workplace"], factory: ["workplace"], machine: [], company: ["employer"], boss: ["employer"], oga: ["employer"],
      injure: ["injury", "injured"], injur: ["injury", "injured"], hurt: ["injury", "injured"], accident: ["accident", "injury"], wound: ["injury"], fell: ["injury"], burnt: ["injury"], finger: ["disability", "injury"], hand: ["disability", "injury"], leg: ["disability", "injury"], arm: ["disability", "injury"], eye: ["sight", "disability"],
      pay: ["compensation"], money: ["compensation"], compensate: ["compensation"], claim: ["application", "compensation"], apply: ["application"], report: ["inform", "report"], how: [], long: ["year", "days"], late: ["year", "special"],
      hospital: ["health", "medical"], treatment: ["treatment", "medical"], doctor: ["medical"], bill: ["health", "cost"], died: ["death", "dependants"], die: ["death", "dependants"], killed: ["death", "dependants"], family: ["dependants"], widow: ["widow", "dependants"], child: ["children", "dependants"], children: ["children", "dependants"],
      stress: ["mental", "stress"], depression: ["mental", "stress"], sick: ["disease"], disease: ["disease"], travel: ["way", "residence"], home: ["way", "residence"], bus: ["way", "residence"], sign: ["waive", "agreement"], agreement: ["waive", "agreement"], refuse: ["obligation", "report", "offence"], deduct: ["deduct", "contribute"], appeal: ["aggrieved", "appeal"], reject: ["aggrieved", "appeal"], casual: ["casual"], disabled: ["disability"],
    },
    pension: {
      person: [], people: [], law: [], my: [], act: [], pension: [], company: ["employer"], boss: ["employer"], oga: ["employer"], office: ["employer"], work: [], retirement: ["retirement"], retire: ["retirement", "retires"], money: ["amount"],
      pay: ["remit", "contributions"], paid: ["remit", "contributions"], remit: ["remit", "contributions"], refuse: ["fails", "remit", "penalty"], deduct: ["deduct", "remit"], percent: ["cent", "rates"], percentage: ["cent", "rates"], much: ["cent", "rates"], rate: ["cent", "rates"],
      withdraw: ["withdraw", "withdrawal"], collect: ["withdraw", "withdrawal"], take: ["withdraw", "withdrawal"], access: ["withdraw", "withdrawal"], sacked: ["disengaged", "withdraw"], sack: ["disengaged", "withdraw"], lost: ["disengaged", "withdraw"], resign: ["disengages", "withdraw"], fifty: ["years"], age: ["age", "years"],
      died: ["dies", "beneficiary"], die: ["dies", "beneficiary"], dead: ["dies", "beneficiary"], widow: ["dies", "beneficiary"], family: ["dies", "beneficiary"], insurance: ["insurance", "life"],
      change: ["transfer"], move: ["transfer"], switch: ["transfer"], complain: ["dissatisfied", "reviewed"], report: ["dissatisfied", "reviewed"], sue: ["dissatisfied", "court"], court: ["court"], tax: ["tax", "taxable"], fine: ["fine", "penalty"], penalty: ["penalty"], small: ["employees", "organization"], self: ["self"],
    },
    marriage: {
      person: [], people: [], law: [], my: [], act: [], marriage: [], married: ["marriage"], husband: [], wife: [], want: [], get: [], year: ["years"], church: [], registry: [], court: ["court"], lawyer: ["legal"],
      divorce: ["dissolution", "irretrievably"], divorc: ["dissolution", "irretrievably"], end: ["dissolution", "irretrievably"], leave: ["dissolution", "deserted"], ground: ["irretrievably", "grounds"], reason: ["irretrievably", "grounds"],
      cheat: ["adultery"], adultery: ["adultery"], affair: ["adultery"], unfaithful: ["adultery"], pregnant: ["pregnant"],
      beat: ["behaved", "grievous"], beats: ["behaved", "grievous"], abuse: ["behaved", "grievous"], drink: ["drunkard"], drunk: ["drunkard"], prison: ["prison", "convicted"],
      abandon: ["deserted", "desertion"], left: ["deserted", "desertion"], disappear: ["absent", "presumption"], disappeared: ["absent", "presumption"], missing: ["absent", "presumption"], apart: ["apart", "lived"], separate: ["separation", "apart"], separation: ["separation", "judicial"],
      soon: ["within", "years"], long: ["years", "months"], new: ["within"], month: ["months"], again: ["marry", "absolute"], remarry: ["marry", "absolute"], final: ["absolute"],
      custody: ["custody", "interests"], child: ["children", "custody"], children: ["children", "custody"], kid: ["children", "custody"], son: ["children", "custody"], daughter: ["children", "custody"],
      maintenance: ["maintenance"], upkeep: ["maintenance"], support: ["maintenance"], alimony: ["maintenance"], money: ["maintenance"], pay: ["maintenance"], feed: ["maintenance"], refuse: ["enforced", "refused"], salary: ["earnings", "maintenance"],
      property: ["settlement", "property"], house: ["settlement", "property"], land: ["settlement", "property"], share: ["settlement", "property"], split: ["settlement", "property"],
      annul: ["nullity", "void", "voidable"], annulment: ["nullity", "void", "voidable"], invalid: ["void", "nullity"], valid: ["void", "nullity"], bigamy: ["lawfully", "void"], second: ["lawfully", "void"], another: ["lawfully", "void"], twice: ["lawfully", "void"], cousin: ["prohibited", "consanguinity"], relative: ["prohibited", "consanguinity"], force: ["duress"], forced: ["duress"], forc: ["duress"], trick: ["fraud"], lie: ["fraud"],
      settle: ["reconciliation"], reconcile: ["reconciliation"], cost: ["costs"], fee: ["costs", "fees"], publish: ["publish"], newspaper: ["publish"],
    },
    nuisance: {
      person: [], people: [], law: [], my: [], lago: [], state: [], neighbour: ["nuisance", "premises"], near: [], area: [], night: [], day: [],
      noise: ["noise", "address", "nuisance"], noisy: ["noise", "address", "nuisance"], loud: ["noise", "address", "loud"], music: ["musical", "songs"], church: ["beliefs", "address", "residential"], mosque: ["beliefs", "address", "residential"], preach: ["beliefs", "address"], speaker: ["speakers", "address"], megaphone: ["speakers", "address"], party: ["parties", "social"], generator: ["noise", "smoke", "fumes"], gen: ["noise", "smoke", "fumes"], bar: ["songs", "address"], club: ["songs", "address"],
      smoke: ["smoke", "fumes"], fume: ["fumes", "gases"], smell: ["smell", "effluvia"], stink: ["smell", "effluvia"], stench: ["smell", "effluvia"], animal: ["animal", "animals"], goat: ["goats", "animals"], dog: ["animal"], cow: ["cattle"], cattle: ["cattle"],
      drain: ["drain", "drainage"], gutter: ["drain", "gutters"], block: ["drain", "obstruct"], sewage: ["sewage", "effluent"], soakaway: ["sewage", "tanks"], toilet: ["toilets", "sewage"], water: ["effluent", "liquid"],
      dump: ["dump", "refuse", "waste"], refuse: ["refuse"], rubbish: ["refuse", "rubbish"], waste: ["waste", "refuse"], dirt: ["refuse", "rubbish"], dirty: ["cleanliness"], litter: ["litter"], burn: ["burn", "burnt"], tyre: ["tyres"], road: ["road", "highway"],
      report: ["complaint", "aggrieved"], complain: ["complaint", "aggrieved"], sue: ["complaint", "aggrieved"], stop: ["abate", "abatement"], sleep: ["nuisance", "discomfort"], court: ["court", "aggrieved"],
      fine: ["fine"], punishment: ["fine", "imprisonment"], penalty: ["fine", "penalty"], seal: ["premises", "sale"],
    },
    records: {
      government: [], public: [], institution: [], information: [], record: ["records"], document: ["records"], request: ["application", "applied"], want: ["interest", "demonstrate"], need: ["interest", "demonstrate"], ask: ["request", "application"], apply: ["application"], get: ["access"], see: ["access"], act: [], freedom: [], foi: [], foia: [], right: ["right"],
      long: ["days", "within"], time: ["days", "within"], day: ["days", "within"], reply: ["days", "within"], respond: ["days", "within"], answer: ["days", "within"], ignore: ["deemed", "refused", "within"], silent: ["deemed", "refused"], delay: ["deemed", "within"],
      refuse: ["refuses", "refusal", "denial"], reject: ["refuses", "refusal", "denial"], deny: ["denied", "denial"], sue: ["court", "review"], court: ["court", "review"], appeal: ["court", "review"], complain: ["court", "review"],
      cost: ["fees", "duplication"], fee: ["fees", "duplication"], pay: ["fees"], charge: ["fees"], money: ["expenditure"], spend: ["expenditure"], spent: ["expenditure"], budget: ["expenditure"], contract: ["contract", "grants"], project: ["contract", "expenditure"], salary: ["salaries"], state: ["public"], council: ["public"],
      reason: ["specific", "interest"], why: ["specific", "interest"], write: ["oral", "writing"], letter: ["application", "writing"], read: ["illiterate"], oral: ["oral"], destroy: ["destroy"], fake: ["alter", "doctor"], secret: ["secrets", "classification"], classified: ["classified", "classification"], security: ["defence", "classification"], whistleblower: ["discloses", "faith"], leak: ["discloses", "faith"], punishment: ["fine", "offence"], fine: ["fine"], personal: ["personal"], private: ["private", "personal"], company: ["private", "services"],
    },
    data: {
      data: [], personal: [], information: [], person: [], people: [], act: [], my: [], number: [], phone: [], detail: [], bvn: [], nin: [], company: ["controller"], app: ["controller"], bank: ["controller"], website: ["controller"],
      sell: ["consent", "disclosed", "recipients"], sold: ["consent", "disclosed", "recipients"], share: ["consent", "disclosed", "recipients"], give: ["consent"], use: ["consent", "purposes", "lawful"], collect: ["collects", "inform"], permission: ["consent"], agree: ["consent"], without: ["consent"], contact: ["consent", "lawful"], loan: ["consent", "lawful", "object"], shame: ["consent", "damages"],
      delete: ["erasure", "erase"], remove: ["erasure", "erase"], wrong: ["correction", "inaccurate"], correct: ["correction"], copy: ["copy", "confirmation"], see: ["confirmation", "copy"], know: ["confirmation", "inform"], hold: ["confirmation", "storing"], stop: ["object", "withdraw"], withdraw: ["withdraw"], unsubscribe: ["object", "marketing"], spam: ["marketing", "object"], message: ["marketing", "object"], text: ["marketing", "object"], call: ["marketing", "object"], email: ["marketing", "object"], promotional: ["marketing", "object"], advert: ["marketing", "object"],
      leak: ["breach", "breaches"], hack: ["breach", "breaches"], hacked: ["breach", "breaches"], steal: ["breach"], stolen: ["breach"], lose: ["breach"], lost: ["breach"], breach: ["breach", "breaches"],
      complain: ["complaint", "aggrieved"], report: ["complaint", "aggrieved"], sue: ["damages", "civil"], money: ["damages", "compensation"], compensation: ["damages", "compensation"], fine: ["penalty", "maximum"], punishment: ["penalty", "maximum"], penalty: ["penalty", "maximum"],
      health: ["sensitive", "health"], medical: ["sensitive", "health"], hospital: ["sensitive", "medical"], religion: ["sensitive", "religious"], fingerprint: ["sensitive", "biometric"], face: ["biometric"], child: ["child"], son: ["child"], daughter: ["child"], photo: ["consent", "lawful"], picture: ["consent", "lawful"], post: ["consent", "disclosed"], family: ["household"], friend: ["household"], privacy: ["privacy", "confidentiality"], computer: ["automated"], robot: ["automated"], ai: ["automated"], reject: ["automated"], secure: ["security"],
    },
    police: {
      police: [], officer: [], suspect: [], people: [], person: [], station: ["station"],
      brother: ["lieu"], sister: ["lieu"], relative: ["lieu", "relative"], family: ["lieu", "relative"], father: ["lieu"], mother: ["lieu"], wife: ["lieu"], husband: ["lieu"], son: ["lieu"], friend: ["lieu"], instead: ["lieu"], place: ["lieu"],
      debt: ["civil", "contract"], owe: ["civil", "contract"], loan: ["civil", "contract"], rent: ["civil", "contract"], money: ["civil", "contract"], landlord: ["civil", "contract"], business: ["civil", "contract"],
      complain: ["complaint", "misconduct"], report: ["report", "complaint"], bribe: ["misconduct", "complaint"], bribery: ["misconduct", "complaint"], extort: ["misconduct", "complaint"], sar: ["misconduct", "torture"],
      phone: ["search", "suspicion"], checkpoint: ["stop", "vehicle"], roadblock: ["stop", "vehicle"], car: ["vehicle"], bag: ["search"], dress: ["dress", "hairstyle"], dreadlock: ["hairstyle"], tattoo: ["hairstyle", "attributes"], yahoo: ["stereotyped"],
      arrest: ["arrest"], detain: ["detained", "bail"], hold: ["detained", "bail"], cell: ["detained", "bail"], long: ["hours"], day: ["hours"], days: ["hours"], jail: ["detained", "bail"], prison: ["detained", "bail"], search: ["search"],
      beat: ["torture", "humane"], torture: ["torture", "humane"], slap: ["torture", "humane"], brutality: ["torture", "misconduct"], handcuff: ["handcuffed", "restraint"],
      refuse: ["refuse", "released"], protest: ["procession", "rally"], rally: ["rally", "procession"], permit: ["notifies"], lawyer: ["practitioner"], write: ["statement"], silent: ["silent"], talk: ["silent"],
      igp: ["inspector", "four"], inspector: ["inspector", "four"], join: ["recruitment", "candidates"], retire: ["attains", "whichever"], retirement: ["attains", "whichever"], hire: ["supernumerary"], guard: ["supernumerary"], indebted: ["indebtedness"],
      woman: ["sex"], women: ["sex"], female: ["sex"], male: ["sex"], man: ["sex"], right: ["rights"], rights: ["rights"], kill: ["killed", "wounded"], shot: ["shot", "wounded"], lost: ["lost"], fake: ["pretends"],
    },
    torture: {
      police: [], officer: ["superior"], person: [], arrest: ["arrested"], beat: ["beatings"], slap: ["striking", "beatings"], brutality: ["beatings", "cruel"], confess: ["confession"], force: ["confession"],
      complain: ["complain", "complaint"], report: ["complain", "complaint"], doctor: ["doctor", "examination"], hospital: ["doctor", "examination", "medical"], lawyer: ["assistance"], help: ["assistance"],
      punishment: ["penalties", "imprisonment"], jail: ["penalties", "imprisonment"], prison: ["imprisonment"], sue: ["compensation", "remedies"], money: ["compensation"], order: ["order"], torture: ["torture"],
    },
  };

  /**
   * Notes to give with certain sections, by the Act's topic, when another law matters to the
   * same thing. Each has the first and last section it goes with, the section to see, if the library
   * holds it, and what only the agents read, on when to pass the note on.
   */
  static NOTES = {
    police: [
      { sections: [7, 7], ...TENURE },
      { sections: [18, 18], ...TENURE },
      { sections: [32, 32], text: "This is about debts and broken agreements. Taking money by a trick, or stealing it, is different: other laws, which this library does not hold, make those crimes, and the police can look into them.",
        agents: "If someone took the visitor's money and ran or lied, do not tell them it is only a debt or not a crime. Say in plain words: " },
      { sections: [62, 62], text: "When the station cannot take a person to court within 24 hours, it should release them on bail, unless the offence is punished with death. A recognisance is a written promise to come back. This section names no fee to pay to an officer for bail.",
        agents: "Do not write that a section makes bail free. The Nigeria Police itself says that bail is free and that no officer should ask for money for it: say it as the Police's own words, then this: " },
    ],
    child: [
      { sections: [11, 11], text: "This section does not name beating by a parent or teacher as punishment. Other laws, which this library does not hold, may have their own rules on that. So it cannot be said that such punishment is never allowed.",
        agents: "Only for a question about ordinary punishment. If anyone is injured (a wound, burn, blister, bleeding, bad pain), leave this note out completely: " },
    ],
    lagos: [1, 2, 18].map((n) => ({ sections: [n, n], text: "This Law is written for people who are or were married, living together, dating, related, or sharing a home, including house helps. Section 18 gives the full meaning of a domestic relationship.",
      agents: "If the person doing harm is none of these, such as a boss, a stranger or a neighbour, do not use this Law. Say that beating or threatening someone can be reported to the police, and give no section for it. Otherwise leave this note out: " })),
    pension: [
      { sections: [7, 7], text: "Someone who loses a job can take out up to 25 per cent after four months without another one: see subsection (2). The rest stays until retirement or the age of 50, whichever is later." },
    ],
    compensation: [4, 6, 7].map((n) => ({ sections: [n, n], text: "The company does not pay this money itself. It comes from a national fund that employers pay into, run by the Nigeria Social Insurance Trust Fund (NSITF): see sections 2 and 33. You tell your employer, then apply to the NSITF." })),
    marriage: [
      { sections: [15, 15], text: "There is one ground for divorce: that the marriage has broken down and cannot be repaired. The court needs one of the facts in subsection (2) to accept that. A divorce is not final at once: see sections 56 and 58.",
        agents: "Say in plain words: " },
      { sections: [30, 30], text: "The two years do not stop a divorce over a refusal to consummate the marriage, adultery, or rape, sodomy or bestiality: see subsection (2)." },
      { sections: [71, 71], text: "Each state's child law can also deal with custody, whatever kind of marriage the parents had. Lagos's own is in this library." },
    ],
    environment: [
      { sections: [132, 132], text: "Subsection (7) sets five days for the notice, but its words do not make clear whether the case must wait five days or must start within five days. Ask a lawyer or a legal aid office before you go to court." },
      { sections: [124, 124], text: "Section 177 says nearly the same thing, in the part on the Lagos State Environmental Protection Agency (LASEPA)." },
      { sections: [177, 177], text: "This Section names no fine of its own. Section 195 has the fines for that part of the Law, and Section 521 the general ones.",
        agents: "Never say how much a person would be fined for noise. Say: " },
    ],
    tenancy: [
      { sections: [25, 25], text: "This copy ends paragraph (c) with \"or\" and has nothing after it. Another copy of the Law has a paragraph (d): that the premises need substantial repair." },
      { sections: [44, 44], text: "This makes it an offence to force a tenant out, or to threaten one to make them leave. A landlord who wants a home back has to ask a court for it: see sections 16, 24 and 25." },
    ],
    labour: [
      { sections: [49, 53], ...CHILDREN },
      { sections: [59, 65], ...CHILDREN },
    ],
  };

  /**
   * Index an Act.
   *
   * :param data: One entry of data/acts.json.
   */
  constructor(data) {
    Object.assign(this, { id: data.id, short: data.short, name: data.name, shelf: data.shelf, holds: data.holds, source: data.source, scope: data.scope, urgent: data.urgent, next: data.next, state: data.state, open: data.open, topic: data.topic });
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
    if (["police", "torture"].includes(this.topic) && Act.HOME.test(query) && !Act.OFFICERS.test(query)) {
      return false;
    }
    if (this.topic === "police" && Act.TOPICS.marriage.test(query) && !/\b(?:police\w*|arrest\w*|detain\w*|cell|bail)\b/i.test(query)) {
      // Custody of children, not of a suspect.
      return false;
    }
    return Act.TOPICS[this.topic].test(query);
  }

  /**
   * The state a question is from.
   *
   * :param query: The question.
   * :return: "Lagos", "Abuja", "other", or "" when it names none.
   */
  static placeOf(query) {
    return Object.keys(Act.PLACES).find((place) => Act.PLACES[place].test(query)) || "";
  }

  /**
   * Pick and order the Acts that a question's place calls for. A law of one state comes first for
   * that state, takes the place of a federal Act on the same subject there, and is left out for the
   * others. The Act for Abuja stays for the rest, as the model for most states' own, and a law that the question names always stays.
   *
   * :param acts: The Acts on the question's subject.
   * :param query: The question.
   * :return: The Acts, in order.
   */
  static forPlace(acts, query) {
    const place = Act.placeOf(query);
    const named = (a) => query.toLowerCase().replace(/’/g, "'").includes(a.short.toLowerCase());
    if (!place) {
      // Without a state, the federal Act answers, and its scope says that a state has its own version.
      return acts.filter((a) => named(a) || !a.state || !acts.some((b) => !b.state && b.topic === a.topic));
    }
    const local = acts.filter((a) => a.state === place);
    const replaced = (a) => !a.state && local.some((b) => b.topic === a.topic) && !named(a);
    return [...local, ...acts.filter((a) => !local.includes(a) && !replaced(a) && (!a.state || (a.state === "Abuja" && !local.length) || named(a)))];
  }

  /**
   * Whether the Act answers a question before the Constitution does, as on things bought,
   * jobs, children, violence, public records and personal data. The Constitution comes first on the police, where its own rights are the main rule.
   */
  get leads() {
    return ["injury", "pension", "marriage", "nuisance", "goods", "work", "children", "violence", "home", "records", "data"].includes(this.topic);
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
   * What a section is called. A Schedule is kept as a section whose number starts with S.
   *
   * :param number: The number, such as "122" or "S1".
   * :return: "Section 122" or "Schedule 1".
   */
  static place(number) {
    return /^S\d/.test(number) ? `Schedule ${number.slice(1)}` : `Section ${number}`;
  }

  /**
   * The Act's citation of a section, such as "FCCPA Section 122".
   *
   * :param cite: The section, such as "Section 122" or "Section 131(1)".
   * :return: The citation.
   */
  cite(cite) {
    return `${this.short} ${cite.replace(/^Section (?=S\d)/, "").replace(/^S(?=\d)/, "Schedule ")}`;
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
    const { url, rest } = this.source;
    return `${rest && +section.number >= rest.from ? rest.url : url}#page=${section.pdf_page}`;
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
    return { ok: true, law: this.name, ...(this.scope ? { who_it_covers: this.scope.text } : {}), ...(this.urgent ? { urgent: this.urgent } : {}), ...(this.next ? { what_next: this.next } : {}), query, results: found.results.map(({ chapter, version, score, later_changes: _, ...r }) => this.own({
      ...r, part: Act.partName(this.section(r.section)), link: this.link(r.section, r.subsection),
    }, false)) };
  }

  /**
   * Read one section, or one subsection.
   *
   * :param number: The section number.
   * :param subsection: Optional subsection, such as "1".
   * :return: The section, or {ok: false, reason}.
   */
  getSection(number, subsection = "") {
    const schedule = String(number).match(/^\s*(?:schedule\s*|S)(\d+)\s*$/i);
    if (schedule) {
      return this.getSchedule(schedule[1], subsection);
    }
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
      ...(section.extract ? { note: section.title.startsWith("Interpretation") ? "These are only some of this section's definitions." : "This is only part of this section." } : {}),
    });
  }

  /**
   * Read one Schedule, or one of its numbered paragraphs.
   *
   * :param number: The Schedule's number.
   * :param paragraph: Optional paragraph, such as "2".
   * :return: The Schedule, or {ok: false, reason}.
   */
  getSchedule(number, paragraph = "") {
    const schedule = this.section(`S${number}`);
    if (!schedule) {
      const held = this.sections.filter((s) => /^S\d/.test(s.number)).length;
      return { ok: false, reason: `The library holds ${held ? `Schedules 1 to ${held}` : "no Schedule"} of the ${this.name}.` };
    }
    const parts = schedule.subsections;
    const wanted = String(paragraph).match(/\d+/)?.[0];
    const headings = parts.filter((p) => p.heading || /^\d+\. /.test(p.text)).map((p) => (p.heading ? p.text : p.text.match(/^\d+/)[0]));
    // A Schedule in two halves can number its paragraphs twice, so every one with the number is given.
    let inside = !wanted;
    const text = parts.filter((p) => {
      inside = wanted && (p.heading || /^\d+\. /.test(p.text)) ? p.text.startsWith(`${wanted}.`) : inside;
      return inside;
    }).map((p) => p.text).join("\n");
    if (!text) {
      return { ok: false, reason: `Schedule ${number} has no paragraph ${paragraph}. It has: ${headings.join("; ")}.` };
    }
    const long = text.length > 6000;
    return {
      ok: true, section: schedule.number, title: schedule.title, law: this.name, cite: `${this.cite(`Section S${number}`)}${wanted ? `, paragraph ${wanted}` : ""}`,
      source_page: this.pageUrl(schedule), link: this.link(schedule.number), text: long ? text.slice(0, 6000) : text,
      ...(long ? { note: `The Schedule is long, so its text is cut. Read one paragraph by its number, as the subsection: ${headings.join("; ")}.` } : {}),
      ...(this.scope ? { who_it_covers: this.scope.text } : {}),
    };
  }

  /**
   * The note to give with a section, when another law is stricter.
   *
   * :param number: The section number.
   * :return: The note, with its text and the section to see, or undefined.
   */
  noteFor(number) {
    return (Act.NOTES[this.id] || []).find(({ sections: [from, to] }) => +number >= from && +number <= to);
  }

  /**
   * Give a result this Act's citations.
   *
   * :param result: A search result or a section, from the shared code.
   * :param scope: Whether to add who the Act covers.
   * :return: The same, with cite and limits naming the Act.
   */
  own(result, scope = true) {
    const out = { ...result, cite: this.cite(result.cite) };
    if (out.text) {
      out.text = out.text.replace("website_get_section", "website_get_act_section");
    }
    if (out.limits) {
      out.limits = out.limits.map((l) => ({ ...l, cite: this.cite(l.cite) }));
    }
    const note = this.noteFor(result.section);
    if (note) {
      out.note = `${note.agents || ""}${note.text}${note.see ? ` See ${note.see.act} Section ${note.see.section}.` : ""}`;
    }
    if (scope && this.scope) {
      out.who_it_covers = this.scope.text + (this.scope.section ? ` See ${this.cite(`Section ${this.scope.section}`)}.` : "");
      if (this.scope.term && result.section === this.scope.section) {
        // The section is too long to give whole, and this is the definition that matters.
        out.definition = this.section(result.section).subsections.find((p) => p.text.includes(`“${this.scope.term}” `)).text;
      }
    }
    return out;
  }
}

// The Lagos law's section on dignity says the same as the federal Act's.
Act.NOTES.lagoschild = [{ ...Act.NOTES.child[0], sections: [10, 10] }, { sections: [20, 21], agents: "Always say this too, in plain words, without quotation marks, because it is the library's own summary. Cite it as Lagos Child's Rights Law Section 10(2), never as Section 20 or 21: ", ...GIVEN_AWAY }];

// A state law on violence at home answers the same questions as the Act for Abuja.
Act.TOPICS.home = Act.TOPICS.violence;
