/* Loads every app on the running server (npm start) as a parent, a child, a facilitator and every staff role (each portal page that role may open), and lists page
   errors and failed API calls. Run: node scripts/server-sweep.mjs */
import { chromium } from 'playwright';
const B = 'http://localhost:5320';
const b = await chromium.launch();
const post = (p, ns, fn, ...args) => p.evaluate(([ns, fn, args]) => fetch(`/api/${ns}/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-flicky': '1' }, body: JSON.stringify({ args }) }).then(r => r.json()), [ns, fn, args]);
const signIn = async (p, who) => {
  await p.goto(B + '/');
  if (who.code) return post(p, 'auth', 'childSignIn', '246810', who.code);
  await post(p, 'auth', 'emailLink', who.email);
  const m = await (await p.request.get(`${B}/dev/outbox/latest?to=${who.email}`)).json();
  const r = await post(p, 'auth', 'verifyLink', new URL(m.link).searchParams.get('link'));
  if (r.data?.needs2fa) { const { code } = await (await p.request.get(`${B}/dev/totp?email=${who.email}`)).json(); await post(p, 'auth', 'verify2fa', r.data.challenge, code); }
};
const runs = [
  [{ email: 'wei.chen@family.example' }, ['/', '/onboarding/', '/ladder/', '/parent/', '/parent/#reports', '/parent/#progress', '/parent/#schedule', '/account/', '/account/#children']],
  [{ code: 'c_maya' }, ['/student/', '/student/#practice', '/student/#squad', '/student/#badges']],
  [{ email: 'grace@flicky.example' }, ['/facilitator/#today', '/facilitator/#squads', '/facilitator/#recaps', '/facilitator/#schedule']],
  /* Phase B5: every staff role, every portal page that role may open (read from the portal itself). */
  ...['owner', 'safety', 'support', 'finance', 'programme'].map(r => [{ email: `${r}@flicky.example`, portal: true }, ['/portal/']]),
];
for (const [who, pages] of runs) {
  const ctx = await b.newContext(); const p = await ctx.newPage(); const bad = [];
  p.on('pageerror', e => bad.push('pageerror ' + e.message.slice(0, 120)));
  p.on('console', m => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) bad.push('csp ' + m.text().slice(0, 140)); });
  p.on('response', r => { if (r.url().includes('/api/') && r.status() >= 500) bad.push(`${r.status()} ${r.url().split('/api/')[1]}`); });
  await signIn(p, who);
  for (const u of pages) { await p.goto(B + u); await p.waitForTimeout(1500); }
  let seen = pages.length;
  if (who.portal) {
    const list = await p.evaluate(() => window.FlickyPortal?.me?.pages || []);
    for (const pg of list) {
      await p.goto(`${B}/portal/#${pg}`); await p.waitForTimeout(900);
      const blank = await p.evaluate(() => (document.querySelector('main')?.innerText || '').trim().length < 20);
      if (blank) bad.push(`blank page #${pg}`);
    }
    seen += list.length;
  }
  console.log(JSON.stringify(who), `${seen} pages`, bad.length ? [...new Set(bad)] : 'clean');
  await ctx.close();
}
await b.close();
