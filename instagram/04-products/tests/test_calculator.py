#!/usr/bin/env python3
"""Independent check of free/ctc-to-inhand-calculator.xlsx.

1. Re-implements the FY 2026-27 rules in plain Python (no shared formulas).
2. Writes test inputs into copies of the workbook, recalculates them with
   LibreOffice headless, and compares the spreadsheet results.

Run:  python3 tests/test_calculator.py
"""
import os, shutil, subprocess, sys, tempfile
from openpyxl import load_workbook

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
XLSX = os.path.join(ROOT, "free", "ctc-to-inhand-calculator.xlsx")
sys.path.insert(0, ROOT)
from build_xlsx import CALC  # cell addresses only

PT = {"Karnataka": (2400, 25000), "Maharashtra": (2500, 10001), "Delhi": (0, 0), "Tamil Nadu": (2500, 21001)}


def slab(income, slabs):
    tax = 0.0
    for i, (lo, rate) in enumerate(slabs):
        hi = slabs[i + 1][0] if i + 1 < len(slabs) else float("inf")
        if income > lo:
            tax += (min(income, hi) - lo) * rate
    return tax


def reference(ctc, basic_pct=0.50, hra_pct=0.50, rent=0, metro=True, state="Karnataka",
              emp_pf_in_ctc=True, pf_full=True, grat=False, inv80c=0, inv80d=0):
    basic = ctc * basic_pct
    pf_wage = basic if pf_full else min(basic, 300000)
    er_pf = 0.12 * pf_wage if emp_pf_in_ctc else 0
    gratuity = 0.0481 * basic if grat else 0
    gross = ctc - er_pf - gratuity
    hra = min(basic * hra_pct, gross - basic)
    ee_pf = 0.12 * pf_wage
    amt, thr = PT[state]
    pt = amt if gross / 12 >= thr else 0
    # NEW regime
    ti_new = max(0, gross - 75000)
    t = slab(ti_new, [(0, 0), (400000, .05), (800000, .10), (1200000, .15), (1600000, .20), (2000000, .25), (2400000, .30)])
    if ti_new <= 1200000:
        t = 0
    else:
        t = min(t, ti_new - 1200000)  # marginal relief
    tax_new = round(t * 1.04)
    # OLD regime
    hra_ex = 0 if rent <= 0 else max(0, min(hra, rent * 12 - 0.10 * basic, (0.5 if metro else 0.4) * basic))
    ded80c = min(150000, inv80c + ee_pf)
    ti_old = max(0, gross - hra_ex - 50000 - pt - ded80c - min(75000, inv80d))
    t = slab(ti_old, [(0, 0), (250000, .05), (500000, .20), (1000000, .30)])
    if ti_old <= 500000:
        t = max(0, t - 12500)
    tax_old = round(t * 1.04)
    return {
        "inhand_new": round((gross - ee_pf - pt - tax_new) / 12),
        "inhand_old": round((gross - ee_pf - pt - tax_old) / 12),
        "tax_new": tax_new, "tax_old": tax_old,
    }


CASES = [
    # name, kwargs for reference, cell overrides
    ("₹4L", dict(ctc=400000, rent=8000, metro=False, state="Karnataka"),
     {"ctc": 400000, "rent": 8000, "city": "Non-metro", "state": "Karnataka"}),
    ("₹6L", dict(ctc=600000, rent=12000, metro=False, state="Karnataka"),
     {"ctc": 600000, "rent": 12000, "city": "Non-metro", "state": "Karnataka"}),
    ("₹12L", dict(ctc=1200000, rent=20000, metro=True, state="Maharashtra", inv80c=50000, inv80d=10000),
     {"ctc": 1200000, "rent": 20000, "city": "Metro", "state": "Maharashtra", "inv_80c": 50000, "inv_80d": 10000}),
    ("₹18L", dict(ctc=1800000, rent=30000, metro=True, state="Maharashtra", inv80c=100000, inv80d=25000),
     {"ctc": 1800000, "rent": 30000, "city": "Metro", "state": "Maharashtra", "inv_80c": 100000, "inv_80d": 25000}),
    ("₹14L capped PF, Delhi", dict(ctc=1400000, rent=0, state="Delhi", pf_full=False),
     {"ctc": 1400000, "rent": 0, "state": "Delhi", "pf_basis": "Capped at ceiling"}),
]


def recalc(path, outdir):
    subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx", "--outdir", outdir, path],
                   check=True, capture_output=True, timeout=180)
    return os.path.join(outdir, os.path.basename(path))


def main():
    tmp = tempfile.mkdtemp()
    out = os.path.join(tmp, "out")
    os.makedirs(out)
    ok = True
    rows = []
    for i, (name, kw, cells) in enumerate(CASES):
        wb = load_workbook(XLSX)
        ws = wb["Calculator"]
        for k, v in cells.items():
            ws[CALC[k]] = v
        src = os.path.join(tmp, f"case{i}.xlsx")
        wb.save(src)
        res = load_workbook(recalc(src, out), data_only=True)["Calculator"]
        got = {k: res[CALC[k]].value for k in ("inhand_new", "inhand_old", "tax_new", "tax_old")}
        exp = reference(**kw)
        match = all(abs((got[k] or 0) - exp[k]) <= 1 for k in exp)
        ok &= match
        rows.append((name, got, exp, res[CALC["better"]].value, match))
    print(f"{'Case':<24}{'In-hand new':>12}{'In-hand old':>12}{'Tax new':>10}{'Tax old':>10}  Better      Match")
    for name, got, exp, better, match in rows:
        print(f"{name:<24}{got['inhand_new']:>12,}{got['inhand_old']:>12,}{got['tax_new']:>10,}{got['tax_old']:>10,}  {better:<11} {'OK' if match else 'MISMATCH ' + str(exp)}")
    shutil.rmtree(tmp, ignore_errors=True)
    print("ALL MATCH" if ok else "FAILURES")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
