/* The real API client. The Flicky server puts this file in place of the mock backend's scripts when it serves a page.
   Every Flicky.api.<namespace>.<function>(...args) becomes POST /api/<namespace>/<function> with { args }, sent with
   the sign-in cookie. Errors come back as Flicky.ApiError with the same codes the mock used. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const NAMESPACES = ['auth', 'config', 'profile', 'family', 'children', 'squads', 'sessions', 'reports', 'safety', 'messages', 'billing', 'practice', 'facilitator', 'admin', 'live', 'media', 'friendLinks', 'gifts', 'referrals', 'questions', 'reasoning', 'seasons', 'juniors', 'cards'];

const call = async (ns, fn, args) => {
  let res, body = null;
  try {
    res = await fetch(`/api/${ns}/${fn}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-flicky': '1' }, body: JSON.stringify({ args }) });
    body = await res.json();
  } catch (e) {
    throw new F.ApiError('unavailable', 'No connection to Flicky. Check your internet and try again.', { offline: !res });
  }
  if (!res.ok || body?.error) { const { code = 'unavailable', message, ...extra } = body?.error || {}; throw new F.ApiError(code, message, extra); }
  return body.data;
};

/* ---------- live rooms (WebSocket /live/ws) ----------
   live.join(id, { as }) and juniors.join(id) resolve to a room like the prototype's:
   { id, me, state, status, on('state' | 'event' | 'status', fn), send(cmd), leave(), observer?, listenOnly?, error? }.
   status: connecting -> online; reconnecting while the connection is down (it retries by itself); denied; closed. */
const wsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live/ws`;
const openRoom = (sessionId, { as } = {}, kind = 'live') => new Promise((resolve, reject) => {
  const subs = { state: new Set(), event: new Set(), status: new Set() };
  const emit = (k, v) => subs[k].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  const pending = new Map();
  let ws = null, view = null, status = 'connecting', closed = false, first = true, reqN = 0, beat = null, tries = 0;
  const setStatus = x => { if (x !== status) { status = x; emit('status', x); } };
  const fail = (code, message, extra) => new F.ApiError(code, message, extra || {});
  const room = {
    id: String(sessionId), me: null,
    get state() { return view; },
    get status() { return status; },
    on(kind2, fn) { subs[kind2].add(fn); if (kind2 === 'state' && view) fn(view); return () => subs[kind2].delete(fn); },
    send(cmd) {
      if (closed) return Promise.reject(fail('invalid', 'You left the session'));
      if (!ws || ws.readyState !== 1 || status === 'reconnecting') return Promise.reject(fail('unavailable', 'Reconnecting'));
      const req = ++reqN;
      return new Promise((res, rej) => {
        pending.set(req, { res, rej }); ws.send(JSON.stringify({ k: 'cmd', req, cmd }));
        setTimeout(() => { if (pending.has(req)) { pending.delete(req); rej(fail('unavailable', 'No answer from the room')); } }, 8000);
      });
    },
    leave() { if (closed) return; closed = true; clearInterval(beat); try { ws?.send('{"k":"bye"}'); ws?.close(1000); } catch (e) { /* gone */ } setStatus('closed'); },
  };
  const open = () => {
    ws = new WebSocket(wsUrl());
    ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ k: 'join', kind, sessionId: String(sessionId), as: as ?? null })); };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.k === 'joined') { room.me = m.me; if (m.observer) { room.observer = true; room.listenOnly = !!m.listenOnly; } if (first) { first = false; resolve(room); } }
      else if (m.k === 'error') { const er = fail(m.error?.code || 'invalid', m.error?.message, m.error?.extra); if (first) { first = false; closed = true; reject(er); } else { room.error = er; setStatus('denied'); room.leave(); } }
      else if (m.k === 'state') { view = m.view; setStatus('online'); emit('state', view); (m.events || []).forEach(ev => emit('event', ev)); }
      else if (m.k === 'event') emit('event', m.event);
      else if (m.k === 'status') setStatus(m.status);
      else if (m.k === 'ack') { const p = pending.get(m.req); if (!p) return; pending.delete(m.req); m.error ? p.rej(fail(m.error.code, m.error.message, m.error.extra)) : p.res(m.events); }
      else if (m.k === 'denied') { room.error = fail(m.error?.code || 'forbidden', m.error?.message, m.error?.extra); setStatus('denied'); room.leave(); }
    };
    ws.onclose = () => {
      clearInterval(beat);
      if (closed) return;
      if (first) { first = false; closed = true; reject(fail('unavailable', 'Could not reach the session. Check your connection.')); return; }
      setStatus('reconnecting');
      pending.forEach(p => p.rej(fail('unavailable', 'Reconnecting'))); pending.clear();
      setTimeout(() => { if (!closed) open(); }, Math.min(1000 * 2 ** tries++, 10000));
    };
    beat = setInterval(() => { if (ws.readyState === 1) ws.send('{"k":"beat"}'); }, 2000);
  };
  window.addEventListener('pagehide', () => room.leave());
  open();
});

/* Voice and video (Phase B4). The server checks who may connect and returns a LiveKit token for this one room; the
   browser joins the self-hosted LiveKit server with it. Microphone and camera start off. Nothing is recorded.
   Without a token (no LiveKit on this machine) the stand-in switches below connect to nothing. */
let lkLoad = null;
const loadLivekit = () => lkLoad || (lkLoad = new Promise((ok, no) => {
  if (window.LivekitClient) return ok(window.LivekitClient);
  const s = document.createElement('script'); s.src = '/vendor/livekit-client.js'; s.async = true;
  s.onload = () => ok(window.LivekitClient); s.onerror = () => { lkLoad = null; no(new F.ApiError('unavailable', 'Voice could not load')); };
  document.head.appendChild(s);
}));
const liveMedia = async info => {
  const LK = await loadLivekit();
  const room = new LK.Room({ adaptiveStream: true, dynacast: true });
  const subs = new Set(), sink = document.createElement('div'), videos = new Map();
  let speaking = new Set(), state = 'connecting';
  sink.hidden = true; sink.setAttribute('aria-hidden', 'true'); document.body.appendChild(sink);
  const me = () => room.localParticipant;
  const view = () => ({ mic: !!me()?.isMicrophoneEnabled, cam: !!me()?.isCameraEnabled, speaking: [...speaking], state });
  const emit = () => { const v = view(); subs.forEach(fn => { try { fn(v); } catch (e) { /* a listener failed */ } }); };
  const E = LK.RoomEvent;
  room.on(E.TrackSubscribed, (track, pub, p) => {
    if (track.kind === 'audio') sink.appendChild(track.attach());
    else if (track.kind === 'video') videos.set(p.identity, track);
    emit();
  });
  room.on(E.TrackUnsubscribed, (track, pub, p) => { track.detach().forEach(el => el.remove()); if (track.kind === 'video') videos.delete(p.identity); emit(); });
  room.on(E.ActiveSpeakersChanged, list => { speaking = new Set(list.map(p => p.identity)); emit(); });
  room.on(E.LocalTrackPublished, emit); room.on(E.LocalTrackUnpublished, emit);
  room.on(E.Reconnecting, () => { state = 'reconnecting'; emit(); });
  room.on(E.Reconnected, () => { state = 'connected'; emit(); });
  room.on(E.Disconnected, () => { state = 'gone'; emit(); });
  await room.connect(info.url, info.token, { autoSubscribe: true });
  state = 'connected';
  /* Browsers only play sound after a tap; the first tap anywhere starts it. */
  const unlock = () => room.startAudio().catch(() => {}); document.addEventListener('pointerdown', unlock, { once: true });
  return {
    available: !!info.available, listenOnly: !!info.listenOnly, live: true, identity: info.identity,
    get mic() { return !!me()?.isMicrophoneEnabled; }, get cam() { return !!me()?.isCameraEnabled; },
    get speaking() { return [...speaking]; }, get state() { return state; },
    async setMic(on) { if (info.listenOnly) throw new F.ApiError('forbidden'); await me().setMicrophoneEnabled(!!on); emit(); return !!me().isMicrophoneEnabled; },
    async setCam(on) { if (on && !info.available) throw new F.ApiError('unavailable'); await me().setCameraEnabled(!!on); emit(); return !!me().isCameraEnabled; },
    /* A participant's camera, attached to a <video> the app made (or null when their camera is off). */
    video(identity, el) { const t = identity === info.identity ? me()?.getTrackPublication(LK.Track.Source.Camera)?.track : videos.get(identity); if (!t) return null; t.attach(el); return el; },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    leave() { subs.clear(); document.removeEventListener('pointerdown', unlock); room.disconnect().catch(() => {}); sink.remove(); },
  };
};
const media = async (sessionId, opts) => {
  const info = await call('media', 'connect', opts ? [sessionId, opts] : [sessionId]);
  if (info?.token && info?.url) { try { return await liveMedia(info); } catch (e) { console.warn('Voice call failed; using the stand-in', e); } }
  const subs = new Set(); let mic = false, cam = false;
  const emit = () => subs.forEach(fn => fn({ mic, cam }));
  if (info?.listenOnly) return { available: false, listenOnly: true, mic: false, cam: false, setMic: () => Promise.reject(new F.ApiError('forbidden')), setCam: () => Promise.reject(new F.ApiError('forbidden')), on: () => () => {}, leave() {} };
  return {
    available: !!info?.available, get mic() { return mic; }, get cam() { return cam; },
    setMic(on) { mic = !!on; emit(); return Promise.resolve(mic); },
    setCam(on) { if (on && !info?.available) return Promise.reject(new F.ApiError('unavailable')); cam = !!on; emit(); return Promise.resolve(cam); },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    leave() { subs.clear(); mic = false; cam = false; },
  };
};

const LOCAL = { live: { join: (id, o) => openRoom(id, o, 'live') }, juniors: { join: id => openRoom(id, {}, 'junior') }, media: { connect: media } };
const ns2 = name => new Proxy({}, {
  get: (_, fn) => typeof fn !== 'string' || fn === 'then' ? undefined : LOCAL[name]?.[fn] || ((...args) => call(name, fn, args)),
});
const api = {};
for (const n of NAMESPACES) api[n] = ns2(n);
/* Any other namespace the apps use (highlights, cases, teens…) goes to the server too; the server decides what exists. */
const anyNs = new Proxy(api, { get: (t, n) => typeof n !== 'string' || n === 'then' || n.startsWith('__') ? t[n] : (t[n] = t[n] || ns2(n)) });
F.backend = 'server';
F.useAdapter(anyNs);
})();
