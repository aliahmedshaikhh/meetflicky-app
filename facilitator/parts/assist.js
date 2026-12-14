/* Facilitator console, Phase 6 and 7: the assistant's suggestions and the junior helper.
   - The assistant (facilitator.assist, worked out on the server from the room) flags quiet children, children who may be
     upset, and moments worth a spotlight. The console shows one suggestion at a time, mixed with Flick's in-room tips
     (a ready Face-off, a Humility point for a changed mind, "ask why"). Nothing happens until the facilitator taps.
   - A junior helper (an approved teen) can be invited for the session; their suggestions arrive here for you to accept.
   Loaded before facilitator.js; it calls this with its helpers (X). */
(() => {
'use strict';
const F = window.Flicky;
(F.facParts = F.facParts || []).push(X => {
  const { L, esc, api, S, ic, flick, toast, fail, modal, closeModal, mHead, busy, kidOf, off } = X;
  const cfgA = () => F.config.assistant || {};
  let timer = null, roomId = null, last = '';

  /* ---------- polling the assistant while a room is open ---------- */
  const refresh = async () => {
    if (!S.room || S.room.id !== roomId) return;
    try {
      const a = await api().facilitator.assist(roomId);
      if (!S.room || S.room.id !== roomId) return;
      const k = JSON.stringify(a); if (k === last) return; last = k;
      S.assist = a; X.liveRedraw();
    } catch (e) { if (e?.code !== 'unavailable') console.info('[facilitator] assist', e?.code || e); }
  };
  X.hooks.onRoom.push(room => {
    clearInterval(timer); roomId = room.id; last = ''; S.assist = null; S.jr = null;
    if (cfgA().enabled === false) return;
    refresh(); timer = setInterval(refresh, Math.max(2, cfgA().pollSeconds || 5) * 1000);
    api().juniors.eligible(room.id).then(list => { if (S.room?.id === room.id) { S.jr = list; X.liveRedraw(); } }, () => { S.jr = []; });
  });
  X.hooks.onLeave.push(() => { clearInterval(timer); timer = null; roomId = null; S.assist = null; S.jr = null; });

  /* ---------- one suggestion at a time ---------- */
  /* Priority: a child who may be upset, a ready Face-off, the helper's ideas, a spotlight, Flick's tips, a quiet child. */
  const pick = (st, local) => {
    const A = S.assist || { suggestions: [], junior: [] }, ai = A.suggestions || [], out = [];
    const add = (src, x) => out.push({ ...x, src });
    ai.filter(x => x.type === 'upset').forEach(x => add('ai', x));
    local.filter(x => x.type === 'faceoff').forEach(x => add('local', x));
    (A.junior || []).forEach(x => add('junior', { ...x, id: `jr-${x.id}`, jid: x.id, type: x.kind }));
    ai.filter(x => x.type === 'spotlight').forEach(x => add('ai', x));
    local.filter(x => x.type !== 'faceoff').forEach(x => add('local', x));
    ai.filter(x => x.type === 'quiet').forEach(x => add('ai', x));
    /* Never the floor or a spotlight for a child with an open flag or a hidden line this session (review P10). */
    const floorOrSpot = x => ['spotlight', 'quiet', 'why'].includes(x.type);
    return out.filter(x => !S.skip.has(x.id) && kidOf(x.childId) && !(floorOrSpot(x) && X.heldBack(st, x.childId)) && (!x.feedId || st.feed.some(f => f.id === x.feedId && !f.hidden && st.spotlight !== f.id)));
  };
  const quote = (st, feedId) => { const f = st.feed.find(x => x.id === feedId); return f ? `<q class="fsug-q" dir="auto">${esc(f.text)}</q>` : ''; };
  const text = (sg, st) => {
    const name = esc(kidOf(sg.childId)?.firstName || ''), q = sg.feedId ? quote(st, sg.feedId) : '';
    if (sg.src === 'local') { const [t, b] = X.sugText(sg, st); return [t, b, L('Flick suggests')]; }
    if (sg.src === 'junior') {
      const by = esc(sg.by?.firstName || '');
      return sg.kind === 'spotlight' ? [L('Your helper {helper} suggests putting <b>{name}</b>’s reason in the spotlight.', { helper: by, name }) + q, L('Spotlight it'), L('Helper suggests')]
        : [L('Your helper {helper} suggests a Character point for <b>{name}</b>.', { helper: by, name }), L('Choose a point'), L('Helper suggests')];
    }
    if (sg.type === 'upset') {
      const t = { reported: L('<b>{name}</b> tapped 🚩 Tell a grown-up. They may be upset. Check in with them privately.', { name }),
        distress: L('Flick noticed <b>{name}</b> may be upset. Check in with them privately.', { name }),
        feelings: L('<b>{name}</b> has shared some strong feelings and may be finding this hard. Check in gently.', { name }),
        afterLoss: L('<b>{name}</b> has gone quiet since the Face-off. A kind word may help.', { name }) }[sg.why] || '';
      return [t, L('I’ll check in'), L('Only you see this')];
    }
    if (sg.type === 'spotlight') {
      const t = { changedMind: L('<b>{name}</b> changed their mind for a good reason. Spotlight it so everyone sees?', { name }),
        steelman: L('<b>{name}</b> made the best case for the other side. Spotlight it?', { name }),
        fairHearing: L('<b>{name}</b> gave the other side a fair hearing. Spotlight it?', { name }),
        rebuttal: L('<b>{name}</b> answered the other side’s reason well. Spotlight it?', { name }),
        closing: L('<b>{name}</b> summed up their side well. Spotlight it?', { name }),
        example: L('<b>{name}</b> backed a reason with a real example. Spotlight it?', { name }) }[sg.why] || L('Spotlight <b>{name}</b>’s reason?', { name });
      return [t + q, L('Spotlight it'), L('Flick suggests')];
    }
    if (sg.type === 'quiet') return [sg.minutes === 1 ? L('<b>{name}</b> hasn’t said anything for a minute. Invite them in?', { name }) : L('<b>{name}</b> hasn’t said anything for {n} minutes. Invite them in?', { name, n: X.num(sg.minutes) }), L('Give {name} the floor', { name }), L('Flick suggests')];
    return ['', '', ''];
  };
  X.hooks.sugCard = (st, local) => {
    const waiting = st.status === 'waiting', sg = st.status === 'live' ? pick(st, local)[0] : null;
    if (!sg) return `<div class="fsug calm">${flick('idle', 'fl fl-xs')}<div><small>${esc(L('Flick'))}</small><p>${esc(waiting ? L('Children see a waiting room. Start when you’re ready.') : L('All good. Nothing needs you right now.'))}</p></div></div>`;
    const [t, btn, head] = text(sg, st);
    return `<div class="fsug ${sg.type === 'upset' ? 'care' : ''} ${sg.src === 'junior' ? 'helper' : ''}">${flick(sg.type === 'upset' ? 'idle' : 'think', 'fl fl-xs')}<div><small>${sg.type === 'upset' ? ic('lock', 'i s') + ' ' : ''}${esc(head)}</small><p>${t}</p>
      <div class="fsug-b"><button type="button" class="btn btn-sm" data-act="as-go" data-id="${esc(sg.id)}" ${off()}>${esc(btn)}</button><button type="button" class="link sm" data-act="as-skip" data-id="${esc(sg.id)}">${esc(L('Not now'))}</button></div></div></div>`;
  };

  const act = async (id, go) => {
    const st = S.rs; if (!st) return;
    const sg = pick(st, X.liveSuggestions ? X.liveSuggestions(st) : []).find(x => x.id === id); if (!sg) return;
    S.skip.add(sg.id);
    if (sg.src === 'local') {
      if (!go) { X.draw(false); return; }
      S.sel = sg.childId || S.sel;
      if (sg.type === 'faceoff') { X.draw(false); X.openFaceoff(sg.childId, sg.against); return; }
      if (sg.type === 'character') { X.draw(false); X.openCharacter(sg.childId, sg.point); return; }
      await X.liveAct('floor', sg.childId); return;
    }
    if (sg.src === 'junior') {
      let ok = true;
      if (go && sg.kind === 'spotlight') ok = await X.liveAct('spotlight', sg.feedId) !== false;
      else if (go) X.openCharacter(sg.childId);   /* the lead picks which Character point */
      if (ok) api().juniors.resolve(S.room.id, sg.jid, !!go).then(refresh, fail);
      X.draw(false); return;
    }
    api().facilitator.assistDismiss(S.room.id, sg.id).then(refresh, () => {});
    if (!go) { X.draw(false); return; }
    if (sg.type === 'upset') { S.sel = sg.childId; X.draw(false); toast(L('Check in with {name} privately. Only you see this.', { name: kidOf(sg.childId)?.firstName || '' })); return; }
    if (sg.type === 'spotlight') { await X.liveAct('spotlight', sg.feedId); return; }
    if (sg.type === 'quiet') { S.sel = sg.childId; await X.liveAct('floor', sg.childId); }
  };

  /* ---------- the junior helper, in the control column ---------- */
  X.html.helpers = st => {
    if (st.plan !== 'squadlive' || st.status === 'ended') return '';
    const helpers = S.assist?.helpers || [], el = S.jr || [];
    if (!helpers.length && !el.length) return '';
    const h = helpers[0];
    return `<section class="helper" aria-labelledby="helper-h"><h3 id="helper-h">🤝 ${esc(L('Junior helper'))}</h3>${h
      ? `<div class="helper-r"><span class="av av-sm" style="--c:#7fb2ff">${X.initial(h.firstName)}</span><div><b>${esc(h.firstName)}</b><small>${esc(h.online ? L('Here') : L('Not here yet'))}</small></div><button type="button" class="btn btn-sm" data-act="jr-remove" data-id="${esc(h.childId)}">${esc(L('Remove'))}</button></div>`
      : `<p class="muted sm">${esc(L('An older Flicky member can help: they suggest spotlights and Character points, and you decide.'))}</p><button type="button" class="btn btn-sm" data-act="jr-pick" ${off()}>${esc(L('Invite a junior helper'))}</button>`}</section>`;
  };
  /* Why a teen can't be invited (all three are needed: their parent, our team, and every family in this squad). */
  const blockedWhy = j => j.blocked === 'opt_in' ? L('Not every family in this squad has said yes to junior helpers ({on} of {of} so far).', { on: F.i18n.fmt.number(j.optIn?.on ?? 0), of: F.i18n.fmt.number(j.optIn?.of ?? 0) })
    : j.blocked === 'parent' ? L('Waiting for their parent to approve.') : j.blocked === 'staff' ? L('Waiting for our team to approve.') : '';
  const pickHelper = () => {
    const list = (S.jr || []).filter(x => !x.invited), ok = list.filter(j => !j.blocked), held = list.filter(j => j.blocked);
    modal(`${mHead(esc(L('Invite a junior helper')), esc(L('For this session only. You can remove them at any time.')))}
      <ul class="bul sm"><li>${esc(L('They see the children by first name only, like any child in the room.'))}</li><li>${esc(L('They can suggest a spotlight or a Character point. You decide.'))}</li><li>${esc(L('They can’t mute or pause anyone, and never see safety flags.'))}</li></ul>
      ${ok.length ? `<div class="pick">${ok.map((j, i) => `<button type="button" class="pick-k" data-act="jr-invite" data-id="${esc(j.childId)}" ${i === 0 ? 'autofocus' : ''}><span class="av" style="--c:#7fb2ff">${X.initial(j.firstName)}</span><b>${esc(j.firstName)}</b><small class="muted">${esc(L('Ages {band}', { band: j.ageBand }))}</small></button>`).join('')}</div>` : ''}
      ${held.map(j => `<p class="sm jr-held" data-jr-held="${esc(j.childId)}"><b>${esc(j.firstName)}</b>: ${esc(blockedWhy(j))}</p>`).join('')}
      ${!list.length ? `<p class="muted">${esc(L('No approved junior helpers can help this squad.'))}</p>` : ''}
      <div class="m-foot"><button class="btn" data-close>${esc(L('Cancel'))}</button></div>`);
  };

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'as-go' || a === 'as-skip') { busy(b); await act(b.dataset.id, a === 'as-go'); busy(b, false); return; }
    if (a === 'jr-pick') { pickHelper(); return; }
    if (a === 'jr-invite') {
      busy(b);
      try { await api().juniors.invite(S.room.id, b.dataset.id); S.jr = await api().juniors.eligible(S.room.id); closeModal(); toast(L('Helper invited. They can join from their helper page.')); refresh(); last = ''; await refresh(); }
      catch (err) { busy(b, false); if (err?.code === 'forbidden' && err.reason) { try { S.jr = await api().juniors.eligible(S.room.id); } catch (e2) { /* keep the old list */ } const j = (S.jr || []).find(x => x.childId === b.dataset.id); toast(blockedWhy(j || { blocked: err.reason }) || F.errorText(err)); if (j) pickHelper(); } else fail(err); }
      return;
    }
    if (a === 'jr-remove') {
      busy(b);
      try { await api().juniors.remove(S.room.id, b.dataset.id); S.jr = await api().juniors.eligible(S.room.id); toast(L('Helper removed. Their console has closed.')); last = ''; await refresh(); X.liveRedraw(); }
      catch (err) { busy(b, false); fail(err); }
    }
  });
});
})();
