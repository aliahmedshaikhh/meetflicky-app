/* The Flicky server: the apps' pages and files, the API (POST /api/<namespace>/<function>), and on a developer's
   machine the email outbox (/dev/outbox). */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import { env as defaultEnv, ROOT } from './lib/env.js';
import { openDb } from './lib/db.js';
import { makeStore } from './lib/store.js';
import { makeMailer } from './lib/mailer.js';
import { makeAuth, COOKIE, DEVICE_COOKIE } from './lib/auth.js';
import { seedIfEmpty } from './lib/seed.js';
import { loadPrototypeDefaults } from './lib/prototype-defaults.js';
import { token } from './lib/crypto.js';
import { ApiError, STATUS } from './lib/errors.js';
import { makeContext } from './api/context.js';
import { devRoutes } from './dev.js';
import { liveRoutes } from './live.js';
import core from './api/core.js';
import mediaApi from './api/media.js';
import paymentsApi from './api/payments.js';
import filesApi from './api/files.js';
import { makeFiles, FORM_TYPES } from './files.js';
import { makeLimits } from './lib/limits.js';
import { makePayments } from './payments.js';
import { makeMedia } from './media.js';
import { makeEngine } from './engine.js';

/* Functions the server does itself (sign-in). Everything else goes to the rules engine. */
const MODULES = [core, mediaApi, paymentsApi, filesApi];
export const API = {};
for (const m of MODULES) for (const [ns, fns] of Object.entries(m)) Object.assign(API[ns] = API[ns] || {}, fns);

/* Rules the server adds on top of the engine's. */
const GUARDS = {
  /* With Stripe on, payments complete only through Stripe's webhook, never the prototype's made-up page. */
  ...Object.fromEntries(['billing.confirmMockPayment', 'billing.mockProviderInfo', 'gifts.confirmMockPayment', 'gifts.mockProviderInfo', 'family.confirmMockCardCheck']
    .map(k => [k, ctx => { if (ctx.payments.on()) throw new ApiError('forbidden', 'Payments go through the payment provider'); }])),
  /* Facilitators and staff keep two-step sign-in (the mock only stopped staff). */
  'profile.update': (ctx, [patch]) => { if (patch?.twoFactor === false && ['admin', 'facilitator'].includes(ctx.s?.role)) throw new ApiError('forbidden', 'Staff accounts must keep two-step sign-in.'); },
};

const HIDDEN = /(^|\/)(\.|server\/|node_modules\/|tests\/|scripts\/|research\/|test-results\/|playwright-report\/|_archive\/|mock\/|tools\/|deploy\/)|\.(md|mjs|sql|log)$|^(package(-lock)?\.json|playwright\.config\.js|vitest\.config\.mjs)$/i;
const MOCK_BLOCK = /<!--\s*mock[\s\S]*?<!--\s*\/mock\s*-->/;

/* Phase B6: the Content Security Policy for pages. Scripts only from this site, plus the page's own inline scripts by
   hash; styles may be inline (the apps set style attributes); fonts from Google Fonts; connections to this site and to
   LiveKit; nothing may frame the apps; forms may only post here or to Stripe Checkout. */
const sha = s => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;
const cspFor = (html, env) => {
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => sha(m[1]));
  const lk = env.livekit?.url ? [env.livekit.url, env.livekit.url.replace(/^ws/, 'http')] : [];
  return [
    "default-src 'self'", `script-src 'self' ${inline.join(' ')}`.trim(), "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' blob:", `connect-src 'self' ${lk.join(' ')}`.trim(),
    "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'", "form-action 'self' https://checkout.stripe.com",
  ].join('; ');
};

export async function buildApp({ env = defaultEnv, memory = false, dataDir, logger = !memory && !dataDir, flickClient = null, livekitClient = null, stripeClient = null, databaseUrl = null } = {}) {
  const db = await openDb({ memory: memory && !databaseUrl, dataDir, ...(databaseUrl ? { databaseUrl } : {}) });
  await seedIfEmpty(db, { demo: env.seedDemo });
  const store = makeStore(db), mailer = makeMailer(db);
  const auth = makeAuth({ db, store, mailer, env });
  const { languages } = loadPrototypeDefaults();
  const engine = await makeEngine({ db, store, mailer, env, log: console, flickClient });

  /* Logs are JSON lines (journalctl -u flicky). Fastify's own request log is off because it prints full addresses, and
     sign-in and download links carry their key there; the hook below logs the path only. */
  const app = Fastify({ logger: logger ? { level: env.production ? 'info' : 'warn', redact: ['req.headers.cookie', 'req.headers.authorization'] } : false, disableRequestLogging: true, trustProxy: env.trustProxy || false, bodyLimit: 256 * 1024 });
  const media = makeMedia({ env, client: livekitClient, log: app.log });
  const payments = makePayments({ env, engine, db, client: stripeClient, log: app.log });
  const files = makeFiles({ db, env, dir: memory && !databaseUrl ? null : path.join(dataDir || env.dataDir, 'files') });
  const limits = makeLimits({ rules: () => engine.M.fullConfig().rateLimits });
  app.decorate('flicky', { db, store, mailer, auth, env, languages, engine, media, payments, files, limits });
  /* exports past their date, and files whose sign-up or family no longer exists */
  const sweepFiles = () => engine.exec(M => [...Object.keys(M.db().signups || {}), ...Object.keys(M.db().families || {})]).then(ids => files.sweep(new Set(ids)));
  await engine.runJobs();
  /* Sent emails keep no links or codes after a day (they stay in the outbox table only as a record that they went). */
  const scrubOutbox = () => db.q("update outbox set body = '', link = null where at < $1 and (body <> '' or link is not null)", [Date.now() - 864e5]);
  const jobs = setInterval(() => engine.runJobs().then(() => engine.runWeekly()).then(sweepFiles).then(scrubOutbox).catch(e => app.log.error(e)), 5 * 6e4); jobs.unref();
  /* Once a day, one summary line: emails sent, how Flick's AI did, live rooms open. */
  const daily = setInterval(async () => {
    try {
      const since = Date.now() - 864e5, mail = await db.one('select count(*)::int as n, count(sent_at)::int as sent from outbox where at > $1', [since]);
      const { asked, answered, fallback, refused, failed } = engine.flick.stats();
      app.log.info({ summary: { emails: mail.n, emailsSent: env.smtpUrl ? mail.sent : null, flick: { asked, answered, fallback, refused, failed } } }, 'daily summary');
    } catch (e) { app.log.error(e); }
  }, 864e5); daily.unref();
  /* Stripe: renewals, retries and refunds due (server/payments.js). */
  const payJobs = payments.on() ? setInterval(() => payments.work().catch(e => app.log.error(e)), 6e4) : null; payJobs?.unref();
  app.addHook('onClose', async () => { clearInterval(jobs); clearInterval(daily); limits.stop(); if (payJobs) clearInterval(payJobs); await engine.runJobs().catch(() => {}); await db.close(); });
  await app.register(fastifyCookie);
  await app.register(fastifyStatic, { root: ROOT, serve: false });

  app.addHook('onResponse', async (req, reply) => {
    const p = req.url.split('?')[0];
    if (reply.statusCode < 400 && !/^\/(api|files|payments|live)\//.test(p)) return;   /* pages and files that loaded fine aren't logged */
    req.log[reply.statusCode >= 500 ? 'error' : 'info']({ method: req.method, path: p.replace(/^\/files\/[^/]+/, '/files/…'), status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, 'request');
  });
  /* For your monitoring: 200 when the server and the database answer. Says nothing else. */
  app.get('/healthz', async (req, reply) => {
    try { await db.one('select 1 as ok'); return reply.header('cache-control', 'no-store').send({ ok: true }); }
    catch { return reply.code(503).header('cache-control', 'no-store').send({ ok: false }); }
  });

  /* Each browser gets a random device id, used for wrong-code lockouts. */
  app.addHook('onRequest', async (req, reply) => {
    let dev = req.cookies[DEVICE_COOKIE];
    if (!dev || !/^[\w-]{16,64}$/.test(dev)) { dev = token(16); reply.setCookie(DEVICE_COOKIE, dev, { path: '/', httpOnly: true, sameSite: 'lax', secure: env.production, maxAge: 365 * 86400 }); }
    req.flickyDevice = dev;
  });
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    reply.header('x-frame-options', 'SAMEORIGIN');
    reply.header('permissions-policy', 'camera=(self), microphone=(self), geolocation=(), payment=()');
    reply.header('cross-origin-opener-policy', 'same-origin');
    if (env.production) reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    return payload;
  });

  /* The API. Only JSON posts carrying the x-flicky header are accepted, so other sites can't post forms to it. */
  app.post('/api/:ns/:fn', async (req, reply) => {
    const { ns, fn } = req.params;
    const send = (status, body) => reply.code(status).header('cache-control', 'no-store').send(body);
    if (req.headers['x-flicky'] !== '1') return send(403, { error: { code: 'forbidden', message: 'Missing x-flicky header' } });
    const own = Object.hasOwn(API, ns) && Object.hasOwn(API[ns], fn) ? API[ns][fn] : null;
    const f = typeof own === 'function' ? own : engine.has(ns, fn) ? (ctx, ...a) => { GUARDS[`${ns}.${fn}`]?.(ctx, a); return engine.call(ctx, ns, fn, a); } : null;
    if (typeof f !== 'function') return send(501, { error: { code: 'unavailable', message: `${ns}.${fn} is not available` } });
    const args = Array.isArray(req.body?.args) ? req.body.args : [];
    try {
      const session = await auth.load(req.cookies[COOKIE]);
      limits.hit('api', { ip: req.ip, s: session });
      limits.hit(`${ns}.${fn}`, { ip: req.ip, s: session, args });
      const ctx = makeContext({ app, req, reply, session });
      const data = await f(ctx, ...args);
      return send(200, { data: data === undefined ? null : data });
    } catch (e) {
      if (e instanceof ApiError) { if (e.extra?.retryAfter) reply.header('retry-after', String(e.extra.retryAfter)); return send(STATUS[e.code] || 400, { error: { code: e.code, message: e.message, ...e.extra } }); }
      req.log.error(e);
      return send(500, { error: { code: 'unavailable', message: 'Something went wrong on our side' } });
    }
  });

  await liveRoutes(app);
  if (env.devTools) await devRoutes(app);

  /* Stripe's webhook (Phase B4): the raw body is needed to check the signature, so this route reads it as bytes. */
  await app.register(async sub => {
    sub.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => done(null, body));
    sub.post('/payments/webhook', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
      try { const did = await payments.webhook(req.body, req.headers['stripe-signature']); return reply.code(200).send({ received: true, did }); }
      catch (e) { if (!e.status) app.log.error(e); return reply.code(e.status || 500).send({ error: e.status ? e.message : 'Failed' }); }
    });
  });

  /* Private files (Phase B5). Upload: the signed consent form, by the browser that started the sign-up, raw bytes
     with the x-flicky header. Download: only through a signed link (server/files.js), never cached. */
  await app.register(async sub => {
    for (const t of Object.keys(FORM_TYPES)) sub.addContentTypeParser(t, { parseAs: 'buffer' }, (req, body, done) => done(null, body));
    sub.post('/files/consent/:signupId', { bodyLimit: 10 * 1024 * 1024 }, async (req, reply) => {
      const send = (status, body) => reply.code(status).header('cache-control', 'no-store').send(body);
      if (req.headers['x-flicky'] !== '1') return send(403, { error: { code: 'forbidden', message: 'Missing x-flicky header' } });
      try { limits.hit('upload', { ip: req.ip }); } catch (e) { return reply.code(429).header('retry-after', String(e.extra.retryAfter)).send({ error: { code: e.code, message: e.message, ...e.extra } }); }
      const id = String(req.params.signupId), dev = req.flickyDevice;
      const ok = await engine.exec(M => { const su = (M.db().signups || {})[id]; return !!su && su.device === dev && su.status === 'email_ok'; });
      if (!ok) return send(404, { error: { code: 'not_found', message: 'Not found' } });
      if (!Buffer.isBuffer(req.body) || !req.body.length) return send(400, { error: { code: 'invalid', field: 'form', message: 'Attach the signed form.' } });
      let name = 'consent-form'; try { name = decodeURIComponent(String(req.headers['x-file-name'] || name)).slice(0, 120); } catch { /* keep the default */ }
      /* a sign-up can't fill the disk: a few tries at most */
      if ((await db.one("select count(*)::int as n from files where owner = $1 and kind = 'consent_form'", [id])).n >= 5) return send(429, { error: { code: 'rate_limited', message: 'Too many uploads for this sign-up.' } });
      try { return send(200, { data: { fileId: await files.put({ kind: 'consent_form', owner: id, name, type: req.headers['content-type'].split(';')[0], data: req.body }) } }); }
      catch (e) { if (e.code === 'invalid') return send(400, { error: { code: 'invalid', field: 'form', message: e.message } }); throw e; }
    });
  });
  app.get('/files/:id', async (req, reply) => {
    try { limits.hit('file', { ip: req.ip }); } catch (e) { return reply.code(429).header('retry-after', String(e.extra.retryAfter)).send('Too many requests. Please wait a minute.'); }
    const f = await files.read(String(req.params.id), req.query.e, req.query.s);
    if (!f) return reply.code(404).header('cache-control', 'no-store').send('This link has expired or is not valid.');
    app.log.info({ file: f.meta.id, kind: f.meta.kind }, 'private file opened');
    return reply.type(f.meta.type).header('cache-control', 'private, no-store')
      .header('content-disposition', `${f.meta.kind === 'export' ? 'attachment' : 'inline'}; filename="${f.meta.name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.meta.name)}`).send(f.data);
  });

  /* LiveKit's browser client (Phase B4), loaded by remote.js only when a call starts. */
  app.get('/vendor/livekit-client.js', async (req, reply) => reply.type('text/javascript; charset=utf-8').header('cache-control', 'public, max-age=86400')
    .sendFile('livekit-client.umd.js', path.join(ROOT, 'node_modules/livekit-client/dist')));

  /* Pages and files. Pages are sent with the browser-only mock swapped for the real API client. */
  app.get('/*', async (req, reply) => {
    let rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '');
    if (rel.includes('..') || rel.includes('\0') || HIDDEN.test(rel)) return reply.code(404).send('Not found');
    let file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT)) return reply.code(404).send('Not found');
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (rel && !rel.endsWith('/')) return reply.redirect(`/${rel}/${req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`);
      file = path.join(file, 'index.html'); rel = path.join(rel, 'index.html');
    }
    if (!fs.existsSync(file)) return reply.code(404).send('Not found');
    if (file.endsWith('.html')) {
      const html = fs.readFileSync(file, 'utf8').replace(MOCK_BLOCK, '<script src="/js/flicky/remote.js"></script>');
      return reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').header('content-security-policy', cspFor(html, env)).send(html);
    }
    return reply.header('cache-control', 'no-cache').sendFile(rel);
  });

  return app;
}
