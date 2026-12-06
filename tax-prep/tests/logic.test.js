const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./load.js');

const personal = { id: 'a1', kind: 'personal', owner: 'me', defaultBusinessId: null };
const bizAcct = { id: 'a2', kind: 'business', owner: 'me', defaultBusinessId: 'b1' };
const businesses = [{ id: 'b1', name: 'Coffee', owner: 'me', gstRegistered: true }];
const suggest = (description, amount, account) => T.rules.suggest({ description, amount, date: '2025-08-01' }, { account, businesses, learned: {}, fy: '2025-26' });

test('rules: business-looking costs on a personal account are flagged as found', () => {
  const s = suggest('BUNNINGS 370000 ALEXANDRIA', -142, personal);
  assert.equal(s.kind, 'business-expense');
  assert.equal(s.found, true);
  assert.equal(suggest('XERO AU INV-48210', -65, personal).categoryId, 'software');
});

test('rules: private spending, fines, donations and refunds are kept apart', () => {
  assert.equal(suggest('NETFLIX.COM', -18.99, personal).kind, 'personal');
  assert.equal(suggest('REVENUE NSW PENALTY NOTICE', -124, personal).kind, 'personal');
  assert.equal(suggest('CANCER COUNCIL NSW DONATION', -50, personal).kind, 'personal-deduction');
  assert.equal(suggest('ATO PAYMENT 551008274651', -1850, bizAcct).kind, 'tax-payment');
  assert.notEqual(suggest('AMAZON AU REFUND', 45, bizAcct).kind, 'business-income');
});

test('rules: a learned supplier wins over the built-in rules', () => {
  const key = T.rules.merchantKey('NETFLIX.COM');
  const s = T.rules.suggest({ description: 'NETFLIX.COM', amount: -18.99, date: '2025-08-01' },
    { account: personal, businesses, fy: '2025-26', learned: { [key]: { kind: 'business-expense', categoryId: 'software', businessId: 'b1', pct: 50, gst: 'yes' } } });
  assert.equal(s.source, 'memory');
  assert.equal(s.categoryId, 'software');
  assert.equal(s.pct, 50);
});

test('parse: dates are day first and amounts cope with bank formats', () => {
  assert.equal(T.parse.parseDate('03/07/2025'), '2025-07-03');
  assert.equal(T.parse.parseDate('3 Jul 2025'), '2025-07-03');
  assert.equal(T.parse.parseAmount('$-45.5'), -45.5);
  assert.equal(T.parse.parseAmount('(1,234.50)'), -1234.5);
  assert.equal(T.parse.parseAmount('120.00 DR'), -120);
  assert.equal(T.parse.parseAmount('120.00 CR'), 120);
});

test('parse: CSV with a header and separate debit and credit columns', () => {
  const rows = T.parse.parseCSV('Date,Description,Debit,Credit,Balance\n01/08/2025,"BUNNINGS, ALEXANDRIA",142.10,,900.00\n02/08/2025,PAYID FROM J NGUYEN,,1150.00,2050.00\n');
  const map = T.parse.detectMapping(rows);
  assert.equal(map.hasHeader, true);
  const out = T.parse.rowsToTransactions(rows, map);
  assert.equal(out.transactions.length, 2);
  assert.deepEqual(out.transactions.map((t) => t.amount), [-142.1, 1150]);
  assert.equal(out.transactions[0].description, 'BUNNINGS, ALEXANDRIA');
});

test('parse: headerless CSV in the CommBank layout', () => {
  const rows = T.parse.parseCSV('15/07/2025,"-65.00","XERO AU INV-48210","+1200.00"\n16/07/2025,"+500.00","SQUARE AU PTY LTD","+1700.00"\n');
  const out = T.parse.rowsToTransactions(rows, T.parse.detectMapping(rows));
  assert.deepEqual(out.transactions.map((t) => [t.date, t.amount]), [['2025-07-15', -65], ['2025-07-16', 500]]);
});

test('reconcile: exact amount, close date and supplier name is a strong match', () => {
  const inv = { type: 'bill', supplier: 'Total Tools St Peters', date: '2025-09-09', total: 389 };
  const hit = T.reconcile.score(inv, { description: 'TOTAL TOOLS ST PETERS', date: '2025-09-09', amount: -389 });
  assert.ok(hit >= 90);
  assert.equal(T.reconcile.score(inv, { description: 'TOTAL TOOLS ST PETERS', date: '2025-09-09', amount: -400 }), 0);
  assert.equal(T.reconcile.score(inv, { description: 'TOTAL TOOLS ST PETERS', date: '2026-03-09', amount: -389 }), 0);
  assert.equal(T.reconcile.score(inv, { description: 'TOTAL TOOLS REFUND', date: '2025-09-09', amount: 389 }), 0);
});

test('calc: resident tax, offset and financial year boundaries', () => {
  const f = T.tax.FY['2025-26'];
  assert.equal(T.calc.bracketTax(18200, f.brackets), 0);
  assert.equal(Math.round(T.calc.bracketTax(45000, f.brackets)), 4288);
  assert.equal(Math.round(T.calc.bracketTax(100000, f.brackets)), 20788);
  assert.equal(Math.round(T.calc.bracketTax(200000, f.brackets)), 56138);
  assert.equal(T.calc.lito(30000, f.lito), 700);
  assert.equal(T.calc.lito(45000, f.lito), 325);
  assert.equal(T.calc.lito(70000, f.lito), 0);
  assert.equal(T.calc.inFY('2025-07-01', '2025-26'), true);
  assert.equal(T.calc.inFY('2026-07-01', '2025-26'), false);
  assert.equal(T.calc.fyOfDate('2025-06-30'), '2024-25');
});

test('calc: a GST-registered business is reported without GST, part use applies', () => {
  const state = T.store.emptyState();
  state.businesses = businesses.slice();
  state.transactions = [
    { id: 't1', date: '2025-08-01', amount: 1100, status: 'confirmed', kind: 'business-income', categoryId: 'sales', businessId: 'b1', gst: 'yes' },
    { id: 't2', date: '2025-08-02', amount: -220, status: 'confirmed', kind: 'business-expense', categoryId: 'tools', businessId: 'b1', pct: 50, gst: 'yes' },
    { id: 't3', date: '2025-08-03', amount: -999, status: 'new', kind: 'business-expense', categoryId: 'tools', businessId: 'b1', pct: 100, gst: 'yes' }
  ];
  const pl = T.calc.businessPL(state, 'b1', '2025-26');
  assert.equal(pl.totalIncome, 1000);
  assert.equal(pl.totalExpenses, 100);
  assert.equal(pl.net, 900);
  assert.equal(pl.gstCollected, 100);
  assert.equal(pl.gstCredits, 10);
});

test('example data: builds, estimates and exports without a browser', () => {
  const state = T.demo.build();
  assert.ok(state.transactions.length > 250);
  const ready = T.calc.readiness(state, '2025-26', null);
  assert.ok(ready.possible.count > 0 && ready.hidden.count > 0 && ready.toReview > 0);
  const est = T.calc.estimate(state, 'me', '2025-26');
  assert.ok(est.figures.businessNet > 0 && est.total > 0);
  assert.ok(Number.isFinite(est.balance));
  const names = T.exporter.sheets(state, '2025-26').map((s) => s.name);
  ['Summary', 'Transactions', 'Missing invoices', 'Checklist'].forEach((n) => assert.ok(names.includes(n), n));
  assert.ok(names.every((n) => n.length <= 31));
});
