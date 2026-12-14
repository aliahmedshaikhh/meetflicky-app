/* What every API function gets: the caller's session and the permission checks (API-CONTRACT.md §4). */
import { E } from '../lib/errors.js';
import { merge } from '../lib/rules.js';

export async function fullConfig(db) {
  const r = await db.one('select data, patch from config where id = 1');
  return merge(r.data, r.patch);
}

export function makeContext({ app, req, reply, session }) {
  const { db, store, auth } = app.flicky;
  let cfgCache = null;
  const ctx = {
    db, store, auth, engine: app.flicky.engine, media: app.flicky.media, payments: app.flicky.payments, files: app.flicky.files, mailer: app.flicky.mailer, languages: app.flicky.languages, env: app.flicky.env,
    s: session, ip: req.ip, device: req.flickyDevice,
    cfg: async () => cfgCache || (cfgCache = await fullConfig(db)),
    need: (...roles) => {
      const s = ctx.s; if (!s) throw E('signed_out');
      if (roles.length && !roles.includes(s.role) && !roles.includes(`admin:${s.staffRole}`)) throw E('forbidden');
      return s;
    },
    staff: (...staffRoles) => { const s = ctx.need('admin'); if (s.staffRole !== 'owner' && !staffRoles.includes(s.staffRole)) throw E('forbidden'); return s; },
    ownFamily: familyId => {
      const s = ctx.need(); if (s.role === 'admin') { if (['owner', 'safeguarding', 'support', 'programme'].includes(s.staffRole)) return s; throw E('forbidden'); }
      if ((s.role === 'parent' || s.role === 'child') && s.familyId === familyId) return s;
      throw E('forbidden');
    },
    /* -> { s, c, squad } when the caller may act on this child. */
    ownChild: async childId => {
      const c = await store.get('children', childId); if (!c) throw E('not_found');
      const s = ctx.need(), squad = c.squadId ? await store.get('squads', c.squadId) : null;
      if (s.role === 'child' && s.childId !== childId) throw E('forbidden');
      if (s.role === 'facilitator') { if (!squad || squad.facilitatorId !== s.userId) throw E('forbidden'); return { s, c, squad }; }
      ctx.ownFamily(c.familyId);
      return { s, c, squad };
    },
    /* Recent "confirm it's you" for risky changes on shared devices. */
    needStepUp: () => { const s = ctx.need(); if (!(s._stepUpUntil > Date.now())) throw E('reauth', 'Please confirm it’s you first.'); return s; },
    signIn: async (session, days) => {
      if (ctx.s?._hash) await auth.end(ctx.s._hash);
      const out = await auth.start(session, days);
      reply.setCookie('flicky_sid', out.token, { path: '/', httpOnly: true, sameSite: 'lax', secure: app.flicky.env.production, maxAge: out.maxAge });
      ctx.s = out.session;
      await ctx.audit('sign_in', { role: session.role });
      return out.session;
    },
    signOut: async () => { if (ctx.s?._hash) await auth.end(ctx.s._hash); reply.clearCookie('flicky_sid', { path: '/' }); ctx.s = null; },
    audit: (action, detail) => db.q('insert into audit_log (at, by_user, role, action, detail) values ($1, $2, $3, $4, $5)', [Date.now(), ctx.s?.userId || 'system', ctx.s?.staffRole || ctx.s?.role || null, action, JSON.stringify(detail ?? null)]),
  };
  return ctx;
}

/* The session as the browser sees it (no server-only fields). */
export const publicSession = s => { if (!s) return null; const { _hash, _stepUpUntil, ...out } = s; void _hash; void _stepUpUntil; return out; };
