const test = require('node:test');
const assert = require('node:assert/strict');
const {
  todayWIB, minutesWIB, statusFromMinutes, addDays, monthRange, fmtMin, normalizeMonth, currentMonth
} = require('../src/utils/time');

test('tanggal dan jam memakai WIB (UTC+7)', () => {
  const siang = new Date('2026-11-19T17:30:00Z'); // 19 Nov 00:30 WIB
  assert.equal(todayWIB(siang), '2026-11-20');
  assert.equal(minutesWIB(new Date('2026-11-19T01:00:00Z')), 480); // 08:00 WIB
});

test('status masuk: sebelum 08:00 invalid, sampai 10:00 ok, lewat itu late', () => {
  assert.equal(statusFromMinutes(479), 'invalid');
  assert.equal(statusFromMinutes(480), 'ok');
  assert.equal(statusFromMinutes(600), 'ok');
  assert.equal(statusFromMinutes(601), 'late');
});

test('addDays aman lintas bulan dan tahun', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('monthRange menghasilkan rentang [start, end)', () => {
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-03-01' });
});

test('fmtMin dan normalizeMonth', () => {
  assert.equal(fmtMin(601), '10:01');
  assert.equal(normalizeMonth('2026-11 '), '2026-11');
  assert.equal(normalizeMonth('invalid'), currentMonth());
});
