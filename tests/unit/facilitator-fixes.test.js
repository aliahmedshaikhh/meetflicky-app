/* Final-review fixes in the facilitator app, checked on the rendered screens (jsdom):
   P12 no dangling "Sunday ·", P4 "voice (video coming)", C8 the dialog keeps focus and gives it back,
   C2 a safety report being written survives the end of the session, C7 the junior seed record's shape. */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const html = readFileSync(resolve(root, 'facilitator/index.html'), 'utf8');
const body = html.match(/<body>([\s\S]*?)<script/)[1];
const MOCK = ['js/flicky/i18n.js', 'js/flicky/api.js', 'mock/seed.js', 'mock/adapter.js', 'mock/live-engine.js', 'mock/live.js', 'mock/facilitator.js'];
const APP = ['student/flick-art.js', ...['assist', 'rounds', 'summary', 'supervise', 'training', 'junior'].map(p => `facilitator/parts/${p}.js`), 'facilitator/facilitator.js'];
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await tick(); } };

async function open(hash = '#today', before) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${body}</body></html>`, { url: `http://localhost/facilitator/${hash}`, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, run = f => w.eval(readFileSync(resolve(root, f), 'utf8'));
  w.scrollTo = () => {}; w.__errs = []; w.addEventListener('error', e => w.__errs.push(e.message)); w.console.error = (...a) => w.__errs.push(a.map(String).join(' '));
  MOCK.forEach(run);
  const F = w.Flicky; F.mock.reset();
  await F.api.auth.mockAs('facilitator');
  if (before) await before(F, w);
  /* a test part, like facilitator/parts/*.js: it gets the app's helpers and state (X) */
  (F.facParts = F.facParts || []).push(X => { w.__X = X; });
  APP.forEach(run);
  await until(() => w.document.querySelector('#view h1'));
  return { w, F, $: s => w.document.querySelector(s), $$: s => [...w.document.querySelectorAll(s)] };
}

describe('facilitator: Today', () => {
  it('a session with no question yet shows no dangling “·” (P12), and plans say video is coming (P4)', async () => {
    const { w, F, $$ } = await open('#today', F => {
      const real = F.api.facilitator.today;
      F.api.facilitator.today = async () => { const t = await real(); t.sessions.forEach(s => { s.question = ''; }); if (t.next) t.next.mode = 'video'; return t; };
    });
    const lines = $$('.sess .who small').map(x => x.textContent.trim());
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).not.toMatch(/·\s*$/);
    if (w.document.querySelector('.next-l p')) expect(w.document.querySelector('.next-l p').textContent).toContain(F.config.features.video ? 'voice + video' : 'voice (video coming)');
  });
});

describe('facilitator: dialogs (C8)', () => {
  it('Tab stays inside the dialog, and closing gives focus back to the button that opened it', async () => {
    const { w, $, $$ } = await open('#schedule');
    await until(() => $('[data-act="avail"]'));
    const opener = $('[data-act="avail"]'); opener.focus(); opener.click();
    await until(() => !$('.modal').hidden);
    const inside = $$('.modal-box button, .modal-box input');
    const last = inside.at(-1); last.focus();
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(w.document.activeElement).toBe(inside[0]);
    inside[0].focus();
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    expect(w.document.activeElement).toBe(last);
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect($('.modal').hidden).toBe(true);
    expect(w.document.activeElement.dataset.act).toBe('avail');
  });
});

describe('facilitator: safety report and the end of a session (C2)', () => {
  it('ending the session while a report is being written keeps the draft and stays on the report', async () => {
    const { w, $ } = await open('#today', F => { F.mock.demoSession('orion', { inMinutes: 0, minutes: 8 }); });
    const btn = await until(() => $('[data-act="open"]:not([disabled])'));
    const id = btn.dataset.session; btn.click();
    await until(() => w.location.hash === '#live' && $('.console'));
    $('[data-act="flag-new"]').click();
    await until(() => w.location.hash === '#safety' && $('.safety .pick-k'));
    $('.safety .pick-k').click(); await tick();
    $('[data-act="s-next"]').click(); await tick();
    $('[data-act="s-cat"]').click(); await tick();
    $('[data-act="s-next"]').click(); await tick();
    const ta = await until(() => $('textarea[data-in="said"]'));
    ta.value = 'one child called another child’s reason stupid twice';
    ta.dispatchEvent(new w.Event('input', { bubbles: true }));
    /* the room ends from elsewhere (time is up, or another console) */
    expect(id).toBeTruthy();
    const sent = await w.__X.S.room.send({ type: 'end' }).then(() => true, e => e.message);
    expect(sent).toBe(true);
    await until(() => $('.safety .conn'), 6000);
    await tick(800);
    expect(w.location.hash).toBe('#safety');
    expect($('textarea[data-in="said"]').value).toBe('one child called another child’s reason stupid twice');
    /* leaving and coming back to the report keeps it too */
    w.location.hash = '#today'; await until(() => $('.today-grid'));
    w.location.hash = '#safety'; await until(() => $('textarea[data-in="said"]'));
    expect($('textarea[data-in="said"]').value).toContain('stupid twice');
  }, 20000);
});

describe('facilitator: the assistant holds back (P10)', () => {
  it('no floor or spotlight for a child with an open flag or a hidden line this session', async () => {
    const { w } = await open('#today');
    const X = w.__X, st = { flags: [{ id: 'f1', childId: 'c_a', status: 'open' }, { id: 'f2', childId: 'c_c', status: 'seen' }], feed: [{ id: 'l1', childId: 'c_b', hidden: true, kind: 'reason' }, { id: 'l2', childId: 'c_c', kind: 'reason' }] };
    expect(X.heldBack(st, 'c_a')).toBe(true);    // open flag
    expect(X.heldBack(st, 'c_b')).toBe(true);    // hidden line
    expect(X.heldBack(st, 'c_c')).toBe(false);   // a flag already seen, nothing hidden
    /* the assistant's card never offers them the floor (quiet) or a spotlight */
    X.S.rs = { status: 'live', round: 1, faceoff: null, players: { c_a: { id: 'c_a', firstName: 'Hugo', online: true }, c_c: { id: 'c_c', firstName: 'Ana', online: true } }, flags: st.flags, feed: [{ id: 'l3', childId: 'c_a', kind: 'reason', text: 'x' }, ...st.feed] };
    X.S.room = { id: 'r', status: 'online' }; X.S.skip = new Set();
    X.S.assist = { suggestions: [{ id: 'q1', type: 'quiet', childId: 'c_a', minutes: 2 }, { id: 's1', type: 'spotlight', childId: 'c_a', feedId: 'l3', why: 'example' }], junior: [] };
    const card = X.hooks.sugCard(X.S.rs, X.liveSuggestions(X.S.rs));
    expect(card).not.toContain('Hugo');
    X.S.assist.suggestions.push({ id: 'q2', type: 'quiet', childId: 'c_c', minutes: 2 });
    expect(X.hooks.sugCard(X.S.rs, X.liveSuggestions(X.S.rs))).toContain('Ana');
    X.S.room = null; X.S.rs = null;
  });
});

describe('junior applications (C7)', () => {
  it('the seed record has the same shape as juniors.apply writes, in an array', async () => {
    const { F } = await open('#today');
    const a = F.mock.db().juniorApplications;
    expect(Array.isArray(a)).toBe(true);
    const r = a.find(x => x.id === 'ja_seed1');
    expect(Object.keys(r)).toEqual(expect.arrayContaining(['id', 'childId', 'familyId', 'why', 'strengths', 'languages', 'parentApproval', 'staff', 'status']));
    expect(r.staff).toMatchObject({ status: 'approved', by: 'u_prog' });
    expect(Object.keys(r.staff)).toEqual(['status', 'at', 'by', 'note']);
    expect(r.status).toBe('approved');
  });
});
