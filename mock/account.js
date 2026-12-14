/* Mock backend for the family account: billing (Stripe on the real backend), consent records, data rights (export,
   correction, deletion with a cooling-off period) and the "confirm it's you" email code that guards billing, the family
   code, export and deletion on shared devices. Every app that shows billing or consent includes this file and calls the
   same functions, so there is one source for plan state, invoices and consent. Everything here is made up.
   See docs/api/account.md (functions, inputs, outputs, who may call them and what the server must check). */
(() => {
'use strict';
const F = window.Flicky, M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const day = 864e5;
const cfg = () => M.CONFIG;

/* ---------- Phase 4 config. The real config should serve these (reported to the lead for mock/seed.js). ---------- */
M.CONFIG.billing = M.CONFIG.billing || {
  checkoutMinutes: 30,        // an unpaid checkout page expires after this
  retryDays: [1, 3, 5],       // a failed renewal is retried this many days after the due date; after the last, the plan ends
  trialWarnDays: 2,           // the family is emailed this many days before a trial ends
};
M.CONFIG.refunds = M.CONFIG.refunds || {
  windowDays: 14,             // a payment can be refunded on request within this many days
  firstPaymentAuto: true,     // a family's first ever payment is refunded at once (no questions)
  perYear: 1,                 // automatic refunds a family can have in 12 months; more go to a person in finance
  reasonMax: 500,
};
M.CONFIG.privacy = M.CONFIG.privacy || {
  coolingOffDays: 7,          // a deletion can be undone for this many days, then it runs
  exportLinkDays: 7,          // the real server emails a download link that works this long
  answerDays: 30,             // the longest we take to answer any other data request
  financeYears: 7,            // invoices are kept (without names) this long for tax law
  safetyYears: 3,             // safety reports are kept this long for safeguarding, with deleted children anonymised
};
M.CONFIG.security = M.CONFIG.security || {
  stepUpMinutes: 10,          // after the parent confirms the email code, sensitive actions work for this long on this device
  codeMinutes: 10,            // an emailed code works this long
};
M.CONFIG.consent = M.CONFIG.consent || {
  methods: ['card_check', 'signed_form'],      // verified parental consent: a refunded card check, or a signed form a person checks
  items: ['policy', 'child_data', 'sessions', 'reports'],  // what a parent agrees to; all are needed
  cardCheck: { USD: 0.5 },                     // charged through the payment provider and refunded straight away
  reviewHours: 24,                             // a signed form is checked by a person within this time
};
M.CONFIG.links = M.CONFIG.links || { kids: 'meetflicky.com/kids', site: 'meetflicky.com' };
M.CONFIG.contact = M.CONFIG.contact || { privacy: 'privacy@meetflicky.com', help: 'help@meetflicky.com', from: 'hello@meetflicky.com' };

/* ---------- Phases 5–7 config (also for mock/seed.js) ---------- */
/* referral (shared with the parent app): maxPerYear = free months a family can earn in 12 months; more are 'capped'. */
M.CONFIG.referral = { discountPct: 10, freeMonths: 1, ...M.CONFIG.referral };
M.CONFIG.referral.maxPerYear ??= 6;
M.CONFIG.referral.voidOnRefund ??= true;     // a referred family's first payment refunded: the unused free month is taken back
M.CONFIG.gifts = M.CONFIG.gifts || {
  months: [1, 3, 6, 12],      // lengths a gift can be bought for
  maxChildren: 2,             // a gift pays for this many children at most
  validDays: 365,             // a gift code can be redeemed for this long after it is paid
  refundDays: 14,             // the buyer can get their money back for an unredeemed gift within this many days of paying
  sendMaxDays: 90,            // the gift email can be scheduled up to this far ahead
  messageMax: 300, nameMax: 40,
};
/* Payment methods on the provider's page, by region (from the family's time zone) and currency. '*' = everywhere.
   Prototype values: the real currencies are local (mada: SAR; Tabby: AED, SAR); USD is listed so the demo shows them.
   Tabby splits a payment into instalments, only for purchases of minMonths months or more (gifts), never for a monthly plan. */
M.CONFIG.paymentMethods = M.CONFIG.paymentMethods || {
  card: { regions: '*', currencies: '*' },
  apple_pay: { regions: '*', currencies: '*' },
  mada: { regions: ['sa'], currencies: ['SAR', 'USD'] },
  tabby: { regions: ['gulf', 'sa'], currencies: ['AED', 'SAR', 'USD'], instalments: 4, minMonths: 3 },
};
M.CONFIG.notify = M.CONFIG.notify || { reminderMinutes: 30, reportHour: 9 };   /* shared with the parent app */
M.CONFIG.notify.newsPerMonth ??= 1;
M.CONFIG.billing.pauseReminderDays ??= 7;
M.CONFIG.refunds.bankDays ??= [5, 10];
M.CONFIG.contact.replyHours ??= 3;
M.CONFIG.links.join ??= 'meetflicky.com/join';
M.CONFIG.links.invite ??= 'meetflicky.com/invite';
M.CONFIG.links.gift ??= 'meetflicky.com/gift';

/* ---------- small helpers ---------- */
const nextBilling = (dom, from = Date.now()) => {
  const f = new Date(from), d = Math.min(+dom || cfg().billingDay, 28);
  let x = new Date(f.getFullYear(), f.getMonth(), d, 9);
  if (x.getTime() <= from) x = new Date(f.getFullYear(), f.getMonth() + 1, d, 9);
  return x.getTime();
};
const addMonth = ms => { const x = new Date(ms); x.setMonth(x.getMonth() + 1); return x.getTime(); };
const ref = p => `FL-${p}-${String(Math.floor(1000 + Math.random() * 9000))}`;
const arr = k => { const db = M.db(); return (db[k] = db[k] || []); };
/* Children who count for billing and sessions: not waiting to be deleted. */
const kidsOf = fid => Object.values(M.db().children).filter(c => c.familyId === fid && !c.suspended);
const allKidsOf = fid => Object.values(M.db().children).filter(c => c.familyId === fid);
const curOf = f => f.currency || cfg().currency;
const priceOf = (plan, cur) => { const p = cfg().plans[plan]; const v = p && p.price[cur]; if (v == null) throw E('invalid', 'No price in this currency', { field: 'currency' }); return v; };
/* Billing is per child, by the kind of squad the child is in (config.plans[squad.type]: Playground or facilitated). A child
   with no squad yet pays the family's plan (or the plan being chosen). */
const childPlan = (c, plan) => { const t = M.db().squads?.[c.squadId]; return t && cfg().plans[t.type] ? t.type : plan; };
M.childPlan = childPlan;
const linesFor = (f, plan = f.plan) => kidsOf(f.id).map(c => { const p = childPlan(c, plan), v = cfg().plans[p]?.price[curOf(f)]; return { childId: c.id, firstName: c.firstName, plan: p, amount: v == null ? 0 : v }; });
const amountFor = (f, plan = f.plan) => {
  if (cfg().plans[plan]?.price[curOf(f)] == null) return 0;
  const ls = linesFor(f, plan); return ls.length ? round2(ls.reduce((a, x) => a + priceOf(x.plan, curOf(f)), 0)) : priceOf(plan, curOf(f));
};
const planOk = planId => { if (!cfg().plans[planId]) throw E('invalid', 'No such plan', { field: 'plan' }); };
const maskEmail = e => { const [u, d] = String(e || '').split('@'); return u && d ? `${u[0]}***@${d}` : ''; };
const sixDigits = () => String(Math.floor(100000 + Math.random() * 900000));
const round2 = n => Math.round(n * 100) / 100;
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const regionOf = tz => M.regionOf ? M.regionOf(tz) : null;
const tzOfFam = f => M.db().users[f?.guardians?.[0]]?.tz || null;
/* Payment methods the provider page offers: by region and currency; Tabby only for months >= minMonths. */
M.methodsFor = ({ tz, currency, months = 1 } = {}) => {
  const reg = regionOf(tz), cur = currency || cfg().currency, has = (list, v) => list === '*' || (list || []).includes(v);
  return Object.entries(cfg().paymentMethods || { card: {} }).filter(([, m]) => has(m.regions ?? '*', reg) && has(m.currencies ?? '*', cur) && (!m.minMonths || months >= m.minMonths)).map(([id]) => id);
};
M.ageOk = M.ageOk || (age => { const a = +age, b = cfg().ageBands; return Number.isInteger(a) && a >= Math.min(...b.map(x => x.min)) && a <= Math.max(...b.map(x => x.max)); });

/* ---------- "confirm it's you": an emailed code before billing, the family code, export, consent and deletion ----------
   The real server ties the confirmation to the signed-in session; the mock ties it to the user on this device. */
const PURPOSES = ['billing', 'code', 'export', 'delete', 'consent', 'children'];
/* A confirmation is for one purpose only (billing, code, export, delete, consent, children): confirming for billing does
   not unlock the family code, an export or a deletion. Keyed by user, device and purpose. */
const stepKey = (s, purpose) => `${s.userId}:${M.device()}:${purpose}`;
const stepUntil = (s, purpose) => M.db().stepUps?.[stepKey(s, purpose)] || 0;
M.stepUp = (s, purpose = 'children') => {   /* mock/onboarding.js addChildren calls it without one (to pass 'children') */
  if (!PURPOSES.includes(purpose)) throw E('reauth', 'Confirm it’s you first');
  if (stepUntil(s, purpose) <= Date.now()) throw E('reauth', 'Confirm it’s you first', { purpose });
};
M.extend('auth', {
  /* Emails a 6-digit code to the signed-in parent. Returns where it went (masked). The mock also returns the code. */
  sendCode: ({ purpose = 'billing' } = {}) => {
    const s = M.need('parent'); if (!PURPOSES.includes(purpose)) throw E('invalid', 'Unknown purpose', { field: 'purpose' });
    const db = M.db(), u = db.users[s.userId], lock = db.codeLocks?.[s.userId] || 0;
    if (lock > Date.now()) throw E('locked', null, { until: lock });
    const code = sixDigits();
    (db.codes = db.codes || {})[s.userId] = { code, purpose, exp: Date.now() + cfg().security.codeMinutes * 6e4, tries: 0 };
    arr('outbox').push({ id: M.id('ob'), kind: 'confirm_code', at: Date.now(), userId: s.userId, purpose });
    M.save();
    return M.wait({ sent: true, to: maskEmail(u.email), expiresAt: db.codes[s.userId].exp, mockCode: code }, 200);
  },
  /* Checks the code. Wrong codes count towards limits.codeTries, then the code locks for limits.codeLockMinutes. */
  confirmCode: code => {
    const s = M.need('parent'), db = M.db(), lim = cfg().limits, lock = db.codeLocks?.[s.userId] || 0;
    if (lock > Date.now()) throw E('locked', null, { until: lock });
    const r = db.codes?.[s.userId];
    if (!r || r.exp < Date.now()) throw E('invalid', 'Code expired', { field: 'code', reason: 'expired' });
    if (String(code).replace(/\D/g, '') !== r.code) {
      r.tries++;
      if (r.tries >= lim.codeTries) { delete db.codes[s.userId]; (db.codeLocks = db.codeLocks || {})[s.userId] = Date.now() + lim.codeLockMinutes * 6e4; M.save(); throw E('locked', null, { until: db.codeLocks[s.userId] }); }
      M.save(); throw E('invalid', 'Wrong code', { field: 'code', triesLeft: lim.codeTries - r.tries });
    }
    delete db.codes[s.userId];
    const until = Date.now() + cfg().security.stepUpMinutes * 6e4;
    (db.stepUps = db.stepUps || {})[stepKey(s, r.purpose)] = until; M.save();
    return M.wait({ confirmed: true, purpose: r.purpose, until });
  },
  /* Whether this device confirmed recently enough for sensitive actions. */
  stepUpStatus: ({ purpose = 'billing' } = {}) => { const s = M.need('parent'), u = stepUntil(s, purpose); return M.wait({ ok: u > Date.now(), until: u > Date.now() ? u : null }, 0); },
});

/* ---------- credits (Phases 5 and 7): gift months, referral free months and the welcome discount ----------
   Applied to every invoice before anything is charged, in this order:
     1. gift months (oldest gift first): each month of a gift is worth its plan's price × the gift's children
     2. the welcome discount: a family that joined through a parent's link gets referral.discountPct off its first payment
     3. a referral free month (db.referralCredits[familyId]): the rest of that month's invoice
   pools: the gifts and referral credits to use (a copy, to preview without spending). */
const giftsOf = fid => Object.values(M.db().gifts || {}).filter(g => g.redeemedBy === fid && g.status === 'redeemed').sort((a, b) => a.redeemedAt - b.redeemedAt);
/* Referral credit: db.referralCredits[familyId] = [{ id, referralId, months, left, at, status: 'available'|'used'|'void',
   invoiceIds }]. Referrals: db.familyReferrals (mock/onboarding.js). */
/* A referral credit is 'held' until the referred family's refund window (config.refunds.windowDays) has closed, so a
   self-referral that is then refunded never yields a usable free month. Held credits become 'available' on availableAt. */
const refCreditsOf = fid => {
  const db = M.db(); db.referralCredits = db.referralCredits || {}; if (!Array.isArray(db.referralCredits[fid])) db.referralCredits[fid] = [];
  for (const x of db.referralCredits[fid]) if (x.status === 'held' && x.availableAt <= Date.now()) x.status = 'available';
  return db.referralCredits[fid];
};
const refHeld = fid => refCreditsOf(fid).filter(x => x.status === 'held').map(x => ({ months: x.left ?? x.months, availableAt: x.availableAt }));
const refAvail = fid => refCreditsOf(fid).filter(x => x.status === 'available').reduce((n, x) => n + Math.max(0, x.left ?? x.months ?? 0), 0);
const famRefs = () => M.db().familyReferrals || [];
const welcomeDue = f => !f.welcomeUsed && (cfg().referral.discountPct || 0) > 0 && famRefs().some(r => r.referredFamilyId === f.id && r.status !== 'void');
const pools = f => ({ gifts: giftsOf(f.id).filter(x => x.left > 0).map(x => ({ ...x })), refMonths: refAvail(f.id), welcome: welcomeDue(f) });
const creditPlan = (f, subtotal, { commit = null, P = pools(f) } = {}) => {
  const cur = curOf(f), lines = []; let left = subtotal;
  for (const g of P.gifts) {
    if (left <= 0) break; if (g.left <= 0) continue;
    const v = Math.min(left, (cfg().plans[g.plan]?.price[cur] ?? 0) * (g.children || 1)); if (v <= 0) continue;
    lines.push({ kind: 'gift', amount: round2(v), ref: g.id }); left -= v; g.left--;
    if (commit) { const real = M.db().gifts[g.id]; if (real) real.left--; }
  }
  if (left > 0 && P.welcome) { const v = round2(left * cfg().referral.discountPct / 100); lines.push({ kind: 'welcome', amount: v, pct: cfg().referral.discountPct }); left -= v; P.welcome = false; if (commit) f.welcomeUsed = true; }
  if (left > 0 && P.refMonths > 0) {
    lines.push({ kind: 'referral', amount: round2(left), months: 1 }); left = 0; P.refMonths--;
    if (commit) { const r = refCreditsOf(f.id).find(x => x.status === 'available' && (x.left ?? x.months) > 0); if (r) { r.left = (r.left ?? r.months) - 1; (r.invoiceIds = r.invoiceIds || []).push(commit.id); if (!r.left) r.status = 'used'; } }
  }
  return { subtotal, credits: lines, amount: round2(Math.max(0, left)) };
};
/* How long credits alone pay for the plan from the next payment date (for a family with no payment method). */
const coveredUntil = f => {
  if (!f.nextPay) return null; const P = pools(f); let at = f.nextPay;
  for (let n = 0; n < 36; n++) { const p = creditPlan(f, amountFor(f), { P }); if (p.amount > 0) break; at = addMonth(at); }
  return at;
};

/* ---------- billing state (the real backend: Stripe webhooks plus scheduled jobs) ---------- */
const newInvoice = (f, { status = 'paid', date = Date.now(), plan = f.plan, credit = false } = {}) => {
  const id = M.id('inv'), r = ref('I'), n = Math.max(1, kidsOf(f.id).length), lines = linesFor(f, plan), base = amountFor(f, plan), c = credit ? creditPlan(f, base, { commit: { id, ref: r } }) : { subtotal: base, credits: [], amount: base };
  /* A referral free month clawed back (see applyRefund) is added after credits. */
  const owed = status === 'paid' && f.owed > 0 ? f.owed : 0; if (owed) delete f.owed;
  const x = { id, familyId: f.id, ref: r, date, subtotal: c.subtotal, credits: c.credits, ...(owed ? { owed } : {}), amount: round2(c.amount + owed), currency: curOf(f), status, plan, children: n, lines, period: { from: date, to: addMonth(date) }, method: c.amount + owed > 0 ? f.method?.type || (f.hasMethod ? 'card' : null) : null };
  arr('invoices').push(x); return x;
};
/* A paid invoice with money in it: the family's first one turns a pending referral into a free month for the referrer. */
const afterPaid = (f, x) => { if (x.status === 'paid' && x.amount > 0) { creditReferrer(f, x); M.mail?.('payment_receipt', { familyId: f.id, invoiceId: x.id }); } };
const creditReferrer = (f, x) => {
  const db = M.db(), r = famRefs().find(k => k.referredFamilyId === f.id && k.status === 'pending'); if (!r) return null;
  const R = cfg().referral, by = db.families[r.referrerFamilyId];
  if (!by) { r.status = 'void'; r.reason = 'gone'; return r; }
  const list = refCreditsOf(by.id), year = list.filter(k => k.status !== 'void' && Date.now() - k.at < 365 * day).reduce((a, k) => a + (k.months || 1), 0);
  if (year + R.freeMonths > R.maxPerYear) { r.status = 'capped'; r.decidedAt = Date.now(); M.audit('referral.capped', { referrer: by.id }); return r; }
  list.push({ id: M.id('rc'), referralId: r.id, months: R.freeMonths, left: R.freeMonths, at: Date.now(), status: 'held', availableAt: (x.date || Date.now()) + cfg().refunds.windowDays * day });
  r.status = 'credited'; r.decidedAt = Date.now(); r.invoiceId = x.id;
  arr('outbox').push({ id: M.id('ob'), kind: 'referral_credit', at: Date.now(), familyId: by.id });
  M.audit('referral.credit', { referrer: by.id, referred: f.id });
  return r;
};
/* One renewal attempt. The mock provider declines while f.mockDecline is set (the prototype's "card declined" switch).
   Credits are used first. With nothing left to pay, no card is needed; with money due and no payment method (a gift ran
   out), the plan simply ends: nothing renews by itself. */
const charge = (f, due) => {
  if (f.planChange) { f.plan = f.planChange.to; delete f.planChange; }   /* a change waits for the next payment */
  const due$ = creditPlan(f, amountFor(f)).amount;
  if (due$ > 0 && !f.hasMethod) { f.status = 'ended'; f.endedAt = due; f.endedFor = 'gift'; f.nextPay = null; M.audit('billing.giftOver', { familyId: f.id }); return false; }
  if (due$ > 0 && M.payments?.deferred) {          /* the server charges the saved card, then calls M.payments.chargeResult */
    newInvoice(f, { status: 'charging', date: due, credit: true }); f.nextPay = addMonth(due); return true;
  }
  if (due$ > 0 && f.mockDecline) {
    const x = newInvoice(f, { status: 'failed', date: due });
    f.status = 'past_due'; f.dunning = { invoiceId: x.id, due, attempt: 0, nextTry: due + cfg().billing.retryDays[0] * day };
    M.mail?.('payment_failed', { familyId: f.id, invoiceId: x.id });
    M.audit('billing.failed', { familyId: f.id, invoice: x.ref }); return false;
  }
  afterPaid(f, newInvoice(f, { date: due, credit: true })); f.nextPay = addMonth(due); return true;
};
/* A failed invoice paid at last: the plan runs again from the original due date. */
const settle = f => {
  const x = (M.db().invoices || []).find(i => i.id === f.dunning?.invoiceId);
  if (x) { x.status = 'paid'; x.paidAt = Date.now(); afterPaid(f, x); }
  f.status = 'active'; f.nextPay = addMonth(f.dunning.due); delete f.dunning;
};
/* Moves time-based states on, as the real backend's scheduled jobs do. */
const tick = f => {
  const t = Date.now(); let changed = false;
  if (f.deletion) return f;                                         /* frozen while a deletion is pending: no charges */
  if (f.status === 'trial' && f.trialEnds != null && f.trialEnds <= t)  /* null: first session not known yet, so not ended */ { f.status = 'ended'; f.endedAt = f.trialEnds; changed = true; }
  if (f.status === 'paused' && f.pausedUntil && f.pausedUntil <= t) { f.status = 'active'; f.nextPay = f.pausedUntil; delete f.pausedUntil; changed = true; }
  if (f.status === 'cancelled' && f.accessUntil && f.accessUntil <= t) { f.status = 'ended'; f.endedAt = f.accessUntil; delete f.planChange; changed = true; }
  if (f.status === 'active' && !f.nextPay) { f.nextPay = nextBilling(f.billingDay); changed = true; }
  for (let n = 0; f.status === 'active' && f.nextPay <= t && n < 24; n++) { charge(f, f.nextPay); changed = true; }
  while (f.status === 'past_due' && f.dunning && f.dunning.nextTry <= t) {
    if (M.payments?.deferred) { if (!f.dunning.charging) { f.dunning.charging = true; changed = true; } break; }   /* the server retries the card */
    changed = true; const d = f.dunning, R = cfg().billing.retryDays;
    if (!f.mockDecline) { settle(f); break; }
    d.attempt++;
    if (d.attempt >= R.length) { f.status = 'ended'; f.endedAt = d.nextTry; f.endedFor = 'unpaid'; delete f.dunning; M.audit('billing.endedUnpaid', { familyId: f.id }); break; }
    d.nextTry = d.due + R[d.attempt] * day;
  }
  if (changed) M.save();
  return f;
};
const fam = () => { const s = M.need('parent'); M.runDataJobs(); M.runGiftJobs?.(); const f = M.db().families[s.familyId]; if (!f) throw E('not_found'); return { s, f: tick(f) }; };
const keepUntil = f => f.status === 'ended' ? (f.endedAt || Date.now()) + (f.endedFor === 'unpaid' ? cfg().retention.cancelledDataDays : cfg().retention.trialDataDays) * day
  : f.status === 'cancelled' ? f.accessUntil + cfg().retention.cancelledDataDays * day : null;
const failedOf = f => f.dunning ? (M.db().invoices || []).find(i => i.id === f.dunning.invoiceId) : null;
const summary = f => {
  const R = cfg().billing.retryDays, fail = failedOf(f), cs = openCheckout(f);
  return {
    plan: f.plan, status: f.status, trialEnds: f.trialEnds || null, nextPay: f.status === 'active' || f.status === 'paused' ? f.nextPay || null : null,
    amount: amountFor(f), lines: linesFor(f), currency: curOf(f), hasMethod: !!f.hasMethod, children: kidsOf(f.id).length, owed: f.owed || 0,
    pausedUntil: f.pausedUntil || null, accessUntil: f.accessUntil || null, endedAt: f.endedAt || null, endedFor: f.endedFor || null, keepUntil: keepUntil(f), since: f.since || null,
    pendingPlan: f.planChange ? { plan: f.planChange.to, from: f.planChange.at, amount: amountFor(f, f.planChange.to), lines: linesFor(f, f.planChange.to) } : null,
    pastDue: f.status === 'past_due' && f.dunning ? { invoiceId: fail?.id || null, amount: fail?.amount ?? amountFor(f), due: f.dunning.due, nextTry: f.dunning.nextTry, endsAt: f.dunning.due + R[R.length - 1] * day } : null,
    checkout: cs ? { id: cs.id, plan: cs.plan, expiresAt: cs.expiresAt } : null,
    deletion: f.deletion ? { requestId: f.deletion.requestId, executeAt: f.deletion.executeAt } : null,
    autoRenew: (f.status === 'active' || f.status === 'past_due') && !!f.hasMethod,
    method: f.hasMethod ? f.method?.type || 'card' : null,
    giftOnly: f.status === 'active' && !f.hasMethod,
    credits: creditsView(f),
  };
};
/* What is waiting to be used, and what the next invoice will be after credits (a preview: nothing is spent). */
const creditsView = f => {
  const g = giftsOf(f.id).filter(x => x.left > 0);
  const next = ['active', 'paused', 'trial', 'ended'].includes(f.status) ? creditPlan(f, amountFor(f, f.planChange?.to || f.plan)) : null;
  return { gifts: g.map(x => ({ id: x.id, plan: x.plan, months: x.months, left: x.left, children: x.children || 1, fromName: x.fromName || '' })),
    giftMonths: g.reduce((a, x) => a + x.left, 0), referralMonths: refAvail(f.id), referralHeld: refHeld(f.id), welcome: welcomeDue(f) ? cfg().referral.discountPct : 0,
    next, coveredUntil: f.status === 'active' && !f.hasMethod ? coveredUntil(f) : null };
};
const invoicesOf = fid => (M.db().invoices || []).filter(x => x.familyId === fid).sort((a, b) => b.date - a.date);
const refundOf = invoiceId => (M.db().refunds || []).find(r => r.invoiceId === invoiceId && r.status !== 'refused');
const out = x => ({ id: x.id, ref: x.ref, date: x.date, subtotal: x.subtotal ?? x.amount, credits: x.credits || [], owed: x.owed || 0, lines: x.lines || null, amount: x.amount, currency: x.currency, status: x.status, plan: x.plan, children: x.children, period: x.period || null, method: x.method || null, refund: refundOf(x.id) ? refundView(refundOf(x.id)) : null, refundable: refundable(x) });
const refundView = r => ({ id: r.id, ref: r.ref, invoiceId: r.invoiceId, amount: r.amount, currency: r.currency, status: r.status, at: r.at, decidedAt: r.decidedAt || null, endsAccess: !!r.endsAccess, reason: r.reason || '' });
const refundable = x => x.status === 'paid' && x.amount > 0 && !refundOf(x.id) && Date.now() - x.date <= cfg().refunds.windowDays * day;
const openCheckout = f => (M.db().checkouts || []).find(c => c.familyId === f.id && c.status === 'open' && c.expiresAt > Date.now()) || null;

/* The demo family's paid months and billing day, so the account and parent apps show the same invoices. */
M.seed('account-billing', db => {
  db.invoices = db.invoices || [];
  const f = db.families.fam_chen; if (!f) return;
  f.billingDay = cfg().billingDay;
  f.nextPay = nextBilling(f.billingDay);
  const kids = Object.values(db.children).filter(c => c.familyId === f.id), n = kids.length, cur = f.currency || cfg().currency;
  const lines = kids.map(c => { const t = db.squads?.[c.squadId], p = t && cfg().plans[t.type] ? t.type : f.plan; return { childId: c.id, firstName: c.firstName, plan: p, amount: cfg().plans[p].price[cur] }; });
  const amount = round2(lines.reduce((a, x) => a + x.amount, 0));
  const dates = []; let d = new Date(f.nextPay);
  for (;;) { d = new Date(d.getFullYear(), d.getMonth() - 1, d.getDate(), 9); if (d.getTime() < f.since) break; dates.unshift(d.getTime()); }
  dates.forEach((t, k) => db.invoices.push({ id: `inv_chen${k + 1}`, familyId: f.id, ref: `FL-I-${1101 + k}`, date: t, amount, subtotal: amount, lines, currency: cur, status: 'paid', plan: f.plan, children: n, period: { from: t, to: addMonth(t) } }));
});
/* The demo family's consent record, on the previous policy version, so the re-consent banner shows. */
M.seed('account-consents', db => {
  const f = db.families.fam_chen; if (!f) return;
  (db.consents = db.consents || []).push({ id: 'cons_chen1', familyId: f.id, childIds: Object.values(db.children).filter(c => c.familyId === f.id).map(c => c.id), version: f.consent?.version || '2.0', at: f.consent?.at || f.since, by: 'u_wei', method: 'card_check', verification: { ref: 'FL-V-1001', at: f.since }, agreed: ['policy', 'child_data', 'sessions', 'reports'], status: 'active' });
});

/* What each child said in their practice round, as a sample by age band (the child's own words, so not translated). */
M.seed('account-trial-recap', db => {
  db.practiceSamples = {
    '8-10': 'Homework helps you remember. For example, times tables stick when you practise them at home.',
    '11-13': 'Banning homework sounds fair, but some people only get help at school, so it should be optional, not banned.',
    '14-16': 'It depends on the homework. Reading at home builds a habit, but worksheets just repeat what we already did in class.',
  };
});

const CREDIT_TXT = { gift: 'Gift months', welcome: 'Welcome discount from a friend’s invite ({pct}%)', referral: 'Free month for inviting a friend' };
const METHOD_NAME = { card: 'Card', apple_pay: 'Apple Pay', mada: 'mada', tabby: 'Tabby' };
M.extend('billing', {
  /* Plan state for the signed-in parent's family. */
  summary: () => { const { f } = fam(); return M.wait(summary(f)); },
  invoices: () => { const { f } = fam(); return M.wait(invoicesOf(f.id).map(out)); },
  refunds: () => { const { f } = fam(); return M.wait((M.db().refunds || []).filter(r => r.familyId === f.id).sort((a, b) => b.at - a.at).map(refundView)); },
  /* A plain-text invoice or receipt. The real backend renders it (or a PDF) in the family's language. */
  invoiceText: invoiceId => {
    const { f } = fam(), x = invoicesOf(f.id).find(i => i.id === invoiceId); if (!x) throw E('not_found');
    const db = M.db(), g = db.users[f.guardians[0]] || {}, L = F.L, fmt = F.i18n.fmt, p = cfg().plans[x.plan], r = refundOf(x.id);
    const d = t => fmt.date(t, { day: 'numeric', month: 'long', year: 'numeric' });
    const status = { paid: L('Paid'), failed: L('Payment failed'), refunded: L('Refunded'), refund_pending: L('Refund requested') }[x.status] || x.status;
    return M.wait([
      'Flicky', x.status === 'paid' || x.status === 'refunded' ? L('Receipt {ref}', { ref: x.ref }) : L('Invoice {ref}', { ref: x.ref }),
      L('Date: {date}', { date: d(x.date) }),
      x.period ? L('For: {from} to {to}', { from: d(x.period.from), to: d(x.period.to) }) : null,
      L('Billed to: {name}', { name: `${g.firstName || ''} ${g.lastName || ''}`.trim() }),
      ...(x.lines?.length ? x.lines.map(l => L('{name}: {plan}, {amount}', { name: l.firstName || '', plan: L(cfg().plans[l.plan]?.name || l.plan), amount: fmt.money(l.amount, x.currency) })) : [L('Plan: {plan} × {n}', { plan: L(p ? p.name : x.plan), n: x.children || 1 })]),
      ...(x.credits || []).length ? [L('Subtotal: {amount}', { amount: fmt.money(x.subtotal ?? x.amount, x.currency) }), ...x.credits.map(c => `${L(CREDIT_TXT[c.kind] || c.kind, { pct: c.pct })}: −${fmt.money(c.amount, x.currency)}`)] : [],
      ...(x.owed ? [L('Free month taken back (the friend’s payment was refunded): {amount}', { amount: fmt.money(x.owed, x.currency) })] : []),
      L('Amount: {amount}', { amount: fmt.money(x.amount, x.currency) }), L('Status: {status}', { status }),
      x.method ? L('Paid with: {method}', { method: METHOD_NAME[x.method] || x.method }) : null,
      r && r.status === 'approved' ? L('Refunded on {date}: {amount}', { date: d(r.decidedAt || r.at), amount: fmt.money(r.amount, r.currency) }) : null,
      L('Paid through our payment provider. Flicky never sees card numbers.'),
      '', L('Prototype invoice with made-up data.'),
    ].filter(v => v != null).join('\n'));
  },
  /* During a trial: change the plan at once (nothing is paid yet). On a running or paused plan: the change starts at the
     next payment; choosing the current plan again cancels a pending change. Needs the email code. */
  choosePlan: planId => {
    const { s, f } = fam(); planOk(planId); M.stepUp(s, 'billing');
    if (['ended', 'cancelled', 'past_due'].includes(f.status)) throw E('invalid', 'Start paying with checkout', { field: 'status' });
    priceOf(planId, curOf(f));
    if (f.status === 'trial') f.plan = planId;
    else if (planId === f.plan) delete f.planChange;
    else f.planChange = { to: planId, at: f.status === 'paused' ? f.pausedUntil : f.nextPay };
    M.save(); M.audit('billing.choosePlan', { familyId: f.id, plan: planId }); return M.wait(summary(f));
  },
  /* Opens a checkout on the payment provider's page. Safe to retry: the same idempotencyKey, or an open checkout for the
     same plan, returns the same checkout. Real: a Stripe Checkout Session; its URL is Stripe's own page. */
  checkout: (planId, { idempotencyKey } = {}) => {
    const { s, f } = fam(); planOk(planId); M.stepUp(s, 'billing'); priceOf(planId, curOf(f));
    /* A family living on a gift with no payment method saves one now (mode 'setup'): nothing is charged until the gift is used up. */
    const setup = f.status === 'active' && !f.hasMethod;
    if (!setup && !['trial', 'ended'].includes(f.status)) throw E('invalid', f.status === 'past_due' ? 'Pay the failed payment instead' : 'Already paying', { field: 'status' });
    if (f.deletion) throw E('invalid', 'Deletion pending', { field: 'status' });
    const db = M.db(), list = arr('checkouts');
    let cs = (idempotencyKey && list.find(c => c.familyId === f.id && c.key === idempotencyKey)) || list.find(c => c.familyId === f.id && c.status === 'open' && c.plan === planId && c.expiresAt > Date.now());
    if (!cs) {
      list.filter(c => c.familyId === f.id && c.status === 'open').forEach(c => { c.status = 'replaced'; });
      cs = { id: M.id('cs'), key: idempotencyKey || null, familyId: f.id, mode: setup ? 'setup' : 'pay', plan: planId, amount: setup ? 0 : amountFor(f, planId), currency: curOf(f), children: kidsOf(f.id).length, status: 'open', at: Date.now(), expiresAt: Date.now() + cfg().billing.checkoutMinutes * 6e4 };
      list.push(cs); M.save();
    }
    return M.wait({ id: cs.id, status: cs.status, providerUrl: '../account/#provider', expiresAt: cs.expiresAt });
  },
  /* Change the saved payment method. Real: a Stripe customer-portal URL. */
  manageMethod: () => {
    const { s, f } = fam(); M.stepUp(s, 'billing'); if (!f.hasMethod) throw E('invalid', 'No payment method yet', { field: 'method' });
    f.pendingManage = Date.now(); M.save(); return M.wait({ providerUrl: '../account/#provider' });
  },
  /* A failed payment: try again now (usually after updating the card). Safe to retry. */
  retryPayment: () => {
    const { s, f } = fam(); M.stepUp(s, 'billing');
    if (f.status !== 'past_due' || !f.dunning) return M.wait({ paid: f.status === 'active', ...summary(f) });
    if (M.payments?.deferred) { f.dunning.charging = true; f.dunning.manual = true; M.save(); return M.wait({ paid: false, pending: true, ...summary(f) }); }
    if (f.mockDecline) { f.dunning.lastTry = Date.now(); M.save(); throw E('invalid', 'The card was declined', { field: 'payment', reason: 'declined' }); }
    settle(f); M.save(); M.audit('billing.retry', { familyId: f.id });
    return M.wait({ paid: true, ...summary(f) }, 300);
  },
  /* Mock provider page only (Stripe's own page replaces it): what the open page is for. */
  mockProviderInfo: () => {
    const { f } = fam(), cs = openCheckout(f);
    const methods = M.methodsFor({ tz: tzOfFam(f), currency: curOf(f), months: 1 });
    if (cs && cs.mode === 'setup') return M.wait({ mode: 'setup', id: cs.id, plan: cs.plan, amount: 0, currency: cs.currency, children: cs.children, expiresAt: cs.expiresAt, methods, coveredUntil: coveredUntil(f), monthly: amountFor(f, cs.plan) });
    if (cs) { const c = creditPlan(f, cs.amount); return M.wait({ mode: 'pay', id: cs.id, plan: cs.plan, subtotal: cs.amount, credits: c.credits, amount: c.amount, monthly: cs.amount, currency: cs.currency, children: cs.children, expiresAt: cs.expiresAt, methods }); }
    if (f.pendingManage) return M.wait({ mode: 'manage', pastDue: f.status === 'past_due', methods });
    return M.wait(null);
  },
  /* Mock provider page only: the provider's "Pay" button. Real: the provider calls Flicky's webhook, once per event;
     a repeated event changes nothing. outcome 'decline' acts out a declined card. */
  confirmMockPayment: ({ outcome = 'success', method = 'card' } = {}) => {
    const { f } = fam(), db = M.db();
    const okMethod = () => { if (!M.methodsFor({ tz: tzOfFam(f), currency: curOf(f), months: 1 }).includes(method)) throw E('invalid', 'Not offered here', { field: 'method' }); };
    if (f.pendingManage && !openCheckout(f)) {
      okMethod();
      delete f.pendingManage; f.mockDecline = outcome === 'decline'; if (outcome !== 'decline') f.method = { type: method }; M.save();
      return M.wait({ updated: outcome !== 'decline', ...summary(f) });
    }
    const cs = openCheckout(f) || (db.checkouts || []).filter(c => c.familyId === f.id && c.status === 'complete').sort((a, b) => b.at - a.at)[0];
    if (!cs) throw E('invalid', 'No checkout open', { field: 'checkout' });
    if (cs.status === 'complete') return M.wait({ paid: true, ...summary(f) });
    okMethod();
    if (outcome === 'decline') { cs.declines = (cs.declines || 0) + 1; M.save(); return M.wait({ paid: false, declined: true, ...summary(f) }); }
    const r = completeCheckout(f, cs, method);
    return M.wait({ paid: r.paid, ...(r.saved ? { saved: true } : {}), ...summary(f) }, r.paid ? 400 : 300);
  },
  /* Stops renewal. The children keep their seats and sessions until the end of the paid month (accessUntil); data is
     kept retention.cancelledDataDays after that. */
  cancel: ({ reason = '', text = '' } = {}) => {
    const { s, f } = fam(); M.stepUp(s, 'billing');
    if (!['active', 'paused', 'past_due'].includes(f.status)) throw E('invalid', 'Nothing to cancel', { field: 'status' });
    if (String(text).length > cfg().limits.cancelReasonMax) throw E('invalid', 'Too long', { field: 'text' });
    f.accessUntil = f.status === 'paused' ? Date.now() : f.status === 'past_due' ? Date.now() : f.nextPay || nextBilling(f.billingDay);
    f.status = 'cancelled'; f.cancellation = { reason: String(reason).slice(0, 80), text: String(text), at: Date.now() };
    ['pausedUntil', 'planChange', 'dunning'].forEach(k => delete f[k]);
    M.save(); M.audit('billing.cancel', { familyId: f.id, reason });
    return M.wait(summary(f));
  },
  pause: days => {
    const { s, f } = fam(); M.stepUp(s, 'billing');
    if (!cfg().pauseOptions.includes(+days)) throw E('invalid', 'Not a pause option', { field: 'days' });
    if (f.status !== 'active') throw E('invalid', 'Only a running plan can pause', { field: 'status' });
    f.status = 'paused'; f.pausedUntil = Date.now() + days * day; f.nextPay = f.pausedUntil;
    if (f.planChange) f.planChange.at = f.pausedUntil;
    M.save(); M.audit('billing.pause', { familyId: f.id, days: +days });
    return M.wait(summary(f));
  },
  resume: () => {
    const { s, f } = fam(); M.stepUp(s, 'billing');
    if (f.status === 'paused') { f.status = 'active'; f.nextPay = nextBilling(f.billingDay); delete f.pausedUntil; if (f.planChange) f.planChange.at = f.nextPay; }
    else if (f.status === 'cancelled' && f.accessUntil > Date.now()) { f.status = 'active'; f.nextPay = f.accessUntil; delete f.accessUntil; delete f.cancellation; }
    else throw E('invalid', 'Nothing to resume', { field: 'status' });
    M.save(); M.audit('billing.resume', { familyId: f.id }); return M.wait(summary(f));
  },
  endTrial: () => { const { f } = fam(); if (f.status !== 'trial') throw E('invalid', 'Not on a trial', { field: 'status' }); f.status = 'ended'; f.endedAt = Date.now(); M.save(); M.audit('billing.endTrial', { familyId: f.id }); return M.wait(summary(f)); },
  /* A parent asks for their money back for one payment. Rules (config.refunds):
     - only a paid invoice, within windowDays of its date, once per invoice (a repeat returns the same request)
     - the family's first ever payment, or up to perYear refunds in 12 months: approved at once
     - anything else goes to a person in finance ('review'), who approves or refuses within privacy.answerDays
     An approved refund of the payment that covers today ends the plan today (endsAccess). */
  requestRefund: ({ invoiceId, reason = '', text = '' } = {}) => {
    const { s, f } = fam(); M.stepUp(s, 'billing');
    const x = invoicesOf(f.id).find(i => i.id === invoiceId); if (!x) throw E('not_found');
    const had = refundOf(x.id); if (had) return M.wait({ refund: refundView(had), ...summary(f) });
    if (String(text).length > cfg().refunds.reasonMax) throw E('invalid', 'Too long', { field: 'text' });
    if (x.status !== 'paid' || !(x.amount > 0)) throw E('invalid', 'Not a paid invoice', { field: 'invoice' });
    if (Date.now() - x.date > cfg().refunds.windowDays * day) throw E('invalid', 'Too long ago to refund', { field: 'invoice', reason: 'window' });
    const db = M.db(), mine = (db.refunds || []).filter(r => r.familyId === f.id);
    const paid = invoicesOf(f.id).filter(i => i.status === 'paid' || i.status === 'refunded' || i.status === 'refund_pending');
    const first = paid.length === 1 && paid[0].id === x.id;
    const recent = mine.filter(r => r.status === 'approved' && r.auto && Date.now() - r.at < 365 * day).length;
    const auto = (first && cfg().refunds.firstPaymentAuto) || recent < cfg().refunds.perYear;
    const current = x.period && x.period.from <= Date.now() && x.period.to > Date.now();
    const r = { id: M.id('rf'), ref: ref('R'), familyId: f.id, invoiceId: x.id, amount: x.amount, currency: x.currency, reason: String(reason).slice(0, 80), text: String(text), at: Date.now(), status: auto ? 'approved' : 'review', auto, endsAccess: !!current, by: s.userId };
    arr('refunds').push(r);
    if (auto) applyRefund(f, r); else x.status = 'refund_pending';
    M.save(); M.audit('billing.requestRefund', { familyId: f.id, invoice: x.ref, status: r.status });
    return M.wait({ refund: refundView(r), ...summary(f) });
  },
});
/* An approved refund: the invoice is refunded; if it paid for the current month, the plan ends today. */
const applyRefund = (f, r) => {
  const x = (M.db().invoices || []).find(i => i.id === r.invoiceId); if (x) { x.status = 'refunded'; x.refundedAt = Date.now(); }
  r.status = 'approved'; r.decidedAt = Date.now();
  if (M.payments?.deferred) r.providerPending = true;
  M.mail?.('refund_done', { familyId: f.id, refundId: r.id });     /* the server sends it to the provider */
  /* The referred family's first payment came back: the free month it earned is taken back if it is still unused. */
  const k = cfg().referral.voidOnRefund && famRefs().find(z => z.invoiceId === r.invoiceId && z.status === 'credited');
  if (k) {
    const c = refCreditsOf(k.referrerFamilyId).find(z => z.referralId === k.id), by = M.db().families[k.referrerFamilyId];
    if (c && c.status !== 'void') {
      /* Held or unused: taken back. Already used (a refund a person approved late): the value used is added to the
         referrer's next invoice (owed), so the free month is clawed back either way. */
      const usedOn = (c.invoiceIds || []).map(id => (M.db().invoices || []).find(i => i.id === id)).filter(Boolean);
      const usedValue = round2(usedOn.reduce((a, inv) => a + (inv.credits || []).filter(z => z.kind === 'referral').reduce((b, z) => b + z.amount, 0), 0));
      if (usedValue > 0 && by) { by.owed = round2((by.owed || 0) + usedValue); M.audit('referral.clawback', { referrer: by.id, amount: usedValue }); }
      c.status = 'void'; c.voidedFor = 'refunded'; k.status = 'void'; k.reason = 'refunded';
    }
  }
  if (r.endsAccess && ['active', 'paused', 'cancelled', 'past_due'].includes(f.status)) { f.status = 'ended'; f.endedAt = Date.now(); f.endedFor = 'refund'; ['nextPay', 'pausedUntil', 'accessUntil', 'planChange', 'dunning'].forEach(k => delete f[k]); }
};

/* Staff (finance, owner): refunds waiting for a person. Used by the portal's Refunds page (to be built). */
M.extend('admin', {
  refundRequests: ({ status } = {}) => {
    M.staff('finance'); const db = M.db();
    return M.wait((db.refunds || []).filter(r => !status || r.status === status).sort((a, b) => b.at - a.at).map(r => ({ ...refundView(r), familyId: r.familyId, text: r.text, auto: !!r.auto, invoiceRef: (db.invoices || []).find(i => i.id === r.invoiceId)?.ref || null })));
  },
  decideRefund: (refundId, { approve, note = '' } = {}) => {
    M.staff('finance'); const db = M.db(), r = (db.refunds || []).find(x => x.id === refundId); if (!r) throw E('not_found');
    if (r.status !== 'review') return M.wait(refundView(r));
    const f = db.families[r.familyId];
    if (approve) { if (f) applyRefund(f, r); else r.status = 'approved'; }
    else { r.status = 'refused'; r.decidedAt = Date.now(); const x = (db.invoices || []).find(i => i.id === r.invoiceId); if (x) x.status = 'paid'; }
    r.note = String(note).slice(0, 500); M.save(); M.audit('refund.decide', { ref: r.ref, approve: !!approve });
    return M.wait(refundView(r));
  },
});

/* ---------- consent records ----------
   One record each time a parent agrees: { id, familyId, childIds, version (config.policy.version), at, by, method
   ('card_check' | 'signed_form' | 'reconfirm'), verification { ref, at }, agreed [config.consent.items], status
   ('active' | 'superseded' | 'withdrawn') }. family.consent mirrors the newest active record for the core apps. */
const consentsOf = fid => (M.db().consents || []).filter(c => c.familyId === fid).sort((a, b) => b.at - a.at);
const consentView = c => ({ id: c.id, version: c.version, at: c.at, method: c.method, verification: c.verification || null, agreed: c.agreed || [], childIds: c.childIds || [], status: c.status, withdrawnAt: c.withdrawnAt || null, withdrawnFor: c.withdrawnFor || null });
const needItems = agreed => { const miss = (cfg().consent.items || []).filter(k => !(agreed || []).includes(k)); if (miss.length) throw E('invalid', 'Agree to every part', { field: 'agreed', missing: miss }); };

/* ---------- data rights: deletion with a cooling-off period ---------- */
const deleteChildNow = (db, id) => {
  const c = db.children[id]; if (!c) return;
  delete db.children[id];
  if (db.progress) delete db.progress[id];
  if (db.sessionResults) delete db.sessionResults[id];
  db.reports = (db.reports || []).filter(r => r.childId !== id);
  for (const t of Object.keys(db.ladder || {})) if (db.ladder[t]) delete db.ladder[t][id];
  for (const rows of Object.values(db.attendance || {})) if (rows) delete rows[id];
  db.waitlist = (db.waitlist || []).filter(w => w.childId !== id);
  db.skips = (db.skips || []).filter(k => k.childId !== id);
  /* Safety reports are kept for safeguarding (privacy.safetyYears), with the deleted child's words removed. */
  for (const x of db.safety || []) if (x.childIds?.includes(id)) { x.quotes = (x.quotes || []).filter(q => q.childId !== id); x.childIds = x.childIds.map(k => k === id ? 'deleted' : k); }
};
const deleteFamilyNow = (db, fid) => {
  const f = db.families[fid]; if (!f) return;
  allKidsOf(fid).forEach(c => deleteChildNow(db, c.id));
  for (const g of f.guardians || []) delete db.users[g];
  db.threads = (db.threads || []).filter(t => t.familyId !== fid);
  /* Invoices are kept for tax law (privacy.financeYears), with no name attached. */
  for (const x of db.invoices || []) if (x.familyId === fid) { x.familyId = 'deleted'; x.anonymised = true; }
  delete db.families[fid];
};
/* Runs deletions whose cooling-off period is over (the real backend: a scheduled job). */
M.runDataJobs = (now = Date.now()) => {
  const db = M.db(); let n = 0;
  for (const r of db.dataRequests || []) {
    if (r.status !== 'scheduled' || r.executeAt > now) continue;
    if (r.scope === 'child') deleteChildNow(db, r.childId); else deleteFamilyNow(db, r.familyId);
    r.status = 'done'; r.doneAt = now; n++;
    if (r.notify?.length) M.mail?.('deletion_done', { to: r.notify, childName: r.childName || null, doneAt: now });
    delete r.notify;
  }
  if (n) M.save();
  return n;
};
const requestView = r => ({ id: r.id, type: r.type, scope: r.scope || null, childId: r.childId || null, reason: r.reason || null, at: r.at, executeAt: r.executeAt || null, status: r.status, doneAt: r.doneAt || null });
const reqsOf = fid => (M.db().dataRequests || []).filter(r => r.familyId === fid).sort((a, b) => b.at - a.at);

/* Everything held about a family, as the export file. Other children never appear: safety items hold only this family's
   children's words, and only how many other children were involved (never who). The family code and payment details are not included (secret / not held). */
const buildExport = (f, s) => {
  const db = M.db(), kids = allKidsOf(f.id), ids = new Set(kids.map(c => c.id));
  const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
  /* Attendance: each live session record, and the Season's week-by-week list the parent app shows (1 = came). */
  const attendance = kids.map(c => ({ childId: c.id, weeks: db.progress?.[c.id]?.attendance || [], sessions: Object.entries(db.attendance || {}).filter(([, rows]) => rows?.[c.id]).map(([id, rows]) => ({ session: id, ...rows[c.id] })) }));
  const data = {
    exportedAt: new Date().toISOString(),
    you: f.guardians.map(g => pick(db.users[g] || {}, ['firstName', 'lastName', 'email', 'language', 'tz', 'notify', 'twoFactor'])),
    family: pick(f, ['plan', 'status', 'since', 'currency', 'trialEnds']),
    children: kids.map(c => ({ ...pick(c, ['id', 'firstName', 'age', 'ageBand', 'language', 'colour', 'world', 'costume', 'likes', 'xp', 'streak', 'logic', 'week', 'promised']), character: c.character ?? null, squad: db.squads[c.squadId]?.name || null })),
    progress: Object.fromEntries(kids.filter(c => db.progress?.[c.id]).map(c => [c.id, db.progress[c.id]])),
    reports: M.childRecords ? kids.flatMap(c => M.childRecords(c.id).reportList) : (db.reports || []).filter(r => ids.has(r.childId)),
    attendance,
    safety: (db.safety || []).filter(x => x.childIds?.some(k => ids.has(k))).map(x => ({ ref: x.ref, at: x.at, category: x.category, note: x.note, outcome: x.outcome || null, yourChildsWords: (x.quotes || []).filter(q => ids.has(q.childId)).map(q => q.text), othersInvolved: x.childIds.filter(k => !ids.has(k)).length })),
    messages: (db.threads || []).filter(t => t.familyId === f.id).map(t => ({ subject: t.subject, messages: t.messages.map(m => ({ at: m.at, mine: m.by === s.userId, text: m.text })) })),
    consents: consentsOf(f.id).map(consentView),
    invoices: invoicesOf(f.id).map(x => pick(x, ['ref', 'date', 'amount', 'currency', 'status', 'plan', 'children', 'period'])),
    refunds: (db.refunds || []).filter(r => r.familyId === f.id).map(refundView),
    dataRequests: reqsOf(f.id).map(requestView),
  };
  const count = v => Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : v ? 1 : 0;
  const manifest = Object.entries(data).filter(([k]) => k !== 'exportedAt').map(([k, v]) => ({ key: k, count: k === 'attendance' ? attendance.reduce((a, x) => a + Math.max(x.sessions.length, x.weeks.length), 0) : k === 'progress' ? Object.values(v).reduce((a, p) => a + (p.logic || []).length, 0) : count(v) }));
  return { data, manifest };
};

M.extend('family', {
  /* The family code, only after the email code (shared devices). family.get still returns it today: see the report. */
  revealCode: () => { const { s, f } = fam(); M.stepUp(s, 'code'); return M.wait({ code: f.code }); },
  /* A new family code; the old one stops working. */
  rotateCode: () => { const { s, f } = fam(); M.stepUp(s, 'code'); f.code = M.newCode(); M.save(); M.audit('family.rotateCode', { familyId: f.id }); return M.wait({ code: f.code }); },
  /* Consent records, newest first, with what the current policy version is and whether the parent must agree again. */
  consents: () => { const { f } = fam(); const list = consentsOf(f.id), cur = list.find(c => c.status === 'active'); return M.wait({ currentVersion: cfg().policy.version, changes: cfg().policy.changes || [], needsRenewal: !cur || cur.version !== cfg().policy.version, list: list.map(consentView) }); },
  /* Agree again when the policy version changes. The parent was verified when they first consented; the email code
     confirms it is them on this device. The previous record is kept, marked superseded. */
  renewConsent: ({ agreed } = {}) => {
    const { s, f } = fam(); M.stepUp(s, 'consent'); needItems(agreed);
    const db = M.db(), prev = consentsOf(f.id).find(c => c.status === 'active');
    if (prev && prev.version === cfg().policy.version) return M.wait(consentView(prev));
    if (prev) prev.status = 'superseded';
    const c = { id: M.id('cons'), familyId: f.id, childIds: kidsOf(f.id).map(k => k.id), version: cfg().policy.version, at: Date.now(), by: s.userId, method: 'reconfirm', verification: { ref: ref('V'), at: Date.now(), basedOn: prev?.method || null }, agreed: [...agreed], status: 'active' };
    arr('consents').push(c); f.consent = { version: c.version, at: c.at, by: s.userId, method: c.method };
    M.save(); M.audit('consent.renew', { familyId: f.id, version: c.version });
    return M.wait(consentView(c));
  },
  /* Withdraw consent for one child: the child stops at once (no sign-in, leaves the squad) and their data is deleted
     after privacy.coolingOffDays, unless the parent undoes it. Withdrawing for the last child closes the family account. */
  withdrawConsent: ({ childId } = {}) => {
    const { s, f } = fam(); M.stepUp(s, 'consent');
    const c = M.db().children[childId]; if (!c || c.familyId !== f.id) throw E('not_found');
    const last = kidsOf(f.id).filter(k => k.id !== childId).length === 0;
    const r = schedule(f, s, last ? { scope: 'family', reason: 'consent_withdrawn' } : { scope: 'child', childId, reason: 'consent_withdrawn' });
    return M.wait(r);
  },
  /* Ask for deletion. scope 'child' (one child) or 'family' (everything). Runs after privacy.coolingOffDays; until then
     it can be undone. Safe to repeat: an open request for the same thing is returned. */
  scheduleDeletion: ({ scope = 'family', childId = null, reason = 'parent_request' } = {}) => {
    const { s, f } = fam(); M.stepUp(s, 'delete');
    if (!['family', 'child'].includes(scope)) throw E('invalid', 'Unknown scope', { field: 'scope' });
    if (scope === 'child') { const c = M.db().children[childId]; if (!c || c.familyId !== f.id) throw E('not_found'); }
    return M.wait(schedule(f, s, { scope, childId, reason: ['parent_request', 'consent_withdrawn'].includes(reason) ? reason : 'parent_request' }));
  },
  /* Undo a deletion during the cooling-off period. The child gets their seat back if it is still free, otherwise the
     waiting list. */
  cancelDeletion: requestId => {
    const { f } = fam(), db = M.db(), r = reqsOf(f.id).find(x => x.id === requestId); if (!r) throw E('not_found');
    if (r.status !== 'scheduled') throw E('invalid', 'Too late to undo', { field: 'status' });
    r.status = 'cancelled'; r.cancelledAt = Date.now();
    const kids = r.scope === 'child' ? [db.children[r.childId]].filter(Boolean) : allKidsOf(f.id);
    let waiting = 0;
    for (const c of kids) {
      delete c.suspended;
      if (c.prevSquadId) {
        const t = db.squads[c.prevSquadId], cap = Math.min(t?.max || 99, cfg().plans[t?.type]?.squadMax || 99);
        const taken = Object.values(db.children).filter(k => k.squadId === c.prevSquadId && !k.suspended).length;
        if (t && taken < cap) c.squadId = c.prevSquadId; else waiting++;
        delete c.prevSquadId;
      }
    }
    for (const c of consentsOf(f.id)) if (c.status === 'withdrawn' && c.withdrawnFor === (r.scope === 'child' ? r.childId : 'family')) { c.status = 'active'; delete c.withdrawnAt; delete c.withdrawnFor; }
    if (r.scope === 'family') delete f.deletion;
    M.save(); M.audit('data.cancelDeletion', { familyId: f.id, scope: r.scope });
    return M.wait({ ...requestView(r), waitingList: waiting });
  },
  dataRequests: () => { const { f } = fam(); return M.wait(reqsOf(f.id).map(requestView)); },
  /* Builds the family's export on the server. The real one emails a link that works privacy.exportLinkDays; the mock
     returns the file. Logged as a data request. */
  exportPackage: () => {
    const { s, f } = fam(); M.stepUp(s, 'export');
    const { data, manifest } = buildExport(f, s), t = Date.now();
    const r = { id: M.id('dr'), familyId: f.id, type: 'export', at: t, status: 'done', doneAt: t };
    arr('dataRequests').unshift(r); M.save(); M.audit('data.export', { familyId: f.id });
    return M.wait({ id: r.id, createdAt: t, expiresAt: t + cfg().privacy.exportLinkDays * day, fileName: `flicky-data-${new Date(t).toISOString().slice(0, 10)}.json`, manifest, data });
  },
});
const schedule = (f, s, { scope, childId, reason }) => {
  const db = M.db(), open = reqsOf(f.id).find(r => r.type === 'delete' && r.status === 'scheduled' && (r.scope === 'family' || (scope === 'child' && r.childId === childId)));
  if (open) return requestView(open);
  const t = Date.now(), r = { id: M.id('dr'), familyId: f.id, type: 'delete', scope, childId: scope === 'child' ? childId : null, reason, at: t, executeAt: t + cfg().privacy.coolingOffDays * day, status: 'scheduled', by: s.userId };
  arr('dataRequests').unshift(r);
  /* the addresses are kept on the request, so the "deleted" email can still reach the family afterwards */
  r.notify = (f.guardians || []).map(id => db.users[id]).filter(u => u?.email).map(u => ({ to: u.email, lang: u.language || 'en' }));
  if (scope === 'child') r.childName = db.children[childId]?.firstName || '';
  M.mail?.('deletion_scheduled', { familyId: f.id, executeAt: r.executeAt, childName: r.childName || null });
  const kids = scope === 'child' ? [db.children[childId]] : allKidsOf(f.id);
  for (const c of kids) { c.suspended = true; if (c.squadId) { c.prevSquadId = c.squadId; c.squadId = null; } }
  if (reason === 'consent_withdrawn') for (const c of consentsOf(f.id)) if (c.status === 'active') { if (scope === 'family') { c.status = 'withdrawn'; c.withdrawnAt = t; c.withdrawnFor = 'family'; } }
  if (reason === 'consent_withdrawn' && scope === 'child') { const c = consentsOf(f.id).find(x => x.status === 'active'); if (c) (c.withdrawals = c.withdrawals || []).push({ childId, at: t }); }
  if (scope === 'family') f.deletion = { requestId: r.id, executeAt: r.executeAt };
  M.save(); M.audit('data.scheduleDeletion', { familyId: f.id, scope, reason });
  return requestView(r);
};

M.extend('children', {
  /* What a child did in the free trial, for the "how the trial went" screen. Own family only. */
  trialRecap: childId => {
    const { s, c } = M.ownChild(childId); if (s.role !== 'parent') throw E('forbidden');
    const x = cfg().xp;
    return M.wait({ childId, world: c.world, promised: (c.promised || []).length >= 4, puzzleXp: c.xp ? Math.min(c.xp, x.puzzleFirstTry) : 0,
      practice: { reasons: 3, changedMind: 1 }, bestReason: M.db().practiceSamples?.[c.ageBand] || null });
  },
  /* Correct a child's first name or age. Ages outside config.ageBands are refused. A new age band means a new squad:
     the child leaves the old one and the parent picks a new time (movedOut). */
  correct: (childId, patch = {}) => {
    const { s, c } = M.ownChild(childId); if (s.role !== 'parent') throw E('forbidden');
    const next = {};
    if (patch.firstName != null) { const n = String(patch.firstName).trim(); if (!n || n.length > cfg().limits.childNameMax || /[^\p{L}\p{M}' -]/u.test(n)) throw E('invalid', 'Check the name', { field: 'firstName' }); next.firstName = n; }
    if (patch.age != null) { if (!M.ageOk(+patch.age)) throw E('invalid', 'Outside the ages Flicky is for', { field: 'age', reason: 'age_range' }); next.age = +patch.age; }
    /* An all-boys or all-girls squad (Phase 6): only where config.singleGender offers it. null = a mixed squad. */
    if (patch.squadGender !== undefined) {
      const v = patch.squadGender || null, g = M.db().users[s.userId];
      if (v && (!(cfg().singleGender?.options || []).includes(v) || !(M.singleGenderIn && M.singleGenderIn(g?.tz)))) throw E('invalid', 'Not offered here', { field: 'squadGender' });
      next.squadGender = v;
    }
    Object.assign(c, next); if (c.squadGender === null) delete c.squadGender;
    let movedOut = false;
    if (next.age != null) { const band = M.band(next.age); if (band !== c.ageBand) { c.ageBand = band; if (c.squadId) { c.squadId = null; movedOut = true; } } }
    if ('squadGender' in next && c.squadId && (M.db().squads[c.squadId]?.gender || 'mixed') !== (c.squadGender || 'mixed')) { c.squadId = null; movedOut = true; }
    M.save(); M.audit('children.correct', { childId, fields: Object.keys(next) });
    return M.wait({ child: M.childView(c), movedOut });
  },
  /* "What we store about your child": each kind of data, how much, and how long it is kept. Own family only. */
  dataSummary: childId => {
    const { s, c } = M.ownChild(childId); if (s.role !== 'parent') throw E('forbidden');
    const db = M.db(), R = cfg().retention, P = cfg().privacy, f = db.families[c.familyId];
    const sessions = Object.values(db.attendance || {}).filter(rows => rows?.[childId]).length;
    /* The same counts as the parent app (mock/parent.js M.childRecords), so the two never disagree. */
    const rec = M.childRecords ? M.childRecords(childId) : null;
    const consent = consentsOf(c.familyId).find(x => x.status === 'active' && (x.childIds || []).includes(childId)) || consentsOf(c.familyId).find(x => x.status === 'active') || null;
    const sec = (key, count, keep) => ({ key, count, keep });
    return M.wait({
      childId, firstName: c.firstName, consent: consent ? consentView(consent) : null, suspended: !!c.suspended,
      sections: [
        sec('profile', 1, { until: 'account' }),
        sec('scores', rec ? rec.scores : db.progress?.[childId] ? (db.progress[childId].logic || []).length : 0, { until: 'account' }),
        sec('reports', rec ? rec.reports : (db.reports || []).filter(r => r.childId === childId).length, { until: 'account' }),
        sec('attendance', rec ? rec.attendance : sessions, { until: 'account' }),
        sec('chat', null, { days: R.chatDays }),
        sec('safety', (db.safety || []).filter(x => x.childIds?.includes(childId)).length, { years: P.safetyYears }),
      ],
      afterEnd: { trialDays: R.trialDataDays, cancelledDays: R.cancelledDataDays, coolingOffDays: P.coolingOffDays },
    });
  },
});

/* ---------- gift subscriptions (Phase 7) ----------
   db.gifts = { [id]: { id, key, code, plan, months, children, amount, currency, fromName, message, recipientEmail, buyerEmail,
   buyerUserId, device, tz, sendAt, status: 'pending_payment'|'scheduled'|'sent'|'redeemed'|'refunded', at, paidAt, method,
   instalments, sentAt, expiresAt, redeemedBy, redeemedAt, left, refundedAt } }.
   Anyone can buy one (a grandparent needs no account). It is paid on the provider's page, emailed to the recipient on
   sendAt (a scheduled job), and redeemed with its code at sign-up or in the account. Gift months are used before anything
   is charged (see "credits" above). Refunds: config.gifts.refundDays, only while unredeemed. */
const G = () => cfg().gifts;
const giftCode = () => { const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = n => Array.from({ length: n }, () => abc[Math.floor(Math.random() * abc.length)]).join(''); let c; do { c = `GIFT-${r(4)}-${r(4)}`; } while (Object.values(M.db().gifts || {}).some(g => g.code === c)); return c; };
const normGift = c => String(c || '').trim().toUpperCase().replace(/\s+/g, '');
const giftByCode = code => Object.values(M.db().gifts || {}).find(g => g.code && g.code === normGift(code)) || null;
const mineGift = g => { const s = M.session(); return !!g && ((s?.role === 'parent' && g.buyerUserId === s.userId) || (!g.buyerUserId && g.device === M.device())); };
const giftRefundable = g => ['scheduled', 'sent'].includes(g.status) && Date.now() - g.paidAt <= G().refundDays * day;
const giftView = g => ({ id: g.id, code: g.paidAt && g.status !== 'refunded' ? g.code : null, plan: g.plan, months: g.months, children: g.children, amount: g.amount, currency: g.currency,
  fromName: g.fromName, message: g.message, recipientEmail: g.recipientEmail, sendAt: g.sendAt, status: g.status, at: g.at, paidAt: g.paidAt || null, method: g.method || null,
  instalments: g.instalments || null, expiresAt: g.expiresAt || null, redeemedAt: g.redeemedAt || null, refundable: !!g.paidAt && giftRefundable(g) });
/* The job that sends gift emails when their day comes (the real backend: a scheduled job and the email service). */
M.runGiftJobs = (now = Date.now()) => {
  let n = 0;
  for (const g of Object.values(M.db().gifts || {})) if (g.status === 'scheduled' && g.sendAt <= now) { g.status = 'sent'; g.sentAt = now; arr('outbox').push({ id: M.id('ob'), kind: 'gift_email', at: now, giftId: g.id }); n++; }
  if (n) M.save(); return n;
};
/* Redeem a gift for a family. Used by gifts.redeem and by sign-up (mock/onboarding.js). Safe to repeat for the same family.
   A family on a free trial (or whose trial ended) whose children the gift fully pays for starts the plan at once with no
   card; otherwise the months wait as credit for the next invoices. */
M.redeemGift = (fid, code) => {
  M.runGiftJobs();
  const db = M.db(), f = db.families[fid], g = giftByCode(code);
  if (!f || !g || !['scheduled', 'sent', 'redeemed'].includes(g.status)) throw E('not_found');
  if (g.status === 'redeemed') { if (g.redeemedBy === fid) return { giftId: g.id, plan: g.plan, months: g.months, started: false, again: true }; throw E('invalid', 'Already used', { field: 'code', reason: 'redeemed' }); }
  if (g.expiresAt && g.expiresAt <= Date.now()) throw E('invalid', 'This gift has expired', { field: 'code', reason: 'expired' });
  if (f.deletion) throw E('invalid', 'Deletion pending', { field: 'status' });
  tick(f);
  Object.assign(g, { status: 'redeemed', redeemedBy: fid, redeemedAt: Date.now(), left: g.months });
  let started = false;
  const n = kidsOf(fid).length;
  if (['trial', 'ended'].includes(f.status) && n && n <= (g.children || 1)) {
    const t = Date.now();
    Object.assign(f, { plan: g.plan, status: 'active', since: t, billingDay: Math.min(new Date(t).getDate(), 28) });
    ['endedAt', 'endedFor', 'pausedUntil', 'accessUntil', 'cancellation', 'planChange', 'dunning'].forEach(k => delete f[k]);
    newInvoice(f, { date: t, credit: true }); f.nextPay = addMonth(t); started = true;
  }
  M.save(); M.audit('gift.redeem', { familyId: fid, gift: g.id, started });
  return { giftId: g.id, plan: g.plan, months: g.months, started };
};
/* A gift paid on the provider's page (the prototype's page, or the server's payment webhook). */
function giftPaid(g, method, providerRef = null) {
  const t = Date.now(), tb = cfg().paymentMethods?.tabby;
  Object.assign(g, { status: 'scheduled', paidAt: t, method, code: giftCode(), expiresAt: t + G().validDays * day, ref: ref('G') });
  if (providerRef) g.providerRef = providerRef;
  if (method === 'tabby' && tb) g.instalments = { n: tb.instalments, each: round2(g.amount / tb.instalments) };
  M.save(); M.audit('gift.paid', { gift: g.id, method }); M.runGiftJobs();
}
M.extend('gifts', {
  /* Start buying a gift. Anyone may call it; a signed-in parent's email is used as the buyer's. Safe to retry with the
     same idempotencyKey. Returns the gift (waiting for payment) and the provider page to pay on. */
  buy: (d = {}) => {
    const s = M.session(), db = M.db(), C = G(), key = String(d.idempotencyKey || '');
    if (!/^[\w-]{8,64}$/.test(key)) throw E('invalid', 'Missing idempotency key', { field: 'idempotencyKey' });
    db.gifts = db.gifts || {};
    const had = Object.values(db.gifts).find(g => g.key === key && g.device === M.device());
    if (had) return M.wait({ gift: giftView(had), providerUrl: '#gift-pay' });
    planOk(d.plan);
    if (!C.months.includes(+d.months)) throw E('invalid', 'Not a gift length', { field: 'months' });
    const kids = +(d.children || 1); if (!Number.isInteger(kids) || kids < 1 || kids > C.maxChildren) throw E('invalid', 'Too many children', { field: 'children' });
    const to = String(d.recipientEmail || '').trim(); if (!EMAIL_RX.test(to)) throw E('invalid', 'Check the email', { field: 'recipientEmail' });
    const me = s?.role === 'parent' ? db.users[s.userId] : null, buyer = String(me?.email || d.buyerEmail || '').trim();
    if (!EMAIL_RX.test(buyer)) throw E('invalid', 'Check your email', { field: 'buyerEmail' });
    const from = String(d.fromName || '').trim(); if (!from || from.length > C.nameMax) throw E('invalid', 'Add your name', { field: 'fromName' });
    const msg = String(d.message || ''); if (msg.length > C.messageMax) throw E('invalid', 'Too long', { field: 'message' });
    const t = Date.now(), sendAt = d.sendAt ? +d.sendAt : t;
    if (!Number.isFinite(sendAt) || sendAt < t - 6e4 || sendAt > t + C.sendMaxDays * day) throw E('invalid', 'Pick a date in the next few months', { field: 'sendAt' });
    const cur = (me && db.families[me.familyId]?.currency) || cfg().currency;
    const g = { id: M.id('gift'), key, device: M.device(), plan: d.plan, months: +d.months, children: kids, amount: round2(priceOf(d.plan, cur) * d.months * kids), currency: cur,
      fromName: from, message: msg.trim(), recipientEmail: to, buyerEmail: buyer, buyerUserId: me?.id || null, tz: me?.tz || d.tz || null, sendAt: Math.max(sendAt, t), status: 'pending_payment', at: t };
    db.gifts[g.id] = g; M.save();
    return M.wait({ gift: giftView(g), providerUrl: '#gift-pay' }, 200);
  },
  /* Mock provider page only: what the open gift payment is for, and the methods offered. */
  mockProviderInfo: id => {
    const g = M.db().gifts?.[id]; if (!mineGift(g)) throw E('not_found');
    const tb = cfg().paymentMethods?.tabby;
    return M.wait({ ...giftView(g), methods: M.methodsFor({ tz: g.tz, currency: g.currency, months: g.months }), tabby: tb ? { instalments: tb.instalments, each: round2(g.amount / tb.instalments) } : null });
  },
  /* Mock provider page only: the provider's "Pay" button (the real provider calls Flicky's webhook; repeats change nothing). */
  confirmMockPayment: (id, { outcome = 'success', method = 'card' } = {}) => {
    const g = M.db().gifts?.[id]; if (!mineGift(g)) throw E('not_found');
    if (g.status !== 'pending_payment') return M.wait(giftView(g));
    if (!M.methodsFor({ tz: g.tz, currency: g.currency, months: g.months }).includes(method)) throw E('invalid', 'Not offered here', { field: 'method' });
    if (outcome === 'decline') throw E('invalid', 'The card was declined', { field: 'card', reason: 'declined' });
    giftPaid(g, method);
    return M.wait(giftView(g), 300);
  },
  /* Gifts this person bought: a signed-in parent's, or this device's for someone without an account. */
  mine: () => { M.runGiftJobs(); return M.wait(Object.values(M.db().gifts || {}).filter(g => mineGift(g) && g.status !== 'pending_payment').sort((a, b) => b.at - a.at).map(giftView)); },
  /* What a gift code gives, for the redeem screen. Anyone may call it (rate-limited on the server); never the buyer's email. */
  peek: code => {
    M.runGiftJobs(); const g = giftByCode(code);
    if (!g || !['scheduled', 'sent', 'redeemed'].includes(g.status)) throw E('not_found');
    const status = g.status === 'redeemed' ? 'redeemed' : g.expiresAt <= Date.now() ? 'expired' : 'ready';
    return M.wait({ code: g.code, plan: g.plan, months: g.months, children: g.children, fromName: g.fromName, message: g.message, status, expiresAt: g.expiresAt });
  },
  /* A signed-in parent redeems a code for their family. */
  redeem: code => { const { f } = fam(); const r = M.redeemGift(f.id, code); return M.wait({ ...r, summary: summary(tick(f)) }); },
  /* The buyer's money back for a gift nobody has used, within gifts.refundDays of paying. Tabby: later instalments stop. */
  refund: id => {
    const g = M.db().gifts?.[id]; if (!mineGift(g) || !g.paidAt) throw E('not_found');
    if (g.status === 'refunded') return M.wait(giftView(g));
    if (g.status === 'redeemed') throw E('invalid', 'Already used', { field: 'gift', reason: 'redeemed' });
    if (!giftRefundable(g)) throw E('invalid', 'Too long ago to refund', { field: 'gift', reason: 'window' });
    Object.assign(g, { status: 'refunded', refundedAt: Date.now() });
    if (M.payments?.deferred && g.providerRef) g.providerPending = true;   /* the server sends it to the provider */
    M.save(); M.audit('gift.refund', { gift: g.id });
    return M.wait(giftView(g));
  },
});

/* A checkout paid (or a method saved) on the provider's page. Used by the prototype's page and by the real server's
   payment webhook. ref: the provider's references { payment, customer, paymentMethod }, kept on the family and invoice. */
function completeCheckout(f, cs, method, ref = null) {
  cs.status = 'complete'; cs.doneAt = Date.now();
  if (ref?.customer || ref?.paymentMethod) f.pay = { ...(f.pay || {}), ...(ref.customer ? { customer: ref.customer } : {}), ...(ref.paymentMethod ? { paymentMethod: ref.paymentMethod } : {}) };
  if (cs.mode === 'setup') {
    /* Gift family: the method is saved for later; the plan renews after the gift months. */
    Object.assign(f, { hasMethod: true, mockDecline: false, method: { type: method } });
    if (cs.plan !== f.plan) f.planChange = { to: cs.plan, at: f.nextPay };
    M.save(); M.audit('billing.methodSaved', { familyId: f.id });
    return { paid: false, saved: true };
  }
  const t = Date.now();
  Object.assign(f, { plan: cs.plan, status: 'active', hasMethod: true, mockDecline: false, method: { type: method }, since: f.status === 'trial' || f.status === 'ended' ? t : f.since || t, billingDay: Math.min(new Date(t).getDate(), 28), nextPay: addMonth(t) });
  ['pausedUntil', 'accessUntil', 'endedAt', 'endedFor', 'cancellation', 'planChange', 'dunning', 'pendingManage'].forEach(k => delete f[k]);
  const x = newInvoice(f, { date: t, credit: true });
  if (ref?.payment) x.providerRef = ref.payment;
  afterPaid(f, x);
  M.save(); M.audit('billing.payment', { familyId: f.id, plan: f.plan, method });
  return { paid: true };
}

/* ---------- the payment provider, for the real server (Phase B4: server/payments.js runs Stripe) ----------
   In the prototype the provider is the made-up page above, and everything settles at once. On the server with Stripe,
   M.payments.deferred is true: renewals and retries become 'charging' (the server charges the saved card, then reports
   back here), and approved refunds are marked for the server to send. Everything else (plans, credits, dunning,
   refunds rules) stays in this file. No function here is in Flicky.api: only the server calls them. */
M.payments = Object.assign(M.payments || {}, {
  deferred: false,
  /* what a checkout is for: the amount after credits, in the family's currency */
  checkoutInfo: csId => {
    const cs = (M.db().checkouts || []).find(c => c.id === csId); if (!cs) return null;
    const f = M.db().families[cs.familyId]; if (!f) return null;
    const amount = cs.mode === 'setup' ? 0 : creditPlan(f, cs.amount).amount;
    const g = M.db().users[f.guardians?.[0]] || {};
    return { id: cs.id, mode: cs.mode, status: cs.status, familyId: f.id, plan: cs.plan, amount, currency: cs.currency, customer: f.pay?.customer || null, email: g.email || null, expiresAt: cs.expiresAt, providerSession: cs.providerSession || null };
  },
  /* the family's customer at the provider (made on their first checkout) */
  setCustomer: (familyId, customer) => { const f = M.db().families[familyId]; if (f) { f.pay = { ...(f.pay || {}), customer }; M.save(); } },
  /* billing.manageMethod: the family and its customer, for the provider's "save a card" page */
  methodInfo: familyId => { const f = M.db().families[familyId]; if (!f) return null; const g = M.db().users[f.guardians?.[0]] || {}; return { familyId: f.id, customer: f.pay?.customer || null, email: g.email || null, currency: curOf(f), pending: !!f.pendingManage }; },
  /* the provider's page for this checkout (kept so a retry returns the same page) */
  setCheckoutSession: (csId, session) => { const cs = (M.db().checkouts || []).find(c => c.id === csId); if (cs) { cs.providerSession = session; M.save(); } },
  /* the provider says a checkout was paid (or its method saved). Repeats change nothing. */
  checkoutDone: (csId, { method = 'card', ref = null } = {}) => {
    const cs = (M.db().checkouts || []).find(c => c.id === csId); if (!cs) return { ok: false, why: 'unknown' };
    const f = M.db().families[cs.familyId]; if (!f) return { ok: false, why: 'unknown' };
    if (cs.status === 'complete') return { ok: true, repeat: true };
    if (f.deletion) return { ok: false, why: 'deletion' };
    return { ok: true, ...completeCheckout(f, cs, method, ref) };
  },
  /* the parent saved a new card on the provider's page (billing.manageMethod) */
  methodUpdated: (familyId, { method = 'card', ref = null } = {}) => {
    const f = M.db().families[familyId]; if (!f) return { ok: false };
    delete f.pendingManage; f.mockDecline = false; f.method = { type: method };
    if (ref) f.pay = { ...(f.pay || {}), ...ref };
    M.save(); M.audit('billing.methodUpdated', { familyId: f.id }); return { ok: true };
  },
  /* what the server must do now: invoices to charge, failed payments to retry, refunds to send */
  work: () => {
    const db = M.db(), out = { charge: [], retry: [], refund: [] };
    for (const x of db.invoices || []) if (x.status === 'charging') { const f = db.families[x.familyId]; out.charge.push({ invoiceId: x.id, familyId: x.familyId, amount: x.amount, currency: x.currency, customer: f?.pay?.customer || null, paymentMethod: f?.pay?.paymentMethod || null }); }
    for (const f of Object.values(db.families)) if (f.status === 'past_due' && f.dunning?.charging) {
      const x = (db.invoices || []).find(i => i.id === f.dunning.invoiceId);
      out.retry.push({ familyId: f.id, attempt: f.dunning.attempt || 0, at: f.dunning.lastTry || f.dunning.due, invoiceId: x?.id || null, amount: x?.amount ?? amountFor(f), currency: curOf(f), customer: f.pay?.customer || null, paymentMethod: f.pay?.paymentMethod || null, manual: !!f.dunning.manual });
    }
    for (const g of Object.values(db.gifts || {})) if (g.providerPending) out.refund.push({ giftId: g.id, amount: g.amount, currency: g.currency, payment: g.providerRef || null });
    for (const r of db.refunds || []) if (r.status === 'approved' && r.providerPending) { const x = (db.invoices || []).find(i => i.id === r.invoiceId); out.refund.push({ refundId: r.id, amount: r.amount, currency: r.currency, payment: x?.providerRef || null }); }
    return out;
  },
  /* a renewal charge came back */
  chargeResult: (invoiceId, { ok, ref = null } = {}) => {
    const db = M.db(), x = (db.invoices || []).find(i => i.id === invoiceId); if (!x || x.status !== 'charging') return;
    const f = db.families[x.familyId]; if (!f) return;
    if (ok) { x.status = 'paid'; x.paidAt = Date.now(); if (ref) x.providerRef = ref; afterPaid(f, x); }
    else {
      x.status = 'failed';
      f.status = 'past_due'; f.dunning = { invoiceId: x.id, due: x.date, attempt: 0, nextTry: x.date + cfg().billing.retryDays[0] * day }; f.nextPay = x.date;
      M.mail?.('payment_failed', { familyId: f.id, invoiceId: x.id });
      M.audit('billing.failed', { familyId: f.id, invoice: x.ref });
    }
    M.save();
  },
  /* a retry of a failed payment came back */
  retryResult: (familyId, { ok, ref = null } = {}) => {
    const f = M.db().families[familyId]; if (!f || f.status !== 'past_due' || !f.dunning) return;
    const d = f.dunning, R = cfg().billing.retryDays, manual = d.manual;
    delete d.charging; delete d.manual;
    if (ok) { const x = (M.db().invoices || []).find(i => i.id === d.invoiceId); if (x && ref) x.providerRef = ref; settle(f); M.audit('billing.retry', { familyId: f.id }); }
    else if (manual) d.lastTry = Date.now();      /* the parent's own retry: the schedule stays as it was */
    else {
      d.attempt++;
      if (d.attempt >= R.length) { f.status = 'ended'; f.endedAt = Date.now(); f.endedFor = 'unpaid'; delete f.dunning; M.audit('billing.endedUnpaid', { familyId: f.id }); }
      else d.nextTry = d.due + R[d.attempt] * day;
    }
    M.save();
  },
  /* a refund was sent to the provider (or there was no provider payment to refund: a made-up or free invoice) */
  refundSent: (refundId, providerRefund) => { const r = (M.db().refunds || []).find(x => x.id === refundId); if (r) { delete r.providerPending; r.providerRefund = providerRefund || null; M.save(); } },
  /* gifts: what one is for, paid, and refunds to send (gift refunds are listed by work() too) */
  giftInfo: id => { const g = M.db().gifts?.[id]; return g ? { id: g.id, status: g.status, amount: g.amount, currency: g.currency, plan: g.plan, months: g.months, children: g.children, email: g.buyerEmail || null, providerSession: g.providerSession || null } : null; },
  setGiftSession: (id, session) => { const g = M.db().gifts?.[id]; if (g) { g.providerSession = session; M.save(); } },
  giftDone: (id, { method = 'card', ref = null } = {}) => { const g = M.db().gifts?.[id]; if (!g) return { ok: false }; if (g.status !== 'pending_payment') return { ok: true, repeat: true }; giftPaid(g, method, ref); return { ok: true }; },
  giftRefundSent: (id, providerRefund) => { const g = M.db().gifts?.[id]; if (g) { delete g.providerPending; g.providerRefund = providerRefund || null; M.save(); } },
  /* every family's time-based billing moves on (renewals become 'charging' when deferred) */
  tickAll: () => { for (const f of Object.values(M.db().families)) tick(f); },
});

/* ---------- family preferences (Phase 6) ---------- */
M.extend('family', {
  /* The values pack the family prefers and whether sessions must avoid prayer times. Used when matching from now on;
     children keep their squads. */
  /* The family's choices (Phase 6): values pack, prayer times, and each child's squad-type request (own family only),
     plus what this time zone offers. */
  prefs: () => {
    const { s, f } = fam(), tz = M.db().users[s.userId]?.tz;
    return M.wait({ valuesPack: f.prefs?.valuesPack || (M.defaultPack ? M.defaultPack() : null), avoidPrayer: !!f.prefs?.avoidPrayer,
      squadGender: Object.fromEntries(kidsOf(f.id).filter(c => c.squadGender).map(c => [c.id, c.squadGender])),
      singleGender: !!(M.singleGenderIn && M.singleGenderIn(tz)), prayerTimes: !!cfg().prayerTimes?.zones?.[tz] });
  },
  updatePrefs: (patch = {}) => {
    const { f } = fam(), next = { ...(f.prefs || {}) };
    if ('valuesPack' in patch) { const ok = (M.packs ? M.packs() : cfg().valuesPacks || []).some(p => p.id === patch.valuesPack); if (!ok) throw E('invalid', 'Unknown values pack', { field: 'valuesPack' }); next.valuesPack = patch.valuesPack; }
    if ('avoidPrayer' in patch) next.avoidPrayer = !!patch.avoidPrayer;
    f.prefs = next; M.save(); M.audit('family.prefs', { familyId: f.id, keys: Object.keys(patch) });
    return M.wait(next);
  },
});

/* Prototype only, not part of the API: show the signed-in family's account in another state. */
M.accountState = status => {
  const s = M.need('parent'), f = M.db().families[s.familyId], t = Date.now();
  if (!['trial', 'ended', 'active', 'paused', 'cancelled', 'past_due'].includes(status)) throw E('invalid');
  ['pausedUntil', 'accessUntil', 'endedAt', 'endedFor', 'pendingManage', 'planChange', 'dunning'].forEach(k => delete f[k]);
  (M.db().checkouts || []).forEach(c => { if (c.familyId === f.id && c.status === 'open') c.status = 'replaced'; });
  f.status = status; f.mockDecline = false;
  /* The trial covers the first live session: trialEnds stays null until it is known, then session end + trial.hoursAfterFirstSession. */
  if (status === 'trial') { f.trialEnds = null; f.hasMethod = false; }
  if (status === 'ended') { f.trialEnds = t - day; f.endedAt = t - day; f.hasMethod = false; }
  if (status !== 'trial' && status !== 'ended') { f.hasMethod = true; f.billingDay = f.billingDay || cfg().billingDay; f.nextPay = nextBilling(f.billingDay); }
  if (status === 'paused') { f.pausedUntil = t + cfg().pauseOptions[1] * day; f.nextPay = f.pausedUntil; }
  if (status === 'cancelled') f.accessUntil = f.nextPay;
  if (status === 'past_due') { f.mockDecline = true; f.status = 'active'; f.nextPay = t - 36e5; tick(f); }
  if (f.hasMethod && !invoicesOf(f.id).length) newInvoice(f, { date: new Date(f.nextPay || t).setMonth(new Date(f.nextPay || t).getMonth() - 1) });
  M.save();
};
/* The server's billing job (Phase B5): renewals and ends move on for every family (not only when a parent opens the
   app), and a family on a trial is told config.billing.trialWarnDays before it ends. */
M.runBillingJobs = (now = Date.now()) => {
  const db = M.db(), warn = (cfg().billing.trialWarnDays ?? 2) * day; let n = 0;
  for (const f of Object.values(db.families)) {
    tick(f);
    if (f.status === 'trial' && f.trialEnds && !f.trialWarned && f.trialEnds - now <= warn && f.trialEnds > now) { f.trialWarned = true; M.mail?.('trial_ending', { familyId: f.id }); n++; }
  }
  if (n) M.save();
  return n;
};
/* Prototype only: pretend the cooling-off period is over and run the deletion now. */
M.runDeletionNow = requestId => { const r = (M.db().dataRequests || []).find(x => x.id === requestId); if (!r || r.status !== 'scheduled') return 0; r.executeAt = Date.now() - 1; return M.runDataJobs(); };
})();
