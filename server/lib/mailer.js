/* Email. Every message is written to the outbox table; with SMTP_URL set it is also sent. On this Mac, open
   /dev/outbox to read the emails and click their links. */
import { env } from './env.js';

let transport = null;
const smtp = async () => { if (!env.smtpUrl) return null; if (!transport) { const nm = await import('nodemailer'); transport = nm.default.createTransport(env.smtpUrl); } return transport; };

export function makeMailer(db, log) {
  return {
    send: async ({ to, subject, text, link }) => {
      const row = await db.one('insert into outbox (at, to_email, subject, body, link) values ($1, $2, $3, $4, $5) returning id', [Date.now(), to, subject, text, link || null]);
      const t = await smtp();
      if (t) {
        try { await t.sendMail({ from: env.mailFrom, to, subject, text }); await db.q('update outbox set sent_at = $1 where id = $2', [Date.now(), row.id]); }
        catch (e) { log?.error({ err: e.message }, 'email not sent'); }
      }
      return row.id;
    },
  };
}
