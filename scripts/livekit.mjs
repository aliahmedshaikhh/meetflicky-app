/* Starts the local LiveKit server (built from source into tools/ in Phase B4) with the keys in .env.
   Usage: npm run livekit. On your own server use LiveKit's Linux release and its own config instead. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { env, ROOT } from '../server/lib/env.js';

const bin = path.join(ROOT, 'tools/livekit-server');
if (!fs.existsSync(bin)) { console.error('No LiveKit server in tools/. See DEPENDENCIES.md (LiveKit) for how it was built.'); process.exit(1); }
if (!env.livekit.key || !env.livekit.secret) { console.error('LIVEKIT_API_KEY / LIVEKIT_API_SECRET missing in .env'); process.exit(1); }
const child = spawn(bin, ['--config', path.join(ROOT, 'server/livekit/dev.yaml')], {
  stdio: 'inherit', env: { ...process.env, LIVEKIT_KEYS: `${env.livekit.key}: ${env.livekit.secret}` },
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
child.on('exit', code => process.exit(code ?? 0));
