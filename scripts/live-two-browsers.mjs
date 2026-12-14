/* Phase B2 check: a facilitator and a child, in two separate browsers, share one live room on the server.
   Phase B4: with the local LiveKit server on (npm run livekit), both also join the session's voice call (fake
   microphones), and the facilitator's microphone is switched on.
   Run with the server on (npm start). node scripts/live-two-browsers.mjs [base] */
import { chromium } from 'playwright';
import { RoomServiceClient } from 'livekit-server-sdk';
import { env } from '../server/lib/env.js';
const BASE = process.argv[2] || 'http://localhost:5320';
const H = { 'x-flicky': '1', 'content-type': 'application/json' };
const api = async (ctx, name, ...args) => { const [n, f] = name.split('.'); const r = await ctx.request.post(`${BASE}/api/${n}/${f}`, { headers: H, data: { args } }); const b = await r.json(); if (b.error) throw new Error(`${name}: ${b.error.code}`); return b.data; };
const out = '/private/tmp/claude-501/s/560141881545/scratchpad';

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const id = (await (await fetch(`${BASE}/dev/demo-session?squad=orion&in=0&minutes=8`, { method: 'POST' })).json()).sessionId;
console.log('session', id);

/* the facilitator: email link, then the code from the authenticator */
const fac = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['microphone', 'camera'] });
await api(fac, 'auth.emailLink', 'grace@flicky.example');
const mail = await (await fetch(`${BASE}/dev/outbox/latest?to=grace%40flicky.example`)).json();
const r = await api(fac, 'auth.verifyLink', new URL(mail.link).searchParams.get('link'));
const code = (await (await fetch(`${BASE}/dev/totp?email=grace%40flicky.example`)).json()).code;
await api(fac, 'auth.verify2fa', r.challenge, code);
/* the child, in a different browser: family code */
const kid = await browser.newContext({ viewport: { width: 1100, height: 800 }, permissions: ['microphone', 'camera'] });
await api(kid, 'auth.childSignIn', '246810', 'c_maya');

const errs = [];
const fp = await fac.newPage(), kp = await kid.newPage();
for (const [p, who] of [[fp, 'facilitator'], [kp, 'child']]) { p.on('pageerror', e => errs.push(`${who}: ${e.message}`)); p.on('console', m => m.type() === 'error' && errs.push(`${who} console: ${m.text()}`)); p.on('response', async res => { if (res.status() >= 500) errs.push(`${who} ${res.status()} ${res.url()} ${(await res.text().catch(() => '')).slice(0, 200)}`); }); }
await fp.goto(`${BASE}/facilitator/`); await fp.waitForSelector(`[data-act="open"][data-session="${id}"]`, { timeout: 15000 });
await fp.click(`[data-act="open"][data-session="${id}"]`);
await kp.goto(`${BASE}/ladder/?session=${encodeURIComponent(id)}`);
await kp.waitForTimeout(4000);
const kidState = await kp.evaluate(() => document.body.innerText.slice(0, 400));
const facSeesMaya = await fp.evaluate(() => /Maya/.test(document.body.innerText));
console.log('facilitator sees Maya:', facSeesMaya);
await fp.screenshot({ path: `${out}/b2-fac.png` }); await kp.screenshot({ path: `${out}/b2-kid.png` });

/* the facilitator starts the session; the child's browser must follow */
const startBtn = await fp.$('[data-act="startSession"]');
if (startBtn) await startBtn.click();
await kp.waitForTimeout(4000);
const kidAfter = await kp.evaluate(() => document.body.innerText.slice(0, 300));
await fp.screenshot({ path: `${out}/b2-fac2.png` }); await kp.screenshot({ path: `${out}/b2-kid2.png` });
console.log('start button found:', !!startBtn);
console.log('child before:', kidState.replace(/\s+/g, ' ').slice(0, 200));
console.log('child after:', kidAfter.replace(/\s+/g, ' ').slice(0, 200));
/* Phase B4: the voice call */
const micBtn = await fp.waitForSelector('[data-act="my-mic"]:not([disabled])', { timeout: 15000 }).catch(() => null);
if (micBtn) { await micBtn.click(); await fp.waitForTimeout(2500); }
const SOURCE = { 1: 'camera', 2: 'microphone' };
try {
  const rs = new RoomServiceClient(env.livekit.url.replace(/^ws/, 'http'), env.livekit.key, env.livekit.secret);
  const ps = await rs.listParticipants(id);
  console.log('in the voice call:', ps.map(p => `${p.name} (${p.identity}) tracks=${p.tracks.map(t => SOURCE[t.source] || t.source).join(',') || 'none'}`));
} catch (e) { console.log('voice call: LiveKit not reachable', e.message); }
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
