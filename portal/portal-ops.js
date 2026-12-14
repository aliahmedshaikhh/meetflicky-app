/* Flicky admin portal: Sessions, Safety, Facilitators, Schools, Placement. Data from Flicky.api.admin.* only. */
(() => {
'use strict';
const P = window.FlickyPortal;
const { onDrawerClose, sessLine, STATE, ROUND, attRows, F, L, esc, fmt, date, dateY, num, money, daysAgo, ago, icon, av, tag, head, pill, rows, sect, tabs, empty, openDrawer, closeDrawer, dHead, toast, render, PAGES, DRAWERS, ACTS, EXT, state: S, get, fresh, write, can, canPage, api, tzName, timeIn, whenIn, wall, moveError, schoolPill } = P;
Object.assign(S, { safetyTab: 'flags', facTab: 'team' });
Object.assign(P.I, {
  sessions: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  safety: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  facilitators: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M9 14l3 3 3-3"/>',
  schools: '<path d="M3 10 12 5l9 5-9 5z"/><path d="M7 12v5c3 2 7 2 10 0v-5M21 10v6"/>',
  placement: '<path d="M4 6h10M4 12h7M4 18h10"/><path d="m16 15 3 3 3-3M19 6v12"/>',
});
const langName = l => F.i18n.LANGS[l]?.name || l;
P.world = w => ({ creatures: L('Creatures'), detective: L('Detective'), club: L('Club'), show: L('Game show'), trial: L('Trial') }[w] || w);
P.category = c => ({ personal_details: L('Personal details shared'), unkind_words: L('Unkind words'), upset: L('Child seemed upset'), parent_report: L('Parent report'), link: L('Link shared'), violent_words: L('Worrying words'), unkind: L('Someone was unkind'), private: L('Asked for private details'), other: L('Something else'), child_report: L('Reported by a child') }[c] || L('Safety concern'));
const SOURCE = k => ({ flick: L('Spotted by Flick'), facilitator: L('Reported by the facilitator'), parent: L('Reported by a parent'), child: L('Reported by a child') }[k] || '');
const ACTION = k => ({ warn: L('Warn the child'), guardian: L('Tell the guardian'), mute: L('Mute for 1 session'), remove: L('Remove from squad'), escalate: L('Escalate to the safeguarding lead'), dismiss: L('False alarm, dismiss') }[k] || k);
const STAGE = k => ({ applied: L('Applied'), interview: L('Interview'), trial: L('Trial session'), check: L('Background check'), certified: L('Certified') }[k] || k);

/* ---------- sessions: every squad's sessions this week, live status, attendance, and observing a running one ---------- */
let sessTimer = 0;
PAGES.sessions = async () => {
  const list = await get('sessions', () => api().sessions({ days: 7 }));
  clearInterval(sessTimer);
  /* while a room is open or running, refresh the list now and then (not while a drawer is open) */
  if (list.some(x => x.status === 'live' || x.status === 'open' || (x.at > Date.now() && x.at - Date.now() < 20 * 6e4))) sessTimer = setInterval(() => { if (S.page !== 'sessions') return clearInterval(sessTimer); if (!document.body.classList.contains('open')) { fresh(); render(); } }, 10000);
  const live = list.filter(x => x.status === 'live' || x.status === 'open');
  const row = x => `<tr data-squad="${esc(x.squad.id)}" tabindex="0"><td class="wide">${tag(x.squad)}${x.demo ? ` ${pill('pill-grey', L('Demo'))}` : ''}</td><td data-l="${esc(L('Your time'))}"><b>${esc(fmt.when(x.at))}</b></td><td data-l="${esc(L('Squad time'))}">${timeIn(x.at, x.squad.tz)} <small style="color:var(--muted)">${esc(tzName(x.squad.tz, x.at))}</small></td><td data-l="${esc(L('Led by'))}" class="hide-m">${x.facilitator ? esc(x.facilitator) : L('Flick')}</td><td data-l="${esc(L('Status'))}">${STATE(x)}${schoolPill(x)}${x.sample ? ` ${pill('pill-grey', L('Sample data'))}` : ''}</td><td class="wide">${(x.status === 'live' || x.status === 'open') && can('observe') ? `<button type="button" class="btn btn-sm btn-y" data-act="observe" data-id="${esc(x.id)}">${L('Observe live')}</button>` : x.attendance ? `<button type="button" class="btn btn-sm" data-act="attendance" data-id="${esc(x.id)}" data-tname="${esc(x.squad.name)}" data-at="${x.at}" data-tz="${esc(x.squad.tz)}">${L('Attendance')}</button>` : ''}</td></tr>`;
  return head(L('Sessions'), L('Every session for every squad this week, in your time and the squad’s.')) +
    (live.length ? `<section class="card live-now"><h2>${L('Happening now')}</h2><div class="rows">${live.map(x => `<div>${tag(x.squad)}<span class="grow">${STATE(x)} <small style="color:var(--muted)">${x.online === 1 ? L('1 child in the room') : L('{n} children in the room', { n: num(x.online || 0) })}</small></span>${can('observe') ? `<button type="button" class="btn btn-sm btn-y" data-act="observe" data-id="${esc(x.id)}">${L('Observe live')}</button>` : ''}</div>`).join('')}</div></section>` : '') +
    `<section class="card table-card">${list.length ? `<table><thead><tr><th>${L('Squad')}</th><th>${L('Your time')}</th><th>${L('Squad time')}</th><th class="hide-m">${L('Led by')}</th><th>${L('Status')}</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>` : empty(L('No sessions this week.'), L('Squads meet on the days set on the Squads page.'))}</section>`;
};
ACTS.attendance = async (el, e) => {
  e?.stopPropagation();
  let list; try { list = await api().attendance(el.dataset.id); } catch (err) { return toast(F.errorText(err)); }
  openDrawer(dHead(`<span class="av av-lg" style="border-radius:18px" aria-hidden="true">✓</span>`, L('Attendance'), `${esc(el.dataset.tname)} · ${date(+el.dataset.at, { weekday: 'short', day: 'numeric', month: 'short', timeZone: el.dataset.tz })}`) + `<div class="d-body">${attRows(list)}</div>`);
};

/* ---------- observe a running session (owner, safeguarding, programme): read-only; may only flag a child or end it ---------- */
const OBS = { room: null, flagged: new Set() };
/* The Ladder: players[id].step is a child's place, 1 = top. Round names come from the room (config.live.rounds ids). */
const roundOf = (st, i) => st.roundName && i === st.round ? st.roundName : (st.rounds || F.config?.live?.rounds?.map(r => r.id) || [])[i];
const charPoint = id => { const x = (F.config?.character?.points || []).find(c => c.id === id); return x ? L(x.name) : esc(id || ''); };
const stepTxt = n => n === 1 ? L('Top of the Ladder') : L('Step {n}', { n: num(n) });
const feedLine = (f, st) => {
  const who = id => esc(st.players[id]?.firstName || '');
  if (f.kind === 'reason') return `<p class="bub"><b>${who(f.childId)}${f.points ? ` · ${L('+{n} ⚡ Sparks', { n: num(f.points) })}` : ''}</b>${esc(f.text)}</p>`;
  if (f.kind === 'round') return `<p class="bub flick"><b>${L('Flick')}</b>${L('Round: {round}', { round: ROUND(roundOf(st, f.round)) })}</p>`;
  if (f.kind === 'move') return `<p class="bub flick"><b>${L('Flick')}</b>${L('{name} moved to {step}', { name: who(f.childId), step: stepTxt(f.step) })}</p>`;
  if (f.kind === 'faceoff') return `<p class="bub flick"><b>${L('Flick')}</b>${f.won ? L('{a} won the Face-off against {b} and moved up the Ladder', { a: who(f.childId), b: who(f.against) }) : L('{b} won the Face-off against {a} and kept their step', { a: who(f.childId), b: who(f.against) })}</p>`;
  if (f.kind === 'character') return `<p class="bub${f.by === 'flick' ? ' flick' : ''}"><b>${f.by === 'flick' ? L('Flick') : esc(st.facilitator?.firstName || '')}</b>${L('Character point for {name}: {point}', { name: who(f.childId), point: charPoint(f.point) })}</p>`;
  return '';
};
const obsBody = st => {
  if (!st) return `<p class="foot-note">${L('Connecting…')}</p>`;
  const rowsHtml = Object.values(st.players).sort((a, b) => a.step - b.step).map(p => `<div class="obs-row"><span class="k">${stepTxt(p.step)}</span><span class="grow obs-kids"><span class="obs-kid ${p.online && !p.bot ? 'on' : ''}" title="${esc(p.online && !p.bot ? L('In the room') : L('Not here'))}">${av(p.firstName, p.colour)}<b>${esc(p.firstName)}</b>${OBS.flagged.has(p.id) ? ' 🚩' : ''}</span></span></div>`).join('');
  const feed = st.feed.filter(f => f.kind !== 'nudge').slice(-30).reverse().map(f => feedLine(f, st)).join('');
  const status = st.status === 'live' ? pill('pill-green', L('Live · {round}', { round: ROUND(roundOf(st, st.round)) })) : st.status === 'ended' ? pill('pill-grey', L('Ended')) : pill('pill-y', L('Waiting to start'));
  const here = Object.values(st.players).filter(p => p.online && !p.bot).length;
  const flags = (st.flags || []).filter(f => f.status !== 'seen').slice(-5).reverse();
  const flagBox = flags.length ? sect(L('Flags in this session'), `<div class="rows">${flags.map(f => `<div>${P.prioPill(f)}<span class="grow">${esc(fmt.list((f.kinds || []).map(P.KIND))) || P.category(f.category)}${f.childId && st.players[f.childId] ? ` · ${esc(st.players[f.childId].firstName)}` : ''}</span><button type="button" class="btn btn-sm" data-act="obsSeen" data-id="${esc(f.id)}">${L('Mark seen')}</button></div>`).join('')}</div>`) : '';
  return flagBox + `<div class="obs-status">${status}<small style="color:var(--muted)">${here === 1 ? L('1 child in the room') : L('{n} children in the room', { n: num(here) })}${st.facilitator ? ` · ${st.facilitator.online ? L('{name} is leading', { name: esc(st.facilitator.firstName) }) : L('{name} hasn’t joined', { name: esc(st.facilitator.firstName) })}` : ` · ${L('Flick is leading')}`}</small></div>
    <p class="obs-q"><b>${esc(st.question || '')}</b></p>
    ${sect(L('The Ladder'), `<div class="rows">${rowsHtml}</div>`)}
    ${sect(L('What’s being said'), feed ? `<div class="bubbles">${feed}</div>` : `<p class="foot-note">${L('Nothing said yet.')}</p>`)}`;
};
ACTS.observe = async (el, e) => {
  e?.stopPropagation();
  let room; try { room = await F.api.live.join(el.dataset.id); } catch (err) { return toast(F.errorText(err)); }
  OBS.room = room; OBS.flagged = new Set();
  openDrawer(dHead(`<span class="av av-lg" style="border-radius:18px" aria-hidden="true">👁</span>`, L('Observing'), L('Read-only. You can flag a child for the safeguarding team or end the session.')) + `<div class="d-body">
    <div id="obs-body" aria-live="polite">${obsBody(room.state)}</div>
    <div class="sect obs-actions"><h3>${L('Act')}</h3><div class="d-actions"><label class="field" style="flex:1;min-width:160px"><span class="sr">${L('Child to flag')}</span><select id="obs-child" aria-label="${esc(L('Child to flag'))}"></select></label><button type="button" class="btn btn-sm" data-act="obsFlag">🚩 ${L('Flag')}</button><button type="button" class="btn btn-sm btn-stop" data-act="obsEnd">${L('End session')}</button></div></div>
  </div>`);
  onDrawerClose(() => { room.leave(); if (OBS.room === room) OBS.room = null; if (S.page === 'sessions') { fresh(); render(); } });
  const fill = st => {
    const b = document.getElementById('obs-body'); if (!b || OBS.room !== room) return;
    b.innerHTML = obsBody(st);
    const sel = document.getElementById('obs-child');
    if (sel && st) { const v = sel.value, kids = Object.values(st.players); if (sel.options.length !== kids.length) sel.innerHTML = kids.map(p => `<option value="${esc(p.id)}">${esc(p.firstName)}</option>`).join(''); if (v) sel.value = v; }
    document.querySelectorAll('[data-act="obsFlag"],[data-act="obsEnd"]').forEach(x => { x.disabled = !st || st.status === 'ended'; });
  };
  room.on('state', fill);
  room.on('status', st => { if (st === 'reconnecting') toast(L('Reconnecting…')); });
};
ACTS.obsFlag = async () => {
  const id = document.getElementById('obs-child')?.value; if (!OBS.room || !id) return;
  try { await OBS.room.send({ type: 'flag', childId: id }); OBS.flagged.add(id); toast(L('Flagged for the safeguarding team')); document.getElementById('obs-body').innerHTML = obsBody(OBS.room.state); } catch (e) { toast(F.errorText(e)); }
};
ACTS.obsSeen = async el => {
  if (!OBS.room) return;
  try { await OBS.room.send({ type: 'flagSeen', flagId: el.dataset.id }); toast(L('Marked as seen')); } catch (e) { toast(F.errorText(e)); }
};
ACTS.obsEnd = async () => {
  if (!OBS.room) return;
  if (!(await P.confirm({ title: L('End this session for everyone?'), text: L('Children see the end screen and their Sparks are saved. This can’t be undone.'), ok: L('End session'), danger: true }))) return;
  try { await OBS.room.send({ type: 'end' }); toast(L('Session ended')); } catch (e) { toast(F.errorText(e)); }
};

/* ---------- safety ---------- */
const sevPill = f => P.prioPill(f);
const statusPill = f => f.status === 'open' ? pill('pill-coral', L('Open')) : f.status === 'escalated' ? pill('pill-y', L('Escalated')) : pill('pill-green', L('Handled'));
const quote = t => esc(t).replace(/\[([^\]]+)\]/g, (m, x) => `<mark>${/hidden/.test(x) ? `[${x}]` : x}</mark>`);
PAGES.safety = async () => {
  const [flags, incidents, consents, reqs] = await Promise.all([get('flags', () => api().safetyFlags()), get('incidents', () => api().incidents()), get('consents', () => api().consents()), get('requests', () => api().dataRequests())]);
  const of = flags.filter(f => f.status === 'open'), cMiss = consents.list.filter(c => c.status !== 'given'), rOpen = reqs.list.filter(r => r.status !== 'done');
  const tab = S.safetyTab; let body = '';
  if (tab === 'reviews') body = await P.p37.reviews();
  else if (tab === 'flags') body = P.p37.flagFilter(flags) + `<div class="card table-card">${P.p37.flagsShown(flags).length ? `<table><thead><tr><th>${L('Level')}</th><th>${L('What happened')}</th><th>${L('Student')}</th><th>${L('Squad')}</th><th>${L('When')}</th><th>${L('Status')}</th></tr></thead><tbody>${P.p37.flagsShown([...of, ...flags.filter(f => f.status !== 'open')]).map(f => `<tr data-open="flag:${esc(f.id)}" tabindex="0"><td data-l="${esc(L('Level'))}">${sevPill(f)}</td><td class="wide"><b>${P.category(f.category)}</b><br><small style="color:var(--muted)">${esc(f.ref)} · ${esc((f.quotes[0]?.text || f.note || '').replace(/[[\]]/g, '').slice(0, 64))}…</small></td><td data-l="${esc(L('Student'))}">${esc(fmt.list(f.children.map(c => c.firstName)))}</td><td data-l="${esc(L('Squad'))}">${tag(f.squad)}</td><td data-l="${esc(L('When'))}">${esc(ago(f.at))}</td><td data-l="${esc(L('Status'))}">${statusPill(f)}</td></tr>`).join('')}</tbody></table>` : empty(L('No safety flags.'), '')}</div>`;
  else if (tab === 'log') body = `<section class="card">${incidents.map(x => `<div class="list-row"><span class="av" style="--c:#172140">${esc(P.initials(x.by))}</span><div class="grow"><b>${x.text ? esc(x.text) : L('{ref} ({child}): {action}', { ref: esc(x.flagRef || ''), child: esc(x.childName || ''), action: ACTION(x.action) })}${x.note ? `<br><small>${esc(x.note)}</small>` : ''}</b><small>${esc(x.by)} · ${dateY(x.at)}</small></div></div>`).join('') || empty(L('Nothing logged yet.'), '')}</section>`;
  else if (tab === 'consent') body = `<div class="card table-card"><table><thead><tr><th>${L('Guardian')}</th><th>${L('Children')}</th><th>${L('Consent')}</th><th>${L('Version')}</th><th>${L('Given on')}</th><th></th></tr></thead><tbody>${consents.list.map(c => `<tr style="cursor:default"><td class="wide"><b>${esc(c.guardianName)}</b></td><td data-l="${esc(L('Children'))}">${esc(fmt.list(c.children))}</td><td data-l="${esc(L('Consent'))}">${c.status === 'given' ? pill('pill-green', L('Given')) : c.status === 'missing' ? pill('pill-coral', L('Missing')) : pill('pill-y', L('Needs renewal'))}</td><td data-l="${esc(L('Version'))}">${esc(c.version || '–')}</td><td data-l="${esc(L('Given on'))}">${c.at ? dateY(c.at) : '–'}</td><td>${c.status !== 'given' ? `<button type="button" class="btn btn-sm" data-act="remind" data-id="${esc(c.familyId)}" data-name="${esc(c.guardianName)}">${L('Send reminder')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="foot-note">${L('Children cannot join a session until a guardian has given consent to the current policy (version {v}).', { v: esc(consents.currentVersion) })}</p>`;
  else if (tab === 'requests') body = await P.p37.requests(reqs, consents);
  else body = `<div class="card table-card">${reqs.list.length ? `<table><thead><tr><th>${L('Guardian')}</th><th>${L('Request')}</th><th>${L('Received')}</th><th>${L('Due by')}</th><th>${L('Status')}</th><th></th></tr></thead><tbody>${reqs.list.map(r => { const left = Math.ceil((r.dueAt - Date.now()) / P.day); return `<tr style="cursor:default"><td class="wide"><b>${esc(r.guardianName)}</b></td><td data-l="${esc(L('Request'))}">${r.type === 'delete' ? L('Delete all data') : L('Export a copy of data')}</td><td data-l="${esc(L('Received'))}">${esc(daysAgo(r.at))}</td><td data-l="${esc(L('Due by'))}">${date(r.dueAt)} · ${left === 1 ? L('1 day left') : L('{n} days left', { n: num(left) })}</td><td data-l="${esc(L('Status'))}">${r.status === 'done' ? pill('pill-green', L('Done')) : pill('pill-coral', L('New'))}</td><td>${r.status !== 'done' ? `<button type="button" class="btn btn-sm" data-act="request" data-id="${esc(r.id)}" data-type="${esc(r.type)}" data-name="${esc(r.guardianName)}">${r.type === 'delete' ? L('Confirm deletion') : L('Send export')}</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : empty(L('No data requests.'), '')}</div><p class="foot-note">${L('Families can ask for a copy of their data or for it to be deleted. Answer within {n} days.', { n: num(reqs.answerDays) })}</p>`;
  const handled30 = flags.filter(f => f.status !== 'open' && Date.now() - f.at < 30 * P.day).length;
  return head(L('Safety'), L('Flags from sessions, incidents, consent and data requests. Every flag reaches a person.')) +
    `<div class="stats"><div class="stat ${of.some(f => ['urgent', 'high'].includes(f.priority)) ? 'hot' : ''}"><span>${L('Open flags')}</span><b>${num(of.length)}</b><small class="down">${of.some(f => f.priority === 'urgent') ? L('{n} urgent', { n: num(of.filter(f => f.priority === 'urgent').length) }) : L('{n} high', { n: num(of.filter(f => f.priority === 'high').length) })}</small></div><div class="stat"><span>${L('Handled in 30 days')}</span><b>${num(handled30)}</b></div><div class="stat"><span>${L('Consent missing or out of date')}</span><b>${num(cMiss.length)}</b></div><div class="stat"><span>${L('Data requests open')}</span><b>${num(rOpen.length)}</b></div></div>` +
    tabs('safetyTab', [['flags', L('Flags'), of.length], ['reviews', L('Consent forms'), (await get('creviews', () => api().consentReviews()).catch(() => [])).length], ['log', L('Incident log')], ['consent', L('Consent'), cMiss.length], ['requests', L('Data requests'), reqs.list.filter(r => r.status === 'open').length]], tab) + body;
};
DRAWERS.flag = async id => {
  let f; try { f = await api().safetyFlag(id); } catch (e) { return toast(F.errorText(e)); }
  const c = f.children[0];
  openDrawer(dHead(`<span class="av av-lg" style="--c:${f.severity === 'high' ? 'var(--coral)' : f.severity === 'med' ? '#f0a500' : '#9aa1b8'}" aria-hidden="true">!</span>`, P.category(f.category), `${esc(f.ref)} · ${f.squad ? esc(f.squad.name) : ''} · ${esc(ago(f.at))}`) + `<div class="d-body">
    <div class="d-actions">${sevPill(f)}${statusPill(f)}${pill('pill-grey', SOURCE(f.source))}</div>
    ${P.p37.flagExtra(f)}
    ${f.quotes.length ? sect(L('What was said'), f.quotes.map(q => `<div class="quote"><b>${esc(q.childName)}:</b> ${quote(q.text)}</div>`).join('')) : ''}
    ${f.note ? sect(L('Notes'), `<div class="rows"><div>${esc(f.note)}</div></div>`) : ''}
    ${f.status !== 'open' ? sect(L('Outcome'), rows([[L('Action'), esc(fmt.list(f.actions.map(ACTION)))], ...(f.outcome ? [[L('Note'), esc(f.outcome)]] : []), ...(f.handledBy ? [[L('By'), esc(f.handledBy)]] : [])])) : ''}
    ${c ? sect(L('Student'), `<div class="rows"><div data-student="${esc(c.id)}" role="button" tabindex="0" class="clickable">${av(c.firstName, c.colour)}<span class="grow"><b>${esc(c.firstName)}</b><br><small style="color:var(--muted)">${L('Age {age}', { age: num(c.age) })} · ${esc(c.guardianName)}</small></span>${tag(f.squad)}</div></div>`) : ''}
    ${f.status !== 'escalated' && f.status !== 'handled' && can('safety') ? sect(L('Take action'), `<label class="field"><span class="sr">${L('Note')}</span><textarea id="flag-note" maxlength="400" placeholder="${esc(L('Add a note for the incident log (optional)'))}"></textarea></label><div class="d-actions" style="margin-top:10px">${['warn', 'guardian', 'mute', 'remove', 'escalate', 'dismiss'].map(k => `<button type="button" class="btn btn-sm ${k === 'escalate' ? 'btn-y' : ''}" data-act="flagdo" data-id="${esc(f.id)}" data-do="${k}">${ACTION(k)}</button>`).join('')}</div>`) : ''}
  </div>`);
};
ACTS.flagdo = async el => {
  const note = document.getElementById('flag-note')?.value.trim() || '';
  if (el.dataset.do === 'remove' && !(await P.confirm({ title: L('Remove this child from the squad?'), text: L('The family is told by email. You can place the child again later.'), ok: L('Remove from squad'), danger: true }))) return;
  const r = await write(api().actOnFlag(el.dataset.id, el.dataset.do, note), L('{action} · added to the incident log', { action: ACTION(el.dataset.do) }));
  if (r) closeDrawer();
};
ACTS.remind = el => write(api().remindConsent(el.dataset.id), L('Reminder sent to {name}', { name: el.dataset.name }));
ACTS.request = async el => {
  if (el.dataset.type === 'delete' && !(await P.confirm({ title: L('Delete {name}’s family data?', { name: el.dataset.name }), text: L('Everything about this family and their children is deleted for good. This can’t be undone.'), ok: L('Confirm deletion'), danger: true }))) return;
  write(api().completeDataRequest(el.dataset.id), L('Done and logged'));
};

/* ---------- facilitators ---------- */
const stars = r => r ? `<span class="stars" aria-label="${esc(L('{r} out of 5', { r: num(r) }))}">${'★'.repeat(Math.round(r))}</span> ${num(r)}` : `<span class="none">${L('No ratings yet')}</span>`;
const checkPill = c => !c ? pill('pill-grey', '–') : c.status === 'ok' ? pill('pill-green', L('Valid to {date}', { date: dateY(c.validTo) })) : c.status === 'expiring' ? pill('pill-coral', L('Expires {date}', { date: dateY(c.validTo) })) : pill('pill-coral', L('Expired'));
const owedTxt = f => f.owed ? money(f.owed.amount, f.owed.currency) : '–';
PAGES.facilitators = async () => {
  const d = await get('facs', () => api().facilitators()), team = d.team, pipe = d.applications, rated = team.filter(f => f.rating), showPay = can('billing');
  const rate = F.config.payouts.perSession[F.config.currency];
  const extra = S.facTab === 'juniors' ? await P.p37.juniors() : S.facTab === 'training' ? await P.p37.training() : null;
  const body = extra != null ? extra : S.facTab === 'team' ? `<div class="card table-card"><table><thead><tr><th>${L('Facilitator')}</th><th>${L('Squads')}</th><th>${L('Rating')}</th><th>${L('Sessions this month')}</th><th>${L('Reliability')}</th><th>${L('Background check')}</th>${showPay ? `<th>${L('Owed')}</th>` : ''}</tr></thead><tbody>${team.map(f => `<tr data-open="fac:${esc(f.id)}" tabindex="0"><td class="wide"><div class="person">${av(f.name, '#172140')}<div><b>${esc(f.name)}</b><small>${esc(f.country || '')}</small></div></div></td><td data-l="${esc(L('Squads'))}">${f.squads.length ? f.squads.map(tag).join(' ') : pill('pill-y', L('Ready for a squad'))}</td><td data-l="${esc(L('Rating'))}">${stars(f.rating)}</td><td data-l="${esc(L('Sessions'))}" class="num">${num(f.sessionsThisMonth)}</td><td data-l="${esc(L('Reliability'))}">${f.late + f.missed ? pill('pill-y', L('{late} late · {missed} missed', { late: num(f.late), missed: num(f.missed) })) : pill('pill-green', L('Perfect'))}</td><td data-l="${esc(L('Check'))}">${checkPill(f.check)}</td>${showPay ? `<td data-l="${esc(L('Owed'))}" class="num">${owedTxt(f)}</td>` : ''}</tr>`).join('')}</tbody></table></div>${showPay ? `<p class="foot-note">${L('Pay is {amount} per session (set in Settings). Payouts arrive with payments in phase 4.', { amount: money(rate) })}</p>` : ''}`
    : `<div class="kanban">${d.stages.map(k => { const list = pipe.filter(f => f.stage === k); return `<div class="kcol"><h3>${STAGE(k)}<span>${num(k === 'certified' ? team.length : list.length)}</span></h3>${(k === 'certified' ? team.slice(-2).map(f => ({ ...f, at: f.since })) : list).map(f => `<button type="button" class="kcard" data-open="fac:${esc(f.id)}">${av(f.name, '#6b7bb5')}<span><b>${esc(f.name)}</b><small>${esc(f.country || '')}${f.at ? ` · ${esc(daysAgo(f.at))}` : ''}</small></span></button>`).join('')}</div>`; }).join('')}</div>`;
  return head(L('Facilitators'), L('The team, applications and background checks.'), `<button type="button" class="btn btn-y" data-act="inviteFac">${icon('plus')}${L('Invite facilitator')}</button>`) +
    `<div class="stats"><div class="stat"><span>${L('Certified')}</span><b>${num(team.length)}</b></div><div class="stat"><span>${L('In the pipeline')}</span><b>${num(pipe.length)}</b></div><div class="stat"><span>${L('Average rating')}</span><b>${rated.length ? num(Math.round(rated.reduce((a, f) => a + f.rating, 0) / rated.length * 10) / 10) : '–'}</b></div><div class="stat ${team.some(f => f.check && f.check.status !== 'ok') ? 'hot' : ''}"><span>${L('Checks expiring')}</span><b>${num(team.filter(f => f.check && f.check.status !== 'ok').length)}</b></div>${showPay ? `<div class="stat"><span>${L('Owed this month')}</span><b>${money(team.reduce((a, f) => a + (f.owed?.amount || 0), 0))}</b></div>` : ''}</div>` +
    tabs('facTab', [['team', L('Team')], ['pipe', L('Applications'), pipe.length], ['training', L('Training and quality')], ['juniors', L('Junior helpers'), (await get('juniors', () => api().juniorApplications()).catch(() => ({ list: [] }))).list.filter(a => a.status === 'pending_staff').length]], S.facTab) + body;
};
DRAWERS.fac = async id => {
  let f; try { f = await api().facilitator(id); } catch (e) { return toast(F.errorText(e)); }
  let body;
  if (f.kind === 'team') {
    const squads = can('programme') ? (await get('squads', () => api().squads()).catch(() => [])).filter(t => t.type === 'squadlive') : [];
    body = `${squads.length ? `<div class="d-actions"><label class="field" style="flex:1;min-width:180px"><span class="sr">${L('Assign squad')}</span><select data-act-change="assignFac" data-id="${esc(f.id)}"><option value="">${L('Assign a squad…')}</option>${squads.map(t => `<option value="${esc(t.id)}">${esc(t.name)} · ${esc(P.schedule(t))}${t.facilitator ? ` (${esc(t.facilitator.name)})` : ''}</option>`).join('')}</select></label></div>` : ''}
      <div class="tiles"><div class="tile"><span>${L('Rating')}</span><b>${f.rating ? num(f.rating) : '–'}</b><small style="color:var(--muted)">${L('{n} reviews', { n: num(f.reviews) })}</small></div><div class="tile"><span>${L('This month')}</span><b>${num(f.sessionsThisMonth)}</b><small style="color:var(--muted)">${L('sessions')}</small></div>${f.owed ? `<div class="tile"><span>${L('Owed')}</span><b>${owedTxt(f)}</b></div>` : ''}</div>
      ${sect(L('Profile'), rows([[L('Country'), esc(f.country || '')], [L('Squads'), f.squads.length ? f.squads.map(tag).join(' ') : L('None yet')], [L('Available'), esc(f.avail || '–')], [L('Certified'), f.since ? dateY(f.since) : '–'], [L('Check'), checkPill(f.check)], [L('Reliability'), L('{late} late · {missed} missed', { late: num(f.late), missed: num(f.missed) })], [L('Email'), `<span dir="ltr">${esc(f.email)}</span>`]]))}
      ${f.quotes.length ? sect(L('What parents say'), `<div class="bubbles">${f.quotes.map(q => `<p class="bub">“${esc(q)}”</p>`).join('')}</div>`) : ''}`;
  } else {
    const si = f.stages.indexOf(f.stage);
    body = `<div class="rows"><div style="display:flex;gap:6px;flex-wrap:wrap">${f.stages.map((k, i) => pill(i < si ? 'pill-green' : i === si ? 'pill-y' : 'pill-grey', `${num(i + 1)}. ${STAGE(k)}`)).join('')}</div></div>
      ${sect(L('Application'), rows([[L('Country'), esc(f.country)], [L('Applied'), esc(daysAgo(f.at))], [L('Notes'), esc(f.note)]]))}
      <div class="d-actions"><button type="button" class="btn btn-y" data-act="advance" data-id="${esc(f.id)}" data-name="${esc(f.name)}" data-next="${esc(f.stages[si + 1])}">${L('Move to {stage}', { stage: STAGE(f.stages[si + 1]) })}</button><button type="button" class="btn btn-sm" data-act="reject" data-id="${esc(f.id)}" data-name="${esc(f.name)}" style="color:var(--coral)">${L('Decline')}</button></div>`;
  }
  openDrawer(dHead(av(f.name, '#172140', 'av-lg'), esc(f.name), `${esc(f.country || '')} · ${STAGE(f.kind === 'team' ? 'certified' : f.stage)}`) + `<div class="d-body">${body}</div>`);
};
ACTS.advance = async el => { const r = await write(api().advanceApplication(el.dataset.id), L('{name} → {stage}', { name: el.dataset.name, stage: STAGE(el.dataset.next) })); if (r) closeDrawer(); };
ACTS.reject = async el => {
  if (!(await P.confirm({ title: L('Decline {name}?', { name: el.dataset.name }), text: L('The application is closed and they are told by email.'), ok: L('Decline'), danger: true }))) return;
  const r = await write(api().declineApplication(el.dataset.id), L('Declined. {name} was emailed.', { name: el.dataset.name })); if (r) closeDrawer();
};
ACTS.inviteFac = () => openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">+</span>`, L('Invite facilitator'), L('They get an email with a link to apply.')) + `<div class="d-body"><form class="form" id="facinvite" novalidate><label class="field">${L('Email')}<input name="email" type="email" required maxlength="80" dir="ltr" autofocus></label><p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p><div class="d-actions"><button class="btn btn-y" type="submit">${L('Send invite')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
document.addEventListener('submit', async e => {
  if (e.target.id !== 'facinvite') return;
  e.preventDefault(); const f = e.target;
  if (!f.checkValidity()) { f.querySelector('.form-err').textContent = L('Please type an email address.'); return; }
  const r = await write(api().inviteFacilitator(f.email.value.trim()), L('Invite sent')); if (r) closeDrawer();
});
document.addEventListener('change', async e => {
  if (e.target.dataset.actChange === 'assignFac' && e.target.value) {
    const id = e.target.dataset.id;
    const r = await write(api().assignSquad(id, e.target.value), t => L('Assigned to {squad}', { squad: t.name }));
    if (r) DRAWERS.fac(id);
  }
});

/* ---------- schools ---------- */
const scPill = st => st === 'active' ? pill('pill-green', L('Active')) : st === 'pilot' ? pill('pill-y', L('Pilot')) : pill('pill-grey', L('Setting up'));
const classWhen = c => L('{day} {time}', { day: fmt.date(new Date(2024, 0, 7 + c.day), { weekday: 'short' }), time: c.time });
PAGES.schools = async () => {
  const list = await get('schools', () => api().schools());
  const tot = list.reduce((a, s) => a + s.seats, 0), used = list.reduce((a, s) => a + s.used, 0), ending = list.filter(s => s.status === 'pilot' && s.until && s.until - Date.now() < 30 * P.day);
  return head(L('Schools'), L('School accounts, classes, teachers and places.'), `<button type="button" class="btn" data-act="clubKit">${icon('report')}${L('Club kit')}</button>` + (can('programme') ? `<button type="button" class="btn btn-y" data-act="addSchool">${icon('plus')}${L('Add school')}</button>` : '')) +
    `<div class="stats"><div class="stat"><span>${L('Schools')}</span><b>${num(list.length)}</b></div><div class="stat"><span>${L('Classes')}</span><b>${num(list.reduce((a, s) => a + s.classes, 0))}</b></div><div class="stat"><span>${L('Places used')}</span><b>${num(used)}/${num(tot)}</b></div><div class="stat ${ending.length ? 'hot' : ''}"><span>${L('Pilot ends soon')}</span><b>${num(ending.length)}</b>${ending.length ? `<small class="down">${ending.map(s => esc(date(s.until))).join(', ')}</small>` : ''}</div></div>
    <div class="schools">${list.map(sc => `<button type="button" class="squad" style="--c:${sc.status === 'active' ? 'var(--green)' : sc.status === 'pilot' ? 'var(--y)' : '#c9c2ab'}" data-open="school:${esc(sc.id)}"><h3>${esc(sc.name)}</h3><p class="foot-note" style="margin:0">${esc(sc.city)}</p><div>${scPill(sc.status)}</div><div class="fill"><span class="bar" style="--b:var(--ink)"><i style="width:${sc.seats ? sc.used / sc.seats * 100 : 0}%"></i></span>${num(sc.used)}/${num(sc.seats)}</div><div class="squad-stats"><div>${L('Classes')}<b>${num(sc.classes)}</b></div><div>${L('Avg Logic')}<b>${sc.avgLogic != null ? num(sc.avgLogic) : '–'}</b></div><div>${L('Avg Character')}<b>${sc.avgCharacter != null ? num(sc.avgCharacter) : '–'}</b></div></div></button>`).join('') || empty()}</div>`;
};
DRAWERS.school = async id => {
  let sc; try { sc = await api().school(id); } catch (e) { return toast(F.errorText(e)); }
  openDrawer(dHead(`<span class="av av-lg" style="--c:var(--ink)" aria-hidden="true">${esc(P.initials(sc.name))}</span>`, esc(sc.name), `${esc(sc.city)} · ${L('{n}/{max} places', { n: num(sc.used), max: num(sc.seats) })}`) + `<div class="d-body">
    <div class="d-actions">${scPill(sc.status)}${sc.status === 'pilot' && can('programme') ? `<button type="button" class="btn btn-sm" data-act="extendPilot" data-id="${esc(sc.id)}">${L('Extend pilot by 30 days')}</button>` : ''}</div>
    ${sect(L('Classes'), `<div class="rows">${sc.classes.map(c => `<div><span class="grow"><b>${esc(c.name)}</b><br><small style="color:var(--muted)">${esc(c.teacher)} · ${esc(classWhen(c))}</small></span><span class="num">${c.size === 1 ? L('1 kid') : L('{n} kids', { n: num(c.size) })}</span>${c.logic != null ? `<span class="num" style="color:var(--blue)">${num(c.logic)}</span><span class="num" style="color:var(--green)">${c.character != null ? num(c.character) : '–'}</span>` : ''}</div>`).join('') || `<div>${L('No classes yet')}</div>`}</div>`)}
    ${sect(L('Account'), rows([[L('Contact'), esc(sc.contactName || '–')], [L('Email'), `<span dir="ltr">${esc(sc.contactEmail)}</span>`], [sc.status === 'pilot' ? L('Pilot ends') : L('Licence until'), sc.until ? dateY(sc.until) : '–'], [L('Places'), `${num(sc.used)} / ${num(sc.seats)}`]]))}
  </div>`);
};
ACTS.extendPilot = async el => { const r = await write(api().extendPilot(el.dataset.id, 30), x => L('Pilot extended to {date}', { date: dateY(x.until) })); if (r) DRAWERS.school(el.dataset.id); };
ACTS.addSchool = () => openDrawer(dHead(`<span class="av av-lg" style="--c:var(--ink)" aria-hidden="true">+</span>`, L('Add school'), L('The contact gets an email to set up the school account.')) + `<div class="d-body"><form class="form" id="schoolform" novalidate>
  <label class="field">${L('School name')}<input name="name" required maxlength="80" autofocus></label><label class="field">${L('City')}<input name="city" required maxlength="60"></label><label class="field">${L('Contact email')}<input name="contactEmail" type="email" required maxlength="80" dir="ltr"></label>
  <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p><div class="d-actions"><button class="btn btn-y" type="submit">${L('Add school')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
document.addEventListener('submit', async e => {
  if (e.target.id !== 'schoolform') return;
  e.preventDefault(); const f = e.target;
  if (!f.checkValidity()) { const bad = f.querySelector(':invalid'); f.querySelector('.form-err').textContent = L('Please check: {field}', { field: bad.closest('label').firstChild.textContent.trim() }); bad.focus(); return; }
  const r = await write(api().addSchool(Object.fromEntries(new FormData(f))), L('School added')); if (r) closeDrawer();
});

/* ---------- placement ---------- */
const reasonTxt = r => ({ age: () => L('ages {band}', { band: r.band }), local: () => L('{time} their time', { time: wall(r.time) }), lang: () => langName(r.lang), langDiff: () => L('in {language}', { language: langName(r.lang) }), plan: () => P.planName(r.plan), seats: () => L('{n} places free', { n: num(r.n) }) }[r.k]?.() || '');
const localWhen = (m, tz) => m?.local?.next ? L('{days} · {time} their time', { days: fmt.list(m.local.days.map(d => fmt.date(new Date(2024, 0, 7 + d), { weekday: 'short' }))), time: timeIn(m.local.next, tz) }) : '';
/* School hours per age band (config.matching.schoolHours): placement never offers a squad that meets then. */
const schoolNote = () => { const SH = F.config?.matching?.schoolHours; if (!SH?.bands) return ''; return `<p class="foot-note" style="padding:0 20px 14px">${esc(L('No squad that meets during school hours is offered or accepted (school days, the child’s own time): {hours}.', { hours: fmt.list(Object.entries(SH.bands).map(([b, h]) => L('ages {band} {from}–{to}', { band: b, from: wall(h.from), to: wall(h.to) }))) }))}</p>`; };
PAGES.placement = async () => {
  const d = await get('placement', () => api().placement()), W = d.waitlist.slice().sort((a, b) => a.since - b.since);
  return head(L('Placement'), L('Children waiting for a squad, with the squads that fit them: same ages and plan, a place free, at a time that suits their time zone, same language first.')) +
  `<section class="card table-card" style="margin-bottom:22px">${W.length ? `<table><thead><tr><th>${L('Child')}</th><th>${L('Age')}</th><th>${L('Time zone')}</th><th>${L('Language')}</th><th>${L('Waiting')}</th><th>${L('Best match')}</th><th></th></tr></thead><tbody>${W.map(k => { const m = k.matches[0]; return `<tr data-student="${esc(k.id)}" tabindex="0"><td class="wide"><div class="person">${av(k.firstName, k.colour)}<div><b>${esc(k.firstName)}</b><small>${k.source === 'trial' ? L('On a free trial') : L('Signed up')} · ${P.planName(k.plan)}</small></div></div></td><td data-l="${esc(L('Age'))}">${num(k.age)}</td><td data-l="${esc(L('Time zone'))}">${esc(tzName(k.tz))}</td><td data-l="${esc(L('Language'))}" class="hide-m">${esc(langName(k.language))}</td><td data-l="${esc(L('Waiting'))}">${Date.now() - k.since >= 5 * P.day ? pill('pill-coral', daysAgo(k.since)) : daysAgo(k.since)}</td><td data-l="${esc(L('Best match'))}" class="wide">${m ? `${tag(m.squad)} <b style="font-size:13px">${esc(localWhen(m, k.tz))}</b><br><small style="color:var(--muted)">${esc(m.reasons.filter(r => r.k !== 'local').map(reasonTxt).join(' · '))}</small>${k.matches.length > 1 ? `<br><small style="color:var(--muted)">${L('Also fits: {squads}', { squads: esc(fmt.list(k.matches.slice(1).map(x => x.squad.name))) })}</small>` : ''}` : `<span class="none">${L('No squad fits yet. On the waiting list.')}</span>`}</td><td class="wide">${m && can('programme') ? `<button type="button" class="btn btn-sm btn-y" data-act="place" data-id="${esc(k.id)}" data-tr="${esc(m.squad.id)}" data-name="${esc(k.firstName)}" data-tname="${esc(m.squad.name)}" data-at="${esc(m.local?.next ?? '')}" data-tz="${esc(k.tz)}">${L('Place in {squad}', { squad: esc(m.squad.name) })}</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : empty(L('Nobody is waiting.'), L('Every child has a squad.'))}${schoolNote()}</section>
  <section class="card table-card"><div class="card-head" style="padding:18px 20px 0"><h2>${L('Squads at a glance')}</h2></div><p class="foot-note" style="padding:4px 20px 0">${L('Squad size: up to {squadlive} kids on {squadlivePlan}, up to {playground} on {playgroundPlan}.', { squadlive: num(F.config.plans.squadlive?.squadMax), playground: num(F.config.plans.playground?.squadMax), squadlivePlan: esc(P.planName('squadlive')), playgroundPlan: esc(P.planName('playground')) })}</p><table><thead><tr><th>${L('Squad')}</th><th>${L('Ages')}</th><th>${L('Plan')}</th><th>${L('Kids')}</th><th>${L('Time zone')}</th><th>${L('Fill gaps')}</th></tr></thead><tbody>${d.squads.map(t => `<tr data-squad="${esc(t.id)}" tabindex="0"><td class="wide">${tag(t)}</td><td data-l="${esc(L('Ages'))}">${esc(t.ageBand)}</td><td data-l="${esc(L('Plan'))}">${P.planName(t.type)}</td><td data-l="${esc(L('Kids'))}">${t.count >= t.max ? pill('pill-grey', L('Full')) : `${num(t.count)}/${num(t.max)}`}</td><td data-l="${esc(L('Time zone'))}">${esc(tzName(t.tz))}</td><td data-l="${esc(L('Fill gaps'))}" class="wide">${t.fits.length && can('programme') ? `<button type="button" class="btn btn-sm" data-act="fill" data-tr="${esc(t.id)}" data-ids="${esc(t.fits.join(','))}" data-tname="${esc(t.name)}">${t.fits.length === 1 ? L('Place 1 waiting child') : L('Place {n} waiting children', { n: num(t.fits.length) })}</button>` : t.free ? `<small style="color:var(--muted)">${L('{n} places free, nobody waiting fits', { n: num(t.free) })}</small>` : '–'}</td></tr>`).join('')}</tbody></table></section>`;
};
/* Placing is confirmed first: who, which squad and when they first meet, in the child's own time (C9). */
const placeAsk = async (names, squadId, tname) => {
  const d = await get('placement', () => api().placement()), kids = d.waitlist.filter(k => names.includes(k.id));
  const lines = kids.map(k => { const m = k.matches.find(x => x.squad.id === squadId), at = m?.local?.next; return at ? L('{name}: first session {when}', { name: k.firstName, when: whenIn(at, k.tz) }) : k.firstName; });
  return P.confirm({ title: kids.length === 1 ? L('Place {name} in {squad}?', { name: kids[0].firstName, squad: tname }) : L('Place {n} children in {squad}?', { n: num(kids.length), squad: tname }),
    text: `${lines.join(' · ')}. ${L('The family is invited by email.')}`, ok: L('Place') });
};
const placed = (r, tname) => r.moved === 1 ? L('1 child placed in {squad}', { squad: tname }) : L('{n} children placed in {squad}', { n: num(r.moved), squad: tname });
const placeRun = async (ids, el) => { try { const r = await api().moveChildren(ids, el.dataset.tr); fresh(); await render(); toast(placed(r, el.dataset.tname)); } catch (x) { fresh(); render(); toast(moveError(x, el.dataset.tname)); } };
ACTS.fill = async (el, e) => { e.stopPropagation(); const ids = el.dataset.ids.split(',').filter(Boolean); if (await placeAsk(ids, el.dataset.tr, el.dataset.tname)) placeRun(ids, el); };
ACTS.place = async (el, e) => { e.stopPropagation(); if (await placeAsk([el.dataset.id], el.dataset.tr, el.dataset.tname)) placeRun([el.dataset.id], el); };

/* ---------- richer student panel ---------- */
EXT.student.push(s => {
  const next = s.squad && s.next;
  return `<div class="tiles"><div class="tile"><span>${L('Attendance')}</span><b>${s.booked ? `${num(s.attended)}/${num(s.booked)}` : '–'}</b></div><div class="tile"><span>${L('Badges')}</span><b>${num(s.badges)}</b></div><div class="tile"><span>${L('Rank')}</span><b>${s.rank ? `#${num(s.rank)}` : '–'}</b></div></div>` +
    (next ? sect(L('Next session'), rows([[L('For them'), `<b>${esc(whenIn(next, s.tz))}</b>`], [L('Squad time'), esc(whenIn(next, s.squad.tz))], [L('For you'), esc(fmt.when(next))]])) : '') +
    sect(L('About'), rows([[L('Language'), esc(langName(s.language))], [L('Time zone'), esc(tzName(s.tz))], [L('World'), P.world(s.world)], [L('Siblings'), s.siblings.length ? s.siblings.map(k => `<button type="button" class="link" data-student="${esc(k.id)}">${esc(k.firstName)}</button>`).join(', ') : L('None')]])) +
    (s.note ? sect(L('Facilitator notes'), `<div class="bubbles"><p class="bub"><b>${esc(s.note.by || L('Flick'))} · ${date(s.note.at)}</b>${esc(s.note.text)}</p></div>`) : '') +
    (s.flags?.length ? sect(L('Safety flags'), `<div class="rows">${s.flags.map(f => `<div data-open="flag:${esc(f.id)}" role="button" tabindex="0" class="clickable">${sevPill(f)}<span class="grow">${P.category(f.category)}</span><small style="color:var(--muted)">${esc(ago(f.at))}</small></div>`).join('')}</div>`) : '') +
    (s.reports?.length ? sect(L('Weekly reports to parents'), `<div class="rows">${s.reports.map(r => `<div><span class="k">${date(r.date)}</span><span class="grow">${L('Week {n} report', { n: num(r.week) })}</span>${r.opened ? pill('pill-green', L('Opened')) : pill('pill-grey', L('Not opened'))}</div>`).join('')}</div>`) : '');
});
})();
