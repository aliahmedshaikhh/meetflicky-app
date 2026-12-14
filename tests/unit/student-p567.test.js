/* Phases 5–7, children's side (mock/student.js): question vote, reasoning check, seasons, fallacy cards, highlights,
   catch-up, recap claiming, detective case, teens' certificate and portfolio, junior facilitator applications. */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F, M;
beforeEach(() => { F = load(['mock/student.js'], { url: 'http://localhost/student/' }).Flicky; M = F.mock; M.reset(); });
/* A made-up child added straight to the mock store (children.add was removed from the API). */
const addKid = (firstName, age) => {
  const db = M.db(), id = `c_t_${firstName.toLowerCase()}`, band = M.CONFIG.ageBands.find(b => age >= b.min && age <= b.max).id;
  db.children[id] = { id, familyId: 'fam_chen', firstName, age, ageBand: band, language: 'en', colour: '#8edb4f', world: 'creatures', costume: 'creatures', xp: 0, streak: 0, logic: null, character: null, week: 1, practiced: 0, squadId: null, promised: [], look: 'bright', sound: true };
  M.save(); return db.children[id];
};
const code = p => p.then(() => 'ok', e => e.code);
const TEEN = 'c_m19'; /* Zara, 15, squad Atlas (made up) */

describe('question vote', () => {
  it('a child sees only their own squad’s shortlist, from the age-banded bank', async () => {
    await F.api.auth.mockAs('c_maya');
    const sl = await F.api.questions.shortlist('orion');
    expect(sl.options.map(o => o.key)).toEqual(M.CONFIG.questionVote.bank['8-10'].slice(0, M.CONFIG.questionVote.options));
    expect(sl.closed).toBe(false);
    expect(await code(F.api.questions.shortlist('vega'))).toBe('forbidden');
    await F.api.auth.mockAs('c_leo');
    const older = await F.api.questions.shortlist('vega');
    expect(older.options[0].key).toBe(M.CONFIG.questionVote.bank['11-13'][0]);
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.questions.vote(sl.options[0].key))).toBe('forbidden');
  });
  it('one vote per child, changeable until it closes; only keys on the shortlist', async () => {
    await F.api.auth.mockAs('c_maya');
    const { options } = await F.api.questions.shortlist('orion');
    expect(await code(F.api.questions.vote('Should homework be banned?'))).toBe('invalid');
    expect(await F.api.questions.vote(options[2].key)).toEqual({ myVote: options[2].key, changed: false });
    expect(await F.api.questions.vote(options[1].key)).toEqual({ myVote: options[1].key, changed: true });
    expect(Object.keys(M.db().questionVotes.orion).filter(k => k === 'c_maya')).toHaveLength(1);
    expect((await F.api.questions.shortlist('orion')).myVote).toBe(options[1].key);
  });
  it('results are counts only, never who voted what; closing writes the winner to db.squadQuestion', async () => {
    await F.api.auth.mockAs('c_maya');
    const { options } = await F.api.questions.shortlist('orion');
    await F.api.questions.vote(options[1].key);
    const open = await F.api.questions.result('orion');
    expect(open).toEqual({ closed: false, total: 4, closesAt: expect.any(Number) });
    M.closeVote('orion');
    const r = await F.api.questions.result('orion');
    expect(r.closed).toBe(true);
    expect(r.options.map(o => o.votes)).toEqual([2, 2, 0]);
    expect(r.winner.key).toBe(options[0].key); /* a tie goes to the earlier option */
    expect(JSON.stringify(r)).not.toMatch(/c_m\d|c_maya/);
    expect(M.db().squadQuestion.orion).toMatchObject({ key: options[0].key, text: options[0].key });
    expect(await code(F.api.questions.vote(options[2].key))).toBe('invalid');
  });
  it('closes by itself once the closing time has passed', async () => {
    await F.api.auth.mockAs('c_leo');
    M.db().questionShortlist.vega.closesAt = Date.now() - 1000; M.save();
    const sl = await F.api.questions.shortlist('vega');
    expect(sl.closed).toBe(true);
    expect(sl.winner.key).toBe(sl.options[0].key);
    expect(M.db().squadQuestion.vega.key).toBe(sl.options[0].key);
  });
});

describe('reasoning check', () => {
  it('is due only in its weeks, items have no answers, and the server scores it once', async () => {
    await F.api.auth.mockAs('c_maya');
    expect((await F.api.reasoning.status()).due).toBeNull(); /* week 7 */
    M.openCheck('c_maya', 12);
    const st = await F.api.reasoning.status();
    expect(st.due.week).toBe(12);
    for (const i of st.due.items) expect(Object.keys(i).sort()).toEqual(['id', 'options', 'q']);
    expect(await code(F.api.reasoning.submit({ week: 12, answers: {} }))).toBe('invalid');
    expect((await F.api.reasoning.submit({ week: 1, answers: {} })).again).toBe(true); /* already taken: the first result */
    const items = M.CONFIG.reasoningCheck.items['8-10'];
    const answers = Object.fromEntries(items.map(i => [i.id, i.a]));
    const r = await F.api.reasoning.submit({ week: 12, answers, score: 99 });
    expect(r.score).toBe(items.length); /* the browser's score is ignored */
    expect(r.compare).toMatchObject({ from: { week: 1, score: 2 }, to: { week: 12, score: items.length }, change: items.length - 2 });
    const again = await F.api.reasoning.submit({ week: 12, answers: Object.fromEntries(items.map(i => [i.id, (i.a + 1) % i.o.length])) });
    expect(again).toMatchObject({ again: true, score: items.length });
    expect(M.db().reasoningChecks.c_maya.filter(x => x.week === 12)).toHaveLength(1);
    expect((await F.api.reasoning.status()).due).toBeNull();
  });
  it('a new child gets the week-1 check for their age band; parents can read results, other families cannot', async () => {
    await F.api.auth.mockAs('parent');
    const kid = addKid('Ivo', 15);
    expect(await code(F.api.reasoning.results('c_m1'))).toBe('forbidden');
    const res = await F.api.reasoning.results('c_maya');
    expect(res.checks[0]).toMatchObject({ week: 1, score: 2, outOf: 4 });
    expect(res.compare).toBeNull();
    await F.api.auth.mockAs(kid.id);
    const st = await F.api.reasoning.status();
    expect(st.due.week).toBe(1);
    expect(st.due.items.map(i => i.id)).toEqual(M.CONFIG.reasoningCheck.items['14-16'].map(i => i.id));
  });
});

describe('seasons, fallacy cards and highlights (data written by the live rounds)', () => {
  it('handle absent data', async () => {
    await F.api.auth.mockAs('c_maya');
    const saved = M.CONFIG.seasons, savedF = M.CONFIG.fallacies;
    delete M.CONFIG.seasons; delete M.CONFIG.fallacies;
    expect(await F.api.seasons.mine()).toBeNull();
    expect(await F.api.fallacies.collection()).toEqual([]);
    expect(await F.api.highlights.recent()).toEqual([]);
    M.CONFIG.seasons = saved; M.CONFIG.fallacies = savedF;
  });
  it('season: week x of 12, the squad’s rank, and the finale', async () => {
    await F.api.auth.mockAs('c_maya');
    const saved = M.CONFIG.seasons, from = Date.now() - 15 * 864e5;
    M.CONFIG.seasons = [{ id: 's_test', name: 'Spring season', from: new Date(from).toISOString().slice(0, 10), to: new Date(from + 83 * 864e5).toISOString().slice(0, 10), weeks: 12, finale: { date: new Date(from + 84 * 864e5).toISOString().slice(0, 10) } }];
    M.db().seasonStandings = { s_test: { squads: { orion: 120, kestra: 200, pip: 90 } } };
    const s = await F.api.seasons.mine();
    expect(s).toMatchObject({ id: 's_test', week: 3, weeks: 12, started: true, squad: { id: 'orion', rank: 2, of: 3, points: 120 } });
    expect(s.top.map(t => t.name)).toEqual(['Kestra', 'Orion', 'Pip']);
    expect(s.finale.at).toBeGreaterThan(Date.now());
    M.CONFIG.seasons = saved;
  });
  it('fallacy cards: collected in full, locked ones as a hint only', async () => {
    await F.api.auth.mockAs('c_maya');
    const saved = M.CONFIG.fallacies;
    M.CONFIG.fallacies = [{ id: 'f1', name: 'Ad hominem', kidName: 'The Name-Caller', example: 'You’re wrong because you’re short.', hint: 'Attacks the person' }, { id: 'f2', name: 'Bandwagon', kidName: 'Everyone’s Doing It', example: 'x', hint: 'Lots of people' }];
    M.db().fallacyCards = { c_maya: [{ id: 'f1', at: 1, sessionId: 'orion_x' }, { id: 'f1', at: 2, sessionId: 'orion_y' }], c_m1: [{ id: 'f2', at: 1 }] };
    const list = await F.api.fallacies.collection();
    expect(list[0]).toMatchObject({ id: 'f1', have: true, kidName: 'The Name-Caller', count: 2 });
    expect(list[1]).toEqual({ id: 'f2', have: false, em: null, hint: 'Lots of people' });
    M.CONFIG.fallacies = saved;
  });
  it('highlights: own squad, last 7 days, first name and text only', async () => {
    await F.api.auth.mockAs('c_maya');
    const ymd = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), old = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    M.db().highlights = {
      [`orion_${ymd}`]: [{ feedId: 'f1', childId: 'c_m1', firstName: 'Kavya', text: 'Because pets teach care.', rubric: 'reason' }],
      [`orion_${old}`]: [{ feedId: 'f2', firstName: 'Hugo', text: 'Old one', rubric: 'reason' }],
      [`vega_${ymd}`]: [{ feedId: 'f3', firstName: 'Ravi', text: 'Other squad', rubric: 'reason' }],
    };
    const h = await F.api.highlights.recent();
    expect(h).toHaveLength(1);
    expect(h[0].items).toEqual([{ firstName: 'Kavya', mine: false, text: 'Because pets teach care.', rubric: 'reason' }]);
    expect(JSON.stringify(h)).not.toMatch(/nickname|childId|c_m1/);
  });
});

describe('catch-up and recap', () => {
  it('missed sessions carry the id for ladder/?catchup=', async () => {
    await F.api.auth.mockAs('c_maya');
    const missed = await F.api.sessions.missed();
    expect(missed.length).toBeGreaterThan(0);
    for (const m of missed) { expect(m.id).toMatch(/^orion_\d{4}-\d{2}-\d{2}$/); expect(m.at).toBeLessThan(Date.now()); }
    const hist = await F.api.sessions.history();
    expect(hist.attended.find(a => !a.came).id).toBe(missed[0].id);
  });
  it('claiming a recap awards XP once on the server', async () => {
    await F.api.auth.mockAs('c_maya');
    const db = M.db(), xp0 = db.children.c_maya.xp, x = M.CONFIG.xp;
    db.sessionResults.c_maya = { sessionId: 'orion_demo', live: true, claimed: false, at: Date.now(), earned: 4, stepFrom: 2, stepTo: 1, steps: 6 }; M.save();
    const a = await F.api.sessions.claimRecap();
    expect(a).toMatchObject({ claimed: true, xp: x.recapBase + 4 * x.recapPerZap, again: false, xpTotal: xp0 + x.recapBase + 4 * x.recapPerZap });
    const b = await F.api.sessions.claimRecap();
    expect(b).toMatchObject({ again: true, xpTotal: a.xpTotal });
    expect(M.db().children.c_maya.xp).toBe(a.xpTotal);
    expect(await code(F.api.sessions.claimRecap('c_leo'))).toBe('forbidden');
  });
});

describe('weekly detective case', () => {
  it('comes without answers, is scored on the server once, and awards XP from config', async () => {
    await F.api.auth.mockAs('c_maya');
    const k = await F.api.cases.current();
    expect(M.CONFIG.detectiveCases.bank.find(b => b.id === k.id).bands).toContain('8-10');
    expect(JSON.stringify(k)).not.toMatch(/"trust"|"points"|"answer"|"why"|"explain"/);
    expect(k.done).toBeNull();
    const bank = M.CONFIG.detectiveCases.bank.find(b => b.id === k.id);
    expect(await code(F.api.cases.submit({ caseId: k.id, trust: {}, links: {}, verdict: bank.answer, best: bank.best }))).toBe('invalid');
    const trust = Object.fromEntries(bank.clues.map(c => [c.id, c.trust])), links = Object.fromEntries(bank.clues.map(c => [c.id, c.points]));
    const xp0 = M.db().children.c_maya.xp, p = M.CONFIG.detectiveCases.points;
    const r = await F.api.cases.submit({ caseId: k.id, trust, links, verdict: bank.answer, best: bank.best, xp: 9999 });
    const max = bank.clues.length * (p.trust + p.link) + p.verdict + p.best;
    expect(r).toMatchObject({ points: max, max, xp: max * M.CONFIG.detectiveCases.xpPerPoint });
    expect(M.db().children.c_maya.xp).toBe(xp0 + r.xp);
    const again = await F.api.cases.submit({ caseId: k.id, trust, links, verdict: bank.answer, best: bank.best });
    expect(again.again).toBe(true);
    expect(M.db().children.c_maya.xp).toBe(xp0 + r.xp);
    expect((await F.api.cases.current()).done.points).toBe(max);
    await F.api.auth.mockAs(TEEN);
    const t = await F.api.cases.current();
    expect(M.CONFIG.detectiveCases.bank.find(b => b.id === t.id).bands).toContain('14-16');
  });
});

describe('teens: certificate, portfolio and junior facilitators', () => {
  it('only 14–16 year-olds', async () => {
    await F.api.auth.mockAs('c_leo');
    expect(await code(F.api.teens.certificate())).toBe('forbidden');
    expect(await code(F.api.teens.portfolio())).toBe('forbidden');
    expect(await code(F.api.juniors.apply({ why: 'I love helping younger kids think things through', strengths: ['listening'], agree: true }))).toBe('forbidden');
  });
  it('certificate requirements come from config and it is recorded once when all are met', async () => {
    await F.api.auth.mockAs(TEEN);
    const cfg = M.CONFIG.certificate;
    const c1 = await F.api.teens.certificate();
    expect(c1.earned).toBe(false);
    expect(c1.requirements.map(r => [r.id, r.need])).toEqual([['sessions', cfg.sessions], ['logic', cfg.logic], ['character', cfg.character], ['check', cfg.checkGain]]);
    expect(c1.requirements.find(r => r.id === 'check').have).toBeNull();
    const db = M.db(); db.children[TEEN].logic = cfg.logic; db.children[TEEN].character = cfg.character + 5;
    db.reasoningChecks[TEEN].push({ week: 12, score: 4, outOf: 4, parts: { reason: { got: 1, of: 1 }, example: { got: 1, of: 1 }, weak: { got: 1, of: 1 }, follows: { got: 1, of: 1 } }, at: Date.now() }); M.save();
    const c2 = await F.api.teens.certificate();
    expect(c2.earned).toBe(true);
    expect(c2.ref).toMatch(/^FL-C-\d{4}$/);
    expect((await F.api.teens.certificate()).ref).toBe(c2.ref);
  });
  it('portfolio holds only the teen’s own words', async () => {
    await F.api.auth.mockAs(TEEN);
    const p = await F.api.teens.portfolio();
    expect(p.best.length).toBeGreaterThan(0);
    expect(p.turns.length).toBeGreaterThan(0);
    expect(JSON.stringify(p)).not.toMatch(/nickname|childId|c_m\d/);
  });
  it('junior application: validated, one open at a time, waits for a parent', async () => {
    await F.api.auth.mockAs(TEEN);
    expect(await code(F.api.juniors.apply({ why: 'short', strengths: ['listening'], agree: true }))).toBe('invalid');
    expect(await code(F.api.juniors.apply({ why: 'I like helping younger kids find good reasons', strengths: ['bossing'], agree: true }))).toBe('invalid');
    expect(await code(F.api.juniors.apply({ why: 'I like helping younger kids find good reasons', strengths: ['listening'] }))).toBe('invalid');
    const a = await F.api.juniors.apply({ why: 'I like helping younger kids find good reasons', strengths: ['listening', 'patience'], agree: true });
    expect(a).toMatchObject({ status: 'pending_parent', parentApproval: { status: 'pending' } });
    expect(a.ref).toMatch(/^FL-J-\d{4}$/);
    const b = await F.api.juniors.apply({ why: 'Another go at applying with more words here', strengths: ['fairness'], agree: true });
    expect(b).toMatchObject({ id: a.id, again: true });
    expect(M.db().juniorApplications.filter(x => x.childId === TEEN)).toHaveLength(1);
    /* A parent from another family can't decide; the child's family can (made-up guardian for this test). */
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.juniors.parentDecide(a.id, true))).toBe('forbidden');
    expect((await F.api.juniors.list()).length).toBe(0);
  });
  it('a parent approves their own teen’s application, which then waits for staff', async () => {
    await F.api.auth.mockAs('parent');
    const kid = addKid('Noa', 15);
    M.db().history[kid.id] = { weeks: [], best: [], attended: [], attendedTotal: M.CONFIG.juniors.minSessions }; M.save();
    await F.api.auth.mockAs(kid.id);
    const a = await F.api.juniors.apply({ why: 'I want to help younger children give reasons', strengths: ['explaining'], agree: true });
    await F.api.auth.mockAs('parent');
    expect((await F.api.juniors.list()).map(x => x.id)).toEqual([a.id]);
    const d = await F.api.juniors.parentDecide(a.id, true);
    expect(d).toMatchObject({ status: 'pending_staff', parentApproval: { status: 'approved', by: 'u_wei' } });
    expect((await F.api.juniors.parentDecide(a.id, false)).again).toBe(true);
  });
});
