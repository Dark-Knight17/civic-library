"""Write the typed copies of the Lagos Child's Rights Law and its Schedules from the PDF, for tools/build_acts.py.

The PDF has a text layer, so the words are copied, not typed. The titles are found by their bold type.
The run stops if any word of sections 1 to 263 is missing from the result, added to it or moved, or if any
letter of the Schedules is missing or added. There, rows of dots become one gap, and a register is read by its columns.

Usage: python3 parse_lagos_child.py <law.pdf> <sections.txt> <schedules.txt>
"""
import re
import sys

import pymupdf

FIRST_PAGE, LAST_SECTION = 7, 263
# The pages of the Schedules that are forms, where each line of print stays a line, and the two registers.
FORMS, REGISTERS = {208, 215, 223, *range(267, 278)}, {208, 223}
DOTS = re.compile(r"\s*(?:\.\s?){4,}")
GAP = " ………… "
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
    :return: (page, x of the first word, whether it starts in bold, text) for each line of the sections, and
        the same for the Schedules.
    """
    out, schedules = [], []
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
        if number in REGISTERS:
            top, columns = register(page)
            merged = [*[m for m in merged if m[0] < top], *columns]
        for _, parts in merged:
            parts.sort(key=lambda p: p[0])
            text = re.sub(r"\s+", " ", " ".join("".join(s["text"] for s in spans) for _, spans in parts)).strip()
            text = MARGIN.sub("", text)
            if RUNNING.sub("", text).strip() == "":
                continue
            if text == "SCHEDULES":
                schedules = [None]
                continue
            (schedules if schedules else out).append((number, parts[0][0], next(s["font"] for _, spans in parts for s in spans if s["text"].strip()) == BOLD, text))
    return out, schedules[1:]


def register(page):
    """Read the columns of a register, each as one line.

    :param page: The page.
    :return: How far down it starts, and its columns as lines() makes lines.
    """
    words = [w for w in page.get_text("words", sort=True) if w[3] < 660]
    # The row of column numbers, 1 to 8. Each column's words start under its number.
    head = next(w for w in words if w[4] == "8" and w[0] > 380)
    numbers = [w for w in words if abs(w[1] - head[1]) < 2]
    if [w[4] for w in numbers] != list("12345678"):
        raise SystemExit("the register's columns are not 1 to 8")
    columns = [[w[4]] for w in numbers]
    for w in words:
        if w[1] > head[1] + 2:
            columns[max(i for i, n in enumerate(numbers) if n[0] <= w[0] + 2)].append(w[4])
    return head[1], [[0, [(65, [{"text": " ".join(c), "font": ""}])]] for c in columns]


def schedules(rows):
    """Group the lines of the Schedules.

    :param rows: From lines().
    :return: A list of {number, page, entries}. An entry is a paragraph, or a heading after "# ". The lines of
        a form are one entry, with "\\n" between them.
    """
    out, was = [], ""
    for page, x, bold, text in rows:
        if re.fullmatch(r"FIRST SCHEDULE|SCHEDULE \d+", text):
            out.append({"number": str(len(out) + 1), "page": page, "entries": []})
            was = ""
            continue
        entries = out[-1]["entries"]
        bold = bold or bool(re.match(r"1\. FORM FOR", text))
        if bold and not (page > 268 and re.match(r"IN THE FAMILY|DISTRICT|CASE NO|Between|Complainant|and$|Defendant", text)):
            if was == "heading" and not re.match(r"\d+\.|\(?[A-Z]+S? \d|SECTIONS?|\(GENERAL|Please", text):
                entries[-1] += " " + text
            else:
                entries.append("# " + text)
            was = "heading"
            continue
        ended = was == "heading" or not entries or re.search(r"[.;:,—]$", entries[-1])
        if page in FORMS and out[-1]["number"] in ("4", "7", "11"):
            text = DOTS.sub(GAP, text).strip()
            if was == "form":
                entries[-1] += "\\n" + text
            else:
                entries.append(text)
            was = "form"
        elif was != "text" or ended and x < INDENT and (re.match(r"\(\d+\) |\d+\. |‘‘", text) or x > 80):
            entries.append(text)
            was = "text"
        else:
            entries[-1] += ("" if re.search(r"\w-$", entries[-1]) else " ") + text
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


def main(pdf, target, schedule_target):
    """Parse, check and write.

    :param pdf: The law's PDF.
    :param target: The text file to write the sections to.
    :param schedule_target: The text file to write the Schedules to.
    """
    rows, last = lines(pdf)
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
    extra = schedules(last)
    letters = lambda t: sorted(re.sub(r"[\s.…]", "", t.replace("\\n", "")))
    before = letters("".join(r[3] for r in last if not re.fullmatch(r"FIRST SCHEDULE|SCHEDULE \d+", r[3])))
    if len(extra) != 11 or before != letters("".join(e.removeprefix("# ") for s in extra for e in s["entries"])):
        raise SystemExit(f"{len(extra)} Schedules, or their letters differ")
    tidy = lambda t: re.sub(r"N ?= ?(?=\d)", "₦", t)
    open(schedule_target, "w", encoding="utf-8").write("".join(f"@schedule {s['number']} | {s['page']}\n" + "".join(f"{tidy(e)}\n" for e in s["entries"]) for s in extra))
    print(f"OK: {len(extra)} Schedules, {len(before)} letters, all kept")
    text = "".join(f"@section {s['number']} | {tidy(s['title'])} | {s['page']}\n" + "".join(f"{tidy(p)}\n" for p in s["paragraphs"]) for s in found)
    open(target, "w", encoding="utf-8").write(text)
    print(f"OK: {len(found)} sections, {count} words, all kept")


if __name__ == "__main__":
    main(*sys.argv[1:])
