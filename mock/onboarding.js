/* Mock backend for the onboarding app. Sign-up and sign-in use the core functions (auth.*, family.create, children.*);
   this file adds squad matching (squads.match, also used by the admin portal's Placement page) and the waiting list for
   children whose family found no time that suits them. Everything here is made up. See docs/api/onboarding.md.
   Load after mock/live.js (matching uses its schedule helper M.slots). Phase 4 adds sign-up with verified parental
   consent and adding children with consent (below); their config (config.consent, security) is in mock/account.js. */
(() => {
'use strict';
const F = window.Flicky, M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);

/* Matching settings. The real config should serve these (reported to the core owner); until then the mock fills them in.
   earliest / latest: a session must start inside this window in the family's own time zone.
   preferred: the time of day families like best; squads nearest to it come first. */
M.CONFIG.matching = M.CONFIG.matching || { earliest: '08:00', latest: '20:30', preferred: '17:00' };

/* ---------- Phase 5–7 config (the lead moves these into mock/seed.js) ----------
   regions:       which time zones belong to a launch region. Country is not collected, so the region comes from the
                  family's time zone.
   singleGender:  all-boys / all-girls squads, offered only in these regions. Optional, the parent's choice.
   prayerTimes:   the start of each prayer per time zone, as a table. MOCK VALUES: the real server takes them from a
                  prayer-time source for the family's city and date. A session must not overlap
                  [start - bufferMinutes, start + windowMinutes + bufferMinutes].
   valuesPacks:   the values each squad plays by. Every squad has one (squad.valuesPack, default: the pack marked
                  default). Families say which they prefer; matching puts squads with that pack first.
   links.join:    the base of a friendLink invite link (<links.join>/<code>); links.invite for a parent's own invite link. */
M.CONFIG.regions = M.CONFIG.regions || {
  gulf: { zones: ['Asia/Dubai', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Kuwait', 'Asia/Muscat'] },
  sa: { zones: ['Asia/Riyadh'] },
};
M.CONFIG.singleGender = M.CONFIG.singleGender || { options: ['boys', 'girls'], regions: ['gulf', 'sa'] };
M.CONFIG.prayerTimes = M.CONFIG.prayerTimes || {
  source: 'mock', windowMinutes: 20, bufferMinutes: 10,
  zones: {
    'Asia/Dubai': { fajr: '05:30', dhuhr: '12:20', asr: '15:20', maghrib: '17:35', isha: '18:55' },
    'Asia/Riyadh': { fajr: '05:00', dhuhr: '11:55', asr: '14:55', maghrib: '17:10', isha: '18:40' },
    'Asia/Qatar': { fajr: '04:50', dhuhr: '11:30', asr: '14:30', maghrib: '16:45', isha: '18:15' },
    'Asia/Kuwait': { fajr: '04:55', dhuhr: '11:40', asr: '14:30', maghrib: '16:50', isha: '18:15' },
    'Asia/Bahrain': { fajr: '04:45', dhuhr: '11:25', asr: '14:20', maghrib: '16:45', isha: '18:05' },
    'Asia/Muscat': { fajr: '05:20', dhuhr: '12:05', asr: '15:05', maghrib: '17:25', isha: '18:45' },
    'Asia/Jakarta': { fajr: '04:05', dhuhr: '11:45', asr: '15:10', maghrib: '18:00', isha: '19:15' },
  },
};
M.CONFIG.valuesPacks = M.CONFIG.valuesPacks || [
  { id: 'fairPlay', name: 'Character', default: true, about: 'Argue with reasons, take turns, and give every side a fair hearing.',
    promises: ['I say why I think it.', 'I let my squad-mates finish.', 'I can change my mind. That’s brave.', 'I argue with the idea, never the person.'] },
  { id: 'akhlaq', name: 'Character (Akhlaq)', about: 'Good manners in discussion: respect, listening fully, and speaking with kindness and humility.',
    promises: ['Speak with respect, even when you disagree.', 'Listen fully before you answer.', 'Admitting you were wrong is a strength.', 'Use kind words, and keep what’s said in the squad.'] },
];
M.CONFIG.links = M.CONFIG.links || { kids: 'meetflicky.com/kids', site: 'meetflicky.com' };
M.CONFIG.links.join = M.CONFIG.links.join || 'meetflicky.com/join';
M.CONFIG.links.invite = M.CONFIG.links.invite || 'meetflicky.com/invite';
M.CONFIG.links.gift = M.CONFIG.links.gift || 'meetflicky.com/gift';
M.CONFIG.friendLinks = M.CONFIG.friendLinks || { maxFamilies: 3, expiryDays: 14, perChild: 1 };   /* same as the parent app's */

const mins = hm => { const [h, m] = String(hm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const hmIn = (at, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
const wdIn = (at, tz) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', weekday: 'short' }).format(at));
const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };

/* Shared helpers (the account mock uses them too). */
M.regionOf = tz => Object.entries(M.CONFIG.regions || {}).find(([, r]) => (r.zones || []).includes(tz))?.[0] || null;
M.singleGenderIn = tz => (M.CONFIG.singleGender?.regions || []).includes(M.regionOf(tz));
M.packs = () => { const v = M.CONFIG.valuesPacks; return Array.isArray(v) ? v : v ? Object.entries(v).map(([id, p]) => ({ id, ...p })) : []; };
M.defaultPack = () => { const d = M.CONFIG.live?.defaultValuesPack; return M.packs().some(p => p.id === d) ? d : (M.packs().find(p => p.default) || M.packs()[0])?.id || 'fairPlay'; };
M.packOf = t => (t?.valuesPack && M.packs().some(p => p.id === t.valuesPack) ? t.valuesPack : M.defaultPack());
/* The prayer a session clashes with, or null. startMin: start in minutes after midnight in the family's zone. */
M.prayerClash = (startMin, minutes, tz) => {
  const P = M.CONFIG.prayerTimes, table = P?.zones?.[tz]; if (!table) return null;
  const w = P.windowMinutes ?? 20, b = P.bufferMinutes ?? 0;
  for (const [id, at] of Object.entries(table)) { const s = mins(at) - b, e = mins(at) + w + b; if (startMin < e && startMin + minutes > s) return id; }
  return null;
};
/* A squad's next sessions in a viewer's time zone. */
const localOf = (t, zone) => {
  const next = (M.slots ? M.slots(t, Math.max(1, t.days?.length || 1), Date.now(), { holidays: true }) : []).map(x => x.at).sort((a, b) => a - b);
  if (!next.length) return null;
  const time = hmIn(next[0], zone);
  return { tz: zone, time, days: [...new Set(next.map(at => wdIn(at, zone)))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), next: next[0], sameZone: hmIn(next[0], t.tz) === time && wdIn(next[0], t.tz) === wdIn(next[0], zone) };
};
const seatsOf = (t, db, childId = null) => {
  const pc = M.CONFIG.plans[t.type] || {}, cap = Math.min(t.max || pc.squadMax, pc.squadMax || t.max || 10);
  const taken = Object.values(db.children).filter(c => c.squadId === t.id && c.id !== childId && !c.suspended).length;
  return { cap, taken, left: Math.max(0, cap - taken) };
};

/* ---------- friendLinks (Phase 5): a friend's invite link puts a new child in the same squad ----------
   db.friendLinks = { [id]: { id, code, familyId, childId, squadId, joined: [familyId], max, createdAt, expiresAt, revokedAt } }.
   The parent app creates them (friendLinks.create / mine / revoke); peek and join live here. */
const normCode = c => String(c || '').trim().toUpperCase().replace(/\s+/g, '');
const friendLinkByCode = (code, db = M.db()) => Object.values(db.friendLinks || {}).find(s => normCode(s.code) === normCode(code)) || null;
/* Whether an invite can still be used: { s, t, reason } with reason null when it can. */
M.friendLinkState = (code, db = M.db()) => {
  const s = code ? friendLinkByCode(code, db) : null;
  if (!s || s.revoked || s.revokedAt) return { s: null, t: null, reason: 'not_found' };
  const t = db.squads[s.squadId]; if (!t) return { s, t: null, reason: 'not_found' };
  if (s.expiresAt && s.expiresAt <= Date.now()) return { s, t, reason: 'expired' };
  const most = s.max ?? M.CONFIG.friendLinks?.maxFamilies; if (most && (s.joined || []).length >= most) return { s, t, reason: 'closed' };
  return { s, t, reason: null };
};

/* ---------- the matching rules (the real server runs the same rules; see docs/api/onboarding.md) ----------
   1. Same age band and same plan only; and the same squad kind: a child whose parent asked for an all-boys or all-girls
      squad only goes to squads of that kind, every other child only to mixed squads.
   2. Space: fewer children than the plan's squadMax (10 Squad Live, 12 Playground; a squad's own max can only be lower).
      Full squads are left out. The child being placed is not counted in their own current squad.
   3. Hours: the session must start between matching.earliest and matching.latest in the family's time zone
      (a friend's friendLink squad is exempt: the family chose to join it).
   4. Prayer times: when the family asks, a session must not overlap a prayer window in the family's zone.
   5. Order: a friend's friendLink squad first; then same language; then the family's values pack; then the start time
      nearest matching.preferred (or `prefer`) in the family's zone; then the fuller squad; then name.
   6. Nothing fits: { squads: [], waitlist: true } and the app offers squads.joinWaitlist. */
M.squadMatch = ({ childId = null, ageBand, plan, tz, language, prefer, squadGender = null, avoidPrayer = false, valuesPack = null, friendCode = null } = {}, db = M.db()) => {
  const C = M.CONFIG, pc = C.plans[plan];
  if (!pc) throw E('invalid', 'Unknown plan', { field: 'plan' });
  if (!C.ageBands.some(b => b.id === ageBand)) throw E('invalid', 'Unknown age band', { field: 'ageBand' });
  if (squadGender && !(C.singleGender?.options || []).includes(squadGender)) throw E('invalid', 'Unknown squad kind', { field: 'squadGender' });
  const zone = tz && validTz(tz) ? tz : 'UTC', rules = C.matching || {};
  const early = mins(rules.earliest || '00:00'), late = mins(rules.latest || '23:59'), want = mins(prefer || rules.preferred || '17:00');
  const kind = squadGender || 'mixed', sq = friendCode ? M.friendLinkState(friendCode, db) : null, friendSquad = sq && !sq.reason ? sq.t.id : null;
  const out = [], excluded = [];
  for (const t of Object.values(db.squads)) {
    if (t.ageBand !== ageBand || t.type !== plan || (t.gender || 'mixed') !== kind) continue;
    if (childId && db.children[childId]?.squadId === t.id) continue;   /* already there */
    const { cap, taken, left } = seatsOf(t, db, childId), isFriendSquad = t.id === friendSquad;
    if (!left) { excluded.push({ id: t.id, name: t.name, reason: 'full' }); continue; }
    const local = localOf(t, zone);
    if (!local) { excluded.push({ id: t.id, name: t.name, reason: 'hours' }); continue; }
    const m = mins(local.time);
    if (!isFriendSquad && (m < early || m > late)) { excluded.push({ id: t.id, name: t.name, reason: 'hours' }); continue; }
    const prayer = avoidPrayer ? M.prayerClash(m, pc.minutes || 45, zone) : null;
    if (prayer) { excluded.push({ id: t.id, name: t.name, reason: 'prayer', prayer }); continue; }
    const f = t.facilitatorId && db.users[t.facilitatorId];
    const members = Object.values(db.children).filter(c => c.squadId === t.id && c.id !== childId && !c.suspended);
    out.push({
      id: t.id, name: t.name, colour: t.colour, type: t.type, ageBand: t.ageBand, language: t.language, tz: t.tz, days: t.days, time: t.time,
      max: cap, taken, left, gender: t.gender || 'mixed', valuesPack: M.packOf(t),
      facilitator: f ? { firstName: f.firstName } : null,
      mates: members.slice(0, 6).map(c => ({ firstName: M.publicName(c.firstName), colour: c.colour, world: c.world || null })),
      sameLanguage: !language || t.language === language, samePack: !valuesPack || M.packOf(t) === valuesPack, friendLink: isFriendSquad,
      local, fromPreferred: Math.abs(m - want),
    });
  }
  out.sort((a, b) => (b.friendLink - a.friendLink) || (b.sameLanguage - a.sameLanguage) || (b.samePack - a.samePack) || (a.fromPreferred - b.fromPreferred) || (a.left - b.left) || a.name.localeCompare(b.name));
  const res = { squads: out, waitlist: !out.length, excluded, preferred: prefer || rules.preferred || '17:00' };
  if (friendCode) {
    /* Why a friend's squad is not offered, so the app can explain and show the nearest matches instead. */
    let reason = sq.reason;
    if (!reason) {
      const t = sq.t;
      reason = t.ageBand !== ageBand ? 'age_band' : t.type !== plan ? 'plan' : (t.gender || 'mixed') !== kind ? 'gender'
        : childId && db.children[childId]?.squadId === t.id ? 'already' : excluded.find(x => x.id === t.id)?.reason || null;
    }
    res.friendLink = { squadId: sq.t?.id || null, fits: !reason, reason };
  }
  return res;
};

/* A waiting-list entry holds what matching needs (the real server emails the parent when a squad opens). */
const waitEntry = (c, f, tz, extra = {}) => ({ id: M.id('wl'), childId: c.id, familyId: f.id, ageBand: c.ageBand, plan: f.plan, tz: tz || null, language: c.language,
  squadGender: c.squadGender || null, avoidPrayer: !!f.prefs?.avoidPrayer, note: '', at: Date.now(), status: 'waiting', ...extra });

/* Phase B5: the server's job. A waiting child is placed in the best squad that now fits them under the same matching
   rules (a place freed up, or staff opened a squad), and the family is emailed. Friend links don't apply here. */
M.runWaitlistJobs = () => {
  const db = M.db(); let n = 0;
  for (const w of db.waitlist || []) {
    if (w.status !== 'waiting') continue;
    const c = db.children[w.childId], f = c && db.families[c.familyId];
    if (!c || !f || c.squadId) { w.status = c?.squadId ? 'placed' : 'gone'; continue; }
    let r; try { r = M.squadMatch({ childId: c.id, ageBand: c.ageBand, plan: f.plan, tz: w.tz, language: c.language, squadGender: c.squadGender || null, avoidPrayer: !!f.prefs?.avoidPrayer, valuesPack: f.prefs?.valuesPack || null }, db); } catch (e) { continue; }
    const t = r.squads[0]; if (!t) continue;
    c.squadId = t.id; w.status = 'placed'; w.squadId = t.id; w.placedAt = Date.now();
    (db.audit = db.audit || []).unshift({ id: M.id('a'), at: Date.now(), by: 'system', role: 'system', action: 'waitlist.placed', detail: { childId: c.id, squadId: t.id } });
    M.mail?.('squad_open', { childId: c.id, squadId: t.id });
    n++;
  }
  if (n) M.save();
  return n;
};

/* Two single-gender squads in Dubai, so the Gulf options can be tried. Made up. */
M.seed('gulf-squads', db => {
  db.squads.noor = db.squads.noor || { id: 'noor', name: 'Noor', colour: '#e0567a', ageBand: '8-10', type: 'squadlive', tz: 'Asia/Dubai', language: 'ar', days: [0, 2], time: '16:30', facilitatorId: 'u_amara', max: 10, gender: 'girls', valuesPack: 'akhlaq' };
  db.squads.saqr = db.squads.saqr || { id: 'saqr', name: 'Saqr', colour: '#2a8f8a', ageBand: '8-10', type: 'squadlive', tz: 'Asia/Dubai', language: 'ar', days: [0, 3], time: '19:30', facilitatorId: 'u_grace', max: 10, gender: 'boys', valuesPack: 'akhlaq' };
});
/* A demo friendLink invite from the demo family (Maya's squad; the parent app seeds the same record), so the join link can be
   tried: onboarding/?join=ORION-FRIENDS */
M.seed('demo-friend-link', db => {
  db.friendLinks = db.friendLinks || {}; const now = Date.now();
  if (!Object.values(db.friendLinks).some(q => q.code === 'ORION-FRIENDS')) db.friendLinks.sq_demo = { id: 'sq_demo', code: 'ORION-FRIENDS', familyId: 'fam_chen', childId: 'c_maya', squadId: 'orion', joined: ['fam_m5'], at: now - 9 * 864e5, expiresAt: now + 21 * 864e5 };
});
M.extend('friendLinks', {
  /* What a friendLink invite leads to, for the sign-up page: the squad's age band, plan, times and whether it has a seat.
     Anyone may call it (signed out). It never returns names or who sent it. The real server rate-limits it. */
  peek: (code, { tz } = {}) => {
    const db = M.db(), { s, t, reason } = M.friendLinkState(code, db);
    if (reason === 'not_found') throw E('not_found');
    if (reason === 'expired') throw E('invalid', 'This invite has expired', { field: 'code', reason: 'expired' });
    const zone = tz && validTz(tz) ? tz : t.tz, seats = seatsOf(t, db);
    return M.wait({
      code: s.code, expiresAt: s.expiresAt || null, open: reason == null && seats.left > 0, full: !seats.left, closed: reason === 'closed',
      squad: { id: t.id, name: t.name, colour: t.colour, ageBand: t.ageBand, plan: t.type, language: t.language, gender: t.gender || 'mixed', valuesPack: M.packOf(t), tz: t.tz, days: t.days, time: t.time, local: localOf(t, zone) },
      discountPct: M.CONFIG.referral?.discountPct || 0,
    });
  },
  /* A signed-in parent puts a child they already have into the friend's squad. Same checks as matching. */
  join: ({ code, childId } = {}) => {
    const { s: ses, c } = M.ownChild(childId); if (ses.role !== 'parent') throw E('forbidden');
    const db = M.db(), f = db.families[c.familyId], u = db.users[ses.userId];
    const st = M.friendLinkState(code, db); if (st.reason === 'not_found') throw E('not_found');
    if (c.squadId === st.t.id) return M.wait({ child: M.childView(c), squadId: c.squadId, joined: true });
    const r = M.squadMatch({ childId, ageBand: c.ageBand, plan: f.plan, tz: u?.tz, language: c.language, squadGender: c.squadGender || null, avoidPrayer: !!f.prefs?.avoidPrayer, friendCode: code }, db);
    if (!r.friendLink.fits) throw E('invalid', 'This child can’t join that squad', { field: 'friendLink', reason: r.friendLink.reason });
    c.squadId = st.t.id;
    db.waitlist = (db.waitlist || []).filter(w => !(w.childId === c.id && w.status === 'waiting'));
    if (st.s.familyId !== f.id && !(st.s.joined || []).includes(f.id)) (st.s.joined = st.s.joined || []).push(f.id);
    M.save(); M.audit('friendLinks.join', { friendLinkId: st.s.id, familyId: f.id });
    return M.wait({ child: M.childView(c), squadId: c.squadId, joined: true });
  },
});

/* ---------- referrals (Phase 5) ----------
   A sign-up through a parent's link (their invite code, or a friendLink link) is recorded once per new family in
   db.familyReferrals = [{ id, referrerFamilyId, referredFamilyId, via: 'invite'|'friendLink', code, at, status:
   'pending'|'credited'|'capped'|'void', reason }]. The free month is given when the new family pays (mock/account.js). */
const inviteFamily = (code, db = M.db()) => Object.values(db.families).find(x => x.inviteCode && normCode(x.inviteCode) === normCode(code)) || null;
M.extend('referrals', {
  /* Whether an invite code works, and the welcome discount. Anyone may call it; it never says whose code it is. */
  peek: code => { const f = inviteFamily(code); if (!f) throw E('not_found'); return M.wait({ code: f.inviteCode, discountPct: M.CONFIG.referral?.discountPct || 0 }); },
});
/* Same person, other spelling: lower case, no +tag, and no dots in Gmail names. */
const normEmail = e => { let [u, d] = String(e || '').trim().toLowerCase().split('@'); if (!d) return u; u = u.split('+')[0]; if (d === 'gmail.com' || d === 'googlemail.com') { u = u.replace(/\./g, ''); d = 'gmail.com'; } return `${u}@${d}`; };
M.recordReferral = (fid, { ref, friendCode, email } = {}, db = M.db()) => {
  let by = null, via = null, code = null;
  const sq = friendCode ? friendLinkByCode(friendCode, db) : null;
  if (sq && !sq.revokedAt && !sq.revoked) { by = sq.familyId; via = 'friendLink'; code = sq.code; }
  const inv = !by && ref ? inviteFamily(ref, db) : null; if (inv) { by = inv.id; via = 'invite'; code = inv.inviteCode; }
  if (!by || by === fid || !db.families[by]) return null;
  db.familyReferrals = db.familyReferrals || [];
  const had = db.familyReferrals.find(r => r.referredFamilyId === fid); if (had) return had;
  const mine = (db.families[by].guardians || []).flatMap(g => [db.users[g]?.email, db.users[g]?.pendingEmail]).filter(Boolean).map(normEmail);
  const self = mine.includes(normEmail(email));
  const r = { id: M.id('ref'), referrerFamilyId: by, referredFamilyId: fid, via, code, at: Date.now(), status: self ? 'void' : 'pending', reason: self ? 'self' : null };
  db.familyReferrals.push(r);
  return r;
};

M.extend('squads', {
  /* Ranked squads with space for one child. Called at sign-up (signed out, no childId), when adding a child, and by staff.
     With childId, the child's own age band, family plan, guardian's time zone and language fill any field not given. */
  match: (q = {}) => {
    const db = M.db(); let p = { ...q };
    if (q.childId) {
      const c = db.children[q.childId]; if (!c) throw E('not_found');
      const s = M.need('parent', 'admin');
      if (s.role === 'parent') M.ownChild(q.childId);
      else M.staff('safeguarding', 'support', 'programme');
      const fam = db.families[c.familyId], g = db.users[fam?.guardians?.[0]];
      p = { ageBand: c.ageBand, plan: fam?.plan, tz: g?.tz, language: c.language, squadGender: c.squadGender || null, avoidPrayer: !!fam?.prefs?.avoidPrayer, valuesPack: fam?.prefs?.valuesPack || null, ...Object.fromEntries(Object.entries(q).filter(([, v]) => v != null)) };
    }
    return M.wait(M.squadMatch(p, db));
  },
  /* "None of these times work": the family is told by email when a squad opens at a time that suits them. */
  joinWaitlist: ({ childId, note = '' } = {}) => {
    const { s, c } = M.ownChild(childId); if (s.role !== 'parent') throw E('forbidden');
    const db = M.db(), f = db.families[c.familyId], u = db.users[s.userId];
    db.waitlist = db.waitlist || [];
    const had = db.waitlist.find(w => w.childId === childId && w.status === 'waiting');
    if (had) return M.wait(had);
    const w = waitEntry(c, f, u?.tz || null, { note: String(note).slice(0, 200) });
    db.waitlist.push(w); M.save();
    return M.wait(w);
  },
});

/* ---------- sign-up with verified parental consent (Phase 4) ----------
   No child account exists until a parent is verified. The steps, each safe to repeat:
     1. family.signUp(d)                    stores the sign-up on the server (by d.idempotencyKey) and emails a code
     2. family.confirmSignUpEmail(id, code) proves the email address
     3. family.verifyConsent(id, {method})  'card_check': a small charge through the payment provider, refunded at once
                                            (the bank tells the card holder, so it shows an adult card holder agreed);
                                            'signed_form': a signed consent form, checked by a person (status 'review')
        family.confirmMockCardCheck(id)     mock provider page only (the real provider calls Flicky's webhook)
     4. family.finishSignUp(id)             creates the parent, family, children and consent record, signs the parent in;
                                            a repeat returns the same family
   The sign-up is tied to the browser that started it (the real server: a sign-up cookie). Config: config.consent. */
const ccfg = () => M.CONFIG.consent || { methods: ['card_check', 'signed_form'], items: ['policy', 'child_data', 'sessions', 'reports'], cardCheck: {}, reviewHours: 24 };
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const sixDigits = () => String(Math.floor(100000 + Math.random() * 900000));
const mask = e => { const [u, d] = String(e || '').split('@'); return u && d ? `${u[0]}***@${d}` : ''; };
M.ageOk = M.ageOk || (age => { const a = +age, b = M.CONFIG.ageBands; return Number.isInteger(a) && a >= Math.min(...b.map(x => x.min)) && a <= Math.max(...b.map(x => x.max)); });
const vRef = () => `FL-V-${String(Math.floor(1000 + Math.random() * 9000))}`;
const signupView = su => ({ id: su.id, status: su.status, email: mask(su.data.parent.email), method: su.method || null, verification: su.verification ? { ref: su.verification.ref, at: su.verification.at } : null, familyId: su.familyId || null, reviewBy: su.reviewBy || null, cardCheck: su.cardCheck ? { amount: su.cardCheck.amount, currency: su.cardCheck.currency } : null,
  friendJoined: su.friendJoined ?? null, referral: su.referral || null, gift: su.gift || null });
const ownSignup = id => { const su = (M.db().signups || {})[id]; if (!su || su.device !== M.device()) throw E('not_found'); return su; };
/* The checks the server makes on every child, at sign-up and when a child is added. */
M.checkKids = (kids, have = 0) => {
  const C = M.CONFIG;
  if (!Array.isArray(kids) || !kids.length || kids.length + have > C.limits.childrenPerFamily) throw E('invalid', `Add 1 to ${C.limits.childrenPerFamily} children`, { field: 'children' });
  kids.forEach((k, i) => {
    const n = String(k.firstName || '').trim();
    if (!n || n.length > C.limits.childNameMax || /[^\p{L}\p{M}' -]/u.test(n)) throw E('invalid', 'Check the name', { field: 'firstName', index: i });
    if (k.ageBand != null ? !C.ageBands.some(b => b.id === k.ageBand) : !M.ageOk(k.age)) throw E('invalid', 'Flicky is for ages 8 to 16', { field: 'age', reason: 'age_range', index: i });
    if (k.language != null && F.i18n?.LANGS && !F.i18n.LANGS[k.language]) throw E('invalid', 'Unknown language', { field: 'language', index: i });
    if (k.squadGender != null && !(C.singleGender?.options || []).includes(k.squadGender)) throw E('invalid', 'Unknown squad kind', { field: 'squadGender', index: i });
  });
};
/* Family choices that shape matching (Phase 6). Single-gender squads only where config.singleGender offers them. */
const checkPrefs = (d, tz) => {
  if (d.valuesPack != null && !M.packs().some(p => p.id === d.valuesPack)) throw E('invalid', 'Unknown values pack', { field: 'valuesPack' });
  const i = (d.children || []).findIndex(k => k.squadGender);
  if (i >= 0 && !M.singleGenderIn(tz)) throw E('invalid', 'Not offered in this region', { field: 'squadGender', reason: 'region', index: i });
};
/* A squad the child may join: it must be one matching offers them (age band, plan, kind, space, prayer times; a friend's
   friendLink squad is offered outside the usual hours). Otherwise the waiting list. */
const placeable = (k, plan, tz, language, db, o = {}) => {
  if (!k.squadId) return null;
  try { return M.squadMatch({ ageBand: bandOfKid(k), plan, tz, language: k.language || language, squadGender: k.squadGender || null, avoidPrayer: !!o.avoidPrayer, friendCode: o.friendCode || null }, db).squads.some(t => t.id === k.squadId) ? k.squadId : null; } catch (e) { return null; }
};
/* The parent gives an age band (spec §7); an exact age is still accepted from older callers. */
const bandOfKid = k => k.ageBand || M.band(k.age);
/* A child made at sign-up or added later: the single-gender request is stored only when the parent made it. */
const makeChild = (fid, k, i, db, o) => {
  const c = M.addChild(fid, { ...k, squadId: k.wait ? null : placeable(k, o.plan, o.tz, o.language, db, o) }, i);
  if (k.ageBand) { c.ageBand = k.ageBand; if (k.age == null) c.age = null; }
  if (k.squadGender) c.squadGender = k.squadGender;
  return c;
};
/* Friend link bookkeeping after children are placed: the family is recorded as joined when a child sits in the friendLink squad. */
const noteFriendLink = (fid, kids, code, db) => {
  const st = code ? M.friendLinkState(code, db) : null; if (!st?.s || !st.t) return false;
  if (!kids.some(c => c.squadId === st.t.id)) return false;
  if (st.s.familyId !== fid && !(st.s.joined || []).includes(fid)) (st.s.joined = st.s.joined || []).push(fid);
  return true;
};
M.extend('family', {
  signUp: (d = {}) => {
    const db = M.db(), C = M.CONFIG, key = String(d.idempotencyKey || '');
    if (!/^[\w-]{8,64}$/.test(key)) throw E('invalid', 'Missing idempotency key', { field: 'idempotencyKey' });
    db.signups = db.signups || {};
    const had = Object.values(db.signups).find(x => x.key === key && x.device === M.device());
    if (had) return M.wait({ ...signupView(had), mockCode: had.status === 'email_sent' ? had.code : undefined });
    const email = String(d.parent?.email || '').trim(), first = String(d.parent?.firstName || '').trim();
    if (!first) throw E('invalid', 'Add your first name', { field: 'firstName' });
    if (!EMAIL_RX.test(email)) throw E('invalid', 'Check the email', { field: 'email' });
    if (!C.plans[d.plan]) throw E('invalid', 'No such plan', { field: 'plan' });
    M.checkKids(d.children);
    if (d.consent?.version !== C.policy.version) throw E('invalid', 'The policy changed. Please read it again.', { field: 'consent', reason: 'version' });
    const miss = ccfg().items.filter(k => !(d.consent?.agreed || []).includes(k)); if (miss.length) throw E('invalid', 'Agree to every part', { field: 'agreed', missing: miss });
    checkPrefs(d, d.tz);
    const su = { id: M.id('su'), key, device: M.device(), at: Date.now(), status: 'email_sent', code: sixDigits(), codeExp: Date.now() + (C.security?.codeMinutes || 10) * 6e4, tries: 0,
      data: { parent: { firstName: first.slice(0, 40), email }, children: d.children.map(k => ({ firstName: String(k.firstName).trim(), ...(k.ageBand ? { ageBand: k.ageBand } : { age: +k.age }), language: k.language || d.language, squadId: k.squadId || null, wait: !!k.wait, squadGender: k.squadGender || null })), tz: d.tz, language: d.language, plan: d.plan, consent: { version: d.consent.version, agreed: [...d.consent.agreed] },
        valuesPack: d.valuesPack || null, avoidPrayer: !!d.avoidPrayer, friendCode: d.friendCode ? String(d.friendCode).slice(0, 40) : null, ref: d.ref ? String(d.ref).slice(0, 40) : null, giftCode: d.giftCode ? String(d.giftCode).slice(0, 40) : null } };
    db.signups[su.id] = su; (db.outbox = db.outbox || []).push({ id: M.id('ob'), kind: 'signup_code', at: su.at, signupId: su.id }); M.save();
    return M.wait({ ...signupView(su), mockCode: su.code }, 250);
  },
  signUpStatus: id => M.wait(signupView(ownSignup(id))),
  /* A new code for the same sign-up (the old one stops working). */
  resendSignUpCode: id => { const su = ownSignup(id); if (su.status !== 'email_sent') return M.wait(signupView(su)); su.code = sixDigits(); su.codeExp = Date.now() + (M.CONFIG.security?.codeMinutes || 10) * 6e4; su.tries = 0; M.save(); return M.wait({ ...signupView(su), mockCode: su.code }, 200); },
  confirmSignUpEmail: (id, code) => {
    const su = ownSignup(id), lim = M.CONFIG.limits;
    if (su.status !== 'email_sent') return M.wait(signupView(su));
    if (su.lockedUntil > Date.now()) throw E('locked', null, { until: su.lockedUntil });
    if (su.codeExp < Date.now()) throw E('invalid', 'Code expired', { field: 'code', reason: 'expired' });
    if (String(code).replace(/\D/g, '') !== su.code) {
      su.tries++; if (su.tries >= lim.codeTries) { su.lockedUntil = Date.now() + lim.codeLockMinutes * 6e4; su.tries = 0; M.save(); throw E('locked', null, { until: su.lockedUntil }); }
      M.save(); throw E('invalid', 'Wrong code', { field: 'code', triesLeft: lim.codeTries - su.tries });
    }
    const taken = Object.values(M.db().users).some(u => u.email.toLowerCase() === su.data.parent.email.toLowerCase());
    su.status = taken ? 'exists' : 'email_ok'; su.emailAt = Date.now(); delete su.code; M.save();
    return M.wait(signupView(su));
  },
  verifyConsent: (id, { method, signature = '', form = null } = {}) => {
    const su = ownSignup(id), C = ccfg();
    if (su.status === 'verified' || su.status === 'done' || su.status === 'review') return M.wait(signupView(su));
    if (su.status !== 'email_ok') throw E('invalid', 'Confirm your email first', { field: 'status' });
    if (!C.methods.includes(method)) throw E('invalid', 'Unknown method', { field: 'method' });
    su.method = method;
    if (method === 'card_check') {
      const cur = M.CONFIG.currency; su.cardCheck = { amount: C.cardCheck?.[cur] ?? 0, currency: cur, status: 'open', at: Date.now() }; M.save();
      return M.wait({ ...signupView(su), providerUrl: '#verify-card' });
    }
    const sig = String(signature).trim();
    if (sig.length < 3 || sig.toLowerCase() === su.data.parent.firstName.toLowerCase() && !sig.includes(' ')) throw E('invalid', 'Type your full name', { field: 'signature' });
    if (!form || !form.name) throw E('invalid', 'Attach the signed form', { field: 'form' });
    su.status = 'review'; su.signedForm = { signature: sig.slice(0, 80), fileName: String(form.name).slice(0, 120), fileId: form.fileId ? String(form.fileId) : null, at: Date.now() }; su.reviewBy = Date.now() + C.reviewHours * 36e5;
    M.save(); return M.wait(signupView(su));
  },
  /* Mock provider page only: the result of the card check. The real provider reports it to Flicky's webhook. */
  confirmMockCardCheck: (id, { outcome = 'success' } = {}) => {
    const su = ownSignup(id);
    if (su.status === 'verified' || su.status === 'done') return M.wait(signupView(su));
    if (!su.cardCheck || su.method !== 'card_check') throw E('invalid', 'No card check open', { field: 'method' });
    if (outcome !== 'success') { su.cardCheck.declines = (su.cardCheck.declines || 0) + 1; M.save(); throw E('invalid', 'The card was declined', { field: 'card', reason: 'declined' }); }
    su.cardCheck.status = 'refunded'; su.status = 'verified'; su.verification = { ref: vRef(), at: Date.now(), method: 'card_check' };
    M.save(); return M.wait(signupView(su));
  },
  finishSignUp: id => {
    const su = ownSignup(id), db = M.db(), C = M.CONFIG;
    if (su.status === 'done') return F.api.auth.mockAs(db.families[su.familyId]?.guardians?.[0]).then(() => M.wait({ ...signupView(su), family: famOut(su.familyId) }));
    if (su.status !== 'verified') throw E('invalid', 'Consent is not verified yet', { field: 'status' });
    const d = su.data, uid = M.id('u'), fid = M.id('fam'), t = Date.now();
    db.users[uid] = { id: uid, role: 'parent', firstName: d.parent.firstName, lastName: '', email: d.parent.email, familyId: fid, language: d.language || F.i18n.lang, tz: d.tz, twoFactor: false, notify: { reports: true, reminders: true, safety: true, news: false } };
    db.families[fid] = { id: fid, guardians: [uid], plan: d.plan, status: 'trial', currency: C.currency, since: t, trialEnds: null, nextPay: null, code: M.newCode(), consent: { version: d.consent.version, at: t, by: uid, method: su.method }, hasMethod: false,
      prefs: { valuesPack: d.valuesPack || M.defaultPack(), avoidPrayer: !!d.avoidPrayer } };
    const kids = d.children.map((k, i) => makeChild(fid, k, i, db, { plan: d.plan, tz: d.tz, language: d.language, avoidPrayer: d.avoidPrayer, friendCode: d.friendCode }));
    db.families[fid].trialEnds = M.trialEndFor(kids.map(c => c.squadId), d.plan, t, db);
    (db.consents = db.consents || []).push({ id: M.id('cons'), familyId: fid, childIds: kids.map(c => c.id), version: d.consent.version, at: t, by: uid, method: su.method, verification: { ...su.verification }, emailConfirmedAt: su.emailAt, agreed: d.consent.agreed, status: 'active' });
    db.waitlist = db.waitlist || [];
    kids.forEach(c => { if (!c.squadId) db.waitlist.push(waitEntry(c, db.families[fid], d.tz)); });
    /* Phase 5–7: a friend's friendLink, the referral, and a gift code typed at sign-up (each safe to repeat). */
    su.friendJoined = noteFriendLink(fid, kids, d.friendCode, db);
    su.referral = M.recordReferral(fid, { ref: d.ref, friendCode: d.friendCode, email: d.parent.email }, db)?.status || null;
    if (d.giftCode && M.redeemGift) { try { su.gift = M.redeemGift(fid, d.giftCode); } catch (e) { su.gift = { error: e.reason || e.code }; } }
    su.status = 'done'; su.familyId = fid; delete su.data.children;
    M.mail?.('welcome', { familyId: fid }); M.save();
    M.audit('family.signUp', { familyId: fid, method: su.method });
    /* The family code is shown once, here, to the parent who has just verified their email and consent. Afterwards it is
       only read with family.revealCode (step-up); family.get never returns it. */
    return F.api.auth.mockAs(uid).then(() => M.wait({ ...signupView(su), family: famOut(fid), code: db.families[fid].code }, 200));
  },
  /* A signed-in parent adds children: the same checks as sign-up, consent for each new child, and the email code.
     Safe to retry: the same idempotencyKey returns the children it already made. */
  addChildren: ({ children, consent, idempotencyKey, friendCode = null } = {}) => {
    const s = M.need('parent'), db = M.db(), f = db.families[s.familyId]; if (!f) throw E('not_found');
    if (M.stepUp) M.stepUp(s);
    const key = String(idempotencyKey || ''); if (!/^[\w-]{8,64}$/.test(key)) throw E('invalid', 'Missing idempotency key', { field: 'idempotencyKey' });
    db.adds = db.adds || {};
    if (db.adds[key]) return M.wait(db.adds[key].map(id => M.childView(db.children[id])).filter(Boolean));
    M.checkKids(children, Object.values(db.children).filter(c => c.familyId === f.id).length);
    if (consent?.version !== M.CONFIG.policy.version) throw E('invalid', 'The policy changed', { field: 'consent', reason: 'version' });
    const miss = ccfg().items.filter(k => !(consent?.agreed || []).includes(k)); if (miss.length) throw E('invalid', 'Agree to every part', { field: 'agreed', missing: miss });
    const u = db.users[s.userId], n0 = Object.values(db.children).filter(c => c.familyId === f.id).length;
    checkPrefs({ children }, u.tz);
    const kids = children.map((k, i) => makeChild(f.id, { firstName: String(k.firstName).trim(), ...(k.ageBand ? { ageBand: k.ageBand } : { age: +k.age }), language: k.language || u.language, squadId: k.squadId || null, wait: !!k.wait, squadGender: k.squadGender || null }, n0 + i, db, { plan: f.plan, tz: u.tz, language: u.language, avoidPrayer: f.prefs?.avoidPrayer, friendCode }));
    const prev = (db.consents || []).filter(c => c.familyId === f.id && c.status === 'active').sort((a, b) => b.at - a.at)[0];
    (db.consents = db.consents || []).push({ id: M.id('cons'), familyId: f.id, childIds: kids.map(c => c.id), version: consent.version, at: Date.now(), by: s.userId, method: 'reconfirm', verification: { ref: vRef(), at: Date.now(), basedOn: prev?.method || f.consent?.method || null }, agreed: [...consent.agreed], status: 'active' });
    db.waitlist = db.waitlist || [];
    kids.forEach(c => { if (!c.squadId) db.waitlist.push(waitEntry(c, f, u.tz)); });
    noteFriendLink(f.id, kids, friendCode, db);
    /* The trial covers the first real session: set it once the family has a child with a squad. */
    if (f.status === 'trial' && !f.trialEnds) f.trialEnds = M.trialEndFor(Object.values(db.children).filter(c => c.familyId === f.id).map(c => c.squadId), f.plan, Date.now(), db);
    db.adds[key] = kids.map(c => c.id); M.save(); M.audit('family.addChildren', { familyId: f.id, n: kids.length });
    return M.wait(kids.map(c => M.childView(c)), 200);
  },
});
/* Product decision (DECISION 1): the free trial covers the first live session. It ends config.trial.hoursAfterFirstSession
   (24 if not set) after the end of the first real session of any child (the same slots sessions.upcoming gives, never a
   demo). No session known yet (everyone waiting for a squad): null, and the trial starts counting once one is placed.
   With config.trial.coversFirstSession false, the old rule: signup + trial.days. */
M.trialEndFor = (squadIds, planId, t = Date.now(), db = M.db()) => {
  const C = M.CONFIG, tr = C.trial || {};
  if (tr.coversFirstSession === false) return t + (tr.days || 1) * 864e5;
  const mins = C.plans?.[planId]?.minutes || 45, after = (tr.hoursAfterFirstSession ?? 24) * 36e5;
  const firsts = [...new Set((squadIds || []).filter(Boolean))].map(id => db.squads[id]).filter(Boolean).map(tb => M.slots(tb, 1, t)[0]?.at).filter(Boolean);
  return firsts.length ? Math.min(...firsts) + mins * 6e4 + after : null;
};
const famOut = fid => { const db = M.db(), f = db.families[fid]; return f ? { id: f.id, plan: f.plan, status: f.status, trialEnds: f.trialEnds, children: Object.values(db.children).filter(c => c.familyId === fid).map(c => ({ id: c.id, firstName: c.firstName, age: c.age, ageBand: c.ageBand, squadId: c.squadId })) } : null; };

/* Staff (safeguarding, owner): signed consent forms waiting for a person. Used by the portal's Consents page (to be built). */
M.extend('admin', {
  consentReviews: () => { M.staff('safeguarding'); return M.wait(Object.values(M.db().signups || {}).filter(x => x.status === 'review').map(x => ({ id: x.id, at: x.at, reviewBy: x.reviewBy, parentFirstName: x.data.parent.firstName, email: x.data.parent.email, children: x.data.children.length, signedForm: x.signedForm }))); },
  decideConsent: (signupId, { approve, note = '' } = {}) => {
    M.staff('safeguarding'); const su = (M.db().signups || {})[signupId]; if (!su) throw E('not_found');
    if (su.status !== 'review') return M.wait(signupView(su));
    if (approve) { su.status = 'verified'; su.verification = { ref: vRef(), at: Date.now(), method: 'signed_form' }; } else { su.status = 'refused'; su.refusal = String(note).slice(0, 300); }
    M.save(); M.audit('consent.decide', { signupId, approve: !!approve });
    return M.wait(signupView(su));
  },
});
/* Prototype only: approve a signed form as if a person at Flicky had checked it. */
M.approveSignUp = id => { const su = (M.db().signups || {})[id]; if (su && su.status === 'review') { su.status = 'verified'; su.verification = { ref: vRef(), at: Date.now(), method: 'signed_form' }; M.save(); } };
/* For the real server (Phase B4): the consent card check on the payment provider's page. The charge is refunded at once. */
const signupById = id => (M.db().signups || {})[id] || null;
M.payments = Object.assign(M.payments || {}, {
  cardCheckInfo: suId => { const su = signupById(suId); return su?.cardCheck ? { id: suId, status: su.status, amount: su.cardCheck.amount, currency: su.cardCheck.currency, providerSession: su.cardCheck.providerSession || null } : null; },
  setCardCheckSession: (suId, session) => { const su = signupById(suId); if (su?.cardCheck) { su.cardCheck.providerSession = session; M.save(); } },
  cardCheckDone: (suId, { ok, ref = null } = {}) => {
    const su = signupById(suId); if (!su?.cardCheck) return { ok: false };
    if (su.status === 'verified' || su.status === 'done') return { ok: true, repeat: true };
    if (!ok) { su.cardCheck.declines = (su.cardCheck.declines || 0) + 1; M.save(); return { ok: false }; }
    su.cardCheck.status = 'refunded'; if (ref) su.cardCheck.providerRef = ref;
    su.status = 'verified'; su.verification = { ref: vRef(), at: Date.now(), method: 'card_check' };
    M.save(); return { ok: true };
  },
});
})();
