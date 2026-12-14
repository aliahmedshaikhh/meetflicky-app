/* Phase B5: emails in each reader's language. The rules (mock/emails.js) say who gets what; this file turns a letter
   { to, lang, tz, kind, vars, link } into text with the wording from config.emails, translated with
   i18n/<lang>/emails.js (keyed by the English text), and hands it to the mailer. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from './lib/env.js';

const LOCALE = { en: 'en-GB', ar: 'ar-AE-u-nu-latn', fr: 'fr-FR' };
export function loadDictionaries(langs = ['ar', 'fr']) {
  const dicts = {};
  for (const l of langs) {
    const file = path.join(ROOT, `i18n/${l}/emails.js`); if (!fs.existsSync(file)) continue;
    const ctx = vm.createContext({ Flicky: { i18n: { add: (lang, o) => { dicts[lang] = { ...(dicts[lang] || {}), ...o }; } } } });
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  }
  return dicts;
}

export function makeEmails({ mailer, appUrl, dicts = loadDictionaries(), log = console }) {
  const base = appUrl.replace(/\/+$/, '');
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));

  function render(letter, templates) {
    const lang = LOCALE[letter.lang] ? letter.lang : 'en', locale = LOCALE[lang], tz = letter.tz || undefined;
    const tr = en => (lang !== 'en' && dicts[lang]?.[en]) || en;
    const opt = o => { try { new Intl.DateTimeFormat(locale, { ...o, timeZone: tz }); return { ...o, timeZone: tz }; } catch (e) { return o; } };
    const value = v => {
      if (v == null) return '';
      if (typeof v !== 'object') return String(v);
      if ('t' in v) return fill(tr(v.t), v.vars ? Object.fromEntries(Object.entries(v.vars).map(([k, x]) => [k, value(x)])) : null);
      if ('date' in v) return new Date(v.date).toLocaleDateString(locale, opt({ day: 'numeric', month: 'long', year: 'numeric' }));
      if ('when' in v) { const o = { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }; try { return new Date(v.when).toLocaleString(locale, { ...o, timeZone: v.tz || tz }); } catch (e) { return new Date(v.when).toLocaleString(locale, o); } }
      if ('money' in v) { const [a, c] = v.money; return new Intl.NumberFormat(locale, { style: 'currency', currency: c, maximumFractionDigits: a % 1 ? 2 : 0 }).format(a); }
      if ('list' in v) { try { return new Intl.ListFormat(locale, { type: 'conjunction' }).format(v.list); } catch (e) { return v.list.join(', '); } }
      return '';
    };
    const t = templates[letter.kind]; if (!t) return null;
    const vars = Object.fromEntries(Object.entries(letter.vars || {}).map(([k, v]) => [k, value(v)]));
    if (letter.link) vars.link = /^https?:/.test(letter.link) ? letter.link : `${base}${letter.link}`;
    /* staff-written subjects and bodies are sent as written; only Flicky's own wording is translated */
    const own = ['broadcast', 'family_message'].includes(letter.kind);
    const subject = fill(own ? t.subject : tr(t.subject), vars).replace(/\s+/g, ' ').trim();
    const body = `${fill(own ? t.body : tr(t.body), vars).replace(/\n{3,}/g, '\n\n').trim()}\n\n${tr(templates.footer?.body || '')}`.trim();
    return { to: letter.to, subject, text: body, link: vars.link || null, lang };
  }

  return {
    render,
    /* letters -> how many were sent */
    send: async (letters, templates) => {
      let n = 0;
      for (const l of letters || []) {
        if (!l?.to) continue;
        const m = render(l, templates); if (!m) { log.warn?.(`No email wording for "${l.kind}"`); continue; }
        await mailer.send(m); n++;
      }
      return n;
    },
  };
}
