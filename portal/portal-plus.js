/* Flicky admin portal: bulk actions, messaging families, plan changes, the school's own page and auto sign-out. */
(() => {
'use strict';
const P = window.FlickyPortal;
const { F, L, esc, fmt, date, dateY, num, head, pill, sect, rows, tag, empty, openDrawer, closeDrawer, dHead, toast, render, PAGES, ACTS, EXT, state: S, get, write, can, api, planName } = P;

/* ---------- students: paging and bulk actions ---------- */
ACTS.sp = el => { S.sp += +el.dataset.d; render().then(() => document.querySelector('#view .table-card')?.scrollIntoView({ block: 'start' })); };
ACTS.sel = (el, e) => { e.stopPropagation(); const id = el.dataset.id; S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); render(); };
ACTS.selAll = () => {
  const ids = [...document.querySelectorAll('#view tr[data-student]')].map(r => r.dataset.student);
  const all = ids.every(id => S.sel.has(id));
  ids.forEach(id => all ? S.sel.delete(id) : S.sel.add(id)); render();
};
ACTS.bulkClear = () => { S.sel.clear(); render(); };
ACTS.bulkCsv = () => P.exportStudents([...S.sel]);

/* One compose drawer for messaging one family or the families of the selected students.
   `title` and `sub` go into the drawer as HTML: callers escape every value they put in them (F.L does not escape). */
const compose = (title, sub, target) => openDrawer(dHead(`<span class="av av-lg" style="--c:var(--y);color:var(--ink)" aria-hidden="true">✉</span>`, title, sub) + `<div class="d-body"><form class="form" id="famform" data-target="${esc(JSON.stringify(target))}" novalidate>
    <label class="field">${L('Subject')}<input name="sub" required maxlength="90" autofocus></label>
    <label class="field">${L('Message')}<textarea name="body" required maxlength="1200" style="min-height:140px"></textarea></label>
    <p class="form-err" style="color:var(--coral);font-weight:800;min-height:1.2em" aria-live="polite"></p>
    <div class="d-actions"><button class="btn btn-y" type="submit">${L('Send')}</button><button class="btn" type="button" data-close>${L('Cancel')}</button></div></form></div>`);
ACTS.bulkMsg = async () => {
  const all = await get('students', () => api().students()), picked = all.filter(s => S.sel.has(s.id)), fams = [...new Map(picked.map(s => [s.familyId, s.guardianName])).values()];
  compose(fams.length === 1 ? L('Message 1 family') : L('Message {n} families', { n: num(fams.length) }), esc(fmt.list(fams)), { childIds: picked.map(s => s.id) });
};
ACTS.msgFamily = el => compose(L('Message {name}', { name: esc(el.dataset.name) }), '', { familyIds: [el.dataset.family] });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'famform') return;
  e.preventDefault();
  const f = e.target;
  if (!f.sub.value.trim() || !f.body.value.trim()) { f.querySelector('.form-err').textContent = L('Add a subject and a message.'); return; }
  const r = await write(api().messageFamilies({ ...JSON.parse(f.dataset.target), subject: f.sub.value, body: f.body.value }), x => x.n === 1 ? L('Sent to 1 family') : L('Sent to {n} families', { n: num(x.n) }));
  if (r) { if (JSON.parse(f.dataset.target).childIds) { S.sel.clear(); render(); } closeDrawer(); }
});
document.addEventListener('change', async e => {
  if (e.target.dataset.actChange !== 'bulkMove' || !e.target.value) return;
  const sel = e.target, name = sel.selectedOptions[0].textContent.replace(/\s*\(.*\)$/, '');
  try { const r = await api().moveChildren([...S.sel], sel.value); S.sel.clear(); P.fresh(); await render(); toast(r.moved === 1 ? L('1 moved to {squad}', { squad: name }) : L('{n} moved to {squad}', { n: num(r.moved), squad: name })); }
  catch (x) { sel.value = ''; toast(P.moveError(x, name)); }
});
ACTS.goPlan = () => { S.qTab = 'plan'; closeDrawer(); if (location.hash === '#questions') render(); else location.hash = 'questions'; };

/* ---------- guardian panel: change or pause the plan (billing roles) ---------- */
EXT.guardian.push(g => {
  if (!can('billing')) return '';
  const other = Object.keys(F.config.plans).find(p => p !== g.plan);
  return sect(L('Manage plan'), `<div class="d-actions">
    ${other ? `<button type="button" class="btn btn-sm" data-act="swapPlan" data-id="${esc(g.id)}" data-plan="${esc(other)}">${L('Switch to {plan} ({price}/mo)', { plan: planName(other), price: F.price(other) })}</button>` : ''}
    ${g.status === 'paused' ? `<button type="button" class="btn btn-sm" data-act="resumePlan" data-id="${esc(g.id)}">${L('Resume plan')}</button>` : `<label class="field" style="min-width:180px"><span class="sr">${L('Pause the plan')}</span><select data-act-change="pausePlan" data-id="${esc(g.id)}"><option value="">${L('Pause the plan…')}</option>${F.config.pauseOptions.map(d => `<option value="${d}">${L('Pause for {n} days', { n: num(d) })}</option>`).join('')}</select></label>`}</div>
    <p class="foot-note">${g.status === 'paused' && g.pausedUntil ? L('Paused until {date}. No charges, and the child keeps their place in the squad.', { date: dateY(g.pausedUntil) }) : L('Changes start from the next payment date.')}</p>`);
});
const reopen = id => P.DRAWERS.guardian(id);
ACTS.swapPlan = async el => { if (await write(api().setPlan(el.dataset.id, el.dataset.plan), L('Plan changed'))) reopen(el.dataset.id); };
ACTS.resumePlan = async el => { if (await write(api().resumePlan(el.dataset.id), L('Plan resumed'))) reopen(el.dataset.id); };
document.addEventListener('change', async e => { if (e.target.dataset.actChange === 'pausePlan' && e.target.value) { const id = e.target.dataset.id; if (await write(api().pausePlan(id, +e.target.value), L('Plan paused'))) reopen(id); } });

/* ---------- the school role: their own school only ---------- */
PAGES.school = async () => {
  const d = await get('school', () => api().schoolView()), sc = d.school;
  const when = c => L('{day} {time}', { day: fmt.date(new Date(2024, 0, 7 + c.day), { weekday: 'short' }), time: c.time });
  const status = { active: pill('pill-green', L('Active')), pilot: pill('pill-y', L('Pilot')), setup: pill('pill-grey', L('Setting up')) }[sc.status] || '';
  return head(esc(sc.name), L('Your classes, and how your pupils in Flicky squads are getting on. Pupils appear by first name only.'), status) +
    `<div class="stats"><div class="stat"><span>${L('Classes')}</span><b>${num(d.classes.length)}</b></div><div class="stat"><span>${L('Pupils in Flicky squads')}</span><b>${num(d.classes.reduce((a, c) => a + c.pupils.length, 0))}</b></div><div class="stat"><span>${sc.status === 'pilot' ? L('Pilot ends') : L('Licence until')}</span><b style="font-size:22px">${sc.until ? dateY(sc.until) : '–'}</b></div></div>` +
    d.classes.map(c => `<section class="card table-card" style="margin-bottom:20px"><div class="card-head" style="padding:18px 20px 6px"><div><h2>${esc(c.name)}</h2><p class="foot-note" style="margin:2px 0 0">${esc(c.teacher)} · ${esc(when(c))} · ${c.size === 1 ? L('1 kid') : L('{n} kids', { n: num(c.size) })}</p></div></div>
      ${c.pupils.length ? `<table><thead><tr><th>${L('Pupil')}</th><th>${L('Squad')}</th><th>${L('Attendance')}</th></tr></thead><tbody>${c.pupils.map(p => `<tr style="cursor:default"><td class="wide"><b>${esc(p.firstName)}</b></td><td data-l="${esc(L('Squad'))}">${tag(p.squad)}</td><td data-l="${esc(L('Attendance'))}">${p.booked ? L('{n} of {m} sessions', { n: num(p.attended), m: num(p.booked) }) : '–'}</td></tr>`).join('')}</tbody></table>` : `<p class="foot-note" style="padding:0 20px 18px">${L('No pupils from this class are in a Flicky squad yet.')}</p>`}</section>`).join('') +
    `<p class="foot-note">${L('Questions about your account? Write to support from your Flicky contact email.')}</p>`;
};

/* ---------- auto sign-out after no activity ---------- */
const lock = document.createElement('div');
lock.className = 'lock'; lock.hidden = true;
lock.setAttribute('role', 'dialog'); lock.setAttribute('aria-modal', 'true'); lock.setAttribute('aria-labelledby', 'lock-t');
document.body.append(lock);
let idleT;
P.resetIdle = () => { clearTimeout(idleT); if (lock.hidden && P.me) idleT = setTimeout(showLock, (P.perm?.idleMinutes || 30) * 6e4); };
async function showLock() {
  closeDrawer();
  try { await F.api.auth.signOut(); } catch (e) { /* the page is covered either way */ }
  const n = P.perm?.idleMinutes || 30;
  lock.innerHTML = `<div class="lock-box"><img src="../assets/flick-icon.svg" alt="" width="64" height="64"><h2 id="lock-t">${L('Signed out to keep data safe')}</h2><p>${n === 1 ? L('No activity for 1 minute. Sign in again to carry on.') : L('No activity for {n} minutes. Sign in again to carry on.', { n: num(n) })}</p><button type="button" class="btn btn-y" data-act="unlock">${L('Sign in again')}</button></div>`;
  lock.hidden = false; document.body.classList.add('locked');
  document.getElementById('view').innerHTML = '';
  lock.querySelector('button').focus();
}
ACTS.unlock = () => location.reload();
P.startIdle = () => { ['pointerdown', 'keydown', 'scroll', 'mousemove'].forEach(ev => addEventListener(ev, () => { if (lock.hidden) P.resetIdle(); }, { passive: true })); P.resetIdle(); };
})();
