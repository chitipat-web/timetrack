// =============================================================
// RUDY · Service Worker v481
// Cache: rudy-static-v481, firebase-v481
// Build: 2026-12-22 · v481 — goal, notes, holidays and settings changed on an iPhone reach the cloud at once; old values no longer overwrite newer ones
// =============================================================

const STATIC_CACHE  = 'rudy-static-v481';
const FIREBASE_CACHE = 'firebase-v481';
const RUNTIME_CACHE = 'rudy-runtime-v481';
const NAV_WAIT_MS = 3000;   // v453: how long an open waits for the network before using the saved page (see STEP 4)

// Files to precache (small static assets only — NEVER cache index.html aggressively)
const PRECACHE_URLS = [
  './',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
  // NOTE: splash.mp4 intentionally NOT precached (since v236). iOS Safari needs
  // 206 Range responses to play video; a cached full-200 body breaks it.
  // The video is fetched from network so the browser negotiates ranges.
];
// v429: the app's sounds (sfx/), cached on their own so a missing one never stops the files above being cached
const SFX_URLS = ['./sfx/checkin.mp3', './sfx/checkout.mp3', './sfx/success.mp3', './sfx/error.mp3', './sfx/notify.mp3', './sfx/coin.mp3',
                    './sfx/porping-giggle.mp3', './sfx/porping-ooh.mp3', './sfx/porping-hey.mp3', './sfx/porping-land.mp3', './sfx/porping-ok.mp3'];   // Porping's voice lines

// =============================================================
// HARD BYPASS LIST — CRITICAL for iOS Safari PWA
// These domains MUST NEVER be intercepted by SW or fetch fails
// with "TypeError: Type error" (CORS preflight broken on iOS)
// =============================================================
const BYPASS_HOSTS = [
  'generativelanguage.googleapis.com',  // Gemini API
  'firebaseinstallations.googleapis.com',
  'fcm.googleapis.com',
  'fcmregistrations.googleapis.com',
  'web.push.apple.com',                  // Apple push
  'android.googleapis.com',
  'updates.push.services.mozilla.com',   // Mozilla push
  'autopush.mozilla.services',
  'identitytoolkit.googleapis.com',      // Firebase Auth
  'securetoken.googleapis.com',
  'apis.google.com',                     // v465: Google sign-in helper script (gapi) that Firebase Auth loads at
                                         // open — never cached here; when WebKit drops the old worker during an
                                         // update, a request the worker was still passing on is cut off
  'www.googleapis.com',
  'googletagmanager.com',
  'google-analytics.com',
  'api.open-meteo.com'                   // v256 sky theme: sunrise/sunset + weather
];

function shouldBypass(url) {
  try {
    const u = new URL(url);
    for (const host of BYPASS_HOSTS) {
      // exact or subdomain match only. The old `.includes(host)` substring
      // clause could bypass unrelated hosts that merely embed the string.
      if (u.hostname === host || u.hostname.endsWith('.' + host)) {
        return true;
      }
    }
    return false;
  } catch (e) {
    return true;
  }
}

// =============================================================
// INSTALL — Precache static assets, skipWaiting immediately
// =============================================================
self.addEventListener('install', (event) => {
  console.log('[SW v481] Installing...');
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => {
        return cache.addAll(PRECACHE_URLS).catch(err => {
          console.warn('[SW v481] Precache partial fail (ok):', err);
        }).then(() => cache.addAll(SFX_URLS).catch(err => {
          console.warn('[SW v481] Sound precache failed (ok):', err);
        }));
      })
      .then(() => self.skipWaiting())
  );
});

// =============================================================
// ACTIVATE — Clear old caches, claim clients
// =============================================================
self.addEventListener('activate', (event) => {
  console.log('[SW v481] Activating...');
  event.waitUntil(
    Promise.all([
      caches.keys().then((names) => {
        return Promise.all(
          names
            // v429: keep the baked 3D icons across updates — the page checks their signature (bake code) and re-bakes only when it changed
            .filter((name) => name !== STATIC_CACHE && name !== FIREBASE_CACHE && name !== RUNTIME_CACHE && name !== 'rudy-icons')
            .map((name) => {
              console.log('[SW v481] Deleting old cache:', name);
              return caches.delete(name);
            })
        );
      }),
      self.clients.claim()
    ])
  );
});

// =============================================================
// FETCH — Smart routing with hard bypass
// =============================================================
self.addEventListener('fetch', (event) => {
  const url = event.request.url;

  // STEP 1: HARD BYPASS (must be FIRST — iOS Safari fix)
  if (shouldBypass(url)) {
    return;
  }

  // STEP 2: Non-GET → bypass
  if (event.request.method !== 'GET') {
    return;
  }

  // STEP 3: Skip non-http(s)
  if (!url.startsWith('http')) {
    return;
  }

  const reqUrl = new URL(url);

  // STEP 3.4: VIDEO / RANGE REQUESTS → BYPASS (iOS splash fix, since v236).
  // iOS Safari plays <video> only when the server answers its
  // `Range:` request with a 206 Partial Content + Content-Range.
  // A Service Worker that serves a cached FULL 200 body (which a
  // cache-first match does) makes iOS refuse to render the video —
  // the splash goes black. Let the browser fetch media itself so it
  // negotiates ranges natively. Covers any Range request and .mp4.
  if (event.request.headers.has('range') ||
      reqUrl.pathname.endsWith('.mp4') ||
      event.request.destination === 'video') {
    return;
  }

  // STEP 3.5: version.json → NETWORK ONLY, never cached.
  // The auto-update poller relies on this being fresh; if the SW
  // served a cached copy the app could never detect a new deploy.
  if (reqUrl.pathname.endsWith('version.json')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .catch(() => new Response('{}', {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        }))
    );
    return;
  }

  // STEP 4: HTML / Document → NETWORK FIRST, waiting at most NAV_WAIT_MS when a saved copy exists (v453)
  // Before v453 the saved copy was used only when the network failed outright, so a weak signal could keep the app
  // on a blank screen for a long time before even the loading screen. Now the network gets NAV_WAIT_MS; if it has
  // not answered by then the saved copy opens at once — and the network copy, when it does arrive, still refreshes
  // the saved one for the next open (a newer version then also shows the update banner, as usual). With nothing
  // saved yet (the very first open) the network is waited for, as before.
  if (event.request.mode === 'navigate' ||
      event.request.destination === 'document' ||
      reqUrl.pathname.endsWith('.html') ||
      reqUrl.pathname === '/' ||
      reqUrl.pathname.endsWith('/')) {
    let saving = null;
    const net = fetch(event.request).then((response) => {
      if (response && response.status === 200) {
        const clone = response.clone();
        saving = caches.open(STATIC_CACHE).then(cache => cache.put(event.request, clone)).catch(() => {});
      }
      return response;
    });
    event.waitUntil(net.then(() => saving, () => {}));   // the worker stays until the saved copy is refreshed
    event.respondWith((async () => {
      const cached = (await caches.match(event.request)) || (await caches.match('./'));
      if (!cached) {
        try { return await net; } catch (e) { return Response.error(); }
      }
      let timer;
      const late = new Promise((res) => { timer = setTimeout(res, NAV_WAIT_MS, null); });
      const r = await Promise.race([net, late]).catch(() => null);   // a failed network → the saved copy, as before
      clearTimeout(timer);
      return r || cached;
    })());
    return;
  }

  // STEP 5: Firebase realtime → NETWORK ONLY
  if (reqUrl.hostname.includes('firebaseio.com') ||
      reqUrl.hostname.includes('firebasedatabase.app')) {
    event.respondWith(fetch(event.request).catch(() => new Response('', { status: 503 })));
    return;
  }

  // STEP 6: CDN / Fonts → CACHE FIRST
  if (reqUrl.hostname.includes('gstatic.com') ||
      reqUrl.hostname.includes('googleapis.com') ||
      reqUrl.hostname.includes('jsdelivr.net') ||
      reqUrl.hostname.includes('fonts.googleapis.com') ||
      reqUrl.hostname.includes('fonts.gstatic.com') ||
      reqUrl.hostname.includes('cdn.jsdelivr.net') ||
      reqUrl.hostname.includes('unpkg.com') ||
      reqUrl.hostname.includes('cdnjs.cloudflare.com')) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(FIREBASE_CACHE).then(cache => cache.put(event.request, clone)).catch(() => {});   // (Dec 2026) a full or closing cache is no error
          }
          return response;
        }).catch(() => new Response('', { status: 503 }));
      })
    );
    return;
  }

  // STEP 7: Same-origin assets → CACHE FIRST + background update
  if (reqUrl.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        const fetchPromise = fetch(event.request).then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(RUNTIME_CACHE).then(cache => cache.put(event.request, clone)).catch(() => {});
          }
          return response;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // DEFAULT: Network with cache fallback
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

// =============================================================
// MESSAGE — Force update, clear cache, version
// =============================================================
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys()
        .then(names => Promise.all(names.map(n => caches.delete(n))))
        .then(() => {
          if (event.ports[0]) event.ports[0].postMessage({ ok: true });
        })
    );
    return;
  }

  if (event.data.type === 'GET_VERSION') {
    if (event.ports[0]) event.ports[0].postMessage({ version: 'v481' });
    return;
  }
});

// =============================================================
// PUSH — Compatibility (using email now, but kept for safety)
// =============================================================
self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const data = event.data.json();
    const title = data.title || 'RUDY';
    const options = {
      body: data.body || '',
      icon: data.icon || './icon-192.png',
      badge: './icon-192.png',
      tag: data.tag || 'rudy-notify',
      data: data.url || './',
      requireInteraction: false
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch (e) {
    console.warn('[SW v481] Push parse fail:', e);
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data || './';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(list => {
        for (const client of list) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            return client.focus();
          }
        }
        if (clients.openWindow) return clients.openWindow(url);
      })
  );
});

console.log('[SW v481] Loaded — AI quota-friendly retry');
