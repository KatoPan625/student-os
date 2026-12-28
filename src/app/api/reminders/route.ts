import { createHash, timingSafeEqual } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { sendNotification, WebPushError } from 'web-push';
import { siteUrl } from '@/lib/auth';
import { isPushEndpoint, reminderNotification, type Reminder } from '@/lib/reminders';

export const maxDuration = 60;

/** web-push never settles when an answer breaks off half way, which would hold up every other reminder. */
const giveUp = async () => {
  await sleep(15000, undefined, { ref: false });
  throw new Error('No complete answer');
};
const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Called by the database function send_due_reminders, which decides what is due. The answer tells it which browsers no
 * longer exist (`gone`) and which reminders to try again (`failed`).
 */
export async function POST(request: Request) {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, REMINDER_SECRET: secret } = process.env;
  if (!publicKey || !privateKey || !secret) return new Response(null, { status: 503 });
  if (!timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))) {
    return new Response(null, { status: 401 });
  }
  const { reminders } = await request.json() as { reminders: Reminder[] };
  const vapidDetails = { subject: siteUrl(), publicKey, privateKey };
  const now = Date.now();
  const gone: string[] = [];
  const failed: string[] = [];
  await Promise.all(reminders.map(async ({ id, endpoint, p256dh, auth, ...reminder }) => {
    try {
      if (!isPushEndpoint(endpoint)) throw new Error('Not a push service');
      await Promise.race([giveUp(), sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(reminderNotification(reminder, now)), {
        vapidDetails,
        // A phone that is off until after the class or deadline should not get the reminder at all.
        TTL: Math.max(60, Math.round((Date.parse(reminder.at) - now) / 1000)),
        urgency: 'high',
        topic: reminder.item.replaceAll('-', ''),
        timeout: 10000,
      })]);
    } catch (error) {
      const status = error instanceof WebPushError ? error.statusCode : 0;
      if (status === 404 || status === 410) gone.push(id);
      else {
        failed.push(id);
        console.error('Reminder not sent:', status || (error instanceof Error ? error.message : error));
      }
    }
  }));
  return Response.json({ gone, failed });
}
