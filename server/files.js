/* Phase B5: private files. Signed consent forms and data exports are stored encrypted (AES-256-GCM, a key derived from
   FLICKY_SECRET) in DATA_DIR/files, never in the web folder. They are only sent through a link signed for one file and a
   few minutes (or the export's days), so a link that leaks stops working. Expired exports are deleted by the jobs. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { id as newId, safeEqual } from './lib/crypto.js';

export const FORM_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/webp': 'webp' };
const MAGIC = { pdf: b => b.subarray(0, 4).toString() === '%PDF', jpg: b => b[0] === 0xff && b[1] === 0xd8, png: b => b.subarray(1, 4).toString() === 'PNG',
  webp: b => b.subarray(8, 12).toString() === 'WEBP', heic: b => b.subarray(4, 8).toString() === 'ftyp' && ['heic', 'heix', 'mif1', 'msf1', 'heis', 'hevc'].includes(b.subarray(8, 12).toString()), json: () => true };

export function makeFiles({ db, env, dir = null }) {
  const key = crypto.createHash('sha256').update(`${env.secret}:files`).digest();
  const mem = dir ? null : new Map();
  if (dir) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const where = id => path.join(dir, id.replace(/[^\w-]/g, ''));
  const seal = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); const out = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([iv, c.getAuthTag(), out]); };
  const open = buf => { const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28)); return Buffer.concat([d.update(buf.subarray(28)), d.final()]); };
  const sign = (id, exp) => crypto.createHmac('sha256', `${env.secret}:file-link`).update(`${id}.${exp}`).digest('base64url');

  const self = {
    /* -> the file's id. The type must match the bytes (a renamed file is refused). */
    put: async ({ kind, owner, name, type, data, expiresAt = null }) => {
      const ext = type === 'application/json' ? 'json' : FORM_TYPES[type];
      if (!ext || !MAGIC[ext](data)) throw Object.assign(new Error('That file type isn’t accepted'), { code: 'invalid', field: 'form' });
      const id = newId('file');
      if (mem) mem.set(id, seal(data)); else fs.writeFileSync(where(id), seal(data), { mode: 0o600 });
      await db.q('insert into files (id, kind, owner, name, type, size, at, expires_at) values ($1, $2, $3, $4, $5, $6, $7, $8)',
        [id, kind, owner, String(name).replace(/[\\/\0\r\n"]/g, '_').slice(0, 120), type, data.length, Date.now(), expiresAt]);
      return id;
    },
    /* A link to one file that works until `until` (default 10 minutes). */
    link: (id, until = Date.now() + 10 * 6e4) => `/files/${encodeURIComponent(id)}?e=${until}&s=${sign(id, until)}`,
    /* GET /files/:id?e=&s= -> { meta, data } or null */
    read: async (id, e, s) => {
      const exp = +e; if (!(exp > Date.now()) || !s || !safeEqual(sign(id, exp), s)) return null;
      const meta = await db.one('select * from files where id = $1', [id]); if (!meta) return null;
      if (meta.expires_at && meta.expires_at < Date.now()) return null;
      const raw = mem ? mem.get(id) : fs.existsSync(where(id)) ? fs.readFileSync(where(id)) : null; if (!raw) return null;
      return { meta, data: open(raw) };
    },
    remove: async id => { if (mem) mem.delete(id); else if (fs.existsSync(where(id))) fs.rmSync(where(id)); await db.q('delete from files where id = $1', [id]); },
    /* exports past their date, and every file of a deleted owner */
    sweep: async (liveOwners = null) => {
      for (const f of await db.all('select id, owner, expires_at from files')) {
        if ((f.expires_at && f.expires_at < Date.now()) || (liveOwners && !liveOwners.has(f.owner))) await self.remove(f.id);
      }
    },
  };
  return self;
}
