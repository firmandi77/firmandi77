# Tax Pack

A browser app that helps an Australian sole trader with more than one business
get a year of records ready for a registered tax agent.

It does four jobs:

1. **Reads bank statements** (CSV, or PDF on a best-effort basis) and suggests
   what each line is: business income, a business expense and its category,
   a private cost, a transfer, a tax payment.
2. **Finds expenses you may not know you can claim.** Business-looking
   payments that came out of a personal account are marked "Possible
   deduction", each with the reason and what to check.
3. **Reconciles invoices and receipts** against bank lines, and lists every
   claimed expense that has no paperwork so you can chase it or tell your
   agent it cannot be found.
4. **Builds the agent pack**: an Excel workbook (summary, profit and loss per
   business, GST by quarter, every transaction, questions, missing invoices,
   checklist), a printable summary and a note to the agent.

"Single" shows one person. "Combined" adds a spouse or partner so household
tests such as the Medicare levy surcharge use both incomes. The "Showing"
menu switches between one business and all of them.

## Open it

Open `index.html` in a current browser. There is nothing to install or build,
and it works offline apart from the web fonts. The first visit shows made-up
example data; "Start with my own data" clears it.

`samples/sample-statement.csv` is a four-line statement for trying the import.

## Where the data goes

Everything is kept in the browser on the device (IndexedDB). Nothing is sent
to a server. Clearing the browser's site data deletes it, so download a backup
from the Agent pack screen.

The optional AI buttons (explain or categorise transactions, read an invoice
or a scanned statement) appear only when the app runs as a Claude artifact.
Pressing one sends the transactions or the document shown on screen to Claude
for that request. Nothing is sent until a button is pressed.

## Limits

- Sole traders only. Companies, trusts and partnerships are not modelled.
- The tax figure is an indicative estimate using resident rates. It leaves out
  the Medicare levy low-income reduction, study loans, and most offsets. Rates
  for 2026-27 that were not final when this was written are marked provisional.
- Suggestions are a starting point for a conversation with a tax agent. This
  is general information, not tax advice.
- PDF statements vary by bank. Check the preview before importing, or use CSV.

## Code

| Path | What it holds |
| --- | --- |
| `js/taxdata.js` | Rates, thresholds, categories and the checklist, per income year |
| `js/rules.js` | Merchant rules that suggest a category for a bank line |
| `js/parse.js` | CSV, PDF text and invoice reading |
| `js/reconcile.js` | Invoice to bank line matching, and the evidence test |
| `js/calc.js` | Profit and loss, GST by quarter, the estimate, readiness |
| `js/store.js`, `js/actions.js` | Saved state and the changes made to it |
| `js/ai.js` | Optional Claude features and file saving |
| `js/export.js` | The workbook, CSV and printable summary |
| `js/ui.js`, `js/views.js` | The screens |
| `vendor/` | SheetJS and pdf.js, bundled so the app works offline |

Run the logic tests with `node --test tests/logic.test.js`.
