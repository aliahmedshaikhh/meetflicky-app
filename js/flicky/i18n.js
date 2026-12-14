/* Flicky translations and the language switcher. Shared by every app.

   Text in the apps is written in English and passed through L():
     L('Your step')                       -> the current language's text, or the English if there is none yet
     L('{name}’s best reason', { name })      -> placeholders in {braces} are filled in after translating
   Dictionaries live in i18n/<lang>/<app>.js and call Flicky.i18n.add('<lang>', { 'English text': 'translation' }).
   i18n/<lang>/common.js holds text shared by all apps. English needs no dictionary.

   The language is picked from ?lang=xx, then the saved choice, then the browser, then English.
   Arabic switches the whole page to right-to-left (<html dir="rtl">); CSS uses logical properties so layouts mirror.
   Changing language saves the choice and reloads the page. When the backend exists, the signed-in user's
   language setting should be saved on their profile too (see API-CONTRACT.md, profile.update). */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};

/* Languages offered: English, Arabic (right to left) and French. Add one here and add i18n/<code>/ files; nothing else
   changes. Indonesian is retired for now: its dictionaries are in _archive/i18n-id/. */
const LANGS = {
  en: { name: 'English', dir: 'ltr', locale: 'en-GB' },
  ar: { name: 'العربية', dir: 'rtl', locale: 'ar-AE-u-nu-latn', font: 'IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Baloo+Bhaijaan+2:wght@500;600;700;800' }, /* body text, and the headings every app's Arabic styles ask for */
  fr: { name: 'Français', dir: 'ltr', locale: 'fr-FR' },
};
const KEY = 'flicky-lang';
const store = { get: () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } }, set: v => { try { localStorage.setItem(KEY, v); } catch (e) { /* private mode: choice lasts this page only */ } } };

const pick = () => {
  const q = new URLSearchParams(location.search).get('lang');
  if (q && LANGS[q]) { store.set(q); return q; }
  const saved = store.get(); if (saved && LANGS[saved]) return saved;
  for (const l of navigator.languages || [navigator.language || 'en']) { const c = String(l).slice(0, 2).toLowerCase(); if (LANGS[c]) return c; }
  return 'en';
};
const lang = pick();
const meta = LANGS[lang];
/* English keeps the visitor's own English locale (dates like 10/12 vs 12/10). */
const locale = lang === 'en' && /^en/i.test(navigator.language || '') ? navigator.language : meta.locale;

const html = document.documentElement;
html.lang = lang; html.dir = meta.dir; html.classList.add(`lang-${lang}`);
if (meta.font) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${meta.font}&display=swap`; document.head.appendChild(l); }

const dicts = {};
const missing = new Set();
const add = (l, obj) => { Object.assign(dicts[l] = dicts[l] || {}, obj); };
const fill = (s, vars) => vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;
const L = (en, vars) => {
  if (en == null) return '';
  let s = en;
  if (lang !== 'en') { const t = dicts[lang]?.[en]; if (t) s = t; else missing.add(en); }
  return fill(s, vars);
};

/* Loads common.js and each app's dictionary for the current language. English loads nothing. */
const base = (() => { const s = document.currentScript?.src || ''; return s ? s.replace(/js\/flicky\/i18n\.js.*$/, '') : '../'; })();
const loadScript = src => new Promise(res => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = res; document.head.appendChild(s); });
const load = (...apps) => lang === 'en' ? Promise.resolve() : Promise.all(['common', ...apps].map(a => loadScript(`${base}i18n/${lang}/${a}.js`)));

const set = l => { if (!LANGS[l] || l === lang) return; store.set(l); const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u.toString()); };

/* The switcher: a labelled native select, so it works with keyboards, screen readers and phones. */
const switcher = (cls = '') => `<label class="lang-switch ${cls}"><span class="lang-switch__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg></span><span class="sr-only">${L('Language')}</span><select data-lang-switch>${Object.entries(LANGS).map(([c, m]) => `<option value="${c}" lang="${c}"${c === lang ? ' selected' : ''}>${m.name}</option>`).join('')}</select></label>`;
document.addEventListener('change', e => { if (e.target.matches?.('[data-lang-switch]')) set(e.target.value); });
/* Any element with [data-lang-slot] gets a switcher dropped in. */
const mount = (root = document) => root.querySelectorAll('[data-lang-slot]:not(:has(.lang-switch))').forEach(el => { el.insertAdjacentHTML('beforeend', switcher(el.dataset.langSlot || '')); });

/* Static HTML (the marketing site): elements marked data-i18n have their inner HTML translated, keyed by the English
   inner HTML with whitespace collapsed. data-i18n-attr="aria-label,alt,title,placeholder,content" translates attributes. */
const norm = s => s.replace(/\s+/g, ' ').trim();
const apply = (root = document) => {
  if (lang === 'en') return;
  root.querySelectorAll('[data-i18n]').forEach(el => { const k = el.dataset.i18n || norm(el.innerHTML); const t = dicts[lang]?.[k]; if (t) el.innerHTML = t; else missing.add(k); });
  root.querySelectorAll('[data-i18n-attr]').forEach(el => el.dataset.i18nAttr.split(',').forEach(a => { a = a.trim(); const v = el.getAttribute(a); if (!v) return; const t = dicts[lang]?.[norm(v)]; if (t) el.setAttribute(a, t); else missing.add(norm(v)); }));
};

const fmt = {
  date: (d, o) => new Date(d).toLocaleDateString(locale, o),
  time: (d, o = { hour: '2-digit', minute: '2-digit' }) => new Date(d).toLocaleTimeString(locale, o),
  number: (n, o) => new Intl.NumberFormat(locale, o).format(n),
  money: (amount, currency = 'USD') => new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount),
  list: a => { a = Array.isArray(a) ? a : Object.values(a || {}).flat(); try { return new Intl.ListFormat(locale, { type: 'conjunction' }).format(a); } catch (e) { return a.join(', '); } },
  /* One way to show a session time in every app: the family's (or squad's) time zone, short hour. */
  clock: (d, tz) => { try { return new Date(d).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: tz || undefined }); } catch (e) { return new Date(d).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }); } },
  when: (d, tz, o = { weekday: 'long', day: 'numeric', month: 'long' }) => { let day; try { day = new Date(d).toLocaleDateString(locale, { ...o, timeZone: tz || undefined }); } catch (e) { day = new Date(d).toLocaleDateString(locale, o); } return day + ' · ' + fmt.clock(d, tz); },
};

F.i18n = { LANGS, lang, dir: meta.dir, locale, add, load, set, switcher, mount, apply, fmt, missing: () => [...missing] };
F.L = L;
})();
