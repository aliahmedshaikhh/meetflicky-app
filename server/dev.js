/* Developer tools, on only when DEV_TOOLS=1 (the default off production). /dev/outbox lists every email the server
   "sent", with working links, and the current authenticator codes of the made-up staff accounts. */
import { totpAt } from './lib/crypto.js';
import { loadPrototypeDefaults } from './lib/prototype-defaults.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function devRoutes(app) {
  const { db } = app.flicky;
  const demoCodes = Object.values(loadPrototypeDefaults().db.families).filter(f => f.code && f.guardians?.length).map(f => [f.id, f.code]);

  app.get('/dev/outbox', async (req, reply) => {
    const mails = await db.all('select * from outbox order by id desc limit 50');
    const staff = await db.all("select id, email, role, staff_role, totp_secret, data->>'firstName' as name from users where totp_secret is not null order by role, id");
    const now = Date.now(), left = 30 - Math.floor(now / 1000) % 30;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flicky outbox (local)</title><meta http-equiv="refresh" content="${left}">
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#fffbf0;color:#172140}main{max-width:900px;margin:0 auto;padding:32px 20px}h1{margin:0 0 4px}p.note{color:#5a6075;margin:0 0 24px}
section{background:#fff;border:2px solid #172140;border-radius:14px;padding:16px 18px;margin:0 0 16px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid #eee;font-size:14px}code{font:600 15px ui-monospace,monospace}
.mail h3{margin:0 0 2px;font-size:16px}.mail .meta{color:#5a6075;font-size:13px;margin-bottom:8px}.mail pre{white-space:pre-wrap;font:14px/1.5 system-ui;margin:0}a.btn{display:inline-block;margin-top:10px;background:#ffc93c;border:2px solid #172140;border-radius:10px;padding:6px 14px;color:#172140;font-weight:700;text-decoration:none}</style></head>
<body><main><h1>Outbox</h1><p class="note">Local only. Emails the server would send, newest first. Nothing here is sent anywhere unless SMTP_URL is set.</p>
<section><h2>Test sign-ins (made-up accounts)</h2><table><tr><th>Who</th><th>Email</th><th>Authenticator code (changes in ${left}s)</th></tr>
${staff.map(u => `<tr><td>${esc(u.name)} · ${esc(u.staff_role || u.role)}</td><td>${esc(u.email)}</td><td><code>${totpAt(u.totp_secret, now)}</code></td></tr>`).join('')}
</table><p>Parent: <b>wei.chen@family.example</b> (email link only). Children's family code (Chen family): ${demoCodes.filter(([id]) => id === 'fam_chen').map(([, c]) => `<code>${c}</code>`).join('')}</p></section>
${mails.map(m => `<section class="mail"><h3>${esc(m.subject)}</h3><div class="meta">To ${esc(m.to_email)} · ${new Date(+m.at).toLocaleString('en-GB')}</div><pre>${esc(m.body)}</pre>${m.link ? `<a class="btn" href="${esc(m.link)}">Open the link</a>` : ''}</section>`).join('') || '<p>No emails yet.</p>'}
</main></body></html>`;
    return reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(html);
  });

  /* A session for a squad that starts in a minute, so a live room can be tried now (the prototype's demo session:
     absent squad-mates are played by bots). POST /dev/demo-session?squad=orion&in=1&minutes=8 -> { sessionId } */
  app.post('/dev/demo-session', async req => {
    const squad = String(req.query.squad || 'orion'), inMinutes = +(req.query.in ?? 1), minutes = +(req.query.minutes ?? 8);
    const sessionId = await app.flicky.engine.exec(M => {
      const id = M.demoSession(squad, { inMinutes, minutes }), db = M.db();
      /* an earlier demo that ran to its end left a recap: it would make the new one look finished */
      if (db.recaps) db.recaps = db.recaps.filter(r => r.sessionId !== id);
      return id;
    });
    /* a fresh demo replaces a room already running under the same id */
    const old = app.liveRooms?.get(sessionId);
    if (old) { await app.flicky.engine.exec(() => old.host.stop()); app.liveRooms.delete(sessionId); for (const c of old.conns.values()) c.ws.close(1000); }
    return { sessionId };
  });

  /* For automated tests: the newest email to an address, as JSON. */
  app.get('/dev/outbox/latest', async req => {
    const m = await db.one('select to_email, subject, link, at from outbox where lower(to_email) = lower($1) order by id desc limit 1', [String(req.query.to || '')]);
    return m || {};
  });
  app.get('/dev/totp', async req => {
    const u = await db.one('select totp_secret from users where lower(email) = lower($1)', [String(req.query.email || '')]);
    return { code: u?.totp_secret ? totpAt(u.totp_secret) : null };
  });
}
