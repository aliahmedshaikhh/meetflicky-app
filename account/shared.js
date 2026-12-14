/* Shared by the account, parent and onboarding apps (load after js/flicky/api.js, before the app's own script):
   - Flicky.acct.confirm(purpose): "confirm it's you". On a shared device the parent re-enters a code we email before
     billing, the family code, export, consent and deletion. Resolves true once confirmed (at once if this device
     confirmed in the last config.security.stepUpMinutes), false if the parent cancels.
   - Flicky.acct.guard(purpose, fn): confirm, then run fn; if the server still says 'reauth', confirm again and retry once.
     Throws an ApiError with code 'cancelled' when the parent cancels (apps show nothing for it).
   - Flicky.acct.billing(sum, opts): the one set of words for plan and trial states, so every app says the same thing.
   Every string goes through F.L; the dialog is a native <dialog> (holds focus, Esc closes) and gives focus back. */
(() => {
'use strict';
const F = window.Flicky, L = F.L, esc = F.esc;
const WHY = {
  billing: 'This device may be shared, so we check it’s you before any change to payments.',
  code: 'This device may be shared, so we check it’s you before showing or changing the family code.',
  export: 'This device may be shared, so we check it’s you before downloading your family’s data.',
  delete: 'This device may be shared, so we check it’s you before deleting anything.',
  consent: 'This device may be shared, so we check it’s you before you give or withdraw consent.',
  children: 'This device may be shared, so we check it’s you before adding a child.',
};
const css = `
.fx-confirm{border:2px solid var(--ink,#1d1a16);border-radius:20px;padding:22px;width:min(420px,calc(100vw - 32px));background:var(--card,#fff);color:var(--text,#1d1a16);box-shadow:0 8px 0 var(--ink,#1d1a16)}
.fx-confirm::backdrop{background:rgba(20,20,30,.5)}
.fx-confirm form{display:flex;flex-direction:column;gap:12px}
.fx-confirm h2{font-size:22px;margin:0}
.fx-confirm p{margin:0}
.fx-confirm input{font:inherit;font-size:24px;letter-spacing:.3em;text-align:center;padding:10px;border:2px solid var(--line,#d9d2bf);border-radius:12px;width:100%;min-height:48px}
.fx-confirm input[aria-invalid="true"]{border-color:var(--coral,#c8321f)}
.fx-err{color:var(--coral,#b3261e);font-weight:800;font-size:14px;min-height:1em}
.fx-row{display:flex;flex-wrap:wrap;gap:10px}.fx-row>.btn{flex:1 1 140px;min-height:44px}
.fx-confirm .link{align-self:flex-start;background:none;border:0;padding:10px 0;font-weight:800;text-decoration:underline;cursor:pointer;color:inherit;min-height:40px}
.fx-proto{font-size:13px;border:2px dashed var(--ink,#1d1a16);border-radius:10px;padding:6px 10px}`;
let styled = false;
const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
const cancelled = () => new F.ApiError('cancelled', 'Cancelled');

let open = null;
const confirm = async (purpose = 'billing', force = false) => {
  if (!force) { try { if ((await F.api.auth.stepUpStatus({ purpose })).ok) return true; } catch (e) { if (e.code !== 'unavailable') throw e; } }
  if (open) return open;
  style();
  const back = document.activeElement;
  open = new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'fx-confirm'; d.setAttribute('aria-labelledby', 'fx-title'); d.setAttribute('aria-describedby', 'fx-why');
    d.innerHTML = `<form method="dialog" novalidate>
      <h2 id="fx-title">${L('Confirm it’s you')}</h2>
      <p id="fx-why">${L(WHY[purpose] || WHY.billing)}</p>
      <p class="fx-sent" aria-live="polite">${L('Sending a code…')}</p>
      <label class="field">${L('6-digit code from the email')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" required></label>
      <p class="fx-err" role="alert"></p>
      <div class="fx-row"><button type="submit" class="btn btn-y">${L('Confirm')}</button><button type="button" class="btn" data-fx="cancel">${L('Not now')}</button></div>
      <button type="button" class="link" data-fx="resend">${L('Send a new code')}</button>
      <p class="fx-proto" hidden></p></form>`;
    document.body.appendChild(d);
    const $ = s => d.querySelector(s), input = $('input'), errEl = $('.fx-err');
    let done = false;
    const finish = ok => { if (done) return; done = true; if (d.open) d.close(); d.remove(); open = null; back?.focus?.(); resolve(ok); };
    const send = async () => {
      errEl.textContent = '';
      try {
        const r = await F.api.auth.sendCode({ purpose });
        $('.fx-sent').innerHTML = L('We sent a code to {email}. It works for {n} minutes.', { email: `<bdi dir="ltr">${esc(r.to)}</bdi>`, n: F.i18n.fmt.number(F.config?.security?.codeMinutes || 10) });
        if (F.mock && r.mockCode) { const p = $('.fx-proto'); p.hidden = false; p.innerHTML = L('Prototype: the emailed code is {code}', { code: `<b dir="ltr">${esc(r.mockCode)}</b>` }); }
      } catch (e) { $('.fx-sent').textContent = ''; errEl.textContent = e.code === 'locked' ? L('Too many wrong codes. Try again at {time}.', { time: F.i18n.fmt.time(e.until, { hour: 'numeric', minute: '2-digit' }) }) : F.errorText(e); }
    };
    d.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    d.addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (!b) return; if (b.dataset.fx === 'cancel') finish(false); else send(); });
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); input.removeAttribute('aria-invalid'); errEl.textContent = ''; });
    $('form').addEventListener('submit', async e => {
      e.preventDefault();
      if (input.value.length !== 6) { input.setAttribute('aria-invalid', 'true'); errEl.textContent = L('Type all 6 numbers.'); input.focus(); return; }
      const btn = $('[type=submit]'); btn.disabled = true;
      try { await F.api.auth.confirmCode(input.value); finish(true); }
      catch (err) {
        input.setAttribute('aria-invalid', 'true'); input.select();
        errEl.textContent = err.code === 'locked' ? L('Too many wrong codes. Try again at {time}.', { time: F.i18n.fmt.time(err.until, { hour: 'numeric', minute: '2-digit' }) })
          : err.reason === 'expired' ? L('That code has expired. Send a new one.') : err.triesLeft != null ? (err.triesLeft === 1 ? L('That code isn’t right. 1 try left.') : L('That code isn’t right. {n} tries left.', { n: err.triesLeft })) : F.errorText(err);
      } finally { btn.disabled = false; }
    });
    d.showModal(); input.focus();
    send();
  });
  return open;
};
const guard = async (purpose, fn) => {
  if (!await confirm(purpose)) throw cancelled();
  try { return await fn(); }
  catch (e) { if (e.code !== 'reauth') throw e; if (!await confirm(purpose, true)) throw cancelled(); return fn(); }
};

/* The words for each plan state. fd(ms) formats a date in the family's time zone; names is the children's names,
   already escaped. Returns { pill, line, title, note, tone } (title/note for a banner, or null when nothing to say). */
const billing = (b, { fd, names = '' } = {}) => {
  const o = { pill: '', line: '', title: null, note: null, tone: '' };
  if (b.deletion) return { pill: L('Deletion pending'), line: L('No payments until then'), title: L('Your account will be deleted on {date}', { date: fd(b.deletion.executeAt) }), note: L('No payments and no sessions until then. You can undo it before that date.'), tone: 'c' };
  switch (b.status) {
    /* trialEnds is null until the first live session is booked: the trial covers that session (config.trial.hoursAfterFirstSession). */
    case 'trial': return { pill: L('Free trial'), line: b.trialEnds ? L('Free until {date}', { date: fd(b.trialEnds) }) : L('Free until the day after your first session'), title: b.trialEnds ? L('Your free trial ends {date}', { date: fd(b.trialEnds) }) : L('Free until the day after your first session'), note: L('Nothing is charged and nothing renews by itself. To carry on, choose a plan before then.'), tone: 'y' };
    case 'ended': return { pill: b.endedFor ? L('Plan ended') : L('Trial ended'), line: L('Nothing to pay'),
      title: b.endedFor === 'unpaid' ? L('Your plan ended because the payment didn’t go through.') : b.endedFor === 'refund' ? L('Your plan ended when we refunded your payment.') : L('Your free trial has ended. Nothing was charged.'),
      note: b.keepUntil ? L('We keep {names}’s profile until {date}, in case you come back.', { names, date: fd(b.keepUntil) }) : null, tone: '' };
    case 'paused': return { pill: L('Paused'), line: L('No payments until {date}', { date: fd(b.pausedUntil) }), title: L('Paused until {date}', { date: fd(b.pausedUntil) }), note: L('No payments while paused, and places in the squad are kept. We’ll email you a week before it restarts.'), tone: 'b' };
    case 'cancelled': return { pill: L('Cancelled'), line: L('Last day {date}', { date: fd(b.accessUntil) }), title: L('Cancelled. Sessions continue until {date}.', { date: fd(b.accessUntil) }), note: L('No more payments. Reports and scores are kept until {date}.', { date: fd(b.keepUntil) }), tone: 'c' };
    case 'past_due': return { pill: L('Payment failed'), line: L('Payment failed'), title: L('Your last payment didn’t go through'),
      note: L('We’ll try again on {date}. Update your card to keep {names}’s places in the squad. If it still fails, the plan ends on {end}.', { date: fd(b.pastDue.nextTry), names, end: fd(b.pastDue.endsAt) }), tone: 'c' };
    case 'active': return { pill: L('Active'), line: b.nextPay ? L('Next payment {date}', { date: fd(b.nextPay) }) : '', title: null, note: null, tone: '' };
    default: return o;
  }
};

F.acct = { confirm, guard, billing };
})();
