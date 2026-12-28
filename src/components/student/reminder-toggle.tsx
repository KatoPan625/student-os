'use client';

import { useEffect, useState } from 'react';
import { reminderStatus, removeReminderDevice, saveReminderDevice } from '@/app/(student)/reminder-actions';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// Safari on iPhone and iPad (which calls itself a Mac) offers push only to an app opened from the home screen.
const needsInstall = () => /iP(?:hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const register = () => navigator.serviceWorker.register(new URL('../../lib/service-worker.js', import.meta.url), { scope: '/', updateViaCache: 'none' });
const currentSubscription = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();

/** One at a time in all tabs: another tab must not see a subscription that is not saved yet and take it for a foreign one. */
const alone = <T,>(work: () => Promise<T>) => navigator.locks.request('reminders', work);

/** Signing out must also stop this browser's reminders; the server drops the address when it next fails. */
export async function stopReminders() {
  if (supported()) await (await currentSubscription())?.unsubscribe();
}

/** A session can end, or another account sign in, without “Đăng xuất” on this browser; whatever it left must stop here. */
export async function dropForeignReminders() {
  if (!supported()) return;
  await alone(async () => {
    const subscription = await currentSubscription();
    if (subscription && !(await reminderStatus(subscription.endpoint)).on) await subscription.unsubscribe();
  });
}

/** Mounted each time the menu opens, so it always shows the browser's real state. */
export function ReminderToggle() {
  const [status, setStatus] = useState<{ key: string; on: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let current = true;
    (async () => {
      const subscription = supported() ? await currentSubscription() : null;
      const next = await reminderStatus(subscription?.endpoint);
      if (current) setStatus(next);
    })().catch(() => { if (current) setMessage('Chưa kiểm tra được nhắc lịch. Mở lại menu để thử lại.'); });
    return () => { current = false; };
  }, []);

  async function turnOn(key: string) {
    if (await Notification.requestPermission() !== 'granted') {
      setMessage('Trình duyệt đang chặn thông báo. Cho phép thông báo của trang này trong cài đặt trình duyệt rồi bật lại.');
      return;
    }
    const registration = await register();
    await navigator.serviceWorker.ready;
    const saved = await alone(async () => {
      // One left by another account on this browser would keep sending that account's reminders.
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const result = await saveReminderDevice(subscription.toJSON()).catch(() => null);
      if (!result?.ok) await subscription.unsubscribe();
      return result;
    });
    if (!saved?.ok) {
      setMessage(saved?.message ?? 'Mất kết nối. Chưa bật được nhắc lịch.');
      return;
    }
    setStatus({ key, on: true });
    setMessage('Đã bật nhắc lịch trên máy này.');
    await registration.showNotification('Đã bật nhắc lịch', { body: 'Nhắc lịch của Student OS sẽ hiện như thế này.', icon: '/icon-192.png', tag: 'reminders-on' });
  }

  async function turnOff(key: string) {
    const subscription = await currentSubscription();
    await subscription?.unsubscribe();
    setStatus({ key, on: false });
    setMessage('Đã tắt nhắc lịch trên máy này.');
    // Not needed for silence: the server also drops an address that no longer answers.
    await removeReminderDevice(subscription?.endpoint).catch(() => {});
  }

  async function run(change: (key: string) => Promise<void>, key: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await change(key);
    } catch {
      setMessage('Trình duyệt chưa đổi được nhắc lịch. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  if (status && !status.key) return null; // The server has no keys yet, so there is nothing the student can do.
  return (
    <section className="reminders" aria-label="Nhắc lịch" aria-busy={busy || (!status && !message)}>
      {status && (supported() ? (
        <>
          <button type="button" className="btn" aria-disabled={busy} onClick={() => void run(status.on ? turnOff : turnOn, status.key)}>
            {status.on ? 'Tắt nhắc lịch trên máy này' : 'Bật nhắc lịch'}
          </button>
          <p>Báo trước buổi học 15 phút. Hạn nộp được báo lúc 19:00 tối hôm trước và khi còn 1 giờ. Đóng app vẫn nhận được; trên máy tính, trình duyệt phải đang chạy.</p>
        </>
      ) : (
        <p>{needsInstall()
          ? 'Để nhận nhắc lịch trên iPhone hoặc iPad: bấm Chia sẻ, chọn Thêm vào Màn hình chính, rồi mở Student OS từ đó.'
          : 'Trình duyệt này không nhận được nhắc lịch. Hãy dùng Chrome, Edge, Firefox hoặc Safari bản mới.'}</p>
      ))}
      <p role="status">{message}</p>
    </section>
  );
}
