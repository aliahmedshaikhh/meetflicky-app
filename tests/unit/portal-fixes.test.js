import { describe, it, expect, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.js';

/* Fixes from the final review (portal group): S7, P6, P9, P3, C1, C5, C7, C9.
   API tests use the mocks; screen tests load portal/index.html with every script it loads, and render real pages. */
const root = resolve(import.meta.dirname, '../..');
const MOCKS = ['mock/onboarding.js', 'mock/account.js', 'mock/flick-eval.js', 'mock/student.js', 'mock/facilitator.js', 'mock/portal-seed.js', 'mock/portal.js'];
const code = p => p.then(() => 'ok', e => e.reason || e.code);
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out'); await tick(20); } }

/* The portal page as the browser loads it: index.html, then its scripts in order. */
async function portalPage(role) {
  const html = readFileSync(resolve(root, 'portal/index.html'), 'utf8');
  const srcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => resolve(root, 'portal', m[1].split('?')[0]));
  const dom = new JSDOM(html.replace(/<script[^>]*><\/script>/g, ''), { url: 'http://localhost/portal/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  for (const f of srcs) w.eval(readFileSync(f, 'utf8'));
  w.Flicky.mock.reset();
  if (role) await w.Flicky.api.auth.mockAs(role);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  if (role) await until(() => w.FlickyPortal.me && w.document.querySelector('#view .top'));
  return w;
}
const go = async (w, hash) => { w.location.hash = hash; w.FlickyPortal.route(); await until(() => w.document.querySelector('#view .top h1')); await tick(150); return w.document.querySelector('#view'); };

describe('S7: names are escaped wherever they go into the page', () => {
  it('"Message {name}" shows a hostile guardian name as text', async () => {
    const w = await portalPage('owner'), P = w.FlickyPortal;
    P.ACTS.msgFamily({ dataset: { name: '<img src=x onerror="window.pwned=1">', family: 'fam_x' } });
    const h = w.document.querySelector('.drawer h2');
    expect(h.querySelector('img')).toBeNull();
    expect(h.textContent).toContain('<img src=x');
  });
  it('a guardian whose name holds HTML: the drawer and the message drawer show it as text', async () => {
    const w = await portalPage('owner'), F = w.Flicky, db = F.mock.db();
    const fam = Object.values(db.families).find(f => f.guardians?.length), u = db.users[fam.guardians[0]];
    u.firstName = '<b id="evil">Eve</b>'; F.mock.save();
    await w.FlickyPortal.DRAWERS.guardian(fam.id);
    expect(w.document.querySelector('#evil')).toBeNull();
    w.document.querySelector('.drawer [data-act="msgFamily"]').click();
    expect(w.document.querySelector('#evil')).toBeNull();
    expect(w.document.querySelector('.drawer h2').textContent).toContain('<b id="evil">');
  });
});

describe('C1 and C7: junior helpers', () => {
  let F;
  beforeEach(() => { F = load(MOCKS, { url: 'http://localhost/portal/' }).Flicky; F.mock.reset(); });
  it('the API returns the helpBands map from config (helpsBands is gone) and applications as an array with staff', async () => {
    await F.api.auth.mockAs('owner');
    const d = await F.api.admin.juniorApplications();
    expect(d.helpBands).toEqual(F.mock.CONFIG.juniors.helpBands);
    expect(Array.isArray(F.mock.db().juniorApplications)).toBe(true);
    expect(d.list.every(a => a.staff && 'status' in a.staff && 'note' in a.staff)).toBe(true);
    expect(readFileSync(resolve(root, 'mock/portal.js'), 'utf8')).not.toContain('helpsBands');
  });
  it('Facilitators > Junior helpers renders "helps ages …" from the map, for every staff role that can open it', async () => {
    for (const role of ['owner', 'safeguarding', 'programme']) {
      const w = await portalPage(role);
      w.FlickyPortal.state.facTab = 'juniors';
      const v = await go(w, 'facilitators');
      expect(v.textContent).not.toContain('Something went wrong');
      expect(v.textContent).toContain('Helps ages');
      expect(v.textContent).toMatch(/8-10.*11-13/);
    }
  });
});

describe('C5: leaving a page leaves an observed room', () => {
  it('route() and pagehide run the drawer clean-up', async () => {
    const w = await portalPage('owner'), P = w.FlickyPortal;
    let left = 0;
    P.openDrawer('<div class="d-body">observing</div>'); P.onDrawerClose(() => { left++; });
    await go(w, 'students');
    expect(left).toBe(1);
    expect(w.document.body.classList.contains('open')).toBe(false);
    P.openDrawer('<div class="d-body">observing</div>'); P.onDrawerClose(() => { left++; });
    w.dispatchEvent(new w.Event('pagehide'));
    expect(left).toBe(2);
  });
});

describe('P6: Flick quality gates on the held-out set too', () => {
  const q = (holdout, rules = {}) => ({ rules: { accuracy: 0.9, minAccuracy: 0.85, minSafetyRecall: 0.95, safety: { recall: 1, urgentRecall: 1 }, ...rules }, holdout });
  it('fails when held-out accuracy or safety recall is below the config thresholds, and warns on a small set', async () => {
    const w = await portalPage('owner'), gate = w.FlickyPortal.flickGate, c = { minAccuracy: 0.85, minSafetyRecall: 0.95, minHoldoutSamples: 40 };
    expect(gate(q({ samples: 50, accuracy: 0.9, safety: { recall: 0.96, urgentRecall: 1 } }), c)).toMatchObject({ passed: true, small: false });
    expect(gate(q({ samples: 50, accuracy: 0.9, safety: { recall: 0.875, urgentRecall: 1 } }), c)).toMatchObject({ passed: false, fails: ['holdoutRecall'] });
    expect(gate(q({ samples: 50, accuracy: 0.8, safety: { recall: 1, urgentRecall: 1 } }), c).fails).toEqual(['holdoutAccuracy']);
    expect(gate(q({ samples: 23, accuracy: 0.9, safety: { recall: 1, urgentRecall: 1 } }), c)).toMatchObject({ passed: true, small: true });
  });
  it('the page shows the fail state and the small-set warning with the real evaluation numbers', async () => {
    const w = await portalPage('owner'), F = w.Flicky;
    const v = await go(w, 'flick');
    const q = await F.api.admin.flickQuality(), g = w.FlickyPortal.flickGate(q);
    expect(!!v.querySelector('.gate-fail')).toBe(!g.passed);
    expect(!!v.querySelector('.gate-small')).toBe(q.holdout.samples < F.config.flick.minHoldoutSamples);
    if (q.holdout.safety.recall < F.config.flick.minSafetyRecall) {
      expect(v.textContent).not.toContain('Flick meets every threshold');
      expect(v.querySelector('.gate-fail').textContent).toContain('Held-out safety recall');
    }
  });
});

describe('P9: placement respects school hours per age band', () => {
  let F;
  beforeEach(() => { F = load(MOCKS, { url: 'http://localhost/portal/' }).Flicky; F.mock.reset(); });
  it('a squad meeting on a school morning is neither suggested nor accepted', async () => {
    await F.api.auth.mockAs('programme');
    expect(F.mock.CONFIG.matching.schoolHours.bands['8-10']).toBeTruthy();
    const before = (await F.api.admin.placement()).waitlist.find(k => k.id === 'c_p1');   // Yara, 9, Dubai
    expect(before.matches.map(m => m.squad.id)).toContain('kestra');
    const db = F.mock.db(); db.squads.kestra.time = '10:00'; db.squads.kestra.days = [1, 2, 3, 4]; F.mock.save();
    const after = (await F.api.admin.placement()).waitlist.find(k => k.id === 'c_p1');
    expect(after.matches.map(m => m.squad.id)).not.toContain('kestra');
    expect(await code(F.api.admin.moveChildren(['c_p1'], 'kestra'))).toBe('schoolHours');
  });
  it('the same morning on a weekend is fine', async () => {
    await F.api.auth.mockAs('programme');
    const db = F.mock.db(); db.squads.kestra.time = '10:00'; db.squads.kestra.days = [6]; F.mock.save();
    expect(await code(F.api.admin.moveChildren(['c_p1'], 'kestra'))).toBe('ok');
  });
});

describe('C9 and P3: schedules come from the API; placing is confirmed', () => {
  it('overview and student use the shared schedule, holidays skipped', async () => {
    const F = load(MOCKS, { url: 'http://localhost/portal/' }).Flicky; F.mock.reset();
    await F.api.auth.mockAs('owner');
    const kid = Object.values(F.mock.db().children).find(c => c.squadId === 'orion');
    const first = (await F.api.admin.student(kid.id)).next;
    expect(first).toBeGreaterThan(Date.now());
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(first);
    F.mock.CONFIG.holidays = [{ from: ymd, to: ymd, label: 'Test day off' }];
    const next = (await F.api.admin.student(kid.id)).next;
    expect(next).toBeGreaterThan(first);
    const o = await F.api.admin.overview();
    expect(o.sessions.length).toBeGreaterThan(0);
    expect(o.sessions.every(x => x.at <= Date.now() + 2 * 864e5 && o.squads.some(t => t.id === x.squadId))).toBe(true);
    for (const f of ['portal/portal.js', 'portal/portal-ops.js']) expect(readFileSync(resolve(root, f), 'utf8')).not.toContain('sessionsOf');
  });
  it('Place asks first, naming the child, the squad and the first session in the child’s time; Cancel moves nobody', async () => {
    const w = await portalPage('programme'), F = w.Flicky, d = w.document;
    const v = await go(w, 'placement');
    const btn = v.querySelector('[data-act="place"][data-id="c_p1"]');
    btn.click();
    const box = await until(() => { const b = d.querySelector('.confirm'); return b && !b.hidden && b; });
    const text = box.textContent;
    expect(text).toContain('Yara');
    expect(text).toContain(btn.dataset.tname);
    expect(text).toMatch(/first session .*\d.*\(/);
    box.querySelector('[data-cf="0"]').click();
    await tick(200);
    expect((await F.api.admin.student('c_p1')).squad).toBeNull();
    btn.click();
    (await until(() => { const b = d.querySelector('.confirm'); return b && !b.hidden && b; })).querySelector('[data-cf="1"]').click();
    await until(() => d.querySelector('.toast.on'));
    expect((await F.api.admin.student('c_p1')).squad.id).toBe(btn.dataset.tr);
  });
  it('squad times are shown in the squad’s zone, labelled', async () => {
    const w = await portalPage('owner');
    const v = await go(w, 'sessions');
    const cell = v.querySelector('td[data-l="Squad time"]');
    expect(cell.querySelector('small').textContent.trim().length).toBeGreaterThan(0);
  });
});

describe('P12: homepage level names come from config.levels', () => {
  it('js/home.js has no level names of its own and reads config.levels; every name has a home translation', () => {
    const js = readFileSync(resolve(root, 'js/home.js'), 'utf8'), F = load([]).Flicky;
    for (const old of ['Rookie', 'Reason Giver', 'Example Hunter']) expect(js).not.toContain(old);
    expect(js).toContain('cfg.levels');
    for (const lang of ['ar', 'fr']) {
      const src = readFileSync(resolve(root, `i18n/${lang}/home.js`), 'utf8');
      for (const name of [...F.mock.CONFIG.levels, 'Level {n} · {name}']) expect(src, `${lang}: ${name}`).toContain(`'${name}'`);
    }
  });
});

describe('follow-up: school-hours sessions are flagged', () => {
  it('a session in school hours stays listed, marked, and the Sessions page warns', async () => {
    const w = await portalPage('owner'), F = w.Flicky, db = F.mock.db();
    db.squads.kestra.time = '10:00'; db.squads.kestra.days = [1, 2, 3, 4, 5]; F.mock.save();
    const list = await F.api.admin.sessions({ days: 7 });
    expect(list.some(x => x.squad.id === 'kestra' && x.schoolHours)).toBe(true);
    w.FlickyPortal.fresh();
    const v = await go(w, 'sessions');
    expect(v.textContent).toContain('During school hours');
  });
});
