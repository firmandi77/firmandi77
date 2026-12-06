/* Every change to the working data goes through here, so the screens stay
 * thin and the rules can be tested without a browser. */
(function (T) {
  'use strict';

  const S = () => T.state;
  const account = (id) => S().accounts.find((a) => a.id === id) || null;
  const BUSINESS_KINDS = ['business-expense', 'business-income'];

  function suggestFor(t) {
    return T.rules.suggest(t, { account: account(t.accountId), businesses: S().businesses, learned: S().learned, fy: S().settings.fy });
  }

  /* Recomputes rule suggestions for unreviewed rows, keeping AI answers. */
  function refreshSuggestions() {
    S().transactions.forEach((t) => {
      if (t.status === 'confirmed') return;
      if (t.suggestion && t.suggestion.source === 'ai') {
        if (t.suggestion.businessId && !S().businesses.some((b) => b.id === t.suggestion.businessId)) t.suggestion.businessId = null;
        return;
      }
      t.suggestion = suggestFor(t);
    });
  }

  function importRows(accountId, rows, fileName) {
    const existing = new Set(S().transactions.filter((t) => t.accountId === accountId).map((t) => t.key));
    const keys = T.parse.dedupeKeys(accountId, rows);
    const importId = T.store.uid('imp');
    let added = 0, duplicates = 0;
    rows.forEach((r, i) => {
      if (existing.has(keys[i])) { duplicates++; return; }
      const t = { id: T.store.uid('t'), key: keys[i], importId, accountId, date: r.date, description: r.description, amount: r.amount, balance: r.balance == null ? null : r.balance, status: 'new' };
      t.suggestion = suggestFor(t);
      S().transactions.push(t);
      added++;
    });
    if (added) S().imports.push({ id: importId, accountId, fileName: fileName || 'Statement', at: new Date().toISOString(), count: added });
    return { added, duplicates, importId };
  }

  function removeImport(importId) {
    const gone = new Set(S().transactions.filter((t) => t.importId === importId).map((t) => t.id));
    S().invoices.forEach((i) => { if (gone.has(i.txnId)) i.txnId = null; });
    S().transactions = S().transactions.filter((t) => t.importId !== importId);
    S().imports = S().imports.filter((i) => i.id !== importId);
  }

  /* Confirms a row. `fields` overrides the suggestion. Returns a message
   * when something is still missing, otherwise null. */
  function confirm(t, fields) {
    const src = Object.assign({}, t.status === 'confirmed' ? t : (t.suggestion || {}), fields || {});
    if (!src.kind) return 'Choose what this transaction is.';
    if (BUSINESS_KINDS.includes(src.kind) && !S().businesses.some((b) => b.id === src.businessId)) return 'Choose which business this belongs to.';
    const cats = T.tax.categoriesFor(src.kind);
    t.kind = src.kind;
    t.businessId = BUSINESS_KINDS.includes(src.kind) ? src.businessId : null;
    t.categoryId = cats.length ? (cats.some((c) => c.id === src.categoryId) ? src.categoryId : cats[cats.length - 1].id) : null;
    const pct = Number(src.pct);
    t.pct = src.kind === 'business-expense' ? (Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 100) : 100;
    t.gst = BUSINESS_KINDS.includes(src.kind) ? (src.gst === 'no' ? 'no' : src.gst === 'yes' ? 'yes' : T.rules.defaultGst(src.kind, t.categoryId)) : 'no';
    t.status = 'confirmed';
    return null;
  }

  function reopen(t) {
    t.status = 'new';
    if (!t.suggestion) t.suggestion = { kind: t.kind, categoryId: t.categoryId, businessId: t.businessId, pct: t.pct, gst: t.gst, confidence: 'medium', source: 'memory', reason: 'Your earlier answer.', found: false };
  }

  /* Remembers the owner's answer for this merchant so the next statement
   * arrives already classified. */
  function learn(t) {
    if (t.status !== 'confirmed') return;
    S().learned[T.rules.merchantKey(t.description)] = { dir: t.amount < 0 ? 'out' : 'in', kind: t.kind, categoryId: t.categoryId, businessId: t.businessId, pct: t.pct, gst: t.gst };
  }

  function linkInvoice(inv, t) {
    if (inv.txnId) { const old = S().transactions.find((x) => x.id === inv.txnId); if (old) old.invoiceId = null; }
    if (t.invoiceId) { const other = S().invoices.find((x) => x.id === t.invoiceId); if (other) other.txnId = null; }
    inv.txnId = t.id; t.invoiceId = inv.id; t.evidence = null;
    if (inv.gst != null && inv.total) t.gst = inv.gst > 0 ? 'yes' : 'no';
  }
  function unlinkInvoice(inv) {
    const t = S().transactions.find((x) => x.id === inv.txnId);
    if (t) t.invoiceId = null;
    inv.txnId = null;
  }
  /* Links every invoice that has one clear match. Returns how many. */
  function autoMatch() {
    const p = T.reconcile.propose(S().invoices, S().transactions);
    let n = 0;
    Object.keys(p).forEach((id) => {
      if (!p[id].sure) return;
      const inv = S().invoices.find((i) => i.id === id), t = S().transactions.find((x) => x.id === p[id].candidates[0].txnId);
      if (inv && t && !t.invoiceId) { linkInvoice(inv, t); n++; }
    });
    return n;
  }
  function removeInvoice(inv) {
    unlinkInvoice(inv);
    S().invoices = S().invoices.filter((i) => i.id !== inv.id);
    if (inv.fileId) T.store.deleteFile(inv.fileId);
  }

  function removeBusiness(id) {
    S().businesses = S().businesses.filter((b) => b.id !== id);
    S().accounts.forEach((a) => { if (a.defaultBusinessId === id) a.defaultBusinessId = null; });
    S().transactions.forEach((t) => { if (t.businessId === id) { t.businessId = null; if (BUSINESS_KINDS.includes(t.kind)) reopen(t); } });
    Object.keys(S().learned).forEach((k) => { if (S().learned[k].businessId === id) delete S().learned[k]; });
    Object.keys(S().checklist).forEach((fy) => { delete S().checklist[fy][id]; });
    if (S().settings.scope === id) S().settings.scope = '';
    refreshSuggestions();
  }
  function removeAccount(id) {
    const gone = new Set(S().transactions.filter((t) => t.accountId === id).map((t) => t.id));
    S().invoices.forEach((i) => { if (gone.has(i.txnId)) i.txnId = null; });
    S().transactions = S().transactions.filter((t) => t.accountId !== id);
    S().imports = S().imports.filter((i) => i.accountId !== id);
    S().accounts = S().accounts.filter((a) => a.id !== id);
  }

  function setChecklist(fy, entityId, itemId, patch) {
    const c = S().checklist;
    c[fy] = c[fy] || {}; c[fy][entityId] = c[fy][entityId] || {};
    const e = c[fy][entityId][itemId] || { status: 'todo', note: '', values: {} };
    if (patch.values) e.values = Object.assign({}, e.values, patch.values);
    if (patch.status) e.status = patch.status;
    if (patch.note !== undefined) e.note = patch.note;
    // Typing a figure means the owner has the document.
    if (patch.values && e.status === 'todo' && Object.values(e.values).some((v) => v !== '' && v != null)) e.status = 'have';
    c[fy][entityId][itemId] = e;
  }

  T.actions = { suggestFor, refreshSuggestions, importRows, removeImport, confirm, reopen, learn, linkInvoice, unlinkInvoice, autoMatch, removeInvoice, removeBusiness, removeAccount, setChecklist };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
