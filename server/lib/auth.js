/* Sign-in and sessions (API-CONTRACT.md §2). Identity always comes from the session cookie, never from arguments.
   - Parents, facilitators, schools, staff: one-time email link; staff and facilitators then a 6-digit authenticator code.
   - Children: the family's 6-digit code, then a tap on their own name. Wrong codes count per device, per IP address and
     per family; too many lock that key for config.limits.codeLockMinutes. */
import { E } from './errors.js';
import { token, sha, hmac, totpCheck } from './crypto.js';
import { toObj } from './store.js';

const SESSION_DAYS = 30, CHILD_SESSION_DAYS = 7, STEP_UP_MINUTES = 10;
export const COOKIE = 'flicky_sid', DEVICE_COOKIE = 'flicky_dev';

export const sessionFor = u => ({ role: u.role, userId: u.id, familyId: u.familyId || undefined, schoolId: u.schoolId || undefined, staffRole: u.staffRole || undefined, name: u.firstName, language: u.language, twoFactor: !!u.twoFactor });
const clean = o => JSON.parse(JSON.stringify(o));

export function makeAuth({ db, store, mailer, env }) {
  const A = {
    /* -> { session, token } for the cookie, or null */
    load: async raw => {
      if (!raw) return null;
      const row = await db.one('select * from web_sessions where token_hash = $1', [sha(raw)]);
      if (!row || row.expires_at < Date.now()) { if (row) await db.q('delete from web_sessions where token_hash = $1', [row.token_hash]); return null; }
      /* A child whose consent was withdrawn or whose data was deleted, or a removed user, is signed out at once. */
      const d = row.data, alive = d.role === 'child'
        ? await db.one("select 1 from children where id = $1 and coalesce(data->>'suspended', 'false') <> 'true'", [d.childId])
        : await db.one('select role, staff_role, family_id from users where id = $1', [d.userId]);
      /* a removed user, or one whose role changed since signing in (Phase B6), signs in again */
      const changed = d.role !== 'child' && alive && (alive.role !== d.role || (alive.staff_role || undefined) !== (d.staffRole || undefined) || (alive.family_id || undefined) !== (d.familyId || undefined));
      if (!alive || changed) { await db.q('delete from web_sessions where token_hash = $1', [row.token_hash]); return null; }
      if (Date.now() - row.last_seen > 6e4) await db.q('update web_sessions set last_seen = $1 where token_hash = $2', [Date.now(), row.token_hash]);
      return { ...row.data, _hash: row.token_hash, _stepUpUntil: +row.step_up_until };
    },
    start: async (session, days = SESSION_DAYS) => {
      const raw = token(32), now = Date.now();
      await db.q('insert into web_sessions (token_hash, data, user_id, created_at, last_seen, expires_at) values ($1, $2, $3, $4, $4, $5)', [sha(raw), JSON.stringify(clean(session)), session.userId, now, now + days * 864e5]);
      return { session: clean(session), token: raw, maxAge: days * 86400 };
    },
    end: hash => hash && db.q('delete from web_sessions where token_hash = $1', [hash]),
    endAllFor: userId => db.q('delete from web_sessions where user_id = $1', [userId]),
    stepUp: hash => db.q('update web_sessions set step_up_until = $1 where token_hash = $2', [Date.now() + STEP_UP_MINUTES * 6e4, hash]),

    /* Email links */
    emailLink: async (email, cfg) => {
      const addr = String(email ?? '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr) || addr.length > 200) throw E('invalid', 'Enter a valid email address', { field: 'email' });
      const u = toObj('users', await db.one('select * from users where lower(email) = lower($1)', [addr]));
      const raw = token(24), minutes = cfg.limits.emailLinkMinutes || 15;
      await db.q('insert into email_links (token_hash, user_id, email, expires_at) values ($1, $2, $3, $4)', [sha(raw), u?.id || null, addr, Date.now() + minutes * 6e4]);
      const app = !u || u.role === 'parent' ? 'onboarding/' : u.role === 'facilitator' ? 'facilitator/' : u.role === 'admin' ? 'portal/' : 'onboarding/';
      const link = `${env.appUrl}/${app}?link=${raw}`;
      await mailer.send({ to: addr, subject: u ? 'Your Flicky sign-in link' : 'Finish signing up to Flicky', link,
        text: `${u ? `Hi ${u.firstName},\n\nTap this link to sign in to Flicky` : 'Tap this link to carry on signing up to Flicky'}. It works once and expires in ${minutes} minutes.\n\n${link}\n\nIf you didn't ask for it, you can ignore this email.` });
      return { sent: true };
    },
    verifyLink: async (raw, cfg) => {
      const row = await db.one('select * from email_links where token_hash = $1', [sha(raw)]);
      if (!row || row.used_at || row.expires_at < Date.now()) throw E('invalid', 'This link has expired.', { reason: 'expired' });
      await db.q('update email_links set used_at = $1 where token_hash = $2', [Date.now(), row.token_hash]);
      if (!row.user_id) return { needsSignUp: true, email: row.email };
      const u = await store.get('users', row.user_id);
      if (!u || u.suspended) throw E('forbidden');
      if (u.twoFactor && u.role !== 'parent') {
        const ch = token(24);
        await db.q('insert into auth_challenges (id_hash, user_id, expires_at) values ($1, $2, $3)', [sha(ch), u.id, Date.now() + (cfg.limits.emailLinkMinutes || 15) * 6e4]);
        return { needs2fa: true, challenge: ch };
      }
      return { session: sessionFor(u) };
    },
    verify2fa: async (challenge, code, cfg) => {
      const h = sha(challenge), ch = await db.one('select * from auth_challenges where id_hash = $1', [h]);
      if (!ch || ch.expires_at < Date.now()) { if (ch) await db.q('delete from auth_challenges where id_hash = $1', [h]); throw E('invalid', 'This sign-in has expired. Ask for a new link.', { field: 'challenge', reason: 'expired' }); }
      const row = await db.one('select totp_secret from users where id = $1', [ch.user_id]);
      if (!row?.totp_secret || !totpCheck(row.totp_secret, String(code ?? '').trim())) {
        const max = cfg.limits.twoFactorTries || 5, tries = ch.tries + 1;
        if (tries >= max) { await db.q('delete from auth_challenges where id_hash = $1', [h]); throw E('locked', 'Too many wrong codes. Ask for a new link.', { field: 'code' }); }
        await db.q('update auth_challenges set tries = $1 where id_hash = $2', [tries, h]);
        throw E('invalid', 'Wrong code', { field: 'code', triesLeft: max - tries });
      }
      await db.q('delete from auth_challenges where id_hash = $1', [h]);
      return { session: sessionFor(await store.get('users', ch.user_id)) };
    },

    /* Family codes and lockouts */
    locked: async key => { const r = await db.one('select until from code_tries where key = $1', [key]); return r && +r.until > Date.now() ? +r.until : 0; },
    miss: async (key, cfg) => {
      const r = await db.one('select n, until from code_tries where key = $1', [key]);
      let n = r && !(+r.until && +r.until <= Date.now()) ? r.n : 0, until = 0;
      n++; if (n >= cfg.limits.codeTries) { until = Date.now() + cfg.limits.codeLockMinutes * 6e4; n = 0; }
      await db.q('insert into code_tries (key, n, until) values ($1, $2, $3) on conflict (key) do update set n = excluded.n, until = excluded.until', [key, n, until]);
      return until ? E('locked', null, { until }) : E('invalid', 'Wrong code', { field: 'code', triesLeft: cfg.limits.codeTries - n });
    },
    clear: keys => db.q('delete from code_tries where key = any($1)', [keys]),
    familyByCode: async code => {
      const digits = String(code ?? '').replace(/\D/g, '');
      if (digits.length !== 6) return null;
      return toObj('families', await db.one('select * from families where code_hash = $1', [hmac(digits)]));
    },
    childSession: (c, fam) => ({ role: 'child', userId: c.id, childId: c.id, familyId: fam.id, name: c.firstName, language: c.language }),
    CHILD_SESSION_DAYS,
  };
  return A;
}
