// Lets the app open at /log with no signal. src/lib/offline-open.ts registers it. Zite serves this file as it is.
// To turn it off, set ON to false and publish: phones then remove what they stored. Don't delete this file instead,
// because a missing worker leaves the old one running. Entries waiting to send are kept either way, in IndexedDB.
const ON = true;

const PREFIX = 'offline-';
const PAGE = '/log';
const FILES = '/_zite/immutable/';
/** The names of the build's own files, as they appear in its page, scripts and styles. */
const FILE_NAME = /(?:\.\/|_zite\/immutable\/)([\w.$-]+-[\w-]{8}\.(?:m?js|css|woff2?|png|jpe?g|svg|webp))/g;
const STORED_AT = 'x-stored-at';
/** The stored page opens for this long after the last signed-in visit. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** With a weak signal a page load can hang, so the stored page opens after this long. The home page would open a different page, so it waits until the network has clearly stopped answering. */
const LOG_WAIT_MS = 4000;
const HOME_WAIT_MS = 30000;

const NEEDS_SIGNAL = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No signal</title>
<body style="font:16px/1.5 system-ui;margin:2rem auto;max-width:30rem;padding:0 1rem"><h1>This page needs a signal</h1><p>Anything you saved is still on this device.</p><p><a href="${PAGE}">Log activity</a></p>`;
const EXPIRED = NEEDS_SIGNAL.replace(/<p>.*/s, '<p>It has been over 14 days since you opened the app with a signal. Connect and sign in to use it again. Anything you saved is still on this device.</p>');
const html = body => new Response(body, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });

const filesIn = text => [...new Set([...text.matchAll(FILE_NAME)].map(match => FILES + match[1]))];

/** Stores a file and every file it leads to. Any that's missing stops the whole thing, so a half-published build is never kept. */
async function storeFiles(cache, files) {
  const seen = new Set(files);
  const storeOne = async file => {
    let response = await caches.match(file, { ignoreVary: true });
    if (!response) {
      response = await fetch(file);
      if (!response.ok) throw new Error(`Could not store ${file}.`);
    }
    await cache.put(file, response.clone());
    if (!/\.(m?js|css)$/.test(file)) return;
    const more = filesIn(await response.text()).filter(name => !seen.has(name));
    more.forEach(name => seen.add(name));
    await Promise.all(more.map(storeOne));
  };
  await Promise.all(files.map(storeOne));
}

/** Every complete stored build, newest first. */
async function storedPages() {
  const pages = [];
  for (const name of await caches.keys()) {
    const page = name.startsWith(PREFIX) && await (await caches.open(name)).match(PAGE);
    if (page) pages.push({ name, page, storedAt: Number(page.headers.get(STORED_AT)) });
  }
  return pages.sort((a, b) => b.storedAt - a.storedAt);
}

/** Stores the signed-in page with its build's files. Never a sign-in page. */
async function store(response) {
  if (!response.ok || response.redirected || !(response.headers.get('content-type') ?? '').includes('text/html')) return false;
  const body = await response.text();
  const files = filesIn(body);
  if (!files.length) return false;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(files.sort().join()));
  const name = PREFIX + [...new Uint8Array(digest)].slice(0, 6).map(byte => byte.toString(16).padStart(2, '0')).join('');
  const cache = await caches.open(name);
  // The page goes in last, so a stored page means all its files are here too.
  if (!(await cache.match(PAGE))) await storeFiles(cache, files);
  await cache.put(PAGE, new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', [STORED_AT]: String(Date.now()) } }));
  // Keeps one older build, for pages that are still open on it.
  const keep = (await storedPages()).slice(0, 2).map(page => page.name);
  await Promise.all((await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== name && !keep.includes(key)).map(key => caches.delete(key)));
  return true;
}

let storing = Promise.resolve();
/** One at a time, so one can't clear away another's half-stored files. */
const storeNext = response => {
  const result = storing.then(() => store(response));
  storing = result.catch(() => {});
  return result;
};
const refresh = async () => storeNext(await fetch(PAGE, { cache: 'no-store', headers: { accept: 'text/html' } }));

async function openPage(event, url) {
  const loading = fetch(event.request);
  loading.catch(() => {});
  const isLog = url.pathname === PAGE;
  // An address with a query could hold something that doesn't belong in the plain page.
  if (isLog && !url.search) {
    // Copied right away, before the browser starts reading it.
    const copy = loading.then(response => response.clone());
    event.waitUntil(copy.then(storeNext).catch(() => {}));
  }
  const [stored] = isLog || url.pathname === '/' ? await storedPages() : [];
  const usable = stored && Date.now() - stored.storedAt <= MAX_AGE_MS;
  try {
    if (!usable) return await loading;
    let timer;
    const slow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('slow')), isLog ? LOG_WAIT_MS : HOME_WAIT_MS); });
    const response = await Promise.race([loading, slow]).finally(() => clearTimeout(timer));
    // The stored page can still save activity on the phone while the server is down.
    return isLog && response.status >= 500 ? stored.page : response;
  } catch {
    if (usable) return isLog ? stored.page : Response.redirect(PAGE);
    return html(stored ? EXPIRED : NEEDS_SIGNAL);
  }
}

self.addEventListener('install', event => event.waitUntil((async () => {
  if (ON && !(await refresh())) throw new Error('Could not store the log page.');
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  if (ON) return self.clients.claim();
  await Promise.all((await caches.keys()).filter(name => name.startsWith(PREFIX)).map(name => caches.delete(name)));
  await self.registration.unregister();
})()));

// The app asks for this on every signed-in load, which also restarts the 14 days.
self.addEventListener('message', event => {
  if (ON && event.data === 'refresh') event.waitUntil(refresh().catch(() => {}));
});

self.addEventListener('fetch', event => {
  if (!ON) return;
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Sign-in always goes straight to the network. Only its "no signal" screen comes from here.
    if (url.pathname.startsWith('/auth')) event.respondWith(fetch(request).catch(() => html(NEEDS_SIGNAL)));
    else if (!url.pathname.startsWith('/api')) event.respondWith(openPage(event, url));
  } else if (url.pathname.startsWith(FILES)) {
    event.respondWith(caches.match(request, { ignoreVary: true }).then(file => file ?? fetch(request)));
  }
});
