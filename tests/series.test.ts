import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSeries, seriesOf } from '../src/lib/series.ts';
import type { ClassSession } from '../src/lib/types.ts';

function session(day: number): ClassSession {
  return {
    id: String(day), user_id: 'me', subject_id: 'math', location: null,
    created_at: '2026-09-01T00:00:00.123456Z',
    starts_at: `2026-10-${day}T16:30Z`, ends_at: `2026-10-${day}T17:30Z`,
  };
}

test('weekly sessions spanning midnight are sorted and following includes the anchor', () => {
  const [first, middle, last] = [10, 17, 24].map(session);
  const rows = [last, first, middle];
  assert.deepEqual(pickSeries(middle, rows, 'following'), [middle, last]);
  assert.deepEqual(pickSeries(middle, rows, 'series'), [first, middle, last]);
  assert.deepEqual(rows, [last, first, middle]);
  assert.deepEqual(seriesOf(first, [first]), [first]);
});

test('excludes edited times, other weekdays, subjects and inserts', () => {
  const anchor = session(10);
  const next = session(17);
  assert.deepEqual(seriesOf(anchor, [
    anchor, session(18), {...next, subject_id:'english'},
    {...next, created_at:'2026-09-01T00:00:00.123457Z'},
    {...next, starts_at:'2026-10-17T16:45Z'},
    {...next, starts_at:'2026-10-17T16:30:01Z'},
    {...next, ends_at:'2026-10-17T18:00Z'},
    {...next, starts_at:'2026-10-17T01:00Z', ends_at:'2026-10-17T02:00Z'},
    {...next, starts_at:'2026-10-17T23:30+07:00', location:'B'},
  ]), [anchor, {...next, starts_at:'2026-10-17T23:30+07:00', location:'B'}]);
});

test('any anchor picks itself and only whole weeks away in its own batch', () => {
  const rows = [10, 11, 17, 18, 24].flatMap(day => [session(day), { ...session(day), id: day + 'e', subject_id: 'english' },
    { ...session(day), id: day + 'n', created_at: '2026-09-02T00:00:00Z' }, { ...session(day), id: day + 't', ends_at: `2026-10-${day}T18:00Z` }]);
  for (const anchor of rows) for (const scope of ['following', 'series'] as const) {
    const weeks = (s: ClassSession) => (Date.parse(s.starts_at) - Date.parse(anchor.starts_at)) / 604800000;
    const picked = pickSeries(anchor, rows, scope);
    assert.ok(picked.includes(anchor));
    assert.ok(picked.every(s => Number.isInteger(weeks(s)) && s.subject_id === anchor.subject_id && s.created_at === anchor.created_at
      && s.ends_at.slice(10) === anchor.ends_at.slice(10) && (scope === 'series' || weeks(s) >= 0)));
  }
});
