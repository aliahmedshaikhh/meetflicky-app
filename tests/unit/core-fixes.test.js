/* Final review, Core group: safety filter (S1–S3), old functions removed (S4, S6), sign-in lockouts and two-step
   challenges (S5), names and allow-lists (S7, S8), staff limits in the engine (S10), Catch Flick and no-show (S11, P2),
   question per age band (P8), school hours (P9), the Arabic heading font (P12). */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let W, F, M, Ev;
beforeEach(() => { W = load(['mock/student.js']); F = W.Flicky; M = F.mock; Ev = W.FlickyLive; M.reset(); });
const code = p => p.then(() => 'ok', e => e.code);
const MIN = 6e4;

describe('S1: the safety filter can’t be got round', () => {
  const MUST = ['call 050,123,4567', 'call 050/123/4567', 'my num 050_123_4567', 'ring 050:123:4567', '０５０１２３４５６７', '0five5one2three4five', 'zero five zero one two three four',
    'you are ѕtupid', 'ur stup1d', 'i will k1ll you', 'you are s t u p i d', 'you are s.t.u.p.i.d', 'you are stu​pid', 'you are stu­pid', 'yоu аre dumb',
    'kill my self', 'i want to d1e', 'k y s', 'kys', 'kms', 'i want to end it all', 'kill urself',
    'maya at gmail dot com', 'maya (at) gmail (dot) com', 'snap: maya12', 'discord maya#1234', 'insta = coolkid', 'where do u live', 'what school do u go to',
    'رقمي ٠٥٠/١٢٣/٤٥٦٧', 'صفر خمسة صفر واحد اثنين ثلاثة أربعة', 'أقتل‌ نفسي', 'je veux m0urir', 't’habites où', 'aku pengen m4ti', 'nomor aku 0812-3456-7890', 'kamu b o d o h'];
  const SAFE = ['I killed it at football', 'My school is 5 kms away', 'In 2019 and 2020 we had less homework', 'TikTok wastes time because kids scroll all night',
    'It is 4:30 now', 'u r right because kids need rest', 'Ya, karena PR itu penting', 'Il faut continuer', 'This homework is killing me lol'];
  it('catches every reviewer variant, in all four languages', () => {
    const missed = MUST.filter(t => !Ev.flick.safety(t, M.CONFIG).flag);
    expect(missed).toEqual([]);
  });
  it('self-harm spellings are urgent and hidden', () => {
    for (const t of ['kill my self', 'i want to d1e', 'kms', 'i want to end it all']) { const s = Ev.flick.safety(t, M.CONFIG); expect(s.kinds).toContain('selfHarm'); expect(s.hidden).toBe(true); expect(s.priority).toBe('urgent'); }
  });
  it('keeps false alarms down', () => {
    expect(SAFE.filter(t => Ev.flick.safety(t, M.CONFIG).flag)).toEqual([]);
  });
  it('a phone number sent over several lines is caught on the line that completes it', () => {
    const S = (t, recent) => Ev.flick.safety(t, M.CONFIG, { recent });
    expect(S('050', []).flag).toBe(false);
    expect(S('4567', ['050', '123'])).toMatchObject({ flag: true, hidden: true, what: ['phone'] });
    expect(S('because kids need rest', ['050', '123']).flag).toBe(false);
  });
  it('the room remembers a child’s last lines on the server, and never shows them', () => {
    const t0 = Date.now() - MIN, st0 = Ev.create({ id: 'orion_demo', squad: { id: 'orion', name: 'Orion', type: 'playground', max: 8 }, startsAt: t0, minutes: 30, question: 'Should homework be banned?',
      members: [{ id: 'c_maya', firstName: 'Maya', colour: '#000', step: null, age: 10 }], facilitator: null }, M.CONFIG);
    let st = Ev.apply(st0, { type: 'join' }, { role: 'child', childId: 'c_maya' }, t0, M.CONFIG).state;
    st = Ev.tick(st, t0 + 1000, M.CONFIG).state;
    st = Ev.apply(st, { type: 'nextRound' }, { role: 'system' }, t0 + 2000, M.CONFIG).state;
    for (const [i, t] of ['050', '123'].entries()) st = Ev.apply(st, { type: 'say', text: t }, { role: 'child', childId: 'c_maya' }, t0 + 3000 + i * 1000, M.CONFIG).state;
    const out = Ev.apply(st, { type: 'say', text: '4567' }, { role: 'child', childId: 'c_maya' }, t0 + 6000, M.CONFIG);
    expect(out.state.flags.some(f => f.childId === 'c_maya' && f.kinds.includes('personalInfo'))).toBe(true);
    expect(JSON.stringify(Ev.view(out.state, { role: 'child', childId: 'c_maya' }))).not.toContain('"recent"');
  });
});

describe('S2: the AI can only add a flag or hide more', () => {
  it('priority comes from config and self-harm is always hidden, whatever the model says', () => {
    const t0 = Date.now() - MIN, cfg = M.CONFIG;
    let st = Ev.create({ id: 'x_demo', squad: { id: 'orion', name: 'Orion', type: 'playground', max: 8 }, startsAt: t0, minutes: 30, question: 'Q',
      members: [{ id: 'c_maya', firstName: 'Maya', colour: '#000', step: null, age: 10 }], facilitator: null }, cfg);
    st = Ev.apply(st, { type: 'join' }, { role: 'child', childId: 'c_maya' }, t0, cfg).state;
    st = Ev.tick(st, t0 + 1000, cfg).state;
    st = Ev.apply(st, { type: 'nextRound' }, { role: 'system' }, t0 + 2000, cfg).state;
    const ctx = { judge: () => ({ rubric: 'reason', reason: true, safety: { flag: true, kind: 'selfHarm', priority: 'low', hidden: false } }) };
    const out = Ev.apply(st, { type: 'say', text: 'Homework is fine because practice helps' }, { role: 'child', childId: 'c_maya' }, t0 + 3000, cfg, ctx);
    const f = out.state.flags.at(-1), line = out.state.feed.filter(x => x.kind === 'reason').at(-1);
    expect(f.priority).toBe('urgent');
    expect(line.hidden).toBe(true);
    expect(line.text).toBe('');
  });
});

describe('S3: a child’s report can only be linked by that child, refs are not guessable', () => {
  it('links only the same child’s record and never lowers its priority', () => {
    const db = M.db(); db.safety = [{ id: 's1', ref: 'FL-S-AAAA', by: 'c_m1', source: 'child', priority: 'urgent', status: 'open', childIds: ['c_m1'] }]; M.save();
    const st = { id: 'orion_demo', squadId: 'orion', plan: 'playground', feed: [], flags: [
      { id: 'fl1', at: Date.now(), source: 'child', childId: 'c_maya', kinds: ['other'], priority: 'medium', reportRef: 'FL-S-AAAA' },
      { id: 'fl2', at: Date.now(), source: 'child', childId: 'c_m1', kinds: ['other'], priority: 'medium', reportRef: 'FL-S-AAAA' }] };
    M.toSafeguarding(st, [{ type: 'flag', flagId: 'fl1', source: 'child' }, { type: 'flag', flagId: 'fl2', source: 'child' }]);
    const after = M.reload().safety, own = after.find(x => x.id === 's1');
    expect(own.priority).toBe('urgent');                 // not lowered by c_m1’s own medium flag
    expect(own.sessionId).toBe('orion_demo');            // linked by its own child
    const other = after.find(x => x.flickFlagId === 'fl1'); // Maya can’t re-point c_m1’s report: hers is a new record
    expect(other.ref).toMatch(/^FL-S-[A-Z2-9]{8}$/);
    expect(new Set(Array.from({ length: 50 }, () => M.safetyRef())).size).toBe(50);
  });
});

describe('S4 and S6: old core functions are gone', () => {
  it('no family.create, children.add/remove, family.exportData, sessions.saveResult/claimResult', () => {
    expect(F.api.family.create).toBeUndefined(); expect(F.api.family.exportData).toBeUndefined();
    expect(F.api.children.add).toBeUndefined(); expect(F.api.children.remove).toBeUndefined();
    expect(F.api.sessions.saveResult).toBeUndefined(); expect(F.api.sessions.claimResult).toBeUndefined();
  });
  it('family.get has no code; plan, age, squad and XP can’t be set from a browser', async () => {
    await F.api.auth.mockAs('parent');
    expect(await F.api.family.get()).not.toHaveProperty('code');
    expect(F.api.family.update).toBe(undefined); /* the plan changes through billing.changePlan only */
    for (const p of [{ age: 15 }, { squadId: 'atlas' }, { xp: 9999 }]) expect(await code(F.api.children.update('c_maya', p))).toBe('forbidden');
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.children.update('c_maya', { xp: 9999 }))).toBe('forbidden');
  });
  it('the onboarding puzzle is checked on the server and gives XP once', async () => {
    await F.api.auth.mockAs('c_maya');
    expect((await F.api.config.get()).puzzles.onboarding.answer).toBeUndefined();
    const xp0 = M.db().children.c_maya.xp;
    expect(await F.api.children.puzzleAnswer({ childId: 'c_maya', puzzleId: 'onboarding', answer: 0 })).toEqual({ correct: false, xp: 0 });
    const r = await F.api.children.puzzleAnswer({ childId: 'c_maya', puzzleId: 'onboarding', answer: 1 });
    expect(r).toEqual({ correct: true, xp: M.CONFIG.xp.puzzleRetry });
    expect((await F.api.children.puzzleAnswer({ childId: 'c_maya', puzzleId: 'onboarding', answer: 1 })).xp).toBe(0);
    expect(M.db().children.c_maya.xp).toBe(xp0 + M.CONFIG.xp.puzzleRetry);
  });
});

describe('S5: lockouts and two-step challenges', () => {
  it('wrong codes for one family lock that family’s sign-in', async () => {
    const n = M.CONFIG.limits.codeTries;
    for (let i = 0; i < n; i++) await F.api.auth.childSignIn('000000', 'c_maya').catch(() => {});
    expect(await code(F.api.auth.childSignIn('246810', 'c_maya'))).toBe('locked');
    M.db().codeTries = { [`fam:fam_chen`]: M.db().codeTries['fam:fam_chen'] }; M.save(); // a new device: the family stays locked
    expect(await code(F.api.auth.familyChildren('246810'))).toBe('locked');
  });
  it('verify2fa needs the challenge from verifyLink, not a user id', async () => {
    expect(await code(F.api.auth.verify2fa('u_grace', '123456'))).toBe('invalid');
    const { mockToken } = await F.api.auth.emailLink(M.db().users.u_owner.email);
    const r = await F.api.auth.verifyLink(mockToken);
    expect(r.needs2fa).toBe(true); expect(r.userId).toBeUndefined();
    expect((await F.api.auth.verify2fa(r.challenge, '123456')).userId).toBe('u_owner');
    expect(await code(F.api.auth.verify2fa(r.challenge, '123456'))).toBe('invalid'); // used once
  });
});

describe('S7 and S8: names and allow-lists', () => {
  it('names: letters, marks, apostrophe, space, hyphen; length from config', async () => {
    expect(M.validName('Zoë O’Brien-Smith')).toBeTruthy(); expect(M.validName('مريم')).toBeTruthy();
    for (const bad of ['<img src=x onerror=alert(1)>', 'a"b', '   ', 'x'.repeat(M.CONFIG.limits.nameMax + 1), '123']) expect(M.validName(bad)).toBeNull();
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.profile.update({ firstName: '<b>Wei</b>' }))).toBe('invalid');
    expect(await code(F.api.children.update('c_maya', { firstName: 'M'.repeat(M.CONFIG.limits.childNameMax + 1) }))).toBe('invalid');
  });
  it('colour, world, costume and look must be on config’s lists', async () => {
    await F.api.auth.mockAs('c_maya');
    for (const p of [{ colour: 'red;background:url(x)' }, { world: 'evil' }, { costume: 'nope' }, { look: 'x' }]) {
      expect(await code(F.api.children.update('c_maya', p))).toBe('invalid');
      expect(await code(F.api.profile.update(p))).toBe('invalid');
    }
    expect((await F.api.profile.update({ colour: M.CONFIG.colours[1], world: 'club', look: 'cool' })).colour).toBe(M.CONFIG.colours[1]);
  });
});

describe('S10, S11, P2: staff limits, Catch Flick and no-shows live in the engine', () => {
  const room = (cfg, plan = 'squadlive', t0 = Date.now() - MIN) => Ev.create({ id: 'orion_demo', squad: { id: 'orion', name: 'Orion', type: plan, max: 8 }, startsAt: t0, minutes: 30, question: 'Should homework be banned?', questionKey: 'Should homework be banned?',
    members: ['c_maya', 'c_m1'].map(id => ({ id, firstName: id, colour: '#000', step: null, age: 10 })), facilitator: plan === 'squadlive' ? { userId: 'u_grace', firstName: 'Grace' } : null }, cfg);
  it('observing staff may only flag and end; supervisors as config.supervision.can', () => {
    const cfg = M.fullConfig(), st = room(cfg);
    expect(() => Ev.apply(st, { type: 'start' }, { role: 'admin', userId: 'u_owner', staffRole: 'owner' }, Date.now(), cfg)).toThrow();
    expect(Ev.staffMay({ role: 'admin', staffRole: 'supervisor' }, 'pause', cfg)).toBe(true);
    expect(Ev.staffMay({ role: 'admin', staffRole: 'owner' }, 'pause', cfg)).toBe(false);
    expect(Ev.staffMay({ role: 'admin', staffRole: 'owner' }, 'flag', cfg)).toBe(true);
  });
  it('the room reads the full config: Catch Flick has its flaw, among the options; a miss never says which flaw is right', () => {
    const cfg = M.fullConfig(); let st = room(cfg); const t = Date.now();
    st = Ev.apply(st, { type: 'join' }, { role: 'child', childId: 'c_maya' }, t, cfg).state;
    st = Ev.apply(st, { type: 'start' }, { role: 'system' }, t, cfg).state;
    while (st.round < 3) st = Ev.apply(st, { type: 'nextRound' }, { role: 'system' }, t, cfg).state; /* round 4, Catch Flick */
    st = Ev.apply(st, { type: 'startCatch' }, { role: 'system' }, t, cfg).state;
    expect(st.catch.flaw).toBeTruthy(); expect(st.catch.options).toContain(st.catch.flaw);
    const wrong = st.catch.options.find(x => x !== st.catch.flaw);
    st = Ev.apply(st, { type: 'catch', flaw: wrong, text: 'The reason does not match the answer at all' }, { role: 'child', childId: 'c_maya' }, t, cfg).state;
    const miss = st.feed.find(f => f.kind === 'catchMiss'); expect(miss).toBeTruthy(); expect(miss).not.toHaveProperty('rightFlaw');
  });
  it('the stripped config pages get can’t open Catch Flick (no answer key in the browser)', async () => {
    const cfg = await F.api.config.get(); let st = room(cfg); const t = Date.now();
    st = Ev.apply(st, { type: 'start' }, { role: 'system' }, t, cfg).state;
    while (st.round < 3) st = Ev.apply(st, { type: 'nextRound' }, { role: 'system' }, t, cfg).state;
    expect(() => Ev.apply(st, { type: 'startCatch' }, { role: 'system' }, t, cfg)).toThrow();
  });
  it('a Facilitated room with no facilitator after config.live.facilitatorNoShowMinutes is run by Flick in text, and flagged', () => {
    const cfg = M.fullConfig(), t0 = Date.now(); let st = room(cfg, 'squadlive', t0);
    expect(Ev.tick(st, t0 + (cfg.live.facilitatorNoShowMinutes - 1) * MIN, cfg).state.status).toBe('waiting');
    const out = Ev.tick(st, t0 + cfg.live.facilitatorNoShowMinutes * MIN, cfg);
    expect(out.state).toMatchObject({ status: 'live', mode: 'text', plan: 'playground' });
    expect(out.state.noShow).toBeTruthy();
    expect(out.state.flags.some(f => f.kinds.includes('noFacilitator'))).toBe(true);
  });
});

describe('P8, P9: questions per age band and school hours', () => {
  it('teens never get the children’s default question', () => {
    const db = M.db(); delete db.squadQuestion?.atlas;
    expect(M.questionOf(db, 'atlas').key).toBe(M.CONFIG.live.defaultQuestions['14-16']);
    expect(M.questionOf(db, 'atlas').key).not.toBe(M.CONFIG.live.defaultQuestions['8-10']);
  });
  it('slots in school hours are marked (never hidden), and no seed squad meets in school hours', () => {
    const t = { ...M.db().squads.atlas, days: [3], time: '11:00' };
    const xs = M.slots(t, 3); expect(xs).toHaveLength(3); expect(xs.every(x => x.schoolHours === true)).toBe(true);
    expect(M.slots({ ...t, time: '17:00' }, 3).some(x => x.schoolHours)).toBe(false);
    for (const tr of Object.values(M.db().squads)) for (const x of M.slots(tr, 4)) { expect(x.schoolHours).toBeUndefined(); expect(M.inSchoolHours(x.at, tr.tz, tr.ageBand, M.CONFIG.plans[tr.type].minutes)).toBe(false); }
  });
});

describe('Flick quality: the held-out set is big enough and passes', () => {
  it('flickQuality().holdout.passed, with at least config.flick.minHoldoutSamples samples', async () => {
    const w = load(['mock/flick-eval.js']); w.Flicky.mock.reset(); await w.Flicky.api.auth.mockAs('owner');
    const q = await w.Flicky.api.admin.flickQuality();
    expect(q.holdout.samples).toBeGreaterThanOrEqual(w.Flicky.mock.CONFIG.flick.minHoldoutSamples);
    expect(q.holdout).toMatchObject({ enough: true, passed: true });
  });
});

describe('P12: the Arabic heading font is loaded', () => {
  it('Arabic pages request Baloo Bhaijaan 2', () => {
    const w = load([], { lang: 'ar' });
    expect([...w.document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href.includes('Baloo+Bhaijaan+2'))).toBe(true);
  });
});
