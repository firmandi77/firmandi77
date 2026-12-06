/* Suggests what a bank transaction is, from its description alone.
 * Order matters: the first rule that matches wins, so specific names
 * ("UBER EATS") sit above general ones ("UBER"). Every rule carries the
 * reason shown to the owner, written as what to check, not as a ruling. */
(function (T) {
  'use strict';

  const BE = 'business-expense', BI = 'business-income', OI = 'other-income', PD = 'personal-deduction';
  const P = 'personal', TR = 'transfer', TAX = 'tax-payment';

  // r(direction, pattern, kind, category, confidence, businessUse%, reason, extra)
  const r = (dir, re, kind, cat, conf, pct, reason, extra) =>
    Object.assign({ dir, re, kind, cat, conf, pct, reason }, extra || {});

  const RULES = [
    // ---- Money in -------------------------------------------------------
    r('in', /\b(REFUND|REVERSAL|RETURN|CASHBACK|CHARGEBACK)\b/, P, null, 'low', 0,
      'Refund or reversal. If the original purchase was claimed, record this against the same category so the claim is reduced.'),
    r('in', /\b(SQUARE|SQ \*|STRIPE|SHOPIFY|TYRO|ZELLER|EFTPOS SETTLEMENT|MERCHANT SETTLEMENT|SETTLEMENT|PAYPAL|AFTERPAY|ZIP ?PAY|SUMUP|LIGHTSPEED|WINDCAVE)\b/, BI, 'sales', 'high', 100,
      'Payout from a payment provider. Sales are income on the day the customer paid; the provider keeps its fee, which is a separate expense.', { strong: true }),
    r('in', /\b(UBER|DIDI|OLA|AIRTASKER|DOORDASH|MENULOG|AIRBNB|STAYZ|ETSY|EBAY|AMAZON|UPWORK|FIVERR)\b/, BI, 'sales', 'medium', 100,
      'Payout from a platform. Income earned through platforms is business income and is reported to the ATO by the platform.'),
    r('in', /\b(ATO|AUSTRALIAN TAXATION|TAX OFFICE)\b/, TAX, null, 'high', 100,
      'Refund from the ATO. A tax refund is not income, but your agent needs to know which refund it was (income tax or GST).'),
    r('in', /\b(CENTRELINK|SERVICES AUSTRALIA|FAMILY ASSIST|JOBSEEKER|PARENTING PAYMENT)\b/, OI, 'government', 'high', 100,
      'Government payment. Some are taxable and some are not, so give your agent the Centrelink payment summary.'),
    r('in', /\b(MEDICARE|HICAPS|HEALTH FUND|MEDIBANK|BUPA|HCF|NIB)\b/, P, null, 'high', 0, 'Health rebate. Not income.'),
    r('in', /\b(DIVIDEND|DIV\b|DRP|COMPUTERSHARE|LINK MARKET|AUTOMIC|BOARDROOM)/, OI, 'dividends', 'high', 100,
      'Dividend. Your agent needs the dividend statement for the franking credits, not only the cash received.'),
    r('in', /\b(INTEREST|INT PAID|BONUS INT|CREDIT INT)/, OI, 'interest', 'high', 100,
      'Bank interest is taxable income. Report your share when the account is joint.'),
    r('in', /\b(SALARY|WAGES|PAYROLL|PAY\/SALARY|PAYSLIP)\b/, OI, 'salary', 'medium', 100,
      'Looks like pay from an employer. The return uses the gross figure on your income statement, not this net deposit.'),
    r('in', /\b(RENT|RENTAL|REAL ESTATE|PROPERTY MGMT|RAY WHITE|LJ HOOKER|MCGRATH|BELLE PROPERTY|HARCOURTS|RAINE ?& ?HORNE)\b/, OI, 'rentIncome', 'medium', 100,
      'Rent received. Rental income and its expenses go in the rental schedule, separate from your businesses.'),
    r('in', /\b(TRANSFER FROM|TFR FROM|FROM ACCOUNT|INTERNET TRANSFER|FUNDS TRANSFER|SWEEP|LOAN DRAWDOWN|DRAWDOWN)\b/, TR, null, 'medium', 0,
      'Transfer in from another account or a loan. Not income.'),

    // ---- ATO, fines and things that are never deductible ----------------
    r('out', /\b(ATO|AUSTRALIAN TAXATION|TAX OFFICE)\b/, TAX, null, 'high', 100,
      'Payment to the ATO. Tax paid is not a business expense, but your agent needs each payment to credit BAS and PAYG instalments correctly.'),
    r('out', /\b(REVENUE NSW|FINES VICTORIA|INFRINGEMENT|PENALTY NOTICE|SPEEDING|PARKING FINE|SPER|FINES ENFORCEMENT)\b/, P, null, 'high', 0,
      'Fine or penalty. Fines are never deductible, even when incurred on a business trip.'),

    // ---- Bank fees and finance -----------------------------------------
    r('out', /\b(ACCOUNT (KEEPING |SERVICE )?FEE|MONTHLY (ACCOUNT |SERVICE )?FEE|MERCHANT (SERVICE )?FEE|TRANSACTION FEE|INTERNATIONAL TRANSACTION|FOREIGN CURRENCY|OVERDRAWN FEE|DISHONOUR|EFTPOS FEE|TERMINAL (RENTAL|FEE)|ANNUAL CARD FEE|CARD FEE|LATE PAYMENT FEE|PAYPAL FEE|STRIPE FEE|SQUARE FEE)\b/, BE, 'bankfees', 'medium', 100,
      'Bank or merchant fee. Deductible for accounts and cards used for the business; apportion a mixed-use account.', { gst: 'no' }),
    r('out', /\b(INTEREST CHARGED|DEBIT INTEREST|LOAN INTEREST|INTEREST ON|OVERDRAFT INTEREST|PURCHASE INTEREST|CASH ADV(ANCE)? INTEREST)\b/, BE, 'interest', 'medium', 100,
      'Interest charged. Deductible to the extent the borrowing paid for business costs. Interest on private spending is not.', { gst: 'no' }),
    r('out', /\b(LOAN REPAYMENT|LOAN PAYMENT|HOME LOAN|MORTGAGE|CAR LOAN|CHATTEL|HIRE PURCHASE|EQUIPMENT FINANCE|PEPPER MONEY|LATITUDE|MACQUARIE LEASING|TOYOTA FINANCE|NISSAN FINANCE)\b/, TR, null, 'medium', 0,
      'Loan repayment. Repaying principal is not deductible, but the interest portion on a business loan is. Give your agent the loan statement.'),

    // ---- Payroll and super ---------------------------------------------
    r('out', /\b(SUPER ?CLEARING|SUPERCHOICE|SMALL BUSINESS SUPER|QUICKSUPER|AUSTRALIANSUPER|AUSTRALIAN RETIREMENT|HOSTPLUS|REST SUPER|CBUS|HESTA|UNISUPER|SUNSUPER|AWARE SUPER|SUPERANNUATION)\b/, BE, 'super', 'medium', 100,
      'Super payment. Super for employees is deductible when paid on time. A contribution for yourself is claimed on your own return instead, with a notice of intent.', { gst: 'no' }),
    r('out', /\b(PAYROLL|WAGES|SALARIES|STAFF PAY|PAY RUN|PAYRUN)\b/, BE, 'wages', 'medium', 100,
      'Wages. Deductible when PAYG withholding and reporting obligations were met. Payments to yourself as a sole trader are drawings, not wages.', { gst: 'no' }),

    // ---- Software and subscriptions ------------------------------------
    r('out', /\b(XERO|MYOB|QUICKBOOKS|INTUIT|RECKON|ROUNDED|HNRY|SERVICEM8|TRADIFY|FERGUS|SIMPRO|DEPUTY|EMPLOYMENT HERO|KEYPAY|TANDA|DEXT|HUBDOC|RECEIPT BANK)\b/, BE, 'software', 'high', 100,
      'Business software. Accounting, job and payroll software is fully deductible.', { strong: true }),
    r('out', /\b(AMAZON WEB SERVICES|AWS|GOOGLE CLOUD|GOOGLE WORKSPACE|GSUITE|G SUITE|GOOGLE \*?GSUITE|MICROSOFT|MSFT|OFFICE ?365|AZURE|ADOBE|CANVA|DROPBOX|ZOOM|SLACK|ATLASSIAN|NOTION|ASANA|TRELLO|MONDAY\.COM|SHOPIFY|SQUARESPACE|WIX|WORDPRESS|GODADDY|CRAZY DOMAINS|VENTRAIP|NAMECHEAP|CLOUDFLARE|DIGITALOCEAN|GITHUB|OPENAI|CHATGPT|ANTHROPIC|CLAUDE\.AI|MAILCHIMP|KLAVIYO|HUBSPOT|CALENDLY|DOCUSIGN|LASTPASS|1PASSWORD|GRAMMARLY|ZAPIER|TYPEFORM|FIGMA)\b/, BE, 'software', 'medium', 100,
      'Software subscription. Deductible for the share used in the business. Overseas providers often charge no GST.', { gst: 'mixed' }),

    // ---- Advertising ----------------------------------------------------
    r('out', /\b(GOOGLE ?ADS|GOOGLE \*?ADS|ADWORDS|FACEBK|FACEBOOK|META ?ADS|META PLATFORMS|INSTAGRAM|LINKEDIN|TIKTOK ADS|YELP|YELLOW PAGES|SENSIS|LOCALSEARCH|HIPAGES|ONEFLARE|SERVICESEEKING|OZBARGAIN|VISTAPRINT|SNAP PRINT|KWIK KOPY|OFFICEWORKS PRINT|GUMTREE|SEEK)\b/, BE, 'advertising', 'medium', 100,
      'Advertising or lead generation. Deductible when it promotes the business.', { gst: 'mixed' }),

    // ---- Phone and internet --------------------------------------------
    r('out', /\b(TELSTRA|OPTUS|VODAFONE|TPG|AUSSIE BROADBAND|AUSSIE BB|IINET|BELONG|AMAYSIM|BOOST MOBILE|DODO|SUPERLOOP|EXETEL|KOGAN MOBILE|FELIX MOBILE|CIRCLES\.LIFE|STARLINK|NBN)\b/, BE, 'phone', 'medium', 50,
      'Phone or internet. Claim the share used for business. A four-week diary of calls and data is enough to support the percentage.', { apportion: true }),

    // ---- Motor vehicle --------------------------------------------------
    r('out', /\b(COLES EXPRESS|BP |BP\b|AMPOL|CALTEX|SHELL|VIVA ENERGY|UNITED PETROL|METRO PETROL|LIBERTY OIL|PUMA ENERGY|EG FUEL|EG GROUP|COSTCO FUEL|7-?ELEVEN|SPEEDWAY|MOBIL|PETROL|FUEL|SERVO|CHARGEFOX|EVIE NETWORK|TESLA SUPERCHARG)/, BE, 'motor', 'medium', 50,
      'Fuel or charging. Claim the logbook business share of actual costs, or use cents per km instead. You cannot claim both for the same car.', { apportion: true }),
    r('out', /\b(LINKT|E-?TOLL|ETOLL|TRANSURBAN|ROAM|EASTLINK|GO VIA|M5 |M2 |WESTCONNEX|TOLL ROAD)/, BE, 'motor', 'medium', 50,
      'Road tolls. Deductible for business trips. Travel between home and a regular workplace is usually private.', { apportion: true }),
    r('out', /\b(WILSON PARKING|SECURE PARKING|CARE PARK|INTERPARK|PARKING|CARPARK|CAR PARK|EASYPARK|PAYSTAY|CELLOPARK)\b/, BE, 'motor', 'medium', 100,
      'Parking. Deductible for business trips, and claimable on top of the cents-per-km rate.'),
    r('out', /\b(SUPERCHEAP AUTO|SUPER CHEAP AUTO|REPCO|AUTOBARN|BRIDGESTONE|BOB JANE|JAX TYRES|TYREPOWER|BEAUREPAIRES|MYCAR|ULTRA TUNE|MIDAS|KMART TYRE|AUTO ONE|PEDDERS|WINDSCREEN|O'BRIEN|SMASH REPAIR|MECHANIC|AUTOMOTIVE|CAR WASH|CAR SERVICE)\b/, BE, 'motor', 'medium', 50,
      'Vehicle servicing, tyres or parts. Claim the logbook business share, or nothing extra if you use cents per km.', { apportion: true }),
    r('out', /\b(SERVICE NSW|SERVICENSW|VICROADS|TRANSPORT FOR NSW|TMR QLD|ACCESS CANBERRA|DEPARTMENT OF TRANSPORT|RMS |REGO|REGISTRATION|GREEN SLIP|CTP)\b/, BE, 'motor', 'low', 50,
      'Registration, licence or government fee. Vehicle registration follows your logbook share. Business licences are fully deductible. A fine is not.', { apportion: true, gst: 'no' }),
    r('out', /\b(NRMA|RACV|RACQ|RAA|RAC WA)\b/, BE, 'motor', 'low', 50,
      'Motoring club or insurer. Vehicle insurance and roadside cover follow your logbook share. Home and contents cover is private.', { apportion: true }),

    // ---- Personal deductions -------------------------------------------
    r('out', /\b(RED CROSS|SALVATION ARMY|SALVOS|UNICEF|WORLD VISION|CANCER COUNCIL|RSPCA|OXFAM|MEDECINS|MSF |SMITH FAMILY|ST VINCENT|VINNIES|GUIDE DOGS|WWF|FRED HOLLOWS|BEYOND BLUE|STARLIGHT|CAREFLIGHT|WESTPAC RESCUE|DONATION)/, PD, 'donations', 'medium', 100,
      'Donation. Gifts of $2 or more to a registered charity are deductible on your personal return. Raffle tickets and crowdfunding are not.'),

    // ---- Government, licences and memberships --------------------------
    r('out', /\b(ASIC|AUSTRALIAN SECURITIES|IP AUSTRALIA|FAIR TRADING|LIQUOR ?& ?GAMING|SAFEWORK|WORKSAFE|FOOD AUTHORITY|ABN LOOKUP|BUSINESS NAME|COUNCIL|EPA )/, BE, 'licences', 'medium', 100,
      'Government registration or licence. Business name, licence and permit fees are deductible. Council rates on your home are private.', { gst: 'no' }),
    r('out', /\b(ICARE|WORKCOVER|WORKERS COMP|BIZCOVER|PUBLIC LIABILITY|PROFESSIONAL INDEMNITY)\b/, BE, 'insurance', 'high', 100,
      'Business insurance. Workers compensation, public liability and professional indemnity are deductible.', { strong: true }),
    r('out', /\b(MASTER BUILDERS|HIA |HOUSING INDUSTRY|CHAMBER OF COMMERCE|BUSINESS NSW|CPA AUSTRALIA|CHARTERED ACCOUNTANTS|LAW SOCIETY|ENGINEERS AUSTRALIA|AMA |NECA|MASTER PLUMBERS|MASTER ELECTRICIANS|RESTAURANT ?& ?CATERING|UNION|ASSOCIATION|INSTITUTE OF)\b/, BE, 'licences', 'medium', 100,
      'Industry or professional membership. Deductible when it relates to how you earn your income.', { gst: 'yes' }),

    // ---- Professional services -----------------------------------------
    r('out', /\b(ACCOUNTANT|ACCOUNTANTS|ACCOUNTING|BOOKKEEP|BOOKKEEPING|BAS AGENT|TAX AGENT|H ?& ?R BLOCK|ITP |LAWYER|LAWYERS|LEGAL|SOLICITOR|SOLICITORS|CONVEYANC|PATENT|TRADE ?MARK)/, BE, 'professional', 'medium', 100,
      'Accounting or legal fees. Fees for running the business are a business expense. The fee for your own tax return is claimed on your personal return.'),

    // ---- Insurance (general insurers) ----------------------------------
    r('out', /\b(ALLIANZ|QBE|AAMI|SUNCORP INSURANCE|GIO|CGU|YOUI|BUDGET DIRECT|ZURICH|CHUBB|VERO|HOLLARD|INSURANCE)\b/, BE, 'insurance', 'low', 50,
      'Insurance premium. Business, tools and work vehicle cover is deductible. Home, contents and life cover is private.', { apportion: true }),
    r('out', /\b(TAL LIFE|TAL |AIA AUSTRALIA|MLC LIFE|ONEPATH|CLEARVIEW|NEOS|INCOME PROTECT)/, PD, 'incomeProtection', 'low', 100,
      'Life insurer. Income protection premiums held outside super are deductible on your personal return. Life, trauma and TPD cover is not.'),

    // ---- Supplies, tools and equipment ---------------------------------
    r('out', /\b(OFFICEWORKS|WINC|STAPLES|COS |COMPLETE OFFICE|AUSTRALIA POST|AUSPOST|POST OFFICE|POSTAGE)\b/, BE, 'office', 'medium', 100,
      'Stationery, printing or postage. Deductible for business use. Large items such as computers are equipment.'),
    r('out', /\b(TOTAL TOOLS|SYDNEY TOOLS|TRADE TOOLS|REECE|TRADELINK|BLACKWOODS|BEACON LIGHTING TRADE|MIDDY'?S|L ?& ?H |LAWRENCE ?& ?HANSON|HAYMANS|CNW |DAHLSENS|BOWENS|KENNARDS|COATES HIRE|TOOLMART|GASWELD|WURTH|HILTI)\b/, BE, 'tools', 'high', 100,
      'Trade supplier. Tools, materials and equipment hire for jobs are deductible.', { strong: true }),
    r('out', /\b(BUNNINGS|MITRE ?10|HOME HARDWARE|HOME TIMBER|JAYCAR|DULUX|TAUBMANS|INSPIRATIONS PAINT|BEAUMONT TILES)\b/, BE, 'tools', 'medium', 100,
      'Hardware store. Deductible when bought for a job or the business premises. Purchases for your own home are private.'),
    r('out', /\b(JB HI-?FI|HARVEY NORMAN|THE GOOD GUYS|BING LEE|APPLE STORE|APPLE R\d|DELL|LENOVO|HP STORE|SCORPTEC|CENTRE COM|MWAVE|UMART|PC CASE GEAR|KOGAN|DOMAYNE)\b/, BE, 'assets', 'low', 100,
      'Electronics retailer. Computers, phones and equipment used in the business are deductible, with private use taken out.', { apportion: true }),
    r('out', /\b(STARTRACK|SENDLE|DHL|FEDEX|TNT |ARAMEX|COURIERS? PLEASE|TOLL IPEC|TOLL PRIORITY|HUNTER EXPRESS|FASTWAY|ALLIED EXPRESS|PACK ?& ?SEND)\b/, BE, 'freight', 'high', 100,
      'Courier or freight. Deductible for sending or receiving business goods.', { strong: true }),

    // ---- Training -------------------------------------------------------
    r('out', /\b(UDEMY|COURSERA|LINKEDIN LEARNING|SKILLSHARE|TAFE|EVENTBRITE|HUMANITIX|TRYBOOKING|CONFERENCE|SEMINAR|WORKSHOP|TRAINING|WHITE CARD|FIRST AID)\b/, BE, 'training', 'medium', 100,
      'Course or event. Deductible when it maintains or improves skills for your current business, not for starting a new one.'),

    // ---- Travel ---------------------------------------------------------
    r('out', /\b(UBER ?\*? ?EATS|UBEREATS|MENULOG|DOORDASH|DELIVEROO|HUNGRYPANDA|EASI )/, P, null, 'medium', 0,
      'Food delivery. Meals are private unless you were travelling overnight for business.'),
    r('out', /\b(QANTAS|JETSTAR|VIRGIN AUSTRALIA|VIRGIN AU|REX AIRLINES|REGIONAL EXPRESS|BONZA|FLIGHT CENTRE|WEBJET|BOOKING\.COM|EXPEDIA|AIRBNB|HOTELS\.COM|WOTIF|ACCOR|HILTON|MARRIOTT|IHG|QUEST APART|MANTRA|RYDGES|NOVOTEL|IBIS|HOTEL|MOTEL|HERTZ|AVIS|EUROPCAR|BUDGET RENT|THRIFTY|SIXT|GOGET)\b/, BE, 'travel', 'low', 100,
      'Travel. Deductible when the trip was for business. Keep a note of the purpose, and a travel diary for trips of six nights or more.', { gst: 'mixed' }),
    r('out', /\b(UBER|DIDI|OLA |13 ?CABS|SILVER SERVICE|INGOGO|TAXI|CABCHARGE|OPAL|MYKI|TRANSPORTNSW|TRANSLINK|METRO TRAINS)\b/, BE, 'travel', 'low', 100,
      'Taxi, rideshare or public transport. Deductible for business trips, but not for travel between home and work.'),

    // ---- Home utilities -------------------------------------------------
    r('out', /\b(AGL|ORIGIN ENERGY|ENERGYAUSTRALIA|ENERGY AUSTRALIA|RED ENERGY|ALINTA|SIMPLY ENERGY|POWERSHOP|MOMENTUM ENERGY|DODO POWER|SYDNEY WATER|HUNTER WATER|YARRA VALLEY WATER|AUSGRID|ENDEAVOUR ENERGY|JEMENA|ELGAS|KLEENHEAT)\b/, BE, 'utilities', 'low', 100,
      'Energy or water. Deductible for business premises. For a home office, record your hours instead and use the fixed hourly rate, which already covers energy.', { homeBill: true }),

    // ---- Premises -------------------------------------------------------
    r('out', /\b(RENT|LEASE|REAL ESTATE|STORAGE KING|KENNARDS SELF|NATIONAL STORAGE|SELF STORAGE|WEWORK|HUB AUSTRALIA|REGUS|COWORK)/, BE, 'rent', 'low', 100,
      'Rent or storage. Deductible for business premises, storage and co-working. Rent on your home is private apart from a genuine home office claim.'),

    // ---- Clearly private ------------------------------------------------
    r('out', /\b(WOOLWORTHS|WOOLIES|COLES|ALDI|IGA |HARRIS FARM|COSTCO|FOODWORKS|SPUDSHED|BUTCHER|BAKERY|FRUIT MARKET)\b/, P, null, 'high', 0,
      'Groceries are private. If you bought supplies for the business here, such as cleaning products or staff amenities, change this to a business expense.'),
    r('out', /\b(NETFLIX|SPOTIFY|STAN\.COM|STAN |DISNEY|FOXTEL|BINGE|KAYO|PARAMOUNT|PRIME VIDEO|YOUTUBE PREMIUM|APPLE\.COM\/BILL|ITUNES|AUDIBLE|PLAYSTATION|NINTENDO|XBOX|STEAM)/, P, null, 'medium', 0,
      'Entertainment subscription. Private, unless it is a business tool such as music licensed for your premises.'),
    r('out', /\b(MEDIBANK|BUPA|HCF|NIB |HBF|AHM |GMHBA|TEACHERS HEALTH)\b/, P, null, 'high', 0,
      'Private health insurance. Not deductible, but your agent needs the annual statement for the rebate and the Medicare levy surcharge.', { checklist: 'privateHealth' }),
    r('out', /\b(MCDONALD|KFC|HUNGRY JACK|SUBWAY|DOMINO|GUZMAN|NANDO|GRILL'?D|OPORTO|RED ROOSTER|STARBUCKS|GLORIA JEAN|CAFE|COFFEE|RESTAURANT|BISTRO|SUSHI|THAI|PIZZA|KEBAB|BURGER|BAR ?& ?GRILL|PUB |HOTEL BOTTLE|BWS|DAN MURPHY|LIQUORLAND|FIRST CHOICE LIQUOR|VINTAGE CELLARS)/, P, null, 'medium', 0,
      'Food or drink. Meals and client entertainment are generally not deductible. Meals while travelling overnight for business are.'),
    r('out', /\b(CHEMIST|PHARMACY|PRICELINE|TERRY WHITE|DENTAL|DENTIST|MEDICAL|DOCTOR|PHYSIO|OPTOMETRIST|SPECSAVERS|OPSM|PATHOLOGY|HOSPITAL|VET |VETERINARY)/, P, null, 'high', 0, 'Health or medical. Private.'),
    r('out', /\b(MYER|DAVID JONES|KMART|BIG W|TARGET|UNIQLO|ZARA|H ?& ?M |COTTON ON|REBEL SPORT|IKEA|SPOTLIGHT|ADAIRS|THE ICONIC|ANYTIME FITNESS|FITNESS FIRST|GOODLIFE|F45|GYM|HAIR|BARBER|BEAUTY|NAIL|SPA |CINEMA|HOYTS|EVENT CINEMAS|TICKETEK|TICKETMASTER|TAB |SPORTSBET|LADBROKES|BET365|LOTT|SCHOOL|CHILDCARE|DAYCARE|KINDERGARTEN|UNIVERSITY)/, P, null, 'medium', 0,
      'Looks private. Uniforms with a logo, protective clothing and business supplies bought here can be claimed if you change it.'),
    r('out', /\b(AMAZON|AMZN|EBAY|ALIEXPRESS|TEMU|CATCH\.COM|ETSY)\b/, P, null, 'low', 0,
      'Online marketplace. Could be either. Check the order: stock, tools and office items for the business are deductible.'),

    // ---- Transfers and cash --------------------------------------------
    r('out', /\b(TRANSFER TO|TFR TO|TO ACCOUNT|INTERNET TRANSFER|FUNDS TRANSFER|CREDIT CARD PAYMENT|CARD REPAYMENT|PAYMENT TO CARD|AMEX|AMERICAN EXPRESS|SAVINGS|SWEEP|BPAY.*(VISA|MASTERCARD|CARD))/, TR, null, 'medium', 0,
      'Transfer or card repayment. Not an expense in itself. The purchases on the card are what get claimed, so import that card statement too.'),
    r('out', /\b(ATM|CASH WITHDRAWAL|CASH OUT|CASHOUT|WITHDRAWAL)\b/, P, null, 'low', 0,
      'Cash withdrawal. Cash spent on the business is deductible only with a receipt for what it bought.')
  ];

  const NOISE = /\b(VISA|MASTERCARD|EFTPOS|DEBIT|CREDIT|CARD|PURCHASE|PAYMENT|POS|AUTHORISATION|AUTHORIZATION|DIRECT|BPAY|OSKO|PAYID|INTERNET|ONLINE|TRANSFER|WITHDRAWAL|DEPOSIT|TO|FROM|REF|RECEIPT|VALUE|DATE|AUS|AU|NSW|VIC|QLD|WA|SA|TAS|ACT|NT|PTY|LTD|XX+\d*|SYDNEY|MELBOURNE|BRISBANE|PERTH|ADELAIDE|TAP|PAYPASS|PAYWAVE|APPLE PAY|GOOGLE PAY)\b/g;

  /* A short stable name for the other party, used to group look-alike
   * transactions and to remember how the owner classified them. */
  function merchantKey(description) {
    const raw = String(description || '').toUpperCase();
    const cleaned = raw.replace(/[*_]/g, ' ').replace(NOISE, ' ').replace(/[^A-Z&' ]+/g, ' ');
    const tokens = cleaned.split(/\s+/).filter((t) => t.length > 1);
    const key = tokens.slice(0, 2).join(' ');
    return key || raw.replace(/\s+/g, ' ').trim().slice(0, 24) || 'UNKNOWN';
  }

  function titleCase(key) {
    return String(key).toLowerCase().replace(/(^|[\s'&-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  }

  function defaultGst(kind, categoryId, ruleGst) {
    if (ruleGst) return ruleGst === 'no' ? 'no' : 'yes';
    const cat = kind === 'business-income' ? T.tax.incomeCat[categoryId] : T.tax.expenseCat[categoryId];
    return cat && cat.gst === 'no' ? 'no' : 'yes';
  }

  function resolveBusiness(account, businesses) {
    if (account && account.defaultBusinessId && businesses.some((b) => b.id === account.defaultBusinessId)) return account.defaultBusinessId;
    const mine = account && account.owner && account.owner !== 'joint' ? businesses.filter((b) => b.owner === account.owner) : businesses;
    if (mine.length === 1) return mine[0].id;
    if (businesses.length === 1) return businesses[0].id;
    return null;
  }

  /* ctx: { account, businesses, learned: {merchantKey: rule}, fy } */
  function suggest(txn, ctx) {
    const account = ctx.account || {};
    const businesses = ctx.businesses || [];
    const onBusinessAccount = account.kind === 'business';
    const desc = ' ' + String(txn.description || '').toUpperCase().replace(/\s+/g, ' ') + ' ';
    const dir = txn.amount < 0 ? 'out' : 'in';
    const key = merchantKey(txn.description);
    const size = Math.abs(txn.amount);

    const learned = ctx.learned && ctx.learned[key];
    if (learned && (!learned.dir || learned.dir === dir)) {
      return {
        kind: learned.kind, categoryId: learned.categoryId || null,
        businessId: learned.businessId && businesses.some((b) => b.id === learned.businessId) ? learned.businessId : resolveBusiness(account, businesses),
        pct: learned.pct == null ? 100 : learned.pct, gst: learned.gst || 'yes', confidence: 'high', source: 'memory', found: false,
        reason: 'You classified ' + titleCase(key) + ' this way before.'
      };
    }

    const rule = RULES.find((x) => (x.dir === 'any' || x.dir === dir) && x.re.test(desc));
    const fy = T.tax.FY[ctx.fy] || T.tax.FY[T.tax.DEFAULT_FY];
    let s;

    if (rule) {
      s = { kind: rule.kind, categoryId: rule.cat, pct: rule.pct, confidence: rule.conf, reason: rule.reason, source: 'rule', found: false, checklist: rule.checklist || null };
      const business = rule.kind === BE || rule.kind === BI;
      if (business) {
        s.businessId = resolveBusiness(account, businesses);
        s.gst = defaultGst(rule.kind, rule.cat, rule.gst);
        if (onBusinessAccount) {
          if (!rule.apportion) s.pct = 100;
          else if (rule.cat !== 'insurance' && rule.cat !== 'assets') s.pct = 100;
          if (s.confidence === 'medium') s.confidence = 'high';
          else if (s.confidence === 'low') s.confidence = 'medium';
        } else {
          // The discovery case: a business-looking cost paid privately.
          s.found = rule.kind === BE;
          if (rule.homeBill) {
            s.kind = P; s.categoryId = null; s.pct = 0; s.found = false; s.confidence = 'medium';
            s.reason = 'Home energy or water bill. Private, unless you work from home: then record your hours in the checklist and the fixed hourly rate covers it.';
            s.checklist = 'homeOffice';
          } else if (s.confidence === 'high' && !rule.strong) s.confidence = 'medium';
        }
        if (s.kind === BE && size >= 1000 && ['office', 'tools', 'other', 'assets'].includes(s.categoryId)) {
          s.categoryId = 'assets';
          s.reason += ' At this size it is likely equipment: items under $' + fy.iawo.toLocaleString('en-AU') + ' each can usually be written off straight away by a small business.';
        }
      } else if (rule.kind === P && onBusinessAccount) {
        s.confidence = 'low';
        s.reason += ' It was paid from a business account, so confirm whether it was private (drawings) or for the business.';
      }
    } else if (onBusinessAccount) {
      s = dir === 'out'
        ? { kind: BE, categoryId: 'other', pct: 100, gst: 'yes', confidence: 'low', source: 'rule', found: false,
          reason: 'Paid from a business account. Pick the category that fits, or mark it private if it was drawings.' }
        : { kind: BI, categoryId: 'sales', pct: 100, gst: 'yes', confidence: 'medium', source: 'rule', found: false,
          reason: 'Deposit into a business account. Confirm it is a sale and not a transfer, loan or owner contribution.' };
      s.businessId = resolveBusiness(account, businesses);
      if (dir === 'out' && size >= 1000) {
        s.categoryId = 'assets';
        s.reason += ' At this size it may be equipment rather than a running cost.';
      }
    } else {
      return null;
    }
    return s;
  }

  T.rules = { RULES, suggest, merchantKey, titleCase, defaultGst, resolveBusiness };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
