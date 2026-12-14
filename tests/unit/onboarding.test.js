import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let W, F, M;
beforeEach(() => { W = load(['mock/account.js', 'mock/onboarding.js'], { url: 'http://localhost/onboarding/' }); F = W.Flicky; M = F.mock; M.reset(); });
/* A made-up child added straight to the mock store (children.add was removed from the API). */
const addKid = (firstName, age) => {
  const db = M.db(), id = `c_t_${firstName.toLowerCase()}`, band = M.CONFIG.ageBands.find(b => age >= b.min && age <= b.max).id;
  db.children[id] = { id, familyId: 'fam_chen', firstName, age, ageBand: band, language: 'en', colour: '#8edb4f', world: 'creatures', costume: 'creatures', xp: 0, streak: 0, logic: null, fair: null, week: 1, practiced: 0, squadId: null, likes: [], promised: [], look: 'bright', sound: true };
  M.save(); return db.children[id];
};
const code = p => p.then(() => 'ok', e => e.code);
const err = p => p.then(() => null, e => e);

const draft = (over = {}) => ({
  idempotencyKey: 'signup-key-0001',
  parent: { firstName: 'Test', email: 'test@example.com' },
  children: [{ firstName: 'Ana', ageBand: '8-10', language: 'en', squadId: 'orion' }, { firstName: 'Bo', ageBand: '14-16', language: 'ar', squadId: null, wait: true }],
  tz: 'Asia/Dubai', language: 'en', plan: 'squadlive',
  consent: { version: M.CONFIG.policy.version, agreed: [...M.CONFIG.consent.items] },
  ...over,
});
/* The whole sign-up: details, email code, card check, finish. */
const signUp = async (d = draft()) => {
  const s = await F.api.family.signUp(d);
  await F.api.family.confirmSignUpEmail(s.id, s.mockCode);
  await F.api.family.verifyConsent(s.id, { method: 'card_check' });
  await F.api.family.confirmMockCardCheck(s.id);
  return { id: s.id, done: await F.api.family.finishSignUp(s.id) };
};

describe('sign-up with verified parental consent', () => {
  it('takes an age band and a language per child, and keeps no religion', async () => {
    const { done } = await signUp(draft({ religion: 'islam' }));
    const db = M.db(), fid = Object.values(db.families).find(f => db.users[f.guardians[0]]?.email === 'test@example.com').id;
    expect('religion' in db.families[fid]).toBe(false);
    expect(JSON.stringify(Object.values(db.signups))).not.toMatch(/religion/);
    const kids = Object.values(db.children).filter(c => c.familyId === fid);
    expect(kids.map(c => [c.firstName, c.ageBand, c.language]).sort()).toEqual([['Ana', '8-10', 'en'], ['Bo', '14-16', 'ar']]);
    expect(kids.every(c => !('likes' in c) || !c.likes?.length)).toBe(true);
    expect(done).toBeTruthy();
    expect(await code(F.api.family.signUp(draft({ idempotencyKey: 'band-bad-key-1', children: [{ firstName: 'Kid', ageBand: '5-7' }] })))).toBe('invalid');
  });
  it('creates no child account until the parent is verified', async () => {
    const n = Object.keys(M.db().children).length;
    const s = await F.api.family.signUp(draft());
    expect(s).toMatchObject({ status: 'email_sent', email: 't***@example.com' });
    expect(await code(F.api.family.finishSignUp(s.id))).toBe('invalid');
    await F.api.family.confirmSignUpEmail(s.id, s.mockCode);
    expect(await code(F.api.family.finishSignUp(s.id))).toBe('invalid');
    expect((await F.api.family.verifyConsent(s.id, { method: 'card_check' })).providerUrl).toBe('#verify-card');
    expect(Object.keys(M.db().children).length).toBe(n);
    expect((await err(F.api.family.confirmMockCardCheck(s.id, { outcome: 'decline' }))).reason).toBe('declined');
    await F.api.family.confirmMockCardCheck(s.id);
    const done = await F.api.family.finishSignUp(s.id);
    expect(Object.keys(M.db().children).length).toBe(n + 2);
    expect(done.family.status).toBe('trial');
    // DECISION 1: the trial covers the first live session: it ends hoursAfterFirstSession (24) after Ana's first Orion session.
    const first = M.slots(M.db().squads.orion, 1, M.db().families[done.family.id].since)[0].at;
    expect(done.family.trialEnds).toBe(first + M.CONFIG.plans.squadlive.minutes * 6e4 + (M.CONFIG.trial.hoursAfterFirstSession ?? 24) * 36e5);
    expect((await F.api.auth.current()).role).toBe('parent');
  });
  it('the consent record stores policy version, date, what was agreed and the method', async () => {
    const { done } = await signUp();
    const rec = M.db().consents.find(c => c.familyId === done.family.id);
    expect(rec).toMatchObject({ version: M.CONFIG.policy.version, method: 'card_check', status: 'active' });
    expect(rec.agreed).toEqual(M.CONFIG.consent.items);
    expect(rec.verification.ref).toMatch(/^FL-V-\d{4}$/);
    expect(rec.at).toBeGreaterThan(0);
    expect(rec.emailConfirmedAt).toBeGreaterThan(0);
    expect(M.db().families[done.family.id].consent.version).toBe(M.CONFIG.policy.version);
  });
  it('is safe to retry: the same key gives the same sign-up, and finishing twice makes one family', async () => {
    const { id, done } = await signUp();
    const families = Object.keys(M.db().families).length, kids = Object.keys(M.db().children).length;
    expect((await F.api.family.signUp(draft())).id).toBe(id);
    const again = await F.api.family.finishSignUp(id);
    expect(again.family.id).toBe(done.family.id);
    expect(Object.keys(M.db().families).length).toBe(families);
    expect(Object.keys(M.db().children).length).toBe(kids);
  });
  it('checks every child’s age: 8 to 16 only', async () => {
    for (const age of [7, 17, 0, 12.5]) {
      const e = await err(F.api.family.signUp(draft({ idempotencyKey: `age-${age}-key`.replace('.', '-'), children: [{ firstName: 'Kid', age }] })));
      expect(e).toMatchObject({ code: 'invalid', field: 'age', reason: 'age_range', index: 0 });
    }
    expect(await code(F.api.family.signUp(draft({ idempotencyKey: 'age-ok-key-1', children: [{ firstName: 'Kid', age: 8 }, { firstName: 'Teen', age: 16 }] })))).toBe('ok');
  });
  it('refuses a missing consent item, an old policy version or a missing key', async () => {
    expect((await err(F.api.family.signUp(draft({ consent: { version: M.CONFIG.policy.version, agreed: ['policy'] } })))).field).toBe('agreed');
    expect((await err(F.api.family.signUp(draft({ consent: { version: '1.0', agreed: M.CONFIG.consent.items } })))).reason).toBe('version');
    expect((await err(F.api.family.signUp(draft({ idempotencyKey: '' })))).field).toBe('idempotencyKey');
  });
  it('wrong email codes lock the sign-up', async () => {
    const s = await F.api.family.signUp(draft());
    const wrong = s.mockCode === '000000' ? '111111' : '000000';
    for (let i = 1; i < M.CONFIG.limits.codeTries; i++) expect(await code(F.api.family.confirmSignUpEmail(s.id, wrong))).toBe('invalid');
    expect(await code(F.api.family.confirmSignUpEmail(s.id, wrong))).toBe('locked');
  });
  it('an email that already has an account is told to sign in, not given a second family', async () => {
    const s = await F.api.family.signUp(draft({ parent: { firstName: 'Wei', email: 'wei.chen@family.example' } }));
    expect((await F.api.family.confirmSignUpEmail(s.id, s.mockCode)).status).toBe('exists');
    expect(await code(F.api.family.verifyConsent(s.id, { method: 'card_check' }))).toBe('invalid');
  });
  it('a signed form waits for a person at Flicky before any child account exists', async () => {
    const s = await F.api.family.signUp(draft());
    await F.api.family.confirmSignUpEmail(s.id, s.mockCode);
    expect((await err(F.api.family.verifyConsent(s.id, { method: 'signed_form', signature: 'Test Parent' }))).field).toBe('form');
    const r = await F.api.family.verifyConsent(s.id, { method: 'signed_form', signature: 'Test Parent', form: { name: 'consent.pdf' } });
    expect(r.status).toBe('review');
    expect(r.reviewBy - Date.now()).toBeGreaterThan((M.CONFIG.consent.reviewHours - 1) * 36e5);
    expect(await code(F.api.family.finishSignUp(s.id))).toBe('invalid');
    await F.api.auth.mockAs('safeguarding');
    expect((await F.api.admin.consentReviews()).map(x => x.id)).toContain(s.id);
    expect((await F.api.admin.decideConsent(s.id, { approve: true })).status).toBe('verified');
    await F.api.auth.signOut();
    const done = await F.api.family.finishSignUp(s.id);
    expect(M.db().consents.find(c => c.familyId === done.family.id).method).toBe('signed_form');
  });
  it('a sign-up belongs to the browser that started it', async () => {
    const s = await F.api.family.signUp(draft());
    W.localStorage.setItem('flicky-device', JSON.stringify('dev_other'));
    expect(await code(F.api.family.signUpStatus(s.id))).toBe('not_found');
  });
  it('places a child only in a squad matching offers them; otherwise the waiting list', async () => {
    const { done } = await signUp(draft({ children: [{ firstName: 'Ana', age: 9, squadId: 'atlas' }, { firstName: 'Bo', age: 15, wait: true }] }));
    expect(done.family.children.map(c => c.squadId)).toEqual([null, null]);
    expect(M.db().waitlist.filter(w => w.familyId === done.family.id)).toHaveLength(2);
  });
  it('another family cannot put a child on the waiting list', async () => {
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.squads.joinWaitlist({ childId: 'c_m1' }))).toBe('forbidden');
  });
  it('squads offered at sign-up show squad-mates by first name and avatar only', async () => {
    const ts = await F.api.squads.available({ ageBand: '8-10', plan: 'squadlive' });
    for (const t of ts) for (const m of t.mates) { expect(m.firstName).toBeTruthy(); expect(Object.keys(m).sort()).toEqual(['colour', 'firstName', 'world']); }
  });
});

describe('adding a child later', () => {
  const add = (over = {}) => F.api.family.addChildren({ idempotencyKey: 'add-key-0001', children: [{ firstName: 'Zoe', age: 12 }], consent: { version: M.CONFIG.policy.version, agreed: [...M.CONFIG.consent.items] }, ...over });
  it('needs the email code, consent for the child and an age in range; a retry adds nobody twice', async () => {
    await F.api.auth.mockAs('parent');
    expect(await code(add())).toBe('reauth');
    const r = await F.api.auth.sendCode({ purpose: 'children' }); await F.api.auth.confirmCode(r.mockCode);
    expect((await err(add({ idempotencyKey: 'add-key-0002', children: [{ firstName: 'Tiny', age: 6 }] }))).reason).toBe('age_range');
    expect((await err(add({ consent: { version: M.CONFIG.policy.version, agreed: [] } }))).field).toBe('agreed');
    const a = await add(), b = await add();
    expect(b.map(c => c.id)).toEqual(a.map(c => c.id));
    expect(Object.values(M.db().children).filter(c => c.familyId === 'fam_chen')).toHaveLength(3);
    expect(M.db().consents.some(c => c.childIds.includes(a[0].id) && c.version === M.CONFIG.policy.version)).toBe(true);
  });
  it('keeps to the children-per-family limit', async () => {
    await F.api.auth.mockAs('parent');
    const r = await F.api.auth.sendCode({ purpose: 'children' }); await F.api.auth.confirmCode(r.mockCode);
    const many = Array.from({ length: M.CONFIG.limits.childrenPerFamily - 1 }, (_, i) => ({ firstName: `Kid${'abc'[i] || 'x'}`.replace(/\d/g, ''), age: 9 }));
    expect((await err(add({ children: many }))).field).toBe('children');
  });
});

/* Phase 5: friendLinks (a friend's invite link) and referrals at sign-up; Phase 6: Gulf choices at sign-up. */
describe('sign-up through a friend’s link (friendLinks and referrals)', () => {
  const fill = (squadId, n) => { const db = M.db(); for (let i = 0; i < n; i++) db.children[`c_f_${i}`] = { id: `c_f_${i}`, familyId: 'fam_x', firstName: 'X', age: 9, ageBand: '8-10', colour: '#000', squadId }; M.save(); };

  it('friendLinks.peek shows the squad, never names or who sent it; expired and revoked links say so', async () => {
    const p = await F.api.friendLinks.peek('orion-friends', { tz: 'Asia/Kolkata' });
    expect(p).toMatchObject({ code: 'ORION-FRIENDS', open: true, squad: { id: 'orion', ageBand: '8-10', plan: 'squadlive' }, discountPct: M.CONFIG.referral.discountPct });
    expect(p.squad.local.tz).toBe('Asia/Kolkata');
    const txt = JSON.stringify(p);
    for (const bad of ['Maya', 'fam_chen', 'c_maya', 'Wei', 'nickname', 'Coral']) expect(txt).not.toContain(bad);
    M.db().friendLinks.sq_demo.expiresAt = Date.now() - 1; M.save();
    expect((await err(F.api.friendLinks.peek('ORION-FRIENDS'))).reason).toBe('expired');
    M.db().friendLinks.sq_demo.revokedAt = Date.now(); M.save();
    expect(await code(F.api.friendLinks.peek('ORION-FRIENDS'))).toBe('not_found');
  });

  it('joining at sign-up puts the child in the friend’s squad, records the family and the referral (once)', async () => {
    const d = draft({ friendCode: 'ORION-FRIENDS', children: [{ firstName: 'Ana', age: 9, likes: [], squadId: 'orion' }] });
    const { id, done } = await signUp(d);
    expect(done.family.children[0].squadId).toBe('orion');
    expect(done.friendJoined).toBe(true);
    const db = M.db(), fid = done.family.id;
    expect(db.friendLinks.sq_demo.joined).toContain(fid);
    const refs = db.familyReferrals.filter(r => r.referredFamilyId === fid);
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ referrerFamilyId: 'fam_chen', via: 'friendLink', status: 'pending' });
    await F.api.family.finishSignUp(id);                                   // a repeat changes nothing
    expect(M.db().familyReferrals.filter(r => r.referredFamilyId === fid)).toHaveLength(1);
    expect(M.db().friendLinks.sq_demo.joined.filter(x => x === fid)).toHaveLength(1);
  });

  it('no seat, or a different age band: the child goes to the waiting list, not over the limit', async () => {
    fill('orion', 4);                                                       // 6 + 4 = 10: full
    const { done } = await signUp(draft({ friendCode: 'ORION-FRIENDS', children: [{ firstName: 'Ana', age: 9, likes: [], squadId: 'orion' }] }));
    expect(done.family.children[0].squadId).toBe(null);
    expect(M.db().waitlist.some(w => w.childId === done.family.children[0].id)).toBe(true);
    expect(done.friendJoined).toBe(false);
  });

  it('an invite code at sign-up is a referral; using your own (same email) is not', async () => {
    M.db().families.fam_chen.inviteCode = 'FL-TEST42'; M.save();
    expect(await F.api.referrals.peek('fl-test42')).toEqual({ code: 'FL-TEST42', discountPct: M.CONFIG.referral.discountPct });
    expect(await code(F.api.referrals.peek('FL-NOPE'))).toBe('not_found');
    const { done } = await signUp(draft({ ref: 'FL-TEST42', idempotencyKey: 'signup-key-ref01' }));
    expect(M.db().familyReferrals.find(r => r.referredFamilyId === done.family.id)).toMatchObject({ via: 'invite', status: 'pending' });
    const self = await signUp(draft({ ref: 'FL-TEST42', idempotencyKey: 'signup-key-ref02', parent: { firstName: 'Wei', email: 'Wei.Chen+kids@family.example' } }));
    expect(M.db().familyReferrals.find(r => r.referredFamilyId === self.done.family.id)).toMatchObject({ status: 'void', reason: 'self' });
  });

  it('a signed-in parent can move a child they already have into a friend’s squad, if it fits', async () => {
    await F.api.auth.mockAs('parent');
    expect((await err(F.api.friendLinks.join({ code: 'ORION-FRIENDS', childId: 'c_leo' }))).reason).toBe('age_band');
    const kid = addKid('Ivo', 9);
    expect((await F.api.friendLinks.join({ code: 'ORION-FRIENDS', childId: kid.id })).squadId).toBe('orion');
    expect(M.db().friendLinks.sq_demo.joined).not.toContain('fam_chen');      // your own friendLink is not a referral or a join
    expect(await code(F.api.friendLinks.join({ code: 'ORION-FRIENDS', childId: 'c_m1' }))).toBe('forbidden');
  });
});

describe('Gulf choices at sign-up (Phase 6)', () => {
  it('stores the values pack, prayer-time wish and single-gender request minimally, and matches with them', async () => {
    const { done } = await signUp(draft({ valuesPack: 'akhlaq', avoidPrayer: true, children: [{ firstName: 'Lina', age: 9, likes: [], squadId: 'noor', squadGender: 'girls' }, { firstName: 'Sami', age: 9, likes: [], squadId: 'orion' }] }));
    const f = M.db().families[done.family.id];
    expect(f.prefs).toEqual({ valuesPack: 'akhlaq', avoidPrayer: true });
    const [lina, sami] = done.family.children.map(c => M.db().children[c.id]);
    expect(lina).toMatchObject({ squadId: 'noor', squadGender: 'girls' });
    expect(sami.squadId).toBe('orion');
    expect('squadGender' in sami).toBe(false);
    /* other families in the squad see the first name and avatar only, never the request (Phase B6: only families
       with a child in that squad may list its members) */
    await F.api.auth.mockAs('parent');
    const mine = Object.values(M.db().children).find(c => c.familyId === M.session().familyId); mine.squadId = 'noor'; M.save();
    const seen = (await F.api.squads.members('noor')).find(c => c.id === lina.id);
    expect(Object.keys(seen).sort()).toEqual(['colour', 'firstName', 'icon', 'id', 'kudos', 'world']);
  });

  it('refuses a single-gender request where config does not offer it, and an unknown values pack', async () => {
    expect((await err(F.api.family.signUp(draft({ tz: 'Europe/Paris', children: [{ firstName: 'Ana', age: 9, squadGender: 'girls' }] })))).reason).toBe('region');
    expect((await err(F.api.family.signUp(draft({ valuesPack: 'nope' })))).field).toBe('valuesPack');
  });

  it('a child placed in a squad that does not suit the request goes to the waiting list', async () => {
    const { done } = await signUp(draft({ avoidPrayer: true, children: [{ firstName: 'Ana', age: 9, likes: [], squadId: 'kestra' }] }));   // Kestra meets maghrib
    expect(done.family.children[0].squadId).toBe(null);
    expect(M.db().waitlist.find(w => w.childId === done.family.children[0].id)).toMatchObject({ avoidPrayer: true, status: 'waiting' });
  });
});
