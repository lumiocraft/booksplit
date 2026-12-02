const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/plan.js');

const pagesOn = (r) => r.days.reduce((a, d) => a + d.pages, 0);

test('parse reads title, pages, effort and done', () => {
  const r = P.parse('Intro | 40\nHard book | 100 | 2 | 10\n# comment\n');
  assert.strictEqual(r.errors.length, 0);
  assert.deepStrictEqual(r.items.map(i => [i.title, i.pages, i.mult, i.done]), [['Intro', 40, 1, 0], ['Hard book', 100, 2, 10]]);
});

test('parse reports bad lines with line numbers', () => {
  const r = P.parse('ok | 10\nno pages\nx | 0\ny | 12.5\nz | 10 | 9\nw | 10 | 1 | 11\n | 5');
  assert.deepStrictEqual(r.errors.map(e => e.line), [2, 3, 4, 5, 6, 7]);
  assert.strictEqual(r.items.length, 1);
});

test('every page is scheduled exactly once, in order, with no gaps', () => {
  const { items } = P.parse('A | 37\nB | 50 | 1.5\nC | 13');
  const r = P.plan(items, { start: '2026-12-01', end: '2026-12-10' });
  assert.strictEqual(pagesOn(r), 100);
  const seen = {};
  r.days.forEach(d => d.tasks.forEach(k => { (seen[k.title] = seen[k.title] || []).push([k.from, k.to]); }));
  Object.keys(seen).forEach(t => {
    let expect = 1;
    seen[t].forEach(([f, to]) => { assert.strictEqual(f, expect); expect = to + 1; });
  });
  assert.strictEqual(seen.A.at(-1)[1], 37);
  assert.strictEqual(seen.B.at(-1)[1], 50);
  assert.strictEqual(seen.C.at(-1)[1], 13);
});

test('load is spread evenly, not dumped on the last day', () => {
  const { items } = P.parse('Book | 100');
  const r = P.plan(items, { start: '2026-12-01', end: '2026-12-10' });
  assert.strictEqual(r.days.length, 10);
  r.days.forEach(d => assert.strictEqual(d.pages, 10));
});

test('off weekdays and off dates are skipped', () => {
  const { items } = P.parse('Book | 40');
  // 2026-12-01 is a Tuesday. Skip weekends and Dec 3.
  const r = P.plan(items, { start: '2026-12-01', end: '2026-12-11', offDays: [0, 6], offDates: ['2026-12-03'] });
  const dates = r.days.map(d => d.date);
  assert.ok(!dates.includes('2026-12-03'));
  assert.ok(!dates.includes('2026-12-05') && !dates.includes('2026-12-06'));
  assert.strictEqual(pagesOn(r), 40);
  assert.strictEqual(r.studyDays, 8);
});

test('effort multiplier gives harder readings fewer pages per day', () => {
  const easy = P.plan(P.parse('E | 60').items, { start: '2026-12-01', end: '2026-12-06' });
  const hard = P.plan(P.parse('H | 60 | 3').items, { start: '2026-12-01', end: '2026-12-06' });
  assert.ok(easy.days[0].pages >= 10);
  assert.strictEqual(hard.days[0].pages, 10);
  assert.strictEqual(hard.totalEffort, 180);
});

test('pages already done are not planned again', () => {
  const r = P.plan(P.parse('Book | 50 | 1 | 30').items, { start: '2026-12-01', end: '2026-12-04' });
  assert.strictEqual(pagesOn(r), 20);
  assert.strictEqual(r.days[0].tasks[0].from, 31);
});

test('finished items give an empty plan, not an error', () => {
  const r = P.plan(P.parse('Book | 50 | 1 | 50').items, { start: '2026-12-01', end: '2026-12-04' });
  assert.strictEqual(r.days.length, 0);
  assert.strictEqual(r.warnings.length, 0);
});

test('a single day gets everything', () => {
  const r = P.plan(P.parse('Book | 50').items, { start: '2026-12-01', end: '2026-12-01' });
  assert.strictEqual(r.days.length, 1);
  assert.strictEqual(r.days[0].pages, 50);
});

test('no study days left is reported, not crashed', () => {
  const r = P.plan(P.parse('Book | 50').items, { start: '2026-12-05', end: '2026-12-06', offDays: [0, 6] });
  assert.strictEqual(r.days.length, 0);
  assert.strictEqual(r.unscheduled, 50);
  assert.ok(r.warnings[0].includes('No study days'));
});

test('daily limit warning appears only when exceeded', () => {
  const items = P.parse('Book | 100').items;
  assert.strictEqual(P.plan(items, { start: '2026-12-01', end: '2026-12-05', maxEffort: 30 }).warnings.length, 0);
  assert.strictEqual(P.plan(items, { start: '2026-12-01', end: '2026-12-02', maxEffort: 30 }).warnings.length, 1);
});

test('bad dates and ranges throw clear errors', () => {
  const items = P.parse('Book | 10').items;
  assert.throws(() => P.plan(items, { start: '2026-02-30', end: '2026-03-01' }), /Start date/);
  assert.throws(() => P.plan(items, { start: '2026-12-01', end: 'soon' }), /Deadline/);
  assert.throws(() => P.plan(items, { start: '2026-12-05', end: '2026-12-01' }), /before/);
});

test('far-future deadline is refused instead of hanging', () => {
  const items = P.parse('Book | 10').items;
  assert.throws(() => P.plan(items, { start: '2026-12-01', end: '9999-12-31' }), /longer than/);
  assert.throws(() => P.plan(items, { start: '2026-12-01', end: '2027-12-02' }), /longer than/);
  assert.doesNotThrow(() => P.plan(items, { start: '2026-12-01', end: '2027-11-30' }));
});

test('item limit is flagged', () => {
  const r = P.parse(Array.from({ length: 205 }, (_, i) => 'b' + i + ' | 5').join('\n'));
  assert.strictEqual(r.items.length, P.MAX_ITEMS);
  assert.strictEqual(r.errors.length, 1);
});

test('ics has one all-day event per day with escaped text', () => {
  const r = P.plan(P.parse('Smith, A; "Intro" | 6').items, { start: '2026-12-01', end: '2026-12-03' });
  const ics = P.toICS(r, '20261201T000000Z');
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261201'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20261202'));
  assert.ok(ics.includes('Smith\\, A\\; "Intro" p.1-2'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('ics without an explicit stamp writes a valid DTSTAMP', () => {
  const r = P.plan(P.parse('A | 4').items, { start: '2026-12-01', end: '2026-12-02' });
  const ics = P.toICS(r);
  const m = ics.match(/DTSTAMP:(\d{8}T\d{6}Z)/);
  assert.ok(m, 'DTSTAMP must be a UTC timestamp, got: ' + (ics.match(/DTSTAMP:.*/) || ['none'])[0]);
});
