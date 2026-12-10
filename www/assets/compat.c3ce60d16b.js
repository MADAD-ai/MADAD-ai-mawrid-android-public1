/* MAWRID compat: small polyfills so the app also runs on older Android WebView (Chrome ~61+).
   Everything is guarded: on modern browsers this file does nothing. */
(function () {
  "use strict";
  function def(o, n, f) { try { if (!o[n]) Object.defineProperty(o, n, { value: f, writable: true, configurable: true }); } catch (e) {} }

  /* ---- JS APIs ---- */
  function at(i) { var s = this; i = Math.trunc(i) || 0; if (i < 0) i += s.length; return i < 0 || i >= s.length ? undefined : s[i]; }
  def(Array.prototype, "at", at);
  def(String.prototype, "at", function (i) { return at.call(String(this), i); });
  def(Array.prototype, "flat", function (d) {
    d = d === undefined ? 1 : Number(d); var out = [];
    (function f(a, l) { for (var i = 0; i < a.length; i++) { if (!(i in a)) continue; var v = a[i]; if (Array.isArray(v) && l > 0) f(v, l - 1); else out.push(v); } })(this, d);
    return out;
  });
  def(Array.prototype, "flatMap", function (fn, t) { return Array.prototype.map.call(this, fn, t).flat(1); });
  def(Object, "fromEntries", function (it) { var o = {}; for (var e of it) o[e[0]] = e[1]; return o; });
  def(Object, "hasOwn", function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  if (typeof Promise !== "undefined" && !Promise.allSettled) {
    Promise.allSettled = function (ps) {
      return Promise.all(Array.prototype.map.call(ps, function (p) {
        return Promise.resolve(p).then(function (v) { return { status: "fulfilled", value: v }; }, function (r) { return { status: "rejected", reason: r }; });
      }));
    };
  }

  /* ---- CSS aspect-ratio (Chrome < 88): size elements from the ratios declared in the app's own stylesheets ---- */
  var native = false;
  try { native = !!(window.CSS && CSS.supports && CSS.supports("aspect-ratio", "1/1")); } catch (e) {}
  if (native && !window.__mwForceAR) return;

  var rules = [], ready = false, timer = 0;
  function ratioOf(v) {
    v = String(v || "").trim().toLowerCase();
    if (v === "auto") return 0;                       /* reset */
    if (/^auto\b/.test(v)) return -1;                 /* "auto 4/3": intrinsic size wins -> leave alone */
    var m = /^(\d*\.?\d+)\s*(?:\/\s*(\d*\.?\d+))?$/.exec(v);
    return m ? (+m[1]) / (m[2] ? +m[2] : 1) : -1;
  }
  function parse(css, ctx) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, "");
    var i = 0, n = css.length;
    while (i < n) {
      var b = css.indexOf("{", i); if (b < 0) break;
      var head = css.slice(i, b).trim(), depth = 1, j = b + 1;
      while (j < n && depth) { var c = css.charAt(j); if (c === "{") depth++; else if (c === "}") depth--; j++; }
      var body = css.slice(b + 1, j - 1);
      if (/^@media/i.test(head)) {
        var ok = true; try { ok = window.matchMedia(head.replace(/^@media\s*/i, "")).matches; } catch (e) {}
        if (ok) parse(body, ctx);
      } else if (head.charAt(0) !== "@") {
        var m = /(?:^|;)\s*aspect-ratio\s*:\s*([^;]+)/.exec(body);
        if (m) { var r = ratioOf(m[1]); head.split(",").forEach(function (s) { s = s.trim(); if (s) ctx.push({ sel: s, r: r }); }); }
      }
      i = j;
    }
  }
  function apply() {
    timer = 0;
    var els = [], seen = [];
    rules.forEach(function (rule) {
      var list; try { list = document.querySelectorAll(rule.sel); } catch (e) { return; }
      for (var k = 0; k < list.length; k++) { var el = list[k], idx = seen.indexOf(el); if (idx < 0) { seen.push(el); els.push({ el: el, r: rule.r }); } else els[idx].r = rule.r; }
    });
    els.forEach(function (x) {
      var el = x.el;
      if (x.r > 0) {
        var w = el.getBoundingClientRect().width;
        if (w > 0) { el.style.height = Math.round(w / x.r) + "px"; el.setAttribute("data-mwar", "1"); }
      } else if (el.getAttribute("data-mwar")) { el.style.height = ""; el.removeAttribute("data-mwar"); }
    });
  }
  function sched() { if (!timer) timer = setTimeout(apply, 120); }
  function start() {
    var links = [].slice.call(document.querySelectorAll('link[rel="stylesheet"]')).filter(function (l) { return /^\/assets\//.test(l.getAttribute("href") || ""); });
    var pending = links.length;
    if (!pending) return;
    links.forEach(function (l, idx) {
      var x = new XMLHttpRequest(); x.open("GET", l.getAttribute("href"));
      x.onload = function () { var part = []; try { parse(x.responseText, part); } catch (e) {} links[idx] = part; if (!--pending) done(); };
      x.onerror = function () { links[idx] = []; if (!--pending) done(); };
      x.send();
    });
    function done() {
      rules = [].concat.apply([], links.map(function (p) { return Array.isArray(p) ? p : []; })); ready = true; apply();
      try { new MutationObserver(sched).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] }); } catch (e) {}
      window.addEventListener("resize", sched); window.addEventListener("orientationchange", sched); window.addEventListener("load", sched);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.__mwArApply = function () { return ready ? (apply(), rules.length) : -1; };
})();
