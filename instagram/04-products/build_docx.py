#!/usr/bin/env python3
"""Build 4 ATS-friendly fresher resume templates (.docx) + PDF previews.

Output: paid/resume-templates/*.docx and paid/resume-templates/previews/*.pdf
Single-column, real text (no tables, text boxes, images or icons) so ATS can parse them.
Run: python3 build_docx.py   (PDF previews need LibreOffice: soffice)
"""
import os, subprocess, shutil
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "paid", "resume-templates")
PREV = os.path.join(OUT, "previews")
os.makedirs(PREV, exist_ok=True)


def bottom_border(p, color="1B1F3B"):
    pPr = p._p.get_or_add_pPr()
    bdr = OxmlElement("w:pBdr")
    b = OxmlElement("w:bottom")
    b.set(qn("w:val"), "single"); b.set(qn("w:sz"), "6"); b.set(qn("w:space"), "1"); b.set(qn("w:color"), color)
    bdr.append(b); pPr.append(bdr)


class R:
    def __init__(self, font, accent, size=10.5):
        self.d = Document()
        self.font, self.accent, self.size = font, RGBColor.from_string(accent), size
        self.accent_hex = accent
        st = self.d.styles["Normal"]
        st.font.name = font
        st.element.rPr.rFonts.set(qn("w:eastAsia"), font)
        st.font.size = Pt(size)
        st.paragraph_format.space_after = Pt(0)
        st.paragraph_format.space_before = Pt(0)
        for s in self.d.sections:
            s.top_margin = s.bottom_margin = Inches(0.55)
            s.left_margin = s.right_margin = Inches(0.65)
        self.width = self.d.sections[0].page_width - self.d.sections[0].left_margin - self.d.sections[0].right_margin

    def p(self, text="", bold=False, italic=False, size=None, color=None, align=None, after=0):
        para = self.d.add_paragraph()
        if text:
            r = para.add_run(text)
            r.bold, r.italic = bold, italic
            if size: r.font.size = Pt(size)
            if color: r.font.color.rgb = color
        if align: para.alignment = align
        para.paragraph_format.space_after = Pt(after)
        return para

    def name(self, name, contact, center=True):
        self.p(name, bold=True, size=20, color=self.accent, align=WD_ALIGN_PARAGRAPH.CENTER if center else None)
        self.p(contact, size=9.5, align=WD_ALIGN_PARAGRAPH.CENTER if center else None, after=4)

    def heading(self, text, upper=True):
        para = self.p(text.upper() if upper else text, bold=True, size=self.size + 1, color=self.accent)
        para.paragraph_format.space_before = Pt(8)
        para.paragraph_format.space_after = Pt(3)
        bottom_border(para, self.accent_hex)

    def line(self, left, right, bold_left=True, italic=False):
        para = self.d.add_paragraph()
        para.paragraph_format.tab_stops.add_tab_stop(self.width, WD_TAB_ALIGNMENT.RIGHT)
        r = para.add_run(left); r.bold = bold_left; r.italic = italic
        para.add_run("\t" + right).italic = True
        return para

    def bullet(self, text):
        para = self.d.add_paragraph(style="List Bullet")
        para.paragraph_format.left_indent = Inches(0.22)
        para.paragraph_format.space_after = Pt(1)
        # bold the label before a colon, if any
        if text.startswith("**"):
            label, rest = text[2:].split("**", 1)
            para.add_run(label).bold = True
            para.add_run(rest)
        else:
            para.add_run(text)
        for r in para.runs:
            r.font.size = Pt(self.size)
        return para

    def save(self, fname):
        path = os.path.join(OUT, fname)
        self.d.save(path)
        return path


CONTACT = "[City, State]  |  [+91 98XXX XXXXX]  |  [firstname.lastname@email.com]  |  linkedin.com/in/[handle]  |  github.com/[handle]"


def t1_classic():
    r = R("Calibri", "000000", 10.5)
    r.name("[YOUR NAME]", CONTACT)
    r.heading("Summary")
    r.p("[Final-year B.Tech (Computer Science)] student with hands-on experience in [Java, Spring Boot and React] through "
        "[2] internships and [3] projects. Looking for a [Software Engineer] role where I can [build reliable backend services].", after=2)
    r.heading("Education")
    r.line("[B.Tech, Computer Science and Engineering]  -  [College Name], [City]", "[2023 - 2027]")
    r.p("CGPA: [8.4 / 10]   |   Relevant coursework: [Data Structures, DBMS, Operating Systems, Computer Networks]")
    r.line("[Class XII (CBSE)]  -  [School Name]", "[2023]", bold_left=False)
    r.p("[91.2%]")
    r.heading("Experience")
    r.line("[Software Development Intern]  -  [Company Name], [City / Remote]", "[May 2026 - Jul 2026]")
    r.bullet("[Built 4 REST APIs in Spring Boot for the inventory module, with JWT authentication and input validation.]")
    r.bullet("[Wrote 60 unit tests with JUnit, raising module coverage from 45% to 75%.]")
    r.bullet("[Reduced a slow report query from 30s to 3s by adding indexes and rewriting joins.]")
    r.heading("Projects")
    r.line("[Lab Slot Booking App]  |  [React, Node.js, MongoDB]", "[github.com/handle/repo]")
    r.bullet("[Built a booking app for CSE students to replace a paper register; 120 students used it in the first month.]")
    r.bullet("[Implemented role-based access for students, lab assistants and faculty.]")
    r.line("[Expense Splitter]  |  [Kotlin, Room]", "[Play Store / GitHub link]")
    r.bullet("[Android app for splitting group expenses offline; 200+ downloads.]")
    r.heading("Skills")
    r.bullet("**Languages: **[Java, Python, JavaScript, SQL]")
    r.bullet("**Frameworks & tools: **[Spring Boot, React, Node.js, Git, Docker, Postman]")
    r.bullet("**Core: **[Data Structures & Algorithms, OOP, DBMS, REST APIs]")
    r.heading("Certifications & Achievements")
    r.bullet("[Solved 350+ problems on LeetCode (max rating 1650).]")
    r.bullet("[Finalist, Smart India Hackathon 2025 (top 5 of 150 teams in college round).]")
    r.bullet("[Oracle Certified Foundations Associate / NPTEL Java (Elite).]")
    return r.save("01-classic-ats-resume.docx")


def t2_modern():
    r = R("Arial", "1B1F3B", 10)
    r.name("[YOUR NAME]", "[Data Analyst]  |  " + CONTACT.replace("  |  github.com/[handle]", "  |  [portfolio link]"))
    r.heading("Profile")
    r.p("[B.Sc Statistics] graduate who turns messy data into clear decisions. Skilled in [SQL, Python (pandas) and Power BI], "
        "with [3] end-to-end analytics projects and a [3-month] analytics internship.", after=2)
    r.heading("Skills")
    r.bullet("**Analysis: **[SQL (joins, CTEs, window functions), Python (pandas, NumPy), Excel (pivot tables, XLOOKUP)]")
    r.bullet("**Visualisation: **[Power BI, Tableau, matplotlib]")
    r.bullet("**Statistics: **[Hypothesis testing, regression, A/B testing]")
    r.heading("Experience")
    r.line("[Data Analyst Intern]  -  [Company Name]", "[Jan 2026 - Mar 2026]")
    r.bullet("[Built a Power BI dashboard tracking 6 sales KPIs, replacing a weekly manual Excel report.]")
    r.bullet("[Wrote a Python script that merges 4 spreadsheets and flags missing values, cutting reporting effort by about 70%.]")
    r.heading("Projects")
    r.line("[E-commerce Sales Analysis]  |  [SQL, Power BI]", "[link]")
    r.bullet("[Analysed 50,000+ orders to find the 3 categories driving 60% of revenue; presented 5 recommendations.]")
    r.line("[Customer Churn Prediction]  |  [Python, scikit-learn]", "[link]")
    r.bullet("[Trained a random forest model with 0.82 ROC-AUC on a held-out test set and explained top drivers with SHAP.]")
    r.heading("Education")
    r.line("[B.Sc (Hons) Statistics]  -  [College Name], [University]", "[2022 - 2025]")
    r.p("CGPA: [8.1 / 10]")
    r.heading("Certifications")
    r.bullet("[Google Data Analytics Professional Certificate]   |   [Microsoft PL-300 (in progress)]")
    return r.save("02-modern-data-analyst-resume.docx")


def t3_nontech():
    r = R("Georgia", "1B1F3B", 10.5)
    r.name("[YOUR NAME]", CONTACT.replace("  |  github.com/[handle]", ""))
    r.heading("Career Objective")
    r.p("[B.Com (Hons)] graduate with [CA Inter] cleared and [6 months] of articleship experience in [audit and GST compliance]. "
        "Seeking an [Audit Associate / Finance Analyst] role.", after=2)
    r.heading("Education")
    r.line("[B.Com (Hons)]  -  [College Name], [University]", "[2022 - 2025]")
    r.p("[78%]   |   [CA Intermediate - both groups cleared, May 2025]")
    r.heading("Work Experience")
    r.line("[Article Assistant]  -  [CA Firm Name], [City]", "[Jul 2025 - Present]")
    r.bullet("[Assisted in filing 40+ ITRs and monthly GSTR-1 / GSTR-3B returns for small businesses.]")
    r.bullet("[Supported statutory audit of a manufacturing client: vouched 300 transactions and tested fixed asset registers.]")
    r.bullet("[Reconciled GST input credit for 3 clients, identifying ₹45,000 of unclaimed ITC.]")
    r.heading("Positions of Responsibility")
    r.line("[Treasurer, Commerce Society]  -  [College Name]", "[2023 - 2024]")
    r.bullet("[Managed ₹1.5 lakh of society funds with transparent monthly reports to members.]")
    r.bullet("[Raised ₹60,000 in sponsorships for the annual fest from 6 local businesses.]")
    r.heading("Skills")
    r.bullet("**Accounting & tax: **[Tally Prime, Zoho Books, GST, TDS, Ind AS basics]")
    r.bullet("**Excel: **[Pivot tables, XLOOKUP, financial modelling]")
    r.bullet("**Languages: **[English, Hindi, Marathi]")
    r.heading("Achievements")
    r.bullet("[NISM Series V-A: Mutual Fund Distributors, scored 82%.]")
    r.bullet("[2nd place, inter-college case study competition, 2024.]")
    return r.save("03-commerce-finance-resume.docx")


def t4_core_or_mba():
    r = R("Calibri", "22313F", 10.5)
    r.name("[YOUR NAME]", CONTACT.replace("github.com/[handle]", "[portfolio / Behance link]"))
    r.heading("Summary")
    r.p("[MBA (Marketing)] student with experience in [performance marketing, content and campus brand programmes]. "
        "Grew [a college page] to [4,200] followers and ran ad campaigns at [₹14] per registration.", after=2)
    r.heading("Education")
    r.line("[MBA, Marketing]  -  [B-School Name]", "[2025 - 2027]")
    r.line("[BBA]  -  [College Name]", "[2022 - 2025]", bold_left=False)
    r.heading("Internships")
    r.line("[Marketing Intern]  -  [Company Name]", "[Apr 2026 - Jun 2026]")
    r.bullet("[Ran a ₹5,000 Meta Ads test for a webinar: 350 registrations at ₹14 each.]")
    r.bullet("[Wrote 20 SEO blog posts; 6 now rank on page 1 for target keywords.]")
    r.line("[Sales & BD Intern]  -  [Startup Name]", "[Dec 2025 - Jan 2026]")
    r.bullet("[Converted 12 of 60 product demos into paid sign-ups (20% conversion).]")
    r.heading("Live Projects & Leadership")
    r.bullet("[Head, Student Ambassador Programme: managed 5 ambassadors who drove 400 app installs on campus.]")
    r.bullet("[Grew the college club Instagram from 800 to 4,200 followers in 5 months with a weekly Reels calendar.]")
    r.heading("Skills & Tools")
    r.bullet("**Marketing: **[Meta Ads Manager, Google Ads, GA4, SEO, email marketing]")
    r.bullet("**Tools: **[Canva, Figma (basic), Excel, HubSpot CRM]")
    r.heading("Certifications")
    r.bullet("[Google Digital Garage - Fundamentals of Digital Marketing]   |   [HubSpot Content Marketing]")
    return r.save("04-mba-marketing-sales-resume.docx")


def main():
    paths = [t1_classic(), t2_modern(), t3_nontech(), t4_core_or_mba()]
    for p in paths:
        print(p)
    if shutil.which("soffice"):
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", PREV] + paths,
                       check=True, capture_output=True, timeout=300)
        print("previews ->", PREV)


if __name__ == "__main__":
    main()
