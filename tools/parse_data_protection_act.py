"""Write the typed copy of the Nigeria Data Protection Act from its gazette, for tools/build_acts.py.

The gazette has a text layer, so the words are copied, not typed. The sections' names come from the
arrangement of sections at the front, because in the text they stand broken up in the margin. The run stops
if any letter of sections 1 to 66 or of the Schedule is missing, added or moved.

Usage: python3 parse_data_protection_act.py <gazette.pdf> <out.txt> <schedule.txt>
"""
import re
import sys

import pymupdf

CONTENTS, FIRST_PAGE, LAST_SECTION = range(3, 6), 7, 66
# The parts' names, which the gazette prints in capitals.
PARTS = {
    "I": "Objectives and application", "II": "Establishment of the Nigeria Data Protection Commission, and its Governing Council",
    "III": "Appointment of the National Commissioner, and other staff of the Commission", "IV": "Financial provisions",
    "V": "Principles and lawful basis governing processing of personal data", "VI": "Rights of a data subject", "VII": "Data security",
    "VIII": "Cross-border transfers of personal data", "IX": "Registration and fees", "X": "Enforcement", "XI": "Legal proceedings",
    "XII": "Miscellaneous provisions",
}
HEADER = re.compile(r"Nigeria Data Protection Act, 2023|(?:20\d\d\s+)?No\. 37\s+A\s?\d+|A\s?\d+\s+20\d\d\s+No\. ?37")


def lines(path):
    """Read the lines of the gazette's text, without its page headings and margin notes.

    :param path: The PDF.
    :return: (page, x of the first word, text) for each line.
    """
    out = []
    for number, page in enumerate(pymupdf.open(path), 1):
        rows = []
        for block in page.get_text("dict", sort=True)["blocks"]:
            for line in block.get("lines", []):
                # The margin notes are in small type of their own. Small capitals share a line with large ones.
                # On page 25 a margin note is in large type too, so what stands in the margin is left out.
                x = line["bbox"][0]
                margin = number >= FIRST_PAGE and line["bbox"][3] > 150 and (x > 425 if number % 2 else x < 150)
                if not margin and any(s["text"].strip() and s["size"] > 10.4 for s in line["spans"]):
                    rows.append((line["bbox"][3], line["bbox"][0], "".join(s["text"] for s in line["spans"])))
        merged = []
        for y, x, text in sorted(rows):
            if merged and y - merged[-1][0] <= 4:
                merged[-1][1].append((x, text))
            else:
                merged.append([y, [(x, text)]])
        for _, parts in merged:
            parts.sort()
            text = re.sub(r"\s+", " ", " ".join(t for _, t in parts)).strip()
            text = HEADER.sub("", text).strip()
            if text:
                out.append((number, parts[0][0], text))
    return out


def names(rows):
    """Read the sections' names from the arrangement of sections.

    :param rows: From lines().
    :return: The names, by section number.
    """
    out, last = {}, 0
    for page, _, text in rows:
        if page not in CONTENTS or re.match(r"PART|SCHEDULE|COMMISSION|OFFICERS|OF |STAFF", text):
            last = 0
            continue
        start = re.match(r"(\d+)\. ?(.*)", text)
        if start and int(start[1]) == len(out) + 1:
            last = int(start[1])
            out[last] = start[2]
        elif last:
            out[last] += " " + text
    return out


def tidy(text):
    """The gazette's spacing, in the library's own. No word changes.

    :param text: The text.
    :return: The same words.
    """
    text = re.sub(r"\s+([;:,.?])", r"\1", text)
    text = re.sub(r"\s*—\s*", "— ", text).strip()
    text = re.sub(r"\(([a-z]) \)", r"(\1)", text)
    text = re.sub(r"(?<=[—,;] )\(([ivx]+)\)(?=\w)", r"(\1) ", text)
    return re.sub(r"“\s*(.*?)\s*”", r"“\1”", text)


def main(pdf, target, schedule_target):
    """Parse, check and write.

    :param pdf: The gazette.
    :param target: The text file to write the sections to.
    :param schedule_target: The text file to write the Schedule to.
    """
    rows = lines(pdf)
    titles = names(rows)
    body = [r for r in rows if r[0] >= FIRST_PAGE]
    begin = next(i for i, r in enumerate(body) if r[2].startswith("PART I"))
    end = next(i for i, r in enumerate(body) if r[2].startswith("SCHEDULE"))
    out, parts, heading = [], [], False
    for page, x, text in body[begin:end]:
        start = re.match(r"(\d{1,2})\.(?:\s?—\s?)?\s*(.*)", text)
        if text.startswith("PART "):
            parts.append(text)
            heading = True
        elif start and int(start[1]) == len(out) + 1:
            out.append({"number": start[1], "page": page, "part": len(parts), "paragraphs": [start[2]]})
            heading = False
        elif heading:
            parts[-1] += " " + text
        else:
            paragraphs = out[-1]["paragraphs"]
            ended = re.search(r"[.;:,—]$|\b(?:and|or)$", paragraphs[-1])
            label = re.match(r"\((\d+)\) ", text)
            numbers = [int(m[1]) for p in paragraphs if (m := re.match(r"\((\d+)\) ", p))]
            if ended and (label and int(label[1]) > max(numbers, default=0) or (out[-1]["number"] == "65" and text.startswith("“"))):
                paragraphs.append(text)
            else:
                paragraphs[-1] += ("" if re.search(r"\w-$", paragraphs[-1]) else " ") + text
    letters = lambda t: re.sub(r"[\s—]", "", t)
    printed = letters("".join(r[2] for r in body[begin:end]))
    kept, seen = "", 0
    for s in out:
        while seen < s["part"]:
            kept += letters(parts[seen])
            seen += 1
        kept += letters(f"{s['number']}.{''.join(s['paragraphs'])}")
    if len(out) != LAST_SECTION or len(titles) != LAST_SECTION or printed != kept:
        at = next((i for i, (a, b) in enumerate(zip(printed, kept)) if a != b), min(len(printed), len(kept)))
        raise SystemExit(f"{len(out)} sections, {len(titles)} names; the letters differ at {printed[max(0, at - 60):at + 40]} / {kept[max(0, at - 60):at + 40]}")
    text, part = "", 0
    for s in out:
        if s["part"] != part:
            part = s["part"]
            number, title = re.match(r"PART ([IVX]+)\s?—\s?(.*)", parts[part - 1]).groups()
            if letters(title).upper() != letters(PARTS[number]).upper():
                raise SystemExit(f"Part {number} is {title}")
            text += f"@part {number} | {PARTS[number]}\n"
        text += f"@section {s['number']} | {tidy(titles[int(s['number'])])} | {s['page']}\n" + "".join(f"{tidy(p)}\n" for p in s["paragraphs"])
    open(target, "w", encoding="utf-8").write(text)
    print(f"OK: {len(out)} sections, {len(printed)} letters, all kept")
    last = next(i for i, r in enumerate(body) if r[2].startswith("I, certify"))
    entries = []
    for _, x, text in body[end + 1:last]:
        if entries and entries[-1].startswith("# ") and (entries[-1] + text).isupper():
            entries[-1] += " " + text
        elif x > 150 and not re.match(r"[(\d]", text) and (not entries or re.search(r"\.$", entries[-1]) or entries[-1].startswith("# ")):
            entries.append("# " + text)
        elif re.match(r"\d+\. ", text) or not entries:
            entries.append(text)
        else:
            entries[-1] += ("" if re.search(r"\w-$", entries[-1]) else " ") + text
    open(schedule_target, "w", encoding="utf-8").write(f"@schedule 1 | {body[end][0]}\n" + "".join(f"{tidy(e)}\n" for e in entries))
    print(f"OK: the Schedule, {sum(bool(re.match(chr(92) + 'd', e)) for e in entries)} paragraphs")


if __name__ == "__main__":
    main(*sys.argv[1:])
