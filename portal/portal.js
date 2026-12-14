/* Flicky admin portal: shell, sign-in, Overview, Students, Guardians, Squads, Referrals.
   Every record comes from Flicky.api.admin.* (mock/portal.js today). The API only returns what the signed-in staff
   role may see, so the page never holds data it shouldn't. portal-ops.js, portal-biz.js and portal-plus.js add the
   other pages through window.FlickyPortal. */
(() => {
'use strict';
const F = window.Flicky, L = F.L, esc = F.esc, fmt = F.i18n.fmt;
const $ = (s, r = document) => r.querySelector(s);
const day = 864e5;
const P = window.FlickyPortal = {};
const api = () => F.api.admin;

/* ---------- formatting ---------- */
const date = (d, o = { day: 'numeric', month: 'short' }) => fmt.date(d, o);
const dateY = d => fmt.date(d, { day: 'numeric', month: 'short', year: 'numeric' });
const num = n => fmt.number(n);
const pct = n => fmt.number(n / 100, { style: 'percent', maximumFractionDigits: 0 });
const money = (n, cur = F.config?.currency) => fmt.money(n, cur);
const daysAgo = ts => { const n = Math.max(0, Math.floor((Date.now() - ts) / day)); return n === 0 ? L('Today') : n === 1 ? L('Yesterday') : L('{n} days ago', { n }); };
const ago = ts => { const h = Math.max(0, Math.round((Date.now() - ts) / 36e5)); return h < 1 ? L('Just now') : h < 24 ? L('{n} h ago', { n: h }) : daysAgo(ts); };
const initials = n => String(n || '?').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();

/* ---------- time zones: each squad runs in its own zone ---------- */
/* Session times come from the API (the shared schedule, holidays and skips included); the page never works them out.
   One format everywhere: fmt.when(t, tz) (weekday, date · time) and fmt.clock(t, tz) (time), with the zone named. */
const tzName = (tz, at = Date.now()) => { try { return new Intl.DateTimeFormat(F.i18n.locale, { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(at)).find(x => x.type === 'timeZoneName')?.value || tz; } catch (e) { return tz; } };
const timeIn = (at, tz) => fmt.clock(at, tz);
/* A squad's wall-clock time ('16:30') in the same clock format. */
const wall = hhmm => { const [h, m] = String(hhmm || '').split(':').map(Number); return /^\d/.test(hhmm || '') && Number.isFinite(h) ? fmt.clock(Date.UTC(2024, 0, 1, h, m || 0), 'UTC') : '–'; };
/* "Wed, 16 Dec · 4:00 PM (GST)": a time in a named zone. */
const whenIn = (at, tz) => `${fmt.when(at, tz)} (${tzName(tz, at)})`;
const dayNames = days => fmt.list((days || []).map(d => fmt.date(new Date(2024, 0, 7 + d), { weekday: 'short' })));
const schedule = t => t?.days?.length ? L('{days} · {time} ({zone})', { days: dayNames(t.days), time: wall(t.time), zone: tzName(t.tz) }) : '–';

/* ---------- labels (functions, so they use the loaded language) ---------- */
const PAGE = k => ({ overview: L('Overview'), sessions: L('Sessions'), safety: L('Safety'), students: L('Kids'), guardians: L('Families'), facilitators: L('Facilitators'), schools: L('Schools'), squads: L('Squads'), placement: L('Placement'), questions: L('Content'), flick: L('Flick quality'), events: L('Events'), billing: L('Billing'), referrals: L('Partners'), analytics: L('Reports'), messages: L('Messages'), settings: L('Settings'), school: L('Your school') }[k] || k);
const ROLE = k => ({ owner: L('Owner'), safeguarding: L('Safeguarding lead'), support: L('Support'), finance: L('Finance'), programme: L('Programme') }[k] || k);
const PERM = k => ({ students: L('See students and scores'), transcripts: L('See session transcripts'), safety: L('Act on safety flags'), billing: L('Billing and refunds'), programme: L('Edit questions and squads'), message: L('Message families'), observe: L('Observe live sessions'), settings: L('Change settings and roles'), juniors: L('Approve junior helpers') }[k] || k);
const planName = id => L(F.config?.plans?.[id]?.name || id);
const STATUS = k => ({ active: L('Active'), trial: L('Free trial'), paused: L('Paused'), cancelled: L('Cancelled') }[k] || k);

/* ---------- data: cached per render, cleared after every change ---------- */
const cache = new Map();
const get = (key, fn) => { if (!cache.has(key)) cache.set(key, fn().catch(e => { cache.delete(key); throw e; })); return cache.get(key); };
const fresh = () => cache.clear();
/* Runs a change through the API. On success: clears the cache, re-renders and shows `ok`. On failure: shows the reason. */
const write = async (promise, ok) => {
  try { const r = await promise; fresh(); await render(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); return r; }
  catch (e) { toast(F.errorText(e)); return undefined; }
};
const can = perm => !!P.me?.perms.includes(perm);
const canPage = p => !!P.me?.pages.includes(p);

/* ---------- small pieces ---------- */
const I = {
  overview: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  students: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  guardians: '<circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9.5" r="2.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M15.5 14.2c3 .1 5.5 2.1 5.5 5.3"/>',
  squads: '<circle cx="12" cy="5.5" r="2.5"/><circle cx="5" cy="17" r="2.5"/><circle cx="19" cy="17" r="2.5"/><path d="M10.6 7.7 6.4 14.8M13.4 7.7l4.2 7.1M7.5 17h9"/>',
  referrals: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z"/><path d="M14 5v14" stroke-dasharray="2 2.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  report: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  school: '<path d="M3 10 12 5l9 5-9 5z"/><path d="M7 12v5c3 2 7 2 10 0v-5M21 10v6"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
};
const icon = (k, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[k] || I.overview}</svg>`;
const av = (name, c, cls = '') => `<span class="av ${cls}" style="--c:${esc(c || '#9aa1b8')}" aria-hidden="true">${esc(initials(name))}</span>`;
const tag = tr => tr ? `<span class="tag" style="--c:${esc(tr.colour)}">${esc(tr.name)}</span>` : `<span class="none">${L('No squad yet')}</span>`;
const scoreCell = (v, col) => v == null ? '<span class="none">–</span>' : `<span class="score"><b>${num(v)}</b><span class="bar" style="--b:${col}"><i style="width:${v}%"></i></span></span>`;
const spark = (pts, col) => { if (!pts || pts.length < 2) return ''; const mx = Math.max(...pts), mn = Math.min(...pts); const p = pts.map((v, i) => `${(i / (pts.length - 1) * 80 + 2).toFixed(1)},${(26 - (v - mn) / ((mx - mn) || 1) * 22).toFixed(1)}`).join(' '); return `<svg class="spark" viewBox="0 0 84 30" aria-hidden="true"><polyline points="${p}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };
const empty = (title = L('Nothing matches that.'), sub = L('Try another filter or search.')) => `<div class="empty"><img src="../assets/flick-icon.svg" alt=""><h3>${title}</h3><p>${sub}</p></div>`;
const tip = text => `<button type="button" class="tip" data-tip="${esc(text)}" aria-label="${esc(text)}">?</button>`;
const head = (title, sub, right = '') => `<div class="top"><div><h1>${title}</h1><p>${sub}</p></div><div class="top-right">${right}</div></div>`;
const pill = (cls, txt) => `<span class="pill ${cls}">${txt}</span>`;
const rows = items => `<div class="rows">${items.map(([k, v]) => `<div><span class="k">${k}</span><span class="grow">${v}</span></div>`).join('')}</div>`;
const sect = (title, body) => `<div class="sect"><h3>${title}</h3>${body}</div>`;
const tabs = (key, list, cur) => `<div class="tabs" role="tablist">${list.map(([k, l, n]) => `<button type="button" role="tab" data-act="tab" data-key="${key}" data-val="${k}" aria-selected="${cur === k}">${l}${n ? `<span>${num(n)}</span>` : ''}</button>`).join('')}</div>`;
const planPill = plan => plan === 'squadlive' ? pill('pill-blue', planName('squadlive')) : pill('pill-y', planName(plan));
const lastTxt = r => r.lastAt == null ? `<span class="none">${L('Not started')}</span>` : Date.now() - r.lastAt >= 14 * day ? pill('pill-coral', daysAgo(r.lastAt)) : daysAgo(r.lastAt);
/* A designed empty state for pages that need a later build phase, instead of made-up numbers. */
const later = (title, sub, heading, text, phase) => head(title, sub) + `<section class="card"><div class="empty"><img src="../assets/flick-icon.svg" alt=""><h3>${heading}</h3><p>${text}</p>${pill('pill-grey', L('Arrives in phase {n}', { n: phase }))}</div></section>`;
/* Downloads rows as a CSV file. */
const csv = (name, headRow, list) => {
  const body = [headRow, ...list].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* Why a move was refused, in words (moveChildren's `invalid` details). Shown with textContent, so not escaped. */
const moveError = (x, squad) => x.reason === 'schoolHours' ? L('{squad} meets during school hours for ages {band}.', { squad, band: x.ageBand || '' }) : x.free != null ? L('{squad} has only {n} places free', { squad, n: num(x.free) }) : x.ageBand ? L('{squad} is for ages {band}.', { squad, band: x.ageBand }) : F.errorText(x);
/* ---------- drawer, toast, confirm ---------- */
const drawer = $('.drawer');
let lastFocus = null;
/* A drawer that holds something live (an observed session) registers a clean-up that runs when it closes or is replaced. */
let drawerCleanup = null;
const runCleanup = () => { const f = drawerCleanup; drawerCleanup = null; if (f) { try { f(); } catch (e) { console.error(e); } } };
const onDrawerClose = fn => { drawerCleanup = fn; };
function openDrawer(html) {
  runCleanup();
  if (!document.body.classList.contains('open')) lastFocus = document.activeElement;
  drawer.innerHTML = html;
  document.body.classList.add('open');
  requestAnimationFrame(() => (drawer.querySelector('[autofocus]') || drawer.querySelector('.d-close'))?.focus());
}
function closeDrawer() { runCleanup(); document.body.classList.remove('open'); if (lastFocus?.isConnected) lastFocus.focus(); }
const dHead = (left, title, sub) => `<div class="d-head">${left}<div><h2 id="d-title">${title}</h2><p>${sub}</p></div><button type="button" class="d-close" data-close aria-label="${esc(L('Close'))}">${icon('close')}</button></div>`;
let toastT;
function toast(msg) { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }
/* In-app confirm (replaces window.confirm). Resolves true when the person confirms. */
const confirmBox = (() => { const el = document.createElement('div'); el.className = 'lock confirm'; el.hidden = true; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'cf-t'); el.setAttribute('aria-describedby', 'cf-p'); document.body.append(el); return el; })();
const confirmDialog = ({ title, text, ok, danger }) => new Promise(res => {
  const back = document.activeElement;
  confirmBox.innerHTML = `<div class="lock-box"><h2 id="cf-t">${esc(title)}</h2><p id="cf-p">${esc(text)}</p><div class="d-actions" style="justify-content:center"><button type="button" class="btn ${danger ? 'btn-stop' : 'btn-y'}" data-cf="1">${esc(ok)}</button><button type="button" class="btn" data-cf="0">${esc(L('Cancel'))}</button></div></div>`;
  confirmBox.hidden = false;
  const done = v => { confirmBox.hidden = true; confirmBox.onclick = null; confirmBox.onkeydown = null; back?.focus?.(); res(v); };
  confirmBox.onclick = e => { const b = e.target.closest('[data-cf]'); if (b) done(b.dataset.cf === '1'); else if (e.target === confirmBox) done(false); };
  confirmBox.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } if (e.key === 'Tab') { const b = [...confirmBox.querySelectorAll('button')]; const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); } };
  confirmBox.querySelector('[data-cf="0"]').focus();
});

/* ---------- pages ---------- */
const state = { page: 'overview', sf: 'all', sq: '', gq: '', tf: 'all', sp: 0, sel: new Set() };
const PER = 10;
const PAGES = {}, DRAWERS = {}, ACTS = {}, EXT = { student: [], guardian: [], squad: [], top: [] };
const ext = (k, o) => EXT[k].map(f => f(o)).join('');

async function overview() {
  const o = await get('overview', () => api().overview());
  const kpis = [
    [L('Guardians'), o.counts.guardians, o.newThisWeek.guardians, 'guardians', o.trend.guardians, '#ffe3a1'],
    [L('Students'), o.counts.students, o.newThisWeek.students, 'students', o.trend.students, '#d7f0c4'],
    [L('Active squads'), o.counts.squads, null, 'squads', null, '#d9e6ff'],
    [L('Reports this week'), o.counts.reportsWeek, null, 'report', null, '#ffd6e6'],
  ];
  const now = Date.now(), t0 = new Date(); t0.setHours(0, 0, 0, 0); const t1 = +t0 + day, t2 = t1 + day;
  const byId = Object.fromEntries((o.squads || []).map(tr => [tr.id, tr]));
  const slots = (o.sessions || []).filter(x => byId[x.squadId]).map(x => ({ tr: byId[x.squadId], at: x.at, holiday: x.holiday, school: x.schoolHours }));
  const todayS = slots.filter(x => x.at >= +t0 && x.at < t1), tomS = slots.filter(x => x.at >= t1 && x.at < t2);
  const nextAt = todayS.find(x => x.at > now && !x.holiday)?.at;
  const sessRow = ({ tr, at, holiday, school }) => `<div class="sess"><time>${esc(fmt.clock(at, tr.tz))}<small style="display:block;color:var(--muted);font-size:11px">${esc(tzName(tr.tz, at))}</small></time><div class="who"><b>${tag(tr)}</b><small>${esc(tr.facilitator?.name || L('Flick only (Playground)'))}${tr.question ? ` · ${esc(tr.question.text)}` : ''}</small></div><span class="seats">${L('{n}/{max} kids', { n: num(tr.count), max: num(tr.max) })}</span>${school ? `${pill('pill-coral', L('During school hours'))} ` : ''}${holiday ? pill('pill-grey', L('Holiday')) : at < now ? pill('pill-grey', L('Earlier')) : at === nextAt ? pill('pill-y', L('Next')) : pill('pill-grey', L('Later'))}</div>`;
  const a = o.attention, items = [];
  if (a.highFlags?.length) items.push([a.highFlags.length, L('High safety flags open'), fmt.list([...new Set(a.highFlags.map(f => P.category(f.category)))]), `<button type="button" class="btn btn-sm btn-y" data-go="safety">${L('Review')}</button>`, true]);
  if (a.consentReviews) items.push([a.consentReviews, L('Signed consent forms to review'), L('Children can’t join until someone decides.'), `<button type="button" class="btn btn-sm btn-y" data-act="goTab" data-go="safety" data-key="safetyTab" data-val="reviews">${L('Review')}</button>`, true]);
  if (a.refunds) items.push([a.refunds, L('Refunds to decide'), L('Billing > Refunds'), `<button type="button" class="btn btn-sm" data-act="goTab" data-go="billing" data-key="billTab" data-val="refunds">${L('Open')}</button>`]);
  if (a.juniors) items.push([a.juniors, L('Junior helper applications'), L('A parent said yes. Now it’s our turn.'), `<button type="button" class="btn btn-sm" data-act="goTab" data-go="facilitators" data-key="facTab" data-val="juniors">${L('Open')}</button>`]);
  if (a.checks?.length) items.push([a.checks.length, L('Background checks expiring'), a.checks.map(c => `${esc(c.name)} · ${date(c.validTo)}`).join(', '), `<button type="button" class="btn btn-sm" data-open="fac:${esc(a.checks[0].id)}">${L('Open')}</button>`]);
  if (a.noSquad != null) items.push([a.noSquad, L('Students have no squad yet'), L('New sign-ups waiting to be placed.'), `<button type="button" class="btn btn-sm" data-go="${canPage('placement') ? 'placement' : 'students'}" data-filter="nosquad">${L('Assign')}</button>`]);
  if (a.inactive != null) items.push([a.inactive, L('Students missed 2 weeks'), L('No session for 14+ days.'), `<button type="button" class="btn btn-sm" data-go="students" data-filter="inactive">${L('View')}</button>`]);
  if (a.openSeats != null) items.push([a.openSeats, L('Squads have room'), L('Places for new students.'), `<button type="button" class="btn btn-sm" data-go="squads" data-tfilter="open">${L('See squads')}</button>`]);
  const maxGain = o.movers?.[0]?.gain || 1;
  const left = [
    o.squads ? `<section class="card"><div class="card-head"><h2>${L('Today')}</h2><a href="#squads">${L('Squads')}</a></div>${todayS.map(sessRow).join('') || `<p class="foot-note">${L('No sessions today.')}</p>`}
      <div class="card-head" style="margin:18px 0 6px"><h2 style="font-size:16px;color:var(--muted)">${L('Tomorrow')}</h2></div>${tomS.map(sessRow).join('') || `<p class="foot-note">${L('No sessions tomorrow.')}</p>`}
      <p class="foot-note">${L('Times in each squad’s time zone. Today and Tomorrow are in yours ({zone}).', { zone: esc(tzName(Intl.DateTimeFormat().resolvedOptions().timeZone)) })}</p></section>` : '',
    o.movers ? `<section class="card"><div class="card-head"><div><h2>${L('Biggest improvers')}</h2><p class="foot-note" style="margin:2px 0 0">${L('Logic and Character gained over the last 2 sessions')}</p></div><a href="#students">${L('See all')}</a></div>
      ${o.movers.map(s => `<div class="mover" data-student="${esc(s.id)}" role="button" tabindex="0" style="cursor:pointer">${av(s.firstName, s.colour)}<div><b>${esc(s.firstName)}</b><small>${L('{squad} · Age {age}', { squad: esc(s.squad?.name || ''), age: num(s.age) })}</small></div><span class="bar"><i style="width:${Math.round(s.gain / maxGain * 100)}%"></i></span><span class="plus">+${num(s.gain)}</span></div>`).join('') || `<p class="foot-note">${L('No change yet.')}</p>`}</section>` : '',
  ].join('');
  const right = [
    items.length ? `<section class="card attn"><div class="card-head"><div><h2>${L('Needs attention')}</h2><p class="foot-note" style="margin:2px 0 0">${L('Things that need a person.')}</p></div><img class="flick" src="../assets/flick-icon.svg" alt=""></div>
      ${items.map(([n, t, sub, btn, hot]) => `<div class="att-item"><span class="n"${hot ? ' style="color:var(--coral)"' : ''}>${num(n)}</span><p>${t}<small>${sub}</small></p>${btn}</div>`).join('')}</section>` : '',
    o.latest ? `<section class="card"><div class="card-head"><h2>${L('Latest sessions')}</h2><a href="#students">${L('See all')}</a></div>
      ${o.latest.map(s => `<div class="rep" data-student="${esc(s.id)}" role="button" tabindex="0" style="cursor:pointer">${av(s.firstName, s.colour)}<div><b>${esc(s.firstName)}</b><small>${L('{squad} · Logic {logic} · Character {character}', { squad: esc(s.squad?.name || ''), logic: num(s.logic), character: num(s.character) })}</small></div><time>${date(s.lastAt)}</time></div>`).join('')}</section>` : '',
  ].join('');
  return head(L('Overview'), L('What is happening today, and who needs a hand.')) + `
  <div class="kpis">${kpis.map(([k, v, d, ic, pts, bg]) => `<div class="kpi"><span><i style="--k:${bg}">${icon(ic)}</i>${k}</span><b>${num(v)}</b>${spark(pts, '#172140')}<em class="delta" style="font-style:normal">${d ? L('+{n} this week', { n: num(d) }) : `<span style="color:var(--muted)">${d === 0 ? L('No change') : '&nbsp;'}</span>`}</em></div>`).join('')}</div>
  <div class="ov-grid"><div class="ov-col">${left}</div><div class="ov-col">${right}</div></div>`;
}

const SF = { all: () => true, nosquad: s => !s.squad, inactive: s => s.lastAt && Date.now() - s.lastAt >= 14 * day, new: s => s.since && Date.now() - s.since <= 7 * day };
async function studentsPage() {
  const all = await get('students', () => api().students());
  const squads = can('programme') ? await get('squads', () => api().squads()) : [];
  const q = state.sq.trim().toLowerCase();
  const list = all.filter(SF[state.sf]).filter(s => !q || s.firstName.toLowerCase().includes(q) || s.guardianName.toLowerCase().includes(q)).sort((a, b) => a.firstName.localeCompare(b.firstName, F.i18n.locale));
  const chips = [['all', L('All')], ['nosquad', L('No squad')], ['inactive', L('Inactive 14+ days')], ['new', L('New this week')]].map(([k, l]) => `<button type="button" class="chip" data-sf="${k}" aria-pressed="${state.sf === k}">${l}<span>${num(all.filter(SF[k]).length)}</span></button>`).join('');
  const pages = Math.max(1, Math.ceil(list.length / PER)); state.sp = Math.min(state.sp, pages - 1);
  const shown = list.slice(state.sp * PER, state.sp * PER + PER), allOn = shown.length && shown.every(s => state.sel.has(s.id));
  const pager = list.length > PER ? `<div class="pager"><span>${L('Showing {from}–{to} of {n}', { from: num(state.sp * PER + 1), to: num(state.sp * PER + shown.length), n: num(list.length) })}</span><div><button type="button" class="btn btn-sm" data-act="sp" data-d="-1" ${state.sp ? '' : 'disabled'} aria-label="${esc(L('Previous page'))}"><span class="flip-rtl" aria-hidden="true">←</span></button><b>${num(state.sp + 1)} / ${num(pages)}</b><button type="button" class="btn btn-sm" data-act="sp" data-d="1" ${state.sp < pages - 1 ? '' : 'disabled'} aria-label="${esc(L('Next page'))}"><span class="flip-rtl" aria-hidden="true">→</span></button></div></div>` : '';
  const bulk = state.sel.size ? `<div class="bulk" role="region" aria-label="${esc(L('Selected students'))}"><b>${L('{n} selected', { n: num(state.sel.size) })}</b>${can('message') ? `<button type="button" class="btn btn-sm btn-y" data-act="bulkMsg">${L('Message families')}</button>` : ''}${can('programme') ? `<label class="bulk-move"><span class="sr">${L('Move squad')}</span><select data-act-change="bulkMove"><option value="">${L('Move to squad…')}</option>${squads.map(x => `<option value="${esc(x.id)}">${esc(x.name)} (${num(x.count)}/${num(x.max)})</option>`).join('')}</select></label>` : ''}<button type="button" class="btn btn-sm" data-act="bulkCsv">${L('Export CSV')}</button><button type="button" class="btn btn-sm" data-act="bulkClear">${L('Clear')}</button></div>` : '';
  return head(PAGE('students'), L('Every child, their squad and how their thinking is growing.')) + `<div class="toolbar"><div class="chips" role="group" aria-label="${esc(L('Filter'))}">${chips}</div><label class="search">${icon('search')}<span class="sr">${L('Search')}</span><input type="search" id="sq" placeholder="${esc(L('Search student or guardian'))}" value="${esc(state.sq)}"></label></div>
  <div class="card table-card">${list.length ? `<table><thead><tr><th class="sel-col" data-act="selAll"><input type="checkbox" aria-label="${esc(L('Select all on this page'))}" ${allOn ? 'checked' : ''}></th><th>${L('Student')}</th><th>${L('Guardian')}</th><th>${L('Squad')}</th><th>${L('Logic')}</th><th>${L('Character')}</th><th>${L('Evidence')}</th><th>${L('Last session')}</th></tr></thead><tbody>${shown.map(s => `<tr data-student="${esc(s.id)}" tabindex="0" ${state.sel.has(s.id) ? 'class="is-sel"' : ''}><td class="sel-col" data-act="sel" data-id="${esc(s.id)}"><input type="checkbox" aria-label="${esc(L('Select {name}', { name: s.firstName }))}" ${state.sel.has(s.id) ? 'checked' : ''}></td><td class="wide"><div class="person">${av(s.firstName, s.colour)}<div><b>${esc(s.firstName)}</b><small>${L('Age {age}', { age: num(s.age) })}</small></div></div></td><td data-l="${esc(L('Guardian'))}" class="hide-m">${esc(s.guardianName)}</td><td data-l="${esc(L('Squad'))}">${tag(s.squad)}</td><td data-l="${esc(L('Logic'))}">${scoreCell(s.logic, 'var(--blue)')}</td><td data-l="${esc(L('Character'))}">${scoreCell(s.character, 'var(--green)')}</td><td data-l="${esc(L('Evidence'))}" class="num hide-m">${s.evidence != null ? num(s.evidence) : '–'}</td><td data-l="${esc(L('Last session'))}">${lastTxt(s)}</td></tr>`).join('')}</tbody></table>` : empty()}</div>${pager}${bulk}`;
}

async function guardiansPage() {
  const all = await get('guardians', () => api().guardians());
  const q = state.gq.trim().toLowerCase();
  const list = all.filter(g => !q || g.name.toLowerCase().includes(q) || g.email.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, F.i18n.locale));
  const kids = g => g.children ? esc(fmt.list(g.children.map(k => k.firstName))) : (g.childCount === 1 ? L('1 child') : L('{n} children', { n: num(g.childCount) }));
  return head(PAGE('guardians'), L('Parent accounts, their children and plans.')) + `<div class="toolbar"><span></span><label class="search">${icon('search')}<span class="sr">${L('Search')}</span><input type="search" id="gq" placeholder="${esc(L('Search name or email'))}" value="${esc(state.gq)}"></label></div>
  <div class="card table-card">${list.length ? `<table><thead><tr><th>${L('Guardian')}</th><th>${L('Children')}</th><th>${L('Plan')}</th><th>${L('Joined')}</th></tr></thead><tbody>${list.map(g => `<tr data-guardian="${esc(g.id)}" tabindex="0"><td class="wide"><div class="person">${av(g.name, g.colour)}<div><b>${esc(g.name)}</b><small>${esc(g.email)}</small></div></div></td><td data-l="${esc(L('Children'))}">${kids(g)}</td><td data-l="${esc(L('Plan'))}">${planPill(g.plan)}</td><td data-l="${esc(L('Joined'))}" class="hide-m">${dateY(g.since)}</td></tr>`).join('')}</tbody></table>` : empty()}</div>`;
}

const TF = { all: () => true, open: tr => tr.count < tr.max, squadlive: tr => tr.type === 'squadlive', playground: tr => tr.type === 'playground' };
async function squadsPage() {
  const all = await get('squads', () => api().squads());
  const list = all.filter(TF[state.tf]);
  const chips = [['all', L('All')], ['open', L('Has room')], ['squadlive', planName('squadlive')], ['playground', planName('playground')]].map(([k, l]) => `<button type="button" class="chip" data-tf="${k}" aria-pressed="${state.tf === k}">${l}<span>${num(all.filter(TF[k]).length)}</span></button>`).join('');
  return head(L('Squads'), L('Every squad, how full it is and how it’s doing.'), can('programme') ? `<button type="button" class="btn btn-y" data-act="newSquad">${icon('plus')}${L('New squad')}</button>` : '') + `<div class="toolbar"><div class="chips" role="group" aria-label="${esc(L('Filter'))}">${chips}</div></div>
  ${can('programme') ? `<p class="foot-note" style="margin-top:0">${L('To fill a squad, use Placement. To rebalance, open a kid and move them, or select several kids and move them together.')}</p>` : ''}
  <div class="squads">${list.map(tr => `<button type="button" class="squad" data-squad="${esc(tr.id)}" style="--c:${esc(tr.colour)}"><h3>${esc(tr.name)} ${tr.count >= tr.max ? pill('pill-grey', L('Full')) : pill('pill-green', L('{n} places free', { n: num(tr.max - tr.count) }))}</h3>
    <p class="q"><small>${L('This week’s question')}</small>${tr.question ? esc(tr.question.text) : L('Flick will pick')}</p>
    <div class="fill"><span class="bar" style="--b:${esc(tr.colour)}"><i style="width:${tr.count / tr.max * 100}%"></i></span>${num(tr.count)}/${num(tr.max)}</div>
    <div class="squad-stats"><div>${L('Avg Logic')}<b>${tr.avgLogic != null ? num(tr.avgLogic) : '–'}</b></div><div>${L('Avg Character')}<b>${tr.avgCharacter != null ? num(tr.avgCharacter) : '–'}</b></div><div>${esc(dayNames(tr.days))}<b>${esc(wall(tr.time))}</b></div></div>
    <p class="foot-note" style="margin:0">${esc(tr.facilitator?.name || L('Flick only (Playground)'))} · ${L('Ages {band}', { band: esc(tr.ageBand) })} · ${esc(tzName(tr.tz))}</p></button>`).join('') || empty()}</div>`;
}

async function referralsPage() {
  const rt = state.refTab || 'partners', tb = tabs('refTab', [['partners', L('Codes and commission')], ['payouts', L('Payouts')], ['families', L('Family referrals')], ['friendLinks', L('Bring a friend')]], rt);
  if (rt !== 'partners' && P.p37?.[rt]) return head(PAGE('referrals'), L('Partners, their codes and commission, and families who bring friends.')) + tb + await P.p37[rt]();
  const r = await get('referrals', () => api().referrals());
  const act = r.codes.filter(c => c.active);
  const KIND = k => ({ school: L('School'), tutoring: L('Tutoring centre'), community: L('Parent community'), other: L('Other') }[k] || L('Other'));
  return head(PAGE('referrals'), L('Partners, their codes and commission, and families who bring friends.'), `<button type="button" class="btn btn-y" data-newcode>${icon('plus')}${L('New code')}</button>`) + tb + `
  <div class="ref-stats"><div class="card"><span>${L('Sign-ups through codes')}</span><b>${num(r.totals.uses)}</b></div><div class="card"><span>${L('Discount given per month')}</span><b>${money(r.totals.discount, r.currency)}</b></div><div class="card"><span>${L('Commission owed per month')}</span><b>${money(r.totals.commission, r.currency)}</b></div></div>
  <div class="card table-card"><table><thead><tr><th>${L('Code')}</th><th>${L('Partner')}</th><th>${L('Discount')}</th><th>${L('Commission')}</th><th>${L('Students')}</th><th>${L('Active')}</th></tr></thead><tbody>${r.codes.map(c => `<tr style="cursor:default"><td class="wide"><span class="code" dir="ltr">${esc(c.code)}</span></td><td data-l="${esc(L('Partner'))}" class="wide"><b>${esc(c.partner)}</b><br><small style="color:var(--muted)">${esc(KIND(c.kind))} · <span dir="ltr">${esc(c.email)}</span></small>${c.link ? `<br><small class="code" dir="ltr">${esc(c.link)}</small>` : ''}</td><td data-l="${esc(L('Discount'))}">${pct(c.discountPct)}</td><td data-l="${esc(L('Commission'))}">${pct(c.commissionPct)}</td><td data-l="${esc(L('Students'))}">${num(c.uses)}</td><td data-l="${esc(L('Active'))}"><button type="button" class="switch" role="switch" aria-checked="${c.active}" aria-label="${esc(L('Active: {code}', { code: c.code }))}" data-ref="${esc(c.code)}"></button></td></tr>`).join('')}</tbody></table></div>
  <p class="foot-note">${L('{n} of {total} codes active. Amounts use today’s plan prices.', { n: num(act.length), total: num(r.codes.length) })}</p>`;
}

/* ---------- drawers ---------- */
function chart(hist) {
  if (hist.length < 2) return '';
  const W = 480, H = 170, px = 28, py = 12, x = i => px + i * (W - px - 10) / (hist.length - 1), y = v => py + (100 - v) / 100 * (H - py - 22);
  const line = (k, c) => `<polyline points="${hist.map((h, i) => `${x(i).toFixed(1)},${y(h[k]).toFixed(1)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(hist.length - 1)}" cy="${y(hist.at(-1)[k])}" r="5" fill="${c}" stroke="#fff" stroke-width="2"/>`;
  const grid = [25, 50, 75, 100].map(v => `<line x1="${px}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" stroke="#f0ead6" stroke-width="1.5"/><text x="${px - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5d6584" font-weight="700">${num(v)}</text>`).join('');
  const lbl = [0, hist.length - 1].map(i => `<text x="${x(i)}" y="${H - 4}" text-anchor="${i ? 'end' : 'start'}" font-size="11" fill="#5d6584" font-weight="700">${esc(date(hist[i].at))}</text>`).join('');
  return `<div class="chart" dir="ltr"><div class="legend"><span><i style="--c:var(--blue)"></i>${L('Logic')}</span><span><i style="--c:var(--green)"></i>${L('Character')}</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L('Progress over the last 8 sessions'))}">${grid}${line('logic', '#2f6fe0')}${line('character', '#1f9d5c')}${lbl}</svg></div>`;
}

DRAWERS.student = async id => {
  let s; try { s = await api().student(id); } catch (e) { return toast(F.errorText(e)); }
  const h = s.history, prev = h.at(-3), dL = prev && h.at(-1).logic - prev.logic, dF = prev && h.at(-1).character - prev.character;
  const squads = can('programme') ? await get('squads', () => api().squads()).catch(() => []) : [];
  const tile = (k, v, d, tp) => `<div class="tile"><span>${k} ${tip(tp)}</span><b>${v != null ? num(v) : '–'}</b>${d > 0 ? `<small>${L('+{n} in 2 sessions', { n: num(d) })}</small>` : '<small style="color:var(--muted)">&nbsp;</small>'}</div>`;
  /* Only squads that pass the matching rules: same age band and plan (moveChildren checks squad size as well). */
  const band = F.config.ageBands.find(b => s.age >= b.min && s.age <= b.max)?.id;
  const opts = squads.filter(x => x.id === s.squad?.id || (x.ageBand === band && (!s.plan || x.type === s.plan))).map(x => `<option value="${esc(x.id)}" ${x.id === s.squad?.id ? 'selected' : ''} ${x.id !== s.squad?.id && x.count >= x.max ? 'disabled' : ''}>${esc(x.name)} (${num(x.count)}/${num(x.max)})</option>`).join('');
  openDrawer(dHead(av(s.firstName, s.colour, 'av-lg'), esc(s.firstName), `${L('Age {age}', { age: num(s.age) })} · ${s.squad ? esc(s.squad.name) : L('No squad yet')}`) + `<div class="d-body">
    <div class="d-actions">${can('programme') ? `<label class="field" style="flex:1;min-width:180px"><span class="sr">${L('Move squad')}</span><select data-move="${esc(s.id)}" aria-label="${esc(L('Move squad'))}">${s.squad ? '' : `<option value="" selected>${L('Move to squad…')}</option>`}${opts}</select></label>` : ''}${can('message') ? `<button type="button" class="btn btn-sm" data-act="msgFamily" data-family="${esc(s.guardian.familyId)}" data-name="${esc(s.guardian.name)}">${L('Message guardian')}</button>` : ''}</div>
    <div class="tiles">${tile(L('Logic'), s.logic, dL, L('Spotting flaws, ordering steps and solving logic battles. Out of 100.'))}${tile(L('Character'), s.character, dF, L('Honesty, Fairness, Humility and Kindness while reasoning, from Flick and the facilitator. Out of 100.'))}${tile(L('Evidence'), s.evidence, null, L('How often a child backs a claim with a fact or an example. Average per session, out of 5.'))}</div>
    ${h.length ? `<div class="sect"><h3>${L('Progress over the last 8 sessions')}</h3>${chart(h)}</div>` : `<div class="empty" style="padding:28px 10px"><img src="../assets/flick-icon.svg" alt=""><p>${L('New sign-ups waiting to be placed.')}</p></div>`}
    ${sect(L('Guardian'), rows([[L('Guardian'), can('message') || canPage('guardians') ? `<button type="button" class="link" data-guardian="${esc(s.guardian.familyId)}">${esc(s.guardian.name)}</button>` : esc(s.guardian.name)], [L('Email'), `<span dir="ltr">${esc(s.guardian.email || '')}</span>`], [L('Plan'), planName(s.plan)]]))}
    ${ext('student', s)}
  </div>`);
};

DRAWERS.guardian = async id => {
  let g; try { g = await api().guardian(id); } catch (e) { return toast(F.errorText(e)); }
  const kidsLine = g.childCount === 1 ? L('1 child') : L('{n} children', { n: num(g.childCount) });
  openDrawer(dHead(av(g.name, g.colour, 'av-lg'), esc(g.name), `${kidsLine} · ${L('Joined {date}', { date: dateY(g.since) })}`) + `<div class="d-body">
    <div class="d-actions">${can('message') ? `<button type="button" class="btn btn-sm btn-y" data-act="msgFamily" data-family="${esc(g.id)}" data-name="${esc(g.name)}">${L('Message guardian')}</button>` : ''}</div>
    ${g.children ? sect(L('Children'), `<div class="rows">${g.children.map(k => `<div data-student="${esc(k.id)}" role="button" tabindex="0" style="cursor:pointer">${av(k.firstName, k.colour)}<span class="grow"><b>${esc(k.firstName)}</b><br><small style="color:var(--muted)">${L('Age {age}', { age: num(k.age) })}</small></span>${tag(k.squad)}</div>`).join('')}</div>`) : ''}
    ${sect(L('Plan'), rows([[L('Plan'), planName(g.plan)], [L('Status'), STATUS(g.status)], ...(g.status === 'paused' && g.pausedUntil ? [[L('Paused until'), dateY(g.pausedUntil)]] : g.status === 'trial' && g.trialEnds ? [[L('Trial ends'), dateY(g.trialEnds)]] : g.nextPay ? [[L('Next payment'), dateY(g.nextPay)]] : []), [L('Email'), `<span dir="ltr">${esc(g.email)}</span>`]]))}
    ${ext('guardian', g)}
  </div>`);
};

DRAWERS.squad = async id => {
  let tr; try { tr = await api().squad(id); } catch (e) { return toast(F.errorText(e)); }
  const next = tr.upcoming.find(x => !x.holiday && !x.demo && x.at > Date.now())?.at;
  openDrawer(dHead(`<span class="av av-lg" style="--c:${esc(tr.colour)};border-radius:18px" aria-hidden="true">${esc(tr.name[0])}</span>`, esc(tr.name), `${esc(schedule(tr))} · ${esc(tr.facilitator?.name || L('Flick only (Playground)'))}`) + `<div class="d-body">
    <div class="d-actions">${can('programme') && canPage('placement') ? `<button type="button" class="btn btn-sm btn-y" data-go="placement">${icon('plus')}${L('Add student')}</button>` : ''}${can('programme') && canPage('questions') ? `<button type="button" class="btn btn-sm" data-act="goPlan">${L('Change question')}</button>` : ''}</div>
    <div class="tiles"><div class="tile"><span>${L('Members')}</span><b>${num(tr.count)}/${num(tr.max)}</b></div><div class="tile"><span>${L('Avg Logic')}</span><b>${tr.avgLogic != null ? num(tr.avgLogic) : '–'}</b></div><div class="tile"><span>${L('Avg Character')}</span><b>${tr.avgCharacter != null ? num(tr.avgCharacter) : '–'}</b></div></div>
    ${sect(L('This week’s question'), `<div class="rows"><div><b style="font-size:16px">${tr.question ? esc(tr.question.text) : L('Flick will pick')}</b></div></div>`)}
    ${sect(L('Members'), `<div class="rows">${tr.members.map(s => `<div data-student="${esc(s.id)}" role="button" tabindex="0" style="cursor:pointer">${av(s.firstName, s.colour)}<span class="grow"><b>${esc(s.firstName)}</b></span><span class="num" style="color:var(--blue)">${s.logic != null ? num(s.logic) : '–'}</span><span class="num" style="color:var(--green)">${s.character != null ? num(s.character) : '–'}</span></div>`).join('') || `<div>${L('No students yet')}</div>`}</div>`)}
    ${sect(L('Fit'), rows([[L('Ages'), esc(tr.ageBand)], [L('Plan'), planName(tr.type)], [L('Time zone'), esc(tzName(tr.tz))], [L('Language'), esc(F.i18n.LANGS[tr.language]?.name || tr.language)], [L('Waitlist match'), tr.waitlistMatches === 1 ? L('1 child') : L('{n} children', { n: num(tr.waitlistMatches) })], [L('Next session'), next ? esc(whenIn(next, tr.tz)) : '–']]))}
    ${sect(L('Schedule'), `<p class="foot-note" style="margin-bottom:8px">${L('Times in the squad’s zone ({zone}) and yours.', { zone: esc(tzName(tr.tz)) })}</p><div class="rows">${tr.upcoming.map(x => sessLine(x, tr)).join('') || `<div>${L('No sessions planned.')}</div>`}</div>`)}
    ${sect(L('Attendance'), tr.past.length ? `<div class="att-list">${tr.past.map(x => `<details class="att-sess"><summary><span class="k">${date(x.at, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tr.tz })}</span><span class="grow">${L('{n} of {m} came', { n: num(x.attendance?.came || 0), m: num(x.attendance?.of || 0) })}${x.attendance?.late ? ` · ${x.attendance.late === 1 ? L('1 late') : L('{n} late', { n: num(x.attendance.late) })}` : ''}</span>${x.sample ? pill('pill-grey', L('Sample data')) : ''}${x.demo ? pill('pill-grey', L('Demo')) : ''}</summary>${attRows(x.rows)}</details>`).join('')}</div>` : `<p class="foot-note">${L('Attendance shows here after each session.')}</p>`)}
    ${ext('squad', tr)}
  </div>`);
};
/* One session in a list: day and time in the squad's zone, the viewer's time, its state, and Observe when it is running. */
/* A session inside school hours for the squad's age band (config.matching.schoolHours) is listed with a warning. */
const schoolPill = x => x.schoolHours ? ` ${pill('pill-coral', L('During school hours'))}` : '';
const STATE = x => ({ live: pill('pill-green', x.roundName ? L('Live · {round}', { round: ROUND(x.roundName) }) : L('Live')), open: pill('pill-y', L('Room open')), planned: pill('pill-grey', L('Planned')), holiday: pill('pill-grey', L('Holiday')), ended: x.attendance ? pill('pill-blue', L('{n} of {m} came', { n: num(x.attendance.came), m: num(x.attendance.of) })) : pill('pill-grey', L('Ended')) }[x.status] || '');
/* Round names: ids from config.live.rounds (stand, reason, faceoff, catch, rethink), shown in the page's language. */
const ROUND = r => { const x = (F.config?.live?.rounds || []).find(y => y.id === r); return x ? L(x.name) : esc(r || ''); };
const sessLine = (x, tr) => `<div><span class="k">${esc(whenIn(x.at, tr.tz))}</span><span class="grow"><small style="color:var(--muted)">${L('{time} your time', { time: esc(fmt.clock(x.at)) })}${x.holiday ? ` · ${esc(L(x.holiday))}` : ''}${x.demo ? ` · ${L('Demo')}` : ''}</small></span>${STATE(x)}${schoolPill(x)}${(x.status === 'live' || x.status === 'open') && can('observe') ? `<button type="button" class="btn btn-sm btn-y" data-act="observe" data-id="${esc(x.id)}">${L('Observe live')}</button>` : ''}</div>`;
const attRows = list => `<div class="rows">${list.map(r => `<div>${av(r.firstName, r.colour)}<span class="grow"><b>${esc(r.firstName)}</b></span>${r.attended ? (r.late ? pill('pill-y', L('Joined late')) : pill('pill-green', L('Attended'))) : pill('pill-coral', L('Missed'))}<span class="num" style="min-width:64px;text-align:end">${r.attended ? L('{n} min', { n: num(r.minutes) }) : '–'}</span></div>`).join('') || `<div>${L('No one was booked.')}</div>`}</div>`;

function codeDrawer() {
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">%</span>`, L('New code'), L('Partner discounts and commission. Changes only affect new checkouts.')) + `<div class="d-body"><form class="form" id="codeform" novalidate>
    <label class="field">${L('Code')}<input name="code" required pattern="[A-Z0-9\\-]{3,20}" maxlength="20" autocomplete="off" autofocus dir="ltr" placeholder="SCHOOL10" style="text-transform:uppercase;font-family:ui-monospace,Menlo,monospace"><small>${L('Letters, numbers and dashes. Families type this at checkout.')}</small></label>
    <label class="field">${L('Partner name')}<input name="partner" required maxlength="60"></label>
    <label class="field">${L('Kind of partner')}<select name="kind">${Object.keys(F.config?.partners?.kinds || { school: 1, tutoring: 1, community: 1, other: 1 }).map(k => `<option value="${esc(k)}">${esc({ school: L('School'), tutoring: L('Tutoring centre'), community: L('Parent community'), other: L('Other') }[k] || L('Other'))}</option>`).join('')}</select><small>${L('Partners refer families only. Commission lasts a set number of months for each kind.')}</small></label>
    <label class="field">${L('Contact email')}<input name="email" type="email" required maxlength="80" dir="ltr" placeholder="name@partner.example"></label>
    <div class="two"><label class="field">${L('Discount (%)')}<input name="disc" type="number" min="0" max="50" value="10" required></label><label class="field">${L('Commission (%)')}<input name="comm" type="number" min="0" max="${num(F.config?.partners?.maxCommissionPct ?? 40)}" placeholder="${esc(L('Default for the kind'))}"></label></div>
    <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p>
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Create code')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div>
  </form></div>`);
}

/* New squad: name, plan, ages, language, values pack, time zone, days and time. The server checks every field. */
const ZONES = () => [...new Set([...(F.config?.places ? Object.keys(F.config.places) : []), 'Asia/Dubai', 'Asia/Riyadh', 'Europe/London', 'Europe/Paris', 'America/New_York'])];
ACTS.newSquad = () => {
  const plans = Object.keys(F.config.plans), packs = Array.isArray(F.config.valuesPacks) ? F.config.valuesPacks : Object.values(F.config.valuesPacks || {});
  const dayBox = d => `<label class="check"><input type="checkbox" name="day" value="${d}" ${[1, 3].includes(d) ? 'checked' : ''}>${esc(fmt.date(new Date(2024, 0, 7 + d), { weekday: 'short' }))}</label>`;
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">+</span>`, L('New squad'), L('An empty squad. Fill it from Placement.')) + `<div class="d-body"><form class="form" id="squadform" novalidate>
    <label class="field">${L('Squad name')}<input name="name" required maxlength="30" autofocus></label>
    <div class="two"><label class="field">${L('Plan')}<select name="type">${plans.map(k => `<option value="${esc(k)}">${esc(planName(k))}</option>`).join('')}</select></label><label class="field">${L('Ages')}<select name="ageBand">${F.config.ageBands.map(b => `<option value="${esc(b.id)}">${esc(b.id)}</option>`).join('')}</select></label></div>
    <div class="two"><label class="field">${L('Language')}<select name="language">${Object.entries(F.i18n.LANGS).map(([k, m]) => `<option value="${esc(k)}">${esc(m.name)}</option>`).join('')}</select></label><label class="field">${L('Values pack')}<select name="valuesPack">${packs.map(x => `<option value="${esc(x.id)}">${esc(L(x.name))}</option>`).join('')}</select></label></div>
    <div class="two"><label class="field">${L('Time zone')}<select name="tz">${ZONES().map(z => `<option value="${esc(z)}">${esc(z)} (${esc(tzName(z))})</option>`).join('')}</select></label><label class="field">${L('Start time')}<input name="time" type="time" required value="16:00"></label></div>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend>${L('Days ({n} a week)', { n: num(F.config.plans[plans[0]]?.perWeek || 2) })}</legend><div style="display:flex;gap:12px;flex-wrap:wrap">${[0, 1, 2, 3, 4, 5, 6].map(dayBox).join('')}</div></fieldset>
    <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p>
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Create squad')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
};
document.addEventListener('submit', async e => {
  if (e.target.id !== 'squadform') return;
  e.preventDefault();
  const f = e.target, err = f.querySelector('.form-err'), v = Object.fromEntries(new FormData(f)), days = [...f.querySelectorAll('input[name="day"]:checked')].map(x => +x.value);
  if (!v.name.trim()) { err.textContent = L('Give the squad a name.'); f.name.focus(); return; }
  try { await api().createSquad({ ...v, name: v.name.trim(), days }); }
  catch (x) { err.textContent = x.exists ? L('A squad called {name} already exists.', { name: v.name.trim() }) : x.field === 'days' ? L('Pick {n} days.', { n: num(F.config.plans[v.type]?.perWeek || 2) }) : x.field ? L('Please check: {field}', { field: f.querySelector(`[name="${x.field}"]`)?.closest('label')?.firstChild.textContent.trim() || x.field }) : F.errorText(x); return; }
  closeDrawer(); fresh(); render(); toast(L('Squad created: {name}', { name: v.name.trim() }));
});

/* ---------- shell ---------- */
const NAV = [
  [() => L('Today'), ['overview', 'sessions', 'safety']],
  [() => L('People'), ['students', 'guardians', 'facilitators', 'schools']],
  [() => L('Programme'), ['squads', 'placement', 'questions', 'events', 'flick']],
  [() => L('Business'), ['billing', 'referrals', 'analytics']],
  [() => L('Support'), ['messages', 'settings']],
];
const PRIMARY = ['overview', 'sessions', 'students', 'safety', 'school'];
const BADGES = {};
const visible = ks => ks.filter(k => PAGES[k] && canPage(k));
function navLink(k) {
  const n = BADGES[k] || 0;
  return `<a href="#${k}" class="${PRIMARY.includes(k) ? 'pri' : ''}" ${state.page === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${PAGE(k)}</span>${n ? `<span class="count">${num(n)}</span>` : ''}</a>`;
}
let notes = [];
function renderNav() {
  const groups = P.me.pages.includes('school') ? [[() => '', ['school']]] : NAV;
  $('.nav').innerHTML = groups.map(([g, ks]) => { const v = visible(ks); return v.length ? `<div class="nav-group">${g() ? `<p>${g()}</p>` : ''}${v.map(navLink).join('')}</div>` : ''; }).join('') +
    (visible(NAV.flatMap(g => g[1])).some(k => !PRIMARY.includes(k)) ? `<button type="button" class="more-btn" data-act="more" ${PRIMARY.includes(state.page) ? '' : 'aria-current="page"'}><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg><span>${L('More')}</span></button>` : '');
  $('.util-today').textContent = fmt.when(Date.now());
  const unread = notes.filter(n => !n.read).length;
  document.querySelectorAll('.bell-count').forEach(b => { b.textContent = unread ? num(unread) : ''; b.hidden = !unread; });
}
/* Badge counts come from the same role-filtered API calls the pages use. */
async function refreshBadges() {
  const jobs = [];
  if (canPage('overview') && !P.me.pages.includes('school')) jobs.push(get('overview', () => api().overview()).then(o => { BADGES.students = o.attention.noSquad || 0; BADGES.placement = o.attention.noSquad || 0; }));
  if (canPage('safety')) jobs.push(get('flags', () => api().safetyFlags()).then(f => { BADGES.safety = f.filter(x => x.status === 'open').length; }));
  if (canPage('messages')) jobs.push(get('tickets', () => api().tickets()).then(t => { BADGES.messages = t.list.filter(x => x.unread).length; }));
  if (!P.me.pages.includes('school')) jobs.push(get('notes', () => api().notifications()).then(n => { notes = n; }));
  await Promise.allSettled(jobs); renderNav();
}
const banner = () => P.me.staffRole && P.me.staffRole !== 'owner' ? `<div class="preview-bar" role="status"><span>${L('Signed in as {role} · {n} of {total} pages', { role: `<b>${esc(ROLE(P.me.staffRole))}</b>`, n: num(P.me.pages.length), total: num(Object.keys(P.perm.pages).length) })}</span></div>` : '';
let seq = 0;
async function render(keepFocus) {
  const my = ++seq, f = keepFocus && document.activeElement?.id, pos = f && document.activeElement.selectionStart;
  renderNav();
  let html;
  try { html = canPage(state.page) && PAGES[state.page] ? await PAGES[state.page]() : `<div class="empty" style="margin-top:40px"><img src="../assets/flick-icon.svg" alt=""><h3>${L('This role can’t open this page')}</h3><p>${L('Ask the owner to change your role.')}</p></div>`; }
  catch (e) { html = `<div class="empty" style="margin-top:40px"><img src="../assets/flick-icon.svg" alt=""><h3>${F.errorText(e)}</h3><p><button type="button" class="btn btn-sm" data-act="retry">${L('Try again')}</button></p></div>`; }
  if (my !== seq) return;
  $('#view').innerHTML = ext('top') + banner() + html;
  document.title = L('{page} · Flicky Admin', { page: PAGE(state.page) });
  if (f) { const el = document.getElementById(f); if (el) { el.focus(); if (el.setSelectionRange && pos != null) el.setSelectionRange(pos, pos); } }
  refreshBadges();
}
ACTS.retry = () => { fresh(); render(); };
ACTS.goTab = el => { state[el.dataset.key] = el.dataset.val; if (location.hash === `#${el.dataset.go}`) route(); else location.hash = el.dataset.go; };
const home = () => P.me.pages.includes('school') ? 'school' : 'overview';
/* Leaving a page closes its drawer and runs the drawer's clean-up, so an observed room is left (C5). */
function route() { const p = location.hash.slice(1); state.page = PAGES[p] && canPage(p) ? p : home(); runCleanup(); document.body.classList.remove('open'); render(); scrollTo(0, 0); }
addEventListener('pagehide', runCleanup);

document.addEventListener('click', e => {
  const el = e.target.closest('[data-open],[data-act],[data-close],[data-sf],[data-tf],[data-go],[data-student],[data-guardian],[data-squad],[data-newcode],[data-ref],[data-mock]');
  if (!el || !P.me && !el.matches('[data-act],[data-mock]')) return;
  const d = el.dataset;
  if (d.open) { const [k, id] = d.open.split(':'); return DRAWERS[k]?.(id, el); }
  if (d.act) return ACTS[d.act]?.(el, e);
  if (d.close !== undefined) return closeDrawer();
  if (d.sf) { state.sf = d.sf; state.sp = 0; return render(); }
  if (d.tf) { state.tf = d.tf; return render(); }
  if (d.go) { if (d.filter && d.go === 'students') state.sf = d.filter; if (d.tfilter) state.tf = d.tfilter; document.body.classList.remove('open'); if (location.hash === `#${d.go}`) route(); else location.hash = d.go; return; }
  if (d.ref) return write(api().toggleReferral(d.ref), r => L('{code}: {state}', { code: d.ref, state: r.active ? L('on') : L('off') }));
  if (d.newcode !== undefined) return codeDrawer();
  if (d.student) return DRAWERS.student(d.student);
  if (d.guardian) return DRAWERS.guardian(d.guardian);
  if (d.squad) return DRAWERS.squad(d.squad);
});
document.addEventListener('keydown', e => {
  if (!confirmBox.hidden) return;
  if (e.key === 'Escape' && document.body.classList.contains('open')) return closeDrawer();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-student],tr[data-guardian],tr[data-open],div[data-student][role=button],div[data-open][role=button]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Tab' && document.body.classList.contains('open')) {
    const f = [...drawer.querySelectorAll('button,input,select,textarea,summary,[tabindex="0"]')].filter(x => x.offsetParent);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'sq') { state.sq = e.target.value; state.sp = 0; render(true); }
  if (e.target.id === 'gq') { state.gq = e.target.value; render(true); }
  if (e.target.name === 'code' && e.target.closest('#codeform')) e.target.value = e.target.value.toUpperCase().replace(/\s/g, '-');
});
document.addEventListener('change', async e => {
  if (e.target.dataset.move && e.target.value) {
    const id = e.target.dataset.move, tid = e.target.value;
    const name = (e.target.selectedOptions[0]?.textContent || '').replace(/\s*\(.*\)$/, '');
    let r; try { r = await api().moveChildren([id], tid); } catch (x) { toast(moveError(x, name)); DRAWERS.student(id); return; }
    fresh(); await render(); toast(L('Moved to {squad}', { squad: name }));
    if (r) DRAWERS.student(id);
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'codeform') {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.form-err');
    if (!f.checkValidity()) { const bad = f.querySelector(':invalid'); err.textContent = L('Please check: {field}', { field: bad.closest('label').firstChild.textContent.trim() }); bad.focus(); return; }
    const v = Object.fromEntries(new FormData(f));
    try { await api().createReferral({ code: v.code, partner: v.partner, email: v.email, kind: v.kind, discountPct: +v.disc, ...(v.comm !== '' ? { commissionPct: +v.comm } : {}) }); }
    catch (x) { err.textContent = x.exists ? L('{code} already exists.', { code: v.code }) : F.errorText(x); return; }
    closeDrawer(); fresh(); render(); toast(L('Code created: {code}', { code: v.code }));
  }
});

/* ---------- global search (⌘K): the server searches only what this role may see ---------- */
const cmdk = $('.cmdk');
let hits = [], searchSeq = 0;
const hitSub = h => ({ student: () => L('Age {age} · {squad}', { age: num(h.age), squad: h.squad || L('No squad yet') }), guardian: () => h.email, squad: () => h.question, facilitator: () => h.country, school: () => h.city, question: () => `${P.qType(h.type)} · ${h.ageBand}`, ticket: () => h.guardian, page: () => '' }[h.kind]?.() || '');
const hitKind = k => ({ student: L('Student'), guardian: L('Guardian'), squad: L('Squad'), facilitator: L('Facilitator'), school: L('School'), question: L('Question'), ticket: L('Ticket'), page: L('Page') }[k]);
const hitGo = h => ({ student: () => DRAWERS.student(h.id), guardian: () => DRAWERS.guardian(h.id), squad: () => DRAWERS.squad(h.id), facilitator: () => DRAWERS.fac?.(h.id), school: () => DRAWERS.school?.(h.id), question: () => DRAWERS.q?.(h.id), ticket: () => DRAWERS.ticket?.(h.id), page: () => { location.hash = h.id; } }[h.kind]?.());
async function runSearch() {
  const raw = $('#cmdk-q').value.trim(), q = raw.toLowerCase(), box = $('.cmdk-res'), my = ++searchSeq;
  if (!q) { hits = []; box.innerHTML = `<p class="cmdk-hint">${L('Search students, guardians, facilitators, squads, schools, questions or pages.')}</p>`; return; }
  const pages = P.me.pages.filter(k => PAGES[k] && PAGE(k).toLowerCase().includes(q)).map(k => ({ kind: 'page', id: k, label: PAGE(k), colour: '#172140' }));
  let found = []; try { found = await api().search(raw); } catch (e) { found = []; }
  if (my !== searchSeq) return;
  hits = [...found, ...pages].slice(0, 12);
  box.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="cmdk-hit" data-hit="${i}" role="option">${av(h.label, h.colour)}<span><b>${esc(h.label)}</b><small>${esc(hitSub(h))}</small></span><em>${esc(hitKind(h.kind))}</em></button>`).join('') : `<p class="cmdk-hint">${L('Nothing matches that.')}</p>`;
}
ACTS.search = () => { cmdk.hidden = false; $('#cmdk-q').value = ''; runSearch(); $('#cmdk-q').focus(); };
const closeSearch = () => { cmdk.hidden = true; };
cmdk.addEventListener('click', e => { const h = e.target.closest('[data-hit]'); if (h) { closeSearch(); hitGo(hits[+h.dataset.hit]); } else if (e.target === cmdk) closeSearch(); });
cmdk.addEventListener('input', runSearch);
cmdk.addEventListener('keydown', e => {
  const list = [...cmdk.querySelectorAll('.cmdk-hit')], i = list.indexOf(document.activeElement);
  if (e.key === 'Escape') { closeSearch(); return; }
  if (e.key === 'ArrowDown') { e.preventDefault(); (list[i + 1] || list[0])?.focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); (i <= 0 ? $('#cmdk-q') : list[i - 1]).focus(); }
  if (e.key === 'Enter' && document.activeElement.id === 'cmdk-q' && list[0]) { e.preventDefault(); list[0].click(); }
});
document.addEventListener('keydown', e => { if (P.me && !P.me.pages.includes('school') && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdk.hidden ? ACTS.search() : closeSearch(); } });

/* ---------- notifications ---------- */
const pop = $('.bell-pop');
const noteText = n => ({
  flag: () => [L('New high safety flag'), `${esc(n.who)} · ${P.category(n.category)}`, 'var(--coral)'],
  check: () => [L('Background check expiring'), `${esc(n.who)} · ${date(n.validTo)}`, '#f0a500'],
  ticket: () => [L('New support message'), `${esc(n.who)} · ${esc(n.subject)}`, 'var(--blue)'],
  request: () => [n.type === 'delete' ? L('Data deletion request') : n.type === 'export' ? L('Data export request') : L('Data request'), L('{who} · due {date}', { who: esc(n.who), date: date(n.dueAt) }), 'var(--blue)'],
}[n.kind]());
const noteGo = n => ({ flag: () => DRAWERS.flag?.(n.ref), check: () => DRAWERS.fac?.(n.ref), ticket: () => DRAWERS.ticket?.(n.ref), request: () => { state.safetyTab = 'requests'; if (location.hash === '#safety') render(); else location.hash = 'safety'; } }[n.kind]());
ACTS.bell = el => {
  if (!pop.hidden) { pop.hidden = true; return; }
  pop.innerHTML = `<div class="pop-head"><b>${L('Notifications')}</b>${notes.length ? `<button type="button" class="link" data-act="readall">${L('Mark all read')}</button>` : ''}</div>` + (notes.map((n, i) => { const [t, sub, c] = noteText(n); return `<button type="button" class="note ${n.read ? '' : 'unread'}" data-note="${i}"><i style="--c:${c}"></i><span><b>${t}</b><small>${sub} · ${esc(ago(n.at))}</small></span></button>`; }).join('') || `<p class="cmdk-hint">${L('Nothing new.')}</p>`);
  const r = el.getBoundingClientRect(), rtl = F.i18n.dir === 'rtl';
  pop.style.top = `${r.bottom + 8}px`; pop.style.right = rtl ? 'auto' : `${Math.max(12, innerWidth - r.right)}px`; pop.style.left = rtl ? `${Math.max(12, r.left)}px` : 'auto';
  pop.hidden = false;
};
const markRead = async ids => { try { await api().markNotificationsRead(ids); } catch (e) { return toast(F.errorText(e)); } cache.delete('notes'); refreshBadges(); };
ACTS.readall = () => { pop.hidden = true; markRead(notes.map(n => n.id)); };
pop.addEventListener('click', e => { const b = e.target.closest('[data-note]'); if (!b) return; const n = notes[+b.dataset.note]; pop.hidden = true; markRead([n.id]); noteGo(n); });
document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('.bell-pop,[data-act="bell"]')) pop.hidden = true; });

/* ---------- "More" sheet on phones ---------- */
ACTS.more = () => openDrawer(dHead(`<img src="../assets/flick-icon.svg" alt="" width="48" height="48">`, L('More'), L('Flicky Admin')) + `<div class="d-body"><nav class="sheet-nav">${NAV.map(([g, ks]) => { const v = visible(ks); return v.length ? `<div><p>${g()}</p>${v.map(navLink).join('')}</div>` : ''; }).join('')}</nav></div>`);
ACTS.tab = el => { state[el.dataset.key] = el.dataset.val; render(); };

/* ---------- sign-in: staff email link, then a two-step code ---------- */
const signin = { step: 'email', email: '', token: null, challenge: null };
const protoBar = (extra = '') => F.mock ? `<div class="proto-bar" role="group" aria-label="${esc(L('Prototype shortcuts'))}"><span>${L('Prototype: made-up data')}</span>${extra}<span>${L('Sign in as:')}</span>${['owner', 'safeguarding', 'support', 'finance', 'programme', 'school'].map(r => `<button type="button" data-mock="${r}">${r === 'school' ? L('School') : ROLE(r)}</button>`).join('')}<button type="button" data-mock="reset">${L('Start over')}</button></div>` : '';
P.protoBar = protoBar;
function renderSignin(msg = '') {
  const box = $('#signin');
  const step = {
    email: () => `<h2 id="si-t">${L('Sign in to Flicky Admin')}</h2><p>${L('For Flicky staff and partner schools. We’ll email you a one-time sign-in link.')}</p>
      <form class="form" id="si-email" novalidate style="width:100%;text-align:start"><label class="field">${L('Work email')}<input type="email" name="email" required autocomplete="email" dir="ltr" value="${esc(signin.email)}" autofocus></label><p class="form-err" aria-live="polite" style="color:var(--coral);font-weight:800;min-height:1.2em">${msg}</p><button class="btn btn-y" type="submit" style="justify-content:center">${L('Email me a sign-in link')}</button></form>`,
    sent: () => `<h2 id="si-t">${L('Check your email')}</h2><p>${L('We sent a sign-in link to {email}. It works once and expires soon.', { email: `<b dir="ltr">${esc(signin.email)}</b>` })}</p><p class="form-err" aria-live="polite" style="color:var(--coral);font-weight:800;min-height:1.2em">${msg}</p><button type="button" class="btn" data-act="siBack">${L('Use a different email')}</button>`,
    code: () => `<h2 id="si-t">${L('Two-step sign-in')}</h2><p>${L('Type the 6-digit code from your authenticator app.')}</p>
      <form class="form" id="si-code" novalidate style="width:100%;text-align:start"><label class="field">${L('Code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}" required dir="ltr" autofocus></label><p class="form-err" aria-live="polite" style="color:var(--coral);font-weight:800;min-height:1.2em">${msg}</p><button class="btn btn-y" type="submit" style="justify-content:center">${L('Sign in')}</button></form>`,
  }[signin.step]();
  box.innerHTML = `<div class="lock-box signin-box" role="main" aria-labelledby="si-t"><img src="../assets/flick-icon.svg" alt="" width="64" height="64">${step}<span data-lang-slot></span></div>${protoBar(signin.step === 'sent' ? `<button type="button" data-act="siOpenLink">${L('Open the email link')}</button>` : '')}`;
  box.hidden = false; $('.app').hidden = true;
  F.i18n.mount(box);
  document.title = L('Sign in · Flicky Admin');
  box.querySelector('[autofocus]')?.focus();
}
const afterSignIn = s => { if (!['admin', 'school'].includes(s?.role)) { F.api.auth.signOut(); signin.step = 'email'; return renderSignin(L('This sign-in is for Flicky staff and partner schools. Parents sign in on the family app.')); } location.reload(); };
ACTS.siBack = () => { signin.step = 'email'; renderSignin(); };
ACTS.siOpenLink = async () => {
  try {
    const r = await F.api.auth.verifyLink(signin.token);
    if (r.needs2fa) { signin.challenge = r.challenge; signin.step = 'code'; return renderSignin(); }
    if (r.needsSignUp) { signin.step = 'email'; return renderSignin(L('There is no staff account for that email.')); }
    afterSignIn(r);
  } catch (e) { renderSignin(F.errorText(e)); }
};
document.addEventListener('submit', async e => {
  if (e.target.id === 'si-email') {
    e.preventDefault(); const email = e.target.email.value.trim();
    if (!e.target.checkValidity()) { signin.email = email; return renderSignin(L('Please type a work email address.')); }
    try { const r = await F.api.auth.emailLink(email); Object.assign(signin, { email, token: r.mockToken, step: 'sent' }); renderSignin(); } catch (x) { renderSignin(F.errorText(x)); }
  }
  if (e.target.id === 'si-code') {
    e.preventDefault();
    try { afterSignIn(await F.api.auth.verify2fa(signin.challenge, e.target.code.value.trim())); } catch (x) { renderSignin(x.code === 'invalid' ? L('That code didn’t work. Try again.') : F.errorText(x)); }
  }
});
/* Prototype only: jump in as a demo account, or put the made-up data back. */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-mock]'); if (!b || !F.mock) return;
  if (b.dataset.mock === 'reset') { F.mock.reset(); location.reload(); return; }
  await F.api.auth.mockAs(b.dataset.mock); location.hash = ''; location.reload();
});
ACTS.logout = async () => { try { await F.api.auth.signOut(); } finally { location.hash = ''; location.reload(); } };

/* ---------- start ---------- */
async function start() {
  const link = F.takeLinkToken?.();
  try { await F.boot({ app: 'portal', roles: ['admin', 'school'] }); }
  catch (e) { if (e.code === 'signed_out') { if (link) { Object.assign(signin, { token: link, step: 'sent' }); renderSignin(); return ACTS.siOpenLink(); } if (F.session === undefined && F.api) { const s = await F.api.auth.current(); if (s && !['admin', 'school'].includes(s.role)) signin.note = true; } return renderSignin(signin.note ? L('This sign-in is for Flicky staff and partner schools. Parents sign in on the family app.') : ''); } throw e; }
  const s = F.session;
  if (s.role === 'school') P.me = { staffRole: null, perms: [], pages: ['school'] }, P.perm = { pages: { school: ['school'] }, idleMinutes: 30 };
  else { P.perm = await api().permissions(); P.me = P.perm.me; }
  try { const me = await F.api.profile.get(); const name = `${me.firstName} ${me.lastName || ''}`.trim(); $('.me').innerHTML = `<span class="av">${esc(initials(name))}</span><div><b>${esc(name)}</b><small dir="ltr">${esc(me.email)}</small><small>${esc(s.role === 'school' ? L('School') : ROLE(s.staffRole))}</small></div><button type="button" data-act="logout" aria-label="${esc(L('Log out'))}">${icon('logout')}</button>`; } catch (e) { /* the name is only a nicety */ }
  document.querySelectorAll('[data-t-label]').forEach(b => b.setAttribute('aria-label', { searchAll: L('Search'), notifs: L('Notifications'), logout: L('Log out') }[b.dataset.tLabel] || ''));
  document.querySelectorAll('[data-t]').forEach(b => { b.textContent = { searchAll: L('Search anything') }[b.dataset.t] || ''; });
  $('.side').setAttribute('aria-label', L('Admin')); $('.nav').setAttribute('aria-label', L('Sections'));
  $('#cmdk-q').placeholder = L('Search anything'); $('.cmdk-box').setAttribute('aria-label', L('Search')); $('.cmdk-in .sr').textContent = L('Search'); pop.setAttribute('aria-label', L('Notifications'));
  $('.brand em').textContent = L('Admin');
  document.body.classList.toggle('is-school', s.role === 'school');
  $('#proto').innerHTML = protoBar();
  $('.app').hidden = false;
  addEventListener('hashchange', route); route();
  P.startIdle?.();
}

Object.assign(P, { schoolPill, onDrawerClose, runCleanup, route, moveError, wall, whenIn, sessLine, STATE, ROUND, attRows, F, L, esc, fmt, $, day, date, dateY, num, pct, money, daysAgo, ago, initials, tzName, timeIn, dayNames, schedule, PAGE, ROLE, PERM, planName, STATUS,
  get, fresh, write, can, canPage, I, icon, av, tag, scoreCell, spark, empty, tip, head, pill, rows, sect, tabs, planPill, later, csv, openDrawer, closeDrawer, dHead, toast, confirm: confirmDialog,
  state, PAGES, DRAWERS, ACTS, EXT, render, renderNav, chart, api });
Object.assign(PAGES, { overview, students: studentsPage, guardians: guardiansPage, squads: squadsPage, referrals: referralsPage });
document.addEventListener('DOMContentLoaded', () => { start().catch(e => { console.error(e); $('#view').innerHTML = empty(F.errorText(e), ''); }); });
})();
