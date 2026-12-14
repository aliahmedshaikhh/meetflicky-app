/* Settings come from the environment, or from a .env file in the project folder (never committed).
   On first run on a developer's machine, a .env with a fresh random secret is written. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.resolve(import.meta.dirname, '../..');
const FILE = path.join(ROOT, '.env');

function read() {
  if (!fs.existsSync(FILE)) return {};
  const out = {};
  for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const file = read();
const get = (k, d) => process.env[k] ?? file[k] ?? d;
const production = get('NODE_ENV') === 'production';

let secret = get('FLICKY_SECRET');
if (!secret) {
  if (production) throw new Error('FLICKY_SECRET must be set in production');
  secret = crypto.randomBytes(32).toString('hex');
  fs.appendFileSync(FILE, `${fs.existsSync(FILE) ? '\n' : ''}# Signs sessions and hashes family codes. Keep it secret; never commit this file.\nFLICKY_SECRET=${secret}\n`);
}

/* LiveKit (Phase B4): on a developer's machine, a key pair for the local LiveKit server (npm run livekit) is made once. */
let lkKey = get('LIVEKIT_API_KEY'), lkSecret = get('LIVEKIT_API_SECRET');
if (!lkKey && !production) {
  lkKey = `fl${crypto.randomBytes(6).toString('hex')}`; lkSecret = crypto.randomBytes(32).toString('hex');
  fs.appendFileSync(FILE, `\n# The local LiveKit server's keys (npm run livekit). Your own server uses its own.\nLIVEKIT_API_KEY=${lkKey}\nLIVEKIT_API_SECRET=${lkSecret}\n`);
}

export const env = {
  production,
  port: +get('PORT', 5320),
  host: get('HOST', '127.0.0.1'),
  appUrl: get('APP_URL', `http://localhost:${get('PORT', 5320)}`),
  secret,
  databaseUrl: get('DATABASE_URL', ''),          // empty: the built-in database in server/.data
  dataDir: get('DATA_DIR', path.join(ROOT, 'server/.data')),
  smtpUrl: get('SMTP_URL', ''),                  // empty: emails go to the local outbox page only
  mailFrom: get('MAIL_FROM', 'Flicky <hello@meetflicky.com>'),
  seedDemo: get('SEED_DEMO', production ? '0' : '1') === '1',      // the prototype's made-up families (never on a real install)
  trustProxy: get('TRUST_PROXY', production ? '127.0.0.1' : ''),   // who may set X-Forwarded-For: the local proxy only
  devTools: get('DEV_TOOLS', production ? '0' : '1') === '1',
  anthropicKey: get('ANTHROPIC_API_KEY', ''),    // empty: Flick runs on its rules
  livekit: { url: get('LIVEKIT_URL', production ? '' : 'ws://127.0.0.1:7880'), key: lkKey || '', secret: lkSecret || '' },
  stripe: { secret: get('STRIPE_SECRET_KEY', ''), webhookSecret: get('STRIPE_WEBHOOK_SECRET', '') },   // empty: the stand-in payment page (dev only)
};
