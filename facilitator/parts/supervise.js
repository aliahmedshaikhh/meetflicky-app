/* Phase 6: one facilitator supervises up to config.supervision.maxRooms Playground rooms at once.
   The list (facilitator.supervision) puts urgent flags first, then open challenges. "Watch" joins a room as its
   supervisor (live.join; role 'supervisor', with only the commands in config.supervision.can or the room's `can`):
   mark flags seen, pause a child, rule on a challenge, end the room. Rooms are left when you leave this screen. */
(() => {
'use strict';
const F = window.Flicky;
(F.facParts = F.facParts || []).push(X => {
  const { L, esc, api, S, ic, pill, top, toast, fail, busy, modal, mHead, closeModal, tm, relDay, mmss } = X;
  const SUP = S.sup = { rooms: {}, sel: null, timer: null, list: null, errors: {} };
  const P = ['urgent', 'high', 'medium', 'low'];
  const PRIO = () => ({ urgent: L('Urgent'), high: L('High'), medium: L('Medium'), low: L('Low') });
  const canDo = (st, cmd) => (Array.isArray(st?.can) ? st.can : SUP.list?.can || F.config.supervision?.can || []).includes(cmd);
  const onRoute = () => ['supervise'].includes(X.parse()[0]);

  /* ---------- rooms: join to watch, leave when the screen closes ---------- */
  const join = async id => {
    if (SUP.rooms[id]) return;
    SUP.rooms[id] = { room: null, st: null, unsub: [] }; delete SUP.errors[id];
    try {
      const room = await api().live.join(id);
      if (!onRoute() || !SUP.rooms[id]) { room.leave(); return; }
      const r = SUP.rooms[id]; r.room = room; r.st = room.state;
      r.unsub = [room.on('state', v => { r.st = v; redraw(); }), room.on('status', () => redraw()), room.on('event', ev => { if (ev.type === 'flag' && ev.priority === 'urgent') toast(L('Urgent flag in {squad}. Check it now.', { squad: r.st?.squadName || '' })); })];
    } catch (e) { delete SUP.rooms[id]; e.at = Date.now(); SUP.errors[id] = e; }
    redraw();
  };
  const leaveAll = () => {
    clearInterval(SUP.timer); SUP.timer = null;
    for (const r of Object.values(SUP.rooms)) { r.unsub.forEach(f => { try { f(); } catch (e) { /* gone */ } }); try { r.room?.leave(); } catch (e) { /* gone */ } }
    SUP.rooms = {}; SUP.sel = null; SUP.errors = {};
  };
  addEventListener('hashchange', () => { if (!onRoute()) leaveAll(); });
  let q = false;
  const redraw = () => { if (q || !onRoute()) return; q = true; requestAnimationFrame(() => { q = false; if (onRoute()) { const y = scrollY, a = document.activeElement, key = a?.dataset?.act && a.dataset.id ? `[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id)}"]` : ''; X.draw(false); scrollTo(0, y); if (key) document.querySelector(key)?.focus({ preventScroll: true }); } }); };
  /* A room that failed to open is tried again after a short wait (two poll intervals), not given up on (review C10). */
  const retryMs = () => 2 * Math.max(2, F.config.supervision?.pollSeconds || 5) * 1000;
  const canTry = id => { const e = SUP.errors[id]; return !e || Date.now() - (e.at || 0) >= retryMs(); };
  const poll = async () => { try { SUP.list = await api().facilitator.supervision(); for (const r of SUP.list.rooms) if (['live', 'waiting', 'notStarted'].includes(r.status) && canTry(r.sessionId)) join(r.sessionId); redraw(); } catch (e) { /* next time */ } };

  X.ROUTES.supervise = {
    title: () => L('Supervise Playground'),
    load: async () => {
      SUP.list = await api().facilitator.supervision();
      clearInterval(SUP.timer); SUP.timer = setInterval(poll, Math.max(2, F.config.supervision?.pollSeconds || 5) * 1000);
      setTimeout(() => SUP.list.rooms.filter(r => ['live', 'waiting', 'notStarted'].includes(r.status)).forEach(r => join(r.sessionId)), 0);
      return {};
    },
    view: () => {
      const sup = SUP.list || { rooms: [], squads: [], max: 4 };
      const live = id => SUP.rooms[id]?.st;
      const rooms = sup.rooms.map(r => { const st = live(r.sessionId); if (!st) return r; const flags = (st.flags || []).filter(f => f.status === 'open' && f.source !== 'facilitator'); return { ...r, status: st.status, round: st.round, roundEndsAt: st.roundEndsAt, online: X.kids(st).filter(k => k.online).length, flags: Object.fromEntries(P.map(p => [p, flags.filter(f => f.priority === p).length])), disputes: (st.disputes || []).filter(d => d.status === 'open').length }; });
      const order = r => [-(r.flags.urgent || 0), -(r.flags.high || 0), -r.disputes];
      rooms.sort((a, b) => { const x = order(a), y = order(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
      if (!SUP.sel || !rooms.some(r => r.sessionId === SUP.sel)) SUP.sel = rooms.find(r => live(r.sessionId))?.sessionId || null;
      const statusPill = r => r.status === 'live' ? pill(`<span class="live-dot"></span>${esc(L('Live · round {i}/{n}', { i: r.round + 1, n: X.ROUNDS().length }))}`, 'live') : r.status === 'waiting' ? pill(esc(L('Waiting room')), 'grey') : r.status === 'ended' ? pill(esc(L('Ended')), 'grey') : pill(esc(L('Starts {time}', { time: tm(r.start) })), 'grey');
      const card = r => {
        const urgent = r.flags.urgent || 0, other = (r.flags.high || 0) + (r.flags.medium || 0) + (r.flags.low || 0), err = SUP.errors[r.sessionId];
        return `<li class="sroom ${urgent ? 'is-urgent' : ''} ${SUP.sel === r.sessionId ? 'sel' : ''}"><div class="sr-h"><span class="dot" style="--c:${esc(r.squad.colour)}"></span><b>${esc(r.squad.name)}</b><small class="muted">${esc(r.demo ? L('demo session') : L('ages {band}', { band: r.squad.ageBand }))}</small>${statusPill(r)}</div>
          <p class="sr-n"><span>${esc(L('{n} of {total} here', { n: r.online, total: r.total }))}</span>${urgent ? `<span class="pill pill-red">${esc(urgent === 1 ? L('1 urgent flag') : L('{n} urgent flags', { n: urgent }))}</span>` : ''}${other ? `<span class="pill pill-y">${esc(other === 1 ? L('1 flag') : L('{n} flags', { n: other }))}</span>` : ''}${r.disputes ? `<span class="pill pill-blue">${esc(r.disputes === 1 ? L('1 challenge') : L('{n} challenges', { n: r.disputes }))}</span>` : ''}</p>
          ${err ? `<p class="sm warn" role="alert">${esc(L('Couldn’t open this room: {why}', { why: F.errorText(err) }))}</p>` : ''}
          <div class="sr-b">${live(r.sessionId) && r.status !== 'ended' ? `<button type="button" class="btn btn-sm ${SUP.sel === r.sessionId ? 'btn-ink' : ''}" data-act="sv-watch" data-id="${esc(r.sessionId)}" aria-pressed="${SUP.sel === r.sessionId}">${ic('eye', 'i s')}${esc(L('Watch'))}</button>` : ''}${r.summary ? `<a class="btn btn-sm" href="#summary/${esc(r.sessionId)}">${esc(L('Summary'))}</a>` : ''}</div></li>`;
      };
      const proto = F.mock ? `<div class="proto-bar"><span>${esc(L('Prototype:'))}</span><button type="button" data-act="sv-demo">${esc(L('Start demo Playground sessions now'))}</button></div>` : '';
      const empty = `<div class="card empty">${X.flick('idle', 'fl fl-md')}<div><h2>${esc(L('No Playground rooms are open right now.'))}</h2><ul class="bul sm">${sup.squads.map(t => `<li>${esc(t.next ? L('{squad}: next {when}', { squad: t.name, when: `${relDay(t.next)} ${tm(t.next)}` }) : t.name)}</li>`).join('')}</ul></div></div>`;
      return `${top(esc(L('Supervise Playground')), esc(L('Flick runs these rooms. You watch up to {n} at once: urgent flags first.', { n: sup.max })))}
        ${proto}
        ${rooms.length ? `<div class="sgrid"><ol class="slist" aria-label="${esc(L('Playground rooms'))}">${rooms.map(card).join('')}</ol>${detail(live(SUP.sel))}</div>` : empty}`;
    },
  };

  /* ---------- the room you are watching ---------- */
  const detail = st => {
    if (!st) return `<section class="card sdetail"><p class="muted">${esc(L('Pick a room to watch.'))}</p></section>`;
    const r = SUP.rooms[st.id], on = r?.room?.status === 'online' ? '' : 'disabled', name = id => st.players?.[id]?.firstName || '';
    const flags = (st.flags || []).filter(f => f.source !== 'facilitator' && f.status === 'open').sort((a, b) => P.indexOf(a.priority) - P.indexOf(b.priority) || b.at - a.at);
    const disputes = (st.disputes || []).filter(d => d.status === 'open');
    const endsAt = st.status === 'waiting' ? st.startsAt : (st.roundEndsAt || st.startedAt + st.minutes * 6e4);
    const lines = (st.feed || []).filter(f => f.kind === 'reason').slice(-8).reverse();
    return `<section class="card sdetail" aria-labelledby="sd-h"><div class="card-head"><div><h2 id="sd-h">${esc(st.squadName)}</h2><p class="muted sm" dir="auto">${esc(st.question)}</p></div>${st.status !== 'ended' ? `<span class="muted sm" data-count="${endsAt}">${mmss((endsAt - Date.now()) / 1000)}</span>` : ''}</div>
      ${flags.length ? `<div class="flags"><h3>${ic('shield', 'i s')} ${esc(L('Safety flags'))}</h3><ol>${flags.map(f => { const line = f.feedId ? st.feed.find(x => x.id === f.feedId) : null, quote = line ? (line.original || line.text) : f.excerpt || ''; return `<li class="flag p-${esc(f.priority)}"><div class="flag-h"><span class="pill ${f.priority === 'urgent' || f.priority === 'high' ? 'pill-red' : 'pill-y'}">${esc(PRIO()[f.priority] || f.priority)}</span><b>${esc(name(f.childId))}</b><small>${esc(f.source === 'child' ? L('tapped 🚩 Tell a grown-up') : L('Flick flagged a message'))} · ${esc(tm(f.at))}</small></div>${quote ? `<p class="flag-q" dir="auto">“${esc(quote)}”</p>` : ''}${f.priority === 'urgent' ? `<p class="flag-n">${esc(L('The safety team has been told. Pause the child if they need a break.'))}</p>` : ''}
        <div class="flag-b">${canDo(st, 'flagSeen') ? `<button type="button" class="btn btn-sm" data-act="sv-seen" data-id="${esc(f.id)}" ${on}>${esc(L('Seen'))}</button>` : ''}${f.childId && canDo(st, 'pause') ? `<button type="button" class="btn btn-sm" data-act="sv-pause" data-id="${esc(f.childId)}" ${on}>${esc(st.players[f.childId]?.paused ? L('Resume') : L('Pause'))}</button>` : ''}</div></li>`; }).join('')}</ol></div>` : ''}
      ${disputes.length ? `<div class="dsp"><h3>🤔 ${esc(L('Challenges to Flick’s call'))}</h3><ol>${disputes.map(d => { const f = st.feed.find(x => x.id === d.feedId); return `<li><div><p><b>${esc(name(d.childId))}</b></p><p class="fd-x" dir="auto">${esc(f?.text || '')}</p><p class="dsp-why" dir="auto"><small>${esc(L('Why they think Flick got it wrong:'))}</small> ${esc(d.text)}</p>${canDo(st, 'ruleDispute') ? `<div class="flag-b"><button type="button" class="btn btn-sm btn-y" data-act="sv-dsp" data-v="1" data-id="${esc(d.id)}" ${on}>${esc(L('They’re right'))}</button><button type="button" class="btn btn-sm" data-act="sv-dsp" data-v="0" data-id="${esc(d.id)}" ${on}>${esc(L('Keep Flick’s call'))}</button></div>` : `<p class="muted sm">${esc(L('Flick’s second review decides in a moment.'))}</p>`}</div></li>`; }).join('')}</ol></div>` : ''}
      <h3 class="sd-sub">${esc(L('Children'))}</h3><ul class="skids">${X.kids(st).map(k => `<li class="${k.online ? '' : 'away'}">${X.av(k, 'av-sm')}<b>${esc(k.firstName)}</b><small class="muted">${esc(k.paused ? L('Paused') : k.online ? L('Online') : L('Away'))}</small>${canDo(st, 'pause') && st.status === 'live' ? `<button type="button" class="btn btn-sm" data-act="sv-pause" data-id="${esc(k.id)}" aria-pressed="${!!k.paused}" ${on}>${esc(k.paused ? L('Resume') : L('Pause'))}</button>` : ''}</li>`).join('')}</ul>
      <h3 class="sd-sub">${esc(L('Latest reasons'))}</h3>${lines.length ? `<ol class="slines">${lines.map(f => `<li><b>${esc(name(f.childId))}</b> <span dir="auto">${esc(f.hidden ? L('(hidden by Flick)') : f.text)}</span></li>`).join('')}</ol>` : `<p class="muted sm">${esc(L('No reasons yet.'))}</p>`}
      ${canDo(st, 'end') && st.status !== 'ended' ? `<div class="m-foot left"><button type="button" class="btn btn-sm btn-ghost" data-act="sv-end" data-id="${esc(st.id)}" ${on}>${esc(L('End this room'))}</button></div>` : ''}</section>`;
  };

  const sendTo = async (cmd, ok) => { const r = SUP.rooms[SUP.sel]; if (!r?.room) return false; try { await r.room.send(cmd); if (ok) toast(ok); return true; } catch (e) { fail(e); return false; } };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act^="sv-"]'); if (!b || b.disabled) return;
    const a = b.dataset.act, id = b.dataset.id, st = SUP.rooms[SUP.sel]?.st;
    if (a === 'sv-watch') { SUP.sel = id; X.draw(false); document.querySelector('.sdetail h2')?.setAttribute('tabindex', '-1'); document.querySelector('.sdetail h2')?.focus(); return; }
    if (a === 'sv-demo') { try { for (const t of SUP.list?.squads || []) F.mock.demoSession(t.id, { inMinutes: 0, minutes: 10 }); toast(L('Demo Playground sessions are starting.')); X.render(); } catch (err) { fail(err); } return; }
    if (!st) return;
    busy(b);
    if (a === 'sv-seen') await sendTo({ type: 'flagSeen', flagId: id });
    if (a === 'sv-pause') { const k = st.players[id]; await sendTo({ type: 'pause', childId: id, on: !k?.paused }, !k?.paused ? L('{name} is paused. They can watch but can’t answer for now.', { name: k?.firstName || '' }) : L('{name} can answer again.', { name: k?.firstName || '' })); }
    if (a === 'sv-dsp') await sendTo({ type: 'ruleDispute', disputeId: id, uphold: b.dataset.v === '1' }, b.dataset.v === '1' ? L('They get the better call and earn a Fairness point.') : L('Flick’s call stands.'));
    if (a === 'sv-end') { busy(b, false); modal(`${mHead(esc(L('End this room?')), esc(L('Children see Flick say goodbye. Their summary is written straight away.')))}<div class="m-foot"><button class="btn" data-close>${esc(L('Keep going'))}</button><button class="btn btn-ink" data-act="sv-end-yes" autofocus>${esc(L('End room'))}</button></div>`); return; }
    if (a === 'sv-end-yes') { if (await sendTo({ type: 'end' }, L('Room ended.'))) closeModal(); }
    busy(b, false);
  });
});
})();
