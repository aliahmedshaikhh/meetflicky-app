/* Flicky onboarding: parent sign-up, the child's first visit, and every sign-in screen (grown-ups by email link,
   children by family code, a link on for facilitators and staff). All data comes from Flicky.api. Until the family is
   created, the sign-up form is kept as an unsent draft in this tab only (sessionStorage 'flicky-onb-draft'). */
(async () => {
'use strict';
const F = window.Flicky, L = F.L, esc = F.esc, fmt = F.i18n.fmt;
/* N() marks text that is translated later, when it is shown with L(). */
const N = s => s;
const $ = (s, r = document) => r.querySelector(s);
const qs = new URLSearchParams(location.search);
/* The payment provider's page: a full address leaves the app (Stripe); a hash is the prototype's own page. */
const goProvider = url => { if (/^https?:/.test(url)) location.href = url; else location.hash = url; };
const ADD = qs.has('add');
/* Links from other families (Phase 5) and gifts (Phase 7): <links.join>/<code> opens ?join=<code> (a friendLink, or a parent's
   invite code), <links.invite>/<code> opens ?ref=<code>, and a gift email opens ?gift=<code>. */
const clean = v => (v || '').trim().slice(0, 40) || null;
const JOIN = clean(qs.get('join')), REF = clean(qs.get('ref')), GIFT = clean(qs.get('gift'));
/* ?next= is only ever a path on this site: no other host, no scheme, no backslash tricks (/\evil.example). */
const NEXT = (() => {
  const n = qs.get('next'); if (!n || !/^\/[^/\\]/.test(n) || /[\\\s]/.test(n)) return null;
  try { const u = new URL(n, location.origin); return u.origin === location.origin ? u.pathname + u.search + u.hash : null; } catch (e) { return null; }
})();
const DAY = 864e5, CODE_LEN = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let toastT;
const toast = msg => { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); };
const oops = e => { if (e?.code === 'cancelled') return; console.warn(e); toast(F.errorText(e)); };

let C;
try { C = (await F.boot({ app: 'onboarding' })).config; } catch (e) { $('#step').innerHTML = `<p class="err" role="alert">${esc(F.errorText(e))}</p>`; return; }

/* ---------- tab-only draft ---------- */
const ss = { get: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }, del: k => { try { sessionStorage.removeItem(k); } catch (e) { /* storage blocked */ } } };
const DKEY = ADD ? 'flicky-onb-add' : 'flicky-onb-draft';
const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const PLAN_IDS = Object.keys(C.plans);
const DEF_PLAN = PLAN_IDS.find(k => C.plans[k].ledBy === 'facilitator') || PLAN_IDS[0];
const newKid = () => ({ name: '', age: '', lang: F.i18n.lang, tg: '' });
const newKey = () => (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, '');
const blank = () => ({ parent: '', email: '', tz: deviceTz, kids: [newKid()], slots: {}, plan: DEF_PLAN, started: false, consent: false, adult: false, method: (C.consent?.methods || ['card_check'])[0], key: newKey(), signupId: null, signup: null,
  pack: null, prayer: false, friendLink: null, ref: null, gift: null });
let S = { ...blank(), ...(ss.get(DKEY) || {}) };
if (!C.plans[S.plan]) S.plan = DEF_PLAN;
const save = () => ss.set(DKEY, S);

/* ---------- config-driven helpers ---------- */
const plan = (id = S.plan) => C.plans[id];
const CUR = C.currency;
const money = n => fmt.money(n, CUR);
const priceOf = id => plan(id).price[CUR];
const often = n => n === 1 ? L('once a week') : n === 2 ? L('twice a week') : L('{n} times a week', { n });
/* DECISION 1: the free trial covers the first live session (config.trial.coversFirstSession, default true). */
const trialCovers = () => C.trial?.coversFirstSession !== false;
const daysTxt = n => n === 1 ? L('1 day') : L('{n} days', { n });
const leadTxt = p => p.ledBy === 'facilitator' ? L('A certified facilitator leads, with Flick') : L('Flick runs the squad');
const modeTxt = p => p.mode === 'video' ? L('Voice and video') : L('Text chat');
const planPoints = p => [
  L('{mode}, {min} min, {often}', { mode: modeTxt(p), min: p.minutes, often: often(p.perWeek) }),
  L('Squads of {n}, same children every week', { n: p.squadMax }),
  p.ledBy === 'facilitator' ? L('Notes from the facilitator') : L('Weekly report for you'),
];
const AGE_MIN = Math.min(...C.ageBands.map(b => b.min)), AGE_MAX = Math.max(...C.ageBands.map(b => b.max));
/* The parent picks an age band (config.ageBands), not an exact age. k.age holds the band id, or 'young' / 'old'. */
const bandOf = id => C.ageBands.find(b => b.id === id) || C.ageBands[0];
const kidLang = k => (F.i18n.LANGS[k.lang] ? k.lang : F.i18n.lang);
const kidsCount = n => n === 1 ? L('1 child') : L('{n} children', { n });
/* The squad's promises when a values pack has none of its own: short, in kid words. */
const PROMISES = [N('I say why I think it.'), N('I let my squad-mates finish.'), N('I can change my mind. That’s brave.'), N('I argue with the idea, never the person.')];

/* ---------- Gulf launch (Phase 6), all from config: regions come from the time zone (country is not collected) ---------- */
const regionOf = tz => Object.entries(C.regions || {}).find(([, r]) => (r.zones || []).includes(tz))?.[0] || null;
const sgOffered = (tz = S.tz) => (C.singleGender?.regions || []).includes(regionOf(tz));
const prayerKnown = (tz = S.tz) => !!C.prayerTimes?.zones?.[tz];
const PACKS = (() => { const v = C.valuesPacks; return Array.isArray(v) ? v : v ? Object.entries(v).map(([id, p]) => ({ id, ...p })) : []; })();
const DEF_PACK = (PACKS.find(p => p.id === C.live?.defaultValuesPack) || PACKS.find(p => p.default) || PACKS[0])?.id || null;
const packOf = id => PACKS.find(p => p.id === id) || PACKS.find(p => p.id === DEF_PACK) || null;
const packName = id => { const p = packOf(id); return p ? `${p.em ? `${p.em} ` : ''}${esc(L(p.name))}` : ''; };
const KIND = { boys: N('All boys'), girls: N('All girls') };
const kidKind = k => (k.tg && sgOffered() ? k.tg : null);
const bandTxt = id => { const b = C.ageBands.find(x => x.id === id); return b ? L('ages {min}–{max}', { min: fmt.number(b.min), max: fmt.number(b.max) }) : ''; };
/* Weekday numbers (0 = Sunday) as short names in the app's language. */
const wdName = d => fmt.date(Date.UTC(2024, 0, 7 + d, 12), { weekday: 'short', timeZone: 'UTC' });
const localWhen = l => l ? L('{days} · {time}', { days: fmt.list(l.days.map(wdName)), time: fmt.time(l.next, { hour: 'numeric', minute: '2-digit', timeZone: l.tz }) }) : '';
let INVITE_ERR = null, GIFT_ERR = null, DONE_INFO = null;
const PACK_ABOUT = { fairPlay: N('Our standard promises: reasons, turns and kindness.'), akhlaq: N('The same thinking skills, framed by akhlaq: good manners and respect in the Islamic tradition.') };
const METHOD_NAME = { card: N('Card'), apple_pay: N('Apple Pay'), mada: N('mada'), tabby: N('Tabby') };
/* Why a friend's squad doesn't fit (squads.match → friendLink.reason). */
const SQ_WHY = {
  age_band: N('Your friend’s squad is for {ages}, so {name} can’t join it. Here are the nearest matches.'),
  plan: N('Your friend’s squad is on the “{plan}” plan. Switch plan to join it, or pick another time.'),
  gender: N('Your friend’s squad doesn’t match the squad type you chose for {name}.'),
  full: N('Your friend’s squad is full right now. Pick another time, or join the waiting list and we’ll tell you when a spot opens.'),
  hours: N('Your friend’s squad meets outside the hours we offer in your time zone.'),
  prayer: N('Your friend’s squad meets during a prayer time you asked us to avoid.'),
  expired: N('This invite link has expired. Pick a time below.'),
  closed: N('This invite link has been used by as many families as it allows. Pick a time below.'),
  not_found: N('We couldn’t find that invite link. Pick a time below.'),
};
/* Links from other families and gift emails: checked once with the server, then kept with the draft. */
const loadInvites = async () => {
  if (JOIN && S.friendLink?.code !== JOIN.toUpperCase() && S.ref?.code !== JOIN.toUpperCase()) {
    S.friendLink = null;
    try { S.friendLink = await F.api.friendLinks.peek(JOIN, { tz: S.tz }); if (!S.signupId && S.friendLink.open) S.plan = S.friendLink.squad.plan; }
    catch (e) {
      if (e.code !== 'not_found') INVITE_ERR = e.reason || 'not_found';
      else if (!ADD) { try { S.ref = await F.api.referrals.peek(JOIN); } catch (e2) { INVITE_ERR = 'not_found'; } }
      else INVITE_ERR = 'not_found';
    }
  }
  if (REF && !ADD && !S.ref) { try { S.ref = await F.api.referrals.peek(REF); } catch (e) { INVITE_ERR = 'not_found'; } }
  if (GIFT && !ADD && S.gift?.code !== GIFT.toUpperCase()) await useGift(GIFT);
  save();
  stripCodes();
};
/* Once read (and kept with the draft), invite and gift codes leave the address bar, so they aren't shared, bookmarked
   or left in the browser history by accident. */
const stripCodes = () => {
  try {
    const u = new URL(location.href); let changed = false;
    for (const k of ['join', 'ref', 'gift']) if (u.searchParams.has(k)) { u.searchParams.delete(k); changed = true; }
    if (changed) history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  } catch (e) { /* fine */ }
};
const useGift = async code => {
  GIFT_ERR = null;
  try { const g = await F.api.gifts.peek(code); if (g.status !== 'ready') { GIFT_ERR = g.status; return false; } S.gift = g; if (!S.signupId) S.plan = g.plan; save(); return true; }
  catch (e) { GIFT_ERR = 'not_found'; return false; }
};
const giftErrTxt = () => ({ redeemed: L('That gift code has already been used.'), expired: L('That gift code has expired.') }[GIFT_ERR] || L('We couldn’t find that gift code. Check it and try again.'));
/* One calm note at the top of the first screens: who invited you, or the gift waiting for you. */
const inviteNote = () => {
  const out = [], sq = S.friendLink;
  if (sq) out.push(sq.open
    ? L('A friend invited you to join the {name} squad: {ages} · “{plan}” plan · {when}.', { name: esc(sq.squad.name), ages: bandTxt(sq.squad.ageBand), plan: L(plan(sq.squad.plan)?.name || sq.squad.plan), when: `<bdi>${localWhen(sq.squad.local)}</bdi>` })
    : sq.closed ? L(SQ_WHY.closed) : L('The {name} squad is full right now. We’ll show you the nearest times, or you can join the waiting list.', { name: esc(sq.squad.name) }));
  const pct = sq?.discountPct || S.ref?.discountPct;
  if ((sq || S.ref) && pct) out.push(L('Invited by a Flicky family: {pct}% off your first paid month.', { pct: fmt.number(pct) }));
  if (INVITE_ERR) out.push(INVITE_ERR === 'expired' ? L('This invite link has expired. You can still sign up as normal.') : L('We couldn’t find that invite link. You can still sign up as normal.'));
  if (S.gift) out.push(L('A gift from {name}: {months} of the “{plan}” plan.', { name: `<bdi>${esc(S.gift.fromName)}</bdi>`, months: monthsTxt(S.gift.months), plan: L(plan(S.gift.plan)?.name || S.gift.plan) }));
  else if (GIFT && GIFT_ERR) out.push(giftErrTxt());
  return out.length ? `<div class="lock-note invite-note" role="status">${S.gift ? '🎁' : '🤝'} <span>${out.join('<br>')}</span></div>` : '';
};
const monthsTxt = n => n === 1 ? L('1 month') : L('{n} months', { n: fmt.number(n) });
const PROMS = () => { const p = packOf(SQUAD?.valuesPack); return p?.promises?.length ? p.promises : PROMISES; };

/* ---------- time zones: squads meet at a local time in their own zone; parents see it in theirs ---------- */
const place = tz => tz.includes('/') ? tz.split('/').pop().replace(/_/g, ' ') : tz;
const gmt = tz => { try { return new Intl.DateTimeFormat(F.i18n.locale, { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName').value; } catch (e) { return ''; } };
const ymdIn = (ms, tz) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms); } catch (e) { return new Date(ms).toISOString().slice(0, 10); } };
/* Session times come from the server: squads.match gives each squad's next sessions in the family's zone (t.local), and
   sessions.upcoming gives a child's own next sessions. Nothing here works out a schedule. */
const UP = {};             // childId -> sessions.upcoming list
const firstSession = (childId, tz = S.tz) => { const d = (UP[childId] || []).find(x => !x.holiday && !x.skipped)?.at; return d ? L('{date} · {time}', { date: fmt.date(d, { weekday: 'long', day: 'numeric', month: 'short', timeZone: tz }), time: fmt.time(d, { hour: 'numeric', minute: '2-digit', timeZone: tz }) }) : ''; };

/* ---------- UI helpers ---------- */
const fl = (st = 'idle') => `<div class="fl ${{ idle: 't1', think: 't2', cheer: 't4' }[st]}" aria-hidden="true">${window.FLICK[st]}</div>`;
const say = (st, html) => `<div class="flick">${fl(st)}<p class="bubble">${html}</p></div>`;
const av = (n, c) => `<span class="av" style="--c:${esc(c)}" aria-hidden="true">${esc([...(n || '?')][0])}</span>`;
const confetti = () => { const box = $('.confetti'), cs = ['#ffc93c', '#ff5a4e', '#22b36b', '#3d7bff', '#ff8fb1', '#9b6dff']; box.innerHTML = Array.from({ length: 70 }, () => `<i style="left:${Math.random() * 100}%;--c:${cs[Math.floor(Math.random() * 6)]};--x:${(Math.random() - .5) * 200}px;--r:${Math.random() * 720}deg;--d:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s"></i>`).join(''); setTimeout(() => { box.innerHTML = ''; }, 3800); };
/* The sheet is modal (Flicky.kids.modal): focus stays inside, the page behind is inert, closing returns focus. */
const openSheet = html => { $('.sheet').innerHTML = html; F.i18n.mount($('.sheet')); document.body.classList.add('sheet-open'); F.kids.modal.open($('.sheet')); };
const closeSheet = () => { if (!document.body.classList.contains('sheet-open')) return; document.body.classList.remove('sheet-open'); F.kids.modal.close($('.sheet')); };
const sheetHead = (left, title) => `<div class="sheet-head">${left}<h2 id="sheet-title">${title}</h2><button type="button" class="icon-btn" data-close aria-label="${L('Close')}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
const kidsNamed = () => S.kids.filter(k => k.name.trim());
const names = () => fmt.list(kidsNamed().map(k => esc(k.name.trim())));
const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const staffLinks = () => `<p class="note staff-link" style="text-align:center">${L('Facilitator or Flicky staff?')} <a class="link" href="../facilitator/#signin">${L('Facilitator sign-in')}</a> · <a class="link" href="../portal/">${L('Staff portal')}</a></p>`;

/* Single sign-on only when it is switched on in config. */
const SSO_ICONS = {
  Google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2-1.9 3.2-4.7 3.2-8.2z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.4-2.7l-3.6-2.8c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.7H2v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.7 13.9a6.6 6.6 0 0 1 0-4.2V6.8H2a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2 6.8l3.7 2.9C6.6 7.3 9.1 5.4 12 5.4z"/></svg>',
  Apple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9s-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8 2.2-1.3 3.1-2.5c1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 4.9c.7-.9 1.2-2 1-3.2-1 .1-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z"/></svg>',
};
const SSO = ['Google', 'Apple'].filter(p => C.features?.[`sso${p}`]);
const ssoBtns = act => SSO.length ? `<div class="sso">${SSO.map(p => `<button type="button" class="btn" data-act="${act}" data-v="${p}">${SSO_ICONS[p]}${p}</button>`).join('')}</div><div class="or">${L('or with email')}</div>` : '';

/* ---------- worlds (child part): one table, shared with the student app (student/kids-shared.js) ---------- */
const WORLDS = F.kids.WORLDS;
const setWorld = F.kids.setWorld;

/* ---------- data loaded from the API ---------- */
let FAM = null;          // the signed-in parent's family (after sign-up, or in add mode)
const TR = {};           // squads offered, by age band and plan
let ME = null, SQUAD = null, MATES = [];   // the child, in the child's first visit
let KIDS = [], CODE = '';                   // children found with the family code (own family only, kept in memory)
const SIGN = { tries: 0, left: null, until: 0, email: '', token: '', resent: 0 };
let PROM = null;

/* Squads offered come from squads.match: same age band and plan, with space, at a time that suits the family's zone,
   same language first, nearest to the usual after-school time. An empty list means the waiting list. */
const SQ = {};           // why a friend's friendLink squad fits or not, per match key
const prefPack = () => ADD ? FAM?.prefs?.valuesPack || null : S.pack || DEF_PACK;
const prefPrayer = () => ADD ? !!FAM?.prefs?.avoidPrayer : !!S.prayer && prayerKnown();
const matchKey = k => `${bandOf(k.age).id}|${S.plan}|${S.tz}|${kidLang(k)}|${kidKind(k) || ''}|${prefPrayer()}|${prefPack()}|${S.friendLink?.code || ''}`;
const loadSquads = async () => {
  for (const k of S.kids) {
    if (!k.age) continue; const key = matchKey(k); if (TR[key]) continue;
    const r = await F.api.squads.match({ ageBand: bandOf(k.age).id, plan: S.plan, tz: S.tz, language: kidLang(k), squadGender: kidKind(k), avoidPrayer: prefPrayer(), valuesPack: prefPack(), friendCode: S.friendLink?.code || null });
    TR[key] = r.squads; SQ[key] = r.friendLink || null;
  }
  /* a picked squad that no longer fits (time zone, plan or a choice changed) is cleared; a friend's squad that fits is picked */
  S.kids.forEach((k, i) => { const v = S.slots[i]; if (v && v !== 'wait' && !squadsFor(k).some(t => t.id === v)) delete S.slots[i]; if (!S.slots[i] && SQ[matchKey(k)]?.fits) S.slots[i] = SQ[matchKey(k)].squadId; });
  save();
};
const squadsFor = k => TR[matchKey(k)] || [];
const squadById = id => Object.values(TR).flat().find(t => t.id === id) || null;
let PTZ = null;          // the parent's saved time zone
const loadFam = async () => {
  FAM = await F.api.family.get();
  if (!PTZ) PTZ = (await F.api.profile.get()).tz || null;
  const ids = [...new Set(FAM.children.map(c => c.squadId).filter(Boolean))];
  for (const id of ids) if (!squadById(id)) { const t = await F.api.squads.get(id); TR[`id|${id}`] = [t]; }
  if (!FAM.prefs) FAM.prefs = await F.api.family.prefs().catch(() => null);
  for (const c of FAM.children) if (c.squadId && !UP[c.id]) UP[c.id] = await F.api.sessions.upcoming(c.id, 3).catch(() => []);
};
const loadMe = async () => {
  ME = await F.api.profile.get();
  SQUAD = ME.squadId ? await F.api.squads.get(ME.squadId) : null;
  if (SQUAD && !UP[ME.id]) UP[ME.id] = await F.api.sessions.upcoming(ME.id, 3).catch(() => []);
  MATES = SQUAD ? (await F.api.squads.members(SQUAD.id)).filter(m => m.id !== ME.id) : [];
  if (!PROM) PROM = [...(ME.promised || [])];
};
const meTz = () => PTZ || S.tz || deviceTz;

/* ================= Part 1: the grown-up ================= */
const STEPS = {};
STEPS.welcome = { view: () => `
  <div class="hero-fl">${fl('idle')}</div>
  <h1>${L('Help your child think for themselves')}</h1>
  <p class="lead">${L('Live squad sessions {often}, with Flick keeping score. Setting up takes about 3 minutes.', { often: often(plan(DEF_PLAN).perWeek) })}</p>
  ${inviteNote()}
  ${ssoBtns('sso')}
  <form class="form" id="f-welcome" novalidate>
    <label class="field">${L('Your first name')}<input name="parent" autocomplete="given-name" maxlength="30" value="${esc(S.parent)}"></label>
    <label class="field">${L('Email')}<input name="email" type="email" autocomplete="email" maxlength="80" value="${esc(S.email)}" placeholder="${L('you@example.com')}" dir="ltr"><small>${L('We’ll send a sign-in link. No password to remember.')}</small></label>
    <div class="detected"><span aria-hidden="true">🌍</span><span class="grow">${esc(F.i18n.LANGS[F.i18n.lang].name)} · <bdi>${esc(place(S.tz))}</bdi> (<bdi>${esc(gmt(S.tz))}</bdi>)<small>${L('From your device. Sessions are shown in this time zone.')}</small></span><button type="button" class="btn btn-sm" data-act="where">${L('Change')}</button></div>
    <p class="err" id="err" role="alert"></p>
    <div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Continue')}</button></div>
  </form>
  <p class="note" style="text-align:center">${L('Already have an account?')} <a href="#signin-parent" class="link">${L('Sign in')}</a></p>
  ${C.gifts ? `<p class="note" style="text-align:center">${L('Giving Flicky to someone?')} <a href="#gift" class="link">${L('Buy a gift')}</a></p>` : ''}`,
  ok: () => S.parent.trim() && EMAIL.test(S.email) };

/* Flicky is for config.ageBands only. Outside that range we say so kindly, and no account is made. */
const ageOk = a => C.ageBands.some(b => b.id === a);
const ageNo = k => k.age === 'young' || k.age === 'old' ? `<div class="lock-note age-no" role="alert">🌱 <span>${k.age === 'young'
  ? L('Flicky is for children aged {min} to {max}, so we can’t make an account for {name} yet. We’d love to meet them when they turn {min}!', { min: fmt.number(AGE_MIN), max: fmt.number(AGE_MAX), name: esc(k.name.trim()) || L('your child') })
  : L('Flicky is built for children aged {min} to {max}, so we can’t make an account for {name}. Thank you for thinking of us!', { min: fmt.number(AGE_MIN), max: fmt.number(AGE_MAX), name: esc(k.name.trim()) || L('your child') })}</span></div>` : '';
const maxKids = () => C.limits.childrenPerFamily - (ADD && FAM ? FAM.children.length : 0);
STEPS.child = { view: () => `
  <h1>${ADD ? L('Add a child') : L('Who’s joining?')}</h1>
  <p class="lead">${L('We use this to find a squad of children the same age.')}${ADD && FAM ? ` ${L('Already in your family: {names}.', { names: fmt.list(FAM.children.map(c => esc(c.firstName))) })}` : ''}</p>
  <form class="form" id="f-child" novalidate>
  ${S.kids.map((k, i) => `<section class="card kid-card" aria-label="${S.kids.length > 1 ? L('Child {n}', { n: i + 1 }) : L('Your child')}">
    <div class="row"><h2 class="grow" style="font-size:20px">${S.kids.length > 1 ? L('Child {n}', { n: i + 1 }) : L('Your child')}</h2>${S.kids.length > 1 ? `<button type="button" class="btn btn-sm" data-act="rmkid" data-i="${i}">${L('Remove')}</button>` : ''}</div>
    <div class="two" style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:12px">
      <label class="field">${L('First name')}<input data-k="${i}" name="name" maxlength="${C.limits.childNameMax}" autocomplete="off" value="${esc(k.name)}"></label>
      <label class="field">${L('Age group')}<select data-k="${i}" name="age"><option value="">–</option><option value="young" ${k.age === 'young' ? 'selected' : ''}>${L('Under {n}', { n: fmt.number(AGE_MIN) })}</option>${C.ageBands.map(b => `<option value="${esc(b.id)}" ${k.age === b.id ? 'selected' : ''}>${L('{min}–{max}', { min: fmt.number(b.min), max: fmt.number(b.max) })}</option>`).join('')}<option value="old" ${k.age === 'old' ? 'selected' : ''}>${L('Over {n}', { n: fmt.number(AGE_MAX) })}</option></select></label>
    </div>
    ${ageNo(k)}
    <label class="field">${L('Language for sessions')}<select data-k="${i}" name="lang">${Object.entries(F.i18n.LANGS).map(([id, x]) => `<option value="${esc(id)}" ${kidLang(k) === id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    ${sgOffered() ? `<label class="field">${L('Squad type (optional)')}<select data-k="${i}" name="tg"><option value="">${L('Mixed: boys and girls')}</option>${Object.keys(KIND).filter(x => (C.singleGender?.options || []).includes(x)).map(x => `<option value="${x}" ${k.tg === x ? 'selected' : ''}>${L(KIND[x])}</option>`).join('')}</select><small>${L('Only used to choose a squad. Never shown to other families.')}</small></label>` : ''}
  </section>`).join('')}
  ${S.kids.length < maxKids() ? `<button type="button" class="btn" data-act="addkid">+ ${L('Add another child')}</button>` : ''}
  <div class="lock-note">🔒 <span>${L('Other children see your child’s first name and avatar only. Never a surname, a photo or private messages.')}</span></div>
  ${!ADD && PACKS.length > 1 ? `<section class="card"><h2 style="font-size:20px;margin-bottom:4px">${L('Values pack')}</h2><p class="note" style="margin-bottom:12px">${L('The promises your child’s squad keeps. We look for a squad with the same values first.')}</p>
    <div class="slots" role="radiogroup" aria-label="${L('Values pack')}">${PACKS.map(p => `<button type="button" class="slot" role="radio" aria-checked="${(S.pack || DEF_PACK) === p.id}" data-act="pack" data-v="${esc(p.id)}"><span class="radio"></span><span class="grow"><span class="when" style="font-size:17px">${packName(p.id)}${p.id === DEF_PACK ? ` <small class="pill pill-g">${L('Standard')}</small>` : ''}</span><small>${PACK_ABOUT[p.id] ? L(PACK_ABOUT[p.id]) : esc(p.about || '')}</small></span></button>`).join('')}</div></section>` : ''}
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Continue')}</button></div></form>`,
  ok: () => S.kids.every(k => k.name.trim() && ageOk(k.age)) };

/* Step 5: start the free trial. No card; it covers the first session, and nothing renews unless the parent picks a plan.
   Starting it saves the sign-up on the server (family.signUp); the email code and the consent check come next. */
STEPS.trial = { view: () => {
  const n = S.kids.length, pl = plan();
  return `<h1>${L('Start your free trial')}</h1>
  <p class="lead">${trialCovers() ? L('Free, with no card. It covers {names}’s first session, and nothing renews unless you pick a plan.', { names: names() }) : L('Try it free for {days}, with no card. Nothing renews unless you pick a plan.', { days: daysTxt(C.trial.days) })}</p>
  ${inviteNote()}
  <section class="card sum"><div class="row"><span>${L('{plan} × {children}', { plan: L(pl.name), children: kidsCount(n) })}</span><b>${L('{amount}/month', { amount: money(priceOf(S.plan) * n) })}</b></div><div class="row"><span>${L('Free trial')}</span><b style="color:var(--green)">${trialCovers() ? L('Until the day after your first session') : daysTxt(C.trial.days)}</b></div>${welcomePct() ? `<div class="row"><span>${L('Friend’s invite: off your first paid month')}</span><b style="color:var(--green)">${L('{pct}% off', { pct: fmt.number(welcomePct()) })}</b></div>` : ''}${S.gift ? `<div class="row"><span>${L('Gift from {name}', { name: `<bdi>${esc(S.gift.fromName)}</bdi>` })}</span><b style="color:var(--green)">${L('{months} free', { months: monthsTxt(S.gift.months) })}</b></div>` : ''}<div class="row total"><span>${L('Due today')}</span><span>${money(0)}</span></div><p class="note">${trialCovers() ? L('Your free trial lasts until the day after your first session. We’ll ask then if you want to carry on at {amount} a month. If you don’t, it simply ends. Prices in {currency}; tax may be added for your country.', { amount: money(priceOf(S.plan) * n), currency: currencyName() }) : L('Your free trial ends {date}. We’ll ask then if you want to carry on at {amount} a month. If you don’t, it simply ends. Prices in {currency}; tax may be added for your country.', { date: fmt.date(Date.now() + C.trial.days * DAY, { weekday: 'long', day: 'numeric', month: 'long' }), amount: money(priceOf(S.plan) * n), currency: currencyName() })}</p></section>
  ${S.gift ? `<p class="note">${S.gift.plan !== S.plan ? L('The gift is for the “{plan}” plan, so your plan becomes “{plan}” when you finish signing up.', { plan: L(plan(S.gift.plan)?.name || S.gift.plan) }) : L('Your plan starts with the gift when you finish signing up. There’s nothing to pay until the gift months are used, and nothing renews by itself.')} <button type="button" class="link" data-act="nogift">${L('Don’t use the gift')}</button></p>`
    : C.gifts ? `<form class="form gift-in" id="f-gift" novalidate><label class="field">${L('Have a gift code? (optional)')}<span class="row"><input name="code" dir="ltr" autocomplete="off" maxlength="20" placeholder="GIFT-XXXX-XXXX" class="grow"><button class="btn btn-sm" type="submit">${L('Use code')}</button></span></label><p class="err" id="err" role="alert">${GIFT_ERR && !GIFT ? giftErrTxt() : ''}</p></form>` : ''}
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-y btn-big" type="button" data-act="create">${S.signupId ? L('Trial started ✓ Continue') : L('Start free trial')}</button></div>`; },
  ok: () => !!S.signupId };
const PLANS_PICK = () => { const n = S.kids.length; return `<div class="plans" role="radiogroup" aria-label="${L('Plan')}">${PLAN_IDS.map(k => { const p = plan(k); return `<button type="button" class="plan" role="radio" aria-checked="${S.plan === k}" data-act="plan" data-v="${k}">${k === DEF_PLAN ? `<span class="tag">${L('Most picked')}</span>` : ''}<b style="font-size:18px">${L(p.name)}</b><span class="price">${F.price(k)}<small> ${n > 1 ? L('/ month each') : L('/ month')}</small></span><span class="note">${leadTxt(p)}</span><ul>${planPoints(p).map(x => `<li>${x}</li>`).join('')}</ul></button>`; }).join('')}</div>`; };
const welcomePct = () => (S.friendLink || S.ref) ? (S.friendLink?.discountPct || S.ref?.discountPct || 0) : 0;
const currencyName = () => { try { return new Intl.DisplayNames([F.i18n.locale], { type: 'currency' }).of(CUR); } catch (e) { return CUR; } };

STEPS.time = { load: loadSquads, view: () => `
  <h1>${L('Pick a time')}</h1>
  ${ADD ? '' : `${inviteNote()}<p class="note" style="margin-bottom:10px">${L('Both plans start with the same free trial. You only pay if you carry on.')}</p>${PLANS_PICK()}`}
  <p class="lead">${L('Sessions {often}, {min} minutes each, with the same squad. Times are in {place} time.', { often: often(plan().perWeek), min: plan().minutes, place: `<bdi>${esc(place(S.tz))}</bdi>` })}</p>
  ${!ADD && prayerKnown() ? `<label class="agree"><input type="checkbox" id="prayer" ${S.prayer ? 'checked' : ''}><span>${L('Avoid prayer times')}<small class="note" style="display:block">${L('We only offer times that don’t meet a prayer time in {place}.', { place: `<bdi>${esc(place(S.tz))}</bdi>` })}</small></span></label>` : ''}
  ${S.kids.map((k, i) => { const b = bandOf(k.age), list = squadsFor(k), sq = SQ[matchKey(k)]; return `<section class="card" aria-label="${L('Times for {name}', { name: esc(k.name) })}"><h2 style="font-size:20px;margin-bottom:4px">${esc(k.name)}</h2><p class="note" style="margin-bottom:12px">${kidKind(k) ? `${L(KIND[kidKind(k)])} · ` : ''}${L('Squads for ages {min}–{max}', { min: fmt.number(b.min), max: fmt.number(b.max) })}</p>
    ${sq && !sq.fits && sq.reason !== 'already' ? `<div class="lock-note" role="status" style="margin-bottom:12px">🤝 <span>${L(SQ_WHY[sq.reason] || SQ_WHY.not_found, { name: esc(k.name), ages: S.friendLink ? bandTxt(S.friendLink.squad.ageBand) : '', plan: S.friendLink ? L(plan(S.friendLink.squad.plan)?.name || '') : '' })}${sq.reason === 'plan' && S.friendLink && plan(S.friendLink.squad.plan) ? ` <button type="button" class="link" data-act="sqplan">${L('Switch to {plan}', { plan: L(plan(S.friendLink.squad.plan).name) })}</button>` : ''}</span></div>` : ''}
    ${list.length ? '' : `<div class="lock-note" style="margin-bottom:12px">🗓️ <span>${L('No squad has space at a time that suits your time zone right now. Join the waiting list and we’ll email you as soon as one opens.')}</span></div>`}
    <div class="slots" role="radiogroup" aria-label="${L('Session times for {name}', { name: esc(k.name) })}">${list.map((t, j) => `<button type="button" class="slot" role="radio" aria-checked="${S.slots[i] === t.id}" data-act="slot" data-i="${i}" data-t="${esc(t.id)}"><span class="radio"></span><span class="grow"><span class="when"><bdi>${localWhen(t.local)}</bdi></span>${t.local.sameZone ? '' : `<small class="tz-note">${L('{time} in {place}, the squad’s time zone', { time: `<bdi>${fmt.time(t.local.next, { hour: 'numeric', minute: '2-digit', timeZone: t.tz })}</bdi>`, place: `<bdi>${esc(place(t.tz))}</bdi>` })}</small>`}<small>${L('{name} squad', { name: esc(t.name) })} · ${t.facilitator ? L('with {name}', { name: esc(t.facilitator.firstName) }) : L('with Flick')}${t.sameLanguage ? '' : ` · ${L('In {language}', { language: esc(F.i18n.LANGS[t.language]?.name || t.language) })}`}</small><span class="seats" style="--c:${esc(t.colour)}" role="img" aria-label="${L('{taken} of {max} spots taken', { taken: t.taken, max: t.max })}">${Array.from({ length: t.max }, (_, s) => `<i class="${s < t.taken ? 'on' : ''}"></i>`).join('')}</span></span>${t.friendLink ? `<span class="pill pill-g">${L('Your friend’s squad')}</span>` : j === 0 ? `<span class="pill pill-g">${L('Best match')}</span>` : `<span class="note">${t.left === 1 ? L('1 left') : L('{n} left', { n: t.left })}</span>`}</button>`).join('')}
    <button type="button" class="slot" role="radio" aria-checked="${S.slots[i] === 'wait'}" data-act="slot" data-i="${i}" data-t="wait"><span class="radio"></span><span class="grow"><span class="when" style="font-size:17px">${list.length ? L('None of these work') : L('Join the waiting list')}</span><small>${L('We’ll email you when a time that suits you opens')}</small></span></button></div></section>`; }).join('')}
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-y btn-big" type="button" data-act="next">${L('Continue')}</button></div>`,
  ok: () => S.kids.every((_, i) => S.slots[i]) };

const SAFE = () => [
  [L('First names only'), L('Other children see your child’s first name and avatar only. Never a surname, a photo or private messages.')],
  [L('Flick watches every session'), L('Phone numbers, addresses and links are hidden straight away.')],
  [L('Checked adults'), L('Every facilitator has a background check and safeguarding training.')],
  [L('A 🚩 button in every session'), L('It goes straight to an adult at Flicky, who acts the same day.')],
  [L('What you see'), L('Your child’s reasons, scores and a weekly report. Not the session chat, unless there’s a safety report.')],
  [L('Chat is deleted after {n} days', { n: C.retention.chatDays }), L('Scores and reports stay. You can download or delete everything any time.')],
];
/* What the parent agrees to (config.consent.items) and how they prove they are an adult who can agree for the child
   (config.consent.methods). Labels are translated when shown. */
const ITEM = { policy: N('The safety and privacy policy'), child_data: N('What we keep about each child, and why'), sessions: N('Live sessions with Flick and other children, chat filtered for safety'), reports: N('Weekly reports to you') };
const METHODS = () => ({
  card_check: [N('Quick card check'), L('This only proves you’re a parent. The {amount} is refunded at once. We charge it to a card through our payment provider; your bank tells you about it, which shows us an adult card holder agreed. This is not a payment: no card is saved and nothing renews.', { amount: money(C.consent?.cardCheck?.[CUR] ?? 0) })],
  signed_form: [N('Signed form'), L('No card? Sign our consent form and send us a photo or scan. A person at Flicky checks it within {n} hours, then your child’s account is made.', { n: fmt.number(C.consent?.reviewHours || 24) })],
});
const consentItems = () => C.consent?.items || Object.keys(ITEM);
STEPS.consent = { view: () => `
  <h1>${L('How we keep your child safe')}</h1>
  <p class="lead">${L('Please read this. It’s short.')}</p>
  <section class="card"><ul class="skills-list">${SAFE().map(([t, d]) => `<li><i class="ok">✓</i><div><b>${t}</b><small>${d}</small></div></li>`).join('')}</ul></section>
  <section class="card"><h2 style="font-size:20px;margin-bottom:10px">${L('Checking you’re their parent')}</h2>
    <p class="note" style="margin-bottom:12px">${L('The law asks us to check that a parent or guardian agrees before we make a child’s account. Pick how:')}</p>
    <div class="slots" role="radiogroup" aria-label="${L('How we check')}">${(C.consent?.methods || ['card_check']).map(m => { const [t, d] = METHODS()[m] || [m, '']; return `<button type="button" class="slot" role="radio" aria-checked="${S.method === m}" data-act="method" data-v="${esc(m)}"><span class="radio"></span><span class="grow"><span class="when" style="font-size:17px">${L(t)}</span><small>${d}</small></span></button>`; }).join('')}</div></section>
  <label class="agree"><input type="checkbox" id="adult" ${S.adult ? 'checked' : ''}><span>${L('I’m 18 or older.')}<small class="note" style="display:block">${L('The check above proves it too. Children can’t make an account.')}</small></span></label>
  <label class="agree"><input type="checkbox" id="consent" ${S.consent ? 'checked' : ''}><span>${L('I’m the parent or guardian of the child I’m signing up, and I agree to all of this (policy version {v}):', { v: esc(C.policy.version) })}</span></label>
  <ul class="skills-list" style="padding-inline-start:36px">${consentItems().map(k => `<li><i class="ok" aria-hidden="true">✓</i><div>${L(ITEM[k] || k)}</div></li>`).join('')}</ul>
  <p><a href="../about/privacy.html" class="link" target="_blank" rel="noopener">${L('Read the full safety and privacy policy')} <span class="flip-rtl" aria-hidden="true">↗</span></a></p>
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-y btn-big" type="button" data-act="next">${L('Agree and continue')}</button></div>`,
  ok: () => S.consent && S.adult };

/* Step 6: prove the email, then the consent check. No child account exists until this is done. */
const SU = () => S.signup || {};
STEPS.verify = { load: async () => { if (S.signupId && !FAM) { try { S.signup = await F.api.family.signUpStatus(S.signupId); save(); } catch (e) { if (e.code === 'not_found') { S.signupId = null; S.signup = null; save(); } else throw e; } } }, view: () => {
  const su = SU(), st = su.status;
  if (st === 'email_sent') return `<h1>${L('Check your email')}</h1>
  <p class="lead">${L('We sent a 6-digit code to {email}. It proves the address is yours.', { email: `<bdi dir="ltr">${esc(su.email || '')}</bdi>` })}</p>
  <form class="form" id="f-ecode" novalidate><label class="field">${L('6-digit code from the email')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" autofocus></label>
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Confirm')}</button></div></form>
  <p class="note" style="text-align:center"><button type="button" class="link" data-act="ecode-resend">${L('Send a new code')}</button></p>
  ${F.mock && S.mockCode ? `<div class="proto-bar">${L('Prototype: the emailed code is {code}', { code: `<b dir="ltr">${esc(S.mockCode)}</b>` })}</div>` : ''}`;
  if (st === 'exists') return `<h1>${L('You already have an account')}</h1><p class="lead">${L('That email already has a Flicky account. Sign in, then add a child from your account.')}</p><div class="actions"><a class="btn btn-y btn-big" href="#signin-parent">${L('Sign in')}</a></div>`;
  if (st === 'review') return `<div class="hero-fl">${fl('think')}</div><h1>${L('Thank you. We’re checking your form.')}</h1>
  <p class="lead">${L('A person at Flicky checks it by {time}. We’ll email you, and then {names}’s account is made.', { time: fmt.date(su.reviewBy, { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: S.tz }), names: names() })}</p>
  <div class="actions"><button class="btn btn-big" type="button" data-act="recheck">${L('Check again')}</button></div>
  ${F.mock ? `<div class="proto-bar">${L('Prototype:')} <button type="button" data-act="approve">${L('Approve the form as Flicky staff')}</button></div>` : ''}`;
  if (st === 'refused') return `<h1>${L('We couldn’t accept the form')}</h1><p class="lead">${L('Please write to {email} and we’ll help.', { email: `<a class="link" href="mailto:${esc(C.contact?.help || '')}">${esc(C.contact?.help || '')}</a>` })}</p>`;
  if (st === 'verified') return `<div class="hero-fl">${fl('cheer')}</div><h1>${L('Thank you. You’re verified.')}</h1><p class="err" id="err" role="alert"></p><div class="actions"><button class="btn btn-y btn-big" type="button" data-act="finish-signup">${L('Make {names}’s account', { names: names() })}</button></div>`;
  /* email_ok: the consent check itself */
  const card = S.method !== 'signed_form';
  return `<h1>${L('Last step: check you’re the parent')}</h1>
  <p class="lead">${L('Email confirmed ✓')}</p>
  ${card ? `<section class="card"><h2 style="font-size:20px;margin-bottom:8px">${L(METHODS().card_check[0])}</h2><p>${METHODS().card_check[1]}</p>
    <div class="lock-note" style="margin-top:12px">🔒 <span>${L('You type your card on our payment provider’s page, not on Flicky. Flicky never sees card numbers.')}</span></div>
    <p class="err" id="err" role="alert"></p>
    <div class="actions"><button class="btn btn-y btn-big" type="button" data-act="cardcheck">${L('Go to the card check')}</button></div></section>`
  : `<form class="card form" id="f-form" novalidate><h2 style="font-size:20px">${L(METHODS().signed_form[0])}</h2><p>${METHODS().signed_form[1]}</p>
    <ol class="steps-how"><li><button type="button" class="link" data-act="formdl">${L('Download the consent form')}</button></li><li>${L('Print it, sign it, and take a photo or scan')}</li><li>${L('Attach it here')}</li></ol>
    <label class="field">${L('Your full name, as your signature')}<input name="sig" autocomplete="name" maxlength="80"></label>
    <label class="field">${L('Signed form (photo or PDF)')}<input name="file" type="file" accept="image/*,application/pdf"></label>
    <p class="err" id="err" role="alert"></p>
    <div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Send the form')}</button></div></form>`}
  <p class="note" style="text-align:center"><button type="button" class="link" data-act="swapmethod">${card ? L('No card? Use a signed form instead') : L('Use a quick card check instead')}</button></p>`; },
  ok: () => !!FAM };

/* Add mode, last step: consent for the new child, then the email code (shared devices), then add. */
STEPS.addok = { view: () => `
  <h1>${L('Add {names}', { names: names() })}</h1>
  <section class="card"><ul class="skills-list">${SAFE().slice(0, 4).map(([t, d]) => `<li><i class="ok">✓</i><div><b>${t}</b><small>${d}</small></div></li>`).join('')}</ul></section>
  <div class="lock-note">💡 <span>${L('Adds {price} a month per child to your {plan} plan, from your next payment. Nothing is charged today.', { price: F.price(S.plan), plan: L(plan().name) })}</span></div>
  <label class="agree"><input type="checkbox" id="consent" ${S.consent ? 'checked' : ''}><span>${L('I’m {names}’s parent or guardian, and I agree to all of this (policy version {v}):', { names: names(), v: esc(C.policy.version) })}</span></label>
  <ul class="skills-list" style="padding-inline-start:36px">${consentItems().map(k => `<li><i class="ok" aria-hidden="true">✓</i><div>${L(ITEM[k] || k)}</div></li>`).join('')}</ul>
  <p><a href="../about/privacy.html" class="link" target="_blank" rel="noopener">${L('Read the full safety and privacy policy')} <span class="flip-rtl" aria-hidden="true">↗</span></a></p>
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-y btn-big" type="button" data-act="addDone">${L('Add {names}', { names: names() })}</button></div>` };

STEPS.done = { load: loadFam, view: () => {
  const ks = FAM.children, code = String(FAM.code || DONE_INFO?.code || '');
  return `<div class="hero-fl">${fl('cheer')}</div>
  <h1>${L('You’re all set, {name}!', { name: esc(F.session?.name || '') })}</h1>
  ${DONE_INFO?.gift?.started ? `<div class="lock-note" role="status">🎁 <span>${L('The gift started your plan: {months}, nothing to pay. It won’t renew by itself.', { months: monthsTxt(DONE_INFO.gift.months) })}</span></div>` : DONE_INFO?.gift ? `<div class="lock-note" role="status">🎁 <span>${L('The gift is saved: {months} free, used before any payment.', { months: monthsTxt(DONE_INFO.gift.months) })}</span></div>` : ''}
  ${FAM.status === 'trial' && trialCovers() ? `<div class="lock-note" role="status">🎁 <span>${FAM.trialEnds ? L('Free until the day after your first session ({date}).', { date: `<bdi>${esc(fmt.when(FAM.trialEnds, meTz()))}</bdi>` }) : L('Free until the day after your first session. We’ll tell you the date once a squad time is booked.')} ${L('No payment today.')}</span></div>` : ''}
  ${DONE_INFO?.friendJoined ? `<div class="lock-note" role="status">🤝 <span>${L('You’re in your friend’s squad.')}</span></div>` : ''}
  <section class="card"><h2 style="font-size:20px;margin-bottom:10px">${L('First sessions')}</h2>${ks.map(k => { const t = squadById(k.squadId); return `<div class="plan-row first-row">${av(k.firstName, k.colour)}<span class="grow"><b>${esc(k.firstName)}</b><br><span class="note">${t ? `<bdi>${firstSession(k.id, meTz())}</bdi> · ${L('{name} squad', { name: esc(t.name) })}` : L('We’ll email you when a time opens')}</span></span>${t ? `<button type="button" class="btn btn-sm" data-act="ics" data-id="${esc(k.id)}">${L('Add to calendar')}</button>` : ''}</div>`; }).join('')}</section>
  <section class="card"><span class="kicker">${L('Your family code')}</span>${code ? `<div class="code-big" dir="ltr" style="margin:12px 0" aria-label="${L('Family code {code}', { code: code.split('').join(' ') })}"><span>${code.slice(0, 3)}</span><span>${code.slice(3)}</span></div>` : `<p style="margin:12px 0"><button type="button" class="btn" data-act="showcode">${L('Show the family code')}</button></p>`}
    <ol class="steps-how"><li>${L('On {names}’s tablet or computer, open {link}', { names: fmt.list(ks.map(k => esc(k.firstName))), link: `<bdi dir="ltr">${esc(C.links?.kids || '')}</bdi>` })}</li><li>${L('Type the family code')}</li><li>${L('Tap their name. That’s it.')}</li></ol>
    <div class="row" style="margin-top:14px;flex-wrap:wrap"><button type="button" class="btn btn-sm" data-act="copy">${L('Copy code')}</button><button type="button" class="btn btn-sm" data-act="newcode">${L('Make a new code')}</button></div>
    <p class="note" style="margin-top:10px">${L('Keep it in the family. You can change it any time in your account.')}</p></section>
  <section class="card dinner"><span class="kicker">${L('Tip for tonight')}</span><p style="font-weight:800;margin-top:6px">${L('Tell {names} there are no wrong answers in a squad, only reasons. Then let them set up on their own.', { names: fmt.list(ks.map(k => esc(k.firstName))) })}</p></section>
  <div class="actions"><a class="btn btn-y btn-big" href="#k1">${ks.length > 1 ? L('Start your child’s welcome') : L('Start {name}’s welcome', { name: esc(ks[0]?.firstName || '') })} <span class="flip-rtl" aria-hidden="true">→</span></a><a class="btn" href="../parent/">${L('Go to my parent portal')}</a></div>`; } };

/* ================= Part 2: the child's first visit (signed in as the child) ================= */
const codeBoxes = () => `<div class="code-in" dir="ltr" role="group" aria-label="${L('Family code, 6 digits')}">${Array.from({ length: CODE_LEN }, (_, i) => `<input inputmode="numeric" autocomplete="off" maxlength="1" pattern="[0-9]" aria-label="${L('Digit {n}', { n: i + 1 })}" data-d="${i}" value="${esc(codeTyped[i] || '')}">`).join('')}</div>`;
const kidSay = html => `<p class="bubble kid-say">${html}</p>`;
const wrongMsg = () => SIGN.tries ? kidSay(`${SIGN.tries > 1 ? L('Still not it. That’s OK! Check each number with your grown-up, then try again.') : L('Hmm, that’s not quite it. Have another go!')}${SIGN.left != null ? `<br><small>${SIGN.left === 1 ? L('1 try left') : L('{n} tries left', { n: SIGN.left })}</small>` : ''}`) : '';
const whoList = act => `<div class="who who-big">${KIDS.map(k => `<button type="button" data-act="${act}" data-id="${esc(k.id)}">${av(k.firstName, k.colour)}${esc(k.firstName)}</button>`).join('')}</div>`;
let codeTyped = '';

const KS = {};
KS.code = { view: () => `
  <div class="hero-fl">${fl(SIGN.tries ? 'think' : 'idle')}</div>
  <h1 style="text-align:center">${L('Type your family code')}</h1>
  <p class="lead" style="text-align:center">${L('Your grown-up has it.')}</p>
  <form id="f-code" novalidate>${codeBoxes()}
  <div id="err" class="kid-msg" role="alert">${wrongMsg()}</div>
  ${KIDS.length > 1 && CODE ? `<h2 style="text-align:center;margin:8px 0 12px">${L('Who are you?')}</h2>${whoList('iam')}` : `<div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Let’s go')}</button></div>`}</form>
  <p style="text-align:center"><a class="link" href="#signin-lost">${L('Lost your code?')}</a></p>
  ${protoCode()}` };
KS.hi = { view: () => `
  <div class="hero-fl">${fl('cheer')}</div>
  ${say('idle', L('Hi {name}! I’m <b>Flick</b>. I never give answers. I help you find <b>good reasons</b>.', { name: esc(ME.firstName) }))}
  ${say('idle', SQUAD ? L('You’re joining the <b>{squad} squad</b>. Let’s get you ready. It takes 2 minutes.', { squad: esc(SQUAD.name) }) : L('We’re finding the right squad for you. Let’s get you ready. It takes 2 minutes.'))}
  <div class="actions"><button class="btn btn-g btn-big" type="button" data-act="next">${L('I’m ready!')}</button></div>` };
KS.make = { view: () => { const w = WORLDS[ME.world] || WORLDS.creatures; return `
  <h1>${L('Pick your avatar')}</h1>
  <section class="card"><div class="row" style="gap:16px">${av(ME.firstName, ME.colour).replace('class="av"', 'class="av av-lg"')}<div><b style="font-size:22px">${esc(ME.firstName)}</b><p class="note">${L('Pick your colour')}</p></div></div>
    <div class="colors" style="margin-top:12px">${C.colours.map((c, i) => `<button type="button" style="--c:${esc(c)}" data-act="color" data-c="${esc(c)}" aria-pressed="${ME.colour === c}" aria-label="${L('Colour {n}', { n: i + 1 })}"></button>`).join('')}</div></section>
  <section class="card"><h2 style="font-size:20px;margin-bottom:12px">${L('Pick your world')}</h2><div class="worlds-pick">${Object.entries(WORLDS).map(([k, x]) => `<button type="button" class="wpick" style="--wb:${x.bg};--wf:${x.fg}" data-act="world" data-w="${k}" aria-pressed="${ME.world === k}"><span class="em">${x.em}</span>${L(x.n)}</button>`).join('')}</div>
    <div class="qcard" style="margin-top:16px"><div class="qh">${L(w.first)}</div><div class="qq" style="font-size:22px">${L('This is how your questions will look.')}</div></div></section>
  <div class="actions"><button class="btn btn-y btn-big" type="button" data-act="next">${L('Looks great')}</button></div>`; } };
KS.promise = { view: () => `
  <h1>${L('Our squad promises')}</h1>
  <p class="lead">${L('Your whole squad agrees to these. Tap each one you promise.')}</p>
  <div class="promises">${PROMS().map((p, i) => `<button type="button" data-act="promise" data-i="${i}" aria-pressed="${PROM.includes(i)}"><span class="tick">✓</span>${L(p)}</button>`).join('')}</div>
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn btn-g btn-big" type="button" data-act="promised" ${PROM.length === PROMS().length ? '' : 'disabled'}>${L('I promise')}</button></div>`,
  ok: () => (ME?.promised || []).length >= PROMS().length };
KS.squad = { view: () => { const t = SQUAD; const d = t && (UP[ME.id] || []).find(x => !x.holiday && !x.skipped)?.at; return `
  <h1>${L('Meet your squad')}</h1>
  ${t ? `<section class="card" style="text-align:center"><span class="kicker">${L('Squad')}</span><h2 style="font-size:30px;margin-bottom:14px">${esc(t.name)}</h2>
    <div class="squad-faces"><div>${av(ME.firstName, ME.colour)}<span>${L('You')}</span></div>${MATES.map(m => `<div>${av(F.mateName(m), m.colour)}<span>${esc(F.mateName(m))}</span></div>`).join('')}</div>
    <p class="note" style="margin-top:14px">${t.facilitator ? L('{name} and Flick will be there too.', { name: esc(t.facilitator.firstName) }) : L('Flick will be there too.')}</p></section>
  ${d ? `<section class="card" style="text-align:center"><span class="kicker">${L('Your first session')}</span><p class="count-big" style="margin:6px 0">${L('{day} {time}', { day: fmt.date(d, { weekday: 'long' }), time: fmt.time(d, { hour: 'numeric', minute: '2-digit' }) })}</p><p class="note">${fmt.date(d, { day: 'numeric', month: 'long' })}</p></section>` : ''}`
    : `<section class="card">${say('think', L('We’re finding the right squad for you. Your grown-up will tell you when.'))}</section>`}
  <section class="card"><div class="flag-demo"><span class="fbtn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg></span><div><b>${L('If anything feels wrong, tap the flag.')}</b><p class="note">${L('It’s in every session. Only grown-ups at Flicky see it, and you’ll never get in trouble for using it.')}</p></div></div></section>
  <div class="actions"><button class="btn btn-g btn-big" type="button" data-act="next">${L('Next')}</button></div>`; } };

/* ================= Sign-in for people who already have an account ================= */
/* Prototype only: the demo family's code, read from the mock, so testers can get in. */
const protoCode = () => {
  if (!F.mock) return '';
  const fams = Object.values(F.mock.db().families), f = fams.find(x => x.code && x.id === F.session?.familyId) || fams.find(x => x.code);
  return f ? `<div class="proto-bar">${L('Prototype: the family code is {code}', { code: `<b dir="ltr">${f.code.slice(0, 3)} ${f.code.slice(3)}</b>` })}</div>` : '';
};
const SI = {
  signin: { kid: false, back: null, title: N('Sign in'), view: () => `
  <div class="hero-fl">${fl('idle')}</div>
  <h1 style="text-align:center">${L('Welcome to Flicky')}</h1>
  <p class="lead" style="text-align:center">${L('Who’s here?')}</p>
  <div class="doors">
    <a class="door door-kid" href="#signin-kid"><span class="em" aria-hidden="true">🧒</span><span class="grow"><b>${L('I’m a kid')}</b><small>${L('Type your family code')}</small></span><span class="go-arrow flip-rtl" aria-hidden="true">›</span></a>
    <a class="door" href="#signin-parent"><span class="em" aria-hidden="true">🧑</span><span class="grow"><b>${L('I’m a grown-up')}</b><small>${SSO.length ? L('Sign in with email, or {providers}', { providers: fmt.list(SSO) }) : L('Sign in with an email link')}</small></span><span class="go-arrow flip-rtl" aria-hidden="true">›</span></a>
    <a class="door door-new" href="#p1"><span class="em" aria-hidden="true">🎁</span><span class="grow"><b>${L('New here? Start a free trial')}</b><small>${trialCovers() ? L('Free until the day after your first session') : C.trial.cardRequired ? L('{days} free', { days: daysTxt(C.trial.days) }) : L('{days} free, no payment today', { days: daysTxt(C.trial.days) })}</small></span><span class="go-arrow flip-rtl" aria-hidden="true">›</span></a>
  </div>
  ${staffLinks()}` },

  'signin-kid': { kid: true, back: '#signin', title: N('Kids sign-in'), view: () => `
  <div class="hero-fl">${fl(SIGN.tries ? 'think' : 'idle')}</div>
  <h1 style="text-align:center">${L('Hi! Type your family code')}</h1>
  <p class="lead" style="text-align:center">${L('It’s 6 numbers. Your grown-up has it.')}</p>
  <form id="f-signkid" novalidate>${codeBoxes()}
  <div id="err" class="kid-msg" role="alert">${wrongMsg()}</div>
  <div class="actions"><button class="btn btn-g btn-big" type="submit">${L('Let’s go!')}</button></div></form>
  <a class="btn btn-lost" href="#signin-lost">🤔 ${L('I don’t know the code')}</a>
  ${protoCode()}` },

  'signin-locked': { kid: true, back: '#signin', title: N('Too many tries'), guard: () => SIGN.until > Date.now() || '#signin-kid', view: () => `
  <div class="hero-fl">${fl('think')}</div>
  <h1 style="text-align:center">${L('Too many tries. Ask your grown-up.')}</h1>
  ${kidSay(L('That’s OK! Your grown-up can find the code in their Flicky parent app.'))}
  <section class="card" style="text-align:center"><span class="kicker">${L('You can try again at')}</span><p class="count-big" style="margin:6px 0">${fmt.time(SIGN.until)}</p></section>
  <div class="actions"><a class="btn btn-g btn-big" href="#signin-lost">${L('How do I get the code?')}</a></div>` },

  'signin-who': { kid: true, back: '#signin-kid', title: N('Who’s playing?'), guard: () => (CODE && KIDS.length) || '#signin-kid', view: () => `
  <div class="hero-fl">${fl('cheer')}</div>
  <h1 style="text-align:center">${KIDS.length > 1 ? L('Who’s playing?') : L('Is this you?')}</h1>
  ${whoList('play')}
  <p class="note" style="text-align:center">${L('Not here? Ask your grown-up to add you in their parent app.')}</p>` },

  'signin-lost': { kid: true, back: '#signin-kid', title: N('Lost your code?'), view: () => `
  <div class="hero-fl">${fl('think')}</div>
  ${kidSay(L('No problem! <b>Ask your grown-up.</b> The code is in their Flicky parent app.'))}
  <section class="card"><ol class="steps-how big-steps"><li><span>${L('Find your grown-up')}</span></li><li><span>${L('Ask them to open Flicky and tap <b>Account</b>')}</span></li><li><span>${L('They’ll tell you the 6 numbers')}</span></li></ol></section>
  <div class="lock-note">🔒 <span>${L('Flick can’t tell you the code. Only your grown-up can. That keeps your squad safe.')}</span></div>
  <div class="actions"><a class="btn btn-g btn-big" href="#signin-kid">${L('I’ve got it! Try again')}</a></div>` },

  'signin-parent': { kid: false, back: '#signin', title: N('Sign in'), view: () => `
  <h1>${L('Welcome back')}</h1>
  <p class="lead">${L('We email you a link to sign in. There’s no password.')}</p>
  ${ssoBtns('sso')}
  <form class="form" id="f-signin" novalidate>
    <label class="field">${L('Email')}<input name="email" type="email" autocomplete="email" maxlength="80" dir="ltr" value="${esc(SIGN.email || S.email || '')}" placeholder="${L('you@example.com')}"><small>${L('We’ll email you a sign-in link.')}</small></label>
    <p class="err" id="err" role="alert"></p>
    <div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Email me a link')}</button></div>
  </form>
  <p class="note" style="text-align:center"><a class="link" href="#signin-help">${L('Can’t get in?')}</a> · ${L('New here?')} <a class="link" href="#p1">${L('Start a free trial')}</a></p>
  ${staffLinks()}
  ${F.mock ? `<div class="proto-bar">${L('Prototype')} <button type="button" data-act="demoParent">${L('Sign in as the demo parent')}</button></div>` : ''}` },

  'signin-inbox': { kid: false, back: '#signin-parent', title: N('Check your inbox'), guard: () => SIGN.email ? true : '#signin-parent', view: () => `
  <div class="hero-fl"><span class="big-mail" aria-hidden="true">📬</span></div>
  <h1 style="text-align:center">${L('Check your inbox')}</h1>
  <p class="lead" style="text-align:center">${L('We sent a sign-in link to <b>{email}</b>. It works once, for a short time.', { email: `<bdi>${esc(SIGN.email)}</bdi>` })}</p>
  ${F.mock && SIGN.token ? `<div class="proto-bar">${L('Prototype: in the real app you’d tap the link in the email.')} <button type="button" data-act="openLink">${L('Open the email link')}</button></div>` : ''}
  <section class="card"><h2 style="font-size:19px;margin-bottom:8px">${L('Nothing there?')}</h2><ul class="skills-list"><li><i class="grow-ic">1</i><div>${L('Wait a minute, then check spam or junk.')}</div></li><li><i class="grow-ic">2</i><div>${L('Our emails come from {email}.', { email: `<bdi dir="ltr">${esc(C.contact?.from || '')}</bdi>` })}</div></li></ul>
    <div class="row" style="margin-top:14px;flex-wrap:wrap"><button type="button" class="btn btn-sm" data-act="resend">${L('Send it again')}</button><a class="btn btn-sm" href="#signin-parent">${L('Use a different email')}</a></div></section>
  <p class="note" style="text-align:center"><a class="link" href="#signin-help">${L('Can’t get in?')}</a></p>` },

  /* Stand-in for the payment provider's card-check page (consent). The real one is the provider's own page. */
  'verify-card': { kid: false, back: '#p6', title: N('Card check'), guard: () => (S.signupId && SU().status === 'email_ok') || '#p6', view: () => { const amt = money(C.consent?.cardCheck?.[CUR] ?? 0); return `
  <div class="prov-flag" role="note"><b>${L('Prototype')}</b> · ${L('Stand-in for the payment provider’s own page. In the real app you leave Flicky here, and Flicky never sees your card.')}</div>
  <section class="prov" aria-label="${L('Mock payment provider page')}"><div class="prov-bar"><span aria-hidden="true">🔒</span><span class="grow" dir="ltr">pay.provider.example</span><span class="prov-mark">${L('Mock provider')}</span></div>
    <div class="prov-body"><span class="prov-k">${L('Flicky · parent check')}</span><h2>${L('Card check: {amount}, refunded straight away', { amount: amt })}</h2>
      <p class="prov-small">${L('The provider asks for your card on this page. Flicky never sees it, so this prototype has no card fields.')}</p>
      <p class="prov-small">${L('Nothing is saved and nothing renews.')}</p>
      <p class="prov-small" id="err" role="alert"></p>
      <button type="button" class="prov-btn" data-act="mockcard">${L('Check my card (mock)')}</button>
      <button type="button" class="prov-cancel" style="background:none;border:0;cursor:pointer;text-decoration:underline" data-act="mockcard" data-v="decline">${L('Act out a declined card (prototype)')}</button>
      <a class="prov-cancel" href="#p6">${L('Cancel and go back to Flicky')}</a></div></section>`; } },

  /* A signed-in parent opened a friend's friendLink link: put a child they already have in that squad, or add a new child. */
  friendLink: { kid: false, back: null, title: N('Join a friend’s squad'), load: async () => { if (F.session?.role === 'parent' && !FAM) await loadFam(); }, guard: () => (F.session?.role === 'parent' && S.friendLink) || '#p1', view: () => { const sq = S.friendLink, t = sq.squad; return `
  <h1>${L('Join a friend’s squad')}</h1>
  <section class="card"><span class="kicker">${L('{name} squad', { name: esc(t.name) })}</span><p style="font-weight:800;margin-top:6px"><bdi>${localWhen(t.local)}</bdi></p><p class="note">${bandTxt(t.ageBand)} · ${L(plan(t.plan)?.name || t.plan)}</p></section>
  ${sq.open ? '' : `<div class="lock-note" role="status">🗓️ <span>${sq.closed ? L(SQ_WHY.closed) : L(SQ_WHY.full)}</span></div>`}
  <section class="card"><h2 style="font-size:20px;margin-bottom:10px">${L('Who should join?')}</h2>
    ${FAM.children.map(c => `<div class="plan-row first-row">${av(c.firstName, c.colour)}<span class="grow"><b>${esc(c.firstName)}</b>${c.squadId === t.id ? `<br><span class="note">${L('Already in this squad')}</span>` : ''}</span>${c.squadId === t.id ? '' : `<button type="button" class="btn btn-sm" data-act="sqjoin" data-id="${esc(c.id)}" ${sq.open ? '' : 'disabled'}>${L('Join')}</button>`}</div>`).join('')}
    <p class="err" id="err" role="alert"></p></section>
  ${FAM.children.length < C.limits.childrenPerFamily ? `<div class="actions"><a class="btn" href="./?add=1&join=${encodeURIComponent(sq.code)}#p1">+ ${L('Add a new child')}</a></div>` : ''}
  <p class="note" style="text-align:center">${L('Moving a child to a new squad changes their session times from the next session.')}</p>`; } },

  /* Phase 7: buy a gift subscription (signed in or not). Payment happens on the provider's page. */
  gift: { kid: false, back: '#p1', title: N('Give Flicky as a gift'), guard: () => !!C.gifts || '#p1', view: () => {
    const g = C.gifts, today = ymdIn(Date.now(), deviceTz), last = ymdIn(Date.now() + g.sendMaxDays * DAY, deviceTz);
    return `<div class="hero-fl"><span class="big-mail" aria-hidden="true">🎁</span></div>
  <h1>${L('Give Flicky as a gift')}</h1>
  <p class="lead">${L('They get a code by email on the day you choose. Nothing renews: when the gift months are used, it simply ends.')}</p>
  <form class="form" id="f-buygift" novalidate>
    <label class="field">${L('Plan')}<select name="plan">${PLAN_IDS.map(k => `<option value="${esc(k)}" ${k === DEF_PLAN ? 'selected' : ''}>${L(plan(k).name)} · ${L('{amount}/month', { amount: F.price(k) })}</option>`).join('')}</select></label>
    <label class="field">${L('How long')}<select name="months">${g.months.map(m => `<option value="${m}" ${m === 3 ? 'selected' : ''}>${monthsTxt(m)}</option>`).join('')}</select><small>${L('For one child.')}</small></label>
    <label class="field">${L('Their email')}<input name="to" type="email" autocomplete="off" maxlength="80" dir="ltr" placeholder="${L('you@example.com')}"></label>
    <label class="field">${L('Your name')}<input name="from" autocomplete="given-name" maxlength="${g.nameMax}" value="${esc(F.session?.name || '')}"></label>
    ${F.session ? '' : `<label class="field">${L('Your email')}<input name="from_email" type="email" autocomplete="email" maxlength="80" dir="ltr"><small>${L('For your receipt. We don’t make an account.')}</small></label>`}
    <label class="field">${L('A message (optional)')}<textarea name="msg" rows="3" maxlength="${g.messageMax}"></textarea></label>
    <label class="field">${L('Send it on')}<input name="date" type="date" min="${today}" max="${last}" value="${today}" dir="ltr"></label>
    <p class="err" id="err" role="alert"></p>
    <div class="actions"><button class="btn btn-y btn-big" type="submit">${L('Go to payment')}</button></div>
  </form>
  <p class="note" style="text-align:center">${L('Not used within {days} days of paying? You can get your money back.', { days: fmt.number(g.refundDays) })}</p>`; } },

  /* Stand-in for the payment provider's page, for a gift. The methods offered come from config.paymentMethods. */
  'gift-pay': { kid: false, back: '#gift', title: N('Payment'), load: async () => { if (GK().id && !GP.info) { GP.info = await F.api.gifts.mockProviderInfo(GK().id); GP.method = GP.info.methods[0]; } }, guard: () => (GP.info && GP.info.status === 'pending_payment') || (GP.info ? '#gift-done' : '#gift'), view: () => { const i = GP.info; return `
  <div class="prov-flag" role="note"><b>${L('Prototype')}</b> · ${L('Stand-in for the payment provider’s own page. In the real app you leave Flicky here, and Flicky never sees your card.')}</div>
  <section class="prov" aria-label="${L('Mock payment provider page')}"><div class="prov-bar"><span aria-hidden="true">🔒</span><span class="grow" dir="ltr">pay.provider.example</span><span class="prov-mark">${L('Mock provider')}</span></div>
    <div class="prov-body"><span class="prov-k">${L('Flicky · gift')}</span><h2>${L('{months} of “{plan}”: {amount}', { months: monthsTxt(i.months), plan: L(plan(i.plan)?.name || i.plan), amount: fmt.money(i.amount, i.currency) })}</h2>
      <div class="slots" role="radiogroup" aria-label="${L('How to pay')}">${i.methods.map(m => `<button type="button" class="slot" role="radio" aria-checked="${GP.method === m}" data-act="giftmethod" data-v="${esc(m)}"><span class="radio"></span><span class="grow"><span class="when" style="font-size:16px">${L(METHOD_NAME[m] || m)}</span>${m === 'tabby' && i.tabby ? `<small>${L('{n} payments of {each}', { n: fmt.number(i.tabby.instalments), each: fmt.money(i.tabby.each, i.currency) })}</small>` : ''}</span></button>`).join('')}</div>
      <p class="prov-small" id="tabby-note" ${GP.method === 'tabby' ? '' : 'hidden'}>${i.tabby ? L('Tabby splits the price into {n} payments, with no interest. The first is taken today.', { n: fmt.number(i.tabby.instalments) }) : ''}</p>
      <p class="prov-small" id="err" role="alert"></p>
      <button type="button" class="prov-btn" data-act="giftpay">${L('Pay (mock)')}</button>
      <button type="button" class="prov-cancel" style="background:none;border:0;cursor:pointer;text-decoration:underline" data-act="giftpay" data-v="decline">${L('Act out a declined card (prototype)')}</button>
      <a class="prov-cancel" href="#gift">${L('Cancel and go back to Flicky')}</a></div></section>`; } },

  'gift-done': { kid: false, back: null, title: N('Gift ready'), load: async () => { if (!GP.done && GK().id) { const all = await F.api.gifts.mine().catch(() => []); GP.done = all.find(x => x.id === GK().id) || null; } }, guard: () => (GP.done && GP.done.code) ? true : '#gift', view: () => { const g = GP.done; return `
  <div class="hero-fl">${fl('cheer')}</div>
  <h1>${L('Your gift is ready')}</h1>
  <p class="lead">${g.status === 'sent' ? L('We’ve emailed it to {email}.', { email: `<bdi dir="ltr">${esc(g.recipientEmail)}</bdi>` }) : L('We’ll email it to {email} on {date}.', { email: `<bdi dir="ltr">${esc(g.recipientEmail)}</bdi>`, date: fmt.date(g.sendAt, { weekday: 'long', day: 'numeric', month: 'long' }) })}</p>
  <section class="card" style="text-align:center"><span class="kicker">${L('Gift code')}</span><p class="count-big" dir="ltr" style="margin:8px 0;font-size:clamp(22px,7vw,30px)">${esc(g.code)}</p><p class="note">${L('{months} of “{plan}”', { months: monthsTxt(g.months), plan: L(plan(g.plan)?.name || g.plan) })}${g.instalments ? ` · ${L('{n} payments of {each}', { n: fmt.number(g.instalments.n), each: fmt.money(g.instalments.each, g.currency) })}` : ''}</p>
    <div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="btn btn-sm" data-act="giftcopy">${L('Copy code')}</button></div></section>
  <p class="note">${L('They type the code when they sign up, or in their account. It works for {days} days. Not used? You can get your money back within {n} days.', { days: fmt.number(C.gifts.validDays), n: fmt.number(C.gifts.refundDays) })}</p>
  <div class="actions"><button type="button" class="btn" data-act="giftnew">${L('Buy another gift')}</button></div>`; } },

  'signin-help': { kid: false, back: '#signin-parent', title: N('Can’t get in?'), view: () => `
  <h1>${L('Can’t get in?')}</h1>
  <p class="lead">${L('We’ll sort it out. We never ask for a password or a card number, by email, chat or phone.')}</p>
  <section class="card faq">${[
    [L('The email didn’t arrive'), L('Wait a minute and check spam or junk. Links come from {email} and work once, for a short time. You can ask for a new one.', { email: esc(C.contact?.from || '') }), `<a class="btn btn-sm" href="#signin-parent">${L('Send a new link')}</a>`],
    SSO.length ? [L('I signed up with Google or Apple'), L('Use the same button you used to sign up. Your Flicky account is linked to it, so there’s nothing else to remember.'), `<a class="btn btn-sm" href="#signin-parent">${L('Back to sign-in')}</a>`] : null,
    [L('I don’t use that email any more'), L('Write to us from your new address. We’ll check it’s you with a few questions only the account holder would know, like your children’s first names and when you joined. Then we move the account to the new email.'), `<a class="btn btn-sm" href="mailto:${esc(C.contact?.help || '')}">${L('Email {email}', { email: esc(C.contact?.help || '') })}</a>`],
    [L('My child can’t get in'), L('Children sign in with the 6-digit family code. You’ll find it in your parent app under Account, where you can also make a new one.'), ''],
  ].filter(Boolean).map(([q, a, b]) => `<details><summary>${q}</summary><p>${a}</p>${b ? `<div style="margin-top:10px">${b}</div>` : ''}</details>`).join('')}</section>
  <div class="lock-note">🛟 <span>${L('Still stuck? Email {email}. A person replies, usually within {n} hours.', { email: esc(C.contact?.help || ''), n: fmt.number(C.contact?.replyHours || 3) })}</span></div>
  ${staffLinks()}` },
};

/* ---------- where people go after signing in (?next= is honoured when it suits the role) ---------- */
const HOME = { parent: '../parent/', child: '../student/', facilitator: '../facilitator/', school: '../portal/', admin: '../portal/' };
const PATHS = { parent: ['/parent/', '/account/', '/onboarding/'], child: ['/student/', '/ladder/'], facilitator: ['/facilitator/'], school: ['/portal/'], admin: ['/portal/'] };
const goHome = (s, wait = 0) => { const path = NEXT ? NEXT.split(/[?#]/)[0] : ''; const to = NEXT && (PATHS[s.role] || []).some(p => path.includes(p)) ? NEXT : HOME[s.role] || '../'; setTimeout(() => { location.href = to; }, wait); };

/* ---------- routing ---------- */
const GK = () => ss.get('flicky-gift') || {};
const GP = { info: null, method: null, done: null };
const part0 = () => !location.hash || /^#p1?$/.test(location.hash);
/* Spec §7: account, consent and age check, the child, a time slot, the free trial. Then the email code and the consent check. */
const PLIST = ADD ? ['child', 'time', 'addok'] : ['welcome', 'consent', 'child', 'time', 'trial', 'verify', 'done'];
/* The child's first visit (spec §7): family code, an avatar, meet the squad, then the squad's promises. */
const KLIST = ['code', 'hi', 'make', 'squad', 'promise'];
let lastKey = '', token = 0;
const paint = (html, key) => {
  const fresh = key !== lastKey; lastKey = key;
  const y = scrollY;
  $('#step').classList.toggle('enter', fresh);
  $('#step').innerHTML = html;
  closeSheet();
  if (fresh) { scrollTo(0, 0); $('#step').focus({ preventScroll: true }); } else scrollTo(0, y);
  return fresh;
};
const routeSI = async id => {
  const s = SI[id];
  try { if (s.load) await s.load(); } catch (e) { oops(e); }
  const g = s.guard?.();
  if (typeof g === 'string') { location.replace(g); return; }
  document.body.classList.add('si-mode');
  document.body.classList.toggle('parent', !s.kid);
  document.body.classList.toggle('kid-mode', s.kid);
  document.documentElement.dataset.look = 'bright';
  if (s.kid) setWorld('creatures');
  paint(s.view(), id);
  $('[data-act=back]').hidden = !s.back;
  document.title = L('{title} · Flicky', { title: L(s.title) });
  if (id === 'signin-kid') $('.code-in input')?.focus();
};
const route = async () => {
  const my = ++token, id = location.hash.slice(1);
  if (!ADD && SI[id]) return routeSI(id);
  if (!ADD && part0() && S.friendLink && F.session?.role === 'parent') { location.replace('#friendLink'); return; }
  document.body.classList.remove('si-mode');
  let m = id.match(/^([pk])(\d)$/);
  if (ADD && (!m || m[1] !== 'p')) m = [, 'p', '1'];
  const part = m ? m[1] : 'p', ids = part === 'p' ? PLIST : KLIST, steps = part === 'p' ? STEPS : KS;
  let n = m ? Math.min(Math.max(1, +m[2]), ids.length) : 1;
  try {
    if (part === 'p') {
      if (ids[n - 1] === 'done') { if (F.session?.role !== 'parent') { location.replace('#p1'); return; } }
      else { const open = ids.findIndex(k => k !== 'done' && steps[k].ok && !steps[k].ok()) + 1; if (open && n > open) n = open; }
    } else if (n > 1) {
      if (F.session?.role !== 'child') { location.replace('#k1'); return; }
      await loadMe(); if (my !== token) return;
      const open = ids.findIndex(k => steps[k].ok && !steps[k].ok()) + 1; if (open && n > open) n = open;
    }
    if (location.hash !== `#${part}${n}`) history.replaceState(null, '', `#${part}${n}`);
    const step = steps[ids[n - 1]];
    if (step.load) { await step.load(); if (my !== token) return; }
    document.body.classList.toggle('parent', part === 'p');
    document.body.classList.toggle('kid-mode', part === 'k');
    document.documentElement.dataset.look = part === 'k' && ME?.look === 'cool' ? 'cool' : 'bright';
    if (part === 'k') setWorld(ME?.world || 'creatures');
    const fresh = paint(step.view(), `${part}${n}`);
    const last = part === 'p' && !ADD ? ids.length - 1 : ids.length;
    const pct = Math.round(Math.min(n - 1, last - 1) / Math.max(1, last - 1) * 100);
    $('.onb-bar i').style.setProperty('--p', pct + '%'); $('.onb-bar').setAttribute('aria-valuenow', pct);
    $('.onb-count').textContent = L('{n} / {total}', { n: fmt.number(n), total: fmt.number(ids.length) });
    $('[data-act=back]').hidden = n === 1 && !ADD;
    document.title = L('{title} · Flicky', { title: ADD ? L('Add a child') : part === 'p' ? L('Get started') : L('Welcome') });
    if (fresh && ids[n - 1] === 'done') confetti();
    if (part === 'k' && ids[n - 1] === 'code' && !CODE) $('.code-in input')?.focus();
  } catch (e) { oops(e); }
};
const cur = () => { const m = location.hash.match(/^#([pk])(\d)$/) || [, 'p', '1']; return { part: m[1], n: +m[2], ids: m[1] === 'p' ? PLIST : KLIST, steps: m[1] === 'p' ? STEPS : KS }; };
const go = d => { const c = cur(); location.hash = `#${c.part}${c.n + d}`; };
const fail = (msg, el) => { $('#err').textContent = msg; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
const failMsg = id => ({ time: L('Pick a time for each child, or choose “None of these work”.'), consent: S.adult ? L('Please tick the box to agree.') : L('Please confirm you’re 18 or older.'), addok: L('Please tick the box to agree.'), promise: L('Tap every promise first.') }[id] || L('Please finish this step.'));
const next = () => { const c = cur(), k = c.ids[c.n - 1], s = c.steps[k]; if (s.ok && !s.ok()) return fail(failMsg(k)); save(); go(1); };

/* ---------- the family code (children) ---------- */
let busy = false;
const checkCode = async () => {
  if (busy) return; busy = true;
  const si = location.hash === '#signin-kid', code = codeTyped.replace(/\D/g, '');
  try {
    KIDS = await F.api.auth.familyChildren(code); CODE = code; SIGN.tries = 0; SIGN.left = null; codeTyped = '';
    if (si) { location.hash = '#signin-who'; return; }
    if (KIDS.length === 1) await signInKid(KIDS[0].id, false); else route();
  } catch (e) {
    if (e.code === 'locked') { SIGN.until = e.until; codeTyped = ''; location.hash = '#signin-locked'; return; }
    if (e.code !== 'invalid') { oops(e); return; }
    SIGN.tries++; SIGN.left = e.triesLeft ?? null;
    $('.code-in')?.classList.add('bad');
    $('#err').innerHTML = wrongMsg();
    if ($('.hero-fl')) $('.hero-fl').innerHTML = fl('think');
    setTimeout(() => { codeTyped = ''; document.querySelectorAll('.code-in input').forEach(x => { x.value = ''; }); $('.code-in')?.classList.remove('bad'); $('.code-in input')?.focus(); }, 700);
  } finally { busy = false; }
};
const signInKid = async (childId, leave) => {
  try {
    const s = await F.api.auth.childSignIn(CODE, childId); F.session = s;
    const k = KIDS.find(x => x.id === childId);
    if (leave) { confetti(); toast(L('Let’s go, {name}!', { name: k?.firstName || '' })); KIDS = []; CODE = ''; goHome(s, 900); return; }
    KIDS = []; CODE = ''; PROM = null; location.hash = '#k2';
  } catch (e) { oops(e); }
};

/* Verified: the server makes the family, the children and the consent record, and signs the parent in. Safe to repeat. */
const finishSignUp = async () => {
  try {
    const r = await F.api.family.finishSignUp(S.signupId);
    DONE_INFO = { gift: r?.gift || null, friendJoined: !!r?.friendJoined, code: r?.code || null };
    F.session = await F.api.auth.current();
    ss.del(DKEY); S = blank(); FAM = null;
    location.hash = `#p${PLIST.indexOf('done') + 1}`;
  } catch (e) { oops(e); }
};

/* ---------- actions ---------- */
const ACT = {
  back: () => {
    const si = SI[location.hash.slice(1)];
    if (si && !ADD) { if (si.back) location.hash = si.back; return; }
    if (ADD && cur().n <= 1) { ss.del(DKEY); location.href = '../account/#children'; return; }
    return cur().n > 1 ? go(-1) : null;
  },
  next: async () => { const c = cur(); if (c.part === 'k') { location.hash = `#k${c.n + 1}`; return; } next(); },
  sso: () => toast(F.errorText({ code: 'unavailable' })),
  where: () => {
    let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) { zones = [S.tz]; }
    if (!zones.includes(S.tz)) zones.unshift(S.tz);
    openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">🌍</span>', L('Language and time zone')) + `<form class="form" id="f-where"><label class="field">${L('Time zone')}<select name="tz" dir="ltr">${zones.map(z => `<option ${z === S.tz ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select><small>${L('Session times are shown in this zone.')}</small></label><div class="field">${L('Language')}<div><span data-lang-slot></span></div></div><button class="btn btn-y" type="submit">${L('Save')}</button></form>`);
  },
  addkid: () => { if (S.kids.length >= maxKids()) return; S.kids.push(newKid()); save(); route().then(() => [...document.querySelectorAll('input[name=name]')].at(-1)?.focus()); },
  rmkid: el => { const i = +el.dataset.i; S.kids.splice(i, 1); const s = {}; Object.entries(S.slots).forEach(([k, v]) => { if (+k < i) s[k] = v; else if (+k > i) s[+k - 1] = v; }); S.slots = s; save(); route(); },
  slot: el => { S.slots[el.dataset.i] = el.dataset.t; save(); el.parentElement.querySelectorAll('.slot').forEach(b => b.setAttribute('aria-checked', b === el)); $('#err').textContent = ''; },
  plan: el => { if (S.plan !== el.dataset.v) { S.plan = el.dataset.v; S.slots = {}; } save(); route(); },
  pack: el => { S.pack = el.dataset.v; save(); el.parentElement.querySelectorAll('.slot').forEach(b => b.setAttribute('aria-checked', b === el)); },
  sqplan: () => { if (!S.friendLink) return; S.plan = S.friendLink.squad.plan; S.slots = {}; save(); route(); },
  nogift: () => { S.gift = null; GIFT_ERR = null; save(); route(); },
  sqjoin: async el => {
    if (busy) return; busy = true; el.disabled = true;
    try { await F.api.friendLinks.join({ code: S.friendLink.code, childId: el.dataset.id }); toast(L('Done. See you in the squad!')); S.friendLink = null; save(); setTimeout(() => { location.href = '../parent/'; }, 900); }
    catch (e) { el.disabled = false; if (e.field === 'friendLink') $('#err').textContent = L(SQ_WHY[e.reason] || SQ_WHY.not_found, { name: FAM.children.find(c => c.id === el.dataset.id)?.firstName || '', ages: bandTxt(S.friendLink.squad.ageBand), plan: L(plan(S.friendLink.squad.plan)?.name || '') }); else oops(e); }
    finally { busy = false; }
  },
  giftmethod: el => { GP.method = el.dataset.v; el.parentElement.querySelectorAll('.slot').forEach(b => b.setAttribute('aria-checked', b === el)); const n = $('#tabby-note'); if (n) n.hidden = GP.method !== 'tabby'; },
  giftpay: async el => {
    if (busy) return; busy = true; el.disabled = true;
    try { GP.done = await F.api.gifts.confirmMockPayment(GK().id, { method: GP.method || 'card', outcome: el.dataset.v === 'decline' ? 'decline' : 'success' }); location.hash = '#gift-done'; }
    catch (e) { el.disabled = false; if (e.reason === 'declined') $('#err').textContent = L('Your card was declined. Nothing was charged. Try another card.'); else oops(e); } finally { busy = false; }
  },
  giftcopy: async () => { try { await navigator.clipboard.writeText(GP.done?.code || ''); } catch (e) { /* clipboard may be blocked */ } toast(L('Code copied')); },
  giftnew: () => { ss.del('flicky-gift'); GP.done = null; GP.info = null; location.hash = '#gift'; },
  method: el => { S.method = el.dataset.v; save(); el.parentElement.querySelectorAll('.slot').forEach(b => b.setAttribute('aria-checked', b === el)); },
  /* Saves the sign-up on the server (safe to repeat: the same key returns the same sign-up) and emails a code. */
  create: async el => {
    if (S.signupId) return next();
    if (!S.consent || !S.adult) { location.hash = `#p${PLIST.indexOf('consent') + 1}`; return; }
    if (busy) return; busy = true; el.disabled = true;
    try {
      const d = {
        parent: { firstName: S.parent.trim(), email: S.email.trim() },
        children: S.kids.map((k, i) => ({ firstName: k.name.trim(), ageBand: k.age, language: kidLang(k), squadId: S.slots[i] && S.slots[i] !== 'wait' ? S.slots[i] : null, wait: S.slots[i] === 'wait', ...(kidKind(k) ? { squadGender: kidKind(k) } : {}) })),
        tz: S.tz, language: F.i18n.lang, plan: S.plan,
        consent: { version: C.policy.version, agreed: consentItems(), adult: S.adult === true },
        valuesPack: prefPack(), avoidPrayer: prefPrayer(), friendCode: S.friendLink?.code || null, ref: S.ref?.code || null, giftCode: S.gift?.code || null,
      };
      /* A retry with the same details reuses the key (no second sign-up); changed details start a new one. */
      const fp = JSON.stringify(d); if (S.fp && S.fp !== fp) S.key = newKey(); S.fp = fp; save();
      const r = await F.api.family.signUp({ idempotencyKey: S.key, ...d });
      S.signupId = r.id; S.signup = r; S.mockCode = r.mockCode || null; save();
      go(1);
    } catch (e) {
      if (e.reason === 'version') { toast(L('Our policy was just updated. Please read it again.')); location.reload(); return; }
      if (e.field === 'age') { fail(L('Flicky is for ages {min} to {max}. Please check each child’s age.', { min: fmt.number(AGE_MIN), max: fmt.number(AGE_MAX) })); return; }
      if (e.field === 'squadGender') { fail(L('All-boys and all-girls squads aren’t offered in your time zone. Go back and choose a mixed squad.')); el.disabled = false; return; }
      oops(e); el.disabled = false;
    } finally { busy = false; }
  },
  'ecode-resend': async () => { try { const r = await F.api.family.resendSignUpCode(S.signupId); S.signup = r; S.mockCode = r.mockCode || null; save(); route(); toast(L('New code sent')); } catch (e) { oops(e); } },
  swapmethod: () => { S.method = S.method === 'signed_form' ? 'card_check' : 'signed_form'; save(); route(); },
  cardcheck: async el => {
    if (busy) return; busy = true; el.disabled = true;
    try { const r = await F.api.family.verifyConsent(S.signupId, { method: 'card_check' }); S.signup = r; save(); goProvider(r.providerUrl || '#verify-card'); } catch (e) { oops(e); el.disabled = false; } finally { busy = false; }
  },
  mockcard: async el => {
    if (busy) return; busy = true;
    try { S.signup = await F.api.family.confirmMockCardCheck(S.signupId, { outcome: el.dataset.v === 'decline' ? 'decline' : 'success' }); save(); await finishSignUp(); }
    catch (e) { if (e.reason === 'declined') $('#err').textContent = L('Your card was declined. Nothing was charged. Try another card.'); else oops(e); } finally { busy = false; }
  },
  formdl: () => dl(L('flicky-consent-form.txt'), [L('Flicky parental consent form (version {v})', { v: C.policy.version }), '', L('I am the parent or guardian of: {names}', { names: kidsNamed().map(k => k.name.trim()).join(', ') }), L('I agree to:'), ...consentItems().map(k => `- ${L(ITEM[k] || k)}`), '', L('Full name: ____________________'), L('Signature: ____________________'), L('Date: ____________________'), '', L('Prototype form.')].join('\n'), 'text/plain'),
  approve: async () => { F.mock.approveSignUp(S.signupId); await ACT.recheck(); },
  recheck: async () => { try { S.signup = await F.api.family.signUpStatus(S.signupId); save(); if (S.signup.status === 'verified') await finishSignUp(); else { route(); toast(L('Not checked yet. We’ll email you.')); } } catch (e) { oops(e); } },
  'finish-signup': () => finishSignUp(),
  copy: async () => { try { await navigator.clipboard.writeText(FAM.code || DONE_INFO?.code || ''); } catch (e) { /* clipboard may be blocked */ } toast(L('Code copied')); },
  /* After a reload the code isn't in memory any more: read it again with a step-up check (family.revealCode). */
  showcode: async () => { try { const r = await F.acct.guard('code', () => F.api.family.revealCode()); FAM.code = r.code; route(); } catch (e) { oops(e); } },
  newcode: async () => { try { const r = await F.acct.guard('code', () => F.api.family.rotateCode()); FAM.code = r.code; route(); toast(L('New code made. The old one stops working.')); } catch (e) { oops(e); } },
  ics: el => {
    const k = FAM.children.find(c => c.id === el.dataset.id), t = squadById(k?.squadId); if (!t) return;
    const d = (UP[k.id] || []).find(x => !x.holiday && !x.skipped)?.at; if (!d) return;
    const [h, m] = t.time.split(':'), ymd = ymdIn(d, t.tz).replace(/-/g, ''), mins = plan(t.type)?.minutes || plan(FAM.plan).minutes;
    const txt = s => String(s).replace(/[\\;,]/g, c => `\\${c}`).replace(/\n/g, '\\n');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flicky//Onboarding prototype//EN', 'BEGIN:VEVENT', `UID:${t.id}-${k.id}@${C.links?.site || 'flicky'}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART;TZID=${t.tz}:${ymd}T${h}${m}00`, `DURATION:PT${mins}M`, `RRULE:FREQ=WEEKLY;BYDAY=${t.days.map(x => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][x]).join(',')}`, `SUMMARY:${txt(L('{name} · Flicky, {squad} squad', { name: k.firstName, squad: t.name }))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    dl(L('flicky-{name}.ics', { name: k.firstName.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-') }), ics, 'text/calendar');
    toast(L('{name}’s sessions saved to a calendar file', { name: k.firstName }));
  },
  iam: el => signInKid(el.dataset.id, false),
  play: el => { el.classList.add('picked'); signInKid(el.dataset.id, true); },
  color: async el => { try { await F.api.profile.update({ colour: el.dataset.c }); ME.colour = el.dataset.c; route(); } catch (e) { oops(e); } },
  world: async el => { try { await F.api.profile.update({ world: el.dataset.w }); ME.world = el.dataset.w; route(); } catch (e) { oops(e); } },
  promise: el => { const i = +el.dataset.i; PROM = PROM.includes(i) ? PROM.filter(x => x !== i) : [...PROM, i]; el.setAttribute('aria-pressed', PROM.includes(i)); $('[data-act=promised]').disabled = PROM.length !== PROMS().length; },
  promised: async () => { if (PROM.length !== PROMS().length) return fail(failMsg('promise')); try { const c = await F.api.children.update(ME.id, { promised: [...PROM].sort() }); ME.promised = c.promised; ACT.finish(); } catch (e) { oops(e); } },
  finish: () => { confetti(); toast(L('Welcome to Flicky! 🎉')); goHome(F.session, 900); },
  resend: async el => {
    if (Date.now() - SIGN.resent < 30e3) return toast(L('Just sent. Give it a minute.'));
    try { const r = await F.api.auth.emailLink(SIGN.email); SIGN.token = r.mockToken || ''; SIGN.resent = Date.now(); toast(L('New link sent to {email}', { email: SIGN.email })); el.blur(); } catch (e) { oops(e); }
  },
  openLink: async () => {
    try {
      const r = await F.api.auth.verifyLink(SIGN.token);
      if (r?.needsSignUp) { S.email = r.email; save(); toast(L('There’s no account with that email yet. Let’s make one.')); location.hash = '#p1'; return; }
      if (r?.needs2fa) { toast(L('This is a staff account. Please use the staff sign-in.')); return; }
      F.session = r; toast(L('Signed in')); goHome(r, 400);
    } catch (e) { oops(e); }
  },
  demoParent: async () => { try { const s = await F.api.auth.mockAs('parent'); F.session = s; goHome(s); } catch (e) { oops(e); } },
  addDone: async el => {
    if (!S.consent) return fail(failMsg('addok'), $('#consent'));
    if (busy) return; busy = true; el.disabled = true;
    try {
      const kids = await F.acct.guard('children', () => F.api.family.addChildren({
        idempotencyKey: S.key, consent: { version: C.policy.version, agreed: consentItems() },
        children: S.kids.map((k, i) => ({ firstName: k.name.trim(), ageBand: k.age, language: kidLang(k), squadId: S.slots[i] !== 'wait' ? S.slots[i] : null, wait: S.slots[i] === 'wait', ...(kidKind(k) ? { squadGender: kidKind(k) } : {}) })),
        friendCode: S.friendLink?.code || null,
      }));
      ss.del(DKEY);
      location.href = `../account/?added=${encodeURIComponent(kids.map(c => c.id).join(','))}#children`;
    } catch (e) { if (e.field === 'age') fail(L('Flicky is for ages {min} to {max}. Please check each child’s age.', { min: fmt.number(AGE_MIN), max: fmt.number(AGE_MAX) })); else oops(e); el.disabled = false; } finally { busy = false; }
  },
  reset: () => { ss.del('flicky-onb-draft'); ss.del('flicky-onb-add'); F.mock.reset(); location.href = `${location.pathname}#p1`; location.reload(); },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-close]');
  if (!el) return;
  if (el.dataset.act) { if (el.tagName === 'A') e.preventDefault(); return ACT[el.dataset.act]?.(el, e); }
  e.preventDefault(); closeSheet();
});
document.addEventListener('input', e => {
  const t = e.target;
  t.removeAttribute('aria-invalid'); if ($('#err') && t.dataset.d == null) $('#err').textContent = '';
  if (t.form?.id === 'f-welcome') { S[t.name] = t.value; save(); }
  if (t.dataset.k != null) { const k = S.kids[+t.dataset.k]; if (t.name === 'name') { k.name = t.value.replace(/[^\p{L}\p{M}' -]/gu, ''); if (t.value !== k.name) t.value = k.name; } save(); }
  if (t.dataset.d != null) {
    t.value = t.value.replace(/\D/g, '').slice(-1);
    const ins = [...document.querySelectorAll('.code-in input')];
    codeTyped = ins.map(x => x.value || ' ').join('').trimEnd();
    $('.code-in').classList.remove('bad');
    if (t.value && +t.dataset.d < CODE_LEN - 1) ins[+t.dataset.d + 1].focus();
    if (codeTyped.replace(/\s/g, '').length === CODE_LEN) checkCode();
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.k != null && t.name === 'age') { const k = S.kids[+t.dataset.k], was = ageNo(k); k.age = t.value; save(); if (was !== ageNo(k)) route().then(() => document.querySelector(`[data-k="${t.dataset.k}"][name=age]`)?.focus()); }
  if (t.dataset.k != null && t.name === 'lang') { S.kids[+t.dataset.k].lang = t.value; S.slots = {}; save(); }
  if (t.dataset.k != null && t.name === 'tg') { S.kids[+t.dataset.k].tg = t.value; S.slots = {}; save(); }
  if (t.id === 'prayer') { S.prayer = t.checked; save(); route(); }
  if (t.id === 'consent') { S.consent = t.checked; save(); $('#err').textContent = ''; }
  if (t.id === 'adult') { S.adult = t.checked; save(); $('#err').textContent = ''; }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.dataset?.d != null && e.key === 'Backspace' && !t.value && +t.dataset.d > 0) { const p = document.querySelectorAll('.code-in input')[+t.dataset.d - 1]; p.value = ''; p.focus(); e.preventDefault(); }
  if (e.key === 'Escape' && document.body.classList.contains('sheet-open')) closeSheet();
});
document.addEventListener('paste', e => { if (e.target.dataset?.d == null) return; const v = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, CODE_LEN); if (!v) return; e.preventDefault(); document.querySelectorAll('.code-in input').forEach((x, i) => { x.value = v[i] || ''; }); codeTyped = v; if (v.length === CODE_LEN) checkCode(); });
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'f-welcome') {
    if (!S.parent.trim()) return fail(L('Please add your first name.'), f.parent);
    if (!EMAIL.test(S.email)) return fail(L('That email doesn’t look right. Check for typos.'), f.email);
    return next();
  }
  if (f.id === 'f-child') {
    const bad = S.kids.findIndex(k => !k.name.trim() || !ageOk(k.age));
    if (bad >= 0) { const k = S.kids[bad]; return fail(!k.name.trim() ? L('Please add their first name.') : k.age ? L('Flicky is for ages {min} to {max}. Remove this child to carry on.', { min: fmt.number(AGE_MIN), max: fmt.number(AGE_MAX) }) : L('Please pick their age group.'), f.querySelector(`[data-k="${bad}"][name="${!k.name.trim() ? 'name' : 'age'}"]`)); }
    return next();
  }
  if (f.id === 'f-ecode') {
    const v = f.code.value.replace(/\D/g, '');
    if (v.length !== 6) return fail(L('Type all 6 numbers.'), f.code);
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      S.signup = await F.api.family.confirmSignUpEmail(S.signupId, v); S.mockCode = null; save(); route();
    } catch (err) {
      btn.disabled = false;
      if (err.code === 'locked') return fail(L('Too many wrong codes. Try again at {time}.', { time: fmt.time(err.until, { hour: 'numeric', minute: '2-digit' }) }), f.code);
      if (err.reason === 'expired') return fail(L('That code has expired. Send a new one.'), f.code);
      if (err.triesLeft != null) return fail(err.triesLeft === 1 ? L('That code isn’t right. 1 try left.') : L('That code isn’t right. {n} tries left.', { n: err.triesLeft }), f.code);
      oops(err);
    }
    return;
  }
  if (f.id === 'f-form') {
    const sig = f.sig.value.trim(), file = f.file.files?.[0];
    if (sig.length < 3) return fail(L('Type your full name.'), f.sig);
    if (!file) return fail(L('Attach the signed form.'), f.file);
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    if (file.size > 10 * 1024 * 1024) { btn.disabled = false; return fail(L('That file is too big. Send a photo or PDF under 10 MB.'), f.file); }
    /* On the server the file is uploaded first and kept private; the prototype's mock keeps only its name. */
    try {
      let fileId = null;
      if (!F.mock) {
        const res = await fetch(`/files/consent/${encodeURIComponent(S.signupId)}`, { method: 'POST', credentials: 'same-origin', body: file,
          headers: { 'x-flicky': '1', 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) } });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(j.error?.message || 'Upload failed'), j.error || { code: 'unavailable' });
        fileId = j.data.fileId;
      }
      S.signup = await F.api.family.verifyConsent(S.signupId, { method: 'signed_form', signature: sig, form: { name: file.name, size: file.size, type: file.type, fileId } }); save(); route();
    }
    catch (err) { btn.disabled = false; if (err.field === 'signature') fail(L('Type your full name.'), f.sig); else if (err.field === 'form') fail(L('Send a photo (JPG, PNG, HEIC or WebP) or a PDF of the signed form.'), f.file); else oops(err); }
    return;
  }
  if (f.id === 'f-gift') {
    const v = f.code.value.trim(); if (!v) return fail(L('Type the gift code.'), f.code);
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    if (await useGift(v)) { route(); toast(L('Gift added')); } else { btn.disabled = false; fail(giftErrTxt(), f.code); }
    return;
  }
  if (f.id === 'f-buygift') {
    const g = C.gifts, d = Object.fromEntries(new FormData(f)), email = (d.to || '').trim(), mine = (d.from_email || '').trim();
    if (!EMAIL.test(email)) return fail(L('That email doesn’t look right. Check for typos.'), f.to);
    if (!F.session && !EMAIL.test(mine)) return fail(L('That email doesn’t look right. Check for typos.'), f.from_email);
    if (!(d.from || '').trim()) return fail(L('Add your name, so they know who it’s from.'), f.from);
    const sendAt = d.date ? Math.max(Date.now(), new Date(`${d.date}T09:00:00`).getTime()) : Date.now();
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    const k = GK(); if (!k.key) { k.key = newKey(); ss.set('flicky-gift', k); }
    try {
      const r = await F.api.gifts.buy({ idempotencyKey: k.key, plan: d.plan, months: +d.months, recipientEmail: email, buyerEmail: mine || undefined, fromName: d.from.trim(), message: (d.msg || '').trim().slice(0, g.messageMax), sendAt, tz: deviceTz });
      ss.set('flicky-gift', { ...k, id: r.gift.id }); GP.info = null; goProvider(r.providerUrl || '#gift-pay');
    } catch (err) {
      btn.disabled = false;
      const el = { recipientEmail: f.to, buyerEmail: f.from_email, fromName: f.from, message: f.msg, sendAt: f.date, months: f.months }[err.field];
      if (el) return fail(err.field === 'sendAt' ? L('Pick a date in the next {n} days.', { n: fmt.number(g.sendMaxDays) }) : err.field === 'message' ? L('That message is a bit long.') : L('Please check this.'), el);
      oops(err);
    }
    return;
  }
  if (f.id === 'f-where') { S.tz = f.tz.value; save(); closeSheet(); route(); toast(L('Time zone set to {place}', { place: place(S.tz) })); }
  if (f.id === 'f-signkid' || f.id === 'f-code') { if (codeTyped.replace(/\s/g, '').length === CODE_LEN) checkCode(); else { $('#err').innerHTML = kidSay(L('Type all 6 numbers first.')); $('.code-in input')?.focus(); } return; }
  if (f.id === 'f-signin') {
    const v = f.email.value.trim();
    if (!EMAIL.test(v)) return fail(L('That email doesn’t look right. Check for typos.'), f.email);
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try { const r = await F.api.auth.emailLink(v); SIGN.email = v; SIGN.token = r.mockToken || ''; SIGN.resent = Date.now(); location.hash = '#signin-inbox'; } catch (err) { oops(err); } finally { btn.disabled = false; }
  }
});

/* Prototype bar at the foot of every screen. */
if (F.mock) $('.onb-foot').innerHTML = `<div class="proto-bar">${L('Prototype: made-up data')} <button type="button" data-act="reset">${L('Start over')}</button></div>`;

/* Add-a-child mode needs the signed-in parent. */
if (ADD) {
  if (F.session?.role !== 'parent') { location.replace(`./?next=${encodeURIComponent(`${location.pathname}?add=1#p1`)}#signin-parent`); return; }
  document.body.classList.add('add-mode');
  try { await loadFam(); S.plan = FAM.plan; S.tz = PTZ || deviceTz; } catch (e) { oops(e); }
}
try { await loadInvites(); } catch (e) { oops(e); }
addEventListener('hashchange', route);
/* Back from the payment provider's own page (Phase B4, Stripe): its webhook reaches the server within seconds, so wait
   for it a little before showing the next step. ?paid=card: the consent card check; ?paid=gift: a gift. */
{
  const paid = qs.get('paid');
  if (paid) history.replaceState(null, '', location.pathname + location.hash);
  const wait = async (check, tries = 12) => { for (let i = 0; i < tries; i++) { if (await check().catch(() => false)) return true; await new Promise(r => setTimeout(r, 1500)); } return false; };
  if (paid === 'card' && S.signupId) {
    toast(L('Checking your card…'));
    if (await wait(async () => { S.signup = await F.api.family.signUpStatus(S.signupId); save(); return S.signup.status === 'verified'; })) { await finishSignUp(); return; }
    toast(L('Not checked yet. We’ll email you.'));
  }
  if (paid === 'gift' && GK().id) await wait(async () => { const all = await F.api.gifts.mine(); GP.done = all.find(x => x.id === GK().id) || null; return !!GP.done?.code; });
}
{ const link = F.takeLinkToken?.(); if (link) { SIGN.token = link; await ACT.openLink(); if (!F.session) route(); } else route(); }
})();
