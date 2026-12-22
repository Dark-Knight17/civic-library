"""Check that no word of the Constitution was lost, added or moved when it was parsed.

Reads the same pdftotext output as parse_constitution.py, but puts the sections back together
from data/constitution.json and compares the two word by word, in order. Alteration notes sit in
the margin, so pdftotext can print them anywhere near their section: they are compared as a set.

Usage: python3 check_constitution.py <c.txt> <constitution.json>
Exits with 1 and lists the differences when the words do not match.
"""
import difflib
import json
import re
import sys
from collections import Counter

FOOTER = "The Constitution of the Federal Republic of Nigeria Updated with"
CHANGE_WORDS = re.compile(r"alter|insert|substitut|delet|amend|repeal", re.I)
NOTE_RE = re.compile(r"^\[[^\]]*\]", re.M)


def words(text):
    """The words and numbers of a text, ignoring case, spacing and punctuation."""
    return re.findall(r"[a-z0-9]+", text.lower())


def source_parts(path):
    """Read the running text of the sections, of the schedules, and the notes, from pdftotext output."""
    lines = [l.replace("\f", "").strip() for l in open(path, encoding="utf-8").read().split("\n")]
    start = [i for i, l in enumerate(lines) if l == "CHAPTER I"][1]
    end = next(i for i, l in enumerate(lines) if i > start and l == "SCHEDULES")
    about = next((i for i, l in enumerate(lines) if l == "About PLAC"), len(lines))
    notes = []

    def take(block):
        text = "\n".join(l for l in block if l and FOOTER not in l and not re.fullmatch(r"\d{1,3}", l))

        def pull(match):
            if not CHANGE_WORDS.search(match.group(0)):
                return match.group(0)
            notes.append(match.group(0))
            return " "
        return NOTE_RE.sub(pull, text)

    return take(lines[start:end]), take(lines[end + 1:about]), notes


def rebuild(data):
    """Put the sections back in reading order, with each heading where it first applies."""
    out, chapter, part, sub = [], None, None, None
    for s in data["sections"]:
        if s["chapter"] != chapter:
            chapter, part, sub = s["chapter"], None, None
            out.append(("chapter " + chapter["number"], f"CHAPTER {chapter['number']} {chapter['title']}"))
        if s["part"] != part:
            part, sub = s["part"], None
            if part:
                out.append(("part " + part["number"], f"PART {part['number']} {part['title']}"))
        if s.get("subheading") != sub:
            sub = s.get("subheading")
            if sub:
                out.append(("heading " + sub["letter"], f"{sub['letter']} {sub['title']}"))
        if s["subsections"]:
            text = " ".join(f"{p['label']} {p['text']}" for p in s["subsections"])
            if words(text) != words(s["text"]):
                sys.exit(f"Section {s['number']}: its subsections do not add up to its text.")
        out.append((f"section {s['number']}", f"{s['number']} {s['title']} {s['text']}"))
    return out


def compare(name, source, parsed, owners=None):
    """List where two word lists differ. Returns the number of differences."""
    matcher = difflib.SequenceMatcher(None, source, parsed, autojunk=False)
    count = 0
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag != "equal":
            count += 1
            where = owners[min(c, len(owners) - 1)] if owners else name
            print(f"{where}: PDF has {' '.join(source[a:b])!r}, data has {' '.join(parsed[c:d])!r}")
    return count


def main(txt_path, json_path):
    data = json.load(open(json_path, encoding="utf-8"))
    body, schedules, notes = source_parts(txt_path)
    parsed, owners = [], []
    for owner, text in rebuild(data):
        found = words(text)
        parsed += found
        owners += [owner] * len(found)
    source = words(body)
    bad = compare("sections", source, parsed, owners)
    sched_words = words(" ".join(f"{s['name']} {s['text']}" for s in data["schedules"]))
    sched_source = words(schedules)
    bad += compare("schedules", sched_source, sched_words)
    kept = Counter(" ".join(words(a["note"])) for s in data["sections"] + data["schedules"] for a in s["alterations"])
    for note, n in (Counter(" ".join(words(x)) for x in notes) - kept).items():
        bad += 1
        print(f"note missing from the data ({n}): {note!r}")
    if bad:
        sys.exit(f"FAIL: {bad} differences.")
    print(f"OK: {len(source)} words of sections, {len(sched_source)} words of schedules and {len(notes)} notes all match.")


if __name__ == "__main__":
    main(*sys.argv[1:3])
