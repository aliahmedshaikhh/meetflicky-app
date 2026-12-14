/* Phase B4: voice and video through LiveKit, and payments through Stripe. Both run against stand-ins here: a fake
   LiveKit room service and a fake Stripe that record every call. Webhooks are made-up events signed with Stripe's own
   signing code, so the signature check is the real one. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Stripe from 'stripe';
import { TokenVerifier } from 'livekit-server-sdk';
import { server, client, liveSocket, signUp, codeFromEmail } from './helpers.js';
import { env as baseEnv } from '../../server/lib/env.js';
import { minor } from '../../server/payments.js';

const LK = { url: 'ws://livekit.test:7880', key: 'testkey', secret: 'a-test-secret-that-is-long-enough-1234567890' };
const WHSEC = 'whsec_test_made_up';

function fakeLivekit() {
  const calls = [];
  return { calls,
    createRoom: async o => { calls.push(['createRoom', o]); return { name: o.name }; },
    removeParticipant: async (room, id) => { calls.push(['remove', room, id]); },
    updateParticipant: async (room, id, o) => { calls.push(['update', room, id, o]); return {}; },
  };
}

function fakeStripe() {
  const calls = [], sessions = new Map(); let n = 0, decline = false;
  const rec = (name, a, opts) => { calls.push({ name, args: a, key: opts?.idempotencyKey }); };
  return {
    calls, sessions, set decline(v) { decline = v; },
    customers: { create: async (a, o) => { rec('customers.create', a, o); return { id: `cus_${++n}` }; }, update: async (id, a) => { rec('customers.update', { id, ...a }); return { id }; } },
    checkout: { sessions: {
      create: async (a, o) => { rec('checkout.create', a, o); const id = `cs_test_${++n}`; const s = { id, url: `https://checkout.stripe.test/${id}`, status: 'open', ...a }; sessions.set(id, s); return s; },
      retrieve: async (id) => {
        const s = sessions.get(id); if (!s) throw new Error('no such session');
        const pm = { id: 'pm_card_1', type: 'card', card: {} };
        return { ...s, customer: s.customer || null,
          payment_intent: s.mode === 'payment' ? { id: `pi_for_${id}`, payment_method: pm } : null,
          setup_intent: s.mode === 'setup' ? { id: `seti_for_${id}`, payment_method: pm } : null };
      },
    } },
    refunds: { create: async (a, o) => { rec('refunds.create', a, o); return { id: `re_${++n}` }; } },
    paymentIntents: { create: async (a, o) => {
      rec('paymentIntents.create', a, o);
      if (decline) throw Object.assign(new Error('Your card was declined.'), { code: 'card_declined' });
      return { id: `pi_${++n}`, status: 'succeeded' };
    } },
  };
}

/* A Stripe event, signed like Stripe signs it. */
const signed = (type, object, id = `evt_${Math.random().toString(36).slice(2)}`) => {
  const payload = JSON.stringify({ id, type, object: 'event', data: { object } });
  return { payload, header: Stripe.webhooks.generateTestHeaderString({ payload, secret: WHSEC }) };
};

let app, base, lk, st;
beforeAll(async () => {
  lk = fakeLivekit(); st = fakeStripe();
  app = await server({ env: { ...baseEnv, livekit: LK, stripe: { secret: '', webhookSecret: WHSEC } }, livekitClient: lk, stripeClient: st });
  await app.listen({ port: 0, host: '127.0.0.1' }); base = `127.0.0.1:${app.server.address().port}`;
});
afterAll(() => app.close());

const demo = async (squad = 'orion') => (await (await fetch(`http://${base}/dev/demo-session?squad=${squad}&in=0&minutes=8`, { method: 'POST' })).json()).sessionId;
const verify = t => new TokenVerifier(LK.key, LK.secret).verify(t);
const hook = (c, ev) => c.raw('POST', '/payments/webhook', { payload: ev.payload, headers: { 'content-type': 'application/json', 'stripe-signature': ev.header } });
const exec = fn => app.flicky.engine.exec(fn);
const stepUp = async (c, email) => { await c.call('auth.sendCode', { purpose: 'billing' }); await c.call('auth.confirmCode', await codeFromEmail(c, email)); };

describe('voice and video (LiveKit)', () => {
  it('gives a child a token for this one room, microphone only, nothing recorded, first name only', async () => {
    const id = await demo('orion');
    const maya = client(app, '10.8.0.1'); await maya.childSignIn('c_maya');
    const r = await maya.call('media.connect', id);
    expect(r).toMatchObject({ url: LK.url, identity: 'child:c_maya', listenOnly: false, available: false });
    const claims = await verify(r.token);
    expect(claims.name).toBe('Maya');
    expect(claims.video).toMatchObject({ room: id, roomJoin: true, canPublish: true, canPublishSources: ['microphone'], canSubscribe: true, roomRecord: false, roomCreate: false, roomAdmin: false, canPublishData: false });
    expect(lk.calls.find(c => c[0] === 'createRoom' && c[1].name === id)).toBeTruthy();
  });
  it('lets the facilitator in, keeps Playground text only, and keeps other families out', async () => {
    const id = await demo('orion');
    const grace = client(app, '10.8.1.1'); await grace.emailSignIn('grace@flicky.example');
    const g = await grace.call('media.connect', id);
    expect((await verify(g.token)).video.canPublishSources).toContain('microphone');
    const pip = await demo('pip');
    const ada = client(app, '10.8.1.2'); await ada.emailSignIn('owner@flicky.example');
    expect((await ada.fails('media.connect', pip)).code).toBe('unavailable');
    const wei = client(app, '10.8.1.3'); await wei.emailSignIn('wei.chen@family.example');
    expect((await wei.fails('media.connect', id)).code).toMatch(/forbidden|unavailable/);
    expect((await client(app, '10.8.1.4').fails('media.connect', id)).code).toBe('signed_out');
  });
  it('a muted child loses their microphone in the call; a removed child is taken out and can’t come back', async () => {
    const id = await demo('orion');
    const amara = client(app, '10.8.2.1'); await amara.emailSignIn('grace@flicky.example');
    const st0 = { id: 'c_maya' };
    const kid = client(app, '10.8.2.2'); await kid.childSignIn('c_maya');
    await kid.call('media.connect', id);
    const a = await liveSocket(base, amara); a.send({ k: 'join', sessionId: id }); await a.next(x => x.k === 'state');
    expect((await a.cmd({ type: 'mute', childId: st0.id })).error).toBeUndefined();
    /* the room answers first; the call to LiveKit follows straight after */
    const found = () => lk.calls.filter(c => c[0] === 'update' && c[2] === `child:${st0.id}`).pop();
    for (let i = 0; i < 40 && !found(); i++) await new Promise(r => setTimeout(r, 50));
    const up = found();
    expect(up[3].permission).toMatchObject({ canPublish: false, canPublishSources: [] });
    expect((await verify((await kid.call('media.connect', id)).token)).video.canPublish).toBe(false);
    expect((await a.cmd({ type: 'remove', childId: st0.id })).error).toBeUndefined();
    for (let i = 0; i < 40 && !lk.calls.find(c => c[0] === 'remove' && c[2] === `child:${st0.id}`); i++) await new Promise(r => setTimeout(r, 50));
    expect(lk.calls.find(c => c[0] === 'remove' && c[2] === `child:${st0.id}`)).toBeTruthy();
    expect((await kid.fails('media.connect', id)).code).toBe('forbidden');
    a.ws.close();
  });
  it('falls back to the stand-in switches when LiveKit is not set up', async () => {
    const plain = await server({ env: { ...baseEnv, livekit: { url: '', key: '', secret: '' } } });
    try {
      await plain.listen({ port: 0, host: '127.0.0.1' });
      const b = `127.0.0.1:${plain.server.address().port}`;
      const id = (await (await fetch(`http://${b}/dev/demo-session?squad=orion&in=0&minutes=8`, { method: 'POST' })).json()).sessionId;
      const maya = client(plain, '10.8.3.1'); await maya.childSignIn('c_maya');
      const r = await maya.call('media.connect', id);
      expect(r.standIn).toBe(true); expect(r.token).toBeUndefined();
    } finally { await plain.close(); }
  });
});

describe('payments (Stripe)', () => {
  it('converts amounts to the currency’s smallest unit', () => {
    expect(minor(19.99, 'USD')).toBe(1999); expect(minor(0.5, 'aed')).toBe(50); expect(minor(500, 'JPY')).toBe(500); expect(minor(1.5, 'KWD')).toBe(1500);
  });
  it('rejects webhooks without a good signature', async () => {
    const c = client(app, '10.9.0.1');
    const ev = signed('checkout.session.completed', { id: 'cs_x' });
    expect((await c.raw('POST', '/payments/webhook', { payload: ev.payload, headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=bad' } })).statusCode).toBe(400);
    expect((await c.raw('POST', '/payments/webhook', { payload: ev.payload.replace('cs_x', 'cs_y'), headers: { 'content-type': 'application/json', 'stripe-signature': ev.header } })).statusCode).toBe(400);
  });

  let parent, email, familyId;
  it('the consent card check goes through Stripe, is refunded at once, and a repeated event changes nothing', async () => {
    parent = client(app, '10.9.1.1');
    const { su, email: e } = await signUp(parent, { method: 'none' }); email = e;
    expect((await parent.fails('family.confirmMockCardCheck', su.id)).code).toBe('forbidden');   // no made-up page with Stripe on
    const r = await parent.call('family.verifyConsent', su.id, { method: 'card_check' });
    expect(r.providerUrl).toMatch(/^https:\/\/checkout\.stripe\.test\//);
    const cs = st.calls.filter(c => c.name === 'checkout.create').pop().args;
    expect(cs).toMatchObject({ mode: 'payment', metadata: { kind: 'card_check', suId: su.id } });
    expect(cs.line_items[0].price_data.unit_amount).toBeGreaterThan(0);
    const sid = r.providerUrl.split('/').pop();
    const ev = signed('checkout.session.completed', { id: sid, mode: 'payment', payment_status: 'paid', metadata: cs.metadata });
    expect((await hook(parent, ev)).json().did).toBe('card_check');
    expect(st.calls.find(c => c.name === 'refunds.create' && c.args.payment_intent === `pi_for_${sid}`)).toBeTruthy();
    expect((await parent.call('family.signUpStatus', su.id)).status).toBe('verified');
    expect((await hook(parent, ev)).json().did).toBe('repeat');
    await parent.call('family.finishSignUp', su.id);
    familyId = (await parent.call('auth.current')).familyId;
    expect(familyId).toBeTruthy();
  });
  it('the first payment is a Stripe Checkout that saves the card; the webhook starts the plan', async () => {
    await stepUp(parent, email);
    expect((await parent.fails('billing.confirmMockPayment', {})).code).toBe('forbidden');
    const r = await parent.call('billing.checkout', 'playground', { idempotencyKey: 'pay-key-0001' });
    expect(r.providerUrl).toMatch(/^https:\/\/checkout\.stripe\.test\//);
    expect((await parent.call('billing.checkout', 'playground', { idempotencyKey: 'pay-key-0001' })).providerUrl).toBe(r.providerUrl);   // same page twice
    const cs = st.sessions.get(r.providerUrl.split('/').pop());
    expect(cs).toMatchObject({ mode: 'payment', customer: expect.stringMatching(/^cus_/), payment_intent_data: { setup_future_usage: 'off_session' } });
    const out = await hook(parent, signed('checkout.session.completed', { id: cs.id, mode: 'payment', payment_status: 'paid', metadata: cs.metadata }));
    expect(out.json().did).toBe('checkout');
    const sum = await parent.call('billing.summary');
    expect(sum).toMatchObject({ status: 'active', hasMethod: true, plan: 'playground' });
    const inv = await parent.call('billing.invoices');
    expect(inv[0]).toMatchObject({ status: 'paid' });
  });
  it('renewals charge the saved card off-session; a decline starts the retry schedule; a later retry pays', async () => {
    await exec(M => { M.db().families[familyId].nextPay = Date.now() - 1000; M.save(); });
    const before = st.calls.filter(c => c.name === 'paymentIntents.create').length;
    expect((await app.flicky.payments.work()).charged).toBe(1);
    const pi = st.calls.filter(c => c.name === 'paymentIntents.create')[before];
    expect(pi.args).toMatchObject({ customer: expect.stringMatching(/^cus_/), payment_method: 'pm_card_1', off_session: true, confirm: true });
    expect(pi.key).toMatch(/^inv-/);
    expect((await app.flicky.payments.work()).charged).toBe(0);   // nothing charged twice
    st.decline = true;
    await exec(M => { M.db().families[familyId].nextPay = Date.now() - 1000; M.save(); });
    expect((await app.flicky.payments.work()).failed).toBe(1);
    expect((await parent.call('billing.summary')).status).toBe('past_due');
    st.decline = false;
    await exec(M => { M.db().families[familyId].dunning.nextTry = Date.now() - 1000; M.save(); });
    expect((await app.flicky.payments.work()).charged).toBe(1);
    expect((await parent.call('billing.summary')).status).toBe('active');
  });
  it('an approved refund is sent to Stripe once', async () => {
    const inv = (await parent.call('billing.invoices')).filter(i => i.status === 'paid').pop();
    const r = await parent.call('billing.requestRefund', { invoiceId: inv.id, reason: 'other' });
    expect(r.refund.status).toBe('approved');
    await app.flicky.payments.work();
    const sent = st.calls.filter(c => c.name === 'refunds.create' && c.key === `refund-${r.refund.id}`);
    expect(sent).toHaveLength(1);
    expect(sent[0].args.payment_intent).toMatch(/^pi_/);
    await app.flicky.payments.work();
    expect(st.calls.filter(c => c.name === 'refunds.create' && c.key === `refund-${r.refund.id}`)).toHaveLength(1);
  });
  it('a gift is paid on Stripe’s page and gets its code from the webhook', async () => {
    const buyer = client(app, '10.9.2.1');
    const cfg = await buyer.call('config.get');
    const r = await buyer.call('gifts.buy', { idempotencyKey: 'gift-key-0001', plan: 'playground', months: cfg.gifts.months[0], recipientEmail: 'friend@family.example', buyerEmail: 'giver@family.example', fromName: 'Sam' });
    expect(r.providerUrl).toMatch(/^https:\/\/checkout\.stripe\.test\//);
    const cs = st.sessions.get(r.providerUrl.split('/').pop());
    expect(cs.metadata).toMatchObject({ kind: 'gift', giftId: r.gift.id });
    expect((await hook(buyer, signed('checkout.session.completed', { id: cs.id, mode: 'payment', payment_status: 'paid', metadata: cs.metadata }))).json().did).toBe('gift');
    const mine = await buyer.call('gifts.mine');
    expect(mine.find(g => g.id === r.gift.id)?.code).toBeTruthy();
  });
});
