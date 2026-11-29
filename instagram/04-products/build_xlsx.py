#!/usr/bin/env python3
"""Build the two FREE spreadsheets for First Salary Club.

  free/ctc-to-inhand-calculator.xlsx   CTC -> in-hand + old vs new regime (FY 2026-27)
  free/first-salary-budget-sheet.xlsx  50/30/20 monthly budget with charts

All results are live Excel formulas. Tax rules live on the "Rules" sheet so they
can be updated each year without touching the formulas.

Run:  python3 build_xlsx.py
"""
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.chart import PieChart, BarChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.formatting.rule import FormulaRule

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_FREE = os.path.join(HERE, "free")
os.makedirs(OUT_FREE, exist_ok=True)

# Brand
INDIGO, LIME, CORAL, GREEN, WHITE = "1B1F3B", "C6F432", "FF6B6B", "22C55E", "FFFFFF"
LIGHT = "F3F4F8"
FONT = "Poppins"  # falls back to Calibri/Arial if not installed

f_title = Font(name=FONT, size=18, bold=True, color=WHITE)
f_sub = Font(name=FONT, size=10, color=LIME, italic=True)
f_h = Font(name=FONT, size=11, bold=True, color=WHITE)
f_b = Font(name=FONT, size=10, color=INDIGO)
f_bb = Font(name=FONT, size=10, bold=True, color=INDIGO)
f_big = Font(name=FONT, size=14, bold=True, color=INDIGO)
f_note = Font(name=FONT, size=9, italic=True, color="555A75")
fill_indigo = PatternFill("solid", fgColor=INDIGO)
fill_lime = PatternFill("solid", fgColor=LIME)
fill_light = PatternFill("solid", fgColor=LIGHT)
fill_input = PatternFill("solid", fgColor="F4FDD6")
fill_green = PatternFill("solid", fgColor="DCFCE7")
fill_coral = PatternFill("solid", fgColor="FFE4E4")
thin = Side(style="thin", color="C9CCDA")
box = Border(left=thin, right=thin, top=thin, bottom=thin)
INR = '"₹"#,##0'
PCT = "0.0%"


def banner(ws, title, sub, width_cols="A1:F1"):
    ws.merge_cells(width_cols)
    c = ws[width_cols.split(":")[0]]
    c.value = title
    c.font = f_title
    c.fill = fill_indigo
    c.alignment = Alignment(vertical="center", indent=1)
    ws.row_dimensions[1].height = 36
    r2 = width_cols.replace("1", "2")
    ws.merge_cells(r2)
    c2 = ws[r2.split(":")[0]]
    c2.value = sub
    c2.font = f_sub
    c2.fill = fill_indigo
    c2.alignment = Alignment(vertical="center", indent=1, wrap_text=True)
    ws.row_dimensions[2].height = 30


def header(ws, row, cols, text_list):
    for col, t in zip(cols, text_list):
        c = ws[f"{col}{row}"]
        c.value = t
        c.font = f_h
        c.fill = fill_indigo
        c.alignment = Alignment(horizontal="left", vertical="center", indent=1)


# ---------------------------------------------------------------------------
# 1. CTC -> in-hand calculator
# ---------------------------------------------------------------------------
# Rules sheet cell map (single source of truth; also imported by tests)
NEW_SLABS = [(0, 0.00), (400000, 0.05), (800000, 0.10), (1200000, 0.15),
             (1600000, 0.20), (2000000, 0.25), (2400000, 0.30)]
OLD_SLABS = [(0, 0.00), (250000, 0.05), (500000, 0.20), (1000000, 0.30)]
PARAMS = [  # (key, label, value, fmt)
    ("std_new", "Standard deduction - NEW regime (salaried)", 75000, INR),
    ("std_old", "Standard deduction - OLD regime (salaried)", 50000, INR),
    ("reb_new_lim", "Rebate (old s.87A / new s.156) income limit - NEW regime", 1200000, INR),
    ("reb_new_max", "Max rebate - NEW regime", 60000, INR),
    ("reb_old_lim", "Rebate income limit - OLD regime", 500000, INR),
    ("reb_old_max", "Max rebate - OLD regime", 12500, INR),
    ("cess", "Health & Education cess", 0.04, "0%"),
    ("cap_80c", "Cap: old s.80C / new s.123 (incl. your PF)", 150000, INR),
    ("cap_80d", "Cap: old s.80D / new s.126 (self 25k + senior parents 50k)", 75000, INR),
    ("pf_rate", "PF contribution rate (employee = employer)", 0.12, "0%"),
    ("pf_wage_cap", "Statutory PF wage ceiling (annual, ₹25,000 x 12 since 17 Sep 2026; was ₹15,000)", 300000, INR),
    ("grat_rate", "Gratuity provision rate (of basic, if in CTC)", 0.0481, "0.00%"),
    ("hra_metro", "HRA limit - metro (% of basic)", 0.50, "0%"),
    ("hra_nonmetro", "HRA limit - non-metro (% of basic)", 0.40, "0%"),
    ("hra_rent_excess", "HRA: rent paid in excess of this % of basic", 0.10, "0%"),
]
# Professional tax: approximate annual maximum for a typical fresher salary and
# the monthly gross at/above which it is charged. Check your state's latest slab.
PT_STATES = [
    ("Maharashtra", 2500, 10001),
    ("Karnataka", 2400, 25000),
    ("Tamil Nadu", 2500, 21001),
    ("Telangana", 2400, 20001),
    ("Andhra Pradesh", 2400, 20001),
    ("West Bengal", 2400, 40001),
    ("Gujarat", 2400, 12000),
    ("Kerala", 2500, 20000),
    ("Madhya Pradesh", 2500, 18750),
    ("Odisha", 2500, 13304),
    ("Assam", 2500, 25000),
    ("Punjab", 2400, 20834),
    ("Delhi", 0, 0),
    ("Uttar Pradesh", 0, 0),
    ("Haryana", 0, 0),
    ("Rajasthan", 0, 0),
    ("Other / none", 0, 0),
]
SOURCES = [
    "Income Tax Dept - Income-tax Act, 2025 comes into force from 1 April 2026 (press release): "
    "https://www.incometaxindia.gov.in/w/income-tax-act-2025-comes-into-force-from-1st-april-2026",
    "Income Tax Dept - Salient features of the new Income-tax Act (incl. old/new section mapping): "
    "https://www.incometaxindia.gov.in/documents/d/guest/english-salient-features-of-new-income-tax-act-pdf",
    "Zee Business - Income tax slabs unchanged in Budget 2026: "
    "https://www.zeebiz.com/personal-finance/news-income-tax-slabs-unchanged-in-budget-2026-no-extra-relief-for-taxpayers-389385",
    "BankBazaar - Income Tax Slabs and Rates for FY 2026-27 (AY 2027-28): "
    "https://investmentyogi.bankbazaar.com/tax/income-tax-slabs.html",
    "AIR News - Govt raises EPF wage ceiling from Rs 15,000 to Rs 25,000 per month (16 Sep 2026): "
    "https://newsonair.gov.in/govt-raises-epf-wage-ceiling-from-rs-15000-to-rs-25000-per-month/",
    "BDO India - Alert: new EPF ceiling hiked (S.O. 5109(E), 17 Sep 2026): "
    "https://www.bdo.in/en-gb/insights/alerts-updates/alert-new-epf-ceiling-hiked",
    "Business Today - New labour law 2025 salary calculator (50% wage rule, 25 Nov 2025): "
    "https://www.businesstoday.in/personal-finance/news/story/new-labour-law-2025-salary-calculator-how-ctc-of-rs-7-lakh-rs-10-lakh-and-rs-15-lakh-will-change-503642-2025-11-25",
    "Business Today - Section 80C becomes Section 123 from 1 April 2026 (24 Mar 2026): "
    "https://www.businesstoday.in/personal-finance/tax/story/income-tax-act-2025-section-80c-becomes-section-123-from-april-1-2026-heres-what-taxpayers-must-know-522120-2026-03-24",
    "ClearTax - Income Tax Act 2025 section numbers, old vs new: "
    "https://cleartax.in/s/income-tax-act-2025-section-numbers-old-vs-new",
]


def build_rules(wb):
    ws = wb.create_sheet("Rules")
    ws.sheet_properties.tabColor = CORAL
    banner(ws, "Rules - FY 2026-27 (AY / Tax Year 2026-27)",
           "Update these cells each year after the Budget. Every formula on the Calculator sheet reads from here.",
           "A1:H1")
    ref = {}

    ws["A4"] = "NEW regime slabs (default regime)"
    ws["A4"].font = f_big
    header(ws, 5, "ABC", ["Income above (₹)", "Rate", "Rate step (auto)"])
    r = 6
    for i, (lo, rate) in enumerate(NEW_SLABS):
        ws[f"A{r}"] = lo
        ws[f"B{r}"] = rate
        ws[f"C{r}"] = f"=B{r}" if i == 0 else f"=B{r}-B{r-1}"
        for col, fmt in (("A", INR), ("B", "0%"), ("C", "0%")):
            ws[f"{col}{r}"].number_format = fmt
            ws[f"{col}{r}"].font = f_b
            ws[f"{col}{r}"].border = box
        r += 1
    ref["new_lo"] = f"Rules!$A$6:$A${r-1}"
    ref["new_step"] = f"Rules!$C$6:$C${r-1}"

    r += 1
    ws[f"A{r}"] = "OLD regime slabs (individual below 60)"
    ws[f"A{r}"].font = f_big
    r += 1
    header(ws, r, "ABC", ["Income above (₹)", "Rate", "Rate step (auto)"])
    r += 1
    start = r
    for i, (lo, rate) in enumerate(OLD_SLABS):
        ws[f"A{r}"] = lo
        ws[f"B{r}"] = rate
        ws[f"C{r}"] = f"=B{r}" if i == 0 else f"=B{r}-B{r-1}"
        for col, fmt in (("A", INR), ("B", "0%"), ("C", "0%")):
            ws[f"{col}{r}"].number_format = fmt
            ws[f"{col}{r}"].font = f_b
            ws[f"{col}{r}"].border = box
        r += 1
    ref["old_lo"] = f"Rules!$A${start}:$A${r-1}"
    ref["old_step"] = f"Rules!$C${start}:$C${r-1}"

    r += 1
    ws[f"A{r}"] = "Other parameters"
    ws[f"A{r}"].font = f_big
    r += 1
    header(ws, r, "AB", ["Parameter", "Value"])
    r += 1
    for key, label, val, fmt in PARAMS:
        ws[f"A{r}"] = label
        ws[f"B{r}"] = val
        ws[f"B{r}"].number_format = fmt
        ws[f"A{r}"].font = f_b
        ws[f"B{r}"].font = f_bb
        ws[f"A{r}"].border = box
        ws[f"B{r}"].border = box
        ref[key] = f"Rules!$B${r}"
        r += 1

    # Professional tax table in columns E:G
    ws["E4"] = "Professional tax (approx.)"
    ws["E4"].font = f_big
    header(ws, 5, "EFG", ["State", "Annual PT (₹)", "Charged if monthly gross ≥"])
    pr = 6
    for st, amt, thr in PT_STATES:
        ws[f"E{pr}"] = st
        ws[f"F{pr}"] = amt
        ws[f"G{pr}"] = thr
        for col in "EFG":
            ws[f"{col}{pr}"].font = f_b
            ws[f"{col}{pr}"].border = box
        ws[f"F{pr}"].number_format = INR
        ws[f"G{pr}"].number_format = INR
        pr += 1
    ref["pt_state"] = f"Rules!$E$6:$E${pr-1}"
    ref["pt_amt"] = f"Rules!$F$6:$F${pr-1}"
    ref["pt_thr"] = f"Rules!$G$6:$G${pr-1}"
    ws[f"E{pr}"] = ("PT is a state levy with its own slabs (some charge more in February, some are "
                    "half-yearly). These are simplified maximums for a typical fresher salary - check your payslip.")
    ws[f"E{pr}"].font = f_note
    ws[f"E{pr}"].alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells(f"E{pr}:G{pr+2}")

    # Notes and sources
    r += 1
    ws[f"A{r}"] = "How the rules were checked (Nov 2026)"
    ws[f"A{r}"].font = f_big
    r += 1
    notes = [
        "Budget 2026 (1 Feb 2026) did NOT change slab rates, standard deduction or the rebate. FY 2026-27 uses the same numbers as FY 2025-26.",
        "NEW regime: 0-4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, above 24L 30%. Standard deduction ₹75,000.",
        "Rebate: tax is nil if taxable income ≤ ₹12 lakh (max ₹60,000). Marginal relief: just above ₹12L, tax cannot exceed the income above ₹12L.",
        "OLD regime: 0-2.5L nil, 2.5-5L 5%, 5-10L 20%, above 10L 30%. Standard deduction ₹50,000. Rebate up to ₹12,500 if taxable income ≤ ₹5L (no marginal relief).",
        "4% Health & Education cess on tax. Surcharge (income above ₹50 lakh) is NOT modelled - not relevant for most freshers.",
        "Income-tax Act, 2025 replaced the 1961 Act from 1 April 2026. Rates are unchanged, but section numbers changed, e.g. 80C -> 123, 80D -> 126, 87A -> 156, "
        "standard deduction 16(ia) -> 19 (as reported by the sources below - confirm against the official mapping table). 'Previous year' is now called 'tax year'.",
        "EPF statutory wage ceiling raised from ₹15,000 to ₹25,000 per month by notification S.O. 5109(E) dated 17 Sep 2026 (Code on Social Security, 2020), as reported by AIR News and BDO. Many employers pay PF on full basic anyway; check your payslip.",
        "In the NEW regime, HRA exemption, 80C, 80D and professional tax deduction are not allowed; employer contribution to PF/NPS within limits remains tax-free.",
        "This is an ESTIMATE, not tax advice. Your employer's payroll and your actual ITR may differ.",
    ]
    for n in notes:
        ws[f"A{r}"] = "• " + n
        ws[f"A{r}"].font = f_b
        ws[f"A{r}"].alignment = Alignment(wrap_text=True, vertical="top")
        ws.merge_cells(f"A{r}:H{r}")
        ws.row_dimensions[r].height = 30
        r += 1
    r += 1
    ws[f"A{r}"] = "Sources"
    ws[f"A{r}"].font = f_big
    r += 1
    for s in SOURCES:
        ws[f"A{r}"] = s
        ws[f"A{r}"].font = f_note
        ws[f"A{r}"].alignment = Alignment(wrap_text=True, vertical="top")
        ws.merge_cells(f"A{r}:H{r}")
        ws.row_dimensions[r].height = 26
        r += 1

    ws.column_dimensions["A"].width = 58
    ws.column_dimensions["B"].width = 14
    ws.column_dimensions["C"].width = 16
    ws.column_dimensions["D"].width = 3
    ws.column_dimensions["E"].width = 18
    ws.column_dimensions["F"].width = 15
    ws.column_dimensions["G"].width = 24
    ws.column_dimensions["H"].width = 6
    return ref


def slab_tax(cell, lo, step):
    # Tax = sum over slabs of (income - slab_start) * rate_step, for slabs below income
    return f"SUMPRODUCT(--({cell}>{lo}),({cell}-{lo}),{step})"


# Calculator cell addresses (also used by tests)
CALC = {
    "ctc": "C5", "basic_pct": "C6", "hra_pct": "C7", "rent": "C8", "city": "C9",
    "state": "C10", "emp_pf_in_ctc": "C11", "pf_basis": "C12", "grat_in_ctc": "C13",
    "inv_80c": "C14", "inv_80d": "C15",
    "inhand_new": "C40", "inhand_old": "C41", "tax_new": "C42", "tax_old": "C43",
    "better": "C44", "saving": "C45",
}


def build_calculator():
    wb = Workbook()
    ws = wb.active
    ws.title = "Calculator"
    ws.sheet_properties.tabColor = LIME
    ref = build_rules(wb)
    wb.move_sheet("Calculator", offset=-1)

    banner(ws, "CTC → In-hand Salary Calculator  |  FY 2026-27",
           "First Salary Club (@firstsalary.club) - fill the green cells only. ESTIMATE, NOT TAX ADVICE.",
           "A1:E1")
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 46
    ws.column_dimensions["C"].width = 20
    ws.column_dimensions["D"].width = 3
    ws.column_dimensions["E"].width = 60

    header(ws, 4, "BCE", ["YOUR INPUTS", "Value", "Help"])
    inputs = [
        ("ctc", "Annual CTC (₹)", 600000, INR, "Total CTC from your offer letter (fixed part; exclude variable/joining bonus for a monthly estimate)."),
        ("basic_pct", "Basic salary as % of CTC", 0.50, "0%", "Check your offer letter annexure. Since the new labour codes (21 Nov 2025), many employers keep basic + DA at about 50% of pay; older structures used 35-45%."),
        ("hra_pct", "HRA as % of Basic", 0.50, "0%", "Commonly 40-50% of basic. Set 0% if your offer has no HRA."),
        ("rent", "Rent you pay per month (₹)", 12000, INR, "Used only for the OLD regime HRA exemption. 0 if you live at home."),
        ("city", "City type", "Metro", None, "Metro = Delhi, Mumbai, Kolkata, Chennai only (for HRA). Bengaluru, Hyderabad, Pune = Non-metro."),
        ("state", "State (for professional tax)", "Karnataka", None, "Pick from the list. Edit the PT table on the Rules sheet if needed."),
        ("emp_pf_in_ctc", "Employer PF included in CTC?", "Yes", None, "Most private companies say Yes (it is part of CTC but not paid to you monthly)."),
        ("pf_basis", "PF calculated on", "Full basic", None, "'Capped' = 12% of the statutory ceiling (₹25,000 from 17 Sep 2026 = ₹3,000/month; was ₹15,000). Ceiling is editable on the Rules sheet."),
        ("grat_in_ctc", "Gratuity included in CTC?", "No", None, "If Yes, ~4.81% of basic is set aside (paid only after 5 years)."),
        ("inv_80c", "80C investments per year, excluding PF (₹)", 0, INR, "ELSS, PPF, life insurance premium, tuition fees etc. Your own PF is added automatically."),
        ("inv_80d", "80D health insurance premium per year (₹)", 0, INR, "Premium for self/family (+ parents). Company group insurance does not count."),
    ]
    for key, label, val, fmt, help_ in inputs:
        a = CALC[key]
        row = int(a[1:])
        ws[f"B{row}"] = label
        ws[f"B{row}"].font = f_bb
        ws[a] = val
        ws[a].fill = fill_input
        ws[a].font = f_bb
        ws[a].border = box
        if fmt:
            ws[a].number_format = fmt
        ws[f"E{row}"] = help_
        ws[f"E{row}"].font = f_note
        ws[f"E{row}"].alignment = Alignment(wrap_text=True, vertical="center")
        ws.row_dimensions[row].height = 28

    for cell, opts in ((CALC["city"], '"Metro,Non-metro"'),
                       (CALC["emp_pf_in_ctc"], '"Yes,No"'),
                       (CALC["pf_basis"], '"Full basic,Capped at ceiling"'),
                       (CALC["grat_in_ctc"], '"Yes,No"')):
        dv = DataValidation(type="list", formula1=opts, allow_blank=False)
        ws.add_data_validation(dv)
        dv.add(cell)
    dv = DataValidation(type="list", formula1=ref["pt_state"].replace("Rules!", "Rules!"), allow_blank=False)
    ws.add_data_validation(dv)
    dv.add(CALC["state"])

    C = CALC
    R = ref
    calc_rows = [
        # row, label, formula, note
        (17, "SALARY BREAK-UP (annual)", None, None),
        (18, "Basic salary", f"={C['ctc']}*{C['basic_pct']}", ""),
        (19, "PF wage", f"=IF({C['pf_basis']}=\"Full basic\",C18,MIN(C18,{R['pf_wage_cap']}))", ""),
        (20, "Employer PF (inside CTC)", f"=IF({C['emp_pf_in_ctc']}=\"Yes\",C19*{R['pf_rate']},0)", "Goes to your PF account, not your bank."),
        (21, "Gratuity provision (inside CTC)", f"=IF({C['grat_in_ctc']}=\"Yes\",C18*{R['grat_rate']},0)", ""),
        (22, "Gross salary (taxable salary before exemptions)", f"={C['ctc']}-C20-C21", ""),
        (23, "HRA received", f"=MIN(C18*{C['hra_pct']},C22-C18)", ""),
        (24, "Employee PF (deducted from your salary)", f"=C19*{R['pf_rate']}", "Counts toward 80C in the old regime."),
        (25, "Professional tax", f"=IFERROR(IF(C22/12>=INDEX({R['pt_thr']},MATCH({C['state']},{R['pt_state']},0)),INDEX({R['pt_amt']},MATCH({C['state']},{R['pt_state']},0)),0),0)", ""),
        (26, "HRA exemption (old regime only)", f"=IF({C['rent']}<=0,0,MAX(0,MIN(C23,{C['rent']}*12-{R['hra_rent_excess']}*C18,IF({C['city']}=\"Metro\",{R['hra_metro']},{R['hra_nonmetro']})*C18)))", "Least of: HRA received, rent - 10% basic, 50%/40% of basic."),
        (27, "80C allowed (your PF + investments, capped)", f"=MIN({R['cap_80c']},{C['inv_80c']}+C24)", ""),
        (28, "80D allowed (capped)", f"=MIN({R['cap_80d']},{C['inv_80d']})", ""),
        (30, "NEW REGIME", None, None),
        (31, "Taxable income", f"=MAX(0,C22-{R['std_new']})", "Gross - ₹75,000 standard deduction."),
        (32, "Tax on slabs", "=" + slab_tax("C31", R["new_lo"], R["new_step"]), ""),
        (33, "Less: rebate / marginal relief", f"=IF(C31<={R['reb_new_lim']},MIN(C32,{R['reb_new_max']}),MAX(0,C32-(C31-{R['reb_new_lim']})))", ""),
        (34, "Total tax incl. 4% cess", f"=ROUND((C32-C33)*(1+{R['cess']}),0)", ""),
        (35, "OLD REGIME", None, None),
        (36, "Taxable income", f"=MAX(0,C22-C26-{R['std_old']}-C25-C27-C28)", "Gross - HRA exemption - ₹50,000 - PT - 80C - 80D."),
        (37, "Tax on slabs", "=" + slab_tax("C36", R["old_lo"], R["old_step"]), ""),
        (38, "Total tax incl. 4% cess", f"=ROUND((C37-IF(C36<={R['reb_old_lim']},MIN(C37,{R['reb_old_max']}),0))*(1+{R['cess']}),0)", "After rebate (if taxable ≤ ₹5L)."),
    ]
    for row, label, formula, note in calc_rows:
        if formula is None:
            header(ws, row, "BCE", [label, "", ""])
            continue
        ws[f"B{row}"] = label
        ws[f"B{row}"].font = f_b
        ws[f"C{row}"] = formula
        ws[f"C{row}"].number_format = INR
        ws[f"C{row}"].font = f_b
        ws[f"C{row}"].fill = fill_light
        ws[f"C{row}"].border = box
        if note:
            ws[f"E{row}"] = note
            ws[f"E{row}"].font = f_note

    # Results block
    header(ws, 39, "BCE", ["YOUR RESULT", "", ""])
    results = [
        ("inhand_new", "Monthly in-hand - NEW regime", "=ROUND((C22-C24-C25-C34)/12,0)"),
        ("inhand_old", "Monthly in-hand - OLD regime", "=ROUND((C22-C24-C25-C38)/12,0)"),
        ("tax_new", "Annual tax - NEW regime", "=C34"),
        ("tax_old", "Annual tax - OLD regime", "=C38"),
        ("better", "Better regime for you", "=IF(C34<=C38,\"NEW regime\",\"OLD regime\")"),
        ("saving", "You save per year by choosing it", "=ABS(C38-C34)"),
    ]
    for key, label, formula in results:
        a = C[key]
        row = int(a[1:])
        ws[f"B{row}"] = label
        ws[f"B{row}"].font = f_big
        ws[a] = formula
        ws[a].font = Font(name=FONT, size=14, bold=True, color=INDIGO)
        ws[a].fill = fill_lime
        ws[a].border = box
        ws[a].alignment = Alignment(horizontal="right")
        if key != "better":
            ws[a].number_format = INR
        ws.row_dimensions[row].height = 24
    ws["E40"] = "In-hand = Gross - your PF - professional tax - income tax, divided by 12."
    ws["E41"] = "80C investments you make yourself are not deducted here (they come from your pocket)."
    ws["E44"] = "Same tax? The new regime is the default - no paperwork needed."
    for c in ("E40", "E41", "E44"):
        ws[c].font = f_note
        ws[c].alignment = Alignment(wrap_text=True)

    ws.merge_cells("B47:E50")
    ws["B47"] = ("DISCLAIMER: This calculator is an ESTIMATE, NOT TAX ADVICE. It assumes a resident individual "
                 "below 60 with only salary income for the full year, and does not model surcharge, variable pay, "
                 "perquisites, NPS, home loan interest or other income. Rules: FY 2026-27 under the Income-tax Act, 2025 "
                 "(see Rules sheet for sources). Check with your employer's payroll team or a qualified CA before acting.")
    ws["B47"].font = Font(name=FONT, size=9, color=WHITE, bold=True)
    ws["B47"].fill = PatternFill("solid", fgColor=CORAL)
    ws["B47"].alignment = Alignment(wrap_text=True, vertical="center", indent=1)
    ws["B52"] = "Made by First Salary Club - @firstsalary.club. Free to use; please do not resell."
    ws["B52"].font = f_note
    ws.freeze_panes = "A4"
    ws.sheet_view.showGridLines = False

    path = os.path.join(OUT_FREE, "ctc-to-inhand-calculator.xlsx")
    wb.save(path)
    return path


# ---------------------------------------------------------------------------
# 2. Budget sheet
# ---------------------------------------------------------------------------
def build_budget():
    wb = Workbook()
    ws = wb.active
    ws.title = "Budget"
    ws.sheet_properties.tabColor = LIME
    ws.sheet_view.showGridLines = False
    banner(ws, "My First Salary Budget", "50 / 30 / 20 plan - fill the green cells every month. First Salary Club (@firstsalary.club)", "A1:F1")
    for col, w in zip("ABCDEF", (3, 34, 16, 16, 16, 40)):
        ws.column_dimensions[col].width = w

    ws["B4"] = "Monthly in-hand salary (₹)"
    ws["C4"] = 35000
    ws["B5"] = "Other monthly income (₹)"
    ws["C5"] = 0
    ws["B6"] = "Total monthly income"
    ws["C6"] = "=C4+C5"
    for r in (4, 5):
        ws[f"C{r}"].fill = fill_input
    for r in (4, 5, 6):
        ws[f"B{r}"].font = f_bb
        ws[f"C{r}"].font = f_bb
        ws[f"C{r}"].number_format = INR
        ws[f"C{r}"].border = box
    ws["C6"].fill = fill_lime
    ws["F4"] = "Use your actual credited salary, not CTC. Try the free CTC calculator."
    ws["F4"].font = f_note

    header(ws, 8, "BCDEF", ["Category", "Planned (₹)", "Actual (₹)", "Difference", "Tip"])
    groups = [
        ("NEEDS (target 50%)", [
            ("Rent / PG / hostel", 9000, "Aim to keep rent under ~30% of in-hand."),
            ("Groceries & food at home", 4000, ""),
            ("Commute / fuel", 1500, ""),
            ("Phone + internet", 600, ""),
            ("Electricity, water, gas", 800, ""),
            ("Health / term insurance premium", 500, "A small personal health cover is worth it even with company cover."),
            ("Loan EMI (education loan etc.)", 0, "Never miss an EMI - it hits your credit score."),
        ]),
        ("WANTS (target 30%)", [
            ("Eating out & ordering in", 2500, "The #1 leak for freshers. Track it weekly."),
            ("Shopping & clothes", 2000, ""),
            ("OTT / subscriptions", 400, "Cancel what you have not used in 30 days."),
            ("Weekend trips & outings", 2000, ""),
            ("Gifts / sending home", 2000, "Money sent to family can also go in Needs if it is fixed."),
            ("Hobbies & learning", 800, ""),
        ]),
        ("SAVINGS & INVESTING (target 20%)", [
            ("Emergency fund (savings / liquid fund)", 3000, "Build this first - see target below."),
            ("SIP - index / mutual fund", 2500, "Start small, increase with every hike."),
            ("Other (RD, PPF, goal fund)", 1400, ""),
        ]),
    ]
    r = 9
    group_rows = {}
    for gname, items in groups:
        ws[f"B{r}"] = gname
        ws[f"B{r}"].font = Font(name=FONT, size=11, bold=True, color=INDIGO)
        for col in "BCDEF":
            ws[f"{col}{r}"].fill = PatternFill("solid", fgColor="E7E9F3")
        r += 1
        first = r
        for name, planned, tip in items:
            ws[f"B{r}"] = name
            ws[f"C{r}"] = planned
            ws[f"D{r}"] = None
            ws[f"E{r}"] = f'=IF(D{r}="","",C{r}-D{r})'
            ws[f"F{r}"] = tip
            ws[f"F{r}"].font = f_note
            for col in "BCDE":
                ws[f"{col}{r}"].font = f_b
                ws[f"{col}{r}"].border = box
            for col in "CDE":
                ws[f"{col}{r}"].number_format = INR
            ws[f"C{r}"].fill = fill_input
            ws[f"D{r}"].fill = fill_input
            r += 1
        last = r - 1
        ws[f"B{r}"] = "Subtotal"
        ws[f"C{r}"] = f"=SUM(C{first}:C{last})"
        ws[f"D{r}"] = f"=SUM(D{first}:D{last})"
        ws[f"E{r}"] = f"=C{r}-D{r}"
        for col in "BCDE":
            ws[f"{col}{r}"].font = f_bb
            ws[f"{col}{r}"].border = box
        for col in "CDE":
            ws[f"{col}{r}"].number_format = INR
        group_rows[gname.split(" ")[0]] = r
        r += 2

    # Summary 50/30/20
    s = r
    header(ws, s, "BCDEF", ["50/30/20 check", "Target (₹)", "Planned (₹)", "Actual (₹)", "Planned % of income"])
    split = [("Needs", 0.50, group_rows["NEEDS"]), ("Wants", 0.30, group_rows["WANTS"]),
             ("Savings", 0.20, group_rows["SAVINGS"])]
    for i, (name, pct, gr) in enumerate(split):
        rr = s + 1 + i
        ws[f"B{rr}"] = f"{name} ({int(pct*100)}%)"
        ws[f"C{rr}"] = f"=$C$6*{pct}"
        ws[f"D{rr}"] = f"=C{gr}"
        ws[f"E{rr}"] = f"=D{gr}"
        ws[f"F{rr}"] = f"=IF($C$6=0,0,D{rr}/$C$6)"
        for col in "BCDEF":
            ws[f"{col}{rr}"].font = f_bb
            ws[f"{col}{rr}"].border = box
        for col in "CDE":
            ws[f"{col}{rr}"].number_format = INR
        ws[f"F{rr}"].number_format = PCT
    rr = s + 4
    ws[f"B{rr}"] = "Left over / (overspent)"
    ws[f"D{rr}"] = f"=C6-SUM(D{s+1}:D{s+3})"
    ws[f"E{rr}"] = f"=C6-SUM(E{s+1}:E{s+3})"
    for col in "BDE":
        ws[f"{col}{rr}"].font = f_bb
        ws[f"{col}{rr}"].border = box
    ws[f"D{rr}"].number_format = INR
    ws[f"E{rr}"].number_format = INR
    # green/coral highlighting for savings meeting target and overspend
    ws.conditional_formatting.add(f"D{s+3}", FormulaRule(formula=[f"D{s+3}>=C{s+3}"], fill=fill_green))
    ws.conditional_formatting.add(f"D{s+3}", FormulaRule(formula=[f"D{s+3}<C{s+3}"], fill=fill_coral))
    ws.conditional_formatting.add(f"D{rr}:E{rr}", FormulaRule(formula=[f"D{rr}<0"], fill=fill_coral))
    summary_start = s

    # Emergency fund
    e = s + 7
    header(ws, e, "BCF", ["Emergency fund", "Value", "Notes"])
    ef = [
        ("Months of expenses to keep", 6, None, "3 months minimum; 6 is safer for a first job."),
        ("Monthly essential expenses (Needs)", f"=C{group_rows['NEEDS']}", INR, "Pulled from your Needs subtotal."),
        ("Emergency fund TARGET", f"=C{e+1}*C{e+2}", INR, "Keep it in a savings account / liquid fund, not stocks."),
        ("Already saved", 0, INR, ""),
        ("Monthly contribution", f"=C{group_rows['SAVINGS']-3}", INR, "From the Emergency fund line above."),
        ("Months to reach target", f'=IF(C{e+5}<=0,"Add a contribution",MAX(0,ROUNDUP((C{e+3}-C{e+4})/C{e+5},0)))', "0", ""),
    ]
    for i, (label, val, fmt, note) in enumerate(ef):
        rr = e + 1 + i
        ws[f"B{rr}"] = label
        ws[f"C{rr}"] = val
        ws[f"F{rr}"] = note
        ws[f"F{rr}"].font = f_note
        ws[f"B{rr}"].font = f_b
        ws[f"C{rr}"].font = f_bb
        ws[f"C{rr}"].border = box
        if fmt:
            ws[f"C{rr}"].number_format = fmt
        if isinstance(val, (int, float)):
            ws[f"C{rr}"].fill = fill_input
    ws[f"C{e+3}"].fill = fill_lime

    # SIP projection
    p = e + 9
    header(ws, p, "BCF", ["SIP projection (illustration only)", "Value", "Notes"])
    sip = [
        ("Monthly SIP amount", f"=C{group_rows['SAVINGS']-2}", INR, "From the SIP line above."),
        ("Assumed yearly return", 0.10, "0%", "An assumption, NOT a promise. Equity returns vary and can be negative."),
        ("Invested for (years)", 10, "0", ""),
        ("Total you invest", f"=C{p+1}*12*C{p+3}", INR, ""),
        ("Estimated value at the end", f"=FV(C{p+2}/12,C{p+3}*12,-C{p+1},0,1)", INR, "Monthly compounding; SIP at the start of each month. Step up your SIP with every hike to do better."),
    ]
    for i, (label, val, fmt, note) in enumerate(sip):
        rr = p + 1 + i
        ws[f"B{rr}"] = label
        ws[f"C{rr}"] = val
        ws[f"F{rr}"] = note
        ws[f"F{rr}"].font = f_note
        ws[f"B{rr}"].font = f_b
        ws[f"C{rr}"].font = f_bb
        ws[f"C{rr}"].border = box
        ws[f"C{rr}"].number_format = fmt
        if isinstance(val, (int, float)):
            ws[f"C{rr}"].fill = fill_input
    ws[f"C{p+5}"].fill = fill_lime

    d = p + 8
    ws.merge_cells(f"B{d}:F{d+1}")
    ws[f"B{d}"] = ("Note: this is a personal budgeting tool, not investment advice. Mutual fund investments are subject to "
                   "market risk; past returns do not guarantee future returns.")
    ws[f"B{d}"].font = f_note
    ws[f"B{d}"].alignment = Alignment(wrap_text=True, vertical="top")

    # Charts
    pie = PieChart()
    pie.title = "Planned split"
    pie.add_data(Reference(ws, min_col=4, min_row=summary_start + 1, max_row=summary_start + 3), titles_from_data=False)
    pie.set_categories(Reference(ws, min_col=2, min_row=summary_start + 1, max_row=summary_start + 3))
    pie.dataLabels = DataLabelList()
    pie.dataLabels.showPercent = True
    pie.height, pie.width = 7.5, 10
    from openpyxl.chart.series import DataPoint
    for idx, colr in enumerate((INDIGO, CORAL, GREEN)):
        pt = DataPoint(idx=idx)
        pt.graphicalProperties.solidFill = colr
        pie.series[0].dPt.append(pt)
    ws.add_chart(pie, "H4")

    bar = BarChart()
    bar.type = "col"
    bar.title = "Target vs Planned vs Actual"
    bar.add_data(Reference(ws, min_col=3, max_col=5, min_row=summary_start, max_row=summary_start + 3), titles_from_data=True)
    bar.set_categories(Reference(ws, min_col=2, min_row=summary_start + 1, max_row=summary_start + 3))
    bar.height, bar.width = 7.5, 14
    for sr, colr in zip(bar.series, (INDIGO, LIME, CORAL)):
        sr.graphicalProperties.solidFill = colr
        sr.graphicalProperties.line.solidFill = colr
    ws.add_chart(bar, "H21")

    # Tracker sheet: 12-month log
    t = wb.create_sheet("12-month tracker")
    t.sheet_view.showGridLines = False
    banner(t, "12-Month Savings Tracker", "Log what you actually saved each month. Watch the line go up.", "A1:G1")
    header(t, 4, "BCDEFG", ["Month", "In-hand (₹)", "Spent (₹)", "Saved (₹)", "Savings rate", "Cumulative saved (₹)"])
    months = ["Month 1", "Month 2", "Month 3", "Month 4", "Month 5", "Month 6",
              "Month 7", "Month 8", "Month 9", "Month 10", "Month 11", "Month 12"]
    for i, m in enumerate(months):
        rr = 5 + i
        t[f"B{rr}"] = m
        t[f"C{rr}"] = None
        t[f"D{rr}"] = None
        t[f"E{rr}"] = f"=IF(C{rr}=\"\",\"\",C{rr}-D{rr})"
        t[f"F{rr}"] = f"=IF(OR(C{rr}=\"\",C{rr}=0),\"\",E{rr}/C{rr})"
        t[f"G{rr}"] = f"=SUM($E$5:E{rr})"
        for col in "BCDEFG":
            t[f"{col}{rr}"].font = f_b
            t[f"{col}{rr}"].border = box
        for col in "CDEG":
            t[f"{col}{rr}"].number_format = INR
        t[f"F{rr}"].number_format = PCT
        t[f"C{rr}"].fill = fill_input
        t[f"D{rr}"].fill = fill_input
    for col, w in zip("ABCDEFG", (3, 14, 16, 16, 16, 14, 22)):
        t.column_dimensions[col].width = w
    line = BarChart()
    line.title = "Saved each month"
    line.add_data(Reference(t, min_col=5, min_row=4, max_row=16), titles_from_data=True)
    line.set_categories(Reference(t, min_col=2, min_row=5, max_row=16))
    line.series[0].graphicalProperties.solidFill = GREEN
    line.height, line.width = 7.5, 16
    t.add_chart(line, "I4")

    path = os.path.join(OUT_FREE, "first-salary-budget-sheet.xlsx")
    wb.save(path)
    return path


if __name__ == "__main__":
    print(build_calculator())
    print(build_budget())
