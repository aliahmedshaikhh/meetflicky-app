/* Live session rooms over WebSockets (Phase B2). The server runs each room (the rules in mock/live-engine.js, through the
   host in mock/live.js); browsers only send commands and get back what they may see.

   GET /live/ws  (WebSocket, with the sign-in cookie)
     browser -> server  { k: 'join', sessionId, as?, kind? }   kind 'junior' for a junior helper's view
                        { k: 'cmd', req, cmd }  { k: 'beat' } every 2 s   { k: 'bye' }
     server -> browser  { k: 'joined', me, observer?, listenOnly? }   { k: 'error', error } (could not join)
                        { k: 'state', view, events }   { k: 'event', event }   { k: 'status', status }
                        { k: 'ack', req, events | error }   { k: 'denied', error }
   Who may join, as whom, and when, is checked with the caller's session exactly as live.join did in the prototype.
   The server drives every room's clock once a second, so a session ends on time even if everyone has left. */
import crypto from 'node:crypto';
import websocket from '@fastify/websocket';
import { COOKIE } from './lib/auth.js';
import { ApiError } from './lib/errors.js';

const errOut = e => e instanceof ApiError ? { code: e.code, message: e.message, extra: e.extra } : { code: 'unavailable', message: 'Something went wrong in the room' };
const plain = s => s ? Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith('_'))) : null;

export async function liveRoutes(app) {
  const { engine, auth } = app.flicky;
  await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
  const rooms = new Map();          /* sessionId -> { host, conns: Map(tab -> { ws, actor }), idleSince } */

  const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  /* What a room's host says to one tab. */
  const router = id => m => {
    const r = rooms.get(id), c = r?.conns.get(m.to); if (!c) return;
    if (m.k === 'who') { r.host.message({ k: 'hello', tab: m.to, actor: c.actor }); return; }
    const { to, ...msg } = m; void to;
    send(c.ws, msg);
    if (m.k === 'denied') { r.conns.delete(m.to); c.ws.close(1000); }
  };

  app.get('/live/ws', { websocket: true }, async (ws, req) => {
    try { app.flicky.limits?.hit('live', { ip: req.ip }); } catch { ws.close(1013, 'busy'); return; }
    /* Only pages from this site may open a room connection with the visitor's cookie. */
    const origin = req.headers.origin;
    if (origin) { let ok = false; try { ok = new URL(origin).host === req.headers.host; } catch { /* bad origin */ } if (!ok) { ws.close(1008, 'origin'); return; } }
    /* Messages that arrive while the session loads (a database round trip) are held, then handled in order. */
    const early = [], hold = raw => early.push(raw);
    ws.on('message', hold);
    const session = plain(await auth.load(req.cookies[COOKIE]));
    ws.off('message', hold);
    setImmediate(() => { for (const raw of early) ws.emit('message', raw); });   /* after the handler below is attached */
    const tab = `t_${crypto.randomBytes(6).toString('hex')}`;
    let joined = null, junior = null, budget = 30, last = Date.now();

    ws.on('message', async raw => {
      /* at most ~15 messages a second per connection */
      const now = Date.now(); budget = Math.min(30, budget + (now - last) / 66); last = now;
      if (--budget < 0) { ws.close(1008, 'too many messages'); return; }
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      try {
        if (m.k === 'join' && !joined) {
          const id = String(m.sessionId || '');
          if (m.kind === 'junior') {
            junior = await engine.exec(async (M, F) => F.api.juniors.join(id), session);
            joined = { id, junior: true };
            send(ws, { k: 'joined', me: junior.me });
            junior.on('state', view => send(ws, { k: 'state', view, events: [] }));
            junior.on('event', event => send(ws, { k: 'event', event }));
            junior.on('status', status => send(ws, { k: 'status', status }));
            return;
          }
          const out = await engine.exec(M => {
            const a = M.liveServer.access(id, { as: m.as ?? undefined });
            let r = rooms.get(id);
            if (!r) { const host = M.liveServer.host(id, a.slot, router(id)); host.init(); r = { host, conns: new Map(), idleSince: 0 }; rooms.set(id, r); }
            r.conns.set(tab, { ws, actor: a.actor }); r.idleSince = 0;
            return { me: a.actor, observer: !!a.obs, listenOnly: a.obs ? !!a.obs.voice : undefined };
          }, session);
          joined = { id };
          send(ws, { k: 'joined', ...out });
          await engine.exec(() => rooms.get(id)?.host.message({ k: 'hello', tab, actor: out.me }));
          return;
        }
        if (!joined) return;
        if (junior) {
          if (m.k === 'cmd') { try { const events = await engine.exec(() => junior.send(m.cmd || {}), session); send(ws, { k: 'ack', req: m.req, events }); } catch (e) { send(ws, { k: 'ack', req: m.req, error: errOut(e) }); } }
          return;
        }
        const r = rooms.get(joined.id); if (!r) return;
        if (m.k === 'cmd') {
          const cmd = m.cmd && typeof m.cmd === 'object' ? m.cmd : {};
          /* Flick with Claude: see which calls this command makes, ask them first (outside the room), then run it. */
          if (engine.flick.on()) await engine.flick.prefetchAll(await engine.exec(() => r.host.dryRun(tab, cmd)));
          await engine.exec(() => r.host.message({ k: 'cmd', tab, req: m.req, cmd }));
          /* Phase B4: a muted or removed child is muted or taken out of the voice call too. */
          if ((cmd.type === 'mute' || cmd.type === 'remove') && cmd.childId) {
            const p = r.host.state?.players?.[cmd.childId], who = `child:${cmd.childId}`;
            if (p?.removed) await app.flicky.media.remove(joined.id, who);
            else if (p) await app.flicky.media.mute(joined.id, who, !!p.muted);
          }
        }
        else if (m.k === 'beat') await engine.exec(() => r.host.message({ k: 'beat', tab }));
        else if (m.k === 'bye') ws.close(1000);
      } catch (e) {
        if (m.k === 'join') { send(ws, { k: 'error', error: errOut(e) }); ws.close(1000); }
        else app.log.error(e);
      }
    });

    ws.on('close', () => {
      if (junior) { engine.exec(() => junior.leave()).catch(() => {}); return; }
      if (!joined) return;
      const r = rooms.get(joined.id); if (!r || !r.conns.has(tab)) return;
      engine.exec(() => r.host.message({ k: 'bye', tab })).catch(() => {}).finally(() => { r.conns.delete(tab); if (!r.conns.size) r.idleSince = Date.now(); });
    });
  });

  /* The clock: every room steps once a second. Rooms that ended, or that nobody has been in for two hours, are dropped
     (their state stays saved, so anyone coming back gets it). */
  const clock = setInterval(() => {
    if (!rooms.size) return;
    engine.exec(() => {
      for (const [id, r] of rooms) {
        try { r.host.tick(); } catch (e) { app.log.error(e); }
        const st = r.host.state;
        /* Challenge Flick: ask the AI's second review as soon as a challenge is raised, so it is ready at review time. */
        if (engine.flick.on()) for (const d of st?.disputes || []) if (d.status === 'open') { const input = engine.Eng.reviewInput(st, d); if (input) engine.flick.prefetch('review', input); }
        if (!r.conns.size && r.idleSince && (st?.status === 'ended' || Date.now() - r.idleSince > 2 * 36e5)) { r.host.stop(); rooms.delete(id); }
      }
    }).catch(e => app.log.error(e));
  }, 1000);
  clock.unref();
  app.addHook('onClose', async () => { clearInterval(clock); for (const r of rooms.values()) for (const c of r.conns.values()) c.ws.close(1001); });
  app.decorate('liveRooms', rooms);
}
