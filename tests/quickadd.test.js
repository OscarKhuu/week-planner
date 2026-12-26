const { parse } = require('../quickadd.js'), assert = require('assert');
const ctx = { today: '2026-12-26', now: 60 }; // a Saturday, 15:00
const cases = [
  ['Essay 3h by Friday', { kind: 'task', title: 'Essay', est: 180, due: '2027-01-01', dueT: '' }],
  ['Essay', { kind: 'task', title: 'Essay', est: 60, guess: true, due: '' }],
  ['write report 1h30 due tue 5pm !', { kind: 'task', title: 'Write report', est: 90, due: '2026-12-29', dueT: '17:00', pri: 3 }],
  ['Problem sheet 2.5 hours by 12 Jan #study', { kind: 'task', title: 'Problem sheet', est: 150, due: '2027-01-12', tag: 'study' }],
  ['Email landlord 20 min tomorrow', { kind: 'task', title: 'Email landlord', est: 30, due: '2026-12-27' }],
  ['Read chapters 3-5 2h by next friday', { kind: 'task', title: 'Read chapters 3-5', est: 120, due: '2027-01-01' }],
  ['Tax return 4h end of the month', { kind: 'task', title: 'Tax return', est: 240, due: '2026-12-31' }],
  ['Portfolio 6h in 2 weeks', { kind: 'task', title: 'Portfolio', est: 360, due: '2027-01-09' }],
  ['Pay rent by 28/12', { kind: 'task', title: 'Pay rent', due: '2026-12-28' }],
  ['SAT practice 1h', { kind: 'task', title: 'SAT practice', est: 60, due: '' }],
  ['March through the reading list 2h', { kind: 'task', title: 'March through the reading list', est: 120, due: '' }],
  ['Submit form by 5pm today', { kind: 'task', title: 'Submit form', due: '2026-12-26', dueT: '17:00' }],
  ['Gym 3x a week 45m', { kind: 'goal', title: 'Gym', unit: 's', amount: 3, sess: 45, period: 'week' }],
  ['Revise maths 5h a week', { kind: 'goal', title: 'Revise maths', unit: 'h', amount: 5, sess: 60, period: 'week' }],
  ['Meditate daily 15m', { kind: 'goal', title: 'Meditate', amount: 7, sess: 15 }],
  ['Driving practice 6 sessions by 20 jan', { kind: 'goal', title: 'Driving practice', amount: 6, period: 'range', from: '2026-12-26', to: '2027-01-20' }],
  ['Dentist Wednesday 2pm', { kind: 'event', title: 'Dentist', date: '2026-12-30', s: 56, n: 4, repeat: false }],
  ['Team call every Monday 10-11am', { kind: 'event', title: 'Team call', date: '2026-12-28', s: 40, n: 4, repeat: true }],
  ['Lunch with Sam tomorrow 12-1pm', { kind: 'event', title: 'Lunch with Sam', date: '2026-12-27', s: 48, n: 4 }],
  ['Lecture mon 11-1pm', { kind: 'event', title: 'Lecture', date: '2026-12-28', s: 44, n: 8 }],
  ['Interview 14:00-14:45 on 5 jan', { kind: 'event', title: 'Interview', date: '2027-01-05', s: 56, n: 3 }],
  ['Call mum at 7', { kind: 'event', title: 'Call mum', date: '2026-12-26', s: 76, n: 4 }],
  ['3h', { kind: 'task', title: '', est: 180 }]
];
for (const [text, want] of cases) { const got = parse(text, ctx); for (const k in want) assert.deepStrictEqual(got[k], want[k], `${text}: ${k} was ${JSON.stringify(got[k])}, wanted ${JSON.stringify(want[k])}`); }
assert.equal(parse('Gym 45m', ctx, 'goal').amount, 1); // forced to another kind
assert.equal(parse('Dentist Wed 2pm', ctx, 'task').due, '2026-12-30');
console.log(cases.length + ' typed lines ok');
