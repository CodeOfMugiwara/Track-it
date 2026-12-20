/*
 * Track-IT service worker.
 *
 * Strategy:
 *  - precache the complete app shell on install (HTML, CSS, JS, manifest, icons);
 *  - serve navigations from the shell cache so the app opens instantly offline;
 *  - on localhost, prefer live network with cache fallback so dev edits apply
 *    immediately while keeping offline support intact;
 *  - MIME-check CSS responses so Vite dev HMR scripts can never poison the CSS cache;
 *  - never touch IndexedDB.
 */

const CACHE_VERSION = 'v2';
const CACHE_PREFIX = 'trackit-';
const CACHE_NAME = `${CACHE_PREFIX}shell-${CACHE_VERSION}`;

const APP_SHELL = [
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/program.js',
  './js/core.js',
  './js/db.js',
  './js/repository.js',
  './js/supabase.js',
  './js/sync.js',
  './js/backup.js',
  './js/vendor/supabase.js',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png'
];

const SCOPE = self.registration.scope;
const INDEX_URL = new URL('./index.html', SCOPE).href;
const IS_LOCALHOST = self.location.hostname === '127.0.0.1' || self.location.hostname === 'localhost';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(path => new Request(
      new URL(path, SCOPE).href,
      {
        cache: 'reload',
        headers: path.endsWith('.css') ? { Accept: 'text/css,*/*;q=0.1' } : undefined
      }
    )));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isSafeToCache(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return false;
  if (request.url.includes('.css')) {
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/css')) return false;
  }
  return true;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      if (IS_LOCALHOST) {
        try {
          const fresh = await fetch(request);
          if (isSafeToCache(request, fresh)) {
            cache.put(INDEX_URL, fresh.clone());
          }
          return fresh;
        } catch {
          return (await cache.match(INDEX_URL)) || Response.error();
        }
      }
      const cached = await cache.match(INDEX_URL);
      if (cached) return cached;
      try {
        const fresh = await fetch(request);
        if (isSafeToCache(request, fresh)) {
          cache.put(INDEX_URL, fresh.clone());
        }
        return fresh;
      } catch {
        return Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (IS_LOCALHOST) {
      try {
        const req = url.pathname.endsWith('.css')
          ? new Request(request.url, { headers: { Accept: 'text/css,*/*;q=0.1' } })
          : request;
        const fresh = await fetch(req);
        if (isSafeToCache(request, fresh)) {
          cache.put(request, fresh.clone());
        }
        return fresh;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    }

    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const fresh = await fetch(request);
      if (isSafeToCache(request, fresh)) {
        cache.put(request, fresh.clone());
      }
      return fresh;
    } catch {
      return Response.error();
    }
  })());
});
