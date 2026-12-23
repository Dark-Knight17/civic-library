"""Rebuild the First Schedule's table of states from the parsed text.

The source PDF prints Part I as three columns, and reading it line by line mixes them up. This puts
each state's local government areas and capital back in one row, changes no word, and stops when
any word would be lost or added.

Usage: python3 tools/build_states_table.py <constitution.json> <states.json>
"""
import json
import re
import sys
from collections import Counter

CAPITALS = {
    "Abia": "Umuahia", "Adamawa": "Yola", "Akwa Ibom": "Uyo", "Anambra": "Awka", "Bauchi": "Bauchi",
    "Bayelsa": "Yenegoa", "Benue": "Makurdi", "Borno": "Maiduguri", "Cross River": "Calabar",
    "Delta": "Asaba", "Ebonyi": "Abakaliki", "Edo": "Benin City", "Ekiti": "Ado Ekiti",
    "Enugu": "Enugu", "Gombe": "Gombe", "Imo": "Owerri", "Jigawa": "Dutse", "Kaduna": "Kaduna",
    "Kano": "Kano", "Katsina": "Katsina", "Kebbi": "Birnin Kebbi", "Kogi": "Lokoja",
    "Kwara": "Ilorin", "Lagos": "Ikeja", "Nasarawa": "Lafia", "Niger": "Minna", "Ogun": "Abeokuta",
    "Ondo": "Akure", "Osun": "Osogbo", "Oyo": "Ibadan", "Plateau": "Jos", "Rivers": "Port Harcourt",
    "Sokoto": "Sokoto", "Taraba": "Jalingo", "Yobe": "Damaturu", "Zamfara": "Gusau",
}


def letters(text):
    """A text's letters and digits alone, to compare wording without layout."""
    return re.sub(r"[^a-z0-9]", "", text.lower())


def build(constitution):
    """Give the text before the table, its rows and the text after it."""
    text = next(s for s in constitution["schedules"] if s["id"] == "sch-first")["text"]
    head, rest = text.split("State\nLocal Government Areas\nCapital City\n")
    body, after = rest.split("\nPART II\n")
    body = "\n" + body + "\n"
    rows, at, leftover = [], 0, body
    starts = []
    for state in CAPITALS:
        first = state.split(" ")[0]
        match = re.compile(rf"\n{first}(?=\n|\s[A-Z][\w'’-]*,)").search(body, at)
        if not match:
            sys.exit(f"{state}: not found")
        starts.append(match.start())
        at = match.end()
    for i, (state, capital) in enumerate(CAPITALS.items()):
        block = body[starts[i]:starts[i + 1] if i + 1 < len(starts) else len(body)] + "\n"
        for word in state.split(" "):
            block = re.sub(rf"\n{word}(?=\s)", "\n", block, count=1)
        rows.append({"state": state, "areas": block, "capital": capital})
    # A capital sits at the end of a line, with no comma before it, in its own block or a
    # neighbour's, because the columns were read out of step.
    for i, row in enumerate(rows):
        words = row["capital"].split(" ")
        pattern = re.compile(r"(?<![,\w-])" + r"\s*".join(words) + r"(?=\n)")
        near = [j for j in (i, i + 1, i - 1, *range(len(rows))) if 0 <= j < len(rows)]
        found = next(((j, m) for j in near for m in reversed(list(pattern.finditer(rows[j]["areas"])))
                      if not rows[j]["areas"][:m.start()].rstrip().endswith(",")), None)
        # Printed after a line that ends with a comma, it comes before any area of the same name.
        found = found or next(((i, m) for m in pattern.finditer(row["areas"])), None)
        if not found:
            sys.exit(f"{row['state']}: capital not found")
        j, match = found
        rows[j]["areas"] = rows[j]["areas"][:match.start()] + rows[j]["areas"][match.end():]
    for row in rows:
        areas = re.sub(r"\s+", " ", row["areas"]).strip()
        # The parser joined words split at a line's end, such as "Umu-" and "Nneochi".
        row["areas"] = re.sub(r"(?<=[a-z])(?=[A-Z])", "-", re.sub(r"([-/]) ", r"\1", areas))
    built = "".join(r["state"] + r["areas"] + r["capital"] for r in rows)
    if Counter(letters(built)) != Counter(letters(body)):
        sys.exit("the table does not hold the same letters as the schedule")
    return {"before": head.strip(), "rows": rows, "after": "PART II\n" + after}


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        table = build(json.load(source))
    with open(sys.argv[2], "w", encoding="utf-8") as out:
        json.dump(table, out, ensure_ascii=False, indent=1)
        out.write("\n")
