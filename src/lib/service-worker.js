// Shows reminders sent by /api/reminders while the app is closed. It caches nothing.
self.addEventListener('push', event => {
  const { title, ...options } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { ...options, icon: '/icon-192.png', lang: 'vi' }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // An open tab is only brought forward: navigating it could throw away a half-filled form.
    await (open ? open.focus() : self.clients.openWindow(event.notification.data?.url ?? '/dashboard'));
  })());
});
