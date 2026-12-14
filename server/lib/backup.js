/* Phase B6: backup and restore. One file holds everything: every table (read in one consistent snapshot) and the
   private files folder (already encrypted). Works the same on PostgreSQL and the built-in PGlite.
   File format: gzip of JSON lines. {"k":"meta"}, then {"k":"table","name"}, {"k":"row","table","row"} lines, then
   {"k":"file","name","data":base64}. Restore needs the same FLICKY_SECRET (it decrypts family codes and files). */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const FORMAT = 1;
const tablesOf = async q => (await q("select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name", [])).rows.map(r => r.table_name);
const ident = n => { if (!/^[a-z_][a-z0-9_]*$/.test(n)) throw new Error(`Unexpected table name ${n}`); return `"${n}"`; };

/* -> { file, tables, rows, files } */
export async function backup(db, { filesDir, out }) {
  fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
  const tmp = `${out}.part`;
  const lines = [];
  let rows = 0, nfiles = 0, tables = [];
  await db.tx(async t => {
    await t.q('set transaction isolation level repeatable read', []).catch(() => {});   /* one snapshot (PostgreSQL) */
    tables = await tablesOf(t.q);
    lines.push(JSON.stringify({ k: 'meta', format: FORMAT, at: Date.now(), tables }));
    for (const name of tables) {
      lines.push(JSON.stringify({ k: 'table', name }));
      for (const row of (await t.q(`select * from ${ident(name)}`, [])).rows) { lines.push(JSON.stringify({ k: 'row', table: name, row })); rows++; }
    }
  });
  if (filesDir && fs.existsSync(filesDir)) for (const name of fs.readdirSync(filesDir)) {
    const p = path.join(filesDir, name); if (!fs.statSync(p).isFile()) continue;
    lines.push(JSON.stringify({ k: 'file', name, data: fs.readFileSync(p).toString('base64') })); nfiles++;
  }
  lines.push(JSON.stringify({ k: 'end', rows, files: nfiles }));
  await pipeline(Readable.from(lines.map(l => `${l}\n`)), zlib.createGzip(), fs.createWriteStream(tmp, { mode: 0o600 }));
  fs.renameSync(tmp, out);   /* a half-written backup never looks finished */
  return { file: out, tables: tables.length, rows, files: nfiles };
}

/* Replaces everything in the database (and the files folder) with the backup. Run with Flicky stopped. */
export async function restore(db, { filesDir, from }) {
  const rl = readline.createInterface({ input: fs.createReadStream(from).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  const items = []; let meta = null, end = null;
  for await (const line of rl) { if (!line) continue; const o = JSON.parse(line); if (o.k === 'meta') meta = o; else if (o.k === 'end') end = o; else items.push(o); }
  if (!meta || meta.format !== FORMAT || !end) throw new Error('This is not a complete Flicky backup.');
  const rows = items.filter(o => o.k === 'row'), files = items.filter(o => o.k === 'file');
  if (rows.length !== end.rows || files.length !== end.files) throw new Error('The backup is incomplete.');
  await db.tx(async t => {
    const have = await tablesOf(t.q);
    const missing = meta.tables.filter(n => !have.includes(n)); if (missing.length) throw new Error(`Start Flicky once first, so these tables exist: ${missing.join(', ')}`);
    await t.q(`truncate ${meta.tables.map(ident).join(', ')}`, []);
    /* parents before children (foreign keys) */
    const fks = (await t.q("select c.relname as child, p.relname as parent from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_class p on p.oid = k.confrelid where k.contype = 'f' and c.relname <> p.relname", [])).rows;
    const order = [], seen = new Set(), visit = n => { if (seen.has(n)) return; seen.add(n); fks.filter(f => f.child === n).forEach(f => visit(f.parent)); order.push(n); };
    meta.tables.forEach(visit);
    rows.sort((a, b) => order.indexOf(a.table) - order.indexOf(b.table));
    const json = new Set((await t.q("select table_name || '.' || column_name as k from information_schema.columns where table_schema = 'public' and data_type in ('json', 'jsonb')", [])).rows.map(r => r.k));
    for (const { table, row } of rows) {
      const cols = Object.keys(row);
      const vals = cols.map(c => (row[c] !== null && (json.has(`${table}.${c}`) || typeof row[c] === 'object') ? JSON.stringify(row[c]) : row[c]));
      await t.q(`insert into ${ident(table)} (${cols.map(ident).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`, vals);
    }
    /* counters (bigserial ids) continue after the restored rows */
    const serials = (await t.q("select table_name, column_name from information_schema.columns where table_schema = 'public' and column_default like 'nextval(%'", [])).rows;
    for (const { table_name: tn, column_name: cn } of serials) {
      await t.q(`select setval(pg_get_serial_sequence('${ident(tn)}', '${cn.replace(/[^a-z0-9_]/g, '')}'), coalesce((select max(${ident(cn)}) from ${ident(tn)}), 0) + 1, false)`, []);
    }
  });
  if (filesDir) {
    fs.mkdirSync(filesDir, { recursive: true, mode: 0o700 });
    for (const name of fs.readdirSync(filesDir)) fs.rmSync(path.join(filesDir, name), { force: true });
    for (const f of files) fs.writeFileSync(path.join(filesDir, path.basename(f.name)), Buffer.from(f.data, 'base64'), { mode: 0o600 });
  }
  return { tables: meta.tables.length, rows: rows.length, files: files.length, madeAt: meta.at };
}

/* Keeps the newest `keep` backups in a folder. */
export function prune(dir, keep = 14) {
  const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^flicky-backup-.*\.jsonl\.gz$/.test(f)).sort() : [];
  for (const f of list.slice(0, Math.max(0, list.length - keep))) fs.rmSync(path.join(dir, f));
  return list.length - Math.max(0, list.length - keep);
}
