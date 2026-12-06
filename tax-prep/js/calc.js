/* All the arithmetic: profit and loss per business, GST by quarter,
 * readiness, and an indicative tax estimate per person and household. */
(function (T) {
  'use strict';

  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const fyDef = (id) => T.tax.FY[id] || T.tax.FY[T.tax.DEFAULT_FY];
  const inFY = (date, id) => { const f = fyDef(id); return date >= f.start && date <= f.end; };
  const fyOfDate = (date) => Object.keys(T.tax.FY).find((id) => inFY(date, id)) || null;
  const txnsIn = (state, id) => state.transactions.filter((t) => inFY(t.date, id));
  const business = (state, id) => state.businesses.find((b) => b.id === id) || null;
  const effectiveBusiness = (t) => t.businessId || (t.suggestion && t.suggestion.businessId) || null;

  function entry(state, fy, entityId, itemId) {
    const e = state.checklist && state.checklist[fy] && state.checklist[fy][entityId] && state.checklist[fy][entityId][itemId];
    return e || { status: 'todo', note: '', values: {} };
  }
  function num(state, fy, entityId, itemId, key) {
    const v = entry(state, fy, entityId, itemId).values || {};
    const n = parseFloat(v[key]);
    return Number.isFinite(n) ? n : 0;
  }

  /* Splits a transaction into the claimable gross, the GST inside it and the
   * net figure that goes on the return. Refunds come out negative. */
  function parts(txn, biz) {
    const income = txn.kind === 'business-income';
    const share = income ? 1 : (txn.pct == null ? 100 : txn.pct) / 100;
    const gross = (income ? txn.amount : -txn.amount) * share;
    const gst = biz && biz.gstRegistered && txn.gst === 'yes' ? gross / 11 : 0;
    return { gross: r2(gross), gst: r2(gst), net: r2(gross - gst) };
  }

  function businessPL(state, bizId, fy) {
    const biz = business(state, bizId), f = fyDef(fy);
    const income = {}, expenses = {}, counts = {};
    let gstCollected = 0, gstCredits = 0, turnover = 0;
    txnsIn(state, fy).forEach((t) => {
      if (t.status !== 'confirmed' || t.businessId !== bizId) return;
      if (t.kind !== 'business-income' && t.kind !== 'business-expense') return;
      const p = parts(t, biz), cat = t.categoryId || (t.kind === 'business-income' ? 'sales' : 'other');
      if (t.kind === 'business-income') { income[cat] = r2((income[cat] || 0) + p.net); gstCollected += p.gst; turnover += p.net; }
      else { expenses[cat] = r2((expenses[cat] || 0) + p.net); gstCredits += p.gst; }
      counts[cat] = (counts[cat] || 0) + 1;
    });

    const adjustments = [];
    const method = (entry(state, fy, bizId, 'vehicle').values || {}).method;
    const km = num(state, fy, bizId, 'vehicle', 'km');
    if (method === 'cpk' && km > 0) {
      const claim = r2(Math.min(km, f.kmCap) * f.centsPerKm);
      const actual = expenses.motor || 0;
      expenses.motor = claim;
      adjustments.push({ label: 'Cents per km: ' + Math.min(km, f.kmCap).toLocaleString('en-AU') + ' km at ' + Math.round(f.centsPerKm * 100) + 'c replaces $' + actual.toFixed(2) + ' of recorded vehicle costs', amount: r2(claim - actual) });
    }
    const hours = num(state, fy, bizId, 'homeOffice', 'hours');
    if (hours > 0) {
      const claim = r2(hours * f.wfhRate);
      expenses.homeoffice = r2((expenses.homeoffice || 0) + claim);
      adjustments.push({ label: 'Home office: ' + hours.toLocaleString('en-AU') + ' hours at ' + Math.round(f.wfhRate * 100) + 'c', amount: claim });
    }
    const opening = num(state, fy, bizId, 'stock', 'opening'), closing = num(state, fy, bizId, 'stock', 'closing');
    if (opening || closing) {
      expenses.cogs = r2((expenses.cogs || 0) + opening - closing);
      adjustments.push({ label: 'Stock movement (opening less closing)', amount: r2(opening - closing) });
    }

    const sum = (o) => r2(Object.values(o).reduce((a, b) => a + b, 0));
    const totalIncome = sum(income), totalExpenses = sum(expenses);
    return {
      businessId: bizId, name: biz ? biz.name : '', income, expenses, counts, adjustments,
      totalIncome, totalExpenses, net: r2(totalIncome - totalExpenses), turnover: r2(turnover),
      gstCollected: r2(gstCollected), gstCredits: r2(gstCredits)
    };
  }

  /* What a BAS for each quarter would show, for comparing with what was lodged. */
  function quarters(state, bizId, fy) {
    const biz = business(state, bizId), f = fyDef(fy), y = +f.start.slice(0, 4);
    const qs = [['Jul–Sep', y + '-07-01', y + '-09-30'], ['Oct–Dec', y + '-10-01', y + '-12-31'], ['Jan–Mar', (y + 1) + '-01-01', (y + 1) + '-03-31'], ['Apr–Jun', (y + 1) + '-04-01', (y + 1) + '-06-30']]
      .map((q) => ({ label: q[0], from: q[1], to: q[2], sales: 0, gstOnSales: 0, gstOnPurchases: 0 }));
    state.transactions.forEach((t) => {
      if (t.status !== 'confirmed' || t.businessId !== bizId) return;
      const q = qs.find((x) => t.date >= x.from && t.date <= x.to);
      if (!q) return;
      const p = parts(t, biz);
      if (t.kind === 'business-income') { q.sales += p.gross; q.gstOnSales += p.gst; }
      else if (t.kind === 'business-expense') q.gstOnPurchases += p.gst;
    });
    qs.forEach((q) => { q.sales = r2(q.sales); q.gstOnSales = r2(q.gstOnSales); q.gstOnPurchases = r2(q.gstOnPurchases); q.net = r2(q.gstOnSales - q.gstOnPurchases); });
    return qs;
  }

  function bracketTax(income, brackets) {
    let tax = 0, lower = 0;
    for (const [upper, rate] of brackets) {
      if (income > lower) tax += (Math.min(income, upper) - lower) * rate;
      lower = upper;
    }
    return tax;
  }
  function lito(income, l) {
    if (income <= l.t1) return l.max;
    if (income <= l.t2) return l.max - (income - l.t1) * l.r1;
    return Math.max(0, l.max - (l.t2 - l.t1) * l.r1 - (income - l.t2) * l.r2);
  }

  function personBusinesses(state, personId) {
    return state.businesses.filter((b) => (b.owner || 'me') === personId);
  }

  /* Income and deductions for one person before any household test. */
  function personFigures(state, personId, fy) {
    const g = (item, key) => num(state, fy, personId, item, key);
    const pls = personBusinesses(state, personId).map((b) => businessPL(state, b.id, fy));
    const businessNet = r2(pls.reduce((a, p) => a + p.net, 0));
    const lines = [
      ['Net business income', businessNet],
      ['Salary and wages', g('salary', 'gross')],
      ['Interest', g('interest', 'amount')],
      ['Dividends incl. franking credits', g('dividends', 'unfranked') + g('dividends', 'franked') + g('dividends', 'credits')],
      ['Managed funds and trusts', g('managed', 'amount')],
      ['Net rent', g('rental', 'net')],
      ['Net capital gain', g('capitalGains', 'net')],
      ['Government payments', g('government', 'amount')],
      ['Other income', g('otherIncome', 'amount')]
    ].map(([label, amount]) => ({ label, amount: r2(amount) }));
    const deductions = [
      ['Work-related expenses', g('workRelated', 'amount')],
      ['Donations', g('donations', 'amount')],
      ['Tax agent fees', g('taxAgentFees', 'amount')],
      ['Income protection', g('incomeProtection', 'amount')],
      ['Personal super contributions', g('personalSuper', 'amount')]
    ].map(([label, amount]) => ({ label, amount: r2(amount) }));
    const totalIncome = r2(lines.reduce((a, l) => a + l.amount, 0));
    const totalDeductions = r2(deductions.reduce((a, l) => a + l.amount, 0));
    return {
      personId, pls, businessNet, lines, deductions, totalIncome, totalDeductions,
      taxable: Math.max(0, r2(totalIncome - totalDeductions)),
      withheld: g('salary', 'withheld'), instalments: g('paygInstalments', 'amount'), frankingCredits: g('dividends', 'credits'),
      hospitalCover: (entry(state, fy, personId, 'privateHealth').values || {}).covered || '',
      children: g('dependants', 'count')
    };
  }

  /* Indicative only: resident rates, no Medicare levy low-income reduction,
   * no study loan repayment, taxable income used as the surcharge test. */
  function estimate(state, personId, fy) {
    const f = fyDef(fy);
    const me = personFigures(state, personId, fy);
    const combined = state.settings.household === 'combined';
    const otherId = personId === 'me' ? 'spouse' : 'me';
    const other = combined ? personFigures(state, otherId, fy) : null;

    const gross = bracketTax(me.taxable, f.brackets);
    const low = Math.min(gross, lito(me.taxable, f.lito));
    const share = me.taxable > 0 ? Math.min(1, Math.max(0, me.businessNet) / me.taxable) : 0;
    const sbito = Math.min(f.sbitoCap, Math.max(0, gross - low), gross * share * f.sbitoRate);
    const medicare = me.taxable * f.medicare;

    const tiers = combined ? f.mls.family.map((x) => x + Math.max(0, Math.max(me.children, other.children) - 1) * f.mls.childExtra) : f.mls.single;
    const testIncome = combined ? me.taxable + other.taxable : me.taxable;
    const tier = testIncome > tiers[2] ? 2 : testIncome > tiers[1] ? 1 : testIncome > tiers[0] ? 0 : -1;
    const mlsApplies = tier >= 0 && me.hospitalCover === 'no';
    const mls = mlsApplies ? me.taxable * f.mls.rates[tier] : 0;
    const credits = me.withheld + me.instalments + me.frankingCredits;
    const total = gross - low - sbito + medicare + mls;

    const notes = [];
    if (tier >= 0 && me.hospitalCover === '') notes.push('Income is above the Medicare levy surcharge threshold. Record whether you had private hospital cover.');
    if (me.businessNet < 0) notes.push('A business loss is included. Non-commercial loss rules may stop it reducing other income this year.');
    return {
      figures: me, gross: r2(gross), lito: r2(low), sbito: r2(sbito), medicare: r2(medicare), mls: r2(mls),
      total: r2(total), credits: r2(credits), balance: r2(total - credits), notes
    };
  }

  /* Evidence, review and checklist progress for the chosen year and scope. */
  function readiness(state, fy, scope) {
    const list = txnsIn(state, fy).filter((t) => !scope || effectiveBusiness(t) === scope || !effectiveBusiness(t));
    const out = {
      total: list.length, confirmed: 0, toReview: 0, askAgent: 0,
      possible: { count: 0, amount: 0 }, hidden: { count: 0, amount: 0 }, unknown: 0,
      missing: { count: 0, amount: 0, gstAtRisk: 0 }, attached: 0
    };
    list.forEach((t) => {
      if (t.askAgent) out.askAgent++;
      if (t.status === 'confirmed') {
        out.confirmed++;
        const ev = T.reconcile.evidence(t, business(state, t.businessId));
        if (ev.status === 'attached') out.attached++;
        if (ev.status === 'missing') { out.missing.count++; out.missing.amount += Math.abs(t.amount); if (ev.gstAtRisk) out.missing.gstAtRisk++; }
        return;
      }
      out.toReview++;
      const s = t.suggestion;
      if (!s) { out.unknown++; return; }
      if (s.kind === 'business-expense') {
        const claim = Math.abs(t.amount) * (s.pct == null ? 100 : s.pct) / 100;
        out.possible.count++; out.possible.amount += claim;
        if (s.found) { out.hidden.count++; out.hidden.amount += claim; }
      }
    });
    out.possible.amount = r2(out.possible.amount); out.hidden.amount = r2(out.hidden.amount); out.missing.amount = r2(out.missing.amount);
    out.reviewPct = out.total ? Math.round(out.confirmed / out.total * 100) : 0;
    return out;
  }

  /* Which months of the year an account has any transactions for. */
  function coverage(state, accountId, fy) {
    const y = +fyDef(fy).start.slice(0, 4);
    const months = [];
    for (let i = 0; i < 12; i++) { const m = (6 + i) % 12; months.push({ key: (m >= 6 ? y : y + 1) + '-' + String(m + 1).padStart(2, '0'), count: 0 }); }
    state.transactions.forEach((t) => {
      if (t.accountId !== accountId) return;
      const m = months.find((x) => t.date.startsWith(x.key));
      if (m) m.count++;
    });
    return months;
  }

  function checklistItems(state, fy) {
    const rows = [];
    const people = state.settings.household === 'combined' ? ['me', 'spouse'] : ['me'];
    people.forEach((p) => T.tax.PERSON_CHECKLIST.forEach((g) => g.items.forEach((item) => rows.push({ entityId: p, entityType: 'person', group: g.group, item }))));
    state.businesses.forEach((b) => T.tax.BUSINESS_CHECKLIST.forEach((g) => g.items.forEach((item) => {
      if (item.gstOnly && !b.gstRegistered) return;
      rows.push({ entityId: b.id, entityType: 'business', group: g.group, item });
    })));
    return rows.map((r) => Object.assign(r, { entry: entry(state, fy, r.entityId, r.item.id) }));
  }
  function checklistProgress(state, fy, entityId) {
    const rows = checklistItems(state, fy).filter((r) => !entityId || r.entityId === entityId);
    const done = rows.filter((r) => r.entry.status === 'have' || r.entry.status === 'na').length;
    return { done, total: rows.length, pct: rows.length ? Math.round(done / rows.length * 100) : 0 };
  }

  /* Totals found in the statements for a checklist item's category, so the
   * owner can see what the bank already shows before typing a figure. */
  function hintTotal(state, fy, entityId, entityType, category) {
    let amount = 0, count = 0;
    txnsIn(state, fy).forEach((t) => {
      const kind = t.status === 'confirmed' ? t.kind : t.suggestion && t.suggestion.kind;
      const cat = t.status === 'confirmed' ? t.categoryId : t.suggestion && t.suggestion.categoryId;
      if (cat !== category) return;
      if (entityType === 'business') {
        if (kind !== 'business-expense' || effectiveBusiness(t) !== entityId) return;
      } else {
        if (kind !== 'other-income' && kind !== 'personal-deduction') return;
        const acct = state.accounts.find((a) => a.id === t.accountId);
        const owner = acct ? acct.owner : 'me';
        if (owner !== entityId && owner !== 'joint') return;
      }
      amount += Math.abs(t.amount); count++;
    });
    return { amount: r2(amount), count };
  }

  /* Things worth raising with the agent that the numbers alone do not show. */
  function flags(state, fy) {
    const f = fyDef(fy), out = [];
    const people = state.settings.household === 'combined' ? ['me', 'spouse'] : ['me'];
    people.forEach((p) => {
      const list = personBusinesses(state, p);
      const pls = list.map((b) => businessPL(state, b.id, fy));
      const turnover = pls.reduce((a, x) => a + x.turnover, 0);
      const unregistered = list.filter((b) => !b.gstRegistered);
      if (turnover >= f.gstThreshold && unregistered.length) {
        out.push({ level: 'warn', text: 'Turnover across ' + (p === 'me' ? 'your' : 'your partner’s') + ' sole-trader businesses is $' + Math.round(turnover).toLocaleString('en-AU') + '. GST registration is required from $' + f.gstThreshold.toLocaleString('en-AU') + ' and covers every business under the one ABN, yet ' + unregistered.map((b) => b.name).join(' and ') + ' is marked as not registered.' });
      }
      pls.forEach((pl) => {
        if (pl.net < 0 && (pl.totalIncome || pl.totalExpenses)) out.push({ level: 'warn', text: pl.name + ' made a loss of $' + Math.abs(pl.net).toLocaleString('en-AU') + '. Ask whether the non-commercial loss rules defer it or it can offset other income.' });
        if (pl.expenses.meals > 0) out.push({ level: 'info', text: pl.name + ' has $' + pl.expenses.meals.toLocaleString('en-AU') + ' under meals and entertainment. Only travel meals and some staff costs are deductible.' });
      });
    });
    txnsIn(state, fy).forEach((t) => {
      if (t.status === 'confirmed' && t.kind === 'business-expense' && t.categoryId === 'assets' && Math.abs(t.amount) * (t.pct == null ? 100 : t.pct) / 100 >= f.iawo) {
        out.push({ level: 'info', text: t.description + ' ($' + Math.abs(t.amount).toLocaleString('en-AU') + ') is at or above the $' + f.iawo.toLocaleString('en-AU') + ' instant write-off limit, so it is depreciated over time.' });
      }
    });
    if (f.provisional.length) out.push({ level: 'info', text: 'Not yet confirmed by the ATO for ' + f.label + ' when this app was built: ' + f.provisional.join(', ') + '. Last year’s figures are used.' });
    return out;
  }

  T.calc = {
    r2, fyDef, inFY, fyOfDate, txnsIn, business, effectiveBusiness, entry, num, parts, businessPL, quarters,
    bracketTax, lito, personBusinesses, personFigures, estimate, readiness, coverage,
    checklistItems, checklistProgress, hintTotal, flags
  };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
