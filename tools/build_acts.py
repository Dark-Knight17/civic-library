"""Build data/acts.json from the typed copies of Acts in tools/sources, and check each one's shape.

The gazettes are scans, so their text is typed from the page images, not read by a program. Each
copy keeps the gazette's own misprints. This file only turns a copy into data: it never changes a word.

Usage: python3 tools/build_acts.py data/acts.json
"""
import json
import re
import sys
from pathlib import Path

ACTS = [{
    "id": "fccpa",
    "short": "FCCPA",
    "name": "Federal Competition and Consumer Protection Act, 2018",
    "shelf": "Consumer protection law",
    "file": "fccpa-2018.txt",
    "source": {
        "edition": "Act No. 1 of 2018, in the Federal Republic of Nigeria Official Gazette No. 18, Vol. 106, 1 February 2019",
        "publisher": "Federal Competition and Consumer Protection Commission",
        "url": "https://fccpc.gov.ng/wp-content/uploads/2022/07/FCCPA-2018.pdf",
    },
    "holds": "The parts that protect consumers: sections 1 and 2, Parts XV to XVII (sections 114 to 155) and the definitions they use from section 167. The parts on competition, mergers and running the Commission are not here.",
    "sections": 45,
    "open": "XV",
    "topic": "goods",
}, {
    "id": "police",
    "short": "Police Act",
    "name": "Nigeria Police Act, 2020",
    "shelf": "Police Act",
    "file": "police-act-2020.txt",
    "source": {
        "edition": "The copy of the Act certified by the Clerk to the National Assembly, 2020",
        "publisher": "Policy and Legal Advocacy Centre (PLAC)",
        "url": "https://placng.org/i/wp-content/uploads/2020/09/Police-Act-2020.pdf",
    },
    "holds": "The parts on what the police must do and may do: sections 1 to 5, 31 to 90, 96 to 104, 131 to 137, 141 and 142. They cover arrest, search, statements, bail, warrants, found property, offences and complaints about officers. The parts on running the Police Force are not here.",
    "sections": 83,
    "open": "VII",
    "topic": "police",
}, {
    "id": "torture",
    "short": "Anti-Torture Act",
    "name": "Anti-Torture Act, 2017",
    "shelf": "Anti-Torture Act",
    "file": "anti-torture-act-2017.txt",
    "source": {
        "edition": "The copy of the Act certified by the Clerk to the National Assembly, November 2017",
        "publisher": "Policy and Legal Advocacy Centre (PLAC)",
        "url": "https://placng.org/i/wp-content/uploads/2019/12/Anti-Torture-Act-2017.pdf",
    },
    "holds": "The whole Act, 14 sections. The scan cuts off the section numbers, so they follow the order of the sections, which matches the published Act. Some writers use the Bill's numbers, which are one lower from section 5 on.",
    "sections": 14,
    "open": "",
    "topic": "torture",
}, {
    "id": "labour",
    "short": "Labour Act",
    "name": "Labour Act",
    "shelf": "Labour Act",
    "file": "labour-act.txt",
    "source": {
        "edition": "Cap. L1, Laws of the Federation of Nigeria, 2004",
        "publisher": "Policy and Legal Advocacy Centre (PLAC)",
        "url": "https://lawsofnigeria.placng.org/laws/L1.pdf",
    },
    "holds": "The parts on pay, contracts, notice, hours, leave, redundancy, apprentices, women, young people, domestic workers, forced labour and complaints: sections 1 to 22, 49 to 65, 71 to 74, 80 to 89, 91 and 92. The parts on recruiting, registration, records and labour officers are not here.",
    "scope": {
        "text": "Most of this Act protects only a \"worker\": someone employed to do manual or clerical work. It leaves out people whose work is administrative, executive, technical or professional, members of the employer's family, and some others. Their rights are mostly in their contract.",
        "section": "91",
        "term": "worker",
    },
    "sections": 55,
    "open": "I",
    "topic": "work",
}]


def read(path):
    """Read one typed copy.

    :param path: The file. "@part number | title" and "@section number | title | PDF page" start a
        part, if the Act has parts, and a section; every other line is one subsection, or one definition.
    :return: The sections.
    """
    sections, part = [], {"number": "", "title": ""}
    for line in path.read_text(encoding="utf-8").splitlines():
        fields = [f.strip() for f in line.split("|")]
        if line.startswith("@part "):
            part = {"number": fields[0].split()[1], "title": fields[1]}
        elif line.startswith("@section "):
            sections.append({"number": fields[0].split()[1], "title": fields[1], "part": part, "pdf_page": int(fields[2]),
                             "extract": "extract" in fields[3:], "subsections": []})
        elif line:
            label = re.match(r"\((\d+[A-Z]?)\) ", line)
            sections[-1]["subsections"].append({"label": f"({label[1]})" if label else "", "text": line[label.end():] if label else line})
    return sections


def check(act, sections):
    """Stop when a copy has a gap: a missing section, subsection or lettered paragraph.

    :param act: The Act's entry in ACTS.
    :param sections: Its sections.
    """
    if len(sections) != act["sections"]:
        raise SystemExit(f"{act['short']}: {len(sections)} sections, not {act['sections']}")
    for s in sections:
        labels = [p["label"] for p in s["subsections"] if p["label"]]
        if labels != [f"({n})" for n in range(1, len(labels) + 1)] or not s["subsections"]:
            raise SystemExit(f"{act['short']} section {s['number']}: subsections {labels}")
        for p in s["subsections"]:
            letters = [m for m in re.findall(r"(?:[—:] |[;,.] (?:and |or )?)\(([a-z])\) ", p["text"])]
            want = "a"
            for letter in letters:
                want = chr(ord(want) + 1) if letter == want else want
            if letters and want == "b":
                raise SystemExit(f"{act['short']} section {s['number']}{p['label']}: only one lettered paragraph")
            if re.search(r"\s[;:,.]|\s\s", p["text"]) or not re.search(r"([.;:—]|; and)$", p["text"]):
                raise SystemExit(f"{act['short']} section {s['number']}{p['label']}: spacing or ending")


def main(target):
    """Write the data file.

    :param target: The JSON file to write.
    """
    out = []
    for act in ACTS:
        sections = read(Path(__file__).with_name("sources") / act["file"])
        check(act, sections)
        out.append({**{k: act[k] for k in ("id", "short", "name", "shelf", "source", "holds", "scope", "open", "topic") if k in act}, "sections": sections})
        print(f"OK: {act['short']}, {len(sections)} sections")
    Path(target).write_text(json.dumps({"acts": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
