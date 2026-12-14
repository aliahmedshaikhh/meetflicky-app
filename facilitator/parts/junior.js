/* Phase 7: the junior helper's console. An approved teen (juniors.*) helps in a younger squad's session for which the
   lead facilitator invited them. They see the children by first name only (as any child in the room does), never flags or Flick's private
   calls; they can suggest a spotlight or a Character point, and the lead decides. No mute, no pause, no safety data.
   A junior signs in as a child (family code, in the kids' app) and opens this page; the facilitator app then runs in
   this mode instead of the facilitator console. */
(() => {
'use strict';
const F = window.Flicky;
(F.facParts = F.facParts || []).push(X => {
  const { L, esc, api, ic, flick, toast, fail, busy, tm, relDay, mmss, num } = X;
  const J = { session: null, list: null, room: null, st: null, unsub: [], removed: false };
  const view = document.getElementById('view');
  const kidName = p => F.mateName(p);

  /* J.seq: a newer join (or a leave) makes an older one stale; a stale join leaves its room at once (review C6). */
  const leave = () => { J.seq = (J.seq || 0) + 1; J.unsub.forEach(f => { try { f(); } catch (e) { /* gone */ } }); J.unsub = []; try { J.room?.leave(); } catch (e) { /* gone */ } J.room = null; J.st = null; };
  const route = () => { const [r, arg] = location.hash.slice(1).split('/'); return [r || 'junior', arg ? decodeURIComponent(arg) : '']; };

  const head = () => `<header class="jr-top"><img src="../assets/flick-icon.svg" alt=""><b>flicky</b><em>${esc(L('Junior helper'))}</em><span data-lang-slot></span><button type="button" class="btn btn-sm btn-ghost" data-act="jr-out">${ic('out', 'i s')}${esc(L('Sign out'))}</button></header>`;
  const home = () => {
    const list = J.list || [];
    return `${head()}<div class="jr-wrap"><header class="top"><div><h1>${esc(L('Your helper sessions'))}</h1><p>${esc(L('Thanks for helping a younger squad think well.'))}</p></div></header>
      <section class="card jr-rules"><div class="card-head"><h2>${esc(L('How helping works'))}</h2>${flick('idle', 'fl fl-sm')}</div><ul class="bul">
        <li>${esc(L('You see everyone by first name only. Never share anything about them, in the session or after.'))}</li>
        <li>${esc(L('Spot a great reason? Suggest a spotlight. Someone was honest, fair, humble or kind? Suggest a Character point. The facilitator decides.'))}</li>
        <li>${esc(L('If something worries you, tell the facilitator straight away.'))}</li></ul></section>
      <section class="card"><div class="card-head"><h2>${esc(L('Coming up'))}</h2></div>${list.map(s => `<div class="sess"><time>${esc(tm(s.start))}</time><span class="dot" style="--c:${esc(s.squad.colour)}"></span><div class="who"><b>${esc(s.squad.name)} <span class="muted">· ${esc(L('ages {band}', { band: s.squad.ageBand }))}</span></b><small>${esc(relDay(s.start))}${s.lead ? ' · ' + esc(L('with {name}', { name: s.lead.firstName })) : ''}</small></div><button type="button" class="btn btn-sm btn-y" data-act="jr-open" data-id="${esc(s.sessionId)}" ${s.status === 'open' ? '' : 'disabled'}>${esc(s.status === 'open' ? L('Open') : L('Opens {time}', { time: tm(s.opensAt) }))}</button></div>`).join('') || `<p class="muted">${esc(L('No helper sessions yet. A facilitator invites you for a session.'))}</p>`}</section></div>`;
  };
  const roomView = () => {
    const st = J.st;
    if (J.removed) return `${head()}<div class="jr-wrap"><div class="card empty">${flick('cheer', 'fl fl-md')}<div><h2>${esc(L('Your helper session has closed.'))}</h2><p class="muted">${esc(L('Thanks for helping!'))}</p><a class="btn" href="#junior">${esc(L('Back to your sessions'))}</a></div></div></div>`;
    if (!st) return `${head()}<div class="jr-wrap"><p class="muted" role="status">${esc(L('Connecting to the room…'))}</p></div>`;
    const ps = Object.values(st.players), mine = st.mine || [], left = st.left ?? 0;
    const sentFor = (kind, key) => mine.some(m => m.kind === kind && (kind === 'character' ? m.childId === key : m.feedId === key) && m.status !== 'declined');
    const reasons = st.feed.filter(f => f.kind === 'reason').slice(-20).reverse();
    const live = st.status === 'live', canSend = live && st.leadOnline && left > 0;
    const accepted = mine.filter(m => m.status === 'accepted').length;
    const endsAt = st.status === 'waiting' ? st.startsAt : st.roundEndsAt || (st.startedAt + st.minutes * 6e4);
    return `${head()}<div class="jr-wrap jr-room">
      <header class="top"><div><h1>${esc(st.squadName)}</h1><p dir="auto">${esc(st.question)}</p></div><div class="top-right"><span class="timer"><span data-count="${endsAt}">${mmss((endsAt - Date.now()) / 1000)}</span></span></div></header>
      ${st.leadOnline ? '' : `<p class="conn" role="status">${esc(L('Waiting for the facilitator to open the room.'))}</p>`}
      <p class="jr-stat" role="status">${esc(L('Suggestions left: {n}', { n: num(left) }))} · ${esc(accepted === 1 ? L('1 accepted') : L('{n} accepted', { n: num(accepted) }))}</p>
      <div class="grid2">
        <section class="card"><div class="card-head"><h2>${esc(L('Reasons'))}</h2><small class="muted">${esc(L('Suggest one for the spotlight'))}</small></div>
          ${reasons.length ? `<ol class="jr-feed">${reasons.map(f => { const p = st.players[f.childId], done = sentFor('spotlight', f.id); return `<li><span class="av av-sm" style="--c:${esc(p?.colour || '#ccc')}" aria-hidden="true"></span><div><b>${esc(kidName(p))}</b><p dir="auto">${esc(f.text)}</p></div><button type="button" class="btn btn-sm" data-act="jr-spot" data-id="${esc(f.id)}" aria-pressed="${done}" ${done || !canSend || f.spotlit ? 'disabled' : ''}>${ic('spot', 'i s')}${esc(f.spotlit ? L('In the spotlight') : done ? L('Suggested') : L('Suggest spotlight'))}</button></li>`; }).join('')}</ol>` : `<p class="muted sm">${esc(L('Reasons show here as the squad gives them.'))}</p>`}
        </section>
        <section class="card"><div class="card-head"><h2>${esc(L('The squad'))}</h2><small class="muted">${esc(L('Suggest a Character point for someone honest, fair, humble or kind'))}</small></div>
          <ul class="skids">${ps.map(p => { const done = sentFor('character', p.id); return `<li class="${p.online ? '' : 'away'}"><span class="av av-sm" style="--c:${esc(p.colour)}" aria-hidden="true"></span><b>${esc(kidName(p))}</b>${p.hand ? '<span aria-hidden="true">✋</span>' : ''}<button type="button" class="btn btn-sm" data-act="jr-char" data-id="${esc(p.id)}" aria-pressed="${done}" ${done || !canSend ? 'disabled' : ''}>${ic('star', 'i s')}${esc(done ? L('Suggested') : L('Suggest a Character point'))}</button></li>`; }).join('')}</ul>
        </section>
      </div>
      <p class="privacy">${ic('lock', 'i s')} ${esc(L('You see first names only. The facilitator decides on every suggestion.'))}</p>
      <a class="back" href="#junior">${X.icd('back', 'i s')}${esc(L('Leave the room'))}</a></div>`;
  };

  let q = false;
  const draw = (focus = false) => {
    if (q && !focus) return; q = true;
    requestAnimationFrame(() => {
      q = false;
      const [r] = route(), y = scrollY, a = document.activeElement, key = a?.dataset?.act && a.dataset.id ? `[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id)}"]` : '';
      view.innerHTML = r === 'helper' ? roomView() : home(); F.i18n.mount(view);
      document.title = L('{page} · Flicky', { page: L('Junior helper') });
      if (focus) { scrollTo(0, 0); const h = view.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
      else { scrollTo(0, y); if (key) view.querySelector(key)?.focus({ preventScroll: true }); }
    });
  };
  const show = async () => {
    const [r, id] = route();
    if (r === 'helper' && id) {
      if (J.room?.id === id) { draw(); return; }
      leave(); J.removed = false; draw(true);
      const my = J.seq;
      try {
        const room = await api().juniors.join(id);
        if (my !== J.seq || J.room || route()[1] !== id) { try { room.leave(); } catch (e) { /* gone */ } return; }
        J.room = room; J.st = room.state;
        J.unsub = [room.on('state', v => { J.st = v; draw(); }), room.on('event', ev => { if (ev.type === 'removed') { J.removed = true; leave(); draw(); } })];
      } catch (e) { if (my === J.seq) { if (e?.code === 'forbidden' && e.reason) toast(L('You can’t help in this session today. Thanks for being ready!')); else fail(e); location.hash = '#junior'; } }
      return;
    }
    leave();
    try { J.list = await api().juniors.sessions(); } catch (e) { J.list = []; fail(e); }
    draw(true);
  };

  X.junior = {
    /* the prototype's made-up approved junior */
    demoId: async () => { const db = F.mock?.db(); const c = db && Object.values(db.children).find(k => k.firstName === 'Jasper' && k.squadId === 'atlas'); if (!c) throw new F.ApiError('not_found'); return c.id; },
    start: async session => {
      J.session = session;
      document.body.classList.add('junior-mode'); document.body.classList.remove('signin-mode', 'live-mode');
      try { await api().juniors.sessions(); }
      catch (e) {
        view.innerHTML = `<div class="signin"><div class="si-card">${flick('idle', 'fl si-fl')}<h1>${esc(L('This page is for junior helpers'))}</h1><p class="muted">${esc(L('Ask your facilitator about becoming a junior helper.'))}</p><button type="button" class="btn btn-block" data-act="jr-out">${esc(L('Sign out'))}</button></div></div>`;
        document.body.classList.add('signin-mode'); return;
      }
      if (!/^#(junior|helper)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#junior');
      addEventListener('hashchange', show);
      await show();
    },
  };

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act^="jr-"]'); if (!b || b.disabled || !J.session) return;
    const a = b.dataset.act;
    if (a === 'jr-out') { leave(); try { await api().auth.signOut(); } catch (err) { /* signed out locally anyway */ } location.hash = '#signin'; location.reload(); return; }
    if (a === 'jr-open') { location.hash = `#helper/${encodeURIComponent(b.dataset.id)}`; return; }
    if ((a === 'jr-spot' || a === 'jr-char') && J.room) {
      busy(b);
      const kind = a === 'jr-spot' ? 'spotlight' : 'character', key = `jr_${kind}_${b.dataset.id}`;
      try { await J.room.send({ type: 'suggest', kind, ...(kind === 'spotlight' ? { feedId: b.dataset.id } : { childId: b.dataset.id }), key }); toast(L('Sent to the facilitator. They decide.')); }
      catch (err) { busy(b, false); fail(err); }
    }
  });
});
})();
