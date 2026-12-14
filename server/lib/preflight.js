/* Phase B6: checks the settings before the server starts. Errors stop it (with what to fix); warnings are printed.
   On a developer's machine (http://localhost) only the dangerous combinations are errors. */
const loopback = h => ['127.0.0.1', '::1', 'localhost'].includes(String(h));

export function preflight(env) {
  const errors = [], warnings = [];
  const https = /^https:\/\//.test(env.appUrl);
  /* never: dev tools (sign-in links and staff codes on a web page) where others can reach the server */
  if (env.devTools && (https || !loopback(env.host) || env.production)) errors.push('DEV_TOOLS is on, but this server can be reached by others. Remove DEV_TOOLS from .env (it shows sign-in links and staff codes).');
  if (env.seedDemo && (https || env.production)) errors.push('SEED_DEMO is on: a real install must not start with the made-up families. Remove SEED_DEMO from .env.');
  if (env.production) {
    if (!https) errors.push('APP_URL must start with https:// (for example https://app.yourdomain.com).');
    if (String(env.secret || '').length < 32) errors.push('FLICKY_SECRET must be at least 32 characters. Make one with: openssl rand -hex 32');
    if (!env.databaseUrl) errors.push('DATABASE_URL is not set. A real install uses PostgreSQL (see INSTALL.md, step 3).');
    if (!env.smtpUrl) errors.push('SMTP_URL is not set: sign-in links and codes could not be emailed.');
    if (!/<?[^@\s]+@[^@\s]+>?/.test(env.mailFrom)) errors.push('MAIL_FROM must be an email address, for example "Flicky <hello@yourdomain.com>".');
    if (!env.trustProxy) warnings.push('TRUST_PROXY is empty: visitors\' addresses will be the proxy\'s, so limits apply to everyone together.');
    if (env.trustProxy === true || env.trustProxy === 'true') errors.push('TRUST_PROXY=true lets anyone fake their address. Set it to the proxy\'s address (127.0.0.1).');
  }
  const lk = env.livekit || {};
  if (!!lk.key !== !!lk.secret) errors.push('Set both LIVEKIT_API_KEY and LIVEKIT_API_SECRET, or neither.');
  if (env.production && lk.key && !/^wss:\/\//.test(lk.url || '')) errors.push('LIVEKIT_URL must start with wss:// (for example wss://live.yourdomain.com).');
  if (env.production && !lk.key) warnings.push('LiveKit is not set up: Squad Live has no voice.');
  const st = env.stripe || {};
  if (!!st.secret !== !!st.webhookSecret) errors.push('Set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, or neither.');
  if (env.production && !st.secret) warnings.push('Stripe is not set up: nobody can pay (the stand-in payment page is switched off outside development).');
  if (env.production && /^sk_test_/.test(st.secret || '')) warnings.push('Stripe is in test mode (sk_test_…): no real money moves.');
  if (env.production && !env.anthropicKey) warnings.push('ANTHROPIC_API_KEY is not set: Flick runs on its rules only.');
  return { errors, warnings };
}
