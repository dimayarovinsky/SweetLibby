// Shows notifications. It stores nothing: no readings are kept on the phone.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data.json();
  } catch {
    /* shown as a plain message */
  }
  const at = new Date(d.t || Date.now()),
    time = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
  e.waitUntil(
    self.registration.showNotification(d.title || 'Glucose', {
      body: (d.body || 'Open the page to see more.').replace('{time}', time),
      icon: '/icon-180.png',
      tag: d.kind === 'test' ? 'test' : 'glucose',
      renotify: true,
      timestamp: +at,
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((w) => (w[0] ? w[0].focus() : self.clients.openWindow('/'))),
  );
});
