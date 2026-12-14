/* Facilitator console, Phase 6 and 7: the new moments and formats, shown only when the room offers them.
   - Spot the fake (st.bonus has 'fake'): startFake / closeFake. Staff see the answer while it runs; children don't.
   - Steelman (st.bonus has 'steelman'): startSteelman / closeSteelman.
   - Fallacy cards: given by the room when a child catches Flick's mistake; shown in the feed.
   - Squad vs squad (st.teams): the score for each squad.
   - Formal debate (st.format 'debate'): the current turn, who has spoken, nextTurn.
   - Values packs (st.valuesPack): the pack's name; Character points are the same four in every pack (config.character).
   Every control checks the room's state first, so nothing shows in a room that doesn't offer it. */
(() => {
'use strict';
const F = window.Flicky;
(F.facParts = F.facParts || []).push(X => {
  const { L, esc, flick, off, mmss, kidOf, num, api, modal, mHead, closeModal, toast, busy } = X;
  const C = () => F.config;
  X.feedKinds = ['card', 'fakeReveal', 'steelman', 'turn', 'debateResult', 'teamResult'];
  const fallacy = id => (C().fallacies || []).find(f => f.id === id);
  const turnName = id => ({ opening: L('Opening'), rebuttal: L('Rebuttal'), closing: L('Closing') }[id] || id);
  const sideName = s => (X.SIDE[s] || (() => s))();
  const timerHtml = endsAt => `<span class="muted sm" data-count="${endsAt}">${mmss((endsAt - Date.now()) / 1000)}</span>`;
  const sugg = (em, txt, act, btn) => `<div class="fsug">${flick('think', 'fl fl-xs')}<div><small>${esc(L('Flick suggests'))}</small><p>${esc(txt)}</p><div class="fsug-b"><button type="button" class="btn btn-sm" data-act="${act}" ${off()}>${em} ${esc(btn)}</button></div></div></div>`;
  const busyRoom = st => !!(st.faceoff || st.catch?.open || st.fake?.open || st.steel?.open);

  /* the case card: values pack, squad vs squad, season finale */
  X.html.caseExtra = st => {
    const out = [];
    /* parents watching in watch-only mode (they can only leave) */
    if (st.watching > 0) out.push(`<span class="pill pill-grey">👀 ${esc(st.watching === 1 ? L('1 grown-up watching') : L('{n} grown-ups watching', { n: num(st.watching) }))}</span>`);
    const pack = C().valuesPacks?.[st.valuesPack];
    if (pack && st.valuesPack !== 'fairPlay') out.push(`<span class="pill pill-blue">${esc(pack.em || '')} ${esc(L('{pack} values pack', { pack: L(pack.name) }))}</span>`);
    if (st.kind === 'finale') out.push(`<span class="pill pill-y">🏆 ${esc(L('Season finale'))}</span>`);
    if (st.format === 'debate') out.push(`<span class="pill pill-blue">🎙️ ${esc(L('Formal debate'))}</span>`);
    if (Array.isArray(st.teams) && st.teams.length) out.push(`<p class="teams" aria-label="${esc(L('Squad vs squad score'))}">${st.teams.map(t => `<span style="--c:${esc(t.colour || '#7fb2ff')}"><i class="dot"></i><b>${esc(t.name)}</b> ${esc(num(t.score ?? 0))}</span>`).join('')}</p>`);
    return out.length ? `<div class="case-x">${out.join('')}</div>` : '';
  };

  /* the bonus moments and the debate turn */
  X.html.rounds = st => {
    if (st.status !== 'live') return '';
    const out = [];
    const sf = C().spotFake, k = st.fake;
    if (k?.open) {
      const n = Object.keys(k.answers || {}).length;
      out.push(`<section class="catchp" aria-labelledby="fake-h"><div class="faceoffp-h"><h3 id="fake-h">🕵️ ${esc(L('Spot the fake'))}</h3>${timerHtml(k.endsAt)}</div>
        ${k.image ? `<p class="fake-img" role="img" aria-label="${esc(L(k.image.alt || ''))}"><span aria-hidden="true">${esc(k.image.em || '')}</span> <small dir="auto">${esc(L(k.image.alt || ''))}</small></p>` : ''}
        <p class="fd-x" dir="auto">“${esc(L(k.textKey))}”</p><p class="sm"><b>${esc(L('The answer:'))}</b> ${esc(k.real ? L('Real') : L('Fake'))}. <span dir="auto">${esc(L(k.tellKey || ''))}</span></p>
        <p class="muted sm">${esc(n === 1 ? L('1 child has answered.') : L('{n} children have answered.', { n }))}</p><button type="button" class="btn btn-sm" data-act="rd-closeFake" ${off()}>${esc(L('Close and show the answer'))}</button></section>`);
    } else if (sf && Array.isArray(st.bonus) && st.bonus.includes('fake') && st.round === (sf.round ?? 0) && (st.fakes || 0) < (sf.perSession ?? 1) && !busyRoom(st) && st.plan === 'squadlive') {
      out.push(sugg('🕵️', L('Play Spot the fake: Flick shows a headline or a picture. Children say real or fake, and the clue. Everyone right gets +{n} ⚡ Sparks.', { n: sf.points ?? 2 }), 'rd-startFake', L('Start Spot the fake')));
    }
    const sm = C().steelman, s = st.steel;
    if (s?.open) {
      const here = X.kids(st).filter(p => p.online && !p.paused).length, done = Object.keys(s.done || s.sent || {}).length;
      out.push(`<section class="catchp" aria-labelledby="steel-h"><div class="faceoffp-h"><h3 id="steel-h">🛡️ ${esc(L('Steelman'))}</h3>${timerHtml(s.endsAt)}</div><p class="sm">${esc(L('Each child makes the best case for the side they don’t agree with.'))}</p>
        <p class="muted sm">${esc(L('{n} of {total} have made their case.', { n: done, total: here }))}</p><button type="button" class="btn btn-sm" data-act="rd-closeSteelman" ${off()}>${esc(L('Close Steelman'))}</button></section>`);
    } else if (sm && Array.isArray(st.bonus) && st.bonus.includes('steelman') && st.round === (sm.round ?? 3) && (st.steels || 0) < (sm.perSession ?? 1) && !busyRoom(st) && st.plan === 'squadlive') {
      out.push(sugg('🛡️', L('Play Steelman: each child makes the best case for the other side. A real reason earns Sparks and a Fairness point.'), 'rd-startSteelman', L('Start Steelman')));
    }
    const t = st.turn || st.debate?.turn;
    if (st.format === 'debate' && t) {
      const speakers = X.kids(st).filter(p => p.side === t.side && p.online && !p.paused), spoke = speakers.filter(p => t.spoke?.[p.id]).length;
      out.push(`<section class="catchp turnp" aria-labelledby="turn-h"><div class="faceoffp-h"><h3 id="turn-h">🎙️ ${esc(L('{turn}: {side}', { turn: turnName(t.id), side: sideName(t.side) }))}</h3>${timerHtml(t.endsAt)}</div>
        <p class="sm">${esc(L('Only the “{side}” side speaks now.', { side: sideName(t.side) }))}</p><p class="muted sm">${esc(L('{n} of {total} have spoken.', { n: spoke, total: speakers.length }))}</p>
        ${st.plan === 'squadlive' ? `<button type="button" class="btn btn-sm" data-act="rd-nextTurn" ${off()}>${esc(L('Next turn'))}</button>` : ''}</section>`);
    }
    return out.join('');
  };

  /* the session plan, before the room is created (live.plan / live.configure): bonus moments and the format */
  X.html.planBtn = n => (n && !n.demo && n.status !== 'open' && n.plan !== 'playground' ? `<button type="button" class="btn btn-sm btn-ghost-light" data-act="rd-plan" data-id="${esc(n.id)}">${esc(L('Session plan'))}</button>` : '');
  const BONUS = () => [['fake', '🕵️', L('Spot the fake')], ['steelman', '🛡️', L('Steelman')]];
  const planModal = async id => {
    const p = await api().live.plan(id);
    const draw = (cur, err = '') => modal(`${mHead(esc(L('Session plan')), esc(L('Choose the extra moments for this session. You can change this until the room opens.')))}
      <form class="plan" data-form="plan" data-id="${esc(id)}"><fieldset class="qz"><legend>${esc(L('Bonus moments'))}</legend>${BONUS().map(([k, em, n]) => `<label class="chk"><input type="checkbox" name="bonus" value="${k}" ${cur.bonus.includes(k) ? 'checked' : ''} ${cur.format === 'debate' ? 'disabled' : ''}><span>${em} ${esc(n)}</span></label>`).join('')}</fieldset>
      ${p.canDebate ? `<fieldset class="qz"><legend>${esc(L('Format'))}</legend><label class="chk"><input type="radio" name="format" value="rounds" ${cur.format !== 'debate' ? 'checked' : ''}><span>${esc(L('Four rounds'))}</span></label><label class="chk"><input type="radio" name="format" value="debate" ${cur.format === 'debate' ? 'checked' : ''}><span>🎙️ ${esc(L('Formal debate (no bonus moments)'))}</span></label></fieldset>` : ''}
      <p class="si-err" role="alert">${esc(err)}</p><div class="m-foot"><button type="button" class="btn" data-close>${esc(L('Cancel'))}</button><button class="btn btn-y" type="submit">${esc(L('Save plan'))}</button></div></form>`);
    draw({ bonus: p.bonus || [], format: p.format || 'rounds' });
  };
  document.addEventListener('change', e => {
    const f = e.target.form; if (f?.dataset.form !== 'plan' || e.target.name !== 'format') return;
    f.querySelectorAll('[name=bonus]').forEach(x => { x.disabled = e.target.value === 'debate'; });
  });
  document.addEventListener('submit', async e => {
    const f = e.target; if (f.dataset.form !== 'plan') return;
    e.preventDefault();
    const btn = f.querySelector('[type=submit]'); busy(btn);
    const format = f.querySelector('[name=format]:checked')?.value, bonus = format === 'debate' ? [] : [...f.querySelectorAll('[name=bonus]:checked')].map(x => x.value);
    try { await api().live.configure({ sessionId: f.dataset.id, bonus, ...(format ? { format } : {}) }); closeModal(); toast(L('Plan saved.')); }
    catch (err) { busy(btn, false); const a = f.querySelector('[role=alert]'); if (a) a.textContent = X.F.errorText(err); }
  });

  /* feed lines for the new moments */
  X.html.feedItem = (f, st) => {
    const name = id => kidOf(id)?.firstName || '';
    if (f.kind === 'card') { const c = fallacy(f.fallacy); return `<li class="fd-ev">🃏 ${esc(L('{name} earned the Fallacy card “{card}”.', { name: name(f.childId), card: c ? L(c.kidName) : f.fallacy }))}</li>`; }
    if (f.kind === 'fakeReveal') return `<li class="fd-ev">🕵️ ${esc(L('Spot the fake: it was {answer}. {n} got it right.', { answer: f.real ? L('real') : L('fake'), n: num(f.right || 0) }))}</li>`;
    if (f.kind === 'steelman') return `<li class="fd-ev">🛡️ ${esc(L('Steelman started.'))}</li>`;
    if (f.kind === 'turn') return `<li class="fd-round"><span>${esc(L('{turn}: {side}', { turn: turnName(f.turn), side: sideName(f.side) }))}</span></li>`;
    if (f.kind === 'debateResult') return `<li class="fd-ev">🎙️ ${esc(f.winner ? L('Debate result: “{side}” made the stronger case.', { side: sideName(f.winner) }) : L('Debate result: a tie.'))}</li>`;
    if (f.kind === 'teamResult') { const w = (st.teams || []).find(t => t.id === f.winner); return `<li class="fd-ev">🏆 ${esc(w ? L('{squad} wins the squad vs squad.', { squad: w.name }) : L('Squad vs squad: a draw.'))}</li>`; }
    return '';
  };

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act^="rd-"]'); if (!b || b.disabled) return;
    const type = b.dataset.act.slice(3);
    if (type === 'plan') { busy(b); try { await planModal(b.dataset.id); } catch (err) { X.fail(err); } busy(b, false); return; }
    X.busy(b);
    const ok = { startFake: L('Spot the fake is on.'), startSteelman: L('Steelman is on.') }[type];
    await X.send({ type }, ok);
    X.busy(b, false);
  });
});
})();
