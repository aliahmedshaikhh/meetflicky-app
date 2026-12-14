/* First names, not nicknames (decided 11 Dec 2026): other children and other families see a child's first name and
   avatar only. This walks the main views a child can call and checks every OTHER child in them carries only the allowed
   keys: never a surname, age, family, step history, Character points, mute/pause state or a nickname. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { load } from './load.js';

let w, F, M, Eng, cfg, rooms;
beforeEach(() => {
  w = load(['mock/student.js', 'mock/ladder.js', 'mock/onboarding.js'], { url: 'http://localhost/ladder/' });
  F = w.Flicky; M = F.mock; M.reset(); Eng = w.FlickyLive; cfg = M.CONFIG; rooms = [];
  /* A parent typed a surname into the first-name field, and two children in Orion share a first name. */
  const db = M.db(); db.children.c_m1.firstName = 'Kavya Rao'; db.children.c_m2.firstName = 'Kavya'; M.save();
});
afterEach(() => { rooms.forEach(r => r.leave()); });
const C = id => ({ role: 'child', childId: id });
const BOTH = 'Yes because kids need time to rest, for example my brother was so tired last week';
const ME = 'c_maya';
/* Never in anything a child sees about another child. */
const NEVER = /nickname|Rao|lastName|familyId|"age"|startStep|moves|character|muted|paused|"late"|tries|Chen/;

function play(id, say) {
  let st = Eng.create(M._live.setupFor(id), cfg), t = Date.now();
  const run = (cmd, a) => { t += 1000; st = Eng.apply(st, cmd, a, t, cfg).state; };
  const fac = { role: 'facilitator', userId: 'u_grace' };
  for (const cid of Object.keys(say)) run({ type: 'join' }, C(cid));
  run({ type: 'start' }, fac); run({ type: 'nextRound' }, fac);
  for (const [cid, text] of Object.entries(say)) run({ type: 'say', text }, C(cid));
  run({ type: 'end' }, fac);
  return st;
}
const keysOf = o => Object.keys(o).sort();
const only = (o, allowed) => { for (const k of Object.keys(o)) expect(allowed, `unexpected key "${k}"`).toContain(k); };

describe('other children: first name and avatar only', () => {
  it('squad members (also the onboarding "Meet your squad" step) carry id, first name, colour, world and kudos', async () => {
    await F.api.auth.mockAs(ME);
    const others = (await F.api.squads.members('orion')).filter(m => m.id !== ME);
    expect(others.length).toBeGreaterThan(2);
    for (const m of others) expect(keysOf(m)).toEqual(['colour', 'firstName', 'icon', 'id', 'kudos', 'world']);
    expect(others.find(m => m.id === 'c_m1').firstName).toBe('Kavya');   /* the surname the parent typed is dropped */
    expect(others.find(m => m.id === 'c_m2').firstName).toBe('Kavya');   /* same first name: both shown plainly */
    expect(JSON.stringify(others)).not.toMatch(NEVER);
  });

  it('squads offered at sign-up and the squad match show mates as first name, colour and world', async () => {
    const offered = await F.api.squads.available({ ageBand: '8-10', plan: 'squadlive' });
    const matched = (await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' })).squads;
    for (const t of [...offered, ...matched]) for (const m of t.mates) expect(keysOf(m)).toEqual(['colour', 'firstName', 'world']);
    expect(JSON.stringify([offered, matched])).not.toMatch(NEVER);
  });

  it('the live room shows other players by first name, with no private state', async () => {
    const id = M.demoSession('orion', { inMinutes: 1, minutes: 8 });
    await F.api.auth.mockAs(ME);
    const room = await F.api.live.join(id); rooms.push(room);
    for (let i = 0; i < 30 && !room.state; i++) await new Promise(r => setTimeout(r, 20));
    const others = Object.values(room.state.players).filter(p => p.id !== ME);
    expect(others.length).toBeGreaterThan(2);
    for (const p of others) only(p, ['canDrop', 'charge', 'colour', 'earned', /* Sparks this session, shown on their desk (12 Dec 2026) */ 'firstName', 'hand', 'icon', /* the shape on their tile (12 Dec 2026) */ 'id', 'isMe', 'mic', 'online', 'side', 'step', 'team', 'typing', 'world']);
    expect(room.state.players.c_m1.firstName).toBe('Kavya');
    expect(room.state.players[ME].firstName).toBe('Maya');
    expect(JSON.stringify(others)).not.toMatch(NEVER);
  });

  it('the results Ladder and the replays carry first names only', async () => {
    const id = M.demoSession('orion', { inMinutes: 0 });
    M._live.finish(play(id, { c_maya: BOTH, c_m1: 'No, because practising helps you remember, for example in maths.' }));
    await F.api.auth.mockAs(ME);
    const res = await F.api.sessions.lastResult(ME);
    expect(res.ladder.length).toBeGreaterThan(2);
    for (const x of res.ladder) expect(keysOf(x)).toEqual(['firstName', 'id', 'step']);
    expect(res.ladder.find(x => x.id === 'c_m1').firstName).toBe('Kavya');
    expect('nickname' in res).toBe(false);
    const h = await F.api.live.highlights(id);
    expect(h.lines.length).toBeGreaterThan(0);
    for (const l of h.lines) only(l, ['feedId', 'firstName', 'mine', 'moment', 'points', 'rubric', 'spotlit', 'team', 'text', 'turn']);
    expect(h.lines.find(l => !l.mine).firstName).toBe('Kavya');
    const recent = await F.api.highlights.recent();
    for (const s of recent) for (const it of s.items) expect(keysOf(it)).toEqual(['firstName', 'mine', 'rubric', 'text']);
    expect(JSON.stringify([res.ladder, h, recent])).not.toMatch(NEVER);
  });

  it('sticker senders and the parent watch view carry first names only', async () => {
    await F.api.auth.mockAs(ME);
    const got = await F.api.practice.stickers();
    for (const s of got.received) expect(keysOf(s.from)).toEqual(['colour', 'firstName', 'id', 'world']);
    const st = Eng.create(M._live.setupFor(M.demoSession('orion', { inMinutes: 1 })), cfg);
    const v = Eng.view(st, { role: 'observer', userId: 'u_wei', familyId: 'fam_chen', childIds: [ME] });
    for (const p of Object.values(v.players).filter(p => p.id !== ME)) expect(keysOf(p)).toEqual(['colour', 'firstName', 'icon', 'id', 'online', 'side', 'step', 'team']);
    expect(JSON.stringify(Object.values(v.players).filter(p => p.id !== ME))).not.toMatch(NEVER);
  });

  it('the nickname system is gone: no config, no reroll, no helper', () => {
    expect(cfg.nicknames).toBe(undefined);
    expect(F.api.children.rerollNickname).toBe(undefined);
    expect(F.nick).toBe(undefined);
    expect(Object.values(M.db().children).some(c => 'nickname' in c)).toBe(false);
  });
});
