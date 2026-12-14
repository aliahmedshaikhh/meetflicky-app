/* API errors, with the codes the apps already understand (API-CONTRACT.md §1). */
export class ApiError extends Error {
  constructor(code, message, extra = {}) { super(message || code); this.code = code; this.extra = extra; }
}
export const E = (code, message, extra) => new ApiError(code, message, extra);
export const STATUS = { signed_out: 401, reauth: 401, forbidden: 403, not_found: 404, invalid: 400, locked: 429, rate_limited: 429, unavailable: 501, conflict: 409 };
