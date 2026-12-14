/* Phase B4: payments through Stripe. The billing rules (plans, credits, renewals, retries, refunds, gifts, the consent
   card check) stay in the rules engine (mock/account.js, mock/onboarding.js); this file only talks to Stripe:
   - Checkout Sessions on Stripe's own page for a first payment, a saved card, a gift and the consent card check
     (Flicky never sees card numbers);
   - the webhook (POST /payments/webhook), checked with Stripe's signature, each event handled once;
   - renewals, retries and refunds the engine asks for (M.payments.work), charged to the saved card off-session.
   Without STRIPE_SECRET_KEY nothing here runs: the prototype's own made-up provider page is used (dev only).
   Every Stripe call that moves money carries an idempotency key, so a retry never charges twice. */
import Stripe from 'stripe';

const ZERO_DECIMAL = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
const THREE_DECIMAL = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);
/* An amount in the currency's smallest unit (Stripe's three-decimal currencies must end in 0). */
export const minor = (amount, currency) => {
  const c = String(currency).toLowerCase();
  if (ZERO_DECIMAL.has(c)) return Math.round(amount);
  if (THREE_DECIMAL.has(c)) return Math.round(amount * 100) * 10;
  return Math.round(amount * 100);
};
const STRIPE_MIN_MINUTES = 31;   // Stripe needs a Checkout Session to stay open at least 30 minutes

export function makePayments({ env, engine, db, log = console, client = null }) {
  const S = env.stripe || {};
  const on = !!(client || S.secret);
  const stripe = client || (S.secret ? new Stripe(S.secret, { maxNetworkRetries: 2, timeout: 20000 }) : null);
  const app = env.appUrl.replace(/\/+$/, '');
  if (engine && on) engine.setPaymentsDeferred?.(true);

  const run = fn => engine.exec(fn);           // as the server (no session)
  const expiresAt = min => Math.floor(Date.now() / 1000) + Math.max(STRIPE_MIN_MINUTES, min) * 60;
  /* A session still open is reused, so pressing "Pay" twice opens the same page. */
  const reuse = async id => {
    if (!id) return null;
    try { const s = await stripe.checkout.sessions.retrieve(id); return s.status === 'open' && s.url ? s : null; } catch (e) { return null; }
  };
  const line = (name, amount, currency) => ({ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: minor(amount, currency), product_data: { name } } });

  /* billing.checkout: a first payment (or a saved card for a family living on a gift). */
  async function checkout(csId) {
    const info = await run(M => M.payments.checkoutInfo(csId));
    if (!info || info.status !== 'open') return null;
    const old = await reuse(info.providerSession); if (old) return old.url;
    let customer = info.customer;
    if (!customer) {
      const c = await stripe.customers.create({ email: info.email || undefined, metadata: { familyId: info.familyId } }, { idempotencyKey: `cust-${info.familyId}` });
      customer = c.id; await run(M => M.payments.setCustomer(info.familyId, customer));
    }
    const base = {
      customer, client_reference_id: info.id, metadata: { kind: 'checkout', csId: info.id, familyId: info.familyId },
      success_url: `${app}/account/?paid=1#billing`, cancel_url: `${app}/account/#billing`,
      expires_at: expiresAt((info.expiresAt - Date.now()) / 6e4),
    };
    /* Credits can cover the whole first month: then only the card is saved. */
    const s = info.mode === 'setup' || info.amount <= 0
      ? await stripe.checkout.sessions.create({ ...base, mode: 'setup', currency: info.currency.toLowerCase(), setup_intent_data: { metadata: base.metadata } }, { idempotencyKey: `cs-${info.id}` })
      : await stripe.checkout.sessions.create({
        ...base, mode: 'payment', line_items: [line(`Flicky: ${info.plan}`, info.amount, info.currency)],
        payment_intent_data: { setup_future_usage: 'off_session', metadata: base.metadata },
      }, { idempotencyKey: `cs-${info.id}` });
    await run(M => M.payments.setCheckoutSession(info.id, s.id));
    return s.url;
  }

  /* billing.manageMethod: save a new card on Stripe's page (no charge). */
  async function method(familyId) {
    const info = await run(M => M.payments.methodInfo(familyId));
    if (!info) return null;
    if (!info.customer) {
      info.customer = (await stripe.customers.create({ email: info.email || undefined, metadata: { familyId } }, { idempotencyKey: `cust-${familyId}` })).id;
      await run(M => M.payments.setCustomer(familyId, info.customer));
    }
    const s = await stripe.checkout.sessions.create({
      mode: 'setup', customer: info.customer, currency: info.currency.toLowerCase(), metadata: { kind: 'method', familyId }, setup_intent_data: { metadata: { kind: 'method', familyId } },
      success_url: `${app}/account/?paid=method#billing`, cancel_url: `${app}/account/#billing`,
    });
    return s.url;
  }

  /* family.verifyConsent with a card check: a small charge, refunded as soon as it succeeds. */
  async function cardCheck(suId) {
    const info = await run(M => M.payments.cardCheckInfo(suId));
    if (!info || info.status !== 'email_ok') return null;
    const old = await reuse(info.providerSession); if (old) return old.url;
    const s = await stripe.checkout.sessions.create({
      mode: 'payment', line_items: [line('Flicky: parent check (refunded at once)', info.amount, info.currency)],
      metadata: { kind: 'card_check', suId }, payment_intent_data: { metadata: { kind: 'card_check', suId }, description: 'Parental consent check, refunded' },
      success_url: `${app}/onboarding/?paid=card#p6`, cancel_url: `${app}/onboarding/#p6`, expires_at: expiresAt(STRIPE_MIN_MINUTES),
    }, { idempotencyKey: `cc-${suId}-${Math.floor(Date.now() / 18e5)}` });
    await run(M => M.payments.setCardCheckSession(suId, s.id));
    return s.url;
  }

  /* gifts.buy */
  async function gift(giftId) {
    const info = await run(M => M.payments.giftInfo(giftId));
    if (!info || info.status !== 'pending_payment') return null;
    const old = await reuse(info.providerSession); if (old) return old.url;
    const s = await stripe.checkout.sessions.create({
      mode: 'payment', customer_email: info.email || undefined,
      line_items: [line(`Flicky gift: ${info.months} months, ${info.plan}`, info.amount, info.currency)],
      metadata: { kind: 'gift', giftId }, payment_intent_data: { metadata: { kind: 'gift', giftId } },
      success_url: `${app}/onboarding/?paid=gift#gift-done`, cancel_url: `${app}/onboarding/#gift`, expires_at: expiresAt(STRIPE_MIN_MINUTES),
    }, { idempotencyKey: `gift-${giftId}` });
    await run(M => M.payments.setGiftSession(giftId, s.id));
    return s.url;
  }

  const pmType = pm => pm?.type === 'card' ? (pm.card?.wallet?.type === 'apple_pay' ? 'apple_pay' : 'card') : pm?.type || 'card';
  const idOf = x => (x && typeof x === 'object' ? x.id : x) || null;

  /* One verified webhook event. Returns what was done (for the log and tests). */
  async function handle(event) {
    const seen = await db.one('select id from payment_events where id = $1', [event.id]);
    if (seen) return 'repeat';
    let did = 'ignored';
    const o = event.data?.object || {};
    if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && (o.payment_status === 'paid' || o.payment_status === 'no_payment_required' || o.mode === 'setup')) {
      const s = await stripe.checkout.sessions.retrieve(o.id, { expand: ['payment_intent.payment_method', 'setup_intent.payment_method'] });
      const intent = s.payment_intent || s.setup_intent, pm = intent && typeof intent === 'object' ? intent.payment_method : null;
      const ref = { payment: s.payment_intent ? idOf(s.payment_intent) : null, customer: idOf(s.customer), paymentMethod: idOf(pm) };
      const m = s.metadata || {};
      if (m.kind === 'checkout') { const r = await run(M => M.payments.checkoutDone(m.csId, { method: pmType(pm), ref })); did = r.ok ? 'checkout' : `checkout:${r.why}`; }
      else if (m.kind === 'method') {
        if (ref.paymentMethod && ref.customer) await stripe.customers.update(ref.customer, { invoice_settings: { default_payment_method: ref.paymentMethod } });
        await run(M => M.payments.methodUpdated(m.familyId, { method: pmType(pm), ref: { paymentMethod: ref.paymentMethod } })); did = 'method';
      }
      else if (m.kind === 'card_check') {
        /* refunded straight away; the check counts once the money is on its way back */
        if (ref.payment) await stripe.refunds.create({ payment_intent: ref.payment, metadata: { kind: 'card_check', suId: m.suId } }, { idempotencyKey: `ccr-${ref.payment}` });
        await run(M => M.payments.cardCheckDone(m.suId, { ok: true, ref: ref.payment })); did = 'card_check';
      }
      else if (m.kind === 'gift') { await run(M => M.payments.giftDone(m.giftId, { method: pmType(pm), ref: ref.payment })); did = 'gift'; }
    }
    else if (event.type === 'checkout.session.async_payment_failed' && o.metadata?.kind === 'card_check') { await run(M => M.payments.cardCheckDone(o.metadata.suId, { ok: false })); did = 'card_check:failed'; }
    await db.q('insert into payment_events (id, type, at) values ($1, $2, $3) on conflict (id) do nothing', [event.id, event.type, Date.now()]);
    return did;
  }

  /* Renewals, retries and refunds the engine is waiting for. Runs with the server's jobs (and once a minute). */
  let busy = false;
  async function work() {
    if (!on || busy) return null; busy = true;
    const done = { charged: 0, failed: 0, refunded: 0 };
    try {
      const w = await run(M => { M.payments.tickAll(); return M.payments.work(); });
      const charge = async (x, key) => {
        if (!x.customer || !x.paymentMethod) return { ok: false };
        try {
          const pi = await stripe.paymentIntents.create({ amount: minor(x.amount, x.currency), currency: x.currency.toLowerCase(), customer: x.customer, payment_method: x.paymentMethod, off_session: true, confirm: true, metadata: { invoiceId: x.invoiceId || '', familyId: x.familyId } }, { idempotencyKey: key });
          return { ok: pi.status === 'succeeded', ref: pi.id };
        } catch (e) { log.warn?.(`Stripe charge failed (${x.familyId}): ${e.code || e.message}`); return { ok: false }; }
      };
      for (const x of w.charge) { const r = await charge(x, `inv-${x.invoiceId}`); await run(M => M.payments.chargeResult(x.invoiceId, r)); done[r.ok ? 'charged' : 'failed']++; }
      for (const x of w.retry) { const r = await charge(x, `retry-${x.invoiceId}-${x.attempt}-${x.manual ? Math.floor(Date.now() / 6e4) : 'auto'}`); await run(M => M.payments.retryResult(x.familyId, r)); done[r.ok ? 'charged' : 'failed']++; }
      for (const x of w.refund) {
        let rid = null;
        if (x.payment) {
          try { rid = (await stripe.refunds.create({ payment_intent: x.payment }, { idempotencyKey: `refund-${x.refundId || x.giftId}` })).id; }
          catch (e) { log.warn?.(`Stripe refund failed: ${e.code || e.message}`); continue; }   /* tried again next run */
        }
        await run(M => x.giftId ? M.payments.giftRefundSent(x.giftId, rid) : M.payments.refundSent(x.refundId, rid)); done.refunded++;
      }
    } finally { busy = false; }
    return done;
  }

  return {
    on: () => on,
    checkout, method, cardCheck, gift, work,
    /* POST /payments/webhook: checks Stripe's signature on the raw body, then handles the event once. */
    webhook: async (raw, signature) => {
      if (!on || !S.webhookSecret) throw Object.assign(new Error('Payments are not set up'), { status: 404 });
      let event;
      try { event = (stripe.webhooks || Stripe.webhooks).constructEvent(raw, signature || '', S.webhookSecret); }
      catch (e) { throw Object.assign(new Error('Bad signature'), { status: 400 }); }
      return handle(event);
    },
  };
}
