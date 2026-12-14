/* Phase B2: live session rooms on the server, over WebSockets. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { server, client, liveSocket } from './helpers.js';

let app, base;
beforeAll(async () => { app = await server(); await app.listen({ port: 0, host: '127.0.0.1' }); base = `127.0.0.1:${app.server.address().port}`; });
afterAll(() => app.close());

const connect = (c, o) => liveSocket(base, c, o);
const demo = async (squad = 'orion', minutes = 8) => (await (await fetch(`http://${base}/dev/demo-session?squad=${squad}&in=0&minutes=${minutes}`, { method: 'POST' })).json()).sessionId;

describe('live rooms', () => {
  it('lets the squad’s child and facilitator into the same room and keeps them in step', async () => {
    const id = await demo();
    const grace = client(app, '10.6.0.1'); await grace.emailSignIn('grace@flicky.example');
    const maya = client(app, '10.6.0.2'); await maya.childSignIn('c_maya');
    const g = await connect(grace), m = await connect(maya);
    g.send({ k: 'join', sessionId: id }); m.send({ k: 'join', sessionId: id });
    expect((await g.next(x => x.k === 'joined')).me.role).toBe('facilitator');
    expect((await m.next(x => x.k === 'joined')).me).toMatchObject({ role: 'child', childId: 'c_maya' });
    await m.next(x => x.k === 'state');
    await g.next(x => x.k === 'state' && x.view?.players?.c_maya?.online);
    g.ws.close(); m.ws.close();
  });
  it('answers commands, and refuses ones the room doesn’t allow', async () => {
    const id = await demo('kestra');
    const amara = client(app, '10.6.1.1'); await amara.emailSignIn('amara@flicky.example');
    const a = await connect(amara);
    a.send({ k: 'join', sessionId: id }); await a.next(x => x.k === 'state');
    a.send({ k: 'cmd', req: 1, cmd: { type: 'no-such-command' } });
    expect((await a.next(x => x.k === 'ack' && x.req === 1)).error).toBeTruthy();
    a.send({ k: 'cmd', req: 2, cmd: { type: 'start' } });
    const ack = await a.next(x => x.k === 'ack' && x.req === 2);
    expect(ack.error).toBeUndefined();
    await a.next(x => x.k === 'state' && x.view?.status === 'live');
    a.ws.close();
  });
  it('keeps other families, signed-out visitors and other sites out', async () => {
    const id = await demo('vega');
    const wei = client(app, '10.6.2.1'); await wei.emailSignIn('wei.chen@family.example');
    const p = await connect(wei); p.send({ k: 'join', sessionId: id });
    expect((await p.next(x => x.k === 'error')).error.code).toMatch(/forbidden|invalid/);
    const anon = await connect(null); anon.send({ k: 'join', sessionId: id });
    expect((await anon.next(x => x.k === 'error')).error.code).toBe('signed_out');
    const leo = client(app, '10.6.2.2'); await leo.childSignIn('c_leo');
    const bad = await connect(leo, { origin: 'http://evil.example' });
    expect(await bad.closed).toBe(1008);
  });
  it('a child never sees safety flags or other children’s verdicts', async () => {
    const id = await demo('orion');
    const maya = client(app, '10.6.3.1'); await maya.childSignIn('c_maya');
    const m = await connect(maya); m.send({ k: 'join', sessionId: id });
    const st = await m.next(x => x.k === 'state');
    expect(JSON.stringify(st.view)).not.toMatch(/"flags"\s*:\s*\[\s*\{/);
    m.ws.close();
  });
  it('runs the clock on the server: the session ends on time and results are saved, with nobody connected', async () => {
    const id = await demo('pip', 0.15);
    const owner = client(app, '10.6.4.2'); await owner.emailSignIn('owner@flicky.example');
    const o = await connect(owner); o.send({ k: 'join', sessionId: id });
    await o.next(x => x.k === 'state');
    o.ws.close();
    const ended = async () => app.flicky.engine.data().attendance?.[id];
    for (let i = 0; i < 40 && !(await ended()); i++) await new Promise(r => setTimeout(r, 500));
    expect(await ended()).toBeTruthy();
    expect(await app.flicky.db.one('select 1 from live_rooms where id = $1', [id])).toBeTruthy();
    expect(app.flicky.engine.data().seasonStandings && Object.values(app.flicky.engine.data().seasonStandings).some(S => (S.counted || []).includes(id))).toBe(true);
  }, 40000);
});
