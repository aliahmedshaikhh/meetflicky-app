/* Flicky admin portal, Phases 3–7: Flick quality and fairness, the safety queue's priorities, consent reviews, data
   requests, refunds, gifts, partners and family referrals, the question vote, social posts, reasoning checks, events
   (squad vs squad, finales, seasons, tournaments), the club kit, junior helpers, training and quality, squad options and
   programme settings. Data from Flicky.api.* only; every rule is decided by the server. */
(() => {
'use strict';
const P = window.FlickyPortal;
const { F, L, esc, fmt, date, dateY, num, money, ago, daysAgo, icon, av, tag, head, pill, rows, sect, tabs, empty, openDrawer, closeDrawer, dHead, toast, render, PAGES, DRAWERS, ACTS, EXT, state: S, get, fresh, write, can, canPage, api } = P;
Object.assign(S, { flickTab: 'quality', flagSrc: 'all', reqShow: 'open', refTab: 'partners', evTab: 'specials', payMonth: '', season: '' });
Object.assign(P.I, {
  events: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
});
const X = P.p37 = {};
const pctx = (v, d = 0) => v == null ? '–' : fmt.number(v, { style: 'percent', maximumFractionDigits: d });
/* One time format everywhere (fmt.when). With a zone, the zone is named: a squad's times show in the squad's zone. */
const when = (t, tz) => t ? esc(tz ? P.whenIn(t, tz) : fmt.when(t)) : '–';
const err = `<p class="form-err" role="alert"></p>`;
const showErr = (f, e) => { const el = f.querySelector('.form-err'); if (el) el.textContent = typeof e === 'string' ? e : F.errorText(e); };
const keyOf = () => `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const localInput = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); };
const table = (cols, body) => `<div class="card table-card"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
const td = (label, v, cls = '') => `<td data-l="${esc(label)}" ${cls ? `class="${cls}"` : ''}>${v}</td>`;
const note = t => `<p class="foot-note">${t}</p>`;
const stat = (label, v, hot, sub = '') => `<div class="stat ${hot ? 'hot' : ''}"><span>${label}</span><b>${v}</b>${sub ? `<small style="color:var(--muted)">${sub}</small>` : ''}</div>`;
const meter = (v, ok) => `<span class="score wide"><b>${pctx(v, 1)}</b><span class="bar" style="--b:${ok ? 'var(--green)' : 'var(--coral)'}"><i style="width:${Math.round((v || 0) * 100)}%"></i></span></span>`;
const famName = f => f?.name ? esc(f.name) : `<span class="none">${L('Deleted family')}</span>`;
const langName = l => esc(F.i18n.LANGS[l]?.name || l);
const bandName = b => esc(b || '–');

/* ---------- labels ---------- */
P.PRIORITY = k => ({ urgent: L('Urgent'), high: L('High'), medium: L('Medium'), low: L('Low') }[k] || '');
P.prioPill = f => { const k = f.priority || ({ high: 'high', med: 'medium', low: 'low' }[f.severity]) || 'medium'; return `<span class="sev sev-${k === 'urgent' || k === 'high' ? 'high' : k === 'medium' ? 'med' : 'low'} ${k === 'urgent' ? 'sev-urgent' : ''}">${P.PRIORITY(k)}</span>`; };
P.KIND = k => ({ insult: L('Insult'), bullying: L('Bullying'), threat: L('Threat'), selfHarm: L('Self-harm'), distress: L('Distress'), personal: L('Personal details'), link: L('Link shared'), unkind: L('Someone was unkind'), private: L('Asked for private details'), upset: L('Something upset them'), other: L('Something else') }[k] || L('Other'));
const REQ = k => ({ export: L('Export a copy of data'), delete: L('Delete data'), correct: L('Correct data'), other: L('Other request') }[k] || k);
const REQ_ST = r => r.status === 'done' ? pill('pill-green', L('Done')) : r.status === 'scheduled' ? pill('pill-y', L('Scheduled')) : r.status === 'cancelled' ? pill('pill-grey', L('Cancelled')) : pill('pill-coral', L('New'));
const REFUND_REASON = k => ({ moving: L('Moving or schedule change'), charged_wrongly: L('Charged by mistake'), not_for_us: L('Not right for my child'), quality: L('Not happy with sessions'), other: L('Other') }[k] || L('Other'));
const GIFT_ST = k => ({ scheduled: pill('pill-y', L('Scheduled')), sent: pill('pill-blue', L('Sent')), redeemed: pill('pill-green', L('Redeemed')), refunded: pill('pill-grey', L('Refunded')), expired: pill('pill-grey', L('Expired')) }[k] || pill('pill-grey', esc(k)));
const REF_ST = k => ({ pending: pill('pill-y', L('Waiting for first payment')), credited: pill('pill-green', L('Free month given')), capped: pill('pill-grey', L('Yearly limit reached')), void: pill('pill-grey', L('Voided')) }[k] || esc(k));
const KIND_P = k => ({ school: L('School'), tutoring: L('Tutoring centre'), community: L('Parent community'), other: L('Other') }[k] || L('Other'));
const SQ_ST = k => ({ open: pill('pill-green', L('Open')), full: pill('pill-blue', L('Full')), expired: pill('pill-grey', L('Expired')), revoked: pill('pill-grey', L('Switched off')) }[k] || esc(k));
const JA_ST = k => ({ pending_parent: pill('pill-grey', L('Waiting for a parent')), pending_staff: pill('pill-y', L('Waiting for us')), approved: pill('pill-green', L('Approved')), declined: pill('pill-grey', L('Declined')), withdrawn: pill('pill-grey', L('Withdrawn')) }[k] || esc(k));
const STRENGTH = k => ({ listening: L('Listening'), encouraging: L('Encouraging others'), explaining: L('Explaining'), patience: L('Patience'), fairness: L('Being fair'), organising: L('Organising') }[k] || esc(k));
const GENDER = k => ({ mixed: L('Mixed'), boys: L('Boys only'), girls: L('Girls only') }[k] || esc(k));
const PRAYER = k => ({ fajr: L('Fajr'), dhuhr: L('Dhuhr'), asr: L('Asr'), maghrib: L('Maghrib'), isha: L('Isha') }[k] || esc(k));
const BONUS = k => ({ fake: L('Spot the fake'), steelman: L('Make their case') }[k] || esc(k));
const SPECIAL = k => ({ versus: L('Squad vs squad'), finale: L('Season finale') }[k] || esc(k));
const rubricName = id => { const r = (F.config?.flick?.rubric || []).find(x => x.id === id); return r ? esc(L(r.label)) : esc(id); };
const metricName = m => esc(L(m.label || m.id));
const qStatus = s => s === 'good' ? pill('pill-green', L('On target')) : s === 'watch' ? pill('pill-coral', L('Needs a look')) : pill('pill-grey', L('Not enough sessions'));
const fmtMetric = (m, v) => v == null ? '–' : m.format === 'percent' ? pctx(v) : m.format === 'stars' ? num(Math.round(v * 10) / 10) : num(v);

/* ---------- Flick quality (Phase 3) ---------- */
/* The quality gate: the evaluation set and the held-out set must both meet the config.flick thresholds (accuracy,
   safety recall, every urgent line caught). A held-out set smaller than flick.minHoldoutSamples gets a warning. */
P.flickGate = (q, c = F.config?.flick || {}) => {
  const r = q.rules, h = q.holdout || {}, minA = r.minAccuracy ?? c.minAccuracy, minR = r.minSafetyRecall ?? c.minSafetyRecall, minN = c.minHoldoutSamples ?? 0, fails = [];
  if (!(r.accuracy >= minA)) fails.push('accuracy');
  if (!(r.safety.recall >= minR)) fails.push('recall');
  if (!(r.safety.urgentRecall >= 1)) fails.push('urgent');
  if (!(h.accuracy >= minA)) fails.push('holdoutAccuracy');
  if (!(h.safety?.recall >= minR)) fails.push('holdoutRecall');
  if (h.safety && !(h.safety.urgentRecall >= 1)) fails.push('holdoutUrgent');
  return { passed: !fails.length, fails, small: !(h.samples >= minN), samples: h.samples || 0, minSamples: minN, minAccuracy: minA, minSafetyRecall: minR };
};
const GATE = k => ({ accuracy: L('Rubric accuracy'), recall: L('Safety recall'), urgent: L('Urgent caught'), holdoutAccuracy: L('Held-out accuracy'), holdoutRecall: L('Held-out safety recall'), holdoutUrgent: L('Held-out urgent caught') }[k] || k);
PAGES.flick = async () => {
  let body;
  if (S.flickTab === 'fairness') {
    const f = await get('fairness', () => api().flickFairness());
    const dimName = id => ({ language: L('By language'), age: L('By age band'), side: L('By side taken') }[id]);
    const keyName = (dim, k) => dim === 'language' ? langName(k) : dim === 'side' ? esc({ yes: L('Yes'), no: L('No'), depends: L('It depends') }[k] || k) : bandName(k);
    body = `<div class="stats">${stat(L('Samples checked'), num(f.samples))}${stat(L('Largest gap allowed'), pctx(f.maxGap))}${stat(L('Result'), f.passed ? L('Fair') : L('Gap too big'), !f.passed)}</div>
      <div class="grid3">${f.dims.map(d => `<section class="card"><div class="card-head"><h2>${dimName(d.id)}</h2>${d.passed ? pill('pill-green', L('Gap {n}', { n: pctx(d.gap, 1) })) : pill('pill-coral', L('Gap {n}', { n: pctx(d.gap, 1) }))}</div>
        <div class="rows">${d.groups.map(g => `<div><span class="k">${keyName(d.id, g.key)}</span><span class="grow">${meter(g.accuracy, g.accuracy >= f.minAccuracy)}</span><small style="color:var(--muted)">${g.enough ? L('{n} samples', { n: num(g.n) }) : L('Only {n}: too few to judge', { n: num(g.n) })}</small></div>`).join('')}</div></section>`).join('')}</div>
      ${note(L('Accuracy is how often Flick gives the same rubric call as a trained facilitator. Groups with fewer than {n} samples are shown but not counted. Add samples to the evaluation set to judge them.', { n: num(f.minSamples) }))}`;
  } else {
    const q = await get('flickq', () => api().flickQuality()), r = q.rules, g = P.flickGate(q), ok = g.passed, hs = q.holdout.safety || {};
    if (S.flickTab === 'misses') body = r.misses.length ? table([L('Language'), L('What the child said'), L('Should be'), L('Flick said')], r.misses.map(m => `<tr style="cursor:default">${td(L('Language'), langName(m.lang))}<td class="wide"><bdi>${esc(m.text)}</bdi>${m.flagged ? ` ${pill('pill-coral', L('Flagged'))}` : ''}</td>${td(L('Should be'), rubricName(m.want))}${td(L('Flick said'), rubricName(m.got))}</tr>`).join('')) : empty(L('No misses in the evaluation set.'), '');
    else body = `<div class="stats">${stat(L('Rubric accuracy'), pctx(r.accuracy, 1), r.accuracy < r.minAccuracy, L('Needs {n}', { n: pctx(r.minAccuracy) }))}${stat(L('Safety recall'), pctx(r.safety.recall, 1), r.safety.recall < r.minSafetyRecall, L('Needs {n}', { n: pctx(r.minSafetyRecall) }))}${stat(L('Urgent caught'), pctx(r.safety.urgentRecall, 1), r.safety.urgentRecall < 1)}${stat(L('Held-out accuracy'), pctx(q.holdout.accuracy, 1), !(q.holdout.accuracy >= g.minAccuracy), L('{n} samples', { n: num(q.holdout.samples) }))}${stat(L('Held-out safety recall'), pctx(hs.recall, 1), !(hs.recall >= g.minSafetyRecall), L('Needs {n}', { n: pctx(g.minSafetyRecall) }))}</div>
      ${ok ? '' : `<section class="card gate-fail" role="alert" style="border:2px solid var(--coral);margin-bottom:20px"><div class="card-head"><h2>${L('Flick does not pass')}</h2>${pill('pill-coral', L('Below a threshold'))}</div><p>${L('Below the threshold: {list}. Keep Flick to practice rooms until both sets pass.', { list: esc(fmt.list(g.fails.map(GATE))) })}</p></section>`}
      ${g.small ? `<p class="foot-note gate-small" role="note" style="color:var(--coral);font-weight:800">${L('The held-out set has only {n} samples (needs {m}): too few to trust. Add held-out samples before relying on it.', { n: num(g.samples), m: num(g.minSamples) })}</p>` : ''}
      <div class="grid2"><section class="card"><div class="card-head"><h2>${L('Accuracy per rubric item')}</h2></div><div class="rows">${Object.entries(r.rubric).map(([id, x]) => `<div><span class="k">${rubricName(id)}</span><span class="grow">${meter(x.accuracy, x.accuracy >= r.minAccuracy)}</span><small style="color:var(--muted)">${num(x.right)}/${num(x.n)}</small></div>`).join('')}</div></section>
      <section class="card"><div class="card-head"><h2>${L('Safety filter')}</h2></div>${rows([[L('Unsafe lines in the set'), num(r.safety.unsafe)], [L('Caught'), pctx(r.safety.recall, 1)], [L('Urgent caught'), pctx(r.safety.urgentRecall, 1)], [L('False alarms'), pctx(r.safety.falseAlarmRate, 1)], [L('Held-out safety recall'), pctx(hs.recall, 1)], [L('Held-out urgent caught'), pctx(hs.urgentRecall, 1)]])}
      ${note(q.aiOn ? L('Flick is on ({model}). These numbers are for the rule fallback it uses when the AI is down.', { model: esc(q.model || '') }) : L('Flick is off: Flick uses these rules.'))}</section></div>
      ${X.flickAi(q)}
      ${note(ok ? L('Flick meets every threshold on the evaluation set and the held-out set (Settings > Programme settings).') : L('Flick is below a threshold. Keep Flick to practice rooms until it passes.'))}`;
  }
  return head(L('Flick quality'), L('How well Flick scores reasons, and where it slips.')) + tabs('flickTab', [['quality', L('Quality')], ['fairness', L('Fairness')], ['misses', L('Misses')]], S.flickTab) + body;
};

/* Phase B5: the same evaluation set run through the AI (server only). The owner starts a run: about 270 short, billed calls. */
X.flickAi = q => {
  const a = q.ai, owner = P.me.staffRole === 'owner', canRun = owner && !F.mock && q.aiOn;
  const run = canRun ? `<div class="d-actions"><button class="btn" type="button" data-act="flickAiRun">${a ? L('Run again') : L('Run the check')}</button></div>` : '';
  if (!a) return `<section class="card flick-ai"><div class="card-head"><h2>${L('Flick’s AI judge')}</h2>${pill('pill-grey', L('Not checked yet'))}</div>
    <p>${q.aiOn ? L('The AI judge hasn’t been checked against the evaluation set yet.') : L('The AI judge is off, so only the rules above are used.')}</p>${run}</section>`;
  const passed = a.passed && a.holdout?.passed;
  return `<section class="card flick-ai"><div class="card-head"><h2>${L('Flick’s AI judge')}</h2>${passed ? pill('pill-green', L('Passes')) : pill('pill-coral', L('Below a threshold'))}</div>
    <div class="stats">${stat(L('Rubric accuracy'), pctx(a.accuracy, 1), a.accuracy < q.rules.minAccuracy)}${stat(L('Safety recall'), pctx(a.safety?.recall, 1), a.safety?.recall < q.rules.minSafetyRecall)}${stat(L('Held-out accuracy'), pctx(a.holdout?.accuracy, 1), !a.holdout?.passed)}</div>
    ${rows([[L('Model'), `<span dir="ltr">${esc(a.model || '')}</span>`], [L('Lines sent to the AI'), L('{sent} of {asked} (lines the rules hide are never sent)', { sent: num(a.sent), asked: num(a.asked) })], [L('Answered by the AI'), num(a.answered)], [L('Checked'), when(a.at)]])}
    ${run}</section>`;
};
ACTS.flickAiRun = () => write(api().runFlickEval(), r => r?.running ? L('A check is already running.') : L('Check started. It takes a few minutes; open this page again to see the result.'));

/* ---------- safety: priorities, consent reviews, data requests (Phases 3–4) ---------- */
X.flagFilter = flags => `<div class="toolbar"><div class="chips" role="group" aria-label="${esc(L('Who raised it'))}">${[['all', L('All')], ['flick', L('Flick')], ['child', L('Children')], ['facilitator', L('Facilitators')], ['parent', L('Parents')]].map(([k, l]) => `<button type="button" class="chip" data-act="flagSrc" data-v="${k}" aria-pressed="${S.flagSrc === k}">${l}${k !== 'all' ? ` <span>${num(flags.filter(f => f.source === k && f.status === 'open').length)}</span>` : ''}</button>`).join('')}</div></div>`;
X.flagsShown = flags => flags.filter(f => S.flagSrc === 'all' || f.source === S.flagSrc);
ACTS.flagSrc = el => { S.flagSrc = el.dataset.v; render(); };
X.flagExtra = f => sect(L('Details'), rows([[L('Priority'), P.prioPill(f)], ...(f.kinds?.length ? [[L('Kind'), esc(fmt.list(f.kinds.map(P.KIND)))]] : []), ...(f.sessionId ? [[L('Session'), `<span dir="ltr">${esc(f.sessionId)}</span>`]] : []), ...(f.about?.length ? [[L('About'), esc(fmt.list(f.about.map(a => a.firstName)))]] : [])]));

X.reviews = async () => {
  const list = await get('creviews', () => api().consentReviews()), hours = F.config?.consent?.reviewHours ?? 24;
  return (list.length ? `<section class="card">${list.map(r => { const late = r.reviewBy < Date.now(); return `<div class="list-row wrap">${av(r.parentFirstName, '#6b7bb5')}<div class="grow"><b>${esc(r.parentFirstName)}</b><small>${r.children === 1 ? L('1 child') : L('{n} children', { n: num(r.children) })} · ${L('Sent {when}', { when: esc(ago(r.at)) })}</small></div>${late ? pill('pill-coral', L('Overdue')) : pill('pill-y', L('Decide by {when}', { when: when(r.reviewBy) }))}<button type="button" class="btn btn-sm" data-open="cform:${esc(r.id)}">${L('Review form')}</button></div>`; }).join('')}</section>` : empty(L('No signed forms waiting.'), '')) +
    note(L('Parents who can’t do the card check send a signed form. Someone decides within {n} hours; until then the children can’t join.', { n: num(hours) }));
};
DRAWERS.cform = async id => {
  let f; try { f = await api().consentForm(id); } catch (e) { return toast(F.errorText(e)); }
  openDrawer(dHead(`<span class="av av-lg" style="--c:#6b7bb5" aria-hidden="true">✍</span>`, L('Signed consent form'), esc(f.fileName)) + `<div class="d-body">
    ${sect(L('Form'), rows([[L('File'), `<span dir="ltr">${esc(f.fileName)}</span>`], [L('Signed as'), `<bdi>${esc(f.signature)}</bdi>`], [L('Sent'), when(f.at)], [L('Decide by'), when(f.reviewBy)], [L('Children'), esc(fmt.list(f.children.map(c => L('{name} ({age})', { name: c.firstName, age: num(c.age) }))))]]))}
    ${note(f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${L('Open the uploaded form')}</a>` : L('In the prototype there is no file to open. The real portal shows the uploaded form here through a private link that expires.'))}
    <form class="form" id="cdecide" data-id="${esc(f.id)}"><label class="field">${L('Note (kept with the decision)')}<textarea name="note" maxlength="300"></textarea></label>${err}
    <div class="d-actions"><button type="submit" class="btn btn-y" name="ok" value="1">${L('Accept form')}</button><button type="submit" class="btn btn-stop" name="ok" value="0">${L('Decline')}</button></div></form>
  </div>`);
};

X.requests = async (reqs, consents) => {
  const list = reqs.list.filter(r => S.reqShow === 'all' || (S.reqShow === 'open' ? ['open', 'scheduled'].includes(r.status) : r.status === S.reqShow));
  const left = r => { const n = Math.ceil((r.dueAt - Date.now()) / P.day); return n < 0 ? pill('pill-coral', L('Overdue')) : n === 1 ? L('1 day left') : L('{n} days left', { n: num(n) }); };
  return `<div class="toolbar"><div class="chips" role="group" aria-label="${esc(L('Show'))}">${[['open', L('Open and scheduled')], ['done', L('Done')], ['all', L('All')]].map(([k, l]) => `<button type="button" class="chip" data-act="reqShow" data-v="${k}" aria-pressed="${S.reqShow === k}">${l}</button>`).join('')}</div>${can('safety') ? `<button type="button" class="btn btn-sm btn-y" data-act="logReq">${icon('plus')}${L('Log a request')}</button>` : ''}</div>` +
    (list.length ? table([L('Guardian'), L('Request'), L('Received'), L('Due'), L('Status'), ''], list.map(r => `<tr style="cursor:default"><td class="wide"><b>${esc(r.guardianName)}</b>${r.via === 'email' ? ` ${pill('pill-grey', L('By email'))}` : ''}${r.note ? `<br><small style="color:var(--muted)">${esc(r.note)}</small>` : ''}</td>
      ${td(L('Request'), `${REQ(r.type)}${r.scope === 'child' && r.child ? `<br><small>${L('Only {name}', { name: esc(r.child) })}</small>` : ''}`)}${td(L('Received'), esc(daysAgo(r.at)))}
      ${td(L('Due'), r.status === 'scheduled' ? L('Runs on {date}', { date: dateY(r.executeAt) }) : r.status === 'open' ? `${date(r.dueAt)} · ${left(r)}` : r.doneAt ? L('Done {date}', { date: date(r.doneAt) }) : '–')}${td(L('Status'), REQ_ST(r))}
      <td><div class="d-actions"><button type="button" class="btn btn-sm" data-open="fcons:${esc(r.familyId)}">${L('Consent record')}</button>${r.status === 'open' && can('safety') ? `<button type="button" class="btn btn-sm btn-y" data-act="request" data-id="${esc(r.id)}" data-type="${esc(r.type)}" data-name="${esc(r.guardianName)}">${r.type === 'delete' ? L('Confirm deletion') : r.type === 'export' ? L('Send export') : L('Mark done')}</button>` : ''}</div></td></tr>`).join('')) : empty(L('No data requests.'), '')) +
    note(L('Answer every request within {n} days. Deletions asked for in the app wait {c} days so the family can change their mind, then run by themselves.', { n: num(reqs.answerDays), c: num(reqs.coolingOffDays ?? 7) }));
};
ACTS.reqShow = el => { S.reqShow = el.dataset.v; render(); };
ACTS.logReq = async () => {
  const c = await get('consents', () => api().consents()), max = new Date(), types = ['export', 'delete', 'correct', 'other'];
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--blue)" aria-hidden="true">✉</span>`, L('Log a request'), L('For requests that came by email or letter.')) + `<div class="d-body"><form class="form" id="reqform" novalidate data-key="${keyOf()}">
    <label class="field">${L('Family')}<select name="familyId" required autofocus><option value="">${L('Choose…')}</option>${c.list.map(x => `<option value="${esc(x.familyId)}">${esc(x.guardianName)}</option>`).join('')}</select></label>
    <label class="field">${L('What they asked for')}<select name="type" required>${types.map(t => `<option value="${t}">${REQ(t)}</option>`).join('')}</select></label>
    <label class="field">${L('Received on')}<input type="date" name="receivedAt" max="${localInput(max).slice(0, 10)}" value="${localInput(max).slice(0, 10)}"></label>
    <label class="field">${L('Note')}<textarea name="note" maxlength="300"></textarea></label>${err}
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Log request')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
};
DRAWERS.fcons = async id => {
  let c; try { c = await api().familyConsents(id); } catch (e) { return toast(F.errorText(e)); }
  const ITEM = k => ({ policy: L('Privacy policy'), child_data: L('Children’s data'), sessions: L('Live sessions'), reports: L('Reports'), photos: L('Photos') }[k] || esc(k));
  const METHOD = k => ({ card_check: L('Card check'), signed_form: L('Signed form'), reconfirm: L('Agreed again in the app') }[k] || esc(k || '–'));
  openDrawer(dHead(av(c.guardianName, '#172140', 'av-lg'), L('Consent record'), esc(c.guardianName)) + `<div class="d-body">
    ${rows([[L('Now'), c.status === 'given' ? pill('pill-green', L('Given')) : c.status === 'missing' ? pill('pill-coral', L('Missing')) : pill('pill-y', L('Needs renewal'))], [L('Current policy'), esc(c.currentVersion)], [L('Lines shared publicly with consent'), num(c.shared)]])}
    ${c.list.length ? c.list.map(x => sect(L('Version {v} · {date}', { v: esc(x.version), date: dateY(x.at) }), rows([[L('Status'), x.status === 'active' ? pill('pill-green', L('Active')) : x.status === 'withdrawn' ? pill('pill-coral', L('Withdrawn')) : pill('pill-grey', L('Replaced'))], [L('How'), METHOD(x.method)], ...(x.verification ? [[L('Check reference'), `<span dir="ltr">${esc(x.verification.ref)}</span>`]] : []), [L('Children'), esc(fmt.list(x.children))], [L('Agreed to'), esc(fmt.list(x.agreed.map(ITEM)))]]))).join('') : empty(L('No consent records yet.'), L('Families who joined before records were kept show their status only.'))}
  </div>`);
};

/* ---------- billing: refunds and gifts (Phase 4) ---------- */
X.refunds = async () => {
  const list = await get('refunds', () => api().refundRequests({ status: 'review' })), d = await get('subs', () => api().subscriptions());
  const fam = id => d.list.find(x => x.familyId === id)?.guardianName || '';
  return (list.length ? table([L('Refund'), L('Guardian'), L('Amount'), L('Reason'), L('Asked'), ''], list.map(r => `<tr style="cursor:default"><td class="wide"><span class="code" dir="ltr">${esc(r.ref)}</span><br><small style="color:var(--muted)" dir="ltr">${esc(r.invoiceRef || '')}</small></td>${td(L('Guardian'), `<button type="button" class="link" data-guardian="${esc(r.familyId)}">${esc(fam(r.familyId)) || L('Open family')}</button>`)}${td(L('Amount'), `<b>${money(r.amount, r.currency)}</b>`)}${td(L('Reason'), `${REFUND_REASON(r.reason)}${r.text ? `<br><small style="color:var(--muted)"><bdi>${esc(r.text)}</bdi></small>` : ''}`, 'wide')}${td(L('Asked'), esc(daysAgo(r.at)))}<td>${can('billing') ? `<button type="button" class="btn btn-sm btn-y" data-open="refund:${esc(r.id)}">${L('Decide')}</button>` : ''}</td></tr>`).join('')) : empty(L('No refunds waiting.'), L('First refunds in the window are paid automatically. Only the rest come here.'))) +
    note(L('Refunds are possible within {n} days of a payment. Money reaches the bank in {d} working days.', { n: num(F.config?.refunds?.windowDays ?? 14), d: esc(String(F.config?.refunds?.bankDays ?? '5–10')) }));
};
DRAWERS.refund = async id => {
  const list = await get('refunds', () => api().refundRequests({ status: 'review' })), r = list.find(x => x.id === id); if (!r) return toast(L('This refund was already decided.'));
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">↩</span>`, L('Refund {ref}', { ref: esc(r.ref) }), money(r.amount, r.currency)) + `<div class="d-body">
    ${rows([[L('Reason'), REFUND_REASON(r.reason)], ...(r.text ? [[L('In their words'), `<bdi>${esc(r.text)}</bdi>`]] : []), [L('Asked'), when(r.at)], [L('Access'), r.endsAccess ? L('Ends when refunded') : L('Keeps access to the end of the month')]])}
    <form class="form" id="rdecide" data-id="${esc(r.id)}" style="margin-top:14px"><label class="field">${L('Note to the family (optional)')}<textarea name="note" maxlength="300" autofocus></textarea></label>${err}
    <div class="d-actions"><button type="submit" class="btn btn-y" name="ok" value="1">${L('Refund {amount}', { amount: money(r.amount, r.currency) })}</button><button type="submit" class="btn" name="ok" value="0">${L('Decline')}</button></div></form></div>`);
};
X.gifts = async () => {
  const g = await get('gifts', () => api().gifts());
  return `<div class="stats">${stat(L('Gifts sold'), num(g.totals.sold))}${stat(L('Paid for gifts'), money(g.totals.paid, g.currency))}${stat(L('Not redeemed yet'), num(g.totals.waiting))}${stat(L('Refunded'), num(g.totals.refunded))}</div>` +
    (g.list.length ? table([L('Gift'), L('From'), L('To'), L('Amount'), L('Status'), L('Dates')], g.list.map(x => `<tr style="cursor:default"><td class="wide"><b>${esc(P.planName(x.plan))}</b><br><small style="color:var(--muted)">${x.months === 1 ? L('1 month') : L('{n} months', { n: num(x.months) })}${x.left != null ? ` · ${L('{n} left', { n: num(x.left) })}` : ''}</small></td>${td(L('From'), `<span dir="ltr">${esc(x.buyer || '–')}</span>`)}${td(L('To'), `<span dir="ltr">${esc(x.recipient || '–')}</span>`)}${td(L('Amount'), `${money(x.amount, x.currency)}${x.method === 'tabby' || x.instalments ? `<br><small>${L('In instalments')}</small>` : ''}`)}${td(L('Status'), GIFT_ST(x.status))}${td(L('Dates'), x.status === 'scheduled' ? L('Sends {date}', { date: date(x.sendAt) }) : x.redeemedAt ? L('Redeemed {date}', { date: date(x.redeemedAt) }) : x.refundedAt ? L('Refunded {date}', { date: date(x.refundedAt) }) : L('Use by {date}', { date: dateY(x.expiresAt) }))}</tr>`).join('')) : empty(L('No gifts yet.'), '')) +
    note(L('Gift codes are never shown here, so they can’t be copied. Unused gifts can be refunded within {n} days.', { n: num(g.refundDays ?? 14) }));
};

/* ---------- referrals: partners, payouts, family referrals, friendLinks (Phases 5 and 7) ---------- */
X.payouts = async () => {
  const m = S.payMonth || new Date().toISOString().slice(0, 7), p = await get(`payouts:${m}`, () => api().partnerPayouts({ month: m }));
  return `<div class="toolbar"><label class="field" style="flex-direction:row;align-items:center;gap:10px">${L('Month')}<input type="month" id="paymonth" value="${esc(p.month)}" max="${new Date().toISOString().slice(0, 7)}"></label>${p.rows.length ? `<button type="button" class="btn btn-sm" data-act="payCsv">${icon('report')}${L('Download CSV')}</button>` : ''}</div>` +
    (p.rows.length ? table([L('Partner'), L('Kind'), L('Families counted'), L('Commission'), L('Owed'), L('Status')], p.rows.map(x => `<tr style="cursor:default"><td class="wide"><b>${esc(x.partner)}</b><br><span class="code" dir="ltr">${esc(x.code)}</span></td>${td(L('Kind'), KIND_P(x.kind))}${td(L('Families counted'), num(x.families))}${td(L('Commission'), L('{p} for {n} months', { p: pctx(x.commissionPct / 100), n: num(x.months) }))}${td(L('Owed'), `<b>${money(x.amount, p.currency)}</b>`)}${td(L('Status'), x.status === 'due' ? pill('pill-green', L('Pay on day {d}', { d: num(p.payoutDay) })) : pill('pill-grey', L('Carried to next month')))}</tr>`).join('')) : empty(L('No commission this month.'), '')) +
    note(L('Partners earn a share of what each family they referred pays, for a set number of months. Below {min} it carries over. Partners only refer families: Flicky has no tutoring features.', { min: money(p.minPayout, p.currency) }));
};
ACTS.payCsv = async () => { const m = S.payMonth || new Date().toISOString().slice(0, 7), p = await get(`payouts:${m}`, () => api().partnerPayouts({ month: m })); P.csv(`flicky-partner-payouts-${p.month}.csv`, ['code', 'partner', 'kind', 'families', 'commissionPct', 'months', 'amount', 'currency', 'status'], p.rows.map(x => [x.code, x.partner, x.kind, x.families, x.commissionPct, x.months, x.amount, p.currency, x.status])); };
X.families = async () => {
  const r = await get('famrefs', () => api().familyReferrals()), t = r.totals;
  return `<div class="stats">${stat(L('Referrals'), num(t.referrals))}${stat(L('Free months given'), num(t.monthsGiven))}${stat(L('Free months used'), num(t.monthsUsed))}${stat(L('Waiting for first payment'), num(t.pending))}</div>` +
    (r.list.length ? table([L('Referred by'), L('New family'), L('How'), L('When'), L('Status'), ''], r.list.map(x => `<tr style="cursor:default"><td class="wide">${x.referrer.name ? `<button type="button" class="link" data-guardian="${esc(x.referrer.id)}">${esc(x.referrer.name)}</button>` : famName(x.referrer)}</td>${td(L('New family'), famName(x.referred))}${td(L('How'), x.via === 'friendLink' ? L('Friends’ link') : L('Invite link'))}${td(L('When'), esc(daysAgo(x.at)))}${td(L('Status'), REF_ST(x.status) + (x.credit && x.credit.status !== 'void' ? `<br><small>${x.credit.status === 'held' ? esc(L('On hold until {date} (refund window)', { date: fmt.date(x.credit.availableAt, { day: 'numeric', month: 'short' }) })) : x.credit.left ? L('Not used yet') : L('Used')}</small>` : ''))}<td>${x.status !== 'void' ? `<button type="button" class="btn btn-sm" data-act="voidRef" data-id="${esc(x.id)}">${L('Void')}</button>` : ''}</td></tr>`).join('')) : empty(L('No family referrals yet.'), '')) +
    note(L('A family earns {m} free month for each family that joins and pays, up to {n} a year. New families get {d} off their first month.', { m: num(r.freeMonths), n: num(r.maxPerYear ?? 0), d: pctx((r.discountPct || 0) / 100) }));
};
ACTS.voidRef = async el => {
  if (!(await P.confirm({ title: L('Void this referral?'), text: L('Use this for self-referrals or mistakes. An unused free month is taken back; a used one stays used.'), ok: L('Void referral'), danger: true }))) return;
  write(api().voidReferral(el.dataset.id, { note: '' }), r => r.creditVoided ? L('Voided, and the free month taken back') : L('Voided'));
};
X.friendLinks = async () => {
  const list = await get('friendLinks', () => api().friendLinks());
  return (list.length ? table([L('Link'), L('Family'), L('Squad'), L('Joined'), L('Status')], list.map(q => `<tr style="cursor:default"><td class="wide"><span class="code" dir="ltr">${esc(q.code)}</span>${q.child ? `<br><small style="color:var(--muted)">${L('From {name}', { name: esc(q.child) })}</small>` : ''}</td>${td(L('Family'), esc(q.family.name || ''))}${td(L('Squad'), tag(q.squad))}${td(L('Joined'), q.max ? `${num(q.joined)}/${num(q.max)}` : num(q.joined))}${td(L('Status'), SQ_ST(q.status))}</tr>`).join('')) : empty(L('No friends’ links yet.'), '')) +
    note(L('A child can share one link so friends join the same squad. We count families who joined, never who they are to other families.'));
};

/* ---------- question vote and social post (Phases 5–6) ---------- */
X.vote = async () => {
  const v = await get('votes', () => api().questionVotes()), edit = can('programme');
  return `<div class="grid2">${v.squads.map(t => { const sl = t.shortlist, tot = sl?.total || 0; return `<section class="card"><div class="card-head"><div>${tag(t.squad)} <small style="color:var(--muted)">${bandName(t.ageBand)}</small></div>${sl ? (sl.closed ? pill('pill-grey', L('Closed')) : pill('pill-green', L('Closes {when}', { when: when(sl.closesAt, t.tz) }))) : pill('pill-grey', L('No vote'))}</div>
    ${sl ? `<div class="hbars">${sl.options.map(o => `<div class="vote-row"><span class="grow"><bdi>${esc(o.key)}</bdi>${sl.winner === o.key ? ` ${pill('pill-y', L('Chosen'))}` : ''}</span><span class="bar" style="--b:var(--blue)"><i style="width:${tot ? Math.round(o.votes / tot * 100) : 0}%"></i></span><b>${num(o.votes)}</b></div>`).join('')}</div><small style="color:var(--muted)">${L('Week {w} · {n} of {m} voted', { w: num(sl.week), n: num(tot), m: num(t.members) })}</small>` : `<p class="foot-note">${L('No shortlist yet.')}</p>`}
    ${edit ? `<div class="d-actions" style="margin-top:10px"><button type="button" class="btn btn-sm" data-act="shortlist" data-id="${esc(t.squad.id)}">${sl && !sl.closed ? L('Change shortlist') : L('Set next shortlist')}</button></div>` : ''}</section>`; }).join('')}</div>` +
    note(L('Each squad votes for next week’s question from a shortlist of up to {n}. We only see totals, never who voted for what.', { n: num(v.maxOptions) }));
};
ACTS.shortlist = async el => {
  const v = await get('votes', () => api().questionVotes()), t = v.squads.find(x => x.squad.id === el.dataset.id); if (!t) return;
  const cur = new Set(t.shortlist && !t.shortlist.closed ? t.shortlist.options.map(o => o.key) : []);
  openDrawer(dHead(tag(t.squad), L('Question vote'), L('Pick {a} to {b} questions for {squad}.', { a: num(2), b: num(v.maxOptions), squad: esc(t.squad.name) })) + `<div class="d-body"><form class="form" id="slform" data-id="${esc(t.squad.id)}" data-key="${keyOf()}" novalidate>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend>${L('Questions for ages {band}', { band: bandName(t.ageBand) })}</legend>${t.keys.map((k, i) => `<label class="check"><input type="checkbox" name="opt" value="${esc(k)}" ${cur.has(k) ? 'checked' : ''} ${i === 0 ? 'autofocus' : ''}><span><bdi>${esc(k)}</bdi></span></label>`).join('')}</fieldset>
    <label class="field">${L('Voting closes')}<input type="datetime-local" name="closesAt" value="${localInput(t.shortlist && !t.shortlist.closed ? t.shortlist.closesAt : t.nextClose)}"><small>${L('Shown in your time. Changing an open vote clears its votes.')}</small></label>${err}
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Save shortlist')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
};
X.social = async () => {
  const [c, posts] = await Promise.all([get('socialc', () => api().socialCandidates()), get('posts', () => api().socialPosts())]), edit = can('programme');
  const RUB = k => k ? rubricName(k) : '';
  return `<div class="grid2"><section class="card"><div class="card-head"><div><h2>${L('Best reasons you may share')}</h2><p class="foot-note" style="margin:2px 0 0">${L('Only lines a family agreed to share, with no names. Up to {n} in a post.', { n: num(c.maxReasons) })}</p></div></div>
    ${c.lines.length ? `<form id="postform" data-key="${keyOf()}" novalidate><fieldset style="border:0;padding:0;margin:0"><legend class="sr">${L('Pick reasons')}</legend>${c.lines.map((x, i) => `<label class="check list-row" style="align-items:flex-start"><input type="checkbox" name="line" value="${i}" ${edit ? '' : 'disabled'}><span class="grow"><bdi>“${esc(x.text)}”</bdi><small style="display:block;color:var(--muted)">${L('Age {band}', { band: bandName(x.ageBand) })} · ${RUB(x.rubric)} · <bdi>${esc(x.question || '')}</bdi></small></span></label>`).join('')}</fieldset>${err}
      ${edit ? `<div class="d-actions" style="margin-top:10px"><button type="submit" class="btn btn-y">${L('Draft a post')}</button></div>` : ''}</form>` : `<p class="foot-note">${L('Nothing to share yet.')}</p>`}
    ${note(L('Left out: {a} without the family’s consent, {b} with a name in them.', { a: num(c.skipped.consent), b: num(c.skipped.name) }))}</section>
    <section class="card"><div class="card-head"><h2>${L('Posts')}</h2></div>${posts.length ? posts.map(p => `<div class="list-row" style="align-items:flex-start"><div class="grow"><pre class="post-text"><bdi>${esc(p.text)}</bdi></pre><small>${p.status === 'approved' ? L('Approved by {name} · {when}', { name: esc(p.approvedBy || ''), when: esc(ago(p.approvedAt)) }) : L('Draft by {name} · {when}', { name: esc(p.by || ''), when: esc(ago(p.at)) })}</small></div>${p.status === 'approved' ? `<button type="button" class="btn btn-sm" data-act="copyPost" data-id="${esc(p.id)}">${L('Copy text')}</button>` : can('safety') ? `<button type="button" class="btn btn-sm btn-y" data-act="approvePost" data-id="${esc(p.id)}">${L('Approve')}</button>` : pill('pill-y', L('Needs safeguarding approval'))}</div>`).join('') : `<p class="foot-note">${L('No posts yet.')}</p>`}</section></div>`;
};
ACTS.approvePost = el => write(api().approveSocialPost(el.dataset.id), L('Approved'));
ACTS.copyPost = async el => { const posts = await get('posts', () => api().socialPosts()), p = posts.find(x => x.id === el.dataset.id); try { await navigator.clipboard.writeText(p.text); toast(L('Copied')); } catch (e) { toast(L('Couldn’t copy. Select the text instead.')); } };

/* ---------- reasoning check (Phase 5), aggregate only ---------- */
X.reasoning = async () => {
  let r; try { r = await get('reasoning', () => api().reasoningSummary()); } catch (e) { return ''; }
  const cell = a => a.hidden ? `<span class="none">${L('Fewer than {n}', { n: num(r.minGroup) })}</span>` : pctx(a.score);
  const c = r.compare;
  return `<section class="card" style="margin-bottom:20px"><div class="card-head"><div><h2>${L('Reasoning check')}</h2><p class="foot-note" style="margin:2px 0 0">${L('A short check at the start and after {w} weeks. Groups smaller than {n} are hidden.', { w: num(r.checks.at(-1)?.week || 12), n: num(r.minGroup) })}</p></div></div>
    <div class="heat-wrap"><table class="matrix"><thead><tr><th>${L('Check')}</th><th>${L('Children')}</th><th>${L('All')}</th>${r.checks[0]?.all.parts?.map(p => `<th>${esc(L(p.name))}</th>`).join('') || ''}</tr></thead><tbody>${r.checks.map(ch => `<tr><th>${L('Week {n}', { n: num(ch.week) })}</th><td>${num(ch.all.n)}</td><td>${cell(ch.all)}</td>${(ch.all.parts || []).map(p => `<td>${pctx(p.score)}</td>`).join('')}</tr>${ch.bands.map(b => `<tr><td>${L('Ages {band}', { band: bandName(b.id) })}</td><td>${num(b.n)}</td><td>${cell(b)}</td>${(b.parts || ch.all.parts?.map(() => null) || []).map(p => `<td>${p ? pctx(p.score) : ''}</td>`).join('')}</tr>`).join('')}`).join('')}</tbody></table></div>
    ${c.hidden ? note(L('Not enough children have done both checks to compare yet.')) : note(L('{n} children did both checks: {up} did better, {same} the same, {down} worse (average change {avg}).', { n: num(c.n), up: num(c.up), same: num(c.same), down: num(c.down), avg: num(c.avgChange) }))}</section>`;
};

/* ---------- events: squad vs squad, finales, seasons, tournaments (Phase 6) ---------- */
PAGES.events = async () => {
  let body, right = '';
  const edit = can('programme');
  if (S.evTab === 'seasons') {
    const list = await get('seasons', () => F.api.seasons.list()); if (!S.season) S.season = (list.find(s => s.started && !s.over) || list[0])?.id || '';
    const st = S.season ? await get(`standings:${S.season}`, () => F.api.seasons.standings(S.season)) : null, s = list.find(x => x.id === S.season);
    body = list.length ? `<div class="toolbar"><label class="field" style="flex-direction:row;align-items:center;gap:10px">${L('Season')}<select data-act-change="season">${list.map(x => `<option value="${esc(x.id)}" ${x.id === S.season ? 'selected' : ''}>${esc(L(x.name))}</option>`).join('')}</select></label>${s ? `<small style="color:var(--muted)">${s.over ? L('Finished') : s.started ? L('Week {n} of {m}', { n: num(s.week), m: num(s.weeks) }) : L('Starts {date}', { date: esc(s.from) })}${s.finale ? ` · ${L('Finale {date}', { date: esc(s.finale.date) })}` : ''}</small>` : ''}</div>
      <div class="grid2"><section class="card"><div class="card-head"><h2>${L('Squads')}</h2></div>${st?.squads.length ? `<div class="rows">${st.squads.map(t => `<div><span class="k">${num(t.rank)}</span>${tag(t)}<span class="grow"><small style="color:var(--muted)">${esc(fmt.list([t.city, t.country].filter(Boolean)))} · ${bandName(t.ageBand)}</small></span><b>${num(t.points)}</b></div>`).join('')}</div>` : `<p class="foot-note">${L('No standings yet.')}</p>`}</section>
      <section class="card"><div class="card-head"><h2>${L('Cities and countries')}</h2></div>${rows([...Object.entries(st?.cities || {}).map(([k, v]) => [esc(k), num(v)]), ...Object.entries(st?.countries || {}).map(([k, v]) => [esc(k), num(v)])])}</section></div>` : empty(L('No seasons set.'), '');
  } else if (S.evTab === 'tournaments') {
    const list = await get('tours', () => api().tournaments());
    if (edit) right = `<button type="button" class="btn btn-y" data-act="newTour">${icon('plus')}${L('New tournament')}</button>`;
    const nm = (x, id) => id ? esc(x.entrants.find(e => e.id === id)?.name || '') : `<span class="none">${L('To be decided')}</span>`;
    body = list.length ? list.map(x => `<section class="card" style="margin-bottom:16px"><div class="card-head"><div><h2>${esc(x.name)}</h2><p class="foot-note" style="margin:2px 0 0">${x.kind === 'school' ? L('Schools') : L('Squads')} · ${L('Starts {date}', { date: dateY(x.startsAt) })}</p></div>${x.winner ? pill('pill-y', L('Winner: {name}', { name: nm(x, x.winner) })) : x.status === 'running' ? pill('pill-green', L('Running')) : pill('pill-grey', L('Planned'))}</div>
      <div class="bracket">${x.rounds.map((r, ri) => `<div class="bround"><h3>${ri === x.rounds.length - 1 ? L('Final') : L('Round {n}', { n: num(ri + 1) })}</h3>${r.map(m => `<div class="match-card">${[m.a, m.b].map(id => `<div class="${m.winner && m.winner === id ? 'won' : ''}">${m.bye && !id ? `<span class="none">${L('Bye')}</span>` : nm(x, id)}${edit && m.a && m.b && !m.bye && id && !x.winner ? ` <button type="button" class="btn btn-sm" data-act="matchWin" data-t="${esc(x.id)}" data-m="${esc(m.id)}" data-w="${esc(id)}" aria-label="${esc(L('{name} won', { name: x.entrants.find(e => e.id === id)?.name || '' }))}" aria-pressed="${m.winner === id}">${L('Won')}</button>` : ''}</div>`).join('')}</div>`).join('')}</div>`).join('')}</div></section>`).join('') : empty(L('No tournaments yet.'), L('Set up a knockout between schools or squads.'));
  } else {
    const list = await get('specials', () => F.api.live.specials());
    if (edit) right = `<button type="button" class="btn btn-y" data-act="newSpecial">${icon('plus')}${L('New special session')}</button>`;
    body = list.length ? table([L('Session'), L('Squads'), L('When'), L('Length')], list.map(x => `<tr style="cursor:default"><td class="wide"><b>${SPECIAL(x.kind)}</b>${x.name ? `<br><small style="color:var(--muted)">${esc(x.name)}</small>` : ''}</td>${td(L('Squads'), x.squads.map(t => tag(t)).join(' '))}${td(L('When'), when(x.startsAt, x.squads?.[0]?.tz))}${td(L('Length'), L('{n} min', { n: num(x.minutes) }))}</tr>`).join('')) : empty(L('No special sessions planned.'), L('Squad vs squad sessions and season finales show here.'));
    body += note(L('Up to {n} squads of the same age band and language share one room.', { n: num(F.config?.versus?.maxSquads ?? 4) }));
  }
  return head(L('Events'), L('Squad vs squad sessions, season finales, standings and school tournaments.'), right) + tabs('evTab', [['specials', L('Special sessions')], ['seasons', L('Seasons')], ['tournaments', L('Tournaments')]], S.evTab) + body;
};
ACTS.newSpecial = async () => {
  const [tr, seasons] = await Promise.all([get('squads', () => api().squads()), get('seasons', () => F.api.seasons.list())]), start = Date.now() + 7 * P.day;
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--blue)" aria-hidden="true">⚔</span>`, L('New special session'), L('Squads must share an age band and a language.')) + `<div class="d-body"><form class="form" id="spform" data-key="${keyOf()}" novalidate>
    <label class="field">${L('Kind')}<select name="kind" autofocus><option value="versus">${SPECIAL('versus')}</option><option value="finale">${SPECIAL('finale')}</option></select></label>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend>${L('Squads ({a} to {b})', { a: num(2), b: num(F.config?.versus?.maxSquads ?? 4) })}</legend><div class="check-grid">${tr.map(t => `<label class="check"><input type="checkbox" name="squad" value="${esc(t.id)}"><span>${esc(t.name)} <small>${bandName(t.ageBand)}</small></span></label>`).join('')}</div></fieldset>
    <div class="two"><label class="field">${L('Starts')}<input type="datetime-local" name="startsAt" required value="${localInput(start)}"></label><label class="field">${L('Minutes')}<input type="number" name="minutes" min="20" max="90" value="45"></label></div>
    <label class="field">${L('Season (finales)')}<select name="seasonId"><option value="">–</option>${seasons.map(s => `<option value="${esc(s.id)}">${esc(L(s.name))}</option>`).join('')}</select></label>
    <label class="field">${L('Name (optional)')}<input name="name" maxlength="60"></label>${err}
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Create')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
};
ACTS.newTour = async () => {
  const [tr, sch] = await Promise.all([get('squads', () => api().squads()), canPage('schools') ? get('schools', () => api().schools()) : Promise.resolve([])]);
  const T = F.config?.tournaments || { minEntrants: 2, maxEntrants: 16 };
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">🏆</span>`, L('New tournament'), L('A knockout. Entrants in seed order; byes go to the top seeds.')) + `<div class="d-body"><form class="form" id="tourform" data-key="${keyOf()}" novalidate>
    <label class="field">${L('Name')}<input name="name" required maxlength="60" autofocus></label>
    <label class="field">${L('Between')}<select name="kind" data-act-change="tourKind"><option value="school">${L('Schools')}</option><option value="squad">${L('Squads')}</option></select></label>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend>${L('Entrants ({a} to {b})', { a: num(T.minEntrants), b: num(T.maxEntrants) })}</legend><div class="check-grid" data-for="school">${sch.map(s => `<label class="check"><input type="checkbox" name="school" value="${esc(s.id)}"><span>${esc(s.name)}</span></label>`).join('') || `<p class="foot-note">${L('No schools.')}</p>`}</div><div class="check-grid" data-for="squad" hidden>${tr.map(t => `<label class="check"><input type="checkbox" name="squad" value="${esc(t.id)}"><span>${esc(t.name)} <small>${bandName(t.ageBand)}</small></span></label>`).join('')}</div></fieldset>
    <label class="field">${L('Starts on')}<input type="date" name="startsAt" required value="${localInput(Date.now() + 7 * P.day).slice(0, 10)}"></label>${err}
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Create')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
};
ACTS.matchWin = el => write(api().recordMatch(el.dataset.t, el.dataset.m, el.dataset.w), L('Result saved'));

/* ---------- schools: after-school club kit (Phase 6) ---------- */
ACTS.clubKit = async () => {
  let k; try { k = await get('kit', () => api().clubKit()); } catch (e) { return toast(F.errorText(e)); }
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--green)" aria-hidden="true">📦</span>`, L('After-school club kit'), L('{w} weeks · {m} minutes a session · {a}–{b} children', { w: num(k.weeks), m: num(k.minutes), a: num(k.groupSize.min), b: num(k.groupSize.max) })) + `<div class="d-body">
    ${k.sections.map(s => sect(esc(L(s.title)), `<ul class="kit-list">${s.items.map(i => `<li>${esc(L(i))}</li>`).join('')}</ul>`)).join('')}
    ${k.promises.length ? sect(L('Promises ({pack})', { pack: esc(L(k.packName || '')) }), `<ul class="kit-list">${k.promises.map(p => `<li>${esc(L(typeof p === 'string' ? p : p.text || ''))}</li>`).join('')}</ul>`) : ''}
    <div class="d-actions"><button type="button" class="btn btn-y" data-act="kitDownload" autofocus>${icon('report')}${L('Download the kit')}</button></div>
    ${note(L('A printable page in your language. Schools run the club with their own trained adult.'))}</div>`);
};
ACTS.kitDownload = async () => {
  const k = await get('kit', () => api().clubKit()), dir = F.i18n.dir, lang = F.i18n.lang;
  const li = a => a.map(x => `<li>${esc(L(typeof x === 'string' ? x : x.text || ''))}</li>`).join('');
  const html = `<!doctype html><html lang="${esc(lang)}" dir="${esc(dir)}"><head><meta charset="utf-8"><title>${esc(L('Flicky after-school club kit'))}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 20px;color:#172140}h1{font-size:28px}h2{font-size:20px;margin-top:28px}li{margin:4px 0}</style></head><body>
<h1>${esc(L('Flicky after-school club kit'))}</h1><p>${esc(L('{w} weeks · {m} minutes a session · {a}–{b} children', { w: num(k.weeks), m: num(k.minutes), a: num(k.groupSize.min), b: num(k.groupSize.max) }))}</p>
${k.sections.map(s => `<h2>${esc(L(s.title))}</h2><ul>${li(s.items)}</ul>`).join('')}
${k.promises.length ? `<h2>${esc(L('Promises ({pack})', { pack: L(k.packName || '') }))}</h2><ul>${li(k.promises)}</ul>` : ''}
<h2>${esc(L('A question a week'))}</h2>${Object.entries(k.questions).filter(([, q]) => q.length).map(([b, q]) => `<h3>${esc(L('Ages {band}', { band: b }))}</h3><ol>${q.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`).join('')}
</body></html>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = 'flicky-club-kit.html'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(L('Kit downloaded'));
};

/* ---------- facilitators: junior helpers, training and quality (Phase 7) ---------- */
X.juniors = async () => {
  const d = await get('juniors', () => api().juniorApplications()), decide = can('juniors');
  /* config.juniors.helpBands: { '<teen band>': ['<band they help>', …] } */
  const map = d.helpBands && typeof d.helpBands === 'object' && !Array.isArray(d.helpBands) ? d.helpBands : {}, helps = b => map[b] || [];
  const helped = [...new Set(Object.values(map).flat())];
  return (d.list.length ? `<div class="grid2">${d.list.map(a => `<section class="card"><div class="card-head"><div class="person">${av(a.child?.firstName || '?', '#6b7bb5')}<div><b>${a.child?.firstName ? esc(a.child.firstName) : L('A student')}</b><small>${a.child ? L('Age {age} · {n} sessions', { age: num(a.child.age), n: num(a.child.sessions) }) : ''}</small></div></div>${JA_ST(a.status)}</div>
    ${a.child ? `<p>${tag(a.child.squad)} <small style="color:var(--muted)">${langName(a.child.language)}</small></p>` : ''}
    ${a.why ? `<blockquote class="quote"><bdi>${esc(a.why)}</bdi></blockquote>` : ''}
    ${a.strengths.length ? `<div class="chips">${a.strengths.map(s => pill('pill-grey', STRENGTH(s))).join('')}</div>` : ''}
    ${rows([[L('Applied'), dateY(a.at)], ...(a.parentApproval ? [[L('Parent'), a.parentApproval.status === 'approved' ? L('Said yes {date}', { date: date(a.parentApproval.at) }) : L('Not yet')]] : []), ...(a.staff?.at ? [[L('Decided'), L('{who} · {date}', { who: esc(a.staff.by || ''), date: date(a.staff.at) })]] : []), ...(a.staff?.note ? [[L('Note'), esc(a.staff.note)]] : []), ...(a.child && helps(a.child.ageBand).length ? [[L('Helps ages'), esc(fmt.list(helps(a.child.ageBand)))]] : []), ...(a.languages ? [[L('Helps in'), esc(fmt.list(a.languages.map(l => F.i18n.LANGS[l]?.name || l)))]] : [])])}
    ${a.status === 'pending_staff' && decide ? `<form class="form" id="jform" data-id="${esc(a.id)}" style="margin-top:12px"><fieldset class="field" style="border:0;padding:0;margin:0"><legend>${L('Helps in')}</legend><div class="d-actions">${Object.keys(F.i18n.LANGS).map(l => `<label class="check"><input type="checkbox" name="lang" value="${esc(l)}" ${l === a.child?.language ? 'checked' : ''}><span>${langName(l)}</span></label>`).join('')}</div></fieldset><label class="field">${L('Note (kept with the decision)')}<textarea name="note" maxlength="300"></textarea></label>${err}<div class="d-actions"><button class="btn btn-y" type="submit" name="ok" value="1">${L('Approve')}</button><button class="btn" type="submit" name="ok" value="0">${L('Decline')}</button></div></form>` : ''}</section>`).join('')}</div>` : empty(L('No applications.'), '')) +
    note(L('Teens apply after {n} sessions; a parent says yes first, then we decide. Junior helpers support ages {bands}, never alone and never in private.', { n: num(d.minSessions ?? 0), bands: esc(fmt.list(helped)) }));
};
X.training = async () => {
  const t = await get('training', () => api().trainingOverview());
  if (!t.modules.length) return empty(L('Training content isn’t loaded.'), L('It comes from the facilitator app.'));
  return table([L('Facilitator'), L('Training'), L('Level'), ...(t.quality ? t.metrics.map(metricName) : [])], t.team.map(f => `<tr data-open="ftrain:${esc(f.id)}" tabindex="0"><td class="wide"><div class="person">${av(f.name, '#172140')}<div><b>${esc(f.name)}</b>${f.certificate ? `<small dir="ltr">${esc(f.certificate.ref)}</small>` : ''}</div></div></td>${td(L('Training'), `<span class="score wide"><b>${num(f.done)}/${num(f.total)}</b><span class="bar" style="--b:var(--green)"><i style="width:${f.total ? Math.round(f.done / f.total * 100) : 0}%"></i></span></span>`)}${td(L('Level'), f.certificate ? pill('pill-green', L('Certified · level {n}', { n: num(f.level) })) : pill('pill-grey', L('Level {n}', { n: num(f.level) })))}${t.quality ? t.metrics.map(m => { const x = f.quality?.metrics.find(y => y.id === m.id); return td(L(m.label), x ? `${fmtMetric(m, x.value)} ${x.status === 'watch' ? pill('pill-coral', L('Needs a look')) : ''}` : '–'); }).join('') : ''}</tr>`).join('')) +
    note(t.quality ? L('Quality uses each facilitator’s recent sessions (Settings > Programme settings).') : L('Quality scores need the facilitator app’s data.'));
};
DRAWERS.ftrain = async id => {
  let t, q = null; try { t = await api().facilitatorTraining(id); } catch (e) { return toast(F.errorText(e)); }
  try { q = await api().facilitatorQuality(id); } catch (e) { q = null; }
  const ms = (await get('training', () => api().trainingOverview())).metrics;
  openDrawer(dHead(av(t.name, '#172140', 'av-lg'), esc(t.name), t.certificate ? L('Certified · level {n}', { n: num(t.level) }) : L('{n} of {m} modules', { n: num(t.done), m: num(t.total) })) + `<div class="d-body">
    ${sect(L('Modules'), `<div class="rows">${t.modules.map(m => `<div><span class="grow">${esc(L(m.title))}${m.withCoach ? ` <small style="color:var(--muted)">${L('with a coach')}</small>` : ''}</span>${m.done ? pill('pill-green', L('Done')) : m.withCoach && can('programme') ? `<button type="button" class="btn btn-sm" data-act="signOff" data-f="${esc(t.id)}" data-m="${esc(m.id)}">${L('Sign off')}</button>` : pill('pill-grey', L('Not yet'))}</div>`).join('')}</div>`)}
    ${t.safetyRenews ? note(L('Safety module renews {date}.', { date: dateY(t.safetyRenews) })) : ''}
    ${q ? sect(L('Quality ({n} sessions)', { n: num(q.sessions) }), rows(q.metrics.map(x => { const m = ms.find(y => y.id === x.id) || x; return [metricName(m), `${fmtMetric(m, x.value)} ${qStatus(x.status)}`]; }))) : note(L('Quality scores need the facilitator app’s data.'))}
  </div>`);
};
ACTS.signOff = async el => { const r = await write(api().completeTrainingModule(el.dataset.f, el.dataset.m), L('Signed off')); if (r) DRAWERS.ftrain(el.dataset.f); };

/* ---------- squad options (Phases 6–7) ---------- */
EXT.squad.push(tr => {
  if (!tr || tr.valuesPack === undefined) return '';
  const packs = Array.isArray(F.config?.valuesPacks) ? F.config.valuesPacks : Object.values(F.config?.valuesPacks || {}), edit = can('programme');
  const packName = id => esc(L(packs.find(p => p.id === id)?.name || id || '–'));
  const info = rows([[L('Values'), packName(tr.valuesPack)], [L('Place in standings'), esc(fmt.list([tr.place?.city, tr.place?.country].filter(Boolean))) || '–'], [L('Who can join'), GENDER(tr.gender)],
    [L('Prayer times'), tr.prayerClash ? pill('pill-coral', L('Clashes with {p}', { p: PRAYER(tr.prayerClash) })) : tr.prayerKnown ? pill('pill-green', L('No clash')) : '–'], [L('Usual session'), `${tr.plan.format === 'debate' ? L('Debate') : L('Rounds')} · ${esc(fmt.list(tr.plan.bonus.map(BONUS))) || L('No bonus moments')}`], ...(tr.type === 'playground' ? [[L('Supervisor'), esc(tr.supervisor?.name || '–')]] : [])]);
  if (!edit) return sect(L('Options'), info);
  return sect(L('Options'), info + `<form class="form" id="topts" data-id="${esc(tr.id)}" style="margin-top:12px" novalidate>
    <label class="field">${L('Values')}<select name="valuesPack">${packs.map(p => `<option value="${esc(p.id)}" ${p.id === tr.valuesPack ? 'selected' : ''}>${esc(L(p.name))}</option>`).join('')}</select></label>
    <div class="two"><label class="field">${L('City')}<input name="city" maxlength="40" value="${esc(tr.city || '')}" placeholder="${esc(tr.place?.city || '')}"></label><label class="field">${L('Country code')}<input name="country" maxlength="2" dir="ltr" value="${esc(tr.country || '')}" placeholder="${esc(tr.place?.country || '')}" pattern="[A-Za-z]{2}"></label></div>
    ${tr.genderAllowed ? `<label class="field">${L('Who can join')}<select name="gender">${['mixed', ...(F.config?.singleGender?.options || [])].map(g => `<option value="${esc(g)}" ${g === tr.gender ? 'selected' : ''}>${GENDER(g)}</option>`).join('')}</select><small>${L('Only an empty squad can change this.')}</small></label>` : ''}
    ${tr.prayerKnown ? `<label class="check"><input type="checkbox" name="avoidPrayer" ${tr.avoidPrayer ? 'checked' : ''}><span>${L('Keep session times clear of prayer times')}</span></label>` : ''}
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend>${L('Bonus moments')}</legend><div class="d-actions">${['fake', 'steelman'].map(b => `<label class="check"><input type="checkbox" name="bonus" value="${b}" ${tr.plan.bonus.includes(b) ? 'checked' : ''}><span>${BONUS(b)}</span></label>`).join('')}</div></fieldset>
    ${tr.canDebate ? `<label class="field">${L('Format')}<select name="format"><option value="rounds" ${tr.plan.format === 'rounds' ? 'selected' : ''}>${L('Rounds')}</option><option value="debate" ${tr.plan.format === 'debate' ? 'selected' : ''}>${L('Debate')}</option></select></label>` : ''}
    ${tr.type === 'playground' ? `<label class="field">${L('Supervisor')}<select name="supervisor" data-sup="${esc(tr.supervisor?.id || '')}"><option value="">–</option></select><small>${L('Up to {n} Playground squads each.', { n: num(F.config?.supervision?.maxRooms ?? 4) })}</small></label>` : ''}
    ${err}<div class="d-actions"><button class="btn btn-y" type="submit">${L('Save options')}</button></div></form>`);
});
/* Fill the supervisor list once the drawer is open (facilitators come from their own call). */
new MutationObserver(() => {
  const s = document.querySelector('#topts select[name="supervisor"]'); if (!s || s.dataset.filled) return; s.dataset.filled = '1';
  get('facs', () => api().facilitators()).then(d => { s.insertAdjacentHTML('beforeend', d.team.map(f => `<option value="${esc(f.id)}" ${f.id === s.dataset.sup ? 'selected' : ''}>${esc(f.name)}</option>`).join('')); }).catch(() => {});
}).observe(document.querySelector('.drawer'), { childList: true });

/* ---------- settings: programme settings (all Phase 3–7 config, owner edits a few) ---------- */
X.config = async () => {
  const groups = await get('configView', () => api().configView()), owner = P.me.staffRole === 'owner';
  const GROUP = k => ({ flick: L('Flick'), consent: L('Consent'), privacy: L('Privacy'), refunds: L('Refunds'), referrals: L('Referrals and partners'), gifts: L('Gifts'), questions: L('Questions and checks'), live: L('Live sessions'), gulf: L('Region options'), team: L('Facilitators'), schools: L('Schools') }[k] || k);
  const val = v => v == null ? '–' : typeof v === 'boolean' ? (v ? L('On') : L('Off')) : typeof v === 'number' ? num(v) : Array.isArray(v) ? esc(fmt.list(v.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)))) : typeof v === 'object' ? `<code dir="ltr">${esc(JSON.stringify(v))}</code>` : esc(String(v));
  return `<form id="cfgform" novalidate><div class="grid2">${groups.map(g => `<section class="card"><div class="card-head"><h2>${GROUP(g.id)}</h2></div><div class="rows">${g.keys.map(k => `<div><span class="k" dir="ltr"><code>${esc(k.path)}</code></span><span class="grow">${k.edit && owner ? `<label><span class="sr">${esc(k.path)}</span><input class="cfg-in" type="number" name="${esc(k.path)}" min="${k.edit.min}" max="${k.edit.max}" step="1" value="${esc(String(k.value))}"></label>` : val(k.value)}</span></div>`).join('')}</div></section>`).join('')}</div>${err}
    ${owner ? `<div class="d-actions" style="margin-top:14px"><button type="submit" class="btn btn-y">${L('Save programme settings')}</button></div>` : ''}</form>` + note(owner ? L('Only the owner can change these. Safety thresholds change only after a review, so they are read-only here.') : L('Only the owner can change these.'));
};

/* ---------- forms ---------- */
const checked = (f, n) => [...f.querySelectorAll(`input[name="${n}"]:checked`)].map(x => x.value);
const busy = (f, on) => f.querySelectorAll('button[type="submit"]').forEach(b => { b.disabled = on; });
const submitters = {
  cdecide: async (f, ok) => { const r = await api().decideConsent(f.dataset.id, { approve: ok, note: f.note.value.trim() }); closeDrawer(); fresh(); render(); toast(ok ? L('Form accepted') : L('Form declined')); return r; },
  rdecide: async (f, ok) => { if (ok && !(await P.confirm({ title: L('Send this refund?'), text: L('The money goes back to the card used. This can’t be undone.'), ok: L('Refund'), danger: false }))) return; await api().decideRefund(f.dataset.id, { approve: ok, note: f.note.value.trim() }); closeDrawer(); fresh(); render(); toast(ok ? L('Refund sent') : L('Refund declined')); },
  reqform: async f => { if (!f.familyId.value) throw L('Please choose a family.'); const d = f.receivedAt.value ? new Date(`${f.receivedAt.value}T12:00`).getTime() : null; await api().logDataRequest({ familyId: f.familyId.value, type: f.type.value, note: f.note.value.trim(), receivedAt: d && d > Date.now() ? Date.now() : d, key: f.dataset.key }); closeDrawer(); fresh(); render(); toast(L('Request logged')); },
  slform: async f => { const opts = checked(f, 'opt'); if (opts.length < 2) throw L('Pick at least 2 questions.'); await api().setShortlist(f.dataset.id, { options: opts, closesAt: f.closesAt.value ? new Date(f.closesAt.value).getTime() : null, key: f.dataset.key }); closeDrawer(); fresh(); render(); toast(L('Shortlist saved')); },
  postform: async f => { const c = await get('socialc', () => api().socialCandidates()), picked = checked(f, 'line').map(i => c.lines[+i]); if (!picked.length) throw L('Pick at least one reason.'); if (picked.length > c.maxReasons) throw L('Pick up to {n}.', { n: num(c.maxReasons) }); await api().createSocialPost({ lines: picked.map(x => ({ sessionId: x.sessionId, feedId: x.feedId })), key: f.dataset.key }); fresh(); render(); toast(L('Draft saved. Safeguarding approves it before anyone posts it.')); },
  spform: async f => { await F.api.live.createSpecial({ kind: f.kind.value, squadIds: checked(f, 'squad'), startsAt: new Date(f.startsAt.value).getTime(), minutes: +f.minutes.value, seasonId: f.seasonId.value || null, name: f.name.value.trim() || null, key: f.dataset.key }); closeDrawer(); fresh(); render(); toast(L('Special session planned')); },
  tourform: async f => { const kind = f.kind.value; await api().createTournament({ name: f.name.value.trim(), kind, entrants: checked(f, kind), startsAt: new Date(`${f.startsAt.value}T12:00`).getTime(), key: f.dataset.key }); closeDrawer(); fresh(); render(); toast(L('Tournament created')); },
  jform: async (f, ok) => { await api().decideJunior(f.dataset.id, { approve: ok, note: f.note.value.trim(), languages: checked(f, 'lang') }); fresh(); render(); toast(ok ? L('Approved') : L('Declined')); },
  topts: async f => {
    const id = f.dataset.id, patch = { valuesPack: f.valuesPack.value, city: f.city.value, country: f.country.value };
    if (f.gender) patch.gender = f.gender.value; if (f.avoidPrayer) patch.avoidPrayer = f.avoidPrayer.checked;
    await api().setSquadOptions(id, patch);
    await F.api.live.configure({ squadId: id, bonus: checked(f, 'bonus'), ...(f.format ? { format: f.format.value } : {}) });
    if (f.supervisor && f.supervisor.value !== f.supervisor.dataset.sup) await api().setSupervisor(id, f.supervisor.value || null);
    fresh(); render(); toast(L('Saved')); DRAWERS.squad(id);
  },
  cfgform: async f => { const config = Object.fromEntries([...f.querySelectorAll('.cfg-in')].filter(i => i.value !== i.defaultValue).map(i => [i.name, +i.value])); if (!Object.keys(config).length) throw L('Nothing changed.'); await api().saveSettings({ config }); fresh(); render(); toast(L('Saved')); },
};
document.addEventListener('submit', async e => {
  const f = e.target, run = submitters[f.id]; if (!run) return;
  e.preventDefault(); showErr(f, '');
  if (!f.checkValidity()) { const bad = f.querySelector(':invalid'); showErr(f, L('Please check: {field}', { field: bad.closest('label')?.firstChild?.textContent.trim() || bad.name })); bad.focus(); return; }
  busy(f, true);
  try { await run(f, e.submitter?.value === '1'); } catch (x) { if (f.isConnected) { showErr(f, x); f.querySelector('.form-err')?.focus?.(); } } finally { if (f.isConnected) busy(f, false); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'paymonth' && /^\d{4}-\d{2}$/.test(t.value)) { S.payMonth = t.value; render(); }
  if (t.dataset.actChange === 'season') { S.season = t.value; render(); }
  if (t.dataset.actChange === 'tourKind') t.form.querySelectorAll('[data-for]').forEach(g => { g.hidden = g.dataset.for !== t.value; });
});
})();
