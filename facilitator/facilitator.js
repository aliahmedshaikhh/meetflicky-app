/* Flicky facilitator portal. Every screen reads and writes through Flicky.api (docs/api/facilitator.md).
   Today the mock backend (mock/facilitator.js, mock/live.js) stands in, with made-up data. The live console is a view of
   the session's room (Flicky.api.live.join) plus voice tiles (Flicky.api.media); the room decides Sparks, Ladder steps and Character points. */
(() => {
'use strict';
const F = window.Flicky, L = F.L, esc = F.esc, fmt = F.i18n.fmt;
const api = () => F.api;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');

/* ---------- time: shown in the facilitator's own time zone (profile.tz) ---------- */
let TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
const tzShort = () => TZ.split('/').pop().replace(/_/g, ' ');
/* The shared helper: the same time words as the parent and kids' apps, in the facilitator's own zone (labelled on screen). */
const tm = t => fmt.clock(t, TZ);
const dayKey = t => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const dayName = (t, o = { weekday: 'long' }) => fmt.date(t, { ...o, timeZone: TZ });
const dateShort = t => fmt.date(t, { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
const relDay = t => { const k = dayKey(t), n = Date.now(); return k === dayKey(n) ? L('Today') : k === dayKey(n + 864e5) ? L('Tomorrow') : k === dayKey(n - 864e5) ? L('Yesterday') : dayName(t); };
const isToday = t => dayKey(t) === dayKey(Date.now());
const mmss = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const num = (n, o) => fmt.number(n, o);
/* Content from the API (questions, notes, module titles) may be in another language than the UI: isolate its direction. */
const bdi = t => `<bdi>${esc(t)}</bdi>`;

/* ---------- icons ---------- */
const P = {
  today: '<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/>', live: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  squads: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.5M18 14c2 .7 3 2.8 3 6"/>',
  recap: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>', schedule: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  training: '<path d="m12 4 10 5-10 5L2 9zM6 11v5c2 2 10 2 12 0v-5"/>', shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="M12 8v5M12 16.5v.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', micoff: '<path d="M9 9V6a3 3 0 0 1 6 0v5M15 13.5A3 3 0 0 1 9 11M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.5 2.5M12 18v3M3 3l18 18"/>',
  cam: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>', camoff: '<path d="M16 16v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2M10 6h5a1 1 0 0 1 1 1v3l5-3v10M3 3l18 18"/>',
  spot: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>', star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', faceoff: '<path d="M4 20 14 10M14 4h6v6M20 4 9 15M10 20l-6-6"/>', check: '<path d="m5 12 5 5 9-10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
};
const ic = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const DIR = ['back', 'arrow'];
const icd = (n, cls = 'i') => ic(n, DIR.includes(n) ? `${cls} flip-rtl` : cls);
const flick = (st = 'idle', cls = 'fl') => `<span class="${cls} ${{ idle: 't1', think: 't3', cheer: 't4' }[st]}" aria-hidden="true">${(window.FLICK || {})[st] || ''}</span>`;

/* ---------- labels (copy lives here; the data holds only ids) ---------- */
const full = () => F.config.scoring.meterFull;
/* The Ladder: step 1 is the top. */
const stepName = n => +n === 1 ? L('Top step') : L('Step {n}', { n: num(n) });
/* Character points (config.character.points): ids, names and what each one means. */
const CHAR_EM = { honesty: '🙋', fairness: '⚖️', humility: '🔄', kindness: '🤝' };
const CHARS = () => (F.config.character?.points || ['honesty', 'fairness', 'humility', 'kindness'].map(id => ({ id }))).map(x => typeof x === 'string' ? { id: x } : x);
const CHAR_N = () => ({ honesty: L('Honesty'), fairness: L('Fairness'), humility: L('Humility'), kindness: L('Kindness') });
const CHAR_M = () => ({ honesty: L('Admitting what you don’t know'), fairness: L('Giving the other side a real hearing'), humility: L('Changing your mind for a good reason'), kindness: L('Disagreeing without attacking the person') });
const charName = id => CHAR_N()[id] || id;
const charTotal = c => Object.values(c || {}).reduce((a, n) => a + (+n || 0), 0);
const charLine = c => CHARS().filter(x => c?.[x.id]).map(x => `${CHAR_EM[x.id] || ''} ${charName(x.id)} ${num(c[x.id])}`).join(' · ');
/* Video is not switched on yet (config.features.video): say so wherever a plan is described. */
const MODE = m => m === 'video' ? (F.config.features?.video ? L('voice + video') : L('voice (video coming)')) : L('text chat');
const QUAL = { getting_there: () => L('Getting there'), good: () => L('Good'), strong: () => L('Strong') };
const CATS = () => [
  ['unkind', L('Unkind words or bullying'), L('Name-calling, leaving someone out, mocking.')],
  ['worry', L('Something worrying about home or themselves'), L('A child said something that made you worry for them.')],
  ['personal', L('Sharing personal details'), L('Address, school, phone, passwords or social accounts.')],
  ['content', L('Unsuitable content'), L('Something shown on camera or typed that isn’t okay for children.')],
  ['adult', L('An adult or stranger in view'), L('Someone joined who shouldn’t be there.')],
  ['other', L('Something else'), L('Not sure where it fits? Pick this.')],
];
const ACTIONS = () => [['muted', L('Muted a child')], ['camera', L('Turned off a camera')], ['removed', L('Removed a child from the session')], ['paused', L('Paused the session')], ['spoke', L('Spoke to the child privately')], ['nothing', L('Nothing yet')]];
/* A formal debate (st.format 'debate', teens) keeps four rounds: take a stand, openings, rebuttals, closings. */
const DEBATE_ROUNDS = () => [
  { n: L('Take a stand'), tip: L('Everyone takes a stand. Then each side speaks in turn.'), next: L('Next: Openings') },
  { n: L('Openings'), tip: L('Each side opens with its best reasons. Only that side speaks.'), next: L('Next: Rebuttals') },
  { n: L('Rebuttals'), tip: L('Each side answers the other side’s reasons.'), next: L('Next: Closings') },
  { n: L('Closings'), tip: L('Each side sums up. Flick scores how well they answered and summed up.'), next: L('End session and write recaps') },
];
/* The five rounds (spec §4). Numbers come from config.scoring. */
const ROUNDS = st => { if (st?.format === 'debate') return DEBATE_ROUNDS(); const sc = F.config.scoring || {}; return [
  { n: L('Take a stand'), tip: L('Everyone picks yes, no or it depends. Flick shows the count, not the names.'), next: L('Next: Give your reason') },
  { n: L('Give your reason'), tip: L('A reason earns {r} ⚡, a real example {e} more. Flick asks each child one short question back.', { r: num(sc.reason ?? 1), e: num(sc.example ?? 2) }), next: L('Next: Face-off') },
  { n: L('Face-off'), tip: L('Two children on opposite sides who each reached {n} ⚡ Sparks go head to head. The squad votes; the winner moves up the Ladder.', { n: num(sc.faceoffAt ?? 3) }), next: L('Next: Catch Flick') },
  { n: L('Catch Flick'), tip: L('Flick makes an argument with one hidden flaw. The first child to name it and explain it earns Sparks.'), next: L('Next: Rethink') },
  { n: L('Rethink'), tip: L('Children can change their stand. Changing for a good reason earns {n} ⚡ Sparks and a Humility point.', { n: num(sc.changedMind ?? 2) }), next: L('End session and write recaps') },
]; };

/* ---------- app state ---------- */
const S = { me: null, room: null, rs: null, media: null, unsub: [], hands: [], skip: new Set(), floor: null, ending: false, sel: null, pending: 0, data: null, safety: null, recap: null, signin: { step: 'email' } };

/* ---------- shared UI ---------- */
const initial = n => esc(String(n || '?').trim().charAt(0).toUpperCase());
const av = (k, cls = '') => `<span class="av ${cls}" style="--c:${esc(k.colour)}">${initial(k.firstName)}</span>`;
const pill = (txt, kind = 'grey') => `<span class="pill pill-${kind}">${txt}</span>`;
const meter = (n, label = true) => `<span class="meter" ${label ? `role="img" aria-label="${esc(L('{n} of {max} charge', { n, max: full() }))}"` : 'aria-hidden="true"'}>${Array.from({ length: full() }, (_, i) => `<u class="${i < n ? 'f' : ''}"></u>`).join('')}</span>`;
const top = (h, p, right = '') => `<header class="top"><div><h1>${h}</h1>${p ? `<p>${p}</p>` : ''}</div>${right ? `<div class="top-right">${right}</div>` : ''}</header>`;
let toastT;
const toast = msg => { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2800); };
const fail = err => { console.info('[facilitator]', err?.code || err); toast(F.errorText(err)); };
let modalFrom = null;
const modal = (html, onOpen) => {
  const m = $('.modal'), b = $('.modal-box', m); if (m.hidden) modalFrom = document.activeElement; b.innerHTML = html; m.hidden = false; document.body.classList.add('modal-on');
  setTimeout(() => (b.querySelector('[autofocus]') || b).focus(), 30); onOpen && onOpen(b);
};
/* Focus goes back to what opened the dialog; if a redraw replaced it, to the same control (same data-act/id) or the page heading. */
const closeModal = () => {
  if ($('.modal').hidden) return; $('.modal').hidden = true; document.body.classList.remove('modal-on');
  const back = modalFrom; modalFrom = null; const a = document.activeElement;
  if (a && a !== document.body && !a.closest?.('.modal')) return;
  let to = back && back.isConnected ? back : null;
  if (!to && back?.dataset?.act) to = $(`[data-act="${CSS.escape(back.dataset.act)}"]${back.dataset.id ? `[data-id="${CSS.escape(back.dataset.id)}"]` : ''}`, view);
  if (!to) { to = view.querySelector('h1, h2'); if (to) to.tabIndex = -1; }
  to?.focus({ preventScroll: true });
};
$('.modal').addEventListener('click', e => { if (e.target.classList.contains('modal') || e.target.closest('[data-close]')) closeModal(); });
addEventListener('keydown', e => {
  const m = $('.modal'); if (m.hidden) return;
  if (e.key === 'Escape') { closeModal(); return; }
  /* Keep Tab inside the dialog while it is open. */
  if (e.key === 'Tab') {
    const box = $('.modal-box', m), list = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', box).filter(x => !x.closest('[hidden]'));
    if (!list.length) { e.preventDefault(); box.focus(); return; }
    const first = list[0], last = list.at(-1), a = document.activeElement;
    if (!box.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a === box)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
});
const mHead = (title, sub = '') => `<div class="m-head"><div><h2 id="m-title">${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button type="button" class="icon-btn" data-close aria-label="${esc(L('Close'))}">${ic('x')}</button></div>`;
const busy = (btn, on = true) => { if (btn) { btn.disabled = on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); } };

/* ---------- shell ---------- */
const NAV = () => [['today', L('Today'), 'today'], ['live', L('Live session'), 'live'], ...(S.supervises ? [['supervise', L('Supervise'), 'eye']] : []), ['squads', L('My squads'), 'squads'], ['recap', L('Recaps'), 'recap'], ['schedule', L('Schedule'), 'schedule'], ['training', L('Training'), 'training']];
const drawShell = () => {
  const me = S.me || {}, name = [me.firstName, me.lastName].filter(Boolean).join(' '), ini = esc(((me.firstName || '?')[0] + (me.lastName || '')[0] || '').toUpperCase());
  $('.side').setAttribute('aria-label', L('Facilitator'));
  $('.nav').setAttribute('aria-label', L('Sections'));
  $$('[data-t]').forEach(el => { el.textContent = L(el.dataset.t); });
  $('.side-foot').innerHTML = `<a class="safety-link" href="#safety">${ic('shield')}${esc(L('Report a safety concern'))}</a>
    <span class="side-lang" data-lang-slot></span>
    <div class="me"><span class="av" style="--c:#ffc93c;color:#172140">${ini}</span><div><b>${esc(name)}</b><small>${esc(me.email || '')}</small></div><button type="button" class="me-out" data-act="signout" aria-label="${esc(L('Sign out'))}">${ic('out')}</button></div>`;
  $('.mob-top').innerHTML = `<img src="../assets/flick-icon.svg" alt=""><b>flicky</b><a class="mob-safety" href="#safety" aria-label="${esc(L('Report a safety concern'))}">${ic('shield')}<span>${esc(L('Safety'))}</span></a><span class="mob-lang" data-lang-slot></span><button type="button" class="av mob-me" data-act="signout" style="--c:#ffc93c;color:#172140" aria-label="${esc(L('{name}, sign out', { name }))}">${ini}</button>`;
  F.i18n.mount();
};
const drawNav = cur => {
  $('.nav').innerHTML = NAV().map(([id, l, i]) => `<a href="#${id}" class="${id === 'live' ? 'nav-live' : ''}" ${cur === id ? 'aria-current="page"' : ''}>${ic(i)}<span>${esc(l)}</span>${id === 'recap' && S.pending ? `<span class="count">${num(S.pending)}</span>` : ''}${id === 'live' && S.room ? '<span class="live-dot"></span>' : ''}</a>`).join('');
};

/* ================= SIGN IN ================= */
const signinView = () => {
  const st = S.signin, feats = F.config?.features || {};
  const proto = F.mock ? `<div class="proto-bar"><span>${esc(L('Prototype:'))}</span>${st.step === 'sent' ? `<button type="button" data-act="si-open">${esc(L('Open the email link'))}</button>` : ''}<button type="button" data-act="si-demo">${esc(L('Sign in as Grace (demo)'))}</button>${X.junior ? `<button type="button" data-act="si-junior">${esc(L('Sign in as Jasper, junior helper (demo)'))}</button>` : ''}<button type="button" data-act="si-reset">${esc(L('Start over'))}</button>${st.step === 'code' ? `<span>${esc(L('Any 6 digits work as the code.'))}</span>` : ''}</div>` : '';
  const err = st.error ? `<p class="si-err" role="alert">${esc(st.error)}</p>` : '';
  let body;
  if (st.step === 'sent') body = `<h1>${esc(L('Check your inbox'))}</h1><p class="muted">${L('We sent a sign-in link to <b>{email}</b>. It works once and expires soon.', { email: esc(st.email) })}</p>${err}<button type="button" class="btn btn-block si-again" data-act="si-back">${esc(L('Use a different email'))}</button>`;
  else if (st.step === 'code') body = `<h1>${esc(L('Two-step sign-in'))}</h1><p class="muted">${esc(L('Enter the 6-digit code from your authenticator app.'))}</p>
    <form class="si-form" data-form="code"><label class="field"><span>${esc(L('Code'))}</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus dir="ltr"></label>${err}<button class="btn btn-y btn-block" type="submit">${esc(L('Sign in'))}</button></form>`;
  else body = `<h1>${esc(L('Facilitator sign-in'))}</h1>
    <p class="muted">${esc(L('For certified Flicky facilitators. Families sign in on the parent page.'))}</p>
    <form class="si-form" data-form="signin">
      <label class="field"><span>${esc(L('Work email'))}</span><input type="email" name="email" autocomplete="email" placeholder="you@school.example" value="${esc(st.email || '')}" required dir="ltr"></label>${err}
      <button class="btn btn-y btn-block" type="submit">${ic('mail')}${esc(L('Email me a sign-in link'))}</button>
    </form>
    ${feats.ssoGoogle || feats.ssoApple ? `<div class="or"><span>${esc(L('or'))}</span></div><div class="sso">${feats.ssoGoogle ? `<button class="btn btn-block" type="button" data-act="sso">${esc(L('Continue with Google'))}</button>` : ''}${feats.ssoApple ? `<button class="btn btn-block" type="button" data-act="sso">${esc(L('Continue with Apple'))}</button>` : ''}</div>` : ''}
    <p class="si-note">${ic('lock')} ${esc(L('We never store a password. You sign in with a one-time link.'))}</p>`;
  return `<div class="signin"><div class="si-card">
    <div class="si-lang" data-lang-slot></div>
    ${flick('idle', 'fl si-fl')}
    ${body}
  </div>${proto}</div>`;
};
/* Opens the email link (from the email itself, or the prototype's shortcut). */
const openLink = async b => { if (b) busy(b); try { const r = await api().auth.verifyLink(S.signin.token); if (r?.needs2fa) { S.signin = { ...S.signin, step: 'code', challenge: r.challenge, error: null }; draw(true); } else if (r?.needsSignUp) { S.signin = { step: 'email', email: S.signin.email, error: L('We don’t have a facilitator account for that email.') }; draw(true); } else await signedIn(r); } catch (err) { if (b) busy(b, false); S.signin = { step: 'email', email: S.signin.email, error: F.errorText(err) }; draw(true); } };
const signedIn = async session => {
  if (session?.role === 'child' && X.junior) { await X.junior.start(session); return; }
  if (session?.role !== 'facilitator') { await api().auth.signOut().catch(() => {}); S.signin = { step: 'email', error: L('That account isn’t a facilitator account.') }; draw(true); return; }
  const u = new URL(location.href), next = u.searchParams.get('next'); u.searchParams.delete('next');
  let hash = '#today';
  if (next) { try { const n = new URL(next, location.origin); if (n.pathname === location.pathname && n.hash && n.hash !== '#signin') hash = n.hash; } catch (e) { /* ignore a bad next */ } }
  u.hash = hash; history.replaceState(null, '', u.toString());
  S.signin = { step: 'email' };
  await start();
};

/* ================= TODAY ================= */
const sessRow = (s, nextId) => {
  const isNext = s.id === nextId;
  const tail = s.status === 'open' ? (S.room?.id === s.id ? `<a class="pill pill-live" href="#live"><span class="live-dot"></span>${esc(L('Live'))}</a>` : `<button type="button" class="pill pill-live" data-act="open" data-session="${esc(s.id)}">${esc(L('Room open'))}</button>`)
    : s.status === 'done' ? pill(esc(L('Done')), 'grey') : isNext ? pill(esc(L('Next')), 'y') : `<a class="link sm" href="#squad/${esc(s.squadId)}">${esc(L('Squad'))}</a>`;
  return `<div class="sess ${isNext ? 'is-next' : ''}"><time>${tm(s.start)}</time><span class="dot" style="--c:${esc(s.squad.colour)}"></span><div class="who"><b>${esc(s.squad.name)} <span class="muted">· ${esc(s.demo ? L('demo session') : L('ages {band}', { band: s.squad.ageBand }))}</span></b><small>${[isToday(s.start) ? '' : esc(relDay(s.start)), s.question ? bdi(s.question) : ''].filter(Boolean).join(' · ')}</small></div>${tail}</div>`;
};
const attnItem = a => {
  if (a.type === 'absent') return `${av(a)}<p><b>${esc(L('{name} missed the last {n} {squad} sessions.', { name: a.firstName, n: a.missed, squad: a.squadName }))}</b><small>${esc(L('No message from home yet. A short, friendly note often helps.'))}</small></p><button class="btn btn-sm" data-act="msg" data-child="${esc(a.childId)}" data-name="${esc(a.firstName)}" data-squad="${esc(a.squadName)}">${esc(L('Message parent'))}</button>`;
  if (a.type === 'followUp') return `<span class="att-ic coral">${ic('shield')}</span><p><b>${esc(L('Safety follow-up for {squad} is due.', { squad: a.squadName }))}</b><small>${esc(L('Report from {day} about {names}. The safety team asked how {name} seemed next time.', { day: dayName(a.at), names: fmt.list(a.childNames), name: a.childName }))}</small></p><button class="btn btn-sm" data-act="followup" data-id="${esc(a.safetyId)}" data-squad="${esc(a.squadName)}" data-name="${esc(a.childName)}">${esc(L('Add follow-up'))}</button>`;
  if (a.type === 'recap') return `<span class="att-ic">${ic('recap')}</span><p><b>${esc(L('{squad} recaps not sent yet.', { squad: a.squadName }))}</b><small>${esc(L('Session on {date} at {time}. Parents get them within 24 hours.', { date: dateShort(a.date), time: tm(a.date) }))}</small></p><a class="btn btn-sm" href="#recap/${esc(a.recapId)}">${esc(L('Write recaps'))}</a>`;
  if (a.type === 'reportSent') return `<span class="att-ic green">${ic('check')}</span><p><b>${esc(L('Safety report {ref} is with the safety team.', { ref: a.ref }))}</b><small>${esc(L('They review it within the hour. You’ll get a message here.'))}</small></p>`;
  return '';
};
const openBtn = (s, cls = 'btn btn-y btn-lg') => `<button class="${cls}" data-act="open" data-session="${esc(s.id)}" data-opens="${s.opensAt}" ${Date.now() < s.opensAt ? 'disabled' : ''}>${ic('live')}${esc(L('Open room'))}</button>`;
const todayView = ({ t }) => {
  const me = S.me || {}, nxt = t.next, st = S.room ? S.rs : null;
  const todays = t.sessions.filter(s => isToday(s.start));
  const later = t.sessions.filter(s => !isToday(s.start) && s.start > Date.now()).slice(0, 5);
  let nextCard;
  if (st) {
    const here = kids(st).filter(k => k.online).length;
    nextCard = `<div class="next-l"><span class="pill pill-live"><span class="live-dot"></span>${esc(st.status === 'live' ? L('Live now') : L('Room open'))}</span><h2>${esc(st.status === 'live' ? L('{squad} is in session', { squad: st.squadName }) : L('{squad} room is open', { squad: st.squadName }))}</h2><p>${esc(st.status === 'live' ? L('{n} of {total} children here · round {i} of {rounds}', { n: here, total: kids(st).length, i: st.round + 1, rounds: ROUNDS().length }) : L('{n} of {total} children here', { n: here, total: kids(st).length }))}</p></div><a class="btn btn-y btn-lg" href="#live">${ic('live')}${esc(L('Back to the session'))}</a>`;
  } else if (nxt) nextCard = `<div class="next-l"><span class="kicker">${esc(nxt.status === 'open' ? L('Room open') : L('Next session'))}</span><h2>${esc(nxt.squad.name)} <small>${esc(nxt.demo ? L('demo session') : L('ages {band}', { band: nxt.squad.ageBand }))}</small></h2><p>${esc(L('{time} · {minutes} min · {mode} · {n} children', { time: (isToday(nxt.start) ? '' : relDay(nxt.start) + ' ') + tm(nxt.start), minutes: num(nxt.minutes), mode: MODE(nxt.mode), n: nxt.children }))}</p>
      <div class="count-wrap"><span class="count" data-count="${nxt.start}">${mmss((nxt.start - Date.now()) / 1000)}</span><span>${esc(L('to go'))}</span></div></div>
      <div class="next-r"><p class="q"><small>${esc(isToday(nxt.start) ? L('Today’s case') : L('Next case'))}</small>“${bdi(nxt.question)}”</p>${openBtn(nxt)}${X.hook('planBtn', nxt)}<small class="hint">${esc(L('You can open the room 15 minutes early. Children join at {time}.', { time: tm(nxt.start) }))}</small></div>`;
  else nextCard = `<div class="next-l"><span class="kicker">${esc(L('Next session'))}</span><h2>${esc(L('No sessions coming up.'))}</h2></div>`;
  const attn = t.attention.map(a => `<div class="att-item">${attnItem(a)}</div>`).join('') || `<p class="muted sm">${esc(L('Nothing needs you right now.'))}</p>`;
  const proto = F.mock && !st ? `<div class="proto-bar"><span>${esc(L('Prototype:'))}</span><button type="button" data-act="demo">${esc(L('Start a demo session now'))}</button><span>${esc(L('It starts in 1 minute and runs for 8.'))}</span></div>` : '';
  return `${top(esc(L('Hi {name}', { name: me.firstName || '' })), esc(L('{date} · times in your time zone ({tz})', { date: dayName(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' }), tz: tzShort() })))}
  <div class="today-grid">
    <div class="col">
      <section class="next card-ink">${nextCard}</section>
      ${proto}
      <section class="card">
        <div class="card-head"><h2>${esc(L('Today'))}</h2><span class="muted sm">${esc(todays.length === 1 ? L('1 session') : L('{n} sessions', { n: todays.length }))}</span></div>
        ${todays.map(s => sessRow(s, nxt?.id)).join('') || `<p class="muted sm">${esc(L('No sessions today.'))}</p>`}
        <div class="card-head sub"><h3>${esc(L('Later this week'))}</h3><a class="link" href="#schedule">${esc(L('Full schedule'))}</a></div>
        ${later.map(s => sessRow(s, nxt?.id)).join('')}
      </section>
    </div>
    <div class="col">
      <section class="card attn">
        <div class="card-head"><div><h2>${esc(L('Needs you'))}</h2><p class="muted sm">${esc(L('Flick spotted these.'))}</p></div>${flick('think', 'fl fl-sm')}</div>
        ${attn}
      </section>
      <section class="card">
        <div class="card-head"><h2>${esc(L('This week'))}</h2></div>
        <div class="stats3"><div><b>${num(t.stats.sessions)}</b><span>${esc(L('sessions'))}</span></div><div><b>${num(t.stats.children)}</b><span>${esc(L('children'))}</span></div><div><b>${t.stats.rating == null ? '–' : num(t.stats.rating, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b><span>${esc(L('parent rating'))}</span></div></div>
      </section>
    </div>
  </div>`;
};

/* ================= LIVE SESSION CONSOLE =================
   The console is a view of the session's room (Flicky.api.live.join). The room decides Sparks, Ladder steps and Face-offs; the
   console only sends the facilitator's commands. Voice tiles come from Flicky.api.media (video is the backend's job). */
const kids = st => Object.values(st?.players || {});
const kidOf = id => S.rs?.players?.[id];
const online = () => S.room?.status === 'online';
const off = () => (online() ? '' : 'disabled');
/* Face-offs the room queued in round 2 (two children on opposite sides who each reached config.scoring.faceoffAt
   Sparks); the facilitator starts them in round 3. Returns the other child of each queued pair this child is in. */
const faceoffTargets = (st, k) => (k && st.status === 'live' && !st.faceoff ? (st.faceoffQueue || []).map(q => (Array.isArray(q) ? q : [q.challenger, q.defender])).filter(q => q.includes(k.id)).map(q => kidOf(q[0] === k.id ? q[1] : q[0])).filter(Boolean) : []);
const sparksNow = (st, k) => Object.values(k?.roundSparks || {}).reduce((a, n) => a + (+n || 0), 0) || k?.earned || 0;
const lastReason = (st, id) => (st.feed || []).filter(f => f.kind === 'reason' && f.childId === id && !f.hidden).at(-1);
const SIDE = { yes: () => L('Yes'), no: () => L('No'), depends: () => L('It depends') };
/* Squad vs squad: the other squad's children come by first name only (the room marks them otherSquad). A missing name shows as "Someone". */
const names = v => { for (const p of Object.values(v?.players || {})) if (!p.firstName) p.firstName = F.mateName(p); return v; };
/* ---------- joining and leaving the room ---------- */
/* joinSeq: a newer open (or a leave) makes an older join stale; a stale join leaves its room at once so none leaks. */
let joinSeq = 0;
const openRoom = async id => {
  if (S.room && S.room.id === id && S.room.status !== 'closed') return;
  if (S.room) leaveRoom();
  const my = ++joinSeq;
  const room = await api().live.join(id);
  if (my !== joinSeq || S.room) { try { room.leave(); } catch (e) { /* gone */ } return; }
  Object.assign(S, { room, rs: names(room.state), hands: [], skip: new Set(), sel: null, floor: null, ending: false });
  S.unsub = [
    room.on('state', v => { S.rs = names(v); if (v.status === 'ended') onEnded(); else liveRedraw(); }),
    room.on('event', onEvent),
    room.on('status', () => liveRedraw()),
  ];
  X.hooks.onRoom.forEach(fn => { try { fn(room); } catch (e) { console.error(e); } });
  api().media.connect(id).then(m => {
    if (S.room !== room) { m.leave(); return; }
    S.media = m; S.unsub.push(m.on(() => liveRedraw())); liveRedraw();
  }, () => { S.media = null; });
};
const leaveRoom = () => {
  joinSeq++;
  X.hooks.onLeave.forEach(fn => { try { fn(S.room); } catch (e) { console.error(e); } });
  (S.unsub || []).forEach(f => { try { f(); } catch (e) { /* gone */ } }); S.unsub = [];
  try { S.media?.leave(); } catch (e) { /* gone */ }
  try { S.room?.leave(); } catch (e) { /* gone */ }
  S.room = null; S.rs = null; S.media = null;
};
const onEnded = async () => {
  if (S.ending || !S.room) return;
  S.ending = true;
  await null;   /* let the room answer the command that ended it (its ack comes right after this state) before we leave */
  const id = S.room.id;
  const kind = S.rs?.kind;
  /* Never take the facilitator away from a safety report they are writing: the draft stays, and recaps wait. */
  const writing = parse()[0] === 'safety' && S.safety && !S.safety.done;
  if (['versus', 'finale', 'catchup'].includes(kind)) { closeModal(); leaveRoom(); toast(L('Session ended.')); if (!writing) location.hash = '#today'; else draw(false); S.ending = false; return; } /* no recaps for these rooms */
  closeModal(); leaveRoom();
  if (writing) {
    S.ending = false; toast(L('The session has ended. Finish your report; the recaps will wait for you.'));
    /* Redraw (the "session has ended" note) without losing the facilitator's place in a text box. */
    const el = document.activeElement, key = el?.dataset?.in, sel = key ? [el.selectionStart, el.selectionEnd] : null;
    draw(false);
    if (key) { const t = $(`[data-in="${key}"]`, view); if (t) { t.focus({ preventScroll: true }); try { t.setSelectionRange(...sel); } catch (e) { /* not a text box */ } } }
    return;
  }
  toast(L('Session ended. Time for recaps.'));
  let rc = null;
  for (let i = 0; i < 10 && !rc; i++) {
    try { rc = (await api().reports.recaps()).find(r => r.sessionId === id && !r.sent); } catch (e) { /* try again */ }
    if (!rc) await new Promise(r => setTimeout(r, 300));
  }
  S.ending = false;
  location.hash = rc ? `#recap/${encodeURIComponent(rc.id)}` : '#recap';
};
const onEvent = ev => {
  const st = S.rs; if (!st) return;
  const name = id => kidOf(id)?.firstName || '';
  if (ev.type === 'hand') { S.hands = S.hands.filter(x => x !== ev.childId); if (ev.up) S.hands.push(ev.childId); }
  if (ev.type === 'floor') { S.hands = S.hands.filter(x => x !== ev.childId); S.floor = ev.childId; }
  if (ev.type === 'round') S.floor = null;
  if (ev.type === 'moved' && ev.to < ev.from) toast(L('{name} moves up to {step}.', { name: name(ev.childId), step: stepName(ev.to) }));
  if (ev.type === 'queued') toast(L('{a} and {b} each reached {n} ⚡ on opposite sides. Their Face-off is ready for round 3.', { a: name(ev.childId), b: name(ev.against), n: num(F.config.scoring?.faceoffAt ?? 3) }));
  if (ev.type === 'character' && ev.by === 'flick') toast(L('Flick gave {name} a {point} point.', { name: name(ev.childId), point: charName(ev.point) }));
  if (ev.type === 'flag' && ev.source !== 'facilitator') toast(ev.source === 'child' ? L('{name} tapped 🚩 Tell a grown-up. See Safety flags.', { name: name(ev.childId) }) : ev.priority === 'urgent' ? L('Urgent: Flick flagged a message from {name}. Check in now.', { name: name(ev.childId) }) : L('Flick hid a message from {name}. See Safety flags.', { name: name(ev.childId) }));
  if (ev.type === 'dispute') toast(L('{name} challenged Flick’s call.', { name: name(ev.childId) }));
  if (ev.type === 'faceoffResult') {
    const d = st.feed.filter(f => f.kind === 'faceoff').at(-1);
    if (d) toast(d.won ? L('{name} wins the Face-off and moves up to {step}.', { name: name(d.childId), step: stepName(d.step) }) : L('{name} wins the Face-off and stays on {step}.', { name: name(d.against), step: stepName(d.step) }));
  }
};
/* Redraw the console without losing the facilitator's place: focus and the scroll of the side column. */
let redrawQ = false;
const liveRedraw = () => {
  if (redrawQ) return; redrawQ = true;
  requestAnimationFrame(() => {
    redrawQ = false;
    const route = parse()[0];
    if (route !== 'live' && route !== 'today') { drawNav(ROUTES[route]?.nav ?? route); return; }
    const a = document.activeElement, keys = a && view.contains(a) ? ['act', 'kid', 'id'].filter(k => a.dataset[k] != null).map(k => `[data-${k}="${CSS.escape(a.dataset[k])}"]`).join('') : '';
    const keep = $$('[data-keep-scroll]').map(el => [el.dataset.keepScroll, el.scrollTop]);
    draw(false);
    keep.forEach(([k, y]) => { const el = $(`[data-keep-scroll="${k}"]`); if (el) el.scrollTop = y; });
    if (keys) { const el = $(keys, view); if (el && !el.disabled) el.focus({ preventScroll: true }); }
  });
};
const send = async (cmd, ok) => {
  if (!S.room) return false;
  try { await S.room.send(cmd); if (ok) toast(ok); return true; } catch (e) { fail(e); return false; }
};

/* ---------- pieces ---------- */
const statusOf = k => !k.online ? ['away', L('Away')] : k.paused ? ['paused', L('Paused')] : k.mic ? ['talk', L('Speaking')] : k.late ? ['late', L('Late')] : null;
const tileHtml = k => {
  const st = S.rs, ready = faceoffTargets(st, k).length > 0, stt = statusOf(k), sp = sparksNow(st, k), lr = lastReason(st, k.id), ch = charTotal(k.character);
  const aria = [k.firstName, stepName(k.step), k.online ? (k.late ? L('joined late') : L('online')) : L('away'), ...(k.side ? [L('Stand: {side}', { side: (SIDE[k.side] || (() => ''))() })] : []), L('{n} ⚡ Sparks', { n: sp }), ...(ch ? [L('{n} Character points', { n: ch })] : []),
    k.muted ? L('muted') : k.mic ? L('mic on') : L('mic off'), ...(k.hand ? [L('hand up')] : []), ...(k.paused ? [L('paused')] : []), ...(ready ? [L('ready for a Face-off')] : [])].join(', ');
  return `<li class="kid ${k.online ? '' : 'away'} ${k.mic ? 'speaking' : ''} ${S.sel === k.id ? 'sel' : ''}">
    <button type="button" class="kid-b" data-kid="${esc(k.id)}" aria-pressed="${S.sel === k.id}" aria-label="${esc(aria)}">
      <span class="cam ${k.cam ? '' : 'off'}" style="--c:${esc(k.colour)}"><span class="face">${initial(k.firstName)}</span><span class="stepb" aria-hidden="true">${+k.step === 1 ? '★' : num(k.step)}</span>${stt ? `<span class="talk st-${stt[0]}">${esc(stt[1])}</span>` : ''}${k.hand ? '<span class="hand" aria-hidden="true">✋</span>' : ''}${ready ? `<span class="rdy" aria-hidden="true">${ic('faceoff', 'i s')}</span>` : ''}</span>
      <span class="kn"><b>${esc(k.firstName)}</b><span class="dev">${ic(k.mic ? 'mic' : 'micoff', 'i s ' + (k.mic ? '' : 'off'))}</span></span>
      <span class="kst" aria-hidden="true">${k.side ? `<em class="sd sd-${esc(k.side)}">${esc((SIDE[k.side] || (() => ''))())}</em>` : `<em class="sd">${esc(L('No stand yet'))}</em>`}<span>${num(sp)} ⚡</span>${ch ? `<span>${num(ch)} ★</span>` : ''}</span>
      ${lr ? `<span class="kr" dir="auto" aria-hidden="true">“${esc(String(lr.text || '').slice(0, 70))}${String(lr.text || '').length > 70 ? '…' : ''}”</span>` : ''}
      ${meter(k.charge, false)}
    </button>
    <button type="button" class="kid-flag" data-act="flag-kid" data-id="${esc(k.id)}" aria-label="${esc(L('Report a safety concern about {name}', { name: k.firstName }))}" title="${esc(L('Report a safety concern about {name}', { name: k.firstName }))}">⚑</button>
  </li>`;
};
const meTile = () => {
  const m = S.media, mic = !!m?.mic, cam = !!m?.cam, can = !!m?.available, me = S.me || {};
  return `<div class="me-tile">
    <span class="cam ${cam ? '' : 'off'}" style="--c:#ffc93c"><span class="face">${initial(me.firstName)}</span>${mic ? `<span class="talk st-talk">${esc(L('Speaking'))}</span>` : ''}</span>
    <div class="me-t"><b>${esc(L('You'))}</b><small>${esc(can ? L('Children’s cameras stay off. Only you can be on camera.') : L('Voice only for now. Children’s cameras stay off.'))}</small>
      <div class="me-b"><button type="button" class="btn btn-sm ${mic ? 'btn-ink' : ''}" data-act="my-mic" aria-pressed="${mic}" ${m ? '' : 'disabled'}>${ic(mic ? 'mic' : 'micoff', 'i s')}${esc(mic ? L('Mic on') : L('Mic off'))}</button><button type="button" class="btn btn-sm ${cam ? 'btn-ink' : ''}" data-act="my-cam" aria-pressed="${cam}" ${can ? '' : 'disabled'} title="${esc(can ? '' : L('Video arrives with live sessions.'))}">${ic(cam ? 'cam' : 'camoff', 'i s')}${esc(cam ? L('Camera on') : L('Camera off'))}</button></div></div>
  </div>`;
};
/* A child with an open safety flag, or a line hidden by the safety filter, in this session is never suggested for the
   floor or a spotlight (review P10). */
const heldBack = (st, childId) => !!childId && ((st.flags || []).some(f => f.status === 'open' && (f.childId === childId)) || (st.feed || []).some(f => f.childId === childId && f.hidden));
/* Flick's suggestion, worked out from the room (one at a time). */
const R = { stand: 0, reason: 1, faceoff: 2, catch: 3, rethink: 4 };
const suggestions = st => {
  if (st.status !== 'live' || st.faceoff) return [];
  const ks = kids(st).filter(k => k.online && !k.paused), out = [];
  if (st.format !== 'debate' && st.round === R.faceoff) {
    const q = (st.faceoffQueue || []).map(x => (Array.isArray(x) ? x : [x.challenger, x.defender])).find(([a, b]) => kidOf(a)?.online && kidOf(b)?.online);
    if (q) out.push({ id: `faceoff-${q[0]}-${q[1]}`, type: 'faceoff', childId: q[0], against: q[1] });
  }
  if (st.round === R.rethink) { const k = ks.find(x => x.changedMind && !x.character?.humility); if (k) out.push({ id: `char-${k.id}`, type: 'character', childId: k.id, point: 'humility' }); }
  if (st.round === R.reason || st.round === R.rethink) {
    const f = st.feed.filter(x => x.kind === 'reason' && x.round === st.round && !x.judge?.reason).reverse().find(x => !st.feed.some(y => y.kind === 'reason' && y.round === st.round && y.childId === x.childId && y.judge?.reason));
    if (f && kidOf(f.childId)?.online && !heldBack(st, f.childId)) out.push({ id: `why-${f.id}`, type: 'why', childId: f.childId });
    /* quiet children: the assistant (facilitator.assist, config.assistant.quiet) */
  }
  return out.filter(x => !S.skip.has(x.id));
};
const sugText = (sg, st) => {
  const name = esc(kidOf(sg.childId)?.firstName || '');
  if (sg.type === 'faceoff') return [L('<b>{name}</b> and <b>{other}</b> each reached {n} ⚡ on opposite sides. Start their Face-off?', { name, other: esc(kidOf(sg.against)?.firstName || ''), n: num(F.config.scoring?.faceoffAt ?? 3) }), L('Start Face-off')];
  if (sg.type === 'character') return [L('<b>{name}</b> changed their mind for a good reason. Give them a Humility point?', { name }), L('Give a Humility point')];
  if (sg.type === 'why') return [L('<b>{name}</b> shared a feeling, not a reason yet. Give them the floor and ask “why?”', { name }), L('Give {name} the floor', { name })];
  if (sg.type === 'quiet') return [L('<b>{name}</b> hasn’t given a reason yet this round. Invite them in?', { name }), L('Give {name} the floor', { name })];
  return ['', ''];
};
/* Flick's call on a line: the rubric item (config.flick.rubric), and what the safety filter did. */
const RUBRIC = id => (F.config.flick?.rubric || []).find(r => r.id === id);
const KIND = () => ({ selfHarm: L('Self-harm'), distress: L('Distress'), threat: L('Threat'), bullying: L('Bullying'), insult: L('Insult'), personalInfo: L('Private details'), link: L('Link'),
  unkind: L('Someone was unkind'), private: L('Asked for private things'), upset: L('Upset or worried'), other: L('Something else') });
const PRIO = () => ({ urgent: L('Urgent'), high: L('High'), medium: L('Medium'), low: L('Low') });
const callChips = f => {
  const j = f.judge || {}, out = [], r = RUBRIC(f.rubric);
  if (r) out.push(`<span class="pill pill-${f.rubric === 'hidden' ? 'red' : j.reason ? 'green' : f.rubric === 'nonsense' ? 'grey' : 'y'}" title="${esc(L(r.means))}">${esc(L('Flick: {item}', { item: L(r.label) }))}</span>`);
  else { if (j.reason) out.push(pill(esc(L('Reason')), 'green')); if (j.reason && j.example) out.push(pill(esc(L('Example')), 'green')); if (!j.reason) out.push(pill(esc(L('No reason yet')), 'grey')); }
  if (f.redacted) out.push(pill(`🔒 ${esc(L('Private detail hidden'))}`, 'blue'));
  if (f.dispute) out.push(pill(`🤔 ${esc(f.dispute.status === 'open' ? L('Challenged') : f.dispute.status === 'upheld' ? L('Challenge upheld') : L('Call kept'))}`, 'blue'));
  return out.join('');
};
const feedHtml = st => {
  const name = id => esc(kidOf(id)?.firstName || '');
  const items = st.feed.filter(f => ['reason', 'move', 'faceoff', 'character', 'round', 'caught', ...(X.feedKinds || [])].includes(f.kind)).slice(-40).reverse();
  if (!items.some(f => f.kind !== 'round')) return `<p class="muted sm">${esc(L('Reasons appear here as children give them, with Flick’s call and the Sparks.'))}</p>`;
  return `<ol class="feed-l" data-keep-scroll="feed">${items.map(f => {
    if (f.kind === 'round') return `<li class="fd-round"><span>${esc(L('Round {n}: {name}', { n: f.round + 1, name: ROUNDS(st)[f.round]?.n || '' }))}</span></li>`;
    if (X.html.feedItem && !['reason', 'move', 'faceoff', 'character'].includes(f.kind)) return X.hook('feedItem', f, st);
    if (f.kind === 'move') return `<li class="fd-ev">${ic('arrow', 'i s flip-rtl')}${esc(L('{name} moves up to {step}.', { name: kidOf(f.childId)?.firstName || '', step: stepName(f.step) }))}</li>`;
    if (f.kind === 'caught') return `<li class="fd-ev">🕵️ ${esc(f.childId ? L('{name} caught Flick’s mistake: {flaw}', { name: kidOf(f.childId)?.firstName || '', flaw: flawLabel(f.flaw) }) : L('Nobody caught Flick’s mistake ({flaw}).', { flaw: flawLabel(f.flaw) }))}</li>`;
    if (f.kind === 'character') return `<li class="fd-ev">${CHAR_EM[f.point] || ''} ${esc(f.by === 'facilitator' ? L('You gave {name} a {point} point.', { name: kidOf(f.childId)?.firstName || '', point: charName(f.point) }) : L('Flick gave {name} a {point} point.', { name: kidOf(f.childId)?.firstName || '', point: charName(f.point) }))}</li>`;
    if (f.kind === 'faceoff') return `<li class="fd-ev">${ic('faceoff', 'i s')}${esc(f.won ? L('{name} wins the Face-off and moves up to {step}.', { name: kidOf(f.childId)?.firstName || '', step: stepName(f.step) }) : L('{name} wins the Face-off and stays on {step}.', { name: kidOf(f.against)?.firstName || '', step: stepName(f.step) }))}</li>`;
    const k = kidOf(f.childId) || { firstName: '', colour: '#ccc' }, lit = st.spotlight === f.id;
    return `<li class="fd-r ${lit ? 'lit' : ''}">${av(k, 'av-sm')}<div class="fd-t"><p class="fd-h"><b>${name(f.childId)}</b>${f.side ? `<small>${esc((SIDE[f.side] || (() => ''))())}</small>` : ''}<time>${esc(tm(f.at))}</time></p>${f.hidden ? `<p class="fd-x hidden-l" dir="auto"><small>${esc(L('Hidden from children. Only you and the safety team see this:'))}</small> ${esc(f.original || '')}</p>` : `<p class="fd-x" dir="auto">${esc(f.text)}</p>`}
      <p class="fd-c">${callChips(f)}${f.points ? `<span class="pts">${esc(L('+{n} ⚡', { n: f.points }))}</span>` : ''}${f.changed ? pill(esc(f.changed === 'middle' ? L('Found the middle') : L('Changed mind')), 'blue') : ''}</p></div>
      <div class="fd-b"><button type="button" class="qbtn sm" data-act="spotlight" data-id="${esc(f.id)}" aria-pressed="${lit}" ${off()} ${f.hidden ? 'hidden' : ''}>${ic('spot', 'i s')}<span>${esc(lit ? L('Spotlit') : L('Spotlight'))}</span></button><button type="button" class="kid-flag inline" data-act="flag-line" data-id="${esc(f.id)}" aria-label="${esc(L('Report this line'))}" title="${esc(L('Report this line'))}">⚑</button></div></li>`;
  }).join('')}</ol>`;
};
const faceoffHtml = st => {
  const d = st.faceoff; if (!d) return '';
  const a = kidOf(d.challenger), b = kidOf(d.defender); if (!a || !b) return '';
  const vs = kids(st).filter(p => p.online && !p.paused && p.id !== d.challenger && p.id !== d.defender).length, n = Object.keys(d.votes || {}).length;
  const line = (k, l) => `<div class="dl"><b>${esc(k.firstName)}</b><p dir="auto">${l?.text ? esc(l.text) : `<span class="muted">${esc(L('Writing their line…'))}</span>`}</p></div>`;
  return `<section class="faceoffp" aria-live="polite"><div class="faceoffp-h"><span class="pill pill-y">${ic('faceoff', 'i s')} ${esc(L('Face-off for {step}', { step: stepName(d.step) }))}</span><span class="muted sm" data-count="${d.endsAt}">${mmss((d.endsAt - Date.now()) / 1000)}</span></div>
    <div class="faceoff sm">${av(a)}<b>${esc(L('vs'))}</b>${av(b)}</div>
    ${line(a, d.lines?.challenger)}${line(b, d.lines?.defender)}
    <p class="muted sm">${esc(d.phase === 'vote' ? L('{n} of {total} voted', { n, total: vs }) : L('Both give their best line. Then the squad votes.'))}</p>
    <button type="button" class="btn btn-ink btn-block" data-act="closeVote" ${off()}>${esc(L('Close the vote'))}</button></section>`;
};
/* Safety flags from Flick and from children's 🚩, most urgent first. Self-harm and distress are always urgent. */
const flagsHtml = st => {
  const P = ['urgent', 'high', 'medium', 'low'], list = (st.flags || []).filter(f => f.source !== 'facilitator' && f.status === 'open').sort((a, b) => P.indexOf(a.priority) - P.indexOf(b.priority) || b.at - a.at);
  if (!list.length) return '';
  return `<section class="flags" aria-labelledby="flags-h"><h3 id="flags-h">${ic('shield', 'i s')} ${esc(L('Safety flags'))} <span class="pill pill-red">${num(list.length)}</span></h3><ol>${list.map(f => {
    const k = kidOf(f.childId), about = kidOf(f.aboutId), line = f.feedId ? st.feed.find(x => x.id === f.feedId) : null;
    const what = (f.kinds || []).map(x => KIND()[x] || x).join(', ');
    const quote = line ? (line.original || line.text) : f.excerpt || '';
    return `<li class="flag p-${esc(f.priority)}"><div class="flag-h"><span class="pill ${f.priority === 'urgent' || f.priority === 'high' ? 'pill-red' : 'pill-y'}">${esc(PRIO()[f.priority] || f.priority)}</span><b>${esc(k?.firstName || '')}</b><small>${esc(f.source === 'child' ? L('tapped 🚩 Tell a grown-up') : L('Flick flagged a message'))} · ${esc(tm(f.at))}</small></div>
      <p class="flag-w">${esc(what)}${about ? ` · ${esc(L('about {name}', { name: about.firstName }))}` : ''}</p>${quote ? `<p class="flag-q" dir="auto">“${esc(quote)}”</p>` : ''}
      ${f.priority === 'urgent' ? `<p class="flag-n">${esc(L('Check in with this child now, privately. The safety team has been told.'))}</p>` : ''}
      <div class="flag-b"><button type="button" class="btn btn-sm" data-act="flag-seen" data-id="${esc(f.id)}" ${off()}>${esc(L('Seen'))}</button><button type="button" class="btn btn-sm btn-safety" data-act="flag-kid" data-id="${esc(f.childId || '')}">${esc(L('Write a safety report'))}</button>${k ? `<button type="button" class="btn btn-sm" data-act="pause" data-id="${esc(k.id)}" aria-pressed="${!!k.paused}" ${off()}>${esc(k.paused ? L('Resume') : L('Pause'))}</button>` : ''}</div></li>`;
  }).join('')}</ol></section>`;
};
/* Children who challenged Flick's call. You decide: Flick's call stands, or the line gets the better call. */
const disputesHtml = st => {
  const list = (st.disputes || []).filter(d => d.status === 'open'); if (!list.length) return '';
  return `<section class="dsp" aria-labelledby="dsp-h"><h3 id="dsp-h">🤔 ${esc(L('Challenges to Flick’s call'))}</h3><ol>${list.map(d => {
    const k = kidOf(d.childId), f = st.feed.find(x => x.id === d.feedId), r = RUBRIC(d.rubricBefore);
    return `<li>${k ? av(k, 'av-sm') : ''}<div><p><b>${esc(k?.firstName || '')}</b> <small>${esc(L('Flick said: {item}', { item: r ? L(r.label) : '' }))}</small></p><p class="fd-x" dir="auto">${esc(f?.text || '')}</p><p class="dsp-why" dir="auto"><small>${esc(L('Why they think Flick got it wrong:'))}</small> ${esc(d.text)}</p>
      <div class="flag-b"><button type="button" class="btn btn-sm btn-y" data-act="dsp-yes" data-id="${esc(d.id)}" ${off()}>${esc(L('They’re right'))}</button><button type="button" class="btn btn-sm" data-act="dsp-no" data-id="${esc(d.id)}" ${off()}>${esc(L('Keep Flick’s call'))}</button></div></div></li>`;
  }).join('')}</ol><p class="muted sm">${esc(L('If they’re right, the line gets a better call and they earn a Fairness point.'))}</p></section>`;
};
/* Catch Flick (round 4): start it, and watch it. You see the mistake; children don't until it closes. */
const flawLabel = id => { const x = (F.config.flick?.catchFlick?.flaws || []).find(y => y.id === id); return x ? `${x.em} ${L(x.label)}` : ''; };
const catchHtml = st => {
  const c = st.catch, conf = F.config.flick?.catchFlick; if (!conf || st.status !== 'live') return '';
  if (c?.open) { const n = Object.keys(c.tries || {}).length;
    return `<section class="catchp" aria-labelledby="catch-h"><div class="faceoffp-h"><h3 id="catch-h">🕵️ ${esc(L('Catch Flick'))}</h3><span class="muted sm" data-count="${c.endsAt}">${mmss((c.endsAt - Date.now()) / 1000)}</span></div><p class="fd-x" dir="auto">“${esc(L(c.textKey))}”</p><p class="sm"><b>${esc(L('The mistake:'))}</b> ${esc(flawLabel(c.flaw))}</p><p class="muted sm">${esc(n === 1 ? L('1 child has had a go.') : L('{n} children have had a go.', { n }))}</p><button type="button" class="btn btn-sm" data-act="closeCatch" ${off()}>${esc(L('Close and show the answer'))}</button></section>`; }
  if (st.round === conf.round && !st.faceoff && (st.catches || 0) < conf.perSession) return `<div class="fsug">${flick('think', 'fl fl-xs')}<div><small>${esc(L('Flick suggests'))}</small><p>${esc(L('Play Catch Flick: Flick posts an argument with one hidden flaw. The first child to spot and explain it gets +{n} ⚡ Sparks.', { n: conf.points }))}</p><div class="fsug-b"><button type="button" class="btn btn-sm" data-act="startCatch" ${off()}>🕵️ ${esc(L('Start Catch Flick'))}</button></div></div></div>`;
  return '';
};
const handsHtml = st => {
  const up = kids(st).filter(k => k.hand), order = [...S.hands.filter(id => up.some(k => k.id === id)), ...up.map(k => k.id).filter(id => !S.hands.includes(id))];
  if (!order.length) return '';
  return `<section class="hands"><h3>✋ ${esc(L('Raised hands'))}</h3><ol>${order.map(id => { const k = kidOf(id); return `<li>${av(k, 'av-sm')}<b>${esc(k.firstName)}</b><button type="button" class="btn btn-sm" data-act="floor" data-id="${esc(id)}" ${off()}>${esc(L('Give the floor'))}</button></li>`; }).join('')}</ol></section>`;
};
const liveEmpty = nxt => `${top(esc(L('Live session')), esc(L('No session is running right now.')))}<div class="card empty">${flick('idle', 'fl fl-md')}<div>${nxt
  ? `<h2>${esc(isToday(nxt.start) ? L('{squad} starts at {time}', { squad: nxt.squad.name, time: tm(nxt.start) }) : L('{squad} starts {day} at {time}', { squad: nxt.squad.name, day: relDay(nxt.start), time: tm(nxt.start) }))}</h2><p class="muted">${esc(L('Open the room up to 15 minutes early to check your mic and today’s case.'))}</p>${openBtn(nxt, 'btn btn-y')}`
  : `<h2>${esc(L('No sessions coming up.'))}</h2>`}</div></div>`;
const liveView = ({ nxt }) => {
  const st = S.room && S.rs; if (!st) return S.room ? `${top(esc(L('Live session')), esc(L('Connecting to the room…')))}` : liveEmpty(nxt);
  const max = full(), all = kids(st).sort((a, b) => a.step - b.step), here = all.filter(k => k.online);
  if (!kidOf(S.sel)) S.sel = (here[0] || all[0])?.id;
  const k = kidOf(S.sel), waiting = st.status === 'waiting', r = Math.max(0, st.round), RR = ROUNDS(st), R = RR[r];
  const last = st.round === RR.length - 1;
  const sug = suggestions(st)[0];
  const sugHtml = X.hooks.sugCard ? X.hooks.sugCard(st, suggestions(st)) : sug ? (() => { const [txt, btn] = sugText(sug, st); return `<div class="fsug">${flick('think', 'fl fl-xs')}<div><small>${esc(L('Flick suggests'))}</small><p>${txt}</p><div class="fsug-b"><button type="button" class="btn btn-sm" data-act="sug" data-id="${esc(sug.id)}" ${off()}>${esc(btn)}</button><button type="button" class="link sm" data-act="skip" data-id="${esc(sug.id)}">${esc(L('Not now'))}</button></div></div></div>`; })()
    : `<div class="fsug calm">${flick('idle', 'fl fl-xs')}<div><small>${esc(L('Flick'))}</small><p>${esc(waiting ? L('Children see a waiting room. Start when you’re ready.') : L('All good. Nothing needs you right now.'))}</p></div></div>`;
  const sides = s => all.filter(p => p.side === s).length, spoke = all.filter(p => p.tries?.[st.round]).length, fq = (st.faceoffQueue || []).length;
  const stat = waiting ? `<span>${L('<b>{n}</b> of {total} here', { n: here.length, total: all.length })}</span>` : st.format === 'debate' ? `<span>${L('<b>{n}</b> of {total} have spoken', { n: spoke, total: here.length })}</span>` : [
    `<span>${L('<b>{n}</b> for', { n: sides('yes') })}</span><span>${L('<b>{n}</b> against', { n: sides('no') })}</span><span>${L('<b>{n}</b> not sure', { n: sides('depends') })}</span>`,
    `<span>${L('<b>{n}</b> of {total} have spoken', { n: spoke, total: here.length })}</span><span>${L('<b>{n}</b> Face-offs ready', { n: fq })}</span>`,
    st.faceoff ? `<span>${L('<b>{n}</b> of {total} voted', { n: Object.keys(st.faceoff.votes || {}).length, total: Math.max(0, here.length - 2) })}</span>` : `<span>${esc(fq ? L('Face-offs waiting: {n}', { n: fq }) : L('No Face-off right now.'))}</span>`,
    `<span>${esc(st.catch?.winner ? L('Someone caught Flick.') : st.catch?.open ? L('Catch Flick is on.') : L('Catch Flick hasn’t started.'))}</span>`,
    `<span>${L('<b>{n}</b> of {total} have spoken', { n: spoke, total: here.length })}</span><span>${L('<b>{n}</b> changed their mind', { n: all.filter(p => p.changedMind).length })}</span>`][r];
  const targets = faceoffTargets(st, k);
  const statusLine = k ? [k.online ? (k.late ? L('Joined late') : L('Online')) : L('Away'), ...(k.side ? [L('Side: {side}', { side: (SIDE[k.side] || (() => ''))() })] : []), ...(k.muted ? [L('Muted')] : []), ...(k.paused ? [L('Paused')] : []), ...(k.hand ? [L('Hand up')] : [])].join(' · ') : '';
  const primary = waiting ? `<button type="button" class="btn btn-y btn-lg btn-block" data-act="startSession" ${off()}>${ic('live')}${esc(L('Start session'))}</button>`
    : last ? `<button type="button" class="btn btn-y btn-lg btn-block" data-act="end" ${off()}>${esc(L('End session and write recaps'))}${icd('arrow')}</button>`
      : `<button type="button" class="btn btn-y btn-lg btn-block" data-act="nextRound" ${st.faceoff || !online() ? 'disabled' : ''}>${esc(R.next)}${icd('arrow')}</button>${st.faceoff ? `<small class="hint">${esc(L('Finish the Face-off first.'))}</small>` : ''}`;
  const conn = S.room.status === 'online' ? '' : `<div class="conn" role="alert">${esc(S.room.status === 'reconnecting' ? L('Connection lost. Reconnecting… Your controls come back when you’re online.') : L('Connecting to the room…'))}</div>`;
  const endsAt = waiting ? st.startsAt : st.startedAt + st.minutes * 6e4;
  return `<div class="console">
  <header class="lbar">
    <a class="icon-btn" href="#today" aria-label="${esc(L('Leave console (session keeps running)'))}">${icd('back')}</a>
    <div class="lb-t"><b>${esc(st.squadName)}</b><span>${waiting ? pill(esc(L('Waiting room')), 'grey') : pill(`<span class="live-dot"></span>${esc(L('Live'))}`, 'live')} <span class="muted">${esc(waiting ? L('{n} of {total} here', { n: here.length, total: all.length }) : L('Round {i}/{n}', { i: r + 1, n: RR.length }))}</span></span></div>
    <div class="timer" role="timer" aria-label="${esc(waiting ? L('Starts in') : L('Time left'))}"><span data-timer data-end="${endsAt}">${mmss((endsAt - Date.now()) / 1000)}</span><small>${esc(waiting ? L('to start') : L('left'))}</small></div>
    <button type="button" class="btn btn-sm btn-ghost end-btn" data-act="end" ${off()}>${esc(L('End'))}</button>
    <span class="lb-sep" aria-hidden="true"></span>
    <a class="btn btn-sm btn-safety" href="#safety" data-act="flag-new">${ic('shield')}<span class="lg-only">${esc(L('Report a safety concern'))}</span><span class="sm-only">${esc(L('Safety'))}</span></a>
  </header>
  ${conn}
  <div class="lgrid">
    <section class="roster" aria-labelledby="ladder-h">
      ${meTile()}
      <h3 id="ladder-h" class="lad-h">${esc(L('The Ladder'))}<small>${esc(L('Top step first'))}</small></h3>
      <ol class="ladder tiles">${all.map(tileHtml).join('')}</ol>
      <p class="legend">${meter(Math.min(2, max), false)} ${esc(L('A full meter of {n} ⚡ moves a child up one step. Nobody drops more than {d} step in a session.', { n: num(max), d: num(st.maxDrop ?? 1) }))}</p>
      <div class="console-lang" data-lang-slot></div>
    </section>
    <section class="ctl" aria-label="${esc(L('Session control'))}" data-keep-scroll="ctl">
      <div class="case"><span class="pill pill-y">${esc(L('Today’s case'))}</span><h2 dir="auto">${esc(st.question)}</h2>${X.hook('caseExtra', st)}</div>
      ${flagsHtml(st)}
      ${faceoffHtml(st)}
      ${disputesHtml(st)}
      ${catchHtml(st)}
      ${X.hook('rounds', st)}
      ${sugHtml}
      ${handsHtml(st)}
      ${X.hook('helpers', st)}
      ${k ? `<div class="sel-card">
        <div class="sel-h">${av(k)}<div><b>${esc(k.firstName)}</b><small>${esc(L('{step} · {n} ⚡ Sparks this session', { step: stepName(k.step), n: sparksNow(st, k) }))}</small><small>${esc(statusLine)}</small></div><a class="link sm" href="#child/${esc(k.id)}">${esc(L('Profile'))}</a></div>
        ${(() => { const lr = lastReason(st, k.id); return lr ? `<p class="sel-r" dir="auto">“${esc(lr.text)}”</p>` : ''; })()}
        <p class="sel-c"><span class="lbl">${esc(L('Character'))}</span> ${charTotal(k.character) ? esc(charLine(k.character)) : `<span class="muted">${esc(L('No Character points yet'))}</span>`}</p>
        <div class="qa">
          <button type="button" class="qbtn" data-act="floor" data-id="${esc(k.id)}" aria-pressed="${S.floor === k.id}" ${off()}>${ic('mic')}<span>${esc(L('Give the floor'))}</span></button>
          <button type="button" class="qbtn" data-act="char" data-id="${esc(k.id)}" ${off()}>${ic('star')}<span>${esc(L('Character point'))}</span></button>
          <button type="button" class="qbtn" data-act="mute" data-id="${esc(k.id)}" aria-pressed="${!!k.muted}" ${off()}>${ic(k.muted ? 'mic' : 'micoff')}<span>${esc(k.muted ? L('Unmute') : L('Mute'))}</span></button>
          <button type="button" class="qbtn" data-act="pause" data-id="${esc(k.id)}" aria-pressed="${!!k.paused}" ${off()}>${ic('pause')}<span>${esc(k.paused ? L('Resume') : L('Pause'))}</span></button>
          <button type="button" class="qbtn" data-act="remove" data-id="${esc(k.id)}" ${off()}>${ic('out')}<span>${esc(L('Remove'))}</span></button>
          <button type="button" class="qbtn" data-act="faceoff" data-id="${esc(k.id)}" ${targets.length && !st.faceoff && st.round === R.faceoff && online() ? '' : 'disabled'} title="${targets.length ? '' : esc(L('Needs {n} ⚡ in round 2 and a child on the other side with the same', { n: num(F.config.scoring?.faceoffAt ?? 3) }))}">${ic('faceoff')}<span>${esc(L('Face-off'))}</span></button>
          <button type="button" class="qbtn flagq" data-act="flag-kid" data-id="${esc(k.id)}">${ic('shield')}<span>${esc(L('Report'))}</span></button>
        </div>
      </div>` : ''}
      <section class="feed" aria-label="${esc(L('Live feed'))}"><h3>${esc(L('Live feed'))}</h3><div aria-live="polite">${feedHtml(st)}</div></section>
      <div class="dock">
        <ol class="steps" aria-label="${esc(L('Rounds'))}">${RR.map((x, i) => { const done = !waiting && i < st.round, cur = !waiting && i === st.round; return `<li class="${done ? 'done' : cur ? 'cur' : ''}" ${cur ? 'aria-current="step"' : ''}><i>${done ? ic('check', 'i s') : num(i + 1)}</i><span>${esc(x.n)}</span></li>`; }).join('')}</ol>
        <div class="now"><p class="now-t">${waiting ? `<b>${esc(L('Waiting room'))}</b> ${esc(L('Children can join now. Round 1 starts when you press Start.'))}` : `<b>${esc(R.n)}</b> ${esc(R.tip)}`}</p><p class="now-s">${stat}</p></div>
        ${primary}
      </div>
    </section>
  </div>
</div>`;
};
/* Face-off: the room queued the pair; the facilitator starts the squad's vote. */
const openFaceoff = (id, otherId) => {
  const st = S.rs, a = kidOf(id), list = faceoffTargets(st, a), d = (otherId && kidOf(otherId)) || list[0]; if (!a || !d) return;
  const [ch, df] = a.step > d.step ? [a, d] : [d, a];
  modal(`${mHead(esc(L('Face-off')), esc(L('The squad votes on whose reason is stronger. You and Flick don’t vote.')))}
    <div class="faceoff">${av(ch, 'av-lg')}<b>${esc(L('vs'))}</b>${av(df, 'av-lg')}</div>
    <p class="faceoff-n"><span>${esc(ch.firstName)}<small>${esc(stepName(ch.step))} · ${esc((SIDE[ch.side] || (() => ''))())}</small></span><span>${esc(df.firstName)}<small>${esc(stepName(df.step))} · ${esc((SIDE[df.side] || (() => ''))())}</small></span></p>
    <p class="note">${esc(L('Both say their best reason again in one sentence. If {name} wins, they take {step} and the children in between move down one.', { name: ch.firstName, step: stepName(df.step) }))}</p>
    <div class="m-foot"><button class="btn" data-close>${esc(L('Not now'))}</button><button class="btn btn-y" data-act="faceoff-go" data-a="${esc(ch.id)}" data-d="${esc(df.id)}" autofocus>${esc(L('Start the vote'))}</button></div>`);
};
/* Character point: pick one of the four, with what it means. One tap sends it. */
const openCharacter = (id, only) => {
  const k = kidOf(id); if (!k) return;
  const list = CHARS().filter(x => !only || x.id === only), M_ = CHAR_M();
  modal(`${mHead(esc(L('Give {name} a Character point', { name: k.firstName })), esc(L('For what you just saw. It shows in their parents’ Saturday report.')))}
    <div class="charpick">${list.map(x => `<button type="button" class="charb" data-act="char-go" data-id="${esc(k.id)}" data-point="${esc(x.id)}"><span class="ce" aria-hidden="true">${CHAR_EM[x.id] || '★'}</span><b>${esc(charName(x.id))}</b><small>${esc(M_[x.id] || L(x.means || ''))}</small>${k.character?.[x.id] ? `<em>${esc(L('{n} today', { n: num(k.character[x.id]) }))}</em>` : ''}</button>`).join('')}</div>
    <div class="m-foot"><button class="btn" data-close>${esc(L('Not now'))}</button></div>`);
};
const liveAct = async (a, id) => {
  const st = S.rs; if (!st) return;
  const k = kidOf(id), name = k?.firstName || '';
  if (a === 'startSession') return send({ type: 'start' }, L('Session started. Round 1: {name}.', { name: ROUNDS()[0].n }));
  if (a === 'nextRound') return send({ type: 'nextRound' });
  if (a === 'closeVote') return send({ type: 'closeVote' });
  if (a === 'startCatch') return send({ type: 'startCatch' }, L('Catch Flick is on. The first child to spot the mistake scores.'));
  if (a === 'closeCatch') return send({ type: 'closeCatch' });
  if (a === 'flag-seen') return send({ type: 'flagSeen', flagId: id });
  if (a === 'dsp-yes' || a === 'dsp-no') { const d = (st.disputes || []).find(x => x.id === id); return send({ type: 'ruleDispute', disputeId: id, uphold: a === 'dsp-yes' }, a === 'dsp-yes' ? L('{name} gets the better call and earns a Fairness point.', { name: kidOf(d?.childId)?.firstName || '' }) : L('Flick’s call stands.')); }
  if (a === 'floor') return send({ type: 'giveFloor', childId: id }, L('{name} has the floor.', { name }));
  if (a === 'remove') {
    /* The room's 'remove' command (Core); until a room knows it, mute and pause the child instead and say so. */
    try { await S.room.send({ type: 'remove', childId: id }); toast(L('{name} has left the session. Their parent is told why.', { name })); return true; }
    catch (e) { if (e?.code !== 'invalid' && e?.code !== 'unknown') { fail(e); return false; } }
    const ok = await send({ type: 'mute', childId: id, on: true }) && await send({ type: 'pause', childId: id, on: true });
    if (ok) toast(L('{name} is muted and paused. They can’t talk or answer for the rest of the session.', { name }));
    return ok;
  }
  if (a === 'mute') return send({ type: 'mute', childId: id, on: !k.muted }, !k.muted ? L('{name} is muted. They’ll see “The facilitator muted you for now.”', { name }) : L('{name} can talk again.', { name }));
  if (a === 'pause') return send({ type: 'pause', childId: id, on: !k.paused }, !k.paused ? L('{name} is paused. They can watch but can’t answer for now.', { name }) : L('{name} can answer again.', { name }));
  if (a === 'spotlight') {
    const f = st.feed.find(x => x.id === id), on = st.spotlight !== id;
    return send({ type: 'spotlight', feedId: id }, on ? L('{name}’s reason is in the spotlight. Everyone sees it big.', { name: kidOf(f?.childId)?.firstName || '' }) : L('Spotlight off.'));
  }
};

/* ================= SAFETY CONCERN ================= */
/* Lines from the room's feed in the last 2 minutes (children's reasons), for quoting. */
const feedLines = (extraId = null) => {
  const st = S.rs; if (!st) return [];
  const t0 = Date.now() - 2 * 6e4;
  return st.feed.filter(f => f.kind === 'reason' && (f.at >= t0 || f.id === extraId)).map(f => ({ feedId: f.id, childId: f.childId, firstName: kidOf(f.childId)?.firstName || '', text: f.original || f.text }));
};
const newSafety = async ({ childId = null, feedId = null } = {}) => {
  const fromLive = !!(S.room && S.rs);
  const squads = await api().facilitator.squads();
  const squadId = fromLive ? S.rs.squadId : squads[0]?.id;
  const lines = fromLive ? feedLines(feedId) : [];
  const who = childId || (feedId ? lines.find(l => l.feedId === feedId)?.childId : null);
  const picked = new Set(lines.map((l, i) => ((feedId ? l.feedId === feedId : who && l.childId === who) ? i : -1)).filter(i => i >= 0));
  const k = who && kidOf(who), actions = new Set([...(k?.muted ? ['muted'] : []), ...(k?.paused ? ['paused'] : [])]);
  return { step: who ? 1 : 0, squads, squadId, sessionId: fromLive ? S.room.id : null, kids: new Set(who ? [who] : []), cat: null, said: '', lines: picked, allLines: lines, actions, note: '', from: fromLive ? 'live' : '' };
};
const safetyView = () => {
  const s = S.safety; if (!s) return '';
  const t = s.squads.find(x => x.id === s.squadId);
  const backLive = s.from === 'live' && S.room;
  if (s.done) {
    return `<div class="safety done-wrap"><div class="card done-card">
      <span class="done-ic">${ic('check')}</span>
      <h1>${esc(L('Thank you. Your report is in.'))}</h1>
      <p class="muted">${L('Reference <b>{ref}</b>. You did the right thing by reporting it.', { ref: esc(s.done) })}</p>
      ${s.flagged ? `<p class="sm">${esc(L('The session is flagged too, so the safety team can find the moment.'))}</p>` : ''}
      <h2 class="h3">${esc(L('What happens next'))}</h2>
      <ol class="timeline">
        <li><b>${esc(L('Now'))}</b><span>${esc(L('The Flicky safety team sees your report straight away.'))}</span></li>
        <li><b>${esc(L('Within 1 hour'))}</b><span>${esc(L('They review it and may message you here with questions.'))}</span></li>
        <li><b>${esc(L('Today'))}</b><span>${esc(L('Parents of the children involved are told. They can see the words you quoted, and nothing else from the session.'))}</span></li>
        <li><b>${esc(L('Next session'))}</b><span>${esc(L('You’ll get a short follow-up to fill in on how the child seems.'))}</span></li>
      </ol>
      <p class="note">${ic('shield')} ${esc(L('If a child may be in danger right now, follow the urgent steps in your facilitator handbook and call the on-duty safety lead. Don’t wait for the review.'))}</p>
      <div class="m-foot left">${backLive ? `<a class="btn btn-y" href="#live" data-act="safety-reset">${icd('back')}${esc(L('Back to the session'))}</a>` : s.from === 'live' ? `<a class="btn btn-y" href="#recap" data-act="safety-reset">${esc(L('Write recaps'))}</a><a class="btn" href="#today" data-act="safety-reset">${esc(L('Back to Today'))}</a>` : `<a class="btn btn-y" href="#today" data-act="safety-reset">${esc(L('Back to Today'))}</a>`}</div>
    </div></div>`;
  }
  if (!t) return `${top(esc(L('Report a safety concern')), esc(L('You have no squads yet.')))}`;
  const steps = [L('Who'), L('What happened'), L('What was said'), L('What you did')];
  const ended = s.from === 'live' && !S.room ? `<p class="conn" role="status">${esc(L('The session has ended. Your report is kept; send it when you’re ready.'))}</p>` : '';
  const ok = [s.kids.size > 0, !!s.cat, true, s.actions.size > 0][s.step];
  const squadChips = s.from !== 'live' && s.squads.length > 1 ? `<div class="chips" role="group" aria-label="${esc(L('Squad'))}">${s.squads.map(x => `<button type="button" class="chip" data-act="s-squad" data-id="${esc(x.id)}" aria-pressed="${x.id === s.squadId}">${esc(x.name)}</button>`).join('')}</div>` : '';
  const body = [
    `<h2>${esc(L('Which child or children?'))}</h2><p class="muted">${esc(L('Pick everyone involved. From {squad}.', { squad: t.name }))}</p>${squadChips}<div class="pick">${t.members.map(k => `<button type="button" class="pick-k" data-act="s-kid" data-id="${esc(k.id)}" aria-pressed="${s.kids.has(k.id)}">${av(k)}<b>${esc(k.firstName)}</b>${s.kids.has(k.id) ? ic('check', 'i s') : ''}</button>`).join('')}</div>`,
    `<h2>${esc(L('What happened?'))}</h2><p class="muted">${esc(s.kids.size ? L('About {names}. Pick the closest. The safety team can change it.', { names: fmt.list([...s.kids].map(id => t.members.find(m => m.id === id)?.firstName || '')) }) : L('Pick the closest. The safety team can change it.'))}</p><div class="cats">${CATS().map(([id, n, d]) => `<button type="button" class="cat" data-act="s-cat" data-id="${id}" aria-pressed="${s.cat === id}"><b>${esc(n)}</b><small>${esc(d)}</small></button>`).join('')}</div>`,
    `<h2>${esc(L('What was said?'))}</h2><p class="muted">${esc(L('Write the words as closely as you can. This is the only time parents may see words from a session: the parents of the children involved will see this quote.'))}</p>
      ${s.allLines.length ? `<p class="lbl">${esc(L('From the last 2 minutes of the session'))}</p><div class="lines">${s.allLines.map((ln, i) => `<label class="line"><input type="checkbox" data-act="s-line" data-i="${i}" ${s.lines.has(i) ? 'checked' : ''}><span><b>${esc(ln.firstName)}</b> ${bdi(ln.text)}</span></label>`).join('')}</div>` : s.from === 'live' ? `<p class="muted sm">${esc(L('Nothing was typed in the last 2 minutes.'))}</p>` : ''}
      <label class="field"><span>${esc(s.allLines.length ? L('Anything else, in your words') : L('In your words'))}</span><textarea rows="4" data-in="said" placeholder="${esc(L('For example: one child called another child’s reason stupid twice.'))}">${esc(s.said)}</textarea></label>`,
    `<h2>${esc(L('What did you do?'))}</h2><p class="muted">${esc(L('Pick all that apply. “Nothing yet” is fine.'))}</p><div class="acts">${ACTIONS().map(([id, a]) => `<label class="chk"><input type="checkbox" data-act="s-act" value="${id}" ${s.actions.has(id) ? 'checked' : ''}><span>${esc(a)}</span></label>`).join('')}</div>
      <label class="field"><span>${esc(L('Note for the safety team (optional)'))}</span><textarea rows="3" data-in="note" placeholder="${esc(L('Anything that helps them understand.'))}">${esc(s.note)}</textarea></label>`,
  ][s.step];
  return `<div class="safety">
    <div class="s-head">${backLive ? `<a class="icon-btn" href="#live" aria-label="${esc(L('Back to the session'))}">${icd('back')}</a>` : ''}<div><h1>${ic('shield')}${esc(L('Report a safety concern'))}</h1><p class="muted">${esc(backLive ? L('The session keeps running while you write. Pause a child first if you need to.') : L('It goes straight to the Flicky safety team.'))}</p></div></div>
    ${ended}
    <ol class="sbar">${steps.map((x, i) => `<li class="${i < s.step ? 'done' : i === s.step ? 'cur' : ''}"><i>${i < s.step ? ic('check', 'i s') : num(i + 1)}</i><span>${esc(x)}</span></li>`).join('')}</ol>
    <div class="card s-body">${body}
      <div class="m-foot">${s.step ? `<button class="btn" data-act="s-back">${esc(L('Back'))}</button>` : `<a class="btn" href="${backLive ? '#live' : '#today'}" data-act="safety-reset">${esc(L('Cancel'))}</a>`}
      <button class="btn ${s.step === 3 ? 'btn-ink' : 'btn-y'}" data-act="s-next" ${ok ? '' : 'disabled'}>${esc(s.step === 3 ? L('Send report') : L('Next'))}</button></div>
    </div>
  </div>`;
};
const sendSafety = async btn => {
  const s = S.safety;
  const quotes = [...s.lines].sort((a, b) => a - b).map(i => ({ childId: s.allLines[i].childId, text: s.allLines[i].text }));
  if (s.said.trim()) quotes.push({ childId: null, text: s.said.trim() });
  busy(btn);
  try {
    const r = await api().safety.report({ squadId: s.squadId, sessionId: s.sessionId, childIds: [...s.kids], category: s.cat, quotes, actions: [...s.actions], note: s.note });
    s.done = r.ref;
    /* Mark the moment in the room so the safety team can find it. The report itself is already filed. */
    if (s.sessionId && S.room?.id === s.sessionId) {
      const sent = await Promise.all([...s.kids].map(childId => S.room.send({ type: 'flag', childId, reportRef: r.ref }).then(() => true, () => false)));
      s.flagged = sent.every(Boolean);
    }
    draw(false);
  } catch (e) { busy(btn, false); fail(e); }
};

/* ================= RECAPS ================= */
const draftNote = x => {
  if (x.attended === false) return L('We missed {name} this session. Their place in the squad is kept for next time.', { name: x.firstName });
  const a = [[L('{name} is finding their voice.', { name: x.firstName }), L('{name} gave a clear reason.', { name: x.firstName }), L('{name} gave one of the strongest reasons today.', { name: x.firstName })][['getting_there', 'good', 'strong'].indexOf(x.quality)] || ''];
  a.push(x.example ? L('They backed it up with an example.') : L('Next step: add a “for example” to their reason.'));
  if (x.changedMind) a.push(L('They changed their mind after hearing a good reason, which takes courage.'));
  const top = CHARS().map(c => c.id).filter(id => x.character?.[id]).sort((p, q) => x.character[q] - x.character[p])[0];
  if (top) a.push(L('Character: they showed {point} today.', { point: charName(top).toLowerCase() }));
  if (x.stepAfter < x.stepBefore) a.push(L('They moved up to {step} on the Ladder.', { step: stepName(x.stepAfter).toLowerCase() }));
  return a.join(' ');
};
const stepChange = x => x.stepBefore == null ? '' : `${esc(stepName(x.stepBefore))}${x.stepAfter !== x.stepBefore ? ` ${icd('arrow', 'i s')} <b class="${x.stepAfter > x.stepBefore ? 'down' : ''}">${esc(stepName(x.stepAfter))}</b>` : ''}`;
const recapView = ({ list }) => {
  if (!S.recap) return `${top(esc(L('Recaps')), esc(L('One short recap per child. Parents see reasons, scores and your note. Never the session chat.')))}<div class="card empty">${flick('idle', 'fl fl-md')}<p class="muted">${esc(L('No recaps yet. They appear here after each session.'))}</p></div>`;
  const r = S.recap;
  const checked = r.kids.filter(x => x.checked).length;
  return `${top(esc(L('Recaps')), esc(L('One short recap per child. Parents see reasons, scores and your note. Never the session chat.')))}
  ${list.length > 1 ? `<div class="chips">${list.map(p => `<a class="chip" href="#recap/${esc(p.id)}" aria-pressed="${p.id === r.id}">${esc(L('{squad} · {date}', { squad: p.squad.name, date: relDay(p.date) }))}${p.sent ? ' ✓' : ''}</a>`).join('')}</div>` : ''}
  <div class="card rc-head"><span class="dot lg" style="--c:${esc(r.squad.colour)}"></span><div><h2>${esc(L('{squad} · {date} {time}', { squad: r.squad.name, date: relDay(r.date), time: tm(r.date) }))}</h2><p class="muted">“${bdi(r.question)}”</p></div>
    ${r.sent ? pill(esc(L('Sent to parents')), 'green') : `<span class="muted sm">${esc(L('{n} of {total} checked', { n: checked, total: r.kids.length }))}</span>`}</div>
  ${X.hook('recapTop', r)}
  <div class="rc-list">${r.kids.map(x => rcCard(x)).join('')}</div>
  <div class="rc-foot">${r.sent ? `<p>${ic('check')} ${esc(L('Sent to {n} families. They’ll see it in the parent app.', { n: r.kids.length }))}</p>` : `<button class="btn" data-act="rc-preview">${ic('eye')}${esc(L('Preview what parents see'))}</button><button class="btn btn-y" data-act="rc-send">${ic('send')}${esc(L('Send recaps to parents'))}</button>`}</div>`;
};
const rcCard = x => {
  const dis = S.recap.sent ? 'disabled' : '';
  const sum = x.attended === false ? L('Missed this session') : [QUAL[x.quality](), ...(x.example ? [L('example')] : []), ...(x.changedMind ? [L('changed mind')] : [])].join(' · ');
  const here = x.attended === false ? L('Missed this session') : x.late ? L('Came late · {n} min', { n: num(x.minutes || 0) }) : x.minutes ? L('Came · {n} min', { n: num(x.minutes) }) : L('Came');
  return `<details class="rc ${x.checked ? 'ok' : ''}" ${x.open ? 'open' : ''} data-rc="${esc(x.childId)}">
    <summary>${av(x)}<b>${esc(x.firstName)}</b><span class="rc-sum">${esc(sum)}</span><span class="rowchg">${stepChange(x)}</span>${x.checked ? `<span class="tick">${ic('check', 'i s')}</span>` : ''}</summary>
    <div class="rc-body">
      ${x.reasons != null ? `<p class="rc-live">${esc(here)} · ${esc(x.reasons === 1 ? L('1 reason') : L('{n} reasons', { n: num(x.reasons) }))} · ${esc(L('+{n} ⚡ Sparks', { n: num(x.earned || 0) }))}</p>` : ''}
      <div class="rc-f"><span class="lbl">${esc(L('Reason quality'))}</span><div class="seg">${S.recap.scale.map(q => `<button type="button" data-act="rc-q" data-q="${q}" aria-pressed="${x.quality === q}" ${dis}>${esc(QUAL[q]())}</button>`).join('')}</div></div>
      <div class="rc-f two"><label class="chk"><input type="checkbox" data-act="rc-ex" ${x.example ? 'checked' : ''} ${dis}><span>${esc(L('Gave an example'))}</span></label><label class="chk"><input type="checkbox" data-act="rc-mind" ${x.changedMind ? 'checked' : ''} ${dis}><span>${esc(L('Changed mind for a good reason'))}</span></label></div>
      <div class="rc-f"><span class="lbl">${esc(L('The Ladder'))}</span><p class="rowline">${stepChange(x) || esc(L('Not on the Ladder yet'))}</p></div>
      <div class="rc-f"><span class="lbl">${esc(L('Character points'))} <small>${esc(L('From Flick and you. Change them if you saw more.'))}</small></span><div class="tags chartags">${CHARS().map(c => { const n = x.character?.[c.id] || 0; return `<span class="chg"><span aria-hidden="true">${CHAR_EM[c.id] || ''}</span><b>${esc(charName(c.id))}</b><button type="button" class="tagb sm" data-act="rc-ch" data-p="${esc(c.id)}" data-d="-1" aria-label="${esc(L('One less {point} point', { point: charName(c.id) }))}" ${dis || (n ? '' : 'disabled')}>−</button><output>${num(n)}</output><button type="button" class="tagb sm" data-act="rc-ch" data-p="${esc(c.id)}" data-d="1" aria-label="${esc(L('One more {point} point', { point: charName(c.id) }))}" ${dis}>+</button></span>`; }).join('')}</div></div>
      ${X.hook('rcExtra', x)}
      <label class="field"><span>${esc(L('Note to parents'))} <small>${esc(L('Flick drafted this. Change anything.'))}</small></span><textarea rows="3" data-in="rc-note" ${dis}>${esc(x.note)}</textarea></label>
      ${S.recap.sent ? '' : `<button type="button" class="btn btn-sm ${x.checked ? '' : 'btn-ink'}" data-act="rc-check">${esc(x.checked ? L('Checked') : L('Looks good'))}</button>`}
    </div></details>`;
};
const parentCard = x => {
  const r = S.recap;
  return `<article class="pcard"><header>${av(x)}<div><b>${esc(L('{name}’s session', { name: x.firstName }))}</b><small>${esc(L('{squad} · {date}', { squad: r.squad.name, date: dateShort(r.date) }))}</small></div></header>
    <p class="pq">${L('Question: “{q}”', { q: bdi(r.question) })}</p>
    <ul class="plist">${x.attended === false ? `<li><span>${esc(L('Attendance'))}</span><b>${esc(L('Missed this session'))}</b></li>` : x.reasons != null ? `<li><span>${esc(L('Attendance'))}</span><b>${esc(x.late ? L('Came late') : L('Came'))}</b></li>` : ''}<li><span>${esc(L('Reason'))}</span><b>${esc(QUAL[x.quality]())}</b></li><li><span>${esc(L('Example given'))}</span><b>${esc(x.example ? L('Yes') : L('Not yet'))}</b></li><li><span>${esc(L('Changed mind'))}</span><b>${esc(x.changedMind ? L('Yes, for a good reason') : L('No'))}</b></li>${x.stepBefore != null ? `<li><span>${esc(L('The Ladder'))}</span><b>${stepChange(x)}</b></li>` : ''}</ul>
    ${charTotal(x.character) ? `<p class="ptags">${CHARS().filter(c => x.character[c.id]).map(c => `<span>${CHAR_EM[c.id] || ''} ${esc(charName(c.id))} ${num(x.character[c.id])}</span>`).join('')}</p>` : ''}
    <blockquote dir="auto">${esc(x.note)}<cite>${esc(L('{name}, facilitator', { name: S.me?.firstName || '' }))}</cite></blockquote></article>`;
};
let saveT;
const saveRecap = (now = false) => {
  clearTimeout(saveT);
  const r = S.recap; if (!r || r.sent) return Promise.resolve();
  const run = () => api().reports.saveRecap(r.squadId, { id: r.id, kids: r.kids.map(x => ({ childId: x.childId, quality: x.quality, example: x.example, changedMind: x.changedMind, character: x.character, note: x.note, checked: x.checked })) }).catch(fail);
  if (now) return run();
  saveT = setTimeout(run, 600); return Promise.resolve();
};

/* ================= SQUADS ================= */
const slotsText = t => { const days = fmt.list(t.slots.map(s => dayName(s, { weekday: 'short' }))); return L('{days} · {time}', { days, time: t.slots[0] ? tm(t.slots[0]) : '' }); };
const squadsView = ({ squads }) => {
  const types = [...new Set(squads.map(t => t.type))], plan = F.config.plans[types[0]];
  const v = plan && { count: squads.length, plan: L(plan.name), price: F.price(plan.id), max: plan.squadMax, mode: MODE(plan.mode), minutes: num(plan.minutes), n: plan.perWeek, tz: tzShort() };
  const sub = types.length === 1 && plan ? (squads.length === 1 ? L('1 squad, “{plan}” ({price}/mo): up to {max} children, {mode}, {minutes} min, {n} times a week. Times in {tz} time.', v) : L('{count} squads, all “{plan}” ({price}/mo): up to {max} children, {mode}, {minutes} min, {n} times a week. Times in {tz} time.', v)) : L('Times in {tz} time.', { tz: tzShort() });
  return `${top(esc(L('My squads')), esc(sub))}
  <div class="tgrid">${squads.map(t => `<a class="card tcard" href="#squad/${esc(t.id)}" style="--c:${esc(t.colour)}">
    <div class="tc-h"><span class="dot lg"></span><div><h2>${esc(t.name)}</h2><small>${esc(L('Ages {band} · week {week} of {weeks}', { band: t.ageBand, week: t.week, weeks: t.weeks }))}</small></div></div>
    <p class="tc-when">${ic('schedule', 'i s')} ${esc(slotsText(t))}</p>
    <p class="tc-next">${L('Next: <b>{when}</b>', { when: esc(t.next ? relDay(t.next) + ' ' + tm(t.next) : '—') })}</p>
    <div class="faces">${t.members.map(k => av(k, 'av-sm')).join('')}</div>
    <p class="tc-foot">${pill(esc(L(F.config.plans[t.type]?.name || '')), 'blue')}<span>${t.attendancePct == null ? '' : esc(L('Attendance {n}%', { n: t.attendancePct }))}</span></p>
  </a>`).join('')}</div>`;
};
const lineChart = (series, total = 12) => {
  const W = 320, H = 150, px = i => 14 + i * (W - 28) / (total - 1), py = v => H - 14 - v / 100 * (H - 28);
  return `<div class="chart-wrap" dir="ltr"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L('{series} over {n} weeks', { series: fmt.list(series.map(s => s.n)), n: total }))}">
    ${[0, 50, 100].map(v => `<line x1="10" x2="${W - 10}" y1="${py(v)}" y2="${py(v)}" class="grid"/>`).join('')}
    ${series.filter(s => s.v.length).map(s => `<polyline fill="none" stroke="${s.c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${s.v.map((v, i) => px(i) + ',' + py(v).toFixed(1)).join(' ')}"/><circle cx="${px(s.v.length - 1)}" cy="${py(s.v.at(-1))}" r="4.5" fill="${s.c}"/>`).join('')}
    <line x1="${px(total - 1)}" x2="${px(total - 1)}" y1="10" y2="${H - 10}" class="grid dash"/>
  </svg><div class="ch-x"><span>${esc(L('Week {n}', { n: 1 }))}</span><span>${esc(L('Week {n}', { n: total }))}</span></div></div><ul class="ch-key">${series.map(s => `<li><i style="background:${s.c}"></i>${esc(s.n)}</li>`).join('')}</ul>`;
};
/* Attendance dots: the room's record (live.attendance) where there is one, else the history the API sent. */
const liveAttendance = async past => { const out = {}; await Promise.all((past || []).map(p => api().live.attendance(p.id).then(a => { if (a && Object.keys(a).length) out[p.id] = a; }, () => {}))); return out; };
const attMarks = (k, past, live) => (past || []).map((p, i) => { const a = live?.[p.id]?.[k.id]; if (a) return a.attended ? (a.late ? 'l' : 'y') : 'n'; const v = k.att?.[i]; return v == null ? 'u' : v ? 'y' : 'n'; });
const ATT = { y: () => L('Came'), l: () => L('Came late'), n: () => L('Missed'), u: () => L('No record') };
const attDots = (marks, past) => `<span class="att-dots">${marks.map((m, i) => `<i class="${m}" title="${esc(`${ATT[m]()} · ${dateShort(past[i].start)}`)}"></i>`).join('')}</span>`;
const squadView = ({ t, attLive }) => {
  const kids = t.members.slice().sort((a, b) => a.step - b.step);
  const avg = (w, key) => kids.reduce((a, k) => a + (k.hist[w] ? k.hist[w][key] : 0), 0) / (kids.length || 1);
  const weeks = Array.from({ length: t.week }, (_, w) => w);
  const marks = Object.fromEntries(kids.map(k => [k.id, attMarks(k, t.past, attLive)])), nAtt = t.past.length;
  return `<a class="back" href="#squads">${icd('back', 'i s')}${esc(L('My squads'))}</a>
  ${top(`<span class="dot lg" style="--c:${esc(t.colour)}"></span>${esc(t.name)}`, esc(L('Ages {band} · week {week} of {weeks} · next {when}', { band: t.ageBand, week: t.week, weeks: t.weeks, when: t.next ? relDay(t.next) + ' ' + tm(t.next) : '—' })), `<a class="btn" href="#schedule">${ic('schedule')}${esc(L('Schedule'))}</a>`)}
  <div class="grid2">
    <section class="card"><div class="card-head"><h2>${esc(L('The Ladder today'))}</h2><span class="muted sm">${esc(L('Tap a child'))}</span></div>
      <ol class="tladder">${kids.map(k => `<li><span class="lbl">${+k.step === 1 ? '★ ' : ''}${esc(stepName(k.step))}</span><a class="kchip" href="#child/${esc(k.id)}">${av(k, 'av-sm')}${esc(k.firstName)}${meter(k.charge)}</a></li>`).join('')}</ol>
    </section>
    <section class="card"><div class="card-head"><h2>${esc(L('Trends'))}</h2><span class="muted sm">${esc(L('Squad average by week'))}</span></div>
      ${lineChart([{ n: L('Reason quality (out of 5)'), c: '#172140', v: weeks.map(w => avg(w, 'reason') * 20) }, { n: L('Reasons with an example (%)'), c: '#e0a800', v: weeks.map(w => avg(w, 'ex')) }, { n: L('Character'), c: '#1f9d5c', v: weeks.map(w => avg(w, 'ch')) }], t.weeks)}
    </section>
  </div>
  <section class="card"><div class="card-head"><h2>${esc(L('Attendance'))}</h2><span class="muted sm">${esc(L('Last {n} sessions, oldest first', { n: nAtt }))}</span></div>
    <div class="att-tbl">${kids.map(k => { const m = marks[k.id], known = m.filter(x => x !== 'u'), miss2 = known.length >= 2 && known.slice(-2).every(x => x === 'n'); return `<a class="att-r" href="#child/${esc(k.id)}">${av(k, 'av-sm')}<b>${esc(k.firstName)}</b>${attDots(m, t.past)}<span class="sm ${miss2 ? 'warn' : 'muted'}">${esc(miss2 ? L('Missed 2 in a row') : L('{n}/{total}', { n: known.filter(x => x !== 'n').length, total: known.length }))}</span></a>`; }).join('')}</div>
    <p class="muted sm att-key"><span><i class="y"></i>${esc(L('Came'))}</span><span><i class="l"></i>${esc(L('Came late'))}</span><span><i class="n"></i>${esc(L('Missed'))}</span></p>
  </section>`;
};

/* ================= CHILD PROFILE ================= */
const childView = ({ k, attLive }) => {
  const t = k.squad, h = k.hist, last = h.at(-1) || { reason: 0, ex: 0, ch: 0 }, first = h[0] || last, arrow = icd('arrow', 'i s');
  return `<a class="back" href="#squad/${esc(t.id)}">${icd('back', 'i s')}${esc(t.name)}</a>
  <header class="top child-top"><div class="ch-id">${av(k, 'av-lg')}<div><h1>${esc(k.firstName)}</h1><p>${esc(L('Age {age} · {squad} squad · {step} · {charge}/{max} ⚡', { age: k.age, squad: t.name, step: stepName(k.step), charge: k.charge, max: full() }))}</p></div></div></header>
  <section class="card journey"><div class="card-head"><h2>${esc(L('{n}-week Season', { n: t.weeks }))}</h2><span class="muted sm">${esc(L('Week {week} of {weeks}', { week: t.week, weeks: t.weeks }))}</span></div>
    <div class="jbar">${Array.from({ length: t.weeks }, (_, i) => `<i class="${i < t.week ? 'f' : ''} ${i === t.week - 1 ? 'cur' : ''}"></i>`).join('')}</div>
    <div class="stats3"><div><b>${num(first.reason)} ${arrow} ${num(last.reason)}</b><span>${esc(L('reason quality /5'))}</span></div><div><b>${num(first.ex)}% ${arrow} ${num(last.ex)}%</b><span>${esc(L('reasons with an example'))}</span></div><div><b>${num(first.ch)} ${arrow} ${num(last.ch)}</b><span>${esc(L('Character'))}</span></div></div>
  </section>
  <div class="grid2">
    <section class="card"><div class="card-head"><h2>${esc(L('Growth'))}</h2></div>${lineChart([{ n: L('Reason quality'), c: '#172140', v: h.map(x => x.reason * 20) }, { n: L('Examples'), c: '#e0a800', v: h.map(x => x.ex) }, { n: L('Character'), c: '#1f9d5c', v: h.map(x => x.ch) }], t.weeks)}</section>
    <div class="col">
      <section class="card shared"><div class="card-head"><h2>${esc(L('From {name}’s parent', { name: k.firstName }))}</h2>${pill(esc(L('Shared with you')), 'blue')}</div>
        ${k.parentNotes.length ? `<ul class="bul">${k.parentNotes.map(i => `<li dir="auto">${esc(i)}</li>`).join('')}</ul>` : `<p class="muted">${esc(L('Nothing shared yet.'))}</p>`}
      </section>
      <section class="card"><div class="card-head"><h2>${esc(L('Attendance'))}</h2><span class="muted sm">${esc(L('Last {n} sessions, oldest first', { n: k.past.length }))}</span></div>
        ${(() => { const m = attMarks(k, k.past, attLive), last = k.past.map((p, i) => attLive?.[p.id]?.[k.id] ? [p, attLive[p.id][k.id]] : null).filter(Boolean).at(-1); return `<div class="att-one">${attDots(m, k.past)}</div>${last ? `<p class="sm muted">${esc(last[1].attended ? (last[1].late ? L('Last live session ({date}): came late, {n} min.', { date: dateShort(last[0].start), n: num(last[1].minutes) }) : L('Last live session ({date}): came, {n} min.', { date: dateShort(last[0].start), n: num(last[1].minutes) })) : L('Last live session ({date}): missed.', { date: dateShort(last[0].start) }))}</p>` : ''}`; })()}
      </section>
      <section class="card"><div class="card-head"><h2>${esc(L('Ladder history'))}</h2></div>
        <ol class="rh">${(k.steps || []).slice().reverse().map(r => `<li><b>${esc(stepName(r.step))}</b><span>${esc(L('week {n}', { n: r.w }))}</span></li>`).join('')}</ol>
      </section>
    </div>
  </div>
  <section class="card"><div class="card-head"><h2>${esc(L('Your notes'))}</h2>${pill(`${ic('lock', 'i s')} ${esc(L('Only facilitators and the safety team'))}`, 'grey')}</div>
    <form class="note-form" data-form="note" data-id="${esc(k.id)}"><label class="sr" for="nt">${esc(L('New note'))}</label><textarea id="nt" rows="2" placeholder="${esc(L('What did you notice today?'))}"></textarea><button class="btn btn-sm btn-ink" type="submit">${ic('plus', 'i s')}${esc(L('Add note'))}</button></form>
    <ul class="notes">${k.notes.map(n => `<li><time>${esc(dateShort(n.at))}</time><p dir="auto">${esc(n.text)}</p></li>`).join('') || `<li class="muted">${esc(L('No notes yet.'))}</li>`}</ul>
  </section>
  <p class="privacy">${ic('lock', 'i s')} ${esc(L('{name}’s parents see reasons, scores and your recap notes. They never see session chat, except words quoted in a safety report about their child.', { name: k.firstName }))}</p>`;
};

/* ================= SCHEDULE ================= */
const REQ_KIND = { cover: () => L('Cover'), swap: () => L('Swap') };
const reqStatus = r => r.status === 'waiting' ? (r.kind === 'swap' ? L('Waiting for a swap') : L('Waiting for a cover')) : r.status === 'covered' ? L('Covered') : r.status === 'declined' ? L('Not possible') : r.status;
const weekdayName = (d, o = 'long') => fmt.date(Date.UTC(2024, 0, 7 + d, 12), { weekday: o, timeZone: 'UTC' });
const scheduleView = ({ sch }) => {
  const start = sch.from, days = Array.from({ length: 7 }, (_, i) => start + i * 864e5 + 12 * 36e5);
  return `${top(esc(L('Schedule')), esc(L('This week, in your time zone ({tz}).', { tz: tzShort() })), `<button class="btn" data-act="avail">${ic('schedule')}${esc(L('My availability'))}</button>`)}
  <div class="week">${days.map(d => { const ss = sch.sessions.filter(s => dayKey(s.start) === dayKey(d)); const wd = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d)) + 'T12:00:00Z').getUTCDay(); const free = sch.availability.includes(wd); const rel = relDay(d);
    return `<div class="wday ${isToday(d) ? 'is-today' : ''} ${ss.length ? '' : 'empty'}"><h3>${esc(rel === L('Today') || rel === L('Tomorrow') ? rel : dayName(d, { weekday: 'short' }))}<small>${esc(fmt.date(d, { day: 'numeric', timeZone: TZ }))}</small></h3>
    ${ss.map(s => `<div class="wsess" style="--c:${esc(s.squad.colour)}"><b>${tm(s.start)}</b><span>${esc(s.squad.name)}</span>${s.request ? `<small class="req">${esc(L('{kind}: {status}', { kind: REQ_KIND[s.request.kind](), status: reqStatus(s.request) }))}</small>` : s.status === 'upcoming' && !s.demo ? `<button type="button" class="link sm" data-act="swap" data-session="${esc(s.id)}" data-name="${esc(s.squad.name)}" data-start="${s.start}">${esc(L('Swap or cover'))}</button>` : `<small class="req">${esc(s.status === 'open' ? L('Room open') : s.status === 'done' ? L('Done') : L('demo session'))}</small>`}</div>`).join('')}
    ${ss.length ? '' : `<p class="free">${esc(free ? L('Free · available') : L('Day off'))}</p>`}</div>`; }).join('')}</div>
  <section class="card"><div class="card-head"><h2>${esc(L('Swap and cover requests'))}</h2></div>
    ${sch.requests.map(r => `<div class="sess"><time>${tm(r.start)}</time><span class="dot" style="--c:${esc(r.squad.colour)}"></span><div class="who"><b>${esc(L('{squad} · {date}', { squad: r.squad.name, date: dateShort(r.start) }))}</b><small>${esc(r.kind === 'swap' ? L('Swap request') : L('Cover request'))}</small></div>${pill(esc(reqStatus(r)), r.status === 'covered' ? 'green' : 'y')}</div>`).join('') || `<p class="muted">${esc(L('No requests.'))}</p>`}
    <p class="note">${esc(L('A certified facilitator covers your session. The children are told who is coming, and the recap still comes from whoever ran it.'))}</p>
  </section>`;
};

/* ================= TRAINING ================= */
const trainingView = ({ tr }) => {
  const mods = tr.modules, done = mods.filter(m => m.status === 'done').length, pct = Math.round(done / (mods.length || 1) * 100);
  const p = tr.practice;
  const modMeta = m => m.renewYearly ? L('{n} min · renew yearly', { n: m.minutes }) : m.withCoach ? L('{n} min, with a coach', { n: m.minutes }) : L('{n} min', { n: m.minutes });
  return `${top(esc(L('Training & certification')), esc(L('Keep learning between sessions. Short modules, one live practice.')))}
  <div class="grid2">
    <section class="card cert"><div class="ring" style="--p:${pct}"><b>${esc(num(pct / 100, { style: 'percent' }))}</b></div><div><span class="kicker">${esc(L('Working towards'))}</span><h2>${esc(L('Certified facilitator, level {n}', { n: tr.target }))}</h2><p class="muted">${esc(L('{done} of {total} steps done. Level {level} since {date}.', { done, total: mods.length, level: tr.level, date: tr.since ? dateShort(tr.since) : '—' }))}</p>${tr.safetyRenews ? `<p class="sm">${L('Safety training renews on <b>{date}</b>.', { date: esc(dateShort(tr.safetyRenews)) })}</p>` : ''}</div></section>
    <section class="card-ink practice"><span class="kicker">${esc(L('Next live practice'))}</span><h2>${esc(L('{day} · {time}', { day: relDay(p.at), time: tm(p.at) }))}</h2><p>${esc(L('{minutes} min with Coach {coach} and {n} other facilitators. You run one round; they play the children.', { minutes: p.minutes, coach: p.coach, n: p.others }))}</p><div class="row-b"><button class="btn btn-y" data-act="cal">${esc(L('Add to calendar'))}</button><button class="btn btn-ghost-light" disabled>${esc(L('Join opens {n} min before', { n: p.joinOpensMinutes }))}</button></div></section>
  </div>
  <section class="card"><div class="card-head"><h2>${esc(L('Modules'))}</h2></div>
    <ol class="mods">${mods.map((m, i) => `<li class="mod ${m.status}"><i>${m.status === 'done' ? ic('check', 'i s') : num(i + 1)}</i><div><b>${bdi(m.title)}</b><small>${esc(modMeta(m))}</small>${m.status === 'now' ? `<span class="bar"><u style="width:${m.progress}%"></u></span>` : ''}</div>${m.status === 'done' ? pill(esc(L('Done')), 'green') : m.status === 'now' ? `<button class="btn btn-sm btn-y" data-act="mod" data-id="${esc(m.id)}">${esc(L('Continue'))}</button>` : pill(esc(L('Next up')), 'grey')}</li>`).join('')}</ol>
  </section>`;
};
const notFound = () => `${top(esc(L('Not found')), esc(L('That page doesn’t exist.')))}<a class="btn" href="#today">${esc(L('Back to Today'))}</a>`;
const errorView = e => `${top(esc(L('Something went wrong')), esc(F.errorText(e)))}<button class="btn" data-act="retry">${esc(L('Try again'))}</button>`;

/* ================= ROUTER ================= */
const startOfToday = () => { const k = dayKey(Date.now()); let t = Date.now() - 864e5; while (dayKey(t) !== k) t += 36e5; return t - (t % 36e5); };
const ROUTES = {
  today: { title: () => L('Today'), load: async () => { const t = await api().facilitator.today(); S.pending = t.pendingRecaps; S.supervises = t.supervises || 0; return { t }; }, view: todayView },
  live: { title: () => L('Live session'), load: async () => { const t = await api().facilitator.today(); S.pending = t.pendingRecaps; S.supervises = t.supervises || 0; return { nxt: t.next }; }, view: liveView },
  /* A draft is kept when the room it came from has ended (review C2). A fresh one is made when there is none, the last was
     sent, or an untouched draft belongs to another session. */
  safety: { title: () => L('Safety concern'), nav: '', load: async () => { const cur = S.room ? S.room.id : null, s = S.safety, dirty = s && (s.step > 0 || s.kids.size || s.said || s.note || s.cat);
    if (!s || s.done || (cur && s.sessionId !== cur && !dirty) || (!cur && s.from === 'live' && !dirty)) S.safety = await newSafety(); return {}; }, view: safetyView },
  recap: { title: () => L('Recaps'), load: async arg => {
    const [list, squads] = await Promise.all([api().reports.recaps(), api().facilitator.squads()]);
    const id = arg || (list.find(r => !r.sent) || list[0])?.id;
    S.recap = id ? await api().reports.recap(id) : null;
    if (S.recap) S.recap.kids.forEach(x => { if (x.note == null) x.note = draftNote(x); });
    for (const fn of X.hooks.recapLoad) await fn(S.recap);
    S.pending = list.filter(r => !r.sent).length;
    return { list, squads };
  }, view: recapView },
  squads: { title: () => L('My squads'), load: async () => ({ squads: await api().facilitator.squads() }), view: squadsView },
  squad: { title: () => L('Squad'), nav: 'squads', load: async id => { const t = await api().facilitator.squad(id); return { t, attLive: await liveAttendance(t.past) }; }, view: squadView },
  child: { title: () => L('Child'), nav: 'squads', load: async id => { const k = await api().facilitator.child(id); return { k, attLive: await liveAttendance(k.past) }; }, view: childView },
  schedule: { title: () => L('Schedule'), load: async () => { const from = startOfToday(); const sch = await api().facilitator.schedule({ from, days: 7 }); return { sch: { ...sch, from } }; }, view: scheduleView },
  training: { title: () => L('Training'), load: async () => ({ tr: await api().facilitator.training() }), view: trainingView },
};
const parse = () => { const [r, arg] = location.hash.slice(1).split('/'); return [r || 'today', arg ? decodeURIComponent(arg) : '']; };
let curRoute = '', seq = 0, booted = false;
const draw = (changed = false) => {
  const [route] = parse();
  if (route === 'signin' || !F.session) {
    document.body.classList.add('signin-mode'); document.body.classList.remove('live-mode');
    view.innerHTML = signinView(); F.i18n.mount(view);
    document.title = L('{page} · Flicky Facilitator', { page: L('Sign in') });
    if (changed) { const h = view.querySelector('[autofocus]') || view.querySelector('h1'); if (h) { if (h.tagName === 'H1') h.tabIndex = -1; h.focus({ preventScroll: true }); } }
    return;
  }
  const R = ROUTES[route];
  document.body.classList.remove('signin-mode');
  document.body.classList.toggle('live-mode', route === 'live' && !!S.room);
  drawNav(R ? (R.nav ?? route) : '');
  const y = scrollY;
  view.innerHTML = R && S.data ? (S.data.error ? errorView(S.data.error) : R.view(S.data, parse()[1])) : notFound();
  F.i18n.mount(view);
  document.title = L('{page} · Flicky Facilitator', { page: R ? R.title() : L('Not found') });
  if (changed) { scrollTo(0, 0); const h = view.querySelector('h1'); if (h && route !== 'live') { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  else scrollTo(0, y);
};
const render = async ({ reload = true } = {}) => {
  if (!booted) return;
  const [route, arg] = parse(), key = route + '/' + arg, changed = key !== curRoute; curRoute = key;
  if (route !== 'safety' && S.safety?.done) S.safety = null;
  if (route === 'signin' || !F.session) { if (F.session && route === 'signin') { location.replace('#today'); return; } draw(changed); return; }
  const R = ROUTES[route];
  if (R && (changed || reload)) {
    const my = ++seq;
    if (changed) view.setAttribute('aria-busy', 'true');
    let data;
    try { data = await R.load(arg); } catch (e) {
      if (my !== seq) return;
      if (e?.code === 'signed_out') { F.session = null; location.hash = '#signin'; return; }
      data = { error: e };
    }
    if (my !== seq) return;
    view.removeAttribute('aria-busy');
    S.data = data;
  }
  draw(changed);
};
addEventListener('hashchange', () => render());

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const kid = e.target.closest('[data-kid]');
  if (kid && S.room) { S.sel = kid.dataset.kid; draw(false); $(`[data-kid="${CSS.escape(kid.dataset.kid)}"]`)?.focus(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, s = S.safety;
  if (b.disabled) return;
  /* sign in */
  if (a === 'si-demo') { try { await signedIn(await api().auth.mockAs('facilitator')); } catch (err) { fail(err); } return; }
  if (a === 'si-junior') { try { const id = await X.junior.demoId(); await signedIn(await api().auth.mockAs(id)); } catch (err) { fail(err); } return; }
  if (a === 'si-open') { await openLink(b); return; }
  if (a === 'si-back' || a === 'si-reset') { if (a === 'si-reset' && F.mock) F.mock.reset(); S.signin = { step: 'email' }; draw(true); return; }
  if (a === 'sso') { toast(L('This isn’t available yet.')); return; }
  if (a === 'signout') { leaveRoom(); try { await api().auth.signOut(); } catch (err) { /* signed out locally anyway */ } F.session = null; S.safety = null; S.recap = null; S.signin = { step: 'email' }; location.hash = '#signin'; return; }
  if (a === 'retry') { render(); return; }
  /* live */
  if (a === 'open') { busy(b); try { await openRoom(b.dataset.session); if (location.hash === '#live') render(); else location.hash = '#live'; } catch (err) { busy(b, false); fail(err); } return; }
  if (a === 'demo') { try { F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 }); toast(L('Demo session made. It starts in 1 minute. Open the room now.')); render(); } catch (err) { fail(err); } return; }
  if (['startSession', 'nextRound', 'closeVote', 'floor', 'mute', 'pause', 'spotlight', 'startCatch', 'closeCatch', 'flag-seen', 'dsp-yes', 'dsp-no'].includes(a)) { busy(b); await liveAct(a, b.dataset.id); busy(b, false); return; }
  if (a === 'faceoff') { openFaceoff(b.dataset.id); return; }
  if (a === 'char') { openCharacter(b.dataset.id); return; }
  if (a === 'char-go') { busy(b); const k = kidOf(b.dataset.id), ok = await send({ type: 'character', childId: b.dataset.id, point: b.dataset.point }, L('{name} gets a {point} point. It shows in the Saturday report.', { name: k?.firstName || '', point: charName(b.dataset.point) })); if (ok) closeModal(); else busy(b, false); return; }
  if (a === 'remove') { const k = kidOf(b.dataset.id); if (!k) return; modal(`${mHead(esc(L('Remove {name} from this session?', { name: k.firstName })), esc(L('They leave the room now and can’t rejoin today. Their parent is told. If it’s a safety worry, write a safety report too.')))}<div class="m-foot"><button class="btn" data-close>${esc(L('Not now'))}</button><button class="btn btn-safety" data-act="remove-go" data-id="${esc(k.id)}" autofocus>${esc(L('Remove {name}', { name: k.firstName }))}</button></div>`); return; }
  if (a === 'remove-go') { busy(b); await liveAct('remove', b.dataset.id); closeModal(); return; }
  if (a === 'faceoff-go') { busy(b); const ok = await send({ type: 'startFaceoff', challenger: b.dataset.a, defender: b.dataset.d }, L('Face-off started. The squad votes.')); if (ok) closeModal(); else busy(b, false); return; }
  if (a === 'skip') { S.skip.add(b.dataset.id); draw(false); return; }
  if (a === 'sug') {
    const sg = S.rs && suggestions(S.rs).find(x => x.id === b.dataset.id); if (!sg) return;
    S.sel = sg.childId || S.sel; S.skip.add(sg.id);
    if (sg.type === 'faceoff') { draw(false); openFaceoff(sg.childId, sg.against); return; }
    if (sg.type === 'character') { draw(false); openCharacter(sg.childId, sg.point); return; }
    busy(b); await liveAct('floor', sg.childId); return;
  }
  if (a === 'my-mic' || a === 'my-cam') { const m = S.media; if (!m) return; try { if (a === 'my-mic') await m.setMic(!m.mic); else await m.setCam(!m.cam); } catch (err) { fail(err); } return; }
  if (a === 'flag-kid' || a === 'flag-line' || a === 'flag-new') {
    e.preventDefault();
    try { S.safety = await newSafety(a === 'flag-kid' ? { childId: b.dataset.id } : a === 'flag-line' ? { feedId: b.dataset.id } : {}); closeModal(); if (location.hash === '#safety') render(); else location.hash = '#safety'; } catch (err) { fail(err); }
    return;
  }
  if (a === 'end') { modal(`${mHead(esc(L('End the session?')), esc(L('Children see Flick say goodbye. Then you write the recaps.')))}<div class="m-foot"><button class="btn" data-close>${esc(L('Keep going'))}</button><button class="btn btn-ink" data-act="end-yes" autofocus>${esc(L('End session'))}</button></div>`); return; }
  if (a === 'end-yes') { busy(b); if (!(await send({ type: 'end' }))) busy(b, false); return; }
  /* today */
  if (a === 'msg') {
    const name = b.dataset.name, squad = b.dataset.squad;
    modal(`${mHead(esc(L('Message {name}’s parent', { name })), esc(L('Goes to their parent app. Keep it short and kind.')))}<label class="field"><span>${esc(L('Message'))}</span><textarea rows="4" autofocus data-msg-text>${esc(L('Hi! We missed {name} at the last two {squad} sessions. Is everything okay? They’re welcome back any time, and the squad is saving their seat. {me}', { name, squad, me: S.me?.firstName || '' }))}</textarea></label><div class="m-foot"><button class="btn" data-close>${esc(L('Cancel'))}</button><button class="btn btn-y" data-act="msg-send" data-child="${esc(b.dataset.child)}" data-name="${esc(name)}">${ic('send')}${esc(L('Send'))}</button></div>`); return;
  }
  if (a === 'msg-send') {
    const text = $('.modal [data-msg-text]').value.trim(); if (!text) return;
    busy(b); try { await api().messages.send({ childId: b.dataset.child, text, subject: L('About {name}', { name: b.dataset.name }) }); closeModal(); toast(L('Message sent to {name}’s parent.', { name: b.dataset.name })); render(); } catch (err) { busy(b, false); fail(err); } return;
  }
  if (a === 'followup') {
    modal(`${mHead(esc(L('Safety follow-up · {squad}', { squad: b.dataset.squad })), esc(L('The safety team asked: how did {name} seem in the next session?', { name: b.dataset.name })))}<label class="field"><span>${esc(L('Your follow-up'))}</span><textarea rows="4" autofocus data-fu-text placeholder="${esc(L('For example: joined in, gave two reasons and laughed with the others.'))}"></textarea></label><div class="m-foot"><button class="btn" data-close>${esc(L('Cancel'))}</button><button class="btn btn-ink" data-act="fu-save" data-id="${esc(b.dataset.id)}">${esc(L('Send to safety team'))}</button></div>`); return;
  }
  if (a === 'fu-save') {
    const note = $('.modal [data-fu-text]').value.trim(); if (!note) { $('.modal [data-fu-text]').focus(); return; }
    busy(b); try { await api().safety.followUp(b.dataset.id, note); closeModal(); toast(L('Follow-up sent to the safety team.')); render(); } catch (err) { busy(b, false); fail(err); } return;
  }
  /* safety */
  if (a === 's-squad') { s.squadId = b.dataset.id; s.kids = new Set(); draw(false); return; }
  if (a === 's-kid') { s.kids.has(b.dataset.id) ? s.kids.delete(b.dataset.id) : s.kids.add(b.dataset.id); draw(false); return; }
  if (a === 's-cat') { s.cat = b.dataset.id; draw(false); return; }
  if (a === 's-back') { s.step--; draw(false); return; }
  if (a === 's-next') { if (s.step < 3) { s.step++; draw(false); return; } sendSafety(b); return; }
  if (a === 'safety-reset') { S.safety = null; return; }
  /* recaps */
  const rc = b.closest('[data-rc]');
  if (rc && S.recap) {
    const x = S.recap.kids.find(y => y.childId === rc.dataset.rc); x.open = true;
    if (a === 'rc-q') x.quality = b.dataset.q;
    if (a === 'rc-ch') { const c = x.character = { ...(x.character || {}) }; c[b.dataset.p] = Math.max(0, Math.min(9, (c[b.dataset.p] || 0) + (+b.dataset.d || 0))); }
    if (a === 'rc-ex') x.example = b.checked;
    if (a === 'rc-mind') x.changedMind = b.checked;
    if (a === 'rc-check') { x.checked = !x.checked; if (x.checked) x.open = false; }
    if (!a.startsWith('rc-')) return;
    saveRecap(); draw(false); return;
  }
  if (a === 'rc-preview' || a === 'rc-send') {
    const r = S.recap, left = r.kids.filter(x => !x.checked).length;
    modal(`${mHead(esc(a === 'rc-send' ? L('Send recaps to parents?') : L('What parents will see')), esc(L('Exactly this, in their parent app. No session chat is ever included.')))}
      <div class="pcards">${r.kids.map(parentCard).join('')}</div>
      ${left ? `<p class="note">${esc(left === 1 ? L('1 recap not marked “Looks good” yet. You can still send.') : L('{n} recaps not marked “Looks good” yet. You can still send.', { n: left }))}</p>` : ''}
      <div class="m-foot"><button class="btn" data-close>${esc(L('Back to editing'))}</button><button class="btn btn-y" data-act="rc-go" ${a === 'rc-send' ? 'autofocus' : ''}>${ic('send')}${esc(L('Send to {n} families', { n: r.kids.length }))}</button></div>`); return;
  }
  if (a === 'rc-go') {
    busy(b);
    try { await saveRecap(true); if (X.hooks.beforeSend) await X.hooks.beforeSend(); await api().reports.sendRecap(S.recap.squadId, S.recap.id); closeModal(); toast(L('Recaps sent. Parents will get a notification.')); render(); } catch (err) { busy(b, false); fail(err); }
    return;
  }
  /* schedule */
  if (a === 'swap') {
    const start = +b.dataset.start;
    modal(`${mHead(esc(L('{squad} · {date} {time}', { squad: b.dataset.name, date: dateShort(start), time: tm(start) })), esc(L('Ask for a swap or a cover. The scheduling team confirms.')))}
      <fieldset class="radios"><legend class="lbl">${esc(L('What do you need?'))}</legend><label class="chk"><input type="radio" name="kind" value="cover" checked><span>${esc(L('Someone covers this one session'))}</span></label><label class="chk"><input type="radio" name="kind" value="swap"><span>${esc(L('Swap with another facilitator’s session'))}</span></label></fieldset>
      <label class="field"><span>${esc(L('Reason (only the scheduling team sees this)'))}</span><select name="reason"><option value="unwell">${esc(L('Feeling unwell'))}</option><option value="family">${esc(L('Family'))}</option><option value="training">${esc(L('Training'))}</option><option value="other">${esc(L('Other'))}</option></select></label>
      <div class="m-foot"><button class="btn" data-close>${esc(L('Cancel'))}</button><button class="btn btn-y" data-act="swap-go" data-session="${esc(b.dataset.session)}">${esc(L('Send request'))}</button></div>`); return;
  }
  if (a === 'swap-go') {
    busy(b);
    try { await api().facilitator.requestCover({ sessionId: b.dataset.session, kind: $('.modal input[name=kind]:checked').value, reason: $('.modal select[name=reason]').value }); closeModal(); toast(L('Request sent to the scheduling team.')); render(); } catch (err) { busy(b, false); fail(err); }
    return;
  }
  if (a === 'avail') {
    const order = [1, 2, 3, 4, 5, 6, 0], cur = S.data?.sch?.availability || [];
    modal(`${mHead(esc(L('My availability')), esc(L('Days you can take new squads or covers.')))}<div class="avail">${order.map(d => `<label class="chk"><input type="checkbox" value="${d}" ${cur.includes(d) ? 'checked' : ''}><span>${esc(weekdayName(d))}</span></label>`).join('')}</div><div class="m-foot"><button class="btn" data-close>${esc(L('Cancel'))}</button><button class="btn btn-y" data-act="avail-go">${esc(L('Save'))}</button></div>`); return;
  }
  if (a === 'avail-go') { busy(b); try { await api().facilitator.setAvailability($$('.modal .avail input:checked').map(i => +i.value)); closeModal(); toast(L('Availability saved.')); render(); } catch (err) { busy(b, false); fail(err); } return; }
  /* training */
  if (a === 'cal') { toast(L('Added to your calendar (prototype).')); return; }
  if (a === 'mod') { busy(b); try { await api().facilitator.completeModule(b.dataset.id); toast(L('Module finished. One step closer.')); render(); } catch (err) { busy(b, false); fail(err); } return; }
});
document.addEventListener('change', e => {
  const el = e.target, s = S.safety;
  if (el.dataset.act === 's-line' && s) { const i = +el.dataset.i; s.lines.has(i) ? s.lines.delete(i) : s.lines.add(i); }
  if (el.dataset.act === 's-act' && s) { el.checked ? s.actions.add(el.value) : s.actions.delete(el.value); draw(false); }
});
document.addEventListener('input', e => {
  const el = e.target, k = el.dataset.in; if (!k) return;
  if ((k === 'said' || k === 'note') && S.safety) S.safety[k] = el.value;
  if (k === 'rc-note' && S.recap) { const id = el.closest('[data-rc]').dataset.rc; S.recap.kids.find(y => y.childId === id).note = el.value; saveRecap(); }
});
document.addEventListener('toggle', e => { const d = e.target; if (!d.matches || !d.matches('details[data-rc]')) return; const x = S.recap?.kids?.find(y => y.childId === d.dataset.rc); if (x) x.open = d.open; }, true);
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault();
  const btn = f.querySelector('[type=submit]');
  if (f.dataset.form === 'signin') {
    const email = f.email.value.trim(); busy(btn);
    try { const r = await api().auth.emailLink(email); S.signin = { step: 'sent', email, token: r.mockToken, error: null }; draw(true); } catch (err) { busy(btn, false); S.signin = { step: 'email', email, error: F.errorText(err) }; draw(true); }
  }
  if (f.dataset.form === 'code') {
    busy(btn);
    try { await signedIn(await api().auth.verify2fa(S.signin.challenge, f.code.value.trim())); } catch (err) { busy(btn, false);
      /* an expired or used-up challenge needs a new link */
      if (err?.reason === 'expired' || err?.code === 'locked') S.signin = { step: 'email', email: S.signin.email, error: L('This sign-in has expired. Ask for a new link.') };
      else S.signin = { ...S.signin, error: err?.code === 'invalid' ? L('That code didn’t work. Try again.') : F.errorText(err) };
      draw(true); }
  }
  if (f.dataset.form === 'note') {
    const ta = f.querySelector('textarea'), v = ta.value.trim(); if (!v) { ta.focus(); return; }
    busy(btn);
    try { await api().facilitator.saveNote(f.dataset.id, v); toast(L('Note saved.')); render(); } catch (err) { busy(btn, false); fail(err); }
  }
});

/* ---------- clocks ---------- */
setInterval(() => {
  const now = Date.now();
  $$('[data-count]').forEach(el => { const s = (+el.dataset.count - now) / 1000; el.textContent = s > 0 ? mmss(s) : L('Now'); });
  $$('[data-opens]').forEach(el => { if (el.disabled && now >= +el.dataset.opens && el.getAttribute('aria-busy') !== 'true') el.disabled = false; });
  const tEl = $('[data-timer]'); if (tEl) { const left = (+tEl.dataset.end - now) / 1000; tEl.textContent = mmss(left); tEl.closest('.timer').classList.toggle('low', left < 5 * 60); }
}, 1000);

/* ---------- Phase 6 and 7 parts (facilitator/parts/*.js) ----------
   Each part is loaded before this file and pushes a function onto Flicky.facParts; it gets these helpers. */
const X = { F, L, esc, fmt, api, $, $$, view, S, ROUTES, ic, icd, flick, top, pill, av, initial, meter, toast, fail, modal, closeModal, mHead, busy,
  draw: (...a) => draw(...a), render: (...a) => render(...a), parse: () => parse(), liveRedraw: () => liveRedraw(), send: (...a) => send(...a), liveAct: (...a) => liveAct(...a),
  kids, kidOf, heldBack, stepName, charName, CHARS, openCharacter, online, off, tm, dateShort, relDay, dayName, isToday, num, bdi, mmss, full, ROUNDS, SIDE, RUBRIC, KIND, sugText, openFaceoff, drawNav, flawLabel, liveSuggestions: st => suggestions(st), leaveRoom: () => leaveRoom(),
  hooks: { onRoom: [], onLeave: [], recapLoad: [], sugCard: null }, html: {},
  hook: (name, ...a) => { const fn = X.html[name]; if (!fn) return ''; try { return fn(...a) || ''; } catch (e) { console.error(e); return ''; } },
  junior: null };
for (const part of F.facParts || []) { try { part(X); } catch (e) { console.error('[facilitator] part failed', e); } }

/* ---------- start ---------- */
async function start() {
  const link = F.takeLinkToken?.();
  if (link) { S.signin = { step: 'sent', token: link }; history.replaceState(null, '', location.pathname + location.search + '#signin'); }
  try {
    if (parse()[0] === 'signin') {
      const { session } = await F.boot({ app: 'facilitator' });
      if (link && session?.role !== 'facilitator') { booted = true; curRoute = ''; render(); await openLink(); return; }
      if (session?.role === 'child' && X.junior) { await X.junior.start(session); return; }
      if (session?.role === 'facilitator') { F.session = session; history.replaceState(null, '', location.pathname + location.search.replace(/([?&])next=[^&]*&?/, '$1').replace(/[?&]$/, '') + '#today'); }
      else F.session = null;
    } else {
      await F.boot({ app: 'facilitator', roles: X.junior ? ['facilitator', 'child'] : ['facilitator'], signIn: '#signin' });
      if (F.session?.role === 'child') { await X.junior.start(F.session); return; }
    }
  } catch (e) {
    if (e?.code !== 'signed_out') { console.error(e); view.innerHTML = errorView(e); return; }
    /* boot sent us to #signin (it may reload the page; if only the hash changed, show the sign-in screen now). */
    F.session = null; booted = true; curRoute = ''; render(); return;
  }
  booted = true;
  if (F.session) {
    try { S.me = await api().profile.get(); if (S.me?.tz) TZ = S.me.tz; } catch (e) { fail(e); }
    drawShell();
    api().facilitator.supervision().then(x => { S.supervises = x.squads.length; drawNav(ROUTES[parse()[0]]?.nav ?? parse()[0]); }, () => {});
  }
  curRoute = ''; render();
}
start();
})();
