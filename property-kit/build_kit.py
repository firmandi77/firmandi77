"""Generate the Property Investor Record-Keeping Kit workbook (prototype v0.1).

Usage: python build_kit.py            -> writes dist/*-blank.xlsx and dist/*-sample.xlsx

The workbook is generated from this script so the Excel file can be rebuilt
identically each financial year. Formulas use only Excel-2007-era functions so
the same file imports into Google Sheets.
"""
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

VERSION = "0.1 prototype"
VERSION_DATE = "6 December 2026"
FONT = "Arial"

# ---- layout constants -------------------------------------------------------
SETUP_PROP_ROWS = [10, 11, 12]          # three properties
SETUP_OWNER_ROWS = [17, 18, 19, 20]     # four owners
SETUP_OWNER_TOTAL_ROW = 21
TX_FIRST, TX_LAST = 6, 1005             # transaction rows
CB_FIRST, CB_LAST = 12, 211             # cost base rows
KW_FIRST, KW_LAST = 6, 105              # keyword rows on Rules
CAT_FIRST = 6                           # first category row on Rules
PROP_COLS = ["B", "C", "D"]             # property columns on summary sheets

NEEDS = "Needs your decision"

# (category, type, line on the ATO rental schedule / where it goes)
INCOME_CATS = [
    ("Rent received", "Income", "Rental income"),
    ("Other rental income", "Income", "Other rental related income"),
]
# Expense lines in rental schedule order. source: "tx" = from Transactions,
# otherwise the Setup column holding the yearly figure.
EXPENSE_LINES = [
    ("Advertising for tenants", "tx"),
    ("Body corporate fees and charges", "tx"),
    ("Borrowing expenses", "J"),
    ("Cleaning", "tx"),
    ("Council rates", "tx"),
    ("Capital allowances (depreciation on plant)", "H"),
    ("Gardening and lawn mowing", "tx"),
    ("Insurance", "tx"),
    ("Interest on loans", "tx"),
    ("Land tax", "tx"),
    ("Legal expenses", "tx"),
    ("Pest control", "tx"),
    ("Property agent fees and commission", "tx"),
    ("Repairs and maintenance", "tx"),
    ("Capital works deductions", "I"),
    ("Stationery, telephone and postage", "tx"),
    ("Travel expenses", "tx"),
    ("Water charges", "tx"),
    ("Sundry rental expenses", "tx"),
]
OTHER_CATS = [
    ("Payment to owner", "Not counted", "Transfer of your own money. Not income or an expense."),
    ("Loan principal", "Not counted", "Not deductible. Only the interest is an expense."),
    ("Capital item (not claimed here)", "Not counted",
     "Improvements and new assets. Record in Cost Base or your depreciation schedule."),
    ("Private or not claimable", "Not counted", "Left out of the summary."),
    (NEEDS, "Not counted", "A person needs to choose the category."),
]
CATEGORIES = (
    INCOME_CATS
    + [(name, "Expense", name) for name, src in EXPENSE_LINES if src == "tx"]
    + OTHER_CATS
)
CAT_LAST = CAT_FIRST + len(CATEGORIES) - 1

# Keyword -> suggested category. The LAST matching row wins, so broad words go
# first and specific or "stop and think" words go last.
KEYWORDS = [
    ("rent", "Rent received"),
    ("rates", "Council rates"),
    ("council", "Council rates"),
    ("water", "Water charges"),
    ("management fee", "Property agent fees and commission"),
    ("commission", "Property agent fees and commission"),
    ("letting fee", "Property agent fees and commission"),
    ("lease renewal", "Property agent fees and commission"),
    ("admin fee", "Property agent fees and commission"),
    ("statement fee", "Property agent fees and commission"),
    ("advertis", "Advertising for tenants"),
    ("marketing", "Advertising for tenants"),
    ("strata", "Body corporate fees and charges"),
    ("body corporate", "Body corporate fees and charges"),
    ("owners corp", "Body corporate fees and charges"),
    ("insurance", "Insurance"),
    ("land tax", "Land tax"),
    ("interest", "Interest on loans"),
    ("repair", "Repairs and maintenance"),
    ("maintenance", "Repairs and maintenance"),
    ("plumb", "Repairs and maintenance"),
    ("electric", "Repairs and maintenance"),
    ("handyman", "Repairs and maintenance"),
    ("locksmith", "Repairs and maintenance"),
    ("glazier", "Repairs and maintenance"),
    ("leak", "Repairs and maintenance"),
    ("smoke alarm", "Repairs and maintenance"),
    ("clean", "Cleaning"),
    ("garden", "Gardening and lawn mowing"),
    ("lawn", "Gardening and lawn mowing"),
    ("mow", "Gardening and lawn mowing"),
    ("pest", "Pest control"),
    ("termite", "Pest control"),
    ("legal", "Legal expenses"),
    ("tribunal", "Legal expenses"),
    ("ncat", "Legal expenses"),
    ("vcat", "Legal expenses"),
    ("postage", "Stationery, telephone and postage"),
    ("stationery", "Stationery, telephone and postage"),
    ("bank fee", "Sundry rental expenses"),
    ("sundry", "Sundry rental expenses"),
    ("electricity", "Sundry rental expenses"),
    ("principal", "Loan principal"),
    ("payment to owner", "Payment to owner"),
    ("owner payment", "Payment to owner"),
    ("paid to owner", "Payment to owner"),
    ("transfer to owner", "Payment to owner"),
    ("disbursement", "Payment to owner"),
    # Words that often mean an improvement, not a repair: force a decision.
    ("loan establishment", NEEDS),
    ("installat", NEEDS),
    ("installed", NEEDS),
    ("install new", NEEDS),
    ("supply and install", NEEDS),
    ("replace", NEEDS),
    ("renovat", NEEDS),
    ("upgrade", NEEDS),
]
assert len(KEYWORDS) <= KW_LAST - KW_FIRST + 1
assert all(cat in {c[0] for c in CATEGORIES} for _, cat in KEYWORDS)

COST_BASE_TYPES = [
    "Purchase price", "Stamp duty", "Legal and conveyancing",
    "Inspection or buyer's agent", "Capital improvement", "Selling cost", "Other",
]

# ---- styles -----------------------------------------------------------------
NAVY = "1F3864"
F_BASE = Font(name=FONT, size=10)
F_BOLD = Font(name=FONT, size=10, bold=True)
F_TITLE = Font(name=FONT, size=16, bold=True, color=NAVY)
F_SUB = Font(name=FONT, size=11, bold=True, color=NAVY)
F_HEAD = Font(name=FONT, size=10, bold=True, color="FFFFFF")
F_INPUT = Font(name=FONT, size=10, color="0000FF")
F_LINK = Font(name=FONT, size=10, color="008000")
F_EXAMPLE = Font(name=FONT, size=10, italic=True, color="808080")
F_NOTE = Font(name=FONT, size=9, italic=True, color="595959")
FILL_HEAD = PatternFill("solid", fgColor=NAVY)
FILL_INPUT = PatternFill("solid", fgColor="FFF9C4")
FILL_TOTAL = PatternFill("solid", fgColor="E7ECF4")
FILL_WARN = PatternFill("solid", fgColor="FCE4D6")
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")
MONEY = '$#,##0.00;-$#,##0.00;"-"'
PCT = "0.0%"
DATE = "dd/mm/yyyy"

def tx(col):
    return f"Transactions!${col}${TX_FIRST}:${col}${TX_LAST}"


def put(ws, ref, value, font=F_BASE, fmt=None, fill=None, align=None, border=False):
    c = ws[ref]
    c.value = value
    c.font = font
    if fmt:
        c.number_format = fmt
    if fill:
        c.fill = fill
    if align:
        c.alignment = align
    if border:
        c.border = BORDER
    return c


def header_row(ws, row, labels, start_col=1):
    for i, label in enumerate(labels):
        c = ws.cell(row=row, column=start_col + i, value=label)
        c.font, c.fill, c.border = F_HEAD, FILL_HEAD, BORDER
        c.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[row].height = 42


def input_cell(ws, ref, fmt=None, value=None):
    return put(ws, ref, value, font=F_INPUT, fmt=fmt, fill=FILL_INPUT, border=True)


def widths(ws, mapping):
    for col, w in mapping.items():
        ws.column_dimensions[col].width = w


# ---- sheets -----------------------------------------------------------------
def build_start(wb):
    ws = wb.active
    ws.title = "Start Here"
    ws.sheet_view.showGridLines = False
    widths(ws, {"A": 3, "B": 110})
    put(ws, "B1", "Property Investor Record-Keeping Kit", F_TITLE)
    put(ws, "B2", f"Version {VERSION}, {VERSION_DATE}. For Australian residential rental properties.", F_NOTE)
    lines = [
        ("What this is", None),
        ("One workbook that turns your property manager's statements and your own bills into a "
         "year-end summary in the order of the ATO rental schedule, split by owner, with a one-page "
         "pack for your accountant.", None),
        ("Who it is for", None),
        ("Owners of one to three Australian rental properties who do their own record keeping.", None),
        ("Your first 10 minutes", None),
        ("1. Open Setup. Type the financial year, a nickname for your property and each owner's share.", None),
        ("2. Open Transactions. Paste one month of lines from your agent's statement: date, description, "
         "money in or money out.", None),
        ("3. Pick the property on each row. The category is suggested for you. Fix any row marked in orange.", None),
        ("4. Come back here. The line below shows what the property is costing or earning you each week.", None),
        ("Your result so far", None),
    ]
    row = 4
    for text, _ in lines:
        is_head = len(text) < 30
        put(ws, f"B{row}", text, F_SUB if is_head else F_BASE, align=WRAP)
        row += 1
    result_row = row
    ys = "'Year Summary'"
    put(ws, f"B{result_row}",
        f'=IF({ys}!E{SUMMARY["weeks"]}=0,"Add your first month in Transactions to see this.",'
        f'IF({ys}!E{SUMMARY["per_week"]}<0,'
        f'"So far this year your rental is costing you about $"&TEXT(-{ys}!E{SUMMARY["per_week"]},"#,##0")&" a week, before tax and loan principal.",'
        f'"So far this year your rental is earning you about $"&TEXT({ys}!E{SUMMARY["per_week"]},"#,##0")&" a week, before tax and loan principal."))',
        Font(name=FONT, size=12, bold=True), fill=FILL_TOTAL, align=WRAP)
    ws.row_dimensions[result_row].height = 36
    row = result_row + 2
    put(ws, f"B{row}", "How to read the colours", F_SUB)
    put(ws, f"B{row+1}", "Yellow cells with blue text: type or paste here.", F_INPUT, fill=FILL_INPUT)
    put(ws, f"B{row+2}", "White cells: formulas. Leave them alone.", F_BASE)
    put(ws, f"B{row+3}", "Grey italic rows marked Example: show the format. They are not counted.", F_EXAMPLE)
    put(ws, f"B{row+4}", "Orange cells in the Check column: that row needs you.", F_BASE, fill=FILL_WARN)
    row += 6
    put(ws, f"B{row}", "Using Google Sheets", F_SUB)
    put(ws, f"B{row+1}", "Upload this file to Google Drive, then File > Save as Google Sheets. One file per financial year.", F_BASE, align=WRAP)
    row += 3
    put(ws, f"B{row}", "Important", F_SUB)
    put(ws, f"B{row+1}",
        "This is a general record-keeping tool. It does not give tax, financial or legal advice and does "
        "not work out your tax. Category names follow the ATO rental schedule as understood at the version "
        "date above; check them against the current ATO instructions or with a registered tax agent before "
        "you lodge. Suggested categories are suggestions only: whether a cost is a repair, an improvement or "
        "private is your call or your accountant's.", F_NOTE, align=WRAP)
    ws.row_dimensions[row + 1].height = 62
    for r in range(4, row + 2):
        ws[f"B{r}"].alignment = WRAP
    ws.sheet_properties.tabColor = NAVY


def build_setup(wb):
    ws = wb.create_sheet("Setup")
    widths(ws, {"A": 26, "B": 30, "C": 14, "D": 14, "E": 16, "F": 14, "G": 14, "H": 20, "I": 20, "J": 20, "K": 14})
    put(ws, "A1", "Setup", F_TITLE)
    put(ws, "A3", "Financial year ending 30 June", F_BOLD)
    input_cell(ws, "B3", fmt="0", value=2027)
    put(ws, "C3", "Type the year only. 2027 means 1 July 2026 to 30 June 2027. Change it for other years.", F_NOTE)
    put(ws, "A4", "Year starts")
    put(ws, "B4", '=IF(B3="","",DATE(B3-1,7,1))', fmt=DATE)
    put(ws, "A5", "Year ends")
    put(ws, "B5", '=IF(B3="","",DATE(B3,6,30))', fmt=DATE)

    put(ws, "A7", "Your properties (up to three)", F_SUB)
    header_row(ws, 8, [
        "Nickname (used everywhere else)", "Address", "Contract date", "Settlement date",
        "Purchase price ($)", "First rented date", "Weeks available for rent this year",
        "Capital allowances this year ($, from your depreciation schedule)",
        "Capital works deduction this year ($, from your depreciation schedule)",
        "Borrowing expenses deduction this year ($, from your accountant)",
        "Depreciation schedule on file? (Yes/No)"])
    ws.row_dimensions[8].height = 66
    example = ["Example: Unit 12", "12/34 Sample St, Parramatta NSW", date(2021, 3, 15), date(2021, 4, 26),
               620000, date(2021, 5, 10), 52, 1850, 4200, 240, "Yes"]
    fmts = [None, None, DATE, DATE, MONEY, DATE, "0", MONEY, MONEY, MONEY, None]
    for i, v in enumerate(example):
        put(ws, f"{chr(65+i)}9", v, F_EXAMPLE, fmt=fmts[i], border=True)
    for r in SETUP_PROP_ROWS:
        for i in range(11):
            input_cell(ws, f"{chr(65+i)}{r}", fmt=fmts[i])
    yn = DataValidation(type="list", formula1='"Yes,No"', allow_blank=True)
    ws.add_data_validation(yn)
    yn.add(f"K{SETUP_PROP_ROWS[0]}:K{SETUP_PROP_ROWS[-1]}")
    put(ws, "A13", "The three yearly figures come from documents you already have. This kit records them; "
        "it does not calculate depreciation.", F_NOTE)

    put(ws, "A14", "Owners and ownership share", F_SUB)
    header_row(ws, 15, ["Owner name", "Share of property 1", "Share of property 2", "Share of property 3"])
    for i, v in enumerate(["Example: Alex Citizen", 0.5, 0.5, 1]):
        put(ws, f"{chr(65+i)}16", v, F_EXAMPLE, fmt=PCT if i else None, border=True)
    for r in SETUP_OWNER_ROWS:
        input_cell(ws, f"A{r}")
        for col in PROP_COLS:
            input_cell(ws, f"{col}{r}", fmt=PCT)
    t = SETUP_OWNER_TOTAL_ROW
    put(ws, f"A{t}", "Total", F_BOLD, fill=FILL_TOTAL, border=True)
    put(ws, f"A{t+1}", "Check", F_BOLD)
    for col, prow in zip(PROP_COLS, SETUP_PROP_ROWS):
        put(ws, f"{col}{t}", f"=SUM({col}{SETUP_OWNER_ROWS[0]}:{col}{SETUP_OWNER_ROWS[-1]})", F_BOLD,
            fmt=PCT, fill=FILL_TOTAL, border=True)
        put(ws, f"{col}{t+1}",
            f'=IF($A${prow}="","",IF(ROUND({col}{t},4)=1,"OK","Shares must add to 100%"))')
    put(ws, f"A{t+3}", "Type shares as percentages, e.g. 50%. Use the legal ownership shown on the title.", F_NOTE)
    ws.freeze_panes = "B9"


def build_rules(wb):
    ws = wb.create_sheet("Rules")
    widths(ws, {"A": 30, "B": 40, "C": 3, "D": 42, "E": 14, "F": 70})
    put(ws, "A1", "Rules", F_TITLE)
    put(ws, "A2", f"Rules version {VERSION}, dated {VERSION_DATE}. Check category names against the current "
        "ATO rental schedule instructions before lodging.", F_NOTE)
    put(ws, "A4", "Suggestions: words to look for", F_SUB)
    put(ws, "D4", "Categories", F_SUB)
    header_row(ws, 5, ["If the description contains", "Suggest this category"])
    header_row(ws, 5, ["Category", "Type", "Where it goes"], start_col=4)
    for i in range(KW_LAST - KW_FIRST + 1):
        r = KW_FIRST + i
        kw, cat = KEYWORDS[i] if i < len(KEYWORDS) else (None, None)
        input_cell(ws, f"A{r}", value=kw)
        input_cell(ws, f"B{r}", value=cat)
    for i, (name, typ, where) in enumerate(CATEGORIES):
        r = CAT_FIRST + i
        put(ws, f"D{r}", name, border=True)
        put(ws, f"E{r}", typ, border=True)
        put(ws, f"F{r}", where, border=True, align=WRAP)
    n = CAT_LAST + 2
    put(ws, f"D{n}", "How suggestions work", F_SUB)
    put(ws, f"D{n+1}", "Each description is checked against every word on the left. If several match, the one "
        "lowest in the list wins, so put specific words below general ones.", F_NOTE, align=WRAP)
    put(ws, f"D{n+2}", "Words such as install, replace and upgrade are set to stop and ask, because they often "
        "mean an improvement and not a repair.", F_NOTE, align=WRAP)
    put(ws, f"D{n+3}", "Borrowing expenses, capital allowances and capital works are not transaction categories. "
        "Their yearly figures are typed on Setup.", F_NOTE, align=WRAP)
    put(ws, f"D{n+4}", "Travel to inspect a residential rental is generally not claimable by individuals; the "
        "line is kept because it is on the schedule.", F_NOTE, align=WRAP)
    dv = DataValidation(type="list", formula1=f"=$D${CAT_FIRST}:$D${CAT_LAST}", allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"B{KW_FIRST}:B{KW_LAST}")
    ws.freeze_panes = "A6"


def build_transactions(wb):
    ws = wb.create_sheet("Transactions")
    widths(ws, {"A": 12, "B": 20, "C": 48, "D": 14, "E": 14, "F": 34, "G": 34, "H": 34, "I": 22, "J": 30, "K": 8})
    put(ws, "A1", "Transactions", F_TITLE)
    put(ws, "A2", "Paste date, description and amount from your agent's statement or bank. Pick the property. "
        "Only fill 'Your category' when the suggestion is wrong.", F_NOTE)
    header_row(ws, 4, ["Date", "Property", "Description (paste as it appears)", "Money in ($)", "Money out ($)",
                       "Suggested category", "Your category (only if different)", "Final category",
                       "Receipt or document ref", "Check", "Match"])
    ex = [date(2026, 7, 3), "Example: Unit 12", "Management fee July", None, 150.15,
          "Property agent fees and commission", None, "Property agent fees and commission",
          "Agent stmt Jul p1", "Example: not counted", None]
    for i, v in enumerate(ex):
        put(ws, f"{chr(65+i)}5", v, F_EXAMPLE, fmt=[DATE, None, None, MONEY, MONEY][i] if i < 5 else None, border=True)

    kw = f"Rules!$A${KW_FIRST}:$A${KW_LAST}"
    kc = f"Rules!$B${KW_FIRST}:$B${KW_LAST}"
    cats = f"Rules!$D${CAT_FIRST}:$D${CAT_LAST}"
    types = f"Rules!$E${CAT_FIRST}:$E${CAT_LAST}"
    for r in range(TX_FIRST, TX_LAST + 1):
        input_cell(ws, f"A{r}", fmt=DATE)
        input_cell(ws, f"B{r}")
        input_cell(ws, f"C{r}")
        input_cell(ws, f"D{r}", fmt=MONEY)
        input_cell(ws, f"E{r}", fmt=MONEY)
        input_cell(ws, f"G{r}")
        input_cell(ws, f"I{r}")
        # K: position of the last keyword found in the description (0 = none)
        put(ws, f"K{r}",
            f'=IF(C{r}="",0,SUMPRODUCT(MAX(({kw}<>"")*ISNUMBER(SEARCH({kw},C{r}))*(ROW({kw})-{KW_FIRST - 1}))))',
            F_NOTE)
        put(ws, f"F{r}", f'=IF(C{r}="","",IF(K{r}=0,"{NEEDS}",INDEX({kc},K{r})))', border=True)
        put(ws, f"H{r}", f'=IF(G{r}<>"",G{r},F{r})', F_BOLD, border=True)
        put(ws, f"J{r}",
            f'=IF(AND(A{r}="",C{r}="",D{r}="",E{r}=""),"",'
            f'IF(A{r}="","Add the date",'
            f'IF(OR(A{r}<Setup!$B$4,A{r}>Setup!$B$5),"Date is outside this year",'
            f'IF(B{r}="","Pick the property",'
            f'IF(H{r}="{NEEDS}","Pick the category",'
            f'IF(AND(D{r}<>"",E{r}<>""),"Money in and out on one row",'
            f'IF(AND(D{r}="",E{r}=""),"Add the amount",'
            f'IF(AND(D{r}<>"",IFERROR(INDEX({types},MATCH(H{r},{cats},0)),"")="Expense"),'
            f'"Money in on an expense: refund or tenant payment?","OK"))))))))',
            border=True)
    props = DataValidation(type="list",
                           formula1=f"=Setup!$A${SETUP_PROP_ROWS[0]}:$A${SETUP_PROP_ROWS[-1]}", allow_blank=True)
    catdv = DataValidation(type="list", formula1=f"={cats}", allow_blank=True)
    ws.add_data_validation(props)
    ws.add_data_validation(catdv)
    props.add(f"B{TX_FIRST}:B{TX_LAST}")
    catdv.add(f"G{TX_FIRST}:G{TX_LAST}")
    ws.conditional_formatting.add(
        f"J{TX_FIRST}:J{TX_LAST}",
        FormulaRule(formula=[f'AND($J{TX_FIRST}<>"",$J{TX_FIRST}<>"OK")'], fill=FILL_WARN))
    ws.column_dimensions["K"].hidden = True
    ws.freeze_panes = "A6"


def build_cost_base(wb):
    ws = wb.create_sheet("Cost Base")
    widths(ws, {"A": 12, "B": 22, "C": 44, "D": 26, "E": 16, "F": 24, "G": 40})
    put(ws, "A1", "Cost Base Register", F_TITLE)
    put(ws, "A2", "A dated record of what the property cost to buy, improve and sell, with where the paperwork "
        "is. It records facts only and does not calculate capital gains tax.", F_NOTE)
    header_row(ws, 4, ["", "Property", "Total recorded ($)"])
    for i, prow in enumerate(SETUP_PROP_ROWS):
        r = 5 + i
        put(ws, f"B{r}", f'=IF(Setup!$A${prow}="","",Setup!$A${prow})', F_LINK, border=True)
        put(ws, f"C{r}",
            f'=IF(B{r}="",0,SUMIFS($E${CB_FIRST}:$E${CB_LAST},$B${CB_FIRST}:$B${CB_LAST},B{r}))',
            fmt=MONEY, border=True)
    header_row(ws, 10, ["Date", "Property", "What it was", "Type", "Amount ($)", "Document ref", "Notes"])
    ex = [date(2021, 4, 26), "Example: Unit 12", "Stamp duty on purchase", "Stamp duty", 23200,
          "Settlement stmt p2", "Not counted"]
    for i, v in enumerate(ex):
        put(ws, f"{chr(65+i)}11", v, F_EXAMPLE, fmt=DATE if i == 0 else MONEY if i == 4 else None, border=True)
    for r in range(CB_FIRST, CB_LAST + 1):
        for i, col in enumerate("ABCDEFG"):
            input_cell(ws, f"{col}{r}", fmt=DATE if i == 0 else MONEY if i == 4 else None)
    props = DataValidation(type="list",
                           formula1=f"=Setup!$A${SETUP_PROP_ROWS[0]}:$A${SETUP_PROP_ROWS[-1]}", allow_blank=True)
    types = DataValidation(type="list", formula1='"' + ",".join(COST_BASE_TYPES) + '"', allow_blank=True)
    ws.add_data_validation(props)
    ws.add_data_validation(types)
    props.add(f"B{CB_FIRST}:B{CB_LAST}")
    types.add(f"D{CB_FIRST}:D{CB_LAST}")
    ws.freeze_panes = "A12"


# Row map for Year Summary, filled in by build_summary and used by other sheets.
SUMMARY = {}


def _plan_summary():
    r = 7
    SUMMARY["income"] = {}
    for name, _, _ in INCOME_CATS:
        SUMMARY["income"][name] = r
        r += 1
    SUMMARY["gross"] = r
    r += 2
    SUMMARY["exp_head"] = r
    r += 1
    SUMMARY["expense"] = {}
    for name, _ in EXPENSE_LINES:
        SUMMARY["expense"][name] = r
        r += 1
    SUMMARY["total_exp"] = r
    r += 2
    SUMMARY["net"] = r
    r += 2
    SUMMARY["other_head"] = r
    r += 1
    SUMMARY["other"] = {}
    for name, _, _ in OTHER_CATS:
        SUMMARY["other"][name] = r
        r += 1
    r += 1
    SUMMARY["cash_head"] = r
    SUMMARY["cash_exp"] = r + 1
    SUMMARY["cash_net"] = r + 2
    SUMMARY["weeks"] = r + 3
    SUMMARY["per_week"] = r + 4
    r += 6
    SUMMARY["owner_head"] = r
    SUMMARY["owner_first"] = r + 1


_plan_summary()


def build_summary(wb):
    ws = wb.create_sheet("Year Summary")
    widths(ws, {"A": 46, "B": 18, "C": 18, "D": 18, "E": 18})
    put(ws, "A1", "Year Summary", F_TITLE)
    put(ws, "A2", '=IF(Setup!B3="","Type the financial year on Setup","Financial year 1 July "&(Setup!B3-1)&" to 30 June "&Setup!B3)', F_BOLD)
    put(ws, "A3", "Lines follow the order of the ATO rental schedule. Whole-property figures; owner shares are "
        "further down.", F_NOTE)
    header_row(ws, 5, ["Line", "", "", "", "All properties"])
    for col, prow in zip(PROP_COLS, SETUP_PROP_ROWS):
        c = put(ws, f"{col}5", f'=IF(Setup!$A${prow}="","",Setup!$A${prow})', F_HEAD, fill=FILL_HEAD, border=True)
        c.alignment = Alignment(wrap_text=True, vertical="center")

    def sumifs(amount_col, label_ref, prop_ref):
        return (f"SUMIFS({tx(amount_col)},{tx('H')},{label_ref},{tx('B')},{prop_ref},"
                f'{tx("A")},">="&Setup!$B$4,{tx("A")},"<="&Setup!$B$5)')

    def line(row, label, kind, setup_col=None, bold=False):
        put(ws, f"A{row}", label, F_BOLD if bold else F_BASE, border=True)
        for col, prow in zip(PROP_COLS, SETUP_PROP_ROWS):
            if kind == "income":
                f = f'=IF({col}$5="",0,{sumifs("D", f"$A{row}", f"{col}$5")}-{sumifs("E", f"$A{row}", f"{col}$5")})'
            elif kind == "out":
                f = f'=IF({col}$5="",0,{sumifs("E", f"$A{row}", f"{col}$5")}-{sumifs("D", f"$A{row}", f"{col}$5")})'
            else:  # yearly figure typed on Setup
                f = f'=IF({col}$5="",0,Setup!${setup_col}${prow})'
            put(ws, f"{col}{row}", f, F_LINK if kind == "setup" else F_BASE, fmt=MONEY, border=True)
        put(ws, f"E{row}", f"=SUM(B{row}:D{row})", fmt=MONEY, border=True)

    def total(row, label, formula_for_col):
        put(ws, f"A{row}", label, F_BOLD, fill=FILL_TOTAL, border=True)
        for col in PROP_COLS + ["E"]:
            put(ws, f"{col}{row}", formula_for_col(col), F_BOLD, fmt=MONEY, fill=FILL_TOTAL, border=True)

    put(ws, "A6", "Income", F_SUB)
    for name, r in SUMMARY["income"].items():
        line(r, name, "income")
    inc = list(SUMMARY["income"].values())
    total(SUMMARY["gross"], "Gross rent", lambda c: f"=SUM({c}{inc[0]}:{c}{inc[-1]})")

    put(ws, f"A{SUMMARY['exp_head']}", "Expenses", F_SUB)
    for name, src in EXPENSE_LINES:
        r = SUMMARY["expense"][name]
        if src == "tx":
            line(r, name, "out")
        else:
            line(r, name, "setup", setup_col=src)
    exp = list(SUMMARY["expense"].values())
    total(SUMMARY["total_exp"], "Total expenses", lambda c: f"=SUM({c}{exp[0]}:{c}{exp[-1]})")
    total(SUMMARY["net"], "Net rental income or loss",
          lambda c: f"={c}{SUMMARY['gross']}-{c}{SUMMARY['total_exp']}")

    put(ws, f"A{SUMMARY['other_head']}", "Recorded but not counted above (money out less money in)", F_SUB)
    for name, r in SUMMARY["other"].items():
        line(r, name, "out")

    put(ws, f"A{SUMMARY['cash_head']}", "Cash view (approximate)", F_SUB)
    non_cash = [SUMMARY["expense"][n] for n, s in EXPENSE_LINES if s != "tx"]
    r = SUMMARY["cash_exp"]
    put(ws, f"A{r}", "Expenses actually paid (excludes the three yearly figures)", border=True)
    for col in PROP_COLS + ["E"]:
        put(ws, f"{col}{r}", f"={col}{SUMMARY['total_exp']}-" + "-".join(f"{col}{x}" for x in non_cash),
            fmt=MONEY, border=True)
    r = SUMMARY["cash_net"]
    put(ws, f"A{r}", "Rent less expenses paid, before tax and loan principal", border=True)
    for col in PROP_COLS + ["E"]:
        put(ws, f"{col}{r}", f"={col}{SUMMARY['gross']}-{col}{SUMMARY['cash_exp']}", fmt=MONEY, border=True)
    r = SUMMARY["weeks"]
    put(ws, f"A{r}", "Weeks covered so far (year start to your latest entry)", border=True)
    put(ws, f"E{r}",
        f"=IF(COUNT({tx('A')})=0,0,MAX(0,(MIN(MAX({tx('A')}),Setup!$B$5)-Setup!$B$4+1)/7))",
        fmt="0.0", border=True)
    r = SUMMARY["per_week"]
    put(ws, f"A{r}", "Per week, all properties", F_BOLD, fill=FILL_TOTAL, border=True)
    put(ws, f"E{r}", f"=IF(E{SUMMARY['weeks']}=0,0,E{SUMMARY['cash_net']}/E{SUMMARY['weeks']})", F_BOLD,
        fmt=MONEY, fill=FILL_TOTAL, border=True)

    put(ws, f"A{SUMMARY['owner_head']}", "Each owner's share (ownership share from Setup)", F_SUB)
    r = SUMMARY["owner_first"]
    for orow in SETUP_OWNER_ROWS:
        for label, src in (("share of gross rent", "gross"), ("share of total expenses", "total_exp"),
                           ("share of net rental income or loss", "net")):
            bold = src == "net"
            put(ws, f"A{r}", f'=IF(Setup!$A${orow}="","",Setup!$A${orow}&": {label}")',
                F_BOLD if bold else F_BASE, border=True, fill=FILL_TOTAL if bold else None)
            for col in PROP_COLS:
                put(ws, f"{col}{r}", f"={col}${SUMMARY[src]}*Setup!{col}${orow}", F_BOLD if bold else F_BASE,
                    fmt=MONEY, border=True, fill=FILL_TOTAL if bold else None)
            put(ws, f"E{r}", f"=SUM(B{r}:D{r})", F_BOLD if bold else F_BASE, fmt=MONEY, border=True,
                fill=FILL_TOTAL if bold else None)
            r += 1
    SUMMARY["owner_last"] = r - 1
    ws.freeze_panes = "B6"
    ws.page_setup.orientation = "portrait"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def build_pack(wb):
    ws = wb.create_sheet("Accountant Pack")
    ws.sheet_view.showGridLines = False
    widths(ws, {"A": 44, "B": 20, "C": 20, "D": 20, "E": 18})
    ys = "'Year Summary'"
    put(ws, "A1", "Rental property summary for your accountant", F_TITLE)
    put(ws, "A2", f"={ys}!A2", F_BOLD)
    put(ws, "A3", '="Prepared "&TEXT(TODAY(),"d mmmm yyyy")&" from the owner\'s own records."', F_NOTE)

    header_row(ws, 5, ["Property", "", "", ""])
    for col, prow in zip(PROP_COLS, SETUP_PROP_ROWS):
        c = put(ws, f"{col}5", f'=IF(Setup!$A${prow}="","",Setup!$A${prow})', F_HEAD, fill=FILL_HEAD, border=True)
        c.alignment = Alignment(wrap_text=True, vertical="center")
    facts = [("Address", "B", None), ("Contract date", "C", DATE), ("Settlement date", "D", DATE),
             ("Purchase price", "E", MONEY), ("First rented", "F", DATE), ("Weeks available for rent", "G", "0"),
             ("Depreciation schedule on file", "K", None)]
    r = 6
    for label, scol, fmt in facts:
        put(ws, f"A{r}", label, border=True)
        for col, prow in zip(PROP_COLS, SETUP_PROP_ROWS):
            c = put(ws, f"{col}{r}", f'=IF(Setup!${scol}${prow}="","",Setup!${scol}${prow})', F_LINK, fmt=fmt,
                    border=True, align=WRAP if scol == "B" else None)
        r += 1
    put(ws, f"A{r}", "Cost base items recorded", border=True)
    for i, col in enumerate(PROP_COLS):
        put(ws, f"{col}{r}", f"='Cost Base'!$C${5+i}", F_LINK, fmt=MONEY, border=True)
    r += 2

    put(ws, f"A{r}", "Year totals (whole property)", F_SUB)
    r += 1
    for label, key in (("Gross rent", "gross"), ("Total expenses", "total_exp"),
                       ("Net rental income or loss", "net")):
        put(ws, f"A{r}", label, F_BOLD if key == "net" else F_BASE, border=True)
        for col in PROP_COLS:
            put(ws, f"{col}{r}", f"={ys}!{col}{SUMMARY[key]}", F_LINK, fmt=MONEY, border=True)
        r += 1
    put(ws, f"A{r}", "Line-by-line figures are on the Year Summary sheet, in rental schedule order.", F_NOTE)
    r += 2

    put(ws, f"A{r}", "Each owner's share of net rental income or loss", F_SUB)
    r += 1
    net_rows = [SUMMARY["owner_first"] + 3 * i + 2 for i in range(len(SETUP_OWNER_ROWS))]
    for orow, nrow in zip(SETUP_OWNER_ROWS, net_rows):
        put(ws, f"A{r}", f'=IF(Setup!$A${orow}="","",Setup!$A${orow})', F_LINK, border=True)
        for col in PROP_COLS:
            put(ws, f"{col}{r}", f'=IF(Setup!$A${orow}="","",{ys}!{col}{nrow})', F_LINK, fmt=MONEY, border=True)
        r += 1
    r += 1

    put(ws, f"A{r}", "Before you send this", F_SUB)
    r += 1
    chk = f"Transactions!$J${TX_FIRST}:$J${TX_LAST}"
    put(ws, f"A{r}", "Transaction rows still needing attention", border=True)
    put(ws, f"B{r}", f'=SUMPRODUCT(({chk}<>"")*({chk}<>"OK"))', F_BOLD, fmt="0", border=True)
    SUMMARY["pack_attention"] = r
    r += 1
    put(ws, f"A{r}", "Money-out rows with no receipt or document ref", border=True)
    put(ws, f"B{r}",
        f'=SUMPRODUCT(ISNUMBER({tx("E")})*({tx("I")}=""))', F_BOLD, fmt="0", border=True)
    SUMMARY["pack_noref"] = r
    r += 1
    put(ws, f"A{r}", "Ownership shares add to 100%", border=True)
    t = SETUP_OWNER_TOTAL_ROW + 1
    put(ws, f"B{r}", f'=IF(COUNTIF(Setup!$B${t}:$D${t},"Shares must add to 100%")>0,"No: fix on Setup","Yes")',
        F_BOLD, border=True)
    r += 2

    put(ws, f"A{r}", "Documents to attach (type Yes when included)", F_SUB)
    r += 1
    for doc in ["Agent's end-of-year statement", "Loan interest statement for the year",
                "Landlord insurance policy and invoice", "Council rates and water notices",
                "Land tax assessment (if any)", "Depreciation schedule (quantity surveyor's report)",
                "Purchase settlement statement (first year, or if not sent before)",
                "Invoices for repairs and for any improvements"]:
        put(ws, f"A{r}", doc, border=True)
        input_cell(ws, f"B{r}")
        r += 1
    r += 1
    put(ws, f"A{r}", "General record-keeping summary prepared by the owner. Not tax advice; figures have not "
        "been checked by a tax agent.", F_NOTE)
    ws.page_setup.orientation = "portrait"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_area = f"A1:D{r}"


# ---- sample data (illustrative, used for the demo file and the tests) --------
# (date, property, description, money_in, money_out, override, expected_suggestion)
P1, P2 = "Unit 12 Parramatta", "House Penrith"
SAMPLE_TX = [
    (date(2026, 7, 1), P1, "Rent received 01/07 to 31/07", 1950, None, None, "Rent received"),
    (date(2026, 7, 1), P1, "Management fee July", None, 150.15, None, "Property agent fees and commission"),
    (date(2026, 7, 2), P1, "Payment to owner", None, 1799.85, None, "Payment to owner"),
    (date(2026, 7, 5), P1, "Home loan interest charged", None, 2583.00, None, "Interest on loans"),
    (date(2026, 7, 9), P1, "Strata levy Q1 admin fund", None, 900.00, None, "Body corporate fees and charges"),
    (date(2026, 7, 14), P1, "Council rates instalment 1", None, 380.00, None, "Council rates"),
    (date(2026, 7, 20), P1, "Sydney Water rates Q1", None, 210.00, None, "Water charges"),
    (date(2026, 7, 22), P1, "Landlord insurance annual premium", None, 480.00, None, "Insurance"),
    (date(2026, 8, 1), P1, "Rent received 01/08 to 31/08", 1950, None, None, "Rent received"),
    (date(2026, 8, 1), P1, "Management fee August", None, 150.15, None, "Property agent fees and commission"),
    (date(2026, 8, 4), P1, "Plumber: repair leaking kitchen tap", None, 220.00, None, "Repairs and maintenance"),
    (date(2026, 8, 5), P1, "Home loan interest charged", None, 2590.40, None, "Interest on loans"),
    (date(2026, 8, 12), P1, "Install new hot water system", None, 1850.00, "Capital item (not claimed here)", NEEDS),
    (date(2026, 8, 18), P1, "Water usage paid by tenant", 85.00, None, "Other rental income", "Water charges"),
    (date(2026, 8, 25), P1, "Annual smoke alarm service", None, 99.00, None, "Repairs and maintenance"),
    (date(2026, 9, 1), P1, "Rent received 01/09 to 30/09", 1950, None, None, "Rent received"),
    (date(2026, 9, 1), P1, "Management fee September", None, 150.15, None, "Property agent fees and commission"),
    (date(2026, 9, 5), P1, "Home loan interest charged", None, 2575.10, None, "Interest on loans"),
    (date(2026, 9, 10), P1, "Pest control annual treatment", None, 180.00, None, "Pest control"),
    (date(2026, 9, 28), P1, "Lawn mowing and garden tidy", None, 120.00, None, "Gardening and lawn mowing"),
    (date(2026, 7, 3), P2, "Rent received July", 2600, None, None, "Rent received"),
    (date(2026, 7, 3), P2, "Letting fee new tenancy", None, 715.00, None, "Property agent fees and commission"),
    (date(2026, 7, 3), P2, "Advertising on listing portal", None, 330.00, None, "Advertising for tenants"),
    (date(2026, 7, 15), P2, "Land tax assessment 2026", None, 1240.00, None, "Land tax"),
    (date(2026, 8, 3), P2, "Rent received August", 2600, None, None, "Rent received"),
    (date(2026, 8, 20), P2, "End of lease clean refund from cleaner", 60.00, None, None, "Cleaning"),
    (date(2026, 8, 21), P2, "Mystery debit 4471", None, 45.00, "Sundry rental expenses", NEEDS),
]
SAMPLE_PROPS = [
    (P1, "12/34 Sample St, Parramatta NSW 2150", date(2021, 3, 15), date(2021, 4, 26), 620000,
     date(2021, 5, 10), 52, 1850, 4200, 240, "Yes"),
    (P2, "7 Example Ave, Penrith NSW 2750", date(2026, 6, 2), date(2026, 6, 30), 890000,
     date(2026, 7, 3), 52, 0, 0, 0, "No"),
]
SAMPLE_OWNERS = [("Owner A", 0.5, 1.0), ("Owner B", 0.5, 0.0)]
SAMPLE_COST_BASE = [
    (date(2021, 4, 26), P1, "Purchase price", "Purchase price", 620000, "Settlement stmt", ""),
    (date(2021, 4, 26), P1, "Stamp duty", "Stamp duty", 23200, "Settlement stmt p2", ""),
    (date(2021, 4, 26), P1, "Conveyancer", "Legal and conveyancing", 1650, "Invoice 1182", ""),
    (date(2026, 8, 12), P1, "New hot water system", "Capital improvement", 1850, "Invoice HW-551", ""),
    (date(2026, 6, 30), P2, "Purchase price", "Purchase price", 890000, "Settlement stmt", ""),
]


def fill_sample(wb):
    s = wb["Setup"]
    s["B3"] = 2027
    for row, vals in zip(SETUP_PROP_ROWS, SAMPLE_PROPS):
        for i, v in enumerate(vals):
            s[f"{chr(65+i)}{row}"] = v
    for row, (name, s1, s2) in zip(SETUP_OWNER_ROWS, SAMPLE_OWNERS):
        s[f"A{row}"], s[f"B{row}"], s[f"C{row}"] = name, s1, s2
    t = wb["Transactions"]
    for i, (d, prop, desc, mi, mo, override, _) in enumerate(SAMPLE_TX):
        r = TX_FIRST + i
        t[f"A{r}"], t[f"B{r}"], t[f"C{r}"] = d, prop, desc
        if mi is not None:
            t[f"D{r}"] = mi
        if mo is not None:
            t[f"E{r}"] = mo
        if override:
            t[f"G{r}"] = override
        if i % 5 != 4:  # leave some rows without a document ref on purpose
            t[f"I{r}"] = f"Stmt {d:%b} line {i+1}"
    c = wb["Cost Base"]
    for i, vals in enumerate(SAMPLE_COST_BASE):
        for j, v in enumerate(vals):
            c[f"{chr(65+j)}{CB_FIRST+i}"] = v


def build(sample=False):
    wb = Workbook()
    build_start(wb)
    build_setup(wb)
    build_transactions(wb)
    build_cost_base(wb)
    build_summary(wb)
    build_pack(wb)
    build_rules(wb)
    if sample:
        fill_sample(wb)
    return wb


if __name__ == "__main__":
    out = Path(__file__).parent / "dist"
    out.mkdir(exist_ok=True)
    build(False).save(out / "Property-Investor-Kit-v0.1-blank.xlsx")
    build(True).save(out / "Property-Investor-Kit-v0.1-sample.xlsx")
    print("written to", out)
