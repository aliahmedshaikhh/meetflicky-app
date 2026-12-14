import { defineConfig } from 'vitest/config';

// Server tests: each file starts its own server on an in-memory database (npm run test:server).
// npm run test:server:pg runs the same tests on a real PostgreSQL 16 (tests/server/pg-global.js).
const pg = process.env.FLICKY_TEST_PG === '1';
export default defineConfig({ test: { include: ['tests/server/**/*.test.js'], environment: 'node', testTimeout: 30000, hookTimeout: 60000, ...(pg ? { globalSetup: ['tests/server/pg-global.js'] } : {}) } });
