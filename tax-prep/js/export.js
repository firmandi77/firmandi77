/* Builds what goes to the tax agent: an Excel workbook with every figure
 * traceable to a transaction, and a one-page summary that prints cleanly. */
(function (T) {
  'use strict';

  const X = () => T.tax, C = () => T.calc;
  const personName = (state, id) => (state.people[id] && state.people[id].name) || (id === 'me' ? 'Owner' : 'Partner');
  const people = (state) => (state.settings.household === 'combined' ? ['me', 'spouse'] : ['me']);
  const accountName = (state, id) => { const a = state.accounts.find((x) => x.id === id); return a ? a.name : ''; };
  const bizName = (state, id) => { const b = state.businesses.find((x) => x.id === id); return b ? b.name : ''; };
  const STATUS = { todo: 'To get', have: 'Have it', na: 'Not applicable' };
  const EVIDENCE = { attached: 'Invoice attached', missing: 'No invoice yet', unavailable: 'No invoice available', 'not-needed': 'Statement is the record' };

  function transactionRows(state, fy) {
    const head = ['Date', 'Account', 'Description', 'Amount', 'Type', 'Business', 'Category', 'Return label', 'Business use %', 'GST in price', 'GST', 'Net for return', 'Evidence', 'Invoice file', 'Note', 'Ask agent', 'Status'];
    const rows = C().txnsIn(state, fy).slice().sort((a, b) => a.date.localeCompare(b.date)).map((t) => {
      const confirmed = t.status === 'confirmed';
      const biz = C().business(state, t.businessId);
      const businessish = t.kind === 'business-expense' || t.kind === 'business-income';
      const p = confirmed && businessish ? C().parts(t, biz) : null;
      const cat = t.kind === 'business-expense' ? X().expenseCat[t.categoryId] : null;
      const inv = t.invoiceId ? state.invoices.find((i) => i.id === t.invoiceId) : null;
      return [t.date, accountName(state, t.accountId), t.description, t.amount,
        confirmed ? (X().kind[t.kind] || {}).label || '' : 'Not reviewed',
        confirmed && businessish ? bizName(state, t.businessId) : '',
        confirmed ? X().categoryLabel(t.kind, t.categoryId) : '', cat ? cat.ret : '',
        confirmed && t.kind === 'business-expense' ? (t.pct == null ? 100 : t.pct) : '',
        confirmed && businessish ? (t.gst === 'yes' ? 'Yes' : 'No') : '',
        p ? p.gst : '', p ? p.net : '',
        confirmed ? EVIDENCE[T.reconcile.evidence(t, biz).status] : '', inv ? inv.fileName || inv.supplier || '' : '',
        t.note || '', t.askAgent ? 'Yes' : '', confirmed ? 'Confirmed' : 'To review'];
    });
    return [head].concat(rows);
  }

  function plRows(state, biz, fy) {
    const pl = C().businessPL(state, biz.id, fy);
    const rows = [[biz.name], ['ABN', biz.abn || ''], ['Activity', biz.activity || ''], ['GST registered', biz.gstRegistered ? 'Yes (figures exclude GST)' : 'No (figures include any GST paid)'], [],
      ['Income', '', 'Amount', 'Transactions']];
    X().INCOME_CATEGORIES.forEach((c) => { if (pl.income[c.id]) rows.push([c.label, '', pl.income[c.id], pl.counts[c.id] || 0]); });
    rows.push(['Total income', '', pl.totalIncome], [], ['Expenses', 'Return label', 'Amount', 'Transactions']);
    X().EXPENSE_CATEGORIES.forEach((c) => { if (pl.expenses[c.id]) rows.push([c.label, c.ret, pl.expenses[c.id], pl.counts[c.id] || 0]); });
    rows.push(['Total expenses', '', pl.totalExpenses], [], ['Net business income', '', pl.net]);
    if (pl.adjustments.length) {
      rows.push([], ['Adjustments already included above']);
      pl.adjustments.forEach((a) => rows.push([a.label, '', a.amount]));
    }
    if (biz.gstRegistered) {
      rows.push([], ['GST by quarter (compare with BAS lodged)'], ['Quarter', 'Sales incl. GST (G1)', 'GST on sales (1A)', 'GST on purchases (1B)', 'Net GST']);
      C().quarters(state, biz.id, fy).forEach((q) => rows.push([q.label, q.sales, q.gstOnSales, q.gstOnPurchases, q.net]));
    }
    return rows;
  }

  function summaryRows(state, fy) {
    const f = C().fyDef(fy);
    const rows = [['Tax return information pack'], ['Income year', f.label + ' (1 July ' + f.start.slice(0, 4) + ' to 30 June ' + f.end.slice(0, 4) + ')'],
      ['Prepared', new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })],
      ['Lodging as', state.settings.household === 'combined' ? 'Couple (combined household view)' : 'Single'], []];
    rows.push(['Businesses', 'Owner', 'Income', 'Expenses', 'Net']);
    let ti = 0, te = 0;
    state.businesses.forEach((b) => {
      const pl = C().businessPL(state, b.id, fy);
      ti += pl.totalIncome; te += pl.totalExpenses;
      rows.push([b.name, personName(state, b.owner || 'me'), pl.totalIncome, pl.totalExpenses, pl.net]);
    });
    rows.push(['All businesses', '', C().r2(ti), C().r2(te), C().r2(ti - te)], []);
    people(state).forEach((p) => {
      const e = C().estimate(state, p, fy);
      rows.push([personName(state, p) + ': income and deductions'], ['Item', 'Amount']);
      e.figures.lines.forEach((l) => { if (l.amount) rows.push([l.label, l.amount]); });
      e.figures.deductions.forEach((l) => { if (l.amount) rows.push(['Less ' + l.label.toLowerCase(), -l.amount]); });
      rows.push(['Taxable income (indicative)', e.figures.taxable], ['Tax, Medicare levy and surcharge less offsets (indicative)', e.total],
        ['Less tax already paid and franking credits', -e.credits], [e.balance >= 0 ? 'Estimated amount payable' : 'Estimated refund', Math.abs(e.balance)], []);
    });
    if (people(state).length === 2) {
      const a = C().estimate(state, 'me', fy), b = C().estimate(state, 'spouse', fy);
      rows.push(['Combined household taxable income (indicative)', C().r2(a.figures.taxable + b.figures.taxable)], []);
    }
    const r = C().readiness(state, fy, '');
    rows.push(['Record status'], ['Transactions in the year', r.total], ['Reviewed', r.confirmed], ['Still to review', r.toReview],
      ['Business expenses without an invoice', r.missing.count, r.missing.amount], ['Flagged for the agent', r.askAgent], [],
      ['The estimate is a guide for planning only. It uses resident rates and leaves out the Medicare levy low-income reduction, study loan repayments and other offsets.']);
    return rows;
  }

  function sheets(state, fy) {
    const out = [{ name: 'Summary', rows: summaryRows(state, fy), widths: [52, 26, 16, 16, 16] }];
    const used = { summary: 1 };
    state.businesses.forEach((b) => {
      let name = ('PL ' + b.name).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 28).trim();
      while (used[name.toLowerCase()]) name = name.slice(0, 26) + ' ' + (Object.keys(used).length);
      used[name.toLowerCase()] = 1;
      out.push({ name, rows: plRows(state, b, fy), widths: [40, 44, 16, 16, 14] });
    });
    out.push({ name: 'Transactions', rows: transactionRows(state, fy), widths: [11, 20, 44, 12, 22, 24, 28, 36, 10, 10, 10, 13, 22, 26, 30, 9, 11] });

    const txns = C().txnsIn(state, fy).slice().sort((a, b) => a.date.localeCompare(b.date));
    const q = [['Questions for the tax agent'], [], ['Date', 'Description', 'Amount', 'Business', 'Currently recorded as', 'Note']];
    txns.filter((t) => t.askAgent).forEach((t) => q.push([t.date, t.description, t.amount, bizName(state, t.businessId), t.status === 'confirmed' ? (X().kind[t.kind] || {}).label + (t.categoryId ? ': ' + X().categoryLabel(t.kind, t.categoryId) : '') : 'Not reviewed', t.note || '']));
    q.push([], ['Points to raise']);
    C().flags(state, fy).forEach((fl) => q.push([fl.text]));
    out.push({ name: 'Questions', rows: q, widths: [11, 44, 12, 24, 36, 50] });

    const m = [['Business expenses without an invoice or receipt'], [], ['Date', 'Description', 'Amount', 'Business', 'Category', 'GST credit at risk', 'Status']];
    txns.forEach((t) => {
      if (t.status !== 'confirmed') return;
      const ev = T.reconcile.evidence(t, C().business(state, t.businessId));
      if (ev.status === 'missing' || ev.status === 'unavailable') m.push([t.date, t.description, t.amount, bizName(state, t.businessId), X().categoryLabel(t.kind, t.categoryId), ev.gstAtRisk ? 'Yes' : '', EVIDENCE[ev.status]]);
    });
    out.push({ name: 'Missing invoices', rows: m, widths: [11, 44, 12, 24, 28, 16, 22] });

    const inv = [['Invoices and receipts on file'], [], ['Date', 'Supplier or customer', 'Type', 'Number', 'Total', 'GST', 'File', 'Matched bank transaction']];
    state.invoices.filter((i) => !i.date || C().inFY(i.date, fy)).forEach((i) => {
      const t = i.txnId ? state.transactions.find((x) => x.id === i.txnId) : null;
      inv.push([i.date || '', i.supplier || '', i.type === 'sale' ? 'Sales invoice' : 'Bill or receipt', i.number || '', i.total == null ? '' : i.total, i.gst == null ? '' : i.gst, i.fileName || '', t ? t.date + ' ' + t.description : 'Not matched']);
    });
    out.push({ name: 'Invoices', rows: inv, widths: [11, 34, 16, 16, 12, 10, 30, 50] });

    const cl = [['Checklist'], [], ['For', 'Section', 'Item', 'Status', 'Figures', 'Note']];
    C().checklistItems(state, fy).forEach((r) => {
      const who = r.entityType === 'person' ? personName(state, r.entityId) : bizName(state, r.entityId);
      const vals = (r.item.fields || []).map((fd) => { const v = (r.entry.values || {})[fd.key]; return v === undefined || v === '' ? null : fd.label + ': ' + v; }).filter(Boolean).join('; ');
      cl.push([who, r.group, r.item.label, STATUS[r.entry.status] || 'To get', vals, r.entry.note || '']);
    });
    out.push({ name: 'Checklist', rows: cl, widths: [24, 24, 56, 14, 44, 40] });

    const other = [['Found in bank statements: ATO payments, other income and personal deductions'], [], ['Date', 'Account', 'Description', 'Amount', 'Type', 'Category', 'Status']];
    txns.forEach((t) => {
      const kind = t.status === 'confirmed' ? t.kind : t.suggestion && t.suggestion.kind;
      if (!['tax-payment', 'other-income', 'personal-deduction'].includes(kind)) return;
      const cat = t.status === 'confirmed' ? t.categoryId : t.suggestion.categoryId;
      other.push([t.date, accountName(state, t.accountId), t.description, t.amount, X().kind[kind].label, X().categoryLabel(kind, cat), t.status === 'confirmed' ? 'Confirmed' : 'Suggested, not reviewed']);
    });
    out.push({ name: 'ATO and other', rows: other, widths: [11, 20, 44, 12, 24, 26, 22] });
    return out;
  }

  function workbook(state, fy) {
    if (typeof XLSX === 'undefined') return null;
    const wb = XLSX.utils.book_new();
    sheets(state, fy).forEach((s) => {
      const ws = XLSX.utils.aoa_to_sheet(s.rows);
      ws['!cols'] = s.widths.map((w) => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, s.name);
    });
    return new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = (state, fy) => transactionRows(state, fy).map((r) => r.map(csvCell).join(',')).join('\r\n');

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => (typeof n === 'number' ? (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(n));

  /* A standalone page: summary, each business and the open questions. */
  function reportHtml(state, fy) {
    const table = (rows) => '<table>' + rows.map((r) => {
      if (!r.length) return '<tr class="gap"><td colspan="6"></td></tr>';
      const heading = r.length === 1;
      return '<tr' + (heading ? ' class="h"' : '') + '>' + r.map((c, i) => '<td' + (typeof c === 'number' ? ' class="n"' : '') + (heading ? ' colspan="6"' : '') + '>' + (typeof c === 'number' && i > 0 ? money(c) : esc(c)) + '</td>').join('') + '</tr>';
    }).join('') + '</table>';
    const all = sheets(state, fy);
    const keep = all.filter((s) => !['Transactions', 'Invoices', 'ATO and other'].includes(s.name));
    return '<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><title>Tax pack ' + esc(C().fyDef(fy).label) + '</title><style>' +
      'body{font:13px/1.45 -apple-system,Segoe UI,Arial,sans-serif;color:#14241d;max-width:900px;margin:24px auto;padding:0 20px}' +
      'h2{font-size:15px;margin:28px 0 6px;border-bottom:2px solid #14241d;padding-bottom:4px}table{border-collapse:collapse;width:100%}' +
      'td{padding:3px 8px 3px 0;vertical-align:top;border-bottom:1px solid #e3e8e4}td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}' +
      'tr.h td{font-weight:700;padding-top:10px;border-bottom:1px solid #9aa8a0}tr.gap td{border:0;height:8px}@media print{h2{break-after:avoid}}' +
      '</style></head><body>' + keep.map((s) => '<h2>' + esc(s.name) + '</h2>' + table(s.rows)).join('') +
      '<p style="margin-top:28px;color:#55655c">Every figure traces to the Transactions sheet of the accompanying workbook.</p></body></html>';
  }

  T.exporter = { sheets, workbook, csv, reportHtml, transactionRows };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
