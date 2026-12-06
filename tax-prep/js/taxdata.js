/* Tax years, expense categories and the tax-agent checklist.
 * Everything that changes from year to year lives in FY below, so a new
 * year is one new entry. Figures marked in `provisional` had not been
 * confirmed by the ATO when this file was written and are shown as such. */
(function (T) {
  'use strict';

  const BRACKETS_16 = [[18200, 0], [45000, 0.16], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]];
  const BRACKETS_15 = [[18200, 0], [45000, 0.15], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]];
  const LITO = { max: 700, t1: 37500, r1: 0.05, t2: 45000, r2: 0.015 };

  const FY = {
    '2024-25': {
      label: '2024–25', start: '2024-07-01', end: '2025-06-30',
      brackets: BRACKETS_16, medicare: 0.02, lito: LITO,
      mls: { single: [97000, 113000, 151000], family: [194000, 226000, 302000], rates: [0.01, 0.0125, 0.015], childExtra: 1500 },
      centsPerKm: 0.88, kmCap: 5000, wfhRate: 0.70, iawo: 20000,
      sbitoRate: 0.16, sbitoCap: 1000, gstThreshold: 75000, provisional: []
    },
    '2025-26': {
      label: '2025–26', start: '2025-07-01', end: '2026-06-30',
      brackets: BRACKETS_16, medicare: 0.02, lito: LITO,
      mls: { single: [101000, 118000, 158000], family: [202000, 236000, 316000], rates: [0.01, 0.0125, 0.015], childExtra: 1500 },
      centsPerKm: 0.88, kmCap: 5000, wfhRate: 0.70, iawo: 20000,
      sbitoRate: 0.16, sbitoCap: 1000, gstThreshold: 75000, provisional: []
    },
    '2026-27': {
      label: '2026–27', start: '2026-07-01', end: '2027-06-30',
      brackets: BRACKETS_15, medicare: 0.02, lito: LITO,
      mls: { single: [105000, 123000, 164000], family: [210000, 246000, 328000], rates: [0.01, 0.0125, 0.015], childExtra: 1500 },
      centsPerKm: 0.88, kmCap: 5000, wfhRate: 0.70, iawo: 20000,
      sbitoRate: 0.16, sbitoCap: 1000, gstThreshold: 75000,
      provisional: ['Cents-per-km rate', 'Home office hourly rate', 'Medicare levy surcharge family tiers']
    }
  };

  /* Business expense categories. `label` is what the owner sees; `ret` is the
   * line of the individual return's business schedule the agent will use.
   * `gst` is the usual treatment: yes (price includes GST), no, or mixed. */
  const EXPENSE_CATEGORIES = [
    { id: 'cogs', label: 'Stock & materials', ret: 'Cost of sales', gst: 'yes' },
    { id: 'contractors', label: 'Contractors & subcontractors', ret: 'Contractor, sub-contractor and commission expenses', gst: 'mixed' },
    { id: 'wages', label: 'Wages & salaries', ret: 'All other expenses', gst: 'no' },
    { id: 'super', label: 'Superannuation', ret: 'Superannuation expenses', gst: 'no' },
    { id: 'rent', label: 'Rent of premises', ret: 'Rent expenses', gst: 'yes' },
    { id: 'lease', label: 'Equipment & vehicle leases', ret: 'Lease expenses', gst: 'yes' },
    { id: 'interest', label: 'Loan interest & finance costs', ret: 'Interest expenses within Australia', gst: 'no' },
    { id: 'bankfees', label: 'Bank & merchant fees', ret: 'All other expenses', gst: 'no' },
    { id: 'motor', label: 'Motor vehicle', ret: 'Motor vehicle expenses', gst: 'yes' },
    { id: 'repairs', label: 'Repairs & maintenance', ret: 'Repairs and maintenance', gst: 'yes' },
    { id: 'assets', label: 'Equipment & assets', ret: 'Depreciation expenses', gst: 'yes' },
    { id: 'tools', label: 'Tools & consumables', ret: 'All other expenses', gst: 'yes' },
    { id: 'software', label: 'Software & subscriptions', ret: 'All other expenses', gst: 'mixed' },
    { id: 'phone', label: 'Phone & internet', ret: 'All other expenses', gst: 'yes' },
    { id: 'utilities', label: 'Electricity, gas & water', ret: 'All other expenses', gst: 'yes' },
    { id: 'insurance', label: 'Insurance', ret: 'All other expenses', gst: 'yes' },
    { id: 'advertising', label: 'Advertising & marketing', ret: 'All other expenses', gst: 'mixed' },
    { id: 'professional', label: 'Accounting & legal', ret: 'All other expenses', gst: 'yes' },
    { id: 'office', label: 'Office supplies & postage', ret: 'All other expenses', gst: 'yes' },
    { id: 'travel', label: 'Travel & accommodation', ret: 'All other expenses', gst: 'mixed' },
    { id: 'meals', label: 'Meals & entertainment', ret: 'All other expenses', gst: 'yes' },
    { id: 'training', label: 'Training & conferences', ret: 'All other expenses', gst: 'yes' },
    { id: 'licences', label: 'Licences, fees & memberships', ret: 'All other expenses', gst: 'no' },
    { id: 'freight', label: 'Freight & couriers', ret: 'All other expenses', gst: 'yes' },
    { id: 'homeoffice', label: 'Home office', ret: 'All other expenses', gst: 'no' },
    { id: 'other', label: 'Other business expense', ret: 'All other expenses', gst: 'mixed' }
  ];

  const INCOME_CATEGORIES = [
    { id: 'sales', label: 'Sales & fees', gst: 'yes' },
    { id: 'otherBusIncome', label: 'Other business income', gst: 'mixed' }
  ];

  /* Money that is not business income or expense but the agent still needs. */
  const OTHER_INCOME = [
    { id: 'salary', label: 'Salary or wages' },
    { id: 'interest', label: 'Bank interest' },
    { id: 'dividends', label: 'Dividends' },
    { id: 'rentIncome', label: 'Rent received' },
    { id: 'government', label: 'Government payment' },
    { id: 'otherIncome', label: 'Other income' }
  ];
  const PERSONAL_DEDUCTIONS = [
    { id: 'donations', label: 'Donation' },
    { id: 'taxAgentFees', label: 'Tax agent fees' },
    { id: 'incomeProtection', label: 'Income protection insurance' },
    { id: 'personalSuper', label: 'Personal super contribution' },
    { id: 'workRelated', label: 'Work-related (employment)' }
  ];

  const KINDS = [
    { id: 'business-expense', label: 'Business expense' },
    { id: 'business-income', label: 'Business income' },
    { id: 'other-income', label: 'Other income' },
    { id: 'personal-deduction', label: 'Personal deduction' },
    { id: 'tax-payment', label: 'ATO payment or refund' },
    { id: 'transfer', label: 'Transfer between accounts' },
    { id: 'personal', label: 'Private, not claimable' }
  ];

  /* The tax-agent checklist. Field keys listed in calc.js feed the estimate.
   * `hint` names a transaction category whose statement total is shown
   * beside the item so nothing found in the bank is forgotten. */
  const PERSON_CHECKLIST = [
    { group: 'Income', items: [
      { id: 'salary', label: 'Income statement from each employer', help: 'In myGov under ATO > Employment. Shows gross pay and tax withheld.',
        fields: [{ key: 'gross', label: 'Gross pay', type: 'money' }, { key: 'withheld', label: 'Tax withheld', type: 'money' }], hint: 'salary' },
      { id: 'interest', label: 'Interest from every bank account', help: 'Include your share of joint accounts and term deposits.',
        fields: [{ key: 'amount', label: 'Interest received', type: 'money' }], hint: 'interest' },
      { id: 'dividends', label: 'Dividend statements', help: 'One per holding per payment, or the registry annual summary.',
        fields: [{ key: 'unfranked', label: 'Unfranked', type: 'money' }, { key: 'franked', label: 'Franked', type: 'money' }, { key: 'credits', label: 'Franking credits', type: 'money' }], hint: 'dividends' },
      { id: 'managed', label: 'Annual tax statements for managed funds, ETFs and trusts',
        fields: [{ key: 'amount', label: 'Taxable distribution', type: 'money' }] },
      { id: 'rental', label: 'Rental property income and expenses', help: 'Agent statement, loan interest, rates, insurance, repairs, depreciation schedule.',
        fields: [{ key: 'net', label: 'Net rent (loss as negative)', type: 'money' }], hint: 'rentIncome' },
      { id: 'capitalGains', label: 'Shares, crypto or property sold', help: 'Buy and sell dates and amounts for each parcel.',
        fields: [{ key: 'net', label: 'Net capital gain', type: 'money' }] },
      { id: 'government', label: 'Centrelink and other government payments',
        fields: [{ key: 'amount', label: 'Taxable amount', type: 'money' }], hint: 'government' },
      { id: 'otherIncome', label: 'Foreign or any other income',
        fields: [{ key: 'amount', label: 'Amount', type: 'money' }], hint: 'otherIncome' }
    ] },
    { group: 'Deductions', items: [
      { id: 'workRelated', label: 'Work-related expenses from employment', help: 'Only for a job where you are an employee. Business costs belong to the business.',
        fields: [{ key: 'amount', label: 'Amount', type: 'money' }], hint: 'workRelated' },
      { id: 'donations', label: 'Donation receipts', help: 'Gifts of $2 or more to registered charities (DGR).',
        fields: [{ key: 'amount', label: 'Amount', type: 'money' }], hint: 'donations' },
      { id: 'taxAgentFees', label: 'Tax agent fees paid this year',
        fields: [{ key: 'amount', label: 'Amount', type: 'money' }], hint: 'taxAgentFees' },
      { id: 'incomeProtection', label: 'Income protection insurance premiums', help: 'Policies held outside super only.',
        fields: [{ key: 'amount', label: 'Amount', type: 'money' }], hint: 'incomeProtection' },
      { id: 'personalSuper', label: 'Personal super contributions you will claim', help: 'Your fund must acknowledge a notice of intent before the return is lodged.',
        fields: [{ key: 'amount', label: 'Amount', type: 'money' }], hint: 'personalSuper' }
    ] },
    { group: 'Other details', items: [
      { id: 'privateHealth', label: 'Private health insurance statement',
        fields: [{ key: 'covered', label: 'Hospital cover all year', type: 'yesno' }] },
      { id: 'paygInstalments', label: 'PAYG instalments paid', help: 'From your activity statements or instalment notices.',
        fields: [{ key: 'amount', label: 'Total paid', type: 'money' }] },
      { id: 'studyLoan', label: 'HELP or other study loan balance', fields: [] },
      { id: 'dependants', label: 'Dependent children',
        fields: [{ key: 'count', label: 'Number of children', type: 'number' }] },
      { id: 'spouseDetails', label: 'Spouse name, date of birth and taxable income', help: 'The ATO asks for these even when you lodge on your own.', fields: [] },
      { id: 'priorYear', label: 'Last year’s tax return and notice of assessment', help: 'Shows losses carried forward and depreciation balances.', fields: [] }
    ] }
  ];

  const BUSINESS_CHECKLIST = [
    { group: 'Records', items: [
      { id: 'bankStatements', label: 'Statements for every account used by this business', help: '1 July to 30 June, including personal accounts and cards that paid business costs.', fields: [] },
      { id: 'salesRecords', label: 'Sales invoices, till reports or platform payout summaries', fields: [] },
      { id: 'basCopies', label: 'Activity statements (BAS) lodged for the year', gstOnly: true, fields: [] },
      { id: 'loans', label: 'Loan, hire purchase and lease statements', help: 'The agent needs the interest charged for the year.', fields: [] },
      { id: 'insurancePolicies', label: 'Business insurance renewals', fields: [] },
      { id: 'grants', label: 'Government grants or subsidies received', fields: [] }
    ] },
    { group: 'Balances at 30 June', items: [
      { id: 'debtors', label: 'Customers who still owed you money', fields: [{ key: 'amount', label: 'Trade debtors', type: 'money' }] },
      { id: 'creditors', label: 'Supplier bills you had not paid yet', fields: [{ key: 'amount', label: 'Trade creditors', type: 'money' }] },
      { id: 'stock', label: 'Stock on hand', help: 'Stocktake value. Tell your agent if stock is under $5,000 and barely changed.',
        fields: [{ key: 'opening', label: 'At 1 July', type: 'money' }, { key: 'closing', label: 'At 30 June', type: 'money' }] }
    ] },
    { group: 'Claims that need your input', items: [
      { id: 'vehicle', label: 'Vehicle used for this business', help: 'Cents per km: no receipts, capped at 5,000 km per car. Logbook: claim the business share of actual costs.',
        fields: [{ key: 'method', label: 'Method', type: 'choice', options: [['', 'Not used'], ['cpk', 'Cents per km'], ['logbook', 'Logbook']] },
          { key: 'km', label: 'Business km', type: 'number' }, { key: 'logbookPct', label: 'Logbook business %', type: 'number' }] },
      { id: 'homeOffice', label: 'Hours worked from home for this business', help: 'The fixed rate covers energy, phone, internet and stationery, so do not claim those again for home.',
        fields: [{ key: 'hours', label: 'Hours for the year', type: 'number' }] },
      { id: 'assets', label: 'Equipment bought or sold', help: 'Date, cost and business use. Assets under $20,000 each may be written off immediately.', fields: [], hint: 'assets' },
      { id: 'payroll', label: 'Payroll records if you have staff', help: 'Wages, PAYG withheld, super paid and the dates it was paid.', fields: [] },
      { id: 'contractorList', label: 'Contractors paid and their ABNs', help: 'Needed for the taxable payments report in building, cleaning, courier, IT and security.', fields: [] },
      { id: 'psi', label: 'Personal services income', help: 'Mainly paid for your own skills or labour? Special rules can limit deductions.',
        fields: [{ key: 'applies', label: 'More than half of income is for my own labour', type: 'yesno' }] }
    ] }
  ];

  const byId = (list) => { const m = {}; list.forEach((x) => { m[x.id] = x; }); return m; };

  T.tax = {
    FY, EXPENSE_CATEGORIES, INCOME_CATEGORIES, OTHER_INCOME, PERSONAL_DEDUCTIONS, KINDS,
    PERSON_CHECKLIST, BUSINESS_CHECKLIST,
    expenseCat: byId(EXPENSE_CATEGORIES), incomeCat: byId(INCOME_CATEGORIES),
    otherIncomeCat: byId(OTHER_INCOME), personalDedCat: byId(PERSONAL_DEDUCTIONS), kind: byId(KINDS),
    DEFAULT_FY: '2025-26',
    categoryLabel(kind, id) {
      const maps = { 'business-expense': this.expenseCat, 'business-income': this.incomeCat, 'other-income': this.otherIncomeCat, 'personal-deduction': this.personalDedCat };
      const c = maps[kind] && maps[kind][id];
      return c ? c.label : '';
    },
    categoriesFor(kind) {
      return { 'business-expense': EXPENSE_CATEGORIES, 'business-income': INCOME_CATEGORIES, 'other-income': OTHER_INCOME, 'personal-deduction': PERSONAL_DEDUCTIONS }[kind] || [];
    }
  };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
