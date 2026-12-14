/* The live room's scene (ladder/): where things stand in the room, and how each Room look draws it.
     Flicky.room.layout({ n, W, H, mode, look })  where the question card, Flick, his bubble, the chips band and the n children's
                                            cards go in a W × H scene. mode: 'desk' | 'land' (a phone held sideways) | 'phone'.
                                            The Ladder is a zig-zag snake that wraps into rows; cards shrink to fit, and
                                            every card (with its step badge, ✋ and ••• marks) stays inside its own cell,
                                            so nothing overlaps for 2–12 children at any size.
     Flicky.room.art(look, W, H, box)       the look's backdrop as SVG content for a W × H viewBox (box: the layout).
     Flicky.room.QCARD                      each look's wording for the question card (translated with Flicky.L).
   Pure functions, no DOM: tests/unit/room-scene.test.js loads this file on its own. The scene is a picture, so it stays
   left-to-right in every language (text inside it reads in its own direction). Drawn from scratch for Flicky. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};

/* The Classroom's seating plan: rows of desks facing the board. If the staggered pyramid (below) is too small: Step 1 sits alone at the front, then 2–3, then 4–6, each
   the first three rows one desk wider each time (up to C desks); later children fill rows of C at the back. C is the width
   that gives the biggest desks. Where the screen is too short for that, the rows widen two or three desks at a time, and on the
   tightest screens every row is full (plain rows of desks). Every desk is centred in its own cell, so nothing overlaps. */
function rowsOfDesks(n, field, M) {
  /* First choice: a staggered pyramid, as in a real classroom seen from the back: row r has r + 1 desks, and each desk
     sits between the two in front of it. Neighbouring rows are offset by half a desk, so they can sit closer than a
     desk's height (only rows two apart line up). A last, part-filled row keeps to its row's places, centred. */
  const tri = []; for (let r = 0, left = n; left > 0; r++) { const k = Math.min(r + 1, left); tri.push(k); left -= k; }
  const R = tri.length, Mx = Math.max(...tri), fW = 1 + FOOT.left + FOOT.right, fH = CARD_H + FOOT.top + FOOT.bottom;
  const wS = 0.97 * Math.min(field.w / ((2 * R - 1) * fW), /* the back row has R places, even when part-filled */ field.h / (((R + 1) / 2) * fH), M.maxW / 0.97);
  if (wS >= M.minDesk) {
    const w = wS, h = w * CARD_H, FW = w * fW, FH = w * fH;
    const cw = R > 1 ? Math.min((field.w - FW) / (R - 1), FW * 2.6) : 0, step = R > 1 ? Math.min((field.h - FH) / (R - 1), FH * 1.1) : 0;
    const top = field.y + (field.h - (FH + step * (R - 1))) / 2, mid = field.x + field.w / 2, slots = [];
    tri.forEach((k, r) => {
      const first = Math.floor((r + 1 - k) / 2);
      for (let j = 0; j < k; j++) {
        const off = (first + j) - r / 2, cx = mid + off * cw, fy = top + r * step;
        slots.push({ step: slots.length + 1, x: cx - w / 2, y: fy + w * FOOT.top, w, h, rot: 0, cell: { x: cx - w / 2 - w * FOOT.left, y: fy, w: FW, h: FH } });
      }
    });
    return { rows: R, cols: Mx, w, h, slots };
  }
  const plans = [];
  for (const g of [1, 2, 3, 99]) for (let C = 2; C <= Math.max(2, n); C++) {
    const sizes = []; let left = n;
    for (let i = 0; left > 0; i++) { const k = Math.min(g === 99 ? C : i < 3 ? 1 + i * g : C, C, left); sizes.push(k); left -= k; }
    const cw = field.w / C, ch = field.h / sizes.length;
    const w = Math.min((cw * 0.97) / (1 + FOOT.left + FOOT.right), (ch * 0.97) / (CARD_H + FOOT.top + FOOT.bottom), M.maxW);
    plans.push({ g, C, sizes, cw, ch, w });
  }
  /* the 1, 2, 3 shape whenever its desks stay readable; on a short screen the rows widen faster, then fill */
  const top = Math.max(...plans.map(p => p.w)), ok = Math.min(top, Math.max(M.minDesk, top * 0.5));
  const best = plans.filter(p => p.w >= ok).sort((a, b) => a.g - b.g || b.w - a.w)[0];
  const { C, sizes, cw, ch } = best, w = Math.max(8, best.w), h = w * CARD_H, slots = [];
  sizes.forEach((k, r) => {
    const x0 = field.x + (field.w - k * cw) / 2, cellY = field.y + r * ch;
    for (let j = 0; j < k; j++) {
      const cellX = x0 + j * cw;
      const dy = Math.max(0, ch - footH(w)) / 2, x = clamp(cellX + (cw - w) / 2, cellX + w * FOOT.left, cellX + cw - w * (1 + FOOT.right));
      slots.push({ step: slots.length + 1, x, y: cellY + w * FOOT.top + dy, w, h, rot: 0, cell: { x: cellX, y: cellY, w: cw, h: ch } });
    }
  });
  return { rows: sizes.length, cols: C, w, h, slots };
}
/* A card's footprint around its box (in card widths): the step badge pokes out top-left, the ••• bubble top-right and
   the ✋ above. Cards are CARD_H card widths tall (the buddy, then the name). */
const FOOT = { left: 0.14, right: 0.22, top: 0.3, bottom: 0.04 };
const CARD_H = 1.22;
const footW = w => w * (1 + FOOT.left + FOOT.right), footH = w => w * (CARD_H + FOOT.top + FOOT.bottom);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MODES = {
  desk: { pad: 18, maxW: 112, band: 38, gapTop: 34, minDesk: 56 },
  land: { pad: 8, maxW: 66, band: 24, gapTop: 20, minDesk: 38 },
  phone: { pad: 10, maxW: 80, band: 24, gapTop: 24, minDesk: 42 },
};

function layout({ n, W, H, mode = 'desk', look }) {
  const M = MODES[mode] || MODES.desk, pad = M.pad;
  let q, flick, say;
  if (mode === 'phone') {
    q = { x: pad, y: pad + 4, w: W - 2 * pad, h: clamp(H * 0.17, 62, 96) };
    const fw = clamp(H * 0.12, 44, 62);
    flick = { x: W - pad - fw, y: q.y + q.h + 6, w: fw, h: fw * 1.15 };
    say = { x: pad + 4, y: flick.y + 2, w: flick.x - pad - 12, h: clamp(H * 0.15, flick.h, 88) };
  } else if (mode === 'land') {
    q = { x: pad, y: pad, w: Math.min(W * 0.5, 250), h: clamp(H * 0.23, 56, 78) };
    const fw = clamp(H * 0.16, 38, 56);
    flick = { x: W - pad - fw, y: pad, w: fw, h: fw * 1.15 };
    say = { x: q.x + q.w + 10, y: pad, w: flick.x - (q.x + q.w + 10) - 6, h: Math.max(q.h, flick.h, H * 0.27) };
  } else if (HANG.includes(look)) {
    /* the hangout rooms: the question card top centre (under the string of lights), Flick on his stool under it and
       his line in a bubble to his right. The Ladder's rows of seats fill the floor below. */
    q = { w: Math.min(470, W * 0.48), h: clamp(H * 0.13, 72, 108) }; q.x = (W - q.w) / 2; q.y = pad + clamp(H * 0.05, 14, 40);
    const fw = clamp(H * 0.1, 50, 92);
    flick = { x: (W - fw) / 2, y: q.y + q.h + 8, w: fw, h: fw * 1.15 };
    say = { x: flick.x + fw + 22, y: flick.y + 4, w: Math.min(W * 0.3, W - pad - (flick.x + fw + 22)), h: clamp(H * 0.11, 56, 92) };
    say.bottomPad = fw * 0.72; /* the stool under Flick */
  } else if (look === 'classroom') {
    /* the Classroom's front wall: a clock, the board in the middle, Flick beside it like a teacher, and his line on a
       note pinned under the board. The wall either side is left for the shelves and the pinboard (art). */
    const clk = clamp(H * 0.035, 13, 22);
    q = { w: Math.min(460, W * 0.48), h: clamp(H * 0.17, 82, 128) }; q.x = (W - q.w) / 2; q.y = pad + clk * 2 + 4;
    const fw = clamp(H * 0.18, 60, 112);
    flick = { x: Math.min(W - pad - fw, q.x + q.w + 18), y: q.y + q.h * 0.2, w: fw, h: fw * 1.15 };
    say = { w: q.w * 0.94, h: clamp(H * 0.14, 66, 92) }; say.x = (W - say.w) / 2; say.y = q.y + q.h - 12;
  } else {
    q = { x: pad, y: pad, w: Math.min(460, W * 0.45), h: clamp(H * 0.21, 92, 150) };
    const fw = clamp(H * 0.19, 64, 118);
    flick = { x: W - pad - fw, y: pad, w: fw, h: fw * 1.15 };
    say = { x: q.x + q.w + 22, y: pad + 10, w: flick.x - (q.x + q.w + 22) - 12, h: q.h - 6 };
  }
  const top = Math.max(q.y + q.h, flick.y + flick.h + (say.bottomPad || 0), say.y + say.h) + M.gapTop;
  delete say.bottomPad;
  const band = { x: pad, y: H - M.band - pad / 2, w: W - 2 * pad, h: M.band };
  const field = { x: pad, y: top, w: W - 2 * pad, h: Math.max(30, band.y - 6 - top) };
  if (look === 'classroom' || HANG.includes(look)) return { mode, W, H, q, flick, say, band, field, ...rowsOfDesks(n, field, M) };
  /* rows: the fewest that keep cards close to the biggest size that fits */
  const fit = R => { const C = Math.ceil(n / R), cw = field.w / C, ch = field.h / R; return { R, C, cw, ch, w: Math.min((cw * 0.97) / (1 + FOOT.left + FOOT.right), (ch * 0.97) / (CARD_H + FOOT.top + FOOT.bottom), M.maxW) }; };
  const all = Array.from({ length: Math.max(1, n) }, (_, i) => fit(i + 1));
  const best = Math.max(...all.map(f => f.w));
  const g = all.find(f => f.w >= best * 0.88) || all[0];
  const w = Math.max(8, g.w), h = w * CARD_H;
  const slots = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / g.C), k = i % g.C, col = r % 2 === 0 ? g.C - 1 - k : k; /* row 0 runs right to left: step 1 is top right */
    const cellX = field.x + col * g.cw, cellY = field.y + r * g.ch;
    const slackX = Math.max(0, g.cw - footW(w)), slackY = Math.max(0, g.ch - footH(w));
    /* earlier steps sit higher along each row; a small zig-zag keeps it lively */
    const rise = Math.min(slackY, w * 1.6), t = g.C > 1 ? k / (g.C - 1) : 0;
    const dy = (slackY - rise) / 2 + rise * (t * 0.8 + (k % 2 ? 0.2 : 0));
    const dx = slackX * (0.5 + (k % 2 ? 0.18 : -0.18));
    slots.push({ step: i + 1, x: cellX + w * FOOT.left + dx, y: cellY + w * FOOT.top + Math.min(slackY, dy), w, h, rot: (i % 2 ? 2 : -2), cell: { x: cellX, y: cellY, w: g.cw, h: g.ch } });
  }
  return { mode, W, H, q, flick, say, band, field, rows: g.R, cols: g.C, w, h, slots };
}
/* The box a card takes with its badge and marks (used by the overlap test and the string's pins). */
const footprint = s => ({ x: s.x - s.w * FOOT.left, y: s.y - s.w * FOOT.top, w: footW(s.w), h: footH(s.w) });

/* Each look's question card: a small label with the case number and a stamp. Wording is translated with Flicky.L. */
const QCARD = {
  clubhouse: { k: 'Today’s question', stamp: '' },
  treehouse: { k: 'Today’s question', stamp: '' },
  beanbags: { k: 'Today’s question', stamp: '' },
  classroom: { k: 'Lesson {n} · Today’s question', stamp: 'Hands up!' },
  creatures: { k: 'Pond notice {n} · Today’s question', stamp: 'Hop in!' },
  detective: { k: 'Case {n} · Today’s question', stamp: 'Open case' },
  club: { k: 'Match {n} · Today’s question', stamp: 'Kick-off' },
  show: { k: 'Episode {n} · Today’s question', stamp: 'On air' },
  trial: { k: 'Court is in session · Today’s question', stamp: 'Hear both sides' },
  space: { k: 'Mission {n} · Today’s question', stamp: 'Live from orbit' },
  ocean: { k: 'Dive log {n} · Today’s question', stamp: 'Deep dive' },
  jungle: { k: 'Trail map {n} · Today’s question', stamp: 'Explore!' },
};

/* ---------- backdrops: SVG content for a W × H viewBox ---------- */
const R = (a, b) => Math.round(a * b);
const dots = (count, W, H, seed, fn) => Array.from({ length: count }, (_, i) => fn(((i * 97 + seed * 31) % 1000) / 1000 * W, ((i * 173 + seed * 57) % 1000) / 1000 * H, i)).join('');
/* ---------- the hangout rooms: Clubhouse (default), Treehouse, Bean bags ----------
   Drawn around the layout (box B): the question card top centre, Flick on a stool under it, and a seat for every step
   of the Ladder (a bean bag, or a plank on the tree) where that step's card sits. The seats stay put; the children's
   cards move between them. A card is the child's tile (top .06 to .62 of the card width) with their name tag below. */
const HANG = ['clubhouse', 'treehouse', 'beanbags'];
const f1 = v => (+v).toFixed(1);
const tint = (hex, f) => { const n = parseInt(hex.slice(1), 16); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))))).map(v => v.toString(16).padStart(2, '0')).join(''); };
const seatOf = s => { const T = s.w * 0.56, cx = s.x + s.w / 2, by = s.y + s.w * 0.62 + 6 * (T / 44); return { cx, by, k: T / 44 }; };
/* a lumpy, lopsided bean bag (shaded, with a dip and creases) and its shadow; i picks the lean and the colour */
function bag(s, i, cols, uid) {
  const { cx, by, k } = seatOf(s), col = cols[i % cols.length], id = `${uid}${i % cols.length}`, m = i % 2 ? -1 : 1, X = d => f1(cx + d * k * 0.74), Y = d => f1(by + d * k * 0.9);
  const dark = tint(col, -.55), lite = tint(col, .3);
  return `<g><ellipse cx="${X(6)}" cy="${Y(24)}" rx="${f1(68 * k * .74)}" ry="${f1(11 * k)}" fill="#000" opacity=".35"/>
    <path d="M${X(-62)} ${Y(14)}C${X(-72)} ${Y(-6)} ${X(-62)} ${Y(-30)} ${X(-38 * m)} ${Y(-38)}C${X(-22 * m)} ${Y(-42)} ${X(-6 * m)} ${Y(-30)} ${X(8 * m)} ${Y(-34)}C${X(34 * m)} ${Y(-44)} ${X(64)} ${Y(-30)} ${X(64)} ${Y(-4)}C${X(68)} ${Y(12)} ${X(52)} ${Y(28)} ${X(20)} ${Y(30)}C${X(-12)} ${Y(32)} ${X(-52)} ${Y(30)} ${X(-62)} ${Y(14)}Z" fill="url(#${id})"/>
    <ellipse cx="${X(0)}" cy="${Y(-14)}" rx="${f1(32 * k * .74)}" ry="${f1(10 * k)}" fill="${dark}" opacity=".38"/>
    <g fill="none" stroke="${dark}" stroke-width="${f1(1.8 * k)}" opacity=".32" stroke-linecap="round"><path d="M${X(-30)} ${Y(-8)}q${f1(-8 * k)} ${f1(8 * k)} ${f1(-16 * k)} ${f1(16 * k)}"/><path d="M${X(30)} ${Y(-8)}q${f1(8 * k)} ${f1(8 * k)} ${f1(18 * k)} ${f1(14 * k)}"/><path d="M${X(-6)} ${Y(2)}q${f1(-2 * k)} ${f1(10 * k)} ${f1(-6 * k)} ${f1(18 * k)}"/></g>
    <path d="M${X(10 * m)} ${Y(-32)}q${f1(22 * m * k * .74)} ${f1(-9 * k)} ${f1(44 * m * k * .74)} ${f1(3 * k)}" fill="none" stroke="${lite}" stroke-width="${f1(3 * k)}" opacity=".5" stroke-linecap="round"/></g>`;
}
const bagDefs = (cols, uid) => cols.map((c, i) => `<radialGradient id="${uid}${i}" cx=".38" cy=".25" r=".85"><stop offset="0" stop-color="${tint(c, .28)}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${tint(c, -.5)}"/></radialGradient>`).join('');
/* the floor line: a little above the first row of seats */
const floorY = (H, B) => B && B.slots.length ? clamp(B.slots[0].y + B.slots[0].w * 0.25, H * .28, H * .7) : H * .45;
const isDesk = B => B && B.mode === 'desk';
/* Flick's tall stool (Clubhouse) or chair (Bean bags), under his figure */
const stool = (B, col, leg) => { if (!B) return ''; const f = B.flick, x0 = f.x + f.w * .12, x1 = f.x + f.w * .88, y = f.y + f.h - f.w * .06, sh = f.w * .17, lh = f.w * .55;
  return `<rect x="${f1(x0)}" y="${f1(y)}" width="${f1(x1 - x0)}" height="${f1(sh)}" rx="${f1(sh / 2.6)}" fill="${col}"/><g stroke="${leg}" stroke-width="${f1(Math.max(2, f.w * .045))}" stroke-linecap="round"><path d="M${f1(x0 + f.w * .1)} ${f1(y + sh)}L${f1(x0 + f.w * .04)} ${f1(y + sh + lh)}M${f1(x1 - f.w * .1)} ${f1(y + sh)}L${f1(x1 - f.w * .04)} ${f1(y + sh + lh)}M${f1(x0 + f.w * .07)} ${f1(y + sh + lh * .6)}H${f1(x1 - f.w * .07)}"/></g>`; };
/* a bookcase full of books between x0 and x1, from top to the floor (random-looking but the same every time) */
function bookcase(x0, x1, top, bot, frame, back, cols) {
  const w = x1 - x0, h = bot - top; if (w < 70 || h < 90) return '';
  const rows = Math.max(2, Math.min(4, Math.round(h / 66))), rh = (h - 14) / rows; let out = `<rect x="${f1(x0)}" y="${f1(top)}" width="${f1(w)}" height="${f1(h)}" rx="6" fill="${frame}"/><rect x="${f1(x0 + 8)}" y="${f1(top + 8)}" width="${f1(w - 16)}" height="${f1(h - 14)}" rx="3" fill="${back}"/>`;
  for (let r = 0; r < rows; r++) {
    const y0 = top + 8 + r * rh, base = y0 + rh - 6; let x = x0 + 12, i = r * 3;
    while (x < x1 - 26) {
      const bw = 9 + ((i * 7 + r * 5) % 5) * 2.4, bh = rh * (.55 + ((i * 5 + r * 3) % 4) * .09);
      if (r === 1 && i % 9 === 4 && x < x1 - 40) { out += `<path d="M${f1(x)} ${f1(base - 14)}l3 14h16l3-14z" fill="#b9673f"/><g fill="#3f8a55"><ellipse cx="${f1(x + 11)}" cy="${f1(base - 24)}" rx="5" ry="11"/><ellipse cx="${f1(x + 5)}" cy="${f1(base - 21)}" rx="5" ry="10" transform="rotate(-35 ${f1(x + 5)} ${f1(base - 21)})"/><ellipse cx="${f1(x + 17)}" cy="${f1(base - 21)}" rx="5" ry="10" transform="rotate(35 ${f1(x + 17)} ${f1(base - 21)})"/></g>`; x += 28; i++; continue; }
      if (r === rows - 1 && i % 11 === 6 && x < x1 - 36) { out += `<rect x="${f1(x)}" y="${f1(base - 5)}" width="20" height="5" rx="2" fill="#e0b04a"/><rect x="${f1(x + 7)}" y="${f1(base - 15)}" width="6" height="10" fill="#e0b04a"/><path d="M${f1(x - 1)} ${f1(base - 30)}h22v5a11 11 0 0 1-22 0z" fill="#e0b04a"/>`; x += 28; i++; continue; }
      out += `<rect x="${f1(x)}" y="${f1(base - bh)}" width="${f1(bw)}" height="${f1(bh)}" rx="1.5" fill="${cols[(i + r) % cols.length]}"/>`; x += bw + 2; i++;
    }
    out += `<rect x="${f1(x0 + 4)}" y="${f1(base)}" width="${f1(w - 8)}" height="6" fill="${frame}"/>`;
  }
  return out;
}
const lights = (W, sag, y0, step, fn) => { let out = `<path d="M0 ${y0}Q${W / 2} ${y0 + sag * 2} ${W} ${y0}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="2"/>`;
  for (let x = step / 2, i = 0; x < W; x += step, i++) { const t = (x - W / 2) / (W / 2), y = y0 + sag * (1 - t * t) + 6; out += fn(x, y, i); } return out; };
const BOOKS = ['#c9563f', '#e0b04a', '#4f6f98', '#6f8f72', '#d98aa6', '#8a6fb8', '#d9824a', '#3f7f86'];

const HANG_ART = {
  /* the Clubhouse: a teal loft at dusk. Warm bulbs on a string, a tall bookcase on the left, a pink neon "think" sign
     and a record shelf on the right, wood floor with a dark patterned rug, a pool of warm light, bean bags. */
  clubhouse: (W, H, B) => {
    const fy = floorY(H, B), cols = ['#c99a3e', '#4f6f98', '#6f8f72', '#a85f52'], slats = Array.from({ length: Math.ceil(W * .22 / 16) }, (_, i) => W - 8 - i * 16);
    const q = B?.q, desk = isDesk(B), side = q ? q.x : W * .3, right = q ? q.x + q.w : W * .7;
    const caseL = desk && side > 120 ? bookcase(Math.max(12, side * .12), side - Math.max(18, side * .1), Math.max(q.y + 10, fy * .22), fy, '#7a4e2e', '#3a2418', BOOKS) : '';
    const rx = right + (W - right) / 2, fs = clamp((W - right) * .22, 18, 52), neon = desk && W - right > 130 ? `<text x="${f1(rx)}" y="${f1(q.y + fs * 1.1)}" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="600" font-size="${f1(fs)}" fill="none" stroke="#ff8ab8" stroke-width="${f1(fs / 15)}" filter="url(#cbNeon)">think</text>
      <g>${[[40, '#c9563f'], [34, '#e0b04a'], [44, '#4f6f98'], [30, '#6f8f72'], [38, '#d98aa6']].map(([h, c], i) => `<rect x="${f1(rx - fs * 1.4 + i * fs * .3)}" y="${f1(q.y + fs * 2.6 - h * fs / 50)}" width="${f1(fs * .24)}" height="${f1(h * fs / 50)}" rx="2" fill="${c}"/>`).join('')}
      <rect x="${f1(rx - fs * 1.6)}" y="${f1(q.y + fs * 2.6)}" width="${f1(fs * 3.2)}" height="${f1(fs * .2)}" rx="3" fill="#8a5a36"/><rect x="${f1(rx + fs * .3)}" y="${f1(q.y + fs * 2)}" width="${f1(fs * .8)}" height="${f1(fs * .6)}" rx="5" fill="#1b1f27"/><circle cx="${f1(rx + fs * .7)}" cy="${f1(q.y + fs * 2.3)}" r="${f1(fs * .18)}" fill="#3a404c"/><circle cx="${f1(rx + fs * .7)}" cy="${f1(q.y + fs * 2.3)}" r="${f1(fs * .06)}" fill="#ffc93c"/></g>` : '';
    const rug = B && B.slots.length > 1 ? (() => { const xs = B.slots.map(s => s.x), x0 = Math.min(...xs) - B.w * .5, x1 = Math.max(...xs) + B.w * 1.5, y0 = B.slots[Math.min(1, B.slots.length - 1)].y + B.w * .2, y1 = Math.min(H - 6, Math.max(...B.slots.map(s => s.y + s.h)) + B.w * .15);
      return `<rect x="${f1(x0)}" y="${f1(y0)}" width="${f1(x1 - x0)}" height="${f1(y1 - y0)}" rx="${f1(B.w * .4)}" fill="#3a3646"/><rect x="${f1(x0 + 14)}" y="${f1(y0 + 14)}" width="${f1(x1 - x0 - 28)}" height="${f1(y1 - y0 - 28)}" rx="${f1(B.w * .3)}" fill="none" stroke="#c99a3e" stroke-width="2" opacity=".55"/><rect x="${f1(x0 + 26)}" y="${f1(y0 + 26)}" width="${f1(x1 - x0 - 52)}" height="${f1(y1 - y0 - 52)}" rx="${f1(B.w * .25)}" fill="none" stroke="#5a5470" stroke-width="9" stroke-dasharray="1 20" stroke-linecap="round"/>`; })() : '';
    return `<defs><linearGradient id="cbWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173d47"/><stop offset="1" stop-color="#1f4c56"/></linearGradient>
      <linearGradient id="cbFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2c26"/><stop offset="1" stop-color="#2a201c"/></linearGradient>
      <radialGradient id="cbBulb"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
      <radialGradient id="cbPool"><stop offset="0" stop-color="#ffcf8a" stop-opacity=".22"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/></radialGradient>
      <radialGradient id="cbVig" cx=".5" cy=".55" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>
      <filter id="cbNeon" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <pattern id="cbBoards" width="200" height="34" patternUnits="userSpaceOnUse"><g stroke="#000" stroke-opacity=".18" stroke-width="2"><path d="M0 33H200M70 0V34"/></g></pattern>${bagDefs(cols, 'cbBag')}</defs>
    <rect width="${W}" height="${H}" fill="url(#cbWall)"/>
    ${desk ? `<g stroke="#0f2c34" stroke-width="3" opacity=".6">${slats.map(x => `<path d="M${x} ${f1(fy * .12)}V${f1(fy)}"/>`).join('')}</g>` : ''}
    ${caseL}${neon}
    <rect y="${f1(fy)}" width="${W}" height="${f1(H - fy)}" fill="url(#cbFloor)"/><rect y="${f1(fy)}" width="${W}" height="${f1(H - fy)}" fill="url(#cbBoards)"/><rect y="${f1(fy - 4)}" width="${W}" height="8" fill="#0e2229"/>
    ${rug}<ellipse cx="${W / 2}" cy="${f1((fy + H) / 2)}" rx="${f1(W * .46)}" ry="${f1((H - fy) * .6)}" fill="url(#cbPool)"/>
    ${lights(W, clamp(H * .03, 8, 26), 6, clamp(W / 12, 46, 80), (x, y) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="14" fill="url(#cbBulb)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="4.5" fill="#ffe3a3"/>`)}
    ${stool(B, '#ffc93c', '#0e2229')}
    ${B ? B.slots.map((s, i) => bag(s, i, cols, 'cbBag')).join('') : ''}
    <rect width="${W}" height="${H}" fill="url(#cbVig)"/>`;
  },
  /* the Treehouse: a big tree against the sky; the trunk runs up the middle, every row of the Ladder is a branch and
     every step a plank on it. Flick sits on a small plank under the question sign, which hangs from two ropes. */
  treehouse: (W, H, B) => {
    const cx = W / 2, rows = B ? [...new Set(B.slots.map(s => f1(seatOf(s).by)))].map(Number) : [], q = B?.q;
    const top = B ? B.flick.y + B.flick.h : H * .3, tw = clamp(W * .05, 16, 46);
    const branches = rows.map(y => { const xs = B.slots.filter(s => Math.abs(seatOf(s).by - y) < .2).map(s => seatOf(s).cx); const x0 = Math.min(...xs, cx), x1 = Math.max(...xs, cx);
      return `<path d="M${f1(x0)} ${f1(y + 2)}H${f1(x1)}" stroke="#b98a5e" stroke-width="${f1(clamp(tw * .3, 6, 14))}" stroke-linecap="round"/>`; }).join('');
    const planks = B ? B.slots.map(s => { const { cx: x, by, k } = seatOf(s), w = 70 * k, h = 9 * k; return `<rect x="${f1(x - w / 2)}" y="${f1(by - h * .2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" fill="#d9a56e" stroke="#8a5a32" stroke-width="2"/>`; }).join('') : '';
    const ropes = q && isDesk(B) ? `<path d="M${f1(q.x + q.w * .12)} 0L${f1(q.x + q.w * .2)} ${f1(q.y + 4)}M${f1(q.x + q.w * .88)} 0L${f1(q.x + q.w * .8)} ${f1(q.y + 4)}" stroke="#b98a5e" stroke-width="3"/>` : '';
    const f = B?.flick, perch = f ? `<rect x="${f1(f.x - f.w * .15)}" y="${f1(f.y + f.h - 4)}" width="${f1(f.w * 1.3)}" height="${f1(f.w * .14)}" rx="${f1(f.w * .07)}" fill="#d9a56e" stroke="#8a5a32" stroke-width="2"/>` : '';
    const leaves = [[.5, .42, .44, .36], [.2, .5, .24, .26], [.8, .5, .24, .26], [.32, .26, .22, .2], [.68, .26, .22, .2]].map(([x, y, rx, ry], i) => `<ellipse cx="${f1(W * x)}" cy="${f1(H * y)}" rx="${f1(W * rx)}" ry="${f1(H * ry)}" fill="${['#cfe6bf', '#c3dfb0', '#c3dfb0', '#d7ebc9', '#d7ebc9'][i]}"/>`).join('');
    return `<defs><linearGradient id="thSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dff0fb"/><stop offset="1" stop-color="#f2f8ec"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#thSky)"/>${leaves}
    <path d="M${f1(cx - tw)} ${H}L${f1(cx - tw * .7)} ${f1(top)}H${f1(cx + tw * .7)}L${f1(cx + tw)} ${H}Z" fill="#c4935f"/><path d="M${f1(cx - tw * .2)} ${f1(top + 20)}V${f1(H - 10)}" stroke="#a87a4c" stroke-width="2" opacity=".6"/>
    ${branches}${planks}${perch}${ropes}
    <path d="M0 ${f1(H - H * .03)}Q${W / 2} ${f1(H - H * .07)} ${W} ${f1(H - H * .03)}V${H}H0Z" fill="#cfe6bf"/>`;
  },
  /* Bean bags: a sunny playroom with a terracotta wall, coloured fairy lights, a round window, a bookcase with a
     globe, a light wood floor and a pink oval rug, and a bright bean bag for every step. */
  beanbags: (W, H, B) => {
    const fy = floorY(H, B), cols = ['#5b8def', '#f2b632', '#2fae7a', '#9b6ae0', '#f07a4a'], q = B?.q, desk = isDesk(B), right = q ? q.x + q.w : W * .7;
    const win = desk && q && q.x > 110 ? (() => { const r = clamp(q.x * .28, 30, 64), x = q.x / 2, y = q.y + r + 8; return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="#a9dcf7" stroke="#1d2a3a" stroke-width="3"/><path d="M${f1(x)} ${f1(y - r)}V${f1(y + r)}M${f1(x - r)} ${f1(y)}H${f1(x + r)}" stroke="#1d2a3a" stroke-width="3"/><ellipse cx="${f1(x - r * .4)}" cy="${f1(y - r * .35)}" rx="${f1(r * .3)}" ry="${f1(r * .12)}" fill="#fff"/>`; })() : '';
    const shelf = desk && W - right > 120 ? bookcase(right + 18, Math.min(W - 14, right + 18 + 200), Math.max(q.y + q.h * .5, fy * .35), fy, '#8a5a32', '#6b4426', ['#e8574f', '#7fb2ff', '#ffd84a', '#8bd17c', '#ff8fb1', '#b98ae0']) + (() => { const gx = right + 60, gy = Math.max(q.y + q.h * .5, fy * .35); return `<path d="M${f1(gx)} ${f1(gy)}v-6" stroke="#1d2a3a" stroke-width="3"/><circle cx="${f1(gx)}" cy="${f1(gy - 20)}" r="15" fill="#7fc8f0" stroke="#1d2a3a" stroke-width="2.5"/><path d="M${f1(gx - 8)} ${f1(gy - 26)}q8 4 4 12q6 2 10-2" fill="#8bd17c"/>`; })() : '';
    const rug = B && B.slots.length > 1 ? (() => { const xs = B.slots.map(s => s.x), x0 = Math.min(...xs) - B.w * .3, x1 = Math.max(...xs) + B.w * 1.3, y0 = B.slots[Math.min(1, B.slots.length - 1)].y + B.w * .3, y1 = Math.min(H - 4, Math.max(...B.slots.map(s => s.y + s.h)) + B.w * .1);
      return `<ellipse cx="${f1((x0 + x1) / 2)}" cy="${f1((y0 + y1) / 2)}" rx="${f1((x1 - x0) / 2)}" ry="${f1((y1 - y0) / 2)}" fill="#ffd166"/><ellipse cx="${f1((x0 + x1) / 2)}" cy="${f1((y0 + y1) / 2)}" rx="${f1((x1 - x0) / 2 - 16)}" ry="${f1((y1 - y0) / 2 - 14)}" fill="#ffe1ea" stroke="#ff8fb1" stroke-width="8" stroke-dasharray="2 16" stroke-linecap="round"/>`; })() : '';
    const BULB = ['#ff8fb1', '#ffd84a', '#7fb2ff', '#8bd17c'];
    return `<defs><linearGradient id="bbWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8a275"/><stop offset="1" stop-color="#dc8a93"/></linearGradient>
      <pattern id="bbBoards" width="160" height="30" patternUnits="userSpaceOnUse"><path d="M0 29H160M50 0V15M120 15V30" stroke="#c99a63" stroke-width="2" opacity=".6"/></pattern>${bagDefs(cols, 'bbBag')}</defs>
    <rect width="${W}" height="${H}" fill="url(#bbWall)"/>${win}${shelf}
    <rect y="${f1(fy)}" width="${W}" height="${f1(H - fy)}" fill="#f3d9b1"/><rect y="${f1(fy)}" width="${W}" height="${f1(H - fy)}" fill="url(#bbBoards)"/><rect y="${f1(fy - 3)}" width="${W}" height="6" fill="#1d2a3a"/>
    ${rug}
    ${lights(W, clamp(H * .03, 8, 24), 8, clamp(W / 13, 44, 74), (x, y, i) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="7" fill="${BULB[i % 4]}" stroke="#1d2a3a" stroke-width="2"/>`)}
    ${stool(B, '#ffc93c', '#1d2a3a')}
    ${B ? B.slots.map((s, i) => bag(s, i, cols, 'bbBag')).join('') : ''}`;
  },
};

const ART = {
  ...HANG_ART,
  /* the Classroom (the first default look): a real classroom seen from the back row. The front wall has bunting, a clock, a
     sage wainscot and the board (the question card) in the middle; a tall bookshelf (with a globe and the class goldfish)
     stands left of the board, a pinboard of drawings and a plant to the right. A window on the left wall throws
     sunlight across a wood floor that runs towards the board. The floor starts just above the first row of desks. */
  classroom: (W, H, B) => {
    const fy = Math.round(B ? clamp(B.field.y - (B.mode === 'desk' ? 16 : 8), H * 0.16, H * 0.62) : H * 0.32);
    const s = Math.max(10, R(W, .035)), wh = Math.round(clamp(fy * .22, 12, 56)), INK = '#1d2a3a';
    const fx = x => s + (x / W) * (W - 2 * s); /* a floor line from the bottom edge to the back wall */
    const boards = Math.max(6, Math.round(W / 68));
    const planks = Array.from({ length: boards }, (_, i) => { const x0 = (W / boards) * i, x1 = (W / boards) * (i + 1);
      return `<path d="M${fx(x0).toFixed(1)} ${fy}L${fx(x1).toFixed(1)} ${fy}L${x1.toFixed(1)} ${H}L${x0.toFixed(1)} ${H}Z" fill="${i % 2 ? '#d7a36a' : '#dcab73'}"/>`; }).join('');
    const seams = Array.from({ length: boards }, (_, i) => (i % 2 ? [.22, .58, .9] : [.4, .76]).map(t => { const y = fy + (H - fy) * t, k = (y - fy) / (H - fy);
      const a0 = (W / boards) * i, a1 = (W / boards) * (i + 1), xa = fx(a0) + (a0 - fx(a0)) * k, xb = fx(a1) + (a1 - fx(a1)) * k;
      return `<path d="M${xa.toFixed(1)} ${y.toFixed(1)}H${xb.toFixed(1)}"/>`; }).join('')).join('');
    const lines = Array.from({ length: boards + 1 }, (_, i) => { const x = (W / boards) * i; return `<path d="M${fx(x).toFixed(1)} ${fy}L${x.toFixed(1)} ${H}"/>`; }).join('');
    /* bunting: a sagging string of paper flags along the top of the front wall */
    const sag = clamp(fy * .1, 10, 24), by = t => (1 - t) ** 2 * 4 + 2 * (1 - t) * t * sag + t * t * 4;
    const nf = Math.max(6, Math.round((W - 2 * s) / 46)), COL = ['#ff8fb1', '#ffd84a', '#7fb2ff', '#8bd17c', '#ffb38a'];
    const flags = Array.from({ length: nf }, (_, i) => { const t = (i + .5) / nf, x = s + (W - 2 * s) * t, y = by(t);
      return `<path d="M${(x - 8).toFixed(1)} ${y.toFixed(1)}L${(x + 8).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y + 13).toFixed(1)}Z" fill="${COL[i % COL.length]}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`; }).join('');
    /* the window on the left wall, drawn in perspective (its near edge taller) */
    const win = s >= 22 ? (() => { const x0 = s * .18, x1 = s * .86, t0 = fy * .2, b0 = fy * .78, t1 = fy * .26, b1 = fy * .7;
      return `<path d="M${x0.toFixed(1)} ${t0.toFixed(1)}L${x1.toFixed(1)} ${t1.toFixed(1)}L${x1.toFixed(1)} ${b1.toFixed(1)}L${x0.toFixed(1)} ${b0.toFixed(1)}Z" fill="#bfe6fb" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M${((x0 + x1) / 2).toFixed(1)} ${((t0 + t1) / 2).toFixed(1)}V${((b0 + b1) / 2).toFixed(1)}M${x0.toFixed(1)} ${((t0 + b0) / 2).toFixed(1)}L${x1.toFixed(1)} ${((t1 + b1) / 2).toFixed(1)}" stroke="#fffaf0" stroke-width="3"/>`; })() : '';
    const front = B && B.mode === 'desk' && B.q.x > W * 0.2;
    /* the clock above the board: the hands show the real time when the room is drawn; the second hand sweeps */
    const clock = front ? (() => { const r = clamp(H * 0.035, 13, 22), cx = W / 2, cy = B.q.y - r - 3, d = new Date(), mi = d.getMinutes(), hr = (d.getHours() % 12) + mi / 60;
      const hand = (deg, len, w, c) => `<path d="M${cx} ${cy}L${(cx + Math.sin(deg * Math.PI / 180) * len).toFixed(1)} ${(cy - Math.cos(deg * Math.PI / 180) * len).toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fffaf0" stroke="${INK}" stroke-width="3"/>
        ${Array.from({ length: 12 }, (_, i) => { const a = i * 30 * Math.PI / 180; return `<circle cx="${(cx + Math.sin(a) * r * .74).toFixed(1)}" cy="${(cy - Math.cos(a) * r * .74).toFixed(1)}" r="${i % 3 ? .9 : 1.6}" fill="${INK}"/>`; }).join('')}
        ${hand(hr * 30, r * .5, 2.6, INK)}${hand(mi * 6, r * .72, 2, INK)}<g class="sec" style="transform-origin:${cx}px ${cy}px">${hand(0, r * .78, 1.2, '#e8574f')}</g><circle cx="${cx}" cy="${cy}" r="2" fill="${INK}"/>`; })() : '';
    /* a tall bookshelf left of the board, with a globe and the class goldfish on top */
    const shelf = front ? (() => { const x1 = B.q.x - 18, w = Math.min(x1 - s - 8, 170), x = x1 - w, top = B.q.y + 18, h = fy - top + 4; if (w < 60) return '';
      const rows = 3, rh = (h - 10) / rows, BK = ['#e8574f', '#7fb2ff', '#ffd84a', '#8bd17c', '#ff8fb1', '#b98ae0', '#ffb38a'];
      const books = Array.from({ length: rows }, (_, r) => { const y0 = top + 5 + r * rh, n = Math.max(3, Math.floor((w - 12) / 13)); let out = '';
        for (let k = 0; k < n; k++) { if ((k + r) % 5 === 4) continue; const bh = rh * (.6 + ((k * 7 + r * 3) % 4) * .08), bx = x + 6 + k * ((w - 12) / n);
          out += `<rect x="${bx.toFixed(1)}" y="${(y0 + rh - 4 - bh).toFixed(1)}" width="${((w - 12) / n - 2).toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="${BK[(k + r * 2) % BK.length]}" stroke="${INK}" stroke-width="1.3"/>`; }
        return out + `<rect x="${x + 3}" y="${(y0 + rh - 4).toFixed(1)}" width="${w - 6}" height="4" fill="#8a5a32"/>`; }).join('');
      const gx = x + w * .25, gr = Math.min(16, w * .12), fxb = x + w * .72, fr = Math.min(15, w * .11);
      return `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="5" fill="#b98249" stroke="${INK}" stroke-width="2.5"/><rect x="${x + 4}" y="${top + 4}" width="${w - 8}" height="${h - 8}" fill="#7a4f28"/>${books}
        <path d="M${gx} ${top}v-5" stroke="${INK}" stroke-width="2.5"/><circle cx="${gx}" cy="${top - 5 - gr}" r="${gr}" fill="#7fc8f0" stroke="${INK}" stroke-width="2.5"/>
        <path d="M${gx - gr * .5} ${top - 5 - gr * 1.4}q${gr * .6} ${gr * .3} ${gr * .2} ${gr}q${gr * .5} ${gr * .2} ${gr * .9} ${-gr * .2}" fill="#8bd17c" stroke="${INK}" stroke-width="1.3"/>
        <path d="M${fxb - fr} ${top}h${fr * 2}l${fr * .3} ${-fr * 1.2}a${fr * 1.15} ${fr * 1.05} 0 1 0 ${-fr * 2.6} 0z" fill="#d8f1fb" stroke="${INK}" stroke-width="2"/>
        <g class="fish"><path d="M${fxb - fr * .35} ${top - fr * .95}q${fr * .4} ${-fr * .4} ${fr * .8} 0q${-fr * .4} ${fr * .4} ${-fr * .8} 0zM${fxb + fr * .45} ${top - fr * .95}l${fr * .3} ${-fr * .25}v${fr * .5}z" fill="#ff9f3d" stroke="${INK}" stroke-width="1"/></g>`; })() : '';
    /* a pinboard of drawings and a plant, right of Flick */
    const pin = front ? (() => { const x0 = B.flick.x + B.flick.w + 14, w = Math.min(W - s - 8 - x0, 150); if (w < 46) return '';
      const top = B.q.y + 4, h = Math.min(B.q.h * .8, fy - wh - top - 10), PC = ['#fffaf0', '#ffe066', '#cde8ff', '#ffd6e5'];
      const notes = Array.from({ length: 4 }, (_, i) => { const nx = x0 + 7 + (i % 2) * (w - 14) / 2, ny = top + 7 + Math.floor(i / 2) * (h - 14) / 2, nw = (w - 14) / 2 - 5, nh = (h - 14) / 2 - 5;
        return `<g transform="rotate(${[-4, 3, 5, -3][i]} ${(nx + nw / 2).toFixed(1)} ${(ny + nh / 2).toFixed(1)})"><rect x="${nx.toFixed(1)}" y="${ny.toFixed(1)}" width="${nw.toFixed(1)}" height="${nh.toFixed(1)}" fill="${PC[i]}" stroke="${INK}" stroke-width="1.2"/>
          ${[`<circle cx="${(nx + nw * .5).toFixed(1)}" cy="${(ny + nh * .5).toFixed(1)}" r="${(Math.min(nw, nh) * .26).toFixed(1)}" fill="#ffd84a" stroke="#e8a21a" stroke-width="1.5"/>`, `<path d="M${(nx + 4).toFixed(1)} ${(ny + nh - 5).toFixed(1)}l${(nw * .3).toFixed(1)} ${(-nh * .45).toFixed(1)}l${(nw * .25).toFixed(1)} ${(nh * .3).toFixed(1)}l${(nw * .3).toFixed(1)} ${(-nh * .4).toFixed(1)}" fill="none" stroke="#2f8f5b" stroke-width="2"/>`, `<path d="M${(nx + 5).toFixed(1)} ${(ny + nh * .35).toFixed(1)}h${(nw - 10).toFixed(1)}M${(nx + 5).toFixed(1)} ${(ny + nh * .6).toFixed(1)}h${(nw * .6).toFixed(1)}" stroke="#7fb2ff" stroke-width="2"/>`, `<path d="M${(nx + nw * .5).toFixed(1)} ${(ny + nh * .25).toFixed(1)}l${(nw * .18).toFixed(1)} ${(nh * .5).toFixed(1)}h${(-nw * .36).toFixed(1)}z" fill="#e8574f"/>`][i]}
          <circle cx="${(nx + nw / 2).toFixed(1)}" cy="${(ny + 2).toFixed(1)}" r="2" fill="#e8574f"/></g>`; }).join('');
      const px = Math.min(W - s - 16, x0 + w * .7), pr = 11;
      return `<rect x="${x0}" y="${top}" width="${w}" height="${h.toFixed(1)}" rx="4" fill="#c99a63" stroke="${INK}" stroke-width="2.5"/>${notes}
        <path d="M${px - pr} ${fy - 2}l3 ${-pr * 1.6}h${pr * 2 - 6}l3 ${pr * 1.6}z" fill="#e8743b" stroke="${INK}" stroke-width="2"/>
        <g fill="#5fb04a" stroke="${INK}" stroke-width="1.5">${[[-28, -1], [0, 0], [28, 1]].map(([a, k]) => `<path transform="rotate(${a} ${px} ${fy - 2 - pr * 1.6})" d="M${px} ${fy - 2 - pr * 1.6}q${-7 + k * 2} -14 0 -30q${7 + k * 2} 14 0 30z"/>`).join('')}</g>`; })() : '';
    return `<rect width="${W}" height="${fy}" fill="#f4e8cf"/>
    <rect y="${fy - wh}" width="${W}" height="${wh}" fill="#a8cbb0"/><rect y="${fy - wh - 3}" width="${W}" height="5" fill="#8a5a32"/>
    <path d="M0 0H${s}V${fy}L0 ${H}Z" fill="#e7d7b6"/><path d="M${W} 0H${W - s}V${fy}L${W} ${H}Z" fill="#e7d7b6"/>
    <path d="M${s} 0V${fy}M${W - s} 0V${fy}" stroke="rgba(29,42,58,.25)" stroke-width="2"/>
    ${win}
    ${planks}<g stroke="rgba(110,70,35,.35)" stroke-width="1.5">${lines}${seams}</g>
    <path d="M${s} ${fy}H${W - s}" stroke="#6e4a2b" stroke-width="5"/>
    <g fill="#fff6d6" opacity=".22"><path d="M${s} ${fy}L${R(W, .2)} ${fy}L${R(W, .44)} ${H}L${R(W, .12)} ${H}Z"/><path d="M${R(W, .24)} ${fy}L${R(W, .3)} ${fy}L${R(W, .58)} ${H}L${R(W, .48)} ${H}Z"/></g>
    <path d="M${s} 4Q${R(W, .5)} ${sag.toFixed(1)} ${W - s} 4" fill="none" stroke="${INK}" stroke-width="1.5"/>${flags}
    ${shelf}${pin}${clock}`; },
  /* lily pads up a waterfall */
  creatures: (W, H) => `<path d="M0 0H${W}V${R(H, .1)}Q${R(W, .85)} ${R(H, .16)} ${R(W, .7)} ${R(H, .11)}T${R(W, .4)} ${R(H, .12)}T0 ${R(H, .14)}Z" fill="#3f7a4a"/>
    <path d="M0 ${R(H, .12)}C${R(W, .06)} ${R(H, .4)} 0 ${R(H, .6)} ${R(W, .05)} ${H}H0Z" fill="#2f5d46"/><path d="M${W} ${R(H, .12)}C${R(W, .94)} ${R(H, .4)} ${W} ${R(H, .6)} ${R(W, .95)} ${H}H${W}Z" fill="#2f5d46"/>
    <path d="M${R(W, .3)} ${R(H, .1)}H${R(W, .7)}L${R(W, .76)} ${R(H, .88)}H${R(W, .24)}Z" fill="#effcff" opacity=".28"/>
    <g class="fall" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round">${Array.from({ length: 9 }, (_, i) => { const x = R(W, .32 + i * .045); return `<path d="M${x} ${R(H, .14 + (i % 3) * .08)}V${R(H, .5 + (i % 4) * .1)}"/>`; }).join('')}</g>
    <ellipse cx="${R(W, .5)}" cy="${H}" rx="${R(W, .45)}" ry="${R(H, .1)}" fill="#fff" opacity=".45"/>
    <g fill="#7cc95a">${[[.07, .08, -14], [.93, .07, 12], [.5, .05, 0]].map(([x, y, a]) => `<ellipse cx="${R(W, x)}" cy="${R(H, y)}" rx="${R(Math.min(W, H), .06)}" ry="${R(Math.min(W, H), .022)}" transform="rotate(${a} ${R(W, x)} ${R(H, y)})"/>`).join('')}</g>`,
  /* a lamp-lit cork evidence board */
  detective: (W, H) => { const b = Math.max(6, R(Math.min(W, H), .018)), m = Math.max(4, R(Math.min(W, H), .012));
    return `<defs><radialGradient id="lamp" cx=".5" cy="0" r=".8"><stop offset="0" stop-color="#ffdc8c" stop-opacity=".5"/><stop offset="1" stop-color="#ffdc8c" stop-opacity="0"/></radialGradient>
      <pattern id="cork" width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1.3" fill="#a8784a"/><circle cx="8.5" cy="9" r="1" fill="#d9ab78"/></pattern></defs>
    <rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" rx="12" fill="#6b4a2b"/>
    <rect x="${m + b}" y="${m + b}" width="${W - 2 * (m + b)}" height="${H - 2 * (m + b)}" rx="6" fill="#c4935f"/>
    <rect x="${m + b}" y="${m + b}" width="${W - 2 * (m + b)}" height="${H - 2 * (m + b)}" rx="6" fill="url(#cork)"/>
    <rect x="${m + b}" y="${m + b}" width="${W - 2 * (m + b)}" height="${H - 2 * (m + b)}" rx="6" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="10"/>
    <rect width="${W}" height="${H}" fill="url(#lamp)"/>`; },
  /* a floodlit stadium scoreboard */
  club: (W, H) => `<defs><radialGradient id="fl" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#fff7d6" stop-opacity=".35"/><stop offset="1" stop-color="#fff7d6" stop-opacity="0"/></radialGradient>
      <pattern id="mx" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.1" fill="#ffb000" opacity=".22"/></pattern></defs>
    <path d="M${R(W, .04)} 0L${-R(W, .1)} ${R(H, .9)}H${R(W, .3)}Z" fill="url(#fl)"/><path d="M${R(W, .96)} 0L${R(W, .7)} ${R(H, .9)}H${R(W, 1.1)}Z" fill="url(#fl)"/>
    <g opacity=".55">${dots(60, W, H * 0.1, 3, (x, y, i) => `<circle cx="${x.toFixed(1)}" cy="${(H * 0.02 + y).toFixed(1)}" r="2.6" fill="${['#ffb000', '#fff7e0', '#7fb2ff'][i % 3]}"/>`)}</g>
    <rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="14" fill="url(#mx)" stroke="#ffb000" stroke-opacity=".5" stroke-width="3"/>
    <rect y="${R(H, .92)}" width="${W}" height="${R(H, .08) + 2}" fill="#1f7a3a"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${R(W, i / 8)}" y="${R(H, .92)}" width="${R(W, 1 / 16)}" height="${R(H, .08) + 2}" fill="#25883f"/>`).join('')}<path d="M0 ${R(H, .92)}H${W}" stroke="#fff" stroke-width="3" opacity=".7"/>`,
  /* a stage with light-up bars */
  show: (W, H) => `<defs><linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".3"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></linearGradient></defs>
    <path d="M${R(W, .2)} 0L${R(W, .05)} ${H}H${R(W, .38)}Z" fill="url(#beam)"/><path d="M${R(W, .8)} 0L${R(W, .62)} ${H}H${R(W, .95)}Z" fill="url(#beam)"/>
    <path d="M0 0H${R(W, .06)}Q${R(W, .04)} ${R(H, .5)} ${R(W, .07)} ${H}H0Z" fill="#8a0b20"/><path d="M${W} 0H${R(W, .94)}Q${R(W, .96)} ${R(H, .5)} ${R(W, .93)} ${H}H${W}Z" fill="#8a0b20"/>
    <path d="M0 0H${W}V${R(H, .035)}${Array.from({ length: 10 }, (_, i) => `Q${R(W, (i + .5) / 10)} ${R(H, .075)} ${R(W, (i + 1) / 10)} ${R(H, .035)}`).join('')}H0Z" fill="#c8102e"/>
    <g fill="#ffd23f">${Array.from({ length: 12 }, (_, i) => `<circle cx="${R(W, (i + .5) / 12)}" cy="${R(H, .06)}" r="3"/>`).join('')}</g>
    <path d="M0 ${R(H, .9)}Q${R(W, .5)} ${R(H, .84)} ${W} ${R(H, .9)}V${H}H0Z" fill="#3a1a22"/>
    <g fill="#ffd23f" opacity=".8">${Array.from({ length: 16 }, (_, i) => `<circle cx="${R(W, (i + .5) / 16)}" cy="${R(H, .93)}" r="2.5"/>`).join('')}</g>`,
  /* courthouse steps */
  trial: (W, H) => { const cx = R(W, .5), cw = Math.min(W * 0.8, H * 1.4);
    return `<g fill="#efe6d2" stroke="#b9a684" stroke-width="3" opacity=".75">
      <path d="M${cx - cw / 2} ${R(H, .2)}L${cx} ${R(H, .06)}L${cx + cw / 2} ${R(H, .2)}Z"/>
      ${Array.from({ length: 6 }, (_, i) => `<rect x="${(cx - cw / 2 + cw * (i + .3) / 6).toFixed(1)}" y="${R(H, .2)}" width="${(cw * .1).toFixed(1)}" height="${R(H, .58)}"/>`).join('')}</g>
    ${[0, 1, 2].map(i => `<rect x="${R(W, .02 + i * .04)}" y="${R(H, .78 + i * .07)}" width="${R(W, .96 - i * .08)}" height="${R(H, .07) + 1}" fill="${['#ddd2bb', '#d2c6ac', '#c7bba2'][i]}" stroke="#8f826b" stroke-width="2"/>`).join('')}`; },
  /* modules up a truss among the stars */
  space: (W, H) => `<g fill="#fff">${dots(70, W, H, 5, (x, y, i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 5 ? 1.2 : 2.2}" opacity="${.35 + (i % 4) * .15}"/>`)}</g>
    <circle cx="${R(W, .9)}" cy="${R(H, .92)}" r="${R(Math.min(W, H), .16)}" fill="#7c5cff"/><circle cx="${R(W, .88)}" cy="${R(H, .9)}" r="${R(Math.min(W, H), .16)}" fill="#9b84ff" opacity=".5"/>
    <ellipse cx="${R(W, .9)}" cy="${R(H, .92)}" rx="${R(Math.min(W, H), .26)}" ry="${R(Math.min(W, H), .05)}" fill="none" stroke="#5ee6ff" stroke-width="3" transform="rotate(-12 ${R(W, .9)} ${R(H, .92)})"/>`,
  /* coral ledges in the sea */
  ocean: (W, H) => `<g fill="#fff" opacity=".1"><path d="M${R(W, .15)} 0L${R(W, .05)} ${R(H, .8)}H${R(W, .25)}Z"/><path d="M${R(W, .5)} 0L${R(W, .42)} ${R(H, .9)}H${R(W, .6)}Z"/><path d="M${R(W, .85)} 0L${R(W, .78)} ${R(H, .75)}H${R(W, .95)}Z"/></g>
    <g fill="none" stroke="#e8fbff" stroke-width="2" opacity=".55">${dots(14, W, H, 9, (x, y, i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${3 + (i % 4) * 2}"/>`)}</g>
    <path d="M0 ${R(H, .93)}Q${R(W, .25)} ${R(H, .88)} ${R(W, .5)} ${R(H, .93)}T${W} ${R(H, .92)}V${H}H0Z" fill="#e8c98a"/>
    <g fill="#2e9e6b">${[[.03, 1], [.97, -1]].map(([x, s]) => `<path d="M${R(W, x)} ${H}q${-s * 14} ${-R(H, .12)} ${s * 6} ${-R(H, .24)}t${-s * 4} ${-R(H, .2)}q${s * 14} ${R(H, .2)} ${s * 6} ${R(H, .44)}z"/>`).join('')}</g>`,
  /* branches up a vine */
  jungle: (W, H) => `<path d="M0 0H${W}V${R(H, .06)}${Array.from({ length: 8 }, (_, i) => `Q${R(W, (i + .5) / 8)} ${R(H, i % 2 ? .12 : .02)} ${R(W, (i + 1) / 8)} ${R(H, .07)}`).join('')}H0Z" fill="#14532d"/>
    <g fill="#2f7d45">${[[.02, .3, -30], [.01, .6, 20], [.03, .85, -20], [.98, .35, 210], [.99, .62, 160], [.97, .88, 200]].map(([x, y, a]) => `<path d="M0 0Q${R(Math.min(W, H), .06)} -${R(Math.min(W, H), .04)} ${R(Math.min(W, H), .13)} 0Q${R(Math.min(W, H), .06)} ${R(Math.min(W, H), .04)} 0 0Z" transform="translate(${R(W, x)} ${R(H, y)}) rotate(${a})"/>`).join('')}</g>
    <path d="M${R(W, .02)} 0Q${R(W, .06)} ${R(H, .4)} ${R(W, .02)} ${R(H, .8)}M${R(W, .98)} 0Q${R(W, .94)} ${R(H, .45)} ${R(W, .98)} ${R(H, .9)}" fill="none" stroke="#4e8a2e" stroke-width="5" stroke-linecap="round"/>`,
};
const art = (look, W, H, box) => (ART[look] || ART.clubhouse)(Math.round(W), Math.round(H), box);

F.room = { layout, footprint, QCARD, art, LOOKS: Object.keys(ART), HANG, FOOT, CARD_H };
})();
