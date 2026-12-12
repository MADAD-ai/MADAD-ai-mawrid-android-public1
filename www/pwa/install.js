/* MAWRID PWA — service worker registration + floating install popup (no static install button anywhere).
 * Load on every page: <script src="/pwa/install.js" defer></script>
 * Popup: appears 2000 ms after the page opens, only when the app is not installed / not running as an installed app,
 * not dismissed in the last 7 days, and not on sign-in / sensitive screens. No redirects, no intent:// links, no forced app opening.
 * Real app later: keep this file; set window.MAWRID_PWA_AUTO_UPDATE=false before it to show your own update prompt
 * (listen for the "mawrid:pwa-update" event, then call MAWRID_PWA.applyUpdate()). */
(function () {
  "use strict";
  /* MAWRID integration: the admin panel runs from the same files on admin.mawrid-trade.com (window.MAWRID_ADMIN_HOST, set in index.html).
     PWA identity is bound to https://mawrid-trade.com/ only, so nothing is registered or shown on the admin host. */
  if (window.MAWRID_ADMIN_HOST) return;
  var FLAG = "mawrid-pwa-installed";
  var deferred = null, busy = false;

  function store(op, v) { try { return op === "get" ? localStorage.getItem(FLAG) : op === "set" ? localStorage.setItem(FLAG, "1") : localStorage.removeItem(FLAG); } catch (e) { return null; } }

  function isStandalone() {
    return (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches)) ||
      window.navigator.standalone === true;
  }
  /* Installed = running as the installed app, or this browser remembers a past successful install.
     The remembered flag is cleared whenever the browser offers installation again (beforeinstallprompt), e.g. after uninstalling. */
  function isInstalled() { return isStandalone() || store("get") === "1"; }

  /* ---------- Service worker ---------- */
  var reg = null;
  function applyUpdate() { if (reg && reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" }); }
  window.MAWRID_PWA = { applyUpdate: applyUpdate };

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/", updateViaCache: "none" }).then(function (r) {
        reg = r;
        function check(w) {
          w.addEventListener("statechange", function () {
            if (w.state === "installed" && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent("mawrid:pwa-update"));
              if (window.MAWRID_PWA_AUTO_UPDATE !== false) applyUpdate();
            }
          });
        }
        if (r.waiting && navigator.serviceWorker.controller) { window.dispatchEvent(new CustomEvent("mawrid:pwa-update")); if (window.MAWRID_PWA_AUTO_UPDATE !== false) applyUpdate(); }
        r.addEventListener("updatefound", function () { if (r.installing) check(r.installing); });
      }).catch(function () { /* the page works normally without a service worker */ });
    });
  }

  /* ---------- Web Push client layer (Phase 3) ----------
   * Public API: window.MawridPush. Does NOT subscribe, store keys, or contact any server by itself.
   * Phase 4 wiring: state() -> requestPermission() (from a user tap) -> subscribe(VAPID_PUBLIC_KEY) -> send result.subscription to the backend. */
  var PUSH_IDB = "mawrid-push";
  function idbPrefs(op, v) {
    return new Promise(function (res) {
      try {
        var o = indexedDB.open(PUSH_IDB, 1);
        o.onupgradeneeded = function () { o.result.createObjectStore("kv"); };
        o.onerror = function () { res(null); };
        o.onsuccess = function () {
          try {
            var st = o.result.transaction("kv", op === "set" ? "readwrite" : "readonly").objectStore("kv");
            var q = op === "set" ? st.put(v, "prefs") : st.get("prefs");
            q.onsuccess = function () { res(op === "set" ? true : q.result || null); };
            q.onerror = function () { res(null); };
          } catch (e) { res(null); }
        };
      } catch (e) { res(null); }
    });
  }
  function pushSupported() { return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function perm() { try { return "Notification" in window ? Notification.permission : "unsupported"; } catch (e) { return "unsupported"; } }
  function b64u(k) { var p = "=".repeat((4 - (k.length % 4)) % 4), b = atob((k + p).replace(/-/g, "+").replace(/_/g, "/")), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function ready() { if (isCapacitorNativeApp()) return Promise.reject(new Error("native-no-sw")); /* no service worker in the native app: fail fast instead of waiting forever */ return navigator.serviceWorker.ready; }
  function emit() { try { window.dispatchEvent(new CustomEvent("mawrid:push-state", { detail: perm() })); } catch (e) {} }
  function state() {
    if (isCapacitorNativeApp()) return nativeState();
    var sup = pushSupported(), ios = isIOS(), sa = isStandalone();
    var base = { supported: sup, permission: perm(), standalone: sa, ios: ios, needsInstall: ios && !sa, secure: location.protocol === "https:" || location.hostname === "localhost", subscribed: false };
    if (!sup || !base.secure) return Promise.resolve(base);
    return ready().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) { base.subscribed = !!s; return base; }, function () { return base; });
  }
  function requestPermission() { /* call only from a user tap (required by iOS) */
    if (!pushSupported()) return Promise.resolve("unsupported");
    if (isIOS() && !isStandalone()) return Promise.resolve("needs-install");
    if (perm() !== "default") return Promise.resolve(perm());
    return new Promise(function (res) {
      var done = function (p) { emit(); res(p || perm()); };
      try { var r = Notification.requestPermission(done); if (r && r.then) r.then(done, function () { res("error"); }); } catch (e) { res("error"); }
    });
  }
  function subscribe(vapidPublicKey) {
    if (!pushSupported()) return Promise.resolve({ ok: false, reason: "unsupported" });
    if (perm() !== "granted") return Promise.resolve({ ok: false, reason: perm() === "denied" ? "denied" : "no-permission" });
    if (!vapidPublicKey || typeof vapidPublicKey !== "string") return Promise.resolve({ ok: false, reason: "missing-key" });
    return ready().then(function (r) {
      return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(vapidPublicKey) });
    }).then(function (s) { return { ok: true, subscription: s.toJSON() }; }, function (e) { return { ok: false, reason: "failed", error: String(e && e.message || e) }; });
  }
  function unsubscribe() {
    if (!pushSupported()) return Promise.resolve({ ok: true });
    return ready().then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) { return s ? s.unsubscribe() : true; })
      .then(function () { return { ok: true }; }, function () { return { ok: false }; });
  }
  /* prefs: { master: bool, categories: { orders, quotes, payments, system, messages: bool } } — read by the service worker */
  function setPrefs(p) { return idbPrefs("set", p || {}); }
  function getPrefs() { return idbPrefs("get"); }
  function test(payload) { /* local only: runs the real display path, no server */
    return ready().then(function (r) { var w = r.active; if (!w) return false; w.postMessage({ type: "MAWRID_PUSH_TEST", payload: payload || {} }); return true; }, function () { return false; });
  }

  var FALLBACK = {
    admin: { messages: "chat", orders: "admin/orders", quotes: "admin/rfqs", payments: "admin/v2pay", finance: "admin/v2set" },
    supplier: { messages: "chat", orders: "dash/orders", quotes: "dash/quotations", payments: "dash/orders", finance: "dash/earnings" },
    buyer: { messages: "chat", orders: "account/orders", quotes: "account/offers", payments: "account/orders", finance: "account/orders" }
  };
  function openRoute(route, cat) {
    try {
      var u = null; try { u = window.user; } catch (e) {}
      if (!u && typeof user !== "undefined") u = user;
      var r = String(route || "").replace(/^#/, "");
      if (!r) {
        var tbl = FALLBACK[u && u.role] || FALLBACK.buyer;
        if (cat === "system" || !tbl[cat]) { if (typeof window.ntfOpen === "function") window.ntfOpen("system"); return; }
        r = tbl[cat];
      }
      if (typeof window.go === "function") window.go(r); else location.hash = r;
    } catch (e) {}
  }
  function refreshCenter() { try { if (typeof window.ntfFetch === "function") window.ntfFetch().catch(function () {}); } catch (e) {} }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (ev) {
      var m = ev.data || {};
      if (m.type === "MAWRID_PUSH_RECEIVED") refreshCenter();
      else if (m.type === "MAWRID_PUSH_CLICK") { refreshCenter(); openRoute(m.route, m.category); }
    });
  }
  try { /* cold start from a notification tap: the worker put the category in ?nc= (the route, if any, is already the hash) */
    var qs = new URLSearchParams(location.search);
    if (qs.get("source") === "push" && !location.hash) setTimeout(function () { openRoute("", qs.get("nc") || "system"); }, 900);
  } catch (e) {}
  /* ----- Phase 4: Supabase subscriptions (table push_subscriptions, RPC push_subscription_save; RLS = owner only) -----
   * VAPID PUBLIC key only. The private key lives in Supabase Secrets and never reaches the client. */
  var VAPID_PUBLIC_KEY = "BF0EMTLUfjLN6p2FWTkARlI99d1pI6hQrGnO8XRJ4kp2GoiI9N5gOu_VsKUbOsZBqIjL0ixuoRJCCfDxSxNs8tY";
  var OPT = "mawrid-push-optin:";
  function sb() { try { return typeof supa !== "undefined" && supa ? supa : null; } catch (e) { return null; } }
  function cu() { try { return typeof user !== "undefined" && user && user.id ? user : null; } catch (e) { return null; } }
  function optGet(u) { try { return localStorage.getItem(OPT + u.id) === "1"; } catch (e) { return false; } }
  function optSet(u, on) { try { on ? localStorage.setItem(OPT + u.id, "1") : localStorage.removeItem(OPT + u.id); } catch (e) {} }
  function devInfo() {
    var ua = navigator.userAgent || "", d = isIOS() ? "ios" : /Android/i.test(ua) ? "android" : /Mobi/i.test(ua) ? "other" : "desktop";
    var b = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
    return { device_type: d, browser: b };
  }
  function curSub() { return ready().then(function (r) { return r.pushManager.getSubscription(); }); }
  function saveSub(sub, prefs) {
    var c = sb(), j = sub.toJSON(), k = j.keys || {}, di = devInfo();
    if (!c) return Promise.resolve({ ok: false, reason: "no-backend" });
    return c.rpc("push_subscription_save", { p_endpoint: j.endpoint, p_p256dh: k.p256dh, p_auth: k.auth, p_device_type: di.device_type, p_browser: di.browser,
      p_user_agent: (navigator.userAgent || "").slice(0, 300), p_standalone: isStandalone(), p_prefs: prefs || null }).then(function (r) {
      if (r.error) return { ok: false, reason: "save-failed", error: r.error.message };
      var d = r.data || {}; setPrefs(d.prefs || {}); return { ok: true, prefs: d.prefs || {} };
    }, function (e) { return { ok: false, reason: "save-failed", error: String(e && e.message || e) }; });
  }
  /* ---------- Native Android FCM bridge (Capacitor 6) ---------- */
  var nativeFcmToken = null, nativeListenersReady = false;
  function nativePlugin() {
    try { return isCapacitorNativeApp() && window.Capacitor.Plugins && window.Capacitor.Plugins.PushNotifications || null; }
    catch (e) { return null; }
  }
  function nativeSaveToken(token) {
    if (!token || typeof token !== "string") return Promise.resolve({ ok: false, reason: "missing-token" });
    nativeFcmToken = token;
    try { localStorage.setItem("mawrid-fcm-token", token); } catch (e) {}
    var c = sb(), u = cu();
    if (!c || !u) return Promise.resolve({ ok: false, reason: "signed-out" });
    return c.from("fcm_devices").upsert({
      user_id: u.id, fcm_token: token, platform: "android",
      app_version: "1.0", last_seen_at: new Date().toISOString(), updated_at: new Date().toISOString()
    }, { onConflict: "user_id,fcm_token" }).then(function (r) {
      return r.error ? { ok: false, reason: "save-failed", error: r.error.message } : { ok: true };
    }).catch(function (e) { return { ok: false, reason: "save-failed", error: String(e && e.message || e) }; });
  }
  function nativeListen(p) {
    if (nativeListenersReady) return Promise.resolve();
    nativeListenersReady = true;
    var setup = [];
    if (typeof p.createChannel === "function") {
      setup.push(p.createChannel({ id: "mawrid_notifications", name: "إشعارات مَوْرِد", description: "تحديثات الطلبات والرسائل", importance: 5, sound: "default" }).catch(function () {}));
    }
    return Promise.all(setup.concat([
      p.addListener("registration", function (t) { nativeSaveToken(t && t.value); }),
      p.addListener("registrationError", function () { nativeListenersReady = false; }),
      p.addListener("pushNotificationReceived", function () { refreshCenter(); }),
      p.addListener("pushNotificationActionPerformed", function (a) {
        refreshCenter();
        var d = a && a.notification && a.notification.data || {};
        openRoute(d.route || "", d.category || "system");
      })
    ])).then(function () {}).catch(function (e) {
      nativeListenersReady = false;
      throw e;
    });
  }
  function nativeState() {
    var p = nativePlugin();
    if (!p) return Promise.resolve({ supported: false, permission: "unsupported", standalone: true, ios: false, needsInstall: false, secure: true, subscribed: false, native: true });
    return p.checkPermissions().then(function (r) {
      return { supported: true, permission: r.receive || "prompt", standalone: true, ios: false, needsInstall: false, secure: true, subscribed: (r.receive === "granted"), native: true };
    }).catch(function () {
      return { supported: true, permission: "unknown", standalone: true, ios: false, needsInstall: false, secure: true, subscribed: false, native: true };
    });
  }
  function nativeEnable() {
    var p = nativePlugin(), u = cu();
    if (!p) return Promise.resolve({ ok: false, reason: "plugin-unavailable" });
    if (!u) return Promise.resolve({ ok: false, reason: "signed-out" });
    var task = p.checkPermissions().then(function (r) {
      return r.receive === "granted" ? r : p.requestPermissions();
    }).then(function (r) {
      if (r.receive !== "granted") return { ok: false, reason: r.receive || "permission-denied" };
      return nativeListen(p).then(function () { return p.register(); }).then(function () {
        emit();
        return { ok: true, permission: "granted", native: true };
      });
    }).catch(function (e) {
      return { ok: false, reason: "registration-failed", error: String(e && e.message || e) };
    });
    /* Never leave the settings button disabled if the native permission/FCM bridge stops responding. */
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        resolve({ ok: false, reason: "registration-timeout" });
      }, 30000);
      task.then(function (result) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      }, function (e) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, reason: "registration-failed", error: String(e && e.message || e) });
      });
    });
  }
  function nativeDisable() {
    var p = nativePlugin(), c = sb(), u = cu(), token = nativeFcmToken;
    try { token = token || localStorage.getItem("mawrid-fcm-token"); } catch (e) {}
    if (!u || !c) return Promise.resolve({ ok: false, reason: "signed-out" });
    var del = c.from("fcm_devices").delete().eq("user_id", u.id);
    if (token) del = del.eq("fcm_token", token);
    return del.then(function (r) {
      if (r.error) return { ok: false, reason: "delete-failed" };
      try { localStorage.removeItem("mawrid-fcm-token"); } catch (e) {}
      nativeFcmToken = null;
      return p && p.unregister ? p.unregister().then(function () { return { ok: true }; }) : { ok: true };
    }).catch(function () { return { ok: false, reason: "failed" }; });
  }
  function nativeSync() {
    var p = nativePlugin(), u = cu();
    if (!p || !u) return Promise.resolve({ ok: false, reason: "skipped" });
    return p.checkPermissions().then(function (r) {
      if (r.receive !== "granted") return { ok: false, reason: "permission-not-granted" };
      return nativeListen(p).then(function () { return p.register(); }).then(function () { return { ok: true }; });
    }).catch(function () { return { ok: false, reason: "failed" }; });
  }

  /* Ask for Android's native notification permission on the first app launch.
     No custom screen; never re-prompt after denial. Keep the existing settings toggle and FCM flow intact. */
  function nativeFirstLaunchPermission() {
    if (!isCapacitorNativeApp()) return;
    var p = nativePlugin();
    if (!p) return;
    p.checkPermissions().then(function (r) {
      /* Already granted: the existing nativeSync flow handles FCM registration after app startup. */
      if (r.receive === "granted") return;
      if (r.receive !== "prompt") return;
      return p.requestPermissions().then(function (permission) {
        if (permission && permission.receive === "granted") {
          return nativeListen(p).then(function () { return p.register(); });
        }
      });
    }).catch(function () { /* Permission failure must never block app startup. */ });
  }
  if (isCapacitorNativeApp()) {
    window.addEventListener("load", nativeFirstLaunchPermission, { once: true });
  }

  function enable() { /* call from a user tap */
    if (isCapacitorNativeApp()) return nativeEnable();
    var u = cu(); if (!u) return Promise.resolve({ ok: false, reason: "signed-out" });
    return requestPermission().then(function (p) {
      if (p !== "granted") return { ok: false, reason: p === "needs-install" ? "needs-install" : p };
      return getPrefs().then(function (lp) {
        return subscribe(VAPID_PUBLIC_KEY).then(function (r) {
          if (!r.ok) return r;
          return curSub().then(function (sub) {
            return saveSub(sub, lp && lp.categories ? lp : null).then(function (s) {
              if (!s.ok) { return sub.unsubscribe().catch(function () {}).then(function () { return s; }); } /* roll back: no orphan browser subscription */
              optSet(u, true); emit(); return s;
            });
          });
        });
      });
    }).catch(function (e) { return { ok: false, reason: "failed", error: String(e && e.message || e) }; });
  }
  function disable() {
    if (isCapacitorNativeApp()) return nativeDisable();
    var u = cu(), c = sb();
    return curSub().then(function (sub) {
      var ep = sub && sub.endpoint, p = c && ep ? c.from("push_subscriptions").delete().eq("endpoint", ep) : Promise.resolve({});
      return Promise.resolve(p).then(function (r) {
        if (r && r.error) return { ok: false, reason: "delete-failed" }; /* keep the browser subscription so state stays consistent */
        if (u) optSet(u, false);
        return (sub ? sub.unsubscribe() : Promise.resolve()).then(function () { emit(); return { ok: true }; });
      });
    }).catch(function () { return { ok: false, reason: "failed" }; });
  }
  function loadPrefs() {
    var c = sb(); if (!c || !cu()) return getPrefs();
    return curSub().then(function (sub) {
      if (!sub) return getPrefs();
      return c.from("push_subscriptions").select("prefs").eq("endpoint", sub.endpoint).maybeSingle().then(function (r) {
        if (r.data && r.data.prefs) { setPrefs(r.data.prefs); return r.data.prefs; } return getPrefs();
      });
    }).catch(function () { return getPrefs(); });
  }
  function savePrefs(prefs) {
    var c = sb(); if (!c || !cu()) return Promise.resolve({ ok: false, reason: "signed-out" });
    return curSub().then(function (sub) {
      if (!sub) return { ok: false, reason: "not-subscribed" };
      return c.from("push_subscriptions").update({ prefs: prefs }).eq("endpoint", sub.endpoint).select("prefs").maybeSingle().then(function (r) {
        if (r.error || !r.data) return { ok: false, reason: "save-failed" };
        setPrefs(r.data.prefs); return { ok: true, prefs: r.data.prefs };
      });
    }).catch(function () { return { ok: false, reason: "failed" }; });
  }
  /* Refresh keys/last_seen when the user already opted in on this device; never auto-enables push for a user who did not opt in. */
  var syncedFor = null;
  function sync(force) {
    if (isCapacitorNativeApp()) return nativeSync();
    var u = cu(); if (!u || !pushSupported() || perm() !== "granted" || !optGet(u)) return Promise.resolve({ ok: false, reason: "skipped" });
    if (!force && syncedFor === u.id) return Promise.resolve({ ok: true, reason: "fresh" });
    return curSub().then(function (sub) {
      if (sub) return saveSub(sub, null);
      return subscribe(VAPID_PUBLIC_KEY).then(function (r) { return r.ok ? curSub().then(function (s2) { return saveSub(s2, null); }) : r; }); /* subscription lost: re-create */
    }).then(function (r) { if (r && r.ok) syncedFor = u.id; return r; }, function () { return { ok: false, reason: "failed" }; });
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", function (ev) { if (ev.data && ev.data.type === "MAWRID_PUSH_RESUB") sync(true); });
  window.addEventListener("load", function () { setTimeout(function () { sync(false); }, 4000); });
  window.MawridPush = { enable: enable, disable: disable, loadPrefs: loadPrefs, savePrefs: savePrefs, sync: sync, publicKey: VAPID_PUBLIC_KEY, supported: pushSupported, state: state, requestPermission: requestPermission, subscribe: subscribe, unsubscribe: unsubscribe, setPrefs: setPrefs, getPrefs: getPrefs, test: test };

  /* ---------- Floating install popup ---------- */
  /* Native Android/iOS builds are already installed as apps. Never show the browser PWA install banner inside Capacitor. */
  function isCapacitorNativeApp() {
    try {
      var cap = window.Capacitor;
      if (!cap) return false;
      if (typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) return true;
      /* Capacitor 6 WebViews may expose getPlatform before isNativePlatform is available. */
      if (typeof cap.getPlatform === "function") {
        var platform = String(cap.getPlatform()).toLowerCase();
        return platform === "android" || platform === "ios";
      }
      return false;
    } catch (e) {
      return false;
    }
  }
  if (isCapacitorNativeApp()) return;

  var DIS_KEY = "mawrid-pwa-popup-dismissed", COOLDOWN = 7 * 864e5, DELAY = 2000, TRIES_MAX = 12;
  var pop = null, tries = 0, timerDone = false, goneForPage = false;

  var CSS =
    ".pwa-pop{position:fixed;z-index:85;top:var(--pwa-top,12px);inset-inline:12px;margin-inline:auto;max-width:440px;box-sizing:border-box;direction:rtl;display:grid;grid-template-columns:auto 1fr auto;gap:4px 12px;align-items:start;padding:14px 14px 14px 10px;border-radius:18px;background:#087653;color:#fff;font-family:var(--font,inherit);box-shadow:0 14px 36px rgba(2,24,22,.32),0 3px 10px rgba(2,24,22,.2);opacity:0;transform:translateY(-14px);pointer-events:none}" +
    ".pwa-pop.on{opacity:1;transform:none;pointer-events:auto}" +
    "@media(prefers-reduced-motion:no-preference){.pwa-pop{transition:opacity .3s ease,transform .38s cubic-bezier(.2,.8,.2,1)}}" +
    ".pwa-pop img{grid-row:1/3;width:44px;height:44px;border-radius:12px;box-shadow:0 0 0 1.5px rgba(255,255,255,.55)}" +
    ".pwa-pop .pwa-t{margin:0;font:700 15.5px/1.5 var(--font,inherit);color:#fff}" +
    ".pwa-pop .pwa-d{margin:0;font:400 13.5px/1.6 var(--font,inherit);color:rgba(255,255,255,.92)}" +
    ".pwa-pop .pwa-x{grid-column:3;grid-row:1;width:36px;height:36px;margin:-8px -6px 0 0;display:grid;place-items:center;border:0;border-radius:50%;background:transparent;color:#fff;cursor:pointer}" +
    ".pwa-pop .pwa-x:hover{background:rgba(255,255,255,.16)}" +
    ".pwa-pop .pwa-x svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}" +
    ".pwa-pop .pwa-body{grid-column:2/4;grid-row:2;display:flex;flex-direction:column;align-items:flex-start;gap:10px}" +
    ".pwa-pop .pwa-go{min-height:36px;padding:0 18px;border:0;border-radius:999px;background:#fff;color:#087653;font:700 14px/1 var(--font,inherit);cursor:pointer}" +
    ".pwa-pop .pwa-go:hover{background:#F1F8F5}" +
    ".pwa-pop ol{margin:0;padding-inline-start:20px;font:400 13.5px/1.7 var(--font,inherit);color:#fff}" +
    ".pwa-pop button:focus-visible{outline:3px solid #fff;outline-offset:2px}" +
    ".pwa-pop[hidden]{display:none}" +
    "@media(min-width:640px){.pwa-pop{max-width:420px}}";

  function ensureCss() {
    if (document.getElementById("pwa-install-css")) return;
    var st = document.createElement("style"); st.id = "pwa-install-css"; st.textContent = CSS; document.head.appendChild(st);
  }

  function ua() { return navigator.userAgent || ""; }
  function platform() {
    var u = ua();
    if (/iPad|iPhone|iPod/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
    if (/Android/i.test(u)) return "android";
    return "desktop";
  }
  function steps(list) { return "<ol>" + list.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ol>"; }

  /* Install instructions for the visitor's device, shown inside the popup when the browser gives no native install dialog. */
  function instructionsHTML() {
    var p = platform();
    if (p === "ios") return steps(["افتح الموقع في متصفح Safari.", "اضغط زر المشاركة (المربع الذي يخرج منه سهم).", "اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة»."]);
    if (p === "android") return steps(["افتح قائمة المتصفح ⋮ في أعلى الشاشة.", "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».", "أكّد بالضغط على «تثبيت»."]);
    if (/Firefox\//.test(ua())) return steps(["هذا المتصفح لا يدعم تثبيت التطبيقات على الكمبيوتر.", "افتح الموقع في Chrome أو Edge ثم اختر «تثبيت مَوْرِد»."]);
    return steps(["ابحث عن أيقونة التثبيت في شريط العنوان، أو افتح قائمة المتصفح ⋮.", "اختر «تثبيت مَوْرِد»."]);
  }

  function dismissed() { try { var t = +localStorage.getItem(DIS_KEY); return !!t && Date.now() - t < COOLDOWN; } catch (e) { return false; } }
  function markDismissed() { try { localStorage.setItem(DIS_KEY, String(Date.now())); } catch (e) {} }

  /* Sign-in / auth callbacks / payment-like screens: never show. Real app: add data-pwa-no-banner to any sensitive view. */
  function sensitiveScreen() {
    var q = location.search + location.hash;
    if (/[?&#](?:code|token|access_token|refresh_token|id_token|token_hash|session|otp)=|type=(?:recovery|signup|invite|magiclink)/i.test(q)) return true;
    if (/\/(?:login|log-in|signin|sign-in|signup|sign-up|register|auth|oauth|callback|checkout|payment|pay|reset|verify|otp|admin|account)(?:[\/.?#-]|$)/i.test(location.pathname)) return true;
    var f = document.querySelectorAll("input[type=password],input[autocomplete=one-time-code],[data-pwa-no-banner]");
    for (var i = 0; i < f.length; i++) { if (f[i].offsetParent !== null || f[i].hasAttribute("data-pwa-no-banner")) return true; } /* only fields that are actually visible */
    return false;
  }
  /* MAWRID integration: the app is a single page routed by location.hash. Private areas are never a place for the banner. */
  var PRIVATE_HASH = /^#\/?(?:dash|cp|admin|account|order|invoice|cart|chat|checkout|pay|payment|wallet|login|register|reset|verify)(?:[\/?#&-]|$)/i;
  function shown(el) { if (!el) return false; var st = getComputedStyle(el); return st.display !== "none" && st.visibility !== "hidden"; }
  /* Full-screen layers of the app that must stay uncovered: splash, onboarding, login, chat, AI panel. */
  function appBusy() {
    var d = document, r = d.documentElement;
    if (PRIVATE_HASH.test(location.hash)) return true;
    if (r.classList.contains("login-open") || shown(d.getElementById("login"))) return true;
    var sp = d.getElementById("splash"); if (sp && !sp.classList.contains("out")) return true;
    var ob = d.getElementById("onb"); if (ob && !ob.classList.contains("out")) return true;
    if (d.querySelector(".mc-app.mc-open, #mdai[data-state=open]") || (d.body && d.body.classList.contains("mc-lock"))) return true;
    return false;
  }
  function typing() {
    var a = document.activeElement;
    return !!a && (/^(?:INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  }

  /* Sit just below the sticky site header so no navigation is covered. */
  function place() {
    if (!pop) return;
    var top = 12, h = document.querySelector(".mh, header");
    if (h) { var r = h.getBoundingClientRect(); if (r.height > 0 && r.top < 40) top = Math.max(12, Math.round(r.bottom) + 8); }
    pop.style.setProperty("--pwa-top", "calc(" + top + "px + env(safe-area-inset-top))");
  }

  var watcher = 0;
  function watch() {
    if (watcher) return;
    watcher = setInterval(function () {
      if (!pop) { clearInterval(watcher); watcher = 0; return; }
      if (appBusy() || sensitiveScreen()) { hidePopup(false); clearInterval(watcher); watcher = 0; tries = 0; setTimeout(tryShow, 2500); return; }
      place();
    }, 700);
  }

  function hidePopup(final) {
    if (final) goneForPage = true;
    if (!pop) return;
    var el = pop; pop = null; el.classList.remove("on");
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 450);
  }

  function nativePrompt() {
    var e = deferred;
    if (!e || busy) return false;
    var r;
    try { r = e.prompt(); } catch (err) { deferred = null; return false; }
    busy = true;
    Promise.resolve(r).then(function () { return e.userChoice; }).then(function (c) {
      deferred = null; busy = false; /* an invitation is single-use; a later beforeinstallprompt re-enables the native path */
      if (c && c.outcome === "accepted") { store("set"); hidePopup(true); }
      else { markDismissed(); hidePopup(true); }
    }, function () { busy = false; });
    return true;
  }

  function showInstructions() {
    if (!pop) return;
    pop.querySelector(".pwa-d").textContent = "اتبع هذه الخطوات لتثبيت التطبيق:";
    var body = pop.querySelector(".pwa-body");
    body.innerHTML = instructionsHTML() + '<button type="button" class="pwa-go pwa-ok">فهمت</button>';
    body.querySelector(".pwa-ok").addEventListener("click", function () { markDismissed(); hidePopup(true); });
    place();
  }

  function showPopup() {
    ensureCss();
    pop = document.createElement("div"); pop.className = "pwa-pop"; pop.setAttribute("role", "region"); pop.setAttribute("aria-label", "تثبيت تطبيق MAWRID");
    pop.innerHTML = '<img src="/pwa/icons/icon-192.png" width="44" height="44" alt="">' +
      '<p class="pwa-t">جرّب MAWRID كتطبيق</p>' +
      '<button type="button" class="pwa-x" aria-label="إغلاق"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div class="pwa-body"><p class="pwa-d">ثبّت التطبيق للوصول إليه بسهولة وسرعة</p><button type="button" class="pwa-go">تثبيت الآن</button></div>';
    pop.querySelector(".pwa-x").addEventListener("click", function () { markDismissed(); hidePopup(true); });
    pop.querySelector(".pwa-go").addEventListener("click", function () { if (!nativePrompt()) showInstructions(); }); /* click = user gesture */
    document.body.appendChild(pop);
    place();
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (pop) pop.classList.add("on"); }); });
  }

  function tryShow() {
    if (pop || goneForPage || isInstalled() || dismissed()) return;
    if (sensitiveScreen() || appBusy() || typing()) { if (tries++ < TRIES_MAX * 10) setTimeout(tryShow, 1500); return; } /* wait while the app shows splash/onboarding/login or the visitor types */
    showPopup();
    watch();
  }

  document.addEventListener("focusin", function (e) { /* started typing: get out of the way (not a dismissal) */
    var t = e.target;
    if (pop && t && (/^(?:INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) hidePopup(false);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && pop && pop.contains(document.activeElement)) { markDismissed(); hidePopup(true); } });
  window.addEventListener("hashchange", function () { if (!pop && !goneForPage) { tries = 0; setTimeout(tryShow, 1500); } }); /* SPA route changed: re-evaluate */
  window.addEventListener("resize", place);
  window.addEventListener("scroll", function () { if (pop) place(); }, { passive: true });

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e; busy = false; /* held until the visitor presses «تثبيت الآن» */
    store("clear"); /* the browser offers install => the app is not installed (e.g. it was uninstalled) */
    if (timerDone) tryShow();
  });
  window.addEventListener("appinstalled", function () { deferred = null; store("set"); hidePopup(true); });

  if (isStandalone()) store("set"); /* remember that this browser has the app */
  setTimeout(function () { timerDone = true; tryShow(); }, DELAY);
})();
