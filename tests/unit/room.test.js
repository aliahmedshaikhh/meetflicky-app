/* The live room, v2 (ladder/): raise hand in rooms Flick runs (queue, quiet kids first, spotlight, privacy), the Room
   look (per child, every look readable), sentence starters from config, and the practice room's Spot the fake timing. */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.js';

const root = resolve(import.meta.dirname, '../..');
const src = f => readFileSync(resolve(root, f), 'utf8');
let w, Eng, cfg, now;
const T0 = Date.UTC(2026, 11, 14, 12, 0);
const kid = (id, step = null) => ({ id, firstName: id.toUpperCase(), colour: '#000', step, charge: 0, world: 'club' });
const C = id => ({ role: 'child', childId: id });
const REASON = 'No, because practising helps you remember.';
function room({ type = 'playground', kind, minutes = 45 } = {}) {
  return Eng.create({ id: 'orion_x', squad: { id: 'orion', name: 'Orion', type, max: 8 }, startsAt: T0, minutes, question: 'Q?', kind, bonus: [],
    members: ['a', 'b', 'c', 'd'].map((id, i) => kid(id, i + 1)), facilitator: type === 'squadlive' ? { userId: 'u_f', firstName: 'Grace' } : null }, cfg);
}
const run = (st, cmd, actor) => { now += 1000; return Eng.apply(st, cmd, actor, now, cfg); };
const tick = (st, at) => { now = at; return Eng.tick(st, now, cfg).state; };
function live(st) {
  for (const id of Object.keys(st.players)) st = run(st, { type: 'join' }, C(id)).state;
  return tick(st, T0 + 1);
}
beforeEach(() => { w = load(); Eng = w.FlickyLive; cfg = w.Flicky.mock.CONFIG; now = T0; });

describe('raise hand in Playground', () => {
  it('quiet kids go first: the queue orders by who has spoken least, then who raised first', () => {
    let st = live(room());
    st = tick(st, st.roundEndsAt + 1); /* Playground moves on by its timer */ expect(st.round).toBe(1);
    st = run(st, { type: 'say', text: REASON }, C('a')).state; /* a has spoken */
    st = run(st, { type: 'say', text: REASON }, C('b')).state;
    st = run(st, { type: 'say', text: REASON }, C('b')).state; /* b has spoken twice */
    for (const id of ['b', 'a', 'd', 'c']) st = run(st, { type: 'hand', up: true }, C(id)).state;
    expect(Eng.handOrder(st)).toEqual(['d', 'c', 'a', 'b']);
    st = tick(st, now + 1);
    expect(st.hands.called.childId).toBe('d');
    expect(st.feed.at(-1)).toMatchObject({ kind: 'called', childId: 'd' });
  });

  it('the spotlight lasts config.live.handSpotlightSeconds, then the queue moves on', () => {
    expect(cfg.live.handSpotlightSeconds).toBe(30);
    let st = live(room());
    st = run(st, { type: 'hand', up: true }, C('c')).state;
    st = run(st, { type: 'hand', up: true }, C('d')).state;
    st = tick(st, now + 1);
    const first = st.hands.called;
    expect(first.endsAt - first.at).toBe(cfg.live.handSpotlightSeconds * 1000);
    st = tick(st, first.endsAt - 1); expect(st.hands.called.childId).toBe(first.childId);
    const out = Eng.tick(st, first.endsAt, cfg); st = out.state;
    expect(out.events.map(e => e.type)).toEqual(['callEnd', 'called']);
    expect(st.hands.called.childId).not.toBe(first.childId);
    expect(st.hands.queue).toEqual([]);
  });

  it('the called child may say one line in any round; it is spotlit, uses no try and ends the spotlight', () => {
    let st = live(room());
    expect(() => run(st, { type: 'say', text: REASON }, C('a'))).toThrow(); /* Take a stand: no reasons yet */
    st = run(st, { type: 'hand', up: true }, C('a')).state; st = tick(st, now + 1);
    const r = run(st, { type: 'say', text: REASON }, C('a')); st = r.state;
    expect(st.feed.find(f => f.kind === 'reason' && f.childId === 'a')).toMatchObject({ spotlit: true, called: true });
    expect(st.hands.called).toBe(null);
    expect(st.players.a.tries[0]).toBeUndefined();
    expect(r.events.some(e => e.type === 'callEnd' && e.why === 'spoke')).toBe(true);
  });

  it('nobody is called while a Face-off or a bonus moment is on, and a lowered hand leaves the queue', () => {
    let st = live(room());
    st = run(st, { type: 'hand', up: true }, C('b')).state;
    st = run(st, { type: 'hand', up: false }, C('b')).state;
    expect(st.hands.queue).toEqual([]); expect(st.players.b.hand).toBe(false);
    st = run(st, { type: 'hand', up: true }, C('b')).state;
    st.fake = { open: true, answers: {}, endsAt: now + 60000 };
    st = tick(st, now + 1); expect(st.hands.called).toBe(null);
  });

  it('other children see who was called, but never anyone’s place in the queue except their own', () => {
    let st = live(room());
    for (const id of ['a', 'b', 'c']) st = run(st, { type: 'hand', up: true }, C(id)).state;
    st = tick(st, now + 1);
    const called = st.hands.called.childId, waiting = Eng.handOrder(st);
    for (const id of Object.keys(st.players)) {
      const v = Eng.view(st, C(id));
      expect(Object.keys(v.hands).sort()).toEqual(['called', 'pos', 'up']);
      expect(v.hands.called.childId).toBe(called);
      expect(v.hands.pos).toBe(waiting.includes(id) ? waiting.indexOf(id) + 1 : null);
      expect(JSON.stringify(v)).not.toMatch(/"queue"/);
    }
    expect(Eng.eventFor({ type: 'called', childId: called, endsAt: 1 }, C('d'))).toMatchObject({ childId: called });
  });

  it('Squad Live keeps the facilitator’s giveFloor: a raised hand is only a hand', () => {
    let st = room({ type: 'squadlive' });
    for (const id of Object.keys(st.players)) st = run(st, { type: 'join' }, C(id)).state;
    st = run(st, { type: 'join' }, { role: 'facilitator', userId: 'u_f' }).state;
    st = run(st, { type: 'start' }, { role: 'facilitator', userId: 'u_f' }).state;
    st = run(st, { type: 'hand', up: true }, C('a')).state;
    st = tick(st, now + 1);
    expect(st.players.a.hand).toBe(true); expect(st.hands).toBeUndefined();
    expect(Eng.view(st, C('a')).hands).toBe(null);
  });
});

describe('practice room timing (bug: stuck on Spot the fake)', () => {
  it('a practice room runs on Flick’s timers and Spot the fake never holds round 1 past its time', () => {
    let st = Eng.create({ id: 'p1', squad: { id: 'orion', name: 'Orion', type: 'squadlive', max: 8 }, startsAt: T0, minutes: 6, question: 'Q?', questionKey: 'Should homework be banned?', kind: 'practice',
      members: ['a', 'b'].map((id, i) => kid(id, i + 1)), facilitator: { userId: 'u_f', firstName: 'Grace' } }, cfg);
    st = live(st);
    expect(st.status).toBe('live'); expect(st.round).toBe(0);
    for (let t = 1; t <= 70; t++) { st = tick(st, T0 + 1 + t * 1000); if (st.round > 0) break; }
    expect(st.fakes).toBe(1); /* it did open */
    expect(st.round).toBe(1); /* and the room moved on */
    expect(now - T0).toBeLessThanOrEqual((cfg.spotFake.playgroundDelaySeconds + cfg.spotFake.minSeconds) * 1000 + 2000);
    expect(st.fake.open).toBe(false);
  });
});

describe('Room look', () => {
  let F;
  beforeEach(() => { w = load(['student/kids-shared.js'], { url: 'http://localhost/ladder/' }); F = w.Flicky; w.localStorage.clear(); });
  it('is stored per child on this device, and opens in the Clubhouse until the child picks a look', () => {
    const R = F.kids.roomLook;
    expect(R.get('c_a')).toBe('clubhouse');
    expect(R.set('c_a', 'space')).toBe(true);
    expect(R.get('c_a')).toBe('space');
    expect(R.get('c_b')).toBe('clubhouse'); /* another child on the same device keeps their own */
    expect(R.set('c_a', 'nope')).toBe(false);
    expect(w.localStorage.getItem('flicky-room-look-c_a')).toBe('space');
    w.localStorage.setItem('flicky-room-look-c_c', 'nope');
    expect(R.get('c_c')).toBe('clubhouse');
  });
  it('offers the three hangout rooms (the Clubhouse first), the Classroom, the five worlds and three room looks, each with its own --w-* colours and Ladder colours', () => {
    expect(Object.keys(F.kids.LOOKS)).toEqual(['clubhouse', 'treehouse', 'beanbags', 'classroom', 'creatures', 'detective', 'club', 'show', 'trial', 'space', 'ocean', 'jungle']);
    expect(F.kids.ROOM_DEFAULT).toBe('clubhouse');
    expect(Object.keys(F.kids.WORLDS)).toEqual(['creatures', 'detective', 'club', 'show', 'trial']);
    for (const l of Object.values(F.kids.LOOKS)) expect(l).toMatchObject({ em: expect.any(String), n: expect.any(String), bg: expect.any(String), fg: expect.any(String), lad: { tone: expect.stringMatching(/light|dark/) } });
    F.kids.setWorld('ocean');
    expect(w.document.documentElement.dataset.world).toBe('ocean');
    expect(w.document.documentElement.style.getPropertyValue('--w-bg')).toBe('#0b3a5c');
    const css = src('ladder/ladder.css');
    for (const id of Object.keys(F.kids.LOOKS)) expect(css).toContain(`[data-look="${id}"]`);
  });
  it('keeps text at WCAG AA in every look', () => {
    const lum = hex => { const h = hex.replace('#', ''), c = (h.length === 3 ? [...h].map(x => x + x).join('') : h).match(/../g).map(x => parseInt(x, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    for (const [id, l] of Object.entries(F.kids.LOOKS)) {
      expect(ratio(l.fg, l.bg), `${id} page`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(l.lad.labfg, l.lad.lab), `${id} names`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(l.lad.rnfg, l.lad.rn), `${id} step numbers`).toBeGreaterThanOrEqual(4.5);
      expect(ratio('#3f4a6b', l.bg) >= 4.5 || l.lad.tone === 'dark', `${id} subtitle`).toBe(true);
    }
  });
});

describe('sentence starters', () => {
  it('come from config, in en, ar and fr, and the room never hard-codes them', () => {
    const F = load([], { url: 'http://localhost/ladder/' }).Flicky;
    const st = F.mock.CONFIG.live.starters.map(x => x.text);
    expect(st).toEqual(['I think …, because …', 'I agree with …, because …', 'I see it differently: …', 'What’s your evidence?']);
    const js = src('ladder/ladder.js');
    expect(js).toContain('F.config.live?.starters');
    for (const t of st) expect(js).not.toContain(t);
    for (const lang of ['ar', 'fr']) { const d = src(`i18n/${lang}/ladder.js`); for (const t of st) expect(d).toContain(JSON.stringify(t)); }
  });
});
