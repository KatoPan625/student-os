import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeek, dueLabel, focusStats, formatMinutes } from '../src/lib/week.ts';
import { inkOn, SUBJECT_COLORS } from '../src/lib/colors.ts';
import { toUtc } from '../src/lib/study.ts';

const now = Date.parse(toUtc('2026-12-28T10:15')); // Monday
const klass = (id: string, start: string, end: string) => ({ id, user_id: 'u', subject_id: 's', location: null, created_at: start, starts_at: toUtc(start), ends_at: toUtc(end) });
const task = (id: string, due: string) => ({ id, user_id: 'u', subject_id: 's', title: id, description: null, status: 'todo' as const, priority: 'normal' as const, created_at: due, due_at: toUtc(due) });
const focus = (day: string, minutes: number) => ({ id: day, user_id: 'u', subject_id: 's', created_at: day, minutes, started_at: toUtc(day) });

test('week runs Monday to Sunday in Vietnam time across the new year', () => {
  const week = buildWeek({ classSessions: [], tasks: [task('late', '2026-12-28T23:59'), task('early', '2026-12-28T00:00'), task('next', '2027-01-04T00:00')] }, now);
  assert.deepEqual(week.days.map(d => d.key), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(week.days[0].due.map(t => t.id), ['early', 'late']);
  assert.equal(week.days.findIndex(d => d.today), 0);
  assert.equal(buildWeek({ classSessions: [], tasks: [] }, Date.parse(toUtc('2027-01-03T23:30'))).days[0].key, '2026-12-28');
  const next = buildWeek({ classSessions: [], tasks: [] }, now, 1);
  assert.equal(next.days[0].key, '2027-01-04');
  assert.equal(next.nowMinute, null);
  assert.ok(next.days.every(d => !d.today));
});

test('overnight classes are split by day and stretch the visible hours', () => {
  const week = buildWeek({ classSessions: [klass('night', '2026-12-29T22:00', '2026-12-30T06:00')], tasks: [] }, now);
  assert.deepEqual(week.days[1].blocks.map(b => [b.from, b.to]), [[1320, 1440]]);
  assert.deepEqual(week.days[2].blocks.map(b => [b.from, b.to]), [[0, 360]]);
  assert.deepEqual([week.fromHour, week.toHour], [0, 24]);
});

test('overlapping classes get lanes, back-to-back classes do not', () => {
  const week = buildWeek({ classSessions: [
    klass('a', '2026-12-28T08:00', '2026-12-28T10:00'), klass('b', '2026-12-28T09:00', '2026-12-28T11:00'),
    klass('c', '2026-12-28T10:00', '2026-12-28T11:00'), klass('d', '2026-12-28T11:00', '2026-12-28T12:00'),
  ], tasks: [] }, now);
  assert.deepEqual(week.days[0].blocks.map(b => [b.session.id, b.lane, b.lanes]), [['a', 0, 2], ['b', 1, 2], ['c', 0, 2], ['d', 0, 1]]);
});

test('free-time note names the next class, the end of the day, or nothing', () => {
  const at = (...sessions: ReturnType<typeof klass>[]) => buildWeek({ classSessions: sessions, tasks: [] }, now).free;
  assert.equal(at(klass('a', '2026-12-28T13:00', '2026-12-28T15:00')), 'trống tới 13:00');
  assert.equal(at(klass('a', '2026-12-28T07:00', '2026-12-28T09:00')), 'hết lớp hôm nay');
  assert.equal(at(klass('a', '2026-12-28T10:00', '2026-12-28T11:00')), null);
  assert.equal(at(klass('a', '2026-12-28T10:30', '2026-12-28T11:00')), null);
  assert.equal(at(), null);
});

test('due labels read naturally and add the year only when far away', () => {
  assert.equal(dueLabel(toUtc('2026-12-28T23:00'), now), '23:00 hôm nay');
  assert.equal(dueLabel(toUtc('2026-12-27T17:00'), now), '17:00 hôm qua');
  assert.equal(dueLabel(toUtc('2026-12-30T23:59'), now), '23:59 thứ 4 30/12');
  assert.equal(dueLabel(toUtc('2027-01-03T08:00'), now), '08:00 CN 3/1');
  assert.equal(dueLabel(toUtc('2027-01-20T08:00'), now), '08:00 20/1');
  assert.equal(dueLabel(toUtc('2099-10-22T10:00'), now), '10:00 22/10/2099');
  assert.deepEqual([0, 25, 60, 135].map(formatMinutes), ['0 phút', '25 phút', '1 giờ', '2 giờ 15 phút']);
});

test('focus streak survives a day not started yet and stops at the first gap', () => {
  const stats = focusStats([focus('2026-12-27T23:50', 25), focus('2026-12-27T20:00', 50), focus('2026-12-26T00:10', 25), focus('2026-12-24T09:00', 25)], now);
  assert.equal(stats.streak, 2);
  assert.equal(stats.byDay.get('2026-12-27'), 75);
  assert.equal(focusStats([focus('2026-12-28T08:00', 25)], now).streak, 1);
  assert.equal(focusStats([focus('2026-12-26T08:00', 25)], now).streak, 0);
});

test('text on a subject color is always readable', () => {
  assert.ok(SUBJECT_COLORS.every(color => inkOn(color) === '#ffffff'));
  assert.equal(inkOn('#ffff00'), '#000000');
  assert.equal(inkOn('#ea580c'), '#000000');
  const luminance = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const hex = (...rgb: number[]) => '#' + rgb.map(c => c.toString(16).padStart(2, '0')).join('');
  const steps = Array.from({ length: 18 }, (_, i) => i * 15);
  for (const color of [...SUBJECT_COLORS, ...Array.from({ length: 256 }, (_, i) => hex(i, i, i)),
    ...steps.flatMap(r => steps.flatMap(g => steps.map(b => hex(r, g, b))))]) {
    const [dark, light] = [luminance(color), luminance(inkOn(color))].sort((a, b) => a - b);
    assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, color);
  }
});

test('three-way overlaps get three lanes and reuse a lane once it is free', () => {
  const week = buildWeek({ classSessions: [
    klass('d', '2026-12-28T11:00', '2026-12-28T13:00'), klass('c', '2026-12-28T10:00', '2026-12-28T12:00'),
    klass('b', '2026-12-28T09:00', '2026-12-28T12:00'), klass('a', '2026-12-28T08:00', '2026-12-28T11:00'),
    klass('e', '2026-12-28T13:00', '2026-12-28T14:00'),
  ], tasks: [] }, now);
  assert.deepEqual(week.days[0].blocks.map(b => [b.session.id, b.lane, b.lanes]),
    [['a', 0, 3], ['b', 1, 3], ['c', 2, 3], ['d', 0, 3], ['e', 0, 1]]);
});

test('sessions over 24 hours fill each day, and one ending at midnight stays on its day', () => {
  const spans = (start: string, end: string, offset = 0) => buildWeek({ classSessions: [klass('x', start, end)], tasks: [] }, now, offset)
    .days.map(d => d.blocks.map(b => [b.from, b.to]));
  assert.deepEqual(spans('2026-12-28T20:00', '2026-12-30T10:00'), [[[1200, 1440]], [[0, 1440]], [[0, 600]], [], [], [], []]);
  assert.deepEqual(spans('2026-12-28T22:00', '2026-12-29T00:00'), [[[1320, 1440]], [], [], [], [], [], []]);
  assert.deepEqual(spans('2027-01-03T22:00', '2027-01-04T06:00', 1), [[[0, 360]], [], [], [], [], [], []]);
});

test('now line shows only inside the visible hours of the current week', () => {
  const line = (at: string, offset = 0, ...sessions: ReturnType<typeof klass>[]) =>
    buildWeek({ classSessions: sessions, tasks: [] }, Date.parse(toUtc(at)), offset).nowMinute;
  assert.equal(line('2026-12-28T10:15'), 615);
  assert.equal(line('2026-12-28T06:59'), null);
  assert.equal(line('2026-12-28T21:01'), null);
  assert.equal(line('2026-12-28T06:30', 0, klass('a', '2026-12-31T06:00', '2026-12-31T08:00')), 390);
  assert.equal(line('2026-12-28T10:15', -1), null);
  assert.equal(buildWeek({ classSessions: [], tasks: [] }, now, -52).days[0].key, '2025-12-29');
});
