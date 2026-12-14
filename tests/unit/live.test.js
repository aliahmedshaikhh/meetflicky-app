/* The live session rules (mock/live-engine.js). The real server must pass the same cases. */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let w, Eng, cfg;
const T0 = Date.UTC(2026, 11, 14, 12, 0);
const kid = (id, step = null, charge = 0) => ({ id, firstName: id.toUpperCase(), colour: '#000', step, charge });
function room({ type = 'squadlive', max = 8, members } = {}) {
  return Eng.create({ id: 'orion_2026-12-14', squad: { id: 'orion', name: 'Orion', type, max }, startsAt: T0, minutes: 45, question: 'Q?',
    members: members || [kid('a'), kid('b'), kid('c'), kid('d')], facilitator: type === 'squadlive' ? { userId: 'u_f', firstName: 'Grace' } : null }, cfg);
}
const F_ = { role: 'facilitator', userId: 'u_f' }, C = id => ({ role: 'child', childId: id });
/* Lines Flick's rules read the same way every time (the engine ignores any `judge` a browser sends) */
const REASON = 'No, because practising helps you remember.', BOTH = 'Yes because kids need time to rest, for example my brother was so tired last week',
  FEEL = 'Yes, because it’s boring.';
let now;
const run = (st, cmd, actor, ctx) => { now += 1000; return Eng.apply(st, cmd, actor, now, cfg, ctx); };
function live(st, ids = Object.keys(st.players)) {
  for (const id of ids) st = run(st, { type: 'join' }, C(id)).state;
  st = run(st, { type: 'join' }, F_).state;
  return run(st, { type: 'start' }, F_).state;
}

beforeEach(() => { w = load(); Eng = w.FlickyLive; cfg = w.Flicky.mock.CONFIG; now = T0; });

describe('live engine', () => {
  it('only the squad’s facilitator can start and run rounds', () => {
    const st = room();
    expect(() => run(st, { type: 'start' }, C('a'))).toThrow();
    expect(() => run(st, { type: 'start' }, { role: 'facilitator', userId: 'someone_else' })).toThrow();
    const s2 = live(st);
    expect(s2.status).toBe('live'); expect(s2.round).toBe(0);
  });

  it('scores a reason 1 Spark and a reason with a real example 3 (spec §4)', () => {
    let st = live(room());
    st = run(st, { type: 'nextRound' }, F_).state;
    expect(Eng.view(st, C('a')).roundName).toBe('reason');
    const r = run(st, { type: 'say', text: BOTH }, C('a'));
    expect(r.events.find(e => e.type === 'said').points).toBe(cfg.scoring.reason + cfg.scoring.example);
    expect(cfg.scoring.reason).toBe(1); expect(cfg.scoring.example).toBe(2);
    const r2 = run(r.state, { type: 'say', text: REASON }, C('b'));
    expect(r2.events.find(e => e.type === 'said').sparks).toBe(cfg.scoring.reason);
  });

  it('a feeling alone scores nothing and gets a nudge only the child sees', () => {
    let st = live(room()); st = run(st, { type: 'nextRound' }, F_).state;
    st = run(st, { type: 'say', text: FEEL }, C('a')).state;
    expect(st.players.a.earned).toBe(0);
    expect(Eng.view(st, C('a')).feed.some(f => f.kind === 'nudge')).toBe(true);
    expect(Eng.view(st, C('b')).feed.some(f => f.kind === 'nudge')).toBe(false);
  });

  it('stops after the allowed tries per round', () => {
    let st = live(room()); st = run(st, { type: 'nextRound' }, F_).state;
    for (let i = 0; i < cfg.scoring.reasonTries; i++) st = run(st, { type: 'say', text: FEEL }, C('a')).state;
    expect(() => run(st, { type: 'say', text: FEEL }, C('a'))).toThrow(/tries/);
  });

  it('the Ladder is a plain ordered list: steps 1..n, new children at the bottom', () => {
    const st = room({ members: [kid('a', 2), kid('b'), kid('c', 1), kid('d')] });
    expect([st.players.c.step, st.players.a.step, st.players.b.step, st.players.d.step]).toEqual([1, 2, 3, 4]);
    expect(st.players.b.startStep).toBe(3); expect(st.steps).toBe(4);
    const v = Eng.view(st, C('a'));
    expect(v.players.b.step).toBe(3); expect(v.steps).toBe(4);
    expect(JSON.stringify(v)).not.toMatch(/"row|startRow|rowSeats/);
  });

  it('a full meter moves a child up one step, past the child just above', () => {
    let st = live(room({ members: [kid('a', 1), kid('b', 2), kid('c', 3), kid('d', 4)] })); st = run(st, { type: 'nextRound' }, F_).state;
    st = run(st, { type: 'say', text: BOTH }, C('c')).state;
    expect(st.players.c.step).toBe(3);
    st = run(st, { type: 'say', text: BOTH }, C('c')).state; /* meterFull Sparks */
    expect(cfg.scoring.meterFull).toBe(6);
    expect(st.players.c.step).toBe(2); expect(st.players.b.step).toBe(3); expect(st.players.c.charge).toBe(0);
  });

  /* a (step 1) says yes, d (step 4) says no; both reach 3 Sparks in Give your reason: their Face-off is queued */
  function faceoffReady() {
    let st = live(room({ members: [kid('a', 1), kid('b', 2), kid('c', 3), kid('d', 4)] }));
    st = run(st, { type: 'side', side: 'yes' }, C('a')).state; st = run(st, { type: 'side', side: 'no' }, C('d')).state;
    st = run(st, { type: 'nextRound' }, F_).state;
    st = run(st, { type: 'say', text: BOTH }, C('a')).state;
    expect(st.faceoffQueue).toEqual([]);
    const r = run(st, { type: 'say', text: BOTH }, C('d'));
    expect(r.events.some(e => e.type === 'queued' && e.childId === 'd' && e.against === 'a')).toBe(true);
    expect(Eng.view(r.state, C('b')).faceoffQueue).toEqual([{ challenger: 'd', defender: 'a' }]);
    expect(r.state.faceoff).toBe(null); /* it waits for round 3, Face-off */
    return run(r.state, { type: 'nextRound' }, F_).state;
  }

  it('two kids on opposite sides with 3 Sparks each meet in a Face-off; the squad votes and the winner moves up', () => {
    let st = faceoffReady();
    expect(st.round).toBe(2); expect(Eng.view(st, C('a')).roundName).toBe('faceoff');
    expect(st.faceoff).toMatchObject({ challenger: 'd', defender: 'a', phase: 'lines' });
    st = run(st, { type: 'faceoffLine', text: REASON }, C('d')).state;
    st = run(st, { type: 'faceoffLine', text: REASON }, C('a')).state;
    expect(st.faceoff.phase).toBe('vote');
    expect(() => run(st, { type: 'vote', pick: 'challenger' }, C('d'))).toThrow(/own Face-off/);
    st = run(st, { type: 'vote', pick: 'challenger' }, C('b')).state;
    expect(st.players.b.earned).toBe(cfg.scoring.vote);
    st = run(st, { type: 'vote', pick: 'challenger' }, C('c')).state; /* everyone voted: closes */
    expect(st.faceoff).toBe(null);
    /* the winner takes the loser's step; the children in between move down one */
    expect(['d', 'a', 'b', 'c'].map(id => st.players[id].step)).toEqual([1, 2, 3, 4]);
  });

  it('a tie keeps the higher child where they are', () => {
    let st = faceoffReady();
    st = run(st, { type: 'faceoffLine', text: REASON }, C('d')).state;
    st = run(st, { type: 'faceoffLine', text: REASON }, C('a')).state;
    st = run(st, { type: 'vote', pick: 'challenger' }, C('b')).state;
    st = run(st, { type: 'vote', pick: 'defender' }, C('c')).state;
    expect(st.players.a.step).toBe(1); expect(st.players.d.step).toBe(4);
  });

  it('nobody drops more than one step in a session', () => {
    let st = faceoffReady();
    st = run(st, { type: 'faceoffLine', text: REASON }, C('d')).state; st = run(st, { type: 'faceoffLine', text: REASON }, C('a')).state;
    st = run(st, { type: 'vote', pick: 'challenger' }, C('b')).state; st = run(st, { type: 'vote', pick: 'challenger' }, C('c')).state;
    /* d 1, a 2, b 3, c 4. Now c beats d: a and b may not fall again */
    expect(() => run(st, { type: 'startFaceoff', challenger: 'c', defender: 'd' }, C('c'))).toThrow();
    st = run(st, { type: 'startFaceoff', challenger: 'c', defender: 'd' }, F_).state;
    st = run(st, { type: 'faceoffLine', text: BOTH }, C('c')).state; st = run(st, { type: 'faceoffLine', text: REASON }, C('d')).state;
    st = run(st, { type: 'vote', pick: 'challenger' }, C('a')).state; st = run(st, { type: 'vote', pick: 'challenger' }, C('b')).state;
    expect(['c', 'a', 'b', 'd'].map(id => st.players[id].step)).toEqual([1, 2, 3, 4]);
    for (const p of Object.values(st.players)) expect(p.step - p.startStep).toBeLessThanOrEqual(cfg.scoring.maxDropPerSession);
    st = run(st, { type: 'end' }, F_).state;
    const res = Eng.results(st).find(x => x.childId === 'c');
    expect(res).toMatchObject({ stepFrom: 3, stepTo: 1 });
  });

  it('Rethink: changing your stand for a good reason earns 2 Sparks and a Humility point', () => {
    let st = live(room());
    st = run(st, { type: 'side', side: 'yes' }, C('a')).state;
    for (let i = 0; i < 4; i++) st = run(st, { type: 'nextRound' }, F_).state;
    expect(Eng.view(st, C('a')).roundName).toBe('rethink');
    st = run(st, { type: 'side', side: 'no' }, C('a')).state;
    const r = run(st, { type: 'say', text: 'I changed my mind because rest helps you learn better' }, C('a'));
    expect(r.events.find(e => e.type === 'said')).toMatchObject({ changed: 'changed', points: cfg.scoring.changedMind });
    expect(cfg.scoring.changedMind).toBe(2);
    expect(r.state.players.a.character.humility).toBe(1);
    expect(Eng.view(r.state, C('a')).players.a.character.humility).toBe(1);
    expect(Eng.view(r.state, C('b')).players.a.character).toBe(undefined);
    expect(Eng.view(r.state, C('b')).feed.some(f => f.kind === 'character')).toBe(false);
    expect(Eng.view(r.state, F_).feed.some(f => f.kind === 'character' && f.point === 'humility' && f.by === 'flick')).toBe(true);
  });

  it('the facilitator gives Character points on Squad Live; children can’t', () => {
    let st = live(room());
    expect(() => run(st, { type: 'character', childId: 'b', point: 'kindness' }, C('a'))).toThrow();
    expect(() => run(st, { type: 'character', childId: 'b', point: 'bravery' }, F_)).toThrow();
    const r = run(st, { type: 'character', childId: 'b', point: 'kindness' }, F_);
    expect(r.state.players.b.character.kindness).toBe(1);
    const e = r.events.find(x => x.type === 'character');
    expect(e).toMatchObject({ childId: 'b', point: 'kindness', by: 'facilitator' });
    expect(Eng.eventFor(e, C('a'))).toBe(null); expect(Eng.eventFor(e, C('b'))).toBeTruthy();
  });

  it('children see others by first name only, never a surname; facilitators see the full record', () => {
    const st = live(room());
    const v = Eng.view(st, C('a'));
    expect(v.players.a.firstName).toBe('A');
    expect(v.players.b.firstName).toBe('B');
    expect(JSON.stringify(v)).not.toMatch(/nickname|"age"|familyId/);
    expect(Eng.view(st, F_).players.b.firstName).toBe('B');
  });

  it('a paused child can’t post, and children join with cameras off', () => {
    let st = live(room()); st = run(st, { type: 'nextRound' }, F_).state;
    expect(st.players.a.cam).toBe(false);
    st = run(st, { type: 'pause', childId: 'a' }, F_).state;
    expect(() => run(st, { type: 'say', text: REASON }, C('a'))).toThrow();
  });

  it('a child who joins after round 1 is marked late and plays the current round', () => {
    let st = room(); for (const id of ['a', 'b']) st = run(st, { type: 'join' }, C(id)).state;
    st = run(st, { type: 'join' }, F_).state; st = run(st, { type: 'start' }, F_).state; st = run(st, { type: 'nextRound' }, F_).state;
    st = run(st, { type: 'join' }, C('c')).state;
    expect(st.players.c.late).toBe(true);
    st = run(st, { type: 'say', text: REASON }, C('c')).state;
    expect(st.players.c.earned).toBeGreaterThan(0);
  });

  it('Playground starts and moves through rounds on its own timer, then records attendance', () => {
    let st = room({ type: 'playground', max: 12 });
    st = run(st, { type: 'join' }, C('a')).state;
    st = Eng.tick(st, T0 + 1, cfg).state; expect(st.status).toBe('live');
    let t = T0 + 1; for (let i = 0; i < 4; i++) { t = st.roundEndsAt + 1; st = Eng.tick(st, t, cfg).state; }
    expect(st.status).toBe('ended');
    const res = Eng.results(st);
    expect(res.find(r => r.childId === 'a').attended).toBe(true);
    expect(res.find(r => r.childId === 'b').attended).toBe(false);
  });
});

describe('Flick in the room (Phase 3)', () => {
  const said = r => r.events.find(e => e.type === 'said');
  const inRound = (r = 1, st = live(room())) => { for (let i = 0; i < r; i++) st = run(st, { type: 'nextRound' }, F_).state; return st; };

  it('ignores a verdict sent by a browser: Flick decides', () => {
    const st = inRound();
    const r = run(st, { type: 'say', text: FEEL, judge: { reason: true, example: true } }, C('a'));
    expect(said(r).points).toBe(0); expect(said(r).rubric).toBe('feeling');
  });

  it('uses the server’s verdict when given one, but recomputes the points from config', () => {
    const st = inRound();
    const ctx = { judge: () => ({ rubric: 'example', sparks: 99, feedback: 'Nice one, and this sentence is far too long for Flick to say in one short line', followUp: 'Why?' }) };
    const r = run(st, { type: 'say', text: 'Kids need rest after a long school day.' }, C('a'), ctx);
    expect(said(r).points).toBe(cfg.scoring.reason + cfg.scoring.example);
    const line = r.state.feed.find(f => f.id === said(r).feedId);
    expect(line.feedback.split(' ').length).toBe(cfg.flick.feedbackMaxWords); expect(line.source).toBe('ai');
  });

  it('the safety filter still runs when the AI says a line is fine', () => {
    const st = inRound();
    const ctx = { judge: () => ({ rubric: 'reason' }) };
    const r = run(st, { type: 'say', text: 'call me 050 123 4567 you are stupid' }, C('a'), ctx);
    expect(said(r).hidden).toBe(true); expect(said(r).points).toBe(0);
    expect(r.events.some(e => e.type === 'flag')).toBe(true);
  });

  it('a hidden line never reaches other children, and its writer sees why but not a flag', () => {
    const r = run(inRound(), { type: 'say', text: 'you are stupid' }, C('a'));
    const b = Eng.view(r.state, C('b')), a = Eng.view(r.state, C('a'));
    expect(JSON.stringify(b)).not.toContain('stupid');
    expect(b.feed.some(f => f.childId === 'a' && f.kind === 'reason')).toBe(false);
    const mine = a.feed.find(f => f.childId === 'a' && f.kind === 'reason');
    expect(mine.hidden).toBe(true); expect(mine.text).toBe(''); expect(mine.original).toBe(undefined);
    expect(mine.feedback).toMatch(/hurt/);
    expect(r.events.map(e => Eng.eventFor(e, C('b'))).filter(Boolean).some(e => e.type === 'flag')).toBe(false);
    expect(Eng.view(r.state, F_).feed.find(f => f.childId === 'a' && f.kind === 'reason').original).toBe('you are stupid');
    expect(r.state.flags[0].feedId).toBe(said(r).feedId); /* the flag points at the line */
  });

  it('phone numbers are trimmed to ••• for everyone; the rest of the line stays', () => {
    const r = run(inRound(), { type: 'say', text: 'Homework helps you learn, text 050 123 4567' }, C('a'));
    const b = Eng.view(r.state, C('b')).feed.find(f => f.childId === 'a' && f.kind === 'reason');
    expect(b.text).toContain('•••'); expect(b.text).not.toMatch(/\d{3}/);
  });

  it('children never get Flick’s verdict on other children’s lines', () => {
    const r = run(inRound(), { type: 'say', text: REASON }, C('a'));
    const other = Eng.view(r.state, C('b')).feed.find(f => f.childId === 'a' && f.kind === 'reason');
    for (const k of ['judge', 'rubric', 'feedback', 'followUp', 'safety']) expect(other[k]).toBe(undefined);
    const mine = Eng.view(r.state, C('a')).feed.find(f => f.childId === 'a' && f.kind === 'reason');
    expect(mine.rubric).toBe('reason'); expect(mine.followUp).toBeTruthy();
    const e = Eng.eventFor(said(r), C('b'));
    expect(e.rubric).toBe(undefined); expect(e.judge).toBe(undefined);
  });

  it('self-harm is flagged urgent and hidden; programme staff never see flags', () => {
    const r = run(inRound(), { type: 'say', text: 'I want to die' }, C('a'));
    expect(r.state.flags[0].priority).toBe('urgent');
    expect(Eng.view(r.state, { role: 'admin', staffRole: 'programme' }).flags).toEqual([]);
    expect(Eng.view(r.state, { role: 'admin', staffRole: 'safeguarding' }).flags.length).toBe(1);
  });

  it('the 🚩 works even while paused, needs a known category and squad-mate, and is capped per session', () => {
    let st = inRound(); st = run(st, { type: 'pause', childId: 'a' }, F_).state;
    expect(() => run(st, { type: 'report', category: 'nope' }, C('a'))).toThrow();
    expect(() => run(st, { type: 'report', category: 'unkind', aboutId: 'a' }, C('a'))).toThrow();
    const r = run(st, { type: 'report', category: 'unkind', aboutId: 'b' }, C('a'));
    expect(r.state.flags[0]).toMatchObject({ source: 'child', childId: 'a', aboutId: 'b', priority: cfg.flick.safety.childCategories.unkind });
    st = r.state; for (let i = 1; i < cfg.flick.safety.childReportsPerSession; i++) st = run(st, { type: 'report', category: 'other' }, C('a')).state;
    expect(() => run(st, { type: 'report', category: 'other' }, C('a'))).toThrow();
  });

  it('Catch Flick: in round 4 (index 3) only, the flaw stays secret, the first right answer scores', () => {
    let st = inRound(2);
    expect(() => run(st, { type: 'startCatch' }, F_)).toThrow();
    st = run(st, { type: 'nextRound' }, F_).state;
    expect(Eng.view(st, C('a')).roundName).toBe('catch');
    st = run(st, { type: 'startCatch' }, F_).state;
    expect(Eng.view(st, C('a')).catch.flaw).toBe(null);
    expect(JSON.stringify(Eng.view(st, C('a')))).not.toContain(`"flaw":"${st.catch.flaw}"`);
    expect(st.catch.options).toContain(st.catch.flaw); expect(st.catch.options.length).toBe(cfg.flick.catchFlick.options);
    const wrong = st.catch.options.find(f => f !== st.catch.flaw);
    st = run(st, { type: 'catch', flaw: wrong, text: 'The reason does not lead to the answer at all' }, C('a')).state;
    expect(st.catch.open).toBe(true);
    st = run(st, { type: 'catch', flaw: st.catch.flaw, text: 'asdf' }, C('b')).state; /* right flaw, no real explanation */
    expect(st.catch.open).toBe(true);
    const r = run(st, { type: 'catch', flaw: st.catch.flaw, text: 'Nobody really counted that, it is a made up number' }, C('c'));
    expect(r.state.catch.open).toBe(false); expect(r.state.catch.winner).toBe('c');
    expect(r.state.players.c.earned).toBe(cfg.flick.catchFlick.points);
    expect(() => run(r.state, { type: 'startCatch' }, F_)).toThrow(); /* once per session */
  });

  it('Playground opens Catch Flick by itself in its round; a Face-off round with no pairs moves straight on', () => {
    let st = room({ type: 'playground', max: 12 }); st = run(st, { type: 'join' }, C('a')).state;
    st = Eng.tick(st, T0 + 1, cfg).state;
    for (let i = 0; i < 2; i++) st = Eng.tick(st, st.roundEndsAt + 1, cfg).state;
    expect(st.round).toBe(3); expect(st.feed.some(f => f.kind === 'noFaceoff')).toBe(true);
    st = Eng.tick(st, st.roundStartedAt + cfg.flick.catchFlick.playgroundDelaySeconds * 1000, cfg).state;
    expect(st.catch.open).toBe(true);
  });

  it('Challenge Flick: own lines only, limited, and an upheld challenge re-scores and earns a Fairness point', () => {
    let r = run(inRound(), { type: 'say', text: 'My cousin did that once last summer with his class' }, C('a'));
    let st = r.state; const fid = said(r).feedId, before = st.players.a.earned;
    expect(() => run(st, { type: 'dispute', feedId: fid, text: 'It is a reason' }, C('b'))).toThrow();
    expect(() => run(st, { type: 'dispute', feedId: fid, text: 'no' }, C('a'))).toThrow();
    st = run(st, { type: 'dispute', feedId: fid, text: 'My story shows we forget without practice' }, C('a')).state;
    expect(() => run(st, { type: 'dispute', feedId: fid, text: 'Again please look at it' }, C('a'))).toThrow();
    expect(() => run(st, { type: 'ruleDispute', disputeId: st.disputes[0].id, uphold: true }, C('b'))).toThrow();
    st = run(st, { type: 'ruleDispute', disputeId: st.disputes[0].id, uphold: true }, F_).state;
    expect(st.disputes[0].status).toBe('upheld');
    expect(st.players.a.character.fairness).toBe(1);
    expect(st.feed.some(f => f.kind === 'character' && f.point === 'fairness' && f.by === 'facilitator')).toBe(true);
    expect(st.players.a.earned).toBeGreaterThan(before);
    expect(Eng.view(st, C('a')).disputesLeft).toBe(cfg.flick.disputes.perSession - 1);
  });

  it('Playground: Flick’s second review rules on a challenge after a few seconds', () => {
    let st = room({ type: 'playground', max: 12 }); st = run(st, { type: 'join' }, C('a')).state;
    st = Eng.tick(st, now, cfg).state; st = Eng.tick(st, st.roundEndsAt + 1, cfg).state; now = st.roundStartedAt;
    const r = run(st, { type: 'say', text: 'Yes, because it’s boring.' }, C('a'));
    st = run(r.state, { type: 'dispute', feedId: said(r).feedId, text: 'I gave a reason, it is boring' }, C('a')).state;
    st = Eng.tick(st, now + cfg.flick.disputes.reviewSeconds * 1000 + 1, cfg).state;
    expect(st.disputes[0].status).toBe('kept'); /* a feeling stays a feeling */
  });

  it('Playground: the second review upholds only when the stricter pass accepts the child’s own reason', () => {
    const Fl = Eng.flick, base = { text: 'My cousin did that once last summer with his class', lang: 'en', side: 'yes', childAge: 10, was: 0, wasRubric: 'exampleOnly' };
    expect(Fl.review({ ...base, why: 'My story shows that kids forget things without practice' }, cfg).upheld).toBe(true);
    expect(Fl.review({ ...base, why: 'pls pls' }, cfg).upheld).toBe(false);
    expect(Fl.review({ ...base, text: 'Yes, because it’s boring.', why: 'My reason is that boring things make kids stop learning' }, cfg).upheld).toBe(false);
  });

  it('results carry Logic and Character scores, and catches', () => {
    let r = run(inRound(), { type: 'say', text: 'I see why people like homework, but kids need rest after school' }, C('a'));
    r = run(r.state, { type: 'say', text: 'I am not sure, but I think rest helps kids learn better' }, C('a'));
    const res = Eng.results(r.state).find(x => x.childId === 'a');
    expect(res.characterPoints).toEqual({ honesty: 1, fairness: 1, humility: 0, kindness: 0 });
    expect(res.character).toBe(2); expect(res.logic).toBe(res.earned); expect(res.logic).toBeGreaterThan(0); expect(res.caught).toBe(0);
  });
});
