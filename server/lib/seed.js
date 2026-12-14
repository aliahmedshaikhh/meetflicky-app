/* First run: fills an empty database with the default config and the prototype's made-up data (no real people).
   Staff and facilitator accounts get an authenticator secret; on this Mac /dev/outbox shows their current codes. */
import { loadPrototypeDefaults } from './prototype-defaults.js';
import { makeStore } from './store.js';
import { hmac, encrypt, totpSecret } from './crypto.js';

const CORE = ['users', 'families', 'children', 'squads', 'schools'];
/* Phase B6: what a real install keeps from the prototype's data when the demo is off: content, not people. Every other
   collection starts empty (with its shape), and the prototype's seed steps are marked done so they don't run again. */
const CONTENT = ['version', 'seeded', 'questions', 'msgTemplates', 'adminSettings', 'trainingContent', 'currentQuestion', 'practiceSamples'];
const emptyLike = v => Array.isArray(v) ? [] : v && typeof v === 'object' ? {} : v;
export const withoutDemo = data => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, CONTENT.includes(k) ? v : emptyLike(v)]));
const SKIP = ['codeTries', 'pendingLinks', 'pendingChallenges', 'configPatch'];

export async function seedIfEmpty(db, { demo = true } = {}) {
  if (await db.one('select 1 from config')) return false;
  const { config, db: all } = loadPrototypeDefaults();
  const data = demo ? all : withoutDemo(all);
  const S = makeStore(db);
  await db.tx(async t => {
    await t.q('insert into config (id, data, patch, updated_at) values (1, $1, $2, $3)', [JSON.stringify(config), JSON.stringify(all.configPatch || {}), Date.now()]);
    for (const table of CORE) for (const rec of Object.values(data[table] || {})) {
      const { code, ...rest } = rec;
      await S.put(table, rest, t);
      if (table === 'families' && code) await t.q('update families set code_hash = $1, code_enc = $2 where id = $3', [hmac(code), encrypt(code), rec.id]);
      if (table === 'users' && rec.twoFactor) await t.q('update users set totp_secret = $1 where id = $2', [totpSecret(), rec.id]);
    }
    for (const [name, val] of Object.entries(data)) {
      if (CORE.includes(name) || SKIP.includes(name)) continue;
      const entries = val && typeof val === 'object' && !Array.isArray(val) ? Object.entries(val) : [['_', val]];
      for (const [k, v] of entries) await t.q('insert into records (collection, id, data) values ($1, $2, $3)', [name, k, JSON.stringify(v ?? null)]);
    }
  });
  return true;
}
