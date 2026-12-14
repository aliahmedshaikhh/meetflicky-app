/* Loads the shared Flicky scripts (classic browser scripts) into a jsdom window, the way a page does. */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..');
export const CORE = ['js/flicky/i18n.js', 'js/flicky/api.js', 'mock/seed.js', 'mock/adapter.js', 'mock/live-engine.js', 'mock/live.js'];
export function load(extra = [], { url = 'http://localhost/student/', lang } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: lang ? `${url}?lang=${lang}` : url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  for (const f of [...CORE, ...extra]) w.eval(readFileSync(resolve(root, f), 'utf8'));
  /* Test-only: a made-up child added straight to the mock store for the signed-in parent's family (children.add is no
     longer part of the API; real children come through sign-up or family.addChildren). */
  w.Flicky.mock.testAddChild = kid => { const M = w.Flicky.mock, s = M.session(), n = Object.values(M.db().children).filter(c => c.familyId === s.familyId).length; const c = M.addChild(s.familyId, kid, n); M.save(); return JSON.parse(JSON.stringify(c)); };
  return w;
}
