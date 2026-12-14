import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F, W;
const window_ = () => W;
beforeEach(() => { W = load(['mock/facilitator.js'], { url: 'http://localhost/facilitator/' }); F = W.Flicky; F.mock.reset(); });
const code = p => p.then(() => 'ok', e => e.code);
const asGrace = () => F.api.auth.mockAs('facilitator');

describe('facilitator API (mock acts out the backend rules)', () => {
  it('only facilitators may call it', async () => {
    expect(await code(F.api.facilitator.today())).toBe('signed_out');
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.facilitator.squads())).toBe('forbidden');
  });
  it('lists only the facilitator’s own squads, 10 children each, each on a Ladder step', async () => {
    await asGrace();
    const squads = await F.api.facilitator.squads();
    expect(squads.map(t => t.id).sort()).toEqual(['atlas', 'orion']);
    for (const t of squads) { expect(t.members).toHaveLength(10); expect(t).not.toHaveProperty('rowSeats'); expect(t.members.map(k => k.step).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); }
  });
  it('refuses other squads and their children', async () => {
    await asGrace();
    expect(await code(F.api.facilitator.squad('kestra'))).toBe('forbidden');
    expect(await code(F.api.facilitator.child('c_leo'))).toBe('forbidden');
    const maya = await F.api.facilitator.child('c_maya');
    expect(maya.firstName).toBe('Maya');
  });
  it('today computes children and rating from data', async () => {
    await asGrace();
    const t = await F.api.facilitator.today();
    expect(t.stats.children).toBe(20);
    expect(t.stats.rating).toBeGreaterThan(4);
    expect(t.attention.some(a => a.type === 'recap')).toBe(true);
    expect(t.attention.some(a => a.type === 'followUp')).toBe(true);
    expect(['orion', 'atlas']).toContain(t.next.squadId);
    expect(t.next.id).toBe(F.mock.sessionId(t.next.squadId, t.next.start));
  });
  it('saves notes for own children only', async () => {
    await asGrace();
    await F.api.facilitator.saveNote('c_maya', 'Asked a great question.');
    expect((await F.api.facilitator.child('c_maya')).notes[0].text).toBe('Asked a great question.');
    expect(await code(F.api.facilitator.saveNote('c_leo', 'x'))).toBe('forbidden');
    expect(await code(F.api.facilitator.saveNote('c_maya', '  '))).toBe('invalid');
  });
});

describe('live sessions (the shared room)', () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  it('session ids follow the shared scheme, and the demo session is open at once', async () => {
    await asGrace();
    const { sessions } = await F.api.facilitator.schedule({ from: Date.now() - 864e5, days: 9 });
    for (const s of sessions) expect(s.id).toBe(F.mock.sessionId(s.squadId, s.start));
    const id = F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    const t = await F.api.facilitator.today();
    expect(t.next).toMatchObject({ id, squadId: 'orion', status: 'open', demo: true });
  });
  it('the old scripted console functions are gone', async () => {
    for (const fn of ['start', 'live', 'current', 'act', 'recentLines']) expect(F.api.sessions[fn]).toBeUndefined();
  });
  it('Ladder steps come from the shared db.ladder (1 = top); a child not on it is at the bottom', async () => {
    await asGrace();
    const db = F.mock.db(); db.ladder.orion.c_maya = 1; delete db.ladder.orion.c_m1; F.mock.save();
    const t = await F.api.facilitator.squad('orion');
    expect(t.members.find(k => k.id === 'c_maya').step).toBe(1);
    expect(t.members.find(k => k.id === 'c_m1').step).toBe(Math.max(...Object.values(db.ladder.orion)) + 1);
    expect((await F.api.facilitator.child('c_maya')).step).toBe(1);
    expect(t.members.some(k => 'row' in k)).toBe(false);
    for (const k of t.members) expect(k.att).toHaveLength(t.past.length);
  });
  it('a facilitator runs the room: start, rounds, end, and the live hook writes the recap', async () => {
    await asGrace();
    F.mock.liveBots(false);
    const id = F.mock.demoSession('orion', { inMinutes: 0, minutes: 8 });
    const room = await F.api.live.join(id);
    for (let i = 0; i < 20 && room.status !== 'online'; i++) await sleep(20);
    expect(room.status).toBe('online');
    expect(Object.values(room.state.players).every(p => p.firstName)).toBe(true); /* facilitators see first names */
    await room.send({ type: 'start' });
    await room.send({ type: 'nextRound' });
    expect(room.state.round).toBe(1);
    await room.send({ type: 'end' });
    room.leave();
    const list = await F.api.reports.recaps();
    const rc = list.find(r => r.sessionId === id);
    expect(rc).toBeTruthy();
    const full = await F.api.reports.recap(rc.id);
    expect(full.kids).toHaveLength(10);
    expect(full.kids.every(k => k.attended === false)).toBe(true);
    expect((await F.api.facilitator.today()).next?.id).not.toBe(id); /* the demo is done */
    expect(Object.keys(await F.api.live.attendance(id))).toHaveLength(10);
  });
  it('the recap carries attendance, Ladder steps, reasons, Sparks and Character points from the room', async () => {
    await asGrace();
    const Ev = window_().FlickyLive, cfg = F.mock.CONFIG, now0 = Date.now();
    let st = Ev.create({ id: 'orion_demo', squad: { id: 'orion', name: 'Orion', type: 'squadlive', max: 8 }, startsAt: now0, minutes: 8, question: 'Q?',
      members: [{ id: 'c_maya', firstName: 'Maya', colour: '#000', step: null, charge: 0 }, { id: 'c_m1', firstName: 'Kavya', colour: '#000', step: 1, charge: 0 }], facilitator: { userId: 'u_grace', firstName: 'Grace' } }, cfg);
    let t = now0; const run = (cmd, a) => { t += 1000; st = Ev.apply(st, cmd, a, t, cfg).state; };
    const G = { role: 'facilitator', userId: 'u_grace' }, maya = { role: 'child', childId: 'c_maya' };
    run({ type: 'join' }, maya); run({ type: 'join' }, G); run({ type: 'start' }, G); run({ type: 'nextRound' }, G);
    run({ type: 'say', text: 'Because it helps you remember. For example, my spelling got better.' }, maya);
    run({ type: 'character', childId: 'c_maya', point: 'kindness' }, G); run({ type: 'end' }, G);
    const db = F.mock.db();
    const rc = F.mock.liveHooks.map(h => h(st, Ev.results(st), db)).find(Boolean);
    const m = rc.kids.find(k => k.childId === 'c_maya'), k1 = rc.kids.find(k => k.childId === 'c_m1');
    expect(m).toMatchObject({ attended: true, reasons: 1, quality: 'strong', example: true, stepBefore: 2 });
    expect(m.stepAfter).toBeLessThanOrEqual(m.stepBefore);
    expect(m.earned).toBeGreaterThan(0);
    expect(m.character.kindness).toBeGreaterThanOrEqual(1);
    expect(m).not.toHaveProperty('nods'); expect(m).not.toHaveProperty('fairPlay');
    expect(k1).toMatchObject({ attended: false, reasons: 0 });
    expect(F.mock.liveHooks.map(h => h(st, Ev.results(st), db)).find(Boolean)).toBeFalsy(); /* once per session */
  });
  it('flags reach the safeguarding queue: all of them from Playground, only urgent ones from Facilitated', async () => {
    const flagIn = async (who, squad, category) => {
      await F.api.auth.mockAs(who); F.mock.liveBots(false);
      const id = F.mock.demoSession(squad, { inMinutes: 5, minutes: 8 });
      const room = await F.api.live.join(id);
      for (let i = 0; i < 20 && room.status !== 'online'; i++) await sleep(20);
      await room.send({ type: 'report', category });
      expect(room.state.flags).toBe(undefined); /* children never see flags */
      room.leave();
      return (F.mock.db().safety || []).find(x => x.sessionId === id && x.source === 'child');
    };
    expect(await flagIn('c_leo', 'vega', 'other')).toMatchObject({ priority: 'medium', childIds: ['c_leo'] });
    expect(await flagIn('c_maya', 'orion', 'other')).toBe(undefined); /* the facilitator in the room handles it */
    expect(await flagIn('c_maya', 'orion', 'upset')).toMatchObject({ priority: 'urgent', severity: 'high', category: 'upset' });
  });
  it('picks up a room that ended in a child’s tab (where this mock isn’t loaded)', async () => {
    await asGrace();
    const Ev = window_().FlickyLive, cfg = F.mock.CONFIG, now0 = Date.now();
    F.mock.demoSession('orion', { inMinutes: 0, minutes: 8 });
    let st = Ev.create({ id: 'orion_demo', squad: { id: 'orion', name: 'Orion', type: 'squadlive', max: 8 }, startsAt: now0, minutes: 8, question: 'Q?', members: [{ id: 'c_maya', firstName: 'Maya', colour: '#000', step: null }], facilitator: { userId: 'u_grace', firstName: 'Grace' } }, cfg);
    st = Ev.apply(st, { type: 'end' }, { role: 'facilitator', userId: 'u_grace' }, now0 + 1000, cfg).state;
    window_().localStorage.setItem('flicky-live:orion_demo', JSON.stringify(st));
    const db = F.mock.db(); db.attendance = { orion_demo: { c_maya: { attended: false, minutes: 0, late: false } } }; F.mock.save();
    expect((await F.api.reports.recaps()).some(r => r.sessionId === 'orion_demo')).toBe(true);
  });
  it('sending a recap feeds the parent report', async () => {
    await asGrace();
    const list = await F.api.reports.recaps();
    const rc = await F.api.reports.recap(list[0].id);
    expect(await code(F.api.reports.sendRecap(rc.squadId, rc.id))).toBe('invalid'); // notes missing
    await F.api.reports.saveRecap(rc.squadId, { id: rc.id, kids: rc.kids.map(k => ({ childId: k.childId, note: 'Good work.' })) });
    await F.api.reports.sendRecap(rc.squadId, rc.id);
    expect(F.mock.db().reports.filter(r => r.sessionId === rc.sessionId)).toHaveLength(10);
  });
});

describe('safety and messages', () => {
  it('a safety report lands in db.safety with an FL- reference', async () => {
    await asGrace();
    const r = await F.api.safety.report({ squadId: 'orion', childIds: ['c_maya'], category: 'unkind', quotes: [{ childId: 'c_maya', text: 'mean words' }], actions: ['muted'], note: '' });
    expect(r.ref).toMatch(/^FL-S-\d{4}$/);
    const rec = F.mock.db().safety.find(x => x.ref === r.ref);
    expect(rec).toMatchObject({ source: 'facilitator', status: 'open', by: 'u_grace', squadId: 'orion' });
    expect(await code(F.api.safety.report({ squadId: 'kestra', childIds: ['c_m6'], category: 'unkind', actions: ['muted'] }))).toBe('forbidden');
  });
  it('messages go to a family in the facilitator’s squads only', async () => {
    await asGrace();
    await F.api.messages.send({ childId: 'c_maya', text: 'Hello!' });
    expect(F.mock.db().threads.find(t => t.familyId === 'fam_chen').messages[0].text).toBe('Hello!');
    expect(await code(F.api.messages.send({ familyId: 'fam_m6', text: 'Hi' }))).toBe('forbidden');
  });
});
