'use strict';

const build = new URL(self.location.href).searchParams.get('v') || 'dev';
const prefix = 'noctigarde-shell-';
const CACHE_NAME = prefix + 'v2-' + build;
const version = '?v=' + encodeURIComponent(build);
const shell = [
  './index.html', './assets/noctigarde-icon.png',
  ...['styles.css', 'theme.js', 'i18n-data.js', 'i18n-data-extra.js', 'i18n-data-more.js',
    'i18n.js', 'auth.js', 'home-demo.js'].map(name => './' + name + version)
];

self.addEventListener('install', event => {
  // Reuse the browser's HTTP cache for this build instead of downloading unversioned copies.
  const requests = shell.map(path => new Request(new URL(path, self.location), {
    cache: path.endsWith('.html') ? 'no-cache' : 'force-cache'
  }));
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function serve(request, cacheFirst, navigation) {
  const cache = await caches.open(CACHE_NAME);
  if (cacheFirst) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected && !/\b(no-store|private)\b/i.test(response.headers.get('Cache-Control') || '')) {
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const fallback = await cache.match(request) || (navigation && await cache.match('./index.html'));
    if (fallback) return fallback;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  // Never persist share tokens, account links, or assets from other builds.
  if (url.search && url.search !== version) return;
  if (request.mode === 'navigate') {
    if (!url.search && /\/(?:[\w-]+(?:\.html)?)?$/.test(url.pathname)) event.respondWith(serve(request, false, true));
    return;
  }
  if (!/\.(?:js|css|webmanifest|png|webp|svg|woff2?)$/.test(url.pathname)) return;
  const dashboardScript = /\/dashboard(?:-tools|-interactions|-workflows)?\.js$/.test(url.pathname);
  const immutable = url.search === version && build !== 'dev';
  event.respondWith(serve(request, immutable || (!dashboardScript && url.pathname.includes('/assets/')), false));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destination = event.notification.data?.url || './membre.html';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const existing = clients.find(client => 'focus' in client);
    return existing ? existing.navigate(destination).then(() => existing.focus()) : self.clients.openWindow(destination);
  }));
});
