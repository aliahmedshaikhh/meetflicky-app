/* Phase B5: private files in the API.
   - A signed consent form is uploaded first (POST /files/consent/:signupId, app.js); verifyConsent then names its fileId,
     which must belong to that sign-up.
   - Safeguarding staff open it through a link that works for 10 minutes. The rules log each opening (consent.viewForm).
   - A data export is stored for config.privacy.exportLinkDays and sent as a link by email, not returned in the reply. */
import payments from './payments.js';
import { E } from '../lib/errors.js';

export default {
  family: {
    verifyConsent: async (ctx, id, o, ...rest) => {
      if (o?.method === 'signed_form') {
        const f = o.form?.fileId && await ctx.db.one("select id, name, type, size from files where id = $1 and owner = $2 and kind = 'consent_form'", [String(o.form.fileId), String(id)]);
        if (!f) throw E('invalid', 'Attach the signed form.', { field: 'form' });
        o = { ...o, form: { name: f.name, type: f.type, size: f.size, fileId: f.id } };
      }
      return payments.family.verifyConsent(ctx, id, o, ...rest);
    },
    exportPackage: async ctx => {
      const r = await ctx.engine.call(ctx, 'family', 'exportPackage', []);
      const data = { readme: `Everything Flicky keeps about your family, as of ${new Date(r.createdAt).toISOString().slice(0, 10)}.`, ...r.data };
      const fileId = await ctx.files.put({ kind: 'export', owner: ctx.s.familyId, name: r.fileName, type: 'application/json', data: Buffer.from(JSON.stringify(data, null, 2)), expiresAt: r.expiresAt });
      const url = ctx.files.link(fileId, r.expiresAt);
      await ctx.engine.exec(M => M.mail('export_ready', { familyId: ctx.s.familyId, expiresAt: r.expiresAt, link: url }));
      const { data: _drop, ...rest } = r; void _drop;
      return { ...rest, url, emailed: true };
    },
  },
  admin: {
    consentForm: async (ctx, signupId) => {
      const r = await ctx.engine.call(ctx, 'admin', 'consentForm', [signupId]);
      /* the form the parent sent with verifyConsent (not a later or earlier try) */
      const f = r.fileId ? await ctx.db.one("select id from files where id = $1 and owner = $2 and kind = 'consent_form'", [r.fileId, String(signupId)]) : null;
      return { ...r, url: f ? ctx.files.link(f.id) : null, linkMinutes: f ? 10 : null };
    },
  },
};
