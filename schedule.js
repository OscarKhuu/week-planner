/* The scheduler. Pure functions, no page access.
   Time is counted in 15-minute units: 96 a day, 672 a week, unit 0 = Monday 00:00.
   Availability is seven strings of 48 letters (one per half hour): w work, f free, s sleep. */
(function (root) {
  'use strict';
  const DAY = 96, WEEK = 672;
  const letter = (avail, u) => avail[Math.floor(u / DAY)][Math.floor((u % DAY) / 2)];
  const usable = (where, l) => where === 'any' ? l !== 's' : where === 'free' ? l === 'f' : l === 'w';

  /* Minutes of usable time between two units. Work time is limited by the daily maximum. */
  function capacity(avail, from, to, cap, where) {
    let total = 0;
    for (let d = 0; d < 7; d++) {
      let m = 0;
      for (let u = Math.max(from, d * DAY); u < Math.min(to, (d + 1) * DAY); u++) if (usable(where, letter(avail, u))) m += 15;
      total += where === 'work' && cap ? Math.min(m, cap) : m;
    }
    return total;
  }

  /* How much of a long job belongs in this week, in proportion to the usable time left before it is due. */
  function share(remaining, thisWeek, untilDue, step) {
    if (remaining <= step || untilDue <= thisWeek || !untilDue) return remaining;
    const part = Math.max(step, Math.ceil(remaining * thisWeek / untilDue / step - 1e-9) * step);
    return step <= 30 && remaining - part <= 30 ? remaining : Math.min(part, remaining);
  }

  /* Cut a job into near-equal sessions, none longer than the session length. */
  function chunks(job) {
    const total = Math.ceil(job.need / 15), s = Math.max(1, Math.round(job.sess / 15));
    if (total <= 0) return [];
    if (job.fixed) return Array(Math.ceil(total / s)).fill(s);
    if (!job.split) return [total];
    const n = Math.ceil(total / s), base = Math.floor(total / n), extra = total % n;
    return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
  }

  const inPref = (pref, u) => {
    const h = (u % DAY) / 4;
    return pref === 'am' ? h < 12 : pref === 'pm' ? h >= 12 && h < 17 : pref === 'eve' ? h >= 17 : true;
  };

  function attempt(input, chunkList, placement) {
    const { avail, busy, blocks, now, brk, cap } = input;
    const occ = new Uint8Array(WEEK), pad = new Uint8Array(WEEK), load = Array(7).fill(0), count = {};
    const gap = Math.ceil((brk || 0) / 15);
    const put = (s, n, id) => {
      const d = Math.floor(s / DAY);
      for (let u = s; u < s + n; u++) { occ[u] = 1; if (letter(avail, u) === 'w') load[d] += 15; }
      for (let u = Math.max(d * DAY, s - gap); u < Math.min((d + 1) * DAY, s + n + gap); u++) pad[u] = 1;
      (count[id] = count[id] || Array(7).fill(0))[d]++;
    };
    busy.forEach(e => { for (let u = Math.max(0, e.s); u < Math.min(WEEK, e.s + e.n); u++) occ[u] = 1; });
    blocks.forEach(b => put(b.s, b.n, b.ref));
    const room = Array.from({ length: 7 }, (_, d) => capacity(avail, Math.max(now, d * DAY), (d + 1) * DAY, cap, 'work') || 60);

    const fits = (job, s, n, noCap, end) => {
      const d = Math.floor(s / DAY);
      if (s < now || s < job.start || s + n > end || s + n > (d + 1) * DAY) return false;
      let work = 0;
      for (let u = s; u < s + n; u++) {
        const l = letter(avail, u);
        if (occ[u] || pad[u] || !usable(job.where, l)) return false;
        if (l === 'w') work += 15;
      }
      return noCap || !cap || !work || load[d] + work <= cap;
    };

    const cost = (job, c, s, n) => {
      const d = Math.floor(s / DAY), first = Math.floor(now / DAY), same = (count[job.id] || [])[d] || 0;
      let v = (job.where === 'free' ? 1 : 10) * load[d] / room[d] + 0.03 * (s % DAY);
      if (job.goal) {
        const ideal = c.of > 1 ? job.firstDay + (job.lastDay - job.firstDay) * c.i / (c.of - 1) : job.firstDay + 1;
        const near = d => (count[job.id] || [])[d] ? 3 : 0;
        v += 16 * same + near(d - 1) + near(d + 1) + 2 * Math.abs(d - ideal);
      } else {
        v += 4 * same + (job.asap ? 8 : job.dated ? 2 : job.pri === 3 ? 1.6 : 0.8) * (d - first);
        if (job.dated && job.end < WEEK && d === Math.floor((job.end - 1) / DAY)) v += 4;
      }
      if (job.pref && job.pref !== 'any' && !(inPref(job.pref, s) && inPref(job.pref, s + n - 1))) v += 9;
      const day = d * DAY, open = u => u >= day && u < day + DAY && !occ[u] && !pad[u] && usable(job.where, letter(avail, u));
      if (open(s - 1) && !open(s - 3)) v += 2;           // would leave an unusable sliver before it
      if (open(s + n) && !open(s + n + 2)) v += 1.5;      // or after it
      return v;
    };

    const out = [], miss = {};
    let quality = 0, lost = 0;
    const place = (c, n) => {
      const job = c.job;
      let best = -1, bestV = Infinity;
      for (let s = now; s + n <= job.end; s++) {
        if (!fits(job, s, n, false, job.end)) continue;
        if (placement === 'early') { best = s; bestV = cost(job, c, s, n); break; }
        const v = cost(job, c, s, n);
        if (v < bestV - 1e-9) { bestV = v; best = s; }
      }
      if (best >= 0) { quality += bestV; put(best, n, job.id); out.push({ ref: job.id, s: best, n }); return; }
      if (job.split && !job.fixed && n >= 4) { place(c, Math.ceil(n / 2)); place(c, Math.floor(n / 2)); return; }
      const some = (noCap, end, len) => { for (let s = now; s + len <= end; s++) if (fits(job, s, len, noCap, end)) return true; return false; };
      const why = some(true, job.end, n) ? 'cap' : job.end < WEEK && some(true, WEEK, n) ? 'due'
        : (job.fixed || !job.split) && n > 2 && some(true, job.end, 2) ? 'long' : job.end < WEEK ? 'due' : 'full';
      const m = miss[job.id] = miss[job.id] || { id: job.id, min: 0, why };
      m.min += n * 15;
      lost += n * 15 * [0, 1, 2.5, 6][job.pri] * (job.dated ? 3 : 1);
    };
    chunkList.forEach(c => place(c, c.n));
    // each unfinished job costs extra, so one huge job does not push out several small ones
    new Set(chunkList.map(c => c.job)).forEach(j => { if (miss[j.id]) lost += 90 * [0, 1, 2.5, 6][j.pri] * (j.dated ? 3 : 1); });
    return { blocks: out, miss: Object.values(miss), score: lost * 1000 + quality };
  }

  /* input: {avail, busy:[{s,n}], blocks:[{ref,s,n}] kept in place, jobs, now, brk, cap}
     job:   {id, need, sess, split, fixed, goal, dated, end, pri 1-3, where, pref}, plus start for a job that cannot begin before some unit, and asap for an overdue one */
  function plan(input) {
    const list = [];
    input.jobs.forEach(j => {
      const job = Object.assign({ pri: 2, where: 'work', pref: 'any', start: 0, end: WEEK }, j);
      if (job.goal) {
        const days = [];
        for (let d = 0; d < 7; d++) if (capacity(input.avail, Math.max(input.now, job.start, d * DAY), Math.min(job.end, (d + 1) * DAY), 0, job.where) >= Math.min(job.sess, 60)) days.push(d);
        job.firstDay = days.length ? days[0] : 0; job.lastDay = days.length ? days[days.length - 1] : 6;
      }
      const cs = chunks(job), rank = job.dated ? 0 : job.goal || job.pri === 3 || job.later ? 1 : job.pri === 2 ? 2 : 3;
      cs.forEach((n, i) => list.push({ job, n, i, of: cs.length, rank }));
    });
    const due = c => c.job.asap ? 0 : c.job.end;
    const byDue = (a, b) => a.rank - b.rank || (a.rank ? b.job.pri - a.job.pri || a.i - b.i || a.job.end - b.job.end : due(a) - due(b) || b.job.pri - a.job.pri) || b.n - a.n;
    const dueSmall = (a, b) => a.rank - b.rank || (a.rank ? byDue(a, b) : due(a) - due(b) || b.job.pri - a.job.pri || a.job.need - b.job.need);
    const byPri = (a, b) => b.job.pri - a.job.pri || byDue(a, b);
    let best = null;
    const bySize = (a, b) => a.rank - b.rank || b.job.pri - a.job.pri || a.job.need - b.job.need || byDue(a, b);
    for (const order of [byDue, dueSmall, byPri, bySize]) for (const placement of ['balanced', 'early']) {
      const r = attempt(input, [...list].sort(order), placement);
      if (!best || r.score < best.score - 1e-9) best = r;
    }
    best.blocks.sort((a, b) => a.s - b.s);
    return best;
  }

  const api = { DAY, WEEK, letter, usable, capacity, share, chunks, plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Scheduler = api;
})(typeof self !== 'undefined' ? self : this);
