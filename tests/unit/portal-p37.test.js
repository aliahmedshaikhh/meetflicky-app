import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

/* The admin portal for Phases 3–7, with the other apps' mocks loaded the way portal/index.html loads them. */
const MOCKS = ['mock/onboarding.js', 'mock/account.js', 'mock/flick-eval.js', 'mock/student.js', 'mock/facilitator.js', 'mock/portal-seed.js', 'mock/portal.js'];
let F, W;
beforeEach(() => { W = load(MOCKS, { url: 'http://localhost/portal/' }); F = W.Flicky; F.mock.reset(); });
const A = () => F.api.admin;
const code = p => p.then(() => 'ok', e => e.code);
const as = who => F.api.auth.mockAs(who);

describe('portal phase 3: Flick and the safety queue', () => {
  it('flags carry priority, kinds and session, urgent first; children reported about are named separately', async () => {
    await as('safeguarding');
    const f = await A().safetyFlags(), open = f.filter(x => x.status === 'open');
    const order = ['urgent', 'high', 'medium', 'low'];
    for (let i = 1; i < open.length; i++) expect(order.indexOf(open[i].priority)).toBeGreaterThanOrEqual(order.indexOf(open[i - 1].priority));
    expect(open[0].priority).toBe('urgent');
    const child = f.find(x => x.source === 'child');
    expect(child.about.map(a => a.firstName)).toEqual(['Ravi']);
    expect(child.children.map(c => c.id)).not.toContain('c_m12');
  });
  it('fairness splits the evaluation set by language, age band and side, and only counts groups big enough', async () => {
    await as('programme');
    const r = await A().flickFairness();
    expect(r.dims.map(d => d.id)).toEqual(['language', 'age', 'side']);
    const side = r.dims.find(d => d.id === 'side');
    expect(side.few).toEqual(expect.arrayContaining(['no', 'depends']));
    await as('finance');
    expect(await code(A().flickFairness())).toBe('forbidden');
  });
});

describe('portal phase 4: refunds, consent reviews, data requests', () => {
  it('only finance (and owner) decide refunds', async () => {
    await as('support'); expect(await code(A().refundRequests({ status: 'review' }))).toBe('forbidden');
    await as('finance'); const list = await A().refundRequests({ status: 'review' });
    expect(list.length).toBe(2);
    await A().decideRefund(list[0].id, { approve: true, note: '' });
    expect((await A().refundRequests({ status: 'review' })).length).toBe(1);
  });
  it('signed consent forms: safeguarding sees and decides; viewing is logged; others cannot', async () => {
    await as('finance'); expect(await code(A().consentForm('su_s1'))).toBe('forbidden');
    await as('safeguarding');
    const f = await A().consentForm('su_s1');
    expect(f.fileName).toBe('consent-mariam.pdf');
    await as('owner'); expect((await A().audit()).some(a => a.action === 'consent.viewForm')).toBe(true);
  });
  it('a request logged by hand is due in privacy.answerDays and is safe to retry', async () => {
    await as('safeguarding');
    const a = await A().logDataRequest({ familyId: 'fam_m4', type: 'export', key: 'k1' });
    const b = await A().logDataRequest({ familyId: 'fam_m4', type: 'export', key: 'k1' });
    expect(b.id).toBe(a.id);
    expect(a.dueAt - a.at).toBe(F.mock.CONFIG.privacy.answerDays * 864e5);
    expect(await code(A().logDataRequest({ familyId: 'fam_m4', type: 'steal' }))).toBe('invalid');
    await as('support'); expect(await code(A().logDataRequest({ familyId: 'fam_m4', type: 'export' }))).toBe('forbidden');
  });
  it('scheduled deletions run by themselves: staff cannot complete them early', async () => {
    await as('safeguarding');
    const r = (await A().dataRequests()).list.find(x => x.status === 'scheduled');
    expect(r.scope).toBe('child');
    expect(await code(A().completeDataRequest(r.id))).toBe('invalid');
  });
  it('a family’s consent records are read-only proof for safeguarding', async () => {
    await as('safeguarding');
    const c = await A().familyConsents('fam_m2');
    expect(c.list.map(x => x.version)).toEqual(['2.1', '2.0']);
    await as('programme'); expect(await code(A().familyConsents('fam_m2'))).toBe('forbidden');
  });
});

describe('portal phase 5: votes, referrals, reasoning checks', () => {
  it('vote counts never say who voted', async () => {
    await as('programme');
    const v = await A().questionVotes();
    expect(JSON.stringify(v)).not.toMatch(/c_m\d|childId/);
  });
  it('programme sets a shortlist only from the squad’s own questions, 2 to maxOptions', async () => {
    await as('programme');
    const t = (await A().questionVotes()).squads.find(x => x.squad.id === 'vega');
    expect(await code(A().setShortlist('vega', { options: [t.keys[0]] }))).toBe('invalid');
    expect(await code(A().setShortlist('vega', { options: [t.keys[0], 'Made-up question?'] }))).toBe('invalid');
    const s = await A().setShortlist('vega', { options: t.keys.slice(0, 3) });
    expect(s.options.length).toBe(3);
    await as('safeguarding'); expect(await code(A().setShortlist('vega', { options: t.keys.slice(0, 2) }))).toBe('forbidden');
  });
  it('voiding a referral takes back an unused free month, once', async () => {
    await as('finance');
    const r = await A().voidReferral('ref_s1');
    expect(r.creditVoided).toBe(true);
    expect((await A().voidReferral('ref_s1')).again).toBe(true);
    const used = await A().voidReferral('ref_s2');
    expect(used.creditVoided).toBe(false);
    await as('support'); expect(await code(A().voidReferral('ref_s3'))).toBe('forbidden');
  });
  it('reasoning results are aggregates; small groups are hidden', async () => {
    await as('programme');
    const r = await A().reasoningSummary(), min = F.mock.CONFIG.analytics.minGroup;
    for (const c of r.checks) for (const b of c.bands) if (b.n < min) expect(b.hidden).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/c_m\d/);
  });
  it('friendLink and referral lists show family names only to billing', async () => {
    await as('support'); expect(await code(A().friendLinks())).toBe('forbidden');
    await as('finance'); const s = await A().friendLinks();
    expect(s[0].child).toBeUndefined(); // finance may not see children's names
  });
});

describe('portal phase 6: squads, tournaments, social posts', () => {
  it('single-gender only where the region allows it and only for an empty squad', async () => {
    await as('programme');
    expect(await code(A().setSquadOptions('lumen', { gender: 'girls' }))).toBe('invalid'); // Paris
    expect(await code(A().setSquadOptions('orion', { gender: 'girls' }))).toBe('invalid'); // has members
    expect(await code(A().setSquadOptions('orion', { valuesPack: 'nope' }))).toBe('invalid');
    const t = await A().setSquadOptions('orion', { city: 'Abu Dhabi', country: 'ae', avoidPrayer: true });
    expect(t.place).toEqual({ city: 'Abu Dhabi', country: 'AE' });
  });
  it('tournaments: byes advance, winners must be in the match, results lock once the next round is played', async () => {
    await as('programme');
    const t = await A().createTournament({ name: 'Cup', kind: 'squad', entrants: ['orion', 'kestra', 'pip'], startsAt: Date.now() + 864e5, key: 'cup1' });
    expect((await A().createTournament({ name: 'Cup', kind: 'squad', entrants: ['orion', 'kestra', 'pip'], startsAt: Date.now() + 864e5, key: 'cup1' })).id).toBe(t.id);
    expect(t.rounds[0][0].bye).toBe(true);
    expect(await code(A().recordMatch(t.id, 'r1m2', 'orion'))).toBe('invalid');
    await A().recordMatch(t.id, 'r1m2', 'pip');
    const done = await A().recordMatch(t.id, 'r2m1', 'orion');
    expect(done.winner).toBe('orion');
    expect(await code(A().recordMatch(t.id, 'r1m2', 'kestra'))).toBe('invalid');
    expect(await code(A().createTournament({ name: 'Mixed ages', kind: 'squad', entrants: ['orion', 'vega'], startsAt: Date.now() + 864e5 }))).toBe('invalid');
  });
  it('social posts use only consented lines without names, and need safeguarding approval', async () => {
    await as('programme');
    const c = await A().socialCandidates();
    expect(c.lines.some(l => /Finn/.test(l.text))).toBe(false);
    expect(c.skipped.name + c.skipped.consent).toBeGreaterThan(0);
    const p = await A().createSocialPost({ lines: [{ sessionId: c.lines[0].sessionId, feedId: c.lines[0].feedId }], key: 'p1' });
    expect(p.status).toBe('draft');
    expect(await code(A().createSocialPost({ lines: [{ sessionId: 'x', feedId: 'y' }] }))).toBe('invalid');
    expect(await code(A().approveSocialPost(p.id))).toBe('forbidden');
    await as('safeguarding'); expect((await A().approveSocialPost(p.id)).status).toBe('approved');
  });
  it('a supervisor gets Playground squads only, up to supervision.maxRooms', async () => {
    await as('programme');
    expect(await code(A().setSupervisor('orion', 'u_grace'))).toBe('invalid');
    const t = await A().setSupervisor('nova', 'u_grace');
    expect(t.supervisor.id).toBe('u_grace');
  });
});

describe('portal phase 7: juniors, training, partners, gifts, settings', () => {
  it('staff decide a junior application only after a parent said yes, and record who decided', async () => {
    await as('support'); expect(await code(A().decideJunior('ja_s1', { approve: true }))).toBe('forbidden');
    await as('programme');
    expect(await code(A().decideJunior('ja_s2', { approve: true }))).toBe('invalid');
    const a = await A().decideJunior('ja_s1', { approve: true, languages: ['ar', 'en'] });
    expect(a.status).toBe('approved');
    expect(a.staff.status).toBe('approved');
    expect(a.languages).toEqual(['ar', 'en']);
    expect((await A().decideJunior('ja_s1', { approve: false })).again).toBe(true);
  });
  it('only modules done with a coach can be signed off by staff', async () => {
    await as('programme');
    expect(await code(A().completeTrainingModule('u_tom', 'mod1'))).toBe('invalid');
    const t = await A().completeTrainingModule('u_tom', 'mod8');
    expect(t.modules.find(m => m.id === 'mod8').done).toBe(true);
  });
  it('partner kinds come from config; payouts honour the commission window and the minimum', async () => {
    await as('finance');
    expect(await code(A().createReferral({ code: 'TUTOR5', partner: 'X', email: 'x@x.example', discountPct: 10, kind: 'casino' }))).toBe('invalid');
    const r = await A().createReferral({ code: 'TUTOR5', partner: 'X', email: 'x@x.example', discountPct: 10, kind: 'tutoring' });
    expect(r.commissionPct).toBe(F.mock.CONFIG.partners.kinds.tutoring.commissionPct);
    const p = await A().partnerPayouts({ month: new Date().toISOString().slice(0, 7) });
    for (const x of p.rows) expect(x.status).toBe(x.amount >= p.minPayout ? 'due' : 'carried');
    expect((await A().partnerPayouts({ month: '2001-01' })).rows).toEqual([]);
  });
  it('gift codes never leave the server and emails are masked', async () => {
    await as('finance');
    const g = await A().gifts();
    expect(JSON.stringify(g)).not.toMatch(/GIFT-SEED|nana@/);
  });
  it('only the owner changes programme settings, within limits; safety thresholds are not editable', async () => {
    await as('programme'); expect(await code(A().saveSettings({ config: { 'privacy.answerDays': 20 } }))).toBe('forbidden');
    await as('owner');
    expect(await code(A().saveSettings({ config: { 'privacy.answerDays': 45 } }))).toBe('invalid');
    expect(await code(A().saveSettings({ config: { 'flick.minSafetyRecall': 0.1 } }))).toBe('invalid');
    await A().saveSettings({ config: { 'privacy.answerDays': 20 } });
    expect((await F.api.config.get()).privacy.answerDays).toBe(20);
    const v = await A().configView();
    expect(v.find(g => g.id === 'flick').keys.every(k => !k.edit)).toBe(true);
  });
  it('the portal works without the other apps’ mocks', async () => {
    const w = load(['mock/onboarding.js', 'mock/portal-seed.js', 'mock/portal.js'], { url: 'http://localhost/portal/' }); const G = w.Flicky; G.mock.reset();
    await G.api.auth.mockAs('owner');
    expect(await G.api.admin.trainingOverview()).toMatchObject({ quality: false });
    expect(await code(G.api.admin.flickFairness())).toBe('unavailable');
    expect((await G.api.admin.juniorApplications()).list.length).toBeGreaterThan(0);
  });
});
