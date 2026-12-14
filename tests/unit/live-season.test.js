/* Phase 6 and 7 in the mock backend (mock/live.js): session plans, the question per squad, squad vs squad and finale
   sessions, seasons and standings, catch-up rooms, replays and Fallacy cards. Permissions and privacy first. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { load } from './load.js';

let w, F, M, Eng, cfg, rooms;
const day = 864e5;
beforeEach(() => { w = load(['mock/student.js', 'mock/ladder.js'], { url: 'http://localhost/ladder/' }); F = w.Flicky; M = F.mock; M.reset(); Eng = w.FlickyLive; cfg = M.CONFIG; rooms = []; });
afterEach(() => { rooms.forEach(r => r.leave()); });
const code = p => p.then(() => 'ok', e => e.code);
const as = who => F.api.auth.mockAs(who);
const C = id => ({ role: 'child', childId: id });
const BOTH = 'Yes because kids need time to rest, for example my brother was so tired last week';
/* Plays a room from its real setup: everyone listed joins, one line each in round 2, then it ends. */
function play(id, { say = {}, fac } = {}) {
  let st = Eng.create(M._live.setupFor(id), cfg), t = Date.now();
  const run = (cmd, a) => { t += 1000; st = Eng.apply(st, cmd, a, t, cfg).state; };
  for (const cid of Object.keys(say)) run({ type: 'join' }, C(cid));
  const staff = fac ? { role: 'facilitator', userId: fac } : { role: 'admin', userId: 'u_owner', staffRole: 'owner' };
  if (st.plan === 'squadlive') { run({ type: 'start' }, staff); run({ type: 'nextRound' }, staff); }
  else { st = Eng.tick(st, Math.max(t, st.startsAt) + 1, cfg).state; t = Math.max(t, st.startsAt) + 1; st = Eng.tick(st, st.roundEndsAt + 1, cfg).state; t = st.roundStartedAt; }
  for (const [cid, text] of Object.entries(say)) run({ type: 'say', text }, C(cid));
  run({ type: 'end' }, staff);
  return st;
}
/* A past session of the squad, inside the catch-up window, that the child missed. */
function missed(squadId, childId, daysAgo = 3) {
  const db = M.reload(), t = db.squads[squadId], mins = cfg.plans[t.type].minutes;
  const x = M.slots(t, 8, Date.now() - daysAgo * day).find(s => s.at + mins * 6e4 < Date.now());
  const id = `${squadId}_${x.ymd}`;
  db.attendance = db.attendance || {}; db.attendance[id] = { ...(db.attendance[id] || {}), [childId]: { attended: false, minutes: 0, late: false } }; M.save();
  return id;
}

describe('the Ladder and the scores a session leaves', () => {
  it('reads db.ladder when it opens, writes it back when it ends, and stores Logic and Character per child', () => {
    const id = M.demoSession('orion', { inMinutes: 0 });
    const setup = M._live.setupFor(id);
    expect(setup.members.find(m => m.id === 'c_maya').step).toBe(M.db().ladder.orion.c_maya);
    expect(setup.members.find(m => m.id === 'c_m6')).toBe(undefined); /* another squad */
    const st = play(id, { say: { c_maya: 'I am not sure, but kids need rest, for example my brother was so tired last week' }, fac: 'u_grace' });
    M._live.finish(st); M._live.finish(st);
    const db = M.reload(), steps = Object.values(db.ladder.orion).sort((a, b) => a - b);
    expect(steps).toEqual(steps.map((_, i) => i + 1));
    expect(db.sessionScores.c_maya).toHaveLength(1);
    expect(db.sessionScores.c_maya[0]).toMatchObject({ sessionId: id, logic: 3, character: 1, characterPoints: { honesty: 1, fairness: 0, humility: 0, kindness: 0 } });
    expect(db.sessionResults.c_maya).toMatchObject({ stepFrom: 4, logic: 3, character: 1, ladderCounts: true });
    expect(db.sessionResults.c_maya.ladder.map(x => x.step)).toEqual(steps);
    expect(JSON.stringify(db.sessionResults.c_maya)).not.toMatch(/"row|seats|startRow/);
  });
});

describe('the question per squad', () => {
  it('setupFor reads db.squadQuestion first, then db.currentQuestion', () => {
    const db = M.reload(); db.squadQuestion = { atlas: { key: 'Should teens have a curfew?', text: 'Should teens have a curfew?' } }; M.save();
    M.demoSession('atlas', { inMinutes: 1 }); M.demoSession('orion', { inMinutes: 1 });
    expect(M._live.setupFor('atlas_demo').questionKey).toBe('Should teens have a curfew?');
    expect(M._live.setupFor('orion_demo').questionKey).toBe(M.db().currentQuestion);
  });
});

describe('session plans: bonus moments and the debate format', () => {
  it('the squad’s facilitator or programme staff choose; debates only for 14–16', async () => {
    const id = M.demoSession('orion', { inMinutes: 5 });
    await as('c_maya'); expect(await code(F.api.live.configure({ sessionId: id, bonus: [] }))).toBe('forbidden');
    await as('u_amara'); expect(await code(F.api.live.configure({ sessionId: id, bonus: [] }))).toBe('forbidden');
    await as('facilitator');
    expect(await code(F.api.live.configure({ sessionId: id, bonus: ['nope'] }))).toBe('invalid');
    expect(await code(F.api.live.configure({ sessionId: id, format: 'debate' }))).toBe('invalid');
    expect(await F.api.live.configure({ sessionId: id, bonus: ['steelman'] })).toMatchObject({ bonus: ['steelman'], format: 'rounds' });
    expect(M._live.setupFor(id).bonus).toEqual(['steelman']);
    await F.api.live.configure({ squadId: 'atlas', format: 'debate' });
    M.demoSession('atlas', { inMinutes: 5 });
    expect(M._live.setupFor('atlas_demo').format).toBe('debate');
    expect(M._live.setupFor('atlas_demo').valuesPack).toBe('akhlaq');
    await as('c_maya'); expect(await F.api.live.plan(id)).toMatchObject({ bonus: ['steelman'], valuesPack: 'fairPlay', canDebate: false });
  });
});

describe('squad vs squad and finales', () => {
  it('only owner or programme staff create one, for squads of one band and language; safe to retry', async () => {
    const at = Date.now() + 2 * day;
    await as('parent'); expect(await code(F.api.live.createSpecial({ kind: 'versus', squadIds: ['orion', 'kestra'], startsAt: at }))).toBe('forbidden');
    await as('programme');
    expect(await code(F.api.live.createSpecial({ kind: 'versus', squadIds: ['orion', 'vega'], startsAt: at }))).toBe('invalid');
    expect(await code(F.api.live.createSpecial({ kind: 'versus', squadIds: ['orion'], startsAt: at }))).toBe('invalid');
    const a = await F.api.live.createSpecial({ kind: 'versus', squadIds: ['orion', 'kestra'], startsAt: at, key: 'k1' });
    const b = await F.api.live.createSpecial({ kind: 'versus', squadIds: ['orion', 'kestra'], startsAt: at, key: 'k1' });
    expect(b.id).toBe(a.id);
    const fin = await F.api.live.createSpecial({ kind: 'finale', squadIds: ['orion', 'kestra'], startsAt: at });
    expect(fin.seasonId).toBe(cfg.seasons[0].id);
    await as('c_maya'); expect((await F.api.live.specials()).map(x => x.id)).toContain(a.id);
    expect((await F.api.sessions.upcoming('c_maya', 20)).some(x => x.id === a.id && x.kind === 'versus')).toBe(true);
    await as('c_leo'); expect(await F.api.live.specials()).toEqual([]);
  });

  it('children of both squads join one room, by first name only; others can’t', async () => {
    const id = M.demoSpecial('versus', ['orion', 'kestra']);
    await as('c_leo'); expect(await code(F.api.live.join(id))).toBe('forbidden');
    await as('c_maya');
    const room = await F.api.live.join(id); rooms.push(room);
    expect(room.state.teams.map(t => t.id)).toEqual(['orion', 'kestra']);
    expect(room.state.players.c_m6.team).toBe('kestra');
    expect(room.state.players.c_m6.firstName).toBe('Ines');
    expect(JSON.stringify(room.state)).not.toMatch(/nickname|familyId|"age"/);
    const setup = M._live.setupFor(id);
    expect(setup.kind).toBe('versus'); expect(setup.coFacilitators).toEqual(['u_amara']);
  });

  it('when it ends: the Ladder stays, attendance and the season standings update once, and only some hooks run', () => {
    const id = M.demoSpecial('versus', ['orion', 'kestra']);
    const ladderBefore = JSON.stringify(M.db().ladder);
    const st = play(id, { say: { c_maya: BOTH, c_m6: 'No, because practising helps you remember.' }, fac: 'u_grace' });
    M._live.finish(st); M._live.finish(st);
    const db = M.reload();
    expect(JSON.stringify(db.ladder)).toBe(ladderBefore);
    expect(db.attendance[id].c_maya.attended).toBe(true);
    expect(db.sessionResults.c_maya).toMatchObject({ kind: 'versus', ladderCounts: false, team: 'orion' });
    const S = db.seasonStandings[cfg.seasons[0].id];
    const T = id => S.squads.find(x => x.id === id);
    expect(T('orion').sessions).toBe(1); expect(T('kestra').sessions).toBe(1);
    expect(T('orion').points).toBeGreaterThan(T('kestra').points); /* the average, plus the win */
    expect(S.cities.find(x => x.id === 'Dubai').squads).toBe(2);
    expect((db.recaps || []).some(r => r.sessionId === id)).toBe(false); /* no recap mixing two squads */
  });
});

describe('seasons', () => {
  it('current() gives the season, its week, the standings and the caller’s squad; standings never name children', async () => {
    const id = M.demoSession('orion', { inMinutes: 0 });
    M._live.finish(play(id, { say: { c_maya: BOTH }, fac: 'u_grace' }));
    await as('c_maya');
    const cur = await F.api.seasons.current();
    expect(cur.season.id).toBe(cfg.seasons[0].id);
    expect(cur.season.week).toBeGreaterThanOrEqual(1); expect(cur.season.week).toBeLessThanOrEqual(12);
    expect(cur.mine).toMatchObject({ squadId: 'orion', city: 'Dubai', country: 'AE' });
    const orion = cur.standings.squads.find(t => t.id === 'orion');
    expect(orion.points).toBeGreaterThan(0); expect(orion.rank).toBe(1);
    expect(JSON.stringify(cur)).not.toMatch(/Maya|c_maya/);
    await as('owner'); expect((await F.api.seasons.standings(cfg.seasons[0].id)).countries[0].country).toBe('AE');
    expect(await code(F.api.seasons.standings('nope'))).toBe('not_found');
  });
});

describe('replays and Fallacy cards', () => {
  it('highlights: the squad’s children and parents may read them, by first name, with their own lines marked', async () => {
    const id = M.demoSession('orion', { inMinutes: 0 });
    M._live.finish(play(id, { say: { c_maya: BOTH, c_m1: 'you are stupid', c_m2: 'No, because practising helps you remember.' }, fac: 'u_grace' }));
    await as('c_maya');
    const h = await F.api.live.highlights(id);
    expect(h.lines.length).toBe(2);
    expect(h.lines[0]).toMatchObject({ text: BOTH, mine: true }); expect(h.lines[0].childId).toBe(undefined);
    expect(h.lines[1].mine).toBe(false);
    expect(h.lines[0].firstName).toBe('Maya'); expect(h.lines[1].firstName).toBe('Aiko');
    expect(JSON.stringify(h)).not.toMatch(/stupid|Kavya|nickname|c_m\d/);
    await as('parent'); expect((await F.api.live.highlights(id)).lines[0]).toMatchObject({ mine: true, childId: 'c_maya' });
    await as('c_leo'); expect(await code(F.api.live.highlights(id))).toBe('forbidden');
    await as('finance'); expect(await code(F.api.live.highlights(id))).toBe('forbidden');
  });

  it('cards are saved once per session; the child, their family and their facilitator can read the collection', async () => {
    const id = M.demoSession('orion', { inMinutes: 0 });
    const st = play(id, { say: { c_maya: BOTH }, fac: 'u_grace' });
    st.players.c_maya.cards = ['bandwagon'];
    M._live.finish(st); M._live.finish(st);
    expect(M.reload().fallacyCards.c_maya).toEqual([{ id: 'bandwagon', at: st.endedAt, sessionId: id }]);
    await as('c_maya');
    const mine = await F.api.live.fallacyCards();
    expect(mine).toMatchObject({ total: cfg.fallacies.length, earned: 1 });
    expect(mine.cards.find(c => c.id === 'bandwagon')).toMatchObject({ count: 1, kidName: 'The Copycat Crowd' });
    await as('facilitator'); expect((await F.api.live.fallacyCards('c_maya')).earned).toBe(1);
    await as('c_leo'); expect(await code(F.api.live.fallacyCards('c_maya'))).toBe('forbidden');
  });
});

describe('catch-up sessions', () => {
  it('lists only sessions the child missed, within config.catchup.days', async () => {
    const sid = missed('orion', 'c_maya');
    const old = missed('orion', 'c_maya', cfg.catchup.days + 5);
    const db = M.reload(); db.attendance[sid].c_m1 = { attended: true, minutes: 45 }; M.save();
    await as('c_maya');
    const list = await F.api.live.catchups();
    expect(list.map(x => x.sessionId)).toContain(sid);
    expect(list.map(x => x.sessionId)).not.toContain(old);
    await as('c_m1'); expect((await F.api.live.catchups()).map(x => x.sessionId)).not.toContain(sid);
    expect(await code(F.api.live.catchup(sid))).toBe('invalid');
    await as('parent'); expect((await F.api.live.catchups('c_maya')).length).toBeGreaterThan(0);
    expect(await code(F.api.live.catchup(sid))).toBe('forbidden');
  });

  it('a catch-up room is the child’s alone, with the same question, run by Flick; the Ladder stays and Sparks become XP, once', async () => {
    const sid = missed('orion', 'c_maya');
    const db0 = M.reload(); db0.sessionMeta = { [sid]: { questionKey: 'Should zoos exist?' } }; M.save();
    await as('c_maya');
    const cu = await F.api.live.catchup(sid);
    expect(cu).toMatchObject({ catchup: true, of: sid, minutes: cfg.catchup.minutes });
    expect((await F.api.live.catchup(sid)).sessionId).toBe(cu.sessionId); /* safe to retry */
    const setup = M._live.setupFor(cu.sessionId);
    expect(setup).toMatchObject({ kind: 'catchup', questionKey: 'Should zoos exist?', facilitator: null });
    expect(setup.squad.type).toBe('playground');
    const room = await F.api.live.join(cu.sessionId); rooms.push(room);
    expect(room.state.kind).toBe('catchup');
    await as('c_m1'); expect(await code(F.api.live.join(cu.sessionId))).toBe('forbidden');
    const before = JSON.parse(JSON.stringify(M.reload())), xp0 = before.children.c_maya.xp;
    const st = play(cu.sessionId, { say: { c_maya: BOTH } });
    M._live.finish(st); M._live.finish(st);
    const db = M.reload();
    expect(db.ladder).toEqual(before.ladder);
    expect(db.attendance[sid]).toEqual(before.attendance[sid]);
    expect(db.attendance[cu.sessionId]).toBeUndefined();
    expect(db.sessionResults.c_maya).toEqual(before.sessionResults.c_maya);
    const earned = st.players.c_maya.earned;
    expect(earned).toBeGreaterThan(0);
    expect(db.children.c_maya.xp).toBe(xp0 + earned * cfg.catchup.xpPerPoint);
    expect(db.catchups.c_maya[sid]).toEqual({ at: st.endedAt, xp: earned * cfg.catchup.xpPerPoint, earned }); /* the student app's "Caught up ✓" */
    await as('c_maya');
    expect(await code(F.api.live.catchup(sid))).toBe('invalid');
    expect((await F.api.live.catchups()).find(x => x.sessionId === sid)).toMatchObject({ done: true });
  });
});

describe('formal debate turns for the teen portfolio', () => {
  it('each child’s own speeches are saved once, with the turn kind and the question', async () => {
    await as('facilitator'); await F.api.live.configure({ squadId: 'atlas', format: 'debate' });
    const id = M.demoSession('atlas', { inMinutes: 0 });
    let st = Eng.create(M._live.setupFor(id), cfg), t = Date.now();
    const kids = Object.keys(st.players).slice(0, 2), fac = { role: 'facilitator', userId: st.facilitator.userId };
    const run = (cmd, a) => { t += 1000; st = Eng.apply(st, cmd, a, t, cfg).state; };
    for (const k of kids) run({ type: 'join' }, C(k));
    run({ type: 'join' }, fac); run({ type: 'start' }, fac);
    run({ type: 'side', side: 'yes' }, C(kids[0])); run({ type: 'side', side: 'no' }, C(kids[1]));
    run({ type: 'nextRound' }, fac);
    run({ type: 'say', text: BOTH }, C(kids[0]));
    run({ type: 'end' }, fac);
    M._live.finish(st); M._live.finish(st);
    const list = M.reload().debateTurns[kids[0]].filter(x => x.sessionId === id);
    expect(list).toEqual([{ sessionId: id, at: expect.any(Number), kind: 'opening', question: st.question, text: BOTH }]);
    expect((M.db().debateTurns[kids[1]] || []).filter(x => x.sessionId === id)).toEqual([]);
  });
});

describe('parent observers: who may watch', () => {
  const on = () => { const db = M.reload(); db.configPatch = { ...(db.configPatch || {}), features: { ...(db.configPatch?.features || {}), parentObserver: true } }; M.save(); };
  const optIn = (voice = false) => { const db = M.reload(), fams = [...new Set(Object.values(db.children).filter(c => c.squadId === 'orion' && !c.suspended).map(c => c.familyId))];
    db.observeOptIns = { orion: Object.fromEntries(fams.map(f => [f, { watch: true, voice, at: Date.now() }])) }; M.save(); };
  const opened = room => new Promise(res => { const off = room.on('status', s => { if (s === 'online' || s === 'denied') { off(); res(s); } }); if (room.status === 'online') res('online'); });

  it('needs the feature, a child in the squad and every family opted in; only parents', async () => {
    const id = M.demoSession('orion', { inMinutes: 1 });
    await as('parent');
    expect(await code(F.api.live.join(id, { as: 'parent-observer' }))).toBe('unavailable'); /* the owner hasn't switched it on */
    on();
    expect(await code(F.api.live.join(id, { as: 'parent-observer' }))).toBe('forbidden'); /* not every family has opted in */
    optIn();
    expect(await code(F.api.live.join(id, { as: 'nope' }))).toBe('invalid');
    await as('c_maya'); expect(await code(F.api.live.join(id, { as: 'parent-observer' }))).toBe('forbidden');
    await as('facilitator'); expect(await code(F.api.live.join(id, { as: 'parent-observer' }))).toBe('forbidden');
    const other = Object.keys(M.db().users).find(u => M.db().users[u].role === 'parent' && !Object.values(M.db().children).some(c => c.familyId === M.db().users[u].familyId && c.squadId === 'orion'));
    if (other) { await as(other); expect(await code(F.api.live.join(id, { as: 'parent-observer' }))).toBe('forbidden'); }
    await as('parent');
    const room = await F.api.live.join(id, { as: 'parent-observer' }); rooms.push(room);
    expect(room.observer).toBe(true);
    expect(await opened(room)).toBe('online');
    expect(room.state).toMatchObject({ observer: true, me: null, watching: 1 });
    expect(await code(room.send({ type: 'say', text: BOTH }))).toBe('forbidden');
    expect(await code(F.api.media.connect(id, { as: 'parent-observer' }))).toBe('unavailable'); /* no voice opt-in */
  });

  it('listen only when every family opted in to voice; no mic or camera', async () => {
    const id = M.demoSession('orion', { inMinutes: 1 }); on(); optIn(true);
    await as('parent');
    const m = await F.api.media.connect(id, { as: 'parent-observer' });
    expect(m).toMatchObject({ listenOnly: true, available: false, mic: false, cam: false });
    expect(await code(m.setMic(true))).toBe('forbidden'); expect(await code(m.setCam(true))).toBe('forbidden');
  });
});
