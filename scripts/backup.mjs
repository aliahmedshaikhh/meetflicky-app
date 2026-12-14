/* Backs up Flicky: every table and the private files, into one file.
     node scripts/backup.mjs                    -> BACKUP_DIR (default DATA_DIR/backups)/flicky-backup-<date>.jsonl.gz
     node scripts/backup.mjs --out /path/file.jsonl.gz
   With PostgreSQL it can run while Flicky runs (one consistent snapshot). With the built-in database (this Mac) stop
   Flicky first. Keeps the newest BACKUP_KEEP backups (default 14). Copy them off the server too (INSTALL.md). */
import path from 'node:path';
import { openDb } from '../server/lib/db.js';
import { env } from '../server/lib/env.js';
import { backup, prune } from '../server/lib/backup.js';

const arg = k => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : ''; };
const dir = process.env.BACKUP_DIR || path.join(env.dataDir, 'backups');
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const out = arg('out') || path.join(dir, `flicky-backup-${stamp}.jsonl.gz`);
const db = await openDb();
try {
  const r = await backup(db, { filesDir: path.join(env.dataDir, 'files'), out });
  console.log(`Backed up ${r.tables} tables (${r.rows} rows) and ${r.files} files to ${r.file}`);
  if (!arg('out')) prune(dir, +(process.env.BACKUP_KEEP || 14));
} finally { await db.close(); }
