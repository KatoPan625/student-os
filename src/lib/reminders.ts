import { clock, dueLabel, formatMinutes } from './week.ts';

/** One notification for one browser, as posted by the database function send_due_reminders. */
export type Reminder = {
  id: string; endpoint: string; p256dh: string; auth: string;
  kind: 'class' | 'task'; item: string; at: string; subject: string; title: string | null; location: string | null;
};

/** The server sends a request to this address, so only the browsers' own push services are allowed (same rule as the table). */
export function isPushEndpoint(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 1000
    && /^https:\/\/(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)+(?:push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))\//.test(value);
}

/** What the service worker passes to showNotification. */
export function reminderNotification({ kind, item, at, subject, title, location }: Omit<Reminder, 'id' | 'endpoint' | 'p256dh' | 'auth'>, now: number) {
  const minutes = Math.max(1, Math.round((Date.parse(at) - now) / 60000));
  const left = `còn ${formatMinutes(minutes)}`;
  // Same tag for every reminder about one item: the later one replaces the earlier one, and still alerts.
  const shared = { tag: item, renotify: true };
  return kind === 'class'
    ? { ...shared, title: `${subject} lúc ${clock(at)}`, body: `${left[0].toUpperCase()}${left.slice(1)}.${location ? ` ${location}.` : ''}`, data: { url: '/dashboard' } }
    : { ...shared, title: title || 'Bài tập', body: `${subject}. Hạn ${dueLabel(at, now)}${minutes < 120 ? `, ${left}` : ''}.`, data: { url: '/tasks' } };
}
