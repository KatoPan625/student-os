'use server';
import { requireUser } from '@/lib/auth';
import { isPushEndpoint } from '@/lib/reminders';
import type { ActionState } from '@/lib/types';

/** `key` is empty until the server is set up for reminders; `on` means this browser gets the signed-in user's reminders. Throws when that cannot be told. */
export async function reminderStatus(endpoint: unknown): Promise<{ key: string; on: boolean }> {
  const { supabase, user } = await requireUser();
  const key = process.env.VAPID_PUBLIC_KEY ?? '';
  if (!isPushEndpoint(endpoint)) return { key, on: false };
  const { data, error } = await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint).eq('user_id', user.id).maybeSingle();
  if (error) throw new Error('Reminder status unavailable');
  return { key, on: Boolean(data) };
}

export async function saveReminderDevice(input: unknown): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const { endpoint, keys } = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (!isPushEndpoint(endpoint) || typeof keys?.p256dh !== 'string' || typeof keys.auth !== 'string') {
    return { ok: false, message: 'Trình duyệt này dùng dịch vụ thông báo chưa được hỗ trợ.' };
  }
  const failed = { ok: false, message: 'Chưa bật được nhắc lịch. Vui lòng thử lại.' };
  try {
    const { error } = await supabase.from('push_subscriptions').insert({ endpoint, p256dh: keys.p256dh, auth: keys.auth, user_id: user.id });
    return error ? failed : { ok: true, message: 'Đã bật nhắc lịch.' };
  } catch { return failed; }
}

export async function removeReminderDevice(endpoint: unknown): Promise<void> {
  const { supabase, user } = await requireUser();
  if (isPushEndpoint(endpoint)) await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', user.id);
}
