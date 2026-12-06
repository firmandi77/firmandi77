/* Pairs uploaded invoices and receipts with bank transactions, and says
 * which expenses still have no paperwork behind them. */
(function (T) {
  'use strict';

  const DAY = 86400000;
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const words = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !['PTY', 'LTD', 'THE', 'AND', 'AUSTRALIA', 'GROUP', 'SERVICES'].includes(w));

  /* 0..100. Amount is the anchor; the date window and the supplier name
   * separate two payments of the same size. */
  function score(invoice, txn) {
    if (invoice.total == null || !txn) return 0;
    const isBill = invoice.type !== 'sale';
    if (isBill ? txn.amount >= 0 : txn.amount <= 0) return 0;
    const size = Math.abs(txn.amount), total = Math.abs(invoice.total);
    const diff = Math.abs(size - total);
    let s;
    if (diff < 0.011) s = 60;
    else if (size > total && diff / total <= 0.02) s = 40;        // card surcharge
    else return 0;
    if (invoice.date) {
      const gap = days(invoice.date, txn.date);                   // + means paid after the invoice date
      if (gap < -7 || gap > 75) return 0;
      s += gap >= -1 && gap <= 3 ? 20 : gap <= 35 && gap >= -7 ? 13 : 6;
    } else s += 6;
    const a = words(invoice.supplier), b = words(txn.description);
    if (a.length && b.length) {
      const hit = a.filter((w) => b.some((x) => x === w || (w.length > 4 && (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5)))))).length;
      if (hit) s += 20; else s -= 5;
    }
    return Math.max(0, Math.min(100, s));
  }

  /* Best candidates for each unmatched invoice. A match is `sure` when it is
   * strong and no other transaction scores nearly as well. */
  function propose(invoices, txns) {
    const free = txns.filter((t) => !t.invoiceId);
    const out = {};
    invoices.filter((i) => !i.txnId && i.total != null).forEach((inv) => {
      const ranked = free.map((t) => ({ txnId: t.id, score: score(inv, t) })).filter((x) => x.score >= 46).sort((x, y) => y.score - x.score).slice(0, 3);
      if (!ranked.length) return;
      const sure = ranked[0].score >= 80 && (ranked.length === 1 || ranked[0].score - ranked[1].score >= 10);
      out[inv.id] = { candidates: ranked, sure };
    });
    // Two invoices must not both be sure of the same transaction.
    const claimed = {};
    Object.keys(out).forEach((id) => {
      if (!out[id].sure) return;
      const t = out[id].candidates[0].txnId;
      if (claimed[t]) { out[id].sure = false; out[claimed[t]].sure = false; } else claimed[t] = id;
    });
    return out;
  }

  const NO_PAPER_NEEDED = ['bankfees', 'interest', 'wages', 'super', 'homeoffice'];

  /* attached | not-needed | unavailable | missing */
  function evidence(txn, business) {
    if (txn.kind !== 'business-expense' || txn.amount >= 0) return { status: 'not-needed' };
    if (txn.invoiceId) return { status: 'attached' };
    if (NO_PAPER_NEEDED.includes(txn.categoryId)) return { status: 'not-needed' };
    const size = Math.abs(txn.amount);
    const gstAtRisk = !!(business && business.gstRegistered && txn.gst === 'yes' && size > 82.5);
    return { status: txn.evidence === 'unavailable' ? 'unavailable' : 'missing', gstAtRisk };
  }

  T.reconcile = { score, propose, evidence };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
