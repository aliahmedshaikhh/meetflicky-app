/* Flicky parent app: small pure helpers the screens share (and the unit tests load). No data, no API calls.
   Flicky.parentLogic.clock(tz)            one formatter for every date and time, in the family's saved time zone
   Flicky.parentLogic.window(s, cfg)       when a session's room is open: from live.opensMinutesBefore to live.closesMinutesAfter
   Flicky.parentLogic.reportDayAfter(t, …) the first weekly-report day (season.reportDay) after a time, in that time zone
   Flicky.parentLogic.weekdayName(d)       the name of a weekday (0 = Sunday) in the page's language
   Flicky.parentLogic.tally(turns)         family mode: points per player
   Flicky.parentLogic.wrap(text, n)        breaks a card's text into lines of at most n characters */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const fmt = () => F.i18n.fmt;
const MIN = 6e4, DAY = 864e5;

/* One time format for the whole app ("4:00 pm" / "16:00", as the language writes it), always in the given zone. */
const clock = tz => {
  const zone = tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const date = (t, o = { day: 'numeric', month: 'short' }) => fmt().date(t, { timeZone: zone, ...o });
  /* The shared helper (Flicky.i18n.fmt.clock), so every app shows a session at the same time in the same words. */
  const time = (t, z = zone) => (fmt().clock ? fmt().clock(t, z) : fmt().time(t, { hour: 'numeric', minute: '2-digit', timeZone: z }));
  const dayKey = t => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(t);
  const hour = t => +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(t) % 24;
  const weekday = t => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: zone }).format(t));
  return { zone, date, time, dayKey, hour, weekday, long: t => date(t, { weekday: 'long', day: 'numeric', month: 'long' }) };
};

/* The room's window for one session: opens before the start, closes after the end (both from config.live). */
const window_ = (s, cfg) => {
  const live = cfg?.live || {}, before = live.opensMinutesBefore ?? 15, after = live.closesMinutesAfter ?? 10;
  return { opens: s.at - before * MIN, closes: s.at + ((s.minutes || 0) + after) * MIN };
};
const inWindow = (s, cfg, now = Date.now()) => { if (!s || s.holiday || s.skipped) return false; const w = window_(s, cfg); return now >= w.opens && now <= w.closes; };

/* The first report day strictly after t (the weekday in the family's zone). Reports come on config.season.reportDay. */
const reportDayAfter = (t, cfg, tz) => {
  const d = cfg?.season?.reportDay ?? 6, wd = clock(tz).weekday(t);
  return t + (((d - wd + 7) % 7) || 7) * DAY;
};
/* 2024-01-07 was a Sunday: day d of that week, named in the page's language. */
const weekdayName = (d, style = 'long') => fmt().date(Date.UTC(2024, 0, 7 + ((+d % 7) + 7) % 7, 12), { weekday: style, timeZone: 'UTC' });

/* Family mode: [{ who, points }] -> { child, parent } */
const tally = turns => (turns || []).reduce((o, x) => { if (x && (x.who === 'child' || x.who === 'parent')) o[x.who] += Math.max(0, +x.points || 0); return o; }, { child: 0, parent: 0 });

/* Breaks text into lines of at most n characters, at spaces (a long word gets its own line). */
const wrap = (text, n = 28) => {
  const out = []; let line = '';
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    if (!line) line = w; else if ((line + ' ' + w).length <= n) line += ' ' + w; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out;
};

F.parentLogic = { clock, window: window_, inWindow, reportDayAfter, weekdayName, tally, wrap };
})();
