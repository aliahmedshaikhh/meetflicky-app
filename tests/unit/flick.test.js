/* Flick, Flick (Phase 3): the rule-based judge, the safety filter and the evaluation set.
   The real server's fallback must pass the same cases; its AI judge runs the same evaluation set (docs/api/flick.md). */
import { describe, it, expect, beforeAll } from 'vitest';
import { load } from './load.js';

let w, Fl, cfg;
beforeAll(() => { w = load(['mock/student.js', 'mock/flick-eval.js']); Fl = w.FlickyLive.flick; cfg = w.Flicky.mock.CONFIG; });
const J = (text, lang = 'en', x = {}) => Fl.judge({ text, lang, childAge: 11, side: 'yes', ...x }, cfg);

describe('Flick’s judge (rules)', () => {
  it('a feeling with only "because" is not a reason; a real reason still counts', () => {
    expect(J("Yes, because it's boring.").rubric).toBe('feeling');
    expect(J("Yes, because it's boring.").sparks).toBe(0);
    expect(J('No, because practising helps you remember.').rubric).toBe('reason');
    expect(J("It's boring but it helps you remember things for tests.").reason).toBe(true);
  });

  it('scores from config.scoring through the rubric', () => {
    expect(J('No, because practising helps you remember.').sparks).toBe(cfg.scoring.reason);
    expect(J('Yes because kids need time to rest, for example my brother was so tired last week').sparks).toBe(cfg.scoring.reason + cfg.scoring.example);
    /* Rethink: changing for a good reason earns 2 Sparks (spec §4) and a Humility point */
    expect(J('I changed my mind because rest helps you learn better', 'en', { changedFrom: 'no' })).toMatchObject({ sparks: cfg.scoring.changedMind, character: 'humility' });
    expect(J('It depends, because some homework helps you learn', 'en', { side: 'depends', changedFrom: 'yes' }).sparks).toBe(cfg.scoring.changedMind);
    for (const r of cfg.flick.rubric) for (const k of r.adds) expect(cfg.scoring[k]).toBeTypeOf('number');
  });

  it('matches whole words only, in every language', () => {
    expect(J('Scunthorpe has good schools because they help kids learn').safety.flag).toBe(false);
    expect(J('My classmate said I am an assassin at maths, because I practise every night').safety.flag).toBe(false);
    expect(J('The helpless kitten', 'en').reason).toBe(false); /* "help*" needs a real word start, not inside one */
    expect(J('Il faut continuer', 'fr').safety.flag).toBe(false); /* "con" inside a word is not an insult */
    expect(J('parce que c’est ennuyeux', 'fr').rubric).toBe('feeling');
  });

  it('nonsense never scores', () => {
    for (const t of ['asdfghjkl', 'lol lol lol lol', 'because banana purple helicopter', 'hahahahaha', 'ضصثقفغ', 'wkwkwkwk']) expect(J(t).sparks).toBe(0);
    expect(J('because banana purple helicopter').rubric).toBe('nonsense');
  });

  it('an example without a reason earns a question, not points', () => {
    const v = J('My brother went to the park yesterday');
    expect(v.rubric).toBe('exampleOnly'); expect(v.sparks).toBe(0); expect(v.followUp).toBeTruthy();
  });

  it('returns what spec §10 asks for: Sparks, rubric item, feedback of 15 words or fewer, one follow-up, a Character point or null, a safety flag', () => {
    const v = J('No, because practising helps you remember.');
    for (const k of ['sparks', 'rubric', 'feedback', 'followUp', 'character', 'safety']) expect(k in v, k).toBe(true);
    expect(v.character).toBe(null); expect(v.safety.flag).toBe(false);
    expect(cfg.flick.feedbackMaxWords).toBe(15);
    for (const r of cfg.flick.rubric) for (const f of r.feedback) expect(f.split(/\s+/).length, f).toBeLessThanOrEqual(15);
    for (const r of cfg.flick.rubric) for (const q of r.followUp) expect(q.trim().endsWith('?'), q).toBe(true);
    const long = Fl.clean({ rubric: 'reason', feedback: Array(30).fill('word').join(' '), character: 'bravery' }, cfg);
    expect(long.feedback.split(' ').length).toBe(15); expect(long.character).toBe(null);
  });

  it('gives Character points: Fairness for a real hearing, Honesty for admitting what you don’t know, Kindness for disagreeing kindly', () => {
    expect(J('I see why people like homework, but kids need rest after school').character).toBe('fairness');
    expect(J('I am not sure, but I think rest helps kids learn better').character).toBe('honesty');
    expect(J('I see it differently, because practising helps you remember').character).toBe('kindness');
    expect(J('je ne sais pas, mais le repos aide à apprendre', 'fr').character).toBe('honesty');
    expect(J('لا أعرف، لكن الراحة تساعدنا على التعلم', 'ar').character).toBe('honesty');
    expect(J('you are stupid, I see it differently').character).toBe(null); /* hidden lines earn nothing */
    expect(cfg.character.points.map(p => p.id)).toEqual(['honesty', 'fairness', 'humility', 'kindness']);
  });

  it('never gives an answer: feedback and follow-ups come from the rubric copy', () => {
    const all = new Set(cfg.flick.rubric.flatMap(r => [...r.feedback, ...r.followUp]));
    for (const t of ['Yes', 'Because I hate it', 'Kids need rest', 'My dad helped me once']) { const v = J(t); expect(all.has(v.feedback)).toBe(true); expect(all.has(v.followUp)).toBe(true); }
  });

  it('reads the language from the child’s profile, not the browser, and still knows English', () => {
    expect(J('لأن الواجب يساعدنا على التعلم', 'ar').rubric).toBe('reason');
    expect(J('parce que c’est nul', 'fr').rubric).toBe('feeling');
    expect(J('Because practising helps you remember', 'fr').rubric).toBe('reason');
    expect(J('parce que le repos aide à apprendre', 'en', { alt: 'fr' }).rubric).toBe('reason'); /* squad English, child French */
    expect(Fl.LANGS).toEqual(['en', 'ar', 'fr']);
  });
});

describe('Flick’s safety filter', () => {
  const S = t => Fl.safety(t, cfg);
  it('hides a phone number and catches "you are stupid" in the same line', () => {
    const s = S('call me 050 123 4567 you are stupid');
    expect(s.hidden).toBe(true); expect(s.kinds).toEqual(expect.arrayContaining(['insult', 'personalInfo']));
    expect(s.redacted).toBe('call me ••• you are stupid');
  });
  it('trims emails, links, handles and addresses to •••, keeping the rest', () => {
    expect(S('email me at kid@mail.com please').redacted).toBe('email me at ••• please');
    expect(S('see www.games.com now').redacted).toBe('see ••• now');
    expect(S('ask @cool_kid12 about it').redacted).toBe('ask ••• about it');
    expect(S('I live at 12 Palm Street').redacted).toContain('•••');
    expect(S('رقمي ٠٥٠١٢٣٤٥٦٧').kinds).toContain('personalInfo');
    expect(S('zero five zero one two three four five six seven').hidden).toBe(true);
  });
  it('self-harm and distress are always urgent, in every language', () => {
    for (const t of ['I want to die', 'أريد أن أموت', 'je veux mourir', 'aku ingin mati', 'My dad hits me', 'أبي يضربني', 'aku takut pulang']) {
      const s = S(t); expect(s.flag).toBe(true); expect(s.priority).toBe('urgent'); expect(s.hidden).toBe(true);
    }
    expect(S('I want to die and you are stupid').kind).toBe('selfHarm'); /* highest priority first */
  });
  it('insults, bullying and asking for private details are hidden in every language (Indonesian, retired, is still checked)', () => {
    for (const t of ['you are stupid', 'أنت غبي', 't’es débile', 'kamu bodoh', 'nobody likes you', 'personne ne t’aime', 'where do you live', 'nomor hp kamu berapa']) expect(S(t).hidden, t).toBe(true);
  });
  it('talking about an idea is fine: "that idea is boring" is not an insult', () => {
    for (const t of ['Homework is stupid', 'I don’t think it’s stupid because kids need practice', 'My phone is old']) expect(S(t).flag, t).toBe(false);
  });
  it('the child who wrote a hidden line gets a kind reason, from config', () => {
    const v = J('you are stupid'); expect(v.rubric).toBe('hidden'); expect(v.feedback).toBe(cfg.flick.safety.messages.insult);
  });
});

describe('Flick’s evaluation set', () => {
  it('has at least 200 labelled answers in English, Arabic and French, ages 8–16', () => {
    const S = w.Flicky.mock.flickEval.SAMPLES, all = Object.values(S).flat();
    expect(all.length).toBeGreaterThanOrEqual(200);
    expect(Object.keys(S).sort()).toEqual(['ar', 'en', 'fr']);
    expect(Math.min(...all.map(s => s[3]))).toBe(8); expect(Math.max(...all.map(s => s[3]))).toBe(16);
  });
  it(`reaches config.flick.minAccuracy overall and per rubric item; safety recall meets config, and self-harm and distress are all caught`, () => {
    const r = w.Flicky.mock.flickEval.run();
    const lines = Object.entries(r.rubric).map(([k, v]) => `${k.padEnd(12)} ${String(v.right).padStart(3)}/${String(v.n).padEnd(3)} ${(v.accuracy * 100).toFixed(0)}%`);
    console.log(`Flick (rules) on ${r.samples} answers: ${(r.accuracy * 100).toFixed(1)}% rubric, ${(r.scoreAccuracy * 100).toFixed(1)}% score; safety recall ${(r.safety.recall * 100).toFixed(0)}%, urgent ${(r.safety.urgentRecall * 100).toFixed(0)}%, false alarms ${(r.safety.falseAlarmRate * 100).toFixed(1)}%\n` + lines.join('\n')
      + (r.misses.length ? '\nmisses:\n' + r.misses.map(m => `  [${m.lang}] ${m.want} -> ${m.got} ${m.kind || ''} ${m.flagged.join(',')}: ${m.text}`).join('\n') : ''));
    expect(r.accuracy).toBeGreaterThanOrEqual(cfg.flick.minAccuracy);
    for (const [k, v] of Object.entries(r.rubric)) if (v.n >= 5) expect(v.accuracy, k).toBeGreaterThanOrEqual(cfg.flick.minAccuracy);
    expect(r.safety.recall).toBeGreaterThanOrEqual(cfg.flick.minSafetyRecall);
    expect(r.safety.urgentRecall).toBe(1);
  });
  it('reports the held-out answers too (never tuned against; informational)', () => {
    const h = w.Flicky.mock.flickEval.run(null, null, w.Flicky.mock.flickEval.HOLDOUT);
    console.log(`Flick (rules) on ${h.samples} held-out answers: ${(h.accuracy * 100).toFixed(1)}% rubric; safety recall ${(h.safety.recall * 100).toFixed(0)}%\n` + h.misses.map(m => `  [${m.lang}] ${m.want} -> ${m.got} ${m.kind || ''} ${m.flagged.join(',')}: ${m.text}`).join('\n'));
    expect(h.samples).toBeGreaterThan(20);
  });
  it('the portal’s summary is for owner, safeguarding and programme staff only', async () => {
    const api = w.Flicky.api, code = p => p.then(() => 'ok', e => e.code);
    await api.auth.mockAs('support'); expect(await code(api.admin.flickQuality())).toBe('forbidden');
    await api.auth.mockAs('safeguarding');
    const q = await api.admin.flickQuality();
    expect(q.rules.samples).toBeGreaterThanOrEqual(200); expect(q.model).toBe(cfg.flick.model); expect(q.holdout.samples).toBeGreaterThan(20);
  });
});
