/* Flicky admin portal: Billing, Questions, Analytics, Flick quality, Messages, Settings. Data from Flicky.api.admin.* only. */
(() => {
'use strict';
const P = window.FlickyPortal;
const { F, L, esc, fmt, date, dateY, num, money, daysAgo, ago, icon, av, tag, head, pill, rows, sect, tabs, empty, openDrawer, closeDrawer, dHead, toast, render, PAGES, DRAWERS, ACTS, EXT, state: S, get, fresh, write, can, api, planName, ROLE, PERM, STATUS } = P;
Object.assign(S, { billTab: 'subs', qTab: 'library', qf: 'all', qBand: '', qLang: '', qPack: '', msgTab: 'inbox', setTab: 'general' });
Object.assign(P.I, {
  billing: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  questions: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>',
  analytics: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  flick: '<rect x="6" y="3" width="12" height="18" rx="3"/><circle cx="10" cy="10" r="1.3"/><circle cx="14" cy="10" r="1.3"/><path d="M10 15c1.3 1 2.7 1 4 0"/>',
  messages: '<path d="M4 5h16v11H9l-5 4z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
});
const laterCard = (heading, text, phase) => `<section class="card"><div class="empty"><img src="../assets/flick-icon.svg" alt=""><h3>${heading}</h3><p>${text}</p>${pill('pill-grey', L('Arrives in phase {n}', { n: phase }))}</div></section>`;
const errOut = f => f.querySelector('.form-err');

/* ---------- billing: subscriptions now; invoices, payouts and refunds arrive with payments (phase 4) ---------- */
PAGES.billing = async () => {
  const d = await get('subs', () => api().subscriptions()), list = d.list, cur = d.currency;
  const kidsOn = plan => list.filter(x => x.plan === plan && ['active', 'trial'].includes(x.status)).reduce((a, x) => a + x.children, 0);
  const expected = list.filter(x => x.status === 'active').reduce((a, x) => a + (x.monthly || 0), 0);
  const plans = Object.keys(F.config.plans);
  let body;
  if (S.billTab === 'subs') body = `<div class="card table-card"><table><thead><tr><th>${L('Guardian')}</th><th>${L('Plan')}</th><th>${L('Children')}</th><th>${L('Monthly')}</th><th>${L('Status')}</th><th>${L('Next date')}</th></tr></thead><tbody>${list.map(x => `<tr data-guardian="${esc(x.familyId)}" tabindex="0"><td class="wide"><b>${esc(x.guardianName)}</b></td><td data-l="${esc(L('Plan'))}">${P.planPill(x.plan)}</td><td data-l="${esc(L('Children'))}">${num(x.children)}</td><td data-l="${esc(L('Monthly'))}" class="num">${x.monthly != null ? money(x.monthly, cur) : '–'}</td><td data-l="${esc(L('Status'))}">${x.status === 'active' ? pill('pill-green', STATUS('active')) : x.status === 'trial' ? pill('pill-y', STATUS('trial')) : pill('pill-grey', STATUS(x.status))}</td><td data-l="${esc(L('Next date'))}">${x.status === 'paused' && x.pausedUntil ? L('Paused until {date}', { date: date(x.pausedUntil) }) : x.status === 'trial' && x.trialEnds ? L('Trial ends {date}', { date: date(x.trialEnds) }) : x.nextPay ? date(x.nextPay) : '–'}</td></tr>`).join('')}</tbody></table></div><p class="foot-note">${L('Card details and charges are handled by the payment provider once payments are switched on.')}</p>`;
  else if (S.billTab === 'invoices') body = laterCard(L('Invoices arrive with payments'), L('Invoices, failed payments and retries come from the payment provider once payments are switched on.'), 4);
  else if (S.billTab === 'payouts') body = laterCard(L('Payouts arrive with payments'), L('Facilitator pay is {amount} per session (Settings). Payouts to facilitators and partners start once payments are switched on.', { amount: money(F.config.payouts.perSession[cur], cur) }), 4);
  else if (S.billTab === 'gifts') body = await P.p37.gifts();
  else if (S.billTab === 'plans') body = `<div class="card table-card"><table><thead><tr><th>${L('Plan')}</th><th>${L('Price')}</th><th>${L('Led by')}</th><th>${L('Session')}</th><th>${L('Squad size')}</th><th>${L('Children on it')}</th></tr></thead><tbody>${plans.map(p => { const c = F.config.plans[p]; return `<tr style="cursor:default"><td class="wide">${P.planPill(p)}</td><td data-l="${esc(L('Price'))}"><b>${L('{price}/mo', { price: esc(F.price(p)) })}</b></td><td data-l="${esc(L('Led by'))}">${c.ledBy === 'flick' ? L('Flick') : L('A certified facilitator and Flick')}</td><td data-l="${esc(L('Session'))}">${L('{n} min, {k} a week', { n: num(c.minutes), k: num(c.perWeek) })}</td><td data-l="${esc(L('Squad size'))}">${L('Up to {n}', { n: num(c.squadMax) })}</td><td data-l="${esc(L('Children on it'))}" class="num">${num(kidsOn(p))}</td></tr>`; }).join('')}</tbody></table></div><p class="foot-note">${L('Prices come from config. The owner changes them in Settings. Every plan starts with a free trial and no card; nothing renews unless the parent picks a plan.')}</p>`;
  else if (S.billTab === 'codes') {
    const r = await get('referrals', () => api().referrals());
    body = `<div class="toolbar"><span></span><button type="button" class="btn btn-y" data-newcode>${icon('plus')}${L('New code')}</button></div><div class="card table-card">${r.codes.length ? `<table><thead><tr><th>${L('Code')}</th><th>${L('Discount')}</th><th>${L('Partner')}</th><th>${L('Used')}</th><th>${L('Active')}</th></tr></thead><tbody>${r.codes.map(c => `<tr style="cursor:default"><td class="wide"><span class="code" dir="ltr">${esc(c.code)}</span></td><td data-l="${esc(L('Discount'))}">${P.pct(c.discountPct)}</td><td data-l="${esc(L('Partner'))}">${esc(c.partner)}</td><td data-l="${esc(L('Used'))}" class="num">${num(c.uses)}</td><td data-l="${esc(L('Active'))}"><button type="button" class="switch" role="switch" aria-checked="${c.active}" aria-label="${esc(L('Active: {code}', { code: c.code }))}" data-ref="${esc(c.code)}"></button></td></tr>`).join('')}</tbody></table>` : empty(L('No discount codes yet.'), '')}</div><p class="foot-note">${L('Families type a code at checkout. Commission for partners is on the Partners page.')}</p>`;
  }
  else body = await P.p37.refunds();
  return head(L('Billing'), L('Plans and subscriptions. Payments are not switched on yet.')) +
    `<div class="stats"><div class="stat"><span>${L('Expected monthly revenue')}</span><b>${money(expected, cur)}</b><small style="color:var(--muted)">${L('Active plans only')}</small></div>${plans.map(p => `<div class="stat"><span>${L('Children on {plan}', { plan: planName(p) })}</span><b>${num(kidsOn(p))}</b><small style="color:var(--muted)">${L('{price}/mo', { price: F.price(p) })}</small></div>`).join('')}<div class="stat"><span>${L('Free trials')}</span><b>${num(list.filter(x => x.status === 'trial').length)}</b></div><div class="stat"><span>${L('Paused')}</span><b>${num(list.filter(x => x.status === 'paused').length)}</b></div></div>` +
    tabs('billTab', [['subs', L('Subscriptions')], ['plans', L('Plans and prices')], ['codes', L('Discount codes')], ['invoices', L('Invoices')], ['payouts', L('Payouts')], ['refunds', L('Refunds'), (await get('refunds', () => api().refundRequests({ status: 'review' })).catch(() => [])).length], ['gifts', L('Gifts')]], S.billTab) + body;
};

/* ---------- question library ---------- */
P.qType = k => ({ dilemma: L('Dilemma'), logic: L('Logic battle'), flaw: L('Spot the flaw'), order: L('Order puzzle') }[k] || k);
const level = n => [null, L('Easy'), L('Medium'), L('Hard')][n] || '';
const QF = { all: () => true, dilemma: q => q.type === 'dilemma', logic: q => q.type !== 'dilemma', draft: q => q.status === 'draft' };
PAGES.questions = async () => {
  const d = await get('questions', () => api().questions()), Q = d.list, edit = can('programme');
  const list = Q.filter(QF[S.qf]).filter(q => (!S.qBand || q.ageBand === S.qBand) && (!S.qLang || q.language === S.qLang) && (!S.qPack || q.pack === S.qPack || q.pack === 'all'));
  const packs = Array.isArray(F.config.valuesPacks) ? F.config.valuesPacks : Object.values(F.config.valuesPacks || {});
  const fsel = (key, label, opts) => `<label class="field" style="min-width:140px"><span class="sr">${label}</span><select data-act-change="qfilter" data-key="${key}" aria-label="${esc(label)}" style="border:2px solid var(--line);border-radius:10px;padding:8px;font-weight:700;background:#fff"><option value="">${L('{filter}: all', { filter: label })}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${S[key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const filters = `<div class="toolbar" style="gap:10px;flex-wrap:wrap;justify-content:flex-start">${fsel('qBand', L('Ages'), F.config.ageBands.map(b => [b.id, b.id]))}${fsel('qLang', L('Language'), Object.entries(F.i18n.LANGS).map(([k, m]) => [k, m.name]))}${fsel('qPack', L('Values pack'), packs.map(x => [x.id, L(x.name)]))}</div>`;
  const best = Q.filter(q => q.uses).sort((a, b) => (b.reasons + b.minds / 10) - (a.reasons + a.minds / 10));
  const perfRow = (q, up) => `<div class="list-row clickable" data-open="q:${esc(q.id)}" role="button" tabindex="0"><div class="grow"><b>${esc(q.text)}</b><small>${L('{r} reasons per child · {m} changed their mind', { r: num(q.reasons), m: P.pct(q.minds) })}</small></div>${up ? pill('pill-green', '▲') : pill('pill-coral', '▼')}</div>`;
  let body;
  if (S.qTab === 'library') body = filters + `<div class="toolbar"><div class="chips" role="group" aria-label="${esc(L('Filter'))}">${[['all', L('All')], ['dilemma', L('Dilemmas')], ['logic', L('Logic and puzzles')], ['draft', L('Drafts')]].map(([k, l]) => `<button type="button" class="chip" data-act="qf" data-v="${k}" aria-pressed="${S.qf === k}">${l}<span>${num(Q.filter(QF[k]).length)}</span></button>`).join('')}</div></div>
    <div class="card table-card">${list.length ? `<table><thead><tr><th>${L('Question')}</th><th>${L('Type')}</th><th>${L('Ages')}</th><th>${L('Language')}</th><th>${L('World')}</th><th>${L('Level')}</th><th>${L('Used')}</th><th>${L('Reasons per child')}</th><th>${L('Minds changed')}</th></tr></thead><tbody>${list.map(q => `<tr data-open="q:${esc(q.id)}" tabindex="0"><td class="wide"><b>${esc(q.text)}</b>${q.status === 'draft' ? ' ' + pill('pill-grey', L('Draft')) : ''}</td><td data-l="${esc(L('Type'))}">${P.qType(q.type)}</td><td data-l="${esc(L('Ages'))}">${esc(q.ageBand)}</td><td data-l="${esc(L('Language'))}">${esc(F.i18n.LANGS[q.language]?.name || q.language)}${q.pack !== 'all' ? `<br><small style="color:var(--muted)">${esc(L(packs.find(x => x.id === q.pack)?.name || q.pack))}</small>` : ''}</td><td data-l="${esc(L('World'))}" class="hide-m">${P.world(q.world)}</td><td data-l="${esc(L('Level'))}" class="hide-m">${level(q.level)}</td><td data-l="${esc(L('Used'))}" class="num">${L('{n}×', { n: num(q.uses) })}</td><td data-l="${esc(L('Reasons'))}" class="num">${q.reasons ? num(q.reasons) : '–'}</td><td data-l="${esc(L('Minds changed'))}" class="num">${q.minds ? P.pct(q.minds) : '–'}</td></tr>`).join('')}</tbody></table>` : empty()}</div>`;
  else if (S.qTab === 'plan') body = `<div class="card table-card"><table><thead><tr><th>${L('Squad')}</th><th>${L('This week')}</th><th>${L('Next week')}</th></tr></thead><tbody>${d.plan.map(p => { const opts = Q.filter(q => q.status === 'live' && q.id !== p.current?.id); return `<tr style="cursor:default"><td class="wide">${tag(p.squad)}</td><td data-l="${esc(L('This week'))}" class="wide">${p.current ? esc(p.current.text) : L('Flick will pick')}</td><td data-l="${esc(L('Next week'))}" class="wide">${edit ? `<select class="plan-sel" data-act-change="planq" data-tr="${esc(p.squad.id)}" aria-label="${esc(L('Next week’s question for {squad}', { squad: p.squad.name }))}" style="border:2px solid var(--line);border-radius:10px;padding:8px;font-weight:700;width:100%;max-width:340px;background:#fff"><option value="">${L('Let Flick pick')}</option>${opts.map(q => `<option value="${esc(q.id)}" ${p.next === q.id ? 'selected' : ''}>${esc(q.text)}</option>`).join('')}</select>` : esc(Q.find(q => q.id === p.next)?.text || L('Flick will pick'))}</td></tr>`; }).join('')}</tbody></table></div>`;
  else if (S.qTab === 'vote') body = await P.p37.vote();
  else if (S.qTab === 'social') body = await P.p37.social();
  else if (S.qTab === 'catch' || S.qTab === 'rubric') {
    const c = await get('content', () => api().content()), flawName = id => esc(L(c.flaws.find(f => f.id === id)?.label || id || '–'));
    body = S.qTab === 'catch'
      ? `<p class="foot-note" style="margin-top:0">${L('In Catch Flick, Flick makes an argument with one hidden flaw. The first kid to name it and explain it earns {n} ⚡ Sparks. Staff see the flaw; kids never do.', { n: num(c.sparks ?? 0) })}</p>` + (c.arguments.length ? `<div class="card table-card"><table><thead><tr><th>${L('Question')}</th><th>${L('Flick’s argument')}</th><th>${L('Hidden flaw')}</th></tr></thead><tbody>${c.arguments.map(a => `<tr style="cursor:default"><td data-l="${esc(L('Question'))}">${a.question === 'default' ? `<span class="none">${L('Any question')}</span>` : esc(a.question)}</td><td class="wide">${esc(a.text)}</td><td data-l="${esc(L('Hidden flaw'))}">${pill('pill-y', flawName(a.flaw))}</td></tr>`).join('')}</tbody></table></div>` : empty(L('No Catch Flick arguments yet.'), ''))
      : `<p class="foot-note" style="margin-top:0">${L('How Flick scores each reason. Sparks come from the scoring config; a real example adds more where it says so.')}</p><div class="card table-card"><table><thead><tr><th>${L('Rubric item')}</th><th>${L('What it means')}</th><th>${L('⚡ Sparks')}</th></tr></thead><tbody>${c.rubric.map(r => `<tr style="cursor:default"><td class="wide"><b>${esc(L(r.label))}</b></td><td data-l="${esc(L('What it means'))}">${esc(L(r.means))}</td><td data-l="${esc(L('⚡ Sparks'))}" class="num">${num(r.sparks)}${r.withExample ? ` <small style="color:var(--muted)">${L('+ example')}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  else body = `<div class="grid2"><section class="card"><div class="card-head"><h2>${L('Best debates')}</h2></div>${best.slice(0, 5).map(q => perfRow(q, true)).join('')}</section><section class="card"><div class="card-head"><h2>${L('Falling flat')}</h2></div>${best.slice(-4).reverse().map(q => perfRow(q, false)).join('')}</section></div>`;
  return head(P.PAGE('questions'), L('The question bank by age, language and values pack, Catch Flick arguments and the rubric.'), edit ? `<button type="button" class="btn btn-y" data-act="newq">${icon('plus')}${L('New question')}</button>` : '') +
    tabs('qTab', [['library', L('Question bank')], ['plan', L('Plan next week')], ['catch', L('Catch Flick')], ['rubric', L('Rubric')], ['perf', L('What works')], ['vote', L('Question vote')], ['social', L('Social post')]], S.qTab) + body;
};
ACTS.qf = el => { S.qf = el.dataset.v; render(); };
document.addEventListener('change', e => { if (e.target.dataset.actChange === 'qfilter') { S[e.target.dataset.key] = e.target.value; render(); } });
DRAWERS.q = async id => {
  let q; try { q = await api().question(id); } catch (e) { return toast(F.errorText(e)); }
  const edit = can('programme');
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">?</span>`, P.qType(q.type), `${esc(q.ageBand)} · ${esc(F.i18n.LANGS[q.language]?.name || q.language || '')} · ${P.world(q.world)} · ${level(q.level)}`) + `<div class="d-body">
    ${sect(L('Question'), `<div class="quote">${esc(q.text)}</div>`)}
    <div class="tiles"><div class="tile"><span>${L('Used')}</span><b>${L('{n}×', { n: num(q.uses) })}</b></div><div class="tile"><span>${L('Reasons')}</span><b>${q.reasons ? num(q.reasons) : '–'}</b></div><div class="tile"><span>${L('Minds changed')}</span><b>${q.minds ? P.pct(q.minds) : '–'}</b></div></div>
    ${edit ? `<div class="d-actions">${q.status === 'draft' ? `<button type="button" class="btn btn-y" data-act="pubq" data-id="${esc(q.id)}">${L('Publish')}</button>` : ''}<button type="button" class="btn btn-sm" data-act="archq" data-id="${esc(q.id)}">${L('Archive')}</button></div>` : ''}
  </div>`);
};
ACTS.pubq = async el => { if (await write(api().publishQuestion(el.dataset.id), L('Published'))) closeDrawer(); };
ACTS.archq = async el => {
  if (!(await P.confirm({ title: L('Archive this question?'), text: L('It leaves the library and can’t be picked for a squad.'), ok: L('Archive') }))) return;
  if (await write(api().archiveQuestion(el.dataset.id), L('Archived'))) closeDrawer();
};
ACTS.newq = () => openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">+</span>`, L('New question'), L('Saved as a draft until you publish it.')) + `<div class="d-body"><form class="form" id="qform" novalidate>
  <label class="field">${L('Question')}<textarea name="text" required maxlength="160" autofocus></textarea></label>
  <div class="two"><label class="field">${L('Type')}<select name="type">${['dilemma', 'logic', 'flaw', 'order'].map(k => `<option value="${k}">${P.qType(k)}</option>`).join('')}</select></label><label class="field">${L('Ages')}<select name="ageBand">${F.config.ageBands.map(b => `<option value="${esc(b.id)}">${esc(b.id)}</option>`).join('')}</select></label></div>
  <div class="two"><label class="field">${L('Language')}<select name="language">${Object.entries(F.i18n.LANGS).map(([k, m]) => `<option value="${esc(k)}">${esc(m.name)}</option>`).join('')}</select></label><label class="field">${L('Values pack')}<select name="pack"><option value="all">${L('Every pack')}</option>${(Array.isArray(F.config.valuesPacks) ? F.config.valuesPacks : Object.values(F.config.valuesPacks || {})).map(x => `<option value="${esc(x.id)}">${esc(L(x.name))}</option>`).join('')}</select></label></div>
  <div class="two"><label class="field">${L('World')}<select name="world">${Object.keys(F.config.costumes).map(w => `<option value="${esc(w)}">${P.world(w)}</option>`).join('')}</select></label><label class="field">${L('Level')}<select name="level"><option value="1">${level(1)}</option><option value="2" selected>${level(2)}</option><option value="3">${level(3)}</option></select></label></div>
  <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p>
  <div class="d-actions"><button class="btn btn-y" type="submit">${L('Save draft')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
document.addEventListener('submit', async e => {
  if (e.target.id !== 'qform') return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  if (!v.text.trim()) { errOut(e.target).textContent = L('Write the question first.'); e.target.text.focus(); return; }
  S.qTab = 'library'; S.qf = 'all';
  if (await write(api().createQuestion({ ...v, level: +v.level }), L('Draft saved'))) closeDrawer();
});
document.addEventListener('change', e => { if (e.target.dataset.actChange === 'planq') { const sel = e.target; write(api().setNextQuestion(sel.dataset.tr, sel.value || null), sel.value ? L('Question set for next week') : L('Flick will pick')); } });

/* ---------- analytics (phase 2) and Flick quality (phase 3) ---------- */
PAGES.analytics = async () => {
  const r = await get('reports', () => api().reports()), pc = v => v == null ? '–' : P.pct(Math.round(v * 100)), gain = v => v == null ? '–' : `${v > 0 ? '+' : ''}${num(v)}`;
  const a = r.attendance, g = r.gains, n = r.renewals;
  return head(P.PAGE('analytics'), L('Attendance, how Logic and Character scores grow, and families renewing.'), can('students') ? `<button type="button" class="btn" data-act="csv">${icon('report')}${L('Export kids CSV')}</button>` : '') +
    `<div class="stats"><div class="stat"><span>${L('Attendance')}</span><b>${pc(a.rate)}</b><small style="color:var(--muted)">${L('{n} of {m} booked sessions', { n: num(a.attended), m: num(a.booked) })}</small></div>
    <div class="stat"><span>${L('Average Logic gain')}</span><b>${gain(g.logic)}</b><small style="color:var(--muted)">${L('Over the last {n} sessions', { n: num(g.sessions) })}</small></div>
    <div class="stat"><span>${L('Average Character gain')}</span><b>${gain(g.character)}</b><small style="color:var(--muted)">${L('Over the last {n} sessions', { n: num(g.sessions) })}</small></div>
    <div class="stat"><span>${L('Renewals')}</span><b>${pc(n.rate)}</b><small style="color:var(--muted)">${L('{n} of {m} families stayed after their first month', { n: num(n.renewed), m: num(n.due) })}</small></div></div>
    <div class="grid2" style="margin-bottom:20px"><section class="card table-card"><div class="card-head" style="padding:18px 20px 0"><h2>${L('Gains by age')}</h2></div><table><thead><tr><th>${L('Ages')}</th><th>${L('Kids')}</th><th>${L('Logic')}</th><th>${L('Character')}</th></tr></thead><tbody>${g.byBand.map(b => `<tr style="cursor:default"><td class="wide"><b>${esc(b.band)}</b></td><td data-l="${esc(L('Kids'))}" class="num">${num(b.children)}</td><td data-l="${esc(L('Logic'))}" class="num">${gain(b.logic)}</td><td data-l="${esc(L('Character'))}" class="num">${gain(b.character)}</td></tr>`).join('')}</tbody></table></section>
    <section class="card table-card"><div class="card-head" style="padding:18px 20px 0"><h2>${L('Attendance by squad')}</h2></div><table><thead><tr><th>${L('Squad')}</th><th>${L('Booked')}</th><th>${L('Attendance')}</th></tr></thead><tbody>${a.squads.map(c => `<tr data-squad="${esc(c.squad.id)}" tabindex="0"><td class="wide">${P.tag(c.squad)}</td><td data-l="${esc(L('Booked'))}" class="num">${num(c.booked)}</td><td data-l="${esc(L('Attendance'))}" class="num">${pc(c.rate)}</td></tr>`).join('')}</tbody></table></section></div>
    <p class="foot-note">${L('{n} families are on a free trial and not counted in renewals; {c} cancelled after their first month.', { n: num(n.trials), c: num(n.cancelled) })}</p>` +
    await P.p37.reasoning();
};
/* Flick quality: portal-p37.js */
/* CSV of students, built by the API for this role only. */
const CSV_HEAD = () => ({ firstName: L('First name'), age: L('Age'), guardian: L('Guardian'), squad: L('Squad'), logic: L('Logic'), character: L('Character'), evidence: L('Evidence'), lastSession: L('Last session') });
P.exportStudents = async ids => {
  let d; try { d = await api().exportStudents(ids); } catch (e) { return toast(F.errorText(e)); }
  P.csv(L('flicky-students.csv'), d.columns.map(c => CSV_HEAD()[c] || c), d.rows); toast(L('CSV downloaded'));
};
ACTS.csv = () => P.exportStudents();

/* ---------- messages and support ---------- */
const st = x => x.status === 'open' ? pill('pill-coral', L('Open')) : x.status === 'waiting' ? pill('pill-y', L('Waiting on family')) : pill('pill-green', L('Closed'));
const audLabel = a => ({ all: () => L('All guardians ({n})', { n: num(a.n) }), squad: () => L('{name} squad ({n})', { name: a.name, n: num(a.n) }), inactive: () => L('Inactive families ({n})', { n: num(a.n) }), facilitators: () => L('Facilitators ({n})', { n: num(a.n) }) }[a.kind]());
const sentTo = a => ({ all: L('All guardians'), squad: L('{name} squad', { name: a.name }), inactive: L('Inactive families'), facilitators: L('Facilitators'), families: L('Chosen families') }[a.kind]);
PAGES.messages = async () => {
  const t = await get('tickets', () => api().tickets());
  let body;
  if (S.msgTab === 'inbox') body = `<section class="card">${t.list.map(x => `<div class="list-row clickable ticket-row ${x.unread ? 'unread' : ''}" data-open="ticket:${esc(x.id)}" role="button" tabindex="0">${av(x.guardianName, '#6b7bb5')}<div class="grow"><b>${esc(x.subject)}</b><small>${esc(x.guardianName)} · ${esc(ago(x.lastAt))}</small></div>${st(x)}</div>`).join('') || empty(L('No messages.'), '')}</section>`;
  else if (S.msgTab === 'send') {
    const [aud, tpl] = await Promise.all([get('aud', () => api().audiences()), get('tpl', () => api().templates())]);
    body = can('message') ? `<section class="card" style="max-width:720px"><form class="form" id="bform" novalidate><label class="field">${L('Send to')}<select name="to">${aud.map(a => `<option value="${esc(a.id)}">${esc(audLabel(a))}</option>`).join('')}</select></label>
    <label class="field">${L('Start from a template')}<select name="tpl"><option value="">${L('No template')}</option>${tpl.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field">${L('Subject')}<input name="sub" required maxlength="90"></label><label class="field">${L('Message')}<textarea name="body" required maxlength="1200" style="min-height:140px"></textarea></label>
    <label class="check"><input type="checkbox" name="push" checked>${L('Also show it in the app')}</label>
    <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p><div class="d-actions"><button class="btn btn-y" type="submit">${L('Send message')}</button></div></form></section>` : empty(L('This role can’t send messages.'), '');
  } else if (S.msgTab === 'sent') {
    const sent = await get('sent', () => api().sent());
    body = `<div class="card table-card">${sent.length ? `<table><thead><tr><th>${L('Subject')}</th><th>${L('To')}</th><th>${L('Sent')}</th><th>${L('People')}</th><th>${L('By')}</th></tr></thead><tbody>${sent.map(m => `<tr style="cursor:default"><td class="wide"><b>${esc(m.subject)}</b></td><td data-l="${esc(L('To'))}">${esc(sentTo(m.audience))}</td><td data-l="${esc(L('Sent'))}">${date(m.at)}</td><td data-l="${esc(L('People'))}">${num(m.n)}</td><td data-l="${esc(L('By'))}">${esc(m.by)}</td></tr>`).join('')}</tbody></table>` : empty(L('Nothing sent yet.'), '')}</div>`;
  } else {
    const tpl = await get('tpl', () => api().templates());
    body = `<section class="card">${tpl.map(x => `<div class="list-row"><span class="av" style="--c:var(--y);color:var(--ink)" aria-hidden="true">✉</span><div class="grow"><b>${esc(x.name)}</b><small>${esc(x.desc)}</small></div></div>`).join('')}</section>`;
  }
  return head(L('Messages'), L('Family support, messages to squads and every email sent.')) +
    `<div class="stats"><div class="stat"><span>${L('Open tickets')}</span><b>${num(t.stats.open)}</b></div><div class="stat"><span>${L('First reply time')}</span><b>${t.stats.firstReplyHours != null ? L('{n} h', { n: num(t.stats.firstReplyHours) }) : '–'}</b></div><div class="stat"><span>${L('Emails this month')}</span><b>${num(t.stats.emailsThisMonth)}</b></div></div>` +
    tabs('msgTab', [['inbox', L('Support inbox'), t.list.filter(x => x.unread).length], ['send', L('Send a message')], ['sent', L('Sent')], ['tpl', L('Templates')]], S.msgTab) + body;
};
DRAWERS.ticket = async id => {
  let x; try { x = await api().ticket(id); } catch (e) { return toast(F.errorText(e)); }
  P.fresh(); P.renderNav();
  openDrawer(dHead(av(x.guardianName, '#6b7bb5', 'av-lg'), esc(x.subject), `${esc(x.guardianName)}${x.children.length ? ` · ${esc(fmt.list(x.children))}` : ''}`) + `<div class="d-body">
    <div class="d-actions">${st(x)}${P.canPage('guardians') ? `<button type="button" class="btn btn-sm" data-guardian="${esc(x.familyId)}">${L('Open family')}</button>` : ''}</div>
    <div class="bubbles">${x.messages.map(m => `<p class="bub ${m.fromFamily ? '' : 'flick'}"><b>${esc(m.by)} · ${esc(ago(m.at))}</b>${esc(m.text)}</p>`).join('')}</div>
    ${can('message') ? `<form class="form" id="tform" data-id="${esc(x.id)}" novalidate><label class="field"><span class="sr">${L('Reply')}</span><textarea name="r" required maxlength="1000" placeholder="${esc(L('Write a reply…'))}"></textarea></label>
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Send reply')}</button><select name="s" aria-label="${esc(L('Status'))}" style="border:2px solid var(--line);border-radius:12px;padding:9px;font-weight:800;background:#fff"><option value="waiting">${L('Then: waiting on family')}</option><option value="closed">${L('Then: close ticket')}</option><option value="open">${L('Then: keep open')}</option></select></div></form>` : ''}
  </div>`);
  render();
};
document.addEventListener('submit', async e => {
  if (e.target.id === 'tform') {
    e.preventDefault();
    const f = e.target, r = f.r.value.trim();
    if (!r) { f.r.focus(); return; }
    if (await write(api().replyTicket(f.dataset.id, r, f.s.value), L('Reply sent'))) DRAWERS.ticket(f.dataset.id);
  }
  if (e.target.id === 'bform') {
    e.preventDefault();
    const f = e.target, err = errOut(f);
    if (!f.sub.value.trim() || !f.body.value.trim()) { err.textContent = L('Add a subject and a message.'); (f.sub.value.trim() ? f.body : f.sub).focus(); return; }
    S.msgTab = 'sent';
    const res = await write(api().broadcast({ audience: f.to.value, subject: f.sub.value, body: f.body.value, inApp: f.push.checked }), x => x.n === 1 ? L('Sent to 1 person') : L('Sent to {n} people', { n: num(x.n) }));
    if (!res) S.msgTab = 'send';
  }
});
document.addEventListener('change', async e => {
  if (e.target.name === 'tpl' && e.target.closest('#bform') && e.target.value) {
    const f = e.target.form, x = (await get('tpl', () => api().templates())).find(t => t.id === e.target.value);
    if (x) { f.sub.value = x.subject; f.body.value = x.body; }
  }
});

/* ---------- settings (owner) ---------- */
function securityTab(sec, set) {
  return `<div class="grid2"><section class="card"><div class="card-head"><h2>${L('Sign-in rules')}</h2></div><div class="form">
    <div class="list-row"><div class="grow"><b>${L('Two-step sign-in for all staff')}</b><small>${L('A code from an authenticator app every time someone signs in. Staff accounts can’t switch it off.')}</small></div>${pill('pill-green', L('Always on'))}</div>
    <label class="field">${L('Sign out after no activity for')}<select data-act-change="idle">${[1, 15, 30, 60].map(m => `<option value="${m}" ${set.idleMinutes === m ? 'selected' : ''}>${m === 1 ? L('1 minute (to try it)') : L('{n} minutes', { n: num(m) })}</option>`).join('')}</select><small>${L('Protects children’s data on a shared or unlocked computer.')}</small></label></div></section>
    <section class="card"><div class="card-head"><h2>${L('Staff two-step status')}</h2></div>${sec.staff.map(p => `<div class="list-row">${av(p.name, '#172140')}<div class="grow"><b>${esc(p.name)}</b><small>${esc(ROLE(p.staffRole))}</small></div>${p.twoFactor ? pill('pill-green', L('Set up')) : pill('pill-coral', L('Not set up: sign-in blocked'))}</div>`).join('')}</section></div>
    <section class="card" style="margin-top:20px"><div class="card-head"><h2>${L('Recent sign-ins')}</h2><button type="button" class="btn btn-sm" data-act="signoutAll">${L('Sign out all other devices')}</button></div>${sec.signins.map(x => `<div class="list-row"><span class="av" style="--c:${x.ok ? '#172140' : 'var(--coral)'}" aria-hidden="true">${x.ok ? esc(P.initials(x.name)) : '!'}</span><div class="grow"><b>${esc(x.name || L('Unknown'))} · ${esc(x.device)}</b><small>${esc(x.city)} · ${esc(daysAgo(x.at))}</small></div>${x.ok ? pill('pill-green', L('Signed in')) : pill('pill-coral', L('Blocked: wrong code'))}</div>`).join('')}</section>`;
}
ACTS.signoutAll = async () => { if (await P.confirm({ title: L('Sign out all other devices?'), text: L('Everyone else using this account is signed out straight away.'), ok: L('Sign out all other devices') })) write(api().signOutOthers(), L('All other devices signed out')); };
document.addEventListener('change', async e => {
  const a = e.target.dataset.actChange;
  if (a === 'idle') { const v = +e.target.value; if (await write(api().saveSettings({ idleMinutes: v }), L('Auto sign-out: {n} min', { n: num(v) }))) { P.perm.idleMinutes = v; P.resetIdle?.(); } }
  if (a === 'role') write(api().setStaffRole(e.target.dataset.id, e.target.value), L('{name}: {role}', { name: e.target.dataset.name, role: ROLE(e.target.value) }));
});
PAGES.settings = async () => {
  let body;
  if (S.setTab === 'general') {
    const s = await get('settings', () => api().settings()), cur = s.currency;
    body = `<section class="card" style="max-width:760px"><form class="form" id="sform" novalidate>
    <h2 style="font-size:19px">${L('Prices and trial')}</h2>
    <div class="two">${Object.keys(s.prices).map(p => `<label class="field">${L('{plan}, per month ({cur})', { plan: planName(p), cur })}<input name="price-${esc(p)}" type="number" min="1" max="500" value="${s.prices[p]}"></label>`).join('')}</div>
    <div class="two"><label class="field">${L('Free trial (days)')}<input name="trialDays" type="number" min="0" max="30" value="${s.trialDays}"></label><label class="field">${L('Tax added to invoices (%)')}<input name="taxPct" type="number" min="0" max="30" step="0.5" value="${s.taxPct}"><small>${L('Set this with your accountant for each country you sell in.')}</small></label></div>
    <div class="two"><label class="field">${L('Facilitator pay per session ({cur})', { cur })}<input name="perSession" type="number" min="0" max="500" value="${s.perSession}"><small>${L('Used for facilitator pay everywhere in the portal.')}</small></label></div>
    <h2 style="font-size:19px;margin-top:8px">${L('Sessions')}</h2>
    <div class="two"><p class="field"><b>${L('Session lengths')}</b><small>${esc(fmt.list(Object.entries(s.minutes).map(([p, m]) => L('{plan}: {n} min', { plan: planName(p), n: num(m) }))))}</small></p><p class="field"><b>${L('Language and time zone')}</b><small>${L('Each family’s language, location and time zone come from their own account settings.')}</small></p></div>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend style="margin-bottom:6px">${L('Worlds kids can pick')}</legend><div style="display:flex;gap:16px;flex-wrap:wrap">${Object.entries(s.worlds).map(([w, on]) => `<label class="check"><input type="checkbox" name="w-${esc(w)}" ${on ? 'checked' : ''}>${P.world(w)}</label>`).join('')}</div></fieldset>
    <h2 style="font-size:19px;margin-top:8px">${L('Privacy')}</h2>
    <label class="field">${L('Keep session chat for')}<select name="chatDays">${[30, 60, 90, 180].map(d => `<option value="${d}" ${s.chatDays === d ? 'selected' : ''}>${L('{n} days', { n: num(d) })}</option>`).join('')}</select><small>${L('After this, chat is deleted automatically. Scores and reports stay.')}</small></label>
    <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p>
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Save settings')}</button></div></form></section>`;
  } else if (S.setTab === 'security') {
    const [sec, set] = await Promise.all([get('security', () => api().security()), get('settings', () => api().settings())]);
    body = securityTab(sec, set);
  } else if (S.setTab === 'team') {
    const team = await get('team', () => api().team()), matrix = P.perm.matrix, roles = P.perm.roles;
    body = `<section class="card" style="margin-bottom:20px">${team.staff.map(p => `<div class="list-row">${av(p.name, '#172140')}<div class="grow"><b>${esc(p.name)}</b><small dir="ltr" style="text-align:start">${esc(p.email)}</small></div><select data-act-change="role" data-id="${esc(p.id)}" data-name="${esc(p.name)}" aria-label="${esc(L('Role for {name}', { name: p.name }))}" style="border:2px solid var(--line);border-radius:10px;padding:7px;font-weight:800;background:#fff" ${p.staffRole === 'owner' ? 'disabled' : ''}>${team.roles.filter(r => r !== 'owner' || p.staffRole === 'owner').map(r => `<option value="${r}" ${r === p.staffRole ? 'selected' : ''}>${ROLE(r)}</option>`).join('')}</select></div>`).join('')}${team.invites.map(i => `<div class="list-row"><span class="av" style="--c:#9aa1b8" aria-hidden="true">✉</span><div class="grow"><b dir="ltr">${esc(i.email)}</b><small>${L('Invited as {role}', { role: ROLE(i.role) })}</small></div>${pill('pill-y', L('Invite sent'))}</div>`).join('')}
      <div class="d-actions" style="margin-top:12px"><button type="button" class="btn btn-sm btn-y" data-act="inviteStaff">${icon('plus')}${L('Invite staff')}</button></div></section>
    <section class="card"><div class="card-head"><div><h2>${L('What each role can do')}</h2><p class="foot-note" style="margin:2px 0 0">${L('The backend enforces this table: a role never receives data it can’t see.')}</p></div></div><div class="heat-wrap"><table class="matrix"><thead><tr><th></th>${roles.map(r => `<th>${ROLE(r)}</th>`).join('')}</tr></thead><tbody>${matrix.map(m => `<tr><td><b>${PERM(m.key)}</b></td>${roles.map(r => `<td>${m.roles.includes(r) ? `<span class="yes" aria-label="${esc(L('Yes'))}">✓</span>` : `<span class="no" aria-label="${esc(L('No'))}">–</span>`}</td>`).join('')}</tr>`).join('')}<tr><td><b>${L('Pages')}</b></td>${roles.map(r => `<td>${num(Object.values(P.perm.pages).filter(x => x.includes(r)).length)}</td>`).join('')}</tr></tbody></table></div></section>`;
  } else if (S.setTab === 'config') body = await P.p37.config();
  else {
    const log = await get('audit', () => api().audit());
    body = `<section class="card">${log.map(a => `<div class="list-row"><span class="av" style="--c:#172140" aria-hidden="true">${esc(P.initials(a.by || L('System')))}</span><div class="grow"><b>${esc(a.detail || a.action)}</b><small>${esc(a.by || L('System'))}${a.role ? ` · ${esc(ROLE(a.role))}` : ''} · ${esc(ago(a.at))}</small></div></div>`).join('') || empty(L('Nothing logged yet.'), '')}</section>`;
  }
  return head(L('Settings'), L('Prices, sessions, privacy, staff roles and a log of every change.')) +
    tabs('setTab', [['general', L('General')], ['team', L('Team and roles')], ['security', L('Security')], ['config', L('Programme settings')], ['audit', L('Audit log')]], S.setTab) + body;
};
document.addEventListener('submit', async e => {
  if (e.target.id === 'sform') {
    e.preventDefault();
    const f = e.target, prices = {}, worlds = {};
    for (const el of f.elements) { if (el.name?.startsWith('price-')) prices[el.name.slice(6)] = +el.value; if (el.name?.startsWith('w-')) worlds[el.name.slice(2)] = el.checked; }
    try { await api().saveSettings({ prices, worlds, trialDays: +f.trialDays.value, taxPct: +f.taxPct.value || 0, perSession: +f.perSession.value, chatDays: +f.chatDays.value }); }
    catch (x) { errOut(f).textContent = x.field ? L('Please check: {field}', { field: f.querySelector(`[name="${x.field}"]`)?.closest('label')?.firstChild.textContent.trim() || x.field }) : F.errorText(x); return; }
    try { F.config = await F.api.config.get(); } catch (x) { /* keeps the old copy until the next page load */ }
    fresh(); render(); toast(L('Settings saved'));
  }
  if (e.target.id === 'staffinvite') {
    e.preventDefault(); const f = e.target;
    if (!f.checkValidity()) { errOut(f).textContent = L('Please type an email address.'); return; }
    if (await write(api().inviteStaff({ email: f.email.value.trim(), role: f.role.value }), L('Invite sent'))) closeDrawer();
  }
});
ACTS.inviteStaff = () => openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">+</span>`, L('Invite staff'), L('They get an email to set up their account and two-step sign-in.')) + `<div class="d-body"><form class="form" id="staffinvite" novalidate><label class="field">${L('Email')}<input name="email" type="email" required maxlength="80" dir="ltr" autofocus></label><label class="field">${L('Role')}<select name="role">${P.perm.roles.filter(r => r !== 'owner').map(r => `<option value="${r}">${ROLE(r)}</option>`).join('')}</select></label><p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p><div class="d-actions"><button class="btn btn-y" type="submit">${L('Send invite')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);

/* ---------- richer guardian panel ---------- */
EXT.guardian.push(g => sect(L('Account'), rows([[L('Consent'), g.consent.status === 'given' ? pill('pill-green', L('Given · version {v}', { v: esc(g.consent.version) })) : g.consent.status === 'missing' ? pill('pill-coral', L('Missing')) : pill('pill-y', L('Needs renewal · version {v}', { v: esc(g.consent.version) }))], [L('Found us via'), g.referral ? `<span class="code" dir="ltr">${esc(g.referral)}</span>` : L('Search or word of mouth')], [L('Language'), esc(F.i18n.LANGS[g.language]?.name || g.language || '–')], [L('Time zone'), esc(P.tzName(g.tz))]])) +
  (g.tickets?.length ? sect(L('Support tickets'), `<div class="rows">${g.tickets.map(x => `<div data-open="ticket:${esc(x.id)}" role="button" tabindex="0" class="clickable"><span class="grow">${esc(x.subject)}</span>${st(x)}</div>`).join('')}</div>`) : ''));
})();
