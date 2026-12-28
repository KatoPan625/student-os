import { localDateKey, toLocalInput, toUtc } from './study.ts';
import type { ClassSession, FocusSession, StudentData, Task } from './types.ts';

const DAY = 86400000;
export const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];
/** Monday is 0. Date keys are plain calendar dates, so UTC arithmetic on them is exact. */
const weekday = (key: string) => (new Date(key).getUTCDay() + 6) % 7;
const keyAt = (at: number) => new Date(at).toISOString().slice(0, 10);
const todayKey = (now: number) => localDateKey(new Date(now).toISOString());

export const clock = (iso: string) => toLocalInput(iso).slice(11);
export const shortDate = (key: string) => key.split('-').slice(1).reverse().map(Number).join('/');

export function dueLabel(iso: string, now: number): string {
  const key = localDateKey(iso);
  const days = (Date.parse(key) - Date.parse(todayKey(now))) / DAY;
  const near = new Map([[-1, 'hôm qua'], [0, 'hôm nay'], [1, 'ngày mai']]).get(days);
  const date = shortDate(key) + (Math.abs(days) > 180 ? `/${key.slice(0, 4)}` : '');
  return `${clock(iso)} ${near ?? (days > 1 && days < 7 ? `${WEEKDAYS[weekday(key)].replace('T', 't')} ${date}` : date)}`;
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} giờ`, (minutes % 60 || !hours) && `${minutes % 60} phút`].filter(Boolean).join(' ');
}

/** from/to are minutes since midnight; overlapping classes share the day side by side in lanes. */
export type WeekBlock = { session: ClassSession; from: number; to: number; lane: number; lanes: number; past: boolean };
export type WeekDay = { key: string; label: string; today: boolean; blocks: WeekBlock[]; due: Task[] };

function dayBlocks(sessions: ClassSession[], start: number, now: number): WeekBlock[] {
  const blocks = sessions.map(session => ({
    session, lane: 0, lanes: 1, past: Date.parse(session.ends_at) <= now,
    from: Math.max(0, (Date.parse(session.starts_at) - start) / 60000),
    to: Math.min(1440, (Date.parse(session.ends_at) - start) / 60000),
  })).filter(block => block.from < 1440 && block.to > 0).sort((a, b) => a.from - b.from);
  let group: WeekBlock[] = [];
  let groupEnd = 0;
  for (const block of blocks) {
    if (block.from >= groupEnd) group = [];
    const taken = group.filter(other => other.to > block.from).map(other => other.lane);
    while (taken.includes(block.lane)) block.lane++;
    group.push(block);
    groupEnd = Math.max(...group.map(other => other.to));
    const lanes = Math.max(...group.map(other => other.lane)) + 1;
    for (const other of group) other.lanes = lanes;
  }
  return blocks;
}

/** Monday-first Vietnam week, `offset` weeks away from the one containing `now`. */
export function buildWeek(data: Pick<StudentData, 'classSessions' | 'tasks'>, now: number, offset = 0) {
  const today = todayKey(now);
  const monday = Date.parse(today) + (offset * 7 - weekday(today)) * DAY;
  const days: WeekDay[] = WEEKDAYS.map((label, index) => {
    const key = keyAt(monday + index * DAY);
    return {
      key, label, today: key === today,
      blocks: dayBlocks(data.classSessions, Date.parse(toUtc(key + 'T00:00')), now),
      due: data.tasks.filter(task => localDateKey(task.due_at) === key).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)),
    };
  });
  const blocks = days.flatMap(day => day.blocks);
  const fromHour = Math.min(7, ...blocks.map(block => Math.floor(block.from / 60)));
  const toHour = Math.max(21, ...blocks.map(block => Math.ceil(block.to / 60)));

  const minute = (now - Date.parse(toUtc(today + 'T00:00'))) / 60000;
  const todayBlocks = days.find(day => day.today)?.blocks ?? [];
  const next = todayBlocks.find(block => block.from > minute);
  const inClass = todayBlocks.some(block => block.from <= minute && block.to > minute);
  // The note needs about an hour of empty grid below the current time.
  const free = todayBlocks.length && !inClass && (next?.from ?? toHour * 60) - minute >= 60
    ? next ? `trống tới ${clock(next.session.starts_at)}` : 'hết lớp hôm nay' : null;
  const visible = offset === 0 && minute >= fromHour * 60 && minute <= toHour * 60;
  return { days, fromHour, toHour, nowMinute: visible ? minute : null, free: visible ? free : null };
}

/** Focus minutes per Vietnam day, and how many days in a row up to today have some. */
export function focusStats(sessions: FocusSession[], now: number) {
  const byDay = new Map<string, number>();
  for (const session of sessions) {
    const key = localDateKey(session.started_at);
    byDay.set(key, (byDay.get(key) ?? 0) + session.minutes);
  }
  let day = Date.parse(todayKey(now));
  if (!byDay.has(keyAt(day))) day -= DAY; // Not having studied yet today does not break the streak.
  let streak = 0;
  for (; byDay.has(keyAt(day)); day -= DAY) streak++;
  return { byDay, streak };
}
