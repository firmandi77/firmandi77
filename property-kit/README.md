# Property Investor Record-Keeping Kit (prototype)

A workbook for owners of one to three Australian rental properties. Paste lines from the
property manager's statement, get a year summary in ATO rental schedule order, owner shares,
a cost base register and a one-page accountant pack.

```
python3 build_kit.py   # writes dist/Property-Investor-Kit-v0.1-blank.xlsx and -sample.xlsx
python3 test_kit.py    # recalculates both files and checks the sample against independent figures
```

The workbook is generated from `build_kit.py`, so categories, keywords and layout are changed
there and the file is rebuilt. Formulas use Excel-2007-era functions only, for Google Sheets import.

Status: v0.1. Recalculated and checked in LibreOffice only; not yet opened in Excel or Google
Sheets. Category names have not been checked against the current ATO rental schedule. The
keyword list is a first guess and needs real agent statements. This is a general record-keeping
tool, not tax advice.
