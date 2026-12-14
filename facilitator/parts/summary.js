/* Phase 6: the automatic session summary (summaries.*). When a session ends the server writes one: for each child, up to
   two strengths and one thing to try, in parent-friendly words from config.summaries; and a short squad summary.
   The Saturday parent report reads it (each family sees only their own child). The facilitator can change it before it
   goes out: on the recap screen (facilitated squads) or at #summary/<sessionId> (Playground rooms they supervise). */
(() => {
'use strict';
const F = window.Flicky;
(F.facParts = F.facParts || []).push(X => {
  const { L, esc, api, S, ic, pill, av, toast, fail, busy, top, dateShort, tm, relDay, num } = X;
  const C = () => F.config.summaries || { strengths: [], tryNext: [], strengthsMax: 2, noteMax: 400 };
  const label = (list, id) => { const x = (C()[list] || []).find(z => z.id === id); return x ? L(x.label) : id; };
  const STATUS = { draft: () => L('Draft'), approved: () => L('Ready for Saturday'), sent: () => L('Sent to parents') };
  let saveT = null, err = null;

  const load = async sessionId => { try { S.summary = await api().summaries.get(sessionId); } catch (e) { S.summary = null; if (e?.code !== 'not_found') fail(e); } err = null; };
  X.hooks.recapLoad.push(r => (r ? load(r.sessionId) : (S.summary = null)));

  const kidOfSum = id => S.summary?.kids.find(k => k.childId === id);
  const chips = (sel, who, dis) => { const max = C().strengthsMax ?? 2; return `<div class="tags">${C().strengths.map(s => { const on = sel.includes(s.id); return `<button type="button" class="tagb" data-act="sm-str" data-who="${esc(who)}" data-v="${esc(s.id)}" aria-pressed="${on}" ${dis || (!on && sel.length >= max) ? 'disabled' : ''}>${esc(L(s.label))}</button>`; }).join('')}</div>`; };
  const tries = (cur, who, dis) => `<div class="seg seg-wrap" role="group" aria-label="${esc(L('One thing to try'))}">${C().tryNext.map(t => `<button type="button" data-act="sm-try" data-who="${esc(who)}" data-v="${esc(t.id)}" aria-pressed="${cur === t.id}" ${dis}>${esc(L(t.label))}</button>`).join('')}</div>`;
  const errHtml = () => `<p class="si-err" role="alert">${err ? esc(err) : ''}</p>`;
  const when = sm => L('Goes out with the Saturday report: {date} at {time}.', { date: dateShort(sm.sendAt), time: tm(sm.sendAt) });

  /* the squad part, at the top of the recap */
  const squadCard = (sm, extra = '') => {
    const t = sm.squad, dis = sm.editable ? '' : 'disabled';
    const facts = [L('{n} of {total} came', { n: num(t.attended), total: num(t.total) }), t.reasons === 1 ? L('1 reason') : L('{n} reasons', { n: num(t.reasons) }), L('{n} with an example', { n: num(t.examples) }), L('{n} changed their mind', { n: num(t.changedMinds) })];
    return `<section class="card sumcard" aria-labelledby="sum-h"><div class="card-head"><div><h2 id="sum-h">${esc(L('For the Saturday report'))}</h2><p class="muted sm">${esc(when(sm))}</p></div>${pill(esc(STATUS[sm.status]?.() || sm.status), sm.status === 'draft' ? 'y' : 'green')}</div>
      <p class="sm">${esc(L('Flick wrote this from the session. Each family sees their own child’s part and this squad part. Change anything.'))}</p>
      <p class="sum-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</p>
      <div class="rc-f"><span class="lbl">${esc(L('What the squad did well'))}</span>${chips(t.strengths || [], 'squad', dis)}</div>
      <label class="field"><span>${esc(L('A line for every family'))} <small>${esc(L('Don’t name children here: every family in the squad reads it.'))}</small></span><textarea rows="2" maxlength="${C().noteMax}" data-sm-note="squad" ${dis}>${esc(t.note || '')}</textarea></label>
      ${errHtml()}${extra}</section>`;
  };
  const kidPart = (k, dis) => !k ? '' : k.attended === false ? `<p class="muted sm">${esc(L('Missed this session: the report says so, kindly.'))}</p>`
    : `<div class="sum-kid"><div class="rc-f"><span class="lbl">${esc(L('Strengths for the report (up to {n})', { n: C().strengthsMax ?? 2 }))}</span>${chips(k.strengths || [], k.childId, dis)}</div>
      <div class="rc-f"><span class="lbl">${esc(L('One thing to try'))}</span>${tries(k.tryNext, k.childId, dis)}</div></div>`;

  X.html.recapTop = () => (S.summary ? squadCard(S.summary) : '');
  X.html.rcExtra = x => { const sm = S.summary; if (!sm) return ''; return kidPart(kidOfSum(x.childId), sm.editable && !S.recap?.sent ? '' : 'disabled'); };

  /* #summary/<sessionId>: Playground rooms (no recap there) */
  X.ROUTES.summary = {
    title: () => L('Session summary'), nav: 'supervise',
    load: async id => { await load(id); if (!S.summary) throw new F.ApiError('not_found'); return {}; },
    view: () => {
      const sm = S.summary, dis = sm.editable ? '' : 'disabled';
      const approve = sm.status === 'draft' ? `<div class="rc-foot"><button class="btn btn-y" data-act="sm-approve">${ic('check')}${esc(L('Looks good: send it on Saturday'))}</button></div>` : '';
      return `<a class="back" href="#supervise">${X.icd('back', 'i s')}${esc(L('Supervise Playground'))}</a>
        ${top(esc(L('{squad} · {date}', { squad: sm.squadName, date: relDay(sm.date) })), `“${X.bdi(sm.question)}”`)}
        ${squadCard(sm)}
        <div class="rc-list">${sm.kids.map(k => `<details class="rc" data-sm-kid="${esc(k.childId)}"><summary>${av(k)}<b>${esc(k.firstName)}</b><span class="rc-sum">${esc(k.attended === false ? L('Missed this session') : (k.strengths || []).map(s => label('strengths', s)).join(' · ') || L('No strengths picked yet'))}</span></summary><div class="rc-body">${kidPart(k, dis)}</div></details>`).join('')}</div>
        ${approve}`;
    },
  };

  /* saving: edits wait 600 ms and go together; the server checks every id and every note */
  let pending = { squad: null, kids: {} };
  const save = (patch, now = false) => {
    if (patch.squad) pending.squad = { ...(pending.squad || {}), ...patch.squad };
    for (const k of patch.kids || []) pending.kids[k.childId] = { ...(pending.kids[k.childId] || {}), ...k };
    clearTimeout(saveT);
    const sm = S.summary; if (!sm) return Promise.resolve();
    const run = async () => {
      const p = { ...(pending.squad ? { squad: pending.squad } : {}), kids: Object.values(pending.kids) }; pending = { squad: null, kids: {} };
      if (!p.squad && !p.kids.length) return;
      try { await api().summaries.save(sm.sessionId, p); err = null; }
      catch (e) { err = e?.extra?.reason === 'names' ? L('Please don’t name children in this note: every family in the squad reads it.') : X.F.errorText(e); }
      const a = document.querySelector('.sumcard [role="alert"]'); if (a) a.textContent = err || '';
    };
    if (now) return run();
    saveT = setTimeout(run, 600); return Promise.resolve();
  };
  X.hooks.beforeSend = () => save({}, true);
  const keepOpen = id => { const k = S.recap?.kids?.find(y => y.childId === id); if (k) k.open = true; };

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act^="sm-"]'); if (!b || b.disabled || !S.summary) return;
    const a = b.dataset.act, who = b.dataset.who, v = b.dataset.v, sm = S.summary;
    if (a === 'sm-str') {
      const cur = who === 'squad' ? sm.squad : kidOfSum(who); if (!cur) return;
      cur.strengths = cur.strengths.includes(v) ? cur.strengths.filter(x => x !== v) : [...cur.strengths, v].slice(0, C().strengthsMax ?? 2);
      save(who === 'squad' ? { squad: { strengths: cur.strengths } } : { kids: [{ childId: who, strengths: cur.strengths }] }, true);
      keepOpen(who); X.draw(false); return;
    }
    if (a === 'sm-try') { const k = kidOfSum(who); if (!k) return; k.tryNext = v; save({ kids: [{ childId: who, tryNext: v }] }, true); keepOpen(who); X.draw(false); return; }
    if (a === 'sm-approve') { busy(b); try { await save({}, true); await api().summaries.approve(sm.sessionId); toast(L('Summary approved. Parents get it with the Saturday report.')); X.render(); } catch (err2) { busy(b, false); fail(err2); } }
  });
  document.addEventListener('input', e => {
    const w = e.target.dataset?.smNote; if (!w || !S.summary) return;
    S.summary.squad.note = e.target.value; save({ squad: { note: e.target.value } });
  });
});
})();
