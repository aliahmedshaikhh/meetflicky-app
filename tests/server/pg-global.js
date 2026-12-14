/* npm run test:server:pg: starts a throwaway PostgreSQL 16 (embedded-postgres, dev only) for the server tests, so the
   real-Postgres code path (server/lib/db.js with DATABASE_URL) is tested, then removes it. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

let pgi, dir;
export async function setup() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flicky-pg-'));
  pgi = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'test-only', port: 54329, persistent: false, onLog: () => {} });
  await pgi.initialise();
  await pgi.start();
  process.env.FLICKY_TEST_PG_URL = 'postgres://postgres:test-only@127.0.0.1:54329/postgres';
}
export async function teardown() {
  await pgi?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
