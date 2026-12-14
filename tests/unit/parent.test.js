import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F;
beforeEach(() => { F = load(['mock/parent.js'], { url: 'http://localhost/parent/' }).Flicky; F.mock.reset(); });
const code = p => p.then(() => 'ok', e => e.code);

describe('parent mock API', () => {
  it('reports: a parent reads their own child, newest first, and not another family', async () => {
    await F.api.auth.mockAs('parent');
    const list = await F.api.reports.list('c_maya');
    expect(list.map(r => r.week)).toEqual([6, 5, 4]);
    expect(list[0].facilitator.firstName).toBe('Grace');
    expect(await F.api.reports.text(list[0].id)).toMatch(/Maya · week 6/);
    expect(await code(F.api.reports.list('c_m1'))).toBe('forbidden');
  });
  it('reports: a facilitator recap fills that week’s note, or stands as a short report', async () => {
    const db = F.mock.db();
    db.reports.push({ id: 'rep_x', childId: 'c_maya', week: 6, date: Date.now(), source: 'facilitator', question: 'Q', note: 'Recap note', by: 'u_grace' },
      { id: 'rep_y', childId: 'c_maya', week: 7, date: Date.now() + 1, source: 'facilitator', question: 'New Q', stepBefore: 3, stepAfter: 2, note: 'Week 7 note', by: 'u_grace' });
    F.mock.save();
    await F.api.auth.mockAs('parent');
    const list = await F.api.reports.list('c_maya');
    expect(list.map(r => r.week)).toEqual([7, 6, 5, 4]);
    expect(list[0]).toMatchObject({ fromRecap: true, facilitatorNote: 'Week 7 note', step: { from: 3, to: 2 }, bestReason: null });
    expect(list[1].facilitatorNote).toMatch(/quiet at the start/);   // the weekly report's own note wins
    expect(await F.api.reports.text('rep_y')).toMatch(/Week 7 note/);
  });
  it('progress: Season length comes from config; Logic and Character week by week; a new child gets empty lists', async () => {
    await F.api.auth.mockAs('parent');
    const p = await F.api.reports.progress('c_maya');
    expect(p.weeks).toBe(F.mock.CONFIG.season.weeks);
    expect(p.logic.length).toBeGreaterThan(0);
    expect(p.character).toHaveLength(p.logic.length);
    expect(p).not.toHaveProperty('fair');
    /* children.add is gone (review S4): a new child is added through sign-up; here, straight into the mock database. */
    const kid = { ...F.mock.db().children.c_maya, id: 'c_ivo', firstName: 'Ivo', age: 9, week: 0, squadId: null }; F.mock.db().children.c_ivo = kid; F.mock.save();
    const empty = await F.api.reports.progress(kid.id);
    expect(empty).toMatchObject({ week: 0, attendance: [], badges: [] });
  });
  it('the Saturday report: Logic and Character, best reason word for word, a Character highlight, one dinner question, the Ladder step', async () => {
    await F.api.auth.mockAs('parent');
    const [r] = await F.api.reports.list('c_maya');
    expect(new Date(r.date).getDay()).toBe(6);
    expect(r).toMatchObject({ logicDelta: expect.any(Number), characterDelta: expect.any(Number), bestReason: expect.any(String), dinner: expect.any(String), step: { from: expect.any(Number), to: expect.any(Number) } });
    expect(Object.keys(r.character).sort()).toEqual(['fairness', 'honesty', 'humility', 'kindness']);
    expect(['honesty', 'fairness', 'humility', 'kindness']).toContain(r.characterHighlight.point);
    expect(r).not.toHaveProperty('fairDelta'); expect(r).not.toHaveProperty('row');
    const txt = await F.api.reports.text(r.id);
    expect(txt).toContain(r.bestReason); expect(txt).toMatch(/Character \+\d/); expect(txt).toContain(r.characterHighlight.text); expect(txt).toContain(r.dinner);
  });
  it('sessions: upcoming uses the squad days and plan minutes; skip and unskip', async () => {
    await F.api.auth.mockAs('parent');
    const list = await F.api.sessions.upcoming('c_maya', 4);
    expect(list).toHaveLength(4);
    expect(list.every(s => [1, 3].includes(new Date(`${s.date}T12:00:00Z`).getUTCDay()))).toBe(true);
    expect(list[0].minutes).toBe(F.mock.CONFIG.plans.squadlive.minutes);
    expect(await code(F.api.sessions.skip('c_maya', list[0].date, 'bored'))).toBe('invalid');
    await F.api.sessions.skip('c_maya', list[0].date, 'unwell');
    expect((await F.api.sessions.upcoming('c_maya', 1))[0].skipped).toEqual({ reason: 'unwell' });
    await F.api.sessions.unskip('c_maya', list[0].date);
    expect((await F.api.sessions.upcoming('c_maya', 1))[0].skipped).toBeNull();
  });
  it('sessions: holidays come from config', async () => {
    F.mock.CONFIG.holidays = [{ from: '2000-01-01', to: '2999-12-31', label: 'Test break' }];
    await F.api.auth.mockAs('parent');
    expect((await F.api.sessions.upcoming('c_leo', 2)).every(s => s.holiday === 'Test break')).toBe(true);
  });
  it('safety: only items about own children; only own child quoted; others by first name only', async () => {
    await F.api.auth.mockAs('parent');
    const [item] = await F.api.safety.forFamily();
    expect(item.childIds).toEqual(['c_leo']);
    expect(item.quotes.map(q => q.childId)).toEqual(['c_leo']);
    expect(JSON.stringify(item)).not.toMatch(/dumb|c_m12|nickname/);
    expect(item.others).toEqual(['Ravi']);
  });
  it('safety: a parent can raise a concern about their own child only', async () => {
    await F.api.auth.mockAs('parent');
    const r = await F.api.safety.raiseConcern({ childId: 'c_maya', text: 'Something worried us.' });
    expect(r.ref).toMatch(/^FL-S-\d{4}$/);
    const row = F.mock.db().safety.find(x => x.ref === r.ref);
    expect(row).toMatchObject({ source: 'parent', status: 'open', childIds: ['c_maya'] });
    expect(await code(F.api.safety.raiseConcern({ childId: 'c_m1', text: 'x' }))).toBe('forbidden');
    expect(await code(F.api.safety.raiseConcern({ childId: 'c_maya', text: '  ' }))).toBe('invalid');
  });
  it('messages: own threads, reply, read state; children cannot read them', async () => {
    await F.api.auth.mockAs('parent');
    const threads = await F.api.messages.threads();
    expect(threads.length).toBe(2);
    const g = threads.find(t => t.with.role === 'facilitator');
    expect(g.unread).toBe(true);
    expect(g.with.children).toEqual(['Maya']);
    expect((await F.api.messages.markRead(g.id)).unread).toBe(false);
    const after = await F.api.messages.reply(g.id, 'Thank you!');
    expect(after.messages.at(-1)).toMatchObject({ mine: true, text: 'Thank you!' });
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.messages.threads())).toBe('forbidden');
  });
  it('invite code is separate from the children’s sign-in code', async () => {
    await F.api.auth.mockAs('parent');
    const { code: c, discountPct } = await F.api.family.inviteCode();
    expect(c).toMatch(/^FL-/);
    expect(c).not.toContain((await F.api.family.get()).code);
    expect(discountPct).toBe(F.mock.CONFIG.referral.discountPct);
  });
});

/* Phases 5–7 (H4): friendLinks, referral view, report additions, the best-reason card, family mode, watching, the parent course. */
describe('parent Phases 5–7', () => {
  let F, M;
  beforeEach(async () => { F = load(['mock/account.js', 'mock/parent.js'], { url: 'http://localhost/parent/' }).Flicky; M = F.mock; M.reset(); await F.api.auth.mockAs('parent'); });
  const key = () => 'k' + Math.random().toString(36).slice(2, 12);

  it('friendLinks: one open link per child (idempotent), counts only, revoke is idempotent, own children only', async () => {
    const a = await F.api.friendLinks.create({ childId: 'c_maya' }), b = await F.api.friendLinks.create({ childId: 'c_maya' });
    expect(b.id).toBe(a.id);
    /* Maya's link is the demo friendLink (sq_demo), seeded the same way as mock/onboarding.js: one family already joined. */
    expect(a).toMatchObject({ id: 'sq_demo', status: 'open', joinedCount: 1, max: M.CONFIG.friendLinks.maxFamilies });
    expect(a.link).toContain(a.code);
    expect(a).not.toHaveProperty('joined');
    expect(await code(F.api.friendLinks.create({ childId: 'c_m1' }))).toBe('forbidden');
    await F.api.friendLinks.revoke(a.id); await F.api.friendLinks.revoke(a.id);
    expect((await F.api.friendLinks.mine()).find(q => q.id === a.id).status).toBe('revoked');
    expect((await F.api.friendLinks.create({ childId: 'c_maya' })).id).not.toBe(a.id);
  });
  it('referrals.mine reads the shared array shapes (familyReferrals, referralCredits)', async () => {
    const db = M.db(), fid = db.children.c_maya.familyId;
    db.familyReferrals = [{ id: 'r1', referrerFamilyId: fid, referredFamilyId: 'fam_x', via: 'invite', code: 'X', at: 1, status: 'credited' }, { id: 'r2', referrerFamilyId: fid, referredFamilyId: 'fam_y', via: 'friendLink', code: 'X', at: 2, status: 'pending' }];
    db.referralCredits = { [fid]: [{ id: 'cr1', referralId: 'r1', months: 1, left: 1, at: 1, status: 'available' }] };
    M.save();
    const r = await F.api.referrals.mine();
    expect(r).toMatchObject({ joined: 2, waiting: 1, earned: 1, available: 1 });   // joined counts pending ones too
    expect(r.link).toContain(r.code);
  });
  it('session summaries: other children by first name only, sessions the child missed are skipped', async () => {
    const db = M.db(), sid = Object.keys(db.sessionSummaries || {}).find(k => k.startsWith('orion_'));
    expect(sid).toBeTruthy();
    const other = Object.values(db.children).find(c => c.squadId === 'orion' && c.familyId !== db.children.c_maya.familyId);
    db.sessionSummaries[sid].forParents = `${other.firstName} gave a great example.`; M.save();
    const [s] = await F.api.reports.sessionSummaries('c_maya');
    expect(s.text).toBe(`${other.firstName} gave a great example.`);
    const d2 = M.db(); d2.attendance[sid] = { ...(d2.attendance[sid] || {}), c_maya: { attended: false } }; M.save();   // reads reload the db, so take it again
    expect((await F.api.reports.sessionSummaries('c_maya')).some(x => x.sessionId === sid)).toBe(false);
  });
  it('highlights: only the child’s own lines', async () => {
    const list = await F.api.reports.highlights('c_maya');
    expect(list.length).toBeGreaterThan(0);
    const all = Object.values(M.db().highlights).flat();
    for (const h of list) expect(all.find(x => x.text === h.text).childId).toBe('c_maya');
    expect(await code(F.api.reports.highlights('c_m1'))).toBe('forbidden');
  });
  it('best-reason card: consent each time, text from the server, same key gives the same card, consent recorded', async () => {
    const [rep] = await F.api.reports.list('c_maya');
    expect(await code(F.api.share.bestReasonCard({ childId: 'c_maya', reportId: rep.id, idempotencyKey: key() }))).toBe('invalid');
    const k = key();
    const a = await F.api.share.bestReasonCard({ childId: 'c_maya', reportId: rep.id, consent: true, idempotencyKey: k, text: 'injected' });
    const b = await F.api.share.bestReasonCard({ childId: 'c_maya', reportId: rep.id, consent: true, idempotencyKey: k });
    expect(b.id).toBe(a.id);
    expect(a.text).toBe(rep.bestReason.slice(0, M.CONFIG.share.maxChars));
    expect(a.firstName).toBeNull();
    const c = await F.api.share.bestReasonCard({ childId: 'c_maya', reportId: rep.id, consent: true, showName: true, idempotencyKey: key() });
    expect(c.firstName).toBe('Maya');
    const cs = await F.api.share.consents();
    expect(cs).toHaveLength(2);
    expect(M.db().shareConsents[0].policyVersion).toBe(M.CONFIG.policy.version);
  });
  it('family mode: validates input, the server judges, nothing is stored', async () => {
    const [q] = await F.api.familyMode.questions('c_maya');
    expect(await code(F.api.familyMode.judge({ childId: 'c_maya', questionKey: 'made up?', side: 'yes', text: 'because', who: 'child' }))).toBe('invalid');
    expect(await code(F.api.familyMode.judge({ childId: 'c_maya', questionKey: q.key, side: 'maybe', text: 'because', who: 'child' }))).toBe('invalid');
    const before = JSON.stringify(M.db());
    const v = await F.api.familyMode.judge({ childId: 'c_maya', questionKey: q.key, side: 'yes', text: 'Yes, because it helps people learn. For example my class did it last week.', who: 'parent' });
    expect(v.points).toBeGreaterThan(0);
    expect(JSON.stringify(M.db())).toBe(before);
  });
  it('watching: allowed only when every family opts in; voice only when all agree; counts only', async () => {
    let s = await F.api.observe.status('c_maya');
    expect(s.allowed).toBe(false);
    expect(JSON.stringify(s)).not.toMatch(/fam_m/);
    await F.api.observe.setOptIn({ childId: 'c_maya', watch: true, voice: false });
    s = await F.api.observe.status('c_maya');
    expect(s.mine.watch).toBe(true);
    M.observeAllOptIn('orion', true);
    await F.api.observe.setOptIn({ childId: 'c_maya', watch: true, voice: false });
    s = await F.api.observe.status('c_maya');
    expect(s.allowed).toBe(true);
    expect(s.voice).toBe(false);   // this family still said no to sound
    await F.api.observe.setOptIn({ childId: 'c_maya', watch: true, voice: true });
    expect((await F.api.observe.status('c_maya')).voice).toBe(s.families > 0 && M.db().squads.orion.type === 'squadlive');
  });
  it('parent course: lessons from config, complete is idempotent, unknown lessons refused', async () => {
    const id = M.CONFIG.parentCourse.modules[0].lessons[0].id;
    await F.api.course.complete(id); const p = await F.api.course.complete(id);
    expect(p.count).toBe(1);
    expect(p.total).toBe(M.CONFIG.parentCourse.modules.reduce((n, m) => n + m.lessons.length, 0));
    expect(await code(F.api.course.complete('nope'))).toBe('invalid');
  });
});

describe('junior helpers opt-in (per child, off by default)', () => {
  it('a parent says yes or no for each of their own children, and can withdraw', async () => {
    await F.api.auth.mockAs('parent');
    delete F.mock.db().juniorOptIns; F.mock.save();
    const list = await F.api.family.juniorHelpers();
    expect(list.map(x => x.childId).sort()).toEqual(['c_leo', 'c_maya']);
    expect(list.every(x => x.on === false)).toBe(true);
    const r = await F.api.family.setJuniorHelpers('c_maya', true);
    expect(r).toMatchObject({ childId: 'c_maya', on: true });
    expect(F.mock.db().juniorOptIns.fam_chen.c_maya.on).toBe(true);
    await F.api.family.setJuniorHelpers('c_maya', false);
    expect((await F.api.family.juniorHelpers()).find(x => x.childId === 'c_maya').on).toBe(false);
    expect(await F.api.family.setJuniorHelpers('c_m1', true).then(() => 'ok', e => e.code)).toBe('forbidden');   /* not their child */
    expect(await F.api.family.setJuniorHelpers('c_maya', 'yes').then(() => 'ok', e => e.code)).toBe('invalid');
  });
});
