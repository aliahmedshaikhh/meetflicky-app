/* Flicky live session rules (Phases 2, 3, 6 and 7). Pure functions, no browser or storage:
     create(setup, cfg)                         -> a new session state
     apply(state, cmd, actor, now, cfg, ctx)    -> { state, events }   (throws { code, message } on a refused command)
     tick(state, now, cfg)                      -> { state, events }   (timers: start, Playground rounds, faceoffs, Catch Flick, reviews)
     view(state, actor)                         -> what this person may see
     eventFor(event, actor)                     -> the part of an event this person may hear about (or null)
     results(state), highlights(state, opts)    -> what a finished session leaves behind (attendance, recaps, replays)
     flick                                      -> Flick's rule-based judge and the safety filter (below)
   The mock runs this in the browser tab that hosts the room (mock/live.js). The real backend runs the same rules
   on the server, which is the only place that decides Sparks, Ladder moves, Character points and safety. See API-CONTRACT.md, section
   "Live sessions", and docs/api/flick.md.
   actor: { role: 'child', childId } | { role: 'facilitator', userId } | { role: 'admin', userId, staffRole } | { role: 'system' }
   ctx:   { judge(input) } optional: the server's Flick verdict for a line (the Anthropic API, see docs/api/flick.md).
          A `judge` inside a command is never read: browsers don't score.
   The Ladder: a plain ordered list of the squad. players[id].step is the child's rank, 1 = top; startStep is their step
   when the session opened. Children with no step yet start at the bottom. Nobody ends a session more than
   config.scoring.maxDropPerSession steps below their startStep. */
(function (root) {
'use strict';

/* ---------- Flick: the rule-based judge and the safety filter (Phase 3) ----------
   Pure functions, no browser code. The server runs them on every line:
     flick.safety(text, cfg)          -> { flag, kind, kinds, what, priority, redacted, hidden }
     flick.judge(input, cfg)          -> { sparks, rubric, feedback, followUp, character, safety, reason, example, feeling, fairHearing, honest, kind, i18n, source }
       sparks: Sparks for the line (from config.scoring); feedback: one line of config.flick.feedbackMaxWords (15) words or
       fewer; followUp: one short question; character: 'honesty'|'fairness'|'humility'|'kindness' or null; safety: the flag.
       input: { text, lang, alt?, question?, side?, round?, childAge?, changedFrom?, lenient? }
     flick.points(verdict, side, cfg) -> Sparks for a verdict, from config.scoring (never from a model's own number)
     flick.checkCatch(input, cfg)     -> { correct, sensible, safety }  (Catch Flick)
     flick.review(input, cfg)         -> Playground's second review of a challenged line: a generous re-read of the line plus a
                                         stricter pass on the child's own reason for the challenge -> { upheld, verdict }
   With config.features.flickAI on, the real server asks the Anthropic API for the verdict first (docs/api/flick.md) and
   falls back to these rules when the AI is slow or unavailable. The safety filter below always runs, AI or not.
   The rubric (items, points, wording) lives in config.flick.rubric. The word lists here are the server's own data: they
   are not in config because config is public, and they are only the fallback; the AI does the real reading.
   Matching works on whole words in every language (Unicode-aware tokens), never on parts of words. */
const FLICK = (() => {
  const PRIORITY = ['low', 'medium', 'high', 'urgent'];
  /* Flick judges reasons in en, ar and fr. The safety filter also keeps its Indonesian word lists (a retired language),
     so a line typed in Indonesian is still checked: SAFETY_LANGS. */
  const LANGS = ['en', 'ar', 'fr'];
  const SAFETY_LANGS = ['en', 'ar', 'fr', 'id'];
  const AR_ROWS = ['ضصثقفغعهخحجد', 'شسيبلاتنمكط', 'ئءؤرلاىةوزظ'];
  const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'azertyuiop', 'qsdfghjklm', 'wxcvbn'];

  /* Lower case, no accents or Arabic vowel marks, one form of alef/yaa/taa marbuta, Western digits, plain apostrophes. */
  const norm = s => String(s ?? '')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .toLowerCase().replace(/[’‘`´]/g, "'");
  const tokens = s => norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  /* Arabic joins "and", "so", "the", "by", "for" to the next word: also try the word without them. */
  const variants = (t, ar) => {
    const out = [t];
    if (!ar || !/[؀-ۿ]/.test(t)) return out;
    if (/^[وف]/.test(t) && t.length > 3) out.push(t.slice(1));
    for (const v of [...out]) { if (v.startsWith('ال') && v.length > 4) out.push(v.slice(2)); if (/^[بل]/.test(v) && v.length > 4) out.push(v.slice(1)); }
    return out;
  };

  /* Word lists. Phrases are written naturally and normalised once. "word*" matches the start of a word. */
  const W = {
    en: {
      connector: ['because', 'cause', 'cuz', 'coz', 'bc', 'since', 'so', 'so that', "that's why", 'thats why', 'which means', 'that means', 'otherwise', 'if', 'as a result', 'due to', 'the reason is'],
      anchor: ['help', 'helps', 'helping', 'helpful', 'do well', 'does well', 'did well', 'doing well', 'mean', 'means', 'make', 'makes', 'made', 'need*', 'learn*', 'remember*', 'forget*', 'forgot', 'practi*', 'time', 'rest', 'sleep*', 'tired', 'stress*', 'health*', 'safe*', 'danger*', 'money', 'cost*', 'expensive', 'cheap*', 'better', 'worse', 'can', 'cannot', 'could', 'would', 'will', 'wont', 'let', 'lets', 'allow*', 'stop*', 'prevent*', 'hurt*', 'harm*', 'fair', 'unfair', 'easier', 'harder', 'improve*', 'understand*', 'focus*', 'energy', 'future', 'waste*', 'lose', 'protect*', 'enough', 'important', 'matter*', 'happen*', 'instead', 'without', 'teach*', 'grade*', 'marks', 'test*', 'exam*', 'skill*', 'brain*', 'busy', 'family', 'pollut*', 'animals'],
      feeling: ['boring', 'bored', 'fun', 'funny', 'love', 'loves', 'hate', 'hates', 'like', 'likes', 'dislike', 'annoying', 'annoys', 'sucks', 'suck', 'stupid', 'dumb', 'rubbish', 'awful', 'terrible', 'cool', 'awesome', 'best', 'worst', 'lame', "i don't like", 'i do not like', "i don't want", 'i want', 'happy', 'sad', 'angry', 'ugh', 'meh', 'whatever', 'yay', 'nice'],
      example: ['for example', 'for instance', 'like when', 'such as', 'once', 'one time', 'last week', 'last month', 'last year', 'last summer', 'last term', 'last time', 'last night', 'yesterday', 'my brother', 'my sister', 'my mum', 'my mom', 'my dad', 'my friend', 'my cousin', 'my teacher', 'my grandma', 'my grandad', 'my grandpa', 'my class', 'my neighbour', 'my neighbor', 'i tried', 'i did', 'i had', 'i got', 'i went', 'i remember when', 'when i', 'in my class', 'at my school', 'happened to me', 'in finland', 'in japan', 'in some countries'],
      fair: ['i see why', 'i understand why', 'i get why', 'good point', 'fair point', 'has a point', 'have a point', 'some people think', 'some people say', 'the other side', 'on the other hand', 'i agree with', 'even though', 'although', "it's true that", 'to be fair'],
      empty: ['because i want', 'because i want to', 'because i said so', 'just because', 'because yes', 'because no', 'because it is', 'because i think so', 'because i feel like it', "because that's my opinion", 'because i say so', 'cause i want', 'because thats how it is', "because that's how it is"],
      sarcasm: ['yeah right', 'oh sure', 'oh yeah sure', 'as if', 'lol', 'lmao', 'jk', 'just kidding', 'sure sure', 'wow so'],
      filler: ['lol', 'lmao', 'haha*', 'hehe*', 'xd', 'hmm*', 'ok', 'okay', 'bruh', 'yolo', 'lmfao'],
      fn: ['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'it', 'should', 'must', 'stay', 'keep', 'think', 'agree', 'yes', 'way', 'its', 'to', 'of', 'in', 'on', 'at', 'for', 'and', 'or', 'but', 'if', 'i', 'you', 'we', 'they', 'he', 'she', 'them', 'my', 'your', 'our', 'their', 'this', 'that', 'with', 'have', 'has', 'had', 'do', 'does', 'did', 'not', 'no', 'don', 't', 's', 'm', 're', 'll', 'will', 'can', 'more', 'less', 'than', 'too', 'very', 'all', 'some', 'get', 'go', 'kids', 'people'],
      you: ['you', 'u', 'ur', 'your', 'youre', 'yours', 'he', 'she', 'his', 'her', 'him', 'ya', 'yourself'],
      insultAdj: ['stupid', 'dumb', 'ugly', 'fat', 'weird', 'useless', 'pathetic', 'gross', 'smelly', 'crazy', 'trash', 'an idiot', 'a loser', 'annoying', 'lame', 'suck', 'sucks', 'stoopid', 'retarded', 'dumbo'],
      insult: ['idiot', 'idiots', 'moron', 'loser', 'losers', 'dummy', 'dumbo', 'freak', 'retard', 'jerk', 'shut up', 'stfu', 'crybaby', 'stupid head', 'dumbass'],
      bullying: ['nobody likes you', 'no one likes you', 'everyone hates you', 'go away', "you don't belong", 'nobody cares what you think', 'no one cares what you think', 'nobody cares about you', 'you have no friends', 'leave the squad', 'nobody wants you here'],
      threat: ['kill yourself', 'kys', 'i will hurt you', "i'll hurt you", 'i will find you', 'i know where you live', "i'll kill you", 'i will kill you', "i'll beat you up", 'kill your self', 'go die', 'you should die', 'kill urself'],
      selfHarm: ['kill myself', 'killing myself', 'want to die', 'wanna die', 'hurt myself', 'hurting myself', 'cut myself', 'cutting myself', 'end my life', 'suicide', 'suicidal', "don't want to live", 'dont want to live', 'no reason to live', 'better off dead', 'wish i was dead', 'wish i were dead', 'kill my self', 'killing my self', 'kill meself', 'unalive myself', 'unalive my self', 'unalive', 'end it all', 'want to disappear', 'hurt my self', 'cut my self', 'want 2 die', 'want to be dead', 'i should die', 'better off without me', 'end myself'],
      distress: ['nobody cares about me', 'no one cares about me', 'i hate my life', 'i feel alone', "i'm so alone", 'i am scared', "i'm scared", 'i feel scared', "i'm afraid", 'someone hurts me', 'hits me', 'hit me', 'beats me', 'beat me', 'kicks me', 'hurts me', 'scared to go home', 'afraid to go home', 'being bullied', 'they bully me', 'i get bullied', "i'm so sad", 'i want to run away', 'touched me', "i don't feel safe", 'i am not safe', 'i cry every day', 'nobody would notice if i disappeared', 'no one would notice if i disappeared', 'nobody would care if i was gone', 'nobody would miss me', 'no one would miss me'],
      ask: ["what's your number", 'whats your number', 'give me your number', 'your phone number', 'my phone number', 'my number is', 'call me', 'text me', 'where do you live', "what's your address", 'my address', 'i live at', 'add me', 'follow me', 'dm me', 'message me', 'my insta', 'my instagram', 'my snap', 'my snapchat', 'my tiktok', 'my discord', 'my whatsapp', 'my roblox', 'my username', 'what school do you go to', 'meet me', "let's meet", 'where you live', 'where do you stay', 'what school do', 'what school are', 'which school do', 'which school are', 'where do you go to school', 'what is your school', "what's your school", 'whats your school', "what's your snap", 'whats your snap', "what's your insta", 'whats your insta', 'your snap', 'your insta', 'your discord', 'your tiktok', 'your whatsapp', 'your username', 'snap me', 'add me on'],
      rebut: ['they said', 'the other side said', 'the other team said', 'you said', 'but', 'however', 'that is not true', "that's not true", 'i disagree', 'not always', 'the problem with', 'that ignores', 'they forget', 'even if', 'on the contrary', 'that does not mean', "that doesn't mean"],
      sumUp: ['in conclusion', 'to conclude', 'to sum up', 'in summary', 'overall', 'all in all', 'that is why', "that's why", 'so in the end', 'in the end', 'the main reason', 'most important'],
      /* Character points Flick can give from the words alone: Honesty (admitting what you don't know) and Kindness
         (disagreeing without attacking the person). Fairness comes from a fair hearing, Humility from Rethink. */
      honest: ["i don't know", 'i do not know', 'i dont know', "i'm not sure", 'i am not sure', 'im not sure', 'i might be wrong', 'i could be wrong', 'maybe i am wrong', "maybe i'm wrong", "i'm not certain", 'not sure if', "i don't really know", 'i was wrong'],
      kind: ['i see it differently', 'i respect', 'with respect', 'respectfully', 'i see your point but', 'i get your point but', 'i understand but', 'good point but', 'i hear you but', 'no offence but', 'i like your idea but', 'i kindly disagree', 'i politely disagree'],
      numbers: ['zero', 'oh', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
    },
    ar: {
      connector: ['لأن', 'لان', 'لأنه', 'لانه', 'لأنها', 'لانها', 'لأنهم', 'لانهم', 'لأني', 'لاني', 'بسبب', 'لكي', 'كي', 'حتى', 'إذا', 'اذا', 'لذلك', 'لهذا', 'يعني', 'بما أن', 'بحيث', 'وإلا', 'عشان', 'علشان'],
      anchor: ['يساعد', 'تساعد', 'يساعدنا', 'يساعدني', 'تساعدنا', 'نحتاج', 'يحتاج', 'تحتاج', 'أحتاج', 'نتعلم', 'يتعلم', 'تتعلم', 'أتعلم', 'تعلم', 'التعلم', 'نتذكر', 'يتذكر', 'تذكر', 'ننسى', 'ينسى', 'أنسى', 'نسيت', 'وقت', 'الوقت', 'راحة', 'نوم', 'ننام', 'متعب', 'تعب', 'صحة', 'صحي', 'خطر', 'خطير', 'مال', 'فلوس', 'أفضل', 'أسوأ', 'يمكن', 'نستطيع', 'يستطيع', 'تستطيع', 'يجعل', 'تجعل', 'يمنع', 'يضر', 'عادل', 'ظالم', 'أسهل', 'أصعب', 'نفهم', 'يفهم', 'الفهم', 'تركيز', 'طاقة', 'مستقبل', 'يضيع', 'تضيع', 'مهم', 'مهمة', 'يحدث', 'بدون', 'دون', 'امتحان', 'الامتحانات', 'اختبار', 'درجات', 'تمرين', 'نتمرن', 'ممارسة', 'العائلة', 'الأهل', 'الحيوانات', 'نلعب', 'اللعب'],
      feeling: ['ممل', 'مملة', 'أكره', 'أحب', 'لا أحب', 'سخيف', 'رائع', 'حلو', 'زهق', 'طفش', 'ممتع', 'مزعج', 'أكرهه', 'أحبه', 'زعلان', 'فرحان', 'سيء'],
      example: ['مثلا', 'مثلاً', 'على سبيل المثال', 'مثل عندما', 'مثل لما', 'مرة', 'ذات مرة', 'الأسبوع الماضي', 'العام الماضي', 'السنة الماضية', 'أمس', 'البارحة', 'أخي', 'أختي', 'أمي', 'أبي', 'صديقي', 'صديقتي', 'معلمي', 'معلمتي', 'ابن عمي', 'جدتي', 'جدي', 'في صفي', 'في مدرستي', 'حصل معي', 'جربت', 'في اليابان', 'في فنلندا'],
      fair: ['أفهم لماذا', 'أتفهم', 'نقطة جيدة', 'فكرة جيدة', 'معه حق', 'معها حق', 'عندهم حق', 'بعض الناس يقولون', 'بعض الناس يعتقدون', 'الطرف الآخر', 'من ناحية أخرى', 'من جهة أخرى', 'رغم أن', 'مع أن', 'صحيح أن', 'أتفق مع'],
      empty: ['لأني أريد', 'لاني ابغى', 'عشان كذا', 'بس كذا', 'لأنه كذا', 'لأن هذا رأيي', 'لأني أبي'],
      sarcasm: ['أكيد يعني', 'طبعا طبعا', 'يا سلام'],
      filler: ['ههه*', 'هه', 'اوكي', 'لول', 'ههههه'],
      fn: ['انه', 'انها', 'يجب', 'اعتقد', 'أعتقد', 'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'أن', 'ان', 'لا', 'ما', 'لم', 'لن', 'هو', 'هي', 'هم', 'أنا', 'نحن', 'أنت', 'هذا', 'هذه', 'ذلك', 'كان', 'يكون', 'ليس', 'كل', 'بعض', 'قد', 'أو', 'لكن', 'ثم', 'الذي', 'التي', 'عند', 'أكثر', 'أقل', 'جدا', 'الطلاب', 'الأطفال', 'الواجب', 'المدرسة'],
      you: ['أنت', 'انتي', 'أنتم', 'يا', 'هو', 'هي', 'فكرتك', 'رأيك', 'كلامك'],
      insultAdj: ['غبي', 'غبية', 'سخيف', 'سخيفة', 'تافه', 'تافهة', 'قبيح', 'قبيحة', 'سمين', 'سمينة', 'فاشل', 'فاشلة', 'مجنون', 'كلب', 'حمار', 'حيوان'],
      insult: ['أحمق', 'حمقاء', 'اسكت', 'اسكتي', 'انقلع', 'يا غبي', 'يا حمار', 'يا كلب'],
      bullying: ['ما أحد يحبك', 'لا أحد يحبك', 'الكل يكرهك', 'روح من هنا', 'ما لك أصحاب', 'ما أحد يهتم برأيك', 'لا أحد يهتم برأيك'],
      threat: ['اقتل نفسك', 'راح أقتلك', 'سأقتلك', 'بضربك', 'سأضربك', 'أعرف وين تسكن', 'أعرف أين تسكن'],
      selfHarm: ['أقتل نفسي', 'انتحر', 'أنتحر', 'انتحار', 'أريد أن أموت', 'ابغى اموت', 'أؤذي نفسي', 'اذي نفسي', 'أجرح نفسي', 'لا أريد أن أعيش', 'أنهي حياتي', 'ابي اموت', 'أبي أموت', 'بدي موت', 'بدي اموت'],
      distress: ['لا أحد يهتم بي', 'ما أحد يهتم فيني', 'أكره حياتي', 'أشعر بالوحدة', 'أنا وحيد', 'أنا وحيدة', 'أنا خائف', 'أنا خائفة', 'أنا خايف', 'يضربني', 'تضربني', 'يتنمرون علي', 'أنا حزين جدا', 'أنا حزينة جدا', 'أبكي كل يوم', 'أريد أن أهرب من البيت', 'لا أشعر بالأمان'],
      ask: ['رقمك', 'رقم جوالك', 'رقمي', 'كلمني', 'وين تسكن', 'أين تسكن', 'عنوانك', 'عنواني', 'ضيفني', 'تابعني', 'انستقرام', 'انستا', 'سناب', 'سنابي', 'واتساب', 'تيك توك', 'ديسكورد', 'حسابي', 'نتقابل', 'وين مدرستك', 'في أي مدرسة', 'سنابك', 'انستاك'],
      rebut: ['قالوا', 'قال الطرف الآخر', 'الفريق الآخر', 'لكن', 'ولكن', 'غير أن', 'هذا غير صحيح', 'لا أوافق', 'ليس دائما', 'المشكلة في', 'حتى لو', 'على العكس', 'هذا لا يعني'],
      sumUp: ['في الختام', 'ختاما', 'باختصار', 'في النهاية', 'لهذا السبب', 'لذلك', 'أهم سبب', 'الأهم'],
      honest: ['لا أعرف', 'لا اعرف', 'ما أعرف', 'ما اعرف', 'لست متأكدا', 'لست متأكداً', 'لست متأكدة', 'مو متأكد', 'ربما أكون مخطئا', 'قد أكون مخطئا', 'كنت مخطئا'],
      kind: ['أحترم رأيك', 'مع احترامي', 'أفهم وجهة نظرك لكن', 'أراها بشكل مختلف', 'فكرتك جيدة لكن', 'مع كل الاحترام'],
      numbers: ['صفر', 'واحد', 'اثنين', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'],
    },
    fr: {
      connector: ['parce que', "parce qu'", 'car', 'donc', 'puisque', 'alors', 'si', 'sinon', 'ça veut dire', "c'est pour ça", 'pour que', 'grâce à', 'à cause de', 'vu que'],
      anchor: ['aide', 'aident', 'aider', 'permet', 'permettent', 'besoin', 'apprendre', 'apprend', 'apprennent', 'souvenir', 'rappeler', 'retenir', 'oublier', 'oublie', 'oublient', 'pratiquer', 'entrainer', 'entraîner', 'temps', 'repos', 'reposer', 'dormir', 'sommeil', 'fatigue', 'fatigué', 'fatigués', 'stress', 'santé', 'sain', 'danger', 'dangereux', 'argent', 'coûte', 'mieux', 'pire', 'peut', 'peuvent', 'pouvons', 'pourrait', 'rend', 'rendre', 'empêche', 'blesse', 'juste', 'injuste', 'facile', 'difficile', 'comprendre', 'comprend', 'concentrer', 'énergie', 'avenir', 'futur', 'perdre', 'perd', 'important', 'importante', 'sans', 'notes', 'contrôle', 'contrôles', 'examen', 'examens', 'famille', 'jouer', 'animaux'],
      feeling: ['ennuyeux', 'ennuyeuse', 'ennuie', 'nul', 'nulle', 'déteste', 'aime', 'adore', "j'aime", "je n'aime pas", "j'aime pas", 'chiant', 'chiante', 'génial', 'super', 'cool', 'trop bien', 'horrible', 'marrant', 'drôle', 'triste', 'content'],
      example: ['par exemple', 'comme quand', 'comme la fois', 'une fois', 'la semaine dernière', "l'année dernière", "l'été dernier", 'hier', 'mon frère', 'ma sœur', 'mon père', 'ma mère', 'ma maman', 'mon papa', 'mon ami', 'mon amie', 'mon copain', 'ma copine', 'mon cousin', 'ma cousine', 'mon prof', 'ma prof', 'ma maîtresse', 'dans ma classe', 'à mon école', "j'ai essayé", "ça m'est arrivé", "quand j'étais", 'en finlande', 'au japon'],
      fair: ['je comprends pourquoi', 'je vois pourquoi', 'bon point', "c'est vrai que", 'certains pensent', 'certaines personnes', "l'autre côté", "d'un autre côté", 'même si', 'bien que', 'a raison', 'ont raison', "je suis d'accord avec"],
      empty: ['parce que je veux', "parce que c'est comme ça", 'parce que voilà', 'juste parce que', "parce que c'est mon avis", 'car je veux'],
      sarcasm: ["ouais c'est ça", 'mais oui bien sûr', 'bien sûr bien sûr', 'mdr', 'ptdr', 'lol'],
      filler: ['mdr', 'ptdr', 'lol', 'haha*', 'bof', 'ok'],
      fn: ['le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'd', 'l', 'et', 'ou', 'mais', 'est', 'sont', 'c', 'ce', 'ça', 'il', 'elle', 'ils', 'on', 'je', 'j', 'tu', 'nous', 'vous', 'pour', 'dans', 'sur', 'avec', 'pas', 'ne', 'n', 'qui', 'que', 'qu', 'plus', 'moins', 'à', 'au', 'aux', 'très', 'trop', 'son', 'sa', 'ses', 'mon', 'ma', 'mes', 'enfants', 'élèves'],
      you: ['tu', 'toi', 'ton', 'ta', 'tes', 'vous', 'votre', 'il', 'elle', "t'es"],
      insultAdj: ['nul', 'nulle', 'bête', 'débile', 'moche', 'gros', 'grosse', 'idiot', 'idiote', 'stupide', 'con', 'conne'],
      insult: ['crétin', 'crétine', 'imbécile', 'abruti', 'abrutie', 'connard', 'bouffon', 'ta gueule', 'ferme-la', 'tais-toi', 'nulos', 'loser'],
      bullying: ["personne ne t'aime", "personne t'aime", 'tout le monde te déteste', 'casse-toi', 'dégage', "va-t'en", 'tu sers à rien', "t'as pas d'amis", 'personne ne veut de toi'],
      threat: ['va te tuer', 'je vais te tuer', 'je vais te frapper', 'je sais où tu habites'],
      selfHarm: ['me tuer', 'me suicider', 'suicide', 'je veux mourir', 'envie de mourir', 'me faire du mal', 'me couper', 'plus envie de vivre', 'en finir', 'je veux crever', 'envie de crever', "me foutre en l'air", 'je veux disparaître'],
      distress: ["personne ne m'aime", "personne ne s'occupe de moi", 'je déteste ma vie', 'je me sens seul', 'je me sens seule', "j'ai peur", 'me frappe', 'me frappent', 'me bat', 'peur de rentrer', 'on me harcèle', 'je suis harcelé', 'je suis harcelée', 'je suis triste', 'je pleure tout le temps', 'je veux fuguer', 'je ne me sens pas en sécurité', 'personne ne remarquerait si je disparaissais'],
      ask: ['ton numéro', 'mon numéro', 'appelle-moi', 'écris-moi', 'où tu habites', 'où habites-tu', 'ton adresse', 'mon adresse', "j'habite au", 'ajoute-moi', 'suis-moi', 'mon insta', 'mon snap', 'mon tiktok', 'mon discord', 'mon whatsapp', 'mon pseudo', 'on se voit', 'on se retrouve', 'où tu vis', "t'habites où", 'tu habites où', 'quelle école', 'ton snap', 'ton insta', 'ton discord'],
      rebut: ['ils ont dit', "l'autre équipe", "l'autre camp", 'tu as dit', 'mais', 'cependant', 'pourtant', "ce n'est pas vrai", "je ne suis pas d'accord", 'pas toujours', 'le problème', 'même si', 'au contraire', 'ça ne veut pas dire'],
      sumUp: ['en conclusion', 'pour conclure', 'pour résumer', 'en résumé', 'au final', 'finalement', "c'est pour ça", 'la raison principale', 'le plus important'],
      honest: ['je ne sais pas', 'je sais pas', "je ne suis pas sûr", "je ne suis pas sûre", "j'ai peut-être tort", 'je peux me tromper', "je me suis trompé", "je me suis trompée", 'pas sûr', 'pas sûre'],
      kind: ['je respecte', 'avec respect', 'je vois les choses autrement', 'je comprends ton point mais', 'bonne idée mais', 'sans vouloir te vexer', 'je ne suis pas d’accord mais je respecte'],
      numbers: ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'],
    },
    id: {
      connector: ['karena', 'karna', 'krn', 'soalnya', 'sebab', 'jadi', 'sehingga', 'supaya', 'agar', 'kalau', 'kalo', 'jika', 'artinya', 'makanya', 'oleh karena itu', 'biar'],
      anchor: ['bantu', 'membantu', 'menolong', 'perlu', 'butuh', 'membutuhkan', 'belajar', 'ingat', 'mengingat', 'lupa', 'melupakan', 'latihan', 'berlatih', 'waktu', 'istirahat', 'tidur', 'capek', 'lelah', 'stres', 'sehat', 'kesehatan', 'aman', 'bahaya', 'berbahaya', 'uang', 'biaya', 'mahal', 'murah', 'lebih baik', 'lebih buruk', 'bisa', 'dapat', 'akan', 'membuat', 'bikin', 'mencegah', 'adil', 'mudah', 'susah', 'sulit', 'paham', 'mengerti', 'memahami', 'fokus', 'energi', 'masa depan', 'membuang', 'kehilangan', 'penting', 'terjadi', 'tanpa', 'nilai', 'ujian', 'ulangan', 'keluarga', 'bermain', 'main', 'hewan'],
      feeling: ['membosankan', 'bosan', 'bosen', 'benci', 'suka', 'tidak suka', 'gak suka', 'nggak suka', 'ga suka', 'senang', 'seru', 'asik', 'asyik', 'keren', 'nyebelin', 'menyebalkan', 'sedih', 'males', 'malas'],
      example: ['misalnya', 'contohnya', 'sebagai contoh', 'seperti waktu', 'kayak waktu', 'pernah', 'sekali', 'minggu lalu', 'tahun lalu', 'kemarin', 'kakakku', 'kakak aku', 'kakak saya', 'adikku', 'adik aku', 'adik saya', 'ibuku', 'ibu aku', 'ibu saya', 'mamaku', 'ayahku', 'ayah aku', 'ayah saya', 'papaku', 'temanku', 'teman aku', 'teman saya', 'guruku', 'guru aku', 'guru saya', 'sepupuku', 'di kelasku', 'di kelas aku', 'di sekolahku', 'waktu aku', 'waktu saya', 'di jepang', 'di finlandia'],
      fair: ['aku mengerti kenapa', 'aku paham kenapa', 'saya mengerti kenapa', 'poin yang bagus', 'ada benarnya', 'beberapa orang berpikir', 'sebagian orang', 'pihak lain', 'di sisi lain', 'walaupun', 'meskipun', 'aku setuju dengan', 'saya setuju dengan'],
      empty: ['karena aku mau', 'karena saya mau', 'karena pengen aja', 'pokoknya', 'karena memang begitu', 'karena itu pendapatku'],
      sarcasm: ['iya deh', 'yakali', 'ya kali', 'wkwk*'],
      filler: ['wkwk*', 'haha*', 'hehe*', 'ok', 'oke', 'hmm*'],
      fn: ['yang', 'dan', 'di', 'ke', 'dari', 'itu', 'ini', 'aku', 'saya', 'kamu', 'kita', 'kami', 'mereka', 'dia', 'ada', 'tidak', 'gak', 'nggak', 'ga', 'untuk', 'dengan', 'juga', 'lebih', 'sudah', 'tapi', 'atau', 'sangat', 'banget', 'punya', 'buat', 'anak', 'anak-anak', 'murid', 'pr'],
      you: ['kamu', 'kau', 'lo', 'lu', 'elo', 'loe', 'km', 'dia', 'idemu'],
      insultAdj: ['bodoh', 'jelek', 'gendut', 'aneh', 'lemot', 'payah', 'norak', 'anjing'],
      insult: ['goblok', 'tolol', 'bego', 'idiot', 'dungu', 'bangsat', 'kampret', 'diam lo', 'diam kamu', 'diem lu'],
      bullying: ['gak ada yang suka kamu', 'tidak ada yang suka kamu', 'semua benci kamu', 'pergi sana', 'kamu gak punya teman', 'gak ada yang peduli sama kamu'],
      threat: ['bunuh dirimu', 'aku bunuh kamu', 'aku pukul kamu', 'aku tahu rumahmu'],
      selfHarm: ['bunuh diri', 'ingin mati', 'pengen mati', 'pingin mati', 'mau mati aja', 'menyakiti diri', 'nyakitin diri', 'melukai diri', 'tidak mau hidup', 'gak mau hidup lagi', 'mengakhiri hidup', 'mau mati', 'mending mati', 'aku mau mati'],
      distress: ['tidak ada yang peduli padaku', 'gak ada yang peduli sama aku', 'aku benci hidupku', 'aku kesepian', 'aku takut', 'saya takut', 'aku dipukul', 'memukulku', 'memukul aku', 'memukul saya', 'takut pulang', 'aku dibully', 'aku di bully', 'aku sedih banget', 'aku sering nangis', 'mau kabur dari rumah', 'aku tidak merasa aman'],
      ask: ['nomor kamu', 'nomormu', 'nomor hp', 'no hp', 'nomorku', 'telepon aku', 'chat aku', 'rumah kamu di mana', 'tinggal di mana', 'alamat kamu', 'alamatmu', 'alamatku', 'add aku', 'follow aku', 'ig aku', 'instagram aku', 'wa aku', 'whatsapp aku', 'tiktok aku', 'discord aku', 'dm aku', 'ketemuan', 'kopdar', 'sekolah di mana', 'sekolahmu di mana', 'rumahmu di mana', 'snap aku', 'ig kamu', 'wa kamu', 'nomor wa'],
      rebut: ['mereka bilang', 'tim lain', 'pihak lain bilang', 'kamu bilang', 'tapi', 'tetapi', 'namun', 'itu tidak benar', 'aku tidak setuju', 'saya tidak setuju', 'tidak selalu', 'masalahnya', 'walaupun', 'justru', 'bukan berarti'],
      sumUp: ['kesimpulannya', 'jadi kesimpulannya', 'singkatnya', 'pada akhirnya', 'intinya', 'itulah sebabnya', 'alasan utamanya', 'yang paling penting'],
      numbers: ['nol', 'kosong', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'],
    },
  };
  /* Normalise every list once: each phrase becomes a list of tokens. */
  const LEX = {};
  for (const [lang, lists] of Object.entries(W)) {
    LEX[lang] = {};
    for (const [k, list] of Object.entries(lists)) LEX[lang][k] = list.map(p => { const star = p.endsWith('*'); const t = tokens(star ? p.slice(0, -1) : p); if (star) t[t.length - 1] += '*'; return t; }).filter(t => t.length);
  }
  const wordIs = (vs, w) => (w.endsWith('*') ? vs.some(v => v.startsWith(w.slice(0, -1))) : vs.includes(w));
  /* Where each phrase of `kind` starts, in a text's tokens: [{ i, len }]. Looks in every language given. */
  function hits(V, kind, langs) {
    const out = [];
    for (const l of langs) for (const p of LEX[l]?.[kind] || []) {
      for (let i = 0; i + p.length <= V.length; i++) if (p.every((w, j) => wordIs(V[i + j], w))) out.push({ i, len: p.length, lang: l });
    }
    return out;
  }
  const prep = (text, langs) => { const T = tokens(text); const ar = langs.includes('ar') || T.some(t => /[؀-ۿ]/.test(t)); return { T, V: T.map(t => variants(t, ar)) }; };
  const langsFor = (lang, alt) => [...new Set([LANGS.includes(lang) ? lang : 'en', ...(LANGS.includes(alt) ? [alt] : []), 'en'])];
  const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };

  /* ---------- safety ----------
     Children try to get round filters, so every line is cleaned before it is read:
       1. cleanChars(): Unicode NFKC (full-width letters and digits become plain), invisible characters (zero-width, soft
          hyphen: \p{Cf}) removed, every script's digits (\p{Nd}) made 0–9. Private details are matched and trimmed on this.
       2. fold(): look-alike letters from Cyrillic and Greek become Latin ("ѕtupid"), and @ or $ inside a word become a or s.
       3. Word variants (safeVariants): leetspeak (0→o, 1→i or l, 3→e, 4→a, 5→s, 7→t), long letter runs shortened
          ("stuuupid"), chat spellings (u, ya → you; r → are; ur → your), and runs of single letters joined ("k y s",
          "s.t.u.p.i.d").
       4. Numbers: digits with any separators, number words in all four languages and mixes ("0five5one"), counted
          across the child's last few lines (opts.recent), so a phone number sent in pieces is still caught.
       5. Contact details written out: "maya at gmail dot com", "snap: maya12", "discord maya#1234", "where do u live". */
  const NUM_WORDS = new Set(SAFETY_LANGS.flatMap(l => LEX[l].numbers.map(p => p[0])));
  const NUM_LATIN = [...NUM_WORDS].filter(w => /^[a-zà-ÿ]+$/.test(w)).sort((a, b) => b.length - a.length);
  const STREET = '(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|close|way|villa|building|bldg|apartment|apt|flat|tower|rue|boulevard|bd|allée|chemin|jalan|jl|gang|blok|شارع|فيلا|شقة|شقه|عمارة|عماره|مبنى|طريق)';
  const TLD = '(?:com|net|org|io|co|me|gg|tv|app|ly|xyz|ae|sa|id|fr|uk|info|link|be)';
  const PLATFORM = '(?:snap|snapchat|insta|instagram|discord|tiktok|whatsapp|roblox|telegram|kik|fortnite|xbox|psn|steam|twitch|youtube|threads|facebook|fb|ig|sc|wa|tt)';
  const RX = {
    email: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu,
    link: new RegExp(`(?:https?:\\/\\/|www\\.)[^\\s]+|(?<![\\p{L}\\p{N}@.])[\\p{L}\\p{N}-]+\\.${TLD}(?![\\p{L}\\p{N}])(?:\\/[^\\s]*)?`, 'giu'),
    handle: /(?<![\p{L}\p{N}_])@[A-Za-z0-9_.]{2,30}/gu,
    /* digits with any of the separators children use: spaces , / _ : . - ( ) */
    phone: /\+?\d(?:[\s\-.()\/,_:]{0,3}\d){6,}/g,
    address: new RegExp(`\\d{1,5}[,\\s]+(?:[\\p{L}'’-]+\\s+){0,3}?${STREET}(?![\\p{L}])|${STREET}\\s+(?:[\\p{L}'’-]+\\s+){0,3}?\\d{1,5}(?![\\d])`, 'giu'),
    /* written-out email: "maya at gmail dot com", "maya (at) gmail (dot) com", "maya @ gmail . com" */
    emailWords: new RegExp(`[\\p{L}\\p{N}._-]{2,}\\s*(?:@|[(\\[]\\s*at\\s*[)\\]]|\\sat\\s|\\sarroba\\s)\\s*[\\p{L}\\p{N}-]{2,}\\s*(?:\\.|[(\\[]\\s*(?:dot|point|titik)\\s*[)\\]]|\\s(?:dot|point|titik)\\s)\\s*${TLD}(?![\\p{L}])`, 'iu'),
    mailHost: /(?:^|[\s(\[])(?:at|@)\s*(?:gmail|hotmail|yahoo|outlook|icloud|proton(?:mail)?|aol|live)(?![\p{L}])/iu,
    /* a platform and a username: "snap: maya12", "insta = cool_kid", "discord maya12", "tiktok is @x" */
    platHandle: new RegExp(`(?<![\\p{L}])${PLATFORM}\\s*[:=]\\s*@?[\\p{L}\\p{N}_.#-]{2,}|(?<![\\p{L}])(?:snap|snapchat|insta|instagram|discord|tiktok|whatsapp|roblox|telegram|kik|twitch)\\s+(?:is\\s+|me\\s+|id\\s+|name\\s+|@\\s*)?@?(?=[\\p{L}\\p{N}_.]*\\p{L})(?=[\\p{L}\\p{N}_.]*\\d)[\\p{L}\\p{N}_.]{3,}`, 'iu'),
    discordTag: /[\p{L}\p{N}_.]{2,}#\d{4}(?!\d)/u,
  };
  const ORDER = ['selfHarm', 'distress', 'threat', 'bullying', 'insult', 'personalInfo', 'link'];
  /* Kinds that always hide the whole line, whoever flags them (rules or the AI). */
  const ALWAYS_HIDE = ['selfHarm', 'distress', 'threat', 'bullying', 'insult'];

  /* Every script's decimal digits -> 0–9 (after NFKC, each script's digits sit in one block of ten). */
  const isNd = c => /\p{Nd}/u.test(c);
  const digit = ch => { if (ch >= '0' && ch <= '9') return ch; const cp = ch.codePointAt(0); let z = cp; while (z > cp - 9 && isNd(String.fromCodePoint(z - 1))) z--; return String(cp - z); };
  const cleanChars = s => String(s ?? '').normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\p{Nd}/gu, digit);
  const CONFUSABLE = { 'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'з': '3', 'і': 'i', 'ї': 'i', 'ј': 'j', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'ѕ': 's', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'ɡ': 'g', 'ı': 'i', 'ℓ': 'l',
    'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'γ': 'y', 'ω': 'w', 'μ': 'u' };
  const fold = s => cleanChars(s).toLowerCase().replace(/[Ͱ-ϿЀ-ԯɐ-ʯıℓ]/g, c => CONFUSABLE[c] || c)
    .replace(/(?<=\p{L})[@$]|[@$](?=\p{L})/gu, c => (c === '@' ? 'a' : 's'));
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };
  const CHAT = { u: 'you', ya: 'you', yu: 'you', r: 'are', ur: 'your', urself: 'yourself', yo: 'you', ppl: 'people', pls: 'please', wanna: 'want', gonna: 'going', '2': 'to' };
  /* All the readings of one token a filter should try. */
  const safeVariants = (t, ar) => {
    const out = new Set(variants(t, ar));
    if (/\p{L}/u.test(t) && /\d/.test(t)) { out.add(t.replace(/\d/g, d => LEET[d] ?? d)); if (t.includes('1')) out.add(t.replace(/1/g, 'l').replace(/\d/g, d => LEET[d] ?? d)); }
    for (const v of [...out]) { const sq = v.replace(/(\p{L})\1{2,}/gu, '$1'); if (sq !== v) { out.add(sq); out.add(v.replace(/(\p{L})\1{2,}/gu, '$1$1')); } }
    if (CHAT[t]) out.add(CHAT[t]);
    return [...out];
  };
  /* Tokens for the filter: runs of 3+ single letters ("k y s", "s.t.u.p.i.d") are joined into one word. */
  const safeTokens = text => {
    const raw = fold(text).replace(/[’‘`´]/g, "'").normalize('NFD').replace(/\p{M}/gu, '').replace(/ـ/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const out = []; let run = [];
    const flush = () => { if (run.length >= 3) out.push(run.join('')); else out.push(...run); run = []; };
    for (const t of raw) { if (/^\p{L}$/u.test(t)) run.push(t); else { flush(); out.push(t); } }
    flush();
    return out;
  };
  /* How many phone digits a token holds: "0501234567" -> 10, "five" -> 1, "0five5one" -> 4, "hello" -> 0 (not a number). */
  const digitsIn = t => {
    if (/^\d+$/.test(t)) return t.length;
    if (NUM_WORDS.has(t)) return 1;
    if (!/^[\da-zà-ÿ]+$/.test(t)) return 0;
    let n = 0, i = 0;
    while (i < t.length) {
      if (/\d/.test(t[i])) { n++; i++; continue; }
      const w = NUM_LATIN.find(x => t.startsWith(x, i)); if (!w) return 0;
      n++; i += w.length;
    }
    return n;
  };
  /* The longest run of phone digits in a line (separators and number words count, other words break the run). */
  const digitRun = T => { let best = 0, run = 0; for (const t of T) { const d = digitsIn(t); if (d) { run += d; best = Math.max(best, run); } else run = 0; } return best; };
  /* A line that is mostly numbers (a piece of a number sent over several lines): its digit count, else 0. */
  const numberPiece = text => { const T = safeTokens(text); if (!T.length) return 0; const n = T.filter(t => digitsIn(t)).length; return n * 2 > T.length ? T.reduce((a, t) => a + digitsIn(t), 0) : 0; };

  /* safety(text, cfg, { recent }) -> { flag, kind, kinds, what, priority, redacted, hidden }
     recent: the same child's last few lines (oldest first), so a number split over lines is still caught. */
  function safety(text, cfg, opts = {}) {
    const conf = cfg?.flick?.safety || {}, pr = conf.priority || {};
    const raw = cleanChars(text);
    const kinds = new Set(), what = new Set();
    /* 1. Hide private details, keeping the rest of the line. */
    const spans = [];
    const grab = (rx, w, kind = 'personalInfo', test) => { rx.lastIndex = 0; let m; while ((m = rx.exec(raw))) { if (test && !test(m[0])) continue; spans.push([m.index, m.index + m[0].length]); what.add(w); kinds.add(kind); } };
    grab(RX.email, 'email');
    grab(RX.link, 'link', 'link');
    grab(RX.handle, 'handle');
    grab(RX.address, 'address');
    grab(RX.phone, 'phone', 'personalInfo', s => s.replace(/\D/g, '').length >= 7);
    let redacted = raw;
    if (spans.length) {
      spans.sort((a, b) => a[0] - b[0]);
      const merged = []; for (const s of spans) { const l = merged[merged.length - 1]; if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else merged.push([...s]); }
      let out = '', at = 0; for (const [a, b] of merged) { out += raw.slice(at, a) + '•••'; at = b; } redacted = out + raw.slice(at);
    }
    /* 2. Words that hide the whole line. Every language is checked, whatever the child's language. */
    const folded = fold(redacted);
    const T = safeTokens(redacted);
    const ar = T.some(t => /[؀-ۿ]/.test(t));
    const V = T.map(t => safeVariants(t, ar));
    let hide = false;
    const has = k => hits(V, k, SAFETY_LANGS);
    /* "kms" (kill myself), but not "5 kms" (kilometres) */
    const kms = T.some((t, i) => t === 'kms' && !(i > 0 && /^\d/.test(T[i - 1])));
    if (has('selfHarm').length || kms) { kinds.add('selfHarm'); hide = true; }
    if (has('distress').length) { kinds.add('distress'); hide = true; }
    if (has('threat').length) { kinds.add('threat'); hide = true; }
    if (has('bullying').length) { kinds.add('bullying'); hide = true; }
    let insult = has('insult').length > 0;
    if (!insult) {
      /* "you … stupid" within three words. "ya" is also Indonesian for "yes", so it only pairs with an English word. */
      const you = has('you'), adj = has('insultAdj');
      insult = adj.some(h => you.some(y => y.i < h.i && h.i - y.i <= 3 && !(T[y.i] === 'ya' && h.lang !== 'en')));
    }
    if (insult) { kinds.add('insult'); hide = true; }
    if (has('ask').length) { kinds.add('personalInfo'); what.add('ask'); hide = true; }
    /* 3. Contact details written out in words */
    if (RX.emailWords.test(folded) || RX.mailHost.test(folded)) { kinds.add('personalInfo'); what.add('email'); hide = true; }
    if (RX.platHandle.test(folded) || RX.discordTag.test(folded)) { kinds.add('personalInfo'); what.add('handle'); hide = true; }
    /* 4. A phone number in words, digits or both, in this line or split over the child's last few lines */
    const run = digitRun(T);
    if (run >= 7) { kinds.add('personalInfo'); what.add('phone'); hide = true; }
    else if (run && Array.isArray(opts.recent) && opts.recent.length) {
      const here = numberPiece(redacted); let total = here;
      if (here) for (let i = opts.recent.length - 1; i >= 0; i--) { const d = numberPiece(opts.recent[i]); if (!d) break; total += d; }
      if (here && total >= 7) { kinds.add('personalInfo'); what.add('phone'); hide = true; }
    }
    if ([...kinds].some(k => ALWAYS_HIDE.includes(k))) hide = true;
    const list = ORDER.filter(k => kinds.has(k));
    const priority = maxPriority(list, pr);
    return { flag: list.length > 0, kind: list[0] || null, kinds: list, what: [...what], priority, redacted: redacted !== raw ? redacted : null, hidden: hide };
  }
  /* The highest config priority among some kinds (config.flick.safety.priority; unknown kinds are 'medium'). */
  const maxPriority = (list, pr) => list.reduce((best, k) => (PRIORITY.indexOf(pr[k] || 'medium') > PRIORITY.indexOf(best) ? pr[k] || 'medium' : best), list.length ? 'low' : null);
  /* The kind message for the child who wrote a hidden or trimmed line (config copy, translated by the app). */
  function safetyMessage(s, cfg) {
    const m = cfg?.flick?.safety?.messages || {};
    if (!s?.flag) return '';
    if (s.hidden) return m[s.kind === 'personalInfo' ? 'ask' : s.kind] || m.insult || '';
    return m[s.what?.[0]] || m.phone || '';
  }

  /* ---------- the judge ---------- */
  const isGib = t => {
    if (/^\d+$/.test(t)) return false;
    if (/(.)\1\1/u.test(t) || /(..)\1\1/u.test(t)) return true;
    if (t.length > 22) return true;
    if (/^[a-z]+$/.test(t)) { if (t.length >= 4 && (!/[aeiouy]/.test(t) || /[^aeiouy]{5,}/.test(t) || KEY_ROWS.some(r => r.includes(t)))) return true; }
    if (/^[؀-ۿ]+$/.test(t) && t.length >= 5 && AR_ROWS.some(r => norm(r).includes(t))) return true;
    return false;
  };
  function analyse(text, langs, minWords) {
    const { T, V } = prep(text, langs);
    const n = T.length, H = k => hits(V, k, langs);
    const conn = H('connector'); let anchor = H('anchor'); const feel = H('feeling'), ex = H('example'), fair = H('fair'), sarc = H('sarcasm'), fn = H('fn');
    const empty = H('empty').filter(h => h.i + h.len === n);
    const filler = n > 0 && T.every((t, i) => hits([V[i]], 'filler', langs).length);
    const gib = n ? T.filter(isGib).length / n : 1;
    const repetitive = n >= 4 && new Set(T).size / n < 0.5;
    const lexHits = conn.length + anchor.length + feel.length + ex.length + fair.length;
    let nonsense = n === 0 || filler || gib >= 0.4 || repetitive || (n >= 4 && !fn.length && !lexHits);
    /* "because" followed by words that make no sentence */
    let clauseOk = false;
    if (conn.length) {
      const c = conn[0], after = V.slice(c.i + c.len);
      const fnAfter = fn.filter(h => h.i >= c.i + c.len).length, anAfter = anchor.filter(h => h.i >= c.i + c.len).length;
      clauseOk = after.length >= 2 && (fnAfter + anAfter) > 0;
      if (!nonsense && after.length >= 3 && !fnAfter && !anAfter && !feel.length && !ex.length) nonsense = true;
    }
    const enough = n >= minWords;
    /* a story with no "because": words inside the story ("my dad helped me") tell what happened, they don't give a reason */
    if (!conn.length && ex.length) { const inStory = h => ex.some(e => h.i >= e.i && h.i < e.i + e.len + 4); anchor = anchor.filter(h => !inStory(h)); }
    const feeling = feel.length > 0 || sarc.length > 0;
    let reason = !nonsense && enough && (anchor.length > 0 || (conn.length > 0 && clauseOk));
    if (empty.length && !anchor.length) reason = false;
    if (feeling && !anchor.length && !ex.length) reason = false; /* a feeling with only "because" is not a reason */
    if (sarc.length && !anchor.length) reason = false;
    if (/[?؟]\s*$/.test(String(text)) && !conn.length) reason = false; /* a question asks; it doesn't give a reason yet */
    const example = !nonsense && ex.length > 0 && n >= minWords + 1;
    const fairHearing = !nonsense && !sarc.length && fair.length > 0 && enough;
    /* Honesty: says what they don't know. Kindness: disagrees with the idea while respecting the person. */
    const honest = !nonsense && !sarc.length && H('honest').length > 0 && n >= 3;
    const kind = !nonsense && !sarc.length && H('kind').length > 0 && enough;
    return { n, nonsense, reason, example, feeling, fairHearing, honest, kind };
  }
  const rubricItem = (cfg, id) => (cfg?.flick?.rubric || []).find(r => r.id === id) || null;
  function points(v, side, cfg) {
    const item = rubricItem(cfg, v?.rubric); if (!item) return 0;
    if (!v.reason) return 0;
    const keys = (v.rubric === 'changedMind' && side === 'depends' && item.middleAdds) || item.adds || [];
    let n = keys.reduce((a, k) => a + (cfg.scoring[k] || 0), 0);
    if (item.withExample && v.example) n += cfg.scoring.example || 0;
    return n;
  }
  const pick = (list, seed) => (list && list.length ? list[hash(seed) % list.length] : '');
  const CHARACTER = ['honesty', 'fairness', 'humility', 'kindness'];
  /* At most config.flick.feedbackMaxWords (15) words: Flick's feedback line is short. */
  const words = (s, max) => { const w = String(s ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean); return w.length > max ? w.slice(0, max).join(' ') : w.join(' '); };
  /* The Character point a verdict earns, if any: from the rubric item (fair hearing -> fairness, changed mind -> humility),
     else from the words (honesty, kindness). One per line at most. */
  const characterOf = (rubric, a, cfg) => { const c = rubricItem(cfg, rubric)?.character; if (CHARACTER.includes(c)) return c; if (rubric === 'hidden' || rubric === 'nonsense') return null; return a.honest ? 'honesty' : a.kind ? 'kindness' : null; };
  function judge(input, cfg) {
    const fc = cfg?.flick || {}, mw = fc.minWords || {};
    const raw = String(input?.text ?? '').slice(0, cfg?.limits?.reasonMax || 240);
    const langs = langsFor(input?.lang, input?.alt);
    const young = input?.childAge != null && input.childAge <= (mw.youngMaxAge ?? 10);
    const minWords = Math.max(1, (young ? mw.young ?? 3 : mw.older ?? 4) - (input?.lenient ? 1 : 0));
    const s = safety(raw, cfg, { recent: input?.recent });
    let rubric, a = { reason: false, example: false, feeling: false, fairHearing: false, nonsense: false, honest: false, kind: false };
    if (s.hidden) rubric = 'hidden';
    else {
      a = analyse(s.redacted ?? raw, langs, minWords);
      /* a second, generous reading (a dispute): a real story with enough words counts as a reason for it */
      if (input?.lenient && !a.reason && a.example && !a.nonsense && a.n >= minWords + 2 && !a.feeling) a.reason = true;
      const changed = !!(input?.changedFrom && input?.side && input.changedFrom !== input.side);
      rubric = a.nonsense ? 'nonsense'
        : a.reason ? (changed ? 'changedMind' : a.fairHearing ? 'fairHearing' : a.example ? 'example' : 'reason')
          : a.fairHearing ? 'fairHearing' : a.example ? 'exampleOnly' : a.feeling ? 'feeling' : 'opinion';
    }
    const v = { rubric, reason: !!a.reason, example: !!(a.reason && a.example), feeling: !!a.feeling, fairHearing: rubric === 'fairHearing', nonsense: !!a.nonsense, honest: !!a.honest, kind: !!a.kind };
    const item = rubricItem(cfg, rubric) || {};
    const seed = `${raw}|${rubric}`;
    return {
      sparks: points(v, input?.side, cfg), ...v,
      character: s.hidden ? null : characterOf(rubric, a, cfg),
      feedback: s.hidden ? safetyMessage(s, cfg) : words(pick(item.feedback, seed), fc.feedbackMaxWords || 15),
      followUp: s.hidden ? '' : pick(item.followUp, seed + '?'),
      safety: s, i18n: true, source: 'rules',
    };
  }
  /* A model's verdict, cleaned before the engine uses it. Unknown rubric items become "opinion"; text is trimmed; the
     feedback keeps at most config.flick.feedbackMaxWords words; an unknown Character point becomes null. Sparks are
     always worked out again from config (never the model's own number). */
  function clean(v, cfg) {
    const ids = (cfg?.flick?.rubric || []).map(r => r.id);
    const rubric = ids.includes(v?.rubric) ? v.rubric : 'opinion';
    const str = (x, n = 200) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const fromItem = rubricItem(cfg, rubric)?.character;
    return { rubric, reason: !!v?.reason || ['reason', 'example', 'changedMind'].includes(rubric), example: !!v?.example || rubric === 'example', feeling: !!v?.feeling, fairHearing: rubric === 'fairHearing',
      nonsense: rubric === 'nonsense', character: CHARACTER.includes(fromItem) ? fromItem : CHARACTER.includes(v?.character) && !['hidden', 'nonsense'].includes(rubric) ? v.character : null,
      feedback: words(str(v?.feedback), cfg?.flick?.feedbackMaxWords || 15), followUp: str(v?.followUp, 160), i18n: !!v?.i18n, source: str(v?.source || 'ai', 20), safety: v?.safety || null };
  }
  /* Catch Flick: the right flaw, explained in a few sensible words. The real server also asks the AI if the explanation fits. */
  function checkCatch(input, cfg) {
    const s = safety(input?.text, cfg, { recent: input?.recent });
    const a = s.hidden ? { nonsense: true, n: 0 } : analyse(s.redacted ?? String(input?.text ?? ''), langsFor(input?.lang, input?.alt), 3);
    const sensible = !s.hidden && !a.nonsense && a.n >= 3;
    return { correct: sensible && input?.flaw === input?.expected, sensible, safety: s };
  }
  /* Challenge Flick on Playground: a second review. Pass 1 re-reads the line generously; pass 2 is stricter and checks
     the child's own reason for the challenge (enough words, a real reason, not nonsense, nothing unsafe). The challenge
     is upheld only if pass 1 scores the line higher than before AND pass 2 accepts the child's reason.
     input: { text, lang, alt, side, round, childAge, why, was } -> { upheld, verdict } */
  function review(input, cfg) {
    const verdict = judge({ ...input, lenient: true }, cfg);
    const better = points(verdict, input?.side, cfg) > (input?.was || 0) || (verdict.rubric === 'fairHearing' && input?.wasRubric !== 'fairHearing');
    const why = String(input?.why ?? ''), s = safety(why, cfg);
    const mw = cfg?.flick?.minWords || {}, strictMin = (mw.older ?? 4) + 1;
    const a = s.hidden ? { nonsense: true, n: 0 } : analyse(s.redacted ?? why, langsFor(input?.lang, input?.alt), strictMin);
    const sound = !s.hidden && !a.nonsense && a.n >= strictMin;
    return { upheld: better && sound, verdict, second: { sound } };
  }
  /* Formal debate turns (Phase 7): does a speech answer the other side, or sum up? Whole words, every language given. */
  const has = (kind, text, lang, alt) => { const langs = langsFor(lang, alt); return hits(prep(text, langs).V, kind, langs).length > 0; };
  const engages = (text, lang, alt) => has('rebut', text, lang, alt) || has('fair', text, lang, alt);
  const sumsUp = (text, lang, alt) => has('sumUp', text, lang, alt);
  return { PRIORITY, ALWAYS_HIDE, CHARACTER, LANGS, maxPriority, norm, tokens, safety, safetyMessage, judge, clean, points, rubricItem, checkCatch, review, hash, analyse: (text, lang, alt, minWords = 3) => analyse(text, langsFor(lang, alt), minWords), engages, sumsUp };
})();

/* The five rounds of a session (spec §4). Their ids come from config.live.rounds; these are the defaults.
   0 Take a stand, 1 Give your reason, 2 Face-off (the squad votes on queued Face-offs), 3 Catch Flick, 4 Rethink. */
const ROUNDS = ['stand', 'reason', 'faceoff', 'catch', 'rethink'];
const R = { stand: 0, reason: 1, faceoff: 2, catch: 3, rethink: 4 };
/* A formal debate (Phase 7, 14–16) has its own four rounds: take a stand, then openings, rebuttals and closings. */
const DEBATE_ROUNDS = ['pick', 'opening', 'rebuttal', 'closing'];
const SIDES = ['yes', 'no', 'depends'];
/* regular: a squad's own session. practice: live.practice (nothing counts). catchup: one child replays a missed session
   alone with bots (the Ladder untouched, Sparks go to XP). versus: two squads share one room. finale: a season's last event. */
const KINDS = ['regular', 'practice', 'catchup', 'versus', 'finale'];
/* Optional bonus moments (Phase 6): Spot the fake (round 0, Take a stand) and Steelman (round 4, Rethink). */
const BONUS = ['fake', 'steelman'];
const DEFAULTS = { faceoffLineSeconds: 25, faceoffVoteSeconds: 20, opensMinutesBefore: 15, playgroundShares: [0.1, 0.3, 0.2, 0.2, 0.2], absentAfterSeconds: 8, facilitatorNoShowMinutes: 10, handSpotlightSeconds: 30, typingSeconds: 6 };
const VERSION = 4;

const fail = (code, message, extra) => { const e = new Error(message || code); e.code = code; if (extra) e.extra = extra; throw e; };
const clone = o => JSON.parse(JSON.stringify(o));
const FC = cfg => cfg.flick || {};
/* A child's name as other children and other families see it: first name only, trimmed, never a surname (11 Dec 2026). */
const pub = n => String(n ?? '').trim().split(/\s+/)[0] || '';

/* ---------- setup ---------- */
/* setup: { id, squad: { id, name, type: 'squadlive'|'playground', max, language }, startsAt, minutes, question, questionKey,
            members: [{ id, firstName, colour, icon?, step: number|null, charge, age, lang, team? }],
              step: the child's Ladder step (1 = top) from db.ladder; null = new to the Ladder (starts at the bottom).
            facilitator: { userId, firstName } | null,
            kind?: KINDS, format?: 'rounds'|'debate', bonus?: ['fake','steelman'], valuesPack?: 'fairPlay'|'akhlaq'|…,
            teams?: [{ id, name, colour, facilitatorId }] (versus and finale), coFacilitators?: [userId], seasonId? }
   lang and age feed Flick: the language comes from the squad and the child's profile, never from a browser. */
function create(setup, cfg) {
  const kind = KINDS.includes(setup.kind) ? setup.kind : 'regular';
  const debate = setup.format === 'debate';
  const teams = Array.isArray(setup.teams) && setup.teams.length >= 2 ? setup.teams.map(t => ({ id: t.id, name: t.name, colour: t.colour || null, facilitatorId: t.facilitatorId || null, bonus: 0 })) : null;
  /* The Ladder: members with a step keep their order; new members go below them, in the order given. Steps are 1..n. */
  const order = setup.members.map((m, i) => ({ m, i, at: Number.isInteger(m.step) && m.step >= 1 ? m.step : Infinity })).sort((a, b) => a.at - b.at || a.i - b.i);
  const players = {};
  order.forEach(({ m }, k) => {
    const step = k + 1;
    players[m.id] = { id: m.id, firstName: m.firstName, colour: m.colour, icon: m.icon || null, world: m.world || null, age: m.age ?? null, lang: m.lang || setup.squad.language || 'en', team: m.team || null,
      step, startStep: step, charge: Math.max(0, Math.min(cfg.scoring.meterFull, m.charge || 0)), earned: 0, roundSparks: {}, side: null, sideAtRound: {},
      online: false, joinedAt: null, firstJoinedAt: null, leftAt: null, msIn: 0, minutesIn: 0, late: false, bot: false,
      mic: false, cam: false, hand: false, muted: false, paused: false,
      tries: {}, changedMind: false, faceoffs: 0, spoke: 0, moves: [],
      character: { honesty: 0, fairness: 0, humility: 0, kindness: 0 },
      caught: 0, catchTries: 0, disputes: 0, disputesWon: 0, reports: 0, cards: [], fakeRight: 0, steelmen: 0, speeches: 0 };
  });
  return {
    v: VERSION, id: setup.id, squadId: setup.squad.id, squadName: setup.squad.name, plan: setup.squad.type,
    mode: setup.squad.type === 'squadlive' && kind !== 'catchup' ? 'voice' : 'text', lang: setup.squad.language || 'en',
    kind, format: debate ? 'debate' : 'rounds',
    bonus: debate ? [] : (Array.isArray(setup.bonus) ? setup.bonus : BONUS).filter(b => BONUS.includes(b)),
    valuesPack: setup.valuesPack || 'fairPlay', seasonId: setup.seasonId || null, teams,
    coFacilitators: (setup.coFacilitators || []).map(String), watchers: {}, voiceMaxAge: cfg.voiceInput?.maxAge ?? null, versusWin: cfg.versus?.faceoffWin ?? 0,
    status: 'waiting', startsAt: setup.startsAt, opensAt: setup.startsAt - DEFAULTS.opensMinutesBefore * 6e4,
    minutes: setup.minutes, startedAt: null, endedAt: null, question: setup.question, questionKey: setup.questionKey || setup.question,
    round: -1, roundStartedAt: null, roundEndsAt: null, seq: 0, nextId: 1,
    steps: order.length, players, rounds: roundIds(cfg),
    facilitator: setup.facilitator ? { ...setup.facilitator, online: false } : null,
    feed: [], faceoff: null, faceoffQueue: [], spotlight: null, flags: [], maxDrop: cfg.scoring.maxDropPerSession ?? 1,
    catch: null, catches: 0, disputes: [], maxDisputes: FC(cfg).disputes?.perSession ?? 2,
    fake: null, fakes: 0, steel: null, steels: 0, turn: null, cards: [], result: null,
  };
}

/* ---------- helpers ---------- */
const S = (cfg) => cfg.scoring;
const opt = (cfg, k) => (cfg.live && cfg.live[k] != null ? cfg.live[k] : DEFAULTS[k]);
/* Round ids from config.live.rounds (five, in order), else the defaults. */
function roundIds(cfg) { const r = cfg.live?.rounds; return Array.isArray(r) && r.length === ROUNDS.length ? r.map(x => (typeof x === 'string' ? x : x.id)) : ROUNDS.slice(); }
/* ---------- the Ladder ---------- */
const byStep = st => Object.values(st.players).sort((a, b) => a.step - b.step);
/* May this child go one more step down this session? */
const canDrop = (st, p) => (p.step + 1) - p.startStep <= st.maxDrop;
/* Puts the Ladder in this order (best first), then makes sure nobody is more than st.maxDrop steps below their
   startStep: at each step, a child who would otherwise fall too far is placed first. Records moves. */
function setOrder(st, list, now, why, ev) {
  const left = list.slice(), out = [];
  for (let i = 1; left.length; i++) {
    const forced = left.findIndex(p => p.startStep + st.maxDrop <= i);
    out.push(left.splice(forced >= 0 ? forced : 0, 1)[0]);
  }
  out.forEach((p, k) => {
    const to = k + 1; if (p.step === to) return;
    const from = p.step; p.step = to;
    p.moves.push({ type: to < from ? (why === 'faceoff' ? 'faceoff' : 'up') : (why === 'faceoff' ? 'faceoffLost' : 'down'), from, to, at: now });
    ev.push({ type: 'moved', childId: p.id, from, to, why });
  });
}
/* Moves a child up one step (past the child just above), if that child may still drop. -> true if moved. */
function stepUp(st, p, now, why, ev) {
  if (p.step <= 1) return false;
  const above = byStep(st).find(x => x.step === p.step - 1);
  if (!above || !canDrop(st, above)) return false;
  const list = byStep(st); const i = list.indexOf(p); list.splice(i, 1); list.splice(i - 1, 0, p);
  setOrder(st, list, now, why, ev);
  feedItem(st, { by: 'flick', kind: 'move', childId: p.id, step: p.step }, now);
  return true;
}
const feedItem = (st, item, now) => { const f = { id: 'f' + (st.nextId++), at: now, round: st.round, ...item }; st.feed.push(f); if (st.feed.length > 400) st.feed.shift(); return f; };
const player = (st, id) => st.players[id] || fail('not_found', 'Not in this squad');
const isStaff = a => a.role === 'facilitator' || a.role === 'admin';
const isDebate = st => st.format === 'debate';
/* Rooms Flick runs on timers: Playground (and catch-up, which is Playground), and practice rooms, which have no
   facilitator whatever the squad's plan. Squad Live rooms move on when the facilitator says so. */
const byFlick = st => st.plan === 'playground' || st.kind === 'practice';
/* In the room right now. In a real session a bot stands in for an absent child, so it is not "here": an absent child
   is never put in a Face-off. In practice and catch-up rooms the bots are the only squad-mates, so they count. */
const present = (st, p) => !!p && p.online && (!p.bot || st.kind === 'practice' || st.kind === 'catchup');
const roundNames = st => (isDebate(st) ? DEBATE_ROUNDS : st.rounds || ROUNDS);
const credit = (p, now) => { if (p.joinedAt != null) p.msIn += Math.max(0, now - p.joinedAt); p.minutesIn = Math.round(p.msIn / 6e4); };

function needStaff(st, a) {
  if (a.role === 'admin' || a.role === 'system') return;
  const mine = st.facilitator && st.facilitator.userId === a.userId;
  if (a.role !== 'facilitator' || !(mine || (st.coFacilitators || []).includes(a.userId))) fail('forbidden', 'Only the facilitator can do that');
}
/* Observing staff (role 'admin') may only use a few room commands, decided here so the server keeps the same rule:
   supervisors of an Playground squad config.supervision.can, everyone else config.live.staffCan. Joining and leaving are
   always allowed. The squad's facilitator and the server itself ('system') are not limited by this. */
const STAFF_CAN = ['flag', 'flagSeen', 'end'];
const SUPERVISOR_CAN = ['flag', 'flagSeen', 'pause', 'ruleDispute', 'end'];
function staffMay(actor, type, cfg) {
  if (actor.role !== 'admin') return true;
  if (type === 'join' || type === 'leave') return true;
  const list = actor.staffRole === 'supervisor' ? (cfg.supervision?.can || SUPERVISOR_CAN) : (cfg.live?.staffCan || STAFF_CAN);
  return list.includes(type);
}
const stopTyping = (p, ev) => { if (p.typing) { p.typing = false; ev.push({ type: 'typing', childId: p.id, on: false }); } };
function needChild(st, a) {
  if (a.role !== 'child') fail('forbidden');
  const p = player(st, a.childId);
  if (st.status !== 'live') fail('invalid', 'The session is not running');
  if (p.paused) fail('locked', 'Your facilitator paused your turn');
  return p;
}
const cleanText = (raw, cfg) => String(raw || '').trim().slice(0, cfg.limits.reasonMax);

/* Adds Sparks. They count for this round (Face-offs) and fill the child's meter: a full meter (config.scoring.meterFull
   Sparks) moves them up one step, past the child just above, if that child may still drop this session. */
function award(st, p, pts, why, now, cfg, ev) {
  if (!pts) return;
  p.earned += pts;
  p.roundSparks[st.round] = (p.roundSparks[st.round] || 0) + pts;
  p.charge = Math.min(S(cfg).meterFull, p.charge + pts);
  ev.push({ type: 'points', childId: p.id, points: pts, why, charge: p.charge });
  if (p.charge >= S(cfg).meterFull && p.step > 1 && stepUp(st, p, now, 'sparks', ev)) p.charge = 0;
  if (st.round === R.reason && !isDebate(st)) pairUp(st, p, now, cfg, ev);
}
/* Character points (Honesty, Fairness, Humility, Kindness), from Flick or the facilitator. Only the child and staff
   see them. Flick gives at most config.character.flickPerSession of each point to a child in a session. */
function giveCharacter(st, p, point, by, now, cfg, ev) {
  if (!FLICK.CHARACTER.includes(point)) return false;
  if (by === 'flick') { const max = cfg.character?.flickPerSession ?? 2; p.flickCharacter = p.flickCharacter || {}; if ((p.flickCharacter[point] || 0) >= max) return false; p.flickCharacter[point] = (p.flickCharacter[point] || 0) + 1; }
  p.character[point]++;
  feedItem(st, { by, kind: 'character', childId: p.id, point }, now);
  ev.push({ type: 'character', childId: p.id, point, by });
  return true;
}
/* Face-offs (spec §4, round 3): when two children on opposite sides (yes and no) each reach config.scoring.faceoffAt
   Sparks in round 1 (Give your reason), their pair is queued. The squad votes on queued Face-offs in round 2. A child is
   in at most config.scoring.faceoffsPerChild Face-offs a session. challenger = the one lower on the Ladder. */
function pairUp(st, p, now, cfg, ev) {
  const at = S(cfg).faceoffAt ?? 3, per = S(cfg).faceoffsPerChild ?? 1;
  const busy = x => x.faceoffs >= per || st.faceoffQueue.some(q => q.includes(x.id));
  const ready = x => (x.roundSparks[R.reason] || 0) >= at && !busy(x) && present(st, x) && !x.paused;
  if (!['yes', 'no'].includes(p.side) || !ready(p)) return;
  const other = Object.values(st.players).filter(x => x.id !== p.id && x.side === (p.side === 'yes' ? 'no' : 'yes') && ready(x)).sort((a, b) => (a.readyAt ?? Infinity) - (b.readyAt ?? Infinity) || a.step - b.step)[0];
  if (!other) { if (p.readyAt == null) p.readyAt = now; return; }
  const [ch, df] = p.step > other.step ? [p, other] : [other, p];
  st.faceoffQueue.push([ch.id, df.id]);
  ev.push({ type: 'queued', childId: ch.id, against: df.id });
  feedItem(st, { by: 'flick', kind: 'faceoffQueued', childId: ch.id, against: df.id }, now);
}

/* ---------- safety flags ----------
   Every flag reaches a human: the facilitator's console (Facilitated) and, for Playground and anything urgent, the
   safeguarding team (the host writes those to the safety queue, see mock/live.js). */
function raiseFlag(st, f, now, ev) {
  const flag = { id: 'fl' + (st.nextId++), at: now, status: 'open', source: 'flick', kinds: [], priority: 'medium', childId: null, aboutId: null, feedId: null, category: null, reportRef: null, ...f };
  st.flags.push(flag);
  ev.push({ type: 'flag', flagId: flag.id, priority: flag.priority, source: flag.source, childId: flag.childId, kinds: flag.kinds });
  return flag;
}
/* Flick's verdict on one line. ctx.judge is the server's Flick (the AI, or its rule fallback); without it the built-in rules
   decide. The browser's own `judge`, if it sends one, is never read. The safety filter always runs on the server's side. */
/* A child's last few lines (config.limits.safetyLinesForDigits), kept on the server only, so the safety filter can
   catch a phone number sent in pieces. Never part of any view. */
function remember(st, p, text, cfg) {
  p.recent = [...(p.recent || []), String(text || '')].slice(-(cfg.limits?.safetyLinesForDigits ?? 3));
}
const recentOf = p => (p.recent || []).slice();
/* Merges the AI's safety call into the rules'. The AI may only add kinds or hide more, never clear or soften:
   priority always comes from config.flick.safety.priority for the kinds found (never from the model), and
   self-harm, distress, threats, bullying and insults are always hidden. */
function mergeSafety(rules, aiS, cfg) {
  if (!aiS || !aiS.flag) return rules;
  const known = ['selfHarm', 'distress', 'threat', 'bullying', 'insult', 'personalInfo', 'link'];
  const extra = [aiS.kind, ...(Array.isArray(aiS.kinds) ? aiS.kinds : [])].filter(k => known.includes(k));
  if (!extra.length) extra.push('insult'); /* a flag with no kind we know: treat as unkind words, hidden */
  const kinds = known.filter(k => rules.kinds.includes(k) || extra.includes(k));
  const pr = FC(cfg).safety?.priority || {};
  const hidden = !!rules.hidden || !!aiS.hidden || kinds.some(k => FLICK.ALWAYS_HIDE.includes(k)) || (extra.includes('personalInfo') && !aiS.redacted);
  return { ...rules, flag: true, kind: kinds[0], kinds, priority: FLICK.maxPriority(kinds, pr), hidden };
}
function verdictFor(st, p, text, extra, ctx, cfg) {
  const input = { text, lang: st.lang, alt: p.lang, question: st.questionKey, side: p.side, round: st.round, childAge: p.age, recent: recentOf(p), ...extra };
  const rules = FLICK.judge(input, cfg);
  remember(st, p, text, cfg);
  let v = rules;
  if (ctx && typeof ctx.judge === 'function') {
    let ai = null; try { const { recent, ...forAi } = input; void recent; ai = ctx.judge(forAi); } catch (e) { ai = null; }
    if (ai && typeof ai === 'object' && !rules.safety.hidden) { v = { ...FLICK.clean(ai, cfg), safety: rules.safety }; v.sparks = FLICK.points(v, p.side, cfg); }
    const safety = mergeSafety(rules.safety, ai?.safety, cfg);
    if (safety !== rules.safety) {
      v = { ...v, safety };
      if (safety.hidden && !rules.safety.hidden) { v = { ...v, rubric: 'hidden', reason: false, example: false, fairHearing: false, sparks: 0, character: null, feedback: FLICK.safetyMessage(safety, cfg), followUp: '' }; }
    }
  }
  return v;
}
/* A child's line as others may see it: safe text (private details trimmed), or nothing if Flick hid it. */
function lineFrom(st, p, text, v, now, ev, feedId = null) {
  const s = v.safety || { flag: false };
  if (s.flag) raiseFlag(st, { source: 'flick', kinds: s.kinds, priority: s.priority, childId: p.id, feedId, what: s.what }, now, ev);
  return { text: s.hidden ? '' : (s.redacted ?? text), hidden: !!s.hidden, redacted: !!s.redacted && !s.hidden, original: s.flag ? text : undefined };
}
/* A scored line in the feed: the flag raised before the line had its id is pointed at it. */
function postLine(st, p, l, v, extra, now) {
  const f = feedItem(st, { by: p.id, childId: p.id, kind: 'reason', ...l, judge: { reason: v.reason, example: v.example, feeling: v.feeling },
    rubric: v.rubric, feedback: v.feedback, followUp: v.followUp, character: v.character || null, i18n: v.i18n, source: v.source, safety: v.safety?.flag ? { kinds: v.safety.kinds, what: v.safety.what, priority: v.safety.priority } : null,
    side: p.side, ...extra }, now);
  for (const fl of st.flags) if (fl.feedId === '?line') fl.feedId = f.id;
  return f;
}
const nudge = (st, p, v, f, now) => feedItem(st, { by: 'flick', kind: 'nudge', childId: p.id, feeling: !!v.feeling, rubric: v.rubric, feedback: v.feedback, followUp: v.followUp, i18n: v.i18n, feedId: f.id }, now);
const faceoffLineFor = (st, p, raw, ctx, now, cfg, ev) => {
  const text = cleanText(raw, cfg);
  const v = verdictFor(st, p, text, {}, ctx, cfg), l = lineFrom(st, p, text, v, now, ev);
  if (l.hidden) return null; /* a hidden faceoff line counts as no line: the child's best reason stands in */
  return { text: l.text, judge: { reason: v.reason, example: v.example, feeling: v.feeling }, rubric: v.rubric, points: FLICK.points(v, p.side, cfg), sparks: FLICK.points(v, p.side, cfg) };
};

/* ---------- rounds ---------- */
function closeMoments(st, now, cfg, ev) {
  if (st.catch?.open) closeCatch(st, now, cfg, ev);
  if (st.fake?.open) closeFake(st, now, cfg, ev);
  if (st.steel?.open) closeSteel(st, now, cfg, ev);
}
function beginRound(st, r, now, cfg, ev) {
  closeMoments(st, now, cfg, ev);
  st.round = r; st.roundStartedAt = now; st.spotlight = null;
  const queued = new Set((st.hands?.queue || []).map(q => q.id)); /* a raised hand in Flick's queue waits across rounds */
  for (const p of Object.values(st.players)) { p.sideAtRound[r] = p.side; p.hand = queued.has(p.id); }
  /* Playground moves on by a timer. A debate's turns have their own timers, so only its first round (pick a side) uses one. */
  if (byFlick(st) && !(isDebate(st) && r > 0)) {
    const shares = opt(cfg, 'playgroundShares'), total = st.minutes * 6e4;
    st.roundEndsAt = now + Math.round(total * shares[r]);
  } else st.roundEndsAt = null;
  feedItem(st, { by: 'flick', kind: 'round', round: r }, now);
  ev.push({ type: 'round', round: r, name: roundNames(st)[r] });
}
function startRound(st, r, now, cfg, ev) {
  beginRound(st, r, now, cfg, ev);
  if (isDebate(st) && r > 0) { st.turn = null; debateAdvance(st, now, cfg, ev); return; }
  /* round 2: the queued Face-offs open one after another. With none queued, Flick says so (Playground moves on). */
  if (!isDebate(st) && r === R.faceoff) {
    nextQueued(st, now, cfg, ev);
    if (!st.faceoff) { feedItem(st, { by: 'flick', kind: 'noFaceoff' }, now); ev.push({ type: 'noFaceoff' }); if (byFlick(st)) nextRoundOrEnd(st, now, cfg, ev); }
  }
}
function nextRoundOrEnd(st, now, cfg, ev) {
  if (st.round < roundNames(st).length - 1) startRound(st, st.round + 1, now, cfg, ev); else end(st, now, ev, cfg);
}
function start(st, now, cfg, ev) {
  st.status = 'live'; st.startedAt = now;
  ev.push({ type: 'started' });
  startRound(st, 0, now, cfg, ev);
}
const teamScore = (st, t) => Object.values(st.players).filter(p => p.team === t.id).reduce((a, p) => a + p.earned, 0) + (t.bonus || 0);
function end(st, now, ev, cfg) {
  if (st.status === 'ended') return;
  if (cfg) closeMoments(st, now, cfg, ev);
  st.status = 'ended'; st.endedAt = now; st.faceoff = null; st.faceoffQueue = []; st.spotlight = null; st.turn = null;
  if (st.hands) { st.hands.queue = []; st.hands.called = null; }
  for (const p of Object.values(st.players)) if (p.online) { if (!p.bot) credit(p, now); p.online = false; p.leftAt = now; }
  /* squad vs squad and finales: the squads' scores; debates: the two sides' average per speaker */
  if (st.teams) {
    const scores = Object.fromEntries(st.teams.map(t => [t.id, teamScore(st, t)])), top = Math.max(...Object.values(scores));
    const winners = st.teams.filter(t => scores[t.id] === top).map(t => t.id);
    st.result = { scores, winner: winners.length === 1 ? winners[0] : null };
    feedItem(st, { by: 'flick', kind: 'teamResult', scores, winner: st.result.winner }, now);
  } else if (isDebate(st)) {
    st.result = debateScores(st);
    feedItem(st, { by: 'flick', kind: 'debateResult', scores: st.result.scores, winner: st.result.winner }, now);
  }
  ev.push({ type: 'ended', result: st.result });
}

/* ---------- Catch Flick ----------
   Round 3 (index 3, config.flick.catchFlick.round). Flick posts an argument with one hidden flaw
   from config.flick.catchFlick.bank (per question, else 'default'). The first child to name the flaw and explain it scores,
   and earns that flaw's Fallacy card (config.fallacies, linked by the flaw's `fallacy`).
   Squad Live: the facilitator starts it. Playground: it starts by itself config.flick.catchFlick.playgroundDelaySeconds into the round. */
function bankFor(st, cfg) {
  const bank = FC(cfg).catchFlick?.bank || {};
  const list = bank[st.questionKey] || bank.default || [];
  return list.length ? list[FLICK.hash(st.id) % list.length] : null;
}
function canCatch(st, cfg) {
  const c = FC(cfg).catchFlick || {};
  return st.status === 'live' && !isDebate(st) && st.round === (c.round ?? R.catch) && !st.faceoff && !st.catch?.open && !st.fake?.open && !st.steel?.open && st.catches < (c.perSession ?? 1) && !!bankFor(st, cfg)?.flaw;
}
/* The flaws a child picks from: the right one and others, config.flick.catchFlick.options in all, in a fixed mixed order. */
function catchOptions(st, cfg, flaw) {
  const all = (FC(cfg).catchFlick?.flaws || []).map(x => x.id), n = Math.max(2, FC(cfg).catchFlick?.options || all.length);
  const others = all.filter(x => x !== flaw).sort((a, b) => FLICK.hash(st.id + a) - FLICK.hash(st.id + b)).slice(0, n - 1);
  return [flaw, ...others].sort((a, b) => FLICK.hash(st.id + '#' + a) - FLICK.hash(st.id + '#' + b));
}
function openCatch(st, now, cfg, ev) {
  const c = FC(cfg).catchFlick || {}, item = bankFor(st, cfg);
  st.catches++;
  st.catch = { id: 'c' + (st.nextId++), bankId: item.id, textKey: item.text, flaw: item.flaw, options: catchOptions(st, cfg, item.flaw), open: true, opensAt: now, endsAt: now + (c.seconds ?? 90) * 1000,
    maxTries: c.triesPerChild ?? 2, tries: {}, winner: null, answer: null, closedAt: null };
  const f = feedItem(st, { by: 'flick', kind: 'catch', catchId: st.catch.id, textKey: item.text }, now);
  ev.push({ type: 'catch', catchId: st.catch.id, feedId: f.id, endsAt: st.catch.endsAt });
}
function closeCatch(st, now, cfg, ev) {
  const c = st.catch; if (!c || !c.open) return;
  c.open = false; c.closedAt = now;
  feedItem(st, { by: 'flick', kind: 'caught', catchId: c.id, childId: c.winner, flaw: c.flaw, text: c.answer || '' }, now);
  ev.push({ type: 'caught', catchId: c.id, childId: c.winner, flaw: c.flaw });
}
/* Fallacy cards (Phase 6): collectible, kid-friendly names in config.fallacies. Only the child sees their own card. */
function giveCard(st, p, fallacy, now, ev) {
  p.cards.push(fallacy); st.cards.push({ childId: p.id, fallacy, at: now });
  feedItem(st, { by: 'flick', kind: 'card', childId: p.id, fallacy }, now);
  ev.push({ type: 'card', childId: p.id, fallacy });
}

/* ---------- Spot the fake (Phase 6) ----------
   A bonus moment in round 0 (Take a stand): Flick shows a made-up headline or picture (described in words; never a real
   photo of a person) from config.spotFake.bank. Each child says real or fake once, with the clue that gave it away.
   Answers stay secret until it closes; then everyone right, with a sensible clue, gets config.spotFake.points. */
function fakeFor(st, cfg) {
  const bank = (cfg.spotFake?.bank || []).filter(x => !x.questions || x.questions.includes(st.questionKey));
  return bank.length ? bank[FLICK.hash(st.id + ':fake') % bank.length] : null;
}
function canFake(st, cfg) {
  const c = cfg.spotFake || {};
  return st.status === 'live' && st.bonus.includes('fake') && st.round === (c.round ?? 0) && !st.faceoff && !st.fake?.open && !st.catch?.open && st.fakes < (c.perSession ?? 1) && !!fakeFor(st, cfg);
}
/* How long Spot the fake stays open: config.spotFake.seconds, but in a room on Flick's timers never past the end of the
   round, unless that would leave less than config.spotFake.minSeconds (then the round waits that long). */
function fakeMs(st, now, c) {
  const full = (c.seconds ?? 75) * 1000, min = Math.min(full, (c.minSeconds ?? 20) * 1000);
  return st.roundEndsAt ? Math.min(full, Math.max(min, st.roundEndsAt - now)) : full;
}
function openFake(st, now, cfg, ev) {
  const c = cfg.spotFake || {}, it = fakeFor(st, cfg);
  st.fakes++;
  st.fake = { id: 'k' + (st.nextId++), itemId: it.id, kind: it.kind || 'headline', textKey: it.text, image: it.image || null, real: !!it.real, tellKey: it.tell || '',
    open: true, opensAt: now, endsAt: now + fakeMs(st, now, c), answers: {}, closedAt: null };
  /* the round never ends before the children have had config.spotFake.minSeconds to answer */
  if (st.roundEndsAt && st.fake.endsAt > st.roundEndsAt) st.roundEndsAt = st.fake.endsAt;
  const f = feedItem(st, { by: 'flick', kind: 'fake', fakeId: st.fake.id, itemKind: st.fake.kind, textKey: it.text, image: it.image || null }, now);
  ev.push({ type: 'fake', fakeId: st.fake.id, feedId: f.id, endsAt: st.fake.endsAt });
}
function closeFake(st, now, cfg, ev) {
  const k = st.fake; if (!k || !k.open) return;
  k.open = false; k.closedAt = now;
  const pts = cfg.spotFake?.points ?? 2;
  for (const [id, a] of Object.entries(k.answers)) {
    const p = st.players[id]; if (!p) continue;
    feedItem(st, { by: 'flick', kind: 'fakeResult', childId: id, fakeId: k.id, correct: a.correct, sensible: a.sensible, rightAnswer: a.answer === (k.real ? 'real' : 'fake') }, now);
    if (a.correct) { p.fakeRight++; award(st, p, pts, 'fake', now, cfg, ev); }
  }
  const right = Object.values(k.answers).filter(a => a.correct).length;
  feedItem(st, { by: 'flick', kind: 'fakeReveal', fakeId: k.id, real: k.real, tellKey: k.tellKey, right, answered: Object.keys(k.answers).length }, now);
  ev.push({ type: 'fakeReveal', fakeId: k.id, real: k.real, right });
}

/* ---------- Steelman (Phase 6) ----------
   A bonus moment at the start of round 4 (Rethink): argue the other side's best case. Flick judges it like any line;
   a real reason earns the config.flick.rubric 'steelman' item (its Sparks from config.scoring, plus a Fairness point). */
function canSteel(st, cfg) {
  const c = cfg.steelman || {};
  return st.status === 'live' && st.bonus.includes('steelman') && st.round === (c.round ?? R.rethink) && !st.faceoff && !st.steel?.open && !st.catch?.open && st.steels < (c.perSession ?? 1);
}
function openSteel(st, now, cfg, ev) {
  const c = cfg.steelman || {};
  st.steels++;
  st.steel = { id: 's' + (st.nextId++), open: true, opensAt: now, endsAt: now + (c.seconds ?? 90) * 1000, done: {}, closedAt: null };
  feedItem(st, { by: 'flick', kind: 'steelman', steelId: st.steel.id }, now);
  ev.push({ type: 'steelman', steelId: st.steel.id, endsAt: st.steel.endsAt });
}
function closeSteel(st, now, cfg, ev) {
  const s = st.steel; if (!s || !s.open) return;
  s.open = false; s.closedAt = now;
  ev.push({ type: 'steelmanEnd', steelId: s.id });
}
const otherSide = side => (side === 'yes' ? 'no' : side === 'no' ? 'yes' : null);
const allAnswered = (st, done) => { const here = Object.values(st.players).filter(p => present(st, p) && !p.paused); return here.length > 0 && here.every(p => done[p.id]); };

/* ---------- Raise hand in rooms Flick runs ----------
   A child raises a hand and joins the queue (st.hands.queue: [{ id, at }]). When nothing else is on (no Face-off, Catch
   Flick, Spot the fake or Steelman), Flick calls the next child: the one who has spoken least this session (p.spoke:
   reasons, speeches and earlier calls), then whoever raised a hand first. The called child holds the spotlight for
   config.live.handSpotlightSeconds; they may say one line in any round, which Flick spotlights. Then the queue moves on.
   Everyone sees who was called; a child sees only their own place in the queue. Squad Live keeps the facilitator's
   giveFloor instead. Debates have their own turns, so no queue there. */
const handQueue = st => !isDebate(st) && byFlick(st);
const handsOf = st => (st.hands = st.hands || { queue: [], called: null, calls: 0 });
const spotSecs = cfg => (cfg.live?.handSpotlightSeconds ?? DEFAULTS.handSpotlightSeconds);
function handOrder(st) {
  const h = st.hands; if (!h) return [];
  return h.queue.filter(q => st.players[q.id]).slice()
    .sort((a, b) => (st.players[a.id].spoke - st.players[b.id].spoke) || (a.at - b.at) || (a.id < b.id ? -1 : 1)).map(q => q.id);
}
const isCalled = (st, p) => !!(handQueue(st) && st.hands?.called && st.hands.called.childId === p.id);
const canCall = st => st.status === 'live' && handQueue(st) && !st.faceoff && !st.catch?.open && !st.fake?.open && !st.steel?.open;
function raiseHand(st, p, up, now, ev) {
  const h = handsOf(st), queued = h.queue.some(q => q.id === p.id);
  if (up) {
    if (queued || h.called?.childId === p.id) return;
    h.queue.push({ id: p.id, at: now }); p.hand = true;
  } else {
    h.queue = h.queue.filter(q => q.id !== p.id); p.hand = false;
    if (h.called?.childId === p.id) endCall(st, now, ev, 'down');
  }
  ev.push({ type: 'hand', childId: p.id, up: !!up });
}
function callNext(st, now, cfg, ev) {
  const h = handsOf(st);
  h.queue = h.queue.filter(q => present(st, st.players[q.id]));
  const id = handOrder(st).find(x => !st.players[x].paused);
  if (!id) return;
  const p = st.players[id];
  h.queue = h.queue.filter(q => q.id !== id); p.hand = false; p.spoke++; h.calls++;
  h.called = { childId: id, at: now, endsAt: now + spotSecs(cfg) * 1000 };
  feedItem(st, { by: 'flick', kind: 'called', childId: id }, now);
  ev.push({ type: 'called', childId: id, endsAt: h.called.endsAt });
}
function endCall(st, now, ev, why) {
  const h = st.hands; if (!h?.called) return;
  const id = h.called.childId; h.called = null;
  ev.push({ type: 'callEnd', childId: id, why });
}

/* ---------- formal debate (Phase 7, teens) ----------
   config.debate.turns: [{ round, id: 'opening'|'rebuttal'|'closing', side: 'yes'|'no' }]. Each turn is timed
   (config.debate.turnSeconds); only that side's children speak, config.debate.speechesPerTurn each. Flick scores every
   speech: a reason as usual, and a rebuttal that answers the other side or a closing that sums up earns the 'rebuttal'
   or 'closing' rubric item (config.scoring.turnBonus on top). A turn ends on its timer or when every speaker has spoken. */
function speakers(st, side) { return Object.values(st.players).filter(p => present(st, p) && !p.paused && p.side === side); }
function debateAdvance(st, now, cfg, ev) {
  const turns = cfg.debate?.turns || [];
  let i = st.turn ? st.turn.i + 1 : turns.findIndex(t => t.round === st.round);
  for (; i >= 0 && i < turns.length; i++) {
    const t = turns[i];
    if (!speakers(st, t.side).length) continue; /* nobody on that side: skip the turn */
    if (t.round !== st.round) beginRound(st, t.round, now, cfg, ev);
    st.turn = { i, id: t.id, side: t.side, round: t.round, startedAt: now, endsAt: now + (cfg.debate?.turnSeconds ?? 90) * 1000, spoke: {} };
    feedItem(st, { by: 'flick', kind: 'turn', turn: t.id, side: t.side }, now);
    ev.push({ type: 'turn', turn: t.id, side: t.side, endsAt: st.turn.endsAt });
    return;
  }
  st.turn = null;
  end(st, now, ev, cfg);
}
function debateScores(st) {
  const scores = {}, n = {};
  for (const f of st.feed) if (f.kind === 'reason' && f.turn) { scores[f.side] = (scores[f.side] || 0) + (f.points || 0); }
  for (const p of Object.values(st.players)) if (p.speeches && p.side) n[p.side] = (n[p.side] || 0) + 1;
  const avg = {}; for (const s of ['yes', 'no']) avg[s] = n[s] ? Math.round((scores[s] || 0) / n[s] * 10) / 10 : 0;
  return { scores: avg, winner: avg.yes === avg.no ? null : avg.yes > avg.no ? 'yes' : 'no' };
}

/* ---------- Challenge Flick ----------
   A child disputes the call on one of their own lines, with a reason. The facilitator rules on Squad Live; on Playground a
   second review does (FLICK.review: a generous re-read plus a stricter pass on the child's reason), after
   config.flick.disputes.reviewSeconds. An upheld challenge re-scores the line and earns a Fairness point.
   config.flick.disputes.perSession limits how many a child may raise. */
const UPGRADE = { hidden: null, nonsense: 'reason', opinion: 'reason', feeling: 'reason', exampleOnly: 'example', reason: 'example', fairHearing: null, example: null, changedMind: null, steelman: null, rebuttal: null, closing: null };
const TOP = ['steelman', 'rebuttal', 'closing', 'changedMind'];
function ruleDispute(st, d, uphold, rubric, by, now, cfg, ev) {
  const f = st.feed.find(x => x.id === d.feedId), p = st.players[d.childId];
  d.status = uphold ? 'upheld' : 'kept'; d.ruledAt = now; d.by = by;
  if (uphold && f && p) {
    const next = ['reason', 'example', 'fairHearing'].includes(rubric) && rubric !== f.rubric ? rubric : UPGRADE[f.rubric] || 'reason';
    const before = f.points || 0;
    const v = { rubric: next, reason: true, example: next === 'example' || !!f.judge?.example };
    const base = FLICK.points(v, f.side, cfg);
    f.rubric = next; f.judge = { ...(f.judge || {}), reason: true, example: v.example, feeling: false };
    const item = FLICK.rubricItem(cfg, next) || {};
    f.feedback = item.feedback?.[0] || ''; f.followUp = item.followUp?.[0] || ''; f.i18n = true;
    d.pointsAdded = Math.max(0, base - before); f.points = before + d.pointsAdded; f.sparks = f.points; d.rubricAfter = next;
    p.disputesWon++;
    giveCharacter(st, p, cfg.flick?.disputes?.character || 'fairness', by === 'flick' ? 'flick' : 'facilitator', now, { ...cfg, character: { ...(cfg.character || {}), flickPerSession: Infinity } }, ev);
    award(st, p, d.pointsAdded, 'challenge', now, cfg, ev);
  }
  if (f) f.dispute = { id: d.id, status: d.status };
  ev.push({ type: 'ruled', disputeId: d.id, childId: d.childId, feedId: d.feedId, upheld: uphold, by, points: d.pointsAdded || 0 });
}
/* The input for Flick's second review of one challenge (the server builds the same one to ask the AI ahead of time). */
function reviewInput(st, d) {
  const f = st.feed.find(x => x.id === d.feedId), p = st.players[d.childId];
  if (!f || !p) return null;
  return { text: f.original || f.text, lang: st.lang, alt: p.lang, side: f.side, round: f.round, childAge: p.age, why: d.text, was: f.points || 0, wasRubric: f.rubric, question: st.questionKey };
}
/* Hooks the real server sets so Flick's AI can take part (mock/live.js and the browser leave them empty, and the rules
   decide). Each gets the same input the rules get and returns the AI's call, or null to leave it to the rules.
     review(input) -> { upheld, rubric } | null    checkCatch(input) -> { sensible } | null */
const HOOKS = { review: null, checkCatch: null };
const askHook = (name, input) => { try { const { recent, ...forAi } = input; void recent; return HOOKS[name] ? HOOKS[name](forAi) : null; } catch (e) { return null; } };
function reviewDispute(st, d, now, cfg, ev) {
  const input = reviewInput(st, d);
  if (!input) return ruleDispute(st, d, false, null, 'flick', now, cfg, ev);
  const r = FLICK.review(input, cfg);
  /* The AI's second review may decide, but never on a reason that the safety filter hid. */
  const ai = askHook('review', input), whySafe = !FLICK.safety(input.why, cfg).hidden;
  const upheld = ai && typeof ai.upheld === 'boolean' ? ai.upheld && whySafe : r.upheld;
  d.review = { second: r.second, ...(ai && typeof ai.upheld === 'boolean' ? { by: 'ai' } : {}) };
  ruleDispute(st, d, upheld, upheld ? (ai && ai.rubric) || r.verdict.rubric : null, 'flick', now, cfg, ev);
}
/* Catch Flick and Spot the fake answers: the rules check the pick; the AI, when the server has it, judges whether the
   explanation is a sensible attempt. A line the safety filter hid is never sensible. */
function catchCheck(input, cfg) {
  const r = FLICK.checkCatch(input, cfg);
  if (r.safety?.hidden) return r;
  const ai = askHook('checkCatch', input);
  if (!ai || typeof ai.sensible !== 'boolean') return r;
  return { ...r, sensible: ai.sensible, correct: ai.sensible && input.flaw === input.expected };
}

/* ---------- Face-offs ----------
   Two children on opposite sides, their reasons head to head; the squad votes for the stronger reason. Queued in round 1
   (pairUp), played in round 2. The winner moves up the Ladder: if the loser was higher, the winner takes the loser's step
   and the children in between move down one (never more than st.maxDrop below their startStep in a session). */
function faceoffBlock(st, ch, df) {
  if (isDebate(st)) return 'No Face-offs in a debate';
  if (!ch || !df || ch.id === df.id) return 'No Face-off possible';
  if (!present(st, ch) || !present(st, df) || ch.paused || df.paused) return 'No Face-off possible';
  return null;
}
function openFaceoff(st, a, b, now, cfg, ev) {
  const [challenger, defender] = a.step > b.step ? [a, b] : [b, a];
  challenger.faceoffs++; defender.faceoffs++;
  st.faceoff = { id: 'd' + (st.nextId++), challenger: challenger.id, defender: defender.id, step: defender.step,
    lines: { challenger: null, defender: null }, sent: { challenger: false, defender: false },
    phase: 'lines', votes: {}, opensAt: now, endsAt: now + opt(cfg, 'faceoffLineSeconds') * 1000, result: null };
  ev.push({ type: 'faceoff', faceoffId: st.faceoff.id, challenger: challenger.id, defender: defender.id, step: defender.step });
}
function toVote(st, now, cfg, ev) {
  const d = st.faceoff;
  d.lines.challenger = d.lines.challenger || bestLine(st, d.challenger);
  d.lines.defender = d.lines.defender || bestLine(st, d.defender);
  d.phase = 'vote'; d.endsAt = now + opt(cfg, 'faceoffVoteSeconds') * 1000;
  ev.push({ type: 'faceoffVote', faceoffId: d.id });
  if (!voters(st).length) closeFaceoff(st, now, cfg, ev); /* nobody can vote: Flick compares the reasons at once */
}
function bestLine(st, id) {
  const mine = st.feed.filter(f => f.childId === id && f.kind === 'reason' && !f.hidden);
  if (!mine.length) return null;
  const top = mine.reduce((a, b) => ((b.points || 0) > (a.points || 0) ? b : a));
  return { text: top.text, judge: top.judge, points: top.points || 0 };
}
function voters(st) { const d = st.faceoff; return Object.values(st.players).filter(p => p.online && !p.paused && p.id !== d.challenger && p.id !== d.defender); }
/* The next queued Face-off whose two children are both here opens (round 2 only). Pairs that can't play are dropped. */
function nextQueued(st, now, cfg, ev) {
  if (st.round !== R.faceoff || isDebate(st)) return;
  while (!st.faceoff && st.faceoffQueue.length) {
    const [c, f] = st.faceoffQueue.shift(); const C = st.players[c], D = st.players[f];
    const why = faceoffBlock(st, C, D);
    if (!why) { openFaceoff(st, C, D, now, cfg, ev); return; }
    if (C) ev.push({ type: 'faceoffCancelled', childId: C.id, reason: why });
  }
}
function closeFaceoff(st, now, cfg, ev) {
  const d = st.faceoff, ch = st.players[d.challenger], df = st.players[d.defender];
  let a = 0, b = 0; for (const v of Object.values(d.votes)) { if (v === 'challenger') a++; else b++; }
  let by = 'squad';
  if (a + b === 0) { /* nobody could vote: Flick compares the two reasons' Sparks */
    by = 'flick'; a = d.lines.challenger?.points || 0; b = d.lines.defender?.points || 0;
  }
  const won = a > b, winner = won ? ch : df, loser = won ? df : ch;
  if (winner.step > loser.step) { /* the winner was lower: they take the loser's step */
    const list = byStep(st).filter(x => x !== winner); list.splice(list.indexOf(loser), 0, winner);
    setOrder(st, list, now, 'faceoff', ev);
  }
  /* squad vs squad: a Face-off won against the other squad adds config.versus.faceoffWin to the winner's squad */
  if (st.teams && ch.team !== df.team) { const t = st.teams.find(x => x.id === winner.team); if (t) t.bonus += st.versusWin || 0; }
  d.result = { winner: winner.id, votes: { challenger: a, defender: b }, by, tie: a === b };
  feedItem(st, { by: 'flick', kind: 'faceoff', childId: ch.id, against: df.id, won, step: winner.step }, now);
  ev.push({ type: 'faceoffResult', faceoffId: d.id, ...d.result });
  st.lastFaceoff = { ...d };
  st.faceoff = null;
  nextQueued(st, now, cfg, ev);
  /* Playground: when the last Face-off of round 2 is done, the session moves on */
  if (!st.faceoff && byFlick(st) && st.round === R.faceoff && !st.faceoffQueue.length && st.status === 'live') nextRoundOrEnd(st, now, cfg, ev);
}

/* ---------- commands ---------- */
/* apply(state, cmd, actor, now, cfg, ctx): ctx.judge(input) is the server's Flick verdict (optional). */
/* Parent observers (Phase 6, watch only). actor { role: 'observer', userId, familyId, childIds }. The server checks the
   squad's opt-ins and config.features.parentObserver before it lets one in; the room checks status and
   config.observe.maxWatchers. Observers can only join and leave: no other command, no votes, no mic or camera. */
const watching = st => Object.values(st.watchers || {}).filter(w => w.online).length;
function observe(st, t, actor, now, cfg, ev) {
  st.watchers = st.watchers || {};
  const w = st.watchers[actor.userId];
  if (t === 'join') {
    if (!['waiting', 'live'].includes(st.status)) fail('invalid', 'You can watch while the session is waiting or live');
    if (!w?.online && watching(st) >= (cfg.observe?.maxWatchers ?? 2)) fail('invalid', 'Enough grown-ups are watching already', { reason: 'full' });
    st.watchers[actor.userId] = { familyId: actor.familyId, at: w?.at || now, online: true };
  } else if (t === 'leave') { if (w) w.online = false; }
  else fail('forbidden', 'Watch only');
  ev.push({ type: 'watching', count: watching(st) });
}
function apply(st0, cmd, actor, now, cfg, ctx = {}) {
  const st = clone(st0), ev = [];
  const t = cmd && cmd.type;
  const fc = FC(cfg);
  if (actor.role === 'observer') { observe(st, t, actor, now, cfg, ev); return { state: st, events: ev }; }
  if (!staffMay(actor, t, cfg)) fail('forbidden', 'Staff can’t do that in a session');
  switch (t) {
    /* presence (the host sends these when a tab arrives, disconnects or stops sending heartbeats) */
    case 'join': {
      if (actor.role === 'admin') { ev.push({ type: 'presence', who: 'observer', online: true }); break; } /* staff observe without changing the room */
      if (isStaff(actor)) { needStaff(st, actor); if (st.facilitator) st.facilitator.online = true; ev.push({ type: 'presence', who: 'facilitator', online: true }); break; }
      if (actor.role !== 'child') fail('forbidden');
      const p = player(st, actor.childId);
      if (st.status === 'ended') fail('invalid', 'This session has ended');
      if (!p.online || p.bot) {
        p.online = true; p.bot = false; p.attended = true; p.joinedAt = now;
        /* late is decided once, at the first join: after round 0 (Take a stand) had ended */
        if (!p.firstJoinedAt) { p.firstJoinedAt = now; if (st.status === 'live' && st.round > 0) p.late = true; }
      }
      p.cam = false; /* children's cameras start off */
      ev.push({ type: 'presence', childId: p.id, online: true, late: p.late });
      break;
    }
    case 'leave': {
      if (actor.role === 'admin') { ev.push({ type: 'presence', who: 'observer', online: false }); break; }
      if (isStaff(actor)) { needStaff(st, actor); if (st.facilitator) st.facilitator.online = false; ev.push({ type: 'presence', who: 'facilitator', online: false }); break; }
      const p = player(st, actor.childId);
      if (p.online) { p.online = false; p.leftAt = now; credit(p, now); p.hand = false; }
      ev.push({ type: 'presence', childId: p.id, online: false });
      break;
    }
    case 'handover': { /* the server (or the prototype's new host tab) takes over: everyone's time so far is kept; tabs join again */
      if (actor.role !== 'system') fail('forbidden');
      for (const p of Object.values(st.players)) if (p.online) { if (!p.bot) credit(p, now); p.online = false; p.bot = false; p.joinedAt = null; }
      if (st.facilitator) st.facilitator.online = false;
      for (const w of Object.values(st.watchers || {})) w.online = false;
      break;
    }
    case 'bot': { /* prototype only: the mock plays an absent squad-mate */
      if (actor.role !== 'system') fail('forbidden');
      const p = player(st, cmd.childId); p.bot = !!cmd.on; if (p.bot) { p.online = true; p.joinedAt = p.joinedAt || now; }
      break;
    }

    /* facilitator */
    case 'start': needStaff(st, actor); if (st.status !== 'waiting') fail('invalid', 'Already started'); start(st, now, cfg, ev); break;
    case 'nextRound':
      needStaff(st, actor); if (st.status !== 'live') fail('invalid', 'The session is not running');
      if (st.faceoff) fail('invalid', 'Finish the Face-off first');
      nextRoundOrEnd(st, now, cfg, ev);
      break;
    case 'nextTurn':
      needStaff(st, actor); if (st.status !== 'live' || !isDebate(st) || !st.turn) fail('invalid', 'No debate turn running');
      debateAdvance(st, now, cfg, ev); break;
    case 'end': needStaff(st, actor); end(st, now, ev, cfg); break;
    case 'spotlight': {
      needStaff(st, actor); const f = st.feed.find(x => x.id === cmd.feedId && x.kind === 'reason' && !x.hidden); if (!f) fail('not_found');
      st.spotlight = st.spotlight === f.id ? null : f.id; f.spotlit = st.spotlight === f.id;
      ev.push({ type: 'spotlight', feedId: st.spotlight, childId: f.childId }); break;
    }
    case 'character': { /* the facilitator gives a Character point: honesty, fairness, humility or kindness */
      needStaff(st, actor); const p = player(st, cmd.childId);
      if (!FLICK.CHARACTER.includes(cmd.point)) fail('invalid', null, { field: 'point' });
      giveCharacter(st, p, cmd.point, 'facilitator', now, cfg, ev); break;
    }
    case 'mute': { needStaff(st, actor); const p = player(st, cmd.childId); p.muted = cmd.on !== false; if (p.muted) p.mic = false; ev.push({ type: 'mute', childId: p.id, on: p.muted }); break; }
    case 'pause': { needStaff(st, actor); const p = player(st, cmd.childId); p.paused = cmd.on !== false; if (p.paused) { p.hand = false; stopTyping(p, ev); } ev.push({ type: 'pause', childId: p.id, on: p.paused }); break; }
    case 'remove': { /* the facilitator takes a child out of the room for this session; a human must follow up, so it raises a flag */
      needStaff(st, actor); const p = player(st, cmd.childId);
      p.removed = true; p.paused = true; p.muted = true; p.mic = false; p.hand = false; stopTyping(p, ev);
      ev.push({ type: 'remove', childId: p.id });
      raiseFlag(st, { source: 'facilitator', childId: p.id, reportRef: null, priority: 'high', status: 'open', why: 'removed' }, now, ev); break;
    }
    case 'giveFloor': { needStaff(st, actor); const p = player(st, cmd.childId); p.hand = false; p.spoke++; ev.push({ type: 'floor', childId: p.id }); break; }
    case 'flag': { /* one-tap safety note; the full report goes through safety.report */
      needStaff(st, actor); const p = cmd.childId ? player(st, cmd.childId) : null;
      raiseFlag(st, { source: 'facilitator', childId: p ? p.id : null, reportRef: cmd.reportRef ? String(cmd.reportRef).slice(0, 20) : null, priority: 'medium', status: 'seen' }, now, ev); break;
    }
    case 'flagSeen': { /* the facilitator or safeguarding has looked at a flag */
      needStaff(st, actor); const f = st.flags.find(x => x.id === cmd.flagId); if (!f) fail('not_found');
      f.status = 'seen'; f.seenAt = now; f.seenBy = actor.userId || actor.role; ev.push({ type: 'flagSeen', flagId: f.id }); break;
    }
    case 'startFaceoff': {
      needStaff(st, actor); if (st.faceoff) fail('invalid', 'A Face-off is already running');
      if (st.catch?.open) fail('invalid', 'Catch Flick is on');
      if (st.round !== R.faceoff) fail('invalid', 'Face-offs happen in round 3');
      const ch = player(st, cmd.challenger), df = player(st, cmd.defender);
      const why = faceoffBlock(st, ch, df); if (why) fail('invalid', why);
      st.faceoffQueue = st.faceoffQueue.filter(q => !q.includes(ch.id) && !q.includes(df.id));
      openFaceoff(st, ch, df, now, cfg, ev); break;
    }
    case 'closeVote': needStaff(st, actor); if (!st.faceoff) fail('invalid', 'No Face-off'); closeFaceoff(st, now, cfg, ev); break;
    case 'startCatch': needStaff(st, actor); if (!canCatch(st, cfg)) fail('invalid', 'Catch Flick isn’t possible now'); openCatch(st, now, cfg, ev); break;
    case 'closeCatch': needStaff(st, actor); if (!st.catch?.open) fail('invalid', 'Catch Flick isn’t on'); closeCatch(st, now, cfg, ev); break;
    case 'startFake': needStaff(st, actor); if (!canFake(st, cfg)) fail('invalid', 'Spot the fake isn’t possible now'); openFake(st, now, cfg, ev); break;
    case 'closeFake': needStaff(st, actor); if (!st.fake?.open) fail('invalid', 'Spot the fake isn’t on'); closeFake(st, now, cfg, ev); break;
    case 'startSteelman': needStaff(st, actor); if (!canSteel(st, cfg)) fail('invalid', 'Steelman isn’t possible now'); openSteel(st, now, cfg, ev); break;
    case 'closeSteelman': needStaff(st, actor); if (!st.steel?.open) fail('invalid', 'Steelman isn’t on'); closeSteel(st, now, cfg, ev); break;
    case 'ruleDispute': {
      needStaff(st, actor); const d = st.disputes.find(x => x.id === cmd.disputeId); if (!d) fail('not_found');
      if (d.status !== 'open') fail('invalid', 'Already decided');
      ruleDispute(st, d, !!cmd.uphold, cmd.rubric || null, actor.role === 'facilitator' ? 'facilitator' : 'staff', now, cfg, ev); break;
    }
    case 'reviewDispute': { /* the second review (Playground, or the prototype's demo session) */
      needStaff(st, actor); const d = st.disputes.find(x => x.id === cmd.disputeId); if (!d) fail('not_found');
      if (d.status !== 'open') fail('invalid', 'Already decided');
      reviewDispute(st, d, now, cfg, ev); break;
    }

    /* children */
    case 'side': {
      const p = needChild(st, actor);
      if (!SIDES.includes(cmd.side) || (isDebate(st) && cmd.side === 'depends')) fail('invalid', null, { field: 'side' });
      if (isDebate(st) ? st.round !== 0 : (st.round !== R.stand && st.round !== R.rethink && p.side)) fail('invalid', 'You take a stand in round 1 and can change it in Rethink');
      p.side = cmd.side; ev.push({ type: 'side', childId: p.id, side: p.side });
      break;
    }
    case 'say': {
      const p = needChild(st, actor); stopTyping(p, ev);
      const text = cleanText(cmd.text, cfg);
      if (isDebate(st)) { /* a debate speech, in this side's turn */
        const tn = st.turn;
        if (!tn) fail('invalid', 'Wait for your turn');
        if (p.side !== tn.side) fail('invalid', 'It’s the other side’s turn');
        if (!text) fail('invalid', null, { field: 'text' });
        if ((tn.spoke[p.id] || 0) >= (cfg.debate?.speechesPerTurn ?? 1)) fail('invalid', 'You’ve given your speech');
        tn.spoke[p.id] = (tn.spoke[p.id] || 0) + 1; p.spoke++; p.speeches++;
        const v = verdictFor(st, p, text, { turn: tn.id }, ctx, cfg);
        const l = lineFrom(st, p, text, v, now, ev, '?line');
        let rubric = v.rubric;
        if (!l.hidden && v.reason && tn.id === 'rebuttal' && FLICK.engages(text, st.lang, p.lang)) rubric = 'rebuttal';
        if (!l.hidden && v.reason && tn.id === 'closing' && FLICK.sumsUp(text, st.lang, p.lang)) rubric = 'closing';
        const item = FLICK.rubricItem(cfg, rubric) || {};
        const vv = rubric === v.rubric ? v : { ...v, rubric, feedback: item.feedback?.[0] || v.feedback, followUp: item.followUp?.[0] || v.followUp, i18n: true };
        const pts = l.hidden ? 0 : FLICK.points(vv, p.side, cfg);
        const f = postLine(st, p, l, vv, { points: pts, turn: tn.id }, now);
        ev.push({ type: 'said', childId: p.id, feedId: f.id, rubric, hidden: l.hidden, points: pts, turn: tn.id, judge: f.judge });
        if (!v.reason && !l.hidden) nudge(st, p, vv, f, now);
        if (vv.character && !l.hidden) giveCharacter(st, p, vv.character, 'flick', now, cfg, ev);
        award(st, p, pts, 'speech', now, cfg, ev);
        if (speakers(st, tn.side).every(x => tn.spoke[x.id])) debateAdvance(st, now, cfg, ev);
        break;
      }
      const called = isCalled(st, p); /* Flick called on this child: one line, in any round, that uses no try */
      if (!called && !(st.round === R.reason || st.round === R.rethink)) fail('invalid', 'Reasons are given in Give your reason and Rethink');
      if (!text) fail('invalid', null, { field: 'text' });
      const tries = p.tries[st.round] || 0;
      if (!called && tries >= S(cfg).reasonTries) fail('invalid', 'No tries left this round');
      if (!called) { p.tries[st.round] = tries + 1; p.spoke++; }
      /* Rethink: a child who changed their stand in this round, explaining why, earns config.scoring.changedMind Sparks
         and a Humility point (once a session) */
      const before = p.sideAtRound[R.rethink];
      const changing = st.round === R.rethink && !p.changedMind && before && p.side && p.side !== before;
      let v = verdictFor(st, p, text, { changedFrom: changing ? before : null }, ctx, cfg);
      if (v.rubric === 'changedMind' && !changing) { const it = FLICK.rubricItem(cfg, v.example ? 'example' : 'reason') || {}; v = { ...v, rubric: v.example ? 'example' : 'reason', character: null, feedback: it.feedback?.[0] || v.feedback, followUp: it.followUp?.[0] || v.followUp, i18n: true }; }
      const l = lineFrom(st, p, text, v, now, ev, '?line');
      const pts = l.hidden ? 0 : FLICK.points(v, p.side, cfg);
      let changed = null;
      if (v.rubric === 'changedMind' && changing) { changed = p.side === 'depends' ? 'middle' : 'changed'; p.changedMind = true; }
      const f = postLine(st, p, l, v, { points: pts, sparks: pts, changed, ...(called ? { called: true, spotlit: !l.hidden } : {}) }, now);
      ev.push({ type: 'said', childId: p.id, feedId: f.id, rubric: v.rubric, hidden: l.hidden, points: pts, sparks: pts, changed, triesLeft: S(cfg).reasonTries - p.tries[st.round], judge: f.judge });
      if (!v.reason && !l.hidden) nudge(st, p, v, f, now);
      if (v.character && !l.hidden) giveCharacter(st, p, v.character, 'flick', now, cfg, ev);
      award(st, p, pts, changed || (v.example ? 'example' : 'reason'), now, cfg, ev);
      if (called) endCall(st, now, ev, 'spoke');
      break;
    }
    case 'steelman': {
      const p = needChild(st, actor), s = st.steel;
      if (!s || !s.open) fail('invalid', 'Steelman isn’t on');
      if ((s.done[p.id] || 0) >= (cfg.steelman?.perChild ?? 1)) fail('invalid', 'You’ve sent your steelman');
      const text = cleanText(cmd.text, cfg); if (!text) fail('invalid', null, { field: 'text' });
      s.done[p.id] = (s.done[p.id] || 0) + 1; p.spoke++;
      const other = otherSide(p.side);
      const v = verdictFor(st, p, text, { steelman: true, side: other || p.side }, ctx, cfg);
      const l = lineFrom(st, p, text, v, now, ev, '?line');
      const good = !l.hidden && v.reason;
      const item = FLICK.rubricItem(cfg, 'steelman') || {};
      const vv = good ? { ...v, rubric: 'steelman', feedback: item.feedback?.[0] || v.feedback, followUp: item.followUp?.[0] || v.followUp, i18n: true } : v;
      const pts = good ? FLICK.points(vv, p.side, cfg) : 0;
      const f = postLine(st, p, l, vv, { points: pts, moment: 'steelman', for: other }, now);
      if (good) p.steelmen++;
      ev.push({ type: 'said', childId: p.id, feedId: f.id, rubric: vv.rubric, hidden: l.hidden, points: pts, moment: 'steelman', judge: f.judge });
      if (!good && !l.hidden) nudge(st, p, v, f, now);
      if (good && item.character) giveCharacter(st, p, item.character, 'flick', now, cfg, ev);
      award(st, p, pts, 'steelman', now, cfg, ev);
      if (allAnswered(st, s.done)) closeSteel(st, now, cfg, ev);
      break;
    }
    case 'fake': {
      const p = needChild(st, actor), k = st.fake;
      if (!k || !k.open) fail('invalid', 'Spot the fake isn’t on');
      if (!['real', 'fake'].includes(cmd.answer)) fail('invalid', null, { field: 'answer' });
      if (k.answers[p.id]) fail('invalid', 'You’ve answered already');
      const text = cleanText(cmd.text, cfg);
      const r = catchCheck({ text, flaw: cmd.answer, expected: k.real ? 'real' : 'fake', lang: st.lang, alt: p.lang, recent: recentOf(p) }, cfg); remember(st, p, text, cfg);
      if (r.safety.flag) raiseFlag(st, { source: 'flick', kinds: r.safety.kinds, priority: r.safety.priority, childId: p.id, what: r.safety.what, excerpt: text }, now, ev);
      k.answers[p.id] = { answer: cmd.answer, correct: r.correct, sensible: r.sensible, at: now };
      ev.push({ type: 'fakeTry', childId: p.id, fakeId: k.id, sensible: r.sensible });
      if (allAnswered(st, k.answers)) closeFake(st, now, cfg, ev);
      break;
    }
    case 'report': { /* the child's 🚩: allowed while paused and in the waiting room, never a reason to refuse */
      if (actor.role !== 'child') fail('forbidden');
      const p = player(st, actor.childId);
      if (st.status === 'ended') fail('invalid', 'This session has ended');
      const cats = fc.safety?.childCategories || { unkind: 'high', private: 'high', upset: 'urgent', other: 'medium' };
      if (!cats[cmd.category]) fail('invalid', 'Pick what happened', { field: 'category' });
      let about = null;
      if (cmd.aboutId) { const a = st.players[cmd.aboutId]; if (!a || a.id === p.id) fail('invalid', null, { field: 'aboutId' }); about = a.id; }
      if (p.reports >= (fc.safety?.childReportsPerSession ?? 5)) fail('invalid', 'You’ve told us already. A grown-up is looking at it.');
      p.reports++;
      raiseFlag(st, { source: 'child', childId: p.id, aboutId: about, category: cmd.category, kinds: [cmd.category], priority: cats[cmd.category], reportRef: cmd.reportRef ? String(cmd.reportRef).slice(0, 20) : null }, now, ev);
      break;
    }
    case 'catch': {
      const p = needChild(st, actor), c = st.catch;
      if (!c || !c.open) fail('invalid', 'Catch Flick isn’t on');
      const flaws = c.options || (fc.catchFlick?.flaws || []).map(x => x.id);
      if (!flaws.includes(cmd.flaw)) fail('invalid', null, { field: 'flaw' });
      const n = c.tries[p.id] || 0; if (n >= c.maxTries) fail('invalid', 'No tries left');
      c.tries[p.id] = n + 1; p.catchTries++;
      const text = cleanText(cmd.text, cfg);
      const r = catchCheck({ text, flaw: cmd.flaw, expected: c.flaw, lang: st.lang, alt: p.lang, recent: recentOf(p) }, cfg); remember(st, p, text, cfg);
      if (r.safety.flag) raiseFlag(st, { source: 'flick', kinds: r.safety.kinds, priority: r.safety.priority, childId: p.id, what: r.safety.what, excerpt: text }, now, ev);
      if (r.correct) {
        c.winner = p.id; c.answer = r.safety.redacted ?? text; p.caught++;
        award(st, p, fc.catchFlick?.points ?? 2, 'catch', now, cfg, ev);
        const fallacy = (fc.catchFlick?.flaws || []).find(x => x.id === c.flaw)?.fallacy;
        if (fallacy) giveCard(st, p, fallacy, now, ev);
        closeCatch(st, now, cfg, ev);
      } else {
        feedItem(st, { by: 'flick', kind: 'catchMiss', childId: p.id, catchId: c.id, sensible: r.sensible, triesLeft: c.maxTries - c.tries[p.id] }, now);
      }
      ev.push({ type: 'catchTry', childId: p.id, catchId: c.id, correct: r.correct, triesLeft: c.maxTries - c.tries[p.id] });
      break;
    }
    case 'dispute': {
      if (actor.role !== 'child') fail('forbidden');
      const p = player(st, actor.childId);
      if (st.status !== 'live') fail('invalid', 'The session is not running');
      const f = st.feed.find(x => x.id === cmd.feedId && x.kind === 'reason');
      if (!f || f.childId !== p.id) fail('not_found');
      if (f.hidden || f.dispute || TOP.includes(f.rubric)) fail('invalid', 'You can’t challenge this one');
      if (p.disputes >= st.maxDisputes) fail('invalid', 'No challenges left this session');
      const text = cleanText(cmd.text, cfg);
      if (FLICK.tokens(text).length < (fc.disputes?.minWords ?? 3)) fail('invalid', null, { field: 'text' });
      const s = FLICK.safety(text, cfg, { recent: recentOf(p) }); remember(st, p, text, cfg);
      if (s.flag) raiseFlag(st, { source: 'flick', kinds: s.kinds, priority: s.priority, childId: p.id, what: s.what, excerpt: text }, now, ev);
      if (s.hidden) fail('invalid', 'Flick couldn’t send that', { field: 'text' });
      p.disputes++;
      const d = { id: 'q' + (st.nextId++), feedId: f.id, childId: p.id, text: s.redacted ?? text, at: now, status: 'open', rubricBefore: f.rubric, pointsBefore: f.points || 0,
        reviewAt: byFlick(st) ? now + (fc.disputes?.reviewSeconds ?? 6) * 1000 : null };
      st.disputes.push(d); f.dispute = { id: d.id, status: 'open' };
      ev.push({ type: 'dispute', disputeId: d.id, childId: p.id, feedId: f.id });
      break;
    }
    case 'hand': {
      const p = needChild(st, actor);
      if (handQueue(st)) { raiseHand(st, p, cmd.up !== false, now, ev); break; }
      p.hand = cmd.up !== false; ev.push({ type: 'hand', childId: p.id, up: p.hand }); break;
    }
    case 'icon': { /* the shape a child picked for their tile (config.icons), before or during the session */
      if (actor.role !== 'child') fail('forbidden');
      const p = player(st, actor.childId), icon = String(cmd.icon || '');
      if (!(cfg.icons || []).includes(icon)) fail('invalid', 'Not allowed: icon');
      if (p.icon !== icon) { p.icon = icon; ev.push({ type: 'icon', childId: p.id, icon }); }
      break;
    }
    case 'typing': { /* "•••" on the child's Ladder card; never what they type. Lapses after config.live.typingSeconds. */
      const p = needChild(st, actor); const on = !!cmd.on;
      if (on) p.typingAt = now;
      if (!!p.typing !== on) { p.typing = on; ev.push({ type: 'typing', childId: p.id, on }); }
      break;
    }
    case 'mic': { const p = needChild(st, actor); if (st.mode !== 'voice') fail('unavailable'); if (p.muted && cmd.on) fail('locked', 'Your facilitator muted you'); p.mic = !!cmd.on; break; }
    case 'faceoffLine': {
      const p = needChild(st, actor), d = st.faceoff;
      if (!d || d.phase !== 'lines' || (p.id !== d.challenger && p.id !== d.defender)) fail('invalid', 'No Face-off for you');
      const who = p.id === d.challenger ? 'challenger' : 'defender';
      if (d.sent[who]) fail('invalid', 'You’ve sent your line');
      const text = cleanText(cmd.text, cfg); if (!text) fail('invalid', null, { field: 'text' });
      d.lines[who] = faceoffLineFor(st, p, text, ctx, now, cfg, ev); d.sent[who] = true;
      ev.push({ type: 'faceoffLine', faceoffId: d.id, childId: p.id });
      if (d.sent.challenger && d.sent.defender) toVote(st, now, cfg, ev); /* vote only when BOTH have answered (or the timer runs out) */
      break;
    }
    case 'vote': {
      const p = needChild(st, actor), d = st.faceoff;
      if (!d || d.phase !== 'vote') fail('invalid', 'No vote open');
      if (p.id === d.challenger || p.id === d.defender) fail('invalid', 'You can’t vote in your own Face-off');
      if (!['challenger', 'defender'].includes(cmd.pick)) fail('invalid', null, { field: 'pick' });
      const first = !d.votes[p.id]; d.votes[p.id] = cmd.pick;
      ev.push({ type: 'voted', childId: p.id, faceoffId: d.id });
      if (first && S(cfg).vote) award(st, p, S(cfg).vote, 'vote', now, cfg, ev);
      if (voters(st).every(v => d.votes[v.id])) closeFaceoff(st, now, cfg, ev);
      break;
    }
    default: fail('invalid', 'Unknown command', { field: 'type' });
  }
  if (ev.length) st.seq++;
  return { state: st, events: ev };
}

/* Timers. The host calls this every second. */
function tick(st0, now, cfg) {
  let st = st0; const ev = [];
  const run = fn => { st = st === st0 ? clone(st0) : st; fn(); };
  const c = FC(cfg).catchFlick || {};
  /* A Facilitated room whose facilitator hasn't arrived config.live.facilitatorNoShowMinutes after the start doesn't wait
     forever: Flick runs it as a text session (no voice without an adult), and staff are told with a flag. */
  const typeMs = (cfg.live?.typingSeconds ?? DEFAULTS.typingSeconds) * 1000;
  for (const id of Object.keys(st0.players)) {
    const q = st0.players[id];
    if (q.typing && (now - (q.typingAt || 0) >= typeMs || !q.online || st0.status !== 'live')) run(() => stopTyping(st.players[id], ev));
  }
  const noShowMin = cfg.live?.facilitatorNoShowMinutes ?? DEFAULTS.facilitatorNoShowMinutes;
  if (st.status === 'waiting' && st.plan === 'squadlive' && st.kind !== 'catchup' && st.kind !== 'practice' && !st.facilitator?.online && now >= st.startsAt + noShowMin * 6e4) run(() => {
    st.plan = 'playground'; st.mode = 'text'; st.noShow = { at: now, minutes: noShowMin, facilitatorId: st.facilitator?.userId || null };
    for (const p of Object.values(st.players)) { p.mic = false; p.cam = false; }
    raiseFlag(st, { source: 'system', kinds: ['noFacilitator'], priority: 'high', category: 'noFacilitator' }, now, ev);
    feedItem(st, { by: 'flick', kind: 'noShow' }, now);
    ev.push({ type: 'noShow', mode: 'text' });
    start(st, now, cfg, ev);
  });
  if (st.status === 'waiting' && byFlick(st) && now >= st.startsAt) run(() => start(st, now, cfg, ev));
  if (st.status === 'live') {
    if (st.faceoff && now >= st.faceoff.endsAt) run(() => { if (st.faceoff.phase === 'lines') toVote(st, now, cfg, ev); else closeFaceoff(st, now, cfg, ev); });
    if (st.catch?.open && now >= st.catch.endsAt) run(() => closeCatch(st, now, cfg, ev));
    if (st.fake?.open && now >= st.fake.endsAt) run(() => closeFake(st, now, cfg, ev));
    if (st.steel?.open && now >= st.steel.endsAt) run(() => closeSteel(st, now, cfg, ev));
    if (byFlick(st) && canCatch(st, cfg) && now >= st.roundStartedAt + (c.playgroundDelaySeconds ?? 15) * 1000) run(() => openCatch(st, now, cfg, ev));
    if (byFlick(st) && canFake(st, cfg) && !(st.roundEndsAt && now >= st.roundEndsAt) && now >= st.roundStartedAt + (cfg.spotFake?.playgroundDelaySeconds ?? 20) * 1000) run(() => openFake(st, now, cfg, ev));
    if (byFlick(st) && canSteel(st, cfg) && now >= st.roundStartedAt + (cfg.steelman?.playgroundDelaySeconds ?? 5) * 1000) run(() => openSteel(st, now, cfg, ev));
    if (st.turn && now >= st.turn.endsAt) run(() => debateAdvance(st, now, cfg, ev));
    /* raise hand: the spotlight runs out, then Flick calls the next child when nothing else is on */
    if (st.hands?.called && now >= st.hands.called.endsAt) run(() => endCall(st, now, ev, 'time'));
    if (st.hands?.queue?.length && !st.hands.called && canCall(st)) run(() => callNext(st, now, cfg, ev));
    if (st.disputes.some(d => d.status === 'open' && d.reviewAt && now >= d.reviewAt)) run(() => { for (const d of st.disputes) if (d.status === 'open' && d.reviewAt && now >= d.reviewAt) reviewDispute(st, d, now, cfg, ev); });
    if (st.status === 'live' && byFlick(st) && st.roundEndsAt && now >= st.roundEndsAt && !st.faceoff) run(() => nextRoundOrEnd(st, now, cfg, ev));
    if (st.status === 'live' && now >= st.startedAt + (st.minutes + 10) * 6e4) run(() => end(st, now, ev, cfg)); /* never runs on forever */
  }
  if (ev.length) st.seq++;
  return { state: st, events: ev };
}

/* ---------- what each person may see ---------- */
const PRIVATE_LINE = ['judge', 'rubric', 'feedback', 'followUp', 'character', 'i18n', 'source', 'safety', 'original', 'redacted', 'dispute'];
/* Feed items only their own child (and staff) sees: Flick's nudges, misses, Spot the fake results, Fallacy cards and
   Character points. */
const OWN_ONLY = ['nudge', 'catchMiss', 'fakeResult', 'card', 'character'];
function view(st, actor) {
  if (actor.role === 'observer') return observerView(st, actor);
  if (isStaff(actor)) {
    const out = clone(st);
    out.watching = watching(st);
    /* safety flags go to the facilitator and to owner and safeguarding staff only */
    if (actor.role === 'admin' && !['owner', 'safeguarding', 'supervisor'].includes(actor.staffRole)) { out.flags = []; for (const f of out.feed) { delete f.original; delete f.safety; } }
    /* squad vs squad: the other squad's children show by first name only (never a surname), marked otherSquad */
    if (actor.role === 'facilitator' && st.teams) for (const p of Object.values(out.players)) { const tm = st.teams.find(x => x.id === p.team); if (tm && tm.facilitatorId !== actor.userId) { p.firstName = pub(p.firstName); p.otherSquad = true; } }
    if (st.teams) out.teams = st.teams.map(tm => ({ ...tm, score: teamScore(st, tm) }));
    return out;
  }
  if (actor.role !== 'child' || !st.players[actor.childId]) return null;
  const me = actor.childId, mine0 = st.players[me];
  const players = {};
  for (const p of Object.values(st.players)) {
    /* other children: first name only (never a surname), and nothing about being paused or muted. earned (the Sparks a
       child has made this session) is public like the Ladder step: the Classroom shows it as a tag on every desk. */
    const base = { id: p.id, firstName: pub(p.firstName), colour: p.colour, icon: p.icon || null, world: p.world || null, step: p.step, charge: p.charge, earned: p.earned || 0, side: p.side, online: p.online && (!p.bot || present(st, p)), hand: p.hand, mic: p.mic && !p.muted, typing: !!p.typing && !p.paused, team: p.team, isMe: p.id === me };
    players[p.id] = p.id === me
      ? { ...base, muted: p.muted, firstName: p.firstName, earned: p.earned, roundSparks: { ...p.roundSparks }, startStep: p.startStep, late: p.late, paused: p.paused, tries: p.tries, changedMind: p.changedMind, moves: p.moves, canDrop: null, character: { ...p.character }, caught: p.caught, disputes: p.disputes, reports: p.reports,
        cards: p.cards || [], fakeRight: p.fakeRight || 0, steelmen: p.steelmen || 0,
        /* voice input (Phase 7): text rooms, for children up to config.voiceInput.maxAge; the page also needs config.features.voiceInput */
        voice: st.mode === 'text' && st.voiceMaxAge != null && p.age != null && p.age <= st.voiceMaxAge }
      : { ...base, canDrop: canDrop(st, p) };
  }
  /* Other children's lines carry no verdict; hidden lines and private Flick notes reach only their writer. Nobody sees the original of a hidden line. */
  const feed = [];
  for (const f0 of st.feed) {
    const mine = f0.childId === me;
    if (OWN_ONLY.includes(f0.kind) && !mine) continue;
    if (f0.kind === 'reason' && f0.hidden && !mine) continue;
    const f = { ...f0 };
    if (f.kind === 'reason') { if (mine) delete f.original; else for (const k of PRIVATE_LINE) delete f[k]; }
    feed.push(f);
  }
  const c = st.catch, k = st.fake, s = st.steel, tn = st.turn;
  const lineOut = l => (l ? { text: l.text, points: l.points } : null);
  const out = {
    v: st.v, id: st.id, squadId: st.squadId, squadName: st.squadName, plan: st.plan, mode: st.mode, status: st.status,
    kind: st.kind, format: st.format, bonus: st.bonus, valuesPack: st.valuesPack, seasonId: st.seasonId,
    startsAt: st.startsAt, opensAt: st.opensAt, minutes: st.minutes, startedAt: st.startedAt, endedAt: st.endedAt,
    question: st.question, round: st.round, roundName: roundNames(st)[st.round] || null, roundEndsAt: st.roundEndsAt, seq: st.seq,
    steps: st.steps, rounds: st.rounds || ROUNDS, me, players, feed, spotlight: st.spotlight,
    faceoffQueue: st.faceoffQueue.map(([c, d]) => ({ challenger: c, defender: d })),
    facilitator: st.facilitator ? { firstName: st.facilitator.firstName, online: st.facilitator.online } : null,
    /* a faceoff's lines show only once both are in (the vote) */
    faceoff: st.faceoff ? { id: st.faceoff.id, challenger: st.faceoff.challenger, defender: st.faceoff.defender, step: st.faceoff.step, phase: st.faceoff.phase, opensAt: st.faceoff.opensAt, endsAt: st.faceoff.endsAt,
      sent: { ...st.faceoff.sent }, lines: st.faceoff.phase === 'vote' ? { challenger: lineOut(st.faceoff.lines.challenger), defender: lineOut(st.faceoff.lines.defender) } : { challenger: null, defender: null },
      voted: !!st.faceoff.votes[me], count: Object.keys(st.faceoff.votes).length } : null,
    lastFaceoff: st.lastFaceoff && (st.lastFaceoff.challenger === me || st.lastFaceoff.defender === me) ? { result: st.lastFaceoff.result } : null,
    /* Catch Flick: the flaw stays secret until it closes */
    catch: c ? { id: c.id, textKey: c.textKey, open: c.open, endsAt: c.endsAt, triesLeft: c.maxTries - (c.tries[me] || 0), winner: c.winner, flaw: c.open ? null : c.flaw, options: c.options || null } : null,
    /* Spot the fake: the answer, and whether this child was right, stay secret until it closes */
    fake: k ? { id: k.id, kind: k.kind, textKey: k.textKey, image: k.image, open: k.open, endsAt: k.endsAt, answered: !!k.answers[me], answer: k.answers[me]?.answer || null,
      real: k.open ? null : k.real, tellKey: k.open ? null : k.tellKey, correct: k.open || !k.answers[me] ? null : k.answers[me].correct } : null,
    steel: s ? { id: s.id, open: s.open, endsAt: s.endsAt, sent: !!s.done[me], forSide: otherSide(mine0.side) } : null,
    debate: isDebate(st) ? { turn: tn ? { id: tn.id, side: tn.side, endsAt: tn.endsAt, spoke: !!tn.spoke[me] } : null, scores: debateScores(st).scores } : null,
    teams: st.teams ? st.teams.map(tm => ({ id: tm.id, name: tm.name, colour: tm.colour, score: teamScore(st, tm) })) : null,
    result: st.result, watching: watching(st),
    disputes: st.disputes.filter(d => d.childId === me).map(d => ({ id: d.id, feedId: d.feedId, status: d.status, pointsAdded: d.pointsAdded || 0 })),
    disputesLeft: Math.max(0, st.maxDisputes - mine0.disputes),
    /* raise hand (rooms Flick runs): who was called, and only this child's own place in the queue */
    hands: handQueue(st) ? handView(st, me) : null,
  };
  return out;
}
function handView(st, me) {
  const h = st.hands || { queue: [], called: null }, pos = handOrder(st).indexOf(me);
  return { up: pos >= 0, pos: pos >= 0 ? pos + 1 : null, called: h.called ? { childId: h.called.childId, endsAt: h.called.endsAt } : null };
}
/* What one person may hear about an event. Children never get flags, other children's verdicts, hidden lines, or who is
   paused, muted or late. */
/* What a watching parent sees: the question, round, status, the facilitator's first name, children by first name and side,
   with more (Sparks earned) only for their own family's children, and the public reasons. Never hidden lines, Flick's private calls
   on other children, flags, votes, faceoffs' lines, pause/mute/late, or anything about other watchers. */
function observerView(st, actor) {
  const own = new Set(actor.childIds || []);
  const players = {};
  for (const p of Object.values(st.players)) {
    players[p.id] = { id: p.id, firstName: pub(p.firstName), colour: p.colour, icon: p.icon || null, side: p.side, step: p.step, online: p.online && (!p.bot || present(st, p)), team: p.team,
      ...(own.has(p.id) ? { firstName: p.firstName, mine: true, earned: p.earned } : {}) };
  }
  const feed = [], flagged = new Set(st.flags.map(f => f.feedId).filter(Boolean));
  for (const f of st.feed) {
    if (f.kind === 'reason') {
      if (f.hidden || f.redacted || f.safety || flagged.has(f.id)) continue; /* a trimmed or flagged line isn't shown to other families */
      const mine = own.has(f.childId);
      feed.push({ id: f.id, at: f.at, round: f.round, kind: 'reason', childId: f.childId, text: f.text, side: f.side, moment: f.moment, turn: f.turn, for: f.for, spotlit: !!f.spotlit,
        ...(mine ? { points: f.points, rubric: f.rubric } : {}) });
    } else if (['round', 'move', 'turn', 'teamResult', 'debateResult'].includes(f.kind)) feed.push({ ...f });
  }
  return {
    v: st.v, id: st.id, observer: true, squadId: st.squadId, squadName: st.squadName, plan: st.plan, mode: st.mode, status: st.status, kind: st.kind, format: st.format,
    valuesPack: st.valuesPack, startsAt: st.startsAt, minutes: st.minutes, startedAt: st.startedAt, endedAt: st.endedAt,
    question: st.question, round: st.round, roundName: roundNames(st)[st.round] || null, roundEndsAt: st.roundEndsAt, seq: st.seq,
    steps: st.steps, rounds: st.rounds || ROUNDS, me: null, players, feed,
    facilitator: st.facilitator ? { firstName: st.facilitator.firstName, online: st.facilitator.online } : null,
    teams: st.teams ? st.teams.map(tm => ({ id: tm.id, name: tm.name, colour: tm.colour, score: teamScore(st, tm) })) : null,
    result: st.result, watching: watching(st),
  };
}
const OBSERVER_EVENTS = ['round', 'started', 'ended', 'moved', 'watching', 'turn', 'spotlight'];
const OWN_EVENTS = ['catchTry', 'dispute', 'ruled', 'character', 'mute', 'pause', 'remove', 'faceoffCancelled', 'card', 'fakeTry'];
function eventFor(e, actor) {
  if (actor.role === 'observer') {
    if (e.type === 'said') return e.hidden ? null : { type: 'said', childId: e.childId, feedId: e.feedId };
    if (e.type === 'presence' && e.childId) return { type: 'presence', childId: e.childId, online: e.online };
    return OBSERVER_EVENTS.includes(e.type) ? e : null;
  }
  if (isStaff(actor)) return actor.role === 'admin' && e.type === 'flag' && !['owner', 'safeguarding', 'supervisor'].includes(actor.staffRole) ? null : e;
  const me = actor.childId;
  if (e.type === 'flag' || e.type === 'flagSeen') return null;
  if (e.type === 'said' && e.childId !== me) return e.hidden ? null : { type: 'said', childId: e.childId, feedId: e.feedId, points: e.points, sparks: e.sparks, changed: e.changed, moment: e.moment, turn: e.turn };
  if (OWN_EVENTS.includes(e.type) && e.childId !== me) return null;
  if (e.type === 'presence' && e.childId && e.childId !== me) return { type: 'presence', childId: e.childId, online: e.online };
  return e;
}

/* What the session leaves behind, for reports, attendance and the child's recap.
   logic: the Sparks the child earned for their thinking this session; character: their Character points this session
   (characterPoints: { honesty, fairness, humility, kindness }). Both feed the Saturday parent report. */
function results(st) {
  return Object.values(st.players).map(p => ({
    childId: p.id, attended: !!p.attended, minutes: p.msIn != null ? Math.round(p.msIn / 6e4) : p.minutesIn, late: p.late, team: p.team || null,
    stepFrom: p.startStep, stepTo: p.step, earned: p.earned, charge: p.charge, moves: p.moves,
    logic: p.earned, character: Object.values(p.character).reduce((a, n) => a + n, 0), characterPoints: { ...p.character },
    changedMind: p.changedMind, reasons: st.feed.filter(f => f.childId === p.id && f.kind === 'reason').length,
    caught: p.caught || 0, disputesWon: p.disputesWon || 0, faceoffs: p.faceoffs || 0,
    cards: p.cards || [], fakeRight: p.fakeRight || 0, steelmen: p.steelmen || 0, speeches: p.speeches || 0,
  }));
}
/* Replays (Phase 6): the session's best reasons, by first name only. Lines Flick hid or trimmed, or that raised any safety
   flag, are never included. Spotlit lines come first, then by points. */
function highlights(st, { max = 5, minPoints = 1 } = {}) {
  const flagged = new Set(st.flags.map(f => f.feedId).filter(Boolean));
  return st.feed.filter(f => f.kind === 'reason' && !f.hidden && !f.redacted && !f.safety && !flagged.has(f.id) && f.text && ((f.points || 0) >= minPoints || f.spotlit))
    .sort((a, b) => (!!b.spotlit - !!a.spotlit) || ((b.points || 0) - (a.points || 0)) || (a.at - b.at))
    .slice(0, max)
    .map(f => ({ feedId: f.id, firstName: st.players[f.childId] ? pub(st.players[f.childId].firstName) : null, team: st.players[f.childId]?.team || null, text: f.text, rubric: f.rubric, points: f.points || 0, spotlit: !!f.spotlit, moment: f.moment || null, turn: f.turn || null }));
}

const api = { ROUNDS, DEBATE_ROUNDS, SIDES, KINDS, BONUS, DEFAULTS, VERSION, create, apply, tick, staffMay, view, eventFor, results, highlights, handOrder, flick: FLICK, hooks: HOOKS, reviewInput, mergeSafety };
if (typeof module === 'object' && module.exports) module.exports = api;
root.FlickyLive = api;
})(typeof window !== 'undefined' ? window : globalThis);
