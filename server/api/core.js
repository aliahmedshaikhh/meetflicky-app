/* Sign-in (API-CONTRACT.md §2): done by the server itself, on its own tables. Everything else runs in the rules
   engine (server/engine.js). */
import { E } from '../lib/errors.js';
import { publicSession } from './context.js';

const digits = c => String(c ?? '').replace(/\D/g, '');

export default {
  auth: {
    current: async ctx => publicSession(ctx.s),
    emailLink: async (ctx, email) => ctx.auth.emailLink(email, await ctx.cfg()),
    verifyLink: async (ctx, tok) => {
      const r = await ctx.auth.verifyLink(String(tok ?? ''), await ctx.cfg());
      return r.session ? publicSession(await ctx.signIn(r.session)) : r;
    },
    verify2fa: async (ctx, challenge, code) => publicSession(await ctx.signIn((await ctx.auth.verify2fa(String(challenge ?? ''), code, await ctx.cfg())).session)),
    familyChildren: async (ctx, code) => {
      const cfg = await ctx.cfg(), A = ctx.auth, keys = [`dev:${ctx.device}`, `ip:${ctx.ip}`];
      for (const k of keys) { const until = await A.locked(k); if (until) throw E('locked', null, { until }); }
      const fam = await A.familyByCode(code);
      if (!fam) { let err; for (const k of keys) err = await A.miss(k, cfg); throw err; }
      const until = await A.locked(`fam:${fam.id}`); if (until) throw E('locked', null, { until });
      await A.clear([`dev:${ctx.device}`]);
      return (await ctx.store.where('children', 'familyId', fam.id)).filter(c => !c.suspended).map(c => ({ id: c.id, firstName: c.firstName, colour: c.colour }));
    },
    childSignIn: async (ctx, code, childId) => {
      const cfg = await ctx.cfg(), A = ctx.auth, c = await ctx.store.get('children', String(childId ?? ''));
      const keys = [`dev:${ctx.device}`, `ip:${ctx.ip}`, c && `fam:${c.familyId}`].filter(Boolean);
      for (const k of keys) { const until = await A.locked(k); if (until) throw E('locked', null, { until }); }
      const fam = await A.familyByCode(digits(code));
      if (!c || c.suspended || !fam || fam.id !== c.familyId) {
        let err; for (const k of keys) err = await A.miss(k, cfg);
        throw err.code === 'locked' ? err : E('invalid', 'Wrong code', { field: 'code', triesLeft: err.triesLeft });
      }
      await A.clear(keys);
      return publicSession(await ctx.signIn(A.childSession(c, fam), A.CHILD_SESSION_DAYS));
    },
    signOut: async ctx => { await ctx.signOut(); return null; },
  },

  /* Phase B3: run Flick's evaluation set (mock/flick-eval.js) through Claude. Owner only, as it is billed: about 270
     short calls. Runs in the background; admin.flickQuality() shows the result under `ai` when it is done. */
  admin: {
    runFlickEval: async ctx => { ctx.staff('owner'); return ctx.engine.runFlickEvalAi(); },
  },
};
