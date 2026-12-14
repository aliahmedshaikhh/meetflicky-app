/* Flicky parent app. Every record comes from Flicky.api (today the mock backend; see docs/api/parent.md).
   Menu (six items): Home, Reports, Schedule, Messages, Safety, Account. Pages outside the menu sit under one of them
   (SUB): Progress and session cards under Reports, At home (the parent course) and family debate under Home, Plan &
   billing, Settings and Bring a friend under Account. The phone bar shows four items and a "more" sheet. */
(() => {
'use strict';
const F = window.Flicky;
const L = F.L, esc = F.esc, fmt = F.i18n.fmt;
const $ = (s, r = document) => r.querySelector(s);
const KID_KEY = 'flicky-parent-child';
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

/* ---------- data held for the shell (refreshed from the API) ---------- */
const D = { me: null, family: null, kids: [], squads: {}, threads: [], safety: [] };
let kidId = store.get(KID_KEY);
const KID = () => D.kids.find(k => k.id === kidId) || D.kids[0];
const cfg = () => F.config;
const squadOf = k => D.squads[k.squadId] || null;
const planCfg = p => cfg().plans[p] || Object.values(cfg().plans)[0];
const consentOk = () => D.family?.consent?.version === cfg().policy.version;

/* ---------- time: one formatter (parent/logic.js), always in the family's saved time zone (profile.tz) ---------- */
const PL = F.parentLogic;
const TZ = () => D.me?.tz || D.family?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const CLK = () => PL.clock(TZ());
const fd = (t, o) => CLK().date(t, o);
const ft = t => CLK().time(t);
const N = n => fmt.number(n);
/* A signed change (+5) kept left-to-right inside Arabic text. */
const UP = n => `<bdi dir="ltr">+${N(n)}</bdi>`;
/* Text written by people (reports, messages) keeps its own direction inside the page. */
const T = s => `<bdi>${esc(s)}</bdi>`;
const hourNow = () => CLK().hour(Date.now());
const dayKey = t => CLK().dayKey(t);
const place = () => { const z = TZ(); return z.includes('/') ? z.split('/').pop().replace(/_/g, ' ') : z; };
const gmt = () => { try { return new Intl.DateTimeFormat('en-US', { timeZone: TZ(), timeZoneName: 'shortOffset' }).formatToParts(Date.now()).find(p => p.type === 'timeZoneName').value; } catch (e) { return ''; } };
/* Weekly reports arrive on config.season.reportDay; reminders go config.notify.reminderMinutes before a session. */
const satAfter = t => PL.reportDayAfter(t, cfg(), TZ());
const REPORT_DAY = () => PL.weekdayName(cfg().season?.reportDay ?? 6);
const greet = () => { const h = hourNow(); return h < 12 ? L('Good morning, {name}', { name: D.me.firstName }) : h < 18 ? L('Good afternoon, {name}', { name: D.me.firstName }) : L('Good evening, {name}', { name: D.me.firstName }); };
const whenTxt = t => { const m = Math.round((t - Date.now()) / 6e4); if (t <= Date.now() || m <= 0) return L('happening now'); if (m < 60) return L('in {n} min', { n: N(m) }); if (dayKey(t) === dayKey(Date.now())) return L('today'); return fd(t, { weekday: 'long', day: 'numeric', month: 'short' }); };
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); if (m < 2) return L('just now'); if (m < 60) return L('{n} min ago', { n: N(m) }); const h = Math.round(m / 60); return h < 24 ? L('{n} h ago', { n: N(h) }) : L('{n} d ago', { n: N(Math.floor(h / 24)) }); };

/* ---------- helpers ---------- */
const icon = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  reports: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  progress: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  schedule: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  safety: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  billing: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  messages: '<path d="M4 5h16v11H9l-5 4z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  athome: '<path d="M12 20s-7-4.3-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4c0 5.3-7 9.6-7 9.6z"/>',
  invite: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M18 7v6M15 10h6"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
};
/* Nav labels are passed through L() when drawn. */
const NAV = [['home', 'Home', '#ffe08a'], ['reports', 'Reports', '#bfe8a6'], ['schedule', 'Schedule', '#ffc6b3'], ['messages', 'Messages', '#ffd1e0'], ['safety', 'Safety', '#d7f0e0'], ['account', 'Account', '#e3d1ff']];
const navL = n => ({ Home: L('Home'), Reports: L('Reports'), Schedule: L('Schedule'), Messages: L('Messages'), Safety: L('Safety'), Account: L('Account') })[n];
/* Pages that are not in the menu, and the menu item they belong to. Old links (#progress, #athome, #billing, #settings,
   #invite) still open their page; the menu shows where it now lives. */
const SUB = { progress: ['reports', 'Progress'], cards: ['reports', 'Session cards'], athome: ['home', 'At home'], debate: ['home', 'Family debate'], watch: ['schedule', 'Watching a session'], billing: ['account', 'Plan & billing'], settings: ['account', 'Settings'], invite: ['account', 'Bring a friend'] };
const subL = n => ({ Progress: L('Progress'), 'Session cards': L('Session cards'), 'At home': L('At home'), 'Family debate': L('Family debate'), 'Watching a session': L('Watching a session'), 'Plan & billing': L('Plan & billing'), Settings: L('Settings'), 'Bring a friend': L('Bring a friend') })[n];
/* Other names for a page, kept so old links land somewhere. */
const ALIAS = { friend: 'invite', plan: 'billing', course: 'athome' };
const PHONE = ['home', 'reports', 'schedule', 'messages'];
/* A link back to the menu item a page sits under. */
const backTo = (href, label) => `<a class="back-link" href="${href}"><span class="flip-rtl" aria-hidden="true">←</span> ${label}</a>`;
const ARROW = '<span class="go-arrow flip-rtl" aria-hidden="true">›</span>';
const av = (n, c, cls = '') => `<span class="av ${cls}" style="--c:${esc(c)}" aria-hidden="true">${esc(String(n || '?').split(' ').map(w => [...w][0] || '').join('').slice(0, 2))}</span>`;
const fl = (st = 'idle', size = 70) => `<div class="fl ${{ idle: 't1', think: 't2', cheer: 't4' }[st]}" style="width:${size}px;height:${Math.round(size * 1.16)}px;flex:none" aria-hidden="true">${window.FLICK?.[st] || ''}</div>`;
const fullName = u => [u?.firstName, u?.lastName].filter(Boolean).join(' ');
const CH = () => L('Character');
/* The four Character points (config.character.points when the server sends it). Names and meanings are translated here. */
const CHAR_PTS = () => (cfg().character?.points || ['honesty', 'fairness', 'humility', 'kindness']).map(x => typeof x === 'string' ? x : x.id);
const CHAR_L = () => ({ honesty: [L('Honesty'), L('Admitting what you don’t know'), '🙋'], fairness: [L('Fairness'), L('Giving the other side a real hearing'), '⚖️'], humility: [L('Humility'), L('Changing your mind for a good reason'), '🔄'], kindness: [L('Kindness'), L('Disagreeing without attacking the person'), '🤝'] });
let toastT;
const toast = msg => { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); };
const fail = e => { console.warn('[parent]', e); toast(F.errorText(e)); };
/* Calls a billing function from ../mock/account.js (another app's mock). If it isn't there yet, behave like a later-phase feature. */
const billing = (fn, ...a) => typeof F.api.billing?.[fn] === 'function' ? F.api.billing[fn](...a) : Promise.reject(new F.ApiError('unavailable'));
let lastFocus;
const openSheet = html => { lastFocus = document.activeElement; const s = $('.sheet'); s.innerHTML = html; document.body.classList.add('sheet-open'); requestAnimationFrame(() => (s.querySelector('[autofocus]') || s.querySelector('button'))?.focus()); };
const closeSheet = () => { if (!document.body.classList.contains('sheet-open')) return; document.body.classList.remove('sheet-open'); lastFocus?.focus?.(); };
const sheetHead = (left, title) => `<div class="sheet-head">${left}<h2 id="sheet-title">${title}</h2><button type="button" class="icon-btn" data-close aria-label="${L('Close')}">${icon(I.close)}</button></div>`;
const kidSwitch = () => D.kids.length < 2 ? '' : `<div class="kids" role="group" aria-label="${L('Choose a child')}">${D.kids.map(k => `<button type="button" class="kid" data-act="kid" data-id="${esc(k.id)}" aria-pressed="${k.id === KID().id}">${av(k.firstName, k.colour)}${esc(k.firstName)}</button>`).join('')}</div>`;
const pageHead = (title, sub, kids = true) => `<div class="page-h"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${kids ? kidSwitch() : ''}</div>`;
const squadTag = t => t ? `<span class="pill" style="background:color-mix(in srgb,${esc(t.colour)} 18%,white)"><span class="dotc" style="--c:${esc(t.colour)}"></span>${L('{name} squad', { name: esc(t.name) })}</span>` : '';
const withWhom = (t, s) => { const f = s?.facilitator || t?.facilitator; return f ? L('with {name}', { name: esc(f.firstName) }) : L('with Flick'); };
const dl = (name, text, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

/* ---------- live sessions: is the child's room open or running now? (sessions.liveStatus; own children only) ---------- */
const inWindow = s => PL.inWindow(s, cfg());
const liveOf = s => inWindow(s) ? F.api.sessions.liveStatus(s.id).catch(() => null) : Promise.resolve(null);
const ROUND_L = () => ({ stand: L('Take a stand'), reason: L('Give your reason'), faceoff: L('Face-off'), catch: L('Catch Flick'), rethink: L('Rethink') });
/* One line about the room for one child, or '' when there is nothing to say. */
const liveHtml = (lv, k) => {
  if (!lv || lv.status === 'none') return '';
  const me = lv.mine.find(x => x.childId === k.id), round = lv.roundName ? ROUND_L()[lv.roundName] : '';
  if (lv.status === 'live') return me?.online
    ? `<span class="live-dot" aria-hidden="true"></span><b>${L('Live now: {name} is in the session', { name: esc(k.firstName) })}</b>${round ? ` · ${round}` : ''}`
    : `<span class="live-dot" aria-hidden="true"></span><b>${L('Live now')}</b> · ${L('{name} hasn’t joined yet', { name: esc(k.firstName) })}`;
  if (lv.status === 'waiting') return me?.online ? `<b>${L('{name} is in the room, waiting to start', { name: esc(k.firstName) })}</b>` : `<b>${L('The room is open. {name} can join now.', { name: esc(k.firstName) })}</b>`;
  if (lv.status === 'ended') return `${L('Session finished.')} <a class="link" href="#schedule">${L('See attendance')}</a>`;
  return '';
};
const liveSlot = (s, k, lv) => `<p class="live-line" data-live="${esc(s.id)}" data-k="${esc(k.id)}" ${liveHtml(lv, k) ? '' : 'hidden'} aria-live="polite">${liveHtml(lv, k)}</p>`;
/* While a room is open, refresh the live lines every few seconds (and at once when another tab changes the room). */
const LIVE = { timer: 0 };
const watchLive = () => {
  clearInterval(LIVE.timer);
  const els = [...document.querySelectorAll('[data-live]')]; if (!els.length) return;
  const tick = async () => {
    for (const id of new Set(els.map(e => e.dataset.live))) {
      let lv = null; try { lv = await F.api.sessions.liveStatus(id); } catch (e) { continue; }
      document.querySelectorAll(`[data-live="${CSS.escape(id)}"]`).forEach(el => { const k = kidById(el.dataset.k); if (!k) return; const h = liveHtml(lv, k); if (el.innerHTML !== h) el.innerHTML = h; el.hidden = !h; });
    }
  };
  LIVE.tick = tick;
  LIVE.timer = setInterval(tick, 5000);
};
addEventListener('storage', e => { if (e.key?.startsWith('flicky-live:') && LIVE.tick && document.querySelector('[data-live]')) LIVE.tick(); });
const SKIP_L = () => ({ unwell: L('Unwell'), family: L('Family plans'), school: L('School clash'), other: L('Other') });

/* ---------- home ---------- */
/* The parent course's progress, or null when it isn't there. */
const courseOf = () => typeof F.api.course?.progress === 'function' ? F.api.course.progress().catch(() => null) : Promise.resolve(null);
/* Thinking together at home: tonight's question, then the family debate and the parent course (what used to be "At home"). */
const homeTogether = (k, q, kicker, course) => `<section class="card dinner">${q ? `<div class="row">${fl('think', 56)}<div class="grow"><span class="kicker">${kicker}</span><p class="q">${T(q)}</p></div></div><p class="note">${L('Ask {name}, then ask “why?”. Don’t give your answer first.', { name: esc(k.firstName) })}</p>` : `<span class="kicker">${L('At home')}</span>`}
  <div class="row" style="flex-wrap:wrap;margin-top:12px"><a class="btn btn-sm" href="#debate">${L('Start a family debate')}</a>${course?.total ? `<a class="btn btn-sm" href="#athome">${L('Parent course: {n} of {total} done', { n: N(course.count), total: N(course.total) })}</a>` : ''}</div></section>`;
/* One line for the week. When every number is still zero, it says what comes next instead. */
const weekLine = (k, prog, per) => {
  const att = prog.attendance.slice(-per).filter(Boolean).length, dC = (prog.character.at(-1) ?? 0) - (prog.character[0] ?? 0), dL = (prog.logic.at(-1) ?? 0) - (prog.logic[0] ?? 0);
  if (!att && !prog.streak && !dC && !dL) return `<p class="card week-line">${L('Nothing to count yet this week. {name}’s sessions and scores show here after their next session.', { name: esc(k.firstName) })}</p>`;
  const bits = [L('This week: {n} of {of} sessions', { n: N(att), of: N(per) })];
  if (prog.streak > 1) bits.push(L('{n} in a row', { n: N(prog.streak) }));
  if (dC || dL) bits.push(L('Since week 1: {c} Character, {l} Logic', { c: UP(dC), l: UP(dL) }));
  return `<p class="card week-line">${bits.join(' · ')}</p>`;
};
async function homeNew(k) {
  const [[next], course] = await Promise.all([F.api.sessions.upcoming(k.id, 1), courseOf()]), t = squadOf(k), fam = D.family, welcomed = !!k.welcomed || k.xp > 0;
  const steps = [
    [welcomed, L('{name} sets up with the family code', { name: esc(k.firstName) }), welcomed ? L('Done. Their squad is ready for them.') : L('On their tablet or computer: {link}', { link: `<bdi dir="ltr">${esc(cfg().links?.kids || '')}</bdi>` })],
    [false, L('First session'), next ? `${fd(next.at, { weekday: 'long', day: 'numeric', month: 'short' })} · ${ft(next.at)} · ${L('{name} squad', { name: esc(t?.name || '') })}` : L('We’ll email you when a time that suits you opens.')],
    [false, L('Your first weekly report'), next ? L('{date}, after their first sessions', { date: fd(satAfter(next.at), { weekday: 'long', day: 'numeric', month: 'short' }) }) : L('The {day} after their first session', { day: REPORT_DAY() })],
  ];
  const unread = D.threads.find(x => x.unread);
  return `<div class="wrap wide">
  ${pageHead(esc(greet()), L('Welcome to Flicky. Here’s what happens next.'))}
  ${fam.status === 'trial' ? `<section class="card needs"><div class="row" style="flex-wrap:wrap"><span style="font-size:28px" aria-hidden="true">🎁</span><div class="grow"><b>${fam.trialEnds ? L('Your free trial ends {date}', { date: fd(fam.trialEnds, { weekday: 'long', day: 'numeric', month: 'long' }) }) : L('Free until the day after your first session')}</b><p class="note">${L('Nothing is charged and nothing renews by itself. To carry on, choose a plan before then.')}</p></div><a class="btn btn-sm" href="../account/#trial">${L('Plan and billing')}</a></div></section>` : ''}
  ${next ? `<section class="card hero"><div class="card-top"><div><span class="kicker">${L('First session')}</span><h2>${esc(k.firstName)} · ${whenTxt(next.at)}</h2></div>${squadTag(t)}</div>
    <p>${fd(next.at, { weekday: 'long', day: 'numeric', month: 'long' })} · <b>${ft(next.at)}</b> ${L('your time ({place})', { place: esc(place()) })} · ${t?.facilitator ? L('with {name} and Flick', { name: esc(t.facilitator.firstName) }) : L('with Flick')}</p>
    ${inWindow(next) ? liveSlot(next, k, await liveOf(next)) : ''}
    <div class="row" style="margin-top:14px;flex-wrap:wrap"><button type="button" class="btn btn-sm" data-act="ics" data-k="${k.id}">${L('Add to calendar')}</button>${next.demo ? '' : `<button type="button" class="btn btn-sm" data-act="skip" data-k="${k.id}" data-date="${next.date}">${L('They can’t make it')}</button>`}</div></section>`
    : `<section class="card hero"><div class="row">${fl('think', 56)}<div class="grow"><span class="kicker">${L('Finding a time')}</span><h2>${L('We’re looking for a squad for {name}', { name: esc(k.firstName) })}</h2><p class="note">${L('We’ll email you as soon as a time that suits you opens. Usually within a week.')}</p></div></div></section>`}
  <section class="card"><h2 style="margin-bottom:12px">${L('Your first week')}</h2><ul class="skills-list">${steps.map(([done, tt, d]) => `<li><i class="${done ? 'ok' : 'grow-ic'}">${done ? '✓' : '○'}</i><div><b>${tt}</b><small>${d}</small></div></li>`).join('')}</ul></section>
  <div class="grid2"><section class="card" id="famcode"><span class="kicker">${L('Family code')}</span>${CODE.v ? `<p style="font-family:var(--display);font-size:34px;letter-spacing:.12em;margin:6px 0 4px"><bdi dir="ltr">${esc(CODE.v.slice(0, 3))} ${esc(CODE.v.slice(3))}</bdi></p><p class="note">${L('Your children type this to sign in. Keep it in the family.')}</p><button type="button" class="btn btn-sm" data-act="hidecode">${L('Hide code')}</button>`
    : `<p class="note" style="margin:6px 0 10px">${L('Your children type this to sign in. Keep it in the family.')}</p><button type="button" class="btn btn-sm btn-y" data-act="showcode">${L('Show the family code')}</button><p class="note" style="margin-top:8px">${L('We email you a code first, in case someone else uses this device.')}</p>`}</section>
  ${homeTogether(k, L('What’s something you changed your mind about this year?'), L('One question for tonight'), course)}</div>
  ${unread ? msgTile(unread) : ''}
  </div>`;
}
const msgTile = th => { const last = th.messages.at(-1); return `<a class="card tile-btn" href="#messages" style="text-decoration:none">${av(fullName(th.with), threadColour(th))}<span class="grow"><span class="kicker">${L('New message')}</span><br><b>${esc(fullName(th.with))}</b>: ${T((last?.text || '').slice(0, 80))}…</span>${ARROW}</a>`; };
const threadColour = th => th.with?.role === 'facilitator' ? '#ffd28a' : '#ffc93c';
async function home() {
  const k = KID();
  const [list, prog, sess, course] = await Promise.all([F.api.reports.list(k.id), F.api.reports.progress(k.id), F.api.sessions.upcoming(k.id, 1), courseOf()]);
  if (!list.length && !prog.attendance.length) return homeNew(k);
  const next = sess[0], r = list[0], dinner = list.find(x => x.dinner)?.dinner, t = squadOf(k), per = planCfg(prog.plan).perWeek;
  const [lv, ob, juniors] = await Promise.all([liveOf(next), inWindow(next) ? obsFor(k) : null, juniorsWaiting()]);
  const unread = D.threads.find(x => x.unread);
  return `<div class="wrap wide">
  ${pageHead(esc(greet()), L('Here’s how your children’s thinking is growing.'))}
  ${consentOk() ? '' : `<section class="card needs"><div class="row" style="flex-wrap:wrap"><span style="font-size:28px" aria-hidden="true">✍️</span><div class="grow"><b>${L('Your consent needs renewing')}</b><p class="note">${L('We updated our safety policy (v{version}). Please review it so {names} can keep joining sessions.', { version: esc(cfg().policy.version), names: esc(fmt.list(D.kids.map(x => x.firstName))) })}</p></div><a class="btn btn-y btn-sm" href="../account/#data">${L('Review and agree')}</a></div></section>`}
  ${juniors}
  ${weekLine(k, prog, per)}
  ${next ? `<section class="card hero"><div class="card-top"><div><span class="kicker">${L('Next session')}</span><h2>${esc(k.firstName)} · ${whenTxt(next.at)}</h2></div>${squadTag(t)}</div>
    <p>${fd(next.at, { weekday: 'long', day: 'numeric', month: 'long' })} · <b>${ft(next.at)}</b> ${L('your time ({place})', { place: esc(place()) })}${squadTime(next)} · ${withWhom(t, next)}${next.holiday ? ` · ${L('Holiday, no session')}` : next.skipped ? ` · ${L('Marked as missing')}` : ''}</p>
    ${inWindow(next) ? liveSlot(next, k, lv) : ''}
    <div class="row" style="margin-top:14px;flex-wrap:wrap">${watchBtn(next, k, lv, ob)}<button type="button" class="btn btn-sm" data-act="ics" data-k="${k.id}">${L('Add to calendar')}</button>${next.holiday || next.skipped || next.demo || lv?.status === 'live' || lv?.status === 'ended' ? '' : `<button type="button" class="btn btn-sm" data-act="skip" data-k="${k.id}" data-date="${next.date}">${L('They can’t make it')}</button>`}</div></section>` : ''}
  ${homeTogether(k, dinner, L('One question for dinner'), course)}
  ${r ? `<a class="card tile-btn" href="#reports" style="text-decoration:none"><span class="big-ic" style="--c:#bfe8a6" aria-hidden="true">📝</span><span class="grow"><span class="kicker">${L('Latest weekly report')} · ${fd(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><br><b>${r.bestReason ? `“${T(r.bestReason)}”` : T(r.question)}</b></span>${ARROW}</a>` : ''}
  ${unread ? msgTile(unread) : ''}
  </div>`;
}

/* Junior facilitators (Phase 7): a teen applies in their app; a parent says yes or no here, then staff decide. */
async function juniorsWaiting() {
  if (typeof F.api.juniors?.list !== 'function') return '';
  const list = (await F.api.juniors.list().catch(() => [])).filter(a => a.status === 'pending_parent'); if (!list.length) return '';
  const jc = cfg().juniors || {};
  return list.map(a => { const k = kidById(a.childId); if (!k) return '';
    return `<section class="card needs"><span class="kicker">${L('Junior facilitator')}</span><h2 style="margin:4px 0 8px">${L('{name} would like to help a younger squad', { name: esc(k.firstName) })}</h2>
      <p class="note">${L('Junior facilitators help run sessions for younger children, about {n} hours a month, with a trained facilitator in charge. Our team decides after you agree.', { n: N(jc.hoursPerMonth ?? 2) })}</p>
      ${a.why ? `<div class="note-from"><p><small>${L('In {name}’s words', { name: esc(k.firstName) })}</small>${T(a.why)}</p></div>` : ''}
      ${a.strengths?.length ? `<p class="note">${L('Good at: {list}', { list: esc(fmt.list(a.strengths.map(x => ({ listening: L('Listening'), explaining: L('Explaining'), patience: L('Patience'), fairness: L('Fairness'), encouraging: L('Encouraging others') })[x] || L(x)))) })}</p>` : ''}
      <div class="row" style="flex-wrap:wrap;margin-top:12px"><button type="button" class="btn btn-sm btn-y" data-act="junior" data-id="${esc(a.id)}" data-yes="1">${L('Yes, I agree')}</button><button type="button" class="btn btn-sm" data-act="junior" data-id="${esc(a.id)}" data-yes="">${L('Not now')}</button></div></section>`; }).join('');
}

/* ---------- reports ---------- */
/* Reports has two views: the weekly report and Progress (#progress, which used to be its own menu item). */
const repTabs = cur => `<nav class="seg rep-tabs" aria-label="${L('Reports')}"><a href="#reports" ${cur === 'reports' ? 'aria-current="page"' : ''}>${L('Weekly report')}</a><a href="#progress" ${cur === 'progress' ? 'aria-current="page"' : ''}>${L('Progress')}</a></nav>`;
/* One line under an earlier week: what they worked on and how the scores moved. */
const repRowNote = x => [x.workedOn && T(x.workedOn), x.logicDelta != null && `${UP(x.logicDelta)} ${L('Logic')}`, x.characterDelta != null && `${UP(x.characterDelta)} ${CH()}`, x.step && `🪜 ${stepShort(x.step.to)}`].filter(Boolean).join(' · ');
/* The Ladder: the squad's ranking. Step 1 is the top. A child drops at most one step a session. */
const stepName = n => +n === 1 ? L('the top step') : L('step {n}', { n: N(n) });
const stepShort = n => +n === 1 ? L('Top step') : L('Step {n}', { n: N(n) });
const stepLine = r => { const { from, to } = r.step, up = +to < +from, down = +to > +from;
  return `<div class="card flat row-line"><span class="row-badge ${+to === 1 ? 'front' : ''}" aria-hidden="true">${+to === 1 ? '★' : N(to)}</span><div class="grow"><span class="kicker">${L('The Ladder')}</span><p style="font-weight:900;font-size:18px;margin-top:2px">${up ? L('Moved up to {step}', { step: stepName(to) }) : down ? L('Now on {step}, from {from}', { step: stepName(to), from: stepName(from) }) : L('Held {step}', { step: stepName(to) })}</p>${r.stepWhy ? `<p class="note">${T(r.stepWhy)}</p>` : ''}</div></div>`; };
/* Character this week: the points Flick and the facilitator gave, and one moment worth telling the family about. */
const charBlock = (k, r) => {
  const pts = r.character, hl = r.characterHighlight, CL = CHAR_L(); if (!pts && !hl) return '';
  const chips = pts ? `<ul class="char-pts" aria-label="${L('Character points this week')}">${CHAR_PTS().map(id => `<li class="${pts[id] ? 'on' : ''}"><span aria-hidden="true">${CL[id]?.[2] || ''}</span><b>${esc(CL[id]?.[0] || id)}</b><em>${N(pts[id] || 0)}</em></li>`).join('')}</ul>` : '';
  const h = hl ? `<div class="note-from char-hl"><span class="big-ic" style="--c:#c9f0d6" aria-hidden="true">${CL[hl.point]?.[2] || '⭐'}</span><p><small>${L('Character highlight: {point}', { point: esc(CL[hl.point]?.[0] || '') })}</small>${T(hl.text)}</p></div>` : '';
  return `<div><span class="kicker">${L('Character this week')}</span>${chips}${h}</div>`;
};
function reportBody(k, r, prog) {
  const per = planCfg(prog.plan).perWeek;
  return `<div class="report">
    <div class="r-top">${av(k.firstName, k.colour, 'av-lg')}<div class="grow"><span class="kicker">${L('Week {n}', { n: N(r.week) })} · ${fd(r.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span><h2>${L('{name}’s week', { name: esc(k.firstName) })}</h2><p class="note">${r.attended != null ? `${L('{n}/{of} sessions', { n: N(r.attended), of: N(per) })} · ` : ''}${L('Question: {q}', { q: T(r.question) })}</p></div></div>
    ${r.logicDelta == null ? '' : `<div class="delta"><div class="card flat"><span class="kicker">${L('Logic')}</span><br><b style="color:var(--blue)">${N(prog.logic[r.week - 1] ?? prog.logic.at(-1) ?? 0)}</b><em>${UP(r.logicDelta)}</em></div><div class="card flat"><span class="kicker">${CH()}</span><br><b style="color:var(--green)">${N(prog.character[r.week - 1] ?? prog.character.at(-1) ?? 0)}</b><em>${UP(r.characterDelta)}</em></div></div>`}
    ${r.step ? stepLine(r) : ''}
    ${r.workedOn ? `<div><span class="kicker">${L('What they worked on')}</span><p style="font-weight:900;font-size:18px;margin-top:4px">${T(r.workedOn)}</p></div>` : ''}
    ${r.bestReason ? `<div><span class="kicker">${L('Their best reason this week')}</span><p class="quote-big" style="margin-top:8px">“${T(r.bestReason)}”</p><button type="button" class="btn btn-sm" style="margin-top:10px" data-act="card" data-report="${esc(r.id)}">${L('Make a card to share')}</button></div>` : ''}
    ${charBlock(k, r)}
    ${r.flickNote ? `<div class="note-from">${fl('idle', 40)}<p><small>${L('Flick')}</small>${T(r.flickNote)}</p></div>` : ''}
    ${r.facilitatorNote && r.facilitator ? `<div class="note-from">${av(fullName(r.facilitator), '#ffd28a')}<p><small>${esc(fullName(r.facilitator))}</small>${T(r.facilitatorNote)}</p></div>` : ''}
    ${r.dinner ? `<div class="card dinner flat"><span class="kicker">${L('One question for dinner')}</span><p class="q">${T(r.dinner)}</p></div>` : ''}
    <div class="lock-note"><span aria-hidden="true">🔒</span> <span>${L('You see {name}’s reasons and scores, not the session chat. If anything happens that affects their safety, you’ll see what was said under Safety.', { name: esc(k.firstName) })}</span></div>
    <p class="note">${L('How does Flick decide the Sparks?')} <a class="link" href="../about/everything.html">${L('How Flick scores')}</a></p>
    <div class="row" style="flex-wrap:wrap"><button type="button" class="btn btn-sm" data-act="dl" data-id="${esc(r.id)}" data-week="${r.week}">${L('Download')}</button><button type="button" class="btn btn-sm" data-act="share">${L('Share with family')}</button></div>
  </div>`;
}
async function reports() {
  const k = KID(), [list, prog] = await Promise.all([F.api.reports.list(k.id), F.api.reports.progress(k.id)]), r = list[0];
  if (!r) {
    const [next] = await F.api.sessions.upcoming(k.id, 1);
    const items = [L('Their best reason of the week, in their own words'), L('Their Logic and Character scores, week by week'), L('A Character highlight: a moment of honesty, fairness, humility or kindness'), L('Their step on the Ladder, and whether it moved'), L('What they worked on, and Flick’s next step for them'), L('One question to ask them at dinner')];
    return `<div class="wrap wide">${pageHead(L('Reports'), L('A new one every {day} morning.', { day: REPORT_DAY() }))}${repTabs('reports')}
  <section class="card hero"><div class="row" style="align-items:flex-start">${fl('think', 64)}<div class="grow"><h2>${next ? L('{name}’s first report: {date}', { name: esc(k.firstName), date: fd(satAfter(next.at), { weekday: 'long', day: 'numeric', month: 'long' }) }) : L('{name}’s first report comes after their first session', { name: esc(k.firstName) })}</h2><p class="note" style="margin-top:6px">${L('Every {day} you’ll get:', { day: REPORT_DAY() })}</p></div></div>
  <ul class="skills-list" style="margin-top:14px">${items.map(x => `<li><i class="ok">✓</i><div><b>${x}</b></div></li>`).join('')}</ul>
  <div class="lock-note" style="margin-top:14px"><span aria-hidden="true">🔒</span> <span>${L('You’ll see {name}’s reasons and scores, not the session chat. If anything happens that affects their safety, you’ll see what was said under Safety.', { name: esc(k.firstName) })}</span></div></section></div>`;
  }
  const sums = await F.api.reports.sessionSummaries(k.id).catch(() => []), older = list.slice(1);
  /* Only the latest week is open. Earlier weeks are rows; each opens on its own, in the sheet. */
  return `<div class="wrap wide">${pageHead(L('Reports'), L('A new one every {day} morning.', { day: REPORT_DAY() }))}${repTabs('reports')}
  <section class="card hero">${reportBody(k, r, prog)}</section>
  ${older.length ? `<section class="card"><h2 style="margin-bottom:6px">${L('Earlier weeks')}</h2><div class="r-list">${older.map(x => `<button type="button" class="r-item" data-act="openr" data-id="${esc(x.id)}"><span class="date"><b>${fd(x.date, { day: 'numeric' })}</b><small>${fd(x.date, { month: 'short' })}</small></span><span class="grow"><b>${L('Week {n}: {q}', { n: N(x.week), q: T(x.question) })}</b><br><span class="note">${repRowNote(x)}</span></span>${ARROW}</button>`).join('')}</div></section>` : ''}
  ${summariesCard(k, sums)}</div>`;
}

/* Reasoning check (week 1 and week 12; the children's app runs it and serves reasoning.results, mock/student.js).
   The weeks come from config.reasoningCheck.checks. */
const reasoningOf = k => typeof F.api.reasoning?.results === 'function' ? F.api.reasoning.results(k.id).then(r => {
  const weeks = (cfg().reasoningCheck?.checks || [{ week: 1 }, { week: cfg().season?.weeks ?? 12 }]).map(x => x.week), checks = [...(r.checks || [])].sort((a, b) => a.week - b.week);
  const next = weeks.find(w => !checks.some(c => c.week === w));
  return { checks, compare: r.compare || null, weeks, next: next == null ? null : { week: next } };
}).catch(() => null) : Promise.resolve(null);
const partL = p => esc(p.name || L(cfg().reasoningCheck?.parts?.find(x => x.id === p.id)?.name || p.id));   /* the server sends names already translated */
function checkCard(k, chk) {
  if (!chk) return '';
  const first = chk.checks[0], last = chk.weeks?.at(-1) ?? cfg().season?.weeks ?? 12, cmp = chk.compare;
  const head = `<div class="card-top"><h2>${L('Reasoning check')}</h2>${cmp ? `<span class="pill pill-g">${L('Week {a} and week {b}', { a: N(cmp.from.week), b: N(cmp.to.week) })}</span>` : ''}</div>`;
  if (!first) return `<section class="card">${head}<p class="note">${L('{name} does a short reasoning check in week {a} and week {b}, so you can see how their thinking grows.', { name: esc(k.firstName), a: N(chk.weeks?.[0] ?? 1), b: N(last) })}</p></section>`;
  if (!cmp) return `<section class="card">${head}<p>${L('Week {n}: {score} out of {of}', { n: N(first.week), score: N(first.score), of: N(first.outOf) })}</p>
    <ul class="skills-list" style="margin-top:10px">${first.parts.map(p => `<li><i class="${p.got >= p.of ? 'ok' : 'grow-ic'}" aria-hidden="true">${p.got >= p.of ? '✓' : '↗'}</i><div><b>${partL(p)}</b><small>${L('{got} of {of}', { got: N(p.got), of: N(p.of) })}</small></div></li>`).join('')}</ul>
    <p class="note" style="margin-top:10px">${chk.next ? L('The same check comes back in week {n}, so you can compare.', { n: N(chk.next.week) }) : ''}</p></section>`;
  return `<section class="card">${head}<div class="compare"><div><span class="kicker">${L('Week {n}', { n: N(cmp.from.week) })}</span><b>${N(cmp.from.score)}/${N(cmp.from.outOf)}</b></div><span class="arrow flip-rtl" aria-hidden="true">→</span><div><span class="kicker">${L('Week {n}', { n: N(cmp.to.week) })}</span><b style="color:var(--green)">${N(cmp.to.score)}/${N(cmp.to.outOf)}</b></div></div>
    <ul class="skills-list" style="margin-top:14px">${cmp.parts.map(p => `<li><i class="${p.to > p.from ? 'ok' : 'grow-ic'}" aria-hidden="true">${p.to > p.from ? '↑' : '·'}</i><div><b>${partL(p)}</b><small>${L('{from} → {to} of {of}', { from: N(p.from), to: N(p.to), of: N(p.of) })}</small></div></li>`).join('')}</ul></section>`;
}
/* The child's own lines among session highlights (never another child's). The latest two, so Progress stays short. */
function highlightsCard(k, list) {
  if (!list?.length) return '';
  return `<section class="card"><h2 style="margin-bottom:10px">${L('{name}’s highlights', { name: esc(k.firstName) })}</h2><p class="note" style="margin-bottom:10px">${L('Reasons from {name} that Flick picked as the best of a session.', { name: esc(k.firstName) })}</p>
    ${list.slice(0, 2).map(h => `<div class="hl"><p class="quote-big">“${T(h.text)}”</p><div class="row" style="flex-wrap:wrap"><span class="note grow">${h.at ? fd(h.at, { weekday: 'short', day: 'numeric', month: 'short' }) : ''}</span><button type="button" class="btn btn-sm" data-act="card" data-session="${esc(h.sessionId)}" data-feed="${esc(h.feedId ?? '')}">${L('Make a card to share')}</button></div></div>`).join('')}</section>`;
}
/* Automatic session summaries from the facilitator console: what the squad did, and a line about this child.
   Each session is one closed row; the parent opens the ones they want. */
function summariesCard(k, list) {
  if (!list?.length) return '';
  return `<section class="card faq"><h2 style="margin-bottom:6px">${L('After each session')}</h2>${list.map(x => `<details><summary><span>${x.at ? `${fd(x.at, { weekday: 'short', day: 'numeric', month: 'short' })} · ` : ''}${x.question ? T(L(x.question)) : ''}</span></summary>${x.text ? `<p>${T(x.text)}</p>` : ''}${x.forChild ? `<p>${L('About {name}:', { name: esc(k.firstName) })} ${T(x.forChild)}</p>` : ''}</details>`).join('')}</section>`;
}

/* ---------- progress ---------- */
/* The chart stays left-to-right in Arabic too: weeks run left to right like a timeline. */
function lineChart(prog) {
  const W = 560, H = 180, n = prog.weeks, x = i => 30 + i * (W - 44) / (n - 1), y = v => 10 + (100 - v) / 70 * (H - 36);
  const grid = [30, 50, 70, 90].map(v => `<line x1="30" x2="${W - 14}" y1="${y(v)}" y2="${y(v)}" stroke="#f0ead6" stroke-width="1.5"/><text x="24" y="${y(v) + 4}" text-anchor="end" font-size="11" font-weight="800" fill="#5d6584">${N(v)}</text>`).join('');
  const line = (a, c) => a.length ? `<polyline points="${a.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(a.length - 1)}" cy="${y(a.at(-1))}" r="5" fill="${c}" stroke="#fff" stroke-width="2"/>` : '';
  const ticks = [...new Set([1, Math.round(n / 3), Math.round(2 * n / 3), n])];
  const lbl = ticks.map(w => `<text x="${x(w - 1)}" y="${H - 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#5d6584">${L('Wk {n}', { n: N(w) })}</text>`).join('');
  return `<svg class="chart2" dir="ltr" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L('Logic and Character by week')}">${grid}<line x1="${x(Math.max(prog.week, 1) - 1)}" x2="${x(n - 1)}" y1="${H - 22}" y2="${H - 22}" stroke="#e4dcc2" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/>${line(prog.logic, '#3d7bff')}${line(prog.character, '#22b36b')}${lbl}</svg>`;
}
const skillWhen = s => s.status === 'ok' ? L('Since week {n}', { n: N(s.since) }) : s.stage === 'next' ? L('Next step') : L('Working on it');
/* Progress, with the child's session cards under it. */
/* Progress (a view of Reports): scores over the season, the reasoning check, highlights and the child's session cards. */
async function progress() {
  const k = KID(), [h, chk, hls, t] = await Promise.all([progressBody(), reasoningOf(k), F.api.reports.highlights(k.id).catch(() => []), cardsTile(k)]);
  return h.replace(/<\/div>$/, `${checkCard(k, chk)}${highlightsCard(k, hls)}${t}</div>`);
}
async function progressBody() {
  const k = KID(), prog = await F.api.reports.progress(k.id), per = planCfg(prog.plan).perWeek, total = prog.weeks * per;
  const miss = prog.attendance.filter(a => !a).length, came = prog.attendance.length - miss;
  const sub = L('{name} is only ever compared with {name}.', { name: esc(k.firstName) });
  if (!prog.attendance.length) return `<div class="wrap wide">${pageHead(L('Reports'), sub)}${repTabs('progress')}
  <section class="card hero"><div class="row" style="align-items:flex-start">${fl('idle', 64)}<div class="grow"><h2>${L('Progress starts at the first session')}</h2><p class="note" style="margin-top:6px">${L('After week 1 you’ll see {name}’s starting scores here. Each week after that shows how they’ve grown since.', { name: esc(k.firstName) })}</p></div></div></section>
  <div class="grid2"><section class="card"><span class="kicker" style="color:var(--blue)">${L('Logic')}</span><p style="margin-top:6px">${L('Giving real reasons and spotting weak ones.')}</p></section><section class="card"><span class="kicker" style="color:var(--green)">${CH()}</span><p style="margin-top:6px">${L('Honesty, fairness, humility and kindness while they argue.')}</p></section></div>
  <section class="card"><div class="card-top"><h2>${L('Attendance')}</h2><span class="pill">${N(0)}/${N(0)}</span></div><div class="att">${Array.from({ length: total }, () => '<i class="next"></i>').join('')}</div><p class="note" style="margin-top:10px">${L('{sessions} sessions over {weeks} weeks.', { sessions: N(total), weeks: N(prog.weeks) })}</p></section></div>`;
  const cmp = (a, label, colour) => `<div class="compare"><div><span class="kicker">${L('Week 1')}</span><b>${N(a[0])}</b></div><span class="arrow flip-rtl" aria-hidden="true">→</span><div><span class="kicker">${L('Now')}</span><b style="color:var(--${colour})">${N(a.at(-1))}</b></div><span></span><span class="kicker" style="text-align:center">${label}</span><span></span></div>`;
  return `<div class="wrap wide">${pageHead(L('Reports'), sub)}${repTabs('progress')}
  <section class="card hero"><div class="card-top"><h2>${L('Week 1 and now')}</h2><span class="pill">${L('Week {n} / {total}', { n: N(prog.week), total: N(prog.weeks) })}</span></div>
    <div class="grid2">${cmp(prog.logic, L('Logic'), 'blue')}${cmp(prog.character, CH(), 'green')}</div>
    <div class="legend2" style="margin-top:16px"><span><i style="--c:#3d7bff"></i>${L('Logic')}</span><span><i style="--c:#22b36b"></i>${CH()}</span></div>${lineChart(prog)}
    <p class="note">${L('Logic: giving real reasons and spotting weak ones. Character: honesty, fairness, humility and kindness while they argue. Scored by Flick and checked by facilitators.')}</p></section>
  ${prog.skills.length ? `<section class="card"><h2 style="margin-bottom:14px">${L('What’s changed, in plain words')}</h2><ul class="skills-list">${prog.skills.map(s => `<li><i class="${s.status === 'ok' ? 'ok' : 'grow-ic'}" aria-hidden="true">${s.status === 'ok' ? '✓' : '↗'}</i><div><b>${esc(L(s.text))}</b><small>${skillWhen(s)}</small></div></li>`).join('')}</ul></section>` : ''}
  <div class="grid2"><section class="card"><div class="card-top"><h2>${L('Attendance')}</h2><span class="pill pill-g">${N(came)}/${N(prog.attendance.length)}</span></div><div class="att" role="img" aria-label="${L('{n} of {total} sessions', { n: N(came), total: N(prog.attendance.length) })}">${prog.attendance.map(a => `<i class="${a ? '' : 'miss'}"></i>`).join('')}${Array.from({ length: Math.max(0, total - prog.attendance.length) }, () => '<i class="next"></i>').join('')}</div><p class="note" style="margin-top:10px">${miss ? (miss === 1 ? L('Missed 1. That’s fine, the squad catches them up.') : L('Missed {n}. That’s fine, the squad catches them up.', { n: N(miss) })) : L('Hasn’t missed one!')}</p></section>
  <section class="card"><div class="card-top"><h2>${L('Badges')}</h2><span class="pill">${N(prog.badges.length)}</span></div><div class="mini-badges">${prog.badges.map(b => `<span><em style="--c:${esc(b.colour)}" aria-hidden="true">${esc(b.emoji)}</em>${esc(L(b.name))}</span>`).join('')}</div></section></div></div>`;
}

/* ---------- schedule ---------- */
const SCHED = { list: [] };
/* One clock everywhere (the family's zone, review P3): the squad's own zone is no longer shown beside it. */
const squadTime = () => '';
const histRow = h => {
  const pill = h.attended ? (h.late ? `<span class="pill pill-b">${L('Joined late')}</span>` : `<span class="pill pill-g">${L('Attended')}</span>`) : `<span class="pill pill-c">${L('Missed')}</span>`;
  const mins = h.attended ? L('{n} of {total} min', { n: N(h.minutesIn), total: N(h.minutes) }) : h.skipped ? L('You told us they couldn’t come') : L('Didn’t join');
  return `<div class="sess past"><span class="date"><b>${fd(h.at, { day: 'numeric' })}</b><small>${fd(h.at, { weekday: 'short' })}</small></span><span class="grow"><b class="t">${fd(h.at, { day: 'numeric', month: 'short' })} · ${ft(h.at)}</b><br><span class="note">${mins}</span></span>${pill}</div>`;
};
async function schedule() {
  const withSquad = D.kids.filter(k => k.squadId);
  const [all, hist] = await Promise.all([Promise.all(withSquad.map(k => F.api.sessions.upcoming(k.id, 6))), Promise.all(withSquad.map(k => F.api.sessions.past(k.id, 6)))]);
  const list = SCHED.list = all.flat().sort((a, b) => a.at - b.at).slice(0, 10);
  const lives = await Promise.all(list.map(liveOf));
  await Promise.all(withSquad.filter(k => list.some(s => s.childId === k.id && inWindow(s))).map(obsFor));
  const kid = id => D.kids.find(k => k.id === id);
  const hol = cfg().holidays || [];
  const hd = d => fmt.date(`${d}T12:00:00Z`, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `<div class="wrap wide">${pageHead(L('Schedule'), L('All times are in your time zone: {place} ({gmt}).', { place: esc(place()), gmt: esc(gmt()) }), false)}
  <section class="card hero">${list.length ? list.map((s, i) => { const k = kid(s.childId), t = D.squads[s.squadId], lv = lives[i]; return `<div class="sess ${s.skipped ? 'skipped' : ''} ${s.holiday ? 'holiday' : ''}"><span class="date"><b>${fd(s.at, { day: 'numeric' })}</b><small>${fd(s.at, { weekday: 'short' })}</small></span><span class="grow"><b class="t">${esc(k.firstName)} · ${ft(s.at)}</b>${squadTime(s)}<br><span class="note"><span class="dotc" style="--c:${esc(t?.colour || '#c9c2a8')}"></span>${L('{name} squad', { name: esc(t?.name || '') })} · ${s.facilitator ? esc(s.facilitator.firstName) : L('Flick')}${s.holiday ? ` · ${L('Holiday, no session')}: ${esc(L(s.holiday))}` : s.skipped ? ` · ${L('Marked as missing')}` : ''}</span>${inWindow(s) ? liveSlot(s, k, lv) : ''}${inWindow(s) ? watchBtn(s, k, lv, OBS[k.squadId]) : ''}</span>${s.holiday ? `<span class="pill" aria-hidden="true">🗓️</span>` : s.skipped ? `<button type="button" class="btn btn-sm" data-act="unskip" data-k="${s.childId}" data-date="${s.date}">${L('Undo')}</button>` : s.demo || lv?.status === 'live' || lv?.status === 'ended' ? '' : `<button type="button" class="btn btn-sm" data-act="skip" data-k="${s.childId}" data-date="${s.date}">${L('Can’t make it')}</button>`}</div>`; }).join('') : `<p>${L('No sessions booked yet. We’ll email you when a time opens.')}</p>`}</section>
  ${withSquad.length ? `<div class="grid2">${withSquad.map((k, i) => { const h = hist[i], came = h.filter(x => x.attended).length; return `<section class="card"><div class="card-top"><h2>${L('{name}’s past sessions', { name: esc(k.firstName) })}</h2>${h.length ? `<span class="pill pill-g">${N(came)}/${N(h.length)}</span>` : ''}</div>${h.length ? h.map(histRow).join('') : `<p class="note">${L('No sessions yet. Attendance shows here after each one.')}</p>`}</section>`; }).join('')}</div>` : ''}
  <div class="grid2"><section class="card"><h2 style="margin-bottom:8px">${L('Add to your calendar')}</h2><p class="note" style="margin-bottom:12px">${L('Sessions update by themselves if a time changes.')}</p><div class="row" style="flex-wrap:wrap">${D.kids.filter(k => squadOf(k)).map(k => `<button type="button" class="btn btn-sm" data-act="ics" data-k="${k.id}">${esc(k.firstName)}</button>`).join('')}</div></section>
  <section class="card"><h2 style="margin-bottom:8px">${L('Holidays')}</h2>${hol.length ? hol.map(h => `<p>${L('{label}: no sessions from {from} to {to}.', { label: esc(L(h.label)), from: hd(h.from), to: hd(h.to) })}</p>`).join('') : `<p>${L('No holidays coming up.')}</p>`}</section></div></div>`;
}

/* ---------- safety ---------- */
async function safety() {
  const k = KID(); const [saf, wcard, ccard] = await Promise.all([F.api.safety.forFamily(), watchCard(), cardsCard()]); D.safety = saf;
  const inc = D.safety.filter(x => x.childIds.includes(k.id));
  const nameOf = id => D.kids.find(x => x.id === id)?.firstName || '';
  const status = x => x.status === 'open' ? L('Open') : x.status === 'escalated' ? L('With our safeguarding lead') : L('Closed');
  const proto = F.mock ? `<div class="proto-bar"><span>${L('Prototype only:')}</span><button type="button" data-act="previewas" data-id="${esc(k.id)}">${L('Open {name}’s app here (signs this browser in as {name})', { name: esc(k.firstName) })}</button></div>` : '';
  const promises = [L('First names only. Other children see your child’s first name and avatar, never a surname, a photo or private messages.'), L('Flick hides phone numbers, addresses and links straight away.'), L('Every facilitator has a background check and safeguarding training.'), L('A 🚩 button in every session goes straight to an adult at Flicky.'), L('Session chat is deleted after {days} days. Scores and reports stay.', { days: N(cfg().retention.chatDays) })];
  return `<div class="wrap wide">${pageHead(L('Safety and privacy'), L('What we protect, what you can see, and how to reach us.'))}
  <section class="card hero"><div class="row" style="flex-wrap:wrap">${fl('idle', 60)}<div class="grow"><h2>${L('See what {name} sees', { name: esc(k.firstName) })}</h2><p class="note">${L('Sign in to {name}’s app with your family code, on this device or theirs. You see exactly what they see.', { name: esc(k.firstName) })}</p></div><a class="btn btn-y" href="../onboarding/#signin-kid" target="_blank" rel="noopener">${L('Open preview')} <span class="flip-rtl" aria-hidden="true">↗</span></a></div>${proto}</section>
  <section class="card"><div class="card-top"><h2>${L('Safety reports')}</h2><span class="pill ${inc.length ? 'pill-c' : 'pill-g'}">${inc.length ? N(inc.length) : L('None')}</span></div>
    ${inc.length ? inc.map(x => `<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:12px"><p><b>${fd(x.at, { day: 'numeric', month: 'long' })}</b> · ${T(x.note)}</p>
      ${x.quotes.map(q => `<div class="lock-note"><span aria-hidden="true">💬</span><span>${L('What {name} said:', { name: esc(nameOf(q.childId)) })} <b>“${T(q.text)}”</b></span></div>`).join('')}
      ${x.others.length ? `<p class="note">${L('Also involved: {names}. Other children are shown by first name only.', { names: esc(fmt.list(x.others.map(String))) })}${x.withheldQuotes ? ` ${L('Our safeguarding team has the full chat.')}` : ''}</p>` : ''}
      ${x.outcome ? `<p><b>${L('What we did')}:</b> ${T(x.outcome)}</p>` : ''}
      <p class="note">${x.handledBy ? `${L('Handled by {name}, safeguarding lead', { name: esc(fullName(x.handledBy)) })} · ` : ''}${status(x)} · ${L('Ref. {ref}', { ref: esc(x.ref) })}</p></div>`).join('') : `<p>${prog0(k)}</p>`}
    <button type="button" class="btn btn-sm" style="margin-top:14px" data-act="concern">${L('Raise a concern')}</button></section>
  <section class="card"><h2 style="margin-bottom:12px">${L('How we keep children safe')}</h2><ul class="skills-list">${promises.map(t => `<li><i class="ok">✓</i><div><b>${t}</b></div></li>`).join('')}</ul><p class="note" style="margin-top:12px"><a class="link" href="../about/everything.html">${L('How Flick scores, and what its safety filter does')}</a></p></section>
  ${wcard}${ccard}
  <div class="grid2"><section class="card"><div class="card-top"><h2>${L('Consent')}</h2></div>${D.kids.map(x => `<div class="plan-row">${av(x.firstName, x.colour)}<span class="grow"><b>${esc(x.firstName)}</b><br><span class="note">${consentOk() ? L('Agreed to policy v{version}', { version: esc(cfg().policy.version) }) : L('Needs renewing (v{version})', { version: esc(cfg().policy.version) })}</span></span>${consentOk() ? '<span class="pill pill-g">✓</span>' : ''}</div>`).join('')}${consentOk() ? '' : `<a class="btn btn-sm btn-y" style="margin-top:10px" href="../account/#data">${L('Review')}</a>`}</section>
  <section class="card"><h2 style="margin-bottom:8px">${L('Your data')}</h2><p class="note" style="margin-bottom:12px">${L('See what we keep about each child, get a copy, correct it or delete it, and manage consent.')}</p><div class="row" style="flex-wrap:wrap"><a class="btn btn-sm" href="../account/#data">${L('Your family’s data')}</a></div></section></div></div>`;
}
const prog0 = k => k.week > 1 ? L('Nothing to report. No safety concerns involving {name} in {n} weeks.', { name: esc(k.firstName), n: N(k.week) }) : L('Nothing to report.');

/* ---------- billing (billing.* lives in ../mock/account.js; Phase 4 on the backend). Changes happen in ../account/,
   behind the emailed code; this page shows the same status words as the account (account/shared.js). ---------- */
const BILL = { sum: null };
async function billingPage() {
  const [sum, inv, ref] = await Promise.all([billing('summary'), billing('invoices').catch(() => []), F.api.referrals.mine().catch(() => null)]);
  BILL.sum = sum;
  const cur = sum.currency || cfg().currency, plan = planCfg(sum.plan), live = D.kids.filter(k => !k.suspended);
  const t = F.acct.billing(sum, { fd: d => fd(d, { weekday: 'long', day: 'numeric', month: 'long' }), names: esc(fmt.list(live.map(k => k.firstName))) });
  const off = !['active', 'trial', 'past_due'].includes(sum.status);
  const modeTxt = p => p.mode === 'video' ? (cfg().features?.video ? L('Voice and video') : L('Voice (video coming)')) : L('Text chat');
  const desc = p => p.ledBy === 'facilitator' ? L('Live sessions led by a trained facilitator, with Flick') : L('Live squad sessions run by Flick');
  const INV = { paid: ['pill-g', L('Paid')], refunded: ['pill-b', L('Refunded')], failed: ['pill-c', L('Payment failed')], refund_pending: ['', L('Refund requested')] };
  return `<div class="wrap wide">${backTo('#account', L('Account'))}${pageHead(L('Plan and billing'), '', false)}
  ${t.title ? `<section class="card needs" role="${sum.status === 'past_due' ? 'alert' : 'status'}"><div class="row" style="flex-wrap:wrap"><div class="grow"><b>${t.title}</b>${t.note ? `<p class="note">${t.note}</p>` : ''}</div><a class="btn btn-sm btn-y" href="../account/#billing">${sum.status === 'past_due' ? L('Update card') : L('Plan and billing')}</a></div></section>` : ''}
  <a class="card tile-btn" href="../account/" style="text-decoration:none"><span class="big-ic" style="--c:#e3d1ff" aria-hidden="true">⚙️</span><span class="grow"><b>${L('Manage your account')}</b><br><span class="note">${L('Switch plan, pause or cancel, refunds, children and family code, your data')}</span></span>${ARROW}</a>
  <section class="card hero"><div class="card-top"><div><span class="kicker">${L('You pay')}</span><h2 class="price" style="font-size:36px">${fmt.money(off ? 0 : sum.amount, cur)}<span class="note" style="font-size:16px"> / ${L('month')}</span></h2></div><span class="pill">${t.pill}</span></div>
    <p class="note">${t.line}</p>
    ${D.kids.map(k => { const ln = (sum.lines || []).find(x => x.childId === k.id), kp = planCfg(ln?.plan || (squadOf(k)?.type && cfg().plans[squadOf(k).type] ? squadOf(k).type : sum.plan)); return `<div class="plan-row">${av(k.firstName, k.colour)}<span class="grow"><b>${esc(k.firstName)}</b> · ${esc(L(kp.name))}<br><span class="note">${k.suspended ? L('Stopped: waiting to be deleted') : sum.status === 'paused' ? L('Paused. No charges, and their place in the squad is kept.') : `${desc(kp)} · ${modeTxt(kp)}`}</span></span><span class="price">${off || k.suspended ? '–' : ln ? fmt.money(ln.amount, cur) : F.price(kp.id)}</span></div>`; }).join('')}
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><span class="grow note">${L('Each child pays the price of their kind of squad.')}</span><a class="btn btn-sm ${sum.status === 'ended' || sum.status === 'trial' ? 'btn-y' : ''}" href="../account/#plans">${sum.status === 'ended' || sum.status === 'trial' ? L('Choose a plan') : L('Change')}</a></div></section>
  <div class="grid2"><section class="card"><h2 style="margin-bottom:12px">${L('Payment method')}</h2><div class="row"><span style="font-size:28px" aria-hidden="true">🔒</span><span class="grow"><b>${L('Managed by our payment provider')}</b><br><span class="note">${sum.hasMethod ? L('We never see card numbers.') : L('Added when you choose a plan. We never see card numbers.')}</span></span>${sum.hasMethod ? `<a class="btn btn-sm" href="../account/#billing">${L('Update')}</a>` : ''}</div></section>
  <a class="card tile-btn" href="#invite" style="text-decoration:none"><span class="big-ic" style="--c:#ffe6a8" aria-hidden="true">🎁</span><span class="grow"><b>${L('Bring a friend')}</b><br><span class="note">${ref?.available ? (ref.available === 1 ? L('You have 1 free month to use at your next payment.') : L('You have {n} free months to use at your next payments.', { n: N(ref.available) })) : L('A free month for every family who joins with your link.')}</span></span>${ARROW}</a></div>
  <section class="card"><h2 style="margin-bottom:6px">${L('Invoices')}</h2>${inv.length ? '' : `<p class="note">${sum.status === 'trial' ? L('None yet. The free trial costs nothing.') : L('No invoices yet.')}</p>`}<div class="r-list">${inv.map(i => { const [c, w] = INV[i.status] || ['', esc(i.status)]; return `<div class="r-item"><span class="date"><b>${fd(i.date, { day: 'numeric' })}</b><small>${fd(i.date, { month: 'short' })}</small></span><span class="grow"><b>${fmt.money(i.amount, i.currency || cur)}</b> · <span class="pill ${c}">${w}</span></span><button type="button" class="btn btn-sm" data-act="inv" data-id="${esc(i.id)}" data-ref="${esc(i.ref || i.id)}">${L('Download')}</button></div>`; }).join('')}</div></section></div>`;
}

/* ---------- messages ---------- */
const faq = () => [
  [L('How long is a session?'), Object.values(cfg().plans).map(p => L('{plan}: {minutes} minutes, {n} times a week with the same squad.', { plan: L(p.name), minutes: N(p.minutes), n: N(p.perWeek) })).join(' ')],
  [L('What happens if my child misses a session?'), L('Nothing bad. Tell us under Schedule if you can, and their squad catches them up next time.')],
  [L('Can I sit in on a session?'), L('Yes, to watch only, when every family in the squad agrees. Choose it under Safety. Other children appear by first name, nothing is recorded, and the facilitator sees that you’re watching.')],
  [L('Does Flick give my child answers?'), L('Never. Flick asks questions that help children find better reasons themselves.')],
];
const roleLine = th => th.with?.role === 'facilitator' ? (th.with.children.length ? L('{names}’s facilitator', { names: esc(fmt.list(th.with.children)) }) : L('Facilitator')) : L('Flicky support · usually replies within 3 hours');
async function messages() {
  D.threads = await F.api.messages.threads(); renderShell();
  return `<div class="wrap wide">${pageHead(L('Messages and help'), '', false)}
  <section class="card hero"><h2 style="margin-bottom:6px">${L('Conversations')}</h2>${D.threads.length ? `<div class="r-list">${D.threads.map(t => { const last = t.messages.at(-1); return `<button type="button" class="r-item" data-act="thread" data-id="${esc(t.id)}">${av(fullName(t.with), threadColour(t))}<span class="grow"><b>${esc(fullName(t.with))}</b>${t.unread ? ` <span class="pill pill-c">${L('New')}</span>` : ''}<br><span class="note">${roleLine(t)}${last ? ` · ${T(last.text.slice(0, 60))}…` : ''}</span></span>${ARROW}</button>`; }).join('')}</div>` : `<p class="note">${L('No messages yet.')}</p>`}
    <button type="button" class="btn btn-sm btn-y" style="margin-top:12px" data-act="support">${L('Message support')}</button></section>
  <section class="card faq"><h2 style="margin-bottom:6px">${L('Common questions')}</h2>${faq().map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</section></div>`;
}
const threadHtml = t => `<div class="thread" id="thread">${t.messages.length ? t.messages.map(m => { const who = m.mine ? fullName(D.me) : fullName(m.by); return `<div class="msg ${m.mine ? 'me' : ''}">${av(who, m.mine ? '#ffc93c' : threadColour(t))}<p><small>${esc(m.mine ? L('You') : who)} · ${ago(m.at)}</small>${T(m.text)}</p></div>`; }).join('') : `<p class="note">${L('Write your question below. We usually reply within 3 hours.')}</p>`}</div>`;
const openThread = t => {
  openSheet(sheetHead(av(fullName(t.with), threadColour(t)), esc(fullName(t.with))) + threadHtml(t) + `<form class="form" id="replyform" data-id="${esc(t.id)}"><label class="field"><span class="sr">${L('Reply')}</span><textarea name="r" required maxlength="${cfg().limits.messageMax || 1000}" placeholder="${L('Write a message…')}"></textarea></label><button class="btn btn-y" type="submit">${L('Send')}</button></form>`);
  const th = $('#thread'); if (th) th.scrollTop = 1e6;
};

/* ---------- account: one short list that opens Plan & billing, Settings and Bring a friend ---------- */
async function account() {
  const [sum, ref] = await Promise.all([billing('summary').catch(() => null), F.api.referrals.mine().catch(() => null)]);
  const t = sum && F.acct.billing(sum, { fd: d => fd(d, { day: 'numeric', month: 'long' }), names: esc(fmt.list(D.kids.map(k => k.firstName))) });
  const row = (href, ic, c, title, note) => `<a class="r-item" href="${href}"><span class="ic" style="--c:${c}">${icon(I[ic])}</span><span class="grow"><b>${title}</b><br><span class="note">${note}</span></span>${ARROW}</a>`;
  return `<div class="wrap wide">${pageHead(L('Account'), esc(fullName(D.me)), false)}
  ${t?.title ? `<section class="card needs" role="status"><b>${t.title}</b></section>` : ''}
  <section class="card hero acct-list"><div class="r-list">
    ${row('#billing', 'billing', '#e3d1ff', L('Plan & billing'), t ? [t.pill, t.line].filter(Boolean).join(' · ') : L('Your plan, payments and invoices'))}
    ${row('#settings', 'settings', '#eee6cc', L('Settings'), L('Children, notifications, language and sign-in'))}
    ${row('#invite', 'invite', '#ffe6a8', L('Bring a friend'), ref?.available ? (ref.available === 1 ? L('You have 1 free month to use at your next payment.') : L('You have {n} free months to use at your next payments.', { n: N(ref.available) })) : L('A free month for every family who joins with your link.'))}
  </div></section>
  <button type="button" class="btn" data-act="signout" style="align-self:flex-start">${L('Sign out')}</button></div>`;
}

/* ---------- settings ---------- */
async function settings() {
  const [me, jh] = await Promise.all([F.api.profile.get(), F.api.family.juniorHelpers().catch(() => [])]);
  D.me = me;
  const jOn = id => !!jh.find(x => x.childId === id)?.on;
  const n = D.me.notify || {};
  const sw = (k, label, sub, locked) => `<div class="set-row"><div class="grow"><b>${label}</b><small>${sub}</small></div><button type="button" class="switch" role="switch" aria-checked="${locked ? true : !!n[k]}" aria-label="${label}" ${locked ? 'disabled style="opacity:.6"' : `data-act="notif" data-k="${k}"`}></button></div>`;
  return `<div class="wrap wide">${backTo('#account', L('Account'))}${pageHead(L('Settings'), '', false)}
  <section class="card hero"><h2 style="margin-bottom:12px">${L('Children')}</h2>${D.kids.map(k => { const t = squadOf(k); return `<div class="plan-row">${av(k.firstName, k.colour)}<span class="grow"><b>${esc(k.firstName)}</b> · ${L('age {n}', { n: N(k.age) })}<br><span class="note">${t ? L('{name} squad', { name: esc(t.name) }) : L('Finding a time')}</span></span><button type="button" class="btn btn-sm" data-act="editkid" data-id="${esc(k.id)}">${L('Edit')}</button></div>`; }).join('')}<a class="btn btn-sm" style="margin-top:12px;align-self:flex-start" href="../account/">+ ${L('Add a child')}</a></section>
  ${jh.length ? `<section class="card" id="juniors"><h2 style="margin-bottom:4px">${L('Junior helpers')}</h2><p class="note">${L('Junior helpers (trained teens aged 14–16) may support my child’s sessions. An adult always leads.')}</p><p class="note">${L('A helper only joins when every family in the squad has said yes. You can change this at any time.')}</p>
    ${D.kids.filter(k => jh.some(x => x.childId === k.id)).map(k => `<div class="set-row"><div class="grow"><b>${esc(k.firstName)}</b><small>${jOn(k.id) ? L('Yes, helpers may support') : L('No helpers')}</small></div><button type="button" class="switch" role="switch" aria-checked="${jOn(k.id)}" aria-label="${L('Junior helpers for {name}', { name: esc(k.firstName) })}" data-act="jhelp" data-id="${esc(k.id)}"></button></div>`).join('')}</section>` : ''}
  ${await cardSettings()}
  <section class="card"><h2 style="margin-bottom:4px">${L('Notifications')}</h2>
    ${sw('reports', L('Weekly report is ready'), L('{day} morning, by email and in the app', { day: REPORT_DAY() }))}
    ${sw('reminders', L('Session reminders'), L('{n} minutes before each session', { n: N(cfg().notify?.reminderMinutes ?? 30) }))}
    ${sw('news', L('Ideas to try at home'), L('One short email a month'))}
    ${sw('safety', L('Safety alerts'), L('Always on. We’ll always tell you if something happens.'), true)}</section>
  <section class="card"><h2 style="margin-bottom:4px">${L('Account')}</h2>
    <div class="set-row"><div class="grow"><b>${esc(fullName(D.me))}</b><small>${esc(D.me.email || '')}</small></div><a class="btn btn-sm" href="../account/">${L('Edit')}</a></div>
    <div class="set-row"><div class="grow"><b>${L('Language')}</b><small>${L('Used for the app, emails and reports.')}</small></div><span data-lang-slot></span></div>
    <div class="set-row"><div class="grow"><b>${L('Two-step sign-in')}</b><small>${L('A code from your phone each time you sign in')}</small></div><button type="button" class="switch" role="switch" aria-checked="${!!D.me.twoFactor}" aria-label="${L('Two-step sign-in')}" data-act="twofa"></button></div>
    <div class="set-row"><div class="grow"><b>${L('Time zone')}</b><small><bdi dir="ltr">${esc(TZ())} (${esc(gmt())})</bdi></small></div></div></section>
  <button type="button" class="btn" data-act="signout" style="align-self:flex-start">${L('Sign out')}</button></div>`;
}

/* ---------- more (phone) ---------- */
const moreSheet = () => openSheet(sheetHead(`<img src="../assets/flick-icon.svg" alt="" width="40" height="40">`, L('More')) + `<div class="more-grid">${NAV.filter(([k]) => !PHONE.includes(k)).map(([k, n, c]) => `<a href="#${k}" data-close><span class="ic" style="--c:${c}">${icon(I[k])}</span>${navL(n)}</a>`).join('')}</div>`);

/* ---------- actions ---------- */
const ACT = {};
ACT.junior = async el => { try { const a = await F.api.juniors.parentDecide(el.dataset.id, !!el.dataset.yes); await render(); toast(a.status === 'declined' ? L('Saved. We’ve let them know it’s not now.') : L('Thanks. Our team will look at it next.')); } catch (e) { fail(e); } };

/* ---------- invite friends: friendLinks (same squad) and referral credit (Phase 5) ---------- */
const plural = (n, one, many, v = {}) => n === 1 ? L(one, v) : L(many, { n: N(n), ...v });
const SQ_STATUS = () => ({ open: ['pill-g', L('Open')], full: ['pill-b', L('Full')], expired: ['', L('Expired')], revoked: ['', L('Stopped')] });
const linkBox = (link, act = 'copy') => `<div class="link-box"><bdi dir="ltr" class="grow">${esc(link)}</bdi><button type="button" class="btn btn-sm btn-y" data-act="${act}" data-code="${esc(link)}">${L('Copy link')}</button></div>`;
async function invite() {
  const [friendLinks, ref] = await Promise.all([F.api.friendLinks.mine(), F.api.referrals.mine()]);
  const kids = D.kids.filter(k => k.squadId && !k.suspended), sc = cfg().friendLinks || {};
  const friendLinkFor = k => friendLinks.find(q => q.childId === k.id && q.squadId === k.squadId && (q.status === 'open' || q.status === 'full'));
  const one = k => { const q = friendLinkFor(k), t = squadOf(k);
    if (!q) return `<div class="plan-row">${av(k.firstName, k.colour)}<span class="grow"><b>${esc(k.firstName)}</b> · ${L('{name} squad', { name: esc(t?.name || '') })}<br><span class="note">${L('No invite link yet.')}</span></span><button type="button" class="btn btn-sm btn-y" data-act="friendLink" data-k="${esc(k.id)}">${L('Make an invite link')}</button></div>`;
    const [c, w] = SQ_STATUS()[q.status] || ['', esc(q.status)];
    return `<div class="friendLink"><div class="row">${av(k.firstName, k.colour)}<span class="grow"><b>${esc(k.firstName)}</b> · ${L('{name} squad', { name: esc(t?.name || '') })}</span><span class="pill ${c}">${w}</span></div>
      ${q.status === 'open' ? linkBox(q.link) : ''}
      <p class="note">${q.joinedCount ? plural(q.joinedCount, '1 family joined through this link.', '{n} families joined through this link.') : L('No families have joined yet.')} ${L('Up to {n} families can join with one link.', { n: N(q.max) })}</p>
      <p class="note">${q.status === 'open' ? L('Works until {date}.', { date: fd(q.expiresAt, { weekday: 'long', day: 'numeric', month: 'long' }) }) : q.status === 'full' ? L('The squad or the link is full.') : ''}</p>
      <button type="button" class="btn btn-sm" style="align-self:flex-start" data-act="unfriendLink" data-id="${esc(q.id)}">${L('Stop this link')}</button></div>`; };
  const fm = n => plural(n, '1 free month', '{n} free months');
  return `<div class="wrap wide">${backTo('#account', L('Account'))}${pageHead(L('Bring a friend'), L('Bring friends into the same squad, and get a free month for every family who joins.'), false)}
  <section class="card hero"><h2 style="margin-bottom:6px">${L('Friends in the same squad')}</h2><p class="note" style="margin-bottom:12px">${L('Share a link with a friend’s parent. Their child joins your child’s squad if there’s a free place. Links last {days} days.', { days: N(sc.expiryDays ?? 14) })}</p>
    ${kids.length ? kids.map(one).join('') : `<p>${L('Invite links work once your child has a squad.')}</p>`}
    <div class="lock-note" style="margin-top:12px"><span aria-hidden="true">🔒</span><span>${L('You see how many families joined, never who. Children in the squad still see each other by first name and avatar only.')}</span></div></section>
  <section class="card"><div class="card-top"><h2>${L('Your referral link')}</h2>${ref.available ? `<span class="pill pill-g">${fm(ref.available)}</span>` : ''}</div>
    <p class="note" style="margin-bottom:12px">${L('For every family who joins with your link and chooses a plan, you get {months}. They get {pct}% off their first month.', { months: fm(ref.freeMonths), pct: N(ref.discountPct) })}</p>
    ${linkBox(ref.link)}
    <div class="ref-stats"><div><small>${L('Joined')}</small><b>${N(ref.joined)}</b><small>${L('families')}</small></div><div><small>${L('Waiting')}</small><b>${N(ref.waiting)}</b><small>${L('not on a plan yet')}</small></div><div><small>${L('Credit')}</small><b>${N(ref.available)}</b><small>${L('free months left')}</small></div></div>
    <p class="note" style="margin-top:12px">${ref.available ? L('Your next payment uses one free month automatically. You can see it on your invoice.') : L('Credit is used automatically at your next payment.')}</p>
    ${ref.history.length ? `<div class="r-list" style="margin-top:8px">${ref.history.map(h => `<div class="r-item"><span class="date"><b>${fd(h.at, { day: 'numeric' })}</b><small>${fd(h.at, { month: 'short' })}</small></span><span class="grow">${h.kind === 'earned' ? L('Earned {months}: a family joined and chose a plan', { months: fm(h.months) }) : L('Used {months} on a payment', { months: fm(h.months) })}</span></div>`).join('')}</div>` : ''}</section></div>`;
}

/* ---------- the "best reason" card (Phase 6): text only, the parent's consent every time ---------- */
const CARD = { busy: false, made: null, src: null };
const cardHtml = (text, name, q) => `<figure class="reason-card" aria-label="${L('Card preview')}"><span class="rc-brand">flicky</span>${q ? `<figcaption class="rc-q">${T(L(q))}</figcaption>` : ''}<blockquote>“${T(text)}”</blockquote>${name ? `<p class="rc-by">${L('{name}, thinking on Flicky', { name: esc(name) })}</p>` : `<p class="rc-by">${L('A young thinker on Flicky')}</p>`}</figure>`;
ACT.card = async el => {
  const k = KID(); let text = null, q = null;
  try {
    if (el.dataset.report) { const r = (await F.api.reports.list(k.id)).find(x => x.id === el.dataset.report); text = r?.bestReason; q = r?.question; }
    else { const h = (await F.api.reports.highlights(k.id)).find(x => x.sessionId === el.dataset.session && String(x.feedId ?? '') === el.dataset.feed); text = h?.text; }
  } catch (e) { return fail(e); }
  if (!text) return toast(F.errorText({ code: 'not_found' }));
  CARD.made = null; CARD.src = { childId: k.id, reportId: el.dataset.report || undefined, sessionId: el.dataset.session || undefined, feedId: el.dataset.feed || undefined, text, q, key: `card-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` };
  openSheet(sheetHead('<span style="font-size:28px" aria-hidden="true">🗒️</span>', L('Share {name}’s best reason', { name: esc(k.firstName) })) + `<form class="form" id="cardform">
    <div id="card-preview">${cardHtml(text, null, q)}</div>
    <label class="check"><input type="checkbox" name="name"> <span>${L('Show {name}’s first name on the card', { name: esc(k.firstName) })}</span></label>
    <label class="check"><input type="checkbox" name="ok"> <span>${L('I agree to share this card. It holds only the words above and, if I chose it, {name}’s first name. No photo, surname, age or school.', { name: esc(k.firstName) })}</span></label>
    <p class="note">${L('We ask every time, and keep a record of each card under Safety.')}</p>
    <p class="form-err" role="alert" hidden></p>
    <button class="btn btn-y" type="submit">${L('Make the card')}</button></form>`);
};
const cardPng = (text, name, q) => new Promise(res => {
  const c = document.createElement('canvas'), W = 1080; c.width = W; c.height = W; const x = c.getContext('2d'), rtl = F.i18n.dir === 'rtl';
  x.fillStyle = '#ffe066'; x.fillRect(0, 0, W, W); x.fillStyle = '#fffbf0'; x.beginPath(); x.roundRect?.(60, 60, W - 120, W - 120, 48); x.fill();
  x.fillStyle = '#1d2240'; x.direction = rtl ? 'rtl' : 'ltr'; x.textAlign = 'center';
  x.font = '800 54px "Bricolage Grotesque", system-ui, sans-serif'; x.fillText('flicky', W / 2, 160);
  let y = 250; x.font = '700 36px Nunito, system-ui, sans-serif'; x.fillStyle = '#5d6584';
  if (q) for (const line of PL.wrap(L(q), 44).slice(0, 2)) { x.fillText(line, W / 2, y); y += 48; }
  const lines = PL.wrap(`“${text}”`, 30).slice(0, 9); x.font = '800 54px "Bricolage Grotesque", system-ui, sans-serif'; x.fillStyle = '#1d2240';
  y = Math.max(y + 60, W / 2 - lines.length * 34); for (const line of lines) { x.fillText(line, W / 2, y); y += 68; }
  x.font = '700 36px Nunito, system-ui, sans-serif'; x.fillStyle = '#5d6584'; x.fillText(name ? L('{name}, thinking on Flicky', { name }) : L('A young thinker on Flicky'), W / 2, W - 120);
  c.toBlob(res, 'image/png');
});
ACT.cardpng = async () => { const m = CARD.made; if (!m) return; const b = await cardPng(m.text, m.firstName, m.question); if (!b) return toast(F.errorText({})); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = L('flicky-best-reason.png'); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast(L('Card downloaded')); };
ACT.cardcopy = async () => { const m = CARD.made; if (!m) return; const t = `“${m.text}”${m.firstName ? ` — ${m.firstName}` : ''}`; try { await navigator.clipboard.writeText(t); toast(L('Text copied')); } catch { toast(L('Copy the text from the card')); } };
document.addEventListener('change', e => { if (e.target.closest('#cardform') && e.target.name === 'name' && CARD.src) $('#card-preview').innerHTML = cardHtml(CARD.src.text, e.target.checked ? KID().firstName : null, CARD.src.q); });

/* ---------- at home (under Home): the parent course. The family debate starts from the Home page (Phases 6–7). ---------- */
async function athome() {
  const prog = await F.api.course.progress(), mods = cfg().parentCourse?.modules || [];
  const done = id => !!prog.done[id];
  return `<div class="wrap wide">${backTo('#home', L('Home'))}${pageHead(L('At home'), L('Thinking together, away from the session.'), false)}
  <section class="card"><div class="card-top"><h2>${L('A short course for parents')}</h2><span class="pill ${prog.count === prog.total ? 'pill-g' : ''}">${L('{n} of {total} done', { n: N(prog.count), total: N(prog.total) })}</span></div>
    <div class="meter" role="progressbar" aria-label="${L('Course progress')}" aria-valuemin="0" aria-valuemax="${prog.total}" aria-valuenow="${prog.count}"><i style="width:${prog.total ? Math.round(100 * prog.count / prog.total) : 0}%"></i></div>
    ${mods.map(m => `<div class="module"><h3>${esc(L(m.title))} <span class="note">· ${L('{n} min', { n: N(m.minutes) })}</span></h3><div class="r-list">${m.lessons.map(l => `<button type="button" class="r-item" data-act="lesson" data-id="${esc(l.id)}"><span class="tick ${done(l.id) ? 'on' : ''}" aria-hidden="true">${done(l.id) ? '✓' : ''}</span><span class="grow"><b>${esc(L(l.title))}</b>${done(l.id) ? `<span class="sr"> · ${L('Done')}</span>` : ''}</span>${ARROW}</button>`).join('')}</div></div>`).join('')}</section></div>`;
}
const lessonOf = id => { for (const m of cfg().parentCourse?.modules || []) { const l = m.lessons.find(x => x.id === id); if (l) return { m, l }; } return null; };
ACT.lesson = async el => {
  const x = lessonOf(el.dataset.id); if (!x) return;
  let prog; try { prog = await F.api.course.progress(); } catch (e) { return fail(e); }
  const done = !!prog.done[x.l.id];
  openSheet(sheetHead('<span style="font-size:28px" aria-hidden="true">📘</span>', esc(L(x.l.title))) + `<div class="lesson"><span class="kicker">${esc(L(x.m.title))}</span>${x.l.body.map(p => `<p>${esc(L(p))}</p>`).join('')}
    <div class="card dinner flat"><span class="kicker">${L('Try this')}</span><p style="font-weight:800;margin-top:4px">${esc(L(x.l.tryThis))}</p></div>
    ${x.m.id === 'ai' ? `<p class="note"><a class="link" href="../about/everything.html">${L('How Flick scores')}</a></p>` : ''}
    <button type="button" class="btn ${done ? '' : 'btn-y'}" data-act="lessondone" data-id="${esc(x.l.id)}" ${done ? 'disabled' : ''}>${done ? L('Done ✓') : L('Mark as done')}</button></div>`);
};
ACT.lessondone = async el => { try { await F.api.course.complete(el.dataset.id); closeSheet(); await render(); toast(L('Saved')); } catch (e) { fail(e); } };

/* Family debate: pass the device. Flick's calls come from the server (familyMode.judge); the browser adds up the
   points the server gave, only to show who did what. Nothing is stored. */
const SIDE_L = () => ({ yes: L('Yes'), no: L('No'), depends: L('It depends') });
const FM = { step: 'pick', qs: null, q: null, order: ['child', 'parent'], i: 0, phase: 'why', sides: {}, turns: [], last: null };
const fmReset = () => Object.assign(FM, { step: 'pick', qs: null, q: null, i: 0, phase: 'why', sides: {}, turns: [], last: null });
const whoName = w => w === 'child' ? esc(KID().firstName) : esc(D.me.firstName);
async function debate() {
  const k = KID(), head = pageHead(L('Family debate'), L('Nothing here is saved or shared with the squad.'), FM.step === 'pick');
  if (FM.step === 'pick') {
    if (!FM.qs || FM.qs.k !== k.id) FM.qs = { k: k.id, list: await F.api.familyMode.questions(k.id) };
    return `<div class="wrap wide">${head}<section class="card hero"><h2 style="margin-bottom:10px">${L('Pick a question')}</h2><div class="r-list">${FM.qs.list.map((q, i) => `<button type="button" class="r-item" data-act="fmq" data-i="${i}"><span class="grow"><b>${T(L(q.text))}</b></span>${ARROW}</button>`).join('')}</div>
      <button type="button" class="btn btn-sm" style="margin-top:12px;align-self:flex-start" data-act="fmmore">${L('Other questions')}</button></section>
      <section class="card"><h2 style="margin-bottom:8px">${L('How it works')}</h2><ol class="steps-list"><li>${L('{name} goes first: pick a side and say why.', { name: esc(k.firstName) })}</li><li>${L('Pass the device. You do the same.')}</li><li>${L('Rethink: read each other’s reason, then keep your side or change it.')}</li><li>${L('Flick gives Sparks for reasons and examples, never for being “right”.')}</li></ol></section></div>`;
  }
  const who = FM.order[FM.i], other = FM.order[1 - FM.i], q = `<p class="kicker">${L('The question')}</p><p class="fm-q">${T(L(FM.q.text))}</p>`;
  if (FM.step === 'pass') return `<div class="wrap wide">${head}<section class="card hero fm-pass">${fl('idle', 72)}<h2>${L('Pass the device to {name}', { name: whoName(who) })}</h2><p class="note">${FM.phase === 'again' ? L('Rethink round') : L('Say why round')}</p><button type="button" class="btn btn-y" data-act="fmgo" autofocus>${L('I’m {name}. Start my turn', { name: whoName(who) })}</button></section></div>`;
  if (FM.step === 'turn') {
    const mine = FM.sides[who], theirs = FM.turns.find(t => t.who === other && t.phase === 'why');
    return `<div class="wrap wide">${head}<section class="card hero"><span class="pill">${whoName(who)}</span>${q}
      ${FM.phase === 'again' && theirs ? `<div class="note-from"><p><small>${L('{name} said', { name: whoName(other) })} · ${SIDE_L()[theirs.side]}</small>${T(theirs.text)}</p></div>` : ''}
      <form class="form" id="fmform"><fieldset class="fm-sides"><legend class="kicker">${FM.phase === 'again' ? L('Keep your side or change it') : L('Pick a side')}</legend>${Object.entries(SIDE_L()).map(([v, t]) => `<label class="fm-side"><input type="radio" name="side" value="${v}" ${(mine || '') === v ? 'checked' : ''} required><span>${t}</span></label>`).join('')}</fieldset>
      <label class="field">${FM.phase === 'again' ? L('Why? (If you changed your mind, say what convinced you.)') : L('Why?')}<textarea name="why" required maxlength="${cfg().limits.reasonMax || 240}" placeholder="${L('Because…')}"></textarea></label>
      <p class="form-err" role="alert" hidden></p>
      <div class="row" style="flex-wrap:wrap"><button class="btn btn-y" type="submit">${L('Ask Flick')}</button>${FM.phase === 'again' ? `<button type="button" class="btn" data-act="fmskip">${L('Keep my answer')}</button>` : ''}</div></form></section></div>`;
  }
  if (FM.step === 'verdict') {
    const v = FM.last, nextWho = FM.order[FM.i + 1], doneAll = FM.phase === 'again' && !nextWho;
    return `<div class="wrap wide">${head}<section class="card hero"><span class="pill">${whoName(who)}</span>
      <div class="note-from">${fl(v.points ? 'cheer' : 'think', 48)}<p><small>${L('Flick')}</small>${v.hidden ? T(L(v.feedback)) : `${T(L(v.feedback))}${v.followUp ? ` <b>${T(L(v.followUp))}</b>` : ''}`}</p></div>
      <p class="fm-pts" aria-live="polite">${v.points ? L('+{n} ⚡ Sparks for {name}', { n: N(v.points), name: whoName(who) }) : L('No Sparks this time. Try a reason with “because”.')}</p>
      <button type="button" class="btn btn-y" data-act="fmnext" autofocus>${doneAll ? L('See how you both did') : nextWho ? L('Pass to {name}', { name: whoName(nextWho) }) : L('On to “Rethink”')}</button></section></div>`;
  }
  /* end */
  const sc = PL.tally(FM.turns), follow = [...FM.turns].reverse().find(t => t.followUp)?.followUp;
  const changed = FM.order.filter(w => FM.turns.some(t => t.who === w && t.phase === 'again' && t.changed));
  return `<div class="wrap wide">${head}<section class="card hero">${q}<div class="grid2 fm-score">${FM.order.map(w => `<div class="card flat"><span class="kicker">${whoName(w)}</span><b>${N(sc[w])} ⚡</b><small class="note">${SIDE_L()[FM.sides[w]] || ''}</small></div>`).join('')}</div>
    ${changed.length ? `<p style="margin-top:12px">${L('{names} changed their mind for a reason. That takes courage.', { names: esc(fmt.list(changed.map(w => whoName(w)))) })}</p>` : ''}
    ${follow ? `<div class="card dinner flat" style="margin-top:12px"><span class="kicker">${L('Keep talking')}</span><p class="q">${T(L(follow))}</p></div>` : ''}
    <div class="row" style="margin-top:14px;flex-wrap:wrap"><button type="button" class="btn btn-y" data-act="fmagain">${L('Play again')}</button><a class="btn" href="#home">${L('Done')}</a></div></section></div>`;
}
ACT.fmq = el => { FM.q = FM.qs.list[+el.dataset.i]; Object.assign(FM, { step: 'pass', i: 0, phase: 'why', sides: {}, turns: [] }); render(); };
ACT.fmmore = () => { FM.qs = null; render(); };
ACT.fmgo = () => { FM.step = 'turn'; render(); };
ACT.fmagain = () => { fmReset(); render(); };
ACT.fmskip = () => { const who = FM.order[FM.i]; FM.turns.push({ who, phase: 'again', side: FM.sides[who], text: '', points: 0, changed: false }); FM.last = { points: 0, feedback: 'You kept your answer. That’s fine too.', followUp: '' }; FM.step = 'verdict'; render(); };
ACT.fmnext = () => {
  if (FM.i + 1 < FM.order.length) { FM.i++; FM.step = 'pass'; }
  else if (FM.phase === 'why') { FM.phase = 'again'; FM.i = 0; FM.step = 'pass'; }
  else FM.step = 'end';
  render();
};
async function fmSubmit(f) {
  const who = FM.order[FM.i], side = f.elements.side.value, text = f.elements.why.value.trim(), err = f.querySelector('.form-err');
  if (!side || !text) { err.hidden = false; err.textContent = !side ? L('Pick a side first.') : L('Say why first.'); (!side ? f.querySelector('[name=side]') : f.elements.why).focus(); return; }
  const before = FM.sides[who], again = FM.phase === 'again';
  const v = await F.api.familyMode.judge({ childId: KID().id, questionKey: FM.q.key, side, text, who, changedFrom: again ? before : undefined });
  FM.sides[who] = side;
  FM.turns.push({ who, phase: FM.phase, side, text, points: v.points, followUp: v.followUp, changed: again && before !== side });
  FM.last = v; FM.step = 'verdict'; await render();
}

/* ---------- watching a session (Phase 6): watch only, needs every family's opt-in and the live room's
   'parent-observer' role (config.features.parentObserver). ---------- */
const canWatch = () => !!cfg().features?.parentObserver && typeof F.api.live?.join === 'function';
const OBS = {};   /* squadId -> observe.status */
const obsFor = async k => { if (!k?.squadId || !canWatch()) return null; try { return OBS[k.squadId] = await F.api.observe.status(k.id); } catch (e) { return null; } };
const watchBtn = (s, k, lv, ob) => ob?.allowed && ob.ready && s && !s.demo && lv && (lv.status === 'live' || lv.status === 'waiting') ? `<a class="btn btn-sm" href="#watch/${encodeURIComponent(s.id)}">👀 ${L('Watch (watch only)')}</a>` : '';
const WATCH = { room: null, id: null, off: [] };
const leaveWatch = () => { WATCH.off.forEach(f => { try { f(); } catch (e) { /* gone */ } }); WATCH.off = []; try { WATCH.room?.leave(); } catch (e) { /* gone */ } WATCH.room = null; WATCH.id = null; };
async function watch() {
  const id = state.arg, k = D.kids.find(x => x.squadId && id?.startsWith(`${x.squadId}_`));
  const back = `<a class="btn btn-sm" href="#schedule">${L('Back to the schedule')}</a>`;
  if (!k) throw new F.ApiError('not_found');
  const ob = await obsFor(k);
  if (!canWatch() || !ob?.ready) return `<div class="wrap wide">${pageHead(L('Watching a session'), '', false)}<section class="card hero"><p>${L('Watching sessions isn’t available yet. You can choose now whether you’d agree to it, under Safety.')}</p><div class="row" style="margin-top:12px">${back}</div></section></div>`;
  if (!ob.allowed) return `<div class="wrap wide">${pageHead(L('Watching a session'), '', false)}<section class="card hero"><p>${L('Parents can watch only when every family in the squad agrees. {n} of {total} families have agreed so far.', { n: N(ob.watchOptedIn), total: N(ob.families) })}</p><div class="row" style="margin-top:12px">${back}</div></section></div>`;
  return `<div class="wrap wide">${pageHead(L('Watching a session'), '', false)}
    <section class="card hero watch"><div class="card-top"><span class="pill pill-c">👀 ${L('You’re watching')}</span><button type="button" class="btn btn-sm" data-act="unwatch">${L('Stop watching')}</button></div>
    <p class="note" id="watch-status" aria-live="polite">${L('Joining…')}</p><div id="watch-view"></div></section>
    <ul class="lock-note watch-rules"><li>${L('Watch only: your microphone and camera stay off.')}</li><li>${L('Other children appear by first name only.')}</li><li>${L('Nothing is recorded.')}</li><li>${L('The facilitator and the squad can see that a parent is watching.')}</li><li>${ob.voice ? L('You can hear the session, because every family agreed to sound.') : L('Sound is off, because not every family agreed to sound.')}</li></ul></div>`;
}
const watchPaint = v => {
  const box = $('#watch-view'), st = $('#watch-status'); if (!box || !v) return;
  const ROUND = ROUND_L(), who = id => { const own = D.kids.find(c => c.id === id); if (own) return esc(own.firstName); const p = v.players?.[id]; return esc(F.mateName(p)); };
  const status = v.status === 'ended' ? L('Session finished.') : v.status === 'live' ? `${L('Live now')}${v.roundName ? ` · ${ROUND[v.roundName] || ''}` : ''}` : L('The room is open. Waiting to start.');
  if (st.textContent !== status) st.textContent = status;
  const lines = (v.feed || []).filter(f => f.kind === 'reason' && !f.hidden).slice(-30);
  box.innerHTML = `${v.question ? `<p class="fm-q">${T(L(v.question))}</p>` : ''}${v.facilitator ? `<p class="note">${L('with {name}', { name: esc(v.facilitator.firstName) })}</p>` : ''}
    <div class="watch-feed">${lines.length ? lines.map(f => `<p class="${D.kids.some(c => c.id === f.childId) ? 'mine' : ''}"><b>${who(f.childId)}</b>${f.side ? ` · ${SIDE_L()[f.side] || ''}` : ''}<br>${T(f.text)}</p>`).join('') : `<p class="note">${L('Reasons appear here as the children give them.')}</p>`}</div>`;
};
async function watchJoin() {
  if (state.page !== 'watch' || !$('#watch-view') || WATCH.id === state.arg) return;
  leaveWatch();
  const id = state.arg;
  try {
    const room = await F.api.live.join(id, { as: 'parent-observer' });
    if (state.page !== 'watch' || state.arg !== id) { room.leave?.(); return; }
    WATCH.room = room; WATCH.id = id;
    WATCH.off.push(room.on('state', watchPaint), room.on('status', s => { if (s === 'closed' && $('#watch-status')) $('#watch-status').textContent = L('You left the session.'); }));
  } catch (e) { const st = $('#watch-status'); if (st) { st.setAttribute('role', 'alert'); st.textContent = F.errorText(e); } }
}
ACT.unwatch = () => { leaveWatch(); location.hash = '#schedule'; };

/* Safety: the family's opt-in for watching, per squad. */
async function watchCard() {
  const kids = D.kids.filter(k => k.squadId && !k.suspended); if (!kids.length) return '';
  const list = await Promise.all(kids.map(k => F.api.observe.status(k.id).catch(() => null)));
  return `<section class="card"><h2 style="margin-bottom:6px">${L('Watching a session')}</h2><p class="note" style="margin-bottom:10px">${L('Parents can sit in on a session to watch only, when every family in the squad agrees. Other children appear by first name, nothing is recorded, and the facilitator sees who is watching.')}</p>
    ${kids.map((k, i) => { const o = list[i]; if (!o) return ''; const t = squadOf(k), squadlive = t?.type === 'squadlive';
      return `<div class="set-row"><div class="grow"><b>${L('{name} squad', { name: esc(t?.name || '') })}</b> · ${esc(k.firstName)}<small>${o.allowed ? L('Every family agreed. Parents can watch.') : L('{n} of {total} families agreed.', { n: N(o.watchOptedIn), total: N(o.families) })}${o.ready ? '' : ` ${L('Watching opens once our live rooms support it.')}`}</small></div><button type="button" class="switch" role="switch" aria-checked="${o.mine.watch}" aria-label="${L('Allow parents to watch Squad {name}', { name: esc(t?.name || '') })}" data-act="optin" data-k="${esc(k.id)}" data-f="watch"></button></div>
      ${squadlive ? `<div class="set-row"><div class="grow"><b>${L('Sound too')}</b><small>${L('Watching parents can also hear the session. Only if every family agrees.')}</small></div><button type="button" class="switch" role="switch" aria-checked="${o.mine.voice}" aria-label="${L('Allow sound for Squad {name}', { name: esc(t?.name || '') })}" data-act="optin" data-k="${esc(k.id)}" data-f="voice" ${o.mine.watch ? '' : 'disabled'}></button></div>` : ''}
      ${F.mock && !o.allowed ? `<div class="proto-bar"><span>${L('Prototype only:')}</span><button type="button" data-act="protoobs" data-t="${esc(k.squadId)}">${L('Every other family in Squad {name} agrees', { name: esc(t?.name || '') })}</button></div>` : ''}`; }).join('')}</section>`;
}
ACT.optin = async el => {
  const k = kidById(el.dataset.k); let o; try { o = await F.api.observe.status(k.id); } catch (e) { return fail(e); }
  const watch = el.dataset.f === 'watch' ? !o.mine.watch : o.mine.watch, voice = el.dataset.f === 'voice' ? !o.mine.voice : (watch && o.mine.voice);
  try { await F.api.observe.setOptIn({ childId: k.id, watch, voice }); await render(); toast(L('Saved')); } catch (e) { fail(e); }
};
ACT.protoobs = async el => { F.mock?.observeAllOptIn?.(el.dataset.t); await render(); };
/* Cards the family made (each one is a consent record). */
async function cardsCard() {
  const list = await F.api.share.consents().catch(() => []); if (!list.length) return '';
  return `<section class="card"><h2 style="margin-bottom:6px">${L('Cards you shared')}</h2><p class="note">${L('Each card is a separate permission you gave.')}</p><div class="r-list">${list.map(x => `<div class="r-item"><span class="date"><b>${fd(x.at, { day: 'numeric' })}</b><small>${fd(x.at, { month: 'short' })}</small></span><span class="grow">“${T(x.text)}”<br><span class="note">${esc(kidById(x.childId)?.firstName || '')} · ${x.showName ? L('First name shown') : L('No name')}</span></span></div>`).join('')}</div></section>`;
}

const kidById = id => D.kids.find(x => x.id === id);

/* ---------- session cards: the parent's copy (F.api.cards.forChild) ----------
   One card for every session the child took part in, drawn by ../student/session-card.js in the child's own world.
   The parent can save or share any of them. "Let {name} share cards" (off unless the parent turns it on) decides whether
   the child's own Share button works; while it's off the child can only send a card here. */
const PC = { set: null, childId: null };
const SCard = () => F.sessionCard;
const cardsOf = async k => { const set = await F.api.cards.forChild(k.id); PC.set = set; PC.childId = k.id; return set; };
const pcById = id => PC.set?.cards.find(c => c.id === id);
const shareSwitch = (k, on) => `<div class="set-row"><div class="grow"><b>${L('Let {name} share cards', { name: esc(k.firstName) })}</b><small>${on ? L('On: {name} can share a card from their device.', { name: esc(k.firstName) }) : L('Off: {name} can only send cards to you.', { name: esc(k.firstName) })}</small></div><button type="button" class="switch" role="switch" aria-checked="${!!on}" aria-label="${L('Let {name} share cards', { name: esc(k.firstName) })}" data-act="cardshare" data-id="${esc(k.id)}"></button></div>`;
const pcTiles = list => list.map(c => `<li class="pc-tile">${SCard().html(c, { small: true, tag: 'button', attrs: `type="button" data-act="pcard" data-id="${esc(c.id)}"` })}${c.sentToParent ? `<span class="sc-sent">${L('Sent to you ✓')}</span>` : ''}</li>`).join('');
async function cardsTile(k) {
  let set; try { set = await cardsOf(k); } catch (e) { return ''; }
  const n = set.cards.length;
  return `<section class="card"><div class="card-top"><h2>${L('{name}’s session cards', { name: esc(k.firstName) })}</h2><span class="pill">${n === 1 ? L('1 card') : L('{n} cards', { n: N(n) })}</span></div>
    ${n ? `<ul class="sc-grid" style="margin-top:12px">${pcTiles(set.cards.slice(0, 2))}</ul>` : `<p class="note" style="margin-top:6px">${L('{name} gets a card for every session they take part in.', { name: esc(k.firstName) })}</p>`}
    <a class="btn btn-sm" style="margin-top:14px;align-self:flex-start" href="#cards">${L('See all cards')}</a></section>`;
}
async function kidCards() {
  const k = KID(), set = await cardsOf(k), sent = set.cards.filter(c => c.sentToParent).length;
  return `<div class="wrap wide">${pageHead(L('{name}’s session cards', { name: esc(k.firstName) }), L('A card for every session {name} took part in. Only {name}’s own first name, never other children or what anyone said.', { name: esc(k.firstName) }))}
  <section class="card">${shareSwitch(k, set.sharing)}<p class="note" style="margin-top:8px">${L('Children can’t post to social media from Flicky. You can save or share any card yourself.')}</p></section>
  <section class="card"><div class="card-top"><h2>${set.season ? L('Season {n}', { n: N(set.season.no) }) : L('Session cards')}</h2>${sent ? `<span class="pill pill-g">${sent === 1 ? L('1 sent to you') : L('{n} sent to you', { n: N(sent) })}</span>` : ''}</div>
    ${set.cards.length ? `<ul class="sc-grid" style="margin-top:12px">${pcTiles(set.cards)}</ul>` : `<p class="note">${L('{name} gets a card for every session they take part in.', { name: esc(k.firstName) })}</p>`}</section></div>`;
}
async function cardSettings() {
  if (!D.kids.length) return '';
  const sets = await Promise.all(D.kids.map(k => F.api.cards.forChild(k.id).catch(() => null)));
  return `<section class="card" id="cardshare"><h2 style="margin-bottom:4px">${L('Session cards')}</h2><p class="note">${L('Children can’t post to social media from Flicky. While sharing is off, they can only send a card to you.')}</p>${D.kids.map((k, i) => shareSwitch(k, sets[i]?.sharing)).join('')}</section>`;
}
ACT.cardshare = async el => {
  const on = el.getAttribute('aria-checked') !== 'true', k = kidById(el.dataset.id);
  try { await F.api.cards.setSharing(k.id, on); await render(); $(`[data-act=cardshare][data-id="${CSS.escape(k.id)}"]`)?.focus(); toast(on ? L('Saved. {name} can share cards.', { name: k.firstName }) : L('Saved. {name} can send cards to you only.', { name: k.firstName })); } catch (e) { fail(e); }
};
ACT.pcard = el => { const c = pcById(el.dataset.id); if (!c) return; openSheet(sheetHead('', esc(SCard().numberText(c))) + `<div class="sc-recap">${SCard().html(c, { cls: 'sc-big' })}<div class="sc-acts"><button type="button" class="btn" data-act="pcsave" data-id="${esc(c.id)}">${L('Save image')}</button><button type="button" class="btn btn-y" data-act="pcshare" data-id="${esc(c.id)}">${L('Share')}</button></div></div>`); };
ACT.pcsave = async el => { const c = pcById(el.dataset.id); if (!c) return; el.disabled = true; try { await SCard().save(c); toast(L('Card saved')); } catch (e) { fail(e); } finally { el.disabled = false; } };
ACT.pcshare = async el => { const c = pcById(el.dataset.id); if (!c) return; el.disabled = true; try { if (await SCard().share(c) === 'saved') toast(L('Card saved')); } catch (e) { fail(e); } finally { el.disabled = false; } };
ACT.kid = el => { kidId = el.dataset.id; store.set(KID_KEY, kidId); fmReset(); render(); };
ACT.friendLink = async el => { el.disabled = true; try { await F.api.friendLinks.create({ childId: el.dataset.k }); await render(); toast(L('Invite link ready')); } catch (e) { el.disabled = false; fail(e); } };
ACT.unfriendLink = async el => { try { await F.api.friendLinks.revoke(el.dataset.id); await render(); toast(L('Link stopped. Families who joined stay.')); } catch (e) { fail(e); } };
ACT.openr = async el => {
  const k = KID(); let r, prog;
  try { const [list, p] = await Promise.all([F.api.reports.list(k.id), F.api.reports.progress(k.id)]); r = list.find(x => x.id === el.dataset.id); prog = p; } catch (e) { return fail(e); }
  if (!r) return toast(F.errorText({ code: 'not_found' }));
  openSheet(sheetHead('', L('Week {n}', { n: N(r.week) })) + reportBody(k, r, prog));
};
ACT.more = () => moreSheet();
ACT.retry = () => render();
ACT.skip = async el => {
  const k = kidById(el.dataset.k), date = el.dataset.date;
  let s; try { s = (await F.api.sessions.upcoming(k.id, 12)).find(x => x.date === date); } catch (e) { return fail(e); }
  if (!s) return toast(F.errorText({ code: 'not_found' }));
  const who = s.facilitator ? esc(s.facilitator.firstName) : L('the squad');
  openSheet(sheetHead(av(k.firstName, k.colour), L('{name} can’t make it', { name: esc(k.firstName) })) + `<form class="form" id="skipform" data-k="${k.id}" data-date="${s.date}"><p>${fd(s.at, { weekday: 'long', day: 'numeric', month: 'long' })} · ${ft(s.at)}</p>
    <label class="field">${L('Reason (optional)')}<select name="why">${Object.entries(SKIP_L()).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
    <p class="note">${L('We’ll tell {who} so nobody waits. It won’t break {name}’s streak.', { who, name: esc(k.firstName) })}</p>
    <button class="btn btn-y" type="submit">${L('Let them know')}</button></form>`);
};
ACT.unskip = async el => { try { await F.api.sessions.unskip(el.dataset.k, el.dataset.date); await render(); toast(L('Back on the schedule')); } catch (e) { fail(e); } };
ACT.ics = async el => {
  const k = kidById(el.dataset.k), t = squadOf(k); if (!t) return toast(F.errorText({ code: 'not_found' }));
  let first; try { [first] = await F.api.sessions.upcoming(k.id, 1); } catch (e) { return fail(e); }
  if (!first) return toast(F.errorText({ code: 'not_found' }));
  const days = t.days.map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(','), hm = t.time.replace(':', '');
  const icsEsc = s => String(s).replace(/[\\;,]/g, m => `\\${m}`).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flicky//Parent app//EN', 'BEGIN:VEVENT', `UID:${k.id}-${t.id}@${cfg().links?.site || 'flicky'}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;TZID=${t.tz}:${first.date.replace(/-/g, '')}T${hm}00`, `DURATION:PT${first.minutes}M`, `RRULE:FREQ=WEEKLY;BYDAY=${days}`, `SUMMARY:${icsEsc(L('{name} · Flicky squad {squad}', { name: k.firstName, squad: t.name }))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  dl(`flicky-${t.id}-${k.id}.ics`, ics, 'text/calendar');
  toast(L('{name}’s sessions added to your calendar file', { name: k.firstName }));
};
ACT.dl = async el => { try { const text = await F.api.reports.text(el.dataset.id), k = KID(); dl(`flicky-${k.id}-week-${el.dataset.week}.txt`, text); toast(L('Report downloaded')); } catch (e) { fail(e); } };
ACT.share = async () => { try { await navigator.clipboard.writeText(location.href); toast(L('Link copied')); } catch { toast(L('Copy the address bar to share')); } };
/* The family code is never in family.get: it is revealed behind the emailed code (purpose 'code'), and hidden again on leaving. */
const CODE = { v: null };
ACT.showcode = async () => { try { CODE.v = (await F.acct.guard('code', () => F.api.family.revealCode())).code; await render(); $('[data-act=hidecode]')?.focus(); } catch (e) { if (e?.code !== 'cancelled') fail(e); } };
ACT.hidecode = async () => { CODE.v = null; await render(); $('[data-act=showcode]')?.focus(); };
ACT.concern = () => openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">🛟</span>', L('Raise a concern')) + `<form class="form" id="concernform"><label class="field">${L('About')}<select name="kid">${D.kids.map(k => `<option value="${esc(k.id)}" ${k.id === KID().id ? 'selected' : ''}>${esc(k.firstName)}</option>`).join('')}</select></label><label class="field">${L('What happened?')}<textarea name="what" required maxlength="${cfg().limits.messageMax || 1000}"></textarea></label><p class="note">${L('Our safeguarding lead reads every concern the same day.')}</p><button class="btn btn-y" type="submit">${L('Send')}</button></form>`);
ACT.previewas = async el => { try { await F.api.auth.mockAs(el.dataset.id); location.href = '../student/#home'; } catch (e) { fail(e); } };
ACT.copy = async el => { try { await navigator.clipboard.writeText(el.dataset.code); toast(L('Link copied')); } catch { toast(L('Copy the link above to share it')); } };
ACT.inv = async el => { try { const text = await billing('invoiceText', el.dataset.id); dl(`flicky-invoice-${el.dataset.ref}.txt`, text); toast(L('Invoice downloaded')); } catch (e) { fail(e); } };
ACT.thread = async el => {
  let t = D.threads.find(x => x.id === el.dataset.id); if (!t) return;
  if (t.unread) { try { t = await F.api.messages.markRead(t.id); D.threads = D.threads.map(x => x.id === t.id ? t : x); } catch (e) { /* still show it */ } }
  openThread(t); renderShell();
  if (state.page === 'messages') $('#view').querySelector(`[data-id="${esc(t.id)}"] .pill-c`)?.remove();
};
ACT.support = async () => { try { const t = await F.api.messages.support(); if (!D.threads.some(x => x.id === t.id)) D.threads.push(t); openThread(t); } catch (e) { fail(e); } };
ACT.jhelp = async el => { const on = el.getAttribute('aria-checked') !== 'true'; try { await F.api.family.setJuniorHelpers(el.dataset.id, on); await render(); $(`[data-act=jhelp][data-id="${CSS.escape(el.dataset.id)}"]`)?.focus(); toast(on ? L('Saved. Junior helpers may support their sessions.') : L('Saved. No junior helpers in their sessions.')); } catch (e) { fail(e); } };
ACT.notif = async el => { const k = el.dataset.k, notify = { ...(D.me.notify || {}) }; notify[k] = !notify[k]; try { D.me = await F.api.profile.update({ notify }); el.setAttribute('aria-checked', String(!!D.me.notify[k])); } catch (e) { fail(e); } };
ACT.twofa = async el => { try { D.me = await F.api.profile.update({ twoFactor: !D.me.twoFactor }); el.setAttribute('aria-checked', String(!!D.me.twoFactor)); toast(D.me.twoFactor ? L('Two-step sign-in on') : L('Two-step sign-in off')); } catch (e) { fail(e); } };
ACT.editkid = el => { const k = kidById(el.dataset.id); openSheet(sheetHead(av(k.firstName, k.colour), L('Edit {name}', { name: esc(k.firstName) })) + `<form class="form" id="kidform" data-id="${esc(k.id)}"><label class="field">${L('First name')}<input name="name" value="${esc(k.firstName)}" maxlength="${cfg().limits.childNameMax}" required autofocus><small>${L('Use their first name only, never a surname. Their facilitator and the children in their squad see it.')} <a class="link" href="../account/#children">${L('Change age or remove')}</a></small></label><button class="btn btn-y" type="submit">${L('Save')}</button></form>`); };
ACT.signout = async () => { try { await F.api.auth.signOut(); location.href = '../onboarding/#signin'; } catch (e) { fail(e); } };

/* ---------- shell, render, routes ---------- */
const PAGES = { home, reports, progress, schedule, athome, invite, safety, account, billing: billingPage, messages, settings, debate, watch, cards: kidCards };
const state = { page: 'home', arg: null };
function renderShell() {
  const unread = D.threads.filter(t => t.unread).length, needs = consentOk() ? 0 : 1;
  const badge = k => k === 'messages' && unread ? `<span class="dot">${N(unread)}</span>` : k === 'safety' && needs ? `<span class="dot">${N(needs)}</span>` : '';
  const cur = SUB[state.page]?.[0] || state.page;
  $('.tabs-nav').innerHTML = NAV.map(([k, n, c]) => `<a href="#${k}" class="${PHONE.includes(k) ? '' : 'd-only'}" ${cur === k ? 'aria-current="page"' : ''}><span class="ic" style="--c:${c}">${icon(I[k])}</span><span>${navL(n)}</span>${badge(k)}</a>`).join('') +
    `<a href="#more" class="m-only" data-act="more" ${PHONE.includes(cur) ? '' : 'aria-current="page"'}><span class="ic" style="--c:#eee6cc">${icon(I.more)}</span><span>${L('More')}</span>${needs ? `<span class="dot">${N(needs)}</span>` : ''}</a>`;
  $('.me-box').innerHTML = `${av(fullName(D.me), '#ffc93c')}<div><b>${esc(fullName(D.me))}</b><small>${L('Parent · {names}', { names: esc(fmt.list(D.kids.map(k => k.firstName))) })}</small></div>`;
  $('.top-stats').innerHTML = `<span data-lang-slot></span><a class="stat-chip" href="#messages" aria-label="${L('Messages')}">💬${unread ? `<b>${N(unread)}</b>` : ''}</a><a class="stat-chip" href="#account" aria-label="${L('Account')}">${av(fullName(D.me), '#ffc93c')}</a>`;
  F.i18n.mount();
}
let renderN = 0;
async function render() {
  const n = ++renderN, page = state.page;
  renderShell();
  document.title = L('{page} · Flicky', { page: SUB[page] ? subL(SUB[page][1]) : navL(NAV.find(x => x[0] === page)[1]) });
  if (page !== 'watch') leaveWatch();
  const view = $('#view');
  if (!view.firstElementChild) view.innerHTML = `<div class="wrap wide"><p class="note">${L('Loading…')}</p></div>`;
  try {
    const html = await PAGES[page]();
    if (n !== renderN) return;
    view.innerHTML = html;
    F.i18n.mount(view);
    watchLive();
    if (page === 'watch') watchJoin();
  } catch (e) {
    if (n !== renderN) return;
    console.warn('[parent]', e);
    view.innerHTML = `<div class="wrap wide"><section class="card"><p>${F.errorText(e)}</p><button type="button" class="btn btn-sm" style="margin-top:12px" data-act="retry">${L('Try again')}</button></section></div>`;
  }
}
async function route() {
  const [p0, ...rest] = location.hash.slice(1).split('/'), p = ALIAS[p0] || p0, arg = rest.length ? decodeURIComponent(rest.join('/')) : null;
  if (p === 'more') { history.replaceState(null, '', `#${state.page}${state.arg ? `/${encodeURIComponent(state.arg)}` : ''}`); return moreSheet(); }
  const prev = state.page; state.page = PAGES[p] ? p : 'home'; state.arg = arg;
  if (prev !== state.page) CODE.v = null;
  closeSheet(); await render(); scrollTo(0, 0);
  if (prev !== state.page) $('#view').focus({ preventScroll: true });
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-close]');
  if (!el) return;
  if (el.dataset.act) { if (el.tagName === 'A') e.preventDefault(); return ACT[el.dataset.act]?.(el, e); }
  if (el.tagName !== 'A') e.preventDefault();
  closeSheet();
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('[type="submit"]');
  const busy = on => { if (btn) btn.disabled = on; };
  try {
    busy(true);
    if (f.id === 'skipform') { const k = kidById(f.dataset.k); const s = SCHED.list.find(x => x.childId === k.id && x.date === f.dataset.date); await F.api.sessions.skip(k.id, f.dataset.date, f.elements.why.value); closeSheet(); await render(); const fac = s?.facilitator || squadOf(k)?.facilitator; toast(fac ? L('Thanks. {who} knows {name} won’t be there.', { who: fac.firstName, name: k.firstName }) : L('Thanks. The squad knows {name} won’t be there.', { name: k.firstName })); }
    if (f.id === 'concernform') { if (!f.elements.what.value.trim()) { f.elements.what.focus(); return; } const r = await F.api.safety.raiseConcern({ childId: f.elements.kid.value, text: f.elements.what.value }); closeSheet(); if (state.page === 'safety') await render(); toast(L('Sent. Reference {ref}. Our safeguarding lead will reply today.', { ref: r.ref })); }
    if (f.id === 'replyform') { const r = f.elements.r.value.trim(); if (!r) { f.elements.r.focus(); return; } const t = await F.api.messages.reply(f.dataset.id, r); D.threads = D.threads.some(x => x.id === t.id) ? D.threads.map(x => x.id === t.id ? t : x) : [...D.threads, t]; $('#thread').outerHTML = threadHtml(t); f.reset(); toast(L('Sent')); $('#thread').scrollTop = 1e6; if (state.page === 'messages') render(); }
    if (f.id === 'fmform') await fmSubmit(f);
    if (f.id === 'cardform') {
      const src = CARD.src, err = f.querySelector('.form-err');
      if (!f.elements.ok.checked) { err.hidden = false; err.textContent = L('Tick the box to agree first.'); f.elements.ok.focus(); return; }
      const m = await F.api.share.bestReasonCard({ childId: src.childId, reportId: src.reportId, sessionId: src.sessionId, feedId: src.feedId === '' ? undefined : src.feedId, showName: f.elements.name.checked, consent: true, idempotencyKey: src.key });
      CARD.made = { ...m, question: m.question || src.q };
      f.outerHTML = `<div class="form">${cardHtml(m.text, m.firstName, CARD.made.question)}<p class="note" role="status">${L('Card made. Download it or copy the text to share.')}</p><div class="row" style="flex-wrap:wrap"><button type="button" class="btn btn-y" data-act="cardpng">${L('Download image')}</button><button type="button" class="btn" data-act="cardcopy">${L('Copy text')}</button></div></div>`;
      $('.sheet [data-act="cardpng"]')?.focus();
    }
    if (f.id === 'kidform') { const n = f.elements.name.value.trim(); if (!n) { f.elements.name.focus(); return; } const { child: c } = await F.api.children.correct(f.dataset.id, { firstName: n.slice(0, cfg().limits.childNameMax) }); D.kids = D.kids.map(k => k.id === c.id ? { ...k, ...c } : k); closeSheet(); await render(); toast(L('Saved')); }
  } catch (err) { fail(err); } finally { busy(false); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.body.classList.contains('sheet-open')) closeSheet();
  if (e.key === 'Tab' && document.body.classList.contains('sheet-open')) {
    const f = [...$('.sheet').querySelectorAll('button,a,textarea,input,select')].filter(x => !x.disabled);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});

/* ---------- start ---------- */
/* Start-up. A visitor who isn't signed in is sent to sign in by boot; any other failure shows the error and a retry. */
const startFail = e => {
  console.warn('[parent] start-up failed', e);
  $('#view').innerHTML = `<div class="wrap wide"><section class="card" role="alert"><p>${esc(F.errorText(e))}</p><button type="button" class="btn btn-sm" style="margin-top:12px" id="start-retry">${esc(F.L('Try again'))}</button></section></div>`;
  $('#start-retry').addEventListener('click', start, { once: true });
};
let started = false;
async function start() {
  $('#view').innerHTML = '';
  try {
    if (!F.config) await F.boot({ app: 'parent', roles: ['parent'], signIn: '../onboarding/#signin' });
  } catch (e) { if (e?.code === 'signed_out') return; return startFail(e); }
  try {
    const [me, family, threads] = await Promise.all([F.api.profile.get(), F.api.family.get(), F.api.messages.threads()]);
    Object.assign(D, { me, family, threads, kids: family.children });
    const squads = await Promise.all([...new Set(D.kids.map(k => k.squadId).filter(Boolean))].map(id => F.api.squads.get(id).catch(() => null)));
    squads.filter(Boolean).forEach(t => { D.squads[t.id] = t; });
    if (!D.kids.some(k => k.id === kidId)) kidId = D.kids[0]?.id;
  } catch (e) { if (e?.code === 'signed_out') { location.replace(`../onboarding/#signin`); return; } return startFail(e); }
  if (!started) { started = true; addEventListener('hashchange', route); }
  route();
}
start();
})();
