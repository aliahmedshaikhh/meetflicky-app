/* Restores a backup made by scripts/backup.mjs. Replaces EVERYTHING in the database and the private files folder.
     sudo systemctl stop flicky
     sudo -u flicky node scripts/restore.mjs --from /path/flicky-backup-<date>.jsonl.gz --yes
     sudo systemctl start flicky
   The .env must have the same FLICKY_SECRET as when the backup was made (it unlocks family codes and files). */
import path from 'node:path';
import { openDb } from '../server/lib/db.js';
import { env } from '../server/lib/env.js';
import { restore } from '../server/lib/backup.js';

const arg = k => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : ''; };
const from = arg('from');
if (!from || !process.argv.includes('--yes')) { console.error('Usage: node scripts/restore.mjs --from <backup file> --yes   (stop Flicky first; this replaces all data)'); process.exit(1); }
const db = await openDb();   /* creates any missing tables first */
try {
  const r = await restore(db, { filesDir: path.join(env.dataDir, 'files'), from });
  console.log(`Restored ${r.rows} rows in ${r.tables} tables and ${r.files} files, from a backup made ${new Date(r.madeAt).toISOString()}.`);
} finally { await db.close(); }
