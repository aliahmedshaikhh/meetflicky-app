/* Phase 7: training and certification inside the app, and the facilitator's quality scores.
   Modules and quizzes are content (facilitator.training / trainingModule); the server marks each quiz (submitQuiz) and
   issues the certificate once every module is done. Quality scores (facilitator.quality) use the definitions in
   config.quality, so the facilitator sees exactly what staff see. */
(() => {
'use strict';
const F = window.Flicky;
(F.facParts = F.facParts || []).push(X => {
  const { L, esc, api, S, ic, pill, top, toast, fail, busy, modal, mHead, dateShort, relDay, tm, num, bdi } = X;
  const qdef = id => (F.config.quality?.metrics || []).find(m => m.id === id) || {};
  const QL = { participation: () => L('Everyone gets a say'), flagsInTime: () => L('Safety flags seen in time'), disputesRuled: () => L('Challenges answered'), recapOnTime: () => L('Recaps on time'), rating: () => L('Parent rating') };
  const qLabel = m => (QL[m.id] ? QL[m.id]() : L(qdef(m.id).label || m.id));
  const qMeans = m => { const d = qdef(m.id); return d.means ? L(d.means, { n: d.minutes ?? d.hours ?? '' }) : ''; };
  const qValue = (m, v) => v == null ? '–' : qdef(m.id).format === 'stars' ? L('{n} / 5', { n: num(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : num(v, { style: 'percent' });
  const QS = { good: ['green', () => L('On track')], watch: ['y', () => L('Keep an eye on it')], none: ['grey', () => L('Not enough sessions yet')] };

  const certHtml = c => `<div class="certpaper" role="document" aria-label="${esc(L('Certificate'))}"><img src="../assets/flick-icon.svg" alt=""><p class="kicker">${esc(L('Flicky certificate'))}</p><h2>${esc(c.name)}</h2>
    <p>${esc(L('is a certified Flicky facilitator, level {n}.', { n: c.level }))}</p><p class="muted sm">${esc(L('{n} modules and a live practice assessment, completed {date}.', { n: c.modules, date: dateShort(c.issuedAt) }))}</p><p class="sm"><b dir="ltr">${esc(c.ref)}</b></p></div>`;

  X.ROUTES.training = {
    title: () => L('Training'),
    load: async () => { const [tr, q] = await Promise.all([api().facilitator.training(), api().facilitator.quality().catch(() => null)]); return { tr, q }; },
    view: ({ tr, q }) => {
      const mods = tr.modules, done = mods.filter(m => m.status === 'done').length, pct = Math.round(done / (mods.length || 1) * 100), p = tr.practice;
      const meta = m => [m.renewYearly ? L('{n} min · renew yearly', { n: m.minutes }) : m.withCoach ? L('{n} min, with a coach', { n: m.minutes }) : L('{n} min', { n: m.minutes }), ...(m.quiz && m.best != null ? [L('best quiz score {n}', { n: num(m.best, { style: 'percent' }) })] : [])].join(' · ');
      const coachLeft = mods.find(m => m.withCoach && m.status !== 'done');
      const cert = tr.certificate
        ? `<section class="card cert"><div class="ring" style="--p:100"><b>✓</b></div><div><span class="kicker">${esc(L('Certified'))}</span><h2>${esc(L('Certified facilitator, level {n}', { n: tr.certificate.level }))}</h2><p class="muted">${esc(L('Since {date} · {ref}', { date: dateShort(tr.certificate.issuedAt), ref: tr.certificate.ref }))}</p><button class="btn btn-sm" data-act="tr-cert">${esc(L('View certificate'))}</button></div></section>`
        : `<section class="card cert"><div class="ring" style="--p:${pct}"><b>${esc(num(pct / 100, { style: 'percent' }))}</b></div><div><span class="kicker">${esc(L('Working towards'))}</span><h2>${esc(L('Certified facilitator, level {n}', { n: tr.target }))}</h2><p class="muted">${esc(L('{done} of {total} steps done. Level {level} since {date}.', { done, total: mods.length, level: tr.level, date: tr.since ? dateShort(tr.since) : '—' }))}</p>${tr.safetyRenews ? `<p class="sm">${L('Safety training renews on <b>{date}</b>.', { date: esc(dateShort(tr.safetyRenews)) })}</p>` : ''}${tr.allDone ? `<button class="btn btn-sm btn-y" data-act="tr-cert">${esc(L('Get my certificate'))}</button>` : ''}</div></section>`;
      const quality = q ? `<section class="card qual" aria-labelledby="q-h"><div class="card-head"><div><h2 id="q-h">${esc(L('Your quality scores'))}</h2><p class="muted sm">${esc(q.sessions === 1 ? L('From your last session.') : L('From your last {n} sessions.', { n: q.sessions }))} ${esc(L('Staff see the same scores.'))}</p></div></div>
        <ul class="qgrid">${q.metrics.map(m => { const [k, t] = QS[m.status] || QS.none; return `<li><div class="q-h"><b>${esc(qLabel(m))}</b>${pill(esc(t()), k)}</div><p class="q-v"><span dir="ltr">${esc(qValue(m, m.value))}</span><small>${esc(L('target {t}', { t: '\u2066' + qValue(m, m.target) + '\u2069' }))}</small></p><p class="muted sm">${esc(qMeans(m))}</p></li>`; }).join('')}</ul></section>` : '';
      return `${top(esc(L('Training & certification')), esc(L('Keep learning between sessions. Short modules, one live practice.')))}
      <div class="grid2">${cert}
        <section class="card-ink practice"><span class="kicker">${esc(L('Next live practice'))}</span><h2>${esc(L('{day} · {time}', { day: relDay(p.at), time: tm(p.at) }))}</h2><p>${esc(L('{minutes} min with Coach {coach} and {n} other facilitators. You run one round; they play the children.', { minutes: p.minutes, coach: p.coach, n: p.others }))}</p><div class="row-b"><button class="btn btn-y" data-act="cal">${esc(L('Add to calendar'))}</button><button class="btn btn-ghost-light" disabled>${esc(L('Join opens {n} min before', { n: p.joinOpensMinutes }))}</button></div></section>
      </div>
      <section class="card"><div class="card-head"><h2>${esc(L('Modules'))}</h2></div>
        <ol class="mods">${mods.map((m, i) => `<li class="mod ${m.status}"><i>${m.status === 'done' ? ic('check', 'i s') : num(i + 1)}</i><div><b>${bdi(m.title)}</b><small>${esc(meta(m))}</small>${m.status === 'now' && m.progress ? `<span class="bar"><u style="width:${m.progress}%"></u></span>` : ''}</div>${m.status === 'done' ? `<a class="btn btn-sm" href="#module/${esc(m.id)}">${esc(L('Review'))}</a>` : m.status === 'now' ? `<a class="btn btn-sm btn-y" href="#module/${esc(m.id)}">${esc(m.progress ? L('Continue') : L('Start'))}</a>` : pill(esc(L('Next up')), 'grey')}</li>`).join('')}</ol>
        ${F.mock && coachLeft ? `<div class="proto-bar"><span>${esc(L('Prototype:'))}</span><button type="button" data-act="tr-coach" data-id="${esc(coachLeft.id)}">${esc(L('Coach marks the live practice done'))}</button></div>` : ''}
      </section>
      ${quality}`;
    },
  };

  /* #module/<id>: read, then take the short quiz */
  X.ROUTES.module = {
    title: () => L('Training'), nav: 'training',
    load: async id => { const m = await api().facilitator.trainingModule(id); if (S.quiz?.moduleId !== id) S.quiz = { moduleId: id, answers: {}, result: null, key: null }; return { m }; },
    view: ({ m }) => {
      const qz = S.quiz, r = qz.result;
      const quiz = m.quiz.length ? `<form class="card quiz" data-form="quiz" aria-labelledby="quiz-h"><h2 id="quiz-h">${esc(L('Quick check'))}</h2><p class="muted sm">${esc(L('Pass mark {n}. You can try again as often as you like.', { n: num(m.passMark, { style: 'percent' }) }))}</p>
        ${m.quiz.map((q, i) => { const ok = r ? r.right.includes(q.id) : null; return `<fieldset class="qz ${ok === true ? 'ok' : ok === false ? 'no' : ''}"><legend><span>${num(i + 1)}.</span> ${bdi(q.q)}${ok == null ? '' : ` <em>${esc(ok ? L('Right') : L('Not quite'))}</em>`}</legend>${q.options.map((o, j) => `<label class="chk"><input type="radio" name="${esc(q.id)}" value="${j}" ${qz.answers[q.id] === j ? 'checked' : ''} required><span dir="auto">${esc(o)}</span></label>`).join('')}</fieldset>`; }).join('')}
        <div role="status" class="quiz-r">${r ? (r.passed ? `<p class="ok">${ic('check', 'i s')} ${esc(L('Passed: {n} of {total} right. Module done.', { n: r.right.length, total: r.total }))}</p>` : `<p class="no">${esc(L('{n} of {total} right. Read it again and have another go.', { n: r.right.length, total: r.total }))}</p>`) : ''}</div>
        <div class="m-foot left">${r?.passed ? `<a class="btn btn-y" href="#training">${esc(L('Back to training'))}</a>` : `<button class="btn btn-y" type="submit">${esc(L('Check my answers'))}</button>`}</div></form>`
        : `<section class="card"><p>${esc(L('Your coach marks this step done after the live practice.'))}</p></section>`;
      return `<a class="back" href="#training">${X.icd('back', 'i s')}${esc(L('Training'))}</a>
        ${top(bdi(m.title), esc([L('{n} min', { n: m.minutes }), ...(m.done ? [L('Done')] : [])].join(' · ')))}
        <article class="card lesson">${m.sections.map(sec => `<h2 dir="auto">${esc(sec.h)}</h2><p dir="auto">${esc(sec.p)}</p>`).join('')}</article>
        ${quiz}`;
    },
  };

  document.addEventListener('change', e => { const el = e.target; if (el.form?.dataset.form === 'quiz' && S.quiz) { S.quiz.answers[el.name] = +el.value; S.quiz.result = null; } });
  document.addEventListener('submit', async e => {
    const f = e.target; if (f.dataset.form !== 'quiz' || !S.quiz) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const btn = f.querySelector('[type=submit]'); busy(btn);
    S.quiz.key = S.quiz.key || `qz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      S.quiz.result = await api().facilitator.submitQuiz(S.quiz.moduleId, S.quiz.answers, S.quiz.key); S.quiz.key = null;
      if (S.quiz.result.passed) toast(L('Module finished. One step closer.'));
      X.draw(false); document.querySelector('.quiz-r')?.scrollIntoView({ block: 'center' });
      const focusTo = document.querySelector('.quiz .m-foot .btn'); if (focusTo) focusTo.focus({ preventScroll: true });
    } catch (err) { busy(btn, false); fail(err); }
  }, true);
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act^="tr-"]'); if (!b || b.disabled) return;
    if (b.dataset.act === 'tr-coach') { busy(b); try { await api().facilitator.completeModule(b.dataset.id); toast(L('Live practice marked done.')); X.render(); } catch (err) { busy(b, false); fail(err); } return; }
    if (b.dataset.act === 'tr-cert') {
      busy(b);
      try { const c = await api().facilitator.certificate(); busy(b, false); modal(`${mHead(esc(L('Your certificate')), '')}${certHtml(c)}<div class="m-foot"><button class="btn" data-close>${esc(L('Close'))}</button><button class="btn btn-y" data-act="tr-print">${esc(L('Print'))}</button></div>`); if (!S.data?.tr?.certificate) X.render(); }
      catch (err) { busy(b, false); fail(err); }
      return;
    }
    if (b.dataset.act === 'tr-print') window.print();
  });
});
})();
