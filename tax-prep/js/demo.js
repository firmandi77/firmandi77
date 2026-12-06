/* A made-up owner with two businesses, shown on first open so the app can
 * be explored before any real statement is loaded. Clearly labelled in the
 * interface and removed with one click. */
(function (T) {
  'use strict';

  function build() {
    const state = T.store.emptyState();
    T.state = state;
    state.settings.example = true;
    state.people.me.name = 'Alex';
    state.businesses = [
      { id: 'b-coffee', name: 'Harbour Mobile Coffee', abn: '51 824 753 556', activity: 'Coffee cart at weekend markets and events', owner: 'me', gstRegistered: true },
      { id: 'b-handy', name: 'Inner West Handyman', abn: '51 824 753 556', activity: 'Property maintenance and small repairs', owner: 'me', gstRegistered: false }
    ];
    state.accounts = [
      { id: 'a-biz', name: 'Business Transaction Account', owner: 'me', kind: 'business', defaultBusinessId: 'b-coffee' },
      { id: 'a-own', name: 'Everyday Account', owner: 'me', kind: 'personal', defaultBusinessId: null }
    ];

    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const vary = (base, spread) => Math.round((base + (rnd() - 0.5) * 2 * spread) * 100) / 100;
    const biz = [], own = [];
    const d = (y, m, day) => y + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0');

    for (let i = 0; i < 12; i++) {
      const m = ((6 + i) % 12) + 1, y = m >= 7 ? 2025 : 2026;
      [3, 10, 17, 24].forEach((day) => biz.push([d(y, m, day), 'SQUARE AU PTY LTD SETTLEMENT', vary(1310, 260)]));
      biz.push([d(y, m, 1), 'XERO AU INV-' + (48210 + i), -65]);
      biz.push([d(y, m, 6), 'CAMPOS COFFEE WHOLESALE ALEXANDRIA', -vary(905, 120)]);
      biz.push([d(y, m, 28), 'MERCHANT SERVICE FEE', -vary(38, 6)]);
      biz.push([d(y, m, 9), 'BP MARRICKVILLE 2204', -vary(96, 14)]);
      biz.push([d(y, m, 21), 'AMPOL ST PETERS 51377', -vary(88, 12)]);
      biz.push([d(y, m, 13), 'WOOLWORTHS 1294 MARRICKVILLE', -vary(62, 15)]);
      biz.push([d(y, m, 15), 'TRANSFER TO XX4821 CommBank app', -2000]);

      if (m === 3) continue;   // a month the owner forgot to download
      own.push([d(y, m, 5), 'PAYID FROM J NGUYEN gutter repair', vary(1150, 300)]);
      own.push([d(y, m, 19), 'PAYID FROM STRATA PLAN 61204', vary(880, 200)]);
      own.push([d(y, m, 2), 'TELSTRA BILL PAYMENT 2000431', -89]);
      own.push([d(y, m, 8), 'BUNNINGS 370000 ALEXANDRIA', -vary(142, 70)]);
      own.push([d(y, m, 22), 'BUNNINGS 370000 ALEXANDRIA', -vary(74, 30)]);
      own.push([d(y, m, 11), 'LINKT SYDNEY', -vary(42, 9)]);
      own.push([d(y, m, 16), 'AMPOL ENMORE 51377', -vary(84, 10)]);
      own.push([d(y, m, 4), 'NETFLIX.COM', -18.99]);
      own.push([d(y, m, 7), 'WOOLWORTHS 1294 MARRICKVILLE', -vary(168, 40)]);
      own.push([d(y, m, 20), 'COLES 0831 NEWTOWN', -vary(121, 35)]);
      own.push([d(y, m, 12), 'MEDIBANK PRIVATE DIRECT DEBIT', -182.4]);
      own.push([d(y, m, 14), 'ANYTIME FITNESS NEWTOWN', -34.9]);
      own.push([d(y, m, 30 > 28 && m === 2 ? 27 : 30), 'CREDIT INTEREST', vary(14, 3)]);
    }
    [[d(2025, 8, 12), 'ICARE WORKERS INSURANCE NSW', -640], [d(2025, 10, 21), 'ATO PAYMENT 551008274651', -1850], [d(2026, 1, 21), 'ATO PAYMENT 551008274651', -1920],
      [d(2026, 4, 21), 'ATO PAYMENT 551008274651', -1790], [d(2025, 11, 18), 'JB HI-FI MARRICKVILLE', -2499], [d(2025, 9, 2), 'INNER WEST COUNCIL MARKET PERMIT', -420],
      [d(2026, 2, 10), 'GOOGLE ADS 4410982', -150]].forEach((x) => biz.push(x));
    [[d(2025, 9, 9), 'TOTAL TOOLS ST PETERS', -389], [d(2025, 10, 3), 'NRMA INSURANCE SYDNEY', -1120], [d(2026, 2, 6), 'SERVICE NSW REGO RENEWAL', -890],
      [d(2026, 5, 14), 'REVENUE NSW PENALTY NOTICE', -124], [d(2025, 12, 18), 'CANCER COUNCIL NSW DONATION', -50], [d(2026, 6, 20), 'CANCER COUNCIL NSW DONATION', -50],
      [d(2025, 8, 26), 'OFFICEWORKS 0210 LEWISHAM', -46.5], [d(2026, 1, 15), 'OFFICEWORKS 0210 LEWISHAM', -61.2], [d(2025, 9, 28), 'AGL SALES PTY LTD', -412.3],
      [d(2025, 12, 28), 'AGL SALES PTY LTD', -389.1], [d(2026, 4, 2), 'UDEMY ONLINE COURSES', -24.99], [d(2025, 11, 6), 'CHEMIST WAREHOUSE NEWTOWN', -31.45]].forEach((x) => own.push(x));

    const rows = (list) => list.map((x) => ({ date: x[0], description: x[1], amount: x[2], balance: null })).sort((a, b) => a.date.localeCompare(b.date));
    T.actions.importRows('a-biz', rows(biz), 'Example business statement.csv');
    T.actions.importRows('a-own', rows(own), 'Example personal statement.csv');

    // Part of the work is already done, as it would be mid-way through.
    state.transactions.forEach((t) => {
      const s = t.suggestion;
      if (t.accountId === 'a-biz' && s && s.confidence === 'high' && t.date < '2026-04-01') T.actions.confirm(t);
      if (t.description.startsWith('CAMPOS') && t.date < '2026-04-01') T.actions.confirm(t, { kind: 'business-expense', categoryId: 'cogs', businessId: 'b-coffee', pct: 100, gst: 'yes' });
      if (t.description.startsWith('PAYID') && t.date < '2026-01-01') T.actions.confirm(t, { kind: 'business-income', categoryId: 'sales', businessId: 'b-handy', gst: 'no' });
    });

    state.invoices = [
      { id: 'i-1', type: 'bill', supplier: 'Total Tools St Peters', date: '2025-09-09', total: 389, gst: 35.36, number: 'TT-88213', fileName: 'Example receipt (no file).pdf', fileId: null, txnId: null, source: 'example' },
      { id: 'i-2', type: 'bill', supplier: 'JB Hi-Fi', date: '2025-11-18', total: 2499, gst: 227.18, number: '104-552019', fileName: 'Example invoice (no file).pdf', fileId: null, txnId: null, source: 'example' },
      { id: 'i-3', type: 'bill', supplier: 'Campos Coffee', date: '2025-08-04', total: state.transactions.find((t) => t.description.startsWith('CAMPOS') && t.date.startsWith('2025-08')).amount * -1, gst: null, number: 'CC-20931', fileName: 'Example invoice (no file).pdf', fileId: null, txnId: null, source: 'example' }
    ];
    T.actions.autoMatch();

    T.actions.setChecklist('2025-26', 'me', 'interest', { status: 'have', values: { amount: 154.2 } });
    T.actions.setChecklist('2025-26', 'me', 'privateHealth', { status: 'have', values: { covered: 'yes' } });
    T.actions.setChecklist('2025-26', 'me', 'paygInstalments', { status: 'have', values: { amount: 5560 } });
    T.actions.setChecklist('2025-26', 'b-coffee', 'bankStatements', { status: 'have' });
    T.actions.setChecklist('2025-26', 'b-coffee', 'basCopies', { status: 'have' });
    T.actions.setChecklist('2025-26', 'b-handy', 'vehicle', { values: { method: 'cpk', km: 3200 } });
    state.settings.fy = '2025-26';
    return state;
  }

  T.demo = { build };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
