/* Phase 4: billing, refunds, consent records, data rights and the "confirm it's you" code (mock/account.js). */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F, M;
/* The Phase 4 tests check plain billing: the demo family's referral free month (parent app sample data) is taken out. */
beforeEach(() => { F = load(['mock/account.js', 'mock/parent.js'], { url: 'http://localhost/account/' }).Flicky; M = F.mock; M.reset(); M.db().referralCredits = {}; M.save(); });
const code = p => p.then(() => 'ok', e => e.code);
const err = p => p.then(() => null, e => e);
const DAY = 864e5;
/* The parent re-enters the emailed code, as on a shared device. */
const confirm = async (purpose = 'billing') => { const r = await F.api.auth.sendCode({ purpose }); await F.api.auth.confirmCode(r.mockCode); };
const asParent = async () => { await F.api.auth.mockAs('parent'); await confirm(); };

describe('confirm it’s you (shared devices)', () => {
  it('billing, the family code, export and deletion refuse without the emailed code', async () => {
    await F.api.auth.mockAs('parent');
    for (const p of [F.api.billing.pause(M.CONFIG.pauseOptions[0]), F.api.billing.cancel({}), F.api.billing.choosePlan('playground'), F.api.family.revealCode(), F.api.family.rotateCode(), F.api.family.exportPackage(), F.api.family.scheduleDeletion({ scope: 'family' })])
      expect(await code(p)).toBe('reauth');
    expect((await F.api.auth.stepUpStatus()).ok).toBe(false);
    await confirm('code');
    expect((await F.api.auth.stepUpStatus({ purpose: 'code' })).ok).toBe(true);
    expect((await F.api.family.revealCode()).code).toBe('246810');
    /* a confirmation is for one purpose only: the code confirmation unlocks nothing else */
    expect((await F.api.auth.stepUpStatus({ purpose: 'billing' })).ok).toBe(false);
    for (const p of [F.api.billing.pause(M.CONFIG.pauseOptions[0]), F.api.family.exportPackage(), F.api.family.scheduleDeletion({ scope: 'family' })]) expect(await code(p)).toBe('reauth');
    await confirm('billing');
    expect(await code(F.api.family.exportPackage())).toBe('reauth');
  });
  it('the code expires, and wrong codes lock it', async () => {
    await F.api.auth.mockAs('parent');
    const r = await F.api.auth.sendCode({ purpose: 'billing' });
    expect(r.to).toMatch(/^w\*\*\*@/);
    const wrong = r.mockCode === '000000' ? '111111' : '000000';
    for (let i = 1; i < M.CONFIG.limits.codeTries; i++) expect((await err(F.api.auth.confirmCode(wrong))).triesLeft).toBe(M.CONFIG.limits.codeTries - i);
    expect(await code(F.api.auth.confirmCode(wrong))).toBe('locked');
    expect(await code(F.api.auth.sendCode({ purpose: 'billing' }))).toBe('locked');
    M.db().codeLocks = {}; M.save();
    const r2 = await F.api.auth.sendCode({ purpose: 'billing' });
    M.db().codes.u_wei.exp = Date.now() - 1; M.save();
    expect((await err(F.api.auth.confirmCode(r2.mockCode))).reason).toBe('expired');
  });
  it('a confirmation lasts security.stepUpMinutes', async () => {
    await asParent();
    const key = Object.keys(M.db().stepUps)[0];
    expect(M.db().stepUps[key]).toBeLessThanOrEqual(Date.now() + M.CONFIG.security.stepUpMinutes * 6e4);
    M.db().stepUps[key] = Date.now() - 1; M.save();
    expect(await code(F.api.billing.pause(M.CONFIG.pauseOptions[0]))).toBe('reauth');
  });
  it('only parents can ask for a code', async () => {
    expect(await code(F.api.auth.sendCode({}))).toBe('signed_out');
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.auth.sendCode({}))).toBe('forbidden');
  });
});

describe('billing (mock of the Phase 4 backend)', () => {
  it('needs a signed-in parent', async () => {
    expect(await code(F.api.billing.summary())).toBe('signed_out');
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.billing.summary())).toBe('forbidden');
  });
  it('the demo family is active, priced from config, with invoices from one source', async () => {
    await F.api.auth.mockAs('parent');
    const s = await F.api.billing.summary(), cfg = M.CONFIG;
    expect(s.status).toBe('active');
    expect(s.autoRenew).toBe(true);
    /* billed per child by squad type (review P4): Maya is in a facilitated squad, Leo in an Playground squad */
    expect(s.amount).toBe(cfg.plans.squadlive.price.USD + cfg.plans.playground.price.USD);
    expect(s.lines.map(l => [l.childId, l.plan, l.amount])).toEqual([['c_maya', 'squadlive', cfg.plans.squadlive.price.USD], ['c_leo', 'playground', cfg.plans.playground.price.USD]]);
    expect(new Date(s.nextPay).getDate()).toBe(cfg.billingDay);
    const inv = await F.api.billing.invoices();
    expect(inv.length).toBeGreaterThan(0);
    expect(inv.every(x => x.ref.startsWith('FL-') && x.amount === s.amount)).toBe(true);
    expect(await F.api.billing.invoiceText(inv[0].id)).toContain(inv[0].ref);
  });
  it('a trial has no card, never renews, keeps its stored end date and ends by itself', async () => {
    await asParent();
    M.accountState('trial');
    const a = await F.api.billing.summary();
    expect(a).toMatchObject({ status: 'trial', hasMethod: false, autoRenew: false, nextPay: null });
    await new Promise(r => setTimeout(r, 20));
    expect((await F.api.billing.summary()).trialEnds).toBe(a.trialEnds);
    const before = (await F.api.billing.invoices()).length;
    M.db().families.fam_chen.trialEnds = Date.now() - 1; M.save();
    const b = await F.api.billing.summary();
    expect(b.status).toBe('ended');
    expect((await F.api.billing.invoices()).length).toBe(before);   // nothing charged
    expect(b.keepUntil).toBe(b.endedAt + M.CONFIG.retention.trialDataDays * DAY);
  });
  it('checkout is idempotent, priced per currency from config, and the provider page starts the plan once', async () => {
    await asParent();
    M.accountState('trial');
    const before = (await F.api.billing.invoices()).length;
    const a = await F.api.billing.checkout('playground', { idempotencyKey: 'key-0001-abc' });
    const b = await F.api.billing.checkout('playground', { idempotencyKey: 'key-0001-abc' });
    const c = await F.api.billing.checkout('playground');
    expect(a.providerUrl).toContain('#provider');
    expect(b.id).toBe(a.id); expect(c.id).toBe(a.id);
    /* Maya stays in her facilitated squad, so she is billed its price; Leo's squad is Playground */
    expect((await F.api.billing.mockProviderInfo())).toMatchObject({ mode: 'pay', plan: 'playground', amount: M.CONFIG.plans.playground.price.USD + M.CONFIG.plans.squadlive.price.USD, currency: 'USD' });
    const d = await F.api.billing.confirmMockPayment({ outcome: 'decline' });
    expect(d).toMatchObject({ paid: false, declined: true, status: 'trial' });
    const s = await F.api.billing.confirmMockPayment();
    expect(s).toMatchObject({ status: 'active', plan: 'playground', hasMethod: true });
    await F.api.billing.confirmMockPayment();                         // the webhook arrives twice
    expect((await F.api.billing.invoices()).length).toBe(before + 1);
    expect(await code(F.api.billing.checkout('squadlive'))).toBe('invalid');  // already paying
  });
  it('a currency with no price in config is refused, never guessed', async () => {
    await asParent();
    M.accountState('trial');
    M.db().families.fam_chen.currency = 'AED'; M.save();
    expect((await err(F.api.billing.checkout('playground'))).field).toBe('currency');
    M.CONFIG.plans.playground.price.AED = 33;
    expect((await err(F.api.billing.checkout('playground'))).field).toBe('currency');   // Maya's facilitated squad has no AED price yet
    M.CONFIG.plans.squadlive.price.AED = 73;
    const r = await F.api.billing.checkout('playground');
    expect((await F.api.billing.mockProviderInfo())).toMatchObject({ id: r.id, currency: 'AED', amount: 106 });
    delete M.CONFIG.plans.playground.price.AED; delete M.CONFIG.plans.squadlive.price.AED;
  });
  it('switching plan on a running plan waits for the next payment; choosing the same plan undoes it', async () => {
    await asParent();
    const s0 = await F.api.billing.summary();
    const s = await F.api.billing.choosePlan('playground');
    expect(s.plan).toBe('squadlive');
    const both = M.CONFIG.plans.playground.price.USD + M.CONFIG.plans.squadlive.price.USD;   // children in a squad pay their squad's price
    expect(s.pendingPlan).toMatchObject({ plan: 'playground', from: s0.nextPay, amount: both });
    expect((await F.api.billing.choosePlan('squadlive')).pendingPlan).toBe(null);
    await F.api.billing.choosePlan('playground');
    M.db().families.fam_chen.nextPay = Date.now() - 1000; M.save();
    const r = await F.api.billing.summary();
    expect(r.plan).toBe('playground');
    expect((await F.api.billing.invoices())[0]).toMatchObject({ plan: 'playground', amount: both, status: 'paid' });
  });
  it('a failed renewal is retried on config.billing.retryDays, then the plan ends; paying fixes it', async () => {
    await asParent();
    M.accountState('past_due');
    const s = await F.api.billing.summary(), R = M.CONFIG.billing.retryDays;
    expect(s.status).toBe('past_due');
    expect(s.pastDue.nextTry).toBe(s.pastDue.due + R[0] * DAY);
    expect(s.pastDue.endsAt).toBe(s.pastDue.due + R.at(-1) * DAY);
    expect((await F.api.billing.invoices())[0].status).toBe('failed');
    expect((await err(F.api.billing.retryPayment())).reason).toBe('declined');
    await F.api.billing.manageMethod();
    expect((await F.api.billing.mockProviderInfo()).mode).toBe('manage');
    await F.api.billing.confirmMockPayment();                         // a working card
    const ok = await F.api.billing.retryPayment();
    expect(ok).toMatchObject({ paid: true, status: 'active', pastDue: null });
    expect((await F.api.billing.invoices())[0].status).toBe('paid');
    // and when it never works
    M.accountState('past_due');
    const f = M.db().families.fam_chen; f.dunning.nextTry = Date.now() - 1; f.dunning.due = Date.now() - 10 * DAY; M.save();
    for (let i = 0; i < R.length; i++) { M.db().families.fam_chen.dunning && (M.db().families.fam_chen.dunning.nextTry = Date.now() - 1); M.save(); await F.api.billing.summary(); }
    const end = await F.api.billing.summary();
    expect(end).toMatchObject({ status: 'ended', endedFor: 'unpaid', autoRenew: false });
  });
  it('pause only accepts configured lengths; resume and cancel follow the rules', async () => {
    await asParent();
    expect(await code(F.api.billing.pause(5))).toBe('invalid');
    const p = await F.api.billing.pause(M.CONFIG.pauseOptions[0]);
    expect(p.status).toBe('paused');
    expect(p.pausedUntil).toBeGreaterThan(Date.now() + (M.CONFIG.pauseOptions[0] - 1) * DAY);
    expect((await F.api.billing.resume()).status).toBe('active');
    const c = await F.api.billing.cancel({ reason: 'Too expensive', text: '' });
    expect(c.status).toBe('cancelled');
    expect(c.autoRenew).toBe(false);
    expect(c.keepUntil).toBe(c.accessUntil + M.CONFIG.retention.cancelledDataDays * DAY);
    expect(await code(F.api.billing.cancel({ text: 'x'.repeat(M.CONFIG.limits.cancelReasonMax + 1) }))).toBe('invalid');
    expect((await F.api.billing.resume()).status).toBe('active');
    expect(await code(F.api.billing.endTrial())).toBe('invalid');
  });
  it('trial recap is for the own family only', async () => {
    await F.api.auth.mockAs('parent');
    expect((await F.api.children.trialRecap('c_maya')).childId).toBe('c_maya');
    expect(await code(F.api.children.trialRecap('c_m1'))).toBe('forbidden');
  });
});

describe('refunds (config.refunds)', () => {
  it('the first payment is refunded at once and, as it covers today, ends the plan today', async () => {
    await asParent();
    M.accountState('trial');
    await F.api.billing.checkout('squadlive'); await F.api.billing.confirmMockPayment();
    const [inv] = await F.api.billing.invoices();
    expect(inv.refundable).toBe(true);
    const r = await F.api.billing.requestRefund({ invoiceId: inv.id, reason: 'not_for_us' });
    expect(r.refund).toMatchObject({ status: 'approved', amount: inv.amount, endsAccess: true });
    expect(r.status).toBe('ended');
    const again = await F.api.billing.requestRefund({ invoiceId: inv.id });
    expect(again.refund.id).toBe(r.refund.id);                       // one request per invoice
    expect((await F.api.billing.invoices())[0].status).toBe('refunded');
    expect(await F.api.billing.invoiceText(inv.id)).toMatch(/Refunded on/);
  });
  it('outside the window is refused; past the yearly allowance a person decides', async () => {
    await asParent();
    const list = await F.api.billing.invoices();
    const old = list.find(x => Date.now() - x.date > M.CONFIG.refunds.windowDays * DAY);
    if (old) expect((await err(F.api.billing.requestRefund({ invoiceId: old.id }))).reason).toBe('window');
    const recent = list[0]; M.db().invoices.find(x => x.id === recent.id).date = Date.now() - DAY; M.save();
    M.db().refunds = [{ id: 'rf_old', familyId: 'fam_chen', invoiceId: 'inv_x', amount: 1, currency: 'USD', at: Date.now() - 30 * DAY, status: 'approved', auto: true }]; M.save();
    const r = await F.api.billing.requestRefund({ invoiceId: recent.id, text: 'We moved house' });
    expect(r.refund.status).toBe('review');
    expect((await F.api.billing.invoices()).find(x => x.id === recent.id).status).toBe('refund_pending');
    expect(await code(F.api.admin.refundRequests())).toBe('forbidden');
    await F.api.auth.mockAs('finance');
    const q = await F.api.admin.refundRequests({ status: 'review' });
    expect(q.map(x => x.id)).toContain(r.refund.id);
    expect((await F.api.admin.decideRefund(r.refund.id, { approve: false, note: 'Used all month' })).status).toBe('refused');
    await F.api.auth.mockAs('parent');
    expect((await F.api.billing.invoices()).find(x => x.id === recent.id).status).toBe('paid');
  });
  it('another family’s invoice cannot be refunded', async () => {
    await asParent();
    M.db().invoices.push({ id: 'inv_other', familyId: 'fam_m1', ref: 'FL-I-9999', date: Date.now(), amount: 9, currency: 'USD', status: 'paid', plan: 'playground', children: 1 }); M.save();
    expect(await code(F.api.billing.requestRefund({ invoiceId: 'inv_other' }))).toBe('not_found');
  });
});

describe('consent records', () => {
  it('stores version, date, what was agreed and the method; a new policy version asks again', async () => {
    await F.api.auth.mockAs('parent');
    const c = await F.api.family.consents();
    expect(c.currentVersion).toBe(M.CONFIG.policy.version);
    expect(c.needsRenewal).toBe(true);
    expect(c.list[0]).toMatchObject({ version: '2.0', method: 'card_check', status: 'active' });
    expect(c.list[0].agreed).toEqual(M.CONFIG.consent.items);
    expect(await code(F.api.family.renewConsent({ agreed: M.CONFIG.consent.items }))).toBe('reauth');
    await confirm('consent');
    expect((await err(F.api.family.renewConsent({ agreed: ['policy'] }))).field).toBe('agreed');
    const r = await F.api.family.renewConsent({ agreed: M.CONFIG.consent.items });
    expect(r).toMatchObject({ version: M.CONFIG.policy.version, method: 'reconfirm', status: 'active' });
    const after = await F.api.family.consents();
    expect(after.needsRenewal).toBe(false);
    expect(after.list.map(x => x.status)).toEqual(['active', 'superseded']);
    expect((await F.api.family.get()).consent.version).toBe(M.CONFIG.policy.version);
  });
});

describe('data rights', () => {
  it('the export holds the family’s own data, never another child’s words or the family code', async () => {
    await F.api.auth.mockAs('parent'); await confirm('export');
    const x = await F.api.family.exportPackage();
    expect(x.fileName).toMatch(/^flicky-data-\d{4}-\d{2}-\d{2}\.json$/);
    expect(x.expiresAt - x.createdAt).toBe(M.CONFIG.privacy.exportLinkDays * DAY);
    expect(x.data.children.map(c => c.firstName).sort()).toEqual(['Leo', 'Maya']);
    const text = JSON.stringify(x.data);
    expect(text).not.toContain('246810');
    expect(text).not.toContain('dumb answer');                        // the other child's words in the Vega incident
    expect(text).not.toMatch(/Ravi|Kavya|Elena/);
    expect(x.manifest.find(m => m.key === 'invoices').count).toBeGreaterThan(0);
    expect((await F.api.family.dataRequests())[0]).toMatchObject({ type: 'export', status: 'done' });
  });
  it('deleting a child: stops at once, can be undone in the cooling-off period, then runs', async () => {
    await F.api.auth.mockAs('parent'); await confirm('delete');
    const r = await F.api.family.scheduleDeletion({ scope: 'child', childId: 'c_leo' });
    expect(r.executeAt - r.at).toBe(M.CONFIG.privacy.coolingOffDays * DAY);
    expect(M.db().children.c_leo).toMatchObject({ suspended: true, squadId: null });
    expect((await F.api.billing.summary()).children).toBe(1);        // billed for one child from now on
    expect((await F.api.family.scheduleDeletion({ scope: 'child', childId: 'c_leo' })).id).toBe(r.id);
    const u = await F.api.family.cancelDeletion(r.id);
    expect(u.status).toBe('cancelled');
    expect(M.db().children.c_leo).toMatchObject({ squadId: 'vega' });
    expect(M.db().children.c_leo.suspended).toBeUndefined();
    const r2 = await F.api.family.scheduleDeletion({ scope: 'child', childId: 'c_leo' });
    M.runDeletionNow(r2.id);
    expect(M.db().children.c_leo).toBeUndefined();
    expect(M.db().reports.some(x => x.childId === 'c_leo')).toBe(false);
    expect(M.db().safety.find(x => x.id === 'saf_leo_1')?.quotes.some(q => q.childId === 'c_leo') ?? false).toBe(false);
    expect(await code(F.api.family.cancelDeletion(r2.id))).toBe('invalid');
  });
  it('deleting the family freezes billing, then removes people but keeps invoices without names', async () => {
    await F.api.auth.mockAs('parent'); await confirm('delete');
    const r = await F.api.family.scheduleDeletion({ scope: 'family' });
    const s = await F.api.billing.summary();
    expect(s.deletion.executeAt).toBe(r.executeAt);
    M.db().families.fam_chen.nextPay = Date.now() - 1000; M.save();
    const n = (await F.api.billing.invoices()).length;
    await F.api.billing.summary();
    expect((await F.api.billing.invoices()).length).toBe(n);           // no charge while frozen
    M.runDeletionNow(r.id);
    expect(M.db().families.fam_chen).toBeUndefined();
    expect(M.db().users.u_wei).toBeUndefined();
    expect(M.db().invoices.filter(x => x.familyId === 'deleted').length).toBe(n);
  });
  it('withdrawing consent for a child schedules that child’s deletion; for the last child, the family’s', async () => {
    await F.api.auth.mockAs('parent'); await confirm('consent');
    const r = await F.api.family.withdrawConsent({ childId: 'c_maya' });
    expect(r).toMatchObject({ scope: 'child', childId: 'c_maya', reason: 'consent_withdrawn', status: 'scheduled' });
    const r2 = await F.api.family.withdrawConsent({ childId: 'c_leo' });
    expect(r2).toMatchObject({ scope: 'family', reason: 'consent_withdrawn' });
    expect((await F.api.family.consents()).list[0].status).toBe('withdrawn');
  });
  it('correcting a child: ages outside 8–16 are refused; a new age band leaves the squad', async () => {
    await F.api.auth.mockAs('parent');
    for (const age of [7, 17, 9.5]) expect((await err(F.api.children.correct('c_maya', { age }))).reason).toBe('age_range');
    expect((await err(F.api.children.correct('c_maya', { firstName: '<b>' }))).field).toBe('firstName');
    const same = await F.api.children.correct('c_maya', { firstName: 'Maia', age: 9 });
    expect(same).toMatchObject({ movedOut: false, child: { firstName: 'Maia', squadId: 'orion' } });
    const moved = await F.api.children.correct('c_maya', { age: 11 });
    expect(moved).toMatchObject({ movedOut: true, child: { ageBand: '11-13', squadId: null } });
    expect(await code(F.api.children.correct('c_m1', { age: 9 }))).toBe('forbidden');
  });
  it('what we store about a child: sections with retention from config, own family only', async () => {
    await F.api.auth.mockAs('parent');
    const d = await F.api.children.dataSummary('c_leo');
    expect(d.sections.find(s => s.key === 'chat').keep.days).toBe(M.CONFIG.retention.chatDays);
    expect(d.sections.find(s => s.key === 'safety').count).toBe(1);
    expect(d.afterEnd).toEqual({ trialDays: M.CONFIG.retention.trialDataDays, cancelledDays: M.CONFIG.retention.cancelledDataDays, coolingOffDays: M.CONFIG.privacy.coolingOffDays });
    expect(await code(F.api.children.dataSummary('c_m1'))).toBe('forbidden');
  });
  it('Your data counts scores, reports and attendance from what the parent app shows, and the export has them (P7)', async () => {
    await F.api.auth.mockAs('parent');
    const d = await F.api.children.dataSummary('c_maya'), n = k => d.sections.find(s => s.key === k).count;
    const prog = await F.api.reports.progress('c_maya'), reps = await F.api.reports.list('c_maya');
    expect(n('scores')).toBe(prog.logic.length);
    expect(n('scores')).toBeGreaterThan(0);
    expect(n('reports')).toBe(reps.length);
    expect(n('reports')).toBeGreaterThan(0);
    expect(n('attendance')).toBeGreaterThanOrEqual(prog.attendance.length);
    await confirm('export');
    const x = await F.api.family.exportPackage();
    expect(x.data.progress.c_maya.logic).toHaveLength(prog.logic.length);
    expect(x.data.reports.filter(r => r.childId === 'c_maya')).toHaveLength(reps.length);
    expect(x.data.attendance.find(a => a.childId === 'c_maya').weeks).toEqual(prog.attendance);
    expect(x.manifest.find(m => m.key === 'attendance').count).toBeGreaterThan(0);
  });
});

/* Every string the Phase 4 screens show has a draft translation in each language (shared.js is loaded by three apps). */
describe('translations for Phase 4 screens', () => {
  it('every L()/N() string in account, parent, onboarding and account/shared.js is in ar and fr', async () => {
    const fs = await import('node:fs'), path = await import('node:path');
    const root = path.resolve(__dirname, '../..');
    const strs = f => { const src = fs.readFileSync(path.join(root, f), 'utf8'), out = new Set(), re = /\b(?:L|N)\(\s*'((?:[^'\\]|\\.)*)'/g; let m; while ((m = re.exec(src))) out.add(m[1].replace(/\\'/g, "'")); return out; };
    const dict = (lang, app) => { const d = {}; try { new Function('Flicky', fs.readFileSync(path.join(root, `i18n/${lang}/${app}.js`), 'utf8'))({ i18n: { add: (l, x) => Object.assign(d, x) } }); } catch (e) { if (e.code !== 'ENOENT') throw e; } return d; };
    const apps = { account: ['account/account.js', 'account/shared.js'], parent: ['parent/parent.js', 'account/shared.js'], onboarding: ['onboarding/onboarding.js', 'account/shared.js'] };
    const missing = [];
    for (const [app, files] of Object.entries(apps)) for (const lang of ['ar', 'fr']) {
      const d = { ...dict(lang, 'common'), ...dict(lang, app) };
      for (const f of files) for (const k of strs(f)) if (/[A-Za-z]/.test(k) && !(k in d)) missing.push(`${lang}/${app}: ${k}`);
    }
    expect(missing).toEqual([]);
  });
});

/* Phases 5–7: referral credit, gift subscriptions, local payment methods and family preferences. */
describe('referral credit and gifts (credits on invoices)', () => {
  let G;
  beforeEach(() => { G = load(['mock/onboarding.js', 'mock/account.js'], { url: 'http://localhost/account/' }).Flicky; G.mock.reset(); G.mock.db().referralCredits = {}; G.mock.save(); });
  const gconfirm = async () => { const r = await G.api.auth.sendCode({ purpose: 'billing' }); await G.api.auth.confirmCode(r.mockCode); };
  /* A new family signs up through fam_chen's invite code, then pays its first month. */
  const referredFamily = async (email = 'new.parent@example.com', key = 'signup-key-ref-1') => {
    G.mock.db().families.fam_chen.inviteCode = 'FL-CHEN01'; G.mock.save();
    const s = await G.api.family.signUp({ idempotencyKey: key, parent: { firstName: 'Nia', email }, children: [{ firstName: 'Ola', age: 9, likes: [], squadId: null, wait: true }], tz: 'Asia/Dubai', language: 'en', plan: 'playground', consent: { version: G.mock.CONFIG.policy.version, agreed: [...G.mock.CONFIG.consent.items] }, ref: 'FL-CHEN01' });
    await G.api.family.confirmSignUpEmail(s.id, s.mockCode); await G.api.family.verifyConsent(s.id, { method: 'card_check' }); await G.api.family.confirmMockCardCheck(s.id);
    const done = await G.api.family.finishSignUp(s.id);
    return done.family.id;
  };
  const pay = async plan => { await gconfirm(); await G.api.billing.checkout(plan, { idempotencyKey: `ck-${Math.random().toString(36).slice(2, 10)}` }); return G.api.billing.confirmMockPayment({ method: 'card' }); };

  it('the referred family gets the welcome discount on its first payment; the referrer then gets one free month, once', async () => {
    const fid = await referredFamily(), M2 = G.mock, price = M2.CONFIG.plans.playground.price.USD;
    const info = await (async () => { await gconfirm(); await G.api.billing.checkout('playground', { idempotencyKey: 'ck-welcome-1' }); return G.api.billing.mockProviderInfo(); })();
    expect(info.credits).toEqual([{ kind: 'welcome', amount: price * M2.CONFIG.referral.discountPct / 100, pct: M2.CONFIG.referral.discountPct }]);
    await G.api.billing.confirmMockPayment();
    const inv = (await G.api.billing.invoices())[0];
    expect(inv).toMatchObject({ subtotal: price, amount: price * (1 - M2.CONFIG.referral.discountPct / 100) });
    expect(M2.db().familyReferrals.find(r => r.referredFamilyId === fid).status).toBe('credited');
    expect(M2.db().referralCredits.fam_chen).toHaveLength(1);
    await G.api.billing.confirmMockPayment();                             // a repeated webhook changes nothing
    expect(M2.db().referralCredits.fam_chen).toHaveLength(1);
    /* held until the referred family's refund window closes (review S9) */
    const rc = M2.db().referralCredits.fam_chen[0];
    expect(rc).toMatchObject({ status: 'held' });
    expect(rc.availableAt).toBe(inv.date + M2.CONFIG.refunds.windowDays * 864e5);
    await G.api.auth.mockAs('parent');
    expect((await G.api.billing.summary()).credits).toMatchObject({ referralMonths: 0, referralHeld: [{ months: 1 }] });
    rc.availableAt = Date.now() - 1; M2.save();
    /* the referrer's next renewal is free */
    const f = M2.db().families.fam_chen; f.nextPay = Date.now() - 1000; M2.save();
    const s = await G.api.billing.summary();
    expect(s.status).toBe('active');
    const free = (await G.api.billing.invoices())[0];
    expect(free).toMatchObject({ amount: 0, refundable: false });
    expect(free.credits[0]).toMatchObject({ kind: 'referral', amount: free.subtotal });
    expect(M2.db().referralCredits.fam_chen[0].status).toBe('used');
    expect(await G.api.billing.invoiceText(free.id)).toContain('Free month for inviting a friend');
  });

  it('caps free months at referral.maxPerYear, and takes an unused one back when the first payment is refunded', async () => {
    const M2 = G.mock; M2.CONFIG.referral.maxPerYear = 1;
    const a = await referredFamily('a@example.com', 'signup-key-ref-a'); await pay('playground');
    const b = await referredFamily('b@example.com', 'signup-key-ref-b'); await pay('playground');
    expect(M2.db().familyReferrals.find(r => r.referredFamilyId === b).status).toBe('capped');
    expect(M2.db().referralCredits.fam_chen).toHaveLength(1);
    /* family b is signed in now; family a's refund voids the free month (still unused) */
    await G.api.auth.mockAs(M2.db().families[a].guardians[0]); await gconfirm();
    const inv = (await G.api.billing.invoices())[0];
    await G.api.billing.requestRefund({ invoiceId: inv.id, reason: 'other' });
    expect(M2.db().referralCredits.fam_chen[0].status).toBe('void');
    expect(M2.db().familyReferrals.find(r => r.referredFamilyId === a)).toMatchObject({ status: 'void', reason: 'refunded' });
  });

  it('self-referral: a held free month can’t be spent, and one already used is clawed back on a late refund (S9)', async () => {
    const M2 = G.mock;
    const a = await referredFamily('self@example.com', 'signup-key-self'); await pay('playground');
    const rc = M2.db().referralCredits.fam_chen.at(-1);
    expect(rc.status).toBe('held');
    /* the referrer renews before the window closes: the held month is not used */
    await G.api.auth.mockAs('parent');
    const f = M2.db().families.fam_chen; f.nextPay = Date.now() - 1000; M2.save();
    await G.api.billing.summary();
    expect((await G.api.billing.invoices())[0].amount).toBeGreaterThan(0);
    /* window over, month used on the next renewal */
    rc.availableAt = Date.now() - 1; f.nextPay = Date.now() - 500; M2.save();
    await G.api.billing.summary();
    const free = (await G.api.billing.invoices())[0];
    expect(free.amount).toBe(0);
    /* finance approves a refund of the referred family's first payment late: the used month is clawed back */
    const x = M2.db().invoices.find(i => i.familyId === a && i.status === 'paid');
    const refund = { id: 'rf_late', ref: 'FL-R-9', familyId: a, invoiceId: x.id, amount: x.amount, currency: x.currency, status: 'review', at: Date.now() };
    (M2.db().refunds = M2.db().refunds || []).push(refund); M2.save();
    await G.api.auth.mockAs('u_finance');
    await G.api.admin.decideRefund('rf_late', { approve: true });
    expect(rc.status).toBe('void');
    expect(M2.db().families.fam_chen.owed).toBe(free.subtotal);
    await G.api.auth.mockAs('parent');
    expect((await G.api.billing.summary()).owed).toBe(free.subtotal);
    f.nextPay = Date.now() - 100; M2.save();
    await G.api.billing.summary();
    const next = (await G.api.billing.invoices())[0];
    expect(next.owed).toBe(free.subtotal);
    expect(M2.db().families.fam_chen.owed).toBeUndefined();
  });

  it('a gift: bought on the provider page, emailed on its date, redeemed once, and it starts a trial family’s plan with no card', async () => {
    const M2 = G.mock, day = 864e5;
    const bad = await G.api.gifts.buy({ idempotencyKey: 'gift-key-0001', plan: 'squadlive', months: 5, recipientEmail: 'r@example.com', buyerEmail: 'gran@example.com', fromName: 'Gran' }).catch(e => e);
    expect(bad.field).toBe('months');
    const r = await G.api.gifts.buy({ idempotencyKey: 'gift-key-0001', plan: 'squadlive', months: 3, recipientEmail: 'r@example.com', buyerEmail: 'gran@example.com', fromName: 'Gran', message: 'Happy birthday <3', sendAt: Date.now() + 2 * day, tz: 'Asia/Dubai' });
    expect(r.gift).toMatchObject({ status: 'pending_payment', amount: M2.CONFIG.plans.squadlive.price.USD * 3, code: null });
    expect((await G.api.gifts.buy({ idempotencyKey: 'gift-key-0001', plan: 'playground', months: 1, recipientEmail: 'x@example.com', buyerEmail: 'gran@example.com', fromName: 'Gran' })).gift.id).toBe(r.gift.id);
    const info = await G.api.gifts.mockProviderInfo(r.gift.id);
    expect(info.methods).toEqual(expect.arrayContaining(['card', 'apple_pay', 'tabby']));
    expect(info.methods).not.toContain('mada');                          // mada: Saudi Arabia only
    const paid = await G.api.gifts.confirmMockPayment(r.gift.id, { method: 'tabby' });
    expect(paid).toMatchObject({ status: 'scheduled', instalments: { n: 4, each: paid.amount / 4 } });
    expect(paid.code).toMatch(/^GIFT-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(M2.runGiftJobs(Date.now() + 3 * day)).toBe(1);
    expect(M2.db().outbox.some(o => o.kind === 'gift_email' && o.giftId === r.gift.id)).toBe(true);
    const peek = await G.api.gifts.peek(paid.code.toLowerCase());
    expect(peek).toMatchObject({ plan: 'squadlive', months: 3, fromName: 'Gran', status: 'ready' });
    expect(JSON.stringify(peek)).not.toContain('gran@example.com');
    /* a new family (one child, trial) redeems it: the plan starts at once, no card, nothing renews by itself */
    const s = await G.api.family.signUp({ idempotencyKey: 'signup-key-gift', parent: { firstName: 'Rae', email: 'r@example.com' }, children: [{ firstName: 'Kai', age: 12, likes: [], squadId: null, wait: true }], tz: 'Asia/Dubai', language: 'en', plan: 'playground', consent: { version: M2.CONFIG.policy.version, agreed: [...M2.CONFIG.consent.items] }, giftCode: paid.code });
    await G.api.family.confirmSignUpEmail(s.id, s.mockCode); await G.api.family.verifyConsent(s.id, { method: 'card_check' }); await G.api.family.confirmMockCardCheck(s.id);
    const done = await G.api.family.finishSignUp(s.id);
    expect(done.gift).toMatchObject({ started: true, months: 3 });
    const sum = await G.api.billing.summary();
    expect(sum).toMatchObject({ status: 'active', plan: 'squadlive', giftOnly: true, autoRenew: false, method: null });
    expect(sum.credits.giftMonths).toBe(2);
    const inv = (await G.api.billing.invoices())[0];
    expect(inv).toMatchObject({ amount: 0, subtotal: M2.CONFIG.plans.squadlive.price.USD });
    expect((await G.api.gifts.redeem(paid.code)).again).toBe(true);   // same family: safe to repeat
    /* after the gift months, with no card, the plan simply ends */
    const f = M2.db().families[done.family.id];
    for (let i = 0; i < 3; i++) { f.nextPay = Date.now() - 1000; M2.save(); await G.api.billing.summary(); }
    const end = await G.api.billing.summary();
    expect(end).toMatchObject({ status: 'ended', endedFor: 'gift' });
    expect((await G.api.billing.invoices()).every(x => x.amount === 0)).toBe(true);
  });

  it('a gift can only be redeemed by one family; the buyer can refund it while unredeemed and within gifts.refundDays', async () => {
    const M2 = G.mock;
    await G.api.auth.mockAs('parent');
    const r = await G.api.gifts.buy({ idempotencyKey: 'gift-key-0002', plan: 'playground', months: 1, recipientEmail: 'friend@example.com', fromName: 'Wei' });
    expect(r.gift.recipientEmail).toBe('friend@example.com');
    const mada = await err(G.api.gifts.confirmMockPayment(r.gift.id, { method: 'tabby' }));
    expect(mada.field).toBe('method');                                     // Tabby only for 3 months or more
    const g = await G.api.gifts.confirmMockPayment(r.gift.id, { method: 'apple_pay' });
    expect((await G.api.gifts.mine()).map(x => x.id)).toEqual([g.id]);
    const r2 = await G.api.gifts.buy({ idempotencyKey: 'gift-key-0003', plan: 'playground', months: 1, recipientEmail: 'friend@example.com', fromName: 'Wei' });
    const g2 = await G.api.gifts.confirmMockPayment(r2.gift.id);
    expect((await G.api.gifts.refund(g2.id)).status).toBe('refunded');
    expect(await code(G.api.gifts.peek(g2.code))).toBe('not_found');
    /* Wei (paying, active) redeems the first: credit for the next invoice, not a new plan */
    const red = await G.api.gifts.redeem(g.code);
    expect(red.started).toBe(false);
    expect(red.summary.credits.giftMonths).toBe(1);
    expect(red.summary.credits.next.credits[0]).toMatchObject({ kind: 'gift', amount: M2.CONFIG.plans.playground.price.USD });
    expect((await err(G.api.gifts.refund(g.id))).reason).toBe('redeemed');
    const db = M2.db(); db.users.u_x = { id: 'u_x', role: 'parent', firstName: 'X', email: 'x@example.com', familyId: 'fam_x', tz: 'Asia/Dubai' };
    db.families.fam_x = { id: 'fam_x', guardians: ['u_x'], plan: 'playground', status: 'trial', currency: 'USD', trialEnds: Date.now() + 864e5 }; M2.save();
    await G.api.auth.mockAs('u_x');
    expect((await err(G.api.gifts.redeem(g.code))).reason).toBe('redeemed');
    /* an expired code is refused */
    const r3 = await G.api.gifts.buy({ idempotencyKey: 'gift-key-0004', plan: 'playground', months: 1, recipientEmail: 'f@example.com', buyerEmail: 'b@example.com', fromName: 'B' });
    const g3 = await G.api.gifts.confirmMockPayment(r3.gift.id);
    M2.db().gifts[g3.id].expiresAt = Date.now() - 1; M2.save();
    expect((await err(G.api.gifts.redeem(g3.code))).reason).toBe('expired');
  });

  it('payment methods come from config by region and currency; family preferences and single-gender changes', async () => {
    const M2 = G.mock;
    expect(M2.methodsFor({ tz: 'Asia/Riyadh', currency: 'USD' })).toEqual(['card', 'apple_pay', 'mada']);
    expect(M2.methodsFor({ tz: 'Asia/Riyadh', currency: 'USD', months: 3 })).toEqual(['card', 'apple_pay', 'mada', 'tabby']);
    expect(M2.methodsFor({ tz: 'Europe/Paris', currency: 'USD', months: 12 })).toEqual(['card', 'apple_pay']);
    await G.api.auth.mockAs('parent'); await gconfirm();
    expect(await G.api.family.updatePrefs({ valuesPack: 'akhlaq', avoidPrayer: true })).toEqual({ valuesPack: 'akhlaq', avoidPrayer: true });
    expect(await code(G.api.family.updatePrefs({ valuesPack: 'x' }))).toBe('invalid');
    const r = await G.api.children.correct('c_maya', { squadGender: 'girls' });
    expect(r.movedOut).toBe(true);                                        // Orion is mixed
    expect(M2.db().children.c_maya.squadGender).toBe('girls');
    expect((await G.api.squads.match({ childId: 'c_maya' })).squads.map(t => t.id)).toEqual(['noor']);
    await G.api.children.correct('c_maya', { squadGender: null });
    expect('squadGender' in M2.db().children.c_maya).toBe(false);
    M2.db().users.u_wei.tz = 'Europe/Paris'; M2.save();
    expect((await err(G.api.children.correct('c_maya', { squadGender: 'girls' }))).field).toBe('squadGender');
    /* the provider page refuses a method not offered here */
    M2.db().users.u_wei.tz = 'Asia/Dubai'; M2.accountState('ended'); M2.save();
    await G.api.billing.checkout('playground', { idempotencyKey: 'ck-mada-01' });
    expect((await err(G.api.billing.confirmMockPayment({ method: 'mada' }))).field).toBe('method');
    expect((await G.api.billing.confirmMockPayment({ method: 'apple_pay' })).method).toBe('apple_pay');
    expect((await G.api.billing.invoices())[0].method).toBe('apple_pay');
  });
});
