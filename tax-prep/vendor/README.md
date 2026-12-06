Third-party libraries, copied unmodified from npm so the app works offline.

| File | Package | Version | Licence |
|---|---|---|---|
| xlsx.full.min.js | xlsx (SheetJS Community Edition) | 0.18.5 | Apache-2.0 |
| pdf.min.js, pdf.worker.min.js | pdfjs-dist (Mozilla PDF.js) | 3.11.174 | Apache-2.0 |

They are loaded only when needed: the PDF reader on the first PDF upload, the spreadsheet writer on the first workbook download.
