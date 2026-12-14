/* Core records (users, families, children, squads, schools) as plain objects. Searchable fields are columns; the rest
   of each record lives in `data`. Secret columns (totp_secret, code_hash) never leave this file. */
const COLS = {
  users: { id: 'id', role: 'role', staffRole: 'staff_role', email: 'email', familyId: 'family_id', schoolId: 'school_id', twoFactor: 'two_factor' },
  families: { id: 'id' },
  children: { id: 'id', familyId: 'family_id', squadId: 'squad_id' },
  squads: { id: 'id' },
  schools: { id: 'id' },
};
const SECRET = new Set(['totp_secret', 'code_hash']);

export const toObj = (table, row) => {
  if (!row) return null;
  const out = { ...(row.data || {}) };
  for (const [k, c] of Object.entries(COLS[table])) if (row[c] !== null && row[c] !== undefined) out[k] = row[c];
  return out;
};

export function makeStore(db) {
  const col = (table, field) => { const c = COLS[table][field]; if (!c) throw new Error(`${table}.${field} is not a column`); return c; };
  const S = {
    get: async (table, id) => toObj(table, await db.one(`select * from ${table} where id = $1`, [id])),
    where: async (table, field, value) => (await db.all(`select * from ${table} where ${col(table, field)} = $1 order by id`, [value])).map(r => toObj(table, r)),
    all: async table => (await db.all(`select * from ${table} order by id`)).map(r => toObj(table, r)),
    /* Saves the whole record. Secret columns are left as they are. */
    put: async (table, obj, t = db) => {
      const cols = COLS[table], names = Object.values(cols), data = {};
      for (const [k, v] of Object.entries(obj)) if (!cols[k] && !SECRET.has(k)) data[k] = v;
      const vals = Object.keys(cols).map(k => obj[k] ?? (k === 'twoFactor' ? false : null));
      const ph = names.map((_, i) => `$${i + 1}`).concat(`$${names.length + 1}`);
      const upd = names.filter(n => n !== 'id').map(n => `${n} = excluded.${n}`).concat('data = excluded.data').join(', ');
      await t.q(`insert into ${table} (${names.join(', ')}, data) values (${ph.join(', ')}) on conflict (id) do update set ${upd}`, [...vals, JSON.stringify(data)]);
      return obj;
    },
    patch: async (table, id, patch) => { const cur = await S.get(table, id); if (!cur) return null; return S.put(table, { ...cur, ...patch }); },
    del: (table, id) => db.q(`delete from ${table} where id = $1`, [id]),
    /* Other collections (records table). */
    rec: {
      get: async (collection, id) => (await db.one('select data from records where collection = $1 and id = $2', [collection, id]))?.data ?? null,
      put: (collection, id, data) => db.q('insert into records (collection, id, data) values ($1, $2, $3) on conflict (collection, id) do update set data = excluded.data', [collection, id, JSON.stringify(data)]),
      list: async collection => (await db.all('select id, data from records where collection = $1 order by id', [collection])).map(r => r.data),
    },
  };
  return S;
}
