/* MAWRID service worker — static PWA shell (v3: adapted to the real single-page app).
 * Safe by design: same-origin GET only; never caches APIs, auth, Supabase or other origins.
 * To ship an update: bump VERSION. Old caches are deleted on activate. */
const VERSION = 'v4';
const PREFIX = 'mawrid-';
const STATIC_CACHE = `${PREFIX}static-${VERSION}`;
const PAGES_CACHE = `${PREFIX}pages-${VERSION}`;
const MAX_ENTRIES = 100;

// Paths never handled by the worker (always go to network).
// MAWRID: the real app is a single page routed by location.hash and talks to Supabase (another origin, never touched here).
// The list below also covers every private/server-style path prefix, in case the host or a future version ever serves them.
const BYPASS = [
  /^\/api\//, /^\/auth\//, /^\/rest\//, /^\/functions\//, /^\/admin\//,
  /^\/storage\//, /^\/realtime\//, /^\/rpc\//, /^\/v1\//,
  /^\/(?:login|logout|register|signup|reset|verify|account|dash|cp|checkout|pay|payment|wallet|order|orders|invoice|invoices|chat|notifications)(?:\/|$)/i,
];
// Content-hashed build files (name.<10 hex>.ext) never change for a given URL: safe to serve from cache first.
const HASHED = /\.[0-9a-f]{10}\.(?:js|css|png|jpe?g|webp)$/i;
// The app shell (index.html) is identical for every URL of this single-page app, so one entry under '/' is kept for offline use.
const SHELL_KEY = new URL('/', self.location.origin).href;
const SENSITIVE_QUERY = /[?&](?:code|token|access_token|refresh_token|id_token|token_hash|session|otp)=/i;
const STATIC_EXT = /\.(?:css|js|mjs|png|jpe?g|webp|avif|svg|ico|gif|woff2?|ttf|json)$/i;
// Code and config (scripts, manifest, styles): network first, so an updated file is never hidden behind a stale cached copy.
const FRESH_EXT = /\.(?:js|mjs|json|css)$/i;

// Always resolved against /pwa/, whether this file runs from /pwa/ or is loaded via the root entry.
const PRECACHE = ['manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/badge-96.png']
  .map((p) => new URL('/pwa/' + p, self.location.origin).href);

self.addEventListener('install', (event) => {
  // No skipWaiting here: a new version waits until the app asks (see message handler).
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([STATIC_CACHE, PAGES_CACHE]);
    for (const k of await caches.keys()) {
      if (k.startsWith(PREFIX) && !keep.has(k)) await caches.delete(k);
    }
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

// The app triggers the update: registration.waiting.postMessage({type:'SKIP_WAITING'})
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function trim(cacheName) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
}

// Never store responses the server marks as private, nor anything that is not a plain 200.
function storable(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return false;
  return !/no-store|private/i.test(response.headers.get('Cache-Control') || '');
}

async function put(cacheName, request, response) {
  if (!storable(response)) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  trim(cacheName);
}

// Pages: network first, cached copy only when offline.
async function handleNavigation(event) {
  try {
    const res = (await event.preloadResponse) || (await fetch(event.request));
    if (!res.redirected && /text\/html/i.test(res.headers.get('Content-Type') || '')) {
      event.waitUntil(put(PAGES_CACHE, SHELL_KEY, res.clone()));
    }
    return res;
  } catch (err) {
    const cached = await caches.match(SHELL_KEY, { cacheName: PAGES_CACHE });
    if (cached) return cached;
    throw err; // browser shows its normal offline page
  }
}

// Scripts / manifest / styles: always try the network first; cached copy only when offline.
async function handleFresh(event) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const res = await fetch(event.request, { cache: 'no-cache' });
    if (storable(res)) { event.waitUntil(cache.put(event.request, res.clone()).then(() => trim(STATIC_CACHE))); }
    return res;
  } catch (err) {
    const cached = await cache.match(event.request);
    if (cached) return cached;
    throw err;
  }
}

// Content-hashed build files: cache first (URL changes whenever content changes).
async function handleHashed(event) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const res = await fetch(event.request);
  if (storable(res)) { event.waitUntil(cache.put(event.request, res.clone()).then(() => trim(STATIC_CACHE))); }
  return res;
}

// Images and fonts: serve cache instantly, refresh in background.
async function handleStatic(event) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(event.request);
  const refresh = fetch(event.request).then((res) => {
    if (storable(res)) { cache.put(event.request, res.clone()); trim(STATIC_CACHE); }
    return res;
  });
  if (cached) { event.waitUntil(refresh.catch(() => {})); return cached; }
  return refresh;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (BYPASS.some((re) => re.test(url.pathname))) return;
  if (SENSITIVE_QUERY.test(url.search)) return; // auth callbacks / tokens: never touched or cached
  if (req.headers.has('range')) return;

  if (req.mode === 'navigate') event.respondWith(handleNavigation(event));
  else if (HASHED.test(url.pathname)) event.respondWith(handleHashed(event));
  else if (FRESH_EXT.test(url.pathname)) event.respondWith(handleFresh(event));
  else if (STATIC_EXT.test(url.pathname)) event.respondWith(handleStatic(event));
});

/* ======================= Web Push (Phase 3: client side only) =======================
 * Payload contract (JSON, sent by the future backend):
 *   { id, category: orders|quotes|payments|finance|system, route: "order/MW-1" | "#account/offers" (hash route of the SPA),
 *     title, body            -> used only inside the app (never shown on the lock screen),
 *     safe_title, safe_body  -> optional text allowed on the lock screen; otherwise a generic per-category text is shown,
 *     lang: "ar"|"en" }
 * Privacy: amounts, order numbers and supplier names are never shown unless the backend explicitly puts them in safe_*.
 * Preferences come from IndexedDB "mawrid-push" (written by MawridPush.setPrefs in /pwa/install.js). */
const PUSH_GENERIC = {
  messages: { ar: ['رسالة جديدة', 'اضغط لفتح المحادثة.'], en: ['New message', 'Tap to open the conversation.'] },
  orders:   { ar: ['تحديث على الطلب', 'اضغط لعرض حالة الطلب.'], en: ['Order update', 'Tap to view the order status.'] },
  quotes:   { ar: ['عروض الأسعار', 'يوجد تحديث على طلب سعر. اضغط للمراجعة.'], en: ['Quotes', 'A quote request was updated. Tap to review.'] },
  payments: { ar: ['تحديث الدفع', 'اضغط لمتابعة حالة الدفع.'], en: ['Payment update', 'Tap to follow the payment status.'] },
  system:   { ar: ['MAWRID', 'لديك إشعار جديد. اضغط للعرض.'], en: ['MAWRID', 'You have a new notification. Tap to view.'] },
};
// More specific wording, chosen only from what the server already sends (category + route). Display only.
const PUSH_DETAIL = {
  proofRejected: { ar: ['مطلوب إجراء: إثبات الدفع', 'لم يُقبل الإثبات. اضغط لإعادة إرساله.'], en: ['Action needed: payment proof', 'The proof was not accepted. Tap to resend it.'] },
  proofReview:   { ar: ['مطلوب مراجعة: إثبات دفع', 'يوجد إثبات دفع ينتظر المراجعة.'], en: ['Review needed: payment proof', 'A payment proof is waiting for review.'] },
  refunds:       { ar: ['تحديث الاسترداد', 'اضغط لمتابعة طلبات الاسترداد.'], en: ['Refund update', 'Tap to follow up on refunds.'] },
  dues:          { ar: ['المستحقات والتسويات', 'يوجد تحديث على مستحقاتك. اضغط للتفاصيل.'], en: ['Dues and settlements', 'Your dues were updated. Tap for details.'] },
  settlements:   { ar: ['تسويات الموردين', 'يوجد تحديث على التسويات. اضغط للمتابعة.'], en: ['Supplier settlements', 'Settlements were updated. Tap to follow up.'] },
  finance:       { ar: ['تحديث مالي', 'اضغط لعرض التفاصيل.'], en: ['Finance update', 'Tap to view the details.'] },
  rfqs:          { ar: ['طلبات الأسعار', 'يوجد تحديث على طلب سعر. اضغط للمراجعة.'], en: ['Quote requests', 'A quote request was updated. Tap to review.'] },
};
function pushText(p) {
  const r = p.route, c = p.category;
  let k = '';
  if (r.startsWith('#v2/pay/')) k = 'proofRejected'; // the sender builds this route only for a rejected proof
  else if (r === '#admin/v2pay') k = 'proofReview';
  else if (r === '#admin/v2ref') k = 'refunds';
  else if (c === 'finance') k = r === '#dash/earnings' ? 'dues' : r === '#admin/v2set' ? 'settlements' : 'finance';
  else if (c === 'quotes' && (r === '#dash/quotations' || r === '#admin/rfqs')) k = 'rfqs';
  return (k ? PUSH_DETAIL[k] : PUSH_GENERIC[p.group])[p.lang];
}
const PUSH_GROUP = (c) => (c === 'finance' ? 'payments' : PUSH_GENERIC[c] ? c : 'system');
const SAFE_ROUTE = /^#?[a-z0-9][a-z0-9\/_\-.]{0,120}$/i;
const safeRoute = (r) => (typeof r === 'string' && SAFE_ROUTE.test(r.trim()) ? '#' + r.trim().replace(/^#/, '') : '');

function pushPrefs() {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open('mawrid-push', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => resolve({});
      open.onsuccess = () => {
        try {
          const q = open.result.transaction('kv').objectStore('kv').get('prefs');
          q.onsuccess = () => resolve(q.result || {});
          q.onerror = () => resolve({});
        } catch (e) { resolve({}); }
      };
    } catch (e) { resolve({}); }
  });
}

function pushParse(event) {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { try { d = { body: event.data.text() }; } catch (e2) { d = {}; } }
  if (!d || typeof d !== 'object') d = {};
  const category = String(d.category || 'system');
  return {
    id: d.id != null ? String(d.id).slice(0, 80) : '',
    category, group: PUSH_GROUP(category),
    route: safeRoute(d.route),
    lang: d.lang === 'en' ? 'en' : 'ar',
    safeTitle: typeof d.safe_title === 'string' ? d.safe_title.slice(0, 80) : '',
    safeBody: typeof d.safe_body === 'string' ? d.safe_body.slice(0, 160) : '',
  };
}

function pushShow(p) {
  const g = pushText(p);
  return self.registration.showNotification(p.safeTitle || g[0], {
    body: p.safeBody || g[1],
    icon: '/pwa/icons/icon-192.png',
    badge: '/pwa/icons/badge-96.png', // Android status bar: alpha channel only (white mark, transparent background)
    tag: p.id ? 'mawrid-n-' + p.id : 'mawrid-' + p.group, // same id = replaces instead of duplicating
    lang: p.lang, dir: p.lang === 'en' ? 'ltr' : 'rtl',
    timestamp: Date.now(),
    data: { id: p.id, route: p.route, category: p.category },
  });
}

async function onPush(event, forceShow) {
  const p = pushParse(event);
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  wins.forEach((c) => c.postMessage({ type: 'MAWRID_PUSH_RECEIVED', id: p.id, category: p.category }));
  const pr = await pushPrefs();
  if (pr.master === false || (pr.categories && pr.categories[p.group] === false)) return;
  // App visible and focused: the in-app notification center is refreshed instead of a system banner.
  if (!forceShow && wins.some((c) => c.visibilityState === 'visible' && c.focused)) return;
  await pushShow(p);
}

self.addEventListener('push', (event) => { event.waitUntil(onPush(event).catch(() => {})); });

self.addEventListener('notificationclick', (event) => {
  const n = event.notification, d = n.data || {};
  n.close();
  event.waitUntil((async () => {
    const route = safeRoute(d.route);
    const msg = { type: 'MAWRID_PUSH_CLICK', id: d.id || '', route, category: d.category || 'system' };
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const t = wins.find((c) => c.focused) || wins.find((c) => c.visibilityState === 'visible') || wins[0];
    if (t) { try { await t.focus(); } catch (e) {} t.postMessage(msg); return; }
    await self.clients.openWindow('/?source=push&nc=' + encodeURIComponent(msg.category) + route);
  })().catch(() => {}));
});

// Local test hook (no server): MawridPush.test({...}) posts the same payload through the real display path.
self.addEventListener('message', (event) => {
  const m = event.data;
  if (m && m.type === 'MAWRID_PUSH_TEST' && m.payload) {
    const fake = { data: { json: () => m.payload, text: () => '' } };
    event.waitUntil(onPush(fake, true).catch(() => {}));
  }
});

// Browser rotated/expired the subscription: ask an open page (if any) to re-sync it with the backend.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((ws) => ws.forEach((c) => c.postMessage({ type: 'MAWRID_PUSH_RESUB' }))).catch(() => {}));
});
