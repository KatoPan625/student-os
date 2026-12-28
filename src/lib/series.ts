import { localDateKey, TIME_ZONE } from './study.ts';
import type { ClassSession } from './types.ts';

export type SeriesScope = 'following' | 'series';

const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
});

function slot(session: ClassSession) {
  const weekday = new Date(localDateKey(session.starts_at)).getUTCDay();
  return `${weekday} ${time.format(new Date(session.starts_at))} ${time.format(new Date(session.ends_at))}`;
}

export function seriesOf(anchor: ClassSession, sessions: ClassSession[]) {
  const key = slot(anchor);
  return sessions.filter(session => session.created_at === anchor.created_at &&
    session.subject_id === anchor.subject_id && slot(session) === key)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

export function pickSeries(anchor: ClassSession, sessions: ClassSession[], scope: SeriesScope) {
  const series = seriesOf(anchor, sessions);
  return scope === 'series' ? series : series.filter(s => Date.parse(s.starts_at) >= Date.parse(anchor.starts_at));
}
