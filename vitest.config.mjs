import { defineConfig } from 'vitest/config';

// Unit tests only. The browser journeys in tests/e2e run with Playwright (npm run test:e2e).
export default defineConfig({ test: { include: ['tests/unit/**/*.test.js'] } });
