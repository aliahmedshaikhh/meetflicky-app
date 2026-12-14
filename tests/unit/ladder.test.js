/* the Ladder (ladder/): the child's side of a live session room, and the practice room (mock/ladder.js). */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { load } from './load.js';

let w, F, rooms;
beforeEach(() => { w = load(['mock/student.js', 'mock/ladder.js'], { url: 'http://localhost/ladder/' }); F = w.Flicky; F.mock.reset(); rooms = []; });
afterEach(() => { rooms.forEach(r => r.leave()); });
const code = p => p.then(() => 'ok', e => e.code);
const join = async id => { const r = await F.api.live.join(id); rooms.push(r); return r; };

describe('live.practice', () => {
  it('needs a signed-in child with a squad', async () => {
    expect(await code(F.api.live.practice())).toBe('signed_out');
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.live.practice())).toBe('forbidden');
    await F.api.auth.mockAs('c_maya');
    F.mock.db().children.c_maya.squadId = null; F.mock.save();
    expect(await code(F.api.live.practice())).toBe('invalid');
  });
  it('opens a room for the child’s own squad that they can join straight away', async () => {
    await F.api.auth.mockAs('c_maya');
    const p = await F.api.live.practice();
    expect(p).toMatchObject({ sessionId: 'orion_demo', practice: true });
    const room = await join(p.sessionId);
    expect(room.status).toBe('online');
    expect(room.state.me).toBe('c_maya');
    expect(F.mock.db().livePractice[p.sessionId].ladder).toEqual(F.mock.db().ladder.orion);
    expect(F.mock.db().livePractice[p.sessionId]).toHaveProperty('ladderAt');
  });
});

describe('the child’s view of a live room', () => {
  it('a child joins only their own squad’s room, and not before it opens', async () => {
    const id = F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    await F.api.auth.mockAs('c_leo');
    expect(await code(F.api.live.join(id))).toBe('forbidden');
    F.mock.demoSession('orion', { inMinutes: 30, minutes: 8 });
    await F.api.auth.mockAs('c_maya');
    const err = await F.api.live.join(id).catch(e => e);
    expect(err.code).toBe('invalid');
    expect(err.opensAt).toBeGreaterThan(Date.now());
  });
  it('the waiting room shows squad-mates by first name only, with the facilitator’s first name', async () => {
    const id = F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    await F.api.auth.mockAs('c_maya');
    const room = await join(id), v = room.state;
    expect(v.status).toBe('waiting');
    expect(v.players.c_maya.firstName).toBe('Maya');
    expect(v.players.c_m1.firstName).toBe('Kavya');
    expect(JSON.stringify(v)).not.toMatch(/nickname|lastName|familyId|"age"/);
    expect(v.facilitator.firstName).toBe('Grace');
    expect(v.players.c_maya.step).toBeGreaterThan(0); /* everyone has their own step on the Ladder */
    expect(v.players.c_m1.startStep).toBeUndefined(); /* a squad-mate's starting step is not shown */
    expect(v.rounds).toEqual(['stand', 'reason', 'faceoff', 'catch', 'rethink']);
  });
  it('a child can’t act before the start, and can’t send a score of their own', async () => {
    const id = F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    await F.api.auth.mockAs('c_maya');
    const room = await join(id);
    expect(await code(room.send({ type: 'side', side: 'yes' }))).toBe('invalid');
    expect(await code(room.send({ type: 'start' }))).toBe('forbidden');
  });
  it('while reconnecting nothing can be sent; coming back brings the full state', async () => {
    const id = F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    await F.api.auth.mockAs('c_maya');
    const room = await join(id), seen = [];
    room.on('status', s => seen.push(s));
    room._offline(true);
    expect(room.status).toBe('reconnecting');
    expect(await code(room.send({ type: 'hand', up: true }))).toBe('unavailable');
    room._offline(false);
    expect(room.status).toBe('online');
    expect(room.state.me).toBe('c_maya');
    expect(seen).toEqual(['reconnecting', 'connecting', 'online']);
  });
});

describe('when a room ends (shared result hook in mock/live.js)', () => {
  const run = (st, cmd, actor, now) => w.FlickyLive.apply(st, cmd, actor, now, F.mock.CONFIG).state;
  /* Steps c_m1 1 … c_m3 4. Maya (no) and c_m1 (yes) each reach config.scoring.faceoffAt Sparks in Give your reason, so a
     Face-off is queued; round 3 plays it and the squad votes for Maya, the challenger (the child lower on the Ladder). */
  const BOTH = 'Yes because kids need time to rest, for example my brother was so tired last week';
  function playedRoom(id) {
    const Eng = w.FlickyLive, cfg = F.mock.CONFIG, t0 = Date.now();
    const kid = (cid, step, charge = 0) => ({ id: cid, firstName: cid, colour: '#000', step, charge });
    let st = Eng.create({ id, squad: { id: 'orion', name: 'Orion', type: 'squadlive', max: 8 }, startsAt: t0, minutes: 8, question: 'Q?', members: [kid('c_m1', 1), kid('c_maya', 2), kid('c_m2', 3), kid('c_m3', 4)], facilitator: { userId: 'u_grace', firstName: 'Grace' } }, cfg);
    const fac = { role: 'facilitator', userId: 'u_grace' }, C = c => ({ role: 'child', childId: c });
    let n = t0; const at = () => (n += 1000);
    for (const c of ['c_m1', 'c_maya', 'c_m2', 'c_m3']) st = run(st, { type: 'join' }, C(c), at());
    st = run(st, { type: 'join' }, fac, at()); st = run(st, { type: 'start' }, fac, at());
    for (const [c, side] of [['c_m1', 'yes'], ['c_maya', 'no'], ['c_m2', 'yes'], ['c_m3', 'no']]) st = run(st, { type: 'side', side }, C(c), at());
    st = run(st, { type: 'nextRound' }, fac, at());
    st = run(st, { type: 'say', text: BOTH }, C('c_maya'), at());
    st = run(st, { type: 'say', text: BOTH }, C('c_m1'), at());
    st = run(st, { type: 'nextRound' }, fac, at());
    st = run(st, { type: 'faceoffLine', text: 'Because it helps. For example, my sister.' }, C('c_maya'), at());
    st = run(st, { type: 'faceoffLine', text: 'No, because practising helps you remember.' }, C('c_m1'), at());
    st = run(st, { type: 'vote', pick: 'challenger' }, C('c_m2'), at());
    st = run(st, { type: 'vote', pick: 'challenger' }, C('c_m3'), at());
    return run(st, { type: 'end' }, fac, at());
  }
  it('adds the child’s Face-offs, best reason and example to the live result', () => {
    const st = playedRoom('orion_2026-12-14'), db = F.mock.db();
    db.sessionResults.c_maya = { sessionId: st.id, live: true }; db.sessionResults.c_m1 = { sessionId: st.id, live: true };
    F.mock.liveHooks.forEach(h => h(st, w.FlickyLive.results(st), db));
    expect(db.sessionResults.c_maya).toMatchObject({ example: true, faceoffs: [{ vsId: 'c_m1', challenger: true, won: true }] });
    expect(db.sessionResults.c_maya.line).toMatch(/for example/i);
    expect(db.sessionResults.c_m1.faceoffs).toEqual([{ vsId: 'c_maya', challenger: false, won: false }]);
    expect(db.sessionResults.c_maya.practice).toBeUndefined();
  });
  it('a practice room puts the Ladder back and marks the result as practice', async () => {
    await F.api.auth.mockAs('c_maya');
    const before = JSON.parse(JSON.stringify(F.mock.db().ladder.orion));
    const { sessionId } = await F.api.live.practice();
    const db = F.mock.reload();
    const st = { ...playedRoom(sessionId), startsAt: db.liveDemo.orion.startsAt };
    db.ladder.orion = { ...db.ladder.orion, c_maya: 1 }; db.attendance = { [sessionId]: { c_maya: { attended: true } } };
    db.sessionResults.c_maya = { sessionId, live: true };
    F.mock.liveHooks.forEach(h => h(st, w.FlickyLive.results(st), db));
    expect(db.ladder.orion).toEqual(before);
    expect(db.attendance[sessionId]).toBeUndefined();
    expect(db.sessionResults.c_maya.practice).toBe(true);
    expect(db.livePractice[sessionId]).toBeUndefined();
  });
  it('a later demo session with the same id is not treated as practice', async () => {
    await F.api.auth.mockAs('c_maya');
    const { sessionId } = await F.api.live.practice();
    F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    const db = F.mock.reload();
    const st = { ...playedRoom(sessionId), startsAt: db.liveDemo.orion.startsAt };
    db.sessionResults.c_maya = { sessionId, live: true };
    F.mock.liveHooks.forEach(h => h(st, w.FlickyLive.results(st), db));
    expect(db.sessionResults.c_maya.practice).toBeUndefined();
  });
});

describe('saved result', () => {
  it('only the child (or their family) can read it, and the recap can claim it', async () => {
    await F.api.auth.mockAs('c_maya');
    F.mock.db().sessionResults.c_maya = { sessionId: 'orion_demo', live: true, claimed: false, earned: 4, stepFrom: 2, stepTo: 1, steps: 6, ladder: [{ id: 'c_m2', firstName: 'Aiko', step: 3 }] };
    const r = await F.api.sessions.lastResult('c_maya');
    expect(r).toMatchObject({ live: true, claimed: false, stepTo: 1 });
    expect((await F.api.sessions.claimRecap('c_maya')).claimed).toBe(true);
    await F.api.auth.mockAs('c_leo');
    expect(await code(F.api.sessions.lastResult('c_maya'))).toBe('forbidden');
  });
});
