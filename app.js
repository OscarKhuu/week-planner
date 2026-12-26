/* Week planner: state, saving and screens. Planning is in schedule.js, typed lines in quickadd.js. */
{
const $ = id => document.getElementById(id), { DAY, WEEK, letter, usable, capacity, share, plan } = Scheduler;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const wide = () => innerWidth > 1000;

/* ---------- dates: ISO strings in local time ---------- */
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, 0) + '-' + String(d.getDate()).padStart(2, 0);
const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const add = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = s => (date(s).getDay() + 6) % 7;
const monday = s => add(s, -dow(s));
const today = () => iso(new Date());
const thisWeek = () => monday(today());
const short = (s, wd) => date(s).toLocaleDateString('en-GB', { weekday: wd ? 'short' : undefined, day: 'numeric', month: 'short' });
/* a due date the way you would say it */
const when = s => { const n = Math.round((date(s) - date(today())) / 864e5); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? DAYS[dow(s)] : short(s, 1); };
const clock = u => String(Math.floor(u / 4)).padStart(2, 0) + ':' + String(u % 4 * 15).padStart(2, 0);
const unit = t => { const [h, m] = t.split(':').map(Number); return h * 4 + Math.round(m / 15); };
const dur = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return (h ? h + 'h' : '') + (h && r ? ' ' : '') + (r || !h ? r + 'm' : ''); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const nowU = () => { const n = new Date(); return (n.getHours() * 60 + n.getMinutes()) / 15; };
/* first unit of week w that is still ahead of us */
const nowIn = w => { const t = thisWeek(); return w > t ? 0 : w < t ? WEEK : dow(today()) * DAY + Math.ceil(nowU()); };

/* ---------- hours ---------- */
/* up, bed, from, to are half hours since midnight; bed can be after midnight */
const hoursFrom = q => DAYS.map((_, d) => { let s = ''; for (let i = 0; i < 48; i++) { const awake = q.up < q.bed ? i >= q.up && i < q.bed : i >= q.up || i < q.bed; s += !awake ? 's' : q.days.includes(d) && i >= q.from && i < q.to && !(q.lunch && i >= 25 && i < 27) ? 'w' : 'f'; } return s; });
const Q = { up: 14, bed: 46, days: [0, 1, 2, 3, 4], from: 18, to: 34, lunch: true };
const DEFAULTS = { k: 'set', avail: hoursFrom(Q), q: Q, brk: 15, cap: 360, carry: false, auto: false, areas: ['Study', 'Work', 'Personal', 'Health', 'Home', 'Other'] };

/* ---------- state and saving: one document per item ---------- */
const S = new Map(), dirty = new Set(), busy = new Set(), past = [];
let ready = false, col = null, local = false, W = thisWeek(), view = wide() ? 'week' : 'today', dayOn = dow(today()), scope = 'all', dlg = null, picked = false;
const LS = 'week-planner-v1', keepLocal = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); return true; } catch { return null; } };
let full = keepLocal('wp-full') === '1';
const all = k => [...S].filter(([, d]) => d.k === k).map(([id, d]) => ({ id, ...d }));
const opts = () => ({ ...DEFAULTS, ...S.get('settings') });
const week = w => S.get('w-' + w) || { k: 'week', wk: w, blocks: [] };
const availOf = w => week(w).avail || opts().avail;
const copy = o => JSON.parse(JSON.stringify(o));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isNew = () => ready && !S.has('settings') && !all('task').length && !all('goal').length && !all('event').length;

function note(t) { $('note').hidden = !t; $('notet').textContent = t || ''; }
function commit(ids) {
  if (local) { if (!keepLocal(LS, JSON.stringify([...S]))) note('This browser is not letting the planner save. Your changes will be lost when you close it.'); return; }
  ids.forEach(id => { dirty.add(id); push(id); });
}
async function push(id, again) {
  if (local || busy.has(id) || !dirty.has(id)) return;
  busy.add(id); dirty.delete(id);
  try { const v = S.get(id); await (v ? col.doc(id).set(copy(v)) : col.doc(id).delete()); if ($('notet').textContent.startsWith('Your last')) note(''); }
  catch (e) {
    if (e?.code === 'unavailable' && !again) { await new Promise(r => setTimeout(r, 800 + Math.random() * 800)); busy.delete(id); dirty.add(id); return push(id, true); }
    if (e?.code === 'invalid_argument') { local = true; keepLocal('wp-guest', '1'); commit([]); note('This plan is saved in this browser only.'); }
    else note('Your last change has not been saved. Check your connection and make it again.');
  }
  busy.delete(id); push(id);
}
/* Every change goes through here, so every change can be undone. */
function change(label, fn, o = {}) {
  if (!ready) { toast('Still loading your plan. Try again in a moment.'); return; }
  const before = new Map(), keep = id => before.has(id) || before.set(id, S.has(id) ? copy(S.get(id)) : null);
  const m = {
    put(id, d) { keep(id); const v = copy(d); delete v.id; S.set(id, v); },
    del(id) { keep(id); S.delete(id); },
    week(w, f) { const d = copy(week(w)); f(d); this.put('w-' + w, d); }
  };
  fn(m);
  if (opts().auto && !o.still && week(W).at) { const h = health(W); if (h && (h.fresh || h.clash)) applyPlan(m, W, compute(W, true)); }
  past.push(before); if (past.length > 60) past.shift();
  commit([...before.keys()]); render(); if (label) toast(label, true);
}
function undo() {
  const b = past.pop(); if (!b) return;
  b.forEach((v, id) => v ? S.set(id, v) : S.delete(id));
  commit([...b.keys()]); render(); toast('Undone');
}
let tid; function toast(t, u) { $('tt').textContent = t; $('tu').hidden = !u; $('toast').hidden = false; clearTimeout(tid); tid = setTimeout(() => $('toast').hidden = true, u ? 8000 : 5000); }

async function connect() {
  const start = () => { ready = true; clearTimeout(slow); note(''); if (!picked) pickWeek(); render(); };
  const slow = setTimeout(() => note('Your saved plan is taking a while to load. Still trying.'), 10000);
  const useLocal = () => {
    local = true;
    try { JSON.parse(keepLocal(LS) || '[]').forEach(([k, v]) => S.set(k, v)); } catch {}
    start(); if (window.claude?.use) note('This plan is saved in this browser only.');
  };
  if (!window.claude?.use || keepLocal('wp-guest')) return useLocal();
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), me = db && user && await user.id();
  if (!me) return useLocal();
  col = db.collection('data/users/' + me);
  col.onSnapshot(q => {
    if (local) return;
    const seen = new Set();
    q.docs.forEach(d => { seen.add(d.id); if (!dirty.has(d.id) && !busy.has(d.id)) S.set(d.id, d.data()); });
    if (!q.metadata.fromCache) { [...S.keys()].forEach(id => { if (!seen.has(id) && !dirty.has(id) && !busy.has(id)) S.delete(id); }); if (!ready) return start(); }
    if (!drag && !sel) render();
  }, () => { clearTimeout(slow); ready = false; note('The connection to your saved plan was lost. Reload the page to keep editing.'); });
}
/* When this week has no work time left and nothing planned, plan next week instead. */
function pickWeek() {
  const n = nowIn(W);
  if (W === thisWeek() && capacity(availOf(W), n, WEEK, opts().cap, 'work') < 60 && !week(W).blocks.some(b => !b.done && b.s + b.n > n)) go(add(W, 7), true);
}

/* ---------- progress sums ---------- */
const weeks = () => all('week');
const logged = (id, w) => weeks().filter(x => !w || x.wk === w).reduce((a, x) => a + x.blocks.reduce((m, b) => m + (b.ref === id && b.done ? b.n * 15 : 0), 0), 0)
  + Object.entries(S.get(id)?.log || {}).reduce((a, [k, m]) => a + (!w || k === w ? m : 0), 0);
const ahead = (id, w) => { const n = nowIn(w); return week(w).blocks.filter(b => b.ref === id && !b.done && b.s + b.n > n); };
const mins = bs => bs.reduce((m, b) => m + b.n * 15, 0);
const elsewhere = (id, w) => weeks().filter(x => x.wk !== w && x.wk >= thisWeek()).reduce((a, x) => a + mins(ahead(id, x.wk)), 0);
function until(w, endWeek, endUnit, where) {
  let t = 0; const { cap } = opts();
  for (let x = w, i = 0; x <= endWeek && i < 80; x = add(x, 7), i++) t += capacity(availOf(x), nowIn(x), x === endWeek ? endUnit : WEEK, cap, where || 'work');
  return t;
}
const dueUnit = t => dow(t.due) * DAY + (t.dueT ? unit(t.dueT) : DAY);
const isLate = t => !t.done && t.due && (t.due < today() || (t.due === today() && t.dueT && dueUnit(t) <= nowIn(thisWeek())));
/* What an item still needs in week w, and the job the scheduler should place. */
function status(it, w) {
  const n = nowIn(w), planned = mins(ahead(it.id, w)), other = elsewhere(it.id, w), j = { id: it.id, sess: it.sess || 60, split: !!it.sess, where: it.where || 'work', pref: it.pref || 'any', pri: it.pri || 2 };
  let total, got, need;
  if (it.k === 'task') {
    total = it.est; got = logged(it.id); need = it.done ? 0 : Math.max(0, total - got - other);
    if (!it.sess) j.sess = need;
    if (it.due) {
      const dw = monday(it.due);
      if (isLate(it) || dw < w) j.dated = j.asap = true;
      else if (dw === w) { j.dated = true; j.end = dueUnit(it); }
      else { j.later = true; if (it.sess && need > it.sess) need = share(need, until(w, w, WEEK, j.where), until(w, dw, dueUnit(it), j.where), 15); }
    }
  } else {
    const ranged = it.period === 'range';
    total = it.unit === 's' ? it.amount * it.sess : it.amount * 60; got = logged(it.id, ranged ? null : w); need = Math.max(0, total - got - (ranged ? other : 0));
    j.goal = true; j.split = true; j.fixed = it.unit === 's';
    if (ranged) {
      const ew = monday(it.to), eu = (dow(it.to) + 1) * DAY;
      if (monday(it.from) === w) j.start = dow(it.from) * DAY;
      if (ew === w) { j.end = eu; j.dated = true; } else need = share(need, until(w, w, WEEK, j.where), until(w, ew, eu, j.where), j.fixed ? it.sess : 15);
    }
  }
  if (n >= WEEK) need = 0;
  const gap = Math.max(0, need - planned), drift = need < total - got - other && gap < 45 && planned > 0;
  // a weekly share drifts by a few minutes as the week goes on; that is not worth flagging
  return { total, got, need, planned, drift, toPlace: drift ? 0 : gap, job: j };
}
const carried = w => opts().carry && w >= thisWeek();
const tasksIn = w => all('task').filter(t => t.wk === w || (!t.done && t.wk < w && carried(w)) || (w < thisWeek() && week(w).blocks.some(b => b.ref === t.id)));
const still = t => Math.max(0, t.est - logged(t.id) - elsewhere(t.id, W));
/* tasks from earlier weeks; one that is fully planned in a week not yet over is left alone */
const leftOver = w => w < thisWeek() || carried(w) ? [] : all('task').filter(t => !t.done && t.wk < w && (t.wk < thisWeek() || still(t) > 0));
const goalsIn = w => all('goal').filter(g => g.period === 'range' ? g.from <= add(w, 6) && g.to >= w : g.wk <= w);
const eventsIn = w => all('event').filter(e => e.repeat ? monday(e.date) <= w : monday(e.date) === w).map(e => ({ ...e, u: dow(e.date) * DAY + e.s }));
const itemsIn = w => [...tasksIn(w), ...goalsIn(w)];

/* ---------- planning ---------- */
/* is a planned session still allowed where it is? */
function fitsStill(b, w) {
  const it = S.get(b.ref); if (!it || it.done) return false;
  const av = availOf(w), j = status({ id: b.ref, ...it }, w).job;
  for (let u = b.s; u < b.s + b.n; u++) if (!usable(j.where, letter(av, u))) return false;
  return !(j.end && !j.asap && b.s + b.n > j.end) && !eventsIn(w).some(e => b.s < e.u + e.n && e.u < b.s + b.n);
}
/* gentle: leave good sessions where they are and only place what is missing */
function compute(w, gentle, base = week(w).blocks, later) {
  const n = nowIn(w), { cap, brk } = opts(), items = itemsIn(w).filter(i => !i.done), info = new Map(items.map(it => [it.id, status(it, w)]));
  const fixed = base.filter(b => b.done || (S.has(b.ref) && b.s + b.n > n && (b.pin || b.s < n)));
  const good = gentle ? base.filter(b => !fixed.includes(b) && b.s >= n && fitsStill(b, w)).sort((a, b) => a.s - b.s) : [];
  const run = tryKeep => {
    const left = new Map([...info].map(([id, s]) => [id, s.need])), keep = [...fixed];
    fixed.forEach(b => { if (!b.done) left.set(b.ref, (left.get(b.ref) || 0) - b.n * 15); });
    tryKeep.forEach(b => { const l = left.get(b.ref) || 0; if (l > 0 && b.n * 15 <= l + 30) { keep.push(b); left.set(b.ref, l - b.n * 15); } });
    const jobs = [...info].map(([id, s]) => ({ ...s.job, need: gentle && s.drift && left.get(id) < 45 ? 0 : left.get(id), ...(later?.ref === id ? { start: Math.max(later.start, s.job.start || 0) } : {}) })).filter(j => j.need > 0);
    const r = plan({ avail: availOf(w), busy: eventsIn(w).map(e => ({ s: e.u, n: e.n })), blocks: keep, jobs, now: n, brk, cap });
    const sum = f => r.miss.reduce((a, m) => a + m.min * f(info.get(m.id).job), 0);
    return { keep, jobs, made: r.blocks, miss: r.miss, short: sum(() => 1), loss: sum(j => j.dated ? 3 : 1) };
  };
  let r = run(good);
  if (gentle && r.short) { const f = run([]); if (f.loss < r.loss) r = { ...f, moved: true }; }
  r.blocks = [...r.keep, ...r.made.map(b => ({ i: uid('b'), ...b, t: S.get(b.ref).title, c: S.get(b.ref).c }))];
  return r;
}
function applyPlan(m, w, r) {
  m.week(w, x => { x.blocks = r.blocks; x.miss = r.miss; x.at = Date.now(); });
  tasksIn(w).forEach(t => { if (!t.done && t.wk < w) m.put(t.id, { ...t, wk: w }); });
}
function autoschedule(gentle) {
  if (nowIn(W) >= WEEK) return toast('This week is over. Go to the current week to plan.');
  if (!itemsIn(W).some(i => !i.done)) { if (wide()) view = 'week'; else view = 'todo'; render(); $('q').focus(); return toast(leftOver(W).length ? 'Carry over your unfinished tasks, or add something new.' : 'Add a task or goal first. Type it in the box at the top.'); }
  const r = compute(W, gentle), placed = mins(r.made);
  if (view !== 'week' && !(gentle && view === 'today')) view = 'week';
  change(!r.jobs.length ? 'Nothing left to place.' : r.short ? `Planned ${dur(placed)}. ${dur(r.short)} did not fit.` : `Planned ${dur(placed)} in ${plural(r.made.length, 'session')}. Everything fits.${r.moved ? ' Some sessions moved to make room.' : ''}`, m => applyPlan(m, W, r), { still: true });
}
/* What has changed since the plan was made? */
function health(w) {
  const n = nowIn(w); if (n >= WEEK) return null;
  const x = week(w), miss = new Map((x.miss || []).map(m => [m.id, m.min])); let fresh = 0, clash = 0, missed = 0;
  itemsIn(w).forEach(it => { fresh += Math.max(0, status(it, w).toPlace - (miss.get(it.id) || 0)); });
  x.blocks.forEach(b => { if (b.done || !S.has(b.ref)) return; if (b.s + b.n <= n) missed++; else if (!b.pin && b.s >= n && !fitsStill(b, w)) clash++; });
  return { fresh, clash, missed, planned: x.blocks.some(b => !b.done && b.s + b.n > n) };
}

/* ---------- actions ---------- */
const findB = i => { for (const x of weeks()) { const b = x.blocks.find(b => b.i === i); if (b) return [x.wk, b]; } return []; };
const freeUp = (m, id) => weeks().forEach(x => { const n = nowIn(x.wk); if (x.blocks.some(b => b.ref === id && !b.done && b.s + b.n > n)) m.week(x.wk, w => { w.blocks = w.blocks.filter(b => b.ref !== id || b.done || b.s + b.n <= n); }); });
function finish(id) {
  const t = S.get(id);
  change(t.done ? `${t.title} is back on the list` : `${t.title} finished`, m => { m.put(id, { ...t, done: !t.done }); if (!t.done) freeUp(m, id); });
}
function logSession(id) {
  const t = S.get(id), n = t.sess || 60, w = thisWeek();
  change(`Logged ${dur(n)} on ${t.title}`, m => { const log = { ...t.log }; log[w] = (log[w] || 0) + n; m.put(id, { ...t, log }); });
}
function remove(id) {
  change(`${S.get(id).title} deleted`, m => { m.del(id); weeks().forEach(x => { if (x.blocks.some(b => b.ref === id && !b.done)) m.week(x.wk, w => { w.blocks = w.blocks.filter(b => b.ref !== id || b.done); }); }); });
}
const carry = ids => change(ids.length === 1 ? `${S.get(ids[0]).title} carried over` : `${ids.length} tasks carried over`, m => ids.forEach(id => m.put(id, { ...S.get(id), wk: W })));
function tickBlock(i) {
  const [w, b] = findB(i), val = !b.done; if (T?.i === i) T = null;
  change(val ? `Done: ${b.t}` : `Not done: ${b.t}`, m => {
    m.week(w, x => { x.blocks.find(x => x.i === i).done = val; });
    const t = S.get(b.ref); if (t?.k !== 'task') return;
    const all = logged(b.ref) >= t.est;
    if (val && all && !t.done) { m.put(b.ref, { ...t, done: true }); freeUp(m, b.ref); } else if (!val && t.done && !all) m.put(b.ref, { ...t, done: false });
  });
}
/* move a session to the next free slot that suits it */
function doLater(i) {
  const [w, b] = findB(i), n = nowIn(w); if (T?.i === i) T = null;
  if (n >= WEEK || !S.has(b.ref)) return toast('That week is over.');
  const old = new Set(week(w).blocks.map(x => x.i)), r = compute(w, true, week(w).blocks.filter(x => x.i !== i), { ref: b.ref, start: Math.max(n, b.s + b.n) });
  const to = r.blocks.find(x => x.ref === b.ref && !old.has(x.i));
  change(to ? `${b.t} moved to ${DAYS[Math.floor(to.s / DAY)]} ${clock(to.s % DAY)}` : `No room for ${b.t} later this week. It stays on your list.`, m => applyPlan(m, w, r), { still: true });
}
/* the task needs half an hour more than planned */
function longer(i) {
  const [w, b] = findB(i), t = S.get(b.ref), grow = !clash(w, b.s, b.n + 2, i);
  change(grow ? 'Session extended by 30 minutes' : '30 minutes added to the task', m => { if (t.k === 'task') m.put(b.ref, { ...t, est: t.est + 30 }); if (grow) m.week(w, x => { x.blocks.find(x => x.i === i).n += 2; }); });
}
const clash = (w, s, n, skip) => Math.floor(s / DAY) !== Math.floor((s + n - 1) / DAY) || week(w).blocks.some(b => b.i !== skip && s < b.s + b.n && b.s < s + n) || eventsIn(w).some(e => s < e.u + e.n && e.u < s + n);
function moveBlock(i, s, n) {
  if (clash(W, s, n, i)) { toast('Something is already at that time.'); render(); return; }
  change('Session moved. It will stay there.', m => m.week(W, w => Object.assign(w.blocks.find(b => b.i === i), { s, n, pin: true })));
}
/* put a session for an item at a chosen time */
function placeAt(id, s, n) {
  const it = S.get(id), st = status({ id, ...it }, W), todo = st.total - st.got, left = todo - mins(ahead(id, W)) - elsewhere(id, W);
  // when it is all planned already, this moves one of its sessions instead of adding another
  const from = left < 15 ? ahead(id, W).filter(b => !b.pin).pop() : null;
  n = n || (from ? from.n : Math.max(1, Math.round(Math.min(it.sess || 6000, left >= 15 ? left : Math.max(15, todo)) / 15)));
  while (n > 2 && clash(W, s, n, from?.i)) n--;
  if (clash(W, s, n, from?.i)) { toast('Something is already at that time.'); return false; }
  change(`${it.title} planned for ${DAYS[Math.floor(s / DAY)]} ${clock(s % DAY)}`, m => m.week(W, w => { if (from) w.blocks = w.blocks.filter(b => b.i !== from.i); w.blocks.push({ i: uid('b'), ref: id, s, n, pin: true, t: it.title, c: it.c }); }));
  return true;
}

/* ---------- typed adding ---------- */
const HINTS = [[0, /essay|revis|homework|coursework|\bread|exam|paper|lecture|stud|maths|physics|problem sheet|chapter|lesson|tmua/i], [1, /report|meeting|client|email|invoice|shift|presentation|interview|call\b|tutor/i], [3, /gym|\brun|exercise|swim|yoga|walk|workout|doctor|dentist|sleep|meditat|football|climb/i], [4, /clean|laundry|shop|cook|tidy|\brent\b|landlord|bins|garden|wash/i]];
function guessArea(title, tag) {
  const names = opts().areas, i = tag ? names.findIndex(a => a.toLowerCase().replace(/\W/g, '').startsWith(tag)) : -1; if (i >= 0) return i;
  const w = title.toLowerCase().split(/\s+/)[0], seen = [...all('task'), ...all('goal'), ...all('event')].filter(x => x.c != null && w.length > 2 && x.title.toLowerCase().split(/\s+/)[0] === w).pop();
  return seen ? +seen.c : (HINTS.find(h => h[1].test(title)) || [2])[0];
}
let qk = null, qc = null;
const readQ = () => { const p = QuickAdd.parse($('q').value, { today: today(), now: Math.ceil(nowU()) }, qk); p.c = qc ?? guessArea(p.title, p.tag); return p; };
function preview() {
  const on = $('q').value.trim(); $('pv').hidden = !on; if (!on) { qk = qc = null; return; }
  const p = readQ(), bits = p.kind === 'task' ? [dur(p.est) + (p.guess ? ' (add a length, like 2h)' : ''), p.due ? 'due ' + when(p.due) + (p.dueT ? ' ' + p.dueT : '') : 'no due date', p.pri === 3 ? 'high priority' : '']
    : p.kind === 'goal' ? [(p.unit === 's' ? `${plural(p.amount, 'session')} of ${dur(p.sess)}` : dur(p.amount * 60)) + (p.period === 'range' ? ' by ' + when(p.to) : ' every week')]
    : [(p.repeat ? 'every ' + DAYS[dow(p.date)] : when(p.date)) + `, ${clock(p.s)} to ${clock(Math.min(95, p.s + p.n))}`];
  $('pvt').innerHTML = `<strong>${esc(p.title || 'Give it a name')}</strong><span>${esc(bits.filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()))}</span>`;
  document.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === p.kind));
  $('qa').innerHTML = optl(opts().areas.map((a, i) => [i, esc(a)]), p.c);
}
/* week an item belongs to: the one being planned, or earlier if it is due before that */
const homeWeek = due => { const w = W < thisWeek() ? thisWeek() : W, d = due && monday(due); return d && d < w ? (d < thisWeek() ? thisWeek() : d) : w; };
function toItem(p) {
  const base = { title: p.title, c: p.c, where: p.c === 3 && p.kind === 'goal' ? 'free' : 'work', pref: p.c === 3 && p.kind === 'goal' ? 'eve' : 'any', pri: p.pri, wk: homeWeek(p.due), log: {} };
  return p.kind === 'task' ? { k: 'task', ...base, est: p.est, due: p.due, dueT: p.dueT, sess: 90, done: false }
    : p.kind === 'goal' ? { k: 'goal', ...base, amount: p.amount, unit: p.unit, sess: p.sess, period: p.period, from: p.from, to: p.to }
    : { k: 'event', title: p.title, c: p.c, date: p.date, s: p.s, n: p.n, repeat: p.repeat };
}
function quickAdd(e) {
  e.preventDefault(); if (!$('q').value.trim()) return openDlg('task');
  const p = readQ(); if (!p.title) { toast('Give it a name too.'); return; }
  if (!ready) return toast('Still loading your plan. Try again in a moment.');
  const it = toItem(p); $('q').value = ''; preview();
  change(`${p.title} added${p.kind === 'event' ? ' for ' + when(p.date) : ''}`, m => { if (!S.has('settings')) m.put('settings', DEFAULTS); m.put(uid(p.kind[0]), it); });
}

/* ---------- focus timer ---------- */
let T = null;
function timer(i) { if (T?.i === i) T = null; else { const [, b] = findB(i), left = b.s % DAY + b.n - nowU(); T = { i, end: Date.now() + (b.s % DAY <= nowU() && left > 0 ? left : b.n) * 9e5 }; } render(); }
const tleft = () => { const s = Math.max(0, Math.round((T.end - Date.now()) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, 0); };
setInterval(() => { if (!T) return; const e = $('tm'); if (e) e.textContent = tleft(); if (Date.now() >= T.end && !T.rung) { T.rung = true; toast('Time is up for ' + (findB(T.i)[1]?.t || 'this session')); } }, 1000);

/* ---------- screens ---------- */
const svg = (d, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TICK = svg('<path d="M4 13l5 5L20 6"/>'), PLUS = svg('<path d="M12 5v14M5 12h14"/>'), PIN = svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 12);
function go(w, quiet) { W = w; picked = true; dayOn = w === thisWeek() ? dow(today()) : 0; if (!quiet) render(); }
function setView(v) { view = v; render(); scrollTo(0, 0); }

function render() {
  const f = document.activeElement?.id, fresh = isNew(), v = view === 'todo' && wide() ? 'week' : view;
  document.body.dataset.view = fresh ? 'welcome' : v;
  document.querySelectorAll('nav [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
  if (fresh && !$('w-up')) $('wq').innerHTML = hoursForm('w', Q);
  const items = itemsIn(W), st = new Map(items.map(i => [i.id, status(i, W)]));
  $('auto').disabled = nowIn(W) >= WEEK; $('undo').disabled = !past.length;
  const open = items.filter(i => !i.done && i.k === 'task').length; $('v-todo').dataset.n = open || '';
  strip(fresh || view === 'settings'); if (fresh) return;
  if (v === 'today') todayView(); else if (v === 'settings') settings(); else { head(items, st); side(items, st); if (v === 'week') calendar(); }
  if (f && $(f) && document.activeElement !== $(f)) $(f).focus({ preventScroll: true });
}

/* the prompt that appears when the plan is out of date */
function strip(off) {
  const h = !off && ready && health(W), show = h && (h.fresh >= 15 || h.clash > 0); $('strip').hidden = !show; document.body.classList.toggle('stale', !!show); if (!show) return;
  const which = W > thisWeek() ? (W === add(thisWeek(), 7) ? 'next week' : 'the week of ' + short(W)) : 'this week';
  const why = [h.fresh >= 15 && `${dur(h.fresh)} needs a place${h.missed ? ` after ${plural(h.missed, 'missed session')}` : ''}`, h.clash && `${plural(h.clash, 'session')} no longer ${h.clash === 1 ? 'fits' : 'fit'} your hours or events`].filter(Boolean).join(', and ');
  $('stript').textContent = h.planned ? why.charAt(0).toUpperCase() + why.slice(1) + '.' : `You have ${dur(h.fresh)} to plan for ${which}.`;
  $('fix').textContent = h.planned ? 'Update plan' : W === thisWeek() ? 'Plan my week' : 'Plan it';
}

const areaName = c => esc(opts().areas[+c || 0]);
function todayView() {
  const w = thisWeek(), d = dow(today()), n = nowU(), base = d * DAY, x = week(w);
  const bl = x.blocks.filter(b => Math.floor(b.s / DAY) === d).map(b => ({ ...b, a: b.s - base })), ev = eventsIn(w).filter(e => Math.floor(e.u / DAY) === d).map(e => ({ ...e, a: e.s, ev: true }));
  const list = [...bl, ...ev].sort((a, b) => a.a - b.a), done = bl.filter(b => b.done), open = bl.filter(b => !b.done);
  $('tdate').textContent = date(today()).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  $('tsum').textContent = !bl.length ? (ev.length ? plural(ev.length, 'event') + ' today' : '') : open.length ? `${done.length} of ${plural(bl.length, 'session')} done, ${dur(mins(open))} to go` : 'Everything planned for today is done';
  $('tbar').hidden = !bl.length; $('tbar').firstElementChild.style.width = 100 * mins(done) / (mins(bl) || 1) + '%';
  const cur = open.find(b => T?.i === b.i) || open.find(b => b.a <= n && b.a + b.n > n) || open.find(b => b.a > n), t = cur && S.get(cur.ref);
  let next = null; weeks().filter(y => y.wk >= w).sort((a, b) => a.wk < b.wk ? -1 : 1).forEach(y => y.blocks.filter(b => !b.done && (y.wk > w || b.s >= base + DAY)).sort((a, b) => a.s - b.s).forEach(b => next = next || { ...b, day: add(y.wk, Math.floor(b.s / DAY)) }));
  const running = cur && T?.i === cur.i;
  $('now').className = 'now c' + (+(t?.c ?? cur?.c) || 0) + (cur ? '' : ' empty');
  $('now').innerHTML = cur ? `<p>${running ? 'Timer running' : cur.a <= n ? 'Now, until ' + clock(cur.a + cur.n) : 'Next, at ' + clock(cur.a)}</p><h2>${esc(t?.title || cur.t)}</h2><p>${dur(cur.n * 15)}${t?.k === 'task' && t.due ? ', due ' + when(t.due) : ''}</p>${running ? `<output id="tm">${tleft()}</output>` : ''}
      <div class="row"><button class="ink" id="n-done" data-tick="${esc(cur.i)}">Done</button><button id="n-time" data-timer="${esc(cur.i)}">${running ? 'Stop timer' : 'Start timer'}</button><button id="n-later" data-later="${esc(cur.i)}">Do it later</button></div>`
    : `<h2>${bl.length && !open.length ? 'All done for today' : open.length ? 'That was the last session' : 'Nothing planned today'}</h2><p>${next ? `Next up is ${esc(next.t)}, ${when(next.day)} at ${clock(next.s % DAY)}.` : 'Type what you need to get done in the box at the top.'}</p>`;
  $('tlist').innerHTML = list.map(b => {
    const it = b.ev ? b : S.get(b.ref), gone = b.a + b.n <= n, late = !b.ev && !b.done && gone;
    return `<li class="tr c${+(it?.c ?? b.c) || 0} ${b.done ? 'done' : ''} ${b.ev && gone ? 'past' : ''}"><time>${clock(b.a)}</time>${b.ev ? '<span class="tick"><i class="evd"></i></span>' : `<button class="tick" id="tk-${esc(b.i)}" data-tick="${esc(b.i)}" aria-label="${b.done ? 'Mark not done' : 'Mark done'}: ${esc(it?.title || b.t)}"><i>${TICK}</i></button>`}
      <button class="open" id="to-${esc(b.ev ? b.id : b.i)}" ${b.ev ? `data-edit="${esc(b.id)}"` : `data-b="${esc(b.i)}"`}><strong>${esc(it?.title || b.t)}</strong><small>${late ? '<span class="late">Missed</span>, ' : ''}${dur(b.n * 15)}${b.ev ? ', event' : ''}</small></button>${late ? `<button class="text" data-later="${esc(b.i)}" id="tl-${esc(b.i)}">Do it later</button>` : ''}</li>`;
  }).join('');
  $('tlist').hidden = !list.length;
  const soon = all('task').filter(t => !t.done && t.due && t.due <= add(today(), 4)).sort((a, b) => a.due < b.due ? -1 : 1);
  $('soon').hidden = !soon.length;
  $('soonl').innerHTML = soon.map(t => `<li class="it task c${+t.c || 0}"><button class="tick" id="sk-${esc(t.id)}" data-finish="${esc(t.id)}" aria-label="Finish ${esc(t.title)}"><i>${TICK}</i></button><button class="open" id="so-${esc(t.id)}" data-edit="${esc(t.id)}"><strong>${esc(t.title)}</strong><small class="${isLate(t) ? 'late' : ''}">${isLate(t) ? 'Was due ' : 'Due '}${when(t.due)}</small></button><b class="amt">${dur(Math.max(0, t.est - logged(t.id)))}</b></li>`).join('');
  const gs = goalsIn(w); $('tgoals').hidden = !gs.length; $('tgoall').innerHTML = gs.map(g => goalRow(g, status(g, w), 'tg')).join('');
}

function goalRow(g, s, p) {
  const n = g.unit === 's' ? Math.round(s.got / g.sess) : 0, id = esc(g.id), sess = g.unit === 's';
  const meter = sess && g.amount <= 10 ? `<span class="dots" aria-hidden="true">${Array.from({ length: g.amount }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>` : `<span class="bar"><i style="width:${Math.min(100, 100 * s.got / (s.total || 1))}%"></i></span>`;
  return `<li class="it goal c${+g.c || 0} ${s.got >= s.total ? 'met' : ''}" data-it="${id}"><button class="tick" id="${p}k-${id}" data-log="${id}" title="Log one session" aria-label="Log one session of ${esc(g.title)}"><i>${PLUS}</i></button><button class="open" id="${p}o-${id}" data-edit="${id}"><strong>${esc(g.title)}</strong>${meter}<small>${sess ? `${n} of ${g.amount}` : `${dur(s.got)} of ${dur(s.total)}`}${g.period === 'range' ? ' by ' + when(g.to) : ' this week'}${s.toPlace ? `, ${dur(s.toPlace)} not planned` : ''}</small></button></li>`;
}

function head(items, st) {
  const n = nowIn(W), e = add(W, 6), sm = date(W).getMonth() === date(e).getMonth(), off = Math.round((date(W) - date(thisWeek())) / 6048e5), bl = week(W).blocks, av = availOf(W);
  $('range').textContent = (sm ? date(W).getDate() : short(W)) + ' – ' + short(e); $('this').hidden = off === 0;
  const up = bl.filter(b => !b.done && b.s + b.n > n), used = up.reduce((a, b) => { let m = 0; for (let u = Math.max(n, b.s); u < b.s + b.n; u++) if (letter(av, u) === 'w') m += 15; return a + m; }, 0), done = bl.filter(b => b.done);
  $('sum').innerHTML = !ready ? 'Loading your plan' : n >= WEEK ? `<b>${dur(mins(done))}</b> done of ${dur(mins(bl))} planned` : `${off === 1 ? 'Next week: ' : ''}<b>${dur(mins(up))}</b> planned${done.length ? `, <b>${dur(mins(done))}</b> done` : ''}, ${dur(Math.max(0, capacity(av, n, WEEK, opts().cap, 'work') - used))} of work time free`;
  $('clear').disabled = !bl.some(b => !b.done && !b.pin); $('ics').disabled = !up.length; $('fullb').textContent = full ? 'Show working hours only' : 'Show the whole day';
}

let finOpen = false, carryOpen = false;
function side(items, st) {
  const WHY = { cap: `It would go over your ${dur(opts().cap)} daily limit.`, due: 'There is not enough time before it is due.', long: 'No single gap is long enough. Try shorter sessions.', full: 'There is no gap left this week.' };
  const miss = (week(W).miss || []).filter(m => st.get(m.id)?.toPlace > 0);
  $('miss').hidden = !miss.length;
  $('miss').innerHTML = `<h3>Did not fit</h3><ul>${miss.map(m => `<li><button class="open" data-edit="${esc(m.id)}" id="ms-${esc(m.id)}"><strong>${esc(S.get(m.id).title)}, ${dur(Math.min(m.min, st.get(m.id).toPlace))}</strong><small>${WHY[m.why] || ''}</small></button></li>`).join('')}</ul><p class="sub">Free up time, shorten a task or move one to next week, then press Autoschedule.</p>`;
  const lo = leftOver(W); $('carry').hidden = !lo.length;
  $('carry').innerHTML = `<h3>${plural(lo.length, 'unfinished task')} from earlier</h3><button class="ink" id="carryall">Carry over${lo.length > 1 ? ' all' : ''}</button><details id="cdet" ${carryOpen ? 'open' : ''}><summary>${lo.length > 1 ? 'Choose one by one' : 'See it'}</summary><ul>${lo.map(t => `<li><strong>${esc(t.title)}</strong><small>${dur(still(t))} left${t.due ? `, ${isLate(t) ? 'was due' : 'due'} ${when(t.due)}` : ''}</small><div class="row"><button class="text" data-carry="${esc(t.id)}">Carry over</button><button class="text" data-finish="${esc(t.id)}">Finished it</button><button class="text" data-drop="${esc(t.id)}">Drop</button></div></li>`).join('')}</ul></details>`;
  const row = it => {
    const s = st.get(it.id), id = esc(it.id), days = [...new Set(ahead(it.id, W).map(b => Math.floor(b.s / DAY)))].sort().map(d => DAYS[d].slice(0, 3)), late = isLate(it);
    const dueT = it.due ? `<span class="${late ? 'late' : ''}">${late ? 'Was due' : 'Due'} ${when(it.due)}${it.dueT && !late ? ' ' + esc(it.dueT) : ''}</span>` : '';
    const plan = it.done ? '' : s.toPlace ? (days.length ? dur(s.toPlace) + ' not planned' : 'not planned yet') : days.length ? 'on ' + days.join(', ') : '';
    return `<li class="it task c${+it.c || 0} ${it.done ? 'done' : ''}" ${it.done ? '' : `data-it="${id}"`}><button class="tick" id="k-${id}" data-finish="${id}" aria-label="${it.done ? 'Reopen' : 'Finish'} ${esc(it.title)}"><i>${TICK}</i></button><button class="open" id="o-${id}" data-edit="${id}"><strong>${esc(it.title)}</strong><small>${[dueT, plan].filter(Boolean).join(', ') || areaName(it.c)}</small>${s.got && !it.done ? `<span class="bar"><i style="width:${Math.min(100, 100 * s.got / s.total)}%"></i></span>` : ''}</button><b class="amt">${dur(it.done ? it.est : Math.max(0, s.total - s.got))}</b></li>`;
  };
  const key = t => (t.due || '9999') + (t.dueT || '99') + (9 - t.pri), tasks = items.filter(i => i.k === 'task' && !i.done).sort((a, b) => key(a) < key(b) ? -1 : 1), end = add(W, 6);
  const ev = eventsIn(W).sort((a, b) => a.u - b.u), fin = items.filter(i => i.done), goals = items.filter(i => i.k === 'goal');
  const group = (t, rows) => rows.length ? `<h3>${t}</h3><ul>${rows.join('')}</ul>` : '';
  if ($('fin')) finOpen = $('fin').open;
  $('list').innerHTML = (group('Due this week', tasks.filter(t => t.due && t.due <= end).map(row)) + group(tasks.some(t => t.due && t.due <= end) ? 'Later' : 'Tasks', tasks.filter(t => !t.due || t.due > end).map(row)) + group('Goals', goals.map(g => goalRow(g, st.get(g.id), 'g')))
    + group('Events', ev.map(e => `<li class="it c${+e.c || 0}"><span class="tick"><i class="evd"></i></span><button class="open" id="o-${esc(e.id)}" data-edit="${esc(e.id)}"><strong>${esc(e.title)}</strong><small>${e.repeat ? 'Every ' : ''}${DAYS[Math.floor(e.u / DAY)]} ${clock(e.s)}</small></button><b class="amt">${dur(e.n * 15)}</b></li>`)))
    || (ready ? '<p class="sub">Nothing here yet. Type what you need to do in the box at the top, like “Essay 3h by Friday”.</p>' : '');
  if (fin.length) $('list').innerHTML += `<details id="fin" ${finOpen ? 'open' : ''}><summary>${fin.length} finished</summary><ul>${fin.map(row).join('')}</ul></details>`;
}

let R0 = 0, R1 = DAY;
function calendar() {
  const n = nowIn(W), avail = availOf(W), bl = week(W).blocks, ev = eventsIn(W), o = opts(), any = avail.some(a => a.includes('w'));
  R0 = DAY; R1 = 0;
  avail.forEach(a => { for (let i = 0; i < 48; i++) if (full || !any ? a[i] !== 's' : a[i] === 'w') { R0 = Math.min(R0, i * 2); R1 = Math.max(R1, i * 2 + 2); } });
  [...bl.map(b => [b.s % DAY, b.n]), ...ev.map(e => [e.s, e.n])].forEach(([s, k]) => { R0 = Math.min(R0, s); R1 = Math.max(R1, s + k); });
  if (R1 <= R0) { R0 = 32; R1 = 72; }
  R0 = Math.floor(R0 / 4) * 4; R1 = Math.min(DAY, Math.ceil(R1 / 4) * 4); if (R1 - R0 < 32) R1 = Math.min(DAY, R0 + 32);
  const y = u => `calc(${(u - R0) / 4}*var(--h))`, h = k => `calc(${k / 4}*var(--h))`, t0 = W === thisWeek() ? dow(today()) : -1;
  const on = (d, l) => l.filter(b => Math.floor((b.u ?? b.s) / DAY) === d);
  const cols = '42px ' + DAYS.map((_, d) => d > 4 && !avail[d].includes('w') && !on(d, bl).length && !on(d, ev).length ? 'minmax(0,.5fr)' : 'minmax(0,1fr)').join(' ');
  $('days').style.setProperty('--cols', cols); $('cal').style.setProperty('--cols', cols); $('cal').style.setProperty('--n', (R1 - R0) / 4);
  $('days').innerHTML = '<span></span>' + DAYS.map((d, i) => {
    const m = mins(on(i, bl)), over = o.cap && m > o.cap;
    return `<button id="d-${i}" data-day="${i}" class="${i === dayOn ? 'on' : ''} ${i === t0 ? 'now' : ''} ${i < t0 || W < thisWeek() ? 'past' : ''}" aria-label="${d} ${short(add(W, i))}, ${dur(m)} planned"><span>${d.slice(0, 3)}</span> <b>${date(add(W, i)).getDate()}</b><small class="${over ? 'late' : ''}">${m ? dur(m) : ''}</small></button>`;
  }).join('');
  let html = `<div class="time" style="height:${h(R1 - R0)}">`;
  for (let u = R0; u < R1; u += 4) html += `<span style="top:${y(u)}">${clock(u)}</span>`;
  html += '</div>';
  for (let d = 0; d < 7; d++) {
    html += `<div class="col ${d === dayOn ? 'on' : ''}" data-col="${d}" style="height:${h(R1 - R0)}">`;
    for (let u = R0; u < R1;) { const l = avail[d][Math.floor(u / 2)]; let v = u + 2; while (v < R1 && avail[d][Math.floor(v / 2)] === l) v += 2; if (l !== 'w') html += `<div class="z ${l}" style="top:${y(u)};height:${h(v - u)}"></div>`; u = v; }
    on(d, ev).forEach(e => { html += `<button class="b ev ${e.n <= 3 ? 'one' : ''}" data-edit="${esc(e.id)}" style="top:${y(e.s)};height:calc(${h(e.n)} - 2px)" aria-label="${esc(e.title)}, ${DAYS[d]} ${clock(e.s)} to ${clock(e.s + e.n)}"><span>${esc(e.title)}</span>${e.n > 3 ? `<small>${clock(e.s)}</small>` : ''}</button>`; });
    on(d, bl).forEach(b => {
      const it = S.get(b.ref), s = b.s % DAY, t = it?.title || b.t, gone = !b.done && b.s + b.n <= n;
      html += `<button class="b c${+(it?.c ?? b.c) || 0} ${it?.k === 'goal' ? 'goal' : ''} ${b.done ? 'ok' : gone ? 'missed' : ''} ${b.n <= 4 ? 'one' : b.n <= 6 ? 'pair' : ''}" id="b-${esc(b.i)}" data-b="${esc(b.i)}" style="top:${y(s)};height:calc(${h(b.n)} - 2px)" aria-label="${esc(t)}, ${DAYS[d]} ${clock(s)} to ${clock(s + b.n)}${b.done ? ', done' : gone ? ', missed' : ''}"><span>${b.done ? '✓ ' : ''}${esc(t)}</span>${b.n > 3 ? `<small>${gone ? 'Missed' : clock(s)}</small>` : ''}${b.pin && b.n > 3 && !gone ? PIN : ''}<em></em></button>`;
    });
    html += d === t0 ? '<div class="nl" id="nl"></div></div>' : '</div>';
  }
  $('cal').innerHTML = html; nowLine();
  const by = o.areas.map((a, i) => [a, i, mins(bl.filter(b => (+(S.get(b.ref)?.c ?? b.c) || 0) === i))]).filter(x => x[2]), tot = by.reduce((a, x) => a + x[2], 0);
  $('areas').hidden = !tot; $('areas').innerHTML = by.map(([a, i, m]) => `<span class="c${i}" style="flex:${m} 1 0"><i></i><b>${esc(a)}</b> ${dur(m)}</span>`).join('');
  $('hint').hidden = !bl.length;
}
function nowLine() { const l = $('nl'); if (!l) return; const u = nowU(); l.hidden = u < R0 || u > R1; l.style.top = `calc(${(u - R0) / 4}*var(--h))`; }

/* ---------- dragging: sessions around the calendar, and tasks from the list onto it (mouse) ---------- */
let drag = null, skipClick = false;
const colAt = e => [...document.querySelectorAll('.col')].find(c => { const r = c.getBoundingClientRect(); return r.width && e.clientX >= r.left && e.clientX < r.right && e.clientY > r.top - 20 && e.clientY < r.bottom + 20; });
document.addEventListener('pointerdown', e => {
  if (e.button || e.pointerType === 'touch') return;
  const el = e.target.closest('#cal [data-b]');
  if (el) {
    const [, b] = findB(el.dataset.b); if (b.done) return;
    drag = { el, b, H: el.parentElement.clientHeight / (R1 - R0), x: e.clientX, y: e.clientY, off: e.clientY - el.getBoundingClientRect().top, size: e.target.tagName === 'EM', on: false, s: b.s, n: b.n }; return;
  }
  const li = e.target.closest('#side [data-it]'); if (li && wide()) drag = { li, id: li.dataset.it, x: e.clientX, y: e.clientY, on: false };
});
addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.on = true;
    if (drag.li) { const it = S.get(drag.id); drag.g = document.createElement('div'); drag.g.className = 'ghost c' + (+it.c || 0); drag.g.textContent = it.title; document.body.append(drag.g); document.body.classList.add('dragging'); } else drag.el.classList.add('drag');
  }
  const c = colAt(e);
  if (drag.li) { drag.g.style.translate = `${e.clientX + 10}px ${e.clientY + 6}px`; drag.at = c ? c.dataset.col * DAY + R0 + Math.max(0, Math.round((e.clientY - c.getBoundingClientRect().top) / c.clientHeight * (R1 - R0))) : null; if (c) drag.g.textContent = `${S.get(drag.id).title}, ${clock(drag.at % DAY)}`; return; }
  const { el, b, H } = drag;
  if (drag.size) { drag.n = Math.max(1, Math.min(R1 - b.s % DAY, b.n + Math.round((e.clientY - drag.y) / H))); el.style.height = drag.n * H - 2 + 'px'; return; }
  const to = c || el.parentElement; if (to !== el.parentElement) to.append(el);
  const s = Math.max(0, Math.min(R1 - R0 - b.n, Math.round((e.clientY - drag.off - to.getBoundingClientRect().top) / H)));
  drag.s = to.dataset.col * DAY + R0 + s; el.style.top = s * H + 'px';
});
addEventListener('pointerup', () => {
  const d = drag; drag = null; if (!d?.on) return; skipClick = true; setTimeout(() => skipClick = false);
  if (d.li) { d.g.remove(); document.body.classList.remove('dragging'); if (d.at != null) placeAt(d.id, d.at); return; }
  if (d.s === d.b.s && d.n === d.b.n) render(); else moveBlock(d.b.i, d.s, d.n);
});
addEventListener('pointercancel', () => { if (drag) { drag.g?.remove(); document.body.classList.remove('dragging'); drag = null; render(); } });
$('cal').addEventListener('click', e => {
  const c = e.target.closest('.col'); if (skipClick || !c || e.target.closest('.b')) return;
  let u = R0 + Math.floor((e.clientY - c.getBoundingClientRect().top) / c.clientHeight * (R1 - R0) / 2) * 2;
  if (clash(W, c.dataset.col * DAY + u, 1)) u++;
  openDlg('event', null, { 'f-date': add(W, +c.dataset.col), 'f-s': clock(u), 'f-e': clock(Math.min(95, u + 4)) }, c.dataset.col * DAY + u);
});

/* ---------- settings ---------- */
const HALF = [...Array(48)].map((_, i) => [i, clock(i * 2)]);
const hoursForm = (p, q) => `<div class="two"><label class="f">I get up at<select id="${p}-up">${optl(HALF, q.up)}</select></label><label class="f">I go to bed at<select id="${p}-bed">${optl(HALF, q.bed)}</select></label></div>
  <div class="f">I work on<div class="pick">${DAYS.map((d, i) => `<label><input type="checkbox" id="${p}-d${i}" ${q.days.includes(i) ? 'checked' : ''}><span>${d.slice(0, 3)}</span></label>`).join('')}</div></div>
  <div class="two"><label class="f">Between<select id="${p}-from">${optl(HALF, q.from)}</select></label><label class="f">and<select id="${p}-to">${optl([...HALF.slice(1), [48, '24:00']], q.to)}</select></label></div>
  <label class="chk"><input type="checkbox" id="${p}-lunch" ${q.lunch ? 'checked' : ''}>Keep 12:30 to 13:30 free for lunch</label>`;
function saveHours(p) {
  const v = k => +$(p + '-' + k).value, q = { up: v('up'), bed: v('bed'), from: v('from'), to: v('to'), lunch: $(p + '-lunch').checked, days: DAYS.map((_, i) => i).filter(i => $(p + '-d' + i).checked) };
  if (q.to <= q.from) return toast('The finish time needs to be after the start time.');
  if (!q.days.length) return toast('Pick at least one day.');
  const avail = hoursFrom(q); if (!avail.some(a => a.includes('w'))) return toast('Those working hours fall while you are asleep.');
  change('Hours saved', m => { m.put('settings', { ...opts(), avail, q }); if (week(W).miss?.length) m.week(W, w => { w.miss = []; }); });
  if (p === 'w') { pickWeek(); setView(wide() ? 'week' : 'todo'); $('q').focus(); }
}
let sel = null, fineOpen = false;
const editing = () => scope === 'one' ? availOf(W) : opts().avail;
function settings() {
  const o = opts(), own = !!week(W).avail;
  if (!$('h-up')) $('hq').innerHTML = hoursForm('h', o.q);
  $('scope').value = scope;
  $('scopenote').innerHTML = scope === 'one' ? `Changing the week of ${short(W)} only.${own ? ' <button class="text" id="usual">Go back to usual hours</button>' : ''}` : own ? `The week of ${short(W)} has its own hours, so changes here show in other weeks.` : 'Pick a kind of time, then drag across the grid.';
  let h = '<span></span>' + DAYS.map(d => `<b>${d.slice(0, 3)}</b>`).join('') + '<div class="t">';
  for (let i = 1; i < 24; i++) h += `<span style="top:${i * 28}px">${String(i).padStart(2, 0)}:00</span>`;
  $('paint').innerHTML = h + '</div>' + editing().map((a, d) => `<div class="g" data-g="${d}">${[...a].map(l => `<i class="p${l}"></i>`).join('')}</div>`).join('');
  $('o-cap').value = o.cap; $('o-brk').value = o.brk; $('o-carry').checked = o.carry; $('o-auto').checked = o.auto;
  o.areas.forEach((a, i) => { if (document.activeElement !== $('ar-' + i)) $('ar-' + i).value = a; });
  $('where').textContent = local ? 'Your plan is saved in this browser only. A backup keeps it safe, and moves it to another device.' : 'Your plan is saved to your Claude account. A backup lets you move it to the website or keep a copy.';
}
function setHours(fn) {
  const a = editing().map(x => [...x]); fn(a); const avail = a.map(x => x.join(''));
  change('Hours changed', m => { if (scope === 'one') m.week(W, w => { w.avail = avail; w.miss = []; }); else { m.put('settings', { ...opts(), avail }); if (week(W).miss?.length) m.week(W, w => { w.miss = []; }); } });
}
const cell = e => { const gs = [...document.querySelectorAll('.g')], y = gs[0].getBoundingClientRect(); let d = gs.findIndex(g => e.clientX < g.getBoundingClientRect().right); if (d < 0) d = 6; return [d, Math.max(0, Math.min(47, Math.floor((e.clientY - y.top) / 14)))]; };
const span = ([a, b], [c, d]) => [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)];
const showSel = () => { const [d0, d1, i0, i1] = span(sel.a, sel.b); document.querySelectorAll('.g').forEach((g, d) => [...g.children].forEach((c, i) => c.classList.toggle('sel', d >= d0 && d <= d1 && i >= i0 && i <= i1))); };
$('paint').addEventListener('pointerdown', e => { if (!e.target.closest('.g') || e.button) return; const c = cell(e); sel = { a: c, b: c }; $('paint').setPointerCapture(e.pointerId); showSel(); });
$('paint').addEventListener('pointermove', e => { if (sel) { sel.b = cell(e); showSel(); } });
$('paint').addEventListener('pointercancel', () => { sel = null; settings(); });
$('paint').addEventListener('pointerup', () => { if (!sel) return; const [d0, d1, i0, i1] = span(sel.a, sel.b), l = document.querySelector('[name=brush]:checked').value; sel = null; setHours(a => { for (let d = d0; d <= d1; d++) for (let i = i0; i <= i1; i++) a[d][i] = l; }); });
const optl = (list, v) => list.map(([a, t]) => `<option value="${a}" ${String(a) === String(v) ? 'selected' : ''}>${t}</option>`).join('');
$('r-days').innerHTML = optl([['0,1,2,3,4', 'Weekdays'], ['5,6', 'Weekend'], ['0,1,2,3,4,5,6', 'Every day'], ...DAYS.map((d, i) => [i, d])]);
$('r-from').innerHTML = optl(HALF, 18); $('r-to').innerHTML = optl([...HALF.slice(1), [48, '24:00']], 34);
$('fill').addEventListener('submit', e => { e.preventDefault(); const f = +$('r-from').value, t = +$('r-to').value, l = $('r-kind').value; setHours(a => $('r-days').value.split(',').forEach(d => { for (let i = 0; i < 48; i++) if (f < t ? i >= f && i < t : i >= f || i < t) a[d][i] = l; })); });
$('o-cap').innerHTML = optl([120, 180, 240, 300, 360, 420, 480, 600, 0].map(m => [m, m ? m / 60 + ' hours' : 'No limit']));
$('scope').addEventListener('change', e => { scope = e.target.value; settings(); });
['cap', 'brk'].forEach(k => $('o-' + k).addEventListener('change', e => change('Saved. Press Autoschedule to plan with it.', m => { m.put('settings', { ...opts(), [k]: +e.target.value }); if (week(W).miss?.length) m.week(W, w => { w.miss = []; }); })));
[['carry', 'Unfinished tasks will carry over by themselves', 'You will be asked before tasks carry over'], ['auto', 'The plan will update itself', 'You will be asked before the plan changes']].forEach(([k, y, n]) => $('o-' + k).addEventListener('change', e => change(e.target.checked ? y : n, m => m.put('settings', { ...opts(), [k]: e.target.checked }))));
$('arl').innerHTML = DEFAULTS.areas.map((a, i) => `<label class="c${i}"><i></i><input id="ar-${i}" maxlength="24" aria-label="Area ${i + 1}" value="${a}"></label>`).join('');
$('arl').addEventListener('change', e => { const i = +e.target.id.slice(3), areas = [...opts().areas]; areas[i] = e.target.value.trim() || DEFAULTS.areas[i]; change('Area renamed', m => m.put('settings', { ...opts(), areas })); });

/* ---------- files: backup, restore, calendar export ---------- */
async function saveFile(name, text, type) {
  if (window.claude?.use) {
    const d = await claude.use('downloads'); if (!d) return toast('Files cannot be saved from this view.');
    try { await d.save({ filename: name, data: text }); } catch (e) { if (e?.code !== 'declined') toast('The file could not be saved here.'); } return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const backup = () => saveFile(`week-planner-${today()}.json`, JSON.stringify({ app: 'week-planner', version: 2, saved: new Date().toISOString(), items: [...S] }), 'application/json');
/* keep only what the planner understands, so an odd file cannot break it */
function clean(d) {
  const D = v => /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(date(v)), tx = v => String(v ?? '').slice(0, 200), N = (v, lo, hi, x) => Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : x, one = (v, l) => l.includes(v) ? v : l[0];
  const av = a => Array.isArray(a) && a.length === 7 && a.every(x => /^[wfs]{48}$/.test(x)) ? a : null, log = o => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => D(k) && v > 0).map(([k, v]) => [k, +v]));
  if (!d || typeof d !== 'object') return null;
  const c = Math.round(N(d.c, 0, 5, 0)), base = { k: d.k, title: tx(d.title), c, pref: one(d.pref, ['any', 'am', 'pm', 'eve']), where: one(d.where, ['work', 'free', 'any']), pri: Math.round(N(d.pri, 1, 3, 2)), wk: D(d.wk) ? monday(d.wk) : thisWeek(), log: log(d.log) };
  if (d.k === 'task') return { ...base, est: Math.round(N(d.est, 15, 6e4, 60) / 15) * 15, due: D(d.due) ? d.due : '', dueT: D(d.due) && /^\d\d:\d\d$/.test(d.dueT) ? d.dueT : '', sess: N(d.sess, 0, 600, 90), done: !!d.done };
  if (d.k === 'goal') { const r = d.period === 'range' && D(d.from) && D(d.to) && d.from <= d.to, u = one(d.unit, ['s', 'h']); return { ...base, unit: u, amount: u === 's' ? Math.round(N(d.amount, 1, 500, 1)) : N(d.amount, .5, 500, 1), sess: N(d.sess, 15, 600, 60), period: r ? 'range' : 'week', from: r ? d.from : '', to: r ? d.to : '' }; }
  if (d.k === 'event') { if (!D(d.date)) return null; const s = Math.round(N(d.s, 0, 95, 36)); return { k: 'event', title: tx(d.title), c, date: d.date, s, n: Math.round(N(d.n, 1, 96 - s, 1)), repeat: !!d.repeat }; }
  if (d.k === 'set') { const q = d.q || {}, ok = ['up', 'bed', 'from', 'to'].every(k => Number.isInteger(q[k]) && q[k] >= 0 && q[k] <= 48) && Array.isArray(q.days); return { k: 'set', avail: av(d.avail) || DEFAULTS.avail, q: ok ? { up: q.up, bed: q.bed, from: q.from, to: q.to, lunch: !!q.lunch, days: q.days.filter(x => x >= 0 && x < 7) } : Q, brk: N(d.brk, 0, 60, 15), cap: N(d.cap, 0, 1440, 360), carry: !!d.carry, auto: !!d.auto, areas: DEFAULTS.areas.map((a, i) => tx(d.areas?.[i]).slice(0, 24) || a) }; }
  if (d.k === 'week' && D(d.wk)) { const x = { k: 'week', wk: monday(d.wk), blocks: (Array.isArray(d.blocks) ? d.blocks : []).filter(b => b && Number.isInteger(b.s) && Number.isInteger(b.n) && b.s >= 0 && b.n > 0 && b.s + b.n <= WEEK).map(b => ({ i: /^[\w-]{1,40}$/.test(b.i) ? b.i : uid('b'), ref: tx(b.ref), s: b.s, n: b.n, t: tx(b.t), c: Math.round(N(b.c, 0, 5, 0)), done: !!b.done, pin: !!b.pin })), miss: [] }; if (av(d.avail)) x.avail = d.avail; if (d.at) x.at = +d.at || 1; return x; }
  return null;
}
$('restore').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; let items;
  try { const j = JSON.parse(await f.text()); if (j.app !== 'week-planner') throw 0; items = j.items.filter(x => Array.isArray(x) && /^[\w-]{1,80}$/.test(x[0])).map(([id, d]) => [d?.k === 'week' ? 'w-' + clean(d)?.wk : d?.k === 'set' ? 'settings' : id, clean(d)]).filter(x => x[1]); } catch { return toast('That is not a Week planner backup.'); }
  change('Backup loaded. It replaced what was here.', m => { const ids = new Set(items.map(x => x[0])); [...S.keys()].forEach(id => { if (!ids.has(id)) m.del(id); }); items.forEach(([id, d]) => m.put(id, d)); }, { still: true }); $('hq').innerHTML = ''; render();
});
function ics() {
  const n = nowIn(W), st = u => add(W, Math.floor(u / DAY)).replace(/-/g, '') + 'T' + clock(u % DAY).replace(':', '') + '00', tx = s => String(s).replace(/[\\;,]/g, c => '\\' + c).replace(/\n/g, ' '), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const end = u => u % DAY === 0 ? st(u - 1).replace(/T.*/, 'T235900') : st(u);
  saveFile(`week-of-${W}.ics`, ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Week planner//EN', ...week(W).blocks.filter(b => !b.done && b.s + b.n > n).flatMap(b => ['BEGIN:VEVENT', `UID:${b.i}@week-planner`, 'DTSTAMP:' + stamp, 'DTSTART:' + st(b.s), 'DTEND:' + end(b.s + b.n), 'SUMMARY:' + tx(S.get(b.ref)?.title || b.t), 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n'), 'text/calendar');
}

/* ---------- dialogs ---------- */
const SESS = [30, 45, 60, 75, 90, 120, 150, 180].map(m => [m, dur(m)]);
const field = (l, inner) => `<label class="f">${l}${inner}</label>`;
const areaPick = c => `<div class="f">Area<div class="pick areas">${opts().areas.map((a, i) => `<label class="c${i}"><input type="radio" name="f-c" id="f-c${i}" value="${i}" ${i === (+c || 0) ? 'checked' : ''}><span><i></i>${esc(a)}</span></label>`).join('')}</div></div>`;
const more = (it, top) => `<details ${it.pref && it.pref !== 'any' || it.where && it.where !== 'work' ? 'open' : ''}><summary>More options</summary><div class="stackf">${top}<div class="two">${field('Best time of day', `<select id="f-pref">${optl([['any', 'Any time'], ['am', 'Morning'], ['pm', 'Afternoon'], ['eve', 'Evening']], it.pref || 'any')}</select>`)}${field('Plan it in', `<select id="f-where">${optl([['work', 'Work hours'], ['free', 'Free time'], ['any', 'Either']], it.where || 'work')}</select>`)}</div></div></details>`;
const FORMS = {
  task: it => `<div class="two">${field('Hours', `<input id="f-h" type="number" min="0" max="200" inputmode="numeric" value="${Math.floor((it.est ?? 60) / 60)}">`)}${field('Minutes', `<select id="f-m">${optl([[0, 0], [15, 15], [30, 30], [45, 45]], (it.est ?? 60) % 60)}</select>`)}</div>
    <div class="two">${field('Due date', `<input id="f-due" type="date" value="${esc(it.due)}">`)}${field('Due time', `<input id="f-dueT" type="time" step="900" value="${esc(it.dueT)}">`)}</div>${areaPick(it.c)}
    ${more(it, `<div class="two">${field('Longest session', `<select id="f-sess">${optl([...SESS, [0, 'Do it in one go']], it.sess ?? 90)}</select>`)}${field('Priority', `<select id="f-pri">${optl([[3, 'High'], [2, 'Normal'], [1, 'Low']], it.pri || 2)}</select>`)}</div>`)}`,
  goal: it => `<div class="two">${field('Amount', `<input id="f-amount" type="number" min="0.5" step="0.5" max="500" inputmode="decimal" value="${+(it.amount ?? 3)}">`)}${field('Counted in', `<select id="f-unit">${optl([['s', 'Sessions'], ['h', 'Hours']], it.unit || 's')}</select>`)}</div>
    <div class="two">${field('Session length', `<select id="f-sess">${optl(SESS.some(x => x[0] === it.sess) || !it.sess ? SESS : [[it.sess, dur(it.sess)], ...SESS], it.sess ?? 60)}</select>`)}${field('Time frame', `<select id="f-period">${optl([['week', 'Every week'], ['range', 'Between two dates']], it.period || 'week')}</select>`)}</div>
    <div class="two" id="f-dates">${field('From', `<input id="f-from" type="date" value="${esc(it.from || (W > today() ? W : today()))}">`)}${field('Finish by', `<input id="f-to" type="date" value="${esc(it.to || add(W, 27))}">`)}</div>${areaPick(it.c)}${more(it, '')}`,
  event: it => `${field('Date', `<input id="f-date" type="date" value="${esc(it.date || (W > today() ? W : today()))}">`)}
    <div class="two">${field('Starts', `<input id="f-s" type="time" step="900" value="${clock(it.s ?? 48)}">`)}${field('Ends', `<input id="f-e" type="time" step="900" value="${it.n ? clock(Math.min(95, it.s + it.n)) : '13:00'}">`)}</div>
    <label class="chk"><input type="checkbox" id="f-repeat" ${it.repeat ? 'checked' : ''}>Repeats every week</label>${areaPick(it.c ?? 2)}`
};
const NAMES = { task: 'task', goal: 'goal', event: 'event' };
const vals = root => Object.fromEntries([...root.querySelectorAll('input,select')].filter(e => e.id && e.type !== 'file').map(e => [e.id, /checkbox|radio/.test(e.type) ? e.checked : e.value]));
const fill = v => Object.entries(v || {}).forEach(([k, x]) => { const e = $(k); if (e) if (x === !!x) e.checked = x; else e.value = x; });
const lengths = n => optl([...new Set([...Array(24)].map((_, i) => i + 1).concat(n))].map(n => [n, dur(n * 15)]), n);
function openDlg(type, id, preset, at) {
  let h; const end = '<span class="gap"></span><button type="button" id="f-close">Cancel</button><button class="main" id="f-save">Save</button></div>', err = '<p class="err" id="err" role="alert" hidden></p>';
  const slot = (s, n) => `${field('Day', `<select id="b-day">${optl(DAYS.map((d, i) => [i, d + ' ' + short(add(W, i))]), Math.floor(s / DAY))}</select>`)}<div class="two">${field('Starts', `<input id="b-s" type="time" step="900" value="${clock(s % DAY)}">`)}${field('Length', `<select id="b-n">${lengths(n)}</select>`)}</div>`;
  if (type === 'block') {
    const [w, b] = findB(id); if (!b) return; if (w !== W) go(w, true); const it = S.get(b.ref);
    h = `<h2 id="dt">${esc(it?.title || b.t)}</h2><div class="row"><button type="button" class="${b.done ? '' : 'main'}" id="b-done">${b.done ? 'Mark as not done' : 'Done'}</button>${b.done || nowIn(w) >= WEEK ? '' : '<button type="button" id="b-later">Do it later</button><button type="button" id="b-long">Add 30 minutes</button>'}</div><hr>${slot(b.s, b.n)}
      <label class="chk"><input type="checkbox" id="b-pin" ${b.pin ? 'checked' : ''}>Keep it here when I autoschedule</label>${err}<div class="end"><button type="button" class="text" id="b-del">Remove</button>${it ? `<button type="button" class="text" id="b-edit">Edit ${NAMES[it.k]}</button>` : ''}${end}`;
  } else if (type === 'plan') {
    const it = S.get(id), n = nowIn(W); if (!it) return;
    h = `<h2 id="dt">Plan a session</h2><p>${esc(it.title)}</p>${slot(Math.max(n, dow(today()) * DAY * (W === thisWeek()) + 36), Math.round((it.sess || 60) / 15))}${err}<div class="end">${end}`;
  } else {
    const it = id ? S.get(id) : {}; if (!it) return;
    const open = at == null ? [] : itemsIn(W).filter(i => !i.done && status(i, W).got < status(i, W).total);
    h = `<h2 id="dt">${id ? 'Edit' : 'Add'} ${id ? NAMES[type] : ''}</h2>${id ? '' : `<div class="kinds" role="group" aria-label="Kind">${['task', 'goal', 'event'].map(k => `<button type="button" data-swap="${k}" aria-pressed="${k === type}">${NAMES[k].replace(/^./, c => c.toUpperCase())}</button>`).join('')}</div>`}
      ${open.length ? `<div class="f">Use this time for<div class="uses">${open.slice(0, 8).map(i => `<button type="button" class="c${+i.c || 0}" data-use="${esc(i.id)}" data-at="${at}"><i></i>${esc(i.title)}</button>`).join('')}</div></div><hr>` : ''}
      ${field(open.length ? 'Or add an event' : 'Name', `<input id="f-title" autocomplete="off" maxlength="120" value="${esc(it.title)}">`)}${FORMS[type](it)}${err}
      ${id && type !== 'event' ? `<hr><div class="row"><button type="button" class="text" id="f-plan">Choose a time myself</button><button type="button" class="text" id="f-log">Log ${dur(it.sess || 60)} done</button>${type === 'task' && !it.done ? '<button type="button" class="text" id="f-later">Move to next week</button>' : ''}</div>` : ''}
      <div class="end">${id ? '<button type="button" class="text" id="f-del">Delete</button>' : ''}${end}`;
  }
  dlg = { type, id }; $('form').innerHTML = h; fill(preset); syncForm();
  if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0;
  if ($('f-title') && !id && at == null) $('f-title').focus();
}
function syncForm() { if ($('f-dates')) $('f-dates').hidden = $('f-period').value !== 'range'; }
const fail = t => { $('err').textContent = t; $('err').hidden = false; return false; };
function save() {
  if (!ready) return fail('Still loading your saved plan. Try again in a moment.');
  const { type, id } = dlg;
  if (type === 'block' || type === 'plan') {
    if (!$('b-s').value) return fail('Give it a start time.');
    const s = $('b-day').value * DAY + unit($('b-s').value), n = +$('b-n').value;
    if (clash(W, s, n, type === 'block' ? id : null)) return fail('Something is already at that time, or it runs past midnight.');
    if (type === 'plan') return placeAt(id, s, n);
    const [, b] = findB(id), pin = $('b-pin').checked || s !== b.s;
    change('Session updated', m => m.week(W, w => Object.assign(w.blocks.find(x => x.i === id), { s, n, pin }))); return true;
  }
  const title = $('f-title').value.trim(), old = id ? S.get(id) : { k: type, log: {} }, c = +document.querySelector('[name=f-c]:checked').value; let v;
  if (!title) return fail('Give it a name.');
  const base = () => ({ c, pref: $('f-pref').value, where: $('f-where').value, sess: +$('f-sess').value });
  if (type === 'task') {
    const est = Math.round((+$('f-h').value * 60 + +$('f-m').value) / 15) * 15, due = $('f-due').value;
    if (!(est > 0)) return fail('Say how long it will take.');
    v = { ...base(), est, due, dueT: due && $('f-dueT').value, pri: +$('f-pri').value, done: old.done || false, wk: old.wk || homeWeek(due) };
  } else if (type === 'goal') {
    const u = $('f-unit').value, amount = u === 's' ? Math.round(+$('f-amount').value) : +$('f-amount').value, period = $('f-period').value, from = $('f-from').value, to = $('f-to').value;
    if (!(amount > 0)) return fail('Set an amount above zero.');
    if (period === 'range' && !(from && to && from <= to)) return fail('The finish date needs to be on or after the start date.');
    v = { ...base(), amount, unit: u, period, from, to, pri: old.pri || 2, wk: old.wk || homeWeek() };
  } else {
    const d = $('f-date').value, s = $('f-s').value && unit($('f-s').value), e = $('f-e').value && unit($('f-e').value);
    if (!d || s === '' || e === '') return fail('Set a date, a start and an end.');
    if (e <= s) return fail('The end needs to be after the start.');
    v = { c, date: d, s, n: e - s, repeat: $('f-repeat').checked };
  }
  change(id ? `${title} updated` : `${title} added`, m => { if (!S.has('settings')) m.put('settings', DEFAULTS); m.put(id || uid(type[0]), { ...old, ...v, title }); if (id && week(W).miss?.some(x => x.id === id)) m.week(W, w => { w.miss = w.miss.filter(x => x.id !== id); }); });
  return true;
}
const shut = () => $('dlg').close();
$('dlg').addEventListener('close', () => dlg = null);
$('dlg').addEventListener('pointerdown', e => { if (e.target === $('dlg')) { const r = $('dlg').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut(); } });
$('form').addEventListener('submit', e => { e.preventDefault(); if (save()) shut(); });
$('form').addEventListener('change', syncForm);
$('form').addEventListener('input', () => { $('err').hidden = true; });
$('form').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !dlg) return; const { id } = dlg;
  if (b.dataset.swap) { const v = vals($('form')); openDlg(b.dataset.swap, null, { 'f-title': v['f-title'] }); return; }
  if (b.dataset.use) { shut(); placeAt(b.dataset.use, +b.dataset.at); return; }
  const act = {
    'f-close': shut, 'f-del': () => { shut(); remove(id); }, 'f-log': () => { shut(); logSession(id); }, 'f-plan': () => openDlg('plan', id),
    'f-later': () => { shut(); change('Moved to next week', m => { const to = add(W < thisWeek() ? thisWeek() : W, 7); freeUp(m, id); m.put(id, { ...S.get(id), wk: to }); }); },
    'b-done': () => { shut(); tickBlock(id); }, 'b-later': () => { shut(); doLater(id); }, 'b-long': () => { shut(); longer(id); },
    'b-del': () => { shut(); change('Session removed', m => m.week(W, w => { w.blocks = w.blocks.filter(x => x.i !== id); }), { still: true }); },
    'b-edit': () => { const r = findB(id)[1].ref; openDlg(S.get(r).k, r); }
  }[b.id]; if (act) act();
});

/* ---------- example week, only when asked for ---------- */
function demo() {
  pickWeek(); const w0 = W, t = (title, est, day, o) => ({ k: 'task', title, est, due: day == null ? '' : add(w0, day), dueT: '', pri: 2, sess: 90, where: 'work', pref: 'any', wk: w0, log: {}, done: false, ...o });
  const g = (title, amount, u, sess, o) => ({ k: 'goal', title, amount, unit: u, sess, period: 'week', from: '', to: '', where: 'work', pref: 'any', pri: 2, wk: w0, log: {}, ...o });
  view = 'week';
  change('Example week added. Change anything, or undo to remove it.', m => {
    m.put('settings', { ...opts(), at: Date.now() });
    [t('Write project report', 300, 3, { c: 1, pri: 3, dueT: '17:00' }), t('Prepare presentation', 180, 4, { c: 1 }), t('Submit expenses', 30, 1, { c: 1 }), t('Read course chapter', 240, 11, { c: 0 }), t('Tidy shared folder', 90, null, { c: 5, pri: 1 }), t('Reply to landlord', 45, 2, { c: 4 })].forEach(x => m.put(uid('t'), x));
    [g('Exercise', 3, 's', 45, { c: 3, where: 'free', pref: 'eve' }), g('Language practice', 2.5, 'h', 30, { c: 0 }), g('Portfolio site', 10, 'h', 60, { c: 2, period: 'range', from: w0, to: add(w0, 27) })].forEach(x => m.put(uid('g'), x));
    m.put(uid('e'), { k: 'event', title: 'Dentist', c: 3, date: add(w0, 2), s: 44, n: 4, repeat: false });
    m.put(uid('e'), { k: 'event', title: 'Team call', c: 1, date: w0, s: 40, n: 2, repeat: true });
    applyPlan(m, W, compute(W, false));
  }, { still: true });
}

/* ---------- wiring ---------- */
$('quick').addEventListener('submit', quickAdd); $('q').addEventListener('input', preview);
$('q').addEventListener('keydown', e => { if (e.key === 'Escape') { $('q').value = ''; preview(); $('q').blur(); } });
$('qa').addEventListener('change', e => { qc = +e.target.value; preview(); });
$('pvmore').onclick = () => { const p = readQ(), it = toItem(p), v = p.kind === 'task' ? { 'f-h': Math.floor(it.est / 60), 'f-m': it.est % 60, 'f-due': it.due, 'f-dueT': it.dueT, 'f-pri': it.pri } : p.kind === 'goal' ? { 'f-amount': it.amount, 'f-unit': it.unit, 'f-sess': it.sess, 'f-period': it.period, ...(it.to ? { 'f-from': it.from, 'f-to': it.to } : {}), 'f-where': it.where, 'f-pref': it.pref } : { 'f-date': it.date, 'f-s': clock(it.s), 'f-e': clock(Math.min(95, it.s + it.n)), 'f-repeat': it.repeat }; $('q').value = ''; preview(); openDlg(p.kind, null, { ...v, 'f-title': p.title, ['f-c' + p.c]: true }); };
$('prev').onclick = () => go(add(W, -7)); $('next').onclick = () => go(add(W, 7)); $('this').onclick = () => go(thisWeek());
$('auto').onclick = () => autoschedule(false); $('fix').onclick = () => autoschedule(health(W)?.planned); $('undo').onclick = $('tu').onclick = undo;
$('clear').onclick = () => change('Plan cleared. Finished and pinned sessions stay.', m => m.week(W, w => { w.blocks = w.blocks.filter(b => b.done || b.pin); w.miss = []; delete w.at; }), { still: true });
$('ics').onclick = ics; $('fullb').onclick = () => { full = !full; keepLocal('wp-full', full ? '1' : '0'); render(); };
$('w-save').onclick = () => saveHours('w'); $('h-save').onclick = () => saveHours('h'); $('w-demo').onclick = demo; $('backup').onclick = backup; $('restoreb').onclick = () => $('restore').click();
document.addEventListener('click', e => {
  document.querySelectorAll('details.menu[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('.menu button')) d.open = false; });
  if (e.target.closest('#cdet summary')) carryOpen = !carryOpen;
  const b = e.target.closest('button'); if (!b || skipClick || b.closest('dialog')) return; const d = b.dataset;
  if (d.view) setView(d.view); else if (d.eg) { $('q').value = d.eg; $('q').focus(); preview(); } else if (d.kind) { qk = d.kind; preview(); $('q').focus(); }
  else if (d.b) openDlg('block', d.b); else if (d.edit) openDlg(S.get(d.edit).k, d.edit); else if (d.finish) finish(d.finish); else if (d.log) logSession(d.log); else if (d.tick) tickBlock(d.tick); else if (d.later) doLater(d.later); else if (d.timer) timer(d.timer);
  else if (d.carry) carry([d.carry]); else if (d.drop) remove(d.drop); else if (b.id === 'carryall') carry(leftOver(W).map(t => t.id)); else if (d.day) { dayOn = +d.day; render(); }
  else if (b.id === 'usual') change('Back to usual hours', m => m.week(W, w => { delete w.avail; }));
});
addEventListener('keydown', e => {
  if (dlg || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === 'z') { e.preventDefault(); return undo(); }
  if (e.ctrlKey || e.metaKey || e.altKey || isNew()) return;
  if (k === 'n') { e.preventDefault(); $('q').focus(); } else if (k === 't') setView('today'); else if (k === 'w') setView('week'); else if (k === 'p') autoschedule(false);
});
const idle = () => !drag && !dlg && !sel && !/INPUT|SELECT/.test(document.activeElement?.tagName);
let wasWide = wide(), minute = 0; addEventListener('resize', () => { if (wide() !== wasWide) { wasWide = wide(); render(); } });
setInterval(() => { nowLine(); if (++minute % 5 === 0 && idle()) render(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && idle()) render(); });

/* A new version of the page reloads it: put the week, view and anything half typed back. */
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ W, view, scope, T, dlg, q: $('q').value, v: dlg ? vals($('form')) : null, w: $('w-up') ? vals($('wq')) : null }));
const boot = d => {
  if (d?.W) { W = d.W; picked = true; view = d.view === 'hours' ? 'settings' : d.view; scope = d.scope; T = d.T || null; if (d.q) $('q').value = d.q; }
  render(); preview();
  connect().then(() => { if (!d?.dlg && !d?.w) return; const t = setInterval(() => { if (ready) { clearInterval(t); if (d.w) fill(d.w); if (d.dlg) openDlg(d.dlg.type, d.dlg.id, d.v); } }, 200); });
};
hot?.ready ? hot.ready(boot) : boot(hot?.data);
}
