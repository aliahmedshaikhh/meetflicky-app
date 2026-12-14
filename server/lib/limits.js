/* Phase B6: rate limits. Counts per window, kept in memory (Flicky runs as one process). Each rule names what it
   counts by: the visitor's IP, the signed-in user, or a value from the call (an email address, a sign-up id).
   Defaults below; config.rateLimits (database config) can change any rule: { "auth.emailLink": [{ by, max, minutes }] }.
   Wrong-code lockouts (auth.js) are separate and stay as they are. */
import { E } from './errors.js';

export const DEFAULT_LIMITS = {
  api:                       [{ by: 'ip', max: 600, minutes: 1 }],                 // every API call
  'auth.emailLink':          [{ by: 'ip', max: 20, minutes: 60 }, { by: 'arg0', max: 6, minutes: 60 }],
  'auth.verifyLink':         [{ by: 'ip', max: 40, minutes: 10 }],
  'auth.verify2fa':          [{ by: 'ip', max: 40, minutes: 10 }],
  'auth.childSignIn':        [{ by: 'ip', max: 40, minutes: 10 }],
  'auth.familyChildren':     [{ by: 'ip', max: 20, minutes: 10 }, { by: 'all', max: 600, minutes: 60 }],   // family codes: also capped site-wide
  'friendLinks.peek':        [{ by: 'ip', max: 30, minutes: 10 }],
  'gifts.peek':              [{ by: 'ip', max: 30, minutes: 10 }],
  'referrals.peek':          [{ by: 'ip', max: 30, minutes: 10 }],
  'auth.sendCode':           [{ by: 'user', max: 8, minutes: 60 }],
  'family.signUp':           [{ by: 'ip', max: 10, minutes: 60 }, { by: 'email', max: 4, minutes: 60 }],
  'family.resendSignUpCode': [{ by: 'arg0', max: 5, minutes: 60 }],
  'family.exportPackage':    [{ by: 'user', max: 5, minutes: 60 }],
  'gifts.buy':               [{ by: 'ip', max: 10, minutes: 60 }],
  'parent.raiseConcern':     [{ by: 'user', max: 20, minutes: 60 }],
  upload:                    [{ by: 'ip', max: 12, minutes: 60 }],
  file:                      [{ by: 'ip', max: 60, minutes: 1 }],
  live:                      [{ by: 'ip', max: 60, minutes: 1 }],                  // live room connections
};

const keyOf = (by, { ip, s, args }) => {
  if (by === 'ip') return ip || '-';
  if (by === 'user') return s?.userId || s?.childId || ip || '-';
  if (by === 'arg0') return String(args?.[0] ?? '').trim().toLowerCase().slice(0, 200);
  if (by === 'all') return '*';
  if (by === 'email') return String(args?.[0]?.parent?.email ?? '').trim().toLowerCase().slice(0, 200);
  return '-';
};

export function makeLimits({ rules = () => ({}) } = {}) {
  const hits = new Map();                                    // `${name}|${i}|${key}` -> { start, n, ms }
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.start > v.ms) hits.delete(k); }, 6e4); sweep.unref?.();
  const self = {
    /* Counts one use of `name`. Throws rate_limited (429, retryAfter in seconds) when a rule is over its maximum. */
    hit: (name, who = {}) => {
      const list = (rules() || {})[name] || DEFAULT_LIMITS[name]; if (!list) return;
      const now = Date.now();
      list.forEach((r, i) => {
        const key = keyOf(r.by, who); if (!key) return;
        const k = `${name}|${i}|${key}`, ms = (r.minutes || 1) * 6e4;
        let v = hits.get(k); if (!v || now - v.start > ms) { v = { start: now, n: 0, ms }; hits.set(k, v); }
        v.n++;
        if (v.n > r.max) throw E('rate_limited', 'Too many tries. Please wait a few minutes and try again.', { retryAfter: Math.ceil((v.start + ms - now) / 1000) });
      });
    },
    reset: () => hits.clear(),
    stop: () => clearInterval(sweep),
  };
  return self;
}
