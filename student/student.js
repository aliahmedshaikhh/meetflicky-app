/* Flicky student app: the signed-in child's home, Season, practice, squad, badges, settings and session recap.
   Data comes only from Flicky.api (mock/student.js stands in for the backend). Other children appear by first name and avatar only.
   the Ladder (../ladder/) is the live session room. Home shows the next session from sessions.upcoming: "Join" opens
   ../ladder/?session=<id>&from=student once the room is open. When a session ends the room writes the child's result,
   which #recap reads with sessions.lastResult and claims once with sessions.claimRecap (the server awards its XP). */
(() => {
'use strict';
const F = window.Flicky;
const L = F.L, esc = F.esc, fmt = F.i18n.fmt;
const $ = (s, r = document) => r.querySelector(s);

/* ---------- state, filled from the API at start ---------- */
let CFG, ME, VOTE = null, VRES = null, CHECK = { due: null, done: [] }, SEASON = null, MISSED = [], HL = [], CASE = null, SQUAD = null, MATES = [], LADDER = [], NEXT = [], HIST = { weeks: [], best: [], attended: [] }, BADGES = [], STK = { kinds: [], received: [] }, GOALS = {}, LAST = null;
let NEW = false;
const name = m => m.me ? ME.firstName : F.mateName(m);
const initial = s => Array.from(String(s || '?'))[0].toUpperCase();
const toMate = (c, extra = {}) => ({ id: c.id, me: c.id === ME.id, firstName: c.firstName, c: c.colour, on: false, /* squad-mates' presence is never shown outside the live room (product decision 11 Dec) */ world: c.world || 'creatures', ...extra });
/* Live sessions: the room opens a few minutes before the start (config.live.opensMinutesBefore, 15 if not set). */
const OPEN_BEFORE = () => (CFG.live?.opensMinutesBefore ?? 15) * 6e4;
const NEXT_LIVE = () => NEXT.find(n => !n.holiday && !n.skipped) || null;
const opensAt = n => n.at - OPEN_BEFORE();
/* How long a session lasts: the session's own minutes, else the squad's plan (config.plans), else the default plan. */
const MINUTES = n => n?.minutes || CFG.plans?.[SQUAD?.type]?.minutes || Object.values(CFG.plans || {})[0]?.minutes || 0;
const CLOSES_AFTER = () => (CFG.live?.closesMinutesAfter ?? 10) * 6e4;
const isOpen = n => !!n && Date.now() >= opensAt(n) && Date.now() < n.at + MINUTES(n) * 6e4 + CLOSES_AFTER();
const JOIN = n => `../ladder/?session=${encodeURIComponent(n.id)}&from=student`;
const PRACTICE_URL = '../ladder/?practice=1&from=student';
/* Where "the Ladder" links go: the live room when it is open, otherwise a practice round. */
const SESSION = () => (isOpen(NEXT_LIVE()) ? JOIN(NEXT_LIVE()) : PRACTICE_URL);
/* When the room opens, in the family's time zone: "at 3:45 PM", or "Monday, 14 December · 3:45 PM". */
const opensText = n => { const t = opensAt(n); return isToday(t) ? L('The room opens at {time}.', { time: clock(t) }) : L('The room opens {when}.', { when: whenAt(t) }); };

/* ---------- the Ladder ----------
   The live session moves everyone on the squad's Ladder (../ladder/). Everyone has their own step: 1 is the top (★), and the
   higher the number, the lower the step. Before their first session a child isn't on the Ladder yet (step null).
   Good thinking earns Sparks; a full meter or a won Face-off moves you up, and nobody drops more than one step a session. */
const stepName = n => n == null ? L('Not on the Ladder yet') : n === 1 ? L('★ Top step') : L('Step {n}', { n: fmt.number(n) });
const stepText = n => n == null ? L('not on the Ladder yet') : n === 1 ? L('the top step') : L('step {n}', { n: fmt.number(n) });
const stepShort = n => n == null ? '–' : n === 1 ? '★' : fmt.number(n);
const rank = n => n == null ? 99 : +n;
const myStep = () => LADDER.find(x => x.id === ME.id)?.step ?? null;
const ladderRow = r => ({ id: r.id, step: r.step ?? null, firstName: r.firstName, colour: r.colour, world: r.world });
/* "+3 ⚡ Sparks", "12 ⚡ Sparks": the number, then ⚡, then the word (one Spark, many Sparks). */
const sparks = (n, plus) => `${plus ? '+' : ''}${fmt.number(n)} ⚡ ${n === 1 ? L('Spark') : L('Sparks')}`;

/* Worlds are themes (how the app looks), shared with onboarding (student/kids-shared.js). */
const WORLDS = F.kids.WORLDS;
const world = () => WORLDS[ME.world] || WORLDS.creatures;
const setWorld = F.kids.setWorld;
const got = b => b.have >= b.need;
const badge = id => BADGES.find(b => b.id === id);

/* ---------- helpers ---------- */
const FL = { idle: 't1', think: 't2', cheer: 't4' };
const fl = (st = 'idle', cls = 'fl') => `<div class="${cls} ${FL[st]}" aria-hidden="true">${window.FLICK[st]}</div>`;
const av = (m, cls = '') => `<span class="av ${cls}" style="--c:${esc(m.c)}" aria-hidden="true">${esc(initial(name(m)))}${m.on && !m.me ? '<i class="on"></i>' : ''}</span>`;
const say = (st, html, bob) => `<div class="flick ${bob ? 'bob' : ''}">${fl(st)}<p class="bubble">${html}</p></div>`;
const bar = (w, c) => `<span class="bar" style="--b:${c}"><i style="--w:${Math.max(0, Math.min(100, w))}%"></i></span>`;
const perLevel = () => CFG.xp.perLevel;
const xpLevel = () => ({ lv: 1 + Math.floor(ME.xp / perLevel()), into: ME.xp % perLevel() });
/* The Season length and level names come from config (config.season.weeks, config.levels). */
const WEEKS = () => CFG.season?.weeks || 12;
const lvName = () => { const n = CFG.levels || []; return n.length ? L(n[Math.min(n.length - 1, xpLevel().lv - 1)]) : L('Level {n}', { n: fmt.number(xpLevel().lv) }); };
/* The youngest (config.kidsView.simpleBands, 8–10) see one currency, ⭐ (XP), and no Logic or Character numbers. */
const simple = () => (CFG.kidsView?.simpleBands || []).includes(ME.ageBand);
const teen = () => (CFG.certificate?.bands || []).includes(ME.ageBand);
const xpText = n => simple() ? L('{n} ⭐', { n: fmt.number(n) }) : L('{n} XP', { n: fmt.number(n) });
const cool = () => ME.look === 'cool';
/* Daily practice: puzzles a day (config.practice.puzzlesPerDay) and a streak of days in a row. */
const goal = () => CFG.practice?.puzzlesPerDay ?? CFG.xp.practiceGoal;
const icon = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  progress: '<path d="M5 20c0-4 4-4 4-8s-4-4-4-8M19 20c0-4-4-4-4-8s4-4 4-8"/><circle cx="12" cy="12" r="2"/>',
  practice: '<path d="M9 3h6v4l3 2v4l-3 2v6H9v-6l-3-2V9l3-2z"/>',
  squad: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0"/>',
  badges: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  mycards: '<rect x="4" y="3" width="12" height="16" rx="2"/><path d="M8 21h10a2 2 0 0 0 2-2V7"/><path d="M8 8h4M8 12h4"/>',
};
const NAV = [['home', 'Home', '#ffe08a'], ['progress', 'My Season', '#bfe8a6'], ['practice', 'Practice', '#b9dcff'], ['squad', 'Squad', '#ffc6b3'], ['badges', 'Badges', '#e3d1ff'], ['me', 'Me', '#ffd1e0']];
const arrow = '<span class="go-arrow flip-rtl" aria-hidden="true">›</span>';
const goArrow = () => `<span class="flip-rtl" aria-hidden="true">→</span>`;
/* Every session time is shown in the FAMILY's time zone (profile.tz, else the zone the API sends with family data),
   in one format: fmt.when (weekday, date · time) and fmt.clock (time only). */
const TZ = () => F.kids.familyTz(ME, ME?.family, VOTE, SEASON);
const clock = t => fmt.clock(t, TZ());
const whenAt = t => fmt.when(t, TZ());
const weekday = (t, o = { weekday: 'long' }) => { try { return fmt.date(t, { ...o, timeZone: TZ() }); } catch (e) { return fmt.date(t, o); } };
const ymd = t => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(t); } catch (e) { return new Date(t).toDateString(); } };
const isToday = t => ymd(t) === ymd(Date.now());
const whenText = t => isToday(t) ? L('today') : weekday(t);
/* A session's day and time: "Today · 4:00 PM", or "Wednesday, 16 December · 4:00 PM". */
const sessWhen = t => isToday(t) ? L('Today · {time}', { time: clock(t) }) : whenAt(t);

/* ---------- sound ---------- */
let AC;
const tone = notes => {
  if (ME?.sound === false) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    notes.forEach(([f, t]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, AC.currentTime + t); g.gain.exponentialRampToValueAtTime(.12, AC.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, AC.currentTime + t + .18); o.connect(g).connect(AC.destination); o.start(AC.currentTime + t); o.stop(AC.currentTime + t + .2); });
  } catch (e) { /* sound is optional */ }
};
const ding = () => tone([[660, 0], [880, .09]]);
const fanfare = () => tone([[523, 0], [659, .1], [784, .2], [1047, .32]]);
const boop = () => tone([[300, 0]]);

/* ---------- confetti, toast, points ---------- */
const confetti = (n = 70) => {
  const box = $('.confetti'), cs = ['#ffc93c', '#ff5a4e', '#22b36b', '#3d7bff', '#ff8fb1', '#9b6dff'];
  box.innerHTML = Array.from({ length: n }, () => `<i style="left:${Math.random() * 100}%;--c:${cs[Math.floor(Math.random() * cs.length)]};--x:${(Math.random() - .5) * 200}px;--r:${Math.random() * 720}deg;--d:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s"></i>`).join('');
  setTimeout(() => { box.innerHTML = ''; }, 3800);
};
let toastT;
const toast = msg => { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); };
const fail = err => { console.warn(err); toast(F.errorText(err)); };
const floatPts = (el, txt) => {
  const r = (el || document.body).getBoundingClientRect(), f = document.createElement('span');
  f.className = 'float-pts'; f.textContent = txt; f.style.left = `${r.left + r.width / 2 - 30}px`; f.style.top = `${Math.max(60, r.top - 10)}px`;
  document.body.append(f); setTimeout(() => f.remove(), 1300);
};

/* ---------- sheet ---------- */
/* The sheet is modal (Flicky.kids.modal): focus stays in it, the page behind is inert, and closing returns focus. */
const openSheet = html => { const s = $('.sheet'); s.innerHTML = html; F.i18n.mount(s); document.body.classList.add('sheet-open'); F.kids.modal.open(s); };
const closeSheet = () => { document.body.classList.remove('sheet-open'); F.kids.modal.close($('.sheet')); };
const sheetHead = (left, title) => `<div class="sheet-head">${left}<h2 id="sheet-title">${title}</h2><button type="button" class="icon-btn" data-close aria-label="${esc(L('Close'))}">${icon(I.close)}</button></div>`;

/* ---------- shell ---------- */
const state = { page: 'home' };
const START = () => NEXT_LIVE()?.at || 0;
const soon = () => START() && START() - Date.now() < 36e5;
const countdown = () => { if (START() <= Date.now()) return L('Live now'); const s = Math.max(0, Math.round((START() - Date.now()) / 1000)); return `${fmt.number(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`; };
const others = () => MATES.filter(m => !m.me);
const facText = () => SQUAD?.facilitator ? L('with {name} and Flick', { name: esc(SQUAD.facilitator.firstName) }) : L('with Flick');
function renderShell() {
  document.documentElement.dataset.look = ME.look || 'bright';
  const left = Math.max(0, goal() - (ME.practiced || 0));
  $('.tabs-nav').innerHTML = NAV.map(([k, n, c]) => `<a href="#${k}" class="${k === 'badges' ? 'd-only' : ''}" ${(TAB_OF[state.page] || state.page) === k ? 'aria-current="page"' : ''}><span class="ic" style="--c:${c}">${icon(I[k])}</span><span>${L(n)}</span>${k === 'practice' && left ? `<span class="dot" aria-label="${esc(L('{n} puzzles left today', { n: left }))}">${fmt.number(left)}</span>` : ''}</a>`).join('');
  $('.top-stats').innerHTML = `${simple() ? '' : `<a class="stat-chip" href="#home" aria-label="${esc(L('{n} sessions in a row', { n: ME.streak || 0 }))}"><span class="em" aria-hidden="true">🔥</span><b>${fmt.number(ME.streak || 0)}</b></a>`}<a class="stat-chip" href="#progress" aria-label="${esc(xpText(ME.xp))}"><span class="em" aria-hidden="true">⭐</span><b>${fmt.number(ME.xp)}</b></a><a class="stat-chip" href="#me" aria-label="${esc(L('My world: {world}', { world: L(world().n) }))}"><span class="em" aria-hidden="true">${world().em}</span></a>`;
  $('.side').innerHTML = sidePanel();
}
function sidePanel() {
  /* 8–10: the side shows only their squad; streak, practice and badges live under "More" and on their own tabs. */
  if (simple()) return `<div class="top-stats">${$('.top-stats').innerHTML}</div>${SQUAD ? squadSide() : ''}`;
  const next = BADGES.filter(b => !got(b)).sort((a, b) => b.have / b.need - a.have / a.need)[0];
  return `<div class="top-stats">${$('.top-stats').innerHTML}</div>
  <div class="card"><div class="streak"><span class="flame" aria-hidden="true">🔥</span><div><b>${fmt.number(ME.streak || 0)}</b> <span class="muted">${L('sessions in a row')}</span>${dots()}</div></div></div>
  <div class="card"><div class="card-top"><h2 style="font-size:19px">${L('Daily practice')}</h2><span class="pill">${L('{n}/{goal}', { n: fmt.number(ME.practiced || 0), goal: fmt.number(goal()) })}</span></div>${todayDots()}${practiceStreak()}<a class="btn btn-sm" href="#practice" style="margin-top:14px;width:100%">${L('Keep going')}</a></div>
  ${SQUAD ? squadSide() : ''}
  ${next ? `<a class="card tile-btn" href="#badges" style="text-decoration:none"><span class="medal" style="--c:${esc(next.colour)};width:56px;height:56px;font-size:26px" aria-hidden="true">${esc(next.em)}</span><span class="grow"><span class="kicker">${L('Next badge')}</span><br><b>${esc(next.name)}</b><br>${bar(next.have / next.need * 100, 'var(--green)')}</span></a>` : ''}`;
}
const squadSide = () => `<div class="card"><div class="card-top"><h2 style="font-size:19px">${L('{name} squad', { name: esc(SQUAD.name) })}</h2></div><div class="mates">${others().map(m => `<div class="row">${av(m)}<span class="grow">${esc(name(m))}</span></div>`).join('')}</div></div>`;
const practiceStreak = () => CFG.practice?.streak === false ? '' : `<p class="p-streak"><span aria-hidden="true">📆</span> ${(ME.practiceStreak || 0) === 1 ? L('1 day of practice in a row') : L('{n} days of practice in a row', { n: fmt.number(ME.practiceStreak || 0) })}</p>`;
const todayDots = () => `<div class="today-p">${Array.from({ length: goal() }, (_, i) => `<i class="${i < (ME.practiced || 0) ? 'on' : ''}"></i>`).join('')}</div>`;
/* The last sessions (came or missed) and the next one. */
const dots = () => NEW ? `<p class="note">${L('Starts at your first session')}</p>` : `<div class="dots" aria-label="${esc(L('Recent sessions'))}">${HIST.attended.slice(-3).map(a => `<i class="${a.came ? 'on' : ''}" title="${esc(weekday(a.at, { weekday: 'long', day: 'numeric', month: 'short' }))}">${esc(weekday(a.at, { weekday: 'narrow' }))}</i>`).join('')}${START() ? `<i class="today">${esc(weekday(START(), { weekday: 'narrow' }))}</i>` : ''}</div>`;

/* ---------- home ---------- */
function homeNew() {
  const hi = cool() ? L('Hey {name}.', { name: esc(ME.firstName) }) : L('Hi {name}! 👋', { name: esc(ME.firstName) }), d = START(), s = soon();
  const day = d ? weekday(d) : '';
  return `<div class="wrap">
  <div class="hello">${say('idle', d ? (cool() ? (s ? L('First session soon. <b>Want a practice round?</b>') : L('First session {day}. <b>Want a practice round?</b>', { day })) : (s ? L('Your squad meets for the first time soon. <b>Want to practise first?</b>') : L('Your squad meets for the first time on {day}. <b>Want to practise first?</b>', { day }))) : L('We’re finding the right squad for you. <b>Practise while you wait!</b>'), true)}<h1 style="margin-top:14px">${hi}</h1></div>
  <section class="card next" aria-labelledby="next-h">
    <div class="card-top"><div><span class="kicker" style="color:inherit;opacity:.8">${L('Your first session')}</span><h2 id="next-h">${d && SQUAD ? L('{name} squad · {when}', { name: esc(SQUAD.name), when: sessWhen(d) }) : L('Finding your squad')}</h2></div><div class="faces">${MATES.slice(0, 4).map(m => av(m)).join('')}</div></div>
    <div class="when"><span class="count" ${s ? 'data-count' : ''}>${d ? (s ? countdown() : esc(isToday(d) ? L('today') : weekday(d))) : '…'}</span><span class="meta">${d ? [s ? L('to go') : '', facText()].filter(Boolean).join(' · ') : L('Your grown-up will tell you when')}</span></div>
    ${isOpen(NEXT_LIVE()) ? `<a class="btn btn-big ${cool() ? 'btn-y' : 'btn-g'}" href="${JOIN(NEXT_LIVE())}">${L('Join your first session')} ${goArrow()}</a>
    <p class="note" style="margin-top:10px;color:inherit;opacity:.75">${L('The room is open. Say hi to your squad!')}</p>` : `<a class="btn btn-big ${cool() ? 'btn-y' : 'btn-g'}" href="${PRACTICE_URL}">${L('Try a practice session')} ${goArrow()}</a>
    <p class="note" style="margin-top:10px;color:inherit;opacity:.75">${[NEXT_LIVE() ? opensText(NEXT_LIVE()) : '', L('A practice round with Flick. The Ladder moves, but it doesn’t count yet.')].filter(Boolean).join(' ')}</p>`}
  </section>
  ${nextThingCard(simple())}
  ${foldMore(`<div class="grid2">
    <a class="card tile-btn" href="#practice" style="text-decoration:none"><span class="big-ic" style="--c:#b9dcff" aria-hidden="true">🧩</span><span><b>${L('Daily puzzles')}</b><br><span class="note">${L('Earn XP and unlock outfits')}</span></span>${arrow}</a>
    <a class="card tile-btn" href="#squad" style="text-decoration:none"><span class="big-ic" style="--c:#ffc6b3" aria-hidden="true">👋</span><span><b>${L('Meet your squad')}</b><br><span class="note">${SQUAD ? esc(fmt.list(others().map(name))) : L('Coming soon')}</span></span>${arrow}</a>
  </div>
  <a class="card tile-btn" href="${SESSION()}" style="text-decoration:none"><span class="big-ic" style="--c:#ffe08a" aria-hidden="true">🪜</span><span class="grow"><span class="kicker">${L('The Ladder')}</span><br><b>${L('You get your step at your first session')}</b><br><span class="note">${L('Good reasons earn Sparks and move you up!')}</span></span>${arrow}</a>
  ${badgeTile(BADGES[0], L('Your first badge'))}`)}
  </div>`;
}
const badgeTile = (b, kicker) => b ? `<a class="card tile-btn" href="#badges" style="text-decoration:none"><span class="medal" style="--c:${esc(b.colour)};width:60px;height:60px;font-size:28px" aria-hidden="true">${esc(b.em)}</span><span class="grow"><span class="kicker">${kicker}</span><br><b>${esc(b.name)}</b> · ${L('{n}/{goal}', { n: fmt.number(b.have), goal: fmt.number(b.need) })}<br><span class="note">${esc(b.how)}</span></span>${arrow}</a>` : '';
function home() {
  if (NEW) return homeNew();
  const hi = cool() ? L('Hey {name}.', { name: esc(ME.firstName) }) : L('Hi {name}! 👋', { name: esc(ME.firstName) });
  const d = START(), s = soon(), n0 = NEXT_LIVE(), open = isOpen(n0);
  const close = BADGES.filter(b => !got(b)).sort((a, b) => b.have / b.need - a.have / a.need)[0];
  const g = GOALS.mine;
  return `<div class="wrap">
  <div class="hello">${say('idle', s ? (cool() ? L('Session soon. <b>Ready to think?</b>') : L('Your squad meets in a few minutes. <b>Ready to think?</b>')) : d ? L('Next session: {day}. <b>Warm up with a puzzle?</b>', { day: whenText(d) }) : L('No sessions coming up right now. <b>Practise with a puzzle?</b>'), true)}<h1 style="margin-top:14px">${hi}</h1></div>
  ${d ? `<section class="card next" aria-labelledby="next-h">
    <div class="card-top"><div><span class="kicker" style="color:inherit;opacity:.8">${n0?.demo ? L('Demo session') : L('Next session')}</span><h2 id="next-h">${L('{name} squad · {when}', { name: esc(SQUAD?.name || ''), when: sessWhen(d) })}</h2></div><div class="faces">${MATES.slice(0, 4).map(m => av(m)).join('')}${MATES.length > 4 ? `<span class="av more" style="--c:#fff" aria-label="${esc(L('{n} more', { n: MATES.length - 4 }))}">+${fmt.number(MATES.length - 4)}</span>` : ''}</div></div>
    <div class="when"><span class="count" ${s ? 'data-count' : ''}>${s ? countdown() : esc(isToday(d) ? L('today') : weekday(d))}</span><span class="meta">${[s ? L('to go') : '', facText()].filter(Boolean).join(' · ')}</span></div>
    ${n0?.question ? `<div class="qpeek"><small>${L('This week’s question')}</small>${esc(n0.question)}</div>` : ''}
    ${open ? `<a class="btn btn-big ${cool() ? 'btn-y' : 'btn-g'}" href="${JOIN(n0)}">${L('Join')} ${goArrow()}</a>
    <p class="note" style="margin-top:10px;color:inherit;opacity:.75">${L('The room is open. Your squad is waiting!')}</p>` : `<p class="opens">🔒 ${esc(opensText(n0))}</p>
    <a class="btn ${cool() ? 'btn-y' : 'btn-g'}" href="${PRACTICE_URL}">${L('Practise while you wait')} ${goArrow()}</a>`}
  </section>` : ''}
  ${nextThingCard(simple())}
  ${foldMore(`<a class="card tile-btn" href="#squad" style="text-decoration:none">${ladderMini()}<span class="grow"><span class="kicker">${L('The Ladder')}</span><br><b>${L('You’re on {step}', { step: stepText(myStep()) })}</b><br><span class="note">${L('Earn {n} ⚡ Sparks in a session to move up a step.', { n: fmt.number(CFG.scoring.meterFull) })}</span></span>${arrow}</a>
  <div class="grid2">
    <a class="card tile-btn" href="#practice" style="text-decoration:none"><span class="big-ic" style="--c:#b9dcff" aria-hidden="true">🧩</span><span><b>${L('1-minute warm-up')}</b><br><span class="note">${L('A quick puzzle before you join')}</span></span>${arrow}</a>
    <div class="card"><div class="streak"><span class="flame" aria-hidden="true">🔥</span><div><b>${fmt.number(ME.streak || 0)}</b> <span class="muted">${L('in a row')}</span>${dots()}</div></div></div>
  </div>
  <a class="card tile-btn" href="#practice" style="text-decoration:none"><span class="big-ic" style="--c:#c9f0b0" aria-hidden="true">📆</span><span class="grow"><span class="kicker">${L('Daily practice')}</span><br><b>${L('{n}/{goal}', { n: fmt.number(ME.practiced || 0), goal: fmt.number(goal()) })}</b>${practiceStreak()}</span>${arrow}</a>
  ${g ? `<section class="card"><div class="card-top"><h2>${L('This week’s goal')}</h2><span class="pill">${L('{n}/{goal}', { n: fmt.number(g.done), goal: fmt.number(g.target) })}</span></div><div class="mini-goal"><p>${esc(g.text)}</p>${bar(g.done / g.target * 100, 'var(--green)')}<p class="note">${g.done >= g.target ? L('Done! Brilliant.') : g.target - g.done === 1 ? L('One more and you’ve done it.') : L('{n} more to go.', { n: fmt.number(g.target - g.done) })}</p></div></section>` : ''}
  ${seasonTile()}
  ${badgeTile(close, L('So close!'))}`)}
  </div>`;
}

/* ---------- the Ladder, drawn ---------- */
const mate = id => MATES.find(m => m.id === id);
/* A tiny staircase for tiles: one bar per step, the top step tallest, yours lit up. */
const ladderMini = () => { const n = Math.max(1, LADDER.length), mine = myStep(); return `<span class="lad-mini" aria-hidden="true">${Array.from({ length: n }, (_, i) => { const step = n - i; return `<i class="${mine === step ? 'me' : ''}" style="height:${Math.round(20 + 70 * (i + 1) / n)}%"></i>`; }).join('')}</span>`; };
/* The squad's Ladder, top step first. Others by first name only. */
const kidChip = m => `<span class="lp-kid ${m.me ? 'me' : ''}">${av(m)}<b>${m.me ? L('You') : esc(name(m))}</b></span>`;
function ladderPlan() {
  const on = LADDER.filter(x => x.step != null).sort((a, b) => a.step - b.step), off = LADDER.filter(x => x.step == null);
  const rows = on.map(x => `<li class="lp-row ${x.step === 1 ? 'top' : ''}"><span class="lp-l">${stepShort(x.step)}</span>${kidChip(mate(x.id) || toMate(x))}</li>`);
  if (off.length) rows.push(`<li class="lp-row off"><span class="lp-l">–</span><div class="lp-kids">${off.map(x => kidChip(mate(x.id) || toMate(x))).join('')}</div></li>`);
  return `<ol class="lad-plan" aria-label="${esc(L('The Ladder, top step first'))}">${rows.join('')}</ol>${off.length ? `<p class="note" style="margin-top:8px">– ${L('Not on the Ladder yet: they get a step at their first session.')}</p>` : ''}`;
}
const stepHist = () => `<div class="step-hist" aria-label="${esc(L('My step each week'))}">${HIST.weeks.map(w => `<span class="${w.step === 1 ? 'top' : ''}">${stepShort(w.step)}<small>${L('Wk {n}', { n: fmt.number(w.week) })}</small></span>`).join('')}<span class="now">${stepShort(myStep())}<small>${L('Now')}</small></span></div>`;

/* ---------- report ("Tell a grown-up") ---------- */
const ACT = {};
const REPORT = [['unkind', 'Someone was unkind'], ['private', 'Someone shared private stuff'], ['upset', 'I felt upset or scared'], ['other', 'Something else']];
ACT.report = () => openSheet(sheetHead(`<span class="medal" style="--c:var(--coral-soft);width:52px;height:52px;font-size:24px;box-shadow:none" aria-hidden="true">🛟</span>`, L('Something felt wrong?')) + `<form id="reportform" class="builder" novalidate><p style="font-weight:800">${L('Tell us. Only grown-ups at Flicky will see it, not your squad.')}</p>
  <div class="choices" role="radiogroup" aria-label="${esc(L('What happened'))}">${REPORT.map(([id, o]) => `<button type="button" class="choice" role="radio" aria-checked="false" aria-pressed="false" data-act="rpick" data-cat="${id}">${L(o)}</button>`).join('')}</div>
  <label>${L('Want to say more? (optional)')}<textarea name="more" maxlength="400"></textarea></label>
  <p class="note" id="rp-err" role="alert" hidden>${L('Pick what happened first.')}</p>
  <button class="btn btn-y btn-big" type="submit">${L('Send to a grown-up')}</button><p class="note">${L('You won’t get in trouble for telling us.')}</p></form>`);
ACT.rpick = el => { el.parentElement.querySelectorAll('.choice').forEach(b => { const on = b === el; b.setAttribute('aria-pressed', on); b.setAttribute('aria-checked', on); }); };
async function sendReport(form) {
  const cat = form.querySelector('.choice[aria-pressed="true"]')?.dataset.cat;
  if (!cat) { form.querySelector('#rp-err').hidden = false; return; }
  const btn = form.querySelector('[type="submit"]'); btn.disabled = true;
  try {
    await F.api.safety.childReport({ category: cat, text: form.elements.more.value });
    closeSheet();
    later(() => openSheet(sheetHead(`<div class="fl t4" style="width:64px;height:74px" aria-hidden="true">${window.FLICK.cheer}</div>`, L('Thank you for telling us')) + `<p style="font-size:18px">${L('A grown-up from Flicky will look at this today. You did the right thing.')}</p><button type="button" class="btn btn-y" data-close autofocus>${L('OK')}</button>`), 320);
  } catch (err) { btn.disabled = false; fail(err); }
}

/* ---------- recap ----------
   Shows the child's last live session (sessions.lastResult): Sparks, steps on the Ladder (1 = top), Face-offs and
   Character points. Results hold ids and first names only. */
let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const who = (id, cap) => {
  if (id === ME.id || id === 'me') return cap ? L('You') : L('you');
  const m = mate(id) || LAST?.ladder?.find(x => x.id === id);
  return m ? F.mateName(m) : L('Someone');
};
/* One shape for the recap, whichever kind of result it is. */
function recapData(x) {
  if (!x) return null;
  const faceoffs = x.faceoffs || (x.moves || []).filter(m => m.type === 'faceoff' || m.type === 'faceoffLost').map(m => ({ vsId: null, won: m.type === 'faceoff', challenger: m.type === 'faceoff' }));
  return { ...x, from: x.stepFrom ?? null, to: x.stepTo ?? null, faceoffs, faceoffsWon: faceoffs.filter(d => d.won).length, changed: !!(x.changedMind || x.after === 'changed'),
    mine: (x.moves || []).map(m => ({ type: m.type, from: m.from, to: m.to })), line: x.line || '', example: !!x.example, cp: x.characterPoints || {} };
}
const myMoveText = m => m.type === 'faceoff' ? L('You won a Face-off and moved up to {step}.', { step: stepText(m.to) }) : m.type === 'faceoffLost' || m.type === 'down' ? L('You moved down to {step}.', { step: stepText(m.to) }) : L('You moved up from {a} to {b}.', { a: stepText(m.from), b: stepText(m.to) });
const faceoffText = d => { const vs = d.vsId ? esc(who(d.vsId, true)) : L('someone'); return d.won ? L('You won your Face-off with {name}!', { name: vs }) : d.tie ? L('A tie with {name}. Nobody moved.', { name: vs }) : L('{name} won the Face-off this time.', { name: vs }); };
/* The four Character points, with the kid line for each (config.character names them; the words live here). */
const CHAR = [['honesty', '🔍', 'Honesty'], ['fairness', '⚖️', 'Fairness'], ['humility', '🌱', 'Humility'], ['kindness', '💛', 'Kindness']];
const CHAR_WHY = { honesty: 'Saying what you don’t know.', fairness: 'Giving the other side a real hearing.', humility: 'Changing your mind for a good reason.', kindness: 'Disagreeing without being unkind.' };
/* The XP shown is what the server awarded (sessions.claimRecap); before that, the same sum from config. Practice gives none. */
const recapXp = x => x.xpAwarded ?? (x.practice ? 0 : CFG.xp.recapBase + (x.earned || 0) * CFG.xp.recapPerZap);
/* The squad's Ladder after the session, by first name. */
const ladderCard = x => {
  if (!x.ladder?.length) return '';
  return `<div class="card"><h2 style="margin-bottom:10px">${L('The Ladder now')}</h2><ol class="lad-plan">${[...x.ladder].sort((a, b) => a.step - b.step).map(z => { const me = z.id === ME.id, m = mate(z.id) || { c: '#ddd' }; return `<li class="lp-row ${z.step === 1 ? 'top' : ''}"><span class="lp-l">${stepShort(z.step)}</span><span class="lp-kid ${me ? 'me' : ''}"><span class="av" style="--c:${esc(me ? ME.colour : m.c)}" aria-hidden="true">${esc(initial(me ? ME.firstName : F.mateName(z)))}</span><b>${me ? L('You') : esc(F.mateName(z))}</b></span></li>`; }).join('')}</ol></div>`;
};
const charCard = x => {
  const have = CHAR.filter(([k]) => x.cp[k] > 0);
  return `<div class="card"><h2 style="margin-bottom:10px">${L('Your Character points')}</h2>${have.length ? `<div style="display:flex;flex-direction:column;gap:10px">${have.map(([k, em, n]) => `<p class="got"><span class="em" aria-hidden="true">${em}</span><span><b>+${fmt.number(x.cp[k])} ${L(n)}</b> · ${L(CHAR_WHY[k])}</span></p>`).join('')}</div>` : `<p class="note">${L('None this time. Listen fully, be kind, and say when you’re not sure. Flick notices!')}</p>`}</div>`;
};
function recap() {
  const x = recapData(LAST);
  if (!x) return `<div class="recap">${say('think', NEW ? L('You haven’t been to a session yet. <b>Want a practice round?</b>') : L('No session to show yet. <b>Join your next session</b> and your results land here.'))}<a class="btn btn-y btn-big" href="${SESSION()}">${NEW ? L('Try a practice session') : L('Go to a session')}</a><a class="btn" href="#home">${L('Back home')}</a></div>`;
  const up = rank(x.to) < rank(x.from), unlocked = [];
  /* Badges this session helped finish (config.badges[].rule.kind says what counts). */
  const helped = { example: x.example, changedMind: x.changed, caught: x.caught > 0, character: CHAR.some(([k]) => x.cp[k] > 0), sessionsInARow: true };
  if (!x.practice) for (const b of BADGES) if (got(b) && helped[CFG.badges?.find(c => c.id === b.id)?.rule?.kind]) unlocked.push(b);
  const well = [];
  if (x.line || x.reasons) well.push(['💬', x.reasons > 1 ? L('You gave {n} reasons, not just answers.', { n: fmt.number(x.reasons) }) : L('You gave a reason, not just an answer.')]);
  if (x.example) well.push(['🔍', L('You backed it up with an example.')]);
  if ((x.earned || 0) >= CFG.scoring.meterFull) well.push(['⚡', L('You earned {sparks} with good thinking.', { sparks: sparks(x.earned) })]);
  if (x.caught) well.push(['🕵️', L('You caught Flick’s sneaky mistake!')]);
  if (x.voteId) well.push(['👂', L('You listened and voted for {name}’s reason.', { name: esc(who(x.voteId, true)) })]);
  if (x.changed) well.push(['🔄', L('You changed your mind for a good reason. That takes courage!')]);
  else if (x.after && x.after !== 'same') well.push(['🔄', L('You thought again after hearing others.')]);
  if (!well.length) well.push(['💛', L('You showed up and listened to your squad.')]);
  const lostFaceoff = x.faceoffs.some(d => !d.won);
  const tip = x.practice || !x.example ? L('Add a real example next time. It earns {sparks} and wins Face-offs.', { sparks: sparks(CFG.scoring.example, true) }) : lostFaceoff ? L('A reason with an example wins Face-offs. You’ve got this next time!') : L('Next time, try to catch Flick’s sneaky mistake in round 4!');
  return `<div class="recap">
    <div class="fl-big t4" aria-hidden="true">${window.FLICK.cheer}</div>
    <h1>${x.practice ? L('Practice done!') : up ? L('You moved up!') : cool() ? L('Session done.') : L('Brilliant thinking!')}</h1>
    ${stepCard(x)}
    ${recapCard(x)}
    <div class="xp-row">${simple() ? '' : `<div class="card"><b class="zap-n">+${fmt.number(x.earned || 0)} ⚡</b><span>${L('Sparks earned')}</span></div>`}<div class="card"><b>+${fmt.number(recapXp(x))}</b><span>${simple() ? '⭐' : L('XP')}</span></div><div class="card"><b>${fmt.number(x.faceoffsWon || 0)}</b><span>${x.faceoffsWon === 1 ? L('Face-off won') : L('Face-offs won')}</span></div></div>
    ${x.faceoffs.length ? `<div class="card faceoff-card"><span class="em" aria-hidden="true">⚔️</span><div class="grow"><span class="kicker">${x.faceoffs.length === 1 ? L('Face-off') : L('Face-offs')}</span>${x.faceoffs.map(d => `<p><b>${faceoffText(d)}</b></p>`).join('')}<p class="note">${x.faceoffs.some(d => d.won) ? L('Your reason got the most votes from the squad.') : L('You kept half your Sparks. A reason with a real example wins Face-offs.')}</p></div></div>` : ''}
    ${unlocked.map(b => `<div class="card badge-new"><span class="medal" style="--c:${esc(b.colour)}" aria-hidden="true">${esc(b.em)}</span><div><span class="kicker">${L('New badge!')}</span><h2>${esc(b.name)}</h2><p class="note">${esc(b.how)}</p></div></div>`).join('')}
    <div class="card"><h2 style="margin-bottom:12px">${L('What you did well')}</h2><div style="display:flex;flex-direction:column;gap:10px">${well.map(([e, t]) => `<p class="got"><span class="em" aria-hidden="true">${e}</span>${t}</p>`).join('')}</div></div>
    ${x.practice ? '' : charCard(x)}
    ${x.mine?.length ? `<div class="card"><h2 style="margin-bottom:10px">${L('Your moves')}</h2><ul class="moves">${x.mine.map(m => `<li><span aria-hidden="true">${m.type === 'faceoffLost' || m.type === 'down' ? '⤵' : '⤴'}</span>${esc(myMoveText(m))}</li>`).join('')}</ul></div>` : ''}
    ${ladderCard(x)}
    <div class="card">${say('idle', `<b>${L('Flick’s tip:')}</b> ${tip}`)}</div>
    ${NEW ? '' : `<div class="card"><div class="streak"><span class="flame" aria-hidden="true">🔥</span><div><b>${fmt.number(ME.streak || 0)}</b> <span class="muted">${L('sessions in a row!')}</span></div></div></div>`}
    <p class="note">${x.practice ? L('Your grown-up sees your step in your weekly report once your real sessions start.') : L('Your grown-up gets a short report each week. It shows your reasons and your step, not your chat.')}</p>
    <div class="row recap-btns"><a class="btn grow" href="#progress">${L('See my Season')}</a><a class="btn btn-y grow" href="#home">${L('Back home')}</a></div>
  </div>`;
}
function stepCard(x) {
  const up = rank(x.to) < rank(x.from), down = rank(x.to) > rank(x.from);
  return `<div class="card step-card ${up ? 'up' : ''}"><span class="step-emoji" aria-hidden="true">🪜</span><div class="grow"><span class="kicker">${x.practice ? L('Practice step') : L('Your step')}</span>
    <div class="step-move" aria-label="${esc(L('{from} to {to}', { from: stepName(x.from), to: stepName(x.to) }))}"><span class="step-big was">${stepShort(x.from)}</span><span class="arrow flip-rtl" aria-hidden="true">→</span><span class="step-big">${stepShort(x.to)}</span></div>
    <p class="note">${x.practice || x.ladderCounts === false ? L('Practice doesn’t count. Your real step stays the same.') : up ? L('You moved up to {step}! You start next session there.', { step: stepText(x.to) }) : down ? L('You’re on {step} for now. One good reason with an example can win it back.', { step: stepText(x.to) }) : L('You held {step}. Earn {n} ⚡ Sparks to move up.', { step: stepText(x.to), n: fmt.number(CFG.scoring.meterFull) })}</p></div></div>`;
}
/* The first time a result is opened: claim it once, add its XP, and refresh badges. */
async function claimRecap() {
  const x = LAST; if (!x) return;
  later(() => { confetti(); fanfare(); }, 250);
  if (x.claimed) return;
  try {
    /* The server claims the result and awards its XP once; a second call awards nothing (docs/api/student.md). */
    const c = await F.api.sessions.claimRecap(ME.id);
    x.claimed = true;
    if (c) { x.xpAwarded = c.xp; ME.xp = c.xpTotal; }
    BADGES = await F.api.practice.badges();
    if (state.page === 'recap') render();
  } catch (err) { fail(err); }
}

/* ---------- my Season ---------- */
function spark(pts, c, h = 54) {
  if (pts.length < 2) return '';
  const W = 300, max = 100, min = 30, x = i => 6 + i * (W - 12) / (pts.length - 1), y = v => 6 + (max - v) / (max - min) * (h - 12);
  return `<svg class="spark" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
/* The squad's Character over the weeks, compared only with itself (moved here from the Squad tab). */
const squadTrend = () => { const t = GOALS.squad; return SQUAD && t?.trend?.length > 1 ? `<section class="card"><div class="card-top"><h2>${L('{squad} is getting better', { squad: esc(SQUAD.name) })}</h2><span class="pill pill-g">${signed(t.trend.at(-1) - t.trend[0])}</span></div>${spark(t.trend, '#22b36b', 70)}<p class="note">${L('Our Character over {n} weeks. We only compare {squad} with {squad}.', { n: fmt.number(t.trend.length), squad: esc(SQUAD.name) })}</p></section>` : ''; };
/* For the youngest: a word instead of a number. */
const trendPill = (hist, now, cls) => `<span class="pill ${cls}">${hist.length && now > hist[0] ? L('Growing ↑') : L('Steady')}</span>`;
const signed = n => `${n >= 0 ? '+' : '−'}${fmt.number(Math.abs(n))}`;
function progress() {
  const { lv, into } = xpLevel(), xs = [0, -46, -70, -46, 0, 46, 70, 46, 0, -46, -70, 0], wk = ME.week || 1;
  const logic = HIST.weeks.map(w => w.logic), chr = HIST.weeks.map(w => w.character);
  return `<div class="wrap">
  <h1 style="font-size:clamp(30px,4vw,40px)">${L('My Season')}</h1>
  <section class="card"><div class="level"><span class="lv">${fmt.number(lv)}</span><div class="grow"><span class="kicker">${L('Level {n}', { n: fmt.number(lv) })}</span><h2>${lvName()}</h2><div class="row" style="margin-top:8px">${bar(into / perLevel() * 100, 'var(--y)')}<span class="note">${simple() ? L('{xp} ⭐ to level {n}', { xp: fmt.number(perLevel() - into), n: fmt.number(lv + 1) }) : L('{xp} XP to level {n}', { xp: fmt.number(perLevel() - into), n: fmt.number(lv + 1) })}</span></div></div></div></section>
  <section class="path-wrap" aria-label="${esc(L('{n}-week Season', { n: WEEKS() }))}"><div class="qh"><span>${world().em} ${L(world().n)}</span><span>${L('Week {n} / {total}', { n: fmt.number(wk), total: fmt.number(WEEKS()) })}</span></div>
    <div class="path">${Array.from({ length: WEEKS() }, (_, i) => { const w = i + 1, done = w < wk, now = w === wk, goal = w === WEEKS(); return `<button type="button" class="node ${done ? 'done' : now ? 'now' : 'lock'} ${goal ? 'goal' : ''}" style="--x:${xs[i % xs.length]}px" data-act="week" data-w="${w}" aria-label="${esc(done ? L('Week {n}, done', { n: w }) : now ? L('Week {n}, this week', { n: w }) : L('Week {n}, locked', { n: w }))}">${goal ? '🏆' : done ? '★' : now ? fmt.number(w) : '🔒'}${now ? `<span class="here t1">${window.FLICK.idle}</span><span class="lbl">${L('You are here')}</span>` : ''}</button>`; }).join('')}</div></section>
  ${NEW ? `<section class="card"><h2 style="margin-bottom:8px">🪜 ${L('My step')}</h2>${say('idle', L('You get your step on the Ladder at your first session. Then good reasons move you up!'))}</section>` : `<section class="card"><div class="step-card"><span class="step-big">${stepShort(myStep())}</span><div class="grow"><span class="kicker">🪜 ${L('My step')}</span><p><b>${stepName(myStep())}</b> <span class="note">${L('in the {squad} squad', { squad: esc(SQUAD?.name || '') })}</span></p></div><a class="btn btn-sm" href="#squad">${L('See the Ladder')}</a></div>
    ${stepHist()}
    <p class="note" style="margin-top:10px">${L('Good thinking earns Sparks: a reason {a}, a real example {b}. {n} ⚡ Sparks in a session move you up one step.', { a: sparks(CFG.scoring.reason, true), b: sparks(CFG.scoring.example, true), n: fmt.number(CFG.scoring.meterFull) })}</p></section>`}
  ${seasonTile()}
  <a class="card tile-btn" href="#mycards" style="text-decoration:none"><span class="big-ic" style="--c:#ffd9a0" aria-hidden="true">🃏</span><span class="grow"><b>${L('My cards')}</b><br><span class="note">${L('A card for every session you take part in.')}</span></span>${arrow}</a>
  ${NEW || ME.logic == null ? `<section class="card"><h2 style="margin-bottom:8px">${L('How my thinking is growing')}</h2>${say('idle', L('Your Logic and Character scores start at your first session. Then you can watch them grow!'))}</section>
  <section class="card"><h2 style="margin-bottom:12px">${L('My best reasons')}</h2><p class="note">${L('Reasons your squad votes for will show up here.')}</p></section>` : `<section class="card"><h2 style="margin-bottom:14px">${L('How my thinking is growing')}</h2><div class="grid2">
    <div class="skill"><div class="row">${simple() ? `<span class="grow"><b style="color:var(--blue)">${L('Logic')}</b></span>${trendPill(logic, ME.logic, 'pill-b')}` : `<span class="grow"><b style="color:var(--blue)">${fmt.number(ME.logic)}</b> ${L('Logic')}</span>${logic.length ? `<span class="pill pill-b">${signed(ME.logic - logic[0])}</span>` : ''}`}</div>${spark([...logic, ME.logic], '#3d7bff')}<p class="note">${L('Giving real reasons and spotting weak ones.')}</p></div>
    <div class="skill"><div class="row">${simple() ? `<span class="grow"><b style="color:var(--green)">${L('Character')}</b></span>${trendPill(chr, ME.character, 'pill-g')}` : `<span class="grow"><b style="color:var(--green)">${fmt.number(ME.character ?? 0)}</b> ${L('Character')}</span>${chr.length ? `<span class="pill pill-g">${signed((ME.character ?? 0) - chr[0])}</span>` : ''}`}</div>${spark([...chr, ME.character ?? 0], '#22b36b')}<p class="note">${L('Honesty, Fairness, Humility and Kindness.')}</p></div></div></section>
  ${squadTrend()}
  <section class="card"><h2 style="margin-bottom:12px">${L('My best reasons')}</h2>${HIST.best.length ? `<div class="quotes">${HIST.best.map(q => `<p class="quote">“${esc(q.text)}”<small>${L('Week {n} · {votes} votes from your squad', { n: fmt.number(q.week), votes: fmt.number(q.votes) })}</small></p>`).join('')}</div>` : `<p class="note">${L('Reasons your squad votes for will show up here.')}</p>`}</section>`}
  </div>`;
}
ACT.week = el => {
  const w = +el.dataset.w, wk = ME.week || 1, d = HIST.weeks.find(x => x.week === w);
  const title = L('Week {n}', { n: fmt.number(w) });
  if (NEW && w === 1) return openSheet(sheetHead(`<span class="medal" style="--c:var(--y);width:52px;height:52px;font-size:22px">${fmt.number(1)}</span>`, title) + `<p>${L('Your first question is a surprise. You’ll find out at your first session!')}</p><a class="btn btn-g" href="${PRACTICE_URL}" data-close>${L('Try a practice session')}</a>`);
  if (w > wk) return openSheet(sheetHead(`<span class="medal" style="--c:var(--soft);width:52px;height:52px;font-size:22px;box-shadow:none" aria-hidden="true">🔒</span>`, title) + `<p>${L('This question is a surprise. It unlocks when your squad gets there.')}</p><button type="button" class="btn btn-y" data-close>${L('OK')}</button>`);
  const now = w === wk, q = now ? NEXT[0]?.question : d?.question;
  openSheet(sheetHead(`<span class="medal" style="--c:var(--y);width:52px;height:52px;font-size:22px" aria-hidden="true">${now ? fmt.number(w) : '★'}</span>`, title) + `${q ? `<div class="qcard"><div class="qh">${esc(L(world().top))}</div><div class="qq" style="font-size:22px">${esc(q)}</div></div>` : ''}${simple() ? '' : `<div class="grid2"><div class="card flat"><span class="kicker">${L('Logic')}</span><h2 style="color:var(--blue)">${fmt.number((now ? ME.logic : d?.logic) ?? 0)}</h2></div><div class="card flat"><span class="kicker">${L('Character')}</span><h2 style="color:var(--green)">${fmt.number((now ? ME.character : d?.character) ?? 0)}</h2></div></div>`}${now && isOpen(NEXT_LIVE()) ? `<a class="btn btn-g" href="${SESSION()}" data-close>${L('Join this week’s session')}</a>` : ''}`);
};

/* ---------- practice ---------- */
const P = { mode: null, set: null, i: 0, tries: 0, modes: null };
function practice() {
  if (P.mode && P.set) {
    const z = P.set.puzzles[P.i % P.set.puzzles.length];
    return `<div class="wrap"><div class="row"><button type="button" class="icon-btn" data-act="pback" aria-label="${esc(L('Back to practice'))}"><span class="flip-rtl" style="display:inline-flex">${icon(I.back)}</span></button><h1 style="font-size:28px" class="grow">${esc(P.set.em)} ${esc(P.set.name)}</h1><span class="pill">${L('{n}/{goal} today', { n: fmt.number(ME.practiced || 0), goal: fmt.number(goal()) })}</span></div>
    <section class="card puzzle"><div class="qcard"><div class="qh">${esc(L(world().top))}</div><div class="qq" style="font-size:clamp(21px,3vw,26px)">${esc(z.q)}</div></div>
    <div class="opts">${z.options.map((o, i) => `<button type="button" class="choice" data-act="answer" data-i="${i}">${esc(o)}</button>`).join('')}</div>
    <div id="pfeed" aria-live="polite" style="margin-top:16px"></div></section></div>`;
  }
  if (!P.modes) { loadModes(); return `<div class="wrap"><h1 style="font-size:clamp(30px,4vw,40px)">${L('Practice with Flick')}</h1><p class="note">${L('Loading…')}</p></div>`; }
  return `<div class="wrap"><h1 style="font-size:clamp(30px,4vw,40px)">${L('Practice with Flick')}</h1>
  ${say('idle', L('Quick puzzles between sessions. I won’t give you answers, but I’ll give you <b>good questions</b>.'), true)}
  <section class="card"><div class="card-top"><h2>${L('Today')}</h2><span class="pill">${L('{n}/{goal}', { n: fmt.number(ME.practiced || 0), goal: fmt.number(goal()) })}</span></div>${todayDots()}</section>
  ${caseTile()}
  <div class="modes">${P.modes.map(m => `<button type="button" class="card tile-btn" data-act="mode" data-m="${esc(m.id)}"><span class="big-ic" style="--c:${esc(m.colour)}" aria-hidden="true">${esc(m.em)}</span><span class="grow"><b>${esc(m.name)}</b><br><span class="note">${esc(m.desc)}</span></span>${arrow}</button>`).join('')}</div></div>`;
}
async function loadModes() {
  try { const r = await F.api.practice.modes(); P.modes = r.modes; ME.practiced = r.practiced; ME.practiceStreak = r.streak; if (state.page === 'practice' && !P.mode) render(); } catch (err) { fail(err); }
}
ACT.mode = async el => {
  try { P.set = await F.api.practice.puzzles(el.dataset.m); P.mode = el.dataset.m; P.i = 0; P.tries = 0; render(); } catch (err) { fail(err); }
};
ACT.pback = () => { P.mode = null; P.set = null; render(); };
let answering = false;
ACT.answer = async el => {
  if (answering) return;
  const z = P.set.puzzles[P.i % P.set.puzzles.length], i = +el.dataset.i, f = $('#pfeed');
  answering = true;
  try {
    const r = await F.api.practice.answer(z.id, i);
    if (r.right) {
      el.classList.add('right'); document.querySelectorAll('.opts .choice').forEach(b => { b.disabled = true; });
      const was = ME.practiced; ME.xp = r.xpTotal; ME.practiced = r.practiced; if (r.streak != null) ME.practiceStreak = r.streak;
      ding(); if (r.xp) floatPts(el, `+${xpText(r.xp)}`); if (r.practiced >= r.goal && was < r.goal) { confetti(); fanfare(); }
      f.innerHTML = `${say('cheer', esc(r.why))}<button type="button" class="btn btn-y" style="margin-top:14px" data-act="pnext">${L('Next puzzle')} ${goArrow()}</button>`;
      renderShell();
      F.api.practice.badges().then(b => { BADGES = b; renderShell(); }, fail);
    } else {
      P.tries++; el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong'); boop();
      f.innerHTML = say('think', `${esc(r.hint)} <b>${L('Have another go!')}</b>`);
    }
  } catch (err) { fail(err); } finally { answering = false; }
};
ACT.pnext = () => { P.i++; P.tries = 0; render(); };

/* ---------- squad ----------
   The tab shows four things only: who the squad is, the Ladder, the squad goal and the next session. Stickers open in
   a sheet, the best reasons show one at a time, and the full schedule and catch-ups live on #sessions. The squad
   promises are read in the waiting room before every session (ladder/), and on this tab while there is no squad yet. */
const T = { to: null, st: null };
function squad() {
  if (!SQUAD) return `<div class="wrap"><section class="card">${say('think', L('We’re finding the right squad for you: kids your age who meet at a time that suits your family. Your grown-up will tell you when it’s ready!'))}</section>
  <section class="card"><h2 style="margin-bottom:12px">${L('Our squad promises')}</h2><ul class="promise">${(GOALS.promises || []).map(p => `<li>${esc(p)}</li>`).join('')}</ul></section><a class="btn btn-y" href="${PRACTICE_URL}">${L('Try a practice session')}</a></div>`;
  const days = (SQUAD.days || []).map(x => weekday(new Date(2026, 0, 4 + x), { weekday: 'short' })); // 4 Jan 2026 was a Sunday
  const t = GOALS.squad, mates = others(), n0 = NEXT_LIVE(), open = isOpen(n0);
  const stickerBtn = mates.length || STK.received.length ? `<button type="button" class="btn btn-sm crest-btn" data-act="stickers" aria-haspopup="dialog">${mates.length ? L('Send a sticker') : L('Stickers you got')}</button>` : '';
  return `<div class="wrap">
  <section class="card"><div class="crest"><svg class="shield" viewBox="0 0 84 94" aria-hidden="true"><path d="M42 4 78 16v30c0 22-15 38-36 44C21 84 6 68 6 46V16z" fill="${esc(SQUAD.colour)}" stroke="#172140" stroke-width="5"/><path d="M42 26l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#fff" stroke="#172140" stroke-width="3" stroke-linejoin="round"/></svg><div class="grow"><span class="kicker">${L('Your squad')}</span><h1 style="font-size:clamp(30px,4vw,40px)">${esc(SQUAD.name)}</h1><p class="note">${days.length && NEXT.length ? `${esc(fmt.list(days))} · ${esc(clock(NEXT[NEXT.length - 1].at))} · ${facText()}` : facText()}</p></div></div>${stickerBtn}</section>
  ${NEW ? `<section class="card"><h2 style="margin-bottom:14px">${L('Members')}</h2><div class="members">${MATES.map(m => `<div class="member">${av(m, 'av-lg')}<div><b>${m.me ? L('{name} (you)', { name: esc(name(m)) }) : esc(name(m))}</b><small>${(WORLDS[m.world] || WORLDS.creatures).em} ${L((WORLDS[m.world] || WORLDS.creatures).n)}</small></div></div>`).join('')}</div><p class="note" style="margin-top:14px">🪜 ${L('You get your step on the Ladder at your first session.')}</p></section>`
    : `<section class="card"><div class="card-top"><h2>🪜 ${L('The Ladder')}</h2>${open ? `<a class="btn btn-sm btn-g" href="${JOIN(n0)}">${L('Go to the session')}</a>` : ''}</div>${ladderPlan()}<p class="note" style="margin-top:12px">${L('Earn {n} ⚡ Sparks in a session or win a Face-off to move up a step. Nobody drops more than one step in a session. Your squad sees the Ladder, and your grown-up sees your step in your weekly report.', { n: fmt.number(CFG.scoring.meterFull) })}</p></section>`}
  ${!NEW && t ? `<section class="card"><div class="card-top"><h2>${L('Squad goal this week')}</h2><span class="pill">${L('{n}/{goal}', { n: fmt.number(t.done), goal: fmt.number(t.target) })}</span></div><p style="margin-bottom:10px">${esc(t.text)}</p>${bar(t.done / t.target * 100, 'var(--y)')}<p class="note" style="margin-top:8px">${t.target - t.done === 1 ? L('Just one more to go, {name}! Do it and {squad} unlocks {reward}.', { name: esc(ME.firstName), squad: esc(SQUAD.name), reward: esc(t.reward) }) : L('{n} more to go. Then {squad} unlocks {reward}.', { n: fmt.number(Math.max(0, t.target - t.done)), squad: esc(SQUAD.name), reward: esc(t.reward) })}</p></section>` : ''}
  ${nextLine()}
  ${highlightsCard()}
  </div>`;
}
/* The next session in one line: Join when the room is open, otherwise a way to the whole schedule. A missed session
   that can still be caught up adds one more line. */
function nextLine() {
  const n0 = NEXT_LIVE(), miss = MISSED.find(m => !m.done);
  return `<section class="card next-line"><div class="row"><span class="grow"><span class="kicker">${n0?.demo ? L('Demo session') : L('Next session')}</span><br><b>${n0 ? esc(sessWhen(n0.at)) : L('Your grown-up will tell you when.')}</b></span>${isOpen(n0) ? `<a class="btn btn-sm btn-g" href="${JOIN(n0)}">${L('Join')}</a>` : `<a class="btn btn-sm" href="#sessions">${L('All sessions')}</a>`}</div>
  ${miss ? `<div class="row next-miss"><span class="grow note">${L('You missed {day}’s session', { day: esc(weekday(miss.at)) })}</span><a class="btn btn-sm btn-g" href="${catchupUrl(miss.id)}">${L('Catch up')}</a></div>` : ''}</section>`;
}
/* Stickers: a sheet (Flicky.kids.modal: a dialog, focus kept inside, Esc closes) with send and the ones you got.
   Picking a name or a sticker updates the sheet in place, so focus stays on the button you pressed. */
function stickerSheet() {
  const kinds = STK.kinds, mates = others();
  if (!T.to || !mate(T.to)) T.to = mates[0]?.id || null;
  if (!T.st) T.st = kinds[0]?.id || null;
  const got = `${STK.received.length ? '' : `<p class="note">${L('None yet. Squadmates send stickers after sessions.')}</p>`}<div style="display:flex;flex-direction:column;gap:10px">${STK.received.map(r => { const k = kinds.find(x => x.id === r.sticker) || { em: '⭐', name: '' }, from = r.from ? { id: r.from.id, firstName: r.from.firstName, c: r.from.colour } : { firstName: null, c: '#c9c2a8' }; const days = Math.max(0, Math.round((Date.now() - r.at) / 864e5)); return `<div class="row">${av(from)}<span class="grow">${L('<b>{name}</b> sent you {em} <b>{sticker}</b>', { name: esc(F.mateName(from)), em: esc(k.em), sticker: esc(k.name) })}</span><span class="note">${days === 0 ? L('today') : days === 1 ? L('yesterday') : L('{n} days ago', { n: fmt.number(days) })}</span></div>`; }).join('')}</div>`;
  const send = mates.length ? `<p class="note" style="margin:6px 0 12px">${L('Tell a squadmate what they did well.')}</p>
    <div class="choices" style="margin-bottom:12px" role="group" aria-label="${esc(L('Send to'))}">${mates.map(m => `<button type="button" class="choice" data-act="to" data-id="${esc(m.id)}" aria-pressed="${T.to === m.id}">${esc(name(m))}</button>`).join('')}</div>
    <div class="stickers" role="group" aria-label="${esc(L('Stickers'))}">${kinds.map(k => `<button type="button" class="sticker" data-act="st" data-id="${esc(k.id)}" aria-pressed="${T.st === k.id}"><span class="em" aria-hidden="true">${esc(k.em)}</span>${esc(k.name)}</button>`).join('')}</div>
    <button type="button" class="btn btn-y" style="margin-top:14px;width:100%" data-act="sendst" id="st-send">${L('Send to {name}', { name: esc(T.to ? name(mate(T.to)) : '') })}</button>` : '';
  return sheetHead(`<span class="medal" style="--c:var(--y-soft);width:52px;height:52px;font-size:24px;box-shadow:none" aria-hidden="true">💌</span>`, mates.length ? L('Send a sticker') : L('Stickers you got')) + (mates.length ? `${send}<h3 class="st-h">${L('Stickers you got')}</h3>` : '') + got;
}
ACT.stickers = () => openSheet(stickerSheet());
const pressOne = el => el.parentElement.querySelectorAll(`[data-act="${el.dataset.act}"]`).forEach(b => b.setAttribute('aria-pressed', b === el));
ACT.to = el => { T.to = el.dataset.id; pressOne(el); const b = $('#st-send'); if (b) b.textContent = L('Send to {name}', { name: name(mate(T.to)) }); };
ACT.st = el => { T.st = el.dataset.id; pressOne(el); };
ACT.sendst = async el => {
  const k = STK.kinds.find(x => x.id === T.st), m = mate(T.to); if (!k || !m) return;
  el.disabled = true;
  try { await F.api.practice.sendSticker(m.id, k.id); ding(); floatPts(el, k.em); toast(L('{em} Sent to {name}!', { em: k.em, name: name(m) })); } catch (err) { fail(err); } finally { el.disabled = false; }
};

/* ---------- sessions (the squad's schedule and catch-ups) ---------- */
function sessions() {
  const back = subHead(L('Sessions'), '#squad');
  return `<div class="wrap">${back}
  <section class="card"><h2 style="margin-bottom:12px">${L('Coming up')}</h2>${NEXT.map((n, i) => `<div class="row" style="padding:8px 0;${i ? 'border-top:2px solid var(--soft)' : ''}"><span class="grow"><b>${esc(whenAt(n.at))}</b></span>${n.holiday ? `<span class="note">${L('Holiday')}</span>` : n.skipped ? `<span class="note">${L('Skipping this one')}</span>` : isOpen(n) ? `<a class="btn btn-sm btn-g" href="${JOIN(n)}">${L('Join')}</a>` : n.first ? `<span class="note">${L('First session')}</span>` : n.demo ? `<span class="note">${L('Demo session')}</span>` : `<span class="note">${L('Week {n}', { n: fmt.number(n.week) })}</span>`}</div>`).join('') || `<p class="note">${L('Your grown-up will tell you when.')}</p>`}</section>
  ${missedCard()}
  </div>`;
}

/* ---------- badges ---------- */
function badges() {
  const n = BADGES.filter(got).length, costs = CFG.costumes || {};
  return `<div class="wrap"><div class="row"><h1 style="font-size:clamp(30px,4vw,40px)" class="grow">${L('Badges')}</h1><span class="pill">${L('{n}/{goal}', { n: fmt.number(n), goal: fmt.number(BADGES.length) })}</span></div>
  <div class="badges">${BADGES.map(b => `<button type="button" class="badge ${got(b) ? '' : 'locked'}" data-act="badge" data-id="${esc(b.id)}"><span class="medal" style="--c:${esc(b.colour)}" aria-hidden="true">${esc(b.em)}</span>${esc(b.name)}${got(b) ? `<small>${L('Earned')} ✓</small>` : `<small>${L('{n}/{goal}', { n: fmt.number(b.have), goal: fmt.number(b.need) })}</small>${bar(b.have / b.need * 100, 'var(--green)')}`}</button>`).join('')}</div>
  <a class="card tile-btn" href="#cards" style="text-decoration:none"><span class="big-ic" style="--c:#ffd9a0" aria-hidden="true">🃏</span><span class="grow"><b>${L('Fallacy cards')}</b><br><span class="note">${L('Collect the sneaky tricks you spot in sessions.')}</span></span>${arrow}</a>
  <section class="card"><div class="card-top"><div><h2>${L('Flick’s outfits')}</h2><p class="note">${simple() ? L('Unlock outfits with ⭐. Your world changes how sessions look.') : L('Unlock outfits with XP. Your world changes how sessions look.')}</p></div><span class="pill">⭐ ${fmt.number(ME.xp)}</span></div>
  <div class="costumes">${Object.entries(costs).filter(([id]) => WORLDS[id]).map(([id, cost]) => { const open = ME.xp >= cost; return `<button type="button" class="costume" data-act="world" data-w="${id}" aria-pressed="${ME.world === id}" ${open ? '' : 'disabled'} style="${open ? '' : 'opacity:.55'}"><span style="font-size:40px" aria-hidden="true">${WORLDS[id].em}</span>${L(WORLDS[id].n)}<small class="note">${open ? (ME.world === id ? L('Wearing') : L('Tap to wear')) : `🔒 ${esc(xpText(cost))}`}</small></button>`; }).join('')}</div></section></div>`;
}
ACT.badge = el => { const b = badge(el.dataset.id); if (!b) return; openSheet(sheetHead(`<span class="medal" style="--c:${esc(b.colour)};width:60px;height:60px;font-size:28px" aria-hidden="true">${esc(b.em)}</span>`, esc(b.name)) + `<p style="font-size:18px">${esc(b.how)}</p>${got(b) ? `<p class="pill pill-g">${L('You earned this!')} 🎉</p>` : `<div class="row">${bar(b.have / b.need * 100, 'var(--green)')}<b>${L('{n}/{goal}', { n: fmt.number(b.have), goal: fmt.number(b.need) })}</b></div>`}<button type="button" class="btn btn-y" data-close>${L('Got it')}</button>`); };
const saveProfile = async (patch, undo) => {
  try { const r = await F.api.profile.update(patch); Object.assign(ME, r); return true; } catch (err) { if (undo) { undo(); render(); } fail(err); return false; }
};
ACT.world = async el => {
  const id = el.dataset.w, cost = (CFG.costumes || {})[id] ?? 0, old = { world: ME.world, costume: ME.costume };
  if (!WORLDS[id] || ME.xp < cost) return;
  ME.world = id; ME.costume = id; setWorld(id); render();
  if (await saveProfile({ world: id, costume: id }, () => { Object.assign(ME, old); setWorld(ME.world); })) { ding(); toast(`${world().em} ${L('World changed to {world}', { world: L(world().n) })}`); }
};

/* ---------- me ---------- */
function me() {
  const meM = MATES.find(m => m.me) || toMate(ME);
  return `<div class="wrap">
  <section class="card"><div class="row" style="gap:18px">${av({ ...meM, c: ME.colour }, 'av-lg')}<div class="grow"><h1 style="font-size:32px">${esc(ME.firstName)}</h1><p class="note">${[L('Age {n}', { n: fmt.number(ME.age) }), SQUAD ? L('{name} squad', { name: esc(SQUAD.name) }) : '', L('Level {n}', { n: fmt.number(xpLevel().lv) })].filter(Boolean).join(' · ')}</p></div></div>
    <div style="margin-top:16px"><span class="kicker">${L('My colour')}</span><div class="colors" style="margin-top:8px">${CFG.colours.map((c, i) => `<button type="button" style="--c:${esc(c)}" data-act="color" data-c="${esc(c)}" aria-pressed="${ME.colour === c}" aria-label="${esc(L('Colour {n}', { n: i + 1 }))}"></button>`).join('')}</div></div>
    <p class="note" style="margin-top:12px">${L('Your squad sees your first name, <b>{name}</b>, and your avatar. Never your surname or a photo.', { name: esc(ME.firstName) })}</p></section>
  <section class="card"><h2 style="margin-bottom:12px">${L('My world')}</h2><div class="worlds-pick">${Object.entries(WORLDS).map(([k, w]) => { const cost = (CFG.costumes || {})[k] ?? 0, open = ME.xp >= cost; return `<button type="button" class="wpick" style="--wb:${w.bg};--wf:${w.fg}${open ? '' : ';opacity:.55'}" data-act="world" data-w="${k}" aria-pressed="${ME.world === k}" ${open ? '' : 'disabled'}><span class="em" aria-hidden="true">${w.em}</span>${L(w.n)}</button>`; }).join('')}</div></section>
  <section class="card">
    <div class="set-row"><div class="grow"><b>${L('Look')}</b><small>${L('Picked for your age. You can change it.')}</small></div><div class="seg" role="group" aria-label="${esc(L('Look'))}"><button type="button" data-act="look" data-v="bright" aria-pressed="${ME.look === 'bright'}">${L('Bright')}</button><button type="button" data-act="look" data-v="cool" aria-pressed="${ME.look === 'cool'}">${L('Cool')}</button></div></div>
    <div class="set-row"><div class="grow"><b>${L('Language')}</b><small>${L('Pick the language for your app.')}</small></div><span data-lang-slot></span></div>
    <div class="set-row"><div class="grow"><b>${L('Sounds')}</b><small>${L('Little dings when you do well')}</small></div><button type="button" class="switch" role="switch" aria-checked="${ME.sound !== false}" aria-label="${esc(L('Sounds'))}" data-act="sound"></button></div>
  </section>
  <a class="card tile-btn" href="#badges" style="text-decoration:none"><span class="big-ic" style="--c:#e3d1ff" aria-hidden="true">🏅</span><span class="grow"><b>${L('My badges and outfits')}</b><br><span class="note">${L('{n}/{goal} earned', { n: fmt.number(BADGES.filter(got).length), goal: fmt.number(BADGES.length) })}</span></span>${arrow}</a>
  ${teen() ? `<a class="card tile-btn" href="#teens" style="text-decoration:none"><span class="big-ic" style="--c:#c9f0b0" aria-hidden="true">🎓</span><span class="grow"><b>${L('Certificate and portfolio')}</b><br><span class="note">${L('Your reasoning certificate and your best words.')}</span></span>${arrow}</a>
  <a class="card tile-btn" href="#juniors" style="text-decoration:none"><span class="big-ic" style="--c:#b9dcff" aria-hidden="true">🤝</span><span class="grow"><b>${L('Junior facilitator programme')}</b><br><span class="note">${L('Help a younger squad find good reasons.')}</span></span>${arrow}</a>` : ''}
  <section class="card help"><h2>${L('Something felt wrong?')}</h2><p style="margin:8px 0 14px">${L('If anyone was unkind, or something made you feel upset, tell us. A grown-up will check. You won’t get in trouble.')}</p><button type="button" class="btn btn-y" data-act="report">${L('Tell a grown-up')}</button></section>
  <section class="card flat"><h2 style="font-size:19px;margin-bottom:8px">${L('What my grown-up sees')}</h2><p class="note">${L('Your scores, your best reasons, your step on the Ladder and which sessions you came to. Not your session chat. They can also see everything on this screen.')}</p></section>
  <button type="button" class="btn" data-act="signout">${L('Sign out')}</button>
  ${F.mock ? `<div class="proto-bar"><span>${L('Prototype: made-up data')}</span><button type="button" data-act="proto" data-as="c_maya">${L('Play as the demo child (week 7)')}</button><button type="button" data-act="proto" data-as="c_leo">${L('Play as the older demo child')}</button><button type="button" data-act="proto" data-as="c_m19">${L('Play as a demo teen (15)')}</button><button type="button" data-act="pcheck">${L('Open the week-12 thinking check')}</button>${ME.squadId ? `<button type="button" data-act="pvote">${L('Close the question vote now')}</button>` : ''}${ME.squadId ? `<button type="button" data-act="demo">${L('Start a demo session now')}</button>` : ''}<button type="button" data-act="proto" data-as="reset">${L('Start over')}</button></div>` : ''}</div>`;
}
ACT.color = async el => { const old = ME.colour; ME.colour = el.dataset.c; const m = MATES.find(x => x.me); if (m) m.c = ME.colour; render(); await saveProfile({ colour: ME.colour }, () => { ME.colour = old; if (m) m.c = old; }); };
ACT.look = async el => { const old = ME.look; ME.look = el.dataset.v; render(); if (await saveProfile({ look: ME.look }, () => { ME.look = old; })) toast(ME.look === 'cool' ? L('Cool look on') : L('Bright look on')); };
ACT.sound = async () => { const old = ME.sound !== false; ME.sound = !old; render(); if (await saveProfile({ sound: ME.sound }, () => { ME.sound = old; }) && ME.sound) ding(); };
ACT.signout = async () => { try { await F.api.auth.signOut(); location.href = '../onboarding/#signin-kid'; } catch (err) { fail(err); } };
/* Prototype: open the week-12 thinking check, or close this week's question vote, for this child. */
ACT.pcheck = () => { if (!F.mock) return; F.mock.openCheck(ME.id, 12); location.hash = '#check'; location.reload(); };
ACT.pvote = () => { if (!F.mock) return; F.mock.closeVote(ME.squadId); location.hash = '#vote'; location.reload(); };
/* Prototype: a demo session for this child's squad that opens now and starts in a minute, so anyone can try joining. */
ACT.demo = () => {
  if (!F.mock) return;
  try { F.mock.demoSession(ME.squadId, { inMinutes: 1, minutes: 8 }); location.hash = '#home'; location.reload(); } catch (err) { fail(err); }
};
ACT.proto = async el => {
  if (!F.mock) return;
  try { if (el.dataset.as === 'reset') { F.mock.reset(); await F.api.auth.mockAs('c_maya'); } else await F.api.auth.mockAs(el.dataset.as); location.hash = '#home'; location.reload(); } catch (err) { fail(err); }
};

/* =====================================================================================================================
   Phases 5–7: question vote, reasoning check, season, fallacy cards, best reasons, catch-up, the weekly detective case,
   and for teens the certificate, portfolio and junior facilitator programme. Each lives on its own calm page with one
   main action; Home shows only the single most useful "next thing".
   ===================================================================================================================== */
const tzo = (tz, o) => (tz ? { ...o, timeZone: tz } : o);
const subHead = (title, back = '#home', kicker = '') => `<div class="row sub-head"><a class="icon-btn" href="${back}" aria-label="${esc(L('Back'))}"><span class="flip-rtl" style="display:inline-flex">${icon(I.back)}</span></a><div class="grow">${kicker ? `<span class="kicker">${kicker}</span>` : ''}<h1 tabindex="-1" data-focus>${title}</h1></div></div>`;
/* After a step changes inside a page, put focus on the new step's heading. */
const focusStep = () => requestAnimationFrame(() => document.querySelector('#view [data-focus]')?.focus({ preventScroll: false }));
const idKey = () => (window.crypto?.randomUUID ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`);
const regionName = code => { try { return new Intl.DisplayNames([F.i18n.locale], { type: 'region' }).of(code) || code; } catch (e) { return code; } };
const catchupUrl = id => `../ladder/?catchup=${encodeURIComponent(id)}&from=student`;

/* The one thing Home suggests next, most useful first. */
function nextThing() {
  if (CHECK.due) return { em: '🧠', c: '#e3d1ff', href: '#check', kicker: L('Thinking check'), title: CHECK.due.week === 1 ? L('A quick thinking check to start') : L('Your end-of-Season thinking check'), note: L('{n} short questions. No marks, just you and Flick.', { n: fmt.number(CHECK.due.items.length) }) };
  if (VOTE && !VOTE.closed && !VOTE.myVote) return { em: '🗳️', c: '#ffe08a', href: '#vote', kicker: L('Question vote'), title: L('Pick next week’s question'), note: L('Voting closes {when}.', { when: esc(whenAt(VOTE.closesAt)) }) };
  const miss = MISSED.find(m => !m.done);
  if (miss) return { em: '⏪', c: '#bfe8a6', href: catchupUrl(miss.id), kicker: L('Catch-up round'), title: L('You missed {day}’s session', { day: weekday(miss.at) }), note: L('Play it now with Flick. Your step on the Ladder stays safe.') };
  if (CASE && !CASE.done) return { em: '🔍', c: '#f3e6c4', href: '#case', kicker: L('This week’s case'), title: esc(CASE.title), note: L('Weigh the clues and crack the case.') };
  return null;
}
/* For the youngest (8–10), Home always has one next thing: a quick puzzle when nothing else is waiting. */
const warmUp = () => ({ em: '🧩', c: '#b9dcff', href: '#practice', kicker: L('Practice'), title: L('A quick puzzle with Flick'), note: L('Earn ⭐ and unlock outfits.') });
const nextThingCard = (always = false) => { const n = nextThing() || (always ? warmUp() : null); return n ? `<a class="card tile-btn next-thing" href="${n.href}" style="text-decoration:none"><span class="big-ic" style="--c:${esc(n.c)}" aria-hidden="true">${n.em}</span><span class="grow"><span class="kicker">${n.kicker}</span><br><b>${n.title}</b><br><span class="note">${n.note}</span></span>${arrow}</a>` : ''; };
/* 8–10: everything that isn't the next session or the next thing folds away under "More", one tap to open. */
const foldMore = html => simple() ? `<details class="card more-fold"><summary><span class="big-ic" style="--c:#e3d1ff" aria-hidden="true">✨</span><span class="grow"><b>${L('More things to do')}</b><br><span class="note">${L('Your step on the Ladder, streaks, goals and badges')}</span></span><span class="more-chev" aria-hidden="true">▾</span></summary><div class="more-in">${html}</div></details>` : html;
/* A small season line for Home and My Season. */
const seasonTile = () => SEASON ? `<a class="card tile-btn" href="#season" style="text-decoration:none"><span class="big-ic" style="--c:#c9f0b0" aria-hidden="true">🏁</span><span class="grow"><span class="kicker">${esc(SEASON.name) || L('Season')}</span><br><b>${SEASON.started ? L('Week {n} of {total}', { n: fmt.number(SEASON.week), total: fmt.number(SEASON.weeks) }) : L('Starts {date}', { date: esc(fmt.date(SEASON.from, tzo(SEASON.tz, { day: 'numeric', month: 'long' }))) })}</b>${SEASON.squad ? `<br><span class="note">${L('{name} squad: place {n} of {total}', { name: esc(SEASON.squad.name), n: fmt.number(SEASON.squad.rank), total: fmt.number(SEASON.squad.of) })}</span>` : ''}</span>${arrow}</a>` : '';

/* ---------- question vote ---------- */
function vote() {
  const back = subHead(L('Next week’s question'), '#home', L('Question vote'));
  if (!VOTE) return `<div class="wrap">${back}<section class="card">${say('think', L('There’s no vote this week. Your question will be a surprise!'))}</section></div>`;
  const when = whenAt(VOTE.closesAt);
  if (VOTE.closed) {
    const r = VRES?.closed ? VRES : null, max = Math.max(1, ...(r?.options || []).map(o => o.votes));
    return `<div class="wrap">${back}
    <section class="card">${say('cheer', L('The vote is closed. Your squad picked:'))}<div class="qcard" style="margin-top:12px"><div class="qq" style="font-size:22px">${esc(VOTE.winner?.text || '')}</div></div></section>
    ${r ? `<section class="card"><h2 style="margin-bottom:12px">${L('How the squad voted')}</h2><div class="vote-res">${r.options.map(o => `<div class="vote-line ${o.key === r.winner.key ? 'win' : ''}"><span class="grow">${esc(o.text)}</span><b>${o.votes === 1 ? L('1 vote') : L('{n} votes', { n: fmt.number(o.votes) })}</b>${bar(o.votes / max * 100, o.key === r.winner.key ? 'var(--green)' : 'var(--soft)')}</div>`).join('')}</div><p class="note" style="margin-top:10px">${L('Votes are secret. Nobody sees who voted for what.')}</p></section>` : ''}</div>`;
  }
  return `<div class="wrap">${back}
  ${say('idle', L('Which question should your squad argue about next week? <b>Pick one.</b>'), true)}
  <section class="card"><div class="choices vote-opts" role="radiogroup" aria-label="${esc(L('Next week’s question'))}">${VOTE.options.map(o => `<button type="button" class="choice" role="radio" aria-checked="${VOTE.myVote === o.key}" aria-pressed="${VOTE.myVote === o.key}" data-act="vote" data-key="${esc(o.key)}">${esc(o.text)}</button>`).join('')}</div>
  <p class="note" style="margin-top:12px">${VOTE.myVote ? L('Your vote is in. You can change it until {when}.', { when: esc(when) }) : L('You can change your vote until {when}.', { when: esc(when) })}</p>
  ${VRES && !VRES.closed ? `<p class="note">${VRES.total === 1 ? L('1 person in your squad has voted.') : L('{n} people in your squad have voted.', { n: fmt.number(VRES.total) })} ${L('Votes are secret.')}</p>` : ''}</section></div>`;
}
let voting = false;
ACT.vote = async el => {
  if (voting || !VOTE) return;
  voting = true;
  try {
    const r = await F.api.questions.vote(el.dataset.key);
    VOTE.myVote = r.myVote; VRES = await F.api.questions.result(VOTE.squadId);
    ding(); render(); toast(r.changed ? L('Vote changed') : L('Vote saved'));
  } catch (err) { fail(err); } finally { voting = false; }
};

/* ---------- reasoning check ---------- */
const CK = { i: -1, answers: {}, result: null, busy: false };
function check() {
  const back = subHead(L('Thinking check'), '#home');
  if (CK.result) return checkResult(back);
  const due = CHECK.due;
  if (!due) {
    const last = CHECK.done.at(-1);
    return `<div class="wrap">${back}<section class="card">${say('idle', last ? L('You did your thinking check on {date}. Nice one! The next one comes near the end of your Season.', { date: esc(fmt.date(last.at, { day: 'numeric', month: 'long' })) }) : L('Your thinking check comes in your first week and near the end of your Season.'))}</section><a class="btn" href="#home">${L('Back home')}</a></div>`;
  }
  if (CK.i < 0) return `<div class="wrap">${back}
    <section class="card">${say('idle', L('<b>{n} quick questions.</b> It’s not a test and there are no marks. It shows how your thinking grows.', { n: fmt.number(due.items.length) }), true)}
    <p class="note" style="margin:12px 0">${due.week === 1 ? L('You’ll do it again near the end of your Season, and see what got stronger.') : L('You did this in week 1. Let’s see what got stronger!')}</p>
    <button type="button" class="btn btn-y btn-big" data-act="ckgo">${L('Start')} ${goArrow()}</button></section></div>`;
  const it = due.items[CK.i], picked = CK.answers[it.id];
  return `<div class="wrap">${back}
    <section class="card puzzle"><div class="card-top"><span class="kicker">${L('Question {n} of {total}', { n: fmt.number(CK.i + 1), total: fmt.number(due.items.length) })}</span></div>
    <div class="qcard"><div class="qq" style="font-size:clamp(20px,3vw,24px)" tabindex="-1" data-focus>${esc(it.q)}</div></div>
    <div class="opts" role="radiogroup" aria-label="${esc(L('Your answer'))}">${it.options.map((o, i) => `<button type="button" class="choice" role="radio" aria-checked="${picked === i}" aria-pressed="${picked === i}" data-act="ckpick" data-i="${i}">${esc(o)}</button>`).join('')}</div>
    <div class="row" style="margin-top:16px">${CK.i > 0 ? `<button type="button" class="btn" data-act="ckback">${L('Back')}</button>` : ''}<button type="button" class="btn btn-y grow" data-act="cknext" ${picked == null || CK.busy ? 'disabled' : ''}>${CK.i === due.items.length - 1 ? L('Finish') : L('Next')}</button></div>
    <p class="note" id="ck-err" role="alert"></p></section></div>`;
}
function checkResult(back) {
  const r = CK.result, strong = r.parts.filter(p => p.got === p.of).map(p => p.name), next = r.parts.find(p => p.got < p.of);
  const grew = r.compare ? r.compare.parts.filter(p => p.to > p.from).map(p => p.name) : [];
  return `<div class="wrap">${back}
    <section class="card">${say('cheer', L('<b>All done. Thank you!</b> Here’s what Flick noticed.'))}</section>
    ${strong.length ? `<section class="card"><p class="got"><span class="em" aria-hidden="true">💪</span>${L('You’re great at: {list}.', { list: esc(fmt.list(strong)) })}</p></section>` : ''}
    ${grew.length ? `<section class="card"><p class="got"><span class="em" aria-hidden="true">🌱</span>${L('Since week 1 you got better at: {list}.', { list: esc(fmt.list(grew)) })}</p></section>` : r.compare ? `<section class="card"><p class="got"><span class="em" aria-hidden="true">🌱</span>${L('You kept your thinking strong all Season.')}</p></section>` : ''}
    ${next ? `<section class="card"><p class="got"><span class="em" aria-hidden="true">🎯</span>${L('Something to practise next: {part}.', { part: esc(next.name) })}</p><a class="btn btn-sm" href="#practice" style="margin-top:10px">${L('Practise with Flick')}</a></section>` : ''}
    <p class="note">${L('Your grown-up sees this in your report, so they can cheer you on.')}</p>
    <a class="btn btn-y" href="#home">${L('Back home')}</a></div>`;
}
ACT.ckgo = () => { CK.i = 0; render(); focusStep(); };
ACT.ckpick = el => { CK.answers[CHECK.due.items[CK.i].id] = +el.dataset.i; render(); focusStep(); };
ACT.ckback = () => { CK.i = Math.max(0, CK.i - 1); render(); focusStep(); };
ACT.cknext = async () => {
  const due = CHECK.due; if (!due || CK.busy) return;
  if (CK.i < due.items.length - 1) { CK.i++; render(); focusStep(); return; }
  CK.busy = true;
  try {
    CK.result = await F.api.reasoning.submit({ week: due.week, answers: CK.answers });
    CHECK = await F.api.reasoning.status(); fanfare(); confetti(40);
  } catch (err) { const e = $('#ck-err'); if (e) e.textContent = F.errorText(err); else fail(err); } finally { CK.busy = false; }
  render(); focusStep();
};

/* ---------- season ---------- */
function season() {
  const back = subHead(L('Season'), '#progress');
  if (!SEASON) return `<div class="wrap">${back}<section class="card">${say('idle', L('Seasons are coming soon: 12 weeks of squads thinking together, with a big finale at the end.'))}</section></div>`;
  const s = SEASON, dots = Array.from({ length: s.weeks }, (_, i) => `<i class="${i < s.week ? 'on' : ''}"></i>`).join('');
  return `<div class="wrap">${back}
  <section class="card"><span class="kicker">${esc(s.name)}</span><h2 style="margin:4px 0 12px">${s.started ? L('Week {n} of {total}', { n: fmt.number(s.week), total: fmt.number(s.weeks) }) : L('Starts {date}', { date: esc(fmt.date(s.from, tzo(s.tz, { day: 'numeric', month: 'long' }))) })}</h2><div class="season-dots" aria-hidden="true">${dots}</div>
  ${s.finale ? `<p class="note" style="margin-top:12px">🏆 ${s.finale.timed ? L('The finale is on {date} at {time}.', { date: esc(fmt.date(s.finale.at, tzo(s.tz, { weekday: 'long', day: 'numeric', month: 'long' }))), time: esc(fmt.clock(s.finale.at, TZ())) }) : L('The finale is on {date}.', { date: esc(fmt.date(s.finale.at, tzo(s.tz, { weekday: 'long', day: 'numeric', month: 'long' }))) })}</p>` : ''}</section>
  ${s.squad ? `<section class="card"><h2 style="margin-bottom:6px">${L('{name} squad', { name: esc(s.squad.name) })}</h2><p><b>${L('Place {n} of {total}', { n: fmt.number(s.squad.rank), total: fmt.number(s.squad.of) })}</b>${simple() ? '' : ` · <span class="note">${L('{n} points', { n: fmt.number(s.squad.points) })}</span>`}</p><p class="note" style="margin-top:6px">${L('Every good reason in your sessions helps your squad.')}</p></section>` : ''}
  ${s.top.length ? `<section class="card"><h2 style="margin-bottom:10px">${L('Top squads')}</h2><ol class="season-top">${s.top.map(t => `<li class="${t.mine ? 'mine' : ''}"><b>${fmt.number(t.rank)}</b><span class="grow">${esc(t.name)}${t.mine ? ` <span class="pill pill-g">${L('Your squad')}</span>` : ''}</span>${simple() ? '' : `<span class="note">${L('{n} points', { n: fmt.number(t.points) })}</span>`}</li>`).join('')}</ol></section>` : ''}
  ${s.places.map(p => `<section class="card flat"><p>${p.kind === 'city' ? L('{place} is place {n} of {total} cities.', { place: esc(p.name), n: fmt.number(p.rank), total: fmt.number(p.of) }) : L('{place} is place {n} of {total} countries.', { place: esc(regionName(p.name)), n: fmt.number(p.rank), total: fmt.number(p.of) })}</p></section>`).join('')}</div>`;
}

/* ---------- fallacy cards ---------- */
let CARDS = null;
function cards() {
  const back = subHead(L('Fallacy cards'), '#badges');
  if (!CARDS) { loadCards(); return `<div class="wrap">${back}<p class="note">${L('Loading…')}</p></div>`; }
  if (!CARDS.length) return `<div class="wrap">${back}<section class="card">${say('idle', L('Fallacy cards are coming soon. Spot a sneaky trick in a session to win one!'))}</section></div>`;
  const n = CARDS.filter(c => c.have).length;
  return `<div class="wrap">${back}
  <p class="note">${L('Spot a sneaky trick in an argument during a session, and you win its card. {n} of {total} collected.', { n: fmt.number(n), total: fmt.number(CARDS.length) })}</p>
  <div class="fcards">${CARDS.map(c => c.have ? `<article class="fcard"><span class="fcard-em" aria-hidden="true">${esc(c.em || '🃏')}</span><h2>${esc(c.kidName)}</h2>${c.name && c.name !== c.kidName ? `<small class="note">${esc(c.name)}</small>` : ''}${c.example ? `<p class="fcard-ex">“${esc(c.example)}”</p>` : ''}${c.count > 1 ? `<span class="pill">${L('×{n}', { n: fmt.number(c.count) })}</span>` : ''}</article>`
    : `<article class="fcard locked"><span class="fcard-em" aria-hidden="true">${c.em ? `<span class="sil">${esc(c.em)}</span>` : '?'}</span><h2>${L('Not found yet')}</h2><p class="note">${c.hint ? L('Hint: {hint}', { hint: esc(c.hint) }) : L('Catch this trick in a session to collect it.')}</p></article>`).join('')}</div></div>`;
}
async function loadCards() { try { CARDS = await F.api.fallacies.collection(); } catch (err) { CARDS = []; fail(err); } if (state.page === 'cards') render(); }

/* ---------- best reasons this week (highlights) ---------- */
/* One reason at a time, with Back and Next (they go round, and nothing moves by itself). A swipe on the reason does the same. */
const HLX = { i: 0 };
const hlItems = () => HL.flatMap(h => h.items).slice(0, 5);
const hlSlide = (items, i) => { const it = items[i]; return `<p class="quote">“<bdi>${esc(it.text)}</bdi>”<small>${it.mine ? L('You') : esc(F.mateName(it))}</small></p>`; };
const hlCount = (items, i) => L('{n} of {total}', { n: fmt.number(i + 1), total: fmt.number(items.length) });
const highlightsCard = () => {
  const items = hlItems();
  if (!items.length) return '';
  const i = HLX.i = Math.min(HLX.i, items.length - 1), more = items.length > 1;
  return `<section class="card hl-card" aria-labelledby="hl-h"><div class="card-top"><h2 id="hl-h">${L('Best reasons this week')}</h2>${more ? `<span class="pill" id="hl-n">${hlCount(items, i)}</span>` : ''}</div>
  <div class="hl-slide" id="hl-slide" aria-live="polite">${hlSlide(items, i)}</div>
  ${more ? `<div class="row hl-nav"><button type="button" class="btn btn-sm" data-act="hl" data-d="-1"><span class="flip-rtl" aria-hidden="true">‹</span> ${L('Back')}</button><button type="button" class="btn btn-sm btn-y" data-act="hl" data-d="1">${L('Next')} <span class="flip-rtl" aria-hidden="true">›</span></button></div>` : ''}
  <p class="note" style="margin-top:10px">${L('Picked by Flick and your squad. First names only.')}</p></section>`;
};
const hlGo = d => {
  const items = hlItems(), box = $('#hl-slide'); if (!box || items.length < 2) return;
  HLX.i = (HLX.i + d + items.length) % items.length;
  box.innerHTML = hlSlide(items, HLX.i); F.i18n.mount(box);
  const n = $('#hl-n'); if (n) n.textContent = hlCount(items, HLX.i);
};
ACT.hl = el => hlGo(+el.dataset.d);
/* Swipe: left goes to the next reason (right in Arabic), with a small threshold so a tap is never a swipe. */
let hlX = null;
document.addEventListener('pointerdown', e => { hlX = e.target.closest('#hl-slide') ? e.clientX : null; });
document.addEventListener('pointerup', e => {
  if (hlX == null) return; const dx = e.clientX - hlX; hlX = null;
  if (Math.abs(dx) < 40) return;
  hlGo((dx < 0) === (F.i18n.dir !== 'rtl') ? 1 : -1);
});
const missedCard = () => MISSED.length ? `<section class="card"><h2 style="margin-bottom:6px">${L('Missed a session?')}</h2><p class="note" style="margin-bottom:10px">${L('Play it as a catch-up round with Flick. Your step on the Ladder stays safe.')}</p>${MISSED.map((m, i) => `<div class="row" style="padding:8px 0;${i ? 'border-top:2px solid var(--soft)' : ''}"><span class="grow"><b>${esc(whenAt(m.at))}</b></span>${m.done ? `<span class="note">${L('Caught up ✓')}</span>` : `<a class="btn btn-sm btn-g" href="${catchupUrl(m.id)}">${L('Catch up')}</a>`}</div>`).join('')}</section>` : '';

/* ---------- weekly detective case ---------- */
const CS = { step: 0, trust: {}, links: {}, verdict: null, best: null, result: null, busy: false };
function detective() {
  const back = subHead(L('This week’s case'), '#practice', '🔍');
  if (!CASE) return `<div class="wrap">${back}<section class="card">${say('idle', L('No case this week. Check back soon, detective!'))}</section></div>`;
  const k = CASE, r = CS.result || k.done;
  if (r) return caseResultView(back, r);
  const n = k.clues.length, claimName = id => id === 'none' ? L('No one / nothing') : esc(k.claims.find(c => c.id === id)?.text || '');
  if (CS.step === 0) return `<div class="wrap">${back}
    <section class="card case-file"><span class="kicker">${L('Case file')}</span><h2 tabindex="-1" data-focus style="margin:4px 0 10px">${esc(k.title)}</h2><p style="font-size:18px">${esc(k.story)}</p>
    <h3 style="margin:16px 0 8px;font-size:18px">${L('What could it be?')}</h3><ul class="case-claims">${k.claims.map(c => `<li>${esc(c.text)}</li>`).join('')}</ul></section>
    ${say('idle', L('A good detective asks two things about every clue: <b>can we trust it?</b> And <b>what does it point to?</b>'))}
    <button type="button" class="btn btn-y btn-big" data-act="csgo">${L('Look at the clues')} ${goArrow()}</button></div>`;
  if (CS.step <= n) {
    const cl = k.clues[CS.step - 1], t = CS.trust[cl.id], l = CS.links[cl.id];
    return `<div class="wrap">${back}
    <section class="card case-file"><span class="kicker">${L('Clue {n} of {total}', { n: fmt.number(CS.step), total: fmt.number(n) })}</span><p class="case-clue" tabindex="-1" data-focus>${esc(cl.text)}</p></section>
    <section class="card"><h2 style="font-size:19px;margin-bottom:10px">${L('Can we trust this clue?')}</h2><div class="choices" role="radiogroup" aria-label="${esc(L('Can we trust this clue?'))}">
      <button type="button" class="choice" role="radio" aria-checked="${t === 'solid'}" aria-pressed="${t === 'solid'}" data-act="cstrust" data-v="solid">✅ ${L('Solid: anyone could check it')}</button>
      <button type="button" class="choice" role="radio" aria-checked="${t === 'shaky'}" aria-pressed="${t === 'shaky'}" data-act="cstrust" data-v="shaky">🤔 ${L('Shaky: a guess, or someone’s word')}</button></div>
    <h2 style="font-size:19px;margin:16px 0 10px">${L('What does it point to?')}</h2><div class="choices" role="radiogroup" aria-label="${esc(L('What does it point to?'))}">${[...k.claims.map(c => c.id), 'none'].map(id => `<button type="button" class="choice" role="radio" aria-checked="${l === id}" aria-pressed="${l === id}" data-act="cslink" data-v="${esc(id)}">${claimName(id)}</button>`).join('')}</div>
    <div class="row" style="margin-top:16px"><button type="button" class="btn" data-act="csback">${L('Back')}</button><button type="button" class="btn btn-y grow" data-act="csnext" ${t && l ? '' : 'disabled'}>${L('Next')}</button></div></section></div>`;
  }
  return `<div class="wrap">${back}
    <section class="card"><h2 tabindex="-1" data-focus style="font-size:21px;margin-bottom:10px">${L('What do you think happened?')}</h2><div class="choices" role="radiogroup" aria-label="${esc(L('What do you think happened?'))}">${k.claims.map(c => `<button type="button" class="choice" role="radio" aria-checked="${CS.verdict === c.id}" aria-pressed="${CS.verdict === c.id}" data-act="csverdict" data-v="${esc(c.id)}">${esc(c.text)}</button>`).join('')}</div>
    <h2 style="font-size:19px;margin:16px 0 10px">${L('Which clue is the strongest?')}</h2><div class="choices case-best" role="radiogroup" aria-label="${esc(L('Which clue is the strongest?'))}">${k.clues.map(c => `<button type="button" class="choice" role="radio" aria-checked="${CS.best === c.id}" aria-pressed="${CS.best === c.id}" data-act="csbest" data-v="${esc(c.id)}">${esc(c.text)}</button>`).join('')}</div>
    <div class="row" style="margin-top:16px"><button type="button" class="btn" data-act="csback">${L('Back')}</button><button type="button" class="btn btn-y grow" data-act="cssubmit" ${CS.verdict && CS.best && !CS.busy ? '' : 'disabled'}>${L('Close the case')}</button></div>
    <p class="note" id="cs-err" role="alert"></p></section></div>`;
}
function caseResultView(back, r) {
  const k = CASE, claim = id => id === 'none' ? L('No one / nothing') : esc(k.claims.find(c => c.id === id)?.text || '');
  return `<div class="wrap">${back}
  <section class="card">${say('cheer', r.verdict.right ? L('<b>Case closed!</b> You cracked it.') : L('<b>Good detective work!</b> This one was tricky.'))}
  <p style="margin-top:12px"><b>${L('What happened: {answer}', { answer: esc(r.verdict.text) })}</b></p><p class="note" style="margin-top:6px">${esc(r.explain)}</p>
  <p class="pill" style="margin-top:12px">+${esc(xpText(r.xp))}</p></section>
  <section class="card"><h2 style="margin-bottom:12px">${L('The clues')}</h2><ul class="case-marks">${r.clues.map(c => { const cl = k.clues.find(x => x.id === c.id); const ok = c.rightTrust && c.rightLink; return `<li class="${ok ? 'ok' : ''}"><span class="em" aria-hidden="true">${ok ? '✅' : '💡'}</span><div><p>${esc(cl?.text || '')}</p><p class="note">${c.trust === 'solid' ? L('Solid') : L('Shaky')} · ${L('Points to: {claim}', { claim: claim(c.points) })}${c.id === r.best.id ? ` · <b>${L('The strongest clue')}</b>` : ''}</p><p class="note">${esc(c.why)}</p></div></li>`; }).join('')}</ul></section>
  <p class="note">${L('A new case arrives every week.')}</p><a class="btn btn-y" href="#practice">${L('Back to practice')}</a></div>`;
}
ACT.csgo = () => { CS.step = 1; render(); focusStep(); };
ACT.cstrust = el => { CS.trust[CASE.clues[CS.step - 1].id] = el.dataset.v; render(); };
ACT.cslink = el => { CS.links[CASE.clues[CS.step - 1].id] = el.dataset.v; render(); };
ACT.csverdict = el => { CS.verdict = el.dataset.v; render(); };
ACT.csbest = el => { CS.best = el.dataset.v; render(); };
ACT.csback = () => { CS.step = Math.max(0, CS.step - 1); render(); focusStep(); };
ACT.csnext = () => { CS.step++; render(); focusStep(); };
ACT.cssubmit = async () => {
  if (CS.busy) return; CS.busy = true;
  try {
    const r = await F.api.cases.submit({ caseId: CASE.id, trust: CS.trust, links: CS.links, verdict: CS.verdict, best: CS.best });
    CS.result = r; CASE.done = r; if (r.xpTotal != null) ME.xp = r.xpTotal;
    if (r.verdict.right) { fanfare(); confetti(50); } else ding();
  } catch (err) { const e = $('#cs-err'); if (e) e.textContent = F.errorText(err); else fail(err); } finally { CS.busy = false; }
  render(); focusStep();
};
const caseTile = () => CASE ? `<a class="card tile-btn" href="#case" style="text-decoration:none"><span class="big-ic" style="--c:#f3e6c4" aria-hidden="true">🔍</span><span class="grow"><span class="kicker">${L('This week’s case')}</span><br><b>${esc(CASE.title)}</b><br><span class="note">${CASE.done ? L('Solved ✓ A new case comes next week.') : L('Weigh the clues and crack the case.')}</span></span>${arrow}</a>` : '';

/* ---------- teens: certificate, portfolio, junior facilitators ---------- */
let CERT = null, PORT = null, JAPPS = null, JKEY = null;
const REQ = { sessions: 'Sessions you came to', logic: 'Logic score', character: 'Character score', check: 'Thinking check growth' };
function teens() {
  if (!teen()) { location.replace('#me'); return ''; }
  const back = subHead(L('Certificate and portfolio'), '#me');
  if (!CERT || !PORT) { loadTeens(); return `<div class="wrap">${back}<p class="note">${L('Loading…')}</p></div>`; }
  const reqLine = r => {
    const pct = r.have == null ? 0 : Math.max(0, Math.min(100, r.have / Math.max(1, r.need) * 100));
    const val = r.id === 'check' ? (r.have == null ? L('After your end-of-Season check') : L('{n} better than week 1 (goal: {need})', { n: fmt.number(r.have), need: fmt.number(r.need) })) : L('{n} of {need}', { n: fmt.number(r.have ?? 0), need: fmt.number(r.need) });
    return `<li class="${r.met ? 'met' : ''}"><div class="row"><span class="grow"><b>${L(REQ[r.id] || r.id)}</b></span><span class="note">${r.met ? '✓ ' : ''}${val}</span></div>${bar(pct, r.met ? 'var(--green)' : 'var(--y)')}</li>`;
  };
  return `<div class="wrap">${back}
  <section class="card"><div class="card-top"><h2>🎓 ${L('Reasoning certificate')}</h2>${CERT.earned ? `<span class="pill pill-g">${L('Earned')}</span>` : ''}</div>
  ${CERT.earned ? `<p>${L('You earned the Flicky Reasoning Certificate. Reference {ref}.', { ref: `<bdi>${esc(CERT.ref)}</bdi>` })}</p><button type="button" class="btn btn-y" style="margin-top:12px" data-act="dlcert">${L('Download certificate')}</button>`
    : `<p class="note" style="margin-bottom:12px">${L('Meet all four goals to earn it.')}</p><ul class="reqs">${CERT.requirements.map(reqLine).join('')}</ul>`}</section>
  <section class="card"><div class="card-top"><h2>📁 ${L('My portfolio')}</h2></div><p class="note" style="margin-bottom:12px">${L('Your best reasons and debate turns, in your own words. Only you and your family see them.')}</p>
  ${PORT.best.length ? `<h3 class="pf-h">${L('Best reasons')}</h3><div class="quotes">${PORT.best.map(b => `<p class="quote">“<bdi>${esc(b.text)}</bdi>”<small>${L('Week {n} · {votes} votes from your squad', { n: fmt.number(b.week), votes: fmt.number(b.votes) })}</small></p>`).join('')}</div>` : ''}
  ${PORT.turns.length ? `<h3 class="pf-h">${L('Debate turns')}</h3><div class="quotes">${PORT.turns.map(t => `<p class="quote">“<bdi>${esc(t.text)}</bdi>”<small>${esc(turnName(t.kind))} · ${esc(t.question)}</small></p>`).join('')}</div>` : ''}
  ${!PORT.best.length && !PORT.turns.length ? `<p class="note">${L('Reasons your squad votes for will show up here.')}</p>` : `<button type="button" class="btn" style="margin-top:14px" data-act="dlport">${L('Download my portfolio')}</button>`}</section>
  <a class="card tile-btn" href="#juniors" style="text-decoration:none"><span class="big-ic" style="--c:#c9f0b0" aria-hidden="true">🤝</span><span class="grow"><b>${L('Junior facilitator programme')}</b><br><span class="note">${L('Help a younger squad find good reasons.')}</span></span>${arrow}</a></div>`;
}
const turnName = k => ({ opening: L('Opening'), rebuttal: L('Rebuttal'), closing: L('Closing') }[k] || L('Debate turn'));
async function loadTeens() {
  try { [CERT, PORT] = await Promise.all([F.api.teens.certificate(), F.api.teens.portfolio()]); } catch (err) { fail(err); CERT = CERT || { requirements: [], earned: false }; PORT = PORT || { best: [], turns: [] }; }
  if (state.page === 'teens') render();
}
/* Downloads a small HTML page built from the teen's own data (every value escaped). */
const download = (name, title, body) => {
  const html = `<!DOCTYPE html><html lang="${esc(F.i18n.lang)}" dir="${esc(F.i18n.dir)}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;line-height:1.5;color:#172140}h1{font-size:28px}blockquote{margin:12px 0;padding:10px 16px;border-inline-start:4px solid #ffc93c;background:#fffbf0}small{color:#5d6584}</style></head><body>${body}</body></html>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
ACT.dlcert = () => download(L('flicky-certificate.html'), L('Flicky Reasoning Certificate'), `<h1>${esc(L('Flicky Reasoning Certificate'))}</h1><p>${esc(L('Awarded to {name} for strong, fair reasoning.', { name: CERT.firstName || ME.firstName }))}</p><p><small>${esc(L('Reference {ref} · {date}', { ref: CERT.ref, date: fmt.date(CERT.at, { day: 'numeric', month: 'long', year: 'numeric' }) }))}</small></p>`);
ACT.dlport = () => download(L('flicky-portfolio.html'), L('{name}’s Flicky portfolio', { name: PORT.firstName || ME.firstName }),
  `<h1>${esc(L('{name}’s Flicky portfolio', { name: PORT.firstName || ME.firstName }))}</h1>${PORT.best.length ? `<h2>${esc(L('Best reasons'))}</h2>${PORT.best.map(b => `<blockquote>${esc(b.text)}<br><small>${esc(L('Week {n} · {votes} votes from your squad', { n: fmt.number(b.week), votes: fmt.number(b.votes) }))}</small></blockquote>`).join('')}` : ''}${PORT.turns.length ? `<h2>${esc(L('Debate turns'))}</h2>${PORT.turns.map(t => `<blockquote>${esc(t.text)}<br><small>${esc(turnName(t.kind))} · ${esc(t.question)}</small></blockquote>`).join('')}` : ''}${CERT?.earned ? `<p>${esc(L('Reasoning certificate: {ref}', { ref: CERT.ref }))}</p>` : ''}`);

const STRENGTH = { listening: 'Listening', explaining: 'Explaining things clearly', patience: 'Being patient', fairness: 'Being fair', encouraging: 'Cheering others on' };
const JSTATUS = { pending_parent: ['⏳', 'Waiting for your grown-up to say yes in their Flicky app.'], pending_staff: ['📨', 'Your grown-up said yes. The Flicky team will look at your application.'], approved: ['🎉', 'You’re in! The Flicky team will tell you which squad you’ll help.'], declined: ['💛', 'Not this time. You can keep growing and apply again.'], withdrawn: ['💛', 'This application was withdrawn.'] };
function juniors() {
  if (!teen()) { location.replace('#me'); return ''; }
  const back = subHead(L('Junior facilitator programme'), '#teens'), j = CFG.juniors || {};
  if (!JAPPS) { loadJuniors(); return `<div class="wrap">${back}<p class="note">${L('Loading…')}</p></div>`; }
  /* An open application shows its status. After a "not this time" (or a withdrawal) the teen can apply again,
     with the last answer shown above the form. */
  const open = JAPPS.find(a => !['declined', 'withdrawn'].includes(a.status)), last = open ? null : JAPPS[0] || null;
  const info = `<section class="card"><h2 style="margin-bottom:8px">${L('What is it?')}</h2><p>${L('Junior facilitators help a younger squad for about {h} hours a month: they welcome everyone, help kids find their reasons and cheer on good thinking. A grown-up facilitator is always in charge.', { h: fmt.number(j.hoursPerMonth || 2) })}</p>
  <ul class="promise" style="margin-top:12px">${j.bands?.length ? `<li>${esc(F.kids.bandText(j.bands, CFG))}</li>` : ''}<li>${L('After at least {n} sessions', { n: fmt.number(j.minSessions || 0) })}</li><li>${L('Your grown-up needs to say yes')}</li></ul></section>`;
  if (open) { const [em, txt] = JSTATUS[open.status] || ['📨', '']; return `<div class="wrap">${back}${info}<section class="card" aria-live="polite"><div class="card-top"><h2>${L('Your application')}</h2><span class="note"><bdi>${esc(open.ref)}</bdi></span></div><p class="got"><span class="em" aria-hidden="true">${em}</span>${L(txt)}</p></section></div>`; }
  JKEY = JKEY || idKey();
  const before = last ? (() => { const [em, txt] = JSTATUS[last.status] || ['💛', '']; return `<section class="card"><div class="card-top"><h2>${L('Your last application')}</h2><span class="note"><bdi>${esc(last.ref)}</bdi></span></div><p class="got"><span class="em" aria-hidden="true">${em}</span>${L(txt)}</p><p class="note" style="margin-top:8px">${L('You can apply again whenever you’re ready.')}</p></section>`; })() : '';
  return `<div class="wrap">${back}${info}${before}
  <form id="juniorform" class="card builder" novalidate><h2>${L('Apply')}</h2>
    <label>${L('Why would you like to help a younger squad?')}<textarea name="why" maxlength="${+j.whyMax || 600}" required aria-describedby="jf-err"></textarea></label>
    <fieldset class="jf-set"><legend>${L('What are you good at? Pick one or more.')}</legend>${(j.strengths || []).map(s => `<label class="check"><input type="checkbox" name="strengths" value="${esc(s)}"> ${L(STRENGTH[s] || s)}</label>`).join('')}</fieldset>
    <label class="check"><input type="checkbox" name="agree"> ${L('I’ll follow the squad promises and let the grown-up facilitator lead.')}</label>
    <p class="note" id="jf-err" role="alert"></p>
    <button class="btn btn-y btn-big" type="submit">${L('Send my application')}</button>
    <p class="note">${L('We’ll ask your grown-up to say yes in their Flicky app.')}</p></form></div>`;
}
async function loadJuniors() { try { JAPPS = await F.api.juniors.list(); } catch (err) { JAPPS = []; fail(err); } if (state.page === 'juniors') render(); }
const JERR = { why: 'Tell us a bit more about why (a full sentence or two).', strengths: 'Pick at least one thing you’re good at.', agree: 'Please tick the promise box.', sessions: 'Come to a few more sessions first, then apply.' };
async function sendJunior(form) {
  const err = form.querySelector('#jf-err'), btn = form.querySelector('[type="submit"]');
  err.textContent = ''; btn.disabled = true;
  try {
    const a = await F.api.juniors.apply({ why: form.elements.why.value, strengths: [...form.querySelectorAll('[name="strengths"]:checked')].map(x => x.value), agree: form.elements.agree.checked, key: JKEY });
    JAPPS = [a, ...JAPPS.filter(x => x.id !== a.id)]; JKEY = null; ding(); render(); focusStep();
  } catch (e) { btn.disabled = false; err.textContent = e.code === 'invalid' && JERR[e.field] ? L(JERR[e.field]) : F.errorText(e); }
}

/* ---------- my cards (collectible session cards) ----------
   One card for every session the child came to (F.api.cards.mine), in Season sets: the cards they have, then an empty
   place for each week still to come. Nothing is random, nothing is for sale, and missing a session locks nothing.
   Saving draws the card as a PNG (student/session-card.js). Sharing is the parent's choice ("Let {name} share cards");
   while it's off, "Send to my parent" puts the card in the parent app instead. */
let SC = null, scLoading = null;
const SCard = () => F.sessionCard;
function loadMyCards() {
  if (scLoading) return scLoading;
  scLoading = (async () => {
    try { SC = await F.api.cards.mine(); } catch (err) { if (!SC) SC = { cards: [], season: null, sharing: false, perWeek: 1 }; fail(err); }
    finally { scLoading = null; }
    if (['mycards', 'recap'].includes(state.page) && !document.body.classList.contains('sheet-open')) render();
  })();
  return scLoading;
}
const scById = id => SC?.cards.find(c => c.id === id);
function mycards() {
  const head = subHead(L('My cards'), '#progress');
  if (!SC) { loadMyCards(); return `<div class="wrap">${head}<p class="note">${L('Loading…')}</p></div>`; }
  const S = SC.season, inSeason = S ? SC.cards.filter(c => c.season?.id === S.id) : SC.cards, older = S ? SC.cards.filter(c => c.season?.id !== S.id) : [];
  const tiles = list => list.map(c => `<li>${SCard().html(c, { small: true, tag: 'button', attrs: `type="button" data-act="scard" data-id="${esc(c.id)}"` })}</li>`).join('');
  const slots = S ? Array.from({ length: Math.max(0, S.weeks - S.week) }, (_, i) => `<li>${SCard().slot(S.week + 1 + i)}</li>`).join('') : '';
  const count = inSeason.length === 1 ? L('1 card this Season') : L('{n} cards this Season', { n: fmt.number(inSeason.length) });
  return `<div class="wrap">${head}
  <section class="card">${say('idle', SC.cards.length ? L('You get one card for every session you take part in. Tap a card to see it big or save it.') : L('Take part in a session and your first card lands here.'))}</section>
  <section class="card"><div class="card-top"><h2>${S ? L('Season {n}', { n: fmt.number(S.no) }) : L('My cards')}</h2><span class="pill">${count}</span></div>
    ${S ? `<p class="note" style="margin-bottom:14px">${L('Week {n} of {total}. Missed a week? Your cards stay yours.', { n: fmt.number(S.week), total: fmt.number(S.weeks) })}</p>` : ''}
    <ul class="sc-grid">${tiles(inSeason)}${slots}</ul></section>
  ${older.length ? `<section class="card"><h2 style="margin-bottom:14px">${L('Earlier cards')}</h2><ul class="sc-grid">${tiles(older)}</ul></section>` : ''}
  </div>`;
}
/* The buttons under a card: save, and share or send to my parent. */
const scActs = c => `<div class="sc-acts"><button type="button" class="btn" data-act="scsave" data-id="${esc(c.id)}">${L('Save image')}</button>${SC?.sharing
  ? `<button type="button" class="btn btn-y" data-act="scshare" data-id="${esc(c.id)}">${L('Share')}</button>`
  : `<button type="button" class="btn btn-y" data-act="scsend" data-id="${esc(c.id)}" ${c.sentToParent ? 'disabled' : ''}>${c.sentToParent ? L('Sent to my parent ✓') : L('Send to my parent')}</button>`}</div>`;
/* The recap shows the card this session gave. */
function recapCard(x) {
  if (x.practice || !SC) return '';
  const c = SC.cards.find(k => k.sessionId === x.sessionId); if (!c) return '';
  return `<div class="card sc-recap"><span class="kicker">${L('Your new card')}</span>${SCard().html(c)}<div class="sc-acts"><a class="btn btn-y" href="#mycards">${L('See my cards')}</a></div></div>`;
}
ACT.scard = el => { const c = scById(el.dataset.id); if (!c) return; openSheet(sheetHead('', esc(SCard().numberText(c))) + `<div class="sc-recap">${SCard().html(c, { cls: 'sc-big' })}${scActs(c)}</div>`); };
ACT.scsave = async (el) => { const c = scById(el.dataset.id); if (!c) return; el.disabled = true; try { await SCard().save(c); toast(L('Card saved')); } catch (err) { fail(err); } finally { el.disabled = false; } };
ACT.scshare = async (el) => { const c = scById(el.dataset.id); if (!c) return; el.disabled = true; try { const r = await SCard().share(c); if (r === 'saved') toast(L('Card saved')); } catch (err) { fail(err); } finally { el.disabled = false; } };
ACT.scsend = async (el) => {
  const c = scById(el.dataset.id); if (!c) return; el.disabled = true;
  try { const out = await F.api.cards.sendToParent(c.id); c.sentToParent = out.sentToParent; el.textContent = L('Sent to my parent ✓'); toast(L('Sent! Your parent can see it in their app.')); }
  catch (err) { el.disabled = false; fail(err); }
};

/* ---------- render and routes ---------- */
const PAGES = { home, progress, practice, squad, badges, me, recap, vote, check, season, cards, mycards, sessions, case: detective, teens, juniors };
const TITLES = { home: 'Home', progress: 'My Season', practice: 'Practice', squad: 'Squad', mycards: 'My cards', sessions: 'Sessions', badges: 'Badges', me: 'Me', recap: 'Session done', vote: 'Question vote', check: 'Thinking check', season: 'Season', cards: 'Fallacy cards', case: 'This week’s case', teens: 'Certificate and portfolio', juniors: 'Junior facilitator programme' };
/* Sub-pages light up their parent tab. */
const TAB_OF = { vote: 'home', check: 'home', season: 'progress', mycards: 'progress', sessions: 'squad', cards: 'badges', case: 'practice', teens: 'me', juniors: 'me' };
function render() {
  document.body.classList.toggle('full', state.page === 'recap');
  renderShell();
  $('#view').innerHTML = PAGES[state.page]();
  F.i18n.mount();
  document.title = L('{page} · Flicky', { page: L(TITLES[state.page]) });
}
function route() {
  const p = location.hash.slice(1), prev = state.page;
  if (p === 'playground') { location.replace(SESSION()); return; } // the live session room
  if (p === 'journey') { location.replace('#progress'); return; } // old links
  state.page = PAGES[p] ? p : 'home';
  closeSheet();
  if (state.page !== 'practice') { P.mode = null; P.set = null; }
  /* Leaving a multi-step page resets it; a finished check or case keeps its result for this visit. */
  if (prev !== state.page) { if (prev === 'check' && !CK.result) Object.assign(CK, { i: -1, answers: {} }); if (prev === 'case' && !CS.result) Object.assign(CS, { step: 0, trust: {}, links: {}, verdict: null, best: null }); if (prev === 'teens' || prev === 'juniors') { CERT = PORT = JAPPS = null; } if (prev === 'cards') CARDS = null; }
  render(); scrollTo(0, 0);
  if (state.page === 'recap') claimRecap();
  if (state.page === 'recap' || state.page === 'mycards') loadMyCards();
  if (prev !== state.page) $('#view').focus({ preventScroll: true });
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-close]');
  if (!el || !ME) return;
  if (el.dataset.close !== undefined && !el.dataset.act) { if (el.tagName !== 'A') e.preventDefault(); closeSheet(); return; }
  if (ACT[el.dataset.act]) ACT[el.dataset.act](el, e);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'reportform') sendReport(e.target);
  if (e.target.id === 'juniorform') sendJunior(e.target);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.body.classList.contains('sheet-open')) closeSheet();
});

/* ---------- start ---------- */
let refreshing = null, refreshedAt = 0;
function refreshNext() {
  if (refreshing || Date.now() - refreshedAt < 5000) return refreshing;
  refreshedAt = Date.now();
  refreshing = (async () => {
    try {
      const tid = ME.squadId;
      const [next, last, lad] = await Promise.all([F.api.sessions.upcoming(), F.api.sessions.lastResult(ME.id).catch(() => LAST), tid ? F.api.sessions.ladder(tid).catch(() => null) : null]);
      NEXT = next || []; LAST = last;
      if (lad) LADDER = lad.map(ladderRow);
      if (['home', 'squad', 'progress', 'sessions'].includes(state.page) && !document.body.classList.contains('sheet-open')) render();
    } catch (err) { console.warn(err); }
    finally { refreshing = null; }
  })();
  return refreshing;
}
const safe = (p, fallback) => p.catch(err => { console.warn(err); return fallback; });
async function start() {
  const { session } = await F.boot({ app: 'student', roles: ['child'], signIn: '../onboarding/#signin-kid' });
  CFG = F.config;
  ME = await F.api.profile.get();
  ME.id = ME.id || session.childId;
  NEW = ME.logic == null;
  const tid = ME.squadId;
  const [squadRec, members, lad, next, hist, badgesList, stk, goals, last, ...extra] = await Promise.all([
    tid ? safe(F.api.squads.get(tid), null) : null,
    tid ? safe(F.api.squads.members(tid), []) : [],
    tid ? safe(F.api.sessions.ladder(tid), []) : [],
    safe(F.api.sessions.upcoming(), []),
    safe(F.api.sessions.history(), { weeks: [], best: [], attended: [] }),
    safe(F.api.practice.badges(), []),
    safe(F.api.practice.stickers(), { kinds: [], received: [] }),
    safe(F.api.practice.goals(), {}),
    safe(F.api.sessions.lastResult(ME.id), null),
    safe(F.api.reasoning.status(), { due: null, done: [] }),
    safe(F.api.seasons.mine(), null),
    tid ? safe(F.api.sessions.missed(), []) : [],
    tid ? safe(F.api.highlights.recent(), []) : [],
    safe(F.api.cases.current(), null),
    tid ? safe(F.api.questions.shortlist(tid), null) : null,
    safe(F.api.practice.modes(), null),
  ]);
  let modes;
  [CHECK, SEASON, MISSED, HL, CASE, VOTE, modes] = extra;
  if (modes) { P.modes = modes.modes; ME.practiced = modes.practiced; ME.practiceStreak = modes.streak; }
  if (VOTE) VRES = await safe(F.api.questions.result(tid), null);
  SQUAD = squadRec; NEXT = next; HIST = hist; BADGES = badgesList; STK = stk; GOALS = goals; LAST = last;
  LADDER = lad.map(ladderRow);
  const list = members.length ? members : [ME];
  MATES = list.map(c => toMate(c.id === ME.id ? ME : c));
  MATES.sort((a, b) => (b.me - a.me));
  setWorld(ME.world);
  addEventListener('hashchange', route);
  route();
  let wasOpen = isOpen(NEXT_LIVE());
  setInterval(() => {
    const c = document.querySelector('[data-count]'); if (c) c.textContent = countdown();
    const n = NEXT_LIVE();
    /* The next session is over: fetch the schedule (and the new result and the Ladder) again, so Home moves on to the next one. */
    if (n && Date.now() >= n.at + MINUTES(n) * 6e4 + CLOSES_AFTER()) { refreshNext(); return; }
    const nowOpen = isOpen(n);
    if (nowOpen !== wasOpen) { wasOpen = nowOpen; if (['home', 'squad', 'sessions'].includes(state.page) && !document.body.classList.contains('sheet-open')) render(); } // the room just opened (or closed)
  }, 1000);
  /* Coming back to the tab (for example from the Ladder) also refreshes it. */
  addEventListener('pageshow', e => { if (e.persisted) refreshNext(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshNext(); });
}
start().catch(err => {
  if (err?.code === 'signed_out') return; // boot is sending the visitor to sign in
  console.error(err);
  $('#view').innerHTML = `<div class="wrap"><section class="card">${say('think', esc(F.errorText(err)))}<button type="button" class="btn btn-y" id="retry">${esc(L('Try again'))}</button></section></div>`;
  $('#retry')?.addEventListener('click', () => location.reload());
});
})();
