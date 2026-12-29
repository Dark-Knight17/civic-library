"""Write the typed copy of the Lagos Child's Rights Law from its PDF, for tools/build_acts.py.

The PDF has a text layer, so the words are copied, not typed. The titles are found by their bold type.
The run stops if any word of sections 1 to 263 is missing from the result, added to it or moved.

Usage: python3 parse_lagos_child.py <law.pdf> <out.txt>
"""
import re
import sys

import pymupdf

FIRST_PAGE, LAST_SECTION = 7, 263
# The name the PDF gives its bold type.
BOLD = "AdvP7B6F"
RUNNING = re.compile(r"Ch\.\s?C7|Child’s Rights? Law|C7 – \d+|\[Volume 3\]")
# The notes in the margin that point to a Schedule. They are not part of the provisions.
MARGIN = re.compile(r"\s*\[SCHEDULE \d+\]\s*")
# Where a line that starts with a number in brackets starts a subsection, in points from the left.
INDENT = 95


def lines(path):
    """Read the lines of the sections, without page headings and numbers.

    :param path: The PDF.
    :return: (page, x of the first word, whether it starts in bold, text) for each line, up to the Schedules.
    """
    out = []
    for number, page in enumerate(pymupdf.open(path), 1):
        if number < FIRST_PAGE:
            continue
        rows = {}
        for block in page.get_text("dict", sort=True)["blocks"]:
            for line in block.get("lines", []):
                if any(s["text"].strip() for s in line["spans"]):
                    rows.setdefault(round(line["bbox"][3]), []).append((line["bbox"][0], line["spans"]))
        # Words on one line of print can sit a point or two apart.
        merged = []
        for y in sorted(rows):
            if merged and y - merged[-1][0] <= 3:
                merged[-1][1].extend(rows[y])
            else:
                merged.append([y, rows[y]])
        for _, parts in merged:
            parts.sort(key=lambda p: p[0])
            text = re.sub(r"\s+", " ", " ".join("".join(s["text"] for s in spans) for _, spans in parts)).strip()
            text = MARGIN.sub("", text)
            if RUNNING.sub("", text).strip() == "":
                continue
            if text == "SCHEDULES":
                return out
            out.append((number, parts[0][0], next(s["font"] for _, spans in parts for s in spans if s["text"].strip()) == BOLD, text))
    return out


def sections(rows):
    """Group the lines into sections and subsections.

    :param rows: From lines().
    :return: A list of {number, title, page, paragraphs}.
    """
    out, titling = [], False
    for page, x, bold, text in rows:
        start = re.match(r"(\d{1,3})\.\s+(.*)", text)
        if start and int(start[1]) == len(out) + 1 and bold:
            out.append({"number": start[1], "title": start[2], "page": page, "paragraphs": []})
            titling = True
        elif not out:
            continue
        elif titling and bold:
            out[-1]["title"] += " " + text
        else:
            titling = False
            add(out[-1]["paragraphs"], text, x, out[-1]["number"])
    return out


def add(paragraphs, text, x, section):
    """Add a line to a section: a new subsection or definition, or more of the last one.

    :param paragraphs: The section's paragraphs so far.
    :param text: The line.
    :param x: Where it starts.
    :param section: The section's number.
    """
    begins = re.match(r"\(\d+\) ", text) and x < INDENT and re.search(r"[.;:,—]$|\b(?:and|or)$", (paragraphs or [":"])[-1])
    if not paragraphs or begins or (section == "261" and text.startswith("‘‘")):
        paragraphs.append(text)
    else:
        # A word broken at its own hyphen, such as "ill-treatment", joins up again.
        paragraphs[-1] += ("" if re.search(r"\w-$", paragraphs[-1]) else " ") + text


def main(pdf, target):
    """Parse, check and write.

    :param pdf: The law's PDF.
    :param target: The text file to write.
    """
    rows = lines(pdf)
    found = sections(rows)
    if len(found) != LAST_SECTION:
        raise SystemExit(f"{len(found)} sections, not {LAST_SECTION}")
    begin = next(i for i, r in enumerate(rows) if r[2] and re.match(r"1\.\s", r[3]))
    printed = " ".join(r[3] for r in rows[begin:]).split()
    count = len(printed)
    kept = " ".join(f"{s['number']}. {s['title']} {' '.join(s['paragraphs'])}" for s in found).split()
    # Compared by the letter, because a joined word is one word where the print has two lines.
    printed, kept = list("".join(printed)), list("".join(kept))
    if printed != kept:
        at = next(i for i, (a, b) in enumerate(zip(printed, kept)) if a != b)
        raise SystemExit(f"the words differ at {''.join(printed[at - 40:at + 20])} / {''.join(kept[at - 40:at + 20])}")
    tidy = lambda t: re.sub(r"N= ?(?=\d)", "₦", t)
    text = "".join(f"@section {s['number']} | {tidy(s['title'])} | {s['page']}\n" + "".join(f"{tidy(p)}\n" for p in s["paragraphs"]) for s in found)
    open(target, "w", encoding="utf-8").write(text)
    print(f"OK: {len(found)} sections, {count} words, all kept")


if __name__ == "__main__":
    main(*sys.argv[1:])
