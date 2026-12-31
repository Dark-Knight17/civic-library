"""Build data/acts.json from the typed copies of Acts in tools/sources, and check each one's shape.

The older gazettes are scans, so their text is typed from the page images, not read by a program. Each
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
    "holds": "The whole Act, 168 sections, and its two Schedules.",
    "sections": 168,
    "main": [1, 2, *range(114, 156), 167],
    "schedules": {"file": "fccpa-2018-schedules.txt", "titles": ["Professional associations", "Transitional provisions"], "main": [], "aside": 0.2},
    "aside": 0.2,
    "weights": {"167": 0.6},
    "open": "XV",
    "topic": "goods",
    "next": "To complain, see FCCPA Section 146.",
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
    "holds": "The whole Act, 142 sections, and its Schedule, as signed in 2020. A 2024 change to section 18, on how long an Inspector-General of Police serves, is not in this copy.",
    "sections": 142,
    # Where the certified copy leaves out a full stop, or a semicolon before the next letter.
    "unended": ["9(3)"],
    "slips": ["91(2)"],
    "main": [*range(1, 6), *range(31, 91), *range(96, 105), *range(131, 138), 141, 142],
    "schedules": {"file": "police-act-2020-schedule.txt", "titles": ["Ranks of the Police"], "main": [], "aside": 0.2},
    "aside": 0.2,
    "weights": {"7": 0.9, "18": 0.4, "21": 0.6, "73": 0.85, "93": 0.35, "94": 0.1, "95": 0.8, "106": 0.4, "124": 0.5, "131": 0.85, "141": 0.4},
    "open": "VII",
    "topic": "police",
    "next": "To complain about an officer, see Police Act Sections 131 and 133.",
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
    "next": "To complain, see Anti-Torture Act Sections 5 and 6.",
}, {
    "id": "child",
    "short": "Child's Rights Act",
    "name": "Child's Rights Act, 2003",
    "shelf": "Child's Rights Act",
    "file": "childs-rights-act-2003.txt",
    "source": {
        "edition": "Cap. C50, Laws of the Federation of Nigeria, 2004",
        "publisher": "Policy and Legal Advocacy Centre (PLAC)",
        "url": "https://placng.org/lawsofnigeria/laws/C50.pdf",
    },
    "holds": "The whole Act, 278 sections in 24 parts, on a child's rights, marriage, work, abuse, custody, protection from danger, guardians, fostering, adoption, the Family Court, day care, children's homes and children accused of an offence. PLAC typed out this copy, and its typing slips are kept. The 11 Schedules, with court forms and detailed rules, are not here.",
    "scope": {
        "text": "This is a federal Act. In a state it applies through the state's own version. Nearly every state is reported to have passed one, and it can differ from this text, so check your state's law.",
    },
    "urgent": "If anyone is in danger now, call 112, the free national emergency number.",
    # Where PLAC's letters or full stops slip, and how it numbers some sections' subsections.
    "unended": ["7(1)", "25(1)", "38(5)", "47(2)", "55(12)", "56(10)", "56(11)", "58(4)", "59(7)", "68(8)", "71", "75", "77", "80(3)", "95(4)", "96(1)",
                "97", "98", "121(2)", "130(2)", "135(3)", "142(7)", "142(8)", "151(2)", "153(3)", "156", "159(3)", "160(1)", "164(3)", "165(4)", "165(5)",
                "165(7)", "168(2)", "168(4)", "172(2)", "172(5)", "179(8)", "186(4)", "194(4)", "194(9)", "197(4)", "199(1)", "200(1)", "207(1)", "226(6)",
                "248", "260(1)", "277", "277(5)"],
    "slips": ["124(3)", "144(2)", "145(2)", "150", "163(1)", "169(1)", "169(2)", "174(5)", "178(6)", "181(7)", "188(1)", "250(1)"],
    "numbering": {"38": [1, 2, 3, 5], "248": [2, 3], "277": [2, 3, 4, 5, 6]},
    # The sections that answer what people ask. A search puts the others, on procedure and officials, lower.
    "main": [*range(1, 35), 41, 42, 44, 45, 50, 63, 68, 69, 70, 71, 83, 84, 100, 101, 103, 105, 126, 128, 129, 131, 132, 133, 141,
             *range(155, 159), 163, 171, 204, 205, *range(209, 218), 221, 222, 223, 274],
    "sections": 278,
    "open": "II",
    "topic": "children",
}, {
    "id": "vapp",
    "short": "VAPP Act",
    "name": "Violence Against Persons (Prohibition) Act, 2015",
    "shelf": "Violence Against Persons Act",
    "file": "violence-against-persons-act-2015.txt",
    "source": {
        "edition": "The copy of the Act certified by the Clerk to the National Assembly, May 2015",
        "publisher": "Refworld, the UN Refugee Agency's law library",
        "url": "https://www.refworld.org/sites/default/files/legacy-pdf/en/2015-5/556d5eb14.pdf",
        "rest": {"from": 33, "url": "https://www.refworld.org/sites/default/files/attachments/556d5f574.pdf"},
    },
    "holds": "The whole Act, 48 sections, on violence at home and in public: rape, battery, threats, stalking, harmful traditional practices, protection orders and victims' rights. The Schedule, with the court forms, is not here.",
    "scope": {
        "text": "This Act applies only in the Federal Capital Territory, Abuja. Nearly every state is reported to have its own version or a similar law, and this library has the Lagos one. Check your state's law.",
        "link": "Read where it applies",
        "section": "47",
    },
    "urgent": "If anyone is in danger now, call 112, the free national emergency number.",
    "sections": 48,
    "open": "I",
    "topic": "violence",
    "state": "Abuja",
    "next": "In Abuja, to ask a court for protection, see VAPP Act Section 28, and for the help a victim is owed, Section 38. In any other state, the police, a lawyer or Legal Aid Finder can say what that state's law offers.",
}, {
    "id": "lagos",
    "short": "Lagos Domestic Violence Law",
    "name": "Protection Against Domestic Violence Law of Lagos State, 2007",
    "shelf": "Lagos Domestic Violence Law",
    "file": "lagos-domestic-violence-law-2007.txt",
    "source": {
        "edition": "Law No. 15 of 2007, in the Lagos State of Nigeria Official Gazette Extraordinary No. 53, Vol. 40, 30 July 2007",
        "publisher": "Lagos State Ministry of Justice",
        "url": "https://lagosstatemoj.org/wp-content/uploads/2020/12/PROTECTION-AGAINST-DOMESTIC-VIOLENCE-LAW-2007.pdf",
    },
    "holds": "The whole Law, 19 sections. The Ministry's file is damaged, with some words and numbers garbled, so those were settled with a second copy, typed by the Women's Learning Partnership.",
    "scope": {
        "text": "This is a Lagos State law. It protects people in a domestic relationship: spouses and partners, now or before, relatives, and people who share a home, including domestic staff.",
        "link": "Read who counts",
        "section": "18",
        "term": "Domestic relationship",
    },
    "state": "Lagos",
    # Its paragraph (b) ends with "or", before the last one.
    "unended": ["15"],
    "urgent": "If anyone is in danger now, call 112, the free national emergency number.",
    "sections": 19,
    "open": "",
    "topic": "home",
    "next": "To ask a court for a protection order in Lagos, see Lagos Domestic Violence Law Section 2. Someone else can apply for you: Section 2(3).",
}, {
    "id": "lagoschild",
    "short": "Lagos Child's Rights Law",
    "name": "Child's Rights Law of Lagos State, 2007",
    "shelf": "Lagos Child's Rights Law",
    "file": "lagos-childs-rights-law-2015.txt",
    "source": {
        "edition": "Ch. C7, Laws of Lagos State, 2015, Volume 3",
        "publisher": "Lagos State Domestic and Sexual Violence Agency",
        "url": "https://lagosdsva.org/wp-content/uploads/2025/01/C7_Childs-Right-Law.pdf",
    },
    "holds": "The whole Law, 263 sections and 11 Schedules, on a child's rights, marriage, work, abuse, custody, protection from danger, guardians, fostering, adoption, the Family Court, day care, children's homes and children accused of an offence. The print has no part headings, so the headings in this list are ours, and so are the Schedules' titles. Its misprints are kept, and a few subsection numbers that it skips or repeats. Its 11 Schedules are here too, from the rules on parents paying for a child to the court forms.",
    "scope": {
        "text": "This is a Lagos State law. In Lagos it applies in place of the federal Child's Rights Act.",
    },
    "urgent": "If anyone is in danger now, call 112, the free national emergency number.",
    "state": "Lagos",
    "sections": 263,
    "open": "Rights and duties of a child",
    # The first section under each heading. The headings are the library's own.
    "groups": {
        1: "Rights and duties of a child", 20: "Child marriage, work, sexual abuse and other harm", 36: "Protecting a child in danger",
        44: "Care and supervision orders", 57: "Blood tests and parental responsibility", 62: "Custody", 74: "Guardians",
        86: "Children under the Court's protection (wardship)", 92: "Fostering", 115: "Adoption", 136: "The Family Court",
        150: "Child minders, day care and special needs", 161: "Housing and help from the State", 173: "Children's homes",
        190: "Children accused of an offence", 214: "Supervision and help after court", 234: "Approved institutions",
        247: "Committees that carry out this Law", 255: "General rules, and what words mean",
    },
    # The sections that answer what people ask. A search puts the others, on procedure and officials, lower.
    "main": [*range(1, 31), 36, 37, 39, 40, 57, 61, *range(62, 67), 68, 74, 75, 76, 92, 93, 94, 95, 96, 97, 116, 118, 119, 120, 121, 122, 131,
             *range(142, 146), 147, 150, 157, 158, 190, 191, *range(196, 201), 202, 207, 208],
    "schedules": {
        "file": "lagos-childs-rights-law-2015-schedules.txt",
        "titles": ["Orders for parents to pay for a child", "Supervision orders", "Applying for wardship", "Fostering: how many children, and private fostering",
                   "Children fostered privately: visits and notices", "Who may not foster or run a home", "Form of the Adopted Children's Register",
                   "Registering as a child minder or day care", "Help from the State for children and families", "Running and registering children's homes", "Court forms"],
        # What people ask about. A search puts the others lower.
        "main": ["1"],
    },
    # Where the print's letters or spacing slip, and how it numbers some sections' subsections.
    "slips": ["99(2)", "112(4)", "138(3)", "161(1)", "216(1)"],
    "numbering": {"113": [1, 2, 3, 5], "133": [1, 2, 3, 5], "261": [2, 3, 4, 5, 6, 7, 8, 9]},
    "topic": "children",
    "next": "In Lagos, a child has the right to a lawyer and to free legal aid in the Family Court: see Lagos Child's Rights Law Section 142.",
}, {
    "id": "tenancy",
    "short": "Lagos Tenancy Law",
    "name": "Tenancy Law of Lagos State, 2011",
    "shelf": "Lagos Tenancy Law",
    "file": "lagos-tenancy-law-2011.txt",
    "source": {
        "edition": "Law No. 14 of 2011, in the Lagos State of Nigeria Official Gazette No. 37, Vol. 44, 26 August 2011",
        "publisher": "Lagos State Ministry of Justice",
        "url": "https://lagosstatemoj.org/wp-content/uploads/2020/12/Tenancy-Law-2011.pdf",
    },
    "holds": "The whole Law, 49 sections. The Ministry's typed copy leaves out the Schedule, which has the court forms. We corrected its clear typing slips, such as a line pasted twice in section 16.",
    "scope": {
        "text": "This is a Lagos State law. It does not cover Apapa, Ikeja GRA, Ikoyi or Victoria Island. The House of Assembly passed a new Bill on 4 December 2026 to replace it, but this Law applies until the Governor signs that Bill.",
        "link": "Read where it applies",
        "section": "1",
    },
    "state": "Lagos",
    "sections": 49,
    "open": "",
    "topic": "rent",
    "next": "In Lagos, the Citizens' Mediation Bureau helps landlords and tenants settle for free, and Legal Aid Finder has its offices. A court can also send a case to mediation: see Lagos Tenancy Law Section 32.",
    # What people ask about. A search puts the others, on court procedure, lower.
    "main": [1, *range(3, 12), 13, 16, 18, 25, 26, 28, 29, 32, 37, 44],
    "aside": 0.4,
    # Where the Ministry's copy leaves out a full stop, or stops at "or".
    "unended": ["1(3)", "4(5)", "5(3)", "13(1)", "25(1)", "27(4)"],
    # A colon stands for a semicolon, or "or" has a capital.
    "slips": ["19", "44(3)"],
    # How the print numbers these: section 30 has no (4).
    "numbering": {"30": [1, 2, 3, 5]},
}, {
    "id": "marriage",
    "short": "Matrimonial Causes Act",
    "name": "Matrimonial Causes Act",
    "shelf": "Marriage and divorce law",
    "file": "matrimonial-causes-act.txt",
    "source": {
        "edition": "Cap. M7, Laws of the Federation of Nigeria, 2004",
        "publisher": "Policy and Legal Advocacy Centre (PLAC)",
        "url": "https://www.placng.org/lawsofnigeria/laws/M7.pdf",
    },
    "holds": "The whole Act, 115 sections, and its three Schedules. We corrected the clear scanning slips in PLAC's copy, such as \"cornpetent\" for \"competent\". The Matrimonial Causes Rules made under it, with the court forms and fees, are not here.",
    "scope": {
        "text": "This Act applies in every state, but only to a marriage of one man and one woman under the general law, such as at a registry or a licensed church. It does not apply to a Muslim or customary marriage. Those follow their own law, which this library does not hold.",
        "link": "Read which marriages it leaves out",
        "section": "114",
    },
    "sections": 115,
    # What people ask about. A search puts the others, on procedure and old cases, lower.
    "main": [2, 3, 5, 11, *range(15, 20), 28, 30, 33, 34, 37, 39, 41, 47, *range(56, 60), *range(70, 74), 88, 90, 92],
    "aside": 0.35,
    "weights": {"113": 0.1, "98": 0.1, "99": 0.1},
    "slips": ["112(2)"],
    "schedules": {"file": "matrimonial-causes-act-schedules.txt", "titles": ["Prohibited degrees of consanguinity and affinity", "Oath or affirmation by marriage conciliator", "Enforcement of orders for maintenance"], "main": [], "aside": 0.3},
    "open": "II",
    "topic": "marriage",
    "next": "A divorce starts with a petition in a High Court: see Matrimonial Causes Act Section 2 and Section 54.",
}, {
    "id": "environment",
    "short": "Lagos Environment Law",
    "name": "Environmental Management and Protection Law of Lagos State, 2017",
    "shelf": "Lagos noise and nuisance law",
    "file": "lagos-environment-law-2017.txt",
    "source": {
        "edition": "The 2017 Law, in a typed copy by LawNigeria",
        "publisher": "WASH Nigeria",
        "url": "https://washnigeria.com/wp-content/uploads/2022/10/ENVIRONMENTAL-MANAGEMENT-AND-PROTECTION-LAW-2017.pdf",
    },
    "holds": "33 of its 526 sections: those on noise, nuisance, refuse, drains and litter, and their penalties. Section 111 and the tables of fines are damaged in the only copy we found, so they are left out. So are the parts on waste companies, water, sewerage, signs and parks. We moved headings that the copy had mixed into the text, and nothing else.",
    "scope": {
        "text": "This is a Lagos State law. This library holds only its sections on noise, nuisance, refuse and drains.",
        "link": "Read what counts as a nuisance",
        "section": "129",
    },
    "state": "Lagos",
    "sections": 33,
    "main": [115, 118, 120, 124, 125, 129, 130, 132, 137, 177, 195, 521],
    "aside": 0.4,
    "weights": {"124": 0.9},
    "unended": ["141(2)"],
    "slips": ["521(2)"],
    "open": "IV",
    "topic": "nuisance",
    "next": "In Lagos you can report it to the Lagos State Environmental Protection Agency (LASEPA) or your local government. You can also take it to court yourself, after a written notice: see Lagos Environment Law Section 132.",
}, {
    "id": "compensation",
    "short": "Employee's Compensation Act",
    "name": "Employee's Compensation Act, 2010",
    "shelf": "Injury at work law",
    "file": "employees-compensation-act-2010.txt",
    "source": {
        "edition": "The copy of the Act signed by the Clerk to the National Assembly, 2010",
        "publisher": "Policy and Legal Advocacy Centre (PLAC)",
        "url": "https://placng.org/i/wp-content/uploads/2019/12/Employees-Compensation-Act-2010.pdf",
    },
    "holds": "35 of its 74 sections: all of Parts I to IV, on who is covered, how to claim and what is paid, with the sections on employers' contributions, appeals, penalties and meanings. The sections on how the Fund is run, and the Schedules, are not here. We read the scan by computer twice and compared the two.",
    "scope": {
        "text": "This Act covers nearly everyone with a job, in government or a private company, including managers, professionals, part-time and casual staff, and domestic staff. It leaves out members of the armed forces, unless they are civilians.",
        "link": "Read who counts as an employee",
        "section": "73",
        "term": "employee",
    },
    "sections": 35,
    "main": [2, 4, 5, 6, 7, 8, 9, 11, 13, 14, 17, 21, 22, 24, 26, 55, 71],
    "aside": 0.4,
    "unended": ["17(1)"],
    "slips": ["17(1)", "17(9)", "17(10)", "22(4)", "23", "26(1)", "27(1)"],
    "open": "III",
    "topic": "injury",
    "next": "Tell the employer within 14 days: Employee's Compensation Act Section 4. Apply to the Nigeria Social Insurance Trust Fund (NSITF) within one year: Section 6.",
}, {
    "id": "pension",
    "short": "Pension Reform Act",
    "name": "Pension Reform Act, 2014",
    "shelf": "Pension law",
    "file": "pension-reform-act-2014.txt",
    "source": {
        "edition": "The copy of the Act signed by the Clerk to the National Assembly, 2014",
        "publisher": "National Pension Commission (PenCom)",
        "url": "https://www.pencom.gov.ng/wp-content/uploads/2018/01/PRA_2014.pdf",
    },
    "holds": "23 of its 121 sections: all of Parts I to IV, on who is covered, what is paid in and how to take it out, with the sections on complaints, penalties and meanings. The sections on how pension companies and the Commission are run are not here. A Pension Reform Bill, 2026, would change much of this Act, if it becomes law. We read the scan by computer twice and compared the two.",
    "scope": {
        "text": "This Act covers people who work for government, and for private employers with 15 or more staff, managers and professionals included. People in very small businesses and the self-employed may choose to join.",
        "link": "Read who is covered",
        "section": "2",
    },
    "sections": 23,
    "main": [2, 4, 5, 7, 8, 11, 13, 16, 84, 99, 106, 107],
    "aside": 0.4,
    "slips": ["7(1)", "120"],
    "open": "IV",
    "topic": "pension",
    "next": "To complain about an employer or a pension company, write to the National Pension Commission (PenCom): Pension Reform Act Section 106. After that, the National Industrial Court can hear it: Section 107.",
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
    "holds": "The whole Act, 92 sections, and its Schedule. The Labour Regulations made under it are not here.",
    "scope": {
        "text": "Most of this Act protects only a \"worker\": someone employed to do manual or clerical work. It leaves out people whose work is administrative, executive, technical or professional, members of the employer's family, and some others. Their rights are mostly in their contract, but any employee can take a dispute about work to the National Industrial Court: see section 254C of the Constitution.",
        "link": "Read who counts",
        "section": "91",
        "term": "worker",
    },
    "sections": 92,
    "main": [*range(1, 24), 39, 40, *range(44, 48), *range(49, 66), *range(71, 75), 77, 78, *range(80, 90), 91, 92],
    "schedules": {"file": "labour-act-schedule.txt", "titles": ["Transitional and saving provisions"], "main": []},
    "open": "I",
    "topic": "work",
    "next": "To complain to a court, see Labour Act Section 81(1).",
}, {
    "id": "foi",
    "short": "FOI Act",
    "name": "Freedom of Information Act, 2011",
    "shelf": "Freedom of Information Act",
    "file": "freedom-of-information-act-2011.txt",
    "source": {
        "edition": "The copy of the Act signed by the Clerk to the National Assembly, May 2011, and the Central Bank of Nigeria's copy for the page it lacks",
        "publisher": "Central Bank of Nigeria",
        "url": "https://www.cbn.gov.ng/FOI/Freedom%20Of%20Information%20Act.pdf",
    },
    "holds": "The whole Act, 32 sections, from the copy signed by the Clerk to the National Assembly. That copy has lost a page, so the end of section 3 and sections 4 to 6 come from the Central Bank's copy. The links to the source open the Central Bank's copy.",
    "scope": {
        "text": "This Act covers federal, state and local government bodies, and private bodies that provide public services or use public money. The Supreme Court ruled on 11 April 2025 that it applies in every state.",
        "link": "Read which bodies it covers",
        "section": "31",
        "term": "public institution",
    },
    "sections": 32,
    "open": "",
    "topic": "records",
    "next": "You can ask in writing or by speaking to an official, who must write it down: FOI Act Section 3(4). If the body refuses, or does not answer in time, you can go to court within 30 days: FOI Act Section 20.",
}, {
    "id": "ndpa",
    "short": "Data Protection Act",
    "name": "Nigeria Data Protection Act, 2023",
    "shelf": "Data Protection Act",
    "file": "data-protection-act-2023.txt",
    "source": {
        "edition": "Act No. 37 of 2023, in the Federal Republic of Nigeria Official Gazette No. 119, Vol. 110, 1 July 2023",
        "publisher": "Nigerian Communications Commission",
        "url": "https://ncc.gov.ng/media/801/view",
    },
    "holds": "The whole Act, 66 sections and its Schedule, on people's rights over their personal data, what those who hold it must do, sending data abroad, complaints, penalties, and the Commission that enforces it.",
    "schedules": {"file": "data-protection-act-2023-schedule.txt", "titles": ["Meetings of the Commission's Council"], "main": []},
    # The sections that answer what people ask. A search puts the others, on running the Commission, lower.
    "main": [1, 2, 3, *range(24, 42), *range(46, 54), 63, 65],
    "sections": 66,
    "open": "VI",
    "topic": "data",
    "next": "To complain to the Nigeria Data Protection Commission, see Data Protection Act Section 46. To claim damages, see Data Protection Act Section 51.",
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
            if label and any(p["label"] == f"({label[1]})" for p in sections[-1]["subsections"]):
                label = None  # The print repeats a number, so this one stays in the text and is no address.
            sections[-1]["subsections"].append({"label": f"({label[1]})" if label else "", "text": line[label.end():] if label else line})
    return sections


def read_schedules(path, facts):
    """Read the typed copy of a law's Schedules.

    :param path: The file. "@schedule number | PDF page" starts a Schedule and "# " a heading. Every other line
        is a paragraph, and one with "\\n" in it is a form, whose lines stay apart.
    :param facts: The Act's entry on its Schedules.
    :return: The Schedules, in the shape of sections. Their numbers start with S.
    """
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("@schedule "):
            number, page = [f.strip() for f in line.removeprefix("@schedule ").split("|")]
            out.append({"number": f"S{number}", "title": facts["titles"][int(number) - 1], "pdf_page": int(page), "extract": False, "subsections": [],
                        "part": {"number": "", "title": "Schedules", "range": f"1 to {len(facts['titles'])}" if len(facts["titles"]) > 1 else "1"}, **({} if number in facts["main"] else {"aside": facts.get("aside", 0.5)})})
        else:
            kind = {"heading": True} if line.startswith("# ") else {"form": True} if "\\n" in line else {}
            out[-1]["subsections"].append({"label": "", "text": line.removeprefix("# ").replace("\\n", "\n"), **kind})
    if len(out) != len(facts["titles"]):
        raise SystemExit(f"{len(out)} Schedules, not {len(facts['titles'])}")
    return out


def check(act, sections):
    """Stop when a copy has a gap: a missing section, subsection or lettered paragraph.

    :param act: The Act's entry in ACTS.
    :param sections: Its sections.
    """
    if len(sections) != act["sections"]:
        raise SystemExit(f"{act['short']}: {len(sections)} sections, not {act['sections']}")
    for s in sections:
        labels = [p["label"] for p in s["subsections"] if p["label"]]
        if labels != [f"({n})" for n in act.get("numbering", {}).get(s["number"], range(1, len(labels) + 1))] or not s["subsections"]:
            raise SystemExit(f"{act['short']} section {s['number']}: subsections {labels}")
        for p in s["subsections"]:
            if s["number"] + p["label"] in act.get("slips", []):
                continue
            letters = [m for m in re.findall(r"(?:[—:] |[;,.] (?:and |or )?|\d{4} )\(([a-z])\) ", p["text"])]
            want = "a"
            for letter in letters:
                want = chr(ord(want) + 1) if letter == want else want
            if letters and want == "b":
                raise SystemExit(f"{act['short']} section {s['number']}{p['label']}: only one lettered paragraph")
            if re.search(r"\s[;:,.]|\s\s", p["text"]) or (
                    not re.search(r"([.;:—]|[;,] and)$", p["text"]) and s["number"] + p["label"] not in act.get("unended", [])):
                raise SystemExit(f"{act['short']} section {s['number']}{p['label']}: spacing or ending")


def main(target):
    """Write the data file.

    :param target: The JSON file to write.
    """
    out = []
    for act in ACTS:
        sections = read(Path(__file__).with_name("sources") / act["file"])
        check(act, sections)
        for s in sections if "main" in act else []:
            if int(s["number"]) not in act["main"]:
                s["aside"] = act.get("aside", 0.5)
        for s in sections:
            if s["number"] in act.get("weights", {}):
                s["aside"] = act["weights"][s["number"]]
        starts = [*act.get("groups", {}), len(sections) + 1]
        for first, after in zip(starts, starts[1:]):
            for s in sections[first - 1:after - 1]:
                s["part"] = {"number": "", "title": act["groups"][first], "range": f"{first} to {after - 1}"}
        if "schedules" in act:
            sections += read_schedules(Path(__file__).with_name("sources") / act["schedules"]["file"], act["schedules"])
        out.append({**{k: act[k] for k in ("id", "short", "name", "shelf", "source", "holds", "scope", "urgent", "open", "topic", "next", "state") if k in act}, "sections": sections})
        print(f"OK: {act['short']}, {len(sections)} sections")
    Path(target).write_text(json.dumps({"acts": out}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
