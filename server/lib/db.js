/* The database. With DATABASE_URL set it uses a normal PostgreSQL server (production); without it, PGlite, a full
   Postgres that runs inside Node and keeps its files in server/.data (this Mac, tests). Same SQL on both. */
import fs from 'node:fs';
import path from 'node:path';
import { env, ROOT } from './env.js';

export async function openDb({ memory = false, dataDir = env.dataDir, databaseUrl = env.databaseUrl } = {}) {
  let q, close, transaction;
  if (databaseUrl && !memory) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: databaseUrl });
    q = (sql, params) => pool.query(sql, params);
    transaction = async fn => { const c = await pool.connect(); try { await c.query('begin'); const r = await fn({ q: (s, p) => c.query(s, p) }); await c.query('commit'); return r; } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); } };
    close = () => pool.end();
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    if (!memory) fs.mkdirSync(dataDir, { recursive: true });
    const pg = new PGlite(memory ? undefined : path.join(dataDir, 'pg'));
    await pg.waitReady;
    q = (sql, params) => pg.query(sql, params);
    transaction = fn => pg.transaction(tx => fn({ q: (s, p) => tx.query(s, p) }));
    close = () => pg.close();
  }
  const db = {
    q,
    one: async (sql, params) => (await q(sql, params)).rows[0] || null,
    all: async (sql, params) => (await q(sql, params)).rows,
    tx: transaction,
    close,
  };
  await migrate(db);
  return db;
}

async function migrate(db) {
  await db.q('create table if not exists migrations (name text primary key, at bigint not null)');
  const dir = path.join(ROOT, 'server/migrations');
  const done = new Set((await db.all('select name from migrations')).map(r => r.name));
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    await db.tx(async t => { for (const stmt of sql.split(/;\s*$/m).map(s => s.trim()).filter(s => s && !/^--[^\n]*$/.test(s))) await t.q(stmt); await t.q('insert into migrations (name, at) values ($1, $2)', [f, Date.now()]); });
  }
}
