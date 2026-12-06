/* Review, invoices, checklist, summary and the agent pack. */
(function (T) {
  'use strict';

  const X = T.tax, C = T.calc, A = T.actions, U = T.ui;
  const { ui, esc, money, whole, fmtDate, plural, opt, personName, bizName, accountName, toast, commit, render } = U;
  const S = () => T.state;
  const BUSINESS_KINDS = ['business-expense', 'business-income'];
  const CONF_LABEL = { high: 'Strong match', medium: 'Likely', low: 'Unsure' };

  // ======================================================================
  // Review
  // ======================================================================
  function reviewBase() {
    const st = S(), scope = st.settings.scope;
    return C.txnsIn(st, st.settings.fy).filter((t) => !scope || C.effectiveBusiness(t) === scope || !C.effectiveBusiness(t));
  }
  const TAB_TEST = {
    review: (t) => t.status !== 'confirmed',
    possible: (t) => t.status !== 'confirmed' && t.suggestion && t.suggestion.kind === 'business-expense',
    confirmed: (t) => t.status === 'confirmed',
    ask: (t) => t.askAgent,
    all: () => true
  };
  function reviewList() {
    const r = ui.review, q = r.q.trim().toUpperCase();
    return reviewBase().filter(TAB_TEST[r.tab]).filter((t) => (!r.account || t.accountId === r.account) && (!q || t.description.toUpperCase().includes(q)));
  }

  function defaults(t) {
    const s = t.suggestion || {};
    return { kind: s.kind || '', businessId: s.businessId || S().settings.scope || '', categoryId: s.categoryId || '', pct: s.pct == null ? 100 : s.pct, gst: s.gst || '' };
  }
  function groupsOf(list) {
    const map = new Map();
    list.forEach((t) => {
      const key = T.rules.merchantKey(t.description) + (t.amount < 0 ? '|out' : '|in');
      if (!map.has(key)) map.set(key, { key, name: T.rules.titleCase(T.rules.merchantKey(t.description)), txns: [] });
      map.get(key).txns.push(t);
    });
    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.total = g.txns.reduce((a, t) => a + t.amount, 0);
      g.first = g.txns[0];
      g.draft = Object.assign(defaults(g.first), ui.review.drafts[g.key] || {});
      g.found = g.txns.some((t) => t.suggestion && t.suggestion.found);
      g.rank = (g.found ? 2e9 : g.first.suggestion && g.first.suggestion.kind === 'business-expense' ? 1e9 : 0) + Math.abs(g.total);
    });
    return groups.sort((a, b) => b.rank - a.rank);
  }

  function decisionFields(id, d, attrs) {
    const kindSel = '<label class="field">This is<select id="' + id + '-kind" ' + attrs + ' data-field="kind">' + opt('', 'Choose…', !d.kind) + X.KINDS.map((k) => opt(k.id, k.label, d.kind === k.id)).join('') + '</select></label>';
    const cats = X.categoriesFor(d.kind);
    const bizSel = BUSINESS_KINDS.includes(d.kind) ? '<label class="field">Business<select id="' + id + '-biz" ' + attrs + ' data-field="businessId">' + opt('', 'Choose…', !d.businessId) + S().businesses.map((b) => opt(b.id, b.name, d.businessId === b.id)).join('') + '</select></label>' : '';
    const catSel = cats.length ? '<label class="field">Category<select id="' + id + '-cat" ' + attrs + ' data-field="categoryId">' + cats.map((c) => opt(c.id, c.label, d.categoryId === c.id)).join('') + '</select></label>' : '';
    const pct = d.kind === 'business-expense' ? '<label class="field narrow">Business use %<input id="' + id + '-pct" type="number" min="0" max="100" step="5" value="' + esc(d.pct) + '" ' + attrs + ' data-field="pct"></label>' : '';
    return kindSel + bizSel + catSel + pct;
  }

  function chipFor(t) {
    if (t.status === 'confirmed') {
      const label = X.kind[t.kind].label + (t.categoryId ? ' · ' + X.categoryLabel(t.kind, t.categoryId) : '');
      const cls = t.kind === 'business-expense' ? 'ok' : t.kind === 'business-income' ? 'inc' : 'plain';
      return '<span class="chip ' + cls + '">' + esc(label) + (t.kind === 'business-expense' && t.pct < 100 ? ' · ' + t.pct + '%' : '') + '</span>';
    }
    const s = t.suggestion;
    if (!s) return '<span class="chip plain">No suggestion</span>';
    if (s.kind === 'business-expense') return '<span class="chip found">Possible deduction</span>';
    return '<span class="chip plain">' + esc(X.kind[s.kind].label) + '</span>';
  }

  function txnRow(t) {
    const biz = t.status === 'confirmed' && t.businessId ? bizName(t.businessId) : '';
    const ev = t.status === 'confirmed' ? T.reconcile.evidence(t, C.business(S(), t.businessId)) : null;
    return '<tr><td class="nowrap">' + esc(fmtDate(t.date)) + '</td><td>' + esc(t.description) + '<span class="muted block">' + esc(accountName(t.accountId)) + (biz ? ' · ' + esc(biz) : '') + (t.note ? ' · ' + esc(t.note) : '') + '</span></td>' +
      '<td>' + chipFor(t) + (t.askAgent ? ' <span class="chip warn">Ask agent</span>' : '') + (ev && ev.status === 'attached' ? ' <span class="chip plain">Invoice attached</span>' : '') + '</td>' +
      '<td class="num">' + money(t.amount) + '</td><td class="actions"><button class="btn small" data-act="txn-edit" data-id="' + esc(t.id) + '">' + (t.status === 'confirmed' ? 'Edit' : 'Decide') + '</button></td></tr>';
  }
  const txnTable = (list) => '<div class="scroll"><table class="table txns"><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Recorded as</th><th scope="col" class="num">Amount</th><th></th></tr></thead><tbody>' + list.map(txnRow).join('') + '</tbody></table></div>';

  function groupCard(g, i) {
    const s = g.first.suggestion, d = g.draft, n = g.txns.length, id = 'g' + i;
    const attrs = 'data-on="g-field" data-key="' + esc(g.key) + '"';
    const accounts = Array.from(new Set(g.txns.map((t) => accountName(t.accountId)))).join(', ');
    const claim = d.kind === 'business-expense' ? Math.abs(g.total) * (Number(d.pct) || 0) / 100 : null;
    const asked = g.txns.every((t) => t.askAgent);
    const ready = d.kind && (!BUSINESS_KINDS.includes(d.kind) || d.businessId);
    const open = ui.review.open[g.key];
    return '<article class="group' + (g.found ? ' found' : '') + '"><header><div><h3>' + esc(g.name) + '</h3><p class="muted">' + plural(n, g.total < 0 ? 'payment' : 'deposit') + ' · ' + esc(accounts) + '</p></div>' +
      '<div class="group-amount"><span class="num big">' + money(g.total) + '</span>' + (claim != null ? '<span class="muted">claims ' + money(claim) + '</span>' : '') + '</div></header>' +
      '<p class="why">' + chipFor(g.first) + ' ' + (s ? esc(s.reason) + ' <span class="conf">' + CONF_LABEL[s.confidence] + (s.source === 'ai' ? ' · from Claude' : s.source === 'memory' ? ' · remembered' : '') + '</span>' : 'Nothing in the description says what this is. If it is a customer paying you or a business cost, record it.') + '</p>' +
      '<div class="decide">' + decisionFields(id, d, attrs) + '</div>' +
      '<div class="btn-row"><button class="btn primary" data-act="g-confirm" data-key="' + esc(g.key) + '"' + (ready ? '' : ' disabled') + '>Confirm ' + (n > 1 ? 'all ' + n : '') + '</button>' +
      (d.kind !== 'personal' ? '<button class="btn" data-act="g-private" data-key="' + esc(g.key) + '">Private</button>' : '') +
      '<button class="btn ghost" data-act="g-ask" data-key="' + esc(g.key) + '" aria-pressed="' + asked + '">' + (asked ? 'Flagged for agent' : 'Ask my agent') + '</button>' +
      '<button class="btn ghost" data-act="g-toggle" data-key="' + esc(g.key) + '" aria-expanded="' + !!open + '">' + (open ? 'Hide' : 'Show') + ' transactions</button></div>' +
      (open ? txnTable(g.txns) : '') + '</article>';
  }

  function bulkCandidates() {
    return reviewList().filter((t) => t.status !== 'confirmed' && t.suggestion && t.suggestion.confidence === 'high' &&
      (!BUSINESS_KINDS.includes(t.suggestion.kind) || S().businesses.some((b) => b.id === (t.suggestion.businessId || S().settings.scope))));
  }
  const unclear = () => reviewBase().filter((t) => t.status !== 'confirmed' && (!t.suggestion || (t.suggestion.source !== 'ai' && (t.suggestion.confidence === 'low' || (BUSINESS_KINDS.includes(t.suggestion.kind) && !t.suggestion.businessId)))));

  function viewReview() {
    const st = S(), r = ui.review, base = reviewBase();
    const count = (tab) => base.filter(TAB_TEST[tab]).length;
    const tabs = [['review', 'To review'], ['possible', 'Possible deductions'], ['confirmed', 'Confirmed'], ['ask', 'Ask agent'], ['all', 'All']]
      .map(([id, label]) => '<button role="tab" aria-selected="' + (r.tab === id) + '" data-act="review-tab" data-tab="' + id + '">' + label + ' <span class="count">' + count(id).toLocaleString('en-AU') + '</span></button>').join('');
    const list = reviewList();
    const open = r.tab === 'review' || r.tab === 'possible';
    const bulk = open ? bulkCandidates() : [], fuzzy = open && ui.aiOn ? unclear() : [];

    let body;
    if (!base.length) body = '<p class="empty">No transactions for ' + esc(U.fyLabel()) + ' yet. <a href="#import">Import a statement</a> to begin.</p>';
    else if (!list.length) body = '<p class="empty">' + (r.q || r.account ? 'Nothing matches that filter.' : r.tab === 'review' ? 'Everything is decided. The summary and agent pack are up to date.' : 'Nothing here.') + '</p>';
    else if (open && r.grouped) {
      const groups = groupsOf(list);
      body = groups.slice(0, r.limit).map(groupCard).join('') + (groups.length > r.limit ? '<p class="more"><button class="btn" data-act="review-more">Show ' + Math.min(30, groups.length - r.limit) + ' more of ' + groups.length + ' groups</button></p>' : '');
    } else {
      const sorted = list.slice().sort((a, b) => b.date.localeCompare(a.date)), cap = r.limit * 4;
      body = txnTable(sorted.slice(0, cap)) + (sorted.length > cap ? '<p class="more"><button class="btn" data-act="review-more">Show more of ' + sorted.length.toLocaleString('en-AU') + '</button></p>' : '');
    }

    const tools = '<div class="tools"><label class="field grow">Search<input id="review-q" type="search" value="' + esc(r.q) + '" data-input="review-q" placeholder="Supplier or description" autocomplete="off"></label>' +
      '<label class="field">Account<select id="review-account" data-on="review-account">' + opt('', 'All accounts', !r.account) + st.accounts.map((a) => opt(a.id, a.name, r.account === a.id)).join('') + '</select></label>' +
      (open ? '<label class="check"><input id="review-grouped" type="checkbox" data-on="review-grouped"' + (r.grouped ? ' checked' : '') + '> Group by supplier</label>' : '') + '</div>';
    const actions = (bulk.length || fuzzy.length || ui.busy === 'categorise') ? '<div class="btn-row bulk">' +
      (bulk.length ? '<button class="btn" data-act="bulk-confirm">Confirm ' + plural(bulk.length, 'strong match', 'strong matches') + '</button>' : '') +
      (ui.busy === 'categorise' ? '<span class="working">Claude is reading… ' + esc(ui.progress || '') + '</span><button class="btn" data-act="ai-stop">Stop</button>'
        : fuzzy.length ? '<button class="btn" data-act="ai-categorise">Ask Claude about ' + plural(Math.min(fuzzy.length, 240), 'unclear transaction') + '</button>' : '') + '</div>' : '';

    return '<h1 class="page-title">Review transactions</h1><p class="lede small">Suggestions are a starting point. You decide, and anything you are unsure about can be flagged for your agent instead of guessed.</p>' +
      '<div class="tabs" role="tablist">' + tabs + '</div>' + tools + actions + '<div class="groups">' + body + '</div>';
  }

  function applyGroup(key, fields) {
    const g = groupsOf(reviewList()).find((x) => x.key === key);
    if (!g) return;
    let done = 0, problem = null;
    g.txns.forEach((t) => { const err = A.confirm(t, fields || g.draft); if (err) problem = err; else done++; });
    if (done) A.learn(g.txns[0]);
    delete ui.review.drafts[key];
    A.refreshSuggestions();
    commit(problem && !done ? problem : plural(done, 'transaction') + ' confirmed. ' + g.name + ' will be recognised next time.');
  }

  function txnDialog(id) {
    const t = S().transactions.find((x) => x.id === id);
    if (!t) return;
    const d = t.status === 'confirmed' ? { kind: t.kind, businessId: t.businessId || '', categoryId: t.categoryId || '', pct: t.pct, gst: t.gst } : defaults(t);
    const s = t.suggestion, inv = t.invoiceId ? S().invoices.find((i) => i.id === t.invoiceId) : null;
    const fields = () => decisionFields('dlg', d, 'data-on="dlg-field"');
    const body = '<p class="dlg-txn"><strong>' + esc(t.description) + '</strong><span class="num">' + money(t.amount) + '</span></p><p class="muted">' + esc(fmtDate(t.date)) + ' · ' + esc(accountName(t.accountId)) + '</p>' +
      (s && t.status !== 'confirmed' ? '<p class="why">' + esc(s.reason) + '</p>' : '') +
      '<div class="decide" id="dlg-decide">' + fields() + '</div>' +
      '<label class="check" id="dlg-gst-row"><input name="gst" type="checkbox"' + (d.gst !== 'no' ? ' checked' : '') + '> Price includes GST</label>' +
      '<label class="field">Note for your agent<input name="note" type="text" value="' + esc(t.note || '') + '"></label>' +
      '<label class="check"><input name="ask" type="checkbox"' + (t.askAgent ? ' checked' : '') + '> Ask my agent about this one</label>' +
      '<label class="check"><input name="learn" type="checkbox" checked> Treat ' + esc(T.rules.titleCase(T.rules.merchantKey(t.description))) + ' the same way from now on</label>' +
      (inv ? '<p class="muted">Invoice attached: ' + esc(inv.fileName || inv.supplier) + '</p>' : '');
    ui.dlgDraft = d;
    U.openDialog(t.status === 'confirmed' ? 'Edit transaction' : 'Decide transaction', body, 'Confirm', (f) => {
      const err = A.confirm(t, { kind: d.kind, businessId: d.businessId, categoryId: d.categoryId, pct: d.pct, gst: f.get('gst') ? 'yes' : 'no' });
      if (err) return err;
      t.note = String(f.get('note') || '').trim();
      t.askAgent = !!f.get('ask');
      if (f.get('learn')) { A.learn(t); A.refreshSuggestions(); }
      commit();
      return null;
    }, t.status === 'confirmed' ? '<button type="button" class="btn" data-act="txn-reopen" data-id="' + esc(t.id) + '">Back to review</button>' : '');
    syncDialog();
  }
  function syncDialog() {
    const row = document.getElementById('dlg-gst-row');
    if (row) row.hidden = !BUSINESS_KINDS.includes(ui.dlgDraft.kind);
  }

  async function aiCategorise() {
    const list = unclear().slice(0, 240);
    if (!list.length || ui.busy) return;
    ui.busy = 'categorise'; ui.abort = new AbortController();
    let done = 0;
    try {
      for (let i = 0; i < list.length; i += 80) {
        ui.progress = Math.min(i + 80, list.length) + ' of ' + list.length;
        render();
        const out = await T.ai.categorise(list.slice(i, i + 80), { businesses: S().businesses, accounts: S().accounts }, ui.abort.signal);
        list.slice(i, i + 80).forEach((t) => { if (out[t.id] && t.status !== 'confirmed') { t.suggestion = out[t.id]; done++; } });
      }
    } catch (e) { toast(T.ai.explain(e)); if (!(await T.ai.available())) ui.aiOn = false; }
    ui.busy = null; ui.progress = '';
    commit(done ? 'Claude suggested ' + plural(done, 'transaction') + '. Check each before confirming.' : null);
  }

  Object.assign(U.clicks, {
    'review-tab': (el) => { ui.review.tab = el.dataset.tab; ui.review.limit = 30; render(); },
    'review-more': () => { ui.review.limit += 30; render(); },
    'g-toggle': (el) => { ui.review.open[el.dataset.key] = !ui.review.open[el.dataset.key]; render(); },
    'g-confirm': (el) => applyGroup(el.dataset.key),
    'g-private': (el) => applyGroup(el.dataset.key, { kind: 'personal' }),
    'g-ask': (el) => {
      const g = groupsOf(reviewList()).find((x) => x.key === el.dataset.key);
      if (!g) return;
      const on = !g.txns.every((t) => t.askAgent);
      g.txns.forEach((t) => { t.askAgent = on; });
      commit(on ? 'Flagged. It will appear on the Questions sheet of the pack.' : 'Flag removed.');
    },
    'txn-edit': (el) => txnDialog(el.dataset.id),
    'txn-reopen': (el) => { const t = S().transactions.find((x) => x.id === el.dataset.id); if (t) A.reopen(t); U.closeDialog(); commit('Moved back to review.'); },
    'bulk-confirm': () => {
      const list = bulkCandidates();
      let done = 0;
      list.forEach((t) => { if (!A.confirm(t, { businessId: t.suggestion.businessId || S().settings.scope })) done++; });
      commit(plural(done, 'strong match', 'strong matches') + ' confirmed. Open the Confirmed tab to change any of them.');
    },
    'ai-categorise': aiCategorise,
    'ai-stop': () => { if (ui.abort) ui.abort.abort(); }
  });
  Object.assign(U.changes, {
    'review-q': (el) => { ui.review.q = el.value; ui.review.limit = 30; render(); },
    'review-account': (el) => { ui.review.account = el.value; render(); },
    'review-grouped': (el) => { ui.review.grouped = el.checked; render(); },
    'g-field': (el) => {
      const d = ui.review.drafts[el.dataset.key] = ui.review.drafts[el.dataset.key] || {};
      d[el.dataset.field] = el.value;
      if (el.dataset.field === 'kind') { const cats = X.categoriesFor(el.value); d.categoryId = cats.length ? cats[cats.length - 1].id : ''; if (el.value === 'business-expense') d.pct = 100; }
      render();
    },
    'dlg-field': (el) => {
      const d = ui.dlgDraft;
      d[el.dataset.field] = el.value;
      if (el.dataset.field === 'kind') { const cats = X.categoriesFor(el.value); d.categoryId = cats.length ? cats[cats.length - 1].id : ''; if (el.value === 'business-expense' && !d.pct) d.pct = 100; }
      if (el.dataset.field === 'kind') { document.getElementById('dlg-decide').innerHTML = decisionFields('dlg', d, 'data-on="dlg-field"'); const k = document.getElementById('dlg-kind'); if (k) k.focus(); }
      syncDialog();
    }
  });

  // ======================================================================
  // Invoices
  // ======================================================================
  const IMAGE = /^image\/(jpeg|png|webp|gif)$/;

  async function addInvoiceFiles(files, linkTxn) {
    ui.busy = 'invoices'; render();
    let aiLeft = 10, added = 0, aiFailed = false;
    for (const file of files) {
      const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf', isImage = IMAGE.test(file.type);
      if (!isPdf && !isImage) { toast(file.name + ' was skipped. Use PDF, JPEG or PNG.'); continue; }
      const inv = { id: T.store.uid('i'), fileId: T.store.uid('f'), fileName: file.name, type: 'bill', supplier: '', abn: '', number: '', date: null, total: null, gst: null, txnId: null, source: 'manual', checked: false };
      await T.store.putFile(inv.fileId, file, file.name);
      let lines = null;
      if (isPdf) { try { lines = await U.pdfLines(file); } catch (e) { lines = null; } }
      const hasText = !!(lines && lines.join('').trim().length > 40);
      if (hasText) { const g = T.parse.guessInvoice(lines); Object.keys(g).forEach((k) => { if (g[k] !== null && g[k] !== '') inv[k] = g[k]; }); inv.source = 'text'; }
      if (ui.aiOn && aiLeft > 0 && !aiFailed) {
        try {
          let image = null;
          if (isImage && ui.canImages) image = file;
          else if (isPdf && !hasText && ui.canImages) image = await U.pdfFirstPageImage(file);
          if (hasText || image) {
            aiLeft--;
            const r = await T.ai.readInvoice({ text: hasText ? lines.join('\n') : '', image }, { businesses: S().businesses });
            if (r) { Object.keys(r).forEach((k) => { if (r[k] !== null && r[k] !== '') inv[k] = r[k]; }); inv.source = 'ai'; }
          }
        } catch (e) { aiFailed = true; toast(T.ai.explain(e)); }
      }
      if (linkTxn) {
        if (inv.total == null) inv.total = Math.abs(linkTxn.amount);
        if (!inv.date) inv.date = linkTxn.date;
        if (!inv.supplier) inv.supplier = T.rules.titleCase(T.rules.merchantKey(linkTxn.description));
        inv.type = linkTxn.amount > 0 ? 'sale' : 'bill';
      }
      S().invoices.push(inv);
      if (linkTxn) A.linkInvoice(inv, linkTxn);
      added++;
    }
    const matched = A.autoMatch();
    ui.busy = null;
    commit(added ? plural(added, 'file') + ' added' + (matched ? ', ' + matched + ' matched to a bank transaction' : '') + '. Check the details that were read.' : null);
  }

  function invoiceCard(inv, proposals) {
    const t = inv.txnId ? S().transactions.find((x) => x.id === inv.txnId) : null;
    const p = proposals[inv.id];
    let match;
    if (t) match = '<p class="match ok"><span class="chip ok">Matched</span> ' + esc(fmtDate(t.date)) + ' · ' + esc(t.description) + ' · <span class="num">' + money(t.amount) + '</span> <button class="btn small ghost" data-act="inv-unlink" data-id="' + esc(inv.id) + '">Unlink</button></p>';
    else if (inv.total == null) match = '<p class="match"><span class="chip warn">Needs the total</span> Enter the amount so it can be matched to a payment.</p>';
    else if (p) match = '<p class="match"><span class="chip found">Possible match</span></p><ul class="candidates">' + p.candidates.map((c) => { const x = S().transactions.find((y) => y.id === c.txnId); return '<li>' + esc(fmtDate(x.date)) + ' · ' + esc(x.description) + ' · <span class="num">' + money(x.amount) + '</span> <button class="btn small" data-act="inv-link" data-id="' + esc(inv.id) + '" data-txn="' + esc(x.id) + '">This one</button></li>'; }).join('') + '</ul>';
    else match = '<p class="match"><span class="chip plain">No payment found</span> No bank transaction of ' + money(inv.total) + ' near that date. It may have been paid in cash or from an account that is not imported yet.</p>';
    const bits = [inv.date ? fmtDate(inv.date) : 'No date', inv.type === 'sale' ? 'Sales invoice' : 'Bill or receipt', inv.number ? 'No. ' + inv.number : null, inv.gst != null ? 'GST ' + money(inv.gst) : null, inv.fileName].filter(Boolean);
    return '<article class="group"><header><div><h3>' + esc(inv.supplier || 'Supplier not read') + '</h3><p class="muted">' + bits.map(esc).join(' · ') + (inv.source === 'ai' ? ' · read by Claude' : inv.source === 'text' ? ' · read from the PDF text' : '') + '</p></div>' +
      '<div class="group-amount"><span class="num big">' + (inv.total == null ? '—' : money(inv.total)) + '</span></div></header>' + match +
      '<div class="btn-row"><button class="btn small" data-act="inv-edit" data-id="' + esc(inv.id) + '">Edit details</button>' + (inv.fileId ? '<button class="btn small ghost" data-act="inv-save" data-id="' + esc(inv.id) + '">Save a copy of the file</button>' : '') +
      '<button class="btn small ghost" data-act="inv-remove" data-id="' + esc(inv.id) + '">Remove</button></div></article>';
  }

  function missingList() {
    const st = S();
    return C.txnsIn(st, st.settings.fy).filter((t) => t.status === 'confirmed' && (!st.settings.scope || t.businessId === st.settings.scope))
      .map((t) => ({ t, ev: T.reconcile.evidence(t, C.business(st, t.businessId)) })).filter((x) => x.ev.status === 'missing' || x.ev.status === 'unavailable')
      .sort((a, b) => a.t.amount - b.t.amount);
  }

  function viewInvoices() {
    const st = S(), fy = st.settings.fy;
    const invoices = st.invoices.filter((i) => !i.date || C.inFY(i.date, fy));
    const missing = missingList();
    const tabs = '<div class="tabs" role="tablist"><button role="tab" aria-selected="' + (ui.invTab === 'list') + '" data-act="inv-tab" data-tab="list">Invoices and receipts <span class="count">' + invoices.length + '</span></button>' +
      '<button role="tab" aria-selected="' + (ui.invTab === 'missing') + '" data-act="inv-tab" data-tab="missing">Expenses without paperwork <span class="count">' + missing.filter((x) => x.ev.status === 'missing').length + '</span></button></div>';
    let body;
    if (ui.invTab === 'list') {
      const proposals = T.reconcile.propose(st.invoices, st.transactions);
      const order = (i) => (i.txnId ? 2 : proposals[i.id] ? 0 : 1);
      body = '<label class="drop" data-drop="invoice"><input type="file" id="file-invoice" accept=".pdf,image/jpeg,image/png,image/webp,application/pdf" multiple data-on="file-invoice">' +
        '<strong>' + (ui.busy === 'invoices' ? 'Reading files…' : 'Drop invoices and receipts here, or choose files') + '</strong><span>PDF or photo. Each one is matched to the bank payment of the same amount and date. ' +
        (ui.aiOn ? 'Claude reads the supplier, date, total and GST for the first 10 files of each batch.' : 'Text PDFs are read automatically. For photos, type the total and date after uploading.') + '</span></label>' +
        (invoices.length ? invoices.slice().sort((a, b) => order(a) - order(b) || String(b.date).localeCompare(String(a.date))).map((i) => invoiceCard(i, proposals)).join('') : '<p class="empty">No invoices loaded for ' + esc(U.fyLabel()) + '.</p>');
    } else {
      body = '<section class="card note"><p><strong>A bank line shows that you paid, not what you bought.</strong> Keep a record of each business expense for five years. A GST credit on a purchase over $82.50 needs a tax invoice. Most suppliers will reissue one if asked, and online accounts usually keep them under order history.</p></section>' +
        (missing.length ? '<div class="scroll"><table class="table txns"><thead><tr><th scope="col">Date</th><th scope="col">Expense</th><th scope="col">Status</th><th scope="col" class="num">Amount</th><th></th></tr></thead><tbody>' +
          missing.map(({ t, ev }) => '<tr><td class="nowrap">' + esc(fmtDate(t.date)) + '</td><td>' + esc(t.description) + '<span class="muted block">' + esc(bizName(t.businessId)) + ' · ' + esc(X.categoryLabel(t.kind, t.categoryId)) + '</span></td>' +
            '<td>' + (ev.status === 'unavailable' ? '<span class="chip plain">No invoice available</span>' : '<span class="chip warn">No invoice yet</span>') + (ev.gstAtRisk ? ' <span class="chip warn">GST credit at risk</span>' : '') + '</td><td class="num">' + money(t.amount) + '</td>' +
            '<td class="actions"><label class="btn small file-btn">Attach<input type="file" accept=".pdf,image/jpeg,image/png,image/webp,application/pdf" data-on="file-attach" data-id="' + esc(t.id) + '"></label> ' +
            '<button class="btn small ghost" data-act="ev-toggle" data-id="' + esc(t.id) + '">' + (ev.status === 'unavailable' ? 'Still looking' : 'Cannot get one') + '</button></td></tr>').join('') + '</tbody></table></div>'
          : '<p class="empty">Every confirmed expense that needs paperwork has it.</p>');
    }
    return '<h1 class="page-title">Invoices and receipts</h1>' + tabs + '<div class="groups">' + body + '</div>';
  }

  function invoiceDialog(id) {
    const inv = S().invoices.find((i) => i.id === id);
    if (!inv) return;
    const body = '<label class="field">Supplier or customer<input name="supplier" type="text" value="' + esc(inv.supplier || '') + '"></label>' +
      '<div class="form-row"><label class="field">Date<input name="date" type="date" value="' + esc(inv.date || '') + '"></label>' +
      '<label class="field">Total incl. GST<input name="total" type="number" step="0.01" min="0" value="' + (inv.total == null ? '' : inv.total) + '"></label>' +
      '<label class="field">GST included<input name="gst" type="number" step="0.01" min="0" value="' + (inv.gst == null ? '' : inv.gst) + '"></label></div>' +
      '<div class="form-row"><label class="field">Type<select name="type">' + opt('bill', 'Bill or receipt (I paid)', inv.type !== 'sale') + opt('sale', 'Sales invoice (I was paid)', inv.type === 'sale') + '</select></label>' +
      '<label class="field">Invoice number<input name="number" type="text" value="' + esc(inv.number || '') + '"></label></div>';
    U.openDialog('Invoice details', body, 'Save', (f) => {
      const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
      Object.assign(inv, { supplier: String(f.get('supplier') || '').trim(), date: f.get('date') || null, total: num(f.get('total')), gst: num(f.get('gst')), type: f.get('type'), number: String(f.get('number') || '').trim(), checked: true });
      const n = inv.txnId ? 0 : A.autoMatch();
      commit(n ? 'Saved and matched to a bank transaction.' : 'Saved.');
      return null;
    });
  }

  Object.assign(U.clicks, {
    'inv-tab': (el) => { ui.invTab = el.dataset.tab; render(); },
    'inv-edit': (el) => invoiceDialog(el.dataset.id),
    'inv-link': (el) => { const inv = S().invoices.find((i) => i.id === el.dataset.id), t = S().transactions.find((x) => x.id === el.dataset.txn); if (inv && t) { A.linkInvoice(inv, t); commit('Matched.'); } },
    'inv-unlink': (el) => { const inv = S().invoices.find((i) => i.id === el.dataset.id); if (inv) { A.unlinkInvoice(inv); commit('Unlinked.'); } },
    'inv-remove': (el) => U.confirmBox('Remove this invoice', 'The file is deleted from this browser and any match is undone.', 'Remove invoice', () => { const inv = S().invoices.find((i) => i.id === el.dataset.id); if (inv) A.removeInvoice(inv); commit('Invoice removed.'); }),
    'inv-save': async (el) => {
      const inv = S().invoices.find((i) => i.id === el.dataset.id), f = inv && await T.store.getFile(inv.fileId);
      if (!f) { toast('The file is no longer stored in this browser.'); return; }
      const res = await T.ai.saveFile(f.name || inv.fileName, f.blob, f.type);
      if (!res.ok) toast(res.message);
    },
    'ev-toggle': (el) => { const t = S().transactions.find((x) => x.id === el.dataset.id); if (t) { t.evidence = t.evidence === 'unavailable' ? null : 'unavailable'; commit(); } }
  });
  Object.assign(U.changes, {
    'file-invoice': (el) => { const files = Array.from(el.files || []); el.value = ''; if (files.length) addInvoiceFiles(files, null); },
    'file-attach': (el) => { const files = Array.from(el.files || []), t = S().transactions.find((x) => x.id === el.dataset.id); el.value = ''; if (files.length && t) addInvoiceFiles(files.slice(0, 1), t); }
  });
  U.addInvoiceFiles = addInvoiceFiles;

  // ======================================================================
  // Checklist
  // ======================================================================
  function checklistItem(r, fy) {
    const e = r.entry, base = 'cl-' + r.entityId + '-' + r.item.id, attrs = 'data-entity="' + esc(r.entityId) + '" data-item="' + esc(r.item.id) + '"';
    const seg = [['todo', 'To get'], ['have', 'Have it'], ['na', 'Not applicable']].map(([v, l]) => '<button type="button" data-act="cl-status" ' + attrs + ' data-status="' + v + '" aria-pressed="' + (e.status === v) + '">' + l + '</button>').join('');
    const fields = (r.item.fields || []).map((f) => {
      const v = (e.values || {})[f.key], id = base + '-' + f.key, a = 'id="' + id + '" data-on="cl-value" ' + attrs + ' data-key="' + f.key + '"';
      if (f.type === 'yesno') return '<label class="field">' + esc(f.label) + '<select ' + a + '>' + opt('', 'Not answered', !v) + opt('yes', 'Yes', v === 'yes') + opt('no', 'No', v === 'no') + '</select></label>';
      if (f.type === 'choice') return '<label class="field">' + esc(f.label) + '<select ' + a + '>' + f.options.map((o) => opt(o[0], o[1], (v || '') === o[0])).join('') + '</select></label>';
      return '<label class="field narrow">' + esc(f.label) + '<input type="number" ' + (f.type === 'money' ? 'step="0.01"' : 'step="1" min="0"') + ' value="' + esc(v == null ? '' : v) + '" ' + a + '></label>';
    }).join('');
    let hint = '';
    if (r.item.hint) {
      const h = C.hintTotal(S(), fy, r.entityId, r.entityType, r.item.hint);
      if (h.count) hint = '<p class="hint found-hint">Your statements show ' + money(h.amount) + ' across ' + plural(h.count, 'transaction') + ' that look like this. <a href="#review">See them</a></p>';
    }
    return '<li class="cl-item ' + e.status + '"><div class="cl-main"><strong>' + esc(r.item.label) + '</strong>' + (r.item.help ? '<span class="muted">' + esc(r.item.help) + '</span>' : '') + hint +
      (fields ? '<div class="decide">' + fields + '</div>' : '') +
      '<label class="field note-field">Note<input id="' + base + '-note" type="text" value="' + esc(e.note || '') + '" data-on="cl-note" ' + attrs + ' placeholder="Where it is, or what is still missing"></label></div>' +
      '<div class="seg small" role="group" aria-label="Status of ' + esc(r.item.label) + '">' + seg + '</div></li>';
  }

  function viewChecklist() {
    const st = S(), fy = st.settings.fy, rows = C.checklistItems(st, fy);
    const entities = [];
    rows.forEach((r) => { if (!entities.some((e) => e.id === r.entityId)) entities.push({ id: r.entityId, type: r.entityType }); });
    const shown = entities.filter((e) => e.type === 'person' || !st.settings.scope || e.id === st.settings.scope);
    const sections = shown.map((e) => {
      const p = C.checklistProgress(st, fy, e.id), mine = rows.filter((r) => r.entityId === e.id);
      const groups = [];
      mine.forEach((r) => { let g = groups.find((x) => x.name === r.group); if (!g) { g = { name: r.group, rows: [] }; groups.push(g); } g.rows.push(r); });
      return '<section class="card"><div class="card-head"><h2>' + esc(e.type === 'person' ? personName(e.id) + (e.id === 'me' ? ' (personal return)' : ' (partner’s return)') : bizName(e.id)) + '</h2>' +
        '<span class="step-meter">' + U.meter(p.pct, p.done + ' of ' + p.total + ' sorted') + '<span class="num">' + p.done + '/' + p.total + '</span></span></div>' +
        groups.map((g) => '<h3 class="cl-group">' + esc(g.name) + '</h3><ul class="cl">' + g.rows.map((r) => checklistItem(r, fy)).join('') + '</ul>').join('') + '</section>';
    }).join('');
    return '<h1 class="page-title">Tax agent checklist</h1><p class="lede small">What a tax agent asks a sole trader for. Mark what you have, type the figures you know, and mark the rest not applicable so nothing is left open.</p>' + sections;
  }

  Object.assign(U.clicks, {
    'cl-status': (el) => { A.setChecklist(S().settings.fy, el.dataset.entity, el.dataset.item, { status: el.dataset.status }); commit(); }
  });
  Object.assign(U.changes, {
    'cl-value': (el) => { A.setChecklist(S().settings.fy, el.dataset.entity, el.dataset.item, { values: { [el.dataset.key]: el.value } }); commit(); },
    'cl-note': (el) => { A.setChecklist(S().settings.fy, el.dataset.entity, el.dataset.item, { note: el.value.trim() }); T.store.save(); }
  });

  // ======================================================================
  // Summary
  // ======================================================================
  function plCard(b, fy) {
    const pl = C.businessPL(S(), b.id, fy);
    const inc = X.INCOME_CATEGORIES.filter((c) => pl.income[c.id]).map((c) => '<tr><td>' + esc(c.label) + '</td><td></td><td class="num">' + money(pl.income[c.id]) + '</td></tr>').join('');
    const exp = X.EXPENSE_CATEGORIES.filter((c) => pl.expenses[c.id]).sort((a, c) => pl.expenses[c.id] - pl.expenses[a.id]).map((c) => '<tr><td>' + esc(c.label) + '</td><td class="muted">' + esc(c.ret) + '</td><td class="num">' + money(pl.expenses[c.id]) + '</td></tr>').join('');
    const adj = pl.adjustments.length ? '<ul class="notes">' + pl.adjustments.map((a) => '<li>' + esc(a.label) + '</li>').join('') + '</ul>' : '';
    let gst = '';
    if (b.gstRegistered) {
      const qs = C.quarters(S(), b.id, fy);
      gst = '<h3 class="cl-group">GST by quarter, to compare with the BAS you lodged</h3><div class="scroll"><table class="table"><thead><tr><th scope="col">Quarter</th><th scope="col" class="num">Sales incl. GST (G1)</th><th scope="col" class="num">GST on sales (1A)</th><th scope="col" class="num">GST on purchases (1B)</th><th scope="col" class="num">Net GST</th></tr></thead><tbody>' +
        qs.map((q) => '<tr><th scope="row">' + q.label + '</th><td class="num">' + money(q.sales) + '</td><td class="num">' + money(q.gstOnSales) + '</td><td class="num">' + money(q.gstOnPurchases) + '</td><td class="num">' + money(q.net) + '</td></tr>').join('') + '</tbody></table></div>';
    }
    return '<section class="card"><div class="card-head"><h2>' + esc(b.name) + '</h2><span class="muted">' + (b.gstRegistered ? 'Figures exclude GST' : 'Not registered for GST') + (U.combined() ? ' · ' + esc(personName(b.owner || 'me')) : '') + '</span></div>' +
      (inc || exp ? '<div class="scroll"><table class="table pl"><tbody><tr class="section"><th scope="colgroup" colspan="3">Income</th></tr>' + (inc || '<tr><td colspan="3" class="muted">None confirmed yet</td></tr>') +
        '<tr class="total"><th scope="row" colspan="2">Total income</th><td class="num">' + money(pl.totalIncome) + '</td></tr><tr class="section"><th scope="col">Expenses</th><th scope="col">Line on the return</th><th></th></tr>' + (exp || '<tr><td colspan="3" class="muted">None confirmed yet</td></tr>') +
        '<tr class="total"><th scope="row" colspan="2">Total expenses</th><td class="num">' + money(pl.totalExpenses) + '</td></tr><tr class="net"><th scope="row" colspan="2">Net business income</th><td class="num">' + money(pl.net) + '</td></tr></tbody></table></div>' + adj + gst
        : '<p class="empty">No confirmed transactions for this business in ' + esc(U.fyLabel()) + '.</p>') + '</section>';
  }

  function estimateCard(personId, fy) {
    const e = C.estimate(S(), personId, fy), f = e.figures;
    const line = (label, amount, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + esc(label) + '</th><td class="num">' + money(amount) + '</td></tr>';
    return '<section class="card"><div class="card-head"><h2>' + esc(personName(personId)) + '</h2><span class="chip plain">Indicative estimate</span></div><div class="scroll"><table class="table pl"><tbody>' +
      f.lines.filter((l) => l.amount).map((l) => line(l.label, l.amount)).join('') + f.deductions.filter((l) => l.amount).map((l) => line('Less ' + l.label.toLowerCase(), -l.amount)).join('') +
      line('Taxable income', f.taxable, 'total') + line('Income tax', e.gross) + (e.lito ? line('Less low income offset', -e.lito) : '') + (e.sbito ? line('Less small business offset', -e.sbito) : '') +
      line('Medicare levy', e.medicare) + (e.mls ? line('Medicare levy surcharge', e.mls) : '') + line('Tax for the year', e.total, 'total') +
      (e.credits ? line('Less tax already paid and franking credits', -e.credits) : '') + line(e.balance >= 0 ? 'Estimated amount to pay' : 'Estimated refund', Math.abs(e.balance), 'net') + '</tbody></table></div>' +
      (e.notes.length ? '<ul class="notes">' + e.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') + '</section>';
  }

  function viewSummary() {
    const st = S(), fy = st.settings.fy, r = C.readiness(st, fy, st.settings.scope);
    if (!st.businesses.length) return '<h1 class="page-title">Summary</h1><section class="card"><p class="empty">Add a business first. <a href="#setup">Go to set up</a></p></section>';
    const people = U.combined() ? ['me', 'spouse'] : ['me'];
    let household = '';
    if (U.combined()) {
      const a = C.estimate(st, 'me', fy), b = C.estimate(st, 'spouse', fy);
      household = '<section class="card"><h2>Combined household</h2><div class="scroll"><table class="table pl"><tbody><tr><th scope="row">' + esc(personName('me')) + ' taxable income</th><td class="num">' + money(a.figures.taxable) + '</td></tr><tr><th scope="row">' + esc(personName('spouse')) + ' taxable income</th><td class="num">' + money(b.figures.taxable) + '</td></tr>' +
        '<tr class="total"><th scope="row">Combined taxable income</th><td class="num">' + money(a.figures.taxable + b.figures.taxable) + '</td></tr><tr class="net"><th scope="row">Combined ' + (a.balance + b.balance >= 0 ? 'amount to pay' : 'refund') + '</th><td class="num">' + money(Math.abs(a.balance + b.balance)) + '</td></tr></tbody></table></div>' +
        '<p class="muted">Each of you lodges a separate return. The combined figure matters for the Medicare levy surcharge, the private health rebate and family payments.</p></section>';
    }
    return '<h1 class="page-title">Summary for ' + esc(U.fyLabel()) + '</h1>' +
      (r.toReview ? '<div class="banner warn"><span>' + plural(r.toReview, 'transaction') + ' not reviewed yet, so these figures are incomplete.</span><a class="btn small" href="#review">Review</a></div>' : '') +
      U.visibleBusinesses().map((b) => plCard(b, fy)).join('') +
      '<h2 class="section-title">Personal returns</h2><p class="muted">A planning guide, not tax advice. It uses resident rates and the figures typed into the checklist, and leaves out the Medicare levy low-income reduction, study loan repayments and other offsets. Your agent’s calculation is the one that counts.</p>' +
      people.map((p) => estimateCard(p, fy)).join('') + household;
  }

  // ======================================================================
  // Agent pack
  // ======================================================================
  function agentNote() {
    const st = S(), fy = st.settings.fy, f = C.fyDef(fy), r = C.readiness(st, fy, ''), cl = C.checklistProgress(st, fy);
    const lines = ['Hi,', '', 'Attached is my information pack for the ' + f.label + ' income year (1 July ' + f.start.slice(0, 4) + ' to 30 June ' + f.end.slice(0, 4) + ').', '',
      'Businesses (sole trader): ' + (st.businesses.map((b) => b.name + (b.gstRegistered ? ' (GST registered)' : '')).join('; ') || 'none'),
      'Lodging as: ' + (U.combined() ? 'couple, both returns' : 'single'), '',
      'In the workbook:', '- Summary and a profit and loss for each business, with expenses mapped to the business schedule labels',
      '- Every bank transaction with how I treated it, the business-use percentage and GST',
      '- Questions: ' + r.askAgent + ' transactions I would like your view on',
      '- Missing invoices: ' + r.missing.count + ' expenses (' + whole(r.missing.amount) + ') where I have no invoice yet',
      '- Checklist: ' + cl.done + ' of ' + cl.total + ' items sorted'];
    if (r.toReview) lines.push('', 'Still open: ' + r.toReview + ' transactions I have not classified.');
    lines.push('', 'Please let me know what else you need.', '', 'Thanks,', st.people.me.name || '');
    return lines.join('\n');
  }

  function viewPack() {
    const st = S(), fy = st.settings.fy, r = C.readiness(st, fy, ''), cl = C.checklistProgress(st, fy);
    const checks = [
      [r.total > 0, r.total ? plural(r.total, 'transaction') + ' loaded for the year' : 'No statements loaded for this year', 'import'],
      [r.toReview === 0 && r.total > 0, r.toReview ? plural(r.toReview, 'transaction') + ' still to review' : 'Every transaction reviewed', 'review'],
      [r.missing.count === 0, r.missing.count ? plural(r.missing.count, 'expense') + ' without an invoice (they are listed for your agent)' : 'No expenses are missing paperwork', 'invoices'],
      [cl.done === cl.total, cl.done === cl.total ? 'Checklist complete' : (cl.total - cl.done) + ' checklist items still open', 'checklist']
    ];
    return '<h1 class="page-title">Agent pack</h1>' +
      '<section class="card"><h2>Before you send it</h2><ul class="checks">' + checks.map((c) => '<li class="' + (c[0] ? 'done' : 'open') + '"><span class="check-icon" aria-hidden="true">' + (c[0] ? '✓' : '•') + '</span><span>' + esc(c[1]) + '</span>' + (c[0] ? '' : '<a href="#' + c[2] + '">Fix</a>') + '</li>').join('') + '</ul>' +
      '<p class="muted">You can send the pack with items still open. They are listed inside it so your agent knows what is outstanding.</p></section>' +

      '<section class="card"><h2>Download for ' + esc(U.fyLabel()) + '</h2><div class="downloads">' +
      '<div><h3>Excel workbook</h3><p class="muted">Summary, a profit and loss per business, every transaction, questions, missing invoices, the invoice register and the checklist.</p><button class="btn primary" data-act="dl-xlsx">Download workbook</button></div>' +
      '<div><h3>Printable summary</h3><p class="muted">The headline pages as one document. Open it in a browser and print to PDF if your agent prefers paper.</p><button class="btn" data-act="dl-html">Download summary</button></div>' +
      '<div><h3>Transactions only</h3><p class="muted">A plain CSV for importing into accounting software.</p><button class="btn" data-act="dl-csv">Download CSV</button></div></div></section>' +

      '<section class="card"><div class="card-head"><h2>Note to your agent</h2><button class="btn small" data-act="copy-note">Copy</button></div><pre class="note-text" id="agent-note">' + esc(agentNote()) + '</pre></section>' +

      '<section class="card"><h2>Backup</h2><p class="muted">Everything is stored in this browser on this device and nowhere else. Download a backup after each session, and use it to move to another device.</p>' +
      '<label class="check"><input id="backup-files" type="checkbox" checked> Include invoice files</label>' +
      '<div class="btn-row"><button class="btn" data-act="backup-save">Download backup</button><label class="btn file-btn">Restore from a backup<input type="file" accept=".json,application/json" data-on="backup-restore"></label>' +
      '<button class="btn danger" data-act="wipe">Delete everything</button></div></section>';
  }

  async function download(name, make, mime) {
    let data;
    try { data = await make(); } catch (e) { toast('The file could not be built. Try the CSV download instead.'); return; }
    if (!data) { toast('The spreadsheet builder could not be loaded. Download the CSV instead.'); return; }
    const res = await T.ai.saveFile(name, data, mime);
    if (!res.ok) toast(res.message);
    else toast(res.uncertain ? 'Download started. If nothing arrived, open this page in a browser tab.' : 'Saved ' + name);
  }
  const stamp = () => 'tax-pack-' + S().settings.fy;

  Object.assign(U.clicks, {
    'dl-xlsx': () => download(stamp() + '.xlsx', async () => { await U.loadXlsx(); return T.exporter.workbook(S(), S().settings.fy); }),
    'dl-html': () => download(stamp() + '-summary.html', async () => T.exporter.reportHtml(S(), S().settings.fy), 'text/html'),
    'dl-csv': () => download(stamp() + '-transactions.csv', async () => T.exporter.csv(S(), S().settings.fy), 'text/csv'),
    'backup-save': () => download('tax-pack-backup-' + new Date().toISOString().slice(0, 10) + '.json', () => T.store.exportBackup(document.getElementById('backup-files').checked), 'application/json'),
    'copy-note': async () => {
      const text = document.getElementById('agent-note').textContent;
      try { await navigator.clipboard.writeText(text); toast('Copied.'); }
      catch (e) { const range = document.createRange(); range.selectNodeContents(document.getElementById('agent-note')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); toast('Selected. Press Ctrl+C or ⌘C to copy.'); }
    },
    'wipe': () => U.confirmBox('Delete everything', 'All businesses, transactions, invoices and checklist answers are removed from this browser. This cannot be undone unless you have a backup.', 'Delete everything', async () => { await T.store.reset(); ui.review.drafts = {}; ui.draft = null; U.go('setup'); toast('Everything was deleted.'); })
  });
  Object.assign(U.changes, {
    'backup-restore': async (el) => {
      const file = el.files && el.files[0]; el.value = '';
      if (!file) return;
      try { await T.store.importBackup(await file.text()); ui.review.drafts = {}; U.go('overview'); toast('Backup restored.'); }
      catch (e) { toast(e.message || 'That backup could not be read.'); }
    }
  });

  Object.assign(T.views, { review: viewReview, invoices: viewInvoices, checklist: viewChecklist, summary: viewSummary, pack: viewPack });
})(globalThis.TaxApp = globalThis.TaxApp || {});
