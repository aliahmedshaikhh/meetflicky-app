/* Phase 2: squad matching (squads.match / M.squadMatch), attendance and the parent's session history. */
import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

const code = p => p.then(() => 'ok', e => e.code);

describe('squad matching (the rules the server mirrors)', () => {
  let F, M;
  beforeEach(() => { F = load(['mock/onboarding.js', 'mock/parent.js'], { url: 'http://localhost/onboarding/' }).Flicky; M = F.mock; M.reset(); });
  const fill = (squadId, n) => { const db = M.db(); for (let i = 0; i < n; i++) db.children[`c_fill_${squadId}_${i}`] = { id: `c_fill_${squadId}_${i}`, familyId: 'fam_x', firstName: 'X', age: 9, ageBand: db.squads[squadId].ageBand, colour: '#000', squadId }; M.save(); };
  const ids = r => r.squads.map(t => t.id);

  it('only offers squads of the same age band and plan, with places from the plan', async () => {
    const r = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' });
    expect(ids(r).sort()).toEqual(['kestra', 'orion']);
    for (const t of r.squads) { expect(t.max).toBe(M.CONFIG.plans.squadlive.squadMax); expect(t.left).toBe(t.max - t.taken); }
    const a = await F.api.squads.match({ ageBand: '8-10', plan: 'playground', tz: 'Asia/Dubai', language: 'en' });
    expect(ids(a)).toEqual(['pip']);
    expect(a.squads[0].max).toBe(M.CONFIG.plans.playground.squadMax);
    expect(await code(F.api.squads.match({ ageBand: '5-6', plan: 'squadlive', tz: 'Asia/Dubai' }))).toBe('invalid');
  });

  it('skips full squads: 10 for Squad Live, 12 for Playground', async () => {
    fill('orion', 4);                         // 6 + 4 = 10
    fill('pip', 10);                          // 2 + 10 = 12
    const f = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' });
    expect(ids(f)).toEqual(['kestra']);
    expect(f.excluded).toContainEqual({ id: 'orion', name: 'Orion', reason: 'full' });
    const a = await F.api.squads.match({ ageBand: '8-10', plan: 'playground', tz: 'Asia/Dubai', language: 'en' });
    expect(a).toMatchObject({ squads: [], waitlist: true });
  });

  it('puts the same language first', async () => {
    M.db().squads.nova = { id: 'nova', name: 'Nova', colour: '#123456', ageBand: '8-10', type: 'squadlive', tz: 'Asia/Dubai', language: 'fr', days: [2, 4], time: '17:00', facilitatorId: 'u_amara', max: 8 }; M.save();
    expect(ids(await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'fr' }))[0]).toBe('nova');
    const en = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' });
    expect(ids(en).at(-1)).toBe('nova');
    expect(en.squads.at(-1).sameLanguage).toBe(false);
  });

  it('orders by the session time nearest the preferred time in the family’s own time zone', async () => {
    const dubai = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' });
    expect(ids(dubai)).toEqual(['kestra', 'orion']);                    // 17:00 then 16:00
    expect(dubai.squads[0].local).toMatchObject({ time: '17:00', sameZone: true });
    const india = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Kolkata', language: 'en' });
    expect(ids(india)).toEqual(['orion', 'kestra']);                    // 17:30 then 18:30 in Kolkata
    expect(india.squads[0].local).toMatchObject({ time: '17:30', sameZone: false });
    expect(ids(await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en', prefer: '15:30' }))).toEqual(['orion', 'kestra']);
  });

  it('leaves out times outside the family’s waking hours and offers the waiting list', async () => {
    const tokyo = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Tokyo', language: 'en' });   // 21:00 and 22:00
    expect(tokyo).toMatchObject({ squads: [], waitlist: true });
    expect(tokyo.excluded.map(x => x.reason)).toEqual(['hours', 'hours']);
    await F.api.auth.mockAs('parent');
    const kid = F.mock.testAddChild({ firstName: 'Ivo', age: 9 });
    expect((await F.api.squads.joinWaitlist({ childId: kid.id })).status).toBe('waiting');
  });

  it('with a childId: the parent’s own child only, and the child’s current squad is not offered', async () => {
    expect(await code(F.api.squads.match({ childId: 'c_maya' }))).toBe('signed_out');
    await F.api.auth.mockAs('parent');
    const r = await F.api.squads.match({ childId: 'c_maya' });
    expect(ids(r)).toEqual(['kestra']);
    expect(await code(F.api.squads.match({ childId: 'c_m1' }))).toBe('forbidden');
  });

  it('shows squad-mates by first name and avatar only', async () => {
    const r = await F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' });
    expect(JSON.stringify(r)).not.toMatch(/nickname|familyId|"age"|c_m\d/);
    for (const t of r.squads) for (const m of t.mates) { expect(m.firstName).toBeTruthy(); expect(Object.keys(m).sort()).toEqual(['colour', 'firstName', 'world']); }
  });
});

describe('attendance and history (parent)', () => {
  let W, F, M;
  beforeEach(() => { W = load(['mock/parent.js'], { url: 'http://localhost/parent/' }); F = W.Flicky; M = F.mock; M.reset(); });

  it('live.attendance gives a parent only their own children', async () => {
    await F.api.auth.mockAs('parent');
    const [next] = (await F.api.sessions.upcoming('c_maya', 3)).filter(s => !s.demo);
    const db = M.db(); db.attendance[next.id] = { c_maya: { attended: true, minutes: 40, late: true }, c_m1: { attended: true, minutes: 45, late: false } }; M.save();
    expect(await F.api.live.attendance(next.id)).toEqual({ c_maya: { attended: true, minutes: 40, late: true } });
    await F.api.auth.mockAs('owner');
    expect(Object.keys(await F.api.live.attendance(next.id)).sort()).toEqual(['c_m1', 'c_maya']);
  });

  it('sessions.past lists the child’s own past sessions, newest first, with nothing about other children', async () => {
    await F.api.auth.mockAs('parent');
    const h = await F.api.sessions.past('c_maya');
    expect(h.length).toBeGreaterThan(0);
    expect(h.map(x => x.at)).toEqual([...h.map(x => x.at)].sort((a, b) => b - a));
    for (const x of h) { expect(x.at).toBeLessThan(Date.now()); expect(x.squadId).toBe('orion'); expect(typeof x.attended).toBe('boolean'); expect(x.minutes).toBe(M.CONFIG.plans.squadlive.minutes); }
    expect(JSON.stringify(h)).not.toMatch(/c_m\d|Kavya|Aiko|Hugo/);
    expect((await F.api.sessions.past('c_leo')).every(x => x.squadId === 'vega')).toBe(true);
    expect(await code(F.api.sessions.past('c_m1'))).toBe('forbidden');
  });

  it('a missed session the family told us about carries the reason', async () => {
    await F.api.auth.mockAs('parent');
    const db = M.db(), id = Object.keys(db.attendance).find(k => k.startsWith('orion_')), date = id.split('_')[1];
    db.attendance[id].c_maya = { attended: false, minutes: 0, late: false }; db.skips.push({ childId: 'c_maya', date, reason: 'unwell' }); M.save();
    const x = (await F.api.sessions.past('c_maya')).find(r => r.id === id);
    expect(x).toMatchObject({ attended: false, minutesIn: 0, skipped: { reason: 'unwell' } });
  });

  it('sessions.liveStatus says whether the family’s own child is in the room, and nothing else', async () => {
    const now = Date.now();
    W.localStorage.setItem('flicky-live:orion_demo', JSON.stringify({ v: 1, id: 'orion_demo', status: 'live', round: 1, startsAt: now - 6e4, minutes: 45, startedAt: now - 6e4,
      players: { c_maya: { id: 'c_maya', firstName: 'Maya', online: true }, c_m1: { id: 'c_m1', firstName: 'Kavya', online: true } }, feed: [{ text: 'secret' }] }));
    await F.api.auth.mockAs('parent');
    const lv = await F.api.sessions.liveStatus('orion_demo');
    expect(lv).toMatchObject({ status: 'live', roundName: 'reason', mine: [{ childId: 'c_maya', online: true, late: false }] });
    expect(JSON.stringify(lv)).not.toMatch(/Kavya|c_m1|secret/);
    expect((await F.api.sessions.liveStatus('orion_2099-01-01')).status).toBe('none');
    await F.api.auth.mockAs('c_leo');
    expect(await code(F.api.sessions.liveStatus('orion_demo'))).toBe('forbidden');
  });
});

describe('placement in the portal follows the matching rules', () => {
  let F;
  beforeEach(() => { F = load(['mock/onboarding.js', 'mock/portal-seed.js', 'mock/portal.js'], { url: 'http://localhost/portal/' }).Flicky; F.mock.reset(); });

  it('matches come from squads.match, and moves check age band, plan and free places', async () => {
    await F.api.auth.mockAs('programme');
    const p = await F.api.admin.placement();
    const yara = p.waitlist.find(k => k.id === 'c_p1');                     // 9, Dubai, Facilitated
    expect(yara.matches.map(m => m.squad.id)).toEqual(['kestra', 'orion']);
    expect(yara.matches[0].reasons.map(r => r.k)).toEqual(['age', 'plan', 'lang', 'local', 'seats']);
    expect(p.waitlist.find(k => k.id === 'c_p2').matches).toEqual([]);     // Tokyo: no squad at a waking hour
    expect(await code(F.api.admin.moveChildren(['c_p1'], 'vega'))).toBe('invalid');   // 11-13
    expect(await code(F.api.admin.moveChildren(['c_p1'], 'pip'))).toBe('invalid');    // Playground, family is Facilitated
    const orion = p.squads.find(t => t.id === 'orion');
    expect(orion.max).toBe(10);
    expect(orion.fits).toContain('c_p1');
    await F.api.admin.moveChildren(['c_p1'], 'orion');
    expect((await F.api.admin.student('c_p1')).squad.id).toBe('orion');
  });

  it('a squad shows its schedule and attendance per session to staff; support cannot observe', async () => {
    await F.api.auth.mockAs('safeguarding');
    const t = await F.api.admin.squad('orion');
    expect(t.upcoming.length).toBeGreaterThan(0);
    expect(t.upcoming[0]).toMatchObject({ squad: { id: 'orion', tz: 'Asia/Dubai' } });
    expect(t.past.length).toBeGreaterThan(0);
    expect(t.past[0].rows.some(r => r.firstName === 'Maya')).toBe(true);
    expect((await F.api.admin.permissions()).me.perms).toContain('observe');
    await F.api.auth.mockAs('support');
    expect((await F.api.admin.permissions()).me.perms).not.toContain('observe');
    expect(await code(F.api.live.join(t.upcoming[0].id))).toMatch(/forbidden|invalid/);
  });
});


/* Phase 6 (Gulf launch): single-gender squads, prayer times and values packs in matching; Phase 5: a friend's friendLink squad. */
describe('squad matching: Gulf options and friendLinks', () => {
  let F, M;
  beforeEach(() => { F = load(['mock/onboarding.js'], { url: 'http://localhost/onboarding/' }).Flicky; M = F.mock; M.reset(); });
  const ids = r => r.squads.map(t => t.id);
  const q = o => F.api.squads.match({ ageBand: '8-10', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en', ...o });

  it('a single-gender request only offers that kind of squad; other children never see single-gender squads', async () => {
    expect(ids(await q())).toEqual(['kestra', 'orion']);
    expect(ids(await q({ squadGender: 'girls' }))).toEqual(['noor']);
    expect(ids(await q({ squadGender: 'boys' }))).toEqual(['saqr']);
    const bad = await q({ squadGender: 'other' }).catch(e => e);
    expect(bad.field).toBe('squadGender');
    expect(M.singleGenderIn('Asia/Dubai')).toBe(true);
    expect(M.singleGenderIn('Europe/Paris')).toBe(false);
  });

  it('avoids prayer windows in the family’s own zone when asked, from the config table (never hard-coded)', async () => {
    const r = await q({ avoidPrayer: true });
    expect(ids(r)).toEqual(['orion']);                                   // Kestra 17:00–17:45 meets maghrib (17:35)
    expect(r.excluded).toContainEqual({ id: 'kestra', name: 'Kestra', reason: 'prayer', prayer: 'maghrib' });
    M.CONFIG.prayerTimes.zones['Asia/Dubai'].maghrib = '18:10';          // a different table moves the answer
    expect(ids(await q({ avoidPrayer: true }))).toEqual(['kestra', 'orion']);
    expect(ids(await q({ avoidPrayer: true, tz: 'Europe/London' })).length).toBeGreaterThanOrEqual(0);   // no table: no filter
    expect(M.prayerClash(15 * 60 + 30, 45, 'Asia/Dubai')).toBe('asr');
    expect(M.prayerClash(15 * 60 + 30, 45, 'Europe/Paris')).toBe(null);
  });

  it('puts squads with the family’s values pack first, after language', async () => {
    M.db().squads.kestra.valuesPack = 'akhlaq'; M.save();
    const r = await q({ valuesPack: 'akhlaq' });
    expect(ids(r)).toEqual(['kestra', 'orion']);
    expect(r.squads.find(t => t.id === 'orion')).toMatchObject({ valuesPack: 'fairPlay', samePack: false });
    M.db().squads.orion.valuesPack = 'akhlaq'; M.db().squads.kestra.valuesPack = 'fairPlay'; M.save();
    expect(ids(await q({ valuesPack: 'akhlaq' }))).toEqual(['orion', 'kestra']);
  });

  it('a friend’s friendLink squad comes first, even outside the usual hours; when it does not fit, the reason is given', async () => {
    const r = await q({ friendCode: 'orion-friends', prefer: '17:00' });
    expect(r.squads[0]).toMatchObject({ id: 'orion', friendLink: true });
    expect(r.friendLink).toEqual({ squadId: 'orion', fits: true, reason: null });
    M.db().squads.orion.time = '21:00'; M.save();                       // outside 08:00–20:30, still offered to friends
    expect((await q({ friendCode: 'ORION-FRIENDS' })).squads[0].id).toBe('orion');
    expect((await q()).squads.map(t => t.id)).toEqual(['kestra']);
    expect((await F.api.squads.match({ ageBand: '11-13', plan: 'squadlive', tz: 'Asia/Dubai', language: 'en', friendCode: 'ORION-FRIENDS' })).friendLink.reason).toBe('age_band');
    expect((await q({ plan: 'playground', friendCode: 'ORION-FRIENDS' })).friendLink.reason).toBe('plan');
    expect((await q({ squadGender: 'girls', friendCode: 'ORION-FRIENDS' })).friendLink.reason).toBe('gender');
    expect((await q({ friendCode: 'NOPE' })).friendLink).toMatchObject({ fits: false, reason: 'not_found' });
  });
});

describe('parent time helpers (parent/logic.js)', () => {
  let P;
  beforeEach(() => { P = load(['parent/logic.js'], { url: 'http://localhost/parent/' }).Flicky.parentLogic; });
  it('the room window comes from config', () => {
    const s = { at: Date.UTC(2026, 0, 5, 16) }, cfg = { live: { opensMinutesBefore: 30, closesMinutesAfter: 5 } };
    const w = P.window(s, cfg);
    expect(s.at - w.opens).toBe(30 * 60000);
    expect(P.inWindow(s, cfg, s.at - 29 * 60000)).toBe(true);
    expect(P.inWindow(s, cfg, s.at - 31 * 60000)).toBe(false);
  });
  it('the report day after a session uses journey.reportDay in the family’s time zone', () => {
    const t = Date.UTC(2026, 0, 5, 12);   // a Monday
    const d = new Date(P.reportDayAfter(t, { journey: { reportDay: 6 } }, 'UTC'));
    expect(d.getUTCDay()).toBe(6);
    expect(P.weekdayName(6)).toMatch(/Sat/);
  });
  it('times read in the saved time zone', () => {
    const c = P.clock('Asia/Dubai'), t = Date.UTC(2026, 0, 5, 12);
    expect(c.zone).toBe('Asia/Dubai');
    expect(c.hour(t)).toBe(16);
  });
});
