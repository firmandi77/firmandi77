/* Shell, shared helpers and the first four screens: overview, set-up,
 * statement import. The remaining screens are in views.js. */
(function (T) {
  'use strict';

  const X = T.tax, C = T.calc, A = T.actions;
  const S = () => T.state;
  const ui = {
    route: 'overview',
    review: { tab: 'review', q: '', account: '', grouped: true, open: {}, drafts: {}, limit: 30 },
    invTab: 'list', draft: null, importAccount: '', busy: null, aiOn: false, aiReady: false, canImages: false
  };
  const ROUTES = ['overview', 'setup', 'import', 'review', 'invoices', 'checklist', 'summary', 'pack'];

  // ---- formatting -------------------------------------------------------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const whole = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-AU');
  const fmtDate = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const plural = (n, one, many) => n.toLocaleString('en-AU') + ' ' + (n === 1 ? one : many || one + 's');
  const opt = (value, label, selected) => '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
  const personName = (id) => (S().people[id] && S().people[id].name) || (id === 'me' ? 'You' : id === 'spouse' ? 'Partner' : 'Joint');
  const bizName = (id) => { const b = C.business(S(), id); return b ? b.name : ''; };
  const accountName = (id) => { const a = S().accounts.find((x) => x.id === id); return a ? a.name : ''; };
  const combined = () => S().settings.household === 'combined';
  const fyLabel = () => C.fyDef(S().settings.fy).label;

  // ---- small services ---------------------------------------------------
  let toastTimer;
  function toast(message) {
    const el = document.getElementById('toast');
    el.textContent = message; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 5200);
  }
  const scripts = {};
  function loadScript(url) {
    if (!scripts[url]) {
      scripts[url] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = url; s.onload = resolve;
        s.onerror = () => { delete scripts[url]; reject(new Error('offline')); };
        document.head.appendChild(s);
      });
    }
    return scripts[url];
  }
  async function loadPdf() {
    await loadScript('vendor/pdf.min.js');
    // The worker code runs on the page itself, so it works from a file and inside a sandboxed frame.
    await loadScript('vendor/pdf.worker.min.js');
    return window.pdfjsLib;
  }
  const loadXlsx = () => loadScript('vendor/xlsx.full.min.js');

  async function pdfLines(file) {
    const lib = await loadPdf();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const lines = [];
    for (let p = 1; p <= Math.min(doc.numPages, 80); p++) {
      const content = await (await doc.getPage(p)).getTextContent();
      T.parse.pdfItemsToLines(content.items).forEach((l) => lines.push(l));
    }
    return lines;
  }
  async function pdfFirstPageImage(file) {
    const lib = await loadPdf();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const page = await doc.getPage(1), viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  // ---- dialogs ----------------------------------------------------------
  let dialogSubmit = null;
  function openDialog(title, body, submitLabel, onSubmit, extraButtons) {
    const dlg = document.getElementById('dlg');
    dlg.innerHTML = '<form id="dlg-form" novalidate><h2>' + esc(title) + '</h2><div class="dlg-body">' + body + '</div><p class="dlg-error" id="dlg-error" role="alert"></p>' +
      '<div class="dlg-actions">' + (extraButtons || '') + '<button type="button" class="btn ghost" data-act="dlg-close">Cancel</button>' +
      (submitLabel ? '<button type="submit" class="btn primary">' + esc(submitLabel) + '</button>' : '') + '</div></form>';
    dialogSubmit = onSubmit;
    if (!dlg.open) dlg.showModal();
  }
  function closeDialog() { const dlg = document.getElementById('dlg'); if (dlg.open) dlg.close(); dialogSubmit = null; }
  function confirmBox(title, message, okLabel, fn) {
    openDialog(title, '<p>' + esc(message) + '</p>', okLabel, () => { fn(); return null; });
  }

  function commit(message) {
    T.store.save();
    render();
    if (message) toast(message);
  }

  // ---- chrome -----------------------------------------------------------
  function renderChrome() {
    const st = S(), fy = st.settings.fy;
    document.getElementById('fy').innerHTML = Object.keys(X.FY).map((id) => opt(id, X.FY[id].label, id === fy)).join('');
    document.getElementById('scope').innerHTML = opt('', 'All businesses', !st.settings.scope) + st.businesses.map((b) => opt(b.id, b.name, st.settings.scope === b.id)).join('');
    document.querySelectorAll('[data-household]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.household === st.settings.household)));

    const r = C.readiness(st, fy, st.settings.scope), cl = C.checklistProgress(st, fy);
    const badges = { review: r.toReview, invoices: r.missing.count, checklist: cl.total - cl.done };
    document.querySelectorAll('#nav a').forEach((a) => {
      const route = a.getAttribute('href').slice(1);
      if (route === ui.route) {
        a.setAttribute('aria-current', 'page');
        // On narrow screens the steps scroll sideways; keep the current one in view.
        const strip = a.closest('ol');
        if (strip && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = Math.max(0, a.offsetLeft - strip.offsetLeft - 12);
      } else a.removeAttribute('aria-current');
      const b = a.querySelector('.badge');
      if (b) { const n = badges[route] || 0; b.textContent = n ? n.toLocaleString('en-AU') : ''; b.hidden = !n; }
    });

    const banners = [];
    if (st.settings.example) banners.push('<div class="banner example"><span><strong>Example data.</strong> Alex and both businesses are made up so you can see how it works.</span><button class="btn small" data-act="start-own">Start with my own data</button></div>');
    if (T.store.mode() === 'memory') banners.push('<div class="banner warn"><span><strong>Not being saved.</strong> This browser is not keeping data between visits. Download a backup from the Agent pack screen before you close the page.</span></div>');
    document.getElementById('banner').innerHTML = banners.join('');
  }

  function render() {
    const active = document.activeElement && document.activeElement.id && !document.getElementById('dlg').contains(document.activeElement) ? document.activeElement.id : null;
    const caret = active && document.activeElement.selectionStart;
    renderChrome();
    const view = (T.views[ui.route] || T.views.overview)();
    document.getElementById('view').innerHTML = view;
    document.title = 'Tax Pack';
    if (active) {
      const el = document.getElementById(active);
      if (el) { el.focus({ preventScroll: true }); if (typeof caret === 'number' && el.setSelectionRange && /text|search/.test(el.type)) el.setSelectionRange(caret, caret); }
    }
  }

  function go(route) {
    if (!ROUTES.includes(route)) route = 'overview';
    const changed = ui.route !== route;
    ui.route = route;
    if (location.hash.slice(1) !== route) { try { history.replaceState(null, '', '#' + route); } catch (e) { location.hash = route; } }
    render();
    if (changed) { window.scrollTo(0, 0); const m = document.getElementById('view'); if (m) m.focus({ preventScroll: true }); }
  }

  // ---- shared pieces ----------------------------------------------------
  const MONTH_LETTERS = ['J', 'A', 'S', 'O', 'N', 'D', 'J', 'F', 'M', 'A', 'M', 'J'];
  function coverageGrid(accountId) {
    const months = C.coverage(S(), accountId, S().settings.fy);
    const today = new Date().toISOString().slice(0, 7);
    return '<span class="cov" role="img" aria-label="Months with transactions: ' + months.filter((m) => m.count).length + ' of 12">' + months.map((m, i) => {
      const future = m.key > today;
      const name = new Date(m.key + '-01T00:00:00').toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
      return '<span class="' + (m.count ? 'on' : future ? 'later' : 'off') + '" title="' + esc(name + ': ' + (m.count ? plural(m.count, 'transaction') : future ? 'not yet' : 'nothing imported')) + '">' + MONTH_LETTERS[i] + '</span>';
    }).join('') + '</span>';
  }
  function missingMonths(accountId) {
    const today = new Date().toISOString().slice(0, 7);
    return C.coverage(S(), accountId, S().settings.fy).filter((m) => !m.count && m.key <= today)
      .map((m) => new Date(m.key + '-01T00:00:00').toLocaleDateString('en-AU', { month: 'short' }));
  }
  const meter = (pct, label) => '<span class="meter" role="img" aria-label="' + esc(label) + '"><span style="width:' + Math.max(0, Math.min(100, pct)) + '%"></span></span>';
  const visibleBusinesses = () => S().businesses.filter((b) => !S().settings.scope || b.id === S().settings.scope);

  // ---- overview ---------------------------------------------------------
  function viewOverview() {
    const st = S(), fy = st.settings.fy, scope = st.settings.scope;
    if (!st.businesses.length && !st.transactions.length) {
      return '<section class="hero"><p class="eyebrow">Income year ' + esc(fyLabel()) + '</p><h1>Get one clean pack to your tax agent, not a shoebox.</h1>' +
        '<p class="lede">Add your businesses, load the bank statements, and the app points out payments that look like business costs, including the ones hiding in personal accounts.</p>' +
        '<p><a class="btn primary" href="#setup">Add my businesses</a></p></section>';
    }
    const r = C.readiness(st, fy, scope), cl = C.checklistProgress(st, fy);
    let hero;
    if (r.possible.count) {
      hero = '<h1><mark>' + whole(r.possible.amount) + '</mark> of possible deductions are waiting for your decision</h1>' +
        '<p class="lede">' + (r.hidden.count ? plural(r.hidden.count, 'payment') + ' worth ' + whole(r.hidden.amount) + ' came out of personal accounts, where business costs usually go unclaimed. ' : '') +
        'Each one shows why it may be claimable and what to check.</p><p><a class="btn primary" href="#review">Review ' + plural(r.possible.count, 'suggestion') + '</a></p>';
    } else if (r.toReview) {
      hero = '<h1>' + plural(r.toReview, 'transaction') + ' still need a decision</h1><p class="lede">Nothing among them matches a known business cost, so a quick look is enough.</p><p><a class="btn primary" href="#review">Review them</a></p>';
    } else if (r.total) {
      hero = '<h1>Every transaction for ' + esc(fyLabel()) + ' is reviewed</h1><p class="lede">Finish the checklist, then download the pack for your agent.</p><p><a class="btn primary" href="#pack">Open the agent pack</a></p>';
    } else {
      hero = '<h1>No statements loaded for ' + esc(fyLabel()) + ' yet</h1><p class="lede">Load a CSV or PDF statement for each account and card you used during the year.</p><p><a class="btn primary" href="#import">Import statements</a></p>';
    }

    const gaps = st.accounts.map((a) => ({ a, miss: missingMonths(a.id) })).filter((x) => x.miss.length);
    const steps = [
      ['setup', 'Businesses and accounts', plural(st.businesses.length, 'business', 'businesses') + ', ' + plural(st.accounts.length, 'account'), st.businesses.length && st.accounts.length ? 100 : st.businesses.length ? 50 : 0],
      ['import', 'Statements', !st.accounts.length ? 'Add an account first' : gaps.length ? gaps.map((x) => esc(x.a.name) + ' is missing ' + esc(x.miss.join(', '))).join('. ') : 'Every month of the year is covered', st.accounts.length ? Math.round(100 - gaps.reduce((n, x) => n + x.miss.length, 0) / (st.accounts.length * 12) * 100) : 0],
      ['review', 'Review', r.total ? r.confirmed.toLocaleString('en-AU') + ' of ' + plural(r.total, 'transaction') + ' decided' : 'Nothing to review yet', r.reviewPct],
      ['invoices', 'Invoices and receipts', r.missing.count ? plural(r.missing.count, 'claimed expense') + ' (' + whole(r.missing.amount) + ') without paperwork' + (r.missing.gstAtRisk ? ', ' + r.missing.gstAtRisk + ' with a GST credit at risk' : '') : (r.confirmed ? 'Every claim that needs paperwork has it' : 'Checked once expenses are confirmed'), r.confirmed ? Math.round(100 - r.missing.count / Math.max(1, r.missing.count + r.attached) * 100) : 0],
      ['checklist', 'Tax agent checklist', cl.done + ' of ' + cl.total + ' items sorted', cl.pct]
    ];
    const stepsHtml = '<ol class="steps">' + steps.map((s, i) => '<li><a href="#' + s[0] + '"><span class="step-n">' + (i + 1) + '</span><span class="step-main"><strong>' + s[1] + '</strong><span class="muted">' + s[2] + '</span></span>' +
      '<span class="step-meter">' + meter(s[3], s[1] + ' ' + s[3] + '% complete') + '<span class="num">' + s[3] + '%</span></span></a></li>').join('') + '</ol>';

    return '<section class="hero"><p class="eyebrow">Income year ' + esc(fyLabel()) + ' · ' + esc(scope ? bizName(scope) : 'All businesses') + '</p>' + hero + '</section>' +
      '<section class="card"><h2>How close the pack is</h2>' + stepsHtml + '</section>' + standing() + flagList();
  }

  /* Income against expenses for each business: two thin bars on one scale. */
  function standing() {
    const st = S(), fy = st.settings.fy, list = visibleBusinesses();
    if (!list.length) return '';
    const pls = list.map((b) => C.businessPL(st, b.id, fy));
    const max = Math.max(1, ...pls.map((p) => Math.max(p.totalIncome, p.totalExpenses)));
    const bar = (v, cls, what) => '<span class="bar ' + cls + '" style="width:' + Math.max(v > 0 ? 1 : 0, v / max * 100).toFixed(1) + '%" title="' + esc(what + ' ' + money(v)) + '"></span>';
    const rows = pls.map((p) => '<tr><th scope="row"><a href="#summary">' + esc(p.name) + '</a></th><td class="bars">' + bar(p.totalIncome, 'inc', p.name + ' income') + bar(p.totalExpenses, 'exp', p.name + ' expenses') + '</td>' +
      '<td class="num">' + money(p.totalIncome) + '</td><td class="num">' + money(p.totalExpenses) + '</td><td class="num strong">' + money(p.net) + '</td></tr>').join('');
    const ti = pls.reduce((a, p) => a + p.totalIncome, 0), te = pls.reduce((a, p) => a + p.totalExpenses, 0);
    const total = pls.length > 1 ? '<tr class="total"><th scope="row">Combined</th><td></td><td class="num">' + money(ti) + '</td><td class="num">' + money(te) + '</td><td class="num strong">' + money(ti - te) + '</td></tr>' : '';
    let household = '';
    if (combined()) {
      const a = C.estimate(st, 'me', fy), b = C.estimate(st, 'spouse', fy);
      household = '<p class="muted">Household taxable income so far: ' + esc(personName('me')) + ' ' + whole(a.figures.taxable) + ' + ' + esc(personName('spouse')) + ' ' + whole(b.figures.taxable) + ' = <strong>' + whole(a.figures.taxable + b.figures.taxable) + '</strong>. <a href="#summary">See the estimate</a></p>';
    }
    return '<section class="card"><h2>Where the year stands</h2><p class="muted">Confirmed transactions only. Unreviewed items are not counted yet.</p>' +
      '<div class="scroll"><table class="table standing"><thead><tr><th scope="col">Business</th><th scope="col"><span class="legend"><i class="sw inc"></i>Income <i class="sw exp"></i>Expenses</span></th><th scope="col" class="num">Income</th><th scope="col" class="num">Expenses</th><th scope="col" class="num">Net</th></tr></thead><tbody>' + rows + total + '</tbody></table></div>' + household + '</section>';
  }
  function flagList() {
    const flags = C.flags(S(), S().settings.fy);
    if (!flags.length) return '';
    return '<section class="card"><h2>Raise these with your agent</h2><ul class="flags">' + flags.map((f) => '<li class="' + f.level + '"><span class="flag-icon" aria-hidden="true">' + (f.level === 'warn' ? '!' : 'i') + '</span><span>' + esc(f.text) + '</span></li>').join('') + '</ul></section>';
  }

  // ---- set-up -----------------------------------------------------------
  function viewSetup() {
    const st = S();
    const owners = combined() ? ['me', 'spouse'] : ['me'];
    const biz = st.businesses.map((b) => '<tr><th scope="row">' + esc(b.name) + '<span class="muted block">' + esc(b.activity || 'No description yet') + '</span></th><td>' + esc(b.abn || '—') + '</td><td>' + (b.gstRegistered ? 'Registered' : 'Not registered') + '</td>' +
      (combined() ? '<td>' + esc(personName(b.owner || 'me')) + '</td>' : '') + '<td class="actions"><button class="btn small" data-act="biz-edit" data-id="' + esc(b.id) + '">Edit</button></td></tr>').join('');
    const acc = st.accounts.map((a) => '<tr><th scope="row">' + esc(a.name) + '</th><td>' + { business: 'Business only', personal: 'Personal', mixed: 'Mixed use' }[a.kind || 'mixed'] + '</td><td>' + esc(a.owner === 'joint' ? 'Joint' : personName(a.owner || 'me')) + '</td><td>' + esc(a.defaultBusinessId ? bizName(a.defaultBusinessId) : 'Decide per transaction') + '</td>' +
      '<td class="actions"><button class="btn small" data-act="acc-edit" data-id="' + esc(a.id) + '">Edit</button></td></tr>').join('');

    return '<h1 class="page-title">Set up</h1>' +
      '<section class="card"><h2>Who is lodging</h2><div class="form-row">' +
      '<label class="field">Your name<input id="name-me" type="text" value="' + esc(st.people.me.name) + '" data-on="person-name" data-id="me" autocomplete="off"></label>' +
      (combined() ? '<label class="field">Partner’s name<input id="name-spouse" type="text" value="' + esc(st.people.spouse.name) + '" data-on="person-name" data-id="spouse" autocomplete="off"></label>' : '') +
      '</div><p class="muted">' + (combined() ? 'Combined adds your partner’s income, businesses and checklist, and tests the Medicare levy surcharge on family income.' : 'Single covers your own return. Switch to Combined at the top to add a spouse or partner.') + '</p></section>' +

      '<section class="card"><div class="card-head"><h2>Businesses</h2><button class="btn primary" data-act="biz-add">Add a business</button></div>' +
      (biz ? '<div class="scroll"><table class="table"><thead><tr><th scope="col">Business</th><th scope="col">ABN</th><th scope="col">GST</th>' + (combined() ? '<th scope="col">Run by</th>' : '') + '<th></th></tr></thead><tbody>' + biz + '</tbody></table></div>'
        : '<p class="empty">Add each business you run as a sole trader. One ABN can cover several.</p>') + '</section>' +

      '<section class="card"><div class="card-head"><h2>Bank accounts and cards</h2><button class="btn primary" data-act="acc-add">Add an account</button></div>' +
      (acc ? '<div class="scroll"><table class="table"><thead><tr><th scope="col">Account</th><th scope="col">Used for</th><th scope="col">Owner</th><th scope="col">Costs usually belong to</th><th></th></tr></thead><tbody>' + acc + '</tbody></table></div>'
        : '<p class="empty">Add every account and card that paid for anything during the year, personal ones included. That is where missed deductions are found.</p>') + '</section>' +

      (ui.aiReady ? '<section class="card"><h2>AI help</h2><label class="check"><input id="ai-toggle" type="checkbox" data-on="ai-toggle"' + (ui.aiOn ? ' checked' : '') + '> Let Claude read unclear transactions and invoices</label>' +
        '<p class="muted">Off, nothing leaves this browser and the built-in rules do the work. On, the transactions or invoice you ask about are sent to Claude under your own account, and only when you press a button.</p></section>' : '') +
      '<p class="muted">' + owners.length + ' ' + (owners.length === 1 ? 'person' : 'people') + ' · data is stored in this browser only.</p>';
  }

  function bizDialog(id) {
    const b = id ? C.business(S(), id) : { name: '', abn: '', activity: '', owner: 'me', gstRegistered: false };
    const body = '<label class="field">Business name<input name="name" type="text" required value="' + esc(b.name) + '"></label>' +
      '<label class="field">What it does<input name="activity" type="text" value="' + esc(b.activity || '') + '" placeholder="e.g. Commercial cleaning for offices"><span class="hint">Helps decide which business a cost belongs to.</span></label>' +
      '<label class="field">ABN<input name="abn" type="text" inputmode="numeric" value="' + esc(b.abn || '') + '"></label>' +
      (combined() ? '<label class="field">Run by<select name="owner">' + opt('me', personName('me'), (b.owner || 'me') === 'me') + opt('spouse', personName('spouse'), b.owner === 'spouse') + '</select></label>' : '') +
      '<label class="check"><input name="gst" type="checkbox"' + (b.gstRegistered ? ' checked' : '') + '> Registered for GST</label>';
    openDialog(id ? 'Edit business' : 'Add a business', body, 'Save', (f) => {
      const name = String(f.get('name') || '').trim();
      if (!name) return 'Give the business a name.';
      const rec = id ? b : { id: T.store.uid('b') };
      Object.assign(rec, { name, activity: String(f.get('activity') || '').trim(), abn: String(f.get('abn') || '').trim(), owner: f.get('owner') || b.owner || 'me', gstRegistered: !!f.get('gst') });
      if (!id) S().businesses.push(rec);
      A.refreshSuggestions();
      commit();
      return null;
    }, id ? '<button type="button" class="btn danger" data-act="biz-remove" data-id="' + esc(id) + '">Remove</button>' : '');
  }

  function accDialog(id) {
    const a = id ? S().accounts.find((x) => x.id === id) : { name: '', kind: 'mixed', owner: 'me', defaultBusinessId: '' };
    const body = '<label class="field">Account name<input name="name" type="text" required value="' + esc(a.name) + '" placeholder="e.g. CommBank Business Visa"></label>' +
      '<label class="field">Used for<select name="kind">' + opt('business', 'Business only', a.kind === 'business') + opt('mixed', 'Mixed business and personal', a.kind === 'mixed') + opt('personal', 'Personal', a.kind === 'personal') + '</select>' +
      '<span class="hint">On a business account every payment is treated as a business cost unless it looks private. On the others, only payments that look like business costs are suggested.</span></label>' +
      '<label class="field">Owner<select name="owner">' + opt('me', personName('me'), a.owner === 'me') + (combined() ? opt('spouse', personName('spouse'), a.owner === 'spouse') + opt('joint', 'Joint', a.owner === 'joint') : '') + '</select></label>' +
      '<label class="field">Costs usually belong to<select name="biz">' + opt('', 'Decide per transaction', !a.defaultBusinessId) + S().businesses.map((b) => opt(b.id, b.name, a.defaultBusinessId === b.id)).join('') + '</select></label>';
    openDialog(id ? 'Edit account' : 'Add an account', body, 'Save', (f) => {
      const name = String(f.get('name') || '').trim();
      if (!name) return 'Give the account a name.';
      const rec = id ? a : { id: T.store.uid('a') };
      Object.assign(rec, { name, kind: f.get('kind'), owner: f.get('owner') || 'me', defaultBusinessId: f.get('biz') || null });
      if (!id) { S().accounts.push(rec); ui.importAccount = rec.id; }
      A.refreshSuggestions();
      commit();
      return null;
    }, id ? '<button type="button" class="btn danger" data-act="acc-remove" data-id="' + esc(id) + '">Remove</button>' : '');
  }

  // ---- import -----------------------------------------------------------
  function draftRows() {
    const d = ui.draft;
    if (!d) return { transactions: [], skipped: 0 };
    if (d.type === 'csv') return T.parse.rowsToTransactions(d.rows, d.map, { flip: d.flip });
    return { transactions: d.txns.map((t) => Object.assign({}, t, { amount: d.flip ? -t.amount : t.amount })), skipped: 0 };
  }

  function viewImport() {
    const st = S();
    if (!st.accounts.length) {
      return '<h1 class="page-title">Import statements</h1><section class="card"><p class="empty">Add the bank account or card the statement belongs to first.</p><p><button class="btn primary" data-act="acc-add">Add an account</button></p></section>';
    }
    if (!st.accounts.some((a) => a.id === ui.importAccount)) ui.importAccount = st.accounts[0].id;
    let draft = '';
    if (ui.busy === 'reading') draft = '<section class="card"><p class="working">Reading the file…</p></section>';
    else if (ui.draft) draft = draftPanel();

    const cov = st.accounts.map((a) => { const miss = missingMonths(a.id); return '<tr><th scope="row">' + esc(a.name) + '</th><td>' + coverageGrid(a.id) + '</td><td class="muted">' + (miss.length ? 'Missing ' + esc(miss.join(', ')) : 'Complete') + '</td></tr>'; }).join('');
    const hist = st.imports.slice().reverse().map((i) => '<tr><td>' + esc(i.fileName) + '</td><td>' + esc(accountName(i.accountId)) + '</td><td class="num">' + i.count + '</td><td>' + esc(fmtDate(i.at.slice(0, 10))) + '</td><td class="actions"><button class="btn small" data-act="import-remove" data-id="' + esc(i.id) + '">Remove</button></td></tr>').join('');

    return '<h1 class="page-title">Import statements</h1>' +
      '<section class="card"><div class="form-row"><label class="field">Statement is for<select id="import-account" data-on="import-account">' + st.accounts.map((a) => opt(a.id, a.name, a.id === ui.importAccount)).join('') + '</select></label></div>' +
      '<label class="drop" id="drop-statement" data-drop="statement"><input type="file" id="file-statement" accept=".csv,.txt,.pdf,text/csv,application/pdf" data-on="file-statement">' +
      '<strong>Drop a statement here, or choose a file</strong><span>CSV from internet banking is the most reliable. PDF statements are read on a best-effort basis. Rows already imported are skipped, so overlapping files are safe.</span></label></section>' +
      draft +
      '<section class="card"><h2>Months covered in ' + esc(fyLabel()) + '</h2><div class="scroll"><table class="table"><tbody>' + cov + '</tbody></table></div></section>' +
      (hist ? '<section class="card"><h2>Files imported</h2><div class="scroll"><table class="table"><thead><tr><th scope="col">File</th><th scope="col">Account</th><th scope="col" class="num">Rows</th><th scope="col">Imported</th><th></th></tr></thead><tbody>' + hist + '</tbody></table></div></section>' : '');
  }

  function draftPanel() {
    const d = ui.draft, res = draftRows(), list = res.transactions;
    const inYear = list.filter((t) => C.inFY(t.date, S().settings.fy)).length;
    let mapping = '';
    if (d.type === 'csv') {
      const width = Math.max.apply(null, d.rows.slice(0, 20).map((r) => r.length));
      const sample = d.rows[d.map.hasHeader ? 1 : 0] || [];
      const cols = (sel, none) => (none ? opt('', none, sel == null) : '') + Array.from({ length: width }, (_, i) => opt(i, d.map.hasHeader && d.rows[0][i] ? d.rows[0][i] : 'Column ' + (i + 1) + (sample[i] ? ' (' + sample[i].slice(0, 18) + ')' : ''), sel === i)).join('');
      const sel = (key, label, none) => '<label class="field">' + label + '<select id="map-' + key + '" data-on="map" data-key="' + key + '">' + cols(d.map[key], none) + '</select></label>';
      mapping = '<div class="form-row">' + sel('date', 'Date') + sel('description', 'Description') + sel('amount', 'Amount', 'Separate columns') + sel('debit', 'Money out', 'None') + sel('credit', 'Money in', 'None') + '</div>';
    }
    const first = list.length ? list.reduce((a, t) => (t.date < a ? t.date : a), list[0].date) : null;
    const last = list.length ? list.reduce((a, t) => (t.date > a ? t.date : a), list[0].date) : null;
    const preview = list.slice(0, 8).map((t) => '<tr><td>' + esc(fmtDate(t.date)) + '</td><td>' + esc(t.description) + '</td><td class="num">' + (t.amount < 0 ? money(-t.amount) : '') + '</td><td class="num">' + (t.amount > 0 ? money(t.amount) : '') + '</td></tr>').join('');
    const notes = [];
    if (res.skipped) notes.push(plural(res.skipped, 'row') + ' could not be read and will be left out.');
    if (d.type === 'pdf' && d.guessed) notes.push('The direction of ' + plural(d.guessed, 'amount') + ' was guessed from the wording. Check the Money out and Money in columns.');
    if (list.length && inYear < list.length) notes.push(plural(list.length - inYear, 'row') + ' fall outside ' + fyLabel() + '. They are kept and appear when you switch year.');
    if (d.type === 'pdf' && d.ai) notes.push('Read by Claude. Check a few rows against the statement.');

    return '<section class="card draft"><h2>' + esc(d.fileName) + '</h2>' +
      (list.length ? '<p>' + plural(list.length, 'transaction') + ' from ' + esc(fmtDate(first)) + ' to ' + esc(fmtDate(last)) + '.</p>' : '<p class="empty">No transactions could be read from this file.' + (d.type === 'csv' ? ' Check the column choices below.' : ' Download a CSV from internet banking instead' + (ui.aiOn ? ', or let Claude read it.' : '.')) + '</p>') +
      mapping +
      '<label class="check"><input id="draft-flip" type="checkbox" data-on="draft-flip"' + (d.flip ? ' checked' : '') + '> Swap money out and money in (some card exports list purchases as positive)</label>' +
      (preview ? '<div class="scroll"><table class="table"><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col" class="num">Money out</th><th scope="col" class="num">Money in</th></tr></thead><tbody>' + preview + '</tbody></table></div>' : '') +
      (notes.length ? '<ul class="notes">' + notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
      '<div class="btn-row">' + (list.length ? '<button class="btn primary" data-act="draft-import">Import ' + plural(list.length, 'transaction') + ' into ' + esc(accountName(ui.importAccount)) + '</button>' : '') +
      (d.type === 'pdf' && ui.aiOn && !d.ai ? '<button class="btn" data-act="draft-ai"' + (ui.busy ? ' disabled' : '') + '>' + (ui.busy === 'ai' ? 'Claude is reading…' : 'Read with Claude instead') + '</button>' : '') +
      '<button class="btn ghost" data-act="draft-cancel">Discard</button></div></section>';
  }

  async function readStatement(file) {
    ui.busy = 'reading'; ui.draft = null; render();
    try {
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        const lines = await pdfLines(file);
        const res = T.parse.parseStatementText(lines, S().settings.fy);
        ui.draft = { type: 'pdf', fileName: file.name, lines, txns: res.transactions, guessed: res.guessed, flip: false };
        if (!lines.join('').trim()) toast('This PDF has no readable text. It is probably a scan, so use the CSV export from internet banking.');
      } else {
        const rows = T.parse.parseCSV(await file.text());
        ui.draft = { type: 'csv', fileName: file.name, rows, map: T.parse.detectMapping(rows), flip: false };
      }
    } catch (e) {
      toast(e && e.message === 'offline' ? 'The PDF reader could not be loaded. Use a CSV file instead.' : 'That file could not be read. Try the CSV export from internet banking.');
    }
    ui.busy = null; render();
  }

  // ---- events -----------------------------------------------------------
  const clicks = {
    'dlg-close': closeDialog,
    'start-own': () => confirmBox('Start with your own data', 'This removes the example and gives you an empty workspace.', 'Remove the example', async () => { await T.store.reset(); ui.review.drafts = {}; ui.review.tab = 'review'; ui.draft = null; go('setup'); }),
    'biz-add': () => bizDialog(null), 'biz-edit': (el) => bizDialog(el.dataset.id),
    'biz-remove': (el) => confirmBox('Remove this business', 'Its transactions go back to "to review" and its checklist is deleted.', 'Remove business', () => { A.removeBusiness(el.dataset.id); commit('Business removed.'); }),
    'acc-add': () => accDialog(null), 'acc-edit': (el) => accDialog(el.dataset.id),
    'acc-remove': (el) => confirmBox('Remove this account', 'Every transaction imported for this account is deleted too.', 'Remove account and transactions', () => { A.removeAccount(el.dataset.id); commit('Account removed.'); }),
    'import-remove': (el) => confirmBox('Remove this import', 'The transactions from this file are deleted, including any decisions you made on them.', 'Remove import', () => { A.removeImport(el.dataset.id); commit('Import removed.'); }),
    'draft-cancel': () => { ui.draft = null; render(); },
    'draft-import': () => {
      const res = draftRows(), name = ui.draft.fileName;
      const out = A.importRows(ui.importAccount, res.transactions, name);
      const n = A.autoMatch();
      ui.draft = null;
      const withIdea = S().transactions.filter((t) => t.importId === out.importId && t.suggestion && t.suggestion.kind === 'business-expense').length;
      commit(out.added ? plural(out.added, 'transaction') + ' imported' + (out.duplicates ? ', ' + out.duplicates + ' already there' : '') + '. ' + (withIdea ? plural(withIdea, 'possible deduction') + ' found.' : '') + (n ? ' ' + plural(n, 'invoice') + ' matched.' : '') : 'Nothing new: every row was already imported.');
    },
    'draft-ai': async () => {
      const d = ui.draft;
      if (!d || ui.busy) return;
      ui.busy = 'ai'; render();
      try {
        const rows = [];
        for (let i = 0; i < d.lines.length && i < 1800; i += 450) rows.push.apply(rows, await T.ai.readStatement(d.lines.slice(i, i + 450), S().settings.fy));
        if (ui.draft === d) { d.txns = rows; d.guessed = 0; d.ai = true; }
      } catch (e) { toast(T.ai.explain(e)); }
      ui.busy = null; render();
    }
  };

  const changes = {
    'person-name': (el) => { S().people[el.dataset.id].name = el.value.trim(); T.store.save(); renderChrome(); },
    'ai-toggle': (el) => { ui.aiOn = el.checked; render(); },
    'import-account': (el) => { ui.importAccount = el.value; render(); },
    'file-statement': (el) => { const f = el.files && el.files[0]; el.value = ''; if (f) readStatement(f); },
    'map': (el) => {
      const m = ui.draft.map, k = el.dataset.key;
      m[k] = el.value === '' ? null : +el.value;
      if (k === 'amount' && m.amount != null) { m.debit = null; m.credit = null; }
      if ((k === 'debit' || k === 'credit') && m[k] != null) m.amount = null;
      render();
    },
    'draft-flip': (el) => { ui.draft.flip = el.checked; render(); }
  };

  function start() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (el) { const fn = clicks[el.dataset.act]; if (fn) { e.preventDefault(); fn(el, e); } return; }
      const h = e.target.closest('[data-household]');
      if (h) { S().settings.household = h.dataset.household; A.refreshSuggestions(); commit(); }
    });
    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-on]');
      if (el && changes[el.dataset.on]) changes[el.dataset.on](el, e);
    });
    let typing;
    document.addEventListener('input', (e) => {
      const el = e.target.closest('[data-input]');
      if (!el || !changes[el.dataset.input]) return;
      clearTimeout(typing);
      typing = setTimeout(() => changes[el.dataset.input](el, e), 220);
    });
    document.addEventListener('submit', (e) => {
      e.preventDefault();
      if (e.target.id !== 'dlg-form' || !dialogSubmit) return;
      const result = dialogSubmit(new FormData(e.target), e.target);
      if (result) document.getElementById('dlg-error').textContent = result; else closeDialog();
    });
    ['dragover', 'dragleave', 'drop'].forEach((type) => document.addEventListener(type, (e) => {
      const zone = e.target.closest && e.target.closest('[data-drop]');
      if (!zone) return;
      e.preventDefault();
      zone.classList.toggle('over', type === 'dragover');
      if (type !== 'drop') return;
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      if (zone.dataset.drop === 'statement') readStatement(files[0]); else T.ui.addInvoiceFiles(files, null);
    }));
    document.getElementById('fy').addEventListener('change', (e) => { S().settings.fy = e.target.value; A.refreshSuggestions(); ui.review.limit = 30; commit(); });
    document.getElementById('scope').addEventListener('change', (e) => { S().settings.scope = e.target.value; ui.review.limit = 30; commit(); });
    window.addEventListener('hashchange', () => go(location.hash.slice(1)));
    T.store.onSave(() => { if (T.store.mode() === 'memory') renderChrome(); });

    T.store.init().then((info) => {
      if (info.first) { T.demo.build(); T.store.save(); }
      go(location.hash.slice(1) || 'overview');
      T.ai.available().then(async (sample) => {
        ui.aiReady = !!sample;
        if (sample) ui.canImages = await T.ai.canSendImages();
        if (ui.route === 'setup' || ui.route === 'review') render();
      });
    });
  }

  T.views = { overview: viewOverview, setup: viewSetup, import: viewImport };
  T.ui = { ui, esc, money, whole, fmtDate, plural, opt, personName, bizName, accountName, combined, fyLabel, toast, openDialog, closeDialog, confirmBox, commit, render, go, clicks, changes, meter, coverageGrid, visibleBusinesses, loadXlsx, pdfLines, pdfFirstPageImage, start };
})(globalThis.TaxApp = globalThis.TaxApp || {});
