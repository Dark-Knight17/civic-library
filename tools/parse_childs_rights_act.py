"""Write the typed copy of the federal Child's Rights Act from PLAC's PDF, for tools/build_acts.py.

The PDF has a text layer, so the words are copied, not typed. The titles are found by their bold type, and
the parts by their headings. The run stops if any letter of sections 1 to 278 is missing, added or moved.
PLAC types a dash as a short hyphen and quotation marks as straight ones; these become a dash and curly ones.

Usage: python3 parse_childs_rights_act.py <act.pdf> <sections.txt>
"""
import re
import sys

import pymupdf

FIRST_PAGE, LAST_SECTION = 16, 278
# Where a subsection's first line starts, in points from the left.
INDENT = range(100, 113)
# Notes in the margin, and the rule under the last section. They are not part of the provisions.
MARGIN = re.compile(r"\s*\[\s*(?:\w+ Schedule\s*\.?|L\.F\.N[^\]]*)\s*\]|\s*_{4,}")
# Slips of PLAC's punctuation that would make a list hard to read. No word changes.
SLIPS = {
    "30": [("labour;. (c)", "labour; (c)")], "209": [("or— (b)", "or (b)")], "217": [("against the; child", "against the child")],
    "223": [("or. (i)", "or (i)")],
}
# The parts' names. PLAC prints some of them run together with the first heading below them.
PARTS = {
    "I": "Best interest of a child to be of paramount consideration in all actions", "II": "Rights and responsibilities of a child",
    "III": "Protection of the rights of a child", "IV": "Protection of children", "V": "Children in need of care and protection",
    "VI": "Care and supervision", "VII": "Scientific tests to determine paternity or maternity, etc.", "VIII": "Possession and custody of children",
    "IX": "Guardianship", "X": "Wardship", "XI": "Fostering", "XII": "Adoption", "XIII": "The Family Court",
    "XIV": "Child minding and day care of young children", "XV": "State Government support for children and families", "XVI": "Community homes",
    "XVII": "Voluntary homes and voluntary organisations", "XVIII": "Registered children’s homes",
    "XIX": "Supervisory functions and responsibilities of the Minister", "XX": "Child justice administration", "XXI": "Supervision",
    "XXII": "Approved institutions and post-release supervision", "XXIII": "The National, State and Local Government Child Rights Implementation Committees",
    "XXIV": "Miscellaneous",
}


def lines(path):
    """Read the lines of the sections, up to the Schedules.

    :param path: The PDF.
    :return: (page, x of the first word, its font, text) for each line.
    """
    out = []
    for number, page in enumerate(pymupdf.open(path), 1):
        if number < FIRST_PAGE:
            continue
        rows = []
        for block in page.get_text("dict", sort=True)["blocks"]:
            for line in block.get("lines", []):
                if any(s["text"].strip() for s in line["spans"]) and line["spans"][0]["size"] > 9:
                    rows.append((line["bbox"][3], line["bbox"][0], line["spans"]))
        merged = []
        for y, x, spans in sorted(rows, key=lambda r: r[0]):
            if merged and y - merged[-1][0] <= 4:
                merged[-1][1].append((x, spans))
            else:
                merged.append([y, [(x, spans)]])
        for _, parts in merged:
            parts.sort(key=lambda p: p[0])
            text = re.sub(r"\s+", " ", " ".join("".join(s["text"] for s in spans) for _, spans in parts)).strip()
            if text == "SCHEDULES":
                return out
            font = next(s["font"] for _, spans in parts for s in spans if s["text"].strip())
            out.append((number, parts[0][0], font, text))
    return out


def sections(rows):
    """Group the lines into parts, sections and subsections.

    :param rows: From lines().
    :return: A list of {number, title, page, part, paragraphs}, and the headings that are in no section.
    """
    out, headings, part, titling = [], [], None, ""
    for page, x, font, text in rows:
        start = re.match(r"(\d{1,3})\s?\.\s*(.*)", text)
        if re.fullmatch(r"PART [IVX]+", text):
            part = [text.split()[1], ""]
            headings.append(text)
            titling = "part"
        elif start and int(start[1]) == len(out) + 1 and "Bold" in font:
            out.append({"number": start[1], "title": start[2], "page": page, "part": part, "paragraphs": []})
            titling = "section"
        elif titling == "part" and "Italic" in font:
            part[1] = f"{part[1]} {text}".strip()
            headings.append(text)
        elif "Italic" in font and x > 112 and not re.match(r"\(", text):
            # A heading over a few sections, which this library does not show.
            headings.append(text)
        elif titling == "section" and "Bold" in font:
            out[-1]["title"] += " " + text
        elif out:
            titling = ""
            add(out[-1]["paragraphs"], text, x, out[-1]["number"])
    return out, headings


def add(paragraphs, text, x, section):
    """Add a line to a section: a new subsection or definition, or more of the last one.

    :param paragraphs: The section's paragraphs so far.
    :param text: The line.
    :param x: Where it starts.
    :param section: The section's number.
    """
    # A few start at the margin, after a sentence or a note that has ended.
    at_margin = paragraphs and re.match(r"\(\d+\) [A-Z]", text) and re.search(r"[.\]\"]$|Government$", paragraphs[-1]) and x < 100
    if not paragraphs or at_margin or int(x) in INDENT and re.match(r'\(\d+\)|"' if section == "277" else r"\(\d+\)", text):
        paragraphs.append(text)
    else:
        paragraphs[-1] += " " + text


def tidy(text):
    """PLAC's typing of dashes and quotation marks, in the library's own.

    :param text: The text.
    :return: The same words.
    """
    text = re.sub(r"\s*[‐-]\s*(?=\(|\"|$)", "— ", MARGIN.sub("", text)).strip()
    text = text.replace("‐", "-").replace("'", "’")
    text = re.sub(r'"\s*([^"]*?)\s*"', r"“\1”", text)
    text = re.sub(r"\s+([;:,.])", r"\1", text)
    text = re.sub(r'^"', "“", text)
    return re.sub(r"^\((\d+)\)\s*", r"(\1) ", text)


def main(pdf, target):
    """Parse, check and write.

    :param pdf: The Act's PDF.
    :param target: The text file to write.
    """
    rows = lines(pdf)
    found, headings = sections(rows)
    if len(found) != LAST_SECTION:
        raise SystemExit(f"{len(found)} sections, not {LAST_SECTION}")
    letters = lambda t: re.sub(r"\s", "", t)
    begin = next(i for i, r in enumerate(rows) if r[3].startswith("PART I"))
    skip = list(headings)
    printed = ""
    for r in rows[begin:]:
        if skip and r[3] == skip[0]:
            skip.pop(0)
        else:
            printed += letters(r[3])
    kept = "".join(letters(f"{s['number']}.{s['title']}{''.join(s['paragraphs'])}") for s in found)
    if skip or re.sub(r"(?<=\d) ?\.", ".", printed) != re.sub(r"(?<=\d) ?\.", ".", kept):
        at = next((i for i, (a, b) in enumerate(zip(printed, kept)) if a != b), min(len(printed), len(kept)))
        raise SystemExit(f"the letters differ at {printed[max(0, at - 60):at + 40]} / {kept[max(0, at - 60):at + 40]} {skip[:2]}")
    text, part = "", None
    for s in found:
        if s["part"] is not part:
            part = s["part"]
            text += f"@part {part[0]} | {PARTS[part[0]]}\n"
        body = "".join(f"{tidy(p)}\n" for p in s["paragraphs"])
        for wrong, right in SLIPS.get(s["number"], []):
            if body.count(wrong) != 1:
                raise SystemExit(f"section {s['number']}: no slip {wrong!r}")
            body = body.replace(wrong, right)
        title = re.sub(r"(?<!etc)\.$", "", tidy(s["title"]))
        text += f"@section {s['number']} | {title} | {s['page']}\n{body}"
    open(target, "w", encoding="utf-8").write(text)
    print(f"OK: {len(found)} sections, {len(printed)} letters, all kept")


if __name__ == "__main__":
    main(*sys.argv[1:])
