import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F;
beforeEach(() => { F = load(['mock/onboarding.js', 'mock/portal-seed.js', 'mock/portal.js'], { url: 'http://localhost/portal/' }).Flicky; F.mock.reset(); });
const code = p => p.then(() => 'ok', e => e.code);
const as = who => F.api.auth.mockAs(who);

describe('admin portal: each staff role only gets what it may see', () => {
  it('signed-out callers and non-staff get nothing', async () => {
    expect(await code(F.api.admin.students())).toBe('signed_out');
    await as('parent');
    expect(await code(F.api.admin.overview())).toBe('forbidden');
    expect(await code(F.api.admin.guardians())).toBe('forbidden');
  });
  it('finance cannot read students, safety or settings', async () => {
    await as('finance');
    expect(await code(F.api.admin.students())).toBe('forbidden');
    expect(await code(F.api.admin.student('c_maya'))).toBe('forbidden');
    expect(await code(F.api.admin.safetyFlags())).toBe('forbidden');
    expect(await code(F.api.admin.exportStudents())).toBe('forbidden');
    expect(await code(F.api.admin.settings())).toBe('forbidden');
    const g = await F.api.admin.guardians();
    expect(g[0].children).toBeUndefined();            // counts only, no children's names
    expect(typeof g[0].childCount).toBe('number');
  });
  it('support sees students but never safety items or billing', async () => {
    await as('support');
    expect((await F.api.admin.students()).length).toBeGreaterThan(20);
    expect(await code(F.api.admin.safetyFlags())).toBe('forbidden');
    expect(await code(F.api.admin.subscriptions())).toBe('forbidden');
    expect((await F.api.admin.student('c_m20')).flags).toBeUndefined();
    expect(await code(F.api.admin.moveChildren(['c_p1'], 'pip'))).toBe('forbidden');
  });
  it('no religion, ethnicity or health field anywhere: no API, no permission, no key in any record or CSV', async () => {
    await as('owner');
    expect(F.api.admin.setReligion).toBeUndefined();
    const perm = await F.api.admin.permissions();
    expect(JSON.stringify(perm)).not.toMatch(/religion|ethnic|health/i);
    const seen = JSON.stringify([await F.api.admin.guardian('fam_m1'), await F.api.admin.guardians(), await F.api.admin.students(), await F.api.admin.student('c_maya'), await F.api.admin.subscriptions()]);
    expect(seen).not.toMatch(/religion|ethnic|hinduism|judaism|islam/i);
    const csv = await F.api.admin.exportStudents();
    expect(csv.columns).toEqual(['firstName', 'age', 'guardian', 'squad', 'logic', 'character', 'evidence', 'lastSession']);
    expect(JSON.stringify(csv)).not.toMatch(/religion|hinduism|judaism|islam/i);
    /* the portal's own seed adds no such field to any family */
    expect(Object.values(F.mock.db().families).some(f => f.religion)).toBe(false);
  });
  it('safety items: safeguarding acts on a flag and it reaches the incident log', async () => {
    await as('safeguarding');
    const open = (await F.api.admin.safetyFlags()).filter(f => f.status === 'open');
    expect(open[0].ref).toMatch(/^FL-S-/);
    await F.api.admin.actOnFlag(open[0].id, 'escalate', 'Called the family');
    expect((await F.api.admin.safetyFlag(open[0].id)).status).toBe('escalated');
    expect((await F.api.admin.incidents())[0].flagRef).toBe(open[0].ref);
  });
  it('programme places a child; seats are enforced', async () => {
    await as('programme');
    const p = await F.api.admin.placement();
    const kid = p.waitlist.find(k => k.id === 'c_p1');
    expect(kid.matches[0].squad).toBeTruthy();
    await F.api.admin.moveChildren(['c_p1'], kid.matches[0].squad.id);
    expect((await F.api.admin.student('c_p1')).squad.id).toBe(kid.matches[0].squad.id);
    expect(await code(F.api.admin.moveChildren(['c_p2', 'c_p3', 'c_p4', 'c_p5', 'c_p6'], 'orion'))).toBe('invalid');
  });
  it('referral maths uses plan prices from config', async () => {
    await as('finance');
    const r = await F.api.admin.referrals();
    const P = F.mock.CONFIG.plans, b = r.codes.find(c => c.code === 'BRIGHTMINDS10');
    expect(b.uses).toBe(6);
    const expected = r.codes.reduce((a, c) => a + Object.entries(c.signups).reduce((x, [p, n]) => x + n * P[p].price.USD * c.discountPct / 100, 0), 0);
    expect(r.totals.discount).toBeCloseTo(expected, 2);
  });
  it('staff two-step sign-in cannot be switched off, and only the owner changes settings', async () => {
    await as('owner');
    expect(await code(F.api.admin.saveSettings({ staffTwoFactor: false }))).toBe('forbidden');
    expect(await code(F.api.profile.update({ twoFactor: false }))).toBe('forbidden');
    await F.api.admin.saveSettings({ perSession: 30 });
    expect(F.mock.CONFIG.payouts.perSession.USD).toBe(30);
    await as('programme');
    expect(await code(F.api.admin.saveSettings({ perSession: 10 }))).toBe('forbidden');
  });
  it('a school sees only its own school, pupils by first name', async () => {
    await as('school');
    const v = await F.api.admin.schoolView();
    expect(v.school.name).toMatch(/Harbourview/);
    const pupils = v.classes.flatMap(c => c.pupils);
    expect(pupils.length).toBeGreaterThan(0);
    expect(Object.keys(pupils[0]).sort()).toEqual(['attended', 'booked', 'firstName', 'squad']);
    expect(JSON.stringify(v)).not.toMatch(/Greenfield|Lakeside|@/);
    expect(await code(F.api.admin.students())).toBe('forbidden');
    expect(await code(F.api.admin.schools())).toBe('forbidden');
  });
  it('permissions follow the matrix', async () => {
    await as('support');
    const p = await F.api.admin.permissions();
    expect(p.me.pages).toEqual(['overview', 'sessions', 'students', 'guardians', 'schools', 'squads', 'placement', 'messages', 'events']);
    expect(p.me.perms).toEqual(['students', 'message']);
  });
});

describe('admin portal: spec §9 additions', () => {
  it('content: rubric with Sparks from config, Catch Flick arguments with their hidden flaw for staff only', async () => {
    await as('support');
    expect(await code(F.api.admin.content())).toBe('forbidden');
    await as('programme');
    const c = await F.api.admin.content();
    const reason = c.rubric.find(r => r.id === 'reason');
    expect(reason.sparks).toBe(F.mock.CONFIG.scoring.reason);
    expect(c.arguments.length).toBeGreaterThan(3);
    expect(c.arguments.every(a => a.flaw && c.flaws.some(f => f.id === a.flaw))).toBe(true);
    expect(c.packs.length).toBeGreaterThan(0);
  });
  it('questions carry a language and a values pack; a new one is checked against both', async () => {
    await as('programme');
    const q = await F.api.admin.questions();
    expect(q.list.every(x => x.language && x.pack)).toBe(true);
    expect(q.list.some(x => x.language === 'ar')).toBe(true);
    expect(await code(F.api.admin.createQuestion({ text: 'Is it fair?', type: 'dilemma', ageBand: '8-10', world: 'creatures', level: 1, language: 'xx' }))).toBe('invalid');
    const made = await F.api.admin.createQuestion({ text: 'Is it fair?', type: 'dilemma', ageBand: '8-10', world: 'creatures', level: 1, language: 'en', pack: 'all' });
    expect(made.status).toBe('draft');
  });
  it('programme creates an empty squad sized by its plan; names are unique; support cannot', async () => {
    const d = { name: 'Comet', type: 'playground', ageBand: '11-13', language: 'en', tz: 'Asia/Dubai', days: [1, 3], time: '17:00' };
    await as('support');
    expect(await code(F.api.admin.createSquad(d))).toBe('forbidden');
    await as('programme');
    const t = await F.api.admin.createSquad(d);
    expect(t.count).toBe(0);
    expect(t.max).toBe(F.mock.CONFIG.plans.playground.squadMax);
    expect(await code(F.api.admin.createSquad(d))).toBe('invalid');
    expect(await code(F.api.admin.createSquad({ ...d, name: 'Comet 2', days: [1] }))).toBe('invalid');
  });
  it('reports: attendance, average Logic and Character gains, renewals; finance and programme only', async () => {
    await as('support');
    expect(await code(F.api.admin.reports())).toBe('forbidden');
    await as('finance');
    const r = await F.api.admin.reports();
    expect(r.attendance.rate).toBeGreaterThan(0);
    expect(r.attendance.rate).toBeLessThanOrEqual(1);
    expect(typeof r.gains.logic).toBe('number');
    expect(typeof r.gains.character).toBe('number');
    expect(r.gains.byBand.map(b => b.band)).toEqual(F.mock.CONFIG.ageBands.map(b => b.id));
    expect(r.renewals.renewed).toBeLessThanOrEqual(r.renewals.due);
  });
});

