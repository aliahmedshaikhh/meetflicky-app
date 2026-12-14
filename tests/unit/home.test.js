/* Homepage: every number on the marketing page comes from config, and every config text is translated. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.js';

const root = resolve(import.meta.dirname, '../..');
const read = f => readFileSync(resolve(root, f), 'utf8');
/* the [data-config] elements of index.html, as they are in the page */
const markup = () => {
  const html = read('index.html');
  const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  const head = [...html.matchAll(/<(title|meta)[^>]*data-config[^>]*>(?:[^<]*<\/title>)?/g)].map(m => m[0]).join('');
  return head + body;
};
function page(lang) {
  const w = load([], { url: 'http://localhost/', lang });
  w.document.body.innerHTML = markup();
  if (lang) for (const f of [`i18n/${lang}/common.js`, `i18n/${lang}/home.js`]) w.eval(read(f));
  w.console.warn = () => {};
  w.console.error = () => {};
  w.eval(read('js/home.js'));
  return w;
}
const text = (w, sel) => w.document.querySelector(sel).textContent.replace(/\s+/g, ' ').trim();
const cfg = w => JSON.parse(JSON.stringify(w.Flicky.mock.CONFIG));

describe('homepage config texts', () => {
  it('fills prices, plan details, minutes, ages and Sparks from config', () => {
    const w = page();
    w.Flicky.home.fill(cfg(w));
    expect(text(w, '[data-plan="playground"] [data-config="plan-name"]')).toBe('Playground');
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-name"]')).toBe('Squad Live');
    expect(text(w, '[data-plan="playground"] [data-config="plan-price"]')).toBe('$19');
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-price"]')).toBe('$79');
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-try"]')).toBe('Try Squad Live');
    expect(text(w, '[data-plan="playground"] [data-config="plan-mode"]')).toBe('Text sessions, 30 minutes');
    expect(text(w, '[data-plan="playground"] [data-config="plan-squad"]')).toBe('Squads of up to 12, twice a week');
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-squad"]')).toBe('Squads of 10, twice a week');
    expect(text(w, '#hero-h')).toBe('The thinking sport for kids growing up with AI');
    expect(text(w, '[data-config="hero-lead"]')).toBe('Twice a week, kids argue real questions in a small online squad. Flick scores their reasons and asks why. It never gives the answer.');
    expect(text(w, '[data-config="trial-short"]')).toBe('First session free. No card needed.');
    expect(text(w, '[data-config="menu-season"]')).toContain('12 weeks'); /* the Season track left the homepage (12 Dec 2026); the menu still carries the weeks */
    expect(text(w, '[data-config="report-h"]')).toBe('A report every Saturday');
    expect(text(w, '[data-config="trial-terms"]')).toBe('Your first session is free, no card needed. Nothing renews unless you pick a plan.');
  });

  it('follows a config change with no code change', () => {
    const w = page();
    const c = cfg(w);
    c.plans.squadlive.price.USD = 49; c.plans.squadlive.minutes = 50; c.plans.squadlive.perWeek = 3; c.plans.squadlive.squadMax = 6;
    c.trial = { days: 7, coversFirstSession: false, cardRequired: true, autoRenew: false };
    c.scoring.example = 3; c.scoring.faceoffAt = 4; c.scoring.maxDropPerSession = 2; c.ageBands = [{ id: 'a', min: 9, max: 15 }];
    c.season = { weeks: 10, reportDay: 0 };
    w.Flicky.home.fill(c);
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-price"]')).toBe('$49');
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-mode"]')).toBe('Voice and video, 50 minutes');
    expect(text(w, '[data-plan="squadlive"] [data-config="plan-squad"]')).toBe('Squads of 6, 3 times a week');
    expect(text(w, '[data-config="trial-short"]')).toBe('Try 7 days free.');
    expect(text(w, '[data-config="trial-terms"]')).toBe('Try 7 days free. Nothing renews unless you pick a plan.');
    expect(text(w, '[data-config="menu-season"]')).toContain('10 weeks');
    expect(text(w, '[data-config="report-h"]')).toBe('A report every Sunday');
    expect(text(w, '[data-config="ages-pill"]')).toBe('Ages 9–15');
    expect(w.document.querySelector('meta[name="description"]').getAttribute('content')).toMatch(/^3 times a week your child/);
  });

  it('hides a plan card when config no longer has that plan', () => {
    const w = page();
    const c = cfg(w); delete c.plans.playground;
    w.Flicky.home.fill(c);
    expect(w.document.querySelector('[data-plan="playground"]').hidden).toBe(true);
  });

  it('uses the Flicky words: no old vocabulary or religion question anywhere on the page', () => {
    const html = (read('index.html') + read('js/home.js')).replace(/https:\/\/[^'"\s]+/g, ''); // source links may name PISA (CLAUDE.md §3 exception)
    expect(html).not.toMatch(/\btribes?\b|\bArena\b|referee|\bjourney\b|\bseats?\b|\bchairs?\b|\bdesks?\b|Fair Play|JuniorBase|Secure a seat|PISA|World Bank|reasoning class|five zones/i);
    expect(html).not.toMatch(/⚡ points?/i);
    expect(read('index.html')).toContain('We never ask for religion, ethnicity or health information');
  });

  for (const lang of ['ar', 'fr']) {
    it(`has a ${lang} translation for every config text`, () => {
      const w = page(lang);
      w.Flicky.home.fill(cfg(w));
      expect(w.Flicky.i18n.missing()).toEqual([]);
      expect(text(w, '[data-config="ages-pill"]')).toContain('8'); // the ages come from config, in the pill over the headline
      expect(text(w, '[data-plan="squadlive"] [data-config="plan-name"]')).toBe('Squad Live'); // brand names stay in Latin script
    });
  }

  it('no longer ships an Indonesian homepage dictionary', () => {
    expect(existsSync(resolve(root, 'i18n/id/home.js'))).toBe(false);
  });
});

describe('homepage problem section', () => {
  const ALLOWED = ['ebu.ch', 'pewresearch.org', 'literacytrust.org.uk', 'commonsensemedia.org', 'oecd.org', 'oecdedutoday.com'];
  const LONDON = { tz: 'Europe/London' };
  const host = u => new URL(u).hostname;
  const allowed = u => ALLOWED.some(d => host(u) === d || host(u).endsWith('.' + d));

  it('sits straight after the hero and before What Flicky is (#why)', () => {
    const w = page();
    const main = w.document.querySelector('main') || w.document.body;
    const ids = [...w.document.querySelectorAll('section')].map(s => s.id || (s.classList.contains('hero') ? 'hero' : ''));
    const hero = ids.indexOf('hero');
    expect(hero).toBeGreaterThan(-1);
    expect(ids[hero + 1]).toBe('problem');
    expect(ids[hero + 2]).toBe('why');
    expect(main.querySelector('#problem-h').textContent.replace(/\s+/g, ' ').trim()).toBe('Kids get answers from AI in seconds. Few learn to check them.');
  });

  it('shows three worrying figures; only each source is a link, to an allowed site in a new tab', () => {
    const w = page();
    w.Flicky.home.problem(cfg(w), LONDON);
    const links = [...w.document.querySelectorAll('#problem-stats .pstat a')];
    expect(links).toHaveLength(3);
    for (const a of links) expect(a.classList.contains('pstat__src')).toBe(true); /* the card itself is not a link (12 Dec 2026) */
    const cards = [...w.document.querySelectorAll('#problem-stats .pstat')];
    expect(w.Flicky.home.PROBLEM_STATS).toHaveLength(3);
    for (const a of links) {
      expect(allowed(a.getAttribute('href'))).toBe(true);
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    }
    expect(cards.map(c => c.querySelector('.pstat__fig').textContent)).toEqual(['45%', 'Fewer than half', '1 in 3']);
    expect(cards[0].querySelector('.pstat__say').textContent).toBe('45% of AI chatbot answers about the news had at least one serious problem.');
    expect(w.document.querySelectorAll('#problem-stats .pstat__fl')).toHaveLength(3);
    expect(text(w, '#problem-sources')).toBe('Sources: EBU and BBC (2025); National Literacy Trust (2025); Common Sense Media (2025).');
  });

  it('every default figure has a source URL from an allowed domain', () => {
    const w = page();
    for (const s of [...w.Flicky.home.PROBLEM_STATS, ...w.Flicky.home.PROBLEM_GULF]) expect(allowed(s.url)).toBe(true);
  });

  it('reads the figures from config.home.problemStats when config has them', () => {
    const w = page();
    const c = cfg(w);
    c.home = { problemStats: w.Flicky.home.PROBLEM_STATS.slice(0, 2) };
    w.Flicky.home.problem(c, LONDON);
    expect(w.document.querySelectorAll('#problem-stats .pstat')).toHaveLength(2);
    expect(text(w, '#problem-sources')).toBe('Sources: EBU and BBC (2025); National Literacy Trust (2025).');
  });

  it('keeps PISA out of every heading and World Bank figures off the page (CLAUDE.md §3)', () => {
    const w = page();
    w.Flicky.home.fill(cfg(w));
    w.Flicky.home.problem(cfg(w), { tz: 'Asia/Dubai' });
    const heads = [...w.document.querySelectorAll('h1, h2, h3, title')].map(h => h.textContent).join(' ');
    expect(heads).not.toMatch(/PISA/i);
    expect(read('index.html') + w.document.body.textContent).not.toMatch(/World Bank/i);
  });

  it('shows the Gulf set to Gulf time zones and the default set elsewhere', () => {
    const w = page();
    const figs = () => [...w.document.querySelectorAll('#problem-stats .pstat__fig')].map(b => b.textContent);
    for (const tz of ['Asia/Dubai', 'Asia/Riyadh', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Bahrain', 'Asia/Muscat']) {
      w.Flicky.home.problem(cfg(w), { tz });
      expect(w.document.querySelector('#problem-stats').dataset.region).toBe('gulf');
      expect(figs()).toEqual(['54%', '45%', 'Fewer than half']);
    }
    expect(text(w, '#problem-sources')).toBe('Sources: OECD (2026); EBU and BBC (2025); National Literacy Trust (2025).');
    for (const tz of ['Europe/London', 'America/New_York', '']) {
      w.Flicky.home.problem(cfg(w), { tz });
      expect(figs()[0]).toBe('45%');
    }
  });

  it('reads the sets and regions from config when config has them', () => {
    const w = page();
    const c = cfg(w);
    c.home = { problemSets: { default: w.Flicky.home.PROBLEM_STATS.slice(0, 1), gulf: w.Flicky.home.PROBLEM_GULF.slice(0, 1) }, problemRegions: { gulf: { timeZones: ['Asia/Amman'] } } };
    w.Flicky.home.problem(c, { tz: 'Asia/Amman' });
    expect(text(w, '#problem-stats')).toContain('Saudi Arabia');
    w.Flicky.home.problem(c, { tz: 'Asia/Dubai' });
    expect(text(w, '#problem-stats')).toContain('news');
  });

  for (const lang of ['ar', 'fr']) {
    it(`translates the problem section into ${lang}`, () => {
      const w = page(lang);
      w.Flicky.home.problem(cfg(w), LONDON);
      w.Flicky.home.problem(cfg(w), { tz: 'Asia/Dubai' });
      expect(w.Flicky.i18n.missing()).toEqual([]);
      expect(w.document.querySelectorAll('#problem-stats .pstat')).toHaveLength(3);
      expect(w.document.querySelector('#problem-stats').dataset.region).toBe('gulf');
      if (lang === 'ar') {
        w.Flicky.home.problem(cfg(w), LONDON); // Arabic readers get the Gulf set wherever they are
        expect(w.document.querySelector('#problem-stats').dataset.region).toBe('gulf');
      }
    });
  }
});
