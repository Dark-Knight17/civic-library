"""Parse the Constitution (Sixth Alteration) Bill, 2026 into the change-log entry in data/changes.json.

The source is the Bill as transmitted to the State Houses of Assembly (PLAC copy, September 2026).
Each page has the clause text on the left and margin notes in a column from x = 500 points; the
margin column is cropped off, and clause headings come from the Bill's Arrangement of Sections.

Usage: python3 parse_sixth_alteration.py <bill.pdf> <data/changes.json>
The entry with id "sixth-alteration-2026" is replaced; other entries are kept.
"""
import json
import re
import sys

import pdfplumber

MARGIN_X = 500
ENTRY_ID = "sixth-alteration-2026"
BILL_URL = ("https://placng.org/i/wp-content/uploads/2026/09/Transmitted-to-State-Legislatures-%E2%80%93-"
            "Constitution-Alteration-6th-Alteration-Bill-2026-to-Provide-for-the-Establishment-of-State-"
            "Police-Services.pdf")

# What each clause changes, as the library refers to it: "s<number>" for a section, or a Schedule's name.
# Clause 15 renames the subheading over sections 214 to 216, so it is shown with section 214.
TARGETS = {
    15: ["s214"],
    21: ["Second Schedule"],
    22: ["Third Schedule"],
    23: ["Third Schedule"],
    24: ["Third Schedule"],
    25: ["Fifth Schedule"],
}
# Clauses that replace a whole section, or insert a new one.
NEW_SECTIONS = {16: ("214", "substituted"), 17: ("215", "substituted"), 18: ("216", "substituted"),
                19: ("317A", "inserted")}
# Section 317A(7) renames these terms wherever they occur in the Constitution.
RENAMED_TERMS = ["Nigeria Police Force", "Police Service Commission", "Nigeria Police Council"]


def norm(text):
    return re.sub(r"\s+", " ", text).strip()


def paragraphs(lines):
    """Join wrapped lines into paragraphs. A paragraph starts at a quote, a (1)/(a) label or an item number."""
    starts = re.compile(r"^(“|\"|\(\d+[A-Z]?\)|\([a-z]{1,4}\)|\d+[A-Z]?\.\s)")
    out = []
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if not out or starts.match(s):
            out.append(s)
        else:
            out[-1] += " " + s
    return [norm(p) for p in out]


def new_section(paras):
    """Read a quoted replacement section into its title and numbered subsections."""
    text = "\n".join(paras)
    body = text[text.index("“") + 1:] if "“" in text else text
    body = body.rstrip().rstrip("”").rstrip()
    lines = body.split("\n")
    # The title is either "Federal and State Police Services" before "214. (1) ..." or follows "215. ".
    title = ""
    first = lines[0]
    m = re.match(r"^(\d+[A-Z]?)\.\s+(.*)$", first)
    if m and not m.group(2).startswith("("):
        title = m.group(2)
        lines = lines[1:]
    elif not m:
        title = first
        lines = lines[1:]
    subs = []
    for line in lines:
        line = re.sub(r"^\d+[A-Z]?\.\s+(?=\(1\))", "", line)
        lab = re.match(r"^\((\d+[A-Z]?)\)\s+(.*)$", line)
        if lab:
            subs.append({"label": f"({lab.group(1)})", "text": lab.group(2)})
        elif subs:
            subs[-1]["text"] += "\n" + line
        else:
            subs.append({"label": "", "text": line})
    for s in subs:
        s["text"] = s["text"].replace("\n", " ").rstrip("”").strip()
    return title, subs


def main(pdf_path, changes_path):
    with pdfplumber.open(pdf_path) as pdf:
        full_first = pdf.pages[0].extract_text() + "\n" + pdf.pages[1].extract_text()
        body = "\n".join(p.crop((0, 0, MARGIN_X, p.height)).extract_text() or "" for p in pdf.pages[2:])

    memo = full_first[full_first.index("EXPLANATORY MEMORANDUM") + len("EXPLANATORY MEMORANDUM"):]
    memo = memo[:memo.index("CONSTITUTION OF THE FEDERAL")]
    memo_paras = [norm(p) for p in re.split(r"\n(?=The Bill|This Bill)", memo) if norm(p)]

    headings = dict((int(n), t.strip()) for n, t in re.findall(r"^(\d{1,2})\.\s+(.+)$", full_first, re.M))

    enacted = body[body.index("ENACTED by"):]
    lines = enacted.split("\n")[1:]
    clauses, cur, expect = [], None, 1
    for line in lines:
        m = re.match(rf"^{expect}\.\s+(.*)$", line.strip())
        if m:
            cur = {"clause": expect, "lines": [m.group(1)]}
            clauses.append(cur)
            expect += 1
        elif cur:
            cur["lines"].append(line)

    out = []
    for c in clauses:
        n = c["clause"]
        paras = paragraphs(c.pop("lines"))
        heading = headings.get(n, "")
        targets = TARGETS.get(n)
        if targets is None:
            sec = re.search(r"section (\d+[A-Z]?)", heading)
            targets = [f"s{sec.group(1)}"] if sec else []
        item = {"clause": n, "heading": heading, "targets": targets, "text": paras}
        if n in NEW_SECTIONS:
            number, kind = NEW_SECTIONS[n]
            title, subs = new_section(paras[1:])
            item["new_section"] = {"number": number, "kind": kind, "title": title, "subsections": subs}
        out.append(item)

    affects = []
    for c in out:
        for t in c["targets"]:
            if t not in [a["ref"] for a in affects]:
                affects.append({"ref": t, "certainty": "bill_text", "clauses": []})
            next(a for a in affects if a["ref"] == t)["clauses"].append(c["clause"])

    entry = {
        "id": ENTRY_ID,
        "title": "Constitution of the Federal Republic of Nigeria, 1999 (Sixth Alteration) Act, 2026",
        "subject": "State police",
        "assented": "2026-12-08",
        "summary": "Creates a constitutional route for each State to establish a State Police Service, "
                   "renames the Nigeria Police Force the Federal Police Service, and sets national minimum "
                   "policing standards, police service commissions and limited federal intervention.",
        "explanatory_memorandum": memo_paras,
        "affects": affects,
        "renamed_terms": {
            "clause": 19,
            "provision": "Section 317A(7)",
            "terms": RENAMED_TERMS,
            "note": "Section 317A(7), inserted by this Act, renames these terms wherever they occur in the "
                    "Constitution: \"Nigeria Police Force\" becomes \"Federal Police Service\", \"Police Service "
                    "Commission\" becomes \"Federal Police Service Commission\", and \"Nigeria Police Council\" "
                    "becomes \"National Police Council\". Section 317A(7) also renames \"the Force\" and some "
                    "phrases about police officers; read it for the full list.",
        },
        "clauses": out,
        "text_status": "bill_as_transmitted",
        "text_status_note": "The wording is from the Bill as transmitted to the State Houses of Assembly "
                            "(PLAC copy, September 2026). The President signed the Bill into law on "
                            "8 December 2026. The Act as published in the Official Gazette has not been "
                            "seen, so cite this wording as the Sixth Alteration Bill, 2026, with its "
                            "clause number.",
        "sources": [
            {"role": "text", "title": "Constitution (Sixth Alteration) Bill, 2026, as transmitted to State "
                                      "Legislatures (Policy and Legal Advocacy Centre)", "url": BILL_URL},
            {"role": "assent", "title": "Tinubu signs state police bill into law (BellaNaija)",
             "url": "https://www.bellanaija.com/2026/12/tinubu-signs-state-police-bill-into-law-nigeria/"},
            {"role": "assent", "title": "Tinubu signs state police bill into law (The Nigeria Lawyer)",
             "url": "https://thenigerialawyer.com/we-made-a-promise-today-we-kept-it-tinubu-signs-state-"
                    "police-bill-into-law-gives-agf-14-days-to-draft-policing-bill/"},
        ],
    }

    data = json.load(open(changes_path, encoding="utf-8"))
    data["changes"] = [entry] + [c for c in data["changes"] if c["id"] != ENTRY_ID]
    json.dump(data, open(changes_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"clauses: {len(out)}  memorandum paragraphs: {len(memo_paras)}  refs affected: {len(affects)}")
    for c in out:
        extra = f"  new s{c['new_section']['number']}: {len(c['new_section']['subsections'])} subsections, " \
                f"title {c['new_section']['title']!r}" if "new_section" in c else ""
        print(f"  {c['clause']:>2} {c['heading'][:48]:<48} {c['targets']} paras={len(c['text'])}{extra}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
