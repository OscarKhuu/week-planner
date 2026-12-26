/* Turns one typed line into a task, a goal or an event. Pure functions, no page access.
   "Essay 3h by Friday"  "Gym 3x a week 45m"  "Dentist Wed 2pm"  "Team call every Monday 10-11am" */
(function (root) {
  'use strict';
  const DAY = '(mon|tue|wed|thu|fri|sat|sun)', LONG = '(?:mon|tues|wednes|thurs|fri|satur|sun)days?';
  const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, 0) + '-' + String(d.getDate()).padStart(2, 0);
  const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const add = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
  const dow = s => (date(s).getDay() + 6) % 7;
  /* quarter hours since midnight */
  const units = (h, m, ap) => { h = +h; if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return h > 23 || m > 59 ? null : h * 4 + Math.round((m || 0) / 15); };

  /* ctx: {today: '2026-12-28', now: quarter hours since midnight}; force: 'task' | 'goal' | 'event' */
  function parse(text, ctx, force) {
    let s = ' ' + text.trim() + ' ', m;
    const take = re => { const r = s.match(re); if (r) s = s.replace(re, ' ').replace(/\s+/g, ' '); return r; };
    const { today, now } = ctx;
    let pri = 2, tag = null, len = null, times = null, weekly = false, every = null, at = null, end = null, by = false, day = null;

    if (take(/\s(?:!+|urgent|high priority)(?=\s)/i)) pri = 3; else if (take(/\slow priority(?=\s)/i)) pri = 1;
    if ((m = take(/\s#(\w+)/))) tag = m[1].toLowerCase();

    if ((m = take(/\s(\d+)\s*(?:x|times|sessions?)(?=[\s\d])(?:\s*of(?=\s))?/i))) times = +m[1];
    else if (take(/\stwice(?=\s)/i)) times = 2; else if (/\sonce\s+(?:a|per)\s+week/i.test(s) && take(/\sonce(?=\s)/i)) times = 1;

    if (take(/\s(?:an?\s+)?hour and a half(?=\s)/i)) len = 90; else if (take(/\shalf an hour(?=\s)/i)) len = 30; else if (take(/\san hour(?=\s)/i)) len = 60;
    else if ((m = take(/\s(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)(?:\s*(\d{1,2})\s*(?:minutes?|mins?|m)|(\d{2}))?(?=[\s/])/i))) len = m[1] * 60 + +(m[2] || m[3] || 0);
    else if ((m = take(/\s(\d+)\s*(?:minutes?|mins?|m)(?=[\s/])/i))) len = +m[1];

    if (take(/\s(?:every\s?day|daily|each day)(?=\s)/i)) { times = times || 7; weekly = true; }
    if (take(/\s?(?:\/|\s(?:a|per|each|every)\s)\s*(?:week|wk)(?=\s)|\sweekly(?=\s)/i)) weekly = true;
    if ((m = take(new RegExp('\\s(?:every|each)\\s+' + DAY + '[a-z]*(?=\\s)', 'i')))) every = DAYS.indexOf(m[1].toLowerCase());

    const T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?';
    m = s.match(new RegExp('\\s(from\\s+|at\\s+)?' + T + '\\s*(?:-|–|to|until|till)\\s*' + T + '(?=\\s)', 'i'));
    if (m && (m[1] || m[3] || m[4] || m[6] || m[7])) {
      const ap2 = (m[7] || '').toLowerCase(), ap1 = (m[4] || '').toLowerCase();
      const b = units(m[5], m[6], ap2); let a = units(m[2], m[3], ap1 || ap2);
      if (!ap1 && a >= b) a = units(m[2], m[3], '');
      if (a !== null && b !== null && b > a) { at = a; end = b; s = s.replace(m[0], ' '); }
    }
    if (at === null && (m = take(/\s(?:(by|before|due|at|@)\s*)?(?:(\d{1,2})[:.](\d{2})\s*(am|pm)?|(\d{1,2})\s*(am|pm)|(noon|midday))(?=\s)/i))) {
      at = m[7] ? 48 : units(m[2] || m[5], m[3], (m[4] || m[6] || '').toLowerCase()); if (/by|before|due/i.test(m[1] || '')) by = true;
    }
    if (at === null && (m = take(/\s(?:at|@)\s*(\d{1,2})(?=\s)/i))) at = units(+m[1] < 8 ? +m[1] + 12 : m[1]);

    const P = '(?:(by|due|before|until|on|for|this)\\s+)?', due = r => { if (/by|due|before|until/i.test(r || '')) by = true; };
    if ((m = take(new RegExp('\\s' + P + '(today|tonight|tomorrow|tmrw|tmr)(?=\\s)', 'i')))) { due(m[1]); day = /^to(day|night)/i.test(m[2]) ? today : add(today, 1); }
    else if ((m = take(new RegExp('\\s' + P + '(?:the\\s+)?(?:end of\\s+)?(?:the\\s+)?(this|next)?\\s*week(?=\\s)', 'i'))) && (m[1] || m[2])) { by = true; day = add(today, 6 - dow(today) + (/next/i.test(m[2]) ? 7 : 0)); }
    else if ((m = take(/\s(?:(by|due|before)\s+)?(?:the\s+)?end of (?:the\s+)?month(?=\s)/i))) { by = true; const d = date(today); day = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); }
    else if ((m = take(/\s(?:(by|due|with)\s*)?in\s+(\d+|a)\s+(day|week)s?(?=\s)/i))) { due(m[1]); day = add(today, (m[2] === 'a' ? 1 : +m[2]) * (/week/i.test(m[3]) ? 7 : 1)); }
    else if ((m = take(new RegExp('\\s' + P + '(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH + '(?=\\s)', 'i')))) { due(m[1]); day = near(+m[2], MONTHS.indexOf(m[3].toLowerCase()), today); }
    else if ((m = take(new RegExp('\\s' + P + MONTH + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s)', 'i')))) { due(m[1]); day = near(+m[3], MONTHS.indexOf(m[2].toLowerCase()), today); }
    else if ((m = s.match(new RegExp('\\s' + P + '(\\d{1,2})/(\\d{1,2})(?:/\\d{2,4})?(?=\\s)', 'i'))) && (m[1] || s.endsWith(m[0] + ' ')) && +m[3] <= 12) { s = s.replace(m[0], ' '); due(m[1]); day = near(+m[2], m[3] - 1, today); }
    else if ((m = s.match(new RegExp('\\s' + P + '(next\\s+)?(?:' + LONG + '|' + DAY + '[a-z]{0,2})(?=\\s)', 'i')))) {
      const w = m[0].trim().split(/\s+/).pop().toLowerCase(), i = DAYS.indexOf(w.slice(0, 3)), full = new RegExp('^' + LONG + '$').test(w);
      if (full || ((/^(mon|tues?|wed|weds|thur?s?|fri|sat|sun)$/.test(w)) && (m[1] || m[2] || at !== null || s.endsWith(m[0] + ' ')))) {
        s = s.replace(m[0], ' '); due(m[1]); day = m[2] ? add(today, 7 - dow(today) + i) : add(today, (i - dow(today) + 7) % 7);
      }
    }

    let title = s.replace(/\s+/g, ' ').trim(), t0;
    do { t0 = title; title = title.replace(/(?:^|\s)(?:by|due|for|on|at|in|from|before|every|and|a|the|of|-|–|,|:)$/i, '').replace(/^[-–,:\s]+|[-–,:\s]+$/g, ''); } while (title !== t0);
    title = title.charAt(0).toUpperCase() + title.slice(1);

    const kind = force || (every !== null && at !== null ? 'event' : times || weekly || every !== null ? 'goal' : at !== null && !by ? 'event' : 'task');
    const out = { kind, title, tag, pri }, q = m => Math.max(15, Math.ceil(m / 15) * 15);
    if (kind === 'event') {
      out.s = at ?? 36; out.n = end ? end - at : q(len || 60) / 15; out.n = Math.min(out.n, 96 - out.s); out.repeat = every !== null || weekly;
      out.date = every !== null ? add(today, (every - dow(today) + 7) % 7) : day || (out.s > now ? today : add(today, 1));
    } else if (kind === 'goal') {
      const byHours = !times && every === null && len;
      Object.assign(out, byHours ? { unit: 'h', amount: Math.max(.5, Math.round(len / 30) / 2), sess: Math.min(60, q(len)) } : { unit: 's', amount: times || 1, sess: q(len || 60) });
      Object.assign(out, day && !weekly ? { period: 'range', from: today, to: day } : { period: 'week', from: '', to: '' });
    } else {
      Object.assign(out, { est: q(len || (end ? (end - at) * 15 : 60)), guess: !len && !end, due: day || (at !== null ? today : ''), dueT: at !== null ? String(Math.floor((end ?? at) / 4)).padStart(2, 0) + ':' + String((end ?? at) % 4 * 15).padStart(2, 0) : '' });
    }
    return out;
  }
  /* the next time this day and month comes round */
  function near(d, mo, today) { const t = date(today); let r = iso(new Date(t.getFullYear(), mo, d, 12)); if (r < today) r = iso(new Date(t.getFullYear() + 1, mo, d, 12)); return r; }

  if (typeof module !== 'undefined' && module.exports) module.exports = { parse }; else root.QuickAdd = { parse };
})(typeof self !== 'undefined' ? self : this);
