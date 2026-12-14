/* Tokens, hashes and authenticator (TOTP, RFC 6238) codes. */
import crypto from 'node:crypto';
import { env } from './env.js';

export const token = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
export const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
/* Keyed hash for low-entropy secrets (family codes): useless without FLICKY_SECRET. */
export const hmac = (s, purpose = 'code') => crypto.createHmac('sha256', `${env.secret}:${purpose}`).update(String(s)).digest('hex');
export const id = p => `${p}_${crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, '').slice(0, 8).toLowerCase()}`;
export const safeEqual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const totpSecret = () => [...crypto.randomBytes(20)].map(b => B32[b & 31]).join('');
const b32decode = s => { let bits = '', out = []; for (const c of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v < 0) continue; bits += v.toString(2).padStart(5, '0'); } for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
export const totpAt = (secret, at = Date.now(), step = 30) => {
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / step)));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(ctr).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
};
/* Accepts the current code and one step either side, for clock drift. */
export const totpCheck = (secret, code, at = Date.now()) => /^\d{6}$/.test(String(code)) && [-1, 0, 1].some(d => safeEqual(totpAt(secret, at + d * 30e3), code));

/* Reversible encryption for the few secrets a person must be able to read again (the family code). */
const key = () => crypto.createHash('sha256').update(`${env.secret}:enc`).digest();
export const encrypt = s => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv); const out = Buffer.concat([c.update(String(s), 'utf8'), c.final()]); return [iv, c.getAuthTag(), out].map(b => b.toString('base64url')).join('.'); };
export const decrypt = s => { try { const [iv, tag, out] = String(s).split('.').map(x => Buffer.from(x, 'base64url')); const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(out), d.final()]).toString('utf8'); } catch { return null; } };
