/* Reads bank statements: CSV exports from Australian banks (with or without
 * a header row) and, best effort, the text of PDF statements. */
(function (T) {
  'use strict';

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, '0');

  function validDate(y, m, d) {
    if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  const fullYear = (y) => (y < 100 ? 2000 + y : y);

  /* Australian order: day first. `yearFor(month)` supplies a year when the
   * statement prints dates without one. */
  function parseDate(value, yearFor) {
    let s = String(value == null ? '' : value).trim().replace(/[T ]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm|Z)?$/i, '').trim();
    if (!s) return null;
    let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return validDate(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return validDate(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/.exec(s))) return validDate(fullYear(+m[3]), +m[2], +m[1]);
    if ((m = /^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/,]*(\d{2}|\d{4})?$/.exec(s))) {
      const mon = MONTHS[m[2].toLowerCase().slice(0, 3)] || MONTHS[m[2].toLowerCase()];
      if (!mon) return null;
      const year = m[3] ? fullYear(+m[3]) : (yearFor ? yearFor(mon, +m[1]) : null);
      return year ? validDate(year, mon, +m[1]) : null;
    }
    if (yearFor && (m = /^(\d{1,2})[\/\-.](\d{1,2})$/.exec(s))) return validDate(yearFor(+m[2], +m[1]), +m[2], +m[1]);
    return null;
  }

  /* "$1,234.56", "(45.00)", "45.00 DR", "45.00-", "+1,200.00" -> number */
  function parseAmount(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const s = String(value == null ? '' : value).replace(/[$\s]/g, '');
    const m = /^([-+])?(\()?([-+])?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(\))?(CR|DR)?(-)?$/i.exec(s);
    if (!m) return null;
    let n = parseFloat(m[4].replace(/,/g, ''));
    if (!Number.isFinite(n)) return null;
    const negative = m[1] === '-' || m[3] === '-' || (m[2] && m[5]) || m[7] === '-' || (m[6] && m[6].toUpperCase() === 'DR');
    if (negative) n = -n;
    return Math.round(n * 100) / 100;
  }

  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    const head = text.split(/\r?\n/).slice(0, 8).join('\n');
    const count = (ch) => head.split(ch).length - 1;
    const delim = [',', ';', '\t', '|'].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
        else cell += c;
      } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some((x) => x.trim() !== '')) rows.push(row.map((x) => x.trim()));
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some((x) => x.trim() !== '')) rows.push(row.map((x) => x.trim()));
    return rows;
  }

  const HEADER_WORD = /date|description|narrat|amount|debit|credit|balance|details|particulars|withdraw|deposit/i;

  /* Works out which column is which. Returns indexes, or null when unknown. */
  function detectMapping(rows) {
    const map = { hasHeader: false, date: null, description: null, extra: null, amount: null, debit: null, credit: null, balance: null };
    if (!rows.length) return map;
    const first = rows[0];
    map.hasHeader = first.some((c) => HEADER_WORD.test(c)) && !first.some((c) => parseDate(c));
    const body = rows.slice(map.hasHeader ? 1 : 0, 60);
    const width = Math.max.apply(null, rows.slice(0, 60).map((x) => x.length));

    if (map.hasHeader) {
      const names = first.map((c) => c.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim());
      const find = (tests, skip) => {
        for (const t of tests) {
          const i = names.findIndex((n, idx) => t.test(n) && !(skip || []).includes(idx));
          if (i >= 0) return i;
        }
        return null;
      };
      map.date = find([/^transaction date$/, /^date$/, /^effective date$/, /date/]);
      map.debit = find([/debit/, /withdraw/, /money out/, /paid out/, /^dr$/]);
      map.credit = find([/credit/, /deposit/, /money in/, /paid in/, /^cr$/]);
      map.balance = find([/balance/]);
      map.amount = find([/^amount$/, /amount/, /^value$/], [map.debit, map.credit, map.balance]);
      map.description = find([/^description$/, /narrat/, /^transaction details$/, /details/, /particulars/, /description/, /memo/, /payee/, /^transaction$/]);
      map.extra = find([/merchant name/, /^merchant$/, /original description/], [map.description]);
      if (map.amount != null && map.debit != null && map.credit != null) map.amount = null;
    }

    if (map.date == null || map.description == null || (map.amount == null && map.debit == null && map.credit == null)) {
      const stats = [];
      for (let c = 0; c < width; c++) {
        const vals = body.map((x) => x[c] || '').filter((v) => v !== '');
        const n = vals.length || 1;
        stats.push({
          c, filled: vals.length,
          date: vals.filter((v) => parseDate(v)).length / n,
          num: vals.filter((v) => parseAmount(v) != null && !parseDate(v)).length / n,
          len: vals.reduce((a, v) => a + v.length, 0) / n,
          constant: vals.length > 3 && vals.every((v) => v === vals[0]),
          wholeBig: vals.length > 0 && vals.every((v) => /^\d{5,}$/.test(v))
        });
      }
      if (map.date == null) {
        const d = stats.filter((s) => s.date >= 0.8 && s.filled).sort((a, b) => b.date - a.date || a.c - b.c)[0];
        map.date = d ? d.c : null;
      }
      const taken = () => [map.date, map.amount, map.debit, map.credit, map.balance, map.description];
      if (map.amount == null && map.debit == null && map.credit == null) {
        const nums = stats.filter((s) => s.num >= 0.8 && s.filled && !s.constant && !s.wholeBig && !taken().includes(s.c));
        if (nums.length) map.amount = nums[0].c;
        if (nums.length > 1 && map.balance == null) map.balance = nums[nums.length - 1].c;
      }
      if (map.description == null) {
        const t = stats.filter((s) => s.filled && s.date < 0.5 && s.num < 0.5 && !taken().includes(s.c)).sort((a, b) => b.len - a.len)[0];
        map.description = t ? t.c : null;
      }
    }
    return map;
  }

  /* opts.flip: the file lists charges as positive numbers (some card exports). */
  function rowsToTransactions(rows, map, opts) {
    opts = opts || {};
    const out = [];
    let skipped = 0;
    const get = (row, i) => (i == null ? '' : row[i] || '');
    rows.slice(map.hasHeader ? 1 : 0).forEach((row) => {
      const date = parseDate(get(row, map.date), opts.yearFor);
      let amount = null;
      if (map.amount != null) amount = parseAmount(get(row, map.amount));
      if (amount == null && (map.debit != null || map.credit != null)) {
        const d = parseAmount(get(row, map.debit)), c = parseAmount(get(row, map.credit));
        if (d != null || c != null) amount = Math.round(((c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0)) * 100) / 100;
      }
      let description = get(row, map.description).replace(/\s+/g, ' ').trim();
      const extra = get(row, map.extra).replace(/\s+/g, ' ').trim();
      if (extra && !description.toUpperCase().includes(extra.toUpperCase())) description = description ? description + ' ' + extra : extra;
      if (!date || amount == null || amount === 0 || !description) { skipped++; return; }
      if (opts.flip) amount = -amount;
      const balance = map.balance != null ? parseAmount(get(row, map.balance)) : null;
      out.push({ date, description, amount, balance });
    });
    return { transactions: out, skipped };
  }

  const SKIP_LINE = /opening balance|closing balance|balance brought|balance carried|brought forward|carried forward|total (debits|credits|withdrawals|deposits)|page \d+ of|statement (period|number)|account (number|summary)/i;
  const CREDIT_WORD = /\b(DEPOSIT|CREDIT|SALARY|REFUND|TRANSFER FROM|FROM |INTEREST PAID|CREDIT INTEREST|DIVIDEND|SETTLEMENT|REVERSAL)\b/i;
  const LINE_DATE = /^(\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?|\d{1,2}\s+[A-Za-z]{3,9}(?:\s+20\d{2})?)\s+(.*)$/;
  const LINE_AMOUNT = /(?:^|\s)(-?\(?\$?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?(?:\s?(?:CR|DR))?-?)(?=\s|$)/g;

  /* Turns the text lines of a PDF statement into transactions. Statement
   * layouts differ between banks, so the direction of each amount is taken
   * from the running balance when there is one and guessed otherwise; the
   * caller is told how many rows were guessed. */
  function parseStatementText(lines, fyId) {
    const fy = T.tax.FY[fyId] || T.tax.FY[T.tax.DEFAULT_FY];
    const startYear = +fy.start.slice(0, 4);
    const all = lines.join('\n');
    const years = (all.match(/\b20\d{2}\b/g) || []).map(Number);
    const yearFor = (month) => {
      const guess = month >= 7 ? startYear : startYear + 1;
      if (years.includes(guess) || !years.length) return guess;
      const lo = Math.min.apply(null, years), hi = Math.max.apply(null, years);
      return lo === hi ? lo : (month >= 7 ? lo : hi);
    };

    const out = [];
    let prevBalance = null, guessed = 0, pending = null;
    const openLine = lines.find((l) => /opening balance|balance brought forward|brought forward/i.test(l));
    if (openLine) {
      const a = openLine.match(LINE_AMOUNT);
      if (a) prevBalance = parseAmount(a[a.length - 1].trim());
    }

    const finish = (date, description, amounts) => {
      description = description.replace(/\s+/g, ' ').replace(/[\s$]+$/, '').trim();
      if (!description || SKIP_LINE.test(description)) return;
      const nums = amounts.map((a) => ({ raw: a, n: parseAmount(a) })).filter((a) => a.n != null);
      if (!nums.length) return;
      let amount, balance = null;
      if (nums.length >= 2) {
        balance = Math.abs(nums[nums.length - 1].n) * (/DR|-|\(/.test(nums[nums.length - 1].raw) ? -1 : 1);
        const size = Math.abs(nums[0].n);
        if (prevBalance != null && Math.abs(Math.abs(balance - prevBalance) - size) < 0.015) amount = balance > prevBalance ? size : -size;
        else { amount = (CREDIT_WORD.test(description) || /CR/i.test(nums[0].raw)) ? size : -size; guessed++; }
        prevBalance = balance;
      } else {
        const size = Math.abs(nums[0].n);
        if (nums[0].n < 0) amount = -size;
        else { amount = (CREDIT_WORD.test(description) || /CR/i.test(nums[0].raw)) ? size : -size; guessed++; }
      }
      if (amount) out.push({ date, description, amount, balance });
    };

    lines.forEach((raw) => {
      const line = raw.replace(/ /g, ' ').trim();
      if (!line) return;
      const m = LINE_DATE.exec(line);
      const amounts = (line.match(LINE_AMOUNT) || []).map((a) => a.trim());
      if (m) {
        const date = parseDate(m[1], yearFor);
        if (!date) { pending = null; return; }
        let rest = m[2];
        // Some statements print a second (value) date straight after the first.
        const second = LINE_DATE.exec(rest);
        if (second && parseDate(second[1], yearFor)) rest = second[2];
        const restAmounts = (rest.match(LINE_AMOUNT) || []).map((a) => a.trim());
        if (restAmounts.length) {
          const cut = rest.indexOf(restAmounts[0]);
          finish(date, rest.slice(0, cut), restAmounts);
          pending = null;
        } else pending = { date, description: rest, lines: 0 };
      } else if (pending) {
        if (amounts.length) {
          const cut = line.indexOf(amounts[0]);
          finish(pending.date, pending.description + ' ' + line.slice(0, cut), amounts);
          pending = null;
        } else if (++pending.lines <= 2 && line.length < 70 && !SKIP_LINE.test(line)) pending.description += ' ' + line;
        else pending = null;
      }
    });
    return { transactions: out, guessed };
  }

  /* Groups pdf.js text items into reading-order lines. */
  function pdfItemsToLines(items) {
    const rows = [];
    items.forEach((it) => {
      const str = it.str;
      if (!str || !str.trim()) return;
      const x = it.transform[4], y = it.transform[5];
      let row = rows.find((r) => Math.abs(r.y - y) < 2.5);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, str, w: it.width || 0 });
    });
    rows.sort((a, b) => b.y - a.y);
    return rows.map((r) => {
      r.parts.sort((a, b) => a.x - b.x);
      let line = '', end = null;
      r.parts.forEach((p) => {
        if (end != null && p.x - end > 1.5) line += ' ';
        line += p.str;
        end = p.x + p.w;
      });
      return line.replace(/\s+/g, ' ').trim();
    });
  }

  /* A fingerprint used to skip rows that were already imported. The nth
   * identical row on a day keeps its own key, so two real coffees survive. */
  function dedupeKeys(accountId, txns) {
    const seen = {};
    return txns.map((t) => {
      const base = [accountId, t.date, t.amount.toFixed(2), t.description.toUpperCase().replace(/\s+/g, ' ')].join('|');
      seen[base] = (seen[base] || 0) + 1;
      return base + '#' + seen[base];
    });
  }

  /* Reads the obvious fields off the text of an invoice or receipt. A first
   * guess for the owner to confirm, not a substitute for reading it. */
  function guessInvoice(lines) {
    const text = lines.join('\n');
    const amountsIn = (line) => (line.match(LINE_AMOUNT) || []).map((a) => Math.abs(parseAmount(a.trim()))).filter((n) => n > 0);
    const out = { supplier: '', abn: '', number: '', date: null, total: null, gst: null };

    const totals = [];
    lines.forEach((line) => {
      if (!/total|amount due|balance due|amount paid|amount payable|grand/i.test(line) || /sub ?total|total gst|gst total/i.test(line)) return;
      const a = amountsIn(line);
      if (a.length) totals.push({ n: a[a.length - 1], strong: /amount due|balance due|incl|inc\.? gst|grand|amount payable|total aud/i.test(line) });
    });
    if (totals.length) {
      const strong = totals.filter((t) => t.strong);
      out.total = Math.max.apply(null, (strong.length ? strong : totals).map((t) => t.n));
    }
    if (out.total != null) {
      const gstLines = lines.filter((l) => /gst/i.test(l));
      const candidates = [].concat.apply([], gstLines.map(amountsIn)).filter((n) => n < out.total);
      const exact = candidates.find((n) => Math.abs(n - out.total / 11) < 0.06);
      if (exact != null) out.gst = exact;
      else if (/gst[- ]?free|no gst|gst\s*:?\s*\$?0\.00/i.test(text)) out.gst = 0;
    }
    const dateRe = /(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4}|\d{4}-\d{2}-\d{2})/;
    const dated = lines.filter((l) => dateRe.test(l));
    const pick = dated.find((l) => /date/i.test(l) && !/due/i.test(l)) || dated.find((l) => !/due/i.test(l)) || dated[0];
    if (pick) out.date = parseDate(dateRe.exec(pick)[1].replace(',', ''));
    const abn = /A\.?B\.?N\.?[:\s]*((?:\d\s*){11})/i.exec(text);
    if (abn) out.abn = abn[1].replace(/\s+/g, '');
    const no = /(?:invoice|receipt|inv|reference)\s*(?:no\.?|number|num|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i.exec(text);
    if (no) out.number = no[1];
    const name = lines.map((l) => l.trim()).find((l) => l.length > 2 && l.length <= 60 && /[A-Za-z]{3}/.test(l) && !/^(tax )?invoice|^receipt|^page|^abn|^date|^statement/i.test(l));
    if (name) out.supplier = name;
    return out;
  }

  T.parse = { parseDate, parseAmount, parseCSV, detectMapping, rowsToTransactions, parseStatementText, pdfItemsToLines, dedupeKeys, guessInvoice };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
