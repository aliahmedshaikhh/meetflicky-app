/* Runs the prototype's rules (the mock/ files) inside an isolated Node sandbox with a stand-in browser window.
   `storage` is the window's localStorage and sessionStorage; the engine uses it to hand in the session and the data. */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.js';

export const FILES = ['js/flicky/i18n.js', 'js/flicky/api.js', 'mock/seed.js', 'mock/adapter.js', 'mock/live-engine.js', 'mock/live.js',
  'mock/flick-eval.js', 'mock/onboarding.js', 'mock/account.js', 'mock/student.js', 'mock/parent.js', 'mock/cards.js',
  'mock/ladder.js', 'mock/facilitator.js', 'mock/portal-seed.js', 'mock/portal.js', 'mock/emails.js', 'mock/weekly.js'];

export const memoryStorage = () => {
  const store = new Map();
  return { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: i => [...store.keys()][i] ?? null, get length() { return store.size; } };
};

export function makeSandbox(storage = memoryStorage()) {
  const noop = () => {};
  const el = () => ({ setAttribute: noop, appendChild: noop, addEventListener: noop, style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop }, querySelectorAll: () => [], querySelector: () => null });
  /* Short waits in the mock only imitate a network; on the server they run at once. */
  const fastTimeout = (fn, ms = 0, ...a) => setTimeout(fn, ms <= 400 ? 0 : ms, ...a);
  /* Phase B6: Math.random in the rules makes family codes, sign-up codes and ids; on the server it comes from the
     operating system's secure generator, so none can be predicted from others. */
  const buf = new Uint32Array(2);
  const secureRandom = () => { globalThis.crypto.getRandomValues(buf); return (buf[0] * 2 ** 21 + (buf[1] >>> 11)) / 2 ** 53; };
  const SafeMath = Object.create(Math, { random: { value: secureRandom } });
  const win = {
    localStorage: storage, sessionStorage: storage, console: { log: noop, warn: noop, error: (...a) => console.error('[rules]', ...a.map(x => x?.stack || x)), info: noop },
    setTimeout: fastTimeout, clearTimeout, setInterval: (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref?.(); return t; }, clearInterval, crypto: globalThis.crypto, Intl, Date, Math: SafeMath, JSON, URL, URLSearchParams, Promise,
    location: { href: 'http://localhost/', search: '', hash: '', pathname: '/', origin: 'http://localhost' }, navigator: { language: 'en', languages: ['en'] },
    history: { replaceState: noop, pushState: noop },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false, addEventListener: noop }),
    document: { documentElement: el(), body: el(), head: el(), createElement: el, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, readyState: 'complete' },
    BroadcastChannel: class { postMessage() {} close() {} addEventListener() {} }, CustomEvent: class {}, Event: class {}, fetch: () => Promise.reject(new Error('offline')),
  };
  win.window = win; win.self = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return { win, F: win.Flicky, M: win.Flicky.mock };
}
