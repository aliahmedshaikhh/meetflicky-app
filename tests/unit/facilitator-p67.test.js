/* Phases 6 and 7, facilitator side: the assistant, Playground supervision, session summaries, training and quality,
   and junior facilitators. The mock acts out the server's rules; these are the rules the backend must keep. */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let W, F, M, Ev, cfg;
beforeEach(() => { W = load(['mock/facilitator.js'], { url: 'http://localhost/facilitator/' }); F = W.Flicky; M = F.mock; M.reset(); Ev = W.FlickyLive; cfg = M.CONFIG; });
const code = p => p.then(() => 'ok', e => e.code);
const asGrace = () => F.api.auth.mockAs('facilitator');
const G = { role: 'facilitator', userId: 'u_grace' };
const kid = id => ({ role: 'child', childId: id });
const MIN = 6e4;

/* A small Orion room run with the real engine. */
function room(t0 = Date.now() - 10 * MIN, plan = 'squadlive') {
  const squad = plan === 'squadlive' ? { id: 'orion', name: 'Orion', type: 'squadlive', max: 8 } : { id: 'nova', name: 'Nova', type: 'playground', max: 12 };
  const ids = plan === 'squadlive' ? ['c_maya', 'c_m1', 'c_m2', 'c_m4'] : ['c_n1', 'c_n2'];
  let st = Ev.create({ id: plan === 'squadlive' ? 'orion_demo' : 'nova_demo', squad, startsAt: t0, minutes: 30, question: 'Should homework be banned?',
    members: ids.map((id, i) => ({ id, firstName: M.db().children[id].firstName, colour: '#000', row: null, charge: 0, age: 9 + (i % 2) })),
    facilitator: plan === 'squadlive' ? { userId: 'u_grace', firstName: 'Grace' } : null }, cfg);
  let t = t0;
  const run = (cmd, a, at) => { t = at ?? t + 1000; st = Ev.apply(st, cmd, a, t, cfg).state; return st; };
  const sys = { role: 'system' };   /* the server itself runs Playground rooms (staff are limited, review S10) */
  for (const id of ids) run({ type: 'join' }, kid(id));
  if (plan === 'squadlive') run({ type: 'join' }, G);
  run({ type: 'start' }, plan === 'squadlive' ? G : sys);
  return { get st() { return st; }, set st(v) { st = v; }, run, get t() { return t; }, ids, sys };
}
const saveRoom = st => W.localStorage.setItem(`flicky-live:${st.id}`, JSON.stringify(st));

describe('the assistant (Phase 6)', () => {
  it('flags a quiet child after config.assistant.quiet.minutes in a round where children give reasons', () => {
    const r = room(); r.run({ type: 'nextRound' }, G);
    r.run({ type: 'say', text: 'No, because practising helps you remember.' }, kid('c_maya'));
    const soon = M.fac.assistFor(r.st, r.t + 30e3, cfg);
    expect(soon.filter(x => x.type === 'quiet')).toHaveLength(0);
    const later = M.fac.assistFor(r.st, r.t + (cfg.assistant.quiet.minutes + 0.5) * MIN, cfg);
    const quiet = later.filter(x => x.type === 'quiet').map(x => x.childId);
    expect(quiet).not.toContain('c_maya'); /* she spoke recently… */
    expect(quiet.length).toBeGreaterThan(0);
  });
  it('never in the pick-a-side round, before the start, or after the end', () => {
    const r = room();
    expect(M.fac.assistFor(r.st, r.t + 30 * MIN, cfg).filter(x => x.type === 'quiet')).toHaveLength(0);
    r.run({ type: 'end' }, G);
    expect(M.fac.assistFor(r.st, r.t + 30 * MIN, cfg)).toEqual([]);
  });
  it('puts a possibly upset child first: a 🚩 from the child, or several feelings and no reason', () => {
    const r = room(); r.run({ type: 'nextRound' }, G);
    r.run({ type: 'say', text: 'I feel sad about it' }, kid('c_m1'));
    r.run({ type: 'say', text: 'I hate homework it is boring' }, kid('c_m1'));
    r.run({ type: 'say', text: 'Because it helps you remember. For example, my spelling got better.' }, kid('c_maya'));
    r.run({ type: 'report', category: 'upset' }, kid('c_m2'));
    const list = M.fac.assistFor(r.st, r.t + 1000, cfg);
    expect(list[0]).toMatchObject({ type: 'upset', childId: 'c_m2', why: 'reported' });
    expect(list.some(x => x.type === 'upset' && x.childId === 'c_m1' && x.why === 'feelings')).toBe(true);
    expect(list.length).toBeLessThanOrEqual(cfg.assistant.max);
  });
  it('suggests spotlighting a strong reason, once, and forgets dismissed suggestions', () => {
    const r = room(); r.run({ type: 'nextRound' }, G);
    r.run({ type: 'say', text: 'No, because practising helps you remember. For example, my spelling got better last year.' }, kid('c_maya'));
    const spot = M.fac.assistFor(r.st, r.t + 1000, cfg).find(x => x.type === 'spotlight');
    expect(spot).toMatchObject({ childId: 'c_maya', why: 'example' });
    expect(M.fac.assistFor(r.st, r.t + 1000, cfg, [spot.id]).some(x => x.id === spot.id)).toBe(false);
    r.run({ type: 'spotlight', feedId: spot.feedId }, G);
    expect(M.fac.assistFor(r.st, r.t + 1000, cfg).some(x => x.type === 'spotlight')).toBe(false);
  });
  it('assist() is for the squad’s facilitator only, and reads the running room', async () => {
    const r = room(); r.run({ type: 'nextRound' }, G); saveRoom(r.st);
    M.demoSession('orion', { inMinutes: 0, minutes: 30 });
    expect(await code(F.api.facilitator.assist('orion_demo'))).toBe('signed_out');
    await F.api.auth.mockAs('parent'); expect(await code(F.api.facilitator.assist('orion_demo'))).toBe('forbidden');
    await F.api.auth.mockAs('c_maya'); expect(await code(F.api.facilitator.assist('orion_demo'))).toBe('forbidden');
    await F.api.auth.mockAs('u_amara'); expect(await code(F.api.facilitator.assist('orion_demo'))).toBe('forbidden');
    await asGrace();
    const a = await F.api.facilitator.assist('orion_demo');
    expect(Array.isArray(a.suggestions)).toBe(true);
    expect(await code(F.api.facilitator.assistDismiss('orion_demo', 'rm -rf'))).toBe('invalid');
    await F.api.facilitator.assistDismiss('orion_demo', 'quiet-c_m1-1');
    expect(M.db().assistDismissed.orion_demo).toEqual(['quiet-c_m1-1']);
  });
});

describe('supervising Playground rooms (Phase 6)', () => {
  it('lists the supervised playground rooms, urgent flags first, never more than config.supervision.maxRooms', async () => {
    await asGrace();
    M.demoSession('nova', { inMinutes: 0, minutes: 20 }); M.demoSession('vega', { inMinutes: 0, minutes: 20 });
    const n = room(M.db().liveDemo.nova.startsAt, 'playground'); n.run({ type: 'report', category: 'upset' }, kid('c_n1')); saveRoom(n.st);
    const v = M.db().liveDemo.vega; saveRoom({ ...n.st, id: 'vega_demo', squadId: 'vega', startsAt: v.startsAt, flags: [] });
    const sup = await F.api.facilitator.supervision();
    expect(sup.squads.map(t => t.id).sort()).toEqual(['nova', 'pip', 'vega']);
    expect(sup.rooms[0]).toMatchObject({ sessionId: 'nova_demo', status: 'live' });
    expect(sup.rooms[0].flags.urgent).toBe(1);
    expect(sup.rooms.length).toBeLessThanOrEqual(cfg.supervision.maxRooms);
    expect((await F.api.facilitator.today()).supervises).toBe(3);
  });
  it('only facilitators, and only for their own supervised squads', async () => {
    await F.api.auth.mockAs('parent'); expect(await code(F.api.facilitator.supervision())).toBe('forbidden');
    await F.api.auth.mockAs('u_amara'); expect((await F.api.facilitator.supervision()).squads).toEqual([]);
    expect(await code(F.api.facilitator.assist('nova_demo'))).toBe('forbidden');
  });
});

describe('session summaries (Phase 6)', () => {
  const ended = () => {
    const r = room(); r.run({ type: 'nextRound' }, G);
    r.run({ type: 'say', text: 'No, because practising helps you remember. For example, my spelling got better last year.' }, kid('c_maya'));
    r.run({ type: 'character', childId: 'c_maya', point: 'kindness' }, G); r.run({ type: 'end' }, G);
    return r.st;
  };
  it('skips squad vs squad, finale and catch-up rooms (no squad summary, no quality log)', () => {
    for (const kind of ['versus', 'finale', 'catchup']) {
      const st = { ...ended(), kind }, db = M.db(); delete db.sessionSummaries?.orion_demo; delete db.facQuality?.orion_demo;
      M.fac.summaryFromRoom(st, Ev.results(st), db); M.fac.qualityFromRoom(st, Ev.results(st), db);
      expect(db.sessionSummaries?.orion_demo).toBeUndefined(); expect(db.facQuality?.orion_demo).toBeUndefined();
    }
  });
  it('the live hook writes one per session: strengths and one thing to try per child, and the squad', () => {
    const st = ended(), db = M.db();
    M.fac.summaryFromRoom(st, Ev.results(st), db);
    const s = db.sessionSummaries.orion_demo;
    expect(s).toMatchObject({ sessionId: 'orion_demo', squadId: 'orion', status: 'draft', plan: 'squadlive' });
    expect(s.kids.c_maya.strengths).toContain('example');
    expect(s.kids.c_maya.strengths.length).toBeLessThanOrEqual(cfg.summaries.strengthsMax);
    expect(s.kids.c_maya.tryNext).toBe('otherSide');
    expect(s.kids.c_m1).toMatchObject({ attended: true, tryNext: 'speakUp' });
    expect(s.kids.c_m5).toBeUndefined(); /* only the room's children */
    expect(s.squad).toMatchObject({ attended: 4, total: 4, examples: 1 });
    expect(s.sendAt).toBeGreaterThan(st.endedAt);
    expect(new Date(s.sendAt).getUTCDay()).toBeGreaterThanOrEqual(0);
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/Maya|Kavya|Aiko|flag|upset/); /* no names, no safety data */
  });
  it('Playground summaries are approved by Flick; facilitated ones wait for the facilitator', () => {
    const r = room(Date.now() - MIN, 'playground'); r.run({ type: 'end' }, r.sys);
    M.fac.summaryFromRoom(r.st, Ev.results(r.st), M.db());
    expect(M.db().sessionSummaries.nova_demo).toMatchObject({ status: 'approved', approvedBy: 'flick' });
  });
  it('the facilitator edits it with ids from config, never other children’s names, then approves', async () => {
    const st = ended(); M.fac.summaryFromRoom(st, Ev.results(st), M.db()); M.save();
    await asGrace();
    const s = await F.api.summaries.get('orion_demo');
    expect(s.kids.find(k => k.childId === 'c_maya').firstName).toBe('Maya'); /* staff see first names */
    expect(await code(F.api.summaries.save('orion_demo', { kids: [{ childId: 'c_maya', strengths: ['made_up'] }] }))).toBe('invalid');
    expect(await code(F.api.summaries.save('orion_demo', { kids: [{ childId: 'c_maya', strengths: ['reason', 'example', 'caught'] }] }))).toBe('invalid');
    expect(await code(F.api.summaries.save('orion_demo', { kids: [{ childId: 'c_maya', note: 'Maya and Kavya argued well.' }] }))).toBe('invalid');
    expect(await code(F.api.summaries.save('orion_demo', { squad: { note: 'Great job, Maya!' } }))).toBe('invalid');
    const ok = await F.api.summaries.save('orion_demo', { kids: [{ childId: 'c_maya', strengths: ['reason'], tryNext: 'askWhy', note: 'Maya was brave today.' }], squad: { note: 'A lively debate with lots of examples.' } });
    expect(ok.kids.find(k => k.childId === 'c_maya')).toMatchObject({ strengths: ['reason'], tryNext: 'askWhy', note: 'Maya was brave today.' });
    expect((await F.api.summaries.approve('orion_demo')).status).toBe('approved');
    await F.api.auth.mockAs('u_amara'); expect(await code(F.api.summaries.get('orion_demo'))).toBe('forbidden');
    await F.api.auth.mockAs('parent'); expect(await code(F.api.summaries.list())).toBe('forbidden');
  });
  it('the real room’s end runs the hook, and sending the recap approves the summary', async () => {
    await asGrace(); M.liveBots(false);
    const id = M.demoSession('orion', { inMinutes: 0, minutes: 8 });
    const rm = await F.api.live.join(id);
    for (let i = 0; i < 30 && rm.status !== 'online'; i++) await new Promise(r => setTimeout(r, 20));
    await rm.send({ type: 'start' }); await rm.send({ type: 'end' }); rm.leave();
    expect(M.reload().sessionSummaries[id].status).toBe('draft');
    const rc = (await F.api.reports.recaps()).find(x => x.sessionId === id);
    const full = await F.api.reports.recap(rc.id);
    await F.api.reports.saveRecap(full.squadId, { id: rc.id, kids: full.kids.map(k => ({ childId: k.childId, note: 'Good.' })) });
    await F.api.reports.sendRecap(full.squadId, rc.id);
    expect(M.db().sessionSummaries[id].status).toBe('approved');
    expect(M.db().facQuality[id].recapSentAt).toBeTruthy();
  });
});

describe('training, certificate and quality scores (Phase 7)', () => {
  it('serves a module without the answers, marks the quiz on the server, and is safe to retry', async () => {
    await asGrace();
    const m = await F.api.facilitator.trainingModule('mod5');
    expect(JSON.stringify(m.quiz)).not.toMatch(/"a":/);
    const content = M.db().trainingContent.modules.find(x => x.id === 'mod5');
    const wrong = Object.fromEntries(content.quiz.map(q => [q.id, (q.a + 1) % q.options.length]));
    const right = Object.fromEntries(content.quiz.map(q => [q.id, q.a]));
    expect(await code(F.api.facilitator.submitQuiz('mod5', { q1: 0 }))).toBe('invalid');
    const r1 = await F.api.facilitator.submitQuiz('mod5', wrong, 'k1');
    expect(r1).toMatchObject({ passed: false, score: 0 });
    expect(await F.api.facilitator.submitQuiz('mod5', right, 'k1')).toEqual(r1); /* same key, same answer */
    const r2 = await F.api.facilitator.submitQuiz('mod5', right, 'k2');
    expect(r2).toMatchObject({ passed: true, score: 1, tries: 2 });
    expect((await F.api.facilitator.training()).modules.find(x => x.id === 'mod5').status).toBe('done');
    expect(await code(F.api.facilitator.completeModule('mod6'))).toBe('invalid'); /* quiz modules need the quiz */
  });
  it('the safety module needs every answer right', async () => {
    await asGrace();
    const content = M.db().trainingContent.modules.find(x => x.id === 'mod3');
    const ans = Object.fromEntries(content.quiz.map((q, i) => [q.id, i === 0 ? (q.a + 1) % q.options.length : q.a]));
    expect((await F.api.facilitator.submitQuiz('mod3', ans)).passed).toBe(false);
  });
  it('a certificate only when every module is done, issued once', async () => {
    await asGrace();
    expect(await code(F.api.facilitator.certificate())).toBe('not_found');
    for (const m of M.db().trainingContent.modules) {
      if (m.quiz) await F.api.facilitator.submitQuiz(m.id, Object.fromEntries(m.quiz.map(q => [q.id, q.a])));
      else await F.api.facilitator.completeModule(m.id);
    }
    const c1 = await F.api.facilitator.certificate(), c2 = await F.api.facilitator.certificate();
    expect(c1.ref).toMatch(/^FL-C-\d{4}$/); expect(c2.ref).toBe(c1.ref);
    expect(c1).toMatchObject({ name: 'Grace Okafor', level: 2 });
    expect((await F.api.facilitator.training()).certificate.ref).toBe(c1.ref);
  });
  it('quality scores follow the definitions in config.quality', async () => {
    await asGrace();
    const q = await F.api.facilitator.quality();
    const by = id => q.metrics.find(m => m.id === id);
    expect(q.sessions).toBe(6);
    expect(by('participation').value).toBeCloseTo(41 / 46, 2);
    expect(by('flagsInTime').value).toBeCloseTo(4 / 5, 2); /* seen after 0.6, 1.4, 0.4 and 1.1 minutes: in time; 3.5: late */
    expect(by('disputesRuled').value).toBeCloseTo(4 / 5, 2);
    expect(by('recapOnTime').value).toBeCloseTo(4 / 6, 2);
    expect(by('rating').value).toBeGreaterThan(4);
    for (const m of q.metrics) expect(['good', 'watch', 'none']).toContain(m.status);
    await F.api.auth.mockAs('parent'); expect(await code(F.api.facilitator.quality())).toBe('forbidden');
  });
});

describe('junior facilitators (Phase 7)', () => {
  const jasper = () => Object.values(M.db().children).find(c => c.firstName === 'Jasper').id;
  const live = () => { M.demoSession('orion', { inMinutes: 0, minutes: 30 }); const r = room(); r.run({ type: 'nextRound' }, G); r.run({ type: 'say', text: 'No, because practising helps you remember. For example, my spelling got better.' }, kid('c_maya')); r.run({ type: 'report', category: 'upset' }, kid('c_m2')); saveRoom(r.st); return r; };
  it('the lead sees approved juniors from an older band, invites one per session, safely twice', async () => {
    live(); await asGrace();
    const el = await F.api.juniors.eligible('orion_demo');
    expect(el.map(x => x.childId)).toEqual([jasper()]);
    await F.api.juniors.invite('orion_demo', jasper()); await F.api.juniors.invite('orion_demo', jasper());
    expect(M.db().juniorInvites.orion_demo.filter(x => !x.removedAt)).toHaveLength(1);
    expect(await code(F.api.juniors.invite('orion_demo', 'c_leo'))).toBe('forbidden'); /* not an approved junior */
    expect(await F.api.juniors.eligible('atlas_demo')).toEqual([]); /* Jasper's own squad, and no younger band */
    await F.api.auth.mockAs('u_amara'); expect(await code(F.api.juniors.invite('orion_demo', jasper()))).toBe('forbidden');
  });
  it('the junior sees first names only: no surnames, ages, flags, hidden lines or Flick’s private call', async () => {
    const r = live(); r.run({ type: 'say', text: 'you are stupid' }, kid('c_m1')); saveRoom(r.st);
    await asGrace(); await F.api.juniors.invite('orion_demo', jasper());
    await F.api.auth.mockAs(jasper());
    expect((await F.api.juniors.sessions()).map(x => x.sessionId)).toEqual(['orion_demo']);
    const jr = await F.api.juniors.join('orion_demo');
    for (let i = 0; i < 30 && !jr.state; i++) await new Promise(res => setTimeout(res, 20));
    const v = jr.state, json = JSON.stringify(v);
    expect(json).not.toMatch(/nickname|lastName|familyId|"age"|flags|original|rubric|judge|stupid/);
    for (const p of Object.values(v.players)) { expect(p.firstName).toBe(M.db().children[p.id].firstName); expect(Object.keys(p).sort()).toEqual(['colour', 'firstName', 'hand', 'id', 'online', 'side', 'step']); }
    expect(v.feed.some(f => f.kind === 'reason')).toBe(true);
    await expect(jr.send({ type: 'mute', childId: 'c_maya', on: true })).rejects.toMatchObject({ code: 'forbidden' });
    jr.leave();
  });
  it('suggestions go to the lead, who decides; removing the helper closes their console', async () => {
    const r = live(); await asGrace(); await F.api.juniors.invite('orion_demo', jasper());
    const line = r.st.feed.find(f => f.kind === 'reason' && f.childId === 'c_maya');
    await F.api.auth.mockAs(jasper());
    const s1 = await F.api.juniors.suggest('orion_demo', { kind: 'spotlight', feedId: line.id, key: 'a' });
    expect(await F.api.juniors.suggest('orion_demo', { kind: 'spotlight', feedId: line.id, key: 'a' })).toEqual(s1);
    expect(await code(F.api.juniors.suggest('orion_demo', { kind: 'mute', childId: 'c_maya' }))).toBe('invalid');
    await F.api.juniors.suggest('orion_demo', { kind: 'character', childId: 'c_m1' });
    expect(await code(F.api.juniors.resolve('orion_demo', s1.id, true))).toBe('forbidden'); /* only the lead decides */
    await asGrace();
    const a = await F.api.facilitator.assist('orion_demo');
    expect(a.junior.map(x => x.kind).sort()).toEqual(['character', 'spotlight']);
    expect(a.helpers[0].firstName).toBe('Jasper');
    await F.api.juniors.resolve('orion_demo', s1.id, true);
    expect((await F.api.facilitator.assist('orion_demo')).junior).toHaveLength(1);
    await F.api.juniors.remove('orion_demo', jasper());
    await F.api.auth.mockAs(jasper());
    expect(await code(F.api.juniors.join('orion_demo'))).toBe('forbidden');
    expect(await code(F.api.juniors.suggest('orion_demo', { kind: 'character', childId: 'c_m1' }))).toBe('forbidden');
  });
  it('a teen helps only with their parent’s and our team’s approval and every family in the squad opted in', async () => {
    live(); await asGrace();
    const db = M.db(), j = jasper(), app = db.juniorApplications.find(x => x.childId === j);
    const orion = Object.values(db.children).filter(c => c.squadId === 'orion' && !c.suspended);
    expect(orion.every(c => db.juniorOptIns[c.familyId][c.id].on)).toBe(true);   /* the demo squad said yes */
    const refused = async () => { try { await F.api.juniors.invite('orion_demo', j); return null; } catch (e) { return [e.code, e.reason]; } };
    /* (3) one family withdraws: the lead sees why, and the invite is refused */
    const maya = db.children.c_maya; db.juniorOptIns[maya.familyId].c_maya = { on: false, at: Date.now() }; M.save();
    const el = (await F.api.juniors.eligible('orion_demo'))[0];
    expect(el).toMatchObject({ childId: j, blocked: 'opt_in', optIn: { on: orion.length - 1, of: orion.length } });
    expect(JSON.stringify(el)).not.toContain('c_maya');                            /* counts only, never which family */
    expect(await refused()).toEqual(['forbidden', 'opt_in']);
    /* a child with no answer yet counts as no (off by default) */
    delete db.juniorOptIns[maya.familyId].c_maya; M.save();
    expect(await refused()).toEqual(['forbidden', 'opt_in']);
    db.juniorOptIns[maya.familyId].c_maya = { on: true, at: Date.now() }; M.save();
    /* (2) staff approval */
    app.staff.status = 'pending'; app.status = 'pending'; M.save();
    expect(await refused()).toEqual(['forbidden', 'staff']);
    /* (1) the teen's own parent */
    app.parentApproval.status = 'pending'; M.save();
    expect(await refused()).toEqual(['forbidden', 'parent']);
    app.parentApproval.status = 'approved'; app.staff.status = 'approved'; app.status = 'approved'; M.save();
    expect(await refused()).toBe(null);
    /* withdrawn after the invite: the join is refused, and an open console closes */
    await F.api.auth.mockAs(j);
    const jr = await F.api.juniors.join('orion_demo'); let gone = false; jr.on('event', e => { if (e.type === 'removed') gone = true; });
    M.db().juniorOptIns[maya.familyId].c_maya = { on: false, at: Date.now() }; M.save();
    for (let i = 0; i < 80 && !gone; i++) await new Promise(res => setTimeout(res, 25));
    expect(gone).toBe(true);
    const e = await F.api.juniors.join('orion_demo').then(() => null, x => x);
    expect(e).toMatchObject({ code: 'forbidden', reason: 'opt_in' });
  });
  it('children who aren’t approved juniors can’t use any of it', async () => {
    live(); await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.juniors.sessions())).toBe('forbidden');
    expect(await code(F.api.juniors.join('orion_demo'))).toBe('forbidden');
  });
});
