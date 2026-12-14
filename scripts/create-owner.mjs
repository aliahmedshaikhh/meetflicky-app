/* Creates (or resets the authenticator of) the owner account on a real install, which starts with no people.
   Run on the server with Flicky stopped:  node scripts/create-owner.mjs --email you@yourdomain --first Hassan --last Name
   It prints a setup key and an otpauth:// address for an authenticator app (Google Authenticator, 1Password…).
   Sign in at APP_URL/portal/ with the email; the link arrives by email, then the app's 6-digit code. */
import { openDb } from '../server/lib/db.js';
import { makeStore } from '../server/lib/store.js';
import { totpSecret, id } from '../server/lib/crypto.js';

const arg = k => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : ''; };
const email = arg('email').trim().toLowerCase(), first = arg('first').trim(), last = arg('last').trim();
if (!/^\S+@\S+\.\S+$/.test(email) || !first) { console.error('Usage: node scripts/create-owner.mjs --email you@yourdomain --first Name [--last Name]'); process.exit(1); }

const db = await openDb();
const S = makeStore(db);
const had = await db.one('select id, role, staff_role from users where lower(email) = $1', [email]);
if (had && (had.role !== 'admin' || had.staff_role !== 'owner')) { console.error('That email belongs to another account. Use a different address.'); process.exit(1); }
const userId = had?.id || id('u');
if (!had) await S.put('users', { id: userId, role: 'admin', staffRole: 'owner', email, firstName: first, lastName: last, language: 'en', tz: 'Asia/Dubai', twoFactor: true, notify: { reports: true, reminders: true, safety: true, news: false } });
const secret = totpSecret();
await db.q('update users set totp_secret = $1, two_factor = true where id = $2', [secret, userId]);
await db.close();
console.log(`${had ? 'Reset the authenticator for' : 'Created'} the owner ${email}.`);
console.log(`Authenticator setup key: ${secret}`);
console.log(`Or scan/open: otpauth://totp/Flicky:${encodeURIComponent(email)}?secret=${secret}&issuer=Flicky`);
console.log('Keep this key private. Start Flicky again, then sign in at /portal/.');
