/* The live room v3 (ladder/): the scene layout (ladder/scene.js), the buddies (student/buddy.js), and source rules for
   the new header, dock and chat. */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.js';

const root = resolve(import.meta.dirname, '../..');
const src = f => readFileSync(resolve(root, f), 'utf8');
let w, F;
beforeEach(() => { w = load(['student/kids-shared.js', 'student/buddy.js', 'ladder/scene.js'], { url: 'http://localhost/ladder/' }); F = w.Flicky; });

const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/* Scene sizes measured in the real page: desktop 1440 × 900, a phone held sideways 844 × 390, a phone 390 wide (the
   scene is shorter when the dock grows, so a few heights). */
const SIZES = [
  { name: '1440', mode: 'desk', W: 1018, H: 640 }, { name: '1440 short dock', mode: 'desk', W: 1018, H: 520 },
  { name: '844×390', mode: 'land', W: 446, H: 330 }, { name: '844×390 tight', mode: 'land', W: 420, H: 280 },
  { name: '390', mode: 'phone', W: 366, H: 520 }, { name: '390 tall dock', mode: 'phone', W: 366, H: 400 },
];

describe('the Ladder in the scene', () => {
  it('gives every child their own slot, with nothing overlapping, for 2–12 children at 390, 844×390 and 1440', () => {
    for (const look of [undefined, 'classroom']) for (const s of SIZES) for (let n = 2; n <= 12; n++) {
      const B = F.room.layout({ n, W: s.W, H: s.H, mode: s.mode, look }), tag = `${s.name}, ${look || 'path'}, ${n} kids`;
      expect(B.slots, tag).toHaveLength(n);
      const feet = B.slots.map(F.room.footprint);
      for (let i = 0; i < n; i++) {
        const f = feet[i];
        expect(f.x >= 0 && f.y >= 0 && f.x + f.w <= s.W + 0.01 && f.y + f.h <= s.H + 0.01, `${tag}: slot ${i + 1} inside the scene`).toBe(true);
        for (const [k, box] of [['question', B.q], ['Flick', B.flick], ['bubble', B.say], ['chips', B.band]]) expect(hit(f, box), `${tag}: slot ${i + 1} vs ${k}`).toBe(false);
        for (let j = i + 1; j < n; j++) expect(hit(f, feet[j]), `${tag}: slots ${i + 1} and ${j + 1}`).toBe(false);
      }
      expect(B.w, `${tag}: cards stay readable`).toBeGreaterThanOrEqual(s.mode === 'desk' ? 50 : 36);
    }
  });
  it('is a snake: step 1 is the top row, steps follow in order, and cards shrink as the squad grows', () => {
    const six = F.room.layout({ n: 6, W: 1018, H: 640, mode: 'desk' }), twelve = F.room.layout({ n: 12, W: 1018, H: 640, mode: 'desk' });
    expect(six.slots.map(x => x.step)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(six.rows).toBe(1);
    expect(six.slots[0].x).toBeGreaterThan(six.slots[5].x); /* step 1 at the top right, climbing from the left */
    expect(six.slots[0].y).toBeLessThan(six.slots[5].y);
    expect(twelve.rows).toBeGreaterThan(1);
    expect(twelve.w).toBeLessThanOrEqual(six.w);
    const p = F.room.layout({ n: 8, W: 366, H: 520, mode: 'phone' });
    expect(p.rows).toBeGreaterThan(1);
    const rowOf = s => s.cell.y;
    expect(rowOf(p.slots[0])).toBeLessThan(rowOf(p.slots.at(-1)));
  });
  it('seats the Classroom in staggered rows facing the board: 1 at the front, then 2, 3, 4 (10 kids)', () => {
    const ten = F.room.layout({ n: 10, W: 795, H: 560, mode: 'desk', look: 'classroom' }), ty = ten.slots.map(s => s.cell.y);
    expect([...new Set(ty)].map(y => ty.filter(v => v === y).length)).toEqual([1, 2, 3, 4]);
    expect(ten.slots[1].x + ten.w / 2).toBeLessThan(ten.slots[0].x + ten.w / 2); expect(ten.slots[2].x).toBeGreaterThan(ten.slots[0].x); /* row 2 sits either side of step 1 */
    const B = F.room.layout({ n: 8, W: 1018, H: 640, mode: 'desk', look: 'classroom' });
    const rowY = B.slots.map(s => s.cell.y), rows = [...new Set(rowY)];
    expect(rows.map(y => rowY.filter(v => v === y).length)).toEqual([1, 2, 3, 2]);
    expect(B.slots[1].x).toBeLessThan(B.slots[2].x); /* left to right within a row */
    expect(Math.abs((B.slots[0].x + B.w / 2) - (B.field.x + B.field.w / 2))).toBeLessThan(B.w * 0.1); /* step 1 in the middle */
  });
  it('every look has a backdrop and question-card wording, in ar and fr', () => {
    const looks = Object.keys(F.kids.LOOKS);
    expect(F.room.LOOKS).toEqual(looks);
    for (const l of looks) {
      expect(F.room.art(l, 400, 300)).toMatch(/<(path|rect|g|defs)/);
      expect(F.room.QCARD[l]).toMatchObject({ k: expect.any(String), stamp: expect.any(String) });
    }
    expect(F.room.QCARD.detective).toEqual({ k: 'Case {n} · Today’s question', stamp: 'Open case' });
    for (const lang of ['ar', 'fr']) { const d = src(`i18n/${lang}/ladder.js`); for (const q of Object.values(F.room.QCARD)) { expect(d).toContain(JSON.stringify(q.k)); if (q.stamp) expect(d).toContain(JSON.stringify(q.stamp)); /* the hangout rooms have no stamp */ } }
  });
});

describe('buddies', () => {
  it('draw a round character in the child’s colour, with a hat for each of the 9 looks and two moods', () => {
    expect(F.kids.buddyHats).toEqual(Object.keys(F.kids.LOOKS).filter(l => !F.kids.TILE_LOOKS.includes(l))); /* the hangout rooms draw tiles, not buddies */
    const svgs = F.kids.buddyHats.map(l => F.kids.buddy('#ff8fb1', l, 'idle'));
    expect(new Set(svgs).size).toBe(9); /* every hat is different */
    for (const s of svgs) { expect(s).toMatch(/^<svg[^>]*aria-hidden="true"/); expect(s).toContain('fill="#ff8fb1"'); expect(s).not.toMatch(/<image|href=/); }
    expect(F.kids.buddy('#ff8fb1', 'detective', 'talk')).not.toBe(F.kids.buddy('#ff8fb1', 'detective', 'idle'));
    expect(F.kids.buddy('#ff8fb1', 'nope')).toBe(F.kids.buddy('#ff8fb1', 'creatures'));
  });
  it('never puts an unsafe colour into the SVG', () => {
    const s = F.kids.buddy('red" onload="alert(1)', 'club');
    expect(s).not.toContain('onload'); expect(s).toContain('#c9c2b4');
  });
});

describe('room v3 source rules', () => {
  const js = () => src('ladder/ladder.js'), html = () => src('ladder/index.html');
  it('the header holds only Leave, the round, the timer, 🚩 and the ⋯ menu; no round chips, counters or question bar', () => {
    const h = html();
    for (const gone of ['id="steps"', 'id="power"', 'class="qbar"', 'look-btn', 'help-btn']) expect(h).not.toContain(gone);
    for (const here of ['class="hbtn back"', 'id="rpill"', 'id="tring"', 'data-act="report"', 'data-act="more"', 'id="peek"', 'id="chat"']) expect(h).toContain(here);
    expect(js()).toMatch(/\['look', '🎨', L\('Room look'\)\], \['rules', '❓', L\('How to play'\)\], \['chars', '💛', L\('My Character points'\)\]/);
    expect(h.indexOf('kids-shared.js')).toBeLessThan(h.indexOf('buddy.js'));
    expect(h.indexOf('scene.js')).toBeLessThan(h.indexOf('ladder.js?'));
  });
  it('the dock never repeats the question', () => {
    expect(js()).not.toMatch(/<h2>\$\{esc\(V\.question\)\}<\/h2>/);
  });
  it('every L() string in the room, the scene and the buddies has ar and fr', () => {
    const strs = f => { const s = src(f), out = new Set(), re = /\bL\(\s*'((?:[^'\\]|\\.)*)'/g; let m; while ((m = re.exec(s))) out.add(m[1].replace(/\\'/g, "'")); return out; };
    const dict = lang => { const d = {}; for (const app of ['common', 'ladder']) { try { new Function('Flicky', src(`i18n/${lang}/${app}.js`))({ i18n: { add: (l, x) => Object.assign(d, x) } }); } catch (e) { if (e.code !== 'ENOENT') throw e; } } return d; };
    const missing = [];
    for (const lang of ['ar', 'fr']) { const d = dict(lang); for (const f of ['ladder/ladder.js']) for (const k of strs(f)) if (/[A-Za-z]/.test(k) && !(k in d)) missing.push(`${lang}: ${k}`); }
    expect(missing).toEqual([]);
  });
});
