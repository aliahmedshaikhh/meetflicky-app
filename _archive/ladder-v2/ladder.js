/* Flicky the Ladder: a LIVE session room (Phases 2, 3, 6 and 7).
   ../ladder/?session=<id>[&from=student]  joins Flicky.api.live.join(id) and draws everything from the room's state and
   events: the waiting room, the four rounds, the chat, Face-offs, Second chance and the end reveal. The room (the
   server; mock/live.js in the prototype) decides every point and row move, so the page never scores anything itself.
   ../ladder/  or  ?practice=1             a solo practice room for the child's squad (live.practice), played with bots.
   ../ladder/?catchup=<sessionId>          a catch-up room for a session the child missed (live.catchup): alone with bots and
                                           Flick, the same question; rows don't change and ⚡ become XP.
   The same page plays squad vs squad and finale rooms (view.teams), formal debates for teens (view.format 'debate'), and
   the bonus moments Spot the fake and Steelman. Voice input (speech to text) is offered to young children in text rooms.
   Other children appear by first name and avatar only. Facilitated squads also get voice tiles (Flicky.api.media); Playground is text. */
(() => {
'use strict';
const F = window.Flicky;
const L = F.L, esc = F.esc, fmt = F.i18n.fmt;
const $ = (s, r = document) => r.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const QS = new URLSearchParams(location.search);
const FROM_STUDENT = QS.get('from') === 'student';
const SESSION_ID = QS.get('session');
const CATCHUP_OF = QS.get('catchup');
const PRACTICE = (!SESSION_ID && !CATCHUP_OF) || QS.get('practice') === '1';
const initial = s => Array.from(String(s || '?'))[0].toUpperCase();
const cap1 = s => s ? s[0].toLocaleUpperCase(F.i18n.locale) + s.slice(1) : s;
const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;

/* ---------- the room, filled from Flicky.api.live ---------- */
let SC, FULL, room = null, V = null, MEDIA = null, PROMISES = [];
let KIDS = {}, IDS = [], NK = 0, RANK = {};
const ME = () => V.players[V.me];
const FACIL = () => V?.plan === 'squadlive';
/* Voice tiles, mic and raise hand: voice rooms in a real session (a practice or catch-up room has no voice). */
const VOICE = () => V?.mode === 'voice' && !PRACTICE;
const CATCHUP = () => V?.kind === 'catchup';
const TEAMS = () => (V?.teams?.length ? V.teams : null);
const DEBATE = () => V?.format === 'debate';
/* The squad's values pack (config.valuesPacks): the promises and the facilitator's nod. */
const PACK = () => F.config.valuesPacks?.[V?.valuesPack] || F.config.valuesPacks?.fairPlay || null;
const TURN = () => ({ opening: L('Opening'), rebuttal: L('Rebuttal'), closing: L('Closing') });
const teamOf = id => TEAMS()?.find(t => t.id === V.players[id]?.team) || null;
const online = () => room && room.status === 'online';
/* local, per page: things the child chose to put off (one action at a time) */
const local = { catchFlaw: null, catchSent: {}, reportBusy: false,  micBusy: false, againPicked: false, changedTo: null, sentLine: {}, lateShown: false, revealed: false, mic: false, fakePick: null, steelSkip: {} };

/* The Ladder: one step per child, 1 = the top step (players[id].step). The room (the server) decides every move; a
   child drops at most one step per session. */
const rankAll = () => Object.fromEntries(Object.keys(V.players).map(id => [id, V.players[id].step]));
const stepOf = id => RANK[id] || NK;
const STEPNAME = n => (n === 1 ? L('the top step') : L('step {n}', { n: fmt.number(n) }));
const STEPSHORT = n => (n === 1 ? L('Top step') : L('Step {n}', { n: fmt.number(n) }));
const STEPMARK = n => (n === 1 ? '★' : fmt.number(n));
/* The meter: Sparks towards the next step (config.scoring.meterFull). A full meter moves a child up one step. */
const SPK = p => p.charge || 0;
/* Sparks in round 2 (Give your reason): config.scoring.faceoffAt on opposite sides queues a Face-off. */
const FO = () => SC.faceoffAt ?? 3;
const reasonSparks = m => m.roundSparks?.[ROUND_IDS.indexOf('reason')] || 0;
const nm = id => KIDS[id]?.me ? L('You') : KIDS[id]?.n || L('Someone');
const SIDES = () => ({ yes: L('Yes'), no: L('No'), depends: L('It depends') });
const SIDE_EM = { yes: '👍', no: '👎', depends: '🤔' };

/* ---------- sound ---------- */
let AC;
const tone = notes => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); notes.forEach(([f, t, d = .12, type = 'triangle']) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, AC.currentTime + t); g.gain.exponentialRampToValueAtTime(.16, AC.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, AC.currentTime + t + d); o.connect(g).connect(AC.destination); o.start(AC.currentTime + t); o.stop(AC.currentTime + t + d + .05); }); } catch (e) { /* no sound */ } };
const sZap = n => tone([[520 + n * 90, 0, .09, 'square']]);
const sFull = () => tone([[523, 0], [659, .1], [784, .2], [1047, .3, .3]]);
const sWhoosh = () => tone([[300, 0, .08, 'sawtooth'], [500, .07, .08, 'sawtooth'], [800, .14, .2, 'sawtooth']]);
const sBoing = () => tone([[260, 0, .1], [200, .1, .18]]);
const sVote = () => tone([[700, 0, .06, 'square']]);
const sWin = () => tone([[523, 0], [659, .12], [784, .24], [1047, .36], [1319, .5, .4]]);

/* ---------- the Ladder ----------
   A vertical Ladder: one step per child, step 1 at the top. Each child stands on their own step with their avatar (colour,
   initial and a small world badge) and their name; the top 3 glow softly with ⚡. When a child moves, they slide up or
   down (calm motion; none with reduced motion). The Ladder is drawn in the child's own "Room look" (a world): lily pads
   up a waterfall, index cards on an evidence board, a stadium scoreboard, a tower of light-up bars, stone steps up to a
   courthouse, and the room-only looks (space station, ocean, jungle). All art is CSS and inline SVG drawn here.
   The Ladder is a picture, so it stays left-to-right in every language; its text reads in its own direction.
   On phones it becomes a narrow strip beside the chat (avatars and step numbers; names are in each avatar's label). */
const stage = $('#stage');
const wrap = $('.stage-wrap');
const STRIP = matchMedia('(max-width: 759px)');
const CMP = () => STRIP.matches;
const LOOKS = F.kids.LOOKS;
/* Where each look puts a step: x and w in % of the Ladder's width, for step r of n (k: 0 at the top, 1 at the bottom). */
const zig = (a, b) => r => (r % 2 ? a : b);
const GEO = {
  creatures: { top: 74, w: () => 60, x: zig(5, 35) },
  detective: { top: 30, w: () => 64, x: zig(6, 30) },
  club: { top: 92, w: () => 88, x: () => 6 },
  show: { top: 70, w: k => 54 + 38 * k, x: (r, k) => (100 - (54 + 38 * k)) / 2 },
  trial: { top: 150, w: k => 48 + 46 * k, x: (r, k) => (100 - (48 + 46 * k)) / 2 },
  space: { top: 80, w: () => 62, x: zig(3, 35) },
  ocean: { top: 48, w: () => 62, x: zig(4, 34) },
  jungle: { top: 64, w: () => 60, x: zig(3, 37) },
};
let LOOK = 'creatures';
const lookOf = id => (LOOKS[id] ? id : 'creatures');
const geo = () => GEO[LOOK] || GEO.creatures;
const TOPPAD = () => (CMP() ? 10 : geo().top);
function stepH() {
  const avail = wrap.clientHeight - 24 - TOPPAD() - ($('#teams:not([hidden])')?.offsetHeight || 0) - ($('#watching:not([hidden])')?.offsetHeight || 0);
  return CMP() ? Math.max(40, Math.min(56, Math.floor(avail / Math.max(1, NK)))) : Math.max(50, Math.min(74, Math.floor(avail / Math.max(1, NK))));
}
const rungBox = r => {
  if (CMP()) return { x: 5, w: 90 };
  const k = NK > 1 ? (r - 1) / (NK - 1) : 0, g = geo();
  return { x: g.x(r, k), w: g.w(k) };
};
const WBADGE = id => LOOKS[KIDS[id]?.w]?.em || '';
/* Inline SVG art behind each look's Ladder (viewBox 400 × 800, drawn from the top). */
const ART = {
  creatures: `<path d="M0 0H400V64Q350 82 300 66T200 70T100 62T0 76Z" fill="#3f7a4a"/><path d="M0 70Q50 58 100 66T200 72T300 66T400 66V84Q350 98 300 84T200 88T100 80T0 92Z" fill="#effcff" opacity=".9"/>
    <g fill="#7cc95a"><ellipse cx="46" cy="34" rx="30" ry="11" transform="rotate(-14 46 34)"/><ellipse cx="352" cy="30" rx="34" ry="12" transform="rotate(12 352 30)"/><ellipse cx="200" cy="22" rx="22" ry="8"/></g>
    <path d="M0 96Q30 170 12 250T28 430T6 610T22 800H0Z" fill="#2f5d46"/><path d="M400 96Q372 176 390 256T372 436T394 616T378 800H400Z" fill="#2f5d46"/>
    <g stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round" class="fall"><path d="M70 110V260"/><path d="M128 150V360"/><path d="M186 104V230"/><path d="M244 170V420"/><path d="M302 120V300"/><path d="M342 220V470"/><path d="M98 420V640"/><path d="M220 480V720"/><path d="M318 520V760"/></g>
    <ellipse cx="200" cy="800" rx="260" ry="46" fill="#fff" opacity=".55"/>`,
  detective: `<g opacity=".9"><rect x="300" y="20" width="70" height="54" rx="3" fill="#fffaf0" transform="rotate(6 335 47)"/><rect x="309" y="28" width="52" height="34" fill="#d9cdb0" transform="rotate(6 335 47)"/><circle cx="334" cy="22" r="5" fill="#2a6fdb"/></g>
    <g transform="translate(30 640) rotate(-8)"><rect width="80" height="56" rx="3" fill="#fff3c4"/><path d="M10 18H70M10 30H62M10 42H54" stroke="#c9a85a" stroke-width="3"/><circle cx="40" cy="2" r="5" fill="#2e9e5b"/></g>
    <g transform="translate(318 690)"><circle r="22" fill="none" stroke="#1d1a16" stroke-width="6"/><circle r="15" fill="#e8f3ff" opacity=".7"/><path d="M15 15L36 36" stroke="#1d1a16" stroke-width="8" stroke-linecap="round"/></g>`,
  club: `<defs><radialGradient id="fl" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#fff7d6" stop-opacity=".55"/><stop offset="1" stop-color="#fff7d6" stop-opacity="0"/></radialGradient></defs>
    <path d="M40 40L-60 520H240Z" fill="url(#fl)"/><path d="M360 40L160 520H460Z" fill="url(#fl)"/>
    <g fill="#2b3352"><rect x="34" y="48" width="8" height="760"/><rect x="358" y="48" width="8" height="760"/><rect x="8" y="12" width="64" height="40" rx="5"/><rect x="328" y="12" width="64" height="40" rx="5"/></g>
    <g fill="#fff7d6">${[0, 1, 2].map(y => [0, 1, 2, 3].map(x => `<circle cx="${18 + x * 14}" cy="${22 + y * 11}" r="4"/><circle cx="${338 + x * 14}" cy="${22 + y * 11}" r="4"/>`).join('')).join('')}</g>
    <g opacity=".5">${Array.from({ length: 30 }, (_, i) => `<circle cx="${84 + i * 8}" cy="${62 + (i % 3) * 6}" r="3" fill="${['#ffb000', '#fff7e0', '#7fb2ff'][i % 3]}"/>`).join('')}</g>
    <g><rect y="740" width="400" height="60" fill="#1f7a3a"/><rect y="740" width="400" height="60" fill="url(#fl)" opacity=".2"/>${[0, 1, 2, 3, 4].map(i => `<rect x="${i * 80}" y="740" width="40" height="60" fill="#25883f"/>`).join('')}<path d="M0 742H400" stroke="#fff" stroke-width="3" opacity=".8"/></g>`,
  show: `<defs><linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".35"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></linearGradient></defs>
    <path d="M70 0L-40 700H150Z" fill="url(#beam)"/><path d="M330 0L250 700H440Z" fill="url(#beam)"/><path d="M200 0L130 640H270Z" fill="url(#beam)" opacity=".6"/>
    <path d="M0 0H400V34Q375 58 350 34T300 34T250 34T200 34T150 34T100 34T50 34T0 34Z" fill="#c8102e"/><path d="M0 0H400V14H0Z" fill="#8a0b20"/>
    <g fill="#ffd23f">${Array.from({ length: 9 }, (_, i) => `<circle cx="${25 + i * 44}" cy="46" r="4"/>`).join('')}</g>`,
  trial: `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf7ea"/><stop offset="1" stop-color="#efe2c4"/></linearGradient></defs>
    <rect width="400" height="800" fill="url(#sky)"/>
    <path d="M70 58L200 8L330 58Z" fill="#efe6d2" stroke="#5a3a22" stroke-width="4" stroke-linejoin="round"/><circle cx="200" cy="40" r="9" fill="none" stroke="#5a3a22" stroke-width="3"/>
    <rect x="70" y="58" width="260" height="12" fill="#e2d8c3" stroke="#5a3a22" stroke-width="3"/>
    <g fill="#f3ecdc" stroke="#5a3a22" stroke-width="3">${[86, 126, 250, 290].map(x => `<rect x="${x}" y="70" width="24" height="70"/>`).join('')}</g>
    <path d="M164 140V96Q164 76 200 76Q236 76 236 96V140Z" fill="#5a3a22"/><path d="M200 80V140" stroke="#3b2414" stroke-width="3"/><circle cx="192" cy="112" r="3" fill="#e8c26a"/><circle cx="208" cy="112" r="3" fill="#e8c26a"/>
    <rect x="62" y="138" width="276" height="10" fill="#cfc4ae" stroke="#5a3a22" stroke-width="3"/>`,
  space: `<g fill="#fff">${Array.from({ length: 46 }, (_, i) => `<circle cx="${(i * 97) % 400}" cy="${(i * 173) % 800}" r="${i % 5 ? 1.2 : 2.2}" opacity="${.4 + (i % 4) * .15}"/>`).join('')}</g>
    <circle cx="352" cy="40" r="44" fill="#7c5cff"/><circle cx="338" cy="28" r="44" fill="#9b84ff" opacity=".55"/><ellipse cx="352" cy="44" rx="74" ry="14" fill="none" stroke="#5ee6ff" stroke-width="4" transform="rotate(-14 352 44)"/>
    <g stroke="#3a4a7a" stroke-width="5" fill="none"><path d="M184 60V800M216 60V800"/>${Array.from({ length: 12 }, (_, i) => `<path d="M184 ${80 + i * 64}L216 ${112 + i * 64}L184 ${144 + i * 64}"/>`).join('')}</g>
    <circle cx="200" cy="44" r="26" fill="#1a2147" stroke="#5ee6ff" stroke-width="5"/><circle cx="200" cy="44" r="10" fill="#5ee6ff" opacity=".8"/>`,
  ocean: `<g fill="#fff" opacity=".12"><path d="M60 0L10 520H90Z"/><path d="M180 0L150 600H230Z"/><path d="M320 0L290 480H380Z"/></g>
    <g fill="none" stroke="#e8fbff" stroke-width="2.5" opacity=".6">${[[60, 600, 8], [76, 560, 5], [340, 420, 7], [354, 380, 4], [300, 700, 6], [40, 300, 5], [370, 200, 6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
    <path d="M0 760Q100 730 200 760T400 750V800H0Z" fill="#e8c98a"/>
    <g fill="#2e9e6b"><path d="M24 800Q10 720 34 660T26 560Q44 640 40 700T48 800Z"/><path d="M372 800Q390 730 366 680T380 600Q356 660 362 720T352 800Z"/></g>`,
  jungle: `<path d="M0 0H400V40Q360 70 320 44T240 50T160 42T80 52T0 46Z" fill="#14532d"/>
    <g fill="#2f7d45">${[[30, 120, -30], [20, 300, 20], [34, 520, -20], [372, 200, 30], [380, 420, -25], [368, 640, 20], [60, 60, 40], [340, 70, -40]].map(([x, y, a]) => `<path d="M0 0Q30 -22 64 0Q30 22 0 0Z" transform="translate(${x} ${y}) rotate(${a})"/>`).join('')}</g>
    <path d="M200 40Q170 140 200 240T200 440T200 640T200 800" fill="none" stroke="#4e8a2e" stroke-width="10" stroke-linecap="round"/>
    <g fill="#7cc95a">${[100, 220, 340, 460, 580, 700].map((y, i) => `<path d="M0 0Q12 -10 26 0Q12 10 0 0Z" transform="translate(${i % 2 ? 196 : 204} ${y}) rotate(${i % 2 ? 200 : -20})"/>`).join('')}</g>`,
};
function buildStage() {
  if (!V) return;
  stage.innerHTML = `<svg class="lad-art" viewBox="0 0 400 800" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">${ART[LOOK] || ''}</svg>`
    + '<svg class="lad-string" aria-hidden="true" focusable="false"></svg><ol class="rungs" aria-hidden="true"></ol>'
    + IDS.map(id => { const k = KIDS[id]; return `<div class="kid ${k.me ? 'me' : ''}" data-id="${esc(id)}" style="--c:${esc(k.c)}"><div class="inner"><span class="av"><b>${esc(initial(k.n))}</b>${WBADGE(id) ? `<i class="wb" aria-hidden="true">${WBADGE(id)}</i>` : ''}<span class="marks" aria-hidden="true"></span></span><span class="who"><span class="nm">${esc(nm(id))}</span><span class="meter" aria-hidden="true">${'<i></i>'.repeat(FULL)}</span></span><span class="glow" aria-hidden="true">⚡</span></div></div>`; }).join('');
  stage.dataset.ids = IDS.join(',');
  place();
}
function place() {
  if (!V) return;
  RANK = rankAll();
  const H = stepH(), T = TOPPAD(), strip = CMP();
  stage.classList.toggle('strip', strip);
  stage.style.height = `${T + NK * H + 12}px`;
  const rungs = Array.from({ length: NK }, (_, i) => i + 1).map(r => { const b = rungBox(r); return `<li class="rung ${r <= 3 ? 't3' : ''}" style="top:${T + (r - 1) * H + 4}px;height:${H - 8}px;left:${b.x}%;width:${b.w}%;--rot:${r % 2 ? -1.2 : 1}deg"><b class="rn">${fmt.number(r)}</b></li>`; }).join('');
  stage.querySelector('.rungs').innerHTML = rungs;
  IDS.forEach(id => {
    const el = kidEl(id); if (!el) return;
    const p = V.players[id], ch = SPK(p), r = stepOf(id), b = rungBox(r);
    el.style.top = `${T + (r - 1) * H + 4}px`; el.style.height = `${H - 8}px`;
    el.style.left = strip ? `calc(${b.x}% + 22px)` : `calc(${b.x}% + 40px)`;
    el.style.maxWidth = strip ? '' : `calc(${b.w}% - 48px)`;
    el.classList.toggle('full', ch >= FULL);
    el.classList.toggle('away', !p.online);
    el.classList.toggle('t3', r <= 3);
    el.classList.toggle('called', V.hands?.called?.childId === id);
    el.querySelectorAll('.meter i').forEach((pip, j) => pip.classList.toggle('on', j < ch));
    el.querySelector('.marks').textContent = [p.hand ? '✋' : '', p.side ? SIDE_EM[p.side] : ''].join('');
    el.setAttribute('aria-label', [L('{name}, {step}, {n} of {full} Sparks to the next step', { name: nm(id), step: STEPNAME(r), n: ch, full: FULL }), r <= 3 ? L('in the top 3') : '', p.side ? SIDES()[p.side] : '', p.hand ? L('hand up') : '', p.online ? '' : L('away')].filter(Boolean).join(', '));
  });
  drawString(H, T);
  drawPower();
}
/* Detective: red string from pin to pin, top step first. */
function drawString(H, T) {
  const svg = stage.querySelector('.lad-string'); if (!svg) return;
  if (LOOK !== 'detective') { svg.innerHTML = ''; return; }
  const W = stage.clientWidth, pts = Array.from({ length: NK }, (_, i) => { const b = rungBox(i + 1); return `${((b.x + b.w / 2) / 100 * W).toFixed(1)},${T + i * H + 8}`; });
  svg.setAttribute('viewBox', `0 0 ${W} ${stage.offsetHeight}`);
  svg.innerHTML = `<polyline points="${pts.join(' ')}" fill="none" stroke="#c0262d" stroke-width="2.5" stroke-linejoin="round"/>`;
}
addEventListener('resize', () => V && place());
STRIP.addEventListener('change', () => V && buildStage());
if (window.ResizeObserver) { let lastH = 0; new ResizeObserver(([e]) => { const h = Math.round(e.contentRect.height); if (V && h !== lastH) { lastH = h; place(); } }).observe(wrap); }
const kidEl = id => stage.querySelector(`.kid[data-id="${CSS.escape(id)}"]`);
const flash = (id, txt) => { const el = kidEl(id)?.querySelector('.inner'); if (!el) return; el.querySelector('.tag')?.remove(); el.insertAdjacentHTML('afterbegin', `<span class="tag">${esc(txt)}</span>`); setTimeout(() => el.querySelector('.tag')?.remove(), 2200); };
/* A move: the room has already put the child on their new step; the slide is the CSS transition on top. */
function hop(id, txt) {
  const el = kidEl(id); if (!el) return; el.classList.add('hop'); sWhoosh();
  setTimeout(() => { el.classList.remove('hop'); if (txt) flash(id, txt); }, calm ? 50 : 850);
}
function slide(id) { const el = kidEl(id); if (!el) return; el.classList.add('slide'); setTimeout(sBoing, 350); setTimeout(() => el.classList.remove('slide'), calm ? 50 : 1000); }
function plus(id, n) {
  const m = kidEl(id)?.querySelector('.av'); if (!m || calm) return;
  const to = m.getBoundingClientRect(), p = document.createElement('span');
  p.className = 'plus'; p.textContent = L('+{n} ⚡', { n: fmt.number(n) }); p.style.left = `${to.left}px`; p.style.top = `${to.top - 18}px`;
  document.body.append(p); setTimeout(() => p.remove(), 1200);
}

/* ---------- Room look ----------
   Each child picks how their own room looks (the worlds, plus the room-only looks). It changes only their screen and is
   remembered on this device for this child (Flicky.kids.roomLook). */
function applyLook(id) {
  LOOK = lookOf(id);
  F.kids.setWorld(LOOK);
  const lad = LOOKS[LOOK].lad || {}, r = document.documentElement;
  r.dataset.tone = lad.tone || 'dark';
  Object.entries({ 'lab-bg': lad.lab, 'lab-fg': lad.labfg, 'rn-bg': lad.rn, 'rn-fg': lad.rnfg }).forEach(([k, v]) => v && r.style.setProperty('--' + k, v));
  wrap.dataset.look = LOOK; stage.dataset.look = LOOK;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', LOOKS[LOOK].bg);
  if (V && IDS.length) buildStage();
}
const lookSheet = () => openSheet(`<h2 id="sheet-title">🎨 ${L('Room look')}</h2><p>${L('Pick how your room looks. Only you see it.')}</p>
  <div class="looks" role="group" aria-label="${esc(L('Room look'))}">${Object.entries(LOOKS).map(([id, w]) => `<button type="button" class="lookpick" data-act="look-pick" data-v="${esc(id)}" aria-pressed="${id === LOOK}" style="--wb:${esc(w.bg)};--wf:${esc(w.fg)}"><span class="sw" aria-hidden="true">${w.em}</span><b>${esc(L(w.n))}</b></button>`).join('')}</div>
  <button type="button" class="opt go" data-close>${L('Done')}</button>`, '[aria-pressed="true"]');

/* ---------- Character points and power-ups ----------
   Character points (spec §4): Flick, and the facilitator on Squad Live, award Honesty, Fairness, Humility and Kindness.
   A child sees only their own (players[me].character). */
const CHAR = () => [['honesty', '🔍', L('Honesty')], ['fairness', '⚖️', L('Fairness')], ['humility', '🌱', L('Humility')], ['kindness', '💛', L('Kindness')]];
const CHAR_LINE = { honesty: () => L('You said what you don’t know. That’s honest!'), fairness: () => L('You gave the other side a real hearing.'), humility: () => L('You changed your mind for a good reason.'), kindness: () => L('You disagreed without being unkind.') };
const charOf = m => m.character || {};
function drawPower() {
  const ch = charOf(ME());
  const pts = CHAR().map(([id, em, name]) => `<span class="cp ${ch[id] ? 'on' : ''}" title="${esc(name)}"><i aria-hidden="true">${em}</i><b>${fmt.number(ch[id] || 0)}</b><span class="sr">${esc(name)}</span></span>`).join('');
  $('#power').innerHTML = `<span class="chars-k" aria-hidden="true">${L('Character')}</span><span class="chars" role="img" aria-label="${esc(L('Your Character points: {list}', { list: fmt.list(CHAR().map(([id, , name]) => `${name} ${fmt.number(ch[id] || 0)}`)) }))}">${pts}</span>`;
}

/* ---------- the chat ----------
   A chat room: new messages are added at the bottom and older ones scroll up. Nothing already shown is redrawn. */
const talk = $('#talk');
const dotsHtml = '<span class="dots"><i></i><i></i><i></i></span>';
const flickLine = (html, st = 'idle', cls = '') => `<div class="line flick ${cls}"><div class="fl ${st === 'cheer' ? 't4' : st === 'think' ? 't2' : 't1'}" aria-hidden="true">${window.FLICK[st]}</div><p><small>Flick</small>${html}</p></div>`;
/* The five rounds (spec §4). Their names come from config.live.rounds; these are the defaults. */
const ROUND_IDS = ['stand', 'reason', 'faceoff', 'catch', 'rethink'];
const ROUND_NAMES = { stand: 'Take a stand', reason: 'Give your reason', faceoff: 'Face-off', catch: 'Catch Flick', rethink: 'Rethink' };
const roundName = i => { const c = F.config.live?.rounds?.[i], id = c?.id || (typeof c === 'string' ? c : ROUND_IDS[i]); return L(c?.name || ROUND_NAMES[id] || ROUND_NAMES[ROUND_IDS[i]]); };
const NOW_SI = () => (V.status === 'live' ? V.round : -1);
const ROUND_TALK = [
  () => L('Round 1: Take a stand! <b>{q}</b> Yes, no, or it depends?', { q: esc(V.question) }),
  () => L('Round 2: Give your reason. A reason earns {a} ⚡ Spark, and a real example earns {b} more!', { a: fmt.number(SC.reason), b: fmt.number(SC.example) }),
  () => L('Round 3: Face-off! Two reasons go head to head. Vote for the stronger reason, not your friend.'),
  () => L('Round 4: Catch Flick! I’ll make an argument with one sneaky mistake. Be the first to spot it.'),
  () => L('Last round: Rethink. After hearing everyone, what do you think now?'),
];
const DEBATE_TALK = [
  () => L('Debate! <b>{q}</b> Pick the side you’ll argue for. It doesn’t have to be what you think!', { q: esc(V.question) }),
  () => L('Openings! Each side makes its best case, one speech each.'),
  () => L('Rebuttals! Answer what the other side said, with reasons.'),
  () => L('Closings! Sum up your side’s best reasons.'),
];
/* A Spot the fake item: a made-up headline, or a picture described in words (never a real photo of a person). */
const fakeCard = (kind, textKey, image) => kind === 'image' && image
  ? `<figure class="fakecard img"><div class="ph" role="img" aria-label="${esc(L(image.alt))}"><span aria-hidden="true">${esc(image.em)}</span><small><b>${L('Picture:')}</b> ${esc(L(image.alt))}</small></div><figcaption>${esc(L(textKey))}</figcaption></figure>`
  : `<figure class="fakecard"><blockquote class="catchq">📰 ${esc(L(textKey))}</blockquote></figure>`;
const FALLACY = id => (F.config.fallacies || []).find(x => x.id === id);
const sideName = s => SIDES()[s] || '';
/* Flick's words: rule copy comes from config (translated with L); the AI's own words arrive already in the child's language. */
const FW = (f, k) => (f[k] ? (f.i18n ? esc(L(f[k])) : esc(f[k])) : '');
const FLAW = id => (F.config.flick?.catchFlick?.flaws || []).find(x => x.id === id);
const flawName = id => { const x = FLAW(id); return x ? `${x.em} ${esc(L(x.label))}` : ''; };
const SAFE_MSG = f => { const m = F.config.flick?.safety?.messages || {}, w = f.safety?.what?.[0]; return w && m[w] ? esc(L(m[w])) : ''; };
const myDispute = f => (V.disputes || []).find(d => d.feedId === f.id);
/* Under your own line: what Flick thought and one question to think further, and the chance to challenge the call. */
function ownNote(f) {
  if (f.hidden) return `<span class="fnote"><b>Flick</b> ${FW(f, 'feedback')}</span>`;
  const d = myDispute(f), bits = [];
  if (f.redacted) bits.push(`<span class="fnote safe">🔒 ${SAFE_MSG(f)}</span>`);
  if (f.judge?.reason && f.feedback) bits.push(`<span class="fnote"><b>Flick</b> ${FW(f, 'feedback')}${f.followUp ? ` <i>${FW(f, 'followUp')}</i>` : ''}</span>`);
  if (d) bits.push(`<span class="fnote dsp">${d.status === 'open' ? `⏳ ${L('You challenged Flick’s call. Someone is looking at it.')}` : d.status === 'upheld' ? `✅ ${L('You were right! Flick changed its call.')}${d.pointsAdded ? ` <span class="pts">${L('+{n} ⚡', { n: fmt.number(d.pointsAdded) })}</span>` : ''} <span class="pts">⚖️ ${L('Fairness')}</span>` : `💬 ${L('Flick’s call stands this time. Thanks for asking!')}`}</span>`);
  else if (V.status === 'live' && !PRACTICE && (V.disputesLeft || 0) > 0 && !['changedMind', 'example', 'steelman', 'rebuttal', 'closing'].includes(f.rubric)) bits.push(`<button type="button" class="dbtn" data-act="dispute" data-fid="${esc(f.id)}">🤔 ${L('Challenge Flick')}</button>`);
  return bits.join('');
}
/* Catch Flick: its prompt stays in the chat only while it is on. */
const catchOpen = f => !!(V.catch?.open && (!f.catchId || V.catch.id === f.catchId));
const lineSig = f => f.kind === 'catch' ? `catch:${catchOpen(f)}` : `${!!f.spotlit}:${f.points || 0}:${myDispute(f)?.status || ''}:${(V.disputesLeft || 0) > 0}:${V.status}`;
function lineHtml(f) {
  const kid = id => esc(nm(id));
  if (f.kind === 'round') return flickLine((DEBATE() ? DEBATE_TALK[f.round] : ROUND_TALK[f.round])?.() || '', 'idle');
  if (f.kind === 'fake') return flickLine(`🔎 ${L('<b>Spot the fake!</b> Is this real or made up? Look for clues.')}${fakeCard(f.itemKind, f.textKey, f.image)}`, 'think', 'catch');
  if (f.kind === 'fakeReveal') return flickLine(`${f.real ? L('🔎 It was <b>real</b>!') : L('🔎 It was <b>fake</b>!')} ${esc(L(f.tellKey))} ${f.right === 1 ? L('1 of you spotted it with a clue.') : L('{n} of you spotted it with a clue.', { n: fmt.number(f.right || 0) })}`, f.right ? 'cheer' : 'idle');
  if (f.kind === 'fakeResult') return flickLine(f.correct ? L('You got it right, with a good clue! +{n} ⚡ Sparks', { n: fmt.number(F.config.spotFake?.points ?? 0) }) : f.rightAnswer ? L('Right answer! Next time add your clue, so I know how you spotted it.') : L('Not this time. Fakes can be tricky!'), f.correct ? 'cheer' : 'think', 'nudge');
  if (f.kind === 'steelman') return flickLine(`💪 ${L('<b>Steelman!</b> Make the best case for the side you don’t agree with. That’s real Fairness.')}`, 'think', 'catch');
  if (f.kind === 'card') { const c = FALLACY(f.fallacy); return c ? flickLine(`🃏 ${L('You earned a Fallacy card: <b>{name}</b> {em}', { name: esc(L(c.kidName)), em: esc(c.em || '') })} <small class="cardx">${esc(L(c.example))}</small>`, 'cheer') : ''; }
  if (f.kind === 'turn') return flickLine(L('<b>{turn}</b> for “{side}”! {time} on the clock.', { turn: esc(TURN()[f.turn] || ''), side: esc(sideName(f.side)), time: clock((F.config.debate?.turnSeconds ?? 90) * 1000) }), 'idle');
  if (f.kind === 'teamResult') { const t = (V.teams || []).find(x => x.id === f.winner); return flickLine(t ? (V.kind === 'finale' ? L('🏆 The {name} squad wins the Season finale!', { name: esc(t.name) }) : L('🏆 The {name} squad wins squad vs squad!', { name: esc(t.name) })) : L('🏆 It’s a draw! Great thinking, everyone.'), 'cheer'); }
  if (f.kind === 'debateResult') return flickLine(f.winner ? L('🏆 The “{side}” side argued best today!', { side: esc(sideName(f.winner)) }) : L('🏆 A draw! Both sides argued well.'), 'cheer');
  if (f.kind === 'nudge') return flickLine(f.feedback ? `${FW(f, 'feedback')}${f.followUp ? ` <b>${FW(f, 'followUp')}</b>` : ''}` : f.feeling ? L('That’s a feeling. Feelings are OK, but they don’t charge the meter. What would <b>happen</b> if it changed?') : L('Hmm, I can’t find the reason yet. Try starting with <b>because…</b>'), 'think', 'nudge');
  /* The facilitator couldn't come: Flick runs the session, in text (the server switched the room to text mode). */
  if (f.kind === 'noShow') return flickLine(`💛 ${L('Your grown-up couldn’t come today, so Flick is running the session. Type your reasons.')}`, 'cheer');
  if (f.kind === 'catch') return catchOpen(f) ? flickLine(`🕵️ ${L('<b>Catch Flick!</b> I wrote an argument with one sneaky mistake. Spot it first!')}`, 'think', 'catch').replace('<div class="line', `<div data-fid="${esc(f.id)}" data-sig="${esc(lineSig(f))}" class="line`)
    : `<div data-fid="${esc(f.id)}" data-sig="${esc(lineSig(f))}" class="line flick done-moment"><p><small>Flick</small>🕵️ ${L('Catch Flick is over.')}</p></div>`;
  if (f.kind === 'caught') return flickLine(f.childId ? (KIDS[f.childId]?.me ? L('🕵️ You caught it! The mistake: {flaw}', { flaw: flawName(f.flaw) }) : L('🕵️ {name} caught it! The mistake: {flaw}', { name: kid(f.childId), flaw: flawName(f.flaw) })) : L('🕵️ Nobody caught it this time. The mistake was: {flaw}', { flaw: flawName(f.flaw) }), f.childId ? 'cheer' : 'idle');
  if (f.kind === 'catchMiss') return flickLine(!f.sensible ? L('Tell me <b>why</b> in a few words, so I know you really spotted it.') : L('Not that one. Look again!'), 'think', 'nudge');
  if (f.kind === 'called') return flickLine(KIDS[f.childId]?.me ? L('✋ {name}, it’s your turn! Tell us what you think.', { name: esc(ME().firstName) }) : L('✋ I’m calling on {name}. Let’s listen!', { name: kid(f.childId) }), 'cheer');
  if (f.kind === 'move') return flickLine(KIDS[f.childId]?.me ? L('You moved up to <b>{step}</b>! 🎉', { step: STEPNAME(f.step) }) : L('{name} moved up to <b>{step}</b>!', { name: kid(f.childId), step: STEPNAME(f.step) }), 'cheer');
  if (f.kind === 'faceoff') return flickLine(f.won ? L('⚔️ {name} won the Face-off and moved up to <b>{step}</b>!', { name: kid(f.childId), step: STEPNAME(f.step) }) : L('⚔️ {name} won the Face-off and holds <b>{step}</b>!', { name: kid(f.against), step: STEPNAME(f.step) }), f.won ? 'cheer' : 'idle');
  if (f.kind === 'faceoffQueued') return flickLine(L('⚔️ {a} and {b} reached {n} ⚡ Sparks on different sides. Face-off in round 3!', { a: kid(f.childId), b: kid(f.against), n: fmt.number(FO()) }), 'cheer');
  if (f.kind === 'noFaceoff') return flickLine(L('No Face-off this time: nobody on opposite sides reached {n} ⚡ Sparks. On to the next round!', { n: fmt.number(FO()) }), 'idle');
  /* Character points: a child only ever sees their own. */
  if (f.kind === 'character') { if (!KIDS[f.childId]?.me) return ''; const c = CHAR().find(x => x[0] === f.point); return c ? flickLine(`${c[1]} ${L('<b>+1 {point}!</b> {why}', { point: esc(c[2]), why: esc(CHAR_LINE[f.point]()) })}${f.by === 'facilitator' && V.facilitator ? ` <small>${L('From {name}', { name: esc(V.facilitator.firstName) })}</small>` : ''}`, 'cheer') : ''; }
  if (f.kind === 'nod') { const nod = PACK()?.nod; const fac = esc(V.facilitator?.firstName || ''); return flickLine(KIDS[f.childId]?.me ? (nod ? L(nod.you, { fac }) : L('{fac} gave you a nod 👍', { fac })) : (nod ? L(nod.other, { fac, name: kid(f.childId) }) : L('{fac} gave {name} a nod 👍', { fac, name: kid(f.childId) })), 'idle'); }
  if (f.kind === 'reason') {
    const k = KIDS[f.childId] || { n: L('Someone'), c: '#ccc' };
    const tags = [f.points ? `<span class="pts">${L('+{n} ⚡', { n: fmt.number(f.points) })}</span>` : '', f.changed ? `<span class="pts">🔄 ${f.changed === 'middle' ? L('in between') : L('changed mind')}</span>` : '',
      f.moment === 'steelman' ? `<span class="pts">💪 ${L('Steelman')}</span>` : '', f.turn ? `<span class="pts">🎤 ${esc(TURN()[f.turn] || '')}</span>` : ''].join('');
    const body = f.hidden ? `<em class="hid">🙈 ${L('Flick hid this message, so only you can see this note.')}</em>` : esc(f.text);
    return `<div class="line ${k.me ? 'me' : ''} ${f.spotlit ? 'spot' : ''}" data-fid="${esc(f.id)}" data-sig="${esc(lineSig(f))}"><span class="who" style="--c:${esc(k.c)}" aria-hidden="true">${esc(initial(k.n))}</span><p><small>${esc(nm(f.childId))}${teamOf(f.childId) ? ` · ${esc(teamOf(f.childId).name)}` : ''}${f.spotlit ? ` · <b class="spot-l">⭐ ${L('Spotlight')}</b>` : ''}</small>${body}${tags ? `<span class="tags">${tags}</span>` : ''}${k.me ? ownNote(f) : ''}</p></div>`;
  }
  return '';
}
const intro = () => { const name = esc(ME().firstName); return flickLine(PRACTICE ? L('Hi {name}! This is a <b>practice round</b> with Flick’s practice buddies. The Ladder moves, but it <b>doesn’t count</b>.', { name })
  : CATCHUP() ? L('Hi {name}! This is your <b>catch-up</b> for the session you missed, with Flick’s practice buddies. Your step on the Ladder stays as it is, and your Sparks turn into XP.', { name })
  : TEAMS() ? L('Welcome to <b>squad vs squad</b>, {name}! Every ⚡ Spark you earn counts for your squad.', { name })
  : DEBATE() ? L('Welcome to a <b>formal debate</b>, {name}! Pick a side, then give your opening, rebuttal and closing. Flick scores every speech.', { name })
  : L('Welcome, {name}! Good thinking earns ⚡ Sparks. Win a Face-off and you move up <b>the Ladder</b>.', { name }), 'cheer'); };
let shown = new Set();
function drawTalk(rebuild) {
  if (rebuild || !talk.dataset.ready) { talk.innerHTML = intro(); shown = new Set(); talk.dataset.ready = '1'; }
  let added = false;
  for (const f of V.feed) {
    if (shown.has(f.id)) { const el = talk.querySelector(`[data-fid="${CSS.escape(f.id)}"]`); if (el && el.dataset.sig !== lineSig(f)) { const had = el.contains(document.activeElement); el.outerHTML = lineHtml(f); if (had) $('#dock')?.focus({ preventScroll: true }); } continue; }
    shown.add(f.id); const h = lineHtml(f); if (h) { talk.insertAdjacentHTML('beforeend', h); added = true; }
  }
  if (added) talk.scrollTo({ top: talk.scrollHeight, behavior: calm ? 'auto' : 'smooth' });
}
const sayLocal = (html, st) => { talk.insertAdjacentHTML('beforeend', flickLine(html, st)); talk.scrollTo({ top: talk.scrollHeight, behavior: calm ? 'auto' : 'smooth' }); };
function bubble(id, txt) {
  stage.querySelectorAll('.cbubble').forEach(b => b.remove());
  stage.querySelectorAll('.kid.talking').forEach(k => k.classList.remove('talking'));
  const src = kidEl(id); if (!src) return;
  src.classList.add('talking');
  if (CMP()) { clearTimeout(bubble.t); bubble.t = setTimeout(() => src.classList.remove('talking'), 2600); return; } // on phones the chat right below shows the words
  const W = stage.clientWidth, x = src.offsetLeft + 20, y = src.offsetTop, k = KIDS[id];
  const w = Math.min(230, W - 24);
  stage.insertAdjacentHTML('beforeend', `<div class="cbubble" style="max-width:${w}px;--c:${esc(k.c)}"><small>${esc(nm(id))}</small>${esc(txt)}<i class="tail"></i></div>`);
  const b = stage.querySelector('.cbubble'), bw = b.offsetWidth, bh = b.offsetHeight;
  const left = Math.max(10, Math.min(W - bw - 10, x - bw / 2));
  b.style.left = `${left}px`; b.style.top = `${Math.max(0, y - bh - 14)}px`;
  b.querySelector('.tail').style.left = `${Math.max(14, Math.min(bw - 14, x - left))}px`;
  clearTimeout(bubble.t);
  bubble.t = setTimeout(() => { b.classList.add('out'); src.classList.remove('talking'); setTimeout(() => b.remove(), 300); }, Math.min(5200, 1800 + txt.length * 40));
}

/* ---------- header ---------- */
const DEBATE_STEPS = ['Pick a side', 'Opening', 'Rebuttal', 'Closing'];
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${fmt.number(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`; };
function drawHeader() {
  const deb = DEBATE(), total = deb ? DEBATE_STEPS.length : ROUND_IDS.length;
  const now = V.status === 'live' ? (deb ? V.round : NOW_SI()) + 1 : 0;
  /* A bonus moment inside a round (Spot the fake in Take a stand, Steelman in Rethink) shows as a small tag on that
     round's tab; the tab keeps the round's own name. */
  const moment = V.status !== 'live' ? '' : V.fake?.open ? L('Spot the fake') : V.steel?.open ? L('Steelman') : deb && V.catch?.open ? L('Catch Flick') : '';
  const stepName = i => (deb ? L(DEBATE_STEPS[i]) : roundName(i));
  const label = V.status === 'waiting' ? L('Waiting room') : V.status === 'ended' ? L('Session over') : '';
  $('#round').textContent = now ? L('Round {n} of {total} · {step}', { n: now, total, step: moment ? L('{round} · {moment}', { round: stepName(now - 1), moment }) : stepName(now - 1) }) : label;
  $('#who-sub').innerHTML = `${esc(subtitle())}${V.roundEndsAt && V.status === 'live' ? ` · <span data-ends="${V.roundEndsAt}" data-fmt="left"></span>` : ''}`;
  $('#steps').innerHTML = (now ? '' : `<li class="pre"><span>${esc(label)}</span></li>`) +
    Array.from({ length: total }, (_, i) => `<li class="${i + 1 < now || V.status === 'ended' ? 'done' : i + 1 === now ? 'now' : ''}" ${i + 1 === now ? 'aria-current="step"' : ''}><b>${i + 1 < now || V.status === 'ended' ? '✓' : fmt.number(i + 1)}</b><span>${esc(stepName(i))}</span>${moment && i + 1 === now ? `<em class="moment">${V.fake?.open ? '🔎 ' : V.steel?.open ? '💪 ' : '🕵️ '}${esc(moment)}</em>` : ''}</li>`).join('');
  $('#q').textContent = V.question;
  drawTeams(); drawWatching();
  tickClocks();
}
/* Parents watching (watch only, every family opted in): the children always know when grown-ups are watching. */
function drawWatching() {
  const el = $('#watching'); if (!el) return;
  const n = V.watching || 0; el.hidden = !n;
  if (n) el.textContent = n === 1 ? L('👀 1 grown-up is watching') : L('👀 {n} grown-ups are watching', { n: fmt.number(n) });
}
/* Squad vs squad and finales: each squad's score, always in view. */
function drawTeams() {
  const box = $('#teams'); if (!box) return;
  const ts = TEAMS(); box.hidden = !ts; if (!ts) return;
  const mine = V.players[V.me]?.team;
  box.innerHTML = ts.map(t => `<span class="team ${t.id === mine ? 'mine' : ''}" style="--c:${esc(t.colour || '#ccc')}"><i aria-hidden="true"></i><b>${esc(t.name)}</b><em>${L('{n} ⚡', { n: fmt.number(t.score || 0) })}</em>${t.id === mine ? `<small>${L('your squad')}</small>` : ''}</span>`).join('');
}
const subtitle = () => PRACTICE ? L('Practice round · the Ladder doesn’t count')
  : CATCHUP() ? L('Catch-up · your Sparks turn into XP')
  : TEAMS() ? (V.kind === 'finale' ? L('Season finale · {squads}', { squads: V.squadName }) : L('Squad vs squad · {squads}', { squads: V.squadName }))
  : FACIL() && V.facilitator ? L('{name} squad · with {fac}', { name: V.squadName, fac: V.facilitator.firstName }) : L('{name} squad', { name: V.squadName });
function tickClocks() {
  const now = Date.now();
  document.querySelectorAll('[data-ends]').forEach(el => {
    const left = +el.dataset.ends - now;
    if (el.dataset.fmt === 'left') el.textContent = L('{time} left', { time: clock(left) });
    else if (el.dataset.fmt === 'bar') el.style.setProperty('--p', `${Math.max(0, Math.min(100, left / (+el.dataset.span || 1) * 100))}%`);
    else el.textContent = clock(left);
  });
  if (V?.status === 'waiting') drawLobbyClock();
}
setInterval(() => { if (V) tickClocks(); }, 1000);

/* ---------- the dock: one thing to do at a time ---------- */
const dock = $('#dock');
/* Voice input (Phase 7): speech to text for younger children in text rooms. The browser's speech service turns words into
   text in the box; the child checks it before sending. No audio is recorded or stored by Flicky. Off unless
   config.features.voiceInput, and the server decides who may use it (view.players[me].voice, config.voiceInput.maxAge). */
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC_TYPE = () => !!(F.config.features?.voiceInput && SR() && ME()?.voice);
/* Sentence starters (config.live.starters, and a few moment-specific ones) sit above the box; tapping one puts it in. */
const typeUI = ({ kind, k, h, ph, starters = [], note }) => `${k ? `<span class="k">${k}</span>` : ''}${h ? `<h2>${h}</h2>` : ''}
  <div class="typebox" data-kind="${kind}">${starters.length ? `<div class="starters" role="group" aria-label="${esc(L('Sentence starters'))}">${starters.map(([label, text]) => `<button type="button" class="chip" data-starter="${esc(text)}">${esc(label)}</button>`).join('')}</div>` : ''}<textarea id="ans" rows="2" maxlength="${F.config.limits.reasonMax}" placeholder="${esc(ph)}" aria-label="${esc(L('Type your answer'))}"></textarea>
  <div class="tb-row"><div class="tb-tools">${MIC_TYPE() ? `<button type="button" class="chip mic" data-listen aria-pressed="false" aria-label="${esc(L('Say your answer out loud'))}">🎤 ${L('Say it')}</button>` : ''}</div>
  <button type="button" class="send" data-send disabled>${L('Send')} <span class="flip-rtl" aria-hidden="true">➤</span></button></div>${MIC_TYPE() ? `<p class="hint vcheck" hidden>✏️ ${L('Check your words before you send. You can fix anything Flick heard wrong.')}</p>` : ''}</div>${note ? `<p class="hint">${note}</p>` : ''}`;
const opt = (attrs, label, z) => `<button type="button" class="opt" ${attrs}>${label}${z === undefined ? '' : z ? `<span class="zap">+${fmt.number(z)} ⚡</span>` : `<span class="zap no">${fmt.number(0)} ⚡</span>`}</button>`;
const waitP = txt => `<p class="wait">${dotsHtml.replace('class="dots"', 'class="dots" aria-hidden="true"')}${esc(txt)}</p>`;
const triesLeft = () => SC.reasonTries - (ME().tries?.[V.round] || 0);
const bestLine = () => { const mine = V.feed.filter(f => f.kind === 'reason' && f.childId === V.me); return mine.length ? mine.reduce((a, b) => ((b.points || 0) > (a.points || 0) ? b : a)).text : null; };
const STARTERS = () => (F.config.live?.starters || []).map(x => [L(x.text), L(x.text)]);

function dockState() {
  const m = ME(), r = V.round, S = SC;
  if (V.status === 'waiting') return { key: 'waiting', html: waitP(L('The session starts soon…')) };
  if (V.status === 'ended') return { key: 'ended', html: waitP(L('Revealing the Ladder…')) };
  if (m.paused) return { key: 'paused', html: `<span class="k">⏸️ ${L('Paused')}</span><p class="calm-msg">${L('Your facilitator paused your turn for a moment. Take a breath. You’ll be back in the game soon.')}</p>` };
  if (V.faceoff) return { key: 'faceoff', html: waitP(L('A Face-off is on!')) };
  /* Flick called on this child (raise hand): one line, in any round, while the spotlight lasts */
  const call = V.hands?.called;
  if (call?.childId === V.me) return { key: `called:${call.endsAt}`, html: `<div class="ctimer"><i data-ends="${call.endsAt}" data-fmt="bar" data-span="${Math.max(1000, call.endsAt - Date.now())}"></i><span data-ends="${call.endsAt}"></span></div>`
    + typeUI({ kind: 'say', k: `⭐ ${L('Your turn! Flick called on you')}`, h: L('Tell your squad what you think'), ph: L('Type your reason…'), starters: STARTERS(), note: L('You’re in the spotlight for {n} seconds.', { n: fmt.number(F.config.live?.handSpotlightSeconds ?? 30) }) }) };
  /* Spot the fake (round 1 bonus): real or fake, then the clue */
  const k = V.fake;
  if (k?.open) {
    const timer = `<div class="ctimer"><i data-ends="${k.endsAt}" data-fmt="bar" data-span="${Math.max(1000, k.endsAt - Date.now())}"></i><span data-ends="${k.endsAt}"></span></div>`;
    const head = `<span class="k">🔎 ${L('Spot the fake · +{n} ⚡ Sparks for the right answer with a clue', { n: fmt.number(F.config.spotFake?.points ?? 0) })}</span>${fakeCard(k.kind, k.textKey, k.image)}${timer}`;
    if (k.answered) return { key: `fake:${k.id}:done`, html: head + waitP(k.answer === 'real' ? L('You said real. The answer comes when everyone’s in…') : L('You said fake. The answer comes when everyone’s in…')) };
    if (!local.fakePick) return { key: `fake:${k.id}:pick`, html: `${head}<h2>${L('Real or fake?')}</h2><div class="opts row">${opt('data-act="fake" data-v="real"', `✅ ${L('Real')}`)}${opt('data-act="fake" data-v="fake"', `🚫 ${L('Fake')}`)}</div>` };
    return { key: `fake:${k.id}:${local.fakePick}`, html: head + typeUI({ kind: 'fake', h: `${local.fakePick === 'real' ? `✅ ${L('Real')}` : `🚫 ${L('Fake')}`} <button type="button" class="chip" data-act="fake" data-v="">${L('Change')}</button>`, ph: L('What’s your clue?'), starters: [[L('because…'), L('because…')]], note: L('Look for who says it, numbers that seem too neat, or things that sound too strange.') }) };
  }
  /* Steelman (round 4 bonus): the best case for the other side */
  const s9 = V.steel;
  if (s9?.open && !s9.sent && !local.steelSkip[s9.id]) {
    const other = s9.forSide ? sideName(s9.forSide) : null;
    return { key: `steel:${s9.id}`, html: `<div class="ctimer"><i data-ends="${s9.endsAt}" data-fmt="bar" data-span="${Math.max(1000, s9.endsAt - Date.now())}"></i><span data-ends="${s9.endsAt}"></span></div>`
      + typeUI({ kind: 'steelman', k: `💪 ${L('Steelman · +{n} ⚡ Sparks and a Fairness point', { n: fmt.number(SC.steelman ?? 1) })}`, h: other ? L('Make the best case for “{side}”', { side: esc(other) }) : L('Make the best case for the side you don’t agree with'), ph: L('People who think that say… because…'), starters: [[L('They’re right that…'), L('They’re right that…')], [L('because…'), L('because…')]] })
      + `<button type="button" class="opt ghost skip" data-act="steel-skip">${L('Skip')}</button>` };
  }
  if (DEBATE()) return debateDock(m, r);
  /* Catch Flick (inside round 3): read Flick's argument, pick the mistake, say why */
  const c = V.catch;
  if (c?.open) {
    const timer = `<div class="ctimer"><i data-ends="${c.endsAt}" data-fmt="bar" data-span="${Math.max(1000, c.endsAt - Date.now())}"></i><span data-ends="${c.endsAt}"></span></div>`;
    const head = `<span class="k">🕵️ ${L('Catch Flick · +{n} ⚡ Sparks for the first right answer', { n: fmt.number(F.config.flick.catchFlick.points) })}</span><q class="catchq">${esc(L(c.textKey))}</q>${timer}`;
    if (c.triesLeft <= 0) return { key: `catch:${c.id}:done`, html: head + waitP(L('You’ve had your tries. Let’s see who spots it!')) };
    if (!local.catchFlaw) return { key: `catch:${c.id}:${c.triesLeft}:pick`, html: `${head}<h2>${L('What’s the sneaky mistake?')}</h2><div class="opts flaws">${(c.options || F.config.flick.catchFlick.flaws.map(x => x.id)).map(FLAW).filter(Boolean).map(x => `<button type="button" class="opt" data-act="flaw" data-v="${esc(x.id)}">${x.em} ${esc(L(x.label))}</button>`).join('')}</div>` };
    return { key: `catch:${c.id}:${c.triesLeft}:${local.catchFlaw}`, html: head + typeUI({ kind: 'catch', h: `${flawName(local.catchFlaw)} <button type="button" class="chip" data-act="flaw" data-v="">${L('Change')}</button>`, ph: L('Why is that the mistake?'), note: c.triesLeft === 1 ? L('1 try left.') : L('{n} tries left.', { n: fmt.number(c.triesLeft) }) }) };
  }
  const si = NOW_SI();
  if (si === 0) {
    const sides = SIDES();
    return { key: `side:${m.side}`, html: `<span class="k">${L('Round 1 · Take a stand')}</span><h2>${esc(V.question)}</h2><div class="opts row">${Object.entries(sides).map(([v, t]) => `<button type="button" class="opt ${m.side === v ? 'picked' : ''}" data-act="side" data-v="${v}" aria-pressed="${m.side === v}">${SIDE_EM[v]} ${esc(t)}</button>`).join('')}</div><p class="hint">${m.side ? L('You picked {side}. You can still change it until round 2.', { side: esc(sides[m.side]) }) : L('Taking a stand doesn’t earn Sparks. Your reason does.')}</p>` };
  }
  if (si === 1) {
    const left = triesLeft();
    if (left <= 0) return { key: 'r1-done', html: waitP(L('Great thinking! Now listen to your squad…')) };
    const side = m.side ? SIDES()[m.side] : null, q = (V.faceoffQueue || []).find(x => x.challenger === V.me || x.defender === V.me), ready = reasonSparks(m) >= FO();
    const vs = q ? (q.challenger === V.me ? q.defender : q.challenger) : null;
    return { key: `say:1:${left}:${ready}:${vs}`, html: typeUI({ kind: 'say', k: L('Round 2 · Give your reason'), h: side ? L('{side}, because…', { side: esc(side) }) : L('Why do you think that?'), ph: L('Type your reason…'), starters: STARTERS(), note: vs ? L('⚔️ Face-off coming up: you and {name}, in round 3!', { name: esc(nm(vs)) }) : ready ? L('You have {n} ⚡ Sparks this round! If someone on the other side gets there too, you go to a Face-off.', { n: fmt.number(FO()) }) : left === 1 ? L('1 try left this round.') : L('{n} tries left this round.', { n: fmt.number(left) }) }) };
  }
  if (si === 2 || si === 3) {
    const need = FULL - SPK(m), top = stepOf(V.me) === 1;
    const hint = top ? L('You’re on the top step! Keep it with your best reasons.') : need === 1 ? L('1 more ⚡ Spark and you move up a step.') : L('{n} more ⚡ Sparks and you move up a step.', { n: fmt.number(need) });
    if (si === 3) return { key: `r3:${top}`, html: `<span class="k">${L('Round 4 · Catch Flick')}</span>${waitP(L('Get ready to spot Flick’s sneaky mistake…'))}` };
    return { key: `r2:${SPK(m)}:${top}`, html: `<span class="k">${L('Round 3 · Face-off')}</span>${waitP(L('When a Face-off starts, vote for the stronger reason.'))}<p class="hint">${hint}</p>` };
  }
  /* round 5: rethink, then say why */
  const sides = SIDES(), before = m.side;
  if (!local.againPicked || !m.side) {
    /* No Sparks on these buttons: switching sides earns nothing by itself, only a good reason for it does. */
    return { key: `again:${m.side}`, html: `<span class="k">${L('Round 5 · Rethink')}</span><h2>${L('What do you think now?')}</h2><div class="opts">${Object.entries(sides).map(([v, t]) => opt(`data-act="again" data-v="${v}"`, `${SIDE_EM[v]} ${v === before ? L('I still think {side}', { side: esc(t) }) : L('Now I think {side}', { side: esc(t) })}`)).join('')}</div>${before ? `<p class="hint">${L('Changing your mind for a good reason earns {n} ⚡ Sparks and a Humility point.', { n: fmt.number(S.changedMind) })}</p>` : ''}` };
  }
  const left = triesLeft();
  if (left <= 0) return { key: 'r3-done', html: waitP(L('Great thinking! Now listen to your squad…')) };
  const changed = !!local.changedTo;
  return { key: `say:3:${left}:${m.side}`, html: typeUI({ kind: 'say', k: L('Round 5 · Rethink'), h: local.changedTo ? L('What changed your mind?') : L('Why do you still think that?'), ph: local.changedTo ? L('Whose reason convinced you, and why?') : L('Type your reason…'), starters: STARTERS(), note: changed ? L('A good reason for changing earns +{n} ⚡ Sparks.', { n: m.side === 'depends' ? S.middleGround : S.changedMind }) : (left === 1 ? L('1 try left this round.') : L('{n} tries left this round.', { n: fmt.number(left) })) }) };
}
/* Formal debate (14–16): pick a side, then timed turns. Only the side whose turn it is speaks. */
function debateDock(m, r) {
  const sides = { yes: SIDES().yes, no: SIDES().no };
  if (r === 0) return { key: `dside:${m.side}`, html: `<span class="k">${L('Debate · Pick your side')}</span><h2>${esc(V.question)}</h2><div class="opts row">${Object.entries(sides).map(([v, t]) => `<button type="button" class="opt ${m.side === v ? 'picked' : ''}" data-act="side" data-v="${v}" aria-pressed="${m.side === v}">${SIDE_EM[v]} ${esc(t)}</button>`).join('')}</div><p class="hint">${m.side ? L('You’ll argue for “{side}”. You can still change it until the openings.', { side: esc(sides[m.side]) }) : L('Pick a side to argue for. Openings start next.')}</p>` };
  const t = V.debate?.turn;
  const timer = t ? `<div class="ctimer"><i data-ends="${t.endsAt}" data-fmt="bar" data-span="${Math.max(1000, t.endsAt - Date.now())}"></i><span data-ends="${t.endsAt}"></span></div>` : '';
  if (!t) return { key: `dwait:${r}`, html: waitP(L('Next speech coming up…')) };
  const title = `🎤 ${L('{turn} · “{side}” side', { turn: esc(TURN()[t.id] || ''), side: esc(sideName(t.side)) })}`;
  if (!m.side) return { key: `dnoside:${t.id}:${t.side}`, html: `<span class="k">${title}</span>${timer}${waitP(L('You didn’t pick a side, so listen and vote in your head!'))}` };
  if (t.side !== m.side) return { key: `dlisten:${t.id}:${t.side}`, html: `<span class="k">${title}</span>${timer}${waitP(L('Listen to the other side. Your turn comes next.'))}` };
  if (t.spoke) return { key: `ddone:${t.id}:${t.side}`, html: `<span class="k">${title}</span>${timer}${waitP(L('Speech sent! Waiting for your teammates…'))}` };
  const ph = { opening: L('Our side says… because…'), rebuttal: L('They said…, but…'), closing: L('In the end, our best reasons are…') }[t.id];
  const tip = { opening: L('Give your best reason and an example.'), rebuttal: L('Answer something the other side said. That earns more ⚡ Sparks.'), closing: L('Sum up your side’s best reasons. That earns more ⚡ Sparks.') }[t.id];
  return { key: `dsay:${t.id}:${t.side}`, html: `<span class="k">${title}</span>${timer}` + typeUI({ kind: 'say', h: L('Your speech'), ph, starters: STARTERS(), note: tip }) };
}
let dockKey = '';
function drawDock() {
  const st = dockState();
  if (st.key !== dockKey || !dock.querySelector('#dock-main')) {
    dockKey = st.key;
    stopListen();
    const keepFocus = dock.contains(document.activeElement);
    dock.innerHTML = `<div id="dock-main">${st.html}</div><div id="dock-tools"></div>`;
    F.i18n.mount(dock);
    if (keepFocus || st.html.includes('id="ans"')) dock.querySelector('#ans, button:not([disabled])')?.focus({ preventScroll: true });
  }
  drawTools();
  lockSends();
}
/* Mic, raise hand and camera: Facilitated squads only. Voice and video are LiveKit (the devs' job); this shows state. */
function drawTools() {
  const box = $('#dock-tools'); if (!box) return;
  /* Raise hand in rooms Flick runs: a queue, quiet kids first. A child sees only their own place in it. */
  const h = V.hands;
  if (h && V.status === 'live' && !VOICE()) {
    const me = h.called?.childId === V.me;
    box.innerHTML = me ? '' : `<div class="calltools handtools"><button type="button" class="ct ${h.up ? 'on' : ''}" data-act="hand" aria-pressed="${!!h.up}">✋ <span>${h.up ? L('Lower hand') : L('Raise hand')}</span></button>
      <p class="hint" aria-live="polite">${h.up ? (h.pos === 1 ? L('You’re next in line.') : L('You’re number {n} in line.', { n: fmt.number(h.pos || 0) })) : h.called ? L('{name} has the spotlight.', { name: esc(nm(h.called.childId)) }) : L('Raise your hand and Flick will call on you.')}</p></div>`;
    return;
  }
  if (!VOICE() || V.status !== 'live') { box.innerHTML = ''; return; }
  const m = ME(), micOn = !!m.mic && !m.muted;
  box.innerHTML = `<div class="calltools" role="group" aria-label="${esc(L('Talking'))}">
    <button type="button" class="ct ${micOn ? 'on' : ''}" data-act="mic" aria-pressed="${micOn}" ${m.muted ? 'disabled' : ''}>${micOn ? '🎤' : '🔇'} <span>${m.muted ? L('Muted') : micOn ? L('Mic on') : L('Mic off')}</span></button>
    <button type="button" class="ct ${m.hand ? 'on' : ''}" data-act="hand" aria-pressed="${!!m.hand}">✋ <span>${m.hand ? L('Hand up') : L('Raise hand')}</span></button>
    ${MEDIA?.available ? `<button type="button" class="ct ${MEDIA.cam ? 'on' : ''}" data-act="cam" aria-pressed="${!!MEDIA.cam}">📷 <span>${MEDIA.cam ? L('Camera on') : L('Camera off')}</span></button>` : ''}
  </div>${m.muted ? `<p class="hint">${L('Your facilitator turned your mic off for now. You can still type and raise your hand.')}</p>` : ''}`;
}
/* While reconnecting nothing can be sent. */
function lockSends() {
  const off = !online();
  document.querySelectorAll('#dock button, #faceoff button, [data-send]').forEach(b => { if (off) { if (!b.disabled) { b.disabled = true; b.dataset.offline = '1'; } } else if (b.dataset.offline) { b.disabled = false; delete b.dataset.offline; } });
  document.querySelectorAll('[data-send]').forEach(b => { if (!off) { const ta = b.closest('.typebox')?.querySelector('textarea'); b.disabled = words(ta?.value) < 2; } });
}

/* ---------- voice tiles (Facilitated) ---------- */
function drawCall() {
  const box = $('#call');
  if (!VOICE() || V.status === 'ended') { box.hidden = true; return; }
  box.hidden = false;
  const tile = (key, name, c, { mic, muted, ring, me, fac, cam, away } = {}) => `<div class="tile ${ring ? 'ring' : ''} ${me ? 'me' : ''} ${away ? 'away' : ''}" style="--c:${esc(c)}"><span class="tav">${fac ? '🧑‍🏫' : esc(initial(KIDS[key]?.n || name))}${cam ? '<i class="cam" aria-hidden="true">📷</i>' : ''}</span><b>${esc(name)}</b><small aria-label="${esc(muted ? L('muted') : mic ? L('mic on') : L('mic off'))}">${muted ? '🚫' : mic ? '🎤' : '🔇'}</small></div>`;
  const kids = IDS.filter(id => V.players[id].online || id === V.me).sort((a, b) => (b === V.me) - (a === V.me));
  box.innerHTML = `<div class="tiles" role="list" aria-label="${esc(L('Who’s in the call'))}">${V.facilitator ? tile('fac', V.facilitator.firstName, '#ffe08a', { fac: true, mic: V.facilitator.online, cam: V.facilitator.online, away: !V.facilitator.online }) : ''}${kids.map(id => { const p = V.players[id]; return tile(id, nm(id), KIDS[id].c, { mic: p.mic, muted: p.muted, ring: p.mic && !p.muted || floorNow === id, me: id === V.me, cam: id === V.me && MEDIA?.cam }); }).join('')}</div>`;
  box.querySelectorAll('.tile').forEach(t => t.setAttribute('role', 'listitem'));
}
let floorNow = null;

/* ---------- Face-off ---------- */
const faceoffBox = $('#faceoff');
let faceoffKey = '', holdUntil = 0, CUR_FACEOFF = null, awaitResult = null;
function drawFaceoff() {
  if (Date.now() < holdUntil || awaitResult) return;
  const d = V?.status === 'live' ? V.faceoff : null;
  /* The faceoff on screen just closed: its result event follows the new state, so wait a moment for it. */
  if (CUR_FACEOFF && (!d || d.id !== CUR_FACEOFF.id) && !faceoffBox.hidden) { awaitResult = setTimeout(() => { awaitResult = null; CUR_FACEOFF = null; drawFaceoff(); if (V?.status === 'ended') reveal(); }, 700); return; }
  if (!d) { if (!faceoffBox.hidden) closeFaceoff(); faceoffKey = ''; CUR_FACEOFF = null; return; }
  CUR_FACEOFF = d;
  const mine = d.challenger === V.me ? 'challenger' : d.defender === V.me ? 'defender' : null;
  const sent = !!(mine && (d.sent?.[mine] || local.sentLine[d.id]));
  const key = `${d.id}:${d.phase}:${mine}:${d.voted}:${sent}:${!!d.sent?.challenger}${!!d.sent?.defender}`;
  const fresh = !faceoffKey.startsWith(`${d.id}:`);
  if (key !== faceoffKey) {
    faceoffKey = key;
    const A = d.challenger, B = d.defender, showLines = d.phase === 'vote';
    const said = w => { const l = d.lines[w]; return showLines ? (l?.text ? `“${esc(l.text)}”` : `<em>${L('No reason yet')}</em>`) : dotsHtml; };
    const fighter = (id, w, side) => `<div class="fighter ${side}" style="--c:${esc(KIDS[id]?.c || '#ccc')}" id="f-${w}"><span class="av">${esc(initial(KIDS[id]?.n))}</span><b>${esc(nm(id))} · ${STEPSHORT(stepOf(id))}</b><p class="said">${said(w)}</p><div class="votes" aria-live="polite"></div></div>`;
    const title = mine === 'challenger' ? L('Face-off: you and {name}', { name: esc(nm(B)) }) : mine === 'defender' ? L('Face-off: you and {name}', { name: esc(nm(A)) }) : L('Face-off: {who} and {name}', { who: esc(nm(A)), name: esc(nm(B)) });
    let body = '';
    if (d.phase === 'lines' && mine && !sent) {
      const earlier = bestLine();
      body = `<div class="faceoff-type">${typeUI({ kind: 'faceoffLine', k: L('Your best reason'), ph: L('Your reason, with a “for example”…'), starters: earlier ? [[L('Use what I said earlier'), earlier], ...STARTERS()] : STARTERS() })}</div>`;
    } else if (d.phase === 'lines' && mine) body = `<p class="sub">✓ ${L('Sent! Waiting for {name}’s best reason…', { name: esc(nm(mine === 'challenger' ? B : A)) })}</p>`;
    else if (d.phase === 'lines') body = `<p class="sub">${L('{a} and {b} are writing their best reasons…', { a: esc(nm(A)), b: esc(nm(B)) })}</p><p class="sub">${['challenger', 'defender'].map(w => (d.sent?.[w] ? `✓ ${L('{name} is ready', { name: esc(nm(w === 'challenger' ? A : B)) })}` : '')).filter(Boolean).join(' · ')}</p>`;
    else if (mine) body = `<p class="sub">${L('The squad is voting…')} <span class="vcount"></span></p>`;
    else if (!d.voted) body = `<h3 class="vote-q">${L('Which reason is stronger?')}</h3><div class="bigvote">${[['challenger', A], ['defender', B]].map(([w, id]) => `<button type="button" class="bv" data-act="vote" data-pick="${w}" style="--c:${esc(KIDS[id]?.c || '#ccc')}"><span class="av">${esc(initial(KIDS[id]?.n))}</span><b>${L('{name}’s reason', { name: esc(nm(id)) })}</b></button>`).join('')}</div><p class="sub">${SC.vote ? L('Vote for the reason, not the friend. +{n} ⚡ Spark for a fair vote.', { n: fmt.number(SC.vote) }) : L('Vote for the reason, not the friend.')}</p>`;
    else body = `<p class="sub">✓ ${L('Your vote is in!')} <span class="vcount"></span></p>`;
 faceoffBox.innerHTML = `<div class="faceoff-box ${fresh ? 'enter' : ''}"><button type="button" class="flag-btn in-faceoff" data-act="report" aria-label="${esc(L('Tell a grown-up'))}"><span aria-hidden="true">🚩</span><em class="fl-short" aria-hidden="true">${L('Help')}</em></button><span class="k" style="color:var(--y);font-weight:900;letter-spacing:.08em">⚔️ ${L('Face-off')}</span><h2>${title}</h2>
      <div class="vs">${fighter(A, 'challenger', '')}<span class="vs-mid">${L('VS')}</span>${fighter(B, 'defender', 'r')}</div>
      <div class="dtimer"><i data-ends="${d.endsAt}" data-fmt="bar" data-span="${Math.max(1000, d.endsAt - Date.now())}"></i><span data-ends="${d.endsAt}"></span></div>
      <div id="faceoff-body">${body}</div></div>`;
    if (faceoffBox.hidden) { faceoffBox.hidden = false; document.body.style.overflow = 'hidden'; MODAL.open(faceoffBox, { focus: false }); }
    F.i18n.mount(faceoffBox);
    if (!SHEET_OPEN()) (faceoffBox.querySelector('#ans, .bv') || (faceoffBox.contains(document.activeElement) ? null : faceoffBox))?.focus({ preventScroll: true });
  }
  faceoffBox.querySelectorAll('.vcount').forEach(el => { el.textContent = d.count === 1 ? L('1 vote in') : L('{n} votes in', { n: fmt.number(d.count || 0) }); });
  tickClocks(); lockSends();
}
const SHEET_OPEN = () => document.body.classList.contains('sheet-open');
function closeFaceoff() {
  faceoffBox.hidden = true; document.body.style.overflow = '';
  MODAL.close(faceoffBox);
  if (!SHEET_OPEN() && (!document.activeElement || document.activeElement === document.body)) dock.focus({ preventScroll: true });
}
function faceoffResult(e) {
  const d = CUR_FACEOFF; if (!d || faceoffBox.hidden || d.id !== e.faceoffId) return;
  clearTimeout(awaitResult); awaitResult = null;
  const won = e.winner === d.challenger;
  faceoffBox.querySelector(`#f-${won ? 'challenger' : 'defender'}`)?.classList.add('win');
  ['challenger', 'defender'].forEach(w => { const box = faceoffBox.querySelector(`#f-${w} .votes`); if (box && e.by === 'squad') box.innerHTML = '<i></i>'.repeat(e.votes[w] || 0); });
  const A = d.challenger, B = d.defender;
  const up = STEPSHORT(d.step ?? stepOf(A));
  const head = won ? (A === V.me ? L('You win! ⤴ {step}', { step: up }) : L('{name} wins! ⤴ {step}', { name: esc(nm(A)), step: up })) : e.tie ? L('It’s a tie! {name} holds their step.', { name: esc(nm(B)) }) : B === V.me ? L('You win! You hold your step.') : L('{name} wins and holds their step!', { name: esc(nm(B)) });
  faceoffBox.querySelector('#faceoff-body').innerHTML = `<h2 class="dres">${head}</h2><p class="sub">${e.by === 'flick' ? L('Nobody could vote, so Flick compared the two reasons.') : L('Votes: {a} for {na}, {b} for {nb}', { a: fmt.number(e.votes.challenger), na: esc(nm(A)), b: fmt.number(e.votes.defender), nb: esc(nm(B)) })}</p>${!won && A === V.me ? `<p class="sub">${L('You keep half your Sparks. A reason <b>with an example</b> wins Face-offs!')}</p>` : ''}`;
  sWin(); if (won && (A === V.me || d.step === 1)) confetti();
  holdUntil = Date.now() + (calm ? 1200 : 2800);
  setTimeout(() => { holdUntil = 0; faceoffKey = ''; CUR_FACEOFF = null; drawFaceoff(); if (V?.status === 'ended') reveal(); }, calm ? 1250 : 2850);
}

/* ---------- waiting room ---------- */
const lobby = $('#lobby');
let lobbyBuilt = false;
function drawLobby() {
  if (V.status !== 'waiting') { if (!lobby.hidden) { lobby.hidden = true; stopMic(); } return; }
  if (!lobbyBuilt) {
    lobbyBuilt = true; lobby.hidden = false;
    lobby.innerHTML = `<div class="lb">
      <div class="lb-head"><div class="fl t1" aria-hidden="true">${window.FLICK.idle}</div><div><span class="k">${L('Waiting room')}</span><h2>${esc(subtitle())}</h2></div></div>
      <div class="lb-count"><b id="lb-clock"></b><span id="lb-when"></span></div>
      <section class="card"><span class="k">${L('Today’s question')}</span><p class="lb-q">${esc(V.question)}</p></section>
      <section class="card"><div class="lb-row"><span class="k">${L('Who’s here')}</span><span class="pill" id="lb-n"></span></div><div class="lb-who" id="lb-who"></div><p class="hint" id="lb-fac"></p></section>
      ${VOICE() ? `<section class="card" id="miccheck"><span class="k">🎤 ${L('Mic check')}</span><p>${L('Say hello! If the bars move, your mic works.')}</p><div class="lvl" aria-hidden="true">${'<i></i>'.repeat(12)}</div><p class="hint" id="mic-msg" aria-live="polite"></p><div class="lb-btns"><button type="button" class="opt go" data-act="miccheck">${L('Check my mic')}</button><button type="button" class="opt ghost" data-act="micskip">${L('Skip')}</button></div></section>` : ''}
      <section class="card"><span class="k">💛 ${PACK() && V.valuesPack !== 'fairPlay' ? L('Our squad promises · {pack}', { pack: esc(L(PACK().name)) }) : L('Our squad promises')}</span><ul class="rules">${(PACK()?.promises?.length ? PACK().promises.map(x => L(x)) : PROMISES).map((p, i) => `<li><span aria-hidden="true">${['🧠', '🤝', '🔄', '💛'][i % 4]}</span>${esc(p)}</li>`).join('')}</ul></section>
      <div class="lb-btns"><button type="button" class="opt" data-act="rules">${L('How the Ladder works')}</button><button type="button" class="opt ghost" data-act="report">🚩 ${L('Tell a grown-up')}</button><a class="opt ghost" href="../student/#home">${L('Back to home')}</a></div>
    </div>`;
    F.i18n.mount(lobby);
  }
  const here = IDS.filter(id => V.players[id].online);
  $('#lb-n').textContent = here.length === 1 ? L('1 here') : L('{n} here', { n: fmt.number(here.length) });
  $('#lb-who').innerHTML = IDS.slice().sort((a, b) => (b === V.me) - (a === V.me) || V.players[b].online - V.players[a].online).map(id => `<span class="lb-kid ${V.players[id].online ? 'on' : ''}" style="--c:${esc(KIDS[id].c)}"><span class="av">${esc(initial(KIDS[id].n))}<i class="dot" aria-hidden="true"></i></span><b>${esc(nm(id))}</b><small>${V.players[id].online ? L('here') : L('not yet')}</small></span>`).join('');
  $('#lb-fac').innerHTML = FACIL() && V.facilitator ? (V.facilitator.online ? L('{name}, your facilitator, is here. 👋', { name: esc(V.facilitator.firstName) }) : L('Your facilitator today is {name}.', { name: esc(V.facilitator.firstName) })) : L('Flick runs this session. It starts by itself on time.');
  drawLobbyClock();
}
function drawLobbyClock() {
  const c = $('#lb-clock'), w = $('#lb-when'); if (!c) return;
  const left = V.startsAt - Date.now();
  if (left > 0) { c.textContent = clock(left); w.textContent = L('until we start, at {time}', { time: fmt.time(V.startsAt) }); }
  else { c.textContent = '⏳'; w.textContent = FACIL() && V.facilitator ? L('Starting any moment. Waiting for {name}…', { name: V.facilitator.firstName }) : L('Starting any moment…'); }
}
/* "Say hello" mic check: only if the child allows the microphone. Nothing is recorded or sent. */
let micStream = null, micCtx = null, micRaf = 0;
let micTimer = 0;
async function micCheck(btn) {
  if (local.micBusy) return;
  const msg = $('#mic-msg');
  stopMic(); // never two streams: a second tap starts over
  local.micBusy = true; if (btn) btn.disabled = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (err) { local.micBusy = false; if (btn?.isConnected) btn.disabled = false; if (msg) msg.textContent = L('That’s OK. You can still type and raise your hand.'); return; }
  /* The page may have moved on while the browser asked (the session started, or the child left). */
  if (!local.micBusy || lobby.hidden || !msg?.isConnected) { stream.getTracks().forEach(t => t.stop()); local.micBusy = false; return; }
  micStream = stream;
  micCtx = new (window.AudioContext || window.webkitAudioContext)();
  const an = micCtx.createAnalyser(); an.fftSize = 256; micCtx.createMediaStreamSource(micStream).connect(an);
  const data = new Uint8Array(an.fftSize), bars = [...lobby.querySelectorAll('.lvl i')]; let heard = false;
  msg.textContent = L('Listening… say hello!');
  const loop = () => {
    an.getByteTimeDomainData(data);
    let sum = 0; for (const v of data) sum += ((v - 128) / 128) ** 2;
    const lvl = Math.min(1, Math.sqrt(sum / data.length) * 6);
    bars.forEach((b, i) => b.classList.toggle('on', i < Math.round(lvl * bars.length)));
    if (lvl > .35 && !heard) { heard = true; msg.textContent = L('We heard you! Your mic works. 🎉'); }
    micRaf = requestAnimationFrame(loop);
  };
  loop();
  micTimer = setTimeout(stopMic, 10000);
}
/* Turns the mic off and ends the check; the button comes back. Also on leaving the page. */
function stopMic() {
  cancelAnimationFrame(micRaf); clearTimeout(micTimer);
  micStream?.getTracks().forEach(t => t.stop()); micStream = null; micCtx?.close?.().catch(() => {}); micCtx = null;
  local.micBusy = false;
  lobby.querySelectorAll('.lvl i').forEach(b => b.classList.remove('on'));
  const b = lobby.querySelector('[data-act="miccheck"]'); if (b) b.disabled = false;
}
addEventListener('pagehide', () => stopMic());

/* ---------- connection ---------- */
const net = $('#net');
function onStatus(s) {
  document.body.classList.toggle('offline', s === 'reconnecting');
  net.hidden = s !== 'reconnecting';
  net.innerHTML = s === 'reconnecting' ? `${dotsHtml.replace('class="dots"', 'class="dots" aria-hidden="true"')} ${L('Reconnecting… Your Sparks are safe.')}` : '';
  if (s === 'online' && V) render(true);
  else if (V) lockSends();
}

/* ---------- state and events from the room ---------- */
function setCast() {
  const ids = Object.keys(V.players);
  const me = V.players[V.me];
  KIDS = {};
  ids.forEach(id => {
    const p = V.players[id];
    KIDS[id] = { n: p.isMe ? p.firstName : F.mateName(p), c: p.colour, me: !!p.isMe, w: p.world || null };
  });
  // no two children share a colour with you
  for (const [id, k] of Object.entries(KIDS)) if (!k.me && k.c === me.colour) k.c = F.config.colours.find(c => !Object.values(KIDS).some(o => o.c === c)) || k.c;
  RANK = rankAll();
  IDS = ids.sort((a, b) => (RANK[a] - RANK[b]) || a.localeCompare(b));
  NK = IDS.length;
}
function render(rebuild) {
  const idsNow = Object.keys(V.players).sort().join(',');
  if (rebuild || !stage.dataset.ids || stage.dataset.idsAll !== idsNow) { setCast(); stage.dataset.idsAll = idsNow; buildStage(); } else place();
  drawHeader(); drawTalk(rebuild); drawLobby(); drawCall(); drawFaceoff(); drawDock();
  if (V.status === 'ended' && !holdUntil && !awaitResult) reveal();
}
function onState(v) {
  const first = !V;
  V = v;
  if (first) applyLook(F.kids.roomLook.get(V.me, V.players[V.me]?.world));
  render(first);
  if (first) connectMedia();
  const m = ME();
  if (m.late && V.status === 'live' && V.round > 0 && !local.lateShown) {
    local.lateShown = true;
    sayLocal(L('You joined in round {n}, jump in! 🙌', { n: fmt.number(V.round + 1) }), 'cheer');
    toast(L('You joined in round {n}, jump in!', { n: fmt.number(V.round + 1) }));
  }
}
function onEvent(e) {
  if (!V) return;
  const mine = e.childId === V.me;
  switch (e.type) {
    case 'points': { const n = e.roundSparks ?? e.charge; if (kidEl(e.childId)) { plus(e.childId, e.points); sZap(n); } if (mine && n >= FULL) { sFull(); flash(e.childId, L('{n} ⚡! ⚔️', { n: fmt.number(FULL) })); } break; }
    case 'moved': hop(e.childId, `⤴ ${STEPSHORT(e.toStep ?? (e.to != null ? e.to + 1 : stepOf(e.childId)))}!`); if (mine) confetti(); break;
    case 'character': if (mine) { const c = CHAR().find(x => x[0] === e.point); if (c) { toast(L('{em} +1 {point}!', { em: c[1], point: c[2] })); flash(V.me, c[1]); sWin(); } } break;
    case 'said': { const f = V.feed.find(x => x.id === e.feedId); if (f && !mine) bubble(e.childId, f.text); break; }
    case 'faceoffResult': { const d = CUR_FACEOFF; faceoffResult(e); if (d && e.winner === d.challenger) { setTimeout(() => { hop(d.challenger, `⤴ ${STEPSHORT(stepOf(d.challenger))}`); slide(d.defender); }, calm ? 0 : 400); } else if (d && d.challenger === V.me) flash(V.me, L('Kept half the ⚡ Sparks')); break; }
    case 'voted': if (mine) sVote(); break;
    case 'round': tone([[440, 0, .08], [660, .1, .12]]); if (!DEBATE() && e.round === ROUND_IDS.indexOf('rethink')) { local.againPicked = false; local.changedTo = null; } break;
    case 'started': sWin(); toast(L('The session has started!')); break;
    case 'spotlight': if (e.feedId && mine) { toast(L('⭐ Your reason is in the spotlight!')); sWin(); } break;
    case 'nod': if (mine) { const nod = PACK()?.nod, fac = V.facilitator?.firstName || ''; toast(nod ? L(nod.you, { fac }) : L('{name} gave you a nod 👍', { name: fac })); flash(V.me, '👍'); } break;
    case 'called': if (mine) { toast(L('✋ Your turn! Flick called on you.')); sWin(); flash(V.me, '⭐'); } else flash(e.childId, '✋'); break;
    case 'callEnd': if (mine && e.why === 'time') toast(L('Time’s up. Thanks for sharing!')); break;
    case 'floor': floorNow = e.childId; drawCall(); setTimeout(() => { floorNow = null; if (V) drawCall(); }, 8000); if (mine) { toast(L('Your turn to talk! 🎤')); flash(V.me, '🎤'); } break;
    case 'mute': if (mine) { toast(e.on ? L('Your facilitator turned your mic off for now.') : L('You can use your mic again.')); if (e.on && MEDIA?.mic) MEDIA.setMic(false); } break;
    case 'pause': if (mine) toast(e.on ? L('Your facilitator paused your turn for a moment.') : L('You’re back in the game!')); break;
    case 'queued': if (mine || e.against === V.me) toast(L('⚔️ Face-off coming up: you and {name}, in round 3!', { name: nm(mine ? e.against : e.childId) })); break;
    case 'ready': if (mine) sFull(); break;
    case 'catch': tone([[660, 0, .08], [880, .1, .12]]); local.catchFlaw = null; toast(L('🕵️ Catch Flick! Spot Flick’s mistake.')); break;
    case 'catchTry': if (mine && e.correct) { sWin(); confetti(); } else if (mine) tone([[300, 0]]); break;
    case 'caught': local.catchFlaw = null; if (e.childId && !mine) toast(L('{name} caught Flick’s mistake!', { name: nm(e.childId) })); break;
    case 'fake': tone([[660, 0, .08], [880, .1, .12]]); local.fakePick = null; toast(L('🔎 Spot the fake! Is it real or made up?')); break;
    case 'fakeReveal': toast(e.real ? L('🔎 It was real!') : L('🔎 It was fake!')); break;
    case 'steelman': tone([[520, 0, .08], [780, .1, .12]]); toast(L('💪 Steelman! Make the best case for the other side.')); break;
    case 'card': if (mine) { const c = FALLACY(e.fallacy); if (c) toast(L('🃏 New Fallacy card: {name}', { name: L(c.kidName) })); sWin(); confetti(); } break;
    case 'faceoffCancelled': if (mine) toast(L('Your Face-off couldn’t happen, so you keep your Sparks.')); break;
    case 'noShow':
      toast(L('Your grown-up couldn’t come today, so Flick is running the session. Type your reasons.'));
      if (MEDIA) { try { MEDIA.setMic(false); MEDIA.leave(); } catch (err) { /* fine */ } MEDIA = null; }
      stopMic(); lobbyBuilt = false; if (V) render(true);
      break;
    case 'turn': tone([[440, 0, .08], [660, .1, .12]]); break;
    case 'ruled': if (mine) { toast(e.upheld ? L('You were right! Flick changed its call.') : L('Flick’s call stands this time. Thanks for asking!')); if (e.upheld) sWin(); } break;
    default: break;
  }
}

/* ---------- sending ---------- */
const errText = err => err?.code === 'locked' ? (ME()?.paused ? L('Your facilitator paused your turn for a moment.') : L('Your facilitator turned your mic off for now.')) : err?.code === 'unavailable' ? L('Reconnecting… try again in a moment.') : F.errorText(err);
async function act(cmd, btn) {
  if (!online()) { toast(L('Reconnecting… try again in a moment.')); return null; }
  if (btn) btn.disabled = true;
  try { return await room.send(cmd); }
  catch (err) { toast(errText(err)); return null; }
  finally { if (btn && btn.isConnected) btn.disabled = false; }
}
async function sendTyped(btn) {
  const box = btn.closest('.typebox'), ta = box.querySelector('textarea'), text = ta.value.trim();
  if (words(text) < 2) return;
  const kind = box.dataset.kind;
  btn.disabled = true;
  let ev = null;
  if (kind === 'say') ev = await act({ type: 'say', text }, btn);
  else if (kind === 'faceoffLine') { const id = V.faceoff?.id; ev = await act({ type: 'faceoffLine', text }, btn); if (ev && id) { local.sentLine[id] = true; drawFaceoff(); } }
  else if (kind === 'catch') { ev = await act({ type: 'catch', flaw: local.catchFlaw, text }, btn); if (ev) { const t = ev.find(x => x.type === 'catchTry'); if (t && !t.correct) local.catchFlaw = null; } }
  else if (kind === 'dispute') { ev = await act({ type: 'dispute', feedId: box.dataset.fid, text }, btn); if (ev) { closeSheet(); toast(L('Sent! Someone will look at Flick’s call.')); drawTalk(); } return; }
  else if (kind === 'fake') { ev = await act({ type: 'fake', answer: local.fakePick, text }, btn); if (ev) local.fakePick = null; }
  else if (kind === 'steelman') ev = await act({ type: 'steelman', text }, btn);
  if (ev && kind === 'say') { ta.value = ''; const said = ev.find(x => x.type === 'said'); if (said && !said.judge?.reason) tone([[300, 0]]); }
  if (ev) drawDock();
}
/* A starter goes in after what is there. A gap (…) inside it is selected, so typing fills it; a trailing … is dropped. */
function addText(t) {
  const ta = $('#faceoff:not([hidden]) #ans') || $('#dock #ans'); if (!ta) return;
  const before = ta.value.trim(), gapAt = t.indexOf('…'), inner = gapAt >= 0 && gapAt < t.length - 1;
  ta.value = `${before ? `${before} ` : ''}${inner ? t : t.replace(/…$/, '')}`.slice(0, F.config.limits.reasonMax) + (inner ? '' : ' ');
  ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus();
  const at = inner ? ta.value.indexOf('…', before.length) : -1;
  if (at >= 0) ta.setSelectionRange(at, at + 1); else ta.setSelectionRange(ta.value.length, ta.value.length);
}
/* Speech to text: words appear in the box as the child talks, then they check and send. Nothing is recorded. */
let REC = null;
function listen(btn) {
  if (!MIC_TYPE()) return;
  if (REC) { stopListen(); return; }
  const ta = btn.closest('.typebox')?.querySelector('textarea'); if (!ta) return;
  const before = ta.value.trim(), rec = new (SR())(); REC = rec;
  rec.lang = F.i18n.locale; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); btn.textContent = `🎤 ${L('Listening… tap to stop')}`;
  rec.onresult = ev => { let t = ''; for (const r of ev.results) t += r[0].transcript; ta.value = `${before} ${t}`.trim().slice(0, F.config.limits.reasonMax); ta.dispatchEvent(new Event('input', { bubbles: true })); };
  rec.onerror = () => toast(L('I couldn’t hear that. Try again, or type it.'));
  rec.onend = () => { if (REC === rec) REC = null; if (!btn.isConnected) return; btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); btn.textContent = `🎤 ${L('Say it')}`;
    if (ta.value.trim() !== before) { ta.focus(); const h = btn.closest('.typebox').querySelector('.vcheck'); if (h) h.hidden = false; } };
  try { rec.start(); } catch (err) { REC = null; rec.onend(); }
}
function stopListen() { const r = REC; REC = null; if (r) { try { r.abort(); } catch (e) { /* already stopped */ } } }
addEventListener('pagehide', stopListen);
document.addEventListener('input', e => { if (e.target.matches('.typebox textarea')) { const b = e.target.closest('.typebox').querySelector('[data-send]'); b.disabled = !online() || words(e.target.value) < 2; } });
document.addEventListener('keydown', e => { if (e.target.matches('.typebox textarea') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const b = e.target.closest('.typebox').querySelector('[data-send]'); if (!b.disabled) sendTyped(b); } });

const ACT = {
  side: el => act({ type: 'side', side: el.dataset.v }, el),
  again: async el => { const v = el.dataset.v, before = ME().side; if (v !== before) { const ev = await act({ type: 'side', side: v }, el); if (!ev) return; local.changedTo = before ? v : null; } else local.changedTo = null; local.againPicked = true; drawDock(); },
  vote: el => act({ type: 'vote', pick: el.dataset.pick }, el),
  flaw: el => { local.catchFlaw = el.dataset.v || null; drawDock(); },
  fake: el => { local.fakePick = el.dataset.v || null; drawDock(); },
  'steel-skip': () => { if (V.steel) local.steelSkip[V.steel.id] = true; drawDock(); },
  dispute: el => openSheet(`<h2 id="sheet-title">🤔 ${L('Challenge Flick')}</h2><p>${L('Flick can get it wrong. Give your reason why your answer deserves more. A grown-up or Flick’s second look will decide. If you’re right, you earn a Fairness point.')}</p>
    <div class="typebox" data-kind="dispute" data-fid="${esc(el.dataset.fid)}"><textarea id="dans" rows="3" maxlength="${F.config.limits.reasonMax}" placeholder="${esc(L('My line has a reason because…'))}" aria-label="${esc(L('Why Flick got it wrong'))}"></textarea>
    <div class="tb-row"><span class="hint">${(V.disputesLeft || 0) === 1 ? L('1 challenge left this session.') : L('{n} challenges left this session.', { n: fmt.number(V.disputesLeft || 0) })}</span><button type="button" class="send" data-send disabled>${L('Send')} <span class="flip-rtl" aria-hidden="true">➤</span></button></div></div>
    <button type="button" class="opt ghost" data-close>${L('Cancel')}</button>`, '#dans'),
  report: () => reportSheet(),
  'report-cat': el => reportSheet({ category: el.dataset.v }),
  'report-send': el => sendReport(el),
  hand: el => act({ type: 'hand', up: !(V.hands ? V.hands.up : ME().hand) }, el),
  look: () => lookSheet(),
  'look-pick': el => {
    const id = el.dataset.v; if (!LOOKS[id]) return;
    F.kids.roomLook.set(V.me, id); applyLook(id);
    document.querySelectorAll('.lookpick').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === id)));
    toast(L('Room look: {name}', { name: L(LOOKS[id].n) }));
  },
  mic: async el => {
    const on = !(ME().mic && !ME().muted);
    if (MEDIA) { try { await MEDIA.setMic(on); } catch (err) { toast(errText(err)); return; } }
    if (!await act({ type: 'mic', on }, el) && MEDIA) MEDIA.setMic(false);
  },
  cam: async () => { if (!MEDIA?.available) return; try { await MEDIA.setCam(!MEDIA.cam); } catch (err) { toast(errText(err)); } drawTools(); drawCall(); },
  rules: () => rules(),
  miccheck: el => micCheck(el),
  micskip: () => { stopMic(); $('#miccheck')?.remove(); },
  again2: () => { location.href = `?practice=1${FROM_STUDENT ? '&from=student' : ''}`; },
};
document.addEventListener('click', e => {
  if (e.target.closest('[data-send]')) return sendTyped(e.target.closest('[data-send]'));
  const st = e.target.closest('[data-starter]'); if (st) return addText(st.dataset.starter);
  const li = e.target.closest('[data-listen]'); if (li) return listen(li);
  const a = e.target.closest('[data-act]');
  if (a && ACT[a.dataset.act] && (V || ['rules', 'report', 'report-cat', 'report-send'].includes(a.dataset.act))) return ACT[a.dataset.act](a, e);
  if (e.target.closest('[data-close]')) closeSheet();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('sheet-open')) closeSheet(); });

/* ---------- end of session ---------- */
const rv = $('#reveal');
async function reveal() {
  if (local.revealed) return; local.revealed = true;
  if (!faceoffBox.hidden) closeFaceoff(); lobby.hidden = true; stopMic();
  if (MEDIA) { try { MEDIA.leave(); } catch (e) { /* fine */ } }
  rv.hidden = false; document.body.style.overflow = 'hidden'; MODAL.open(rv, { focus: false });
  rv.innerHTML = `<div class="rv"><div class="drum" aria-hidden="true">🥁</div><h2>${L('The new Ladder…')}</h2></div>`;
  tone([[180, 0, .05], [180, .12, .05], [180, .24, .05], [180, .36, .05], [180, .48, .05], [180, .6, .05], [240, .72, .25]]);
  await new Promise(r => setTimeout(r, calm ? 250 : 1600));
  RANK = rankAll();
  const m = ME(), to = stepOf(V.me), from = m.startStep ?? null;
  const faceoffsWon = (m.moves || []).filter(x => x.type === 'faceoff').length;
  const ch = charOf(m), charGot = CHAR().filter(([id]) => ch[id]);
  const ladder = IDS.slice().sort((a, b) => stepOf(a) - stepOf(b)).map((id, i) => `<li class="lr ${KIDS[id].me ? 'me' : ''} ${stepOf(id) === 1 ? 'top' : ''}" style="animation-delay:${.08 * i}s"><b class="ln">${STEPMARK(stepOf(id))}</b><span class="pa" style="--c:${esc(KIDS[id].c)}" aria-hidden="true">${esc(initial(KIDS[id].n))}</span><span class="lnm">${esc(nm(id))}</span></li>`).join('');
  const moves = V.feed.filter(f => f.kind === 'move' || (f.kind === 'faceoff' && f.won)).map(f => f.kind === 'move' ? L('{who} moved up to {step}.', { who: nm(f.childId), step: STEPNAME(f.step) }) : L('{who} won a Face-off and moved up to {step}. {other} moved down one step.', { who: nm(f.childId), step: STEPNAME(f.step), other: nm(f.against) }));
  const stat = (b, t) => `<span><b>${b}</b>${t}</span>`;
  const up = from != null ? to < from : moves.length && V.feed.some(f => (f.kind === 'move' || (f.kind === 'faceoff' && f.won)) && f.childId === V.me);
  rv.innerHTML = `<div class="rv rv2">
    <div class="rv-head"><h2 tabindex="-1" id="rv-title">${CATCHUP() ? L('All caught up! 🎉') : PRACTICE ? (up ? L('Practice climb! 🎉') : L('Practice done!')) : up ? L('You moved up! 🎉') : L('Great session!')}</h2>
      <div class="rv-stats">${stat(from != null && from !== to ? `${STEPMARK(from)}<span class="flip-rtl" style="display:inline-block">→</span>${STEPMARK(to)}` : STEPMARK(to), L('your step'))}${stat(`${fmt.number(m.earned || 0)} ⚡`, L('Sparks earned'))}${stat(fmt.number(faceoffsWon), faceoffsWon === 1 ? L('Face-off won') : L('Face-offs won'))}</div></div>
    <div class="rv-grid">
      <section class="rv-plan" aria-label="${esc(L('The Ladder now'))}"><span class="k">${L('The Ladder now')}</span><ol class="lad-list">${ladder}</ol></section>
      <section class="rv-side">
        <div class="card"><b>${L('This session’s moves')}</b>${moves.length ? `<ul class="mv">${moves.map(t => `<li><span aria-hidden="true">⤴</span>${esc(t)}</li>`).join('')}</ul>` : `<p class="hint">${L('No moves this time.')}</p>`}<p class="hint">${PRACTICE ? L('This was practice, so the Ladder doesn’t count.') : CATCHUP() || TEAMS() ? L('Your step on your squad’s Ladder stays as it was.') : L('Everyone starts next session on these steps. Nobody drops more than one step in a session.')}</p></div>
        <div class="card"><b>${L('Your Character points')}</b>${charGot.length ? `<ul class="mv">${charGot.map(([id, em, name]) => `<li><span aria-hidden="true">${em}</span><span><b>${esc(name)} +${fmt.number(ch[id])}</b> · ${esc(CHAR_LINE[id]())}</span></li>`).join('')}</ul>` : `<p class="hint">${L('None this time. Listen fully, be kind, and say when you’re not sure. Flick notices!')}</p>`}</div>${resultCard()}
        <div class="rv-btns">${PRACTICE ? `<button type="button" class="opt ghost" data-act="again2">${L('Practise again')}</button>` : ''}<a class="opt go" href="../student/#recap">${L('See how I did')} <span class="flip-rtl" aria-hidden="true">→</span></a></div>
      </section>
    </div>
  </div>`;
  if (!SHEET_OPEN()) $('#rv-title')?.focus({ preventScroll: true });
  sWin(); confetti();
}

/* Catch-up XP, squad vs squad scores, debate scores, and any Fallacy cards earned. */
function resultCard() {
  const m = ME(), R = V.result, out = [];
  if (CATCHUP()) out.push(`<div class="card"><b>⭐ ${L('+{n} XP', { n: fmt.number((m.earned || 0) * (F.config.catchup?.xpPerPoint ?? 1)) })}</b><p class="hint">${L('Your Sparks from this catch-up turned into XP.')}</p></div>`);
  if (TEAMS()) out.push(`<div class="card"><b>🏆 ${R?.winner ? L('The {name} squad wins!', { name: esc(TEAMS().find(t => t.id === R.winner)?.name || '') }) : L('It’s a draw!')}</b><ul class="mv">${TEAMS().map(t => `<li><span aria-hidden="true">${t.id === m.team ? '💛' : '•'}</span>${esc(t.name)}: ${L('{n} ⚡', { n: fmt.number(t.score || 0) })}</li>`).join('')}</ul></div>`);
  if (DEBATE() && R?.scores) out.push(`<div class="card"><b>🎤 ${R.winner ? L('The “{side}” side argued best!', { side: esc(sideName(R.winner)) }) : L('A draw! Both sides argued well.')}</b><ul class="mv">${['yes', 'no'].map(sd => `<li><span aria-hidden="true">${SIDE_EM[sd]}</span>${esc(sideName(sd))}: ${fmt.number(R.scores[sd] || 0)}</li>`).join('')}</ul><p class="hint">${L('Average Sparks per speaker, scored by Flick.')}</p></div>`);
  const cards = (m.cards || []).map(FALLACY).filter(Boolean);
  if (cards.length) out.push(`<div class="card"><b>🃏 ${L('Fallacy cards earned')}</b><ul class="mv">${cards.map(c => `<li><span aria-hidden="true">${esc(c.em || '🃏')}</span>${esc(L(c.kidName))}</li>`).join('')}</ul></div>`);
  return out.join('');
}

/* ---------- helpers ---------- */
function confetti() {
  if (calm) return;
  const box = $('.confetti'), cs = ['#ffc93c', '#ff5a4e', '#22b36b', '#3d7bff', '#ff8fb1', '#9b6dff'];
  box.innerHTML = Array.from({ length: 60 }, () => `<i style="left:${Math.random() * 100}%;--c:${cs[Math.floor(Math.random() * 6)]};--x:${(Math.random() - .5) * 200}px;--r:${Math.random() * 720}deg;--d:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s"></i>`).join('');
  setTimeout(() => { box.innerHTML = ''; }, 3600);
}
let toastT;
const toast = msg => { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2800); };
/* Sheets, the faceoff and the end reveal are modal (Flicky.kids.modal): focus stays inside, everything behind is inert,
   and closing puts focus back where it was. */
const MODAL = F.kids.modal, SHEET = $('.sheet');
const openSheet = (html, focus) => { SHEET.innerHTML = html; F.i18n.mount(SHEET); document.body.classList.add('sheet-open'); MODAL.open(SHEET, { focus: focus || 'button' }); };
/* 🚩 Tell a grown-up: in every session, always one tap away. What happened (in kid words), optionally who (by first name),
   then a calm thank-you. It files a safety report and tells the room's grown-ups at once. Other children never know. */
const REPORT_CATS = () => [['unkind', '😟', L('Someone was unkind to me')], ['private', '🔒', L('Someone asked for private things, like my number or where I live')], ['upset', '💛', L('I feel upset or worried')], ['other', '💬', L('Something else')]];
let REPORT = {};
function reportSheet(next) {
  REPORT = next ? { ...REPORT, ...next } : {};
  if (!REPORT.category) return openSheet(`<h2 id="sheet-title">🚩 ${L('Tell a grown-up')}</h2><p>${L('What happened? Only grown-ups from Flicky will see this.')}</p><div class="opts">${REPORT_CATS().map(([v, em, t]) => `<button type="button" class="opt" data-act="report-cat" data-v="${v}"><span aria-hidden="true">${em}</span>${esc(t)}</button>`).join('')}</div><button type="button" class="opt ghost" data-close>${L('Cancel')}</button>`);
  const mates = IDS.filter(id => id !== V?.me);
  return openSheet(`<h2 id="sheet-title">🚩 ${L('Tell a grown-up')}</h2><p><b>${esc(REPORT_CATS().find(c => c[0] === REPORT.category)[2])}</b></p>
    ${mates.length ? `<fieldset class="who-pick"><legend>${L('Is it about someone? You don’t have to say.')}</legend><div class="opts row">${mates.map(id => `<label class="pick"><input type="radio" name="about" value="${esc(id)}"><span class="av" style="--c:${esc(KIDS[id].c)}" aria-hidden="true">${esc(initial(KIDS[id].n))}</span>${esc(nm(id))}</label>`).join('')}<label class="pick"><input type="radio" name="about" value="" checked>${L('I’d rather not say')}</label></div></fieldset>` : ''}
    <label class="lbl" for="report-more">${L('Want to tell us more? You don’t have to.')}</label><textarea id="report-more" rows="2" maxlength="400"></textarea>
    <p class="err" role="alert" id="report-err"></p>
    <button type="button" class="opt go" data-act="report-send">${L('Send to a grown-up')}</button><button type="button" class="opt ghost" data-close>${L('Cancel')}</button>`, '.who-pick input, #report-more');
}
async function sendReport(btn) {
  if (local.reportBusy) return; local.reportBusy = true; btn.disabled = true;
  const aboutId = $('.sheet input[name="about"]:checked')?.value || null, text = $('#report-more')?.value || '';
  REPORT.key = REPORT.key || `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  try {
    const r = await F.api.safety.childReport({ category: REPORT.category, text, sessionId: room?.id || null, aboutId, key: REPORT.key });
    if (room && online() && V?.status !== 'ended') room.send({ type: 'report', category: REPORT.category, aboutId, reportRef: r.ref }).catch(() => { /* the report itself is filed */ });
    openSheet(`<div class="thanks"><div class="fl t1" aria-hidden="true">${window.FLICK.idle}</div><h2 id="sheet-title">${L('Thank you for telling us')}</h2><p>${L('A grown-up from Flicky will look at it soon. You’re not in trouble, and nobody else in your squad will know.')}</p><p class="hint">${L('If you feel unsafe right now, tell a grown-up near you.')}</p></div><button type="button" class="opt go" data-close>${L('OK')}</button>`);
    REPORT = {};
  } catch (err) { const e = $('#report-err'); if (e) e.textContent = F.errorText(err); btn.disabled = false; }
  finally { local.reportBusy = false; }
}
const closeSheet = () => { document.body.classList.remove('sheet-open'); MODAL.close(SHEET); };
const rules = () => openSheet(`<h2 id="sheet-title">${L('How the Ladder works')}</h2><ul class="rules">
  <li><span>🪜</span><div>${L('Your squad is on a Ladder. Everyone has their own step, and the top step is ★.')}</div></li>
  <li><span>⚡</span><div>${L('Good thinking earns Sparks: a reason +{reason}, a real example +{example}, changing your mind for a good reason +{changedMind}. {meterFull} ⚡ Sparks move you up one step.', SC)}</div></li>
  <li><span>⚔️</span><div>${L('Face-off: when you and someone on the other side both reach {n} ⚡ Sparks in round 2, your reasons go head to head and the squad votes. The winner moves up the Ladder.', { n: FO() })}</div></li>
  <li><span>🕵️</span><div>${L('Catch Flick: Flick makes an argument with one sneaky mistake. Spot it first and explain why for +{n} ⚡ Sparks.', { n: F.config.flick.catchFlick.points })}</div></li>
  <li><span>🤔</span><div>${L('Challenge Flick: think Flick scored you wrong? Give your reason. If you’re right, you earn a Fairness point.')}</div></li>
  <li><span>💛</span><div>${L('Character points: Flick and your facilitator notice Honesty, Fairness, Humility and Kindness.')}</div></li>
  ${V?.hands ? `<li><span>✋</span><div>${L('Raise your hand and Flick will call on you. Kids who have spoken less go first.')}</div></li>` : ''}
  <li><span>🚩</span><div>${L('If anything feels wrong, tap 🚩 to tell a grown-up. Only Flicky’s grown-ups see it.')}</div></li>
  <li><span>🛟</span><div>${SC.maxDropPerSession === 1 ? L('You drop at most one step per session, so missing a session isn’t a big deal. Your squad sees the Ladder, and your grown-up sees your step in your weekly report.') : L('You drop at most {n} steps per session. Your squad sees the Ladder, and your grown-up sees your step in your weekly report.', { n: SC.maxDropPerSession })}</div></li></ul>
  <p class="hint" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${L('Language')}: <span data-lang-slot></span></p>
  <button type="button" class="opt go" data-close>${L('Got it')}</button>`);

/* ---------- joining ---------- */
async function connectMedia() {
  if (!VOICE() || MEDIA) return;
  try { MEDIA = await F.api.media.connect(room.id); MEDIA.on(() => { if (V) { drawTools(); drawCall(); } }); drawTools(); drawCall(); } catch (err) { MEDIA = null; }
}
function screen(html) {
  lobby.hidden = false;
  lobby.innerHTML = `<div class="lb"><div class="lb-head"><div class="fl t2" aria-hidden="true">${window.FLICK.think}</div><div><span class="k">${L('The Ladder')}</span>${html}</div></div><div class="lb-btns"><a class="opt ghost" href="../student/#home">${L('Back to home')}</a></div></div>`;
  F.i18n.mount(lobby);
}
async function join(id) {
  try { room = await F.api.live.join(id); }
  catch (err) {
    if (err?.code === 'invalid' && err.opensAt) {
      screen(`<h2>${L('The room isn’t open yet')}</h2><p>${L('It opens at {time}. This page will let you in then.', { time: esc(fmt.time(err.opensAt)) })}</p><p class="lb-count"><b data-ends="${err.opensAt}"></b></p>`);
      const t = setInterval(() => { document.querySelectorAll('#lobby [data-ends]').forEach(el => { el.textContent = clock(+el.dataset.ends - Date.now()); }); }, 1000);
      setTimeout(() => { clearInterval(t); lobby.hidden = true; lobbyBuilt = false; join(id).catch(fail); }, Math.max(500, err.opensAt - Date.now() + 300));
      return;
    }
    if (err?.code === 'invalid') { screen(`<h2>${L('This session has ended')}</h2><p>${L('Your results are on your home page.')}</p>`); return; }
    if (err?.code === 'not_found' || err?.code === 'forbidden') { screen(`<h2>${L('We couldn’t find that session')}</h2><p>${L('Ask your grown-up to check the link, or join from your home page.')}</p>`); return; }
    throw err;
  }
  room.on('status', onStatus);
  room.on('event', onEvent);
  room.on('state', onState);
  if (F.mock) window.__flickyRoom = room; // prototype: lets testers call room._offline(true)
}
async function start() {
  await F.boot({ app: 'ladder', roles: ['child'], signIn: '../onboarding/#signin-kid' });
  SC = F.config.scoring; FULL = SC.meterFull;
  dock.innerHTML = waitP(L('Joining your squad…'));
  PROMISES = await F.api.practice.goals().then(g => g.promises || [], () => []);
  let id = SESSION_ID;
  if (CATCHUP_OF) {
    try { id = (await F.api.live.catchup(CATCHUP_OF)).sessionId; }
    catch (err) {
      if (err?.code === 'invalid') { screen(`<h2>${err.detail?.done ? L('You’ve caught up on this one already') : L('This catch-up isn’t open')}</h2><p>${L('You can catch up on a session you missed for a few days after it.')}</p>`); return; }
      throw err;
    }
  } else if (PRACTICE) {
    try { id = (await F.api.live.practice()).sessionId; }
    catch (err) {
      if (err?.code === 'invalid') { screen(`<h2>${L('Practice needs a squad')}</h2><p>${L('We’re finding the right squad for you. You can practise as soon as you have one!')}</p>`); return; }
      throw err;
    }
  }
  await join(id);
}
function fail(err) {
  if (err?.code === 'signed_out') return;
  console.error(err);
  dock.innerHTML = `<p class="wait" role="alert">${esc(F.errorText(err))}</p><button type="button" class="opt go" onclick="location.reload()">${esc(L('Try again'))}</button>`;
}
start().catch(fail);
})();
