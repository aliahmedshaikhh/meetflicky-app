/* Flicky parent account: plan and billing (trial, checkout, switch, pause, cancel, failed payments, refunds, invoices),
   the mock payment provider page, children and the family code, the family's data (consent, what we store, export,
   correction, deletion) and account details. All data comes from Flicky.api (Phase 4 on the backend: Stripe and the
   privacy jobs). Billing, the family code, consent, export and deletion ask for the emailed code first (account/shared.js). */
(async () => {
'use strict';
const F = window.Flicky, L = F.L, esc = F.esc, fmt = F.i18n.fmt;
/* N() marks text that is translated later, when it is shown with L(). */
const N = s => s;
const $ = (s, r = document) => r.querySelector(s);
const DAY = 864e5;

let toastT;
const toast = msg => { const el = $('.toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200); };
const oops = e => {
  if (e?.code === 'cancelled') return; if (!e?.reason) console.warn(e);
  toast(e?.reason === 'declined' ? L('The card was declined. Update your card, then try again.') : e?.reason === 'window' ? L('That payment is too old to refund here. Write to us and we’ll look at it.') : F.errorText(e));
};

let C;
try { C = (await F.boot({ app: 'account', roles: ['parent'], signIn: '../onboarding/#signin-parent' })).config; }
catch (e) { if (e.code !== 'signed_out') { $('#view').innerHTML = `<div class="wrap"><section class="card"><p role="alert">${esc(F.errorText(e))}</p></section></div>`; } return; }

/* ---------- data ---------- */
const D = { fam: null, bill: null, inv: [], refunds: [], me: null, squads: {}, recap: null, prov: undefined, consents: null, reqs: [], store: {}, code: null, up: {}, prefs: null, gifts: [] };
const load = async () => {
  const [fam, bill, inv, refunds, me, consents, reqs] = await Promise.all([F.api.family.get(), F.api.billing.summary(), F.api.billing.invoices(), F.api.billing.refunds(), F.api.profile.get(), F.api.family.consents(), F.api.family.dataRequests()]);
  Object.assign(D, { fam, bill, inv, refunds, me, consents, reqs, recap: null, store: {} });
  for (const id of new Set(fam.children.map(c => c.squadId).filter(Boolean))) if (!D.squads[id]) D.squads[id] = await F.api.squads.get(id);
  /* Session times come from the server (sessions.upcoming), never worked out here. */
  const ups = await Promise.all(fam.children.map(c => c.squadId ? F.api.sessions.upcoming(c.id, 4).catch(() => []) : [])); D.up = Object.fromEntries(fam.children.map((c, i) => [c.id, ups[i]]));
  D.prefs = F.api.family.prefs ? await F.api.family.prefs().catch(() => null) : null;
};
const kids = () => D.fam.children.map(c => ({ id: c.id, name: c.firstName, age: c.age, color: c.colour, squad: D.squads[c.squadId] || null, suspended: !!c.suspended, c }));
const active = () => kids().filter(k => !k.suspended);
const names = (ks = active()) => fmt.list(ks.map(k => esc(k.name)));
const cur = () => D.bill.currency || C.currency;
const money = (n, c = cur()) => fmt.money(n, c);
const plan = (id = D.bill.plan) => C.plans[id] || C.plans[Object.keys(C.plans)[0]];
const price = id => plan(id).price[cur()];
/* Each child pays the price of the kind of squad they're in (Playground or facilitated); a child with no squad yet pays
   the plan being shown. The server bills the same way (billing.summary lines). */
const kidPlan = (k, p = D.bill.plan) => k.squad?.type && C.plans[k.squad.type] ? k.squad.type : p;
const total = (p = D.bill.plan) => { const ks = active(); return ks.length ? ks.reduce((a, k) => a + price(kidPlan(k, p)), 0) : price(p); };
const perChild = (p = D.bill.plan) => active().map(k => L('{name}: {plan}, {price}', { name: esc(k.name), plan: L(plan(kidPlan(k, p)).name), price: money(price(kidPlan(k, p))) })).join(' · ');
const kidsN = n => n === 1 ? L('1 child') : L('{n} children', { n });
const daysN = n => n === 1 ? L('1 day') : L('{n} days', { n });
const often = n => n === 1 ? L('once a week') : n === 2 ? L('twice a week') : L('{n} times a week', { n });
const leadTxt = p => p.ledBy === 'facilitator' ? L('A certified facilitator leads, with Flick') : L('Flick runs the squad');
/* Video is not switched on yet (config.features.video): the facilitated plan is sold as voice, with video to come. */
const modeTxt = p => p.mode === 'video' ? (C.features?.video ? L('Voice and video') : L('Voice (video coming)')) : L('Text chat');
const lenTxt = p => L('{min} min, {often}', { min: p.minutes, often: often(p.perWeek) });
const sizeTxt = p => L('Squads of {n}, same children every week', { n: p.squadMax });
const youTxt = p => p.ledBy === 'facilitator' ? L('Weekly report and facilitator notes') : L('Weekly report');
const currencyName = () => { try { return new Intl.DisplayNames([F.i18n.locale], { type: 'currency' }).of(cur()); } catch (e) { return cur(); } };
const pauseLabel = d => d % 7 === 0 && d < 28 ? (d === 7 ? L('1 week') : L('{n} weeks', { n: d / 7 })) : d >= 28 ? (Math.round(d / 30.5) === 1 ? L('1 month') : L('{n} months', { n: Math.round(d / 30.5) })) : daysN(d);
const WORLDN = { creatures: N('🐸 Creatures'), detective: N('🔍 Detective'), club: N('⚽ Club'), show: N('🎤 Game show'), trial: N('⚖️ Trial') };
const AGES = (() => { const b = C.ageBands; const lo = Math.min(...b.map(x => x.min)), hi = Math.max(...b.map(x => x.max)); return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i); })();

/* ---------- dates and squad times (squads meet at a local time in their own zone; shown in the parent's) ---------- */
const tz = () => D.me?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
const fd = (d, o = { day: 'numeric', month: 'long' }) => fmt.date(d, { ...o, timeZone: tz() });
const tm = d => fmt.clock(d, tz());
const ymd = (ms, z) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms); } catch (e) { return new Date(ms).toISOString().slice(0, 10); } };
const rel = d => { const x = ymd(d, tz()); if (x === ymd(Date.now(), tz())) return L('today'); if (x === ymd(Date.now() + DAY, tz())) return L('tomorrow'); return fd(d, { weekday: 'long', day: 'numeric', month: 'long' }); };
const upOf = k => (D.up[k.id] || []).filter(x => !x.holiday && !x.skipped);
const nextOf = k => upOf(k)[0]?.at || null;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const wdIn = ms => WD.indexOf(new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: tz() }));
/* "Mon and Wed · 4:00 PM" in the parent's zone, from the child's next sessions. */
const when = k => {
  if (!k.squad) return L('Finding a time');
  const ds = (D.up[k.id] || []).slice(0, Math.max(1, k.squad.days?.length || 1)).map(x => x.at).sort((a, b) => (wdIn(a) + 6) % 7 - (wdIn(b) + 6) % 7);
  return ds.length ? L('{days} · {time}', { days: fmt.list(ds.map(d => fd(d, { weekday: 'short' }))), time: tm(ds[0]) }) : '';
};
const monthsTxt = n => n === 1 ? L('1 month') : L('{n} months', { n: fmt.number(n) });
const METHOD_NAME = { card: N('Card'), apple_pay: N('Apple Pay'), mada: N('mada'), tabby: N('Tabby') };
const CREDIT = { gift: N('Gift month'), welcome: N('Welcome discount ({pct}%)'), referral: N('Free month for inviting a friend') };
const creditLine = c => L(CREDIT[c.kind] || c.kind, { pct: fmt.number(c.pct || 0) });
const PACKS = (() => { const v = C.valuesPacks; return Array.isArray(v) ? v : v ? Object.entries(v).map(([id, p]) => ({ id, ...p })) : []; })();
const PACK_ABOUT = { fairPlay: N('Our standard promises: reasons, turns and kindness.'), akhlaq: N('The same thinking skills, framed by akhlaq: good manners and respect in the Islamic tradition.') };
const KIND = { boys: N('All boys'), girls: N('All girls') };

/* ---------- UI helpers ---------- */
const icon = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const av = (n, c, cls = '') => `<span class="av ${cls}" style="--c:${esc(c)}" aria-hidden="true">${esc([...(n || '?')][0])}</span>`;
const fl = (st = 'idle', size = 70) => `<div class="fl ${{ idle: 't1', think: 't2', cheer: 't4' }[st]}" style="width:${size}px;height:${Math.round(size * 1.16)}px;flex:none" aria-hidden="true">${window.FLICK[st]}</div>`;
const confetti = () => { const box = $('.confetti'), cs = ['#ffc93c', '#ff5a4e', '#22b36b', '#3d7bff', '#ff8fb1', '#9b6dff']; box.innerHTML = Array.from({ length: 60 }, () => `<i style="left:${Math.random() * 100}%;--c:${cs[Math.floor(Math.random() * 6)]};--x:${(Math.random() - .5) * 200}px;--r:${Math.random() * 720}deg;--d:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s"></i>`).join(''); setTimeout(() => { box.innerHTML = ''; }, 3800); };
let lastFocus;
const openSheet = html => { lastFocus = document.activeElement; const s = $('.sheet'); s.innerHTML = html; F.i18n.mount(s); document.body.classList.add('sheet-open'); s.inert = false; requestAnimationFrame(() => (s.querySelector('[autofocus]') || s.querySelector('button'))?.focus()); };
const closeSheet = () => { if (!document.body.classList.contains('sheet-open')) return; document.body.classList.remove('sheet-open'); $('.sheet').inert = true; lastFocus?.focus?.(); };
const sheetHead = (left, title) => `<div class="sheet-head">${left}<h2 id="sheet-title">${title}</h2><button type="button" class="icon-btn" data-close aria-label="${L('Close')}">${icon('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>`;
const pageHead = (title, sub) => `<div class="page-h"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div></div>`;
const backLink = (href = '#billing', label = L('Plan & billing')) => `<a class="back-link" href="${href}"><span class="flip-rtl" aria-hidden="true">←</span> ${label}</a>`;
const dl = (name, text, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const STATUS = { trial: ['pill-g', N('Free trial')], ended: ['', N('Trial ended')], active: ['pill-g', N('Active')], paused: ['pill-b', N('Paused')], cancelled: ['pill-c', N('Cancelled')], past_due: ['pill-c', N('Payment failed')] };
const BL = () => F.acct.billing(D.bill, { fd: d => fd(d, { weekday: 'long', day: 'numeric', month: 'long' }), names: names() });
const statusPill = () => { const c = (STATUS[D.bill.status] || STATUS.active)[0]; return `<span class="pill ${D.bill.deletion ? 'pill-c' : c}">${BL().pill}</span>`; };
const INV_ST = { paid: ['pill-g', N('Paid')], failed: ['pill-c', N('Payment failed')], refunded: ['pill-b', N('Refunded')], refund_pending: ['', N('Refund requested')] };
const invPill = x => { const [c, t] = INV_ST[x.status] || ['', x.status]; return `<span class="pill ${c}">${L(t)}</span>`; };
const METHOD = { card_check: N('Card check through our payment provider'), signed_form: N('Signed consent form, checked by our team'), reconfirm: N('Agreed again in your account, confirmed by email code') };
const ITEM = { policy: N('The safety and privacy policy'), child_data: N('What we keep about each child, and why'), sessions: N('Live sessions with Flick and other children, chat filtered for safety'), reports: N('Weekly reports to you') };
const SECTION = { profile: [N('Profile'), N('First name, age, language and likes')], scores: [N('Scores'), N('Logic and Character, week by week')], reports: [N('Weekly reports'), N('Flick’s and the facilitator’s notes')], attendance: [N('Attendance'), N('Which sessions they joined')], chat: [N('Session chat'), N('What they wrote in sessions')], safety: [N('Safety reports'), N('Only if something was reported')] };
const keepTxt = k => k.days ? L('Deleted after {n} days', { n: fmt.number(k.days) }) : k.years ? (k.years === 1 ? L('Kept 1 year for safeguarding') : L('Kept {n} years for safeguarding', { n: fmt.number(k.years) })) : L('While the account is open');
/* Runs an API call, then reloads the data and shows the page again. guard: ask for the email code first. */
let busy = false;
const act = async (fn, done, purpose) => {
  if (busy) return; busy = true;
  try { const r = purpose ? await F.acct.guard(purpose, fn) : await fn(); await load(); if (page === 'data') await loadStore(); closeSheet(); if (done) done(r); render(); if (!document.activeElement || document.activeElement === document.body) $('#view').focus({ preventScroll: true }); }
  catch (e) { oops(e); } finally { busy = false; }
};
const ikey = () => (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, '');

/* ---------- plan & billing ---------- */
function banner() {
  const b = D.bill, t = BL(); if (!t.title) return '';
  const em = { trial: '🎁', ended: '🌙', paused: '⏸️', cancelled: '👋', past_due: '⚠️' }[b.status] || '🗑️';
  const btn = b.deletion ? `<a class="btn btn-sm" href="#data">${L('See or undo')}</a>`
    : { trial: `<a class="btn btn-sm" href="#trial">${L('See how it went')}</a>`, ended: `<a class="btn btn-sm btn-y" href="#plans">${L('Choose a plan')}</a>`, paused: `<button type="button" class="btn btn-sm" data-act="resume">${L('Resume now')}</button>`,
      cancelled: b.accessUntil > Date.now() ? `<button type="button" class="btn btn-sm" data-act="resume">${L('Undo cancel')}</button>` : '', past_due: `<button type="button" class="btn btn-sm btn-y" data-act="manage">${L('Update card')}</button>` }[b.status] || '';
  return `<section class="card banner b-${t.tone || 'y'}" role="${b.status === 'past_due' ? 'alert' : 'status'}"><span class="em" aria-hidden="true">${em}</span><div class="grow"><b>${t.title}</b>${t.note ? `<p class="note">${t.note}</p>` : ''}</div>${btn}</section>`;
}
function billing() {
  const b = D.bill, pl = plan(), ks = kids(), st = b.status, live = st === 'trial' || st === 'active';
  const acts = b.deletion ? '' : {
    trial: `<a class="btn btn-y" href="#plans">${L('Choose a plan')}</a><a class="btn" href="#trial">${L('How the trial went')}</a><a class="btn" href="#cancel">${L('End trial now')}</a>`,
    ended: `<a class="btn btn-y" href="#plans">${L('Choose a plan')}</a>${b.endedFor ? '' : `<a class="btn" href="#trial">${L('What they did')}</a>`}`,
    active: `<a class="btn" href="#plans">${L('Switch plan')}</a><a class="btn" href="#pause">${L('Pause')}</a><a class="btn" href="#cancel">${L('Cancel')}</a>`,
    paused: `<button type="button" class="btn btn-y" data-act="resume">${L('Resume now')}</button><a class="btn" href="#cancel">${L('Cancel')}</a>`,
    cancelled: b.accessUntil > Date.now() ? `<button type="button" class="btn btn-y" data-act="resume">${L('Undo cancel')}</button>` : '',
    past_due: `<button type="button" class="btn btn-y" data-act="manage">${L('Update card')}</button><button type="button" class="btn" data-act="retry">${L('Try the payment again')}</button><a class="btn" href="#cancel">${L('Cancel')}</a>`,
  }[st] || '';
  const pend = b.pendingPlan ? `<p class="lock-note" style="margin-top:12px">🔁 <span>${L('Changes to {plan} on {date}: {amount} a month.', { plan: L(plan(b.pendingPlan.plan).name), date: fd(b.pendingPlan.from), amount: money(b.pendingPlan.amount) })} <button type="button" class="link" data-act="undoswitch">${L('Keep {plan}', { plan: L(pl.name) })}</button></span></p>` : '';
  const refundable = D.inv.filter(x => x.refundable);
  return `<div class="wrap wide">${pageHead(L('Plan and billing'))}
  ${banner()}
  ${b.giftOnly && st === 'active' ? `<section class="card banner b-g" role="status"><span class="em" aria-hidden="true">🎁</span><div class="grow"><b>${L('Paid by a gift until {date}', { date: fd(b.credits?.coveredUntil || b.nextPay) })}</b><p class="note">${L('Nothing renews by itself. To carry on after that, add a payment method. It’s only used when the gift months are over.')}</p></div><button type="button" class="btn btn-sm" data-act="setup">${L('Add a payment method')}</button></section>` : ''}
  <section class="card hero"><div class="card-top"><div><span class="kicker">${L('Your plan')}</span><h2>${L(pl.name)}</h2></div>${statusPill()}</div>
    <p class="big-price">${money(st === 'active' || st === 'trial' || st === 'past_due' ? total() : 0)}<small> / ${L('month')}</small></p>
    <p class="note">${active().length ? perChild() : L('{children} × {price}', { children: kidsN(1), price: money(price(b.plan)) })} · ${modeTxt(pl)}, ${lenTxt(pl)} · ${BL().line}</p>
    ${b.owed ? `<p class="lock-note" style="margin-top:12px">🧾 <span>${L('A free month you got for inviting a friend was taken back, because their payment was refunded. {amount} is added to your next payment.', { amount: money(b.owed) })}</span></p>` : ''}
    ${pend}
    <div class="r-list" style="margin-top:10px">${ks.map(k => { const nx = live && k.squad ? nextOf(k) : null; return `<div class="plan-row">${av(k.name, k.color)}<span class="grow"><b>${esc(k.name)}</b>${k.squad ? ` · ${L('{name} squad', { name: esc(k.squad.name) })}` : ''}<br><span class="note">${k.suspended ? L('Stopped: waiting to be deleted') : `${when(k)}${nx ? ` · ${L('next {date}', { date: fd(nx, { weekday: 'short', day: 'numeric', month: 'short' }) })}` : ''}`}</span></span></div>`; }).join('')}</div>
    <div class="btn-row">${acts}</div></section>
  <div class="grid2">
  ${credits()}
  <section class="card"><h2 style="margin-bottom:10px">${L('Payment method')}</h2><div class="row" style="align-items:flex-start"><span style="font-size:28px" aria-hidden="true">🔒</span><span class="grow"><b>${L('Managed by our payment provider')}</b><br><span class="note">${b.hasMethod ? `${b.method ? `${L(METHOD_NAME[b.method] || b.method)} · ` : ''}${L('Saved on their secure page. Flicky never sees or stores card numbers.')}` : L('Nothing saved yet. If you choose a plan, you add it on their secure page.')}</span></span></div>
    ${b.hasMethod ? `<button type="button" class="btn btn-sm" style="margin-top:14px" data-act="manage">${L('Open payment provider')}</button>` : st === 'trial' || st === 'ended' ? `<a class="btn btn-sm" style="margin-top:14px" href="#plans">${L('Choose a plan first')}</a>` : ''}</section>
  <section class="card"><h2 style="margin-bottom:6px">${L('Invoices and receipts')}</h2>${D.inv.length ? `<div class="r-list">${D.inv.map(x => `<div class="r-item"><span class="date"><b>${fd(x.date, { day: 'numeric' })}</b><small>${fd(x.date, { month: 'short' })}</small></span><span class="grow"><b>${money(x.amount, x.currency)}</b> ${invPill(x)}${x.lines?.length > 1 ? `<br><small class="note">${esc(fmt.list(x.lines.map(l => `${l.firstName}: ${money(l.amount, x.currency)}`)))}</small>` : ''}${x.owed ? `<br><small class="note">${L('Includes {amount}: a free month taken back', { amount: money(x.owed, x.currency) })}</small>` : ''}${(x.credits || []).length ? `<br><small class="note">${L('{amount} before credits', { amount: money(x.subtotal, x.currency) })}: ${esc(fmt.list(x.credits.map(creditLine)))}</small>` : ''}<br><small class="note"><bdi dir="ltr">${esc(x.ref)}</bdi>${x.method ? ` · ${L(METHOD_NAME[x.method] || x.method)}` : ''}</small></span><button type="button" class="btn btn-sm" data-act="inv" data-id="${esc(x.id)}" aria-label="${L('Download {ref}', { ref: esc(x.ref) })}">${L('Download')}</button></div>`).join('')}</div>` : `<p class="note">${st === 'trial' ? L('None yet. The free trial costs nothing.') : L('No invoices.')}</p>`}
    ${refundable.length ? `<a class="btn btn-sm" style="margin-top:12px" href="#refund">${L('Ask for a refund')}</a>` : ''}</section></div>
  ${D.refunds.length ? `<section class="card"><h2 style="margin-bottom:6px">${L('Refunds')}</h2><div class="r-list">${D.refunds.map(r => `<div class="r-item"><span class="grow"><b>${money(r.amount, r.currency)}</b> · ${refundStatus(r)}<br><small class="note">${L('Asked on {date}', { date: fd(r.at) })} · <bdi dir="ltr">${esc(r.ref)}</bdi></small></span></div>`).join('')}</div></section>` : ''}
  <p class="note">${L('Prices in {currency}. Tax may be added for your country.', { currency: currencyName() })}</p></div>`;
}
const refundStatus = r => r.status === 'approved' ? `<span class="pill pill-g">${L('Refunded')}</span>` : r.status === 'review' ? `<span class="pill">${L('Being checked')}</span>` : `<span class="pill pill-c">${L('Not refunded')}</span>`;

/* ---------- free months: gifts and referrals (Phases 5 and 7) ---------- */
function credits() {
  const c = D.bill.credits; if (!c) return '';
  const nx = c.next, has = c.giftMonths || c.referralMonths || c.welcome || (c.referralHeld || []).length;
  return `<section class="card" id="credits"><h2 style="margin-bottom:8px">${L('Free months')}</h2>
    ${has ? `<div class="r-list">
      ${c.gifts.map(g => `<div class="plan-row"><span aria-hidden="true" style="font-size:24px">🎁</span><span class="grow"><b>${L('Gift from {name}', { name: `<bdi>${esc(g.fromName)}</bdi>` })}</b><br><span class="note">${L('{left} left (of {n})', { left: monthsTxt(g.left), n: fmt.number(g.months) })}</span></span></div>`).join('')}
      ${(c.referralHeld || []).map(h => `<div class="plan-row"><span aria-hidden="true" style="font-size:24px">⏳</span><span class="grow"><b>${L('For inviting friends')}</b><br><span class="note">${L('{n} free from {date}, once your friend’s refund window has closed', { n: monthsTxt(h.months), date: fd(h.availableAt) })}</span></span></div>`).join('')}
      ${c.referralMonths ? `<div class="plan-row"><span aria-hidden="true" style="font-size:24px">🤝</span><span class="grow"><b>${L('For inviting friends')}</b><br><span class="note">${L('{n} free', { n: monthsTxt(c.referralMonths) })}</span></span></div>` : ''}
      ${c.welcome ? `<div class="plan-row"><span aria-hidden="true" style="font-size:24px">👋</span><span class="grow"><b>${L('Welcome discount')}</b><br><span class="note">${L('{pct}% off your first paid month', { pct: fmt.number(c.welcome) })}</span></span></div>` : ''}</div>
      ${nx && nx.credits.length && D.bill.nextPay ? `<p class="lock-note" style="margin-top:12px">🧾 <span>${L('Next payment on {date}: {amount} instead of {full}. Used first, automatically.', { date: fd(D.bill.nextPay), amount: money(nx.amount), full: money(nx.subtotal) })}</span></p>` : ''}`
    : `<p class="note">${L('None right now. A friend who joins through your link and pays their first month gives you {n} free.', { n: monthsTxt(C.referral?.freeMonths || 1) })}</p>`}
    <div class="btn-row"><a class="btn btn-sm" href="#gifts">${L('Gifts')}</a><a class="btn btn-sm" href="../parent/#invite">${L('Bring a friend')}</a></div></section>`;
}
/* ---------- gifts: redeem a code, and gifts you bought (Phase 7) ---------- */
function gifts() {
  const G = C.gifts || {};
  return `<div class="wrap">${backLink()}${pageHead(L('Gifts'), L('Use a gift code, or see gifts you gave.'))}
  <section class="card"><form class="form" id="f-redeem" novalidate><label class="field">${L('Gift code')}<input name="code" dir="ltr" autocomplete="off" maxlength="20" placeholder="GIFT-XXXX-XXXX"><small>${L('Gift months are used before any payment.')}</small></label>
    <p class="err" id="err" role="alert"></p><button class="btn btn-y" type="submit" style="align-self:flex-start">${L('Use code')}</button></form></section>
  <section class="card"><h2 style="margin-bottom:8px">${L('Gifts you gave')}</h2>
    ${D.gifts.length ? `<div class="r-list">${D.gifts.map(g => `<div class="r-item"><span class="grow"><b>${L('{months} of “{plan}”', { months: monthsTxt(g.months), plan: L(plan(g.plan).name) })}</b> · ${giftPill(g)}<br><small class="note"><bdi dir="ltr">${esc(g.recipientEmail)}</bdi> · ${money(g.amount, g.currency)}${g.code ? ` · <bdi dir="ltr">${esc(g.code)}</bdi>` : ''}</small></span>${g.refundable ? `<button type="button" class="btn btn-sm" data-act="giftrefund" data-id="${esc(g.id)}">${L('Refund')}</button>` : ''}</div>`).join('')}</div>`
      : `<p class="note">${L('None yet.')}</p>`}
    <p class="note" style="margin-top:10px">${L('A gift nobody has used can be refunded within {n} days of paying.', { n: fmt.number(G.refundDays || 0) })}</p>
    <div class="btn-row"><a class="btn btn-sm" href="../onboarding/#gift">${L('Give a gift')}</a></div></section></div>`;
}
const GIFT_ST = { scheduled: ['', N('Scheduled')], sent: ['pill-g', N('Sent')], redeemed: ['pill-g', N('Used')], refunded: ['pill-b', N('Refunded')] };
const giftPill = g => { const [c, t] = GIFT_ST[g.status] || ['', g.status]; return `<span class="pill ${c}">${L(t)}</span>`; };

/* ---------- switch / choose plan ---------- */
let PSEL = null;
function plans() {
  const st = D.bill.status, choosing = st === 'trial' || st === 'ended', sel = PSEL ||= D.bill.plan, n = active().length;
  const cta = D.bill.deletion ? `<p class="note">${L('Your account is waiting to be deleted. Undo that first.')}</p><a class="btn btn-big" href="#data">${L('Your data')}</a>`
    : st === 'cancelled' ? `<p class="note">${L('Undo the cancellation first, then you can switch plan.')}</p><button type="button" class="btn btn-y btn-big" data-act="resume">${L('Undo cancel')}</button>`
    : st === 'past_due' ? `<p class="note">${L('Sort out the failed payment first.')}</p><a class="btn btn-y btn-big" href="#billing">${L('Plan and billing')}</a>`
    : choosing ? `<p class="note">${L('You pay on our payment provider’s secure page, then monthly on the same date. Cancel any time, and you keep sessions until the end of the month you paid for.')}</p><button type="button" class="btn btn-y btn-big" data-act="checkout">${L('Continue to payment · {amount}/month', { amount: money(total(sel)) })}</button>`
    : sel === D.bill.plan ? `<button type="button" class="btn btn-big" disabled>${L('This is your plan')}</button>`
    : `<p class="note">${L('From your next payment on {date}: {to} a month instead of {from}. Nothing is charged today.', { date: fd(D.bill.pendingPlan?.from || D.bill.nextPay || D.bill.pausedUntil), to: money(total(sel)), from: money(total()) })}</p><button type="button" class="btn btn-y btn-big" data-act="switch">${L('Switch to {plan}', { plan: L(plan(sel).name) })}</button>`;
  const rows = p => [[L('Who leads'), leadTxt(p)], [L('How'), modeTxt(p)], [L('Sessions'), lenTxt(p)], [L('Squad'), sizeTxt(p)], [L('For you'), youTxt(p)]];
  return `<div class="wrap wide">${backLink()}${pageHead(choosing ? L('Choose a plan') : L('Switch plan'), L('Each child pays the price of their kind of squad. You can change it any time.'))}
  <div class="pcards" role="radiogroup" aria-label="${L('Plan')}">${Object.entries(C.plans).map(([k, p]) => `<button type="button" class="pcard" role="radio" aria-checked="${sel === k}" data-act="psel" data-p="${esc(k)}">${k === D.bill.plan && !choosing ? `<span class="tag">${L('Your plan')}</span>` : ''}<span class="radio" aria-hidden="true"></span><b class="pn">${L(p.name)}</b><span class="big-price">${F.price(k)}<small> / ${L('month per child')}</small></span><dl>${rows(p).map(([h, v]) => `<div><dt>${h}</dt><dd>${v}</dd></div>`).join('')}</dl></button>`).join('')}</div>
  <section class="card sum-card"><div class="row"><span class="grow">${L('{plan} × {children}', { plan: L(plan(sel).name), children: kidsN(n) })}</span><b class="price">${L('{amount}/month', { amount: money(total(sel)) })}</b></div>${active().some(k => kidPlan(k, sel) !== sel) ? `<p class="note">${perChild(sel)}. ${L('A child already in a squad pays that squad’s price until they move.')}</p>` : ''}${cta}</section></div>`;
}

/* ---------- mock payment provider page (Stripe's own page replaces it) ---------- */
function provider() {
  const p = D.prov;
  if (!p) return `<div class="wrap">${backLink()}${pageHead(L('Nothing to pay here'), L('Choose a plan first, then you come here to pay.'))}<a class="btn btn-y" href="#plans">${L('Choose a plan')}</a></div>`;
  const flag = `<div class="prov-flag" role="note"><b>${L('Prototype')}</b> · ${L('Stand-in for the payment provider’s own page. In the real app you leave Flicky here, and Flicky never sees your card.')}</div>`;
  const decline = F.mock ? `<button type="button" class="prov-cancel" style="background:none;border:0;cursor:pointer;text-decoration:underline" data-act="mockdecline">${L('Act out a declined card (prototype)')}</button>` : '';
  if (p.mode === 'manage') return `<div class="wrap">${backLink()}${flag}
  <section class="prov" aria-label="${L('Mock payment provider page')}"><div class="prov-bar"><span aria-hidden="true">🔒</span><span class="grow" dir="ltr">pay.provider.example</span><span class="prov-mark">${L('Mock provider')}</span></div>
    <div class="prov-body"><span class="prov-k">${L('Flicky · saved payment method')}</span><h2>${L('Your payment method')}</h2>
      <p class="prov-small">${L('Kept by the provider. You can change it or remove it here; Flicky is only told whether a payment worked.')}</p>
      <button type="button" class="prov-btn" data-act="mockpay">${L('Update payment method (mock)')}</button>${decline}
      <a class="prov-cancel" href="#billing">${L('Cancel and go back to Flicky')}</a></div></section></div>`;
  const pl = plan(p.plan), amt = money(p.amount, p.currency);
  if (!PMETHOD || !(p.methods || []).includes(PMETHOD)) PMETHOD = (p.methods || ['card'])[0];
  const methods = (p.methods || []).length > 1 ? `<div class="slots" role="radiogroup" aria-label="${L('How to pay')}">${p.methods.map(m => `<button type="button" class="slot" role="radio" aria-checked="${PMETHOD === m}" data-act="pmethod" data-v="${esc(m)}"><span class="radio" aria-hidden="true"></span><span class="grow"><span class="when" style="font-size:16px">${L(METHOD_NAME[m] || m)}</span></span></button>`).join('')}</div>` : '';
  if (p.mode === 'setup') return `<div class="wrap">${backLink()}${flag}
  <section class="prov" aria-label="${L('Mock payment provider page')}"><div class="prov-bar"><span aria-hidden="true">🔒</span><span class="grow" dir="ltr">pay.provider.example</span><span class="prov-mark">${L('Mock provider')}</span></div>
    <div class="prov-body"><span class="prov-k">${L('Flicky · save a payment method')}</span><h2>${L(pl.name)}</h2>
      <div class="prov-line"><span>${L('Today')}</span><span>${money(0, p.currency)}</span></div>
      <div class="prov-line prov-total"><span>${L('From {date}, monthly', { date: fd(p.coveredUntil) })}</span><span>${money(p.monthly, p.currency)}</span></div>
      ${methods}
      <p class="prov-small">${L('Nothing is taken today. Your gift pays until {date}.', { date: fd(p.coveredUntil) })}</p>
      <p class="prov-small" role="alert" id="prov-err"></p>
      <button type="button" class="prov-btn" data-act="mockpay">${L('Save (mock)')}</button>${decline}
      <a class="prov-cancel" href="#billing">${L('Cancel and go back to Flicky')}</a></div></section></div>`;
  return `<div class="wrap">${backLink()}${flag}
  <section class="prov" aria-label="${L('Mock payment provider page')}"><div class="prov-bar"><span aria-hidden="true">🔒</span><span class="grow" dir="ltr">pay.provider.example</span><span class="prov-mark">${L('Mock provider')}</span></div>
    <div class="prov-body"><span class="prov-k">${L('Pay Flicky')}</span><h2>${L(pl.name)}</h2>
      <div class="prov-line"><span>${L('{plan} × {children}', { plan: L(pl.name), children: kidsN(p.children) })}</span><span>${amt}</span></div>
      ${(p.credits || []).map(c => `<div class="prov-line"><span>${creditLine(c)}</span><span>−${money(c.amount, p.currency)}</span></div>`).join('')}
      <div class="prov-line prov-total"><span>${(p.credits || []).length ? L('Today') : L('Today, then monthly')}</span><span>${amt}</span></div>
      ${(p.credits || []).length ? `<div class="prov-line"><span>${L('Then monthly')}</span><span>${money(p.monthly, p.currency)}</span></div>` : ''}
      ${methods}
      <p class="prov-small">${L('The provider asks for your payment details on this page. Flicky never sees them, so this prototype has no card fields.')}</p>
      <p class="prov-small" role="alert" id="prov-err"></p>
      <button type="button" class="prov-btn" data-act="mockpay">${PMETHOD && PMETHOD !== 'card' ? L('Pay {amount} with {method} (mock)', { amount: amt, method: L(METHOD_NAME[PMETHOD] || PMETHOD) }) : L('Pay {amount} (mock)', { amount: amt })}</button>${decline}
      <a class="prov-cancel" href="#billing">${L('Cancel and go back to Flicky')}</a></div></section></div>`;
}

/* ---------- trial ending / ended ---------- */
function trialKid(k) {
  const r = D.recap?.[k.id] || {}, t = k.squad, nx = t ? nextOf(k) : null;
  const done = [
    [true, L('Set up with the family code and picked the {world} world', { world: L(WORLDN[r.world] || WORLDN.creatures) })],
    r.promised ? [true, L('Agreed to the 4 squad promises')] : null,
    r.puzzleXp ? [true, L('Warm-up puzzle solved (+{n} XP)', { n: r.puzzleXp })] : null,
    r.practice ? [true, L('Practice round with Flick: gave {n} reasons, changed one after hearing another view', { n: r.practice.reasons })] : null,
    [false, t && nx ? L('First squad session: {date} · {time}, {squad} squad', { date: fd(nx, { weekday: 'long', day: 'numeric', month: 'short' }), time: tm(nx), squad: esc(t.name) }) : L('We’re still finding a squad at a time that suits you')],
  ].filter(Boolean);
  return `<section class="card"><div class="row" style="margin-bottom:12px">${av(k.name, k.color)}<h2 class="grow">${esc(k.name)}</h2>${t ? `<span class="pill">${L('{name} squad', { name: esc(t.name) })}</span>` : ''}</div>
    <ul class="skills-list">${done.map(([ok, txt]) => `<li><i class="${ok ? 'ok' : 'grow-ic'}">${ok ? '✓' : '○'}</i><div>${txt}</div></li>`).join('')}</ul>
    ${r.bestReason ? `<p class="quote-big" style="margin-top:14px">“${esc(r.bestReason)}”</p><p class="note" style="margin-top:6px">${L('{name}’s best reason in practice', { name: esc(k.name) })}</p>` : ''}</section>`;
}
function trial() {
  const b = D.bill, ks = active(), n = names();
  if (b.status === 'ended') return `<div class="wrap">${backLink()}
    <div class="center-hero">${fl('idle', 90)}</div>
    <h1 style="text-align:center">${BL().title}</h1>
    <p class="lead-c">${b.endedFor ? '' : L('Nothing was charged. Thanks for trying Flicky.')}</p>
    <section class="card"><ul class="skills-list">
      <li><i class="ok">✓</i><div><b>${L('Nothing to pay, nothing renews')}</b><small>${b.hasMethod ? L('No payment is taken unless you choose a plan again.') : L('No card was ever saved.')}</small></div></li>
      <li><i class="grow-ic">○</i><div><b>${L('{names}’s profile is kept until {date}', { names: n, date: fd(b.keepUntil) })}</b><small>${L('So you can pick up where you left off. After that it’s deleted.')}</small></div></li>
    </ul></section>
    <div class="btn-col"><a class="btn btn-y btn-big" href="#plans">${L('Choose a plan')}</a><button type="button" class="btn" data-act="dltrial">${L('Download what they did')}</button><a class="link" href="#data">${L('Delete everything now')}</a></div></div>`;
  if (b.status !== 'trial') return `<div class="wrap">${backLink()}<section class="card">${pageHead(L('Your trial is over'), L('You’re on {plan}. This screen is what a parent sees as the free trial ends.', { plan: L(plan().name) }))}${F.mock ? `<div class="proto-bar"><button type="button" data-act="proto" data-s="trial">${L('Preview it (prototype)')}</button></div>` : ''}</section></div>`;
  return `<div class="wrap">${backLink()}
  <div class="center-hero">${fl('cheer', 90)}</div>
  <h1 style="text-align:center">${L('Your free trial is nearly over')}</h1>
  <p class="lead-c">${b.trialEnds ? L('It ends {day} at {time}. Here’s what {names} did. Then you choose; nothing is charged unless you do.', { day: rel(b.trialEnds), time: tm(b.trialEnds), names: n }) : L('It’s free until the day after your first session. Here’s what {names} did. Then you choose; nothing is charged unless you do.', { names: n })}</p>
  ${ks.map(trialKid).join('')}
  <h2 style="margin-top:6px">${L('What next?')}</h2>
  <div class="grid2">
    <section class="card choose"><span class="kicker">${L('Carry on')}</span><b class="pn">${L(plan().name)}</b><p class="note">${L('{amount} a month', { amount: money(total()) })} · ${kidsN(ks.length)} · ${L('cancel any time')}</p><a class="btn btn-y" href="#plans">${L('Choose a plan')}</a></section>
    <section class="card choose"><span class="kicker">${L('Let it end')}</span><b class="pn">${L('Nothing is charged')}</b><p class="note">${L('Profiles are kept for {n} days, then deleted.', { n: C.retention.trialDataDays })}</p><button type="button" class="btn" data-act="letend">${L('Let the trial end')}</button></section>
  </div>
  <p class="note" style="text-align:center">${L('No card is saved, so nothing renews by itself.')}</p></div>`;
}

/* ---------- cancel ---------- */
const REASONS = [N('Too expensive'), N('Not using it enough'), N('The times don’t suit us'), N('My child didn’t enjoy it'), N('Something else')];
let REASON = '';
function cancel() {
  const b = D.bill, n = names(), st = b.status, many = active().length > 1;
  if (st === 'trial') return `<div class="wrap">${backLink()}${pageHead(L('End your free trial?'))}
    <section class="card"><ul class="skills-list"><li><i class="ok">✓</i><div>${L('Nothing is charged, today or later.')}</div></li><li><i class="ok">✓</i><div>${many ? L('{names} stop joining sessions straight away.', { names: n }) : L('{names} stops joining sessions straight away.', { names: n })}</div></li><li><i class="ok">✓</i><div>${L('Profiles are kept for {n} days, until {date}, then deleted.', { n: C.retention.trialDataDays, date: fd(Date.now() + C.retention.trialDataDays * DAY) })}</div></li></ul></section>
    <div class="btn-row eq"><button type="button" class="btn" data-act="docancel">${L('End trial now')}</button><a class="btn" href="#billing">${L('Keep my trial')}</a></div></div>`;
  if (!['active', 'paused', 'past_due'].includes(st)) return `<div class="wrap">${backLink()}${pageHead(L('Nothing to cancel'), L('There’s no paid plan running right now.'))}</div>`;
  const end = st === 'active' ? b.nextPay : Date.now();
  return `<div class="wrap">${backLink()}${pageHead(L('Cancel your plan'), L('Here’s exactly what happens.'))}
  <section class="card"><ul class="skills-list">
    <li><i class="ok">✓</i><div>${st === 'active' ? (many ? L('{names} keep their places and sessions until {date}.', { names: n, date: fd(end) }) : L('{names} keeps their place and sessions until {date}.', { names: n, date: fd(end) })) : L('Sessions stop today.')}</div></li>
    <li><i class="ok">✓</i><div>${L('After that their place in the squad can go to another child. If you come back, we find a time again.')}</div></li>
    <li><i class="ok">✓</i><div>${L('No more payments. Nothing is charged today.')}</div></li>
    <li><i class="ok">✓</i><div>${L('Reports, scores and Ladder steps are kept for {n} days, until {date}. Then they’re deleted.', { n: C.retention.cancelledDataDays, date: fd(end + C.retention.cancelledDataDays * DAY) })}</div></li>
    <li><i class="ok">✓</i><div>${L('Paid in the last {n} days? You can also ask for a refund.', { n: C.refunds.windowDays })} <a class="link" href="#refund">${L('Ask for a refund')}</a></div></li>
  </ul></section>
  <section class="card"><h2 style="margin-bottom:4px">${L('Why are you leaving?')}</h2><p class="note" style="margin-bottom:10px">${L('Optional. It helps us improve.')}</p>
    <div class="chips2" role="radiogroup" aria-label="${L('Reason')}">${REASONS.map(r => `<button type="button" role="radio" aria-checked="${REASON === r}" data-act="reason" data-v="${esc(r)}">${L(r)}</button>`).join('')}</div>
    <label class="field" style="margin-top:12px">${L('Anything else? (optional)')}<textarea id="why" maxlength="${C.limits.cancelReasonMax}"></textarea></label></section>
  ${st === 'active' ? `<div class="lock-note">⏸️ <span>${L('Just need a break?')} <a class="link" href="#pause">${L('Pause instead')}</a>. ${L('No payments while paused.')}</span></div>` : ''}
  <div class="btn-row eq"><button type="button" class="btn" data-act="docancel">${L('Cancel plan')}</button><a class="btn" href="#billing">${L('Keep my plan')}</a></div></div>`;
}

/* ---------- refund ---------- */
const RREASONS = [['not_for_us', N('It isn’t right for my child')], ['times', N('The times don’t suit us')], ['charged_wrong', N('I was charged by mistake')], ['other', N('Something else')]];
let RINV = null, RREASON = 'not_for_us';
function refund() {
  const R = C.refunds, list = D.inv.filter(x => x.refundable);
  if (!list.length) return `<div class="wrap">${backLink()}${pageHead(L('Ask for a refund'), L('There’s no payment from the last {n} days to refund.', { n: R.windowDays }))}<p class="note">${L('Questions about a payment? Write to {email}.', { email: `<a class="link" href="mailto:${esc(C.contact.help)}">${esc(C.contact.help)}</a>` })}</p></div>`;
  if (!list.some(x => x.id === RINV)) RINV = list[0].id;
  const x = list.find(i => i.id === RINV), covers = x.period && x.period.from <= Date.now() && x.period.to > Date.now();
  return `<div class="wrap">${backLink()}${pageHead(L('Ask for a refund'), L('You can ask for your money back within {n} days of a payment.', { n: R.windowDays }))}
  <div class="slots" role="radiogroup" aria-label="${L('Payment')}">${list.map(i => `<button type="button" class="slot" role="radio" aria-checked="${i.id === RINV}" data-act="rinv" data-id="${esc(i.id)}"><span class="radio" aria-hidden="true"></span><span class="grow"><span class="when">${money(i.amount, i.currency)}</span><small>${L('Paid on {date}', { date: fd(i.date) })} · <bdi dir="ltr">${esc(i.ref)}</bdi></small></span></button>`).join('')}</div>
  <section class="card"><h2 style="margin-bottom:8px">${L('What happens')}</h2><ul class="skills-list">
    <li><i class="ok">✓</i><div>${R.firstPaymentAuto ? L('Your first payment, or your first refund this year: refunded straight away.') : L('A person at Flicky checks each request.')}</div></li>
    <li><i class="grow-ic">○</i><div>${L('Otherwise a person in our finance team decides within {n} days and emails you.', { n: C.privacy.answerDays })}</div></li>
    ${covers ? `<li><i class="grow-ic">!</i><div><b>${L('This payment covers this month, so sessions stop as soon as it’s refunded.')}</b></div></li>` : ''}
    <li><i class="ok">✓</i><div>${L('The money goes back to the card you paid with. Banks take {min} to {max} days to show it.', { min: fmt.number(R.bankDays?.[0] ?? 5), max: fmt.number(R.bankDays?.[1] ?? 10) })}</div></li>
  </ul></section>
  <section class="card"><label class="field">${L('Why? (optional)')}<select id="rwhy">${RREASONS.map(([v, t]) => `<option value="${v}" ${RREASON === v ? 'selected' : ''}>${L(t)}</option>`).join('')}</select></label>
    <label class="field" style="margin-top:12px">${L('Anything else? (optional)')}<textarea id="rtext" maxlength="${R.reasonMax}"></textarea></label></section>
  <div class="btn-row eq"><button type="button" class="btn btn-y" data-act="dorefund">${L('Ask for {amount} back', { amount: money(x.amount, x.currency) })}</button><a class="btn" href="#billing">${L('Not now')}</a></div></div>`;
}

/* ---------- pause ---------- */
let PDAYS = null;
function pause() {
  const st = D.bill.status;
  if (st !== 'active') return `<div class="wrap">${backLink()}${pageHead(L('Pause your plan'), st === 'trial' ? L('Your free trial ends by itself, so there’s nothing to pause.') : L('Pausing is for a running paid plan.'))}</div>`;
  const opts = C.pauseOptions; if (!opts.includes(PDAYS)) PDAYS = opts[Math.min(1, opts.length - 1)];
  const until = Date.now() + PDAYS * DAY, many = active().length > 1;
  return `<div class="wrap">${backLink()}${pageHead(L('Pause your plan'), L('For holidays, exams or a busy month.'))}
  <div class="slots" role="radiogroup" aria-label="${L('How long')}">${opts.map(d => `<button type="button" class="slot" role="radio" aria-checked="${PDAYS === d}" data-act="plen" data-d="${d}"><span class="radio" aria-hidden="true"></span><span class="grow"><span class="when">${pauseLabel(d)}</span><small>${L('Back on {date}', { date: fd(Date.now() + d * DAY, { weekday: 'long', day: 'numeric', month: 'long' }) })}</small></span></button>`).join('')}</div>
  <section class="card"><ul class="skills-list">
    <li><i class="ok">✓</i><div>${L('No payments while paused.')}</div></li>
    <li><i class="ok">✓</i><div>${many ? L('{names} keep their places in the squad.', { names: names() }) : L('{names} keeps their place in the squad.', { names: names() })}</div></li>
    <li><i class="ok">✓</i><div>${L('We email you {n} days before it restarts. Resume early or cancel any time.', { n: fmt.number(C.billing?.pauseReminderDays ?? 7) })}</div></li>
  </ul></section>
  <div class="btn-row eq"><button type="button" class="btn btn-y" data-act="dopause">${L('Pause until {date}', { date: fd(until) })}</button><a class="btn" href="#billing">${L('Not now')}</a></div></div>`;
}

/* ---------- children and family code ---------- */
const pendingFor = id => D.reqs.find(r => r.type === 'delete' && r.status === 'scheduled' && (r.scope === 'family' || r.childId === id));
function children() {
  const ks = kids(), pl = plan(), code = D.code;
  return `<div class="wrap wide">${pageHead(L('Children and family code'))}
  <section class="card hero"><h2 style="margin-bottom:6px">${L('Children')}</h2>
    <div class="r-list">${ks.map(k => { const p = pendingFor(k.id); return `<div class="plan-row">${av(k.name, k.color)}<span class="grow"><b>${esc(k.name)}</b> · ${L('age {n}', { n: fmt.number(k.age) })}<br><span class="note">${p ? L('Will be deleted on {date}', { date: fd(p.executeAt) }) : `${k.squad ? `${L('{name} squad', { name: esc(k.squad.name) })} · ` : ''}${when(k)}`}</span></span>${p ? `<button type="button" class="btn btn-sm" data-act="undodel" data-id="${esc(p.id)}">${L('Undo')}</button>` : `<button type="button" class="btn btn-sm" data-act="edit" data-id="${esc(k.id)}">${L('Correct details')}</button><button type="button" class="btn btn-sm" data-act="rmkid" data-id="${esc(k.id)}">${L('Remove')}</button>`}</div>`; }).join('')}</div>
    ${ks.length < C.limits.childrenPerFamily && !D.bill.deletion ? `<a class="btn btn-sm" style="margin-top:12px" href="../onboarding/?add=1">+ ${L('Add a child')}</a>` : `<p class="note" style="margin-top:12px">${L('Up to {n} children per family.', { n: C.limits.childrenPerFamily })}</p>`}
    <p class="note" style="margin-top:12px">${active().length ? `${perChild()}. ${L('Each child pays the price of their kind of squad.')}` : L('Each child is {price} a month on {plan}.', { price: F.price(D.bill.plan), plan: L(pl.name) })}</p></section>
  <section class="card"><span class="kicker">${L('Family code')}</span>
    ${code ? `<div class="code-big" dir="ltr" aria-label="${L('Family code {code}', { code: code.split('').join(' ') })}"><span>${esc(code.slice(0, 3))}</span><span>${esc(code.slice(3))}</span></div>`
      : `<div class="code-big" dir="ltr" aria-label="${L('Family code hidden')}"><span aria-hidden="true">•••</span><span aria-hidden="true">•••</span></div><p class="note">${L('Hidden, in case someone else uses this device.')}</p>`}
    <ol class="steps-how"><li>${L('On {names}’s tablet or computer, open {link}', { names: names(), link: `<bdi dir="ltr">${esc(C.links.kids)}</bdi>` })}</li><li>${L('Type the family code')}</li><li>${L('Tap their name')}</li></ol>
    <div class="btn-row">${code ? `<button type="button" class="btn btn-sm" data-act="copy">${L('Copy code')}</button><button type="button" class="btn btn-sm" data-act="hidecode">${L('Hide code')}</button>` : `<button type="button" class="btn btn-sm btn-y" data-act="showcode">${L('Show code')}</button>`}<button type="button" class="btn btn-sm" data-act="regen">${L('Make a new code')}</button></div>
    <p class="note" style="margin-top:10px">${L('Keep it in the family. If your child forgets it, they’re told to ask you.')}</p></section></div>`;
}

/* ---------- your data: consent, what we store, export, deletion ---------- */
let DKID = null;
function data() {
  const ks = kids(), cs = D.consents, P = C.privacy;
  if (!ks.some(k => k.id === DKID)) DKID = ks[0]?.id;
  const k = ks.find(x => x.id === DKID), st = D.store[DKID];
  const consentNow = cs.list.find(c => c.status === 'active');
  const renew = cs.needsRenewal ? `<section class="card banner b-y" role="status"><span class="em" aria-hidden="true">✍️</span><div class="grow"><b>${L('Our policy changed. Please read it and agree again.')}</b><p class="note">${L('Version {v}: {changes}', { v: esc(cs.currentVersion), changes: esc(fmt.list((cs.changes || []).map(x => L(x)))) })}</p></div><button type="button" class="btn btn-sm btn-y" data-act="renew">${L('Review and agree')}</button></section>` : '';
  const sched = D.reqs.filter(r => r.type === 'delete' && r.status === 'scheduled');
  const nameOf = id => esc(ks.find(x => x.id === id)?.name || '');
  return `<div class="wrap wide">${pageHead(L('Your family’s data'), L('What we keep, what you agreed to, and your rights.'))}
  ${renew}
  ${sched.map(r => `<section class="card banner b-c" role="status"><span class="em" aria-hidden="true">🗑️</span><div class="grow"><b>${r.scope === 'family' ? L('Your account will be deleted on {date}', { date: fd(r.executeAt, { weekday: 'long', day: 'numeric', month: 'long' }) }) : L('{name}’s data will be deleted on {date}', { name: nameOf(r.childId), date: fd(r.executeAt, { weekday: 'long', day: 'numeric', month: 'long' }) })}</b><p class="note">${r.reason === 'consent_withdrawn' ? L('You withdrew consent.') : L('You asked us to delete it.')} ${L('You can undo it until then.')}</p></div><button type="button" class="btn btn-sm" data-act="undodel" data-id="${esc(r.id)}">${L('Undo')}</button>${F.mock ? `<button type="button" class="btn btn-sm" data-act="runnow" data-id="${esc(r.id)}">${L('Run it now (prototype)')}</button>` : ''}</section>`).join('')}
  ${k ? `<section class="card hero"><div class="card-top"><h2>${L('What we store about {name}', { name: esc(k.name) })}</h2></div>
    ${ks.length > 1 ? `<div class="chips2" role="radiogroup" aria-label="${L('Choose a child')}" style="margin-bottom:10px">${ks.map(x => `<button type="button" role="radio" aria-checked="${x.id === DKID}" data-act="dkid" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>` : ''}
    ${st ? `<div class="r-list">${st.sections.map(s => `<div class="plan-row"><span class="grow"><b>${L(SECTION[s.key]?.[0] || s.key)}</b>${s.count != null ? ` · ${fmt.number(s.count)}` : ''}<br><span class="note">${L(SECTION[s.key]?.[1] || '')}</span></span><span class="note">${keepTxt(s.keep)}</span></div>`).join('')}</div>
    <p class="note" style="margin-top:10px">${L('Other children see {name}’s first name and avatar only. Never their age, surname or photo.', { name: esc(k.name) })}</p>` : `<p class="note">${L('Loading…')}</p>`}
    <div class="btn-row"><button type="button" class="btn btn-sm" data-act="edit" data-id="${esc(k.id)}">${L('Correct {name}’s details', { name: esc(k.name) })}</button></div></section>` : ''}
  <div class="grid2">
  <section class="card"><h2 style="margin-bottom:8px">${L('Your consent')}</h2>
    ${consentNow ? `<p><b>${L('Policy version {v}, agreed on {date}', { v: esc(consentNow.version), date: fd(consentNow.at, { day: 'numeric', month: 'long', year: 'numeric' }) })}</b></p><p class="note">${L(METHOD[consentNow.method] || consentNow.method)}</p>
    <ul class="skills-list" style="margin-top:10px">${consentNow.agreed.map(i => `<li><i class="ok">✓</i><div>${L(ITEM[i] || i)}</div></li>`).join('')}</ul>` : `<p class="note">${L('No consent on record.')}</p>`}
    ${cs.list.length > 1 ? `<details style="margin-top:10px"><summary>${L('Earlier records')}</summary><ul class="skills-list" style="margin-top:8px">${cs.list.slice(1).map(c => `<li><i class="grow-ic">○</i><div>${L('Version {v} · {date}', { v: esc(c.version), date: fd(c.at, { day: 'numeric', month: 'short', year: 'numeric' }) })}<small>${c.status === 'withdrawn' ? L('Withdrawn') : L('Replaced by a newer one')}</small></div></li>`).join('')}</ul></details>` : ''}
    <div class="btn-row"><a class="btn btn-sm" href="../about/privacy.html" target="_blank" rel="noopener">${L('Read the policy')} <span class="flip-rtl" aria-hidden="true">↗</span></a>${active().length ? `<button type="button" class="btn btn-sm" data-act="withdraw">${L('Withdraw consent')}</button>` : ''}</div></section>
  <section class="card"><h2 style="margin-bottom:8px">${L('Get a copy')}</h2><p class="note" style="margin-bottom:10px">${L('One file with everything we keep about your family: your details, each child’s profile, scores, reports, attendance, safety reports about your child, messages, consent records, invoices and requests.')}</p>
    <p class="note">${L('It never holds another child’s name or words, your family code, or card details (we don’t have them).')}</p>
    <div class="btn-row"><button type="button" class="btn btn-sm btn-y" data-act="export">${L('Download my data')}</button></div></section></div>
  <section class="card"><h2 style="margin-bottom:8px">${L('Delete your account')}</h2>
    <ul class="skills-list"><li><i class="grow-ic">1</i><div>${L('Everything stops at once: no sessions, no payments.')}</div></li>
      <li><i class="grow-ic">2</i><div>${L('For {n} days you can change your mind and undo it.', { n: P.coolingOffDays })}</div></li>
      <li><i class="grow-ic">3</i><div>${L('Then we delete your account, your children’s profiles, scores, reports and messages. This can’t be undone.')}</div></li>
      <li><i class="grow-ic">4</i><div>${L('We keep invoices for {n} years without your name, because tax law says so, and safety reports for {m} years without your child’s words.', { n: P.financeYears, m: P.safetyYears })}</div></li></ul>
    <div class="btn-row"><button type="button" class="btn btn-sm" data-act="delfamily" style="color:var(--coral)" ${D.bill.deletion ? 'disabled' : ''}>${L('Delete our account')}</button></div></section>
  <section class="card"><h2 style="margin-bottom:8px">${L('Your rights')}</h2>
    <p class="note">${L('You can see, correct, download or delete your child’s data, and withdraw consent, at any time. We answer any other request within {n} days.', { n: P.answerDays })}</p>
    <p style="margin-top:8px">${L('Our privacy lead: {email}', { email: `<a class="link" href="mailto:${esc(C.contact.privacy)}">${esc(C.contact.privacy)}</a>` })}</p>
    <div class="btn-row"><a class="btn btn-sm" href="../about/privacy.html#rights" target="_blank" rel="noopener">${L('Your rights in full')} <span class="flip-rtl" aria-hidden="true">↗</span></a></div>
    ${D.reqs.length ? `<details style="margin-top:12px"><summary>${L('Your requests')}</summary><div class="r-list">${D.reqs.map(r => `<div class="r-item"><span class="grow"><b>${r.type === 'export' ? L('Download') : r.scope === 'child' ? L('Delete {name}', { name: nameOf(r.childId) || L('a child') }) : L('Delete the account')}</b><br><small class="note">${fd(r.at, { day: 'numeric', month: 'short', year: 'numeric' })} · ${{ done: L('Done'), scheduled: L('Scheduled'), cancelled: L('Undone'), open: L('Open') }[r.status] || esc(r.status)}</small></span></div>`).join('')}</div></details>` : ''}</section></div>`;
}

/* ---------- account details ---------- */
function details() {
  const me = D.me, nt = me.notify || {};
  let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) { zones = [tz()]; }
  if (!zones.includes(tz())) zones.unshift(tz());
  const sw = (k, label, sub, locked) => `<div class="set-row"><div class="grow"><b>${label}</b><small>${sub}</small></div><button type="button" class="switch" role="switch" aria-checked="${locked ? true : !!nt[k]}" aria-label="${label}" ${locked ? 'disabled style="opacity:.6"' : `data-act="notif" data-k="${k}"`}></button></div>`;
  const SSO = ['Google', 'Apple'].filter(p => C.features?.[`sso${p}`]);
  return `<div class="wrap wide">${pageHead(L('Account'))}
  <section class="card hero"><h2 style="margin-bottom:12px">${L('You')}</h2>
    <form class="form" id="f-me" novalidate>
      <div class="grid2"><label class="field">${L('First name')}<input name="first" maxlength="40" autocomplete="given-name" value="${esc(me.firstName)}"></label>
      <label class="field">${L('Last name (optional)')}<input name="last" maxlength="40" autocomplete="family-name" value="${esc(me.lastName || '')}"></label></div>
      <label class="field">${L('Email')}<input name="email" type="email" maxlength="80" autocomplete="email" dir="ltr" value="${esc(me.email)}"><small>${me.pendingEmail && me.pendingEmail !== me.email ? L('Waiting for you to confirm {new}. Until then we use {old}.', { new: `<bdi>${esc(me.pendingEmail)}</bdi>`, old: `<bdi>${esc(me.email)}</bdi>` }) : L('If you change it, we send a link to the new address to confirm.')}</small></label>
      <p class="err" id="err" role="alert"></p>
      <button class="btn btn-y" type="submit" style="align-self:flex-start">${L('Save')}</button></form></section>
  <div class="grid2">
  <section class="card"><h2 style="margin-bottom:12px">${L('Time and language')}</h2>
    <label class="field">${L('Time zone')}<select id="tz" dir="ltr">${zones.map(z => `<option ${z === tz() ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select><small>${L('Session times are shown in this zone.')}</small></label>
    <div class="set-row" style="margin-top:8px"><div class="grow"><b>${L('Language')}</b><small>${L('For the app and our emails')}</small></div><span data-lang-slot></span></div></section>
  <section class="card"><h2 style="margin-bottom:4px">${L('How you sign in')}</h2>
    <div class="set-row"><div class="grow"><b>${L('Email link')}</b><small dir="ltr">${esc(me.email)}</small></div><span class="pill pill-g">${L('On')}</span></div>
    ${SSO.map(p => `<div class="set-row"><div class="grow"><b>${p}</b><small>${L('Not connected')}</small></div><button type="button" class="switch" role="switch" aria-checked="false" aria-label="${L('Sign in with {provider}', { provider: p })}" data-act="sso"></button></div>`).join('')}
    <p class="note" style="margin-top:8px">${L('There are no passwords. Children use the family code. Before payments, the family code, downloads or deleting, we email you a code to check it’s you.')}</p></section></div>
  <section class="card"><h2 style="margin-bottom:4px">${L('Notifications')}</h2>
    ${sw('reports', L('Weekly report is ready'), L('{day} at {time}, by email and in the app', { day: fmt.date(Date.UTC(2024, 0, 7 + (C.season?.reportDay ?? 6), 12), { weekday: 'long', timeZone: 'UTC' }), time: fmt.clock(Date.UTC(2024, 0, 7, C.notify.reportHour), 'UTC') }))}
    ${sw('reminders', L('Session reminders'), L('{n} minutes before each session', { n: fmt.number(C.notify?.reminderMinutes ?? 30) }))}
    ${sw('news', L('Ideas to try at home'), (C.notify?.newsPerMonth ?? 1) === 1 ? L('One short email a month') : L('{n} short emails a month', { n: fmt.number(C.notify.newsPerMonth) }))}
    ${sw('billing', L('Trial and billing'), L('Always on. We tell you before anything is charged.'), true)}
    ${sw('safety', L('Safety alerts'), L('Always on. We always tell you if something happens.'), true)}</section>
  ${prefsCard()}
  <section class="card"><h2 style="margin-bottom:8px">${L('Your data')}</h2><p class="note" style="margin-bottom:12px">${L('See what we keep, get a copy, correct it or delete it, and manage consent.')}</p>
    <div class="btn-row"><a class="btn btn-sm" href="#data">${L('Your family’s data')}</a><button type="button" class="btn btn-sm" data-act="signout">${L('Sign out')}</button></div></section></div>`;
}

/* Values pack and prayer times (Phase 6). Used for matching; changing them doesn't move a child who already has a squad. */
function prefsCard() {
  const p = D.prefs; if (!p || (PACKS.length < 2 && !p.prayerTimes)) return '';
  return `<section class="card"><h2 style="margin-bottom:4px">${L('Squad choices')}</h2><p class="note" style="margin-bottom:10px">${L('Used when we choose a squad or a new time. Children already in a squad stay where they are.')}</p>
    ${PACKS.length > 1 ? `<div class="slots" role="radiogroup" aria-label="${L('Squad values')}">${PACKS.map(k => `<button type="button" class="slot" role="radio" aria-checked="${p.valuesPack === k.id}" data-act="prefpack" data-v="${esc(k.id)}"><span class="radio" aria-hidden="true"></span><span class="grow"><span class="when" style="font-size:16px">${k.em ? `${esc(k.em)} ` : ''}${esc(L(k.name))}</span><small>${PACK_ABOUT[k.id] ? L(PACK_ABOUT[k.id]) : esc(k.about || '')}</small></span></button>`).join('')}</div>` : ''}
    ${p.prayerTimes ? `<div class="set-row" style="margin-top:8px"><div class="grow"><b>${L('Avoid prayer times')}</b><small>${L('Only offer session times that don’t meet a prayer time.')}</small></div><button type="button" class="switch" role="switch" aria-checked="${!!p.avoidPrayer}" aria-label="${L('Avoid prayer times')}" data-act="prefprayer"></button></div>` : ''}</section>`;
}
/* ---------- actions ---------- */
const ACT = {};
ACT.prefpack = el => act(() => F.api.family.updatePrefs({ valuesPack: el.dataset.v }), () => toast(L('Saved')));
ACT.prefprayer = () => act(() => F.api.family.updatePrefs({ avoidPrayer: !D.prefs.avoidPrayer }), () => toast(L('Saved')));
ACT.psel = el => { PSEL = el.dataset.p; render(); };
ACT.switch = () => {
  const to = plan(PSEL);
  openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">🔁</span>', L('Switch to {plan}?', { plan: L(to.name) })) + `<p>${L('From {date} you pay {to} a month instead of {from}. Nothing is charged today.', { date: fd(D.bill.nextPay || D.bill.pausedUntil), to: money(total(PSEL)), from: money(total()) })}</p>
    <p class="note">${L('New sessions: {how}, {len}.', { how: modeTxt(to), len: lenTxt(to) })} ${leadTxt(to)}. ${L('If the squad changes, we show you the new one before it starts.')}</p>
    <div class="btn-row eq"><button type="button" class="btn btn-y" data-act="switchok" autofocus>${L('Switch plan')}</button><button type="button" class="btn" data-close>${L('Keep my plan')}</button></div>`);
};
ACT.switchok = () => act(() => F.api.billing.choosePlan(PSEL), () => { location.hash = '#billing'; toast(L('Switching to {plan} on {date}', { plan: L(plan(PSEL).name), date: fd(D.bill.pendingPlan?.from || D.bill.nextPay) })); }, 'billing');
ACT.undoswitch = () => act(() => F.api.billing.choosePlan(D.bill.plan), () => toast(L('Saved')), 'billing');
let CKEY = null;
ACT.checkout = async () => {
  CKEY = CKEY || ikey();
  try { const r = await F.acct.guard('billing', () => F.api.billing.checkout(PSEL || D.bill.plan, { idempotencyKey: CKEY })); CKEY = null; location.href = r.providerUrl; } catch (e) { oops(e); }
};
ACT.manage = async () => { try { const r = await F.acct.guard('billing', () => F.api.billing.manageMethod()); location.href = r.providerUrl; } catch (e) { oops(e); } };
ACT.retry = () => act(() => F.api.billing.retryPayment(), r => toast(r?.paid ? L('Paid. Thank you! Sessions carry on.') : L('Saved')), 'billing');
let PMETHOD = null;
ACT.pmethod = el => { PMETHOD = el.dataset.v; render(); $(`[data-act=pmethod][data-v="${PMETHOD}"]`)?.focus(); };
ACT.setup = async () => { try { const r = await F.acct.guard('billing', () => F.api.billing.checkout(D.bill.plan, { idempotencyKey: CKEY ||= ikey() })); CKEY = null; location.href = r.providerUrl; } catch (e) { oops(e); } };
ACT.giftrefund = el => act(() => F.api.gifts.refund(el.dataset.id), () => toast(L('Refunded. The code no longer works.')), 'billing');
ACT.mockpay = () => {
  const mode = D.prov?.mode;
  act(() => F.api.billing.confirmMockPayment({ method: PMETHOD || 'card' }), r => {
    PSEL = null; D.prov = undefined; PMETHOD = null; location.hash = '#billing';
    if (mode === 'setup') { toast(L('Payment method saved. Nothing was charged.')); return; }
    if (mode === 'pay' && r.paid) { confetti(); toast(L('You’re all set. Receipt sent to {email}', { email: D.me.email })); } else toast(L('Payment method updated with the provider (prototype)'));
  });
};
ACT.mockdecline = async () => {
  try {
    const r = await F.api.billing.confirmMockPayment({ outcome: 'decline', method: PMETHOD || 'card' });
    if (D.prov?.mode === 'manage') { D.prov = undefined; await load(); location.hash = '#billing'; toast(L('Saved a card that will be declined (prototype)')); return; }
    if (r.declined) $('#prov-err').textContent = L('Your card was declined. Nothing was charged. Try another card.');
  } catch (e) { oops(e); }
};
ACT.inv = async el => { try { const x = D.inv.find(i => i.id === el.dataset.id), text = await F.api.billing.invoiceText(el.dataset.id); dl(L('flicky-invoice-{ref}.txt', { ref: x?.ref || el.dataset.id }), text); toast(L('Invoice downloaded')); } catch (e) { oops(e); } };
ACT.rinv = el => { RINV = el.dataset.id; render(); };
ACT.dorefund = () => {
  const reason = $('#rwhy')?.value || '', text = ($('#rtext')?.value || '').slice(0, C.refunds.reasonMax);
  act(() => F.api.billing.requestRefund({ invoiceId: RINV, reason, text }), r => {
    RINV = null; location.hash = '#billing';
    toast(r.refund.status === 'approved' ? (r.refund.endsAccess ? L('Refunded. Sessions have stopped. The money is on its way back to your card.') : L('Refunded. The money is on its way back to your card.')) : L('Sent. A person in our finance team will email you within {n} days.', { n: C.privacy.answerDays }));
  }, 'billing');
};
ACT.letend = () => openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">🌙</span>', L('Let the trial end?')) + `<p>${L('Nothing is charged. {names} won’t join sessions after the trial. We keep their profile for {n} days in case you change your mind, then delete it.', { names: names(), n: C.retention.trialDataDays })}</p><div class="btn-row eq"><button type="button" class="btn" data-act="endok">${L('Let it end')}</button><button type="button" class="btn btn-y" data-close autofocus>${L('Not yet')}</button></div>`);
ACT.endok = () => act(() => F.api.billing.endTrial(), () => { location.hash = '#trial'; toast(L('Your trial has ended. Nothing was charged.')); });
ACT.dltrial = () => {
  const lines = [L('Flicky free trial (prototype, made-up data)'), '', ...kids().map(k => { const r = D.recap?.[k.id]; return r?.bestReason ? L('{name}: practice round with Flick. Best reason: “{reason}”', { name: k.name, reason: r.bestReason }) : L('{name}: practice round with Flick.', { name: k.name }); })];
  dl(L('flicky-trial.txt'), lines.join('\n')); toast(L('Downloaded'));
};
ACT.reason = el => { REASON = REASON === el.dataset.v ? '' : el.dataset.v; el.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === REASON)); };
ACT.docancel = () => {
  if (D.bill.status === 'trial') return act(() => F.api.billing.endTrial(), () => { location.hash = '#billing'; toast(L('Trial ended. Nothing was charged.')); });
  const text = ($('#why')?.value || '').slice(0, C.limits.cancelReasonMax);
  act(() => F.api.billing.cancel({ reason: REASON, text }), () => { REASON = ''; location.hash = '#billing'; toast(L('Cancelled. Sessions continue until {date}.', { date: fd(D.bill.accessUntil) })); }, 'billing');
};
ACT.plen = el => { PDAYS = +el.dataset.d; render(); };
ACT.dopause = () => act(() => F.api.billing.pause(PDAYS), () => { location.hash = '#billing'; toast(L('Paused until {date}', { date: fd(D.bill.pausedUntil) })); }, 'billing');
ACT.resume = () => { const was = D.bill.status; act(() => F.api.billing.resume(), () => { if (location.hash === '#plans') location.hash = '#billing'; toast(was === 'cancelled' ? L('Cancellation undone. Nothing changes.') : L('Welcome back! Sessions are on again.')); }, 'billing'); };
ACT.edit = el => {
  const k = kids().find(x => x.id === el.dataset.id); if (!k) return;
  openSheet(sheetHead(av(k.name, k.color), L('Correct {name}’s details', { name: esc(k.name) })) + `<form class="form" id="f-correct" data-id="${esc(k.id)}" novalidate>
    <label class="field">${L('First name')}<input name="first" maxlength="${C.limits.childNameMax}" autocomplete="off" value="${esc(k.name)}" autofocus></label>
    <label class="field">${L('Age')}<select name="age">${AGES.map(a => `<option value="${a}" ${a === +k.age ? 'selected' : ''}>${fmt.number(a)}</option>`).join('')}</select><small>${L('Flicky is for ages {min} to {max}.', { min: fmt.number(AGES[0]), max: fmt.number(AGES.at(-1)) })}</small></label>
    ${D.prefs?.singleGender ? `<label class="field">${L('Squad type')}<select name="tg"><option value="">${L('Mixed: boys and girls')}</option>${Object.keys(KIND).filter(x => (C.singleGender?.options || []).includes(x)).map(x => `<option value="${x}" ${D.prefs.squadGender?.[k.id] === x ? 'selected' : ''}>${L(KIND[x])}</option>`).join('')}</select><small>${L('Only used to choose a squad. Never shown to other families.')}</small></label>` : ''}
    <p class="note">${L('Other children see the first name and avatar only, never a surname. A new age group means a new squad; we’ll help you pick a time.')}</p>
    <p class="err" id="rerr" role="alert"></p><div class="btn-row eq"><button class="btn btn-y" type="submit">${L('Save')}</button><button type="button" class="btn" data-close>${L('Not now')}</button></div></form>`);
};
ACT.rmkid = el => {
  const k = kids().find(x => x.id === el.dataset.id); if (!k) return;
  const only = active().length === 1;
  openSheet(sheetHead(av(k.name, k.color), L('Remove {name}?', { name: esc(k.name) })) + `<ul class="skills-list">
    <li><i class="grow-ic">1</i><div>${L('{name} stops at once: no sessions, and they leave {where}.', { name: esc(k.name), where: k.squad ? L('{name} squad', { name: esc(k.squad.name) }) : L('the waiting list') })}</div></li>
    <li><i class="grow-ic">2</i><div>${L('After {n} days we delete their profile, scores and reports. Until then you can undo it.', { n: C.privacy.coolingOffDays })}</div></li>
    ${['active', 'paused'].includes(D.bill.status) && !only ? `<li><i class="grow-ic">3</i><div>${L('Your plan goes from {from} to {to} a month, from your next payment.', { from: money(total()), to: money(total() - price(kidPlan(k))) })}</div></li>` : ''}
    ${only ? `<li><i class="grow-ic">!</i><div><b>${L('{name} is your only child here, so this deletes your account too.', { name: esc(k.name) })}</b></div></li>` : ''}</ul>
    <div class="btn-row eq"><button type="button" class="btn" data-act="rmok" data-id="${esc(k.id)}" style="color:var(--coral)">${L('Remove {name}', { name: esc(k.name) })}</button><button type="button" class="btn btn-y" data-close autofocus>${L('Keep {name}', { name: esc(k.name) })}</button></div>`);
};
ACT.rmok = el => { const k = kids().find(x => x.id === el.dataset.id), only = active().length === 1; act(() => F.api.family.scheduleDeletion(only ? { scope: 'family' } : { scope: 'child', childId: el.dataset.id }), r => toast(L('{name} will be deleted on {date}. You can undo it until then.', { name: k?.name || '', date: fd(r.executeAt) })), 'delete'); };
ACT.undodel = el => act(() => F.api.family.cancelDeletion(el.dataset.id), r => toast(r.waitingList ? L('Undone. Their old place was taken, so we’ve put your child on the waiting list.') : L('Undone. Nothing will be deleted.')));
ACT.runnow = el => { F.mock.runDeletionNow(el.dataset.id); location.reload(); };
ACT.showcode = async () => { try { D.code = (await F.acct.guard('code', () => F.api.family.revealCode())).code; render(); $('[data-act=copy]')?.focus(); } catch (e) { oops(e); } };
ACT.hidecode = () => { D.code = null; render(); $('[data-act=showcode]')?.focus(); };
ACT.copy = async () => { try { await navigator.clipboard.writeText(D.code); } catch (e) { /* clipboard may be blocked */ } toast(L('Code copied')); };
ACT.regen = () => openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">🔑</span>', L('Make a new family code?')) + `<p>${L('The old code stops working straight away. {names} will need the new code next time they sign in.', { names: names() })}</p><p class="note">${L('Anyone signed in right now stays signed in.')}</p><div class="btn-row eq"><button type="button" class="btn btn-y" data-act="regenok">${L('Make a new code')}</button><button type="button" class="btn" data-close autofocus>${L('Keep this code')}</button></div>`);
ACT.regenok = () => act(() => F.api.family.rotateCode(), r => { D.code = r.code; toast(L('New code made. Tell {names}.', { names: kids().map(k => k.name).join(', ') })); }, 'code');
ACT.dkid = async el => { DKID = el.dataset.id; await loadStore(); render(); };
const consentForm = (title, btn) => `<form class="form" id="f-consent" novalidate><p>${title}</p>
  <fieldset class="agree-list" style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:10px"><legend class="note" style="margin-bottom:6px">${L('Tick each one:')}</legend>${(C.consent.items || []).map(i => `<label class="row" style="font-weight:800;align-items:flex-start;gap:10px"><input type="checkbox" name="item" value="${esc(i)}" style="width:22px;height:22px;flex:none;margin-top:2px">${L(ITEM[i] || i)}</label>`).join('')}</fieldset>
  <p><a class="link" href="../about/privacy.html" target="_blank" rel="noopener">${L('Read the policy, version {v}', { v: esc(C.policy.version) })} <span class="flip-rtl" aria-hidden="true">↗</span></a></p>
  <p class="err" id="cerr" role="alert"></p><button class="btn btn-y" type="submit">${btn}</button></form>`;
ACT.renew = () => openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">✍️</span>', L('Agree to version {v}', { v: esc(C.policy.version) })) + `<p><b>${L('What changed')}</b></p><ul class="skills-list" style="margin-bottom:10px">${(D.consents.changes || []).map(t => `<li><i class="ok">✓</i><div>${esc(L(t))}</div></li>`).join('')}</ul>` + consentForm(L('I’m the parent or guardian of {names}, and I agree to:', { names: names() }), L('Agree')));
ACT.withdraw = () => {
  const ks = active();
  openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">✋</span>', L('Withdraw consent')) + `<form class="form" id="f-withdraw" novalidate>
    <label class="field">${L('For')}<select name="kid">${ks.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}</select></label>
    <ul class="skills-list"><li><i class="grow-ic">1</i><div>${L('They stop at once: no sign-in, no sessions, and they leave their squad.')}</div></li>
    <li><i class="grow-ic">2</i><div>${L('After {n} days we delete their data. Until then you can undo it.', { n: C.privacy.coolingOffDays })}</div></li>
    ${ks.length === 1 ? `<li><i class="grow-ic">!</i><div><b>${L('This is your only child here, so your account is deleted too.')}</b></div></li>` : ''}</ul>
    <div class="btn-row eq"><button class="btn" type="submit" style="color:var(--coral)">${L('Withdraw consent')}</button><button type="button" class="btn btn-y" data-close autofocus>${L('Not now')}</button></div></form>`);
};
ACT.delfamily = () => openSheet(sheetHead('<span style="font-size:30px" aria-hidden="true">⚠️</span>', L('Delete your account?')) + `<p>${L('Everything stops now. In {n} days we delete your account and {names}’s data. You can undo it until {date}.', { n: C.privacy.coolingOffDays, names: names(kids()), date: fd(Date.now() + C.privacy.coolingOffDays * DAY) })}</p><div class="btn-row eq"><button type="button" class="btn" data-close autofocus>${L('Keep it for now')}</button><button type="button" class="btn" data-act="delok" style="color:var(--coral)">${L('Delete our account')}</button></div>`);
ACT.delok = () => act(() => F.api.family.scheduleDeletion({ scope: 'family' }), r => toast(L('Your account will be deleted on {date}. You can undo it until then.', { date: fd(r.executeAt) })), 'delete');
ACT.export = async () => {
  if (busy) return; busy = true;
  try {
    const x = await F.acct.guard('export', () => F.api.family.exportPackage());
    if (x.url) { /* the server: a private link, also emailed */
      location.href = x.url;
      D.reqs = await F.api.family.dataRequests(); render();
      toast(L('Your data is downloading. We also emailed you the link. It works for {n} days.', { n: C.privacy.exportLinkDays }));
      return;
    }
    dl(x.fileName, JSON.stringify({ readme: L('Everything Flicky keeps about your family, as of {date}. Prototype: made-up data.', { date: fd(x.createdAt, { day: 'numeric', month: 'long', year: 'numeric' }) }), ...x.data }, null, 2), 'application/json');
    D.reqs = await F.api.family.dataRequests(); render();
    toast(L('Your data downloaded. In the real app we also email you a link that works for {n} days.', { n: C.privacy.exportLinkDays }));
  } catch (e) { oops(e); } finally { busy = false; }
};
ACT.notif = async el => { const k = el.dataset.k, notify = { ...(D.me.notify || {}), [k]: !D.me.notify?.[k] }; try { const u = await F.api.profile.update({ notify }); D.me = u; el.setAttribute('aria-checked', !!u.notify[k]); } catch (e) { oops(e); } };
ACT.sso = () => toast(F.errorText({ code: 'unavailable' }));
ACT.signout = async () => { try { await F.api.auth.signOut(); location.href = '../onboarding/#signin'; } catch (e) { oops(e); } };
ACT.proto = el => { const s = el.dataset.s || el.value; try { F.mock.accountState(s); } catch (e) { oops(e); return; } act(async () => null, () => { if (s === 'trial' && location.hash === '#trial') render(); toast(L('Prototype: account shown as “{status}”', { status: L(STATUS[s][1]) })); }); };

/* ---------- shell, routes ---------- */
const loadStore = async () => { if (!kids().some(k => k.id === DKID)) DKID = kids()[0]?.id; if (DKID && !D.store[DKID]) D.store[DKID] = await F.api.children.dataSummary(DKID); };
const PAGES = { billing, plans, provider, trial, cancel, refund, pause, children, data, details, gifts };
const TABS = [['billing', N('Plan & billing')], ['children', N('Children & code')], ['data', N('Your data')], ['details', N('Account')]];
const TAB_OF = { plans: 'billing', provider: 'billing', trial: 'billing', cancel: 'billing', pause: 'billing', refund: 'billing', gifts: 'billing' };
const TITLES = { billing: N('Plan and billing'), plans: N('Choose a plan'), provider: N('Payment'), trial: N('Your free trial'), cancel: N('Cancel'), refund: N('Ask for a refund'), pause: N('Pause'), children: N('Children and family code'), data: N('Your family’s data'), details: N('Account'), gifts: N('Gifts') };
let page = 'billing';
function render() {
  const tab = TAB_OF[page] || page;
  $('.acc-tabs').innerHTML = TABS.map(([k, n]) => `<a href="#${k}" ${tab === k ? 'aria-current="page"' : ''}>${L(n)}${k === 'data' && D.consents?.needsRenewal ? ` <span class="dot" role="img" aria-label="${L('Needs your attention')}">!</span>` : ''}</a>`).join('');
  $('#view').innerHTML = PAGES[page]();
  F.i18n.mount($('#view'));
  $('.acc-foot').innerHTML = F.mock ? `<div class="proto-bar"><label>${L('Prototype: show the account as')} <select data-proto aria-label="${L('Prototype account state')}">${Object.entries(STATUS).map(([k, [, t]]) => `<option value="${k}" ${D.bill.status === k ? 'selected' : ''}>${L(t)}</option>`).join('')}</select></label><span>${L('Prototype: made-up data')}</span></div>` : '';
  document.body.classList.toggle('prov-mode', page === 'provider');
  document.title = L('{title} · Flicky', { title: L(TITLES[page]) });
}
let token = 0;
async function route() {
  const my = ++token, p = location.hash.slice(1), prev = page;
  page = PAGES[p] ? p : 'billing';
  if (page !== 'plans') PSEL = null;
  if (page !== 'children') D.code = null;      /* the family code is hidden again when you leave the page */
  try {
    if (page === 'provider') D.prov = await F.api.billing.mockProviderInfo();
    if (page === 'trial' && !D.recap) { const rs = await Promise.all(active().map(k => F.api.children.trialRecap(k.id))); D.recap = Object.fromEntries(rs.map(r => [r.childId, r])); }
    if (page === 'data') await loadStore();
    if (page === 'gifts' && F.api.gifts) D.gifts = await F.api.gifts.mine();
  } catch (e) { oops(e); }
  if (my !== token) return;
  closeSheet(); render();
  if (prev !== page) { scrollTo(0, 0); $('#view').focus({ preventScroll: true }); }
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-close]');
  if (!el) return;
  if (el.dataset.act) { if (el.tagName === 'A') e.preventDefault(); return ACT[el.dataset.act]?.(el, e); }
  if (el.tagName !== 'A') e.preventDefault();
  closeSheet();
});
/* The chosen language is saved on the parent's profile too (the switcher then reloads the page). */
document.addEventListener('change', e => { if (e.target.matches?.('[data-lang-switch]')) F.api.profile.update({ language: e.target.value }).catch(() => {}); }, true);
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-proto]')) ACT.proto(t);
  if (t.id === 'tz') act(() => F.api.profile.update({ tz: t.value }), () => toast(L('Time zone set to {zone}', { zone: t.value })));
  if (t.id === 'rwhy') RREASON = t.value;
});
document.addEventListener('input', e => { if (e.target.closest('#f-me')) { e.target.removeAttribute('aria-invalid'); $('#err').textContent = ''; } });
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'f-me') {
    const first = f.first.value.trim(), last = f.last.value.trim(), m = f.email.value.trim(), bad = (el, msg) => { el.setAttribute('aria-invalid', 'true'); el.focus(); $('#err').textContent = msg; };
    if (!first) return bad(f.first, L('Please add your first name.'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return bad(f.email, L('That email doesn’t look right. Check for typos.'));
    const changed = m.toLowerCase() !== String(D.me.email).toLowerCase();
    act(async () => { await F.api.profile.update({ firstName: first, lastName: last }); if (changed) await F.api.profile.changeEmail(m); },
      () => toast(changed ? L('Saved. We sent a link to {email} to confirm the change.', { email: m }) : L('Saved')));
  }
  if (f.id === 'f-correct') {
    const v = f.first.value.trim(), age = +f.age.value, bad = msg => { $('#rerr').textContent = msg; f.first.setAttribute('aria-invalid', 'true'); f.first.focus(); };
    if (!v) return bad(L('Please add their first name.'));
    if (/[^\p{L}\p{M}' -]/u.test(v)) return bad(L('Use letters only, please.'));
    const tg = f.tg ? { squadGender: f.tg.value || null } : {};
    if (f.tg && (D.prefs?.squadGender?.[f.dataset.id] || '') === f.tg.value) delete tg.squadGender;
    act(() => F.api.children.correct(f.dataset.id, { firstName: v, age, ...tg }), r => toast(r.movedOut ? ('squadGender' in tg ? L('Saved. {name} needs a different squad, so we’ll help you pick a new time.', { name: r.child.firstName }) : L('Saved. {name} is in a new age group, so we’ll help you pick a new time.', { name: r.child.firstName })) : L('Saved')));
  }
  if (f.id === 'f-redeem') {
    const v = f.code.value.trim(), bad = msg => { $('#err').textContent = msg; f.code.setAttribute('aria-invalid', 'true'); f.code.focus(); };
    if (!v) return bad(L('Type the gift code.'));
    try {
      const r = await F.api.gifts.redeem(v); await load(); location.hash = '#billing'; render();
      toast(r.started ? L('Gift added. Your plan has started: {months}, nothing to pay.', { months: monthsTxt(r.months) }) : L('Gift added: {months} free, used before your next payment.', { months: monthsTxt(r.months) }));
    } catch (err) { bad(err.reason === 'redeemed' ? L('That gift code has already been used.') : err.reason === 'expired' ? L('That gift code has expired.') : err.code === 'not_found' ? L('We couldn’t find that gift code. Check it and try again.') : F.errorText(err)); }
    return;
  }
  if (f.id === 'f-consent' || f.id === 'f-withdraw') {
    if (f.id === 'f-consent') {
      const agreed = [...f.querySelectorAll('[name=item]:checked')].map(x => x.value);
      if (agreed.length < (C.consent.items || []).length) { $('#cerr').textContent = L('Please tick each one to agree.'); f.querySelector('[name=item]:not(:checked)')?.focus(); return; }
      act(() => F.api.family.renewConsent({ agreed }), () => toast(L('Thank you. Consent saved.')), 'consent');
    } else {
      const id = f.kid.value, k = kids().find(x => x.id === id);
      act(() => F.api.family.withdrawConsent({ childId: id }), r => toast(L('Consent withdrawn for {name}. Their data will be deleted on {date}.', { name: k?.name || '', date: fd(r.executeAt) })), 'consent');
    }
  }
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

$('.sheet').inert = true;
try { await load(); } catch (e) { $('#view').innerHTML = `<div class="wrap"><section class="card"><p role="alert">${esc(F.errorText(e))}</p><button type="button" class="btn btn-sm" style="margin-top:12px" onclick="location.reload()">${L('Try again')}</button></section></div>`; return; }
addEventListener('hashchange', route);
await route();
/* Back from the payment provider's own page (Phase B4, Stripe): the webhook settles it within seconds. */
if (new URLSearchParams(location.search).get('paid')) {
  history.replaceState(null, '', location.pathname + location.hash);
  toast(L('Thank you. We’re confirming the payment…'));
  setTimeout(async () => { try { await load(); render(); } catch (e) { /* the next visit shows it */ } }, 3000);
}
/* Back from "add a child": say who was added (?added=<child ids>), then tidy the address. */
const added = new URLSearchParams(location.search).get('added');
if (added) {
  const ns = kids().filter(k => added.split(',').includes(k.id)).map(k => k.name);
  if (ns.length) setTimeout(() => toast(L('{names} added. Their first session is on your schedule.', { names: fmt.list(ns) })), 300);
  history.replaceState(null, '', location.pathname + location.hash);
}
})();
