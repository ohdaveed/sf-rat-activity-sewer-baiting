// The build puts VERSION, FILES (every hashed file) and ENTRY (its main script) above this. See vite.config.ts.
const PREFIX = 'offline-';
const CACHE = PREFIX + VERSION;
const PAGE = '/log';

const NEEDS_SIGNAL = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No signal</title>
<body style="font:16px/1.5 system-ui;margin:2rem auto;max-width:30rem;padding:0 1rem"><h1>This page needs a signal</h1><p>You can still log activity. It sends when you are back online.</p><p><a href="${PAGE}">Log activity</a></p>`;

/** True only for this build's signed-in page, never a sign-in page or another build's. */
const isThisPage = async response =>
  response.ok && !response.redirected && (response.headers.get('content-type') ?? '').includes('text/html') && (await response.clone().text()).includes(ENTRY);

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES);
  const page = await fetch(PAGE, { cache: 'no-store', headers: { accept: 'text/html' } });
  if (!(await isThisPage(page))) throw new Error('Could not store the log page.');
  await cache.put(PAGE, page);
})()));

// Runs once no page from the older build is open, so none of them loses its files.
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE);
  await Promise.all(old.map(name => caches.delete(name)));
})()));

const stored = async key => (await caches.open(CACHE)).match(key, { ignoreVary: true });

async function openPage(request, pathname) {
  try {
    const response = await fetch(request);
    // Keeps the stored page on the person who is signed in now.
    if (pathname === PAGE && await isThisPage(response)) await (await caches.open(CACHE)).put(PAGE, response.clone());
    return response;
  } catch (error) {
    if (pathname === '/') return Response.redirect(PAGE);
    const page = pathname === PAGE && await stored(PAGE);
    return page || new Response(NEEDS_SIGNAL, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin) return;
  if (FILES.includes(pathname)) event.respondWith(stored(pathname).then(file => file ?? fetch(request)));
  else if (request.mode === 'navigate' && !pathname.startsWith('/auth') && !pathname.startsWith('/api')) event.respondWith(openPage(request, pathname));
});
