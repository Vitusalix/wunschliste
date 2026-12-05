// Run: node js/events.test.mjs
import assert from 'node:assert/strict';
import { eventNext, daysBetween, validDate, describe, sortEvents, parseDate, todayIso } from './events.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok  ${name}`);
}

test('next date, the same cases as the SQL test', () => {
  assert.equal(eventNext(29, 2, null, '2027-01-01'), '2027-02-28');
  assert.equal(eventNext(29, 2, null, '2028-01-01'), '2028-02-29');
  assert.equal(eventNext(24, 12, null, '2026-12-24'), '2026-12-24');
  assert.equal(eventNext(24, 12, null, '2026-12-25'), '2027-12-24');
  assert.equal(eventNext(24, 12, 2030, '2026-01-01'), '2030-12-24');
  assert.equal(eventNext(1, 1, 1990, '2026-12-31'), '2027-01-01');
});

test('days between, across a year and a summer time change', () => {
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(daysBetween('2026-12-02', '2026-12-24'), 22);
});

test('valid dates', () => {
  assert.ok(validDate(29, 2, null) && validDate(29, 2, 2024) && validDate(31, 12, 1990));
  assert.ok(!validDate(29, 2, 2023) && !validDate(31, 4, null) && !validDate(0, 1, null) && !validDate(1, 13, null));
  assert.ok(!validDate(1, 1, 1800) && !validDate(1.5, 1, null));
});

test('describe', () => {
  const ben = { title: 'Geburtstag', day: 24, month: 12, year: 1990, person_id: 'p' };
  assert.deepEqual(describe(ben, '2026-12-02'), { next: '2026-12-24', days: 22, when: 'in 22 Tagen', date: '24.12.', turns: 36 });
  assert.equal(describe(ben, '2026-12-24').when, 'heute');
  assert.equal(describe(ben, '2026-12-23').when, 'morgen');
  assert.equal(describe({ ...ben, person_id: null }, '2026-12-02').turns, null);
  assert.equal(describe({ ...ben, year: 2026 }, '2026-12-02').turns, null);
});

test('soonest first', () => {
  const list = [{ title: 'B', day: 1, month: 1 }, { title: 'A', day: 24, month: 12 }, { title: 'C', day: 3, month: 12 }];
  assert.deepEqual(sortEvents(list, '2026-12-02').map((e) => e.title), ['C', 'A', 'B']);
});

test('parse dates as people type them', () => {
  assert.deepEqual(parseDate('24.12.'), { day: 24, month: 12, year: null });
  assert.deepEqual(parseDate('3.5.1990'), { day: 3, month: 5, year: 1990 });
  assert.deepEqual(parseDate('29 2'), { day: 29, month: 2, year: null });
  assert.equal(parseDate('29.2.2023'), null);
  assert.equal(parseDate('morgen'), null);
  assert.match(todayIso(new Date(2026, 0, 5)), /^2026-01-05$/);
});

console.log(`${passed} passed`);
