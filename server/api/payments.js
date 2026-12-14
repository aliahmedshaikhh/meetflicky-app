/* Phase B4: the functions that open the payment provider's page. The rules engine checks and records everything
   (plan, amount, idempotency, who may pay); with Stripe on, the address it returns is Stripe's own page instead of
   the prototype's made-up one. */
const withStripe = (ns, fn, url) => async (ctx, ...args) => {
  const r = await ctx.engine.call(ctx, ns, fn, args);
  if (!ctx.payments.on()) return r;
  const to = await url(ctx, r, args);
  if (!to) return r;
  return { ...r, providerUrl: to };
};

export default {
  billing: {
    checkout: withStripe('billing', 'checkout', (ctx, r) => ctx.payments.checkout(r.id)),
    manageMethod: withStripe('billing', 'manageMethod', ctx => ctx.payments.method(ctx.s.familyId)),
  },
  family: {
    verifyConsent: withStripe('family', 'verifyConsent', (ctx, r, [id, o]) => o?.method === 'card_check' && r.status === 'email_ok' ? ctx.payments.cardCheck(String(id)) : null),
  },
  gifts: {
    buy: withStripe('gifts', 'buy', (ctx, r) => r.gift?.status === 'pending_payment' ? ctx.payments.gift(r.gift.id) : null),
  },
};
