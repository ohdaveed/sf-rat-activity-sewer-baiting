// The build puts VERSION, FILES (every hashed file) and ENTRY (its main script) above this. See vite.config.ts.
const PREFIX = 'offline-';
const CACHE = PREFIX + VERSION;
const PAGE = '/log';
const STORED_AT = 'x-stored-at';
/** The stored page opens for this long after the last signed-in visit. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** With a weak signal a page load can hang, so the stored page opens after this long. The home page gets longer, because it opens a different page instead. */
const LOG_WAIT_MS = 4000;
const HOME_WAIT_MS = 8000;

const NEEDS_SIGNAL = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No signal</title>
<body style="font:16px/1.5 system-ui;margin:2rem auto;max-width:30rem;padding:0 1rem"><h1>This page needs a signal</h1><p>Anything you saved is still on this device.</p><p><a href="${PAGE}">Log activity</a></p>`;
const EXPIRED = NEEDS_SIGNAL.replace(/<p>.*/s, '<p>It has been over 14 days since you opened the app with a signal. Connect and sign in to use it again. Anything you saved is still on this device.</p>');
const html = body => new Response(body, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** Keeps the page only if it is this build's signed-in page, never a sign-in page or another build's. */
async function store(response) {
  if (!response.ok || response.redirected || !(response.headers.get('content-type') ?? '').includes('text/html')) return false;
  const body = await response.text();
  if (!body.includes(ENTRY)) return false;
  await (await caches.open(CACHE)).put(PAGE, new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', [STORED_AT]: String(Date.now()) } }));
  return true;
}
const refresh = async () => store(await fetch(PAGE, { cache: 'no-store', headers: { accept: 'text/html' } }));

const storedPage = async () => (await caches.open(CACHE)).match(PAGE);
const isExpired = page => Date.now() - Number(page.headers.get(STORED_AT)) > MAX_AGE_MS;

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async file => {
    const kept = await caches.match(file, { ignoreVary: true });
    return kept ? cache.put(file, kept) : cache.add(file);
  }));
  // Last, so a stored page means all its files are here too.
  if (!(await refresh())) throw new Error('Could not store the log page.');
  await self.skipWaiting();
})()));

// Keeps one older build's files, for pages that are still open on it. A build with no stored page never finished installing.
self.addEventListener('activate', event => event.waitUntil((async () => {
  const older = [];
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    if (await (await caches.open(name)).match(PAGE)) older.push(name);
    else await caches.delete(name);
  }
  await Promise.all(older.slice(0, -1).map(name => caches.delete(name)));
  await self.clients.claim();
})()));

// The app asks for this on every signed-in load, which also restarts the 14 days.
self.addEventListener('message', event => {
  if (event.data === 'refresh') event.waitUntil(refresh().catch(() => {}));
});

async function openPage(event, url) {
  const loading = fetch(event.request);
  loading.catch(() => {});
  const isLog = url.pathname === PAGE;
  // An address with a query could hold something that doesn't belong in the plain page.
  if (isLog && !url.search) event.waitUntil(loading.then(response => store(response.clone())).catch(() => {}));
  const page = isLog || url.pathname === '/' ? await storedPage() : undefined;
  const usable = page && !isExpired(page);
  try {
    if (!usable) return await loading;
    let timer;
    const slow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('slow')), isLog ? LOG_WAIT_MS : HOME_WAIT_MS); });
    return await Promise.race([loading, slow]).finally(() => clearTimeout(timer));
  } catch {
    if (usable) return isLog ? page : Response.redirect(PAGE);
    return html(page ? EXPIRED : NEEDS_SIGNAL);
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Sign-in always goes straight to the network. Only its "no signal" screen comes from here.
    if (url.pathname.startsWith('/auth')) event.respondWith(fetch(request).catch(() => html(NEEDS_SIGNAL)));
    else if (!url.pathname.startsWith('/api')) event.respondWith(openPage(event, url));
  } else if (url.pathname.startsWith(ENTRY.slice(0, ENTRY.lastIndexOf('/') + 1))) {
    event.respondWith(caches.match(request, { ignoreVary: true }).then(file => file ?? fetch(request)));
  }
});
