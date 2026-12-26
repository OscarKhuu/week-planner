/* Week planner: state, saving, screens. The planning itself is in schedule.js. */
{
const $ = id => document.getElementById(id), { DAY, WEEK, capacity, share, plan } = Scheduler;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const COLOURS = ['Coral', 'Yellow', 'Blue', 'Mint', 'Pink', 'Sand'];

/* ---------- dates: ISO strings in local time ---------- */
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, 0) + '-' + String(d.getDate()).padStart(2, 0);
const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const add = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = s => (date(s).getDay() + 6) % 7;
const monday = s => add(s, -dow(s));
const today = () => iso(new Date());
const thisWeek = () => monday(today());
const short = (s, wd) => date(s).toLocaleDateString('en-GB', { weekday: wd ? 'short' : undefined, day: 'numeric', month: 'short' });
const clock = u => String(Math.floor(u / 4)).padStart(2, 0) + ':' + String(u % 4 * 15).padStart(2, 0);
const unit = t => { const [h, m] = t.split(':').map(Number); return h * 4 + Math.round(m / 15); };
const dur = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return (h ? h + 'h' : '') + (h && r ? ' ' : '') + (r || !h ? r + 'm' : ''); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
/* first unit of week w that is still ahead of us */
const nowIn = w => { const t = thisWeek(); if (w > t) return 0; if (w < t) return WEEK; const n = new Date(); return dow(today()) * DAY + Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15); };

/* ---------- hours ---------- */
const hours = (days, runs) => DAYS.map((_, d) => { let s = ''; for (let i = 0; i < 48; i++) { const h = i / 2; s += h < 7 || h >= 23 ? 's' : days.includes(d) && runs.some(r => h >= r[0] && h < r[1]) ? 'w' : 'f'; } return s; });
const WD = [0, 1, 2, 3, 4], ALL = [0, 1, 2, 3, 4, 5, 6];
const PRESETS = [['Weekdays 9 to 5', WD, [[9, 12.5], [13.5, 17]]], ['Weekday mornings', WD, [[8, 12.5]]], ['Weekday evenings', WD, [[18, 22]]], ['Every day 10 to 6', ALL, [[10, 13], [14, 18]]]];
const DEFAULTS = { k: 'set', avail: hours(WD, PRESETS[0][2]), brk: 15, cap: 360, carry: false };

/* ---------- state and saving: one document per item ---------- */
const S = new Map(), dirty = new Set(), busy = new Set(), past = [];
let ready = false, col = null, local = false, W = thisWeek(), view = 'week', dayOn = dow(today()), scope = 'all', dlg = null, picked = false;
const LS = 'week-planner-v1';
const all = k => [...S].filter(([, d]) => d.k === k).map(([id, d]) => ({ id, ...d }));
const opts = () => ({ ...DEFAULTS, ...S.get('settings') });
const week = w => S.get('w-' + w) || { k: 'week', wk: w, blocks: [] };
const availOf = w => week(w).avail || opts().avail;
const copy = o => JSON.parse(JSON.stringify(o));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function note(t) { $('note').hidden = !t; $('notet').textContent = t || ''; }
function commit(ids) {
  if (local) { try { localStorage.setItem(LS, JSON.stringify([...S])); } catch { note('This browser is not letting the planner save. Your changes will be lost when you close it.'); } return; }
  ids.forEach(id => { dirty.add(id); push(id); });
}
async function push(id, again) {
  if (busy.has(id) || !dirty.has(id)) return;
  busy.add(id); dirty.delete(id);
  try { const v = S.get(id); await (v ? col.doc(id).set(copy(v)) : col.doc(id).delete()); if ($('notet').textContent.startsWith('Your last')) note(''); }
  catch (e) {
    if (e?.code === 'unavailable' && !again) { await new Promise(r => setTimeout(r, 800 + Math.random() * 800)); busy.delete(id); dirty.add(id); return push(id, true); }
    note(e?.code === 'invalid_argument' ? 'You can look around, but changes here are not being saved. Ask the owner for Contributor access.' : 'Your last change has not been saved. Check your connection and make it again.');
  }
  busy.delete(id); push(id);
}
/* Every change goes through here, so every change can be undone. */
function change(label, fn, quiet) {
  if (!ready) { toast('Still loading your plan. Try again in a moment.'); return; }
  const before = new Map(), keep = id => before.has(id) || before.set(id, S.has(id) ? copy(S.get(id)) : null);
  fn({
    put(id, d) { keep(id); const v = copy(d); delete v.id; S.set(id, v); },
    del(id) { keep(id); S.delete(id); },
    week(w, f) { const d = copy(week(w)); f(d); this.put('w-' + w, d); }
  });
  past.push(before); if (past.length > 60) past.shift();
  commit([...before.keys()]); render(); if (!quiet) toast(label, true);
}
function undo() {
  const b = past.pop(); if (!b) return;
  b.forEach((v, id) => v ? S.set(id, v) : S.delete(id));
  commit([...b.keys()]); render(); toast('Undone');
}
let tid; function toast(t, u) { $('tt').textContent = t; $('tu').hidden = !u; $('toast').hidden = false; clearTimeout(tid); tid = setTimeout(() => $('toast').hidden = true, u ? 8000 : 4000); }

async function connect() {
  const start = () => { ready = true; clearTimeout(slow); note(''); if (!picked) pickWeek(); render(); };
  const slow = setTimeout(() => note('Your saved plan is taking a while to load. Still trying.'), 10000);
  const useLocal = () => {
    local = true;
    try { JSON.parse(localStorage.getItem(LS) || '[]').forEach(([k, v]) => S.set(k, v)); } catch {}
    start(); if (window.claude) note('You are not signed in here, so this plan is kept in this browser only.');
  };
  if (!window.claude?.use) return useLocal();
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), me = db && user && await user.id();
  if (!me) return useLocal();
  col = db.collection('data/users/' + me);
  col.onSnapshot(q => {
    const seen = new Set();
    q.docs.forEach(d => { seen.add(d.id); if (!dirty.has(d.id) && !busy.has(d.id)) S.set(d.id, d.data()); });
    if (!q.metadata.fromCache) { [...S.keys()].forEach(id => { if (!seen.has(id) && !dirty.has(id) && !busy.has(id)) S.delete(id); }); if (!ready) return start(); }
    if (!drag) render();
  }, () => { clearTimeout(slow); ready = false; note('The connection to your saved plan was lost. Reload the page to keep editing.'); });
}
/* When this week has no work time left and nothing planned, open on next week. */
function pickWeek() {
  const n = nowIn(W);
  if (W === thisWeek() && capacity(availOf(W), n, WEEK, opts().cap, 'work') < 60 && !week(W).blocks.some(b => !b.done && b.s + b.n > n)) go(add(W, 7), true);
}

/* ---------- progress sums ---------- */
const weeks = () => all('week');
const logged = (id, w) => weeks().filter(x => !w || x.wk === w).reduce((a, x) => a + x.blocks.reduce((m, b) => m + (b.ref === id && b.done ? b.n * 15 : 0), 0), 0)
  + Object.entries(S.get(id)?.log || {}).reduce((a, [k, m]) => a + (!w || k === w ? m : 0), 0);
const upcoming = (id, w) => { const n = nowIn(w); return week(w).blocks.reduce((m, b) => m + (b.ref === id && !b.done && b.s + b.n > n ? b.n * 15 : 0), 0); };
const elsewhere = (id, w) => weeks().filter(x => x.wk !== w && x.wk >= thisWeek()).reduce((a, x) => a + upcoming(id, x.wk), 0);
function until(w, endWeek, endUnit, where) {
  let t = 0; const { cap } = opts();
  for (let x = w, i = 0; x <= endWeek && i < 80; x = add(x, 7), i++) t += capacity(availOf(x), nowIn(x), x === endWeek ? endUnit : WEEK, cap, where || 'work');
  return t;
}
const dueUnit = t => dow(t.due) * DAY + (t.dueT ? unit(t.dueT) : DAY);
const isLate = t => t.due && (t.due < today() || (t.due === today() && t.dueT && dueUnit(t) <= nowIn(thisWeek())));
/* What an item still needs in week w, and the job the scheduler should place. */
function status(it, w) {
  const n = nowIn(w), planned = upcoming(it.id, w), other = elsewhere(it.id, w), j = { id: it.id, sess: it.sess || 60, split: !!it.sess, where: it.where || 'work', pref: it.pref || 'any', pri: it.pri || 2 };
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
  const gap = Math.max(0, need - planned);
  // a weekly share drifts by a few minutes as the week goes on; that is not worth flagging
  return { total, got, need, planned, toPlace: need < total - got - other && gap < 45 && planned ? 0 : gap, job: j };
}
const carried = w => opts().carry && w >= thisWeek();
const tasksIn = w => all('task').filter(t => t.wk === w || (!t.done && t.wk < w && carried(w)) || (w < thisWeek() && week(w).blocks.some(b => b.ref === t.id)));
const still = t => Math.max(0, t.est - logged(t.id) - elsewhere(t.id, W));
/* tasks from earlier weeks; one that is fully planned in a week not yet over is left alone */
const leftOver = w => w < thisWeek() || carried(w) ? [] : all('task').filter(t => !t.done && t.wk < w && (t.wk < thisWeek() || still(t) > 0));
const goalsIn = w => all('goal').filter(g => g.period === 'range' ? g.from <= add(w, 6) && g.to >= w : g.wk <= w);
const eventsIn = w => all('event').filter(e => e.repeat ? monday(e.date) <= w : monday(e.date) === w).map(e => ({ ...e, u: dow(e.date) * DAY + e.s }));

/* ---------- autoschedule ---------- */
function autoschedule() {
  const n = nowIn(W);
  if (n >= WEEK) return toast('This week is over. Move to the current week to plan.');
  const items = [...tasksIn(W).filter(t => !t.done), ...goalsIn(W)];
  if (!items.length) { setView('todo'); return toast(leftOver(W).length ? 'Carry over your unfinished tasks or add new ones first.' : 'Add a task or goal first, then autoschedule.'); }
  const { cap, brk } = opts(), old = week(W);
  const keep = old.blocks.filter(b => b.done || (b.s + b.n > n && (b.pin || b.s < n)));
  const jobs = items.map(it => { const st = status(it, W); return { ...st.job, need: st.need - keep.reduce((m, b) => m + (b.ref === it.id && !b.done && b.s + b.n > n ? b.n * 15 : 0), 0) }; }).filter(j => j.need > 0);
  const r = plan({ avail: availOf(W), busy: eventsIn(W).map(e => ({ s: e.u, n: e.n })), blocks: keep, jobs, now: n, brk, cap });
  const placed = r.blocks.reduce((a, b) => a + b.n * 15, 0), short = r.miss.reduce((a, m) => a + m.min, 0);
  const msg = !jobs.length ? 'Nothing left to place this week.' : short ? `Planned ${dur(placed)}. ${dur(short)} did not fit.` : `Planned ${dur(placed)} in ${plural(r.blocks.length, 'session')}. Everything fits.`;
  change(msg, m => {
    m.week(W, w => { w.blocks = [...keep, ...r.blocks.map(b => ({ i: uid('b'), ...b, t: S.get(b.ref).title, c: S.get(b.ref).c }))]; w.miss = r.miss; w.at = Date.now(); });
    tasksIn(W).forEach(t => { if (!t.done && t.wk < W) m.put(t.id, { ...t, wk: W }); });
  });
  setView(short && innerWidth <= 1000 ? 'todo' : 'week');
}

/* ---------- actions ---------- */
const freeUp = (m, id) => { weeks().forEach(x => { const n = nowIn(x.wk); if (x.blocks.some(b => b.ref === id && !b.done && b.s + b.n > n)) m.week(x.wk, w => { w.blocks = w.blocks.filter(b => b.ref !== id || b.done || b.s + b.n <= n); }); }); };
function finish(id) {
  const t = S.get(id);
  change(t.done ? `${t.title} is back on the list` : `${t.title} finished`, m => { m.put(id, { ...t, done: !t.done }); if (!t.done) freeUp(m, id); });
}
function logSession(id) {
  const t = S.get(id), n = t.sess || 60;
  change(`Logged ${dur(n)} on ${t.title}`, m => { const log = { ...t.log }; log[W] = (log[W] || 0) + n; const v = { ...t, log }; m.put(id, v); });
}
function remove(id) {
  change(`${S.get(id).title} deleted`, m => { m.del(id); weeks().forEach(x => { if (x.blocks.some(b => b.ref === id && !b.done)) m.week(x.wk, w => { w.blocks = w.blocks.filter(b => b.ref !== id || b.done); }); }); });
}
const carry = ids => change(ids.length === 1 ? `${S.get(ids[0]).title} carried over` : `${ids.length} tasks carried over`, m => ids.forEach(id => m.put(id, { ...S.get(id), wk: W })));
function tickBlock(i, val) {
  const b = week(W).blocks.find(x => x.i === i);
  change(val ? `Session done: ${b.t}` : `Session not done: ${b.t}`, m => {
    m.week(W, w => { w.blocks.find(x => x.i === i).done = val; });
    const t = S.get(b.ref); if (t?.k !== 'task') return;
    const full = logged(b.ref) >= t.est;
    if (val && full && !t.done) { m.put(b.ref, { ...t, done: true }); freeUp(m, b.ref); } else if (!val && t.done && !full) m.put(b.ref, { ...t, done: false });
  });
}
const clash = (s, n, skip) => Math.floor(s / DAY) !== Math.floor((s + n - 1) / DAY) || week(W).blocks.some(b => b.i !== skip && s < b.s + b.n && b.s < s + n) || eventsIn(W).some(e => s < e.u + e.n && e.u < s + n);
function moveBlock(i, s, n, pin) {
  if (clash(s, n, i)) { toast('Something is already at that time.'); render(); return false; }
  change('Session moved. It will stay there.', m => m.week(W, w => Object.assign(w.blocks.find(b => b.i === i), { s, n, pin }))); return true;
}

/* ---------- screens ---------- */
const TICK = '<svg width="15" height="15" viewBox="0 0 24 24"><path d="M4 13l5 5L20 6"/></svg>', PLUS = '<svg width="15" height="15" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
const PIN = '<svg width="13" height="13" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function go(w, quiet) { W = w; picked = true; dayOn = w === thisWeek() ? dow(today()) : 0; if (!quiet) render(); }
function setView(v) { view = v; render(); }

function render() {
  const f = document.activeElement?.id, n = nowIn(W), blocks = week(W).blocks, items = [...tasksIn(W), ...goalsIn(W)], st = new Map(items.map(i => [i.id, status(i, W)]));
  document.body.dataset.view = view;
  ['week', 'todo', 'hours'].forEach(v => $('v-' + v).setAttribute('aria-pressed', v === view || (v === 'week' && view === 'todo' && innerWidth > 1000)));
  $('hours').hidden = view !== 'hours'; $('week').hidden = $('side').hidden = view === 'hours';
  const e = add(W, 6), sm = date(W).getMonth() === date(e).getMonth();
  $('range').textContent = (sm ? date(W).getDate() : short(W)) + ' – ' + short(e);
  const off = Math.round((date(W) - date(thisWeek())) / 6048e5);
  $('today').disabled = off === 0;
  const avail = availOf(W), o = opts(), left = capacity(avail, n, WEEK, o.cap, 'work');
  const plannedAll = blocks.reduce((a, b) => a + b.n * 15, 0), doneAll = blocks.reduce((a, b) => a + (b.done ? b.n * 15 : 0), 0), toPlace = [...st.values()].reduce((a, s) => a + s.toPlace, 0);
  if (ready) $('sum').innerHTML = n >= WEEK ? `<b>${dur(doneAll)}</b> done of ${dur(plannedAll)} planned`
    : `${off === 1 ? 'Next week. ' : ''}<b>${dur(plannedAll)}</b> planned, <b>${dur(doneAll)}</b> done${toPlace ? `, <b>${dur(toPlace)}</b> still to place` : ''}. ${dur(left)} of work time ${off === 0 ? 'left' : 'available'}.`;
  $('auto').disabled = n >= WEEK; $('undo').disabled = !past.length; $('clear').disabled = !blocks.some(b => !b.done && !b.pin);
  $('v-todo').textContent = 'To do' + (items.filter(i => !i.done).length ? ` (${items.filter(i => !i.done).length})` : '');
  side(items, st, n); if (view === 'hours') painter(); else calendar(n, avail);
  if (f && $(f) && document.activeElement !== $(f)) $(f).focus({ preventScroll: true });
}

function side(items, st, n) {
  $('start').hidden = !ready || all('task').length + all('goal').length + all('event').length > 0;
  const WHY = { cap: `It would go over your ${dur(opts().cap)} daily limit.`, due: 'There is not enough usable time before it is due.', long: 'No single gap is long enough. Try shorter sessions.', full: 'There is no usable gap left this week.' };
  const miss = (week(W).miss || []).filter(m => st.get(m.id)?.toPlace > 0);
  $('miss').hidden = !miss.length;
  $('miss').innerHTML = `<h2>Did not fit</h2><ul>${miss.map(m => `<li><strong>${esc(S.get(m.id).title)}</strong> <span class="late">${dur(Math.min(m.min, st.get(m.id).toPlace))} short</span><span class="sub">${WHY[m.why] || ''}</span></li>`).join('')}</ul>`;
  const lo = leftOver(W);
  $('carry').hidden = !lo.length;
  $('carry').innerHTML = `<h2>Unfinished from earlier weeks</h2><button id="carryall" style="margin-top:8px">Carry over ${lo.length > 1 ? 'all ' + lo.length : 'to this week'}</button><ul>${lo.map(t => `<li><strong>${esc(t.title)}</strong><span class="sub">${dur(still(t))} of ${dur(t.est)} left${t.due ? `, <span class="${isLate(t) ? 'late' : ''}">${isLate(t) ? 'was due' : 'due'} ${short(t.due, 1)}</span>` : ''}</span><div class="row">${lo.length > 1 ? `<button class="text" data-carry="${esc(t.id)}">Carry over</button>` : ''}<button class="text" data-finish="${esc(t.id)}">Finished it</button><button class="text" data-drop="${esc(t.id)}">Drop</button></div></li>`).join('')}</ul>`;
  const row = it => {
    const s = st.get(it.id), goal = it.k === 'goal', id = esc(it.id), amt = m => goal && it.unit === 's' ? +(m / it.sess).toFixed(1) : dur(m);
    const bits = [];
    if (it.done) bits.push('Finished'); else {
      bits.push(goal ? `${amt(s.got)} of ${amt(s.total)}${it.unit === 's' ? ' sessions' : ''}` : s.got ? `${dur(s.got)} of ${dur(s.total)}` : dur(s.total));
      if (goal) bits.push(it.period === 'range' ? `by ${short(it.to, 1)}` : 'every week');
      if (it.due) bits.push(`<span class="${isLate(it) ? 'late' : ''}">${isLate(it) ? 'overdue, ' : 'due '}${short(it.due, 1)}${it.dueT ? ' ' + esc(it.dueT) : ''}</span>`);
      if (it.pri === 3) bits.push('high priority');
      if (s.toPlace) bits.push(`<span class="late">${dur(s.toPlace)} to place</span>`); else if (s.planned) bits.push(`${dur(s.planned)} planned`);
    }
    const pc = m => Math.min(100, 100 * m / (s.total || 1));
    return `<li class="it ${it.k} c${+it.c || 0} ${it.done ? 'done' : ''}"><button class="tick" id="k-${id}" data-${goal ? 'log' : 'finish'}="${id}" aria-label="${goal ? 'Log one session of' : it.done ? 'Reopen' : 'Finish'} ${esc(it.title)}"><i>${goal ? PLUS : TICK}</i></button>
      <button class="open" id="o-${id}" data-edit="${id}"><strong>${esc(it.title)}</strong><small>${bits.join(' · ')}</small>${it.done ? '' : `<span class="bar"><i style="width:${pc(s.got)}%"></i><i style="width:${Math.min(100 - pc(s.got), pc(s.planned))}%"></i></span>`}</button></li>`;
  };
  const key = t => (t.done ? '2' : '1') + (t.due || '9999') + (t.dueT || '99') + (9 - t.pri);
  const none = t => `<li class="sub" style="padding:8px 0;border-top:1.5px solid var(--line)">${t}</li>`;
  $('tasks').innerHTML = items.filter(i => i.k === 'task').sort((a, b) => key(a) < key(b) ? -1 : 1).map(row).join('') || none('Things with a length, and a due date if they have one.');
  $('goals').innerHTML = items.filter(i => i.k === 'goal').map(row).join('') || none('An amount to reach, in sessions or hours, with no set day.');
  $('events').innerHTML = eventsIn(W).sort((a, b) => a.u - b.u).map(e => `<li class="it"><button class="open" id="o-${esc(e.id)}" data-edit="${esc(e.id)}"><strong>${esc(e.title)}</strong><small>${DAYS[Math.floor(e.u / DAY)]} ${clock(e.s)} to ${clock(e.s + e.n)}${e.repeat ? ' · every week' : ''}</small></button></li>`).join('') || none('Things already in the diary. Sessions are planned around them.');
}

let R0 = 0, R1 = DAY;
function calendar(n, avail) {
  const bl = week(W).blocks, ev = eventsIn(W), o = opts();
  R0 = DAY; R1 = 0;
  avail.forEach(a => { for (let i = 0; i < 48; i++) if (a[i] !== 's') { R0 = Math.min(R0, i * 2); R1 = Math.max(R1, i * 2 + 2); } });
  [...bl.map(b => [b.s % DAY, b.n]), ...ev.map(e => [e.s, e.n])].forEach(([s, k]) => { R0 = Math.min(R0, s); R1 = Math.max(R1, s + k); });
  if (R1 <= R0) { R0 = 28; R1 = 92; }
  R0 = Math.floor(R0 / 4) * 4; R1 = Math.ceil(R1 / 4) * 4;
  const y = u => `calc(${(u - R0) / 4}*var(--h))`, h = k => `calc(${k / 4}*var(--h))`, t0 = W === thisWeek() ? dow(today()) : -1;
  $('days').innerHTML = '<span></span>' + DAYS.map((d, i) => {
    const m = bl.filter(b => Math.floor(b.s / DAY) === i).reduce((a, b) => a + b.n * 15, 0), c = capacity(avail, i * DAY, (i + 1) * DAY, o.cap, 'work');
    return `<button id="d-${i}" data-day="${i}" class="${i === dayOn ? 'on' : ''} ${i === t0 ? 'now' : ''}" aria-label="${d} ${short(add(W, i))}, ${dur(m)} planned">${d.slice(0, 3)}<b>${date(add(W, i)).getDate()}</b><small>${m ? dur(m) : 'Clear'}</small><span class="bar"><i style="width:${Math.min(100, 100 * m / (c || m || 1))}%"></i></span></button>`;
  }).join('');
  let html = `<div class="time" style="height:${h(R1 - R0)}">`;
  for (let u = R0; u < R1; u += 4) html += `<span style="top:${y(u)}">${clock(u)}</span>`;
  html += '</div>';
  for (let d = 0; d < 7; d++) {
    html += `<div class="col ${d === dayOn ? 'on' : ''}" data-col="${d}" style="height:${h(R1 - R0)}">`;
    for (let u = R0; u < R1;) { const l = avail[d][Math.floor(u / 2)]; let v = u + 2; while (v < R1 && avail[d][Math.floor(v / 2)] === l) v += 2; if (l !== 'w') html += `<div class="z ${l}" style="top:${y(u)};height:${h(v - u)}">${v - u >= 8 ? (l === 'f' ? 'Free' : 'Sleep') : ''}</div>`; u = v; }
    ev.filter(e => Math.floor(e.u / DAY) === d).forEach(e => { html += `<button class="b ev ${e.n <= 3 ? 'one' : ''}" data-edit="${esc(e.id)}" style="top:${y(e.s)};height:calc(${h(e.n)} - 2px)"><span>${esc(e.title)}</span>${e.n > 3 ? `<small>${clock(e.s)}</small>` : ''}</button>`; });
    bl.filter(b => Math.floor(b.s / DAY) === d).forEach(b => {
      const it = S.get(b.ref), s = b.s % DAY, t = it?.title || b.t, gone = !b.done && b.s + b.n <= n;
      html += `<button class="b c${+(it?.c ?? b.c) || 0} ${it?.k === 'goal' ? 'goal' : ''} ${b.done ? 'ok' : gone ? 'missed' : ''} ${b.n <= 4 ? 'one' : b.n <= 6 ? 'pair' : ''}" id="b-${esc(b.i)}" data-b="${esc(b.i)}" style="top:${y(s)};height:calc(${h(b.n)} - 2px)" aria-label="${esc(t)}, ${DAYS[d]} ${clock(s)} to ${clock(s + b.n)}${b.done ? ', done' : gone ? ', missed' : ''}"><span>${b.done ? '✓ ' : ''}${esc(t)}</span>${b.n > 3 ? `<small>${clock(s)}${b.n > 5 ? `<i>–${clock(s + b.n)}</i>` : ''}</small>` : ''}${b.pin && b.n > 3 ? PIN : ''}<em></em></button>`;
    });
    if (d === t0) html += '<div class="nl" id="nl"></div>';
    html += '</div>';
  }
  $('cal').innerHTML = html; nowLine();
}
function nowLine() { const l = $('nl'); if (!l) return; const d = new Date(), u = d.getHours() * 4 + d.getMinutes() / 15; l.hidden = u < R0 || u > R1; l.style.top = `calc(${(u - R0) / 4}*var(--h))`; }

/* ---------- drag on the calendar (mouse); touch uses the session dialog ---------- */
let drag = null, skipClick = false;
$('cal').addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-b]'); if (!el || e.button || e.pointerType === 'touch') return;
  const b = week(W).blocks.find(x => x.i === el.dataset.b); if (b.done) return;
  const H = el.parentElement.clientHeight / (R1 - R0);
  drag = { el, b, H, x: e.clientX, y: e.clientY, off: e.clientY - el.getBoundingClientRect().top, size: e.target.tagName === 'EM', on: false, s: b.s, n: b.n };
});
addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return; drag.on = true; drag.el.classList.add('drag'); }
  const { el, b, H } = drag;
  if (drag.size) { drag.n = Math.max(1, Math.min(R1 - b.s % DAY, b.n + Math.round((e.clientY - drag.y) / H))); el.style.height = drag.n * H - 2 + 'px'; return; }
  const c = [...document.querySelectorAll('.col')].find(c => { const r = c.getBoundingClientRect(); return r.width && e.clientX >= r.left && e.clientX < r.right; }) || el.parentElement;
  if (c !== el.parentElement) c.append(el);
  const s = Math.max(0, Math.min(R1 - R0 - b.n, Math.round((e.clientY - drag.off - c.getBoundingClientRect().top) / H)));
  drag.s = c.dataset.col * DAY + R0 + s; el.style.top = s * H + 'px';
});
addEventListener('pointerup', () => { const d = drag; drag = null; if (!d?.on) return; skipClick = true; setTimeout(() => skipClick = false); if (d.s === d.b.s && d.n === d.b.n) render(); else moveBlock(d.b.i, d.s, d.n, true); });
addEventListener('pointercancel', () => { if (drag) { drag = null; render(); } });
$('cal').addEventListener('click', e => {
  if (skipClick) return;
  const b = e.target.closest('[data-b]'); if (b) return openDlg('block', b.dataset.b);
  const c = e.target.closest('.col'); if (!c || e.target.closest('.b')) return;
  const u = R0 + Math.floor((e.clientY - c.getBoundingClientRect().top) / c.clientHeight * (R1 - R0) / 2) * 2;
  openDlg('event', null, { 'f-date': add(W, +c.dataset.col), 'f-s': clock(u), 'f-e': clock(Math.min(95, u + 4)) });
});

/* ---------- hours editor ---------- */
let sel = null;
const editing = () => scope === 'one' ? availOf(W) : opts().avail;
function painter() {
  $('scope').value = scope; const own = !!week(W).avail, o = opts();
  $('scopenote').innerHTML = scope === 'one' ? `Changing the week of ${short(W)} only.${own ? ' <button class="text" id="usual" style="min-height:0">Go back to usual hours</button>' : ''}` : own ? `The week of ${short(W)} has its own hours, so changes here show in other weeks.` : 'Pick a kind of time, then drag across the grid.';
  let h = '<span></span>' + DAYS.map(d => `<b>${d.slice(0, 3)}</b>`).join('') + '<div class="t">';
  for (let i = 1; i < 24; i++) h += `<span style="top:${i * 30}px">${String(i).padStart(2, 0)}:00</span>`;
  h += '</div>' + editing().map((a, d) => `<div class="g" data-g="${d}">${[...a].map(l => `<i class="p${l}"></i>`).join('')}</div>`).join('');
  $('paint').innerHTML = h; $('o-cap').value = o.cap; $('o-brk').value = o.brk; $('o-carry').checked = o.carry;
}
function setHours(label, fn) {
  const a = editing().map(x => [...x]); fn(a); const avail = a.map(x => x.join(''));
  change(label, m => scope === 'one' ? m.week(W, w => { w.avail = avail; }) : m.put('settings', { ...opts(), avail }));
}
const cell = e => { const gs = [...document.querySelectorAll('.g')], y = gs[0].getBoundingClientRect(); let d = gs.findIndex(g => e.clientX < g.getBoundingClientRect().right); if (d < 0) d = 6; return [d, Math.max(0, Math.min(47, Math.floor((e.clientY - y.top) / 15)))]; };
const span = ([a, b], [c, d]) => [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)];
$('paint').addEventListener('pointerdown', e => { if (!e.target.closest('.g') || e.button) return; const c = cell(e); sel = { a: c, b: c }; $('paint').setPointerCapture(e.pointerId); showSel(); });
$('paint').addEventListener('pointermove', e => { if (sel) { sel.b = cell(e); showSel(); } });
$('paint').addEventListener('pointercancel', () => { sel = null; painter(); });
$('paint').addEventListener('pointerup', () => {
  if (!sel) return; const [d0, d1, i0, i1] = span(sel.a, sel.b), l = document.querySelector('[name=brush]:checked').value; sel = null;
  setHours('Hours changed', a => { for (let d = d0; d <= d1; d++) for (let i = i0; i <= i1; i++) a[d][i] = l; });
});
function showSel() { const [d0, d1, i0, i1] = span(sel.a, sel.b); document.querySelectorAll('.g').forEach((g, d) => [...g.children].forEach((c, i) => c.classList.toggle('sel', d >= d0 && d <= d1 && i >= i0 && i <= i1))); }
const halves = [...Array(49)].map((_, i) => `<option value="${i}">${clock(i * 2)}</option>`);
$('r-days').innerHTML = [['Weekdays', WD], ['Weekend', [5, 6]], ['Every day', ALL], ...DAYS.map((d, i) => [d, [i]])].map(([t, v]) => `<option value="${v}">${t}</option>`).join('');
$('r-from').innerHTML = halves.slice(0, 48).join(''); $('r-to').innerHTML = halves.slice(1).join(''); $('r-from').value = 18; $('r-to').value = 34;
$('fill').addEventListener('submit', e => { e.preventDefault(); const f = +$('r-from').value, t = +$('r-to').value, l = $('r-kind').value; setHours('Hours changed', a => $('r-days').value.split(',').forEach(d => { for (let i = 0; i < 48; i++) if (f < t ? i >= f && i < t : i >= f || i < t) a[d][i] = l; })); });
$('presets').innerHTML = PRESETS.map((p, i) => `<button id="p-${i}" data-p="${i}">${p[0]}</button>`).join('');
$('presets').addEventListener('click', e => { const p = PRESETS[e.target.dataset.p]; if (p) setHours(p[0], a => hours(p[1], p[2]).forEach((x, d) => a[d] = [...x])); });
$('o-cap').innerHTML = [120, 180, 240, 300, 360, 420, 480, 600, 0].map(m => `<option value="${m}">${m ? m / 60 + ' hours' : 'No limit'}</option>`).join('');
$('scope').addEventListener('change', e => { scope = e.target.value; painter(); });
['cap', 'brk'].forEach(k => $('o-' + k).addEventListener('change', e => change('Rule changed. Autoschedule to use it.', m => m.put('settings', { ...opts(), [k]: +e.target.value }))));
$('o-carry').addEventListener('change', e => change(e.target.checked ? 'Unfinished tasks will carry over by themselves' : 'You will be asked before tasks carry over', m => m.put('settings', { ...opts(), carry: e.target.checked })));

/* ---------- dialogs ---------- */
const optl = (list, v) => list.map(([a, t]) => `<option value="${a}" ${String(a) === String(v) ? 'selected' : ''}>${t}</option>`).join('');
const SESS = [30, 45, 60, 75, 90, 120, 150, 180].map(m => [m, dur(m)]);
const field = (l, inner) => `<label class="f">${l}${inner}</label>`;
const common = it => `<div class="two">${field('Best time of day', `<select id="f-pref">${optl([['any', 'Any time'], ['am', 'Morning'], ['pm', 'Afternoon'], ['eve', 'Evening']], it.pref || 'any')}</select>`)}
  ${field('Plan it in', `<select id="f-where">${optl([['work', 'Work hours'], ['free', 'Free time'], ['any', 'Either']], it.where || 'work')}</select>`)}</div>`;
const swatch = it => `<div class="f">Colour<div class="sw">${COLOURS.map((c, i) => `<label class="c${i}"><input type="radio" name="f-c" id="f-c${i}" value="${i}" aria-label="${c}" ${i === (+it.c || 0) ? 'checked' : ''}></label>`).join('')}</div></div>`;
const FORMS = {
  task: it => `<div class="two">${field('Hours needed', `<input id="f-h" type="number" min="0" max="200" inputmode="numeric" value="${Math.floor((it.est ?? 60) / 60)}">`)}${field('Minutes', `<select id="f-m">${optl([[0, 0], [15, 15], [30, 30], [45, 45]], (it.est ?? 60) % 60)}</select>`)}</div>
    <div class="two">${field('Due date (optional)', `<input id="f-due" type="date" value="${esc(it.due)}">`)}${field('Due time (optional)', `<input id="f-dueT" type="time" step="900" value="${esc(it.dueT)}">`)}</div>
    <div class="two">${field('Longest session', `<select id="f-sess">${optl([...SESS, [0, 'Do it in one go']], it.sess ?? 90)}</select>`)}${field('Priority', `<select id="f-pri">${optl([[3, 'High'], [2, 'Normal'], [1, 'Low']], it.pri || 2)}</select>`)}</div>`,
  goal: it => `<div class="two">${field('Amount', `<input id="f-amount" type="number" min="0.5" step="0.5" max="500" inputmode="decimal" value="${+(it.amount ?? 3)}">`)}${field('Counted in', `<select id="f-unit">${optl([['s', 'Sessions'], ['h', 'Hours']], it.unit || 's')}</select>`)}</div>
    <div class="two">${field('Session length', `<select id="f-sess">${optl(SESS, it.sess ?? 60)}</select>`)}${field('Time frame', `<select id="f-period">${optl([['week', 'Every week'], ['range', 'Between two dates']], it.period || 'week')}</select>`)}</div>
    <div class="two" id="f-dates">${field('From', `<input id="f-from" type="date" value="${esc(it.from || (W > today() ? W : today()))}">`)}${field('Finish by', `<input id="f-to" type="date" value="${esc(it.to || add(W, 27))}">`)}</div>`,
  event: it => `${field('Date', `<input id="f-date" type="date" value="${esc(it.date || (W > today() ? W : today()))}">`)}
    <div class="two">${field('Starts', `<input id="f-s" type="time" step="900" value="${clock(it.s ?? 48)}">`)}${field('Ends', `<input id="f-e" type="time" step="900" value="${it.n ? clock(Math.min(95, it.s + it.n)) : '13:00'}">`)}</div>
    <label class="chk"><input type="checkbox" id="f-repeat" ${it.repeat ? 'checked' : ''}>Repeats every week</label>`
};
const NAMES = { task: 'task', goal: 'goal', event: 'fixed event' };
const vals = () => Object.fromEntries([...$('form').elements].filter(e => e.id && e.tagName !== 'BUTTON').map(e => [e.id, /checkbox|radio/.test(e.type) ? e.checked : e.value]));
function openDlg(type, id, preset) {
  let h;
  if (type === 'block') {
    const b = week(W).blocks.find(x => x.i === id); if (!b) return; const it = S.get(b.ref);
    h = `<h2 id="dt">${esc(it?.title || b.t)}</h2><button type="button" class="${b.done ? '' : 'main'}" id="b-done">${b.done ? 'Mark as not done' : 'Mark session done'}</button><hr>
      ${field('Day', `<select id="b-day">${optl(DAYS.map((d, i) => [i, d + ' ' + short(add(W, i))]), Math.floor(b.s / DAY))}</select>`)}
      <div class="two">${field('Starts', `<input id="b-s" type="time" step="900" value="${clock(b.s % DAY)}">`)}${field('Length', `<select id="b-n">${optl([...new Set([...Array(24)].map((_, i) => i + 1).concat(b.n))].map(n => [n, dur(n * 15)]), b.n)}</select>`)}</div>
      <label class="chk"><input type="checkbox" id="b-pin" ${b.pin ? 'checked' : ''}>Keep it here when I autoschedule</label><p class="err" id="err" role="alert" hidden></p>
      <div class="end"><button type="button" class="text" id="b-del">Remove</button>${it ? `<button type="button" class="text" id="b-edit">Edit ${NAMES[it.k]}</button>` : ''}<span style="flex:1"></span><button type="button" id="f-close">Cancel</button><button id="f-save">Save</button></div>`;
  } else {
    const it = id ? S.get(id) : { c: (all('task').length + all('goal').length) % 6 }; if (!it) return;
    h = `<h2 id="dt">${id ? 'Edit' : 'Add'} ${NAMES[type]}</h2>${field('Name', `<input id="f-title" autocomplete="off" maxlength="120" value="${esc(it.title)}">`)}${FORMS[type](it)}${type === 'event' ? '' : common(it) + swatch(it)}
      <p class="err" id="err" role="alert" hidden></p>${id && type !== 'event' ? `<hr><div class="row"><button type="button" class="text" id="f-log">Log ${dur(it.sess || 60)} done</button>${type === 'task' && !it.done ? '<button type="button" class="text" id="f-later">Move to next week</button>' : ''}</div>` : ''}
      <div class="end">${id ? '<button type="button" class="text" id="f-del">Delete</button><span style="flex:1"></span>' : ''}<button type="button" id="f-close">Cancel</button>${id || type === 'event' ? '' : '<button type="button" id="f-more">Save and add another</button>'}<button class="main" id="f-save">Save</button></div>`;
  }
  dlg = { type, id }; $('form').innerHTML = h;
  Object.entries(preset || {}).forEach(([k, v]) => { const e = $(k); if (e) if (v === !!v) e.checked = v; else e.value = v; });
  syncForm(); if (!$('dlg').open) $('dlg').showModal();
  if ($('f-title') && !id) $('f-title').focus();
}
function syncForm() { if ($('f-dates')) $('f-dates').hidden = $('f-period').value !== 'range'; }
const fail = t => { $('err').textContent = t; $('err').hidden = false; return false; };
function save() {
  if (!ready) return fail('Still loading your saved plan. Try again in a moment.');
  const { type, id } = dlg;
  if (type === 'block') {
    const b = week(W).blocks.find(x => x.i === id); if (!$('b-s').value) return fail('Give it a start time.');
    const s = $('b-day').value * DAY + unit($('b-s').value), n = +$('b-n').value, pin = $('b-pin').checked;
    if (clash(s, n, id)) return fail('Something is already at that time, or it runs past midnight.');
    change('Session updated', m => m.week(W, w => Object.assign(w.blocks.find(x => x.i === id), { s, n, pin: pin || s !== b.s }))); return true;
  }
  const title = $('f-title').value.trim(), old = id ? S.get(id) : { k: type, wk: W, log: {} }; let v;
  if (!title) return fail('Give it a name.');
  const base = () => ({ pref: $('f-pref').value, where: $('f-where').value, c: +document.querySelector('[name=f-c]:checked').value, sess: +$('f-sess').value });
  if (type === 'task') {
    const est = Math.round((+$('f-h').value * 60 + +$('f-m').value) / 15) * 15;
    if (!(est > 0)) return fail('Say how long it will take.');
    v = { ...base(), est, due: $('f-due').value, dueT: $('f-due').value && $('f-dueT').value, pri: +$('f-pri').value, done: old.done || false };
  } else if (type === 'goal') {
    const unitv = $('f-unit').value, amount = unitv === 's' ? Math.round(+$('f-amount').value) : +$('f-amount').value, period = $('f-period').value, from = $('f-from').value, to = $('f-to').value;
    if (!(amount > 0)) return fail('Set an amount above zero.');
    if (period === 'range' && !(from && to && from <= to)) return fail('The finish date needs to be on or after the start date.');
    v = { ...base(), amount, unit: unitv, period, from, to, pri: 2 };
  } else {
    const d = $('f-date').value, s = $('f-s').value && unit($('f-s').value), e = $('f-e').value && unit($('f-e').value);
    if (!d || s === '' || e === '') return fail('Set a date, a start and an end.');
    if (e <= s) return fail('The end needs to be after the start.');
    v = { date: d, s, n: e - s, repeat: $('f-repeat').checked };
  }
  const nid = id || uid(type[0]);
  change(id ? `${title} updated` : `${title} added`, m => {
    m.put(nid, { ...old, ...v, title });
    if (type !== 'event') return; // an event takes priority: unpinned sessions under it go back to be placed
    eventsIn(W).filter(x => x.id === nid).forEach(x => { if (week(W).blocks.some(b => !b.done && b.s < x.u + x.n && x.u < b.s + b.n)) m.week(W, w => { w.blocks = w.blocks.filter(b => b.done || b.s >= x.u + x.n || x.u >= b.s + b.n); }); });
  });
  return true;
}
const shut = () => { $('dlg').close(); };
$('dlg').addEventListener('close', () => dlg = null);
$('dlg').addEventListener('pointerdown', e => { if (e.target === $('dlg')) { const r = $('dlg').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut(); } });
$('form').addEventListener('submit', e => { e.preventDefault(); if (save()) shut(); });
$('form').addEventListener('change', syncForm);
$('form').addEventListener('input', () => { $('err').hidden = true; });
$('form').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !dlg) return; const { type, id } = dlg;
  const act = {
    'f-close': shut, 'f-more': () => { if (save()) openDlg(type); },
    'f-del': () => { shut(); remove(id); }, 'f-log': () => { shut(); logSession(id); },
    'f-later': () => { shut(); change('Moved to next week', m => { m.put(id, { ...S.get(id), wk: add(W, 7) }); if (week(W).blocks.some(x => x.ref === id && !x.done)) m.week(W, w => { w.blocks = w.blocks.filter(x => x.ref !== id || x.done); }); }); },
    'b-done': () => { const d = week(W).blocks.find(x => x.i === id)?.done; shut(); tickBlock(id, !d); },
    'b-del': () => { shut(); change('Session removed', m => m.week(W, w => { w.blocks = w.blocks.filter(x => x.i !== id); })); },
    'b-edit': () => { const r = week(W).blocks.find(x => x.i === id).ref; openDlg(S.get(r).k, r); }
  }[b.id]; if (act) act();
});

/* ---------- example week, only when asked for ---------- */
function demo() {
  const w0 = nowIn(W) >= WEEK ? thisWeek() : W, t = (title, est, day, o) => ({ k: 'task', title, est, due: day == null ? '' : add(w0, day), dueT: '', pri: 2, sess: 90, where: 'work', pref: 'any', wk: w0, log: {}, done: false, ...o });
  const g = (title, amount, u, sess, o) => ({ k: 'goal', title, amount, unit: u, sess, period: 'week', where: 'work', pref: 'any', pri: 2, wk: w0, log: {}, ...o });
  change('Example week added', m => {
    [t('Write project report', 300, 3, { c: 0, pri: 3, dueT: '17:00' }), t('Prepare presentation', 180, 4, { c: 1 }), t('Submit expenses', 30, 1, { c: 5 }), t('Read course chapter', 240, 11, { c: 2 }), t('Tidy shared folder', 90, null, { c: 4, pri: 1 }), t('Reply to landlord', 45, 2, { c: 3, wk: add(w0, -7) })].forEach(x => m.put(uid('t'), x));
    [g('Exercise', 3, 's', 45, { c: 3, where: 'free', pref: 'eve' }), g('Language practice', 2.5, 'h', 30, { c: 4 }), g('Portfolio site', 10, 'h', 60, { c: 2, period: 'range', from: w0, to: add(w0, 27) })].forEach(x => m.put(uid('g'), x));
    m.put(uid('e'), { k: 'event', title: 'Dentist', date: add(w0, 2), s: 44, n: 4, repeat: false });
    m.put(uid('e'), { k: 'event', title: 'Team call', date: w0, s: 40, n: 2, repeat: true });
  });
  if (innerWidth <= 1000) setView('todo');
}

/* ---------- wiring ---------- */
$('prev').onclick = () => go(add(W, -7)); $('next').onclick = () => go(add(W, 7)); $('today').onclick = () => go(thisWeek());
$('auto').onclick = autoschedule; $('undo').onclick = $('tu').onclick = undo;
$('clear').onclick = () => change('Plan cleared. Finished and pinned sessions stay.', m => m.week(W, w => { w.blocks = w.blocks.filter(b => b.done || b.pin); w.miss = []; }));
$('s-hours').onclick = () => setView('hours'); $('s-demo').onclick = demo;
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || skipClick) return; const d = b.dataset;
  if (d.view) setView(d.view); else if (d.add) openDlg(d.add); else if (d.edit) openDlg(S.get(d.edit).k, d.edit); else if (d.finish) finish(d.finish); else if (d.log) logSession(d.log);
  else if (d.carry) carry([d.carry]); else if (d.drop) remove(d.drop); else if (b.id === 'carryall') carry(leftOver(W).map(t => t.id)); else if (d.day) { dayOn = +d.day; render(); }
  else if (b.id === 'usual') change('Back to usual hours', m => m.week(W, w => { delete w.avail; }));
});
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !dlg && !/INPUT|SELECT/.test(e.target.tagName)) { e.preventDefault(); undo(); } });
setInterval(() => { if (!drag && !dlg && !sel) nowLine(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !drag && !dlg && !sel) render(); });

/* A new version of the page reloads it: put the week, view and open form back. */
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ W, view, scope, dlg, v: dlg ? vals() : null }));
const boot = d => {
  if (d?.W) { W = d.W; picked = true; view = d.view; scope = d.scope; }
  render();
  connect().then(() => { if (!d?.dlg) return; const t = setInterval(() => { if (ready) { clearInterval(t); openDlg(d.dlg.type, d.dlg.id, d.v); } }, 200); });
};
hot?.ready ? hot.ready(boot) : boot(hot?.data);
}
