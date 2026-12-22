"""Parse PLAC's consolidated 1999 Constitution (text from pdftotext) into structured JSON.

The two text files are pdftotext output, plain and with -layout. The provisions' wording comes
from the plain text. Section titles come from the headings above the sections in the PDF itself,
because the table of contents cuts, wraps and rewords some of them.

Usage: python3 parse_constitution.py <c.txt> <c_layout.txt> <constitution.pdf> <out.json>
"""
import json
import re
import sys

import pdfplumber

FOOTER = "The Constitution of the Federal Republic of Nigeria Updated with"
ROMAN = r"[IVXL]+"
CHANGE_WORDS = re.compile(r"alter|insert|substitut|delet|amend|repeal", re.I)
ACT_RE = re.compile(
    r"\(?\s*(First|Second|Third|Fourth|Fifth)\s+Alteration[^)]*\)?.*?(\d{4})", re.I | re.S)
NOTE_REF_RE = re.compile(r"Sections?\s+(\d+[A-Z]?)", re.I)
HEADING_FONTS = ("Avenir-Black", "Avenir-Heavy")
HEADING_MIN_SIZE = 10.5
# Lines of one wrapped heading are closer together than this, in points.
HEADING_LINE_GAP = 20
# Lettered sub-headings inside a Part, such as "A - The President of the Federation" or "CC- The
# National Industrial Court". They head the sections that follow, until the next one.
SUBHEADING_RE = re.compile(r"^([A-Z]{1,2})\s?[-–]\s?([A-Z].*)$")


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def join_lines(lines):
    out = ""
    for ln in lines:
        ln = ln.strip()
        if not ln:
            continue
        if not out:
            out = ln
        elif out.endswith("-") and not out.endswith(" -") and ln[:1].islower():
            out += ln
        else:
            out += " " + ln
    return norm(out)


def parse_toc(layout_lines):
    """Return ordered list of (number, title) from the Arrangement of Sections."""
    # The TOC runs from the first 'CHAPTER I' to the second one (start of the body).
    starts = [i for i, l in enumerate(layout_lines) if l.strip() == "CHAPTER I"]
    toc = layout_lines[starts[0]:starts[1]]
    entries = []
    num_re = re.compile(r"^\s*(\d+[A-Z]?)\.\s*(\S.*)$")
    for raw in toc:
        line = raw.replace("\f", "").rstrip()
        s = line.strip()
        if not s or FOOTER in s or re.fullmatch(r"\d+", s):
            continue
        if s.startswith("SCHEDULES") or s.endswith("SCHEDULE"):
            break
        m = num_re.match(line)
        if m:
            entries.append([m.group(1), norm(m.group(2))])
            continue
        if re.fullmatch(rf"(CHAPTER|PART)\s+{ROMAN}", s):
            entries.append(None)  # barrier: next line is a heading title, not a continuation
            continue
        if entries and isinstance(entries[-1], list):
            prev = entries[-1][1]
            if s[:1].islower() or prev.endswith((",", " or", " and", " of", " the", " to", " in", " for", "-")):
                entries[-1][1] = norm(prev + " " + s)
        elif entries and entries[-1] is None:
            entries[-1] = "used"  # consumed the heading title
    return [(n, t) for e in entries if isinstance(e, list) for n, t in [e]]


def alnum(text):
    """Letters and digits only, lower case, to compare text whatever its spacing."""
    return re.sub(r"[^a-z0-9]", "", text.lower())


def join_hyphens(title, toc_title):
    """Close up a word a heading breaks over two lines, such as "Indus- trial".

    The hyphen stays unless the contents page or a lower-case ending shows it is only a line break,
    so "Vice- President" becomes "Vice-President" and "estab- lishment" "establishment".
    """
    def close(m):
        whole = m.group(1) + m.group(2)
        hyphenated = m.group(1) + "-" + m.group(2)
        if hyphenated.lower() in toc_title.lower() or m.group(2)[0].isupper():
            return hyphenated
        return whole
    return re.sub(r"(\w+)- (\w+)", close, title)


def read_headings(pdf_path, first_page, last_page):
    """Read section titles from the headings in the body of the PDF.

    Headings use HEADING_FONTS at about 11 points. Margin notes use the same font at 9 points, so
    size tells them apart. A line that also has ordinary body text is a provision with a bold
    word in it, not a heading. Returns {section number: title}, with wrapped headings joined.
    """
    found, cur, last = {}, None, None
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages[first_page - 1:last_page]:
            body = page.filter(lambda o: o["object_type"] != "char" or o["size"] >= HEADING_MIN_SIZE)
            for line in body.extract_text_lines(return_chars=True):
                fonts = [c["fontname"] for c in line["chars"] if c["text"].strip()]
                if not all(f.endswith(HEADING_FONTS) for f in fonts):
                    cur = None
                    continue
                text = norm(line["text"])
                m = re.match(r"^(\d+[A-Z]?)\.\s*(.*)$", text)
                if m:
                    cur = m.group(1) if m.group(1) not in found else None
                    if cur:
                        found[cur] = m.group(2)
                elif cur and last and last[0] == page.page_number and 0 < line["top"] - last[1] < HEADING_LINE_GAP \
                        and not SUBHEADING_RE.match(text) and not re.match(r"^(CHAPTER|PART)\b", text):
                    found[cur] = norm(found[cur] + " " + text)
                else:
                    cur = None
                last = (page.page_number, line["top"])
    return found


def section_key(num):
    m = re.match(r"(\d+)([A-Z]?)", num)
    return int(m.group(1)), m.group(2)


def main(txt_path, layout_path, pdf_path, out_path):
    raw = open(txt_path, encoding="utf-8").read()
    layout = open(layout_path, encoding="utf-8").read().split("\n")
    toc = parse_toc(layout)

    # Track PDF page numbers through form feeds.
    lines = []
    page = 1
    for ln in raw.split("\n"):
        page += ln.count("\f")
        lines.append((page, ln.replace("\f", "")))

    body_starts = [i for i, (_, l) in enumerate(lines) if l.strip() == "CHAPTER I"]
    start = body_starts[1]
    end = next(i for i, (_, l) in enumerate(lines) if i > start and l.strip() == "SCHEDULES")
    about = next((i for i, (_, l) in enumerate(lines) if l.strip() == "About PLAC"), len(lines))

    def clean(seq):
        out = []
        for pg, l in seq:
            s = l.strip()
            if not s or FOOTER in s or re.fullmatch(r"\d{1,3}", s):
                continue
            out.append((pg, s))
        return out

    def pull_notes(seq):
        """Separate bracketed margin notes from the running text."""
        text, notes, buf = [], [], None
        for pg, s in seq:
            if buf is None and s.startswith("[") and "]" not in s:
                buf = [s]
                continue
            if buf is not None:
                buf.append(s)
                if "]" in s:
                    note = join_lines(buf)
                    if CHANGE_WORDS.search(note):
                        notes.append((len(text), note))
                    else:
                        # A cross-reference, such as "[Sections 26(1)(c), ... and 290]", is text.
                        text.extend((pg, b) for b in buf)
                    buf = None
                continue
            if s.startswith("[") and s.endswith("]") and CHANGE_WORDS.search(s):
                notes.append((len(text), s))
                continue
            text.append((pg, s))
        return text, notes

    body, notes = pull_notes(clean(lines[start:end]))
    headings = read_headings(pdf_path, lines[start][0], lines[end][0])
    from_contents, unmatched = [], []

    sections, chapter, part = [], None, None
    toc_iter = iter(toc)
    expected = next(toc_iter, None)
    cur = None
    i = 0
    note_by_line = {}
    for pos, note in notes:
        note_by_line.setdefault(pos, []).append(note)
    pending_heading = None
    subheading, in_heading = None, False

    def finish(sec):
        if sec is None:
            return
        lines_ = sec.pop("_lines")
        groups, labels, last = [[]], [""], (0, "")
        for ln in lines_:
            m = re.match(r"^\((\d+)([A-Z]*)\)\s+(.*)$", ln)
            if m:
                key = (int(m.group(1)), m.group(2))
                nxt = key[0] == last[0] + 1 and not key[1] or key[0] == last[0] and key[1] > last[1]
                if nxt or (last == (0, "") and key == (1, "")):
                    groups.append([m.group(3)])
                    labels.append(f"({m.group(1)}{m.group(2)})")
                    last = key
                    continue
            groups[-1].append(ln)
        tidy = lambda t: re.sub(r"(?<=[A-Za-z])\((?=[a-z]{1,4}\) )", " (", t)
        subs = [{"label": l, "text": tidy(join_lines(g))} for l, g in zip(labels, groups) if join_lines(g)]
        sec["subsections"] = subs if len(subs) > 1 or (subs and subs[0]["label"]) else []
        sec["text"] = tidy(join_lines(lines_))
        sections.append(sec)

    while i < len(body):
        pg, s = body[i]
        for note in note_by_line.get(i, []):
            target = cur
            m = NOTE_REF_RE.search(note)
            if m:
                ref = m.group(1)
                target = next((x for x in reversed(sections) if x["number"] == ref), None) or \
                    (cur if cur and cur["number"] == ref else cur)
            if target is not None:
                target["alterations"].append(note)
        if re.fullmatch(rf"CHAPTER\s+{ROMAN}", s):
            # The title runs until the first Part, sub-heading or section; Chapter VIII's wraps.
            i += 1
            title_lines = []
            while not re.fullmatch(rf"PART\s+{ROMAN}", body[i][1]) and not SUBHEADING_RE.match(body[i][1]) \
                    and not body[i][1].startswith(expected[0] + "."):
                title_lines.append(body[i][1])
                i += 1
            chapter = {"number": s.split()[1], "title": join_lines(title_lines)}
            part = None
            subheading, in_heading = None, False
            continue
        if re.fullmatch(rf"PART\s+{ROMAN}", s):
            title = body[i + 1][1] if i + 1 < len(body) else ""
            part = {"number": s.split()[1], "title": title}
            subheading, in_heading = None, False
            i += 2
            continue
        if expected and re.match(rf"^{re.escape(expected[0])}\.\s*", s):
            finish(cur)
            in_heading = False
            num, toc_title = expected
            title = headings.get(num)
            if title:
                title = join_hyphens(title, toc_title)
            else:
                title = toc_title
                from_contents.append(num)
            # Read on until the whole heading is used up; what follows it is the provision.
            want = alnum(title)
            got = re.sub(rf"^{re.escape(num)}\.\s*", "", s)
            j = i
            while len(alnum(got)) < len(want) and j + 1 < len(body) and \
                    want.startswith(alnum(got + " " + body[j + 1][1])[:len(want)]):
                j += 1
                got = got + " " + body[j][1]
            if alnum(got) == want:
                leftover = ""
            else:
                # Never drop words silently: keep the line and report the section.
                leftover = norm(got)
                unmatched.append((num, title, leftover))
            cur = {
                "id": f"s{num}",
                "number": num,
                "title": title,
                "chapter": chapter,
                "part": part,
                "subheading": dict(subheading) if subheading else None,
                "pdf_page": pg,
                "_lines": [leftover] if leftover else [],
                "alterations": [],
            }
            expected = next(toc_iter, None)
            i = j + 1
            continue
        heading = SUBHEADING_RE.match(s)
        if heading:
            subheading, in_heading = {"letter": heading.group(1), "title": norm(heading.group(2))}, True
            i += 1
            continue
        if in_heading:
            # A heading that wraps onto the next line, before its first section.
            subheading["title"] = norm(subheading["title"] + " " + s)
            i += 1
            continue
        if cur is not None:
            cur["_lines"].append(s)
        i += 1
    finish(cur)

    # Schedules: keep each schedule (and its parts) as a readable block.
    sched_lines, sched_notes = pull_notes(clean(lines[end + 1:about]))
    schedules, cur_s = [], None
    for idx, (pg, s) in enumerate(sched_lines):
        if re.fullmatch(r"(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH) SCHEDULE", s):
            if cur_s:
                schedules.append(cur_s)
            cur_s = {"id": "sch-" + s.split()[0].lower(), "name": s.title(), "pdf_page": pg,
                     "_lines": [], "alterations": []}
            continue
        if cur_s:
            cur_s["_lines"].append(s)
    if cur_s:
        schedules.append(cur_s)
    for pos, note in sched_notes:
        # attach to the schedule that contains that position
        acc = 0
        for sch in schedules:
            pass
    for sch in schedules:
        sch["text"] = "\n".join(sch.pop("_lines"))
    for pos, note in sched_notes:
        line_pg = sched_lines[min(pos, len(sched_lines) - 1)][0]
        owner = [s for s in schedules if s["pdf_page"] <= line_pg]
        if owner:
            owner[-1]["alterations"].append(note)

    # Summaries for alterations
    for sec in sections + schedules:
        acts = []
        for n in sec["alterations"]:
            m = ACT_RE.search(n)
            acts.append({"note": n.strip("[] "),
                         "alteration": (m.group(1).title() + " Alteration") if m else None,
                         "year": int(m.group(2)) if m else None})
        sec["alterations"] = acts

    missing = [n for n, _ in toc if n not in {s["number"] for s in sections}]
    out = {
        "source": {
            "title": "Constitution of the Federal Republic of Nigeria, 1999",
            "edition": "PLAC consolidated edition, updated with the 1st, 2nd, 3rd Alterations (2010), "
                       "4th Alteration (2017) and 5th Alteration (2023); revised April 2023",
            "publisher": "Policy and Legal Advocacy Centre (PLAC), Abuja",
            "copy_url": "https://faolex.fao.org/docs/pdf/nig164561.pdf",
            "text_current_to": "2023",
        },
        "sections": sections,
        "schedules": schedules,
    }
    json.dump(out, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"TOC entries: {len(toc)}  sections parsed: {len(sections)}  schedules: {len(schedules)}")
    print(f"sections with alteration notes: {sum(1 for s in sections if s['alterations'])}")
    print(f"missing from body: {missing[:40]}")
    print(f"titles taken from the contents page: {from_contents}")
    print(f"headings that do not match the text: {unmatched}")


if __name__ == "__main__":
    main(*sys.argv[1:5])
