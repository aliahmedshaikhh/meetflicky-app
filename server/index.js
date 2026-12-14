/* Starts the Flicky server: node server/index.js (or npm start). */
import { buildApp } from './app.js';
import { env } from './lib/env.js';
import { preflight } from './lib/preflight.js';

/* Phase B6: settings are checked first; a wrong setting stops the server with what to fix. */
const { errors, warnings } = preflight(env);
for (const w of warnings) console.warn(`Warning: ${w}`);
if (errors.length) { console.error(`Flicky can't start:\n${errors.map(e => `  - ${e}`).join('\n')}`); process.exit(1); }

const app = await buildApp();
await app.listen({ port: env.port, host: env.host });
console.log(`Flicky is running at ${env.appUrl}${env.devTools ? `  ·  emails: ${env.appUrl}/dev/outbox` : ''}`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await app.close(); process.exit(0); });
