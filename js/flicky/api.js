/* Flicky data layer. Every app reads and writes data only through Flicky.api; no screen holds its own data.

   Flicky.api is whatever adapter was installed with Flicky.useAdapter(). Today that is the mock adapter
   (mock/adapter.js), which keeps made-up data in this browser. The backend team replaces it with a real adapter
   that implements the same functions (the full list, with inputs, outputs and who may call each one, is in
   API-CONTRACT.md). Every function returns a Promise. Errors are thrown as Flicky.ApiError with a code:
     'signed_out'  no session            'forbidden'  this role may not do this
     'not_found'   no such record        'invalid'    bad input (err.field names the field)
     'locked'      too many wrong tries (err.until is when it unlocks)
     'unavailable' the feature arrives in a later phase

   Pages start with Flicky.boot({ app, roles, signIn }), which loads translations, config and the session, and
   sends anyone with the wrong role to the sign-in page. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};

class ApiError extends Error {
  constructor(code, message, extra = {}) { super(message || code); this.name = 'ApiError'; this.code = code; Object.assign(this, extra); }
}
F.ApiError = ApiError;

/* The namespaces every adapter must provide. Functions inside them are listed in API-CONTRACT.md. */
const NAMESPACES = ['auth', 'config', 'profile', 'family', 'children', 'squads', 'sessions', 'reports', 'safety', 'messages', 'billing', 'practice', 'facilitator', 'admin', 'live', 'media', 'friendLinks', 'gifts', 'referrals', 'questions', 'reasoning', 'seasons', 'juniors', 'cards'];

F.useAdapter = adapter => {
  const gaps = NAMESPACES.filter(n => typeof adapter[n] !== 'object');
  if (gaps.length) console.warn('[Flicky] adapter is missing namespaces:', gaps.join(', '));
  F.api = adapter;
};

/* Shared helpers every app uses, so they all behave the same. */
F.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Another child as other children and families see them: the first name the server sent (never a surname), or "Someone". */
F.mateName = m => (m && typeof m.firstName === 'string' && m.firstName.trim()) ? m.firstName.trim() : F.L('Someone');

/* A sign-in link from an email arrives as ?link=<token>. Returns the token once and takes it out of the address bar,
   so it isn't kept in history or shared by accident. */
F.takeLinkToken = () => { try { const u = new URL(location.href), t = u.searchParams.get('link'); if (t) { u.searchParams.delete('link'); history.replaceState(null, '', u.toString()); } return t; } catch (e) { return null; } };

/* Prices always come from config, in the family's currency. */
F.price = (plan, cfg = F.config) => { const p = cfg?.plans?.[plan]; if (!p) return ''; const cur = cfg.currency || 'USD'; return F.i18n.fmt.money(p.price[cur], cur); };

/* Boot a page. roles: who may see it (omit for public pages). signIn: where to send everyone else. */
F.boot = async ({ app, roles, signIn } = {}) => {
  if (!F.api) throw new Error('[Flicky] no adapter installed');
  const [config, session] = await Promise.all([F.api.config.get(), F.api.auth.current(), F.i18n.load(app)]);
  F.config = config;
  if (roles && (!session || !roles.includes(session.role))) {
    if (signIn) { const u = new URL(signIn, location.href); u.searchParams.set('next', location.pathname + location.hash); location.replace(u.toString()); }
    throw new ApiError('signed_out');
  }
  F.session = session;
  F.i18n.apply();
  F.i18n.mount();
  return { config, session };
};

/* Shows an API error to the user in plain words. Apps pass their own toast function. */
F.errorText = err => err?.code === 'cancelled' ? '' : ({
  reauth: F.L('Please confirm it’s you first.'),
  signed_out: F.L('Please sign in again.'),
  forbidden: F.L('You can’t do that from this account.'),
  not_found: F.L('We couldn’t find that.'),
  invalid: F.L('Please check what you entered.'),
  locked: F.L('Too many tries. Ask your grown-up, or try again later.'),
  rate_limited: F.L('Too many tries. Please wait a few minutes and try again.'),
  unavailable: F.L('This isn’t available yet.'),
}[err?.code] || F.L('Something went wrong. Please try again.'));
})();
