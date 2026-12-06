/* Optional AI help and file saving. Both come from the Claude page runtime
 * when the app is opened as a Claude artifact; opened as a plain file the
 * app works without AI and saves files through the browser. */
(function (T) {
  'use strict';

  const host = typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function' ? window.claude : null;
  const cache = {};
  const use = (name) => {
    if (!host) return Promise.resolve(null);
    if (!cache[name]) cache[name] = Promise.resolve().then(() => host.use(name)).catch(() => null);
    return cache[name];
  };
  let denied = false;

  async function available() { return denied ? null : use('sample'); }
  async function canSendImages() {
    const sample = await available();
    if (!sample) return false;
    try { return !!(await sample.limits()).images; } catch (e) { return false; }
  }

  const MESSAGES = {
    not_granted: 'AI help was not allowed for this page, so the built-in rules are used instead.',
    sampling_disabled: 'AI help is not available on this account.',
    rate_limited: 'Claude is busy or your usage limit was reached. Try again later.',
    session_expired: 'Sign in to Claude again, then retry.',
    refused: 'Claude declined to read this content.',
    invalid_json: 'The answer could not be read. Try again with fewer items.',
    prompt_too_large: 'That was too much to send at once. Try fewer items.',
    image_rejected: 'That image could not be read. Try a JPEG or PNG under 20 MB.',
    images_unavailable: 'Images cannot be sent to Claude from this view.',
    cancelled: 'Stopped.'
  };
  function explain(e) {
    const code = e && e.code;
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(code)) denied = true;
    return MESSAGES[code] || 'Claude could not answer just now. Try again in a moment.';
  }

  async function askJson(prompt, opts) {
    const sample = await available();
    if (!sample) throw { code: 'not_granted' };
    return sample.json(prompt, Object.assign({ cache: false }, opts || {}));
  }

  const CONF = ['high', 'medium', 'low'];

  /* Classifies up to ~80 transactions per call. ctx: { businesses, accounts } */
  async function categorise(txns, ctx, signal) {
    const X = T.tax;
    const prompt = [
      'You help an Australian sole trader who runs several businesses prepare records for their registered tax agent.',
      'Classify each bank transaction below. Be conservative: when a cost could be private, say so and lower the confidence. Never invent facts about the owner.',
      '',
      'kind must be one of: ' + X.KINDS.map((k) => k.id + ' (' + k.label + ')').join('; ') + '.',
      'For business-expense, categoryId must be one of: ' + X.EXPENSE_CATEGORIES.map((c) => c.id + ' (' + c.label + ')').join('; ') + '.',
      'For business-income, categoryId is one of: ' + X.INCOME_CATEGORIES.map((c) => c.id).join(', ') + '.',
      'For other-income, categoryId is one of: ' + X.OTHER_INCOME.map((c) => c.id).join(', ') + '.',
      'For personal-deduction, categoryId is one of: ' + X.PERSONAL_DEDUCTIONS.map((c) => c.id).join(', ') + '.',
      'For other kinds, categoryId is null.',
      '',
      'The businesses (use the id, or null if it could be any of them):',
      JSON.stringify(ctx.businesses.map((b) => ({ id: b.id, name: b.name, activity: b.activity || '', gstRegistered: !!b.gstRegistered }))),
      '',
      'Each transaction has: i (index), date, description, amount (negative = money out), account (business, personal or mixed).',
      JSON.stringify(txns.map((t, i) => ({ i, date: t.date, description: t.description, amount: t.amount, account: (ctx.accounts.find((a) => a.id === t.accountId) || {}).kind || 'mixed' }))),
      '',
      'Reply with only a JSON array, one object per transaction, in the same order:',
      '{"i": 0, "kind": "business-expense", "categoryId": "software", "businessId": "…or null", "pct": 100, "gst": "yes", "confidence": "high|medium|low", "reason": "one or two plain sentences: why it may or may not be claimable and what the owner should check"}',
      'pct is the likely business-use percentage (0 to 100). gst is "yes" when the price normally includes Australian GST, otherwise "no".'
    ].join('\n');

    const answer = await askJson(prompt, { signal });
    const out = {};
    if (!Array.isArray(answer)) return out;
    answer.forEach((a) => {
      const t = a && txns[a.i];
      if (!t || !X.kind[a.kind]) return;
      const cats = X.categoriesFor(a.kind);
      const categoryId = cats.length ? (cats.some((c) => c.id === a.categoryId) ? a.categoryId : cats[cats.length - 1].id) : null;
      const pct = Math.max(0, Math.min(100, Math.round(Number(a.pct))));
      const businessish = a.kind === 'business-expense' || a.kind === 'business-income';
      const acct = ctx.accounts.find((x) => x.id === t.accountId) || {};
      out[t.id] = {
        kind: a.kind, categoryId,
        businessId: businessish ? (ctx.businesses.some((b) => b.id === a.businessId) ? a.businessId : T.rules.resolveBusiness(acct, ctx.businesses)) : null,
        pct: Number.isFinite(pct) ? pct : 100, gst: a.gst === 'no' ? 'no' : 'yes',
        confidence: CONF.includes(a.confidence) ? a.confidence : 'low',
        reason: String(a.reason || '').slice(0, 400), source: 'ai',
        found: a.kind === 'business-expense' && acct.kind !== 'business'
      };
    });
    return out;
  }

  /* Reads one invoice or receipt from its text, its image, or both. */
  async function readInvoice(input, ctx, signal) {
    const prompt = [
      'Read this Australian invoice or receipt and reply with only one JSON object:',
      '{"supplier": "who issued it", "abn": "11 digits or empty", "number": "invoice or receipt number or empty", "date": "YYYY-MM-DD or null", "total": 0.00, "gst": 0.00, "type": "bill or sale", "summary": "what was bought, under 12 words"}',
      'total is the amount payable including GST. gst is the GST included, or null if it is not shown.',
      'type is "sale" only if it was issued BY one of these businesses to a customer: ' + JSON.stringify(ctx.businesses.map((b) => b.name)) + '. Otherwise it is "bill".',
      'Use null for anything you cannot read. Do not guess amounts.',
      input.text ? '\nText extracted from the document:\n' + input.text.slice(0, 12000) : '\nThe document is the attached image.'
    ].join('\n');
    const a = await askJson(prompt, { signal, images: input.image ? [input.image] : undefined, modelTier: 'default' });
    if (!a || typeof a !== 'object') return null;
    const n = (v) => { const x = typeof v === 'number' ? v : T.parse.parseAmount(v); return x == null ? null : Math.abs(x); };
    return {
      supplier: String(a.supplier || '').slice(0, 80), abn: String(a.abn || '').replace(/\D/g, '').slice(0, 11),
      number: String(a.number || '').slice(0, 40), date: a.date ? T.parse.parseDate(a.date) : null,
      total: n(a.total), gst: n(a.gst), type: a.type === 'sale' ? 'sale' : 'bill', summary: String(a.summary || '').slice(0, 120)
    };
  }

  /* Pulls transactions out of the text of a statement the rules could not read. */
  async function readStatement(lines, fyId, signal) {
    const f = T.calc.fyDef(fyId);
    const prompt = [
      'These are text lines from an Australian bank or card statement covering some part of ' + f.start + ' to ' + f.end + '.',
      'Extract every transaction. Reply with only a JSON array of {"date": "YYYY-MM-DD", "description": "…", "amount": -12.34}.',
      'amount is negative for money leaving the account (purchases, fees, withdrawals) and positive for money arriving. Skip opening and closing balances, totals and headings. Do not invent rows.',
      '', lines.join('\n').slice(0, 60000)
    ].join('\n');
    const a = await askJson(prompt, { signal });
    if (!Array.isArray(a)) return [];
    return a.map((x) => ({ date: T.parse.parseDate(x && x.date), description: String((x && x.description) || '').replace(/\s+/g, ' ').trim().slice(0, 200), amount: typeof (x && x.amount) === 'number' ? Math.round(x.amount * 100) / 100 : null, balance: null }))
      .filter((x) => x.date && x.description && x.amount);
  }

  /* Hands a generated file to the viewer. */
  async function saveFile(filename, data, mime) {
    const downloads = await use('downloads');
    if (downloads) {
      try { await downloads.save({ filename, data }); return { ok: true }; }
      catch (e) {
        if (e && e.code === 'declined') return { ok: false, message: 'Save cancelled.' };
        if (e && e.code === 'rate_limited') return { ok: false, message: 'Another save is still open. Finish it, then try again.' };
        return { ok: false, message: 'This view cannot save files. Open the page in a browser tab and try again.' };
      }
    }
    try {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return { ok: true, uncertain: !!host };
    } catch (e) { return { ok: false, message: 'The browser blocked the download.' }; }
  }

  T.ai = { available, canSendImages, explain, categorise, readInvoice, readStatement, saveFile, hosted: !!host };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
