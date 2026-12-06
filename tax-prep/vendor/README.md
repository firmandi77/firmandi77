Third-party libraries from npm, bundled so the app works offline. The only change is the escaping described at the end.

| File | Package | Version | Licence |
|---|---|---|---|
| xlsx.full.min.js | xlsx (SheetJS Community Edition) | 0.18.5 | Apache-2.0 |
| pdf.min.js, pdf.worker.min.js | pdfjs-dist (Mozilla PDF.js) | 3.11.174 | Apache-2.0 |

They are loaded only when needed: the PDF reader on the first PDF upload, the spreadsheet writer on the first workbook download.

Raw control characters inside string literals in `xlsx.full.min.js` and
`pdf.worker.min.js` were rewritten as `\xNN` escapes so the files are plain
text. A tokenizer comparison confirmed every token kept the same value.
