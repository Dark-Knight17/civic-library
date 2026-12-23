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
}]


def read(path):
    """Read one typed copy.

    :param path: The file. "@part number | title" and "@section number | title | PDF page" start a
        part and a section; every other line is one subsection, or one definition.
    :return: The sections.
    """
    sections, part = [], None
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
            letters = [m for m in re.findall(r"(?:— |[;,] (?:and |or )?)\(([a-z])\) ", p["text"])]
            want = "a"
            for letter in letters:
                want = chr(ord(want) + 1) if letter == want else want
            if letters and want == "b":
                raise SystemExit(f"{act['short']} section {s['number']}{p['label']}: only one lettered paragraph")
            if re.search(r"\s[;:,.]|\s\s", p["text"]) or not re.search(r"[.;:—]$", p["text"]):
                raise SystemExit(f"{act['short']} section {s['number']}{p['label']}: spacing or ending")


def main(target):
    """Write the data file.

    :param target: The JSON file to write.
    """
    out = []
    for act in ACTS:
        sections = read(Path(__file__).with_name("sources") / act["file"])
        check(act, sections)
        out.append({**{k: act[k] for k in ("id", "short", "name", "shelf", "source", "holds")}, "sections": sections})
        print(f"OK: {act['short']}, {len(sections)} sections")
    Path(target).write_text(json.dumps({"acts": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
