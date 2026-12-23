// Replaces the offline worker when OPEN_OFFLINE is false in vite.config.ts. It removes itself and the stored pages.
// Entries waiting to send are kept: they live in IndexedDB, not in these caches.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter(name => name.startsWith('offline-')).map(name => caches.delete(name)));
  await self.registration.unregister();
})()));
