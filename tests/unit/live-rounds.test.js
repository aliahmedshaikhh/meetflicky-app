/* Phases 6 and 7 in the live engine (mock/live-engine.js): Spot the fake, Steelman, Fallacy cards, squad vs squad,
   formal debates, replays, values packs and voice input; plus the review fixes A4/A5 (Face-off checks, both Face-off lines,
   private pause/mute/late, attendance across a host hand-over). The real server must pass the same cases. */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let w, Eng, cfg, now;
const T0 = Date.UTC(2026, 11, 14, 12, 0);
const kid = (id, step = null, charge = 0, extra = {}) => ({ id, firstName: id.toUpperCase(), colour: '#000', step, charge, ...extra });
const F_ = { role: 'facilitator', userId: 'u_f' }, C = id => ({ role: 'child', childId: id });
const REASON = 'No, because practising helps you remember.', BOTH = 'Yes because kids need time to rest, for example my brother was so tired last week';
function room({ type = 'squadlive', max = 8, members, ...extra } = {}) {
  return Eng.create({ id: 'orion_2026-12-14', squad: { id: 'orion', name: 'Orion', type, max }, startsAt: T0, minutes: 45, question: 'Q?',
    members: members || [kid('a'), kid('b'), kid('c'), kid('d')], facilitator: type === 'squadlive' ? { userId: 'u_f', firstName: 'Grace' } : null, ...extra }, cfg);
}
const run = (st, cmd, actor, ctx) => { now += 1000; return Eng.apply(st, cmd, actor, now, cfg, ctx); };
function live(st, ids = Object.keys(st.players)) {
  for (const id of ids) st = run(st, { type: 'join' }, C(id)).state;
  st = run(st, { type: 'join' }, F_).state;
  return run(st, { type: 'start' }, F_).state;
}
const toRound = (st, r) => { while (st.round < r) st = run(st, { type: 'nextRound' }, F_).state; return st; };
const said = r => r.events.find(e => e.type === 'said');

beforeEach(() => { w = load(); Eng = w.FlickyLive; cfg = w.Flicky.mock.CONFIG; now = T0; });

describe('Face-offs (spec §4)', () => {
  /* Steps a 1 … f 6. a and b say yes, d and e say no; each reaches 3 Sparks in Give your reason, so two Face-offs are
     queued: d against a, then e against b. Round 3 (index 2) plays them. */
  function faceoffRoom({ round = 2 } = {}) {
    let st = live(room({ members: [kid('a', 1), kid('b', 2), kid('c', 3), kid('d', 4), kid('e', 5), kid('f', 6)] }));
    for (const [id, side] of [['a', 'yes'], ['b', 'yes'], ['d', 'no'], ['e', 'no']]) st = run(st, { type: 'side', side }, C(id)).state;
    st = toRound(st, 1);
    for (const id of ['a', 'd', 'b', 'e']) st = run(st, { type: 'say', text: BOTH }, C(id)).state;
    return toRound(st, round);
  }

  it('pairs are queued in Give your reason, opposite sides only, one Face-off per child', () => {
    const st = faceoffRoom({ round: 1 });
    expect(st.faceoffQueue).toEqual([['d', 'a'], ['e', 'b']]);
    const more = run(st, { type: 'say', text: BOTH }, C('a')).state; /* a is already in a Face-off */
    expect(more.faceoffQueue.length).toBe(2);
    expect(cfg.scoring.faceoffAt).toBe(3);
  });

  it('the Face-off waits for BOTH lines before the vote, and refuses empty or repeated lines', () => {
    let st = faceoffRoom();
    expect(st.faceoff).toMatchObject({ challenger: 'd', defender: 'a', phase: 'lines' });
    st = run(st, { type: 'faceoffLine', text: BOTH }, C('d')).state;
    expect(Eng.view(st, C('e')).faceoff.lines.challenger).toBe(null); /* nobody reads a line before the vote */
    expect(() => run(st, { type: 'faceoffLine', text: 'Again!' }, C('d'))).toThrow(/sent/);
    expect(() => run(st, { type: 'faceoffLine', text: '   ' }, C('a'))).toThrow();
    st = run(st, { type: 'faceoffLine', text: REASON }, C('a')).state;
    expect(st.faceoff.phase).toBe('vote');
    expect(st.faceoff.lines.defender.text).toBe(REASON);
  });

  it('without lines, the timer moves the Face-off to the vote with each child’s best reason', () => {
    let st = faceoffRoom();
    st = Eng.tick(st, st.faceoff.endsAt + 1, cfg).state;
    expect(st.faceoff.phase).toBe('vote');
    expect(st.faceoff.lines.challenger.text).toBe(BOTH);
  });

  it('a queued Face-off re-checks when it opens: a child who went away is never put in one', () => {
    let st = faceoffRoom();
    st = run(st, { type: 'leave' }, C('e')).state; /* e goes away while waiting */
    const r = run(st, { type: 'closeVote' }, F_);
    expect(r.state.faceoff).toBe(null);
    expect(r.events.find(e => e.type === 'faceoffCancelled')).toMatchObject({ childId: 'e' });
    expect(Eng.eventFor(r.events.find(e => e.type === 'faceoffCancelled'), C('c'))).toBe(null);
    expect(r.state.players.b.step).toBe(2);
  });

  it('a facilitator’s Face-off needs both children in the room, in the Face-off round', () => {
    let st = faceoffRoom({ round: 1 });
    expect(() => run(st, { type: 'startFaceoff', challenger: 'f', defender: 'c' }, F_)).toThrow(/round 3/);
    st = toRound(st, 2); st = run(st, { type: 'closeVote' }, F_).state; st = run(st, { type: 'closeVote' }, F_).state;
    st = run(st, { type: 'leave' }, C('c')).state;
    expect(() => run(st, { type: 'startFaceoff', challenger: 'f', defender: 'c' }, F_)).toThrow();
  });

  it('in a real session a bot standing in for an absent child is never paired', () => {
    let st = live(room({ members: [kid('a', 1), kid('b', 2), kid('c', 3)] }));
    st = run(st, { type: 'side', side: 'yes' }, C('a')).state; st = run(st, { type: 'side', side: 'no' }, C('b')).state;
    st = toRound(st, 1);
    st = run(st, { type: 'leave' }, C('b')).state;
    st = run(st, { type: 'bot', childId: 'b', on: true }, { role: 'system' }).state;
    st = run(st, { type: 'say', text: BOTH }, C('b')).state; st = run(st, { type: 'say', text: BOTH }, C('a')).state;
    expect(st.faceoffQueue).toEqual([]);
    expect(Eng.view(st, C('a')).players.b.online).toBe(false);
  });
});

describe('review fix A5 and attendance', () => {
  it('remove takes a child out, raises a high flag for a human, and only that child hears it', () => {
    const st = live(room());
    const r = run(st, { type: 'remove', childId: 'a' }, F_);
    expect(r.state.players.a.removed).toBe(true); expect(r.state.players.a.paused).toBe(true);
    const flag = r.state.flags.find(f => f.childId === 'a');
    expect(flag.priority).toBe('high'); expect(flag.status).toBe('open');
    const e = r.events.find(x => x.type === 'remove');
    expect(Eng.eventFor(e, C('b'))).toBe(null); expect(Eng.eventFor(e, C('a'))).toBeTruthy();
    expect(() => run(st, { type: 'remove', childId: 'a' }, C('b'))).toThrow();
  });
  it('typing shows ••• to the squad (never the text), lapses on its own, and stops on a line or a pause', () => {
    let st = toRound(live(room()), 1);
    let r = run(st, { type: 'typing', on: true, text: 'secret' }, C('a'));
    expect(Eng.eventFor(r.events.find(e => e.type === 'typing'), C('b'))).toMatchObject({ childId: 'a', on: true });
    expect(Eng.view(r.state, C('b')).players.a.typing).toBe(true);
    expect(JSON.stringify(Eng.view(r.state, C('b')))).not.toContain('secret');
    /* it lapses after config.live.typingSeconds without another nudge */
    const t = Eng.tick(r.state, now + (cfg.live?.typingSeconds ?? 6) * 1000 + 1, cfg);
    expect(t.state.players.a.typing).toBe(false); expect(t.events.some(e => e.type === 'typing' && !e.on)).toBe(true);
    /* sending a line stops it */
    st = run(r.state, { type: 'typing', on: true }, C('a')).state;
    r = run(st, { type: 'say', text: REASON }, C('a'));
    expect(Eng.view(r.state, C('b')).players.a.typing).toBe(false);
    /* a pause stops it, and a paused child can't start again */
    st = run(r.state, { type: 'typing', on: true }, C('a')).state;
    r = run(st, { type: 'pause', childId: 'a' }, F_);
    expect(Eng.view(r.state, C('b')).players.a.typing).toBe(false);
    expect(() => run(r.state, { type: 'typing', on: true }, C('a'))).toThrow();
    expect(() => run(st, { type: 'typing', on: true }, F_)).toThrow();
  });
  it('children never hear who else is paused, muted or late', () => {
    let st = live(room());
    const p = run(st, { type: 'pause', childId: 'a' }, F_), m = run(p.state, { type: 'mute', childId: 'a' }, F_);
    for (const e of [...p.events, ...m.events]) { expect(Eng.eventFor(e, C('b'))).toBe(null); expect(Eng.eventFor(e, C('a'))).toBeTruthy(); }
    const v = Eng.view(m.state, C('b'));
    expect(v.players.a.muted).toBe(undefined); expect(v.players.a.paused).toBe(undefined);
    st = toRound(live(room(), ['a', 'b']), 1);
    const late = run(st, { type: 'join' }, C('c'));
    const e = late.events.find(x => x.type === 'presence');
    expect(e.late).toBe(true);
    expect(Eng.eventFor(e, C('a')).late).toBe(undefined);
    expect(Eng.view(late.state, C('a')).players.c.late).toBe(undefined);
  });

  it('a host hand-over keeps attendance minutes, and late is decided by the first join only', () => {
    let st = room();
    st = run(st, { type: 'join' }, C('a')).state; /* a arrives in the waiting room */
    st = run(st, { type: 'join' }, F_).state; st = run(st, { type: 'start' }, F_).state;
    now += 10 * 6e4;
    st = Eng.apply(st, { type: 'handover' }, { role: 'system' }, now, cfg).state;
    expect(st.players.a.online).toBe(false);
    st = run(st, { type: 'nextRound' }, F_).state; st = run(st, { type: 'nextRound' }, F_).state;
    st = run(st, { type: 'join' }, C('a')).state; /* the tab says hello to the new host */
    expect(st.players.a.late).toBe(false);
    now += 5 * 6e4;
    st = run(st, { type: 'end' }, F_).state;
    expect(Eng.results(st).find(r => r.childId === 'a').minutes).toBe(15);
  });

  it('joining briefly in round 1, leaving and coming back later is not late', () => {
    let st = live(room(), ['a', 'b']);
    st = run(st, { type: 'leave' }, C('a')).state;
    st = toRound(st, 2);
    st = run(st, { type: 'join' }, C('a')).state;
    expect(st.players.a.late).toBe(false);
  });
});

describe('Spot the fake (Phase 6)', () => {
  it('runs in round 1 only when the session has it, keeps the answer secret, and scores right answers with a clue when it closes', () => {
    let st = live(room({ bonus: [] }));
    expect(() => run(st, { type: 'startFake' }, F_)).toThrow();
    st = live(room());
    expect(() => run(st, { type: 'startFake' }, C('a'))).toThrow();
    st = run(st, { type: 'startFake' }, F_).state;
    const k = st.fake, right = k.real ? 'real' : 'fake', wrong = k.real ? 'fake' : 'real';
    const va = Eng.view(st, C('a'));
    expect(va.fake.real).toBe(null); expect(JSON.stringify(va)).not.toContain('"real":' + k.real);
    st = run(st, { type: 'fake', answer: right, text: 'Nobody says who found this out' }, C('a')).state;
    expect(() => run(st, { type: 'fake', answer: right, text: 'again again again' }, C('a'))).toThrow();
    expect(st.players.a.earned).toBe(0); /* nothing until it closes */
    st = run(st, { type: 'fake', answer: wrong, text: 'It sounds like a real thing' }, C('b')).state;
    st = run(st, { type: 'fake', answer: right, text: 'x' }, C('c')).state; /* right, but no clue */
    st = run(st, { type: 'closeFake' }, F_).state;
    expect(st.players.a.earned).toBe(cfg.spotFake.points);
    expect(st.players.b.earned).toBe(0); expect(st.players.c.earned).toBe(0);
    const vb = Eng.view(st, C('b'));
    expect(vb.fake.real).toBe(k.real); expect(vb.fake.correct).toBe(false);
    expect(vb.feed.filter(f => f.kind === 'fakeResult').map(f => f.childId)).toEqual(['b']);
  });

  it('Playground opens it by itself and it closes when everyone has answered', () => {
    let st = room({ type: 'playground', max: 12, members: [kid('a'), kid('b')] });
    st = run(st, { type: 'join' }, C('a')).state; st = run(st, { type: 'join' }, C('b')).state;
    st = Eng.tick(st, T0 + 1, cfg).state;
    st = Eng.tick(st, st.roundStartedAt + cfg.spotFake.playgroundDelaySeconds * 1000, cfg).state;
    expect(st.fake.open).toBe(true);
    now = st.roundStartedAt + cfg.spotFake.playgroundDelaySeconds * 1000;
    st = run(st, { type: 'fake', answer: 'real', text: 'I read it in a science book' }, C('a')).state;
    st = run(st, { type: 'fake', answer: 'fake', text: 'It sounds too strange to be true' }, C('b')).state;
    expect(st.fake.open).toBe(false);
  });
});

describe('Steelman (Phase 6)', () => {
  it('in Rethink: a real reason for the other side earns the steelman item and a Fairness point; once per child', () => {
    let st = live(room());
    st = run(st, { type: 'side', side: 'yes' }, C('a')).state;
    st = toRound(st, 4);
    expect(() => run(st, { type: 'steelman', text: REASON }, C('a'))).toThrow(/isn’t on/);
    st = run(st, { type: 'startSteelman' }, F_).state;
    const r = run(st, { type: 'steelman', text: REASON }, C('a'));
    expect(said(r)).toMatchObject({ rubric: 'steelman', moment: 'steelman' });
    expect(said(r).points).toBe(cfg.scoring.reason + cfg.scoring.steelman);
    expect(r.state.players.a.character.fairness).toBe(1);
    expect(() => run(r.state, { type: 'steelman', text: REASON }, C('a'))).toThrow();
    const other = Eng.view(r.state, C('b')).feed.find(f => f.moment === 'steelman');
    expect(other.rubric).toBe(undefined); expect(other.for).toBe('no');
    const n = run(r.state, { type: 'steelman', text: 'Yes, because it’s boring.' }, C('b'));
    expect(said(n).points).toBe(0);
    expect(Eng.view(n.state, C('b')).feed.some(f => f.kind === 'nudge' && f.childId === 'b')).toBe(true);
  });
});

describe('Fallacy cards (Phase 6)', () => {
  it('catching the flaw first earns its card; only the winner sees it', () => {
    let st = toRound(live(room()), 3);
    st = run(st, { type: 'startCatch' }, F_).state;
    const fallacy = cfg.flick.catchFlick.flaws.find(f => f.id === st.catch.flaw).fallacy;
    const r = run(st, { type: 'catch', flaw: st.catch.flaw, text: 'Nobody really counted that, it is a made up number' }, C('a'));
    expect(r.state.players.a.cards).toEqual([fallacy]);
    expect(cfg.fallacies.some(f => f.id === fallacy && f.kidName)).toBe(true);
    expect(Eng.view(r.state, C('a')).feed.some(f => f.kind === 'card')).toBe(true);
    expect(Eng.view(r.state, C('b')).feed.some(f => f.kind === 'card')).toBe(false);
    expect(Eng.eventFor(r.events.find(e => e.type === 'card'), C('b'))).toBe(null);
    expect(Eng.results(r.state).find(x => x.childId === 'a').cards).toEqual([fallacy]);
  });
  it('every flaw links to a card with a kid-friendly name', () => {
    for (const f of cfg.flick.catchFlick.flaws) expect(cfg.fallacies.find(x => x.id === f.fallacy)?.kidName).toBeTruthy();
  });
});

describe('squad vs squad (Phase 6)', () => {
  const vs = () => Eng.create({ id: 'vs-orion-kestra-demo', kind: 'versus', squad: { id: 'orion', name: 'Orion · Kestra', type: 'squadlive', max: 6 }, startsAt: T0, minutes: 45, question: 'Q?',
    members: [kid('a', null, 0, { team: 'orion' }), kid('b', null, 0, { team: 'orion' }), kid('c', null, 0, { team: 'orion' }), kid('x', null, 0, { team: 'kestra' }), kid('y', null, 0, { team: 'kestra' }), kid('z', null, 0, { team: 'kestra' })],
    facilitator: { userId: 'u_f', firstName: 'Grace' }, coFacilitators: ['u_g'],
    teams: [{ id: 'orion', name: 'Orion', facilitatorId: 'u_f' }, { id: 'kestra', name: 'Kestra', facilitatorId: 'u_g' }] }, cfg);

  it('shares one room: squad scores for everyone, first names only, and the other squad’s children are marked for each facilitator', () => {
    let st = live(vs());
    st = run(st, { type: 'nextRound' }, F_).state;
    st = run(st, { type: 'say', text: BOTH }, C('a')).state;
    const v = Eng.view(st, C('x'));
    expect(v.teams.map(t => t.id)).toEqual(['orion', 'kestra']);
    expect(v.teams[0].score).toBe(st.players.a.earned); expect(v.teams[1].score).toBe(0);
    expect(v.players.a.team).toBe('orion'); expect(v.players.a.firstName).toBe('A');
    expect(JSON.stringify(v)).not.toMatch(/nickname|"age"|familyId/);
    const g = Eng.view(st, { role: 'facilitator', userId: 'u_g' });
    expect(g.players.a.firstName).toBe('A'); expect(g.players.a.otherSquad).toBe(true); expect(g.players.x.firstName).toBe('X'); expect(g.players.x.otherSquad).toBe(undefined);
    expect(Eng.view(st, F_).players.a.firstName).toBe('A');
    expect(() => run(st, { type: 'nextRound' }, { role: 'facilitator', userId: 'u_g' })).not.toThrow(); /* the other squad's facilitator co-runs it */
  });

  it('ends with the squads’ scores and a winner', () => {
    let st = toRound(live(vs()), 1);
    st = run(st, { type: 'say', text: BOTH }, C('x')).state;
    st = run(st, { type: 'end' }, F_).state;
    expect(st.result.winner).toBe('kestra');
    expect(st.feed.some(f => f.kind === 'teamResult')).toBe(true);
  });
});

describe('formal debate (Phase 7)', () => {
  const debate = () => room({ format: 'debate' });
  it('sides are yes or no; turns are timed and only that side speaks; a rebuttal that answers the other side scores more', () => {
    let st = live(debate());
    expect(() => run(st, { type: 'side', side: 'depends' }, C('a'))).toThrow();
    for (const [id, s] of [['a', 'yes'], ['b', 'yes'], ['c', 'no'], ['d', 'no']]) st = run(st, { type: 'side', side: s }, C(id)).state;
    st = run(st, { type: 'nextRound' }, F_).state;
    expect(st.turn).toMatchObject({ id: 'opening', side: 'yes' });
    expect(Eng.view(st, C('a')).roundName).toBe('opening');
    expect(() => run(st, { type: 'say', text: REASON }, C('c'))).toThrow(/other side/);
    st = run(st, { type: 'say', text: REASON }, C('a')).state;
    expect(() => run(st, { type: 'say', text: REASON }, C('a'))).toThrow();
    st = run(st, { type: 'say', text: REASON }, C('b')).state; /* every yes speaker spoke: the next turn */
    expect(st.turn).toMatchObject({ id: 'opening', side: 'no' });
    st = Eng.tick(st, st.turn.endsAt + 1, cfg).state; /* the timer moves on */
    expect(st.turn).toMatchObject({ id: 'rebuttal', side: 'no', round: 2 });
    now = st.turn.startedAt;
    const r = run(st, { type: 'say', text: 'They said rest matters, but practising helps you remember more.' }, C('c'));
    expect(said(r).rubric).toBe('rebuttal');
    expect(said(r).points).toBe(cfg.scoring.reason + cfg.scoring.turnBonus); /* no rising boost in a debate */
    expect(() => run(r.state, { type: 'challenge', defender: 'a' }, C('c'))).toThrow();
    expect(() => run(r.state, { type: 'startCatch' }, F_)).toThrow();
  });
  it('a closing that sums up earns the closing item, and the debate ends with each side’s average', () => {
    let st = live(debate());
    st = run(st, { type: 'side', side: 'yes' }, C('a')).state; st = run(st, { type: 'side', side: 'no' }, C('b')).state;
    st = toRound(st, 3);
    expect(st.turn).toMatchObject({ id: 'closing', side: 'yes' });
    const r = run(st, { type: 'say', text: 'In conclusion, homework helps you remember, so we should keep it.' }, C('a'));
    expect(said(r).rubric).toBe('closing');
    st = run(r.state, { type: 'say', text: REASON }, C('b')).state;
    expect(st.status).toBe('ended');
    expect(st.result.scores.yes).toBeGreaterThan(0);
    expect(Eng.view(st, C('a')).feed.some(f => f.kind === 'debateResult')).toBe(true);
  });
});

describe('replays, values packs and voice input', () => {
  it('highlights keep the best reasons by first name, never hidden, trimmed or flagged lines', () => {
    let st = toRound(live(room()), 1);
    st = run(st, { type: 'say', text: BOTH }, C('a')).state;
    st = run(st, { type: 'say', text: 'you are stupid' }, C('b')).state;
    st = run(st, { type: 'say', text: 'Homework helps you learn, text 050 123 4567' }, C('c')).state;
    st = run(st, { type: 'say', text: REASON }, C('d')).state;
    const h = Eng.highlights(st, cfg.highlights);
    expect(h.map(x => x.text)).toEqual([BOTH, REASON]);
    expect(h[0].firstName).toBe('A');
    expect(JSON.stringify(h)).not.toMatch(/nickname|childId|stupid|•••/);
  });
  it('the room carries the squad’s values pack; Character (Akhlaq) is the Arabic pack', () => {
    const st = live(room({ valuesPack: 'akhlaq' }));
    expect(Eng.view(st, C('a')).valuesPack).toBe('akhlaq');
    expect(cfg.valuesPacks.akhlaq.name).toBe('Character (Akhlaq)');
    expect(cfg.valuesPacks.akhlaq.promises.length).toBe(4);
    expect(() => run(st, { type: 'nod', childId: 'a' }, F_)).toThrow(/Unknown/);
  });
  it('voice input is offered only in text rooms, to children up to config.voiceInput.maxAge', () => {
    const members = [kid('a', null, 0, { age: cfg.voiceInput.maxAge }), kid('b', null, 0, { age: cfg.voiceInput.maxAge + 1 })];
    let playground = room({ type: 'playground', max: 12, members });
    for (const id of ['a', 'b']) playground = run(playground, { type: 'join' }, C(id)).state;
    expect(Eng.view(playground, C('a')).players.a.voice).toBe(true);
    expect(Eng.view(playground, C('b')).players.b.voice).toBe(false);
    expect(Eng.view(playground, C('b')).players.a.voice).toBe(undefined);
    expect(Eng.view(live(room({ members })), C('a')).players.a.voice).toBe(false); /* a voice room has real voices */
  });
});

describe('parent observers (watch only)', () => {
  const OBS = (u = 'u_p1', fam = 'fam_a', kids = ['a']) => ({ role: 'observer', userId: u, familyId: fam, childIds: kids });
  it('join only while waiting or live, up to config.observe.maxWatchers; no command but leave', () => {
    const c2 = { ...cfg, observe: { maxWatchers: 2 } };
    let st = room();
    st = Eng.apply(st, { type: 'join' }, OBS(), now, c2).state;
    st = Eng.apply(st, { type: 'join' }, OBS('u_p1'), now, c2).state; /* a second tab of the same parent is fine */
    st = Eng.apply(st, { type: 'join' }, OBS('u_p2', 'fam_b', ['b']), now, c2).state;
    expect(() => Eng.apply(st, { type: 'join' }, OBS('u_p3', 'fam_c', ['c']), now, c2)).toThrow(/watching/);
    for (const type of ['side', 'say', 'vote', 'challenge', 'hand', 'mic', 'report', 'start']) expect(() => Eng.apply(st, { type, text: REASON, side: 'yes' }, OBS(), now, c2)).toThrow();
    const left = Eng.apply(st, { type: 'leave' }, OBS('u_p2'), now, c2);
    expect(left.events).toEqual([{ type: 'watching', count: 1 }]);
    st = Eng.apply(left.state, { type: 'join' }, OBS('u_p3', 'fam_c', ['c']), now, c2).state;
    expect(Eng.view(st, C('a')).watching).toBe(2); expect(Eng.view(st, F_).watching).toBe(2);
    st = run(st, { type: 'join' }, F_).state; st = run(st, { type: 'start' }, F_).state; st = run(st, { type: 'end' }, F_).state;
    expect(() => Eng.apply(st, { type: 'join' }, OBS('u_p4', 'fam_d', ['d']), now, c2)).toThrow(/waiting or live/);
  });

  it('sees first names and sides, more only for their own children, public reasons only, and no private events', () => {
    let st = toRound(live(room()), 1);
    st = run(st, { type: 'say', text: BOTH }, C('a')).state;
    st = run(st, { type: 'say', text: 'you are stupid' }, C('b')).state;
    const r = run(st, { type: 'say', text: REASON }, C('c'));
    st = r.state;
    st = run(st, { type: 'pause', childId: 'b' }, F_).state;
    const v = Eng.view(st, OBS('u_p1', 'fam_a', ['a']));
    expect(v.observer).toBe(true); expect(v.me).toBe(null); expect(v.question).toBe('Q?'); expect(v.facilitator.firstName).toBe('Grace');
    expect(v.players.a.firstName).toBe('A'); expect(v.players.a.mine).toBe(true); expect(v.players.c.firstName).toBe('C');
    expect(Object.keys(v.players.c).sort()).toEqual(['colour', 'firstName', 'icon', 'id', 'online', 'side', 'step', 'team']);
    for (const p of Object.values(v.players)) { expect(p.paused).toBe(undefined); expect(p.muted).toBe(undefined); expect(p.late).toBe(undefined); expect(p.charge).toBe(undefined); }
    const texts = v.feed.filter(f => f.kind === 'reason').map(f => f.text);
    expect(texts).toEqual([BOTH, REASON]);
    expect(v.feed.find(f => f.childId === 'c').points).toBe(undefined); /* Flick's call on another child stays private */
    expect(v.feed.find(f => f.childId === 'a').points).toBeGreaterThan(0);
    expect(v.flags).toBe(undefined); expect(v.faceoff).toBe(undefined); expect(v.catch).toBe(undefined);
    expect(JSON.stringify(v)).not.toMatch(/stupid|nickname|judge|nudge|safety/);
    const O = OBS();
    expect(Eng.eventFor({ type: 'pause', childId: 'b', on: true }, O)).toBe(null);
    expect(Eng.eventFor({ type: 'mute', childId: 'b', on: true }, O)).toBe(null);
    expect(Eng.eventFor({ type: 'voted', childId: 'b' }, O)).toBe(null);
    expect(Eng.eventFor({ type: 'flag', id: 'x' }, O)).toBe(null);
    expect(Eng.eventFor({ type: 'presence', childId: 'b', online: true, late: true }, O)).toEqual({ type: 'presence', childId: 'b', online: true });
    expect(Eng.eventFor(said(r), O)).toEqual({ type: 'said', childId: 'c', feedId: said(r).feedId });
  });
});
