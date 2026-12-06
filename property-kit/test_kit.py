"""Recalculate the sample workbook and compare it with figures worked out independently in Python."""
import json, subprocess, sys
from collections import defaultdict
from pathlib import Path
from openpyxl import load_workbook
import build_kit as k

RECALC = Path("/root/.claude/skills/synced/4a7a6c9a-b4b2-42fe-943a-a0b5bb9bb9d7_598081f9-bdac-4297-990f-a0ed6d0c6f03/xlsx/scripts/recalc.py")
k.build()  # fills in the row map
dist = Path(__file__).parent / "dist"
fails = []

def check(name, got, want, tol=0.005):
    ok = (abs((got or 0) - want) <= tol) if isinstance(want, (int, float)) else got == want
    if not ok:
        fails.append(f"{name}: got {got!r}, want {want!r}")

for f in ("Property-Investor-Kit-v0.1-blank.xlsx", "Property-Investor-Kit-v0.1-sample.xlsx"):
    out = json.loads(subprocess.run([sys.executable, str(RECALC), str(dist / f), "120"], capture_output=True, text=True).stdout)
    print(f, {x: out.get(x) for x in ("status", "total_formulas", "total_errors", "not_computed", "error")})
    if out.get("status") != "success":
        fails.append(f"{f}: recalc {out}")

wb = load_workbook(dist / "Property-Investor-Kit-v0.1-sample.xlsx", data_only=True)
t, ys, pack, cb = wb["Transactions"], wb["Year Summary"], wb["Accountant Pack"], wb["Cost Base"]
types = {c[0]: c[1] for c in k.CATEGORIES}
props = [k.P1, k.P2]
col = {k.P1: "B", k.P2: "C"}
exp = defaultdict(float)          # (property, category) -> net amount in the category's natural direction
attention = noref = 0
for i, (d, prop, desc, mi, mo, override, suggest) in enumerate(k.SAMPLE_TX):
    r = k.TX_FIRST + i
    check(f"suggestion row {r} '{desc}'", t[f"F{r}"].value, suggest)
    final = override or suggest
    check(f"final row {r}", t[f"H{r}"].value, final)
    sign = 1 if types[final] == "Income" else -1
    exp[(prop, final)] += sign * ((mi or 0) - (mo or 0))
    want_check = "Money in on an expense: refund or tenant payment?" if (mi and types[final] == "Expense") else "OK"
    check(f"check row {r}", t[f"J{r}"].value, want_check)
    attention += want_check != "OK"
    noref += (mo is not None) and (i % 5 == 4)

setup_fig = {k.P1: {"Borrowing expenses": 240, "Capital allowances (depreciation on plant)": 1850, "Capital works deductions": 4200},
             k.P2: {"Borrowing expenses": 0, "Capital allowances (depreciation on plant)": 0, "Capital works deductions": 0}}
S = k.SUMMARY
gross, total_exp = {}, {}
for p in props:
    c = col[p]
    gross[p] = sum(exp[(p, n)] for n, _, _ in k.INCOME_CATS)
    for n, row in S["income"].items():
        check(f"{p} {n}", ys[f"{c}{row}"].value, exp[(p, n)])
    te = 0
    for n, src in k.EXPENSE_LINES:
        want = exp[(p, n)] if src == "tx" else setup_fig[p][n]
        te += want
        check(f"{p} {n}", ys[f"{c}{S['expense'][n]}"].value, want)
    total_exp[p] = te
    check(f"{p} gross", ys[f"{c}{S['gross']}"].value, gross[p])
    check(f"{p} total expenses", ys[f"{c}{S['total_exp']}"].value, te)
    check(f"{p} net", ys[f"{c}{S['net']}"].value, gross[p] - te)
    for n, row in S["other"].items():
        check(f"{p} other {n}", ys[f"{c}{row}"].value, exp[(p, n)])
check("unused property net", ys[f"D{S['net']}"].value, 0)
check("all net", ys[f"E{S['net']}"].value, sum(gross[p] - total_exp[p] for p in props))

# owner shares
shares = {"Owner A": {k.P1: .5, k.P2: 1.0}, "Owner B": {k.P1: .5, k.P2: 0.0}}
for i, (owner, sh) in enumerate(shares.items()):
    net_row = S["owner_first"] + 3 * i + 2
    want = sum((gross[p] - total_exp[p]) * sh[p] for p in props)
    check(f"{owner} net share", ys[f"E{net_row}"].value, want)
    check(f"{owner} label", ys[f"A{net_row}"].value, f"{owner}: share of net rental income or loss")

# cash view: latest entry 28 Sep 2026 -> (28 Sep - 1 Jul + 1)/7 weeks
weeks = 90 / 7
cash = sum(gross[p] - (total_exp[p] - sum(setup_fig[p].values())) for p in props)
check("weeks", ys[f"E{S['weeks']}"].value, weeks, 1e-6)
check("per week", ys[f"E{S['per_week']}"].value, cash / weeks)
check("pack attention", pack[f"B{S['pack_attention']}"].value, attention)
check("pack no ref", pack[f"B{S['pack_noref']}"].value, noref)
check("cost base P1", cb["C5"].value, 620000 + 23200 + 1650 + 1850)
check("cost base P2", cb["C6"].value, 890000)
check("setup share check", wb["Setup"][f"B{k.SETUP_OWNER_TOTAL_ROW+1}"].value, "OK")

print("Start Here:", [c.value for c in wb["Start Here"]["B"] if c.value and "So far" in str(c.value)])
for p in props:
    print(p, "gross", round(gross[p], 2), "expenses", round(total_exp[p], 2), "net", round(gross[p] - total_exp[p], 2))
print("FAILURES:" if fails else "ALL CHECKS PASSED")
for f in fails:
    print(" -", f)
sys.exit(1 if fails else 0)
