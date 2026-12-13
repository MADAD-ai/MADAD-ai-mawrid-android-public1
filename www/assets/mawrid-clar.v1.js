/* MAWRID clarity fixes v1
 * 1) Buyer wallet: the big number is order value, not money held. Say so.
 * 2) RFQ "إرسال إلى": hide deleted users and test accounts from the supplier list.
 * 3) Account section strip: sticks under the header with a solid background,
 *    so it is never half hidden behind the see-through header.
 * Remove: delete this file, mawrid-clar.v1.css and their lines in index.html.
 * 4) Buyer cancel button: "إلغاء الطلب" (one supplier) or "إلغاء طلب هذا المورد" (several),
 *    with matching words in the confirm and result dialogs.
 */
(function () {
  "use strict";
  var W = window;

  /* ---------- 1) buyer wallet wording ---------- */
  var BUYER_SUB = "مدفوعاتك وحساب استلام المبالغ المستردة ونشاطك المالي في مكان واحد.";
  var HL_OLD = "قيمة الطلبات النشطة", HL_NEW = "قيمة طلباتك الجارية";
  var NOTE = "مجموع قيمة طلباتك التي لم تكتمل بعد، وليس رصيدًا لديك.";
  var SH_NEW = "تفاصيل طلباتك ومدفوعاتك";
  function txt(el) { return (el && el.textContent || "").trim(); }
  function fixWallet(root) {
    var w = root.querySelector ? root.querySelectorAll(".wlt-buyer") : [];
    for (var i = 0; i < w.length; i++) {
      var box = w[i];
      var p = box.querySelector(".wlt-h p");
      if (p && txt(p).indexOf("رصيدك") === 0) p.textContent = BUYER_SUB;
      var hl = box.querySelectorAll(".wc-hl");
      for (var j = 0; j < hl.length; j++) {
        var h = hl[j];
        if (txt(h) !== HL_OLD) continue;
        h.textContent = HL_NEW;
        var mid = h.closest(".wc-mid");
        if (mid) {
          mid.classList.add("mw-wc-ord");
          if (!mid.querySelector(".mw-wc-note")) {
            var n = document.createElement("p");
            n.className = "mw-wc-note";
            n.textContent = NOTE;
            mid.appendChild(n);
          }
        }
      }
      var sh = box.querySelectorAll(".wc-sh");
      for (var k = 0; k < sh.length; k++) {
        if (txt(sh[k]) === "تفاصيل الأرصدة") {
          sh[k].textContent = SH_NEW;
          var sum = sh[k].closest(".wc-sum");
          if (sum) sum.setAttribute("aria-label", SH_NEW);
        }
      }
    }
  }

  /* ---------- 2) RFQ supplier list ---------- */
  // Deleted accounts come back from the server with this placeholder name.
  // Test accounts are recognised by name only; the lasting fix is a flag on the server.
  var DELETED = /^(مستخدم محذوف|حساب محذوف|deleted user|deleted account)$/i;
  var TEST = /(^|[\s_.-])(push)?test(er|ing)?($|[\s_.-])|pushtest|تجربة|تجريبي/i;
  function okSup(s) {
    var nm = String(s && s.display_name || "").trim();
    if (!nm) return true;
    return !DELETED.test(nm) && !TEST.test(nm);
  }
  W.mwSupOk = okSup;
  function wrapRfq() {
    var orig = W.rfqSupHtml;
    if (typeof orig !== "function" || orig.__mw) return !!(orig && orig.__mw);
    var f = function (msg) {
      try {
        /* RFQ_SUPS is a top-level `let` in app.js, shared with this script */
        if (!msg && Array.isArray(RFQ_SUPS)) {
          var keep = RFQ_SUPS.filter(okSup);
          if (keep.length !== RFQ_SUPS.length) RFQ_SUPS = keep;
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
    f.__mw = true;
    W.rfqSupHtml = f;
    return true;
  }

  /* ---------- 3) sticky section strip ---------- */
  function hdrH() {
    var h = document.querySelector("header");
    if (!h) return 0;
    var cs = getComputedStyle(h);
    if (cs.position !== "sticky" && cs.position !== "fixed") return 0;
    return Math.round(h.getBoundingClientRect().height) || 0;
  }
  function fixStrip(root) {
    var s = root.querySelectorAll ? root.querySelectorAll(".stb[aria-label='أقسام المزيد']") : [];
    if (!s.length) return;
    document.documentElement.style.setProperty("--mw-hdr-h", hdrH() + "px");
    for (var i = 0; i < s.length; i++) s[i].classList.add("mw-stb-st");
  }

  /* ---------- 4) "إلغاء الطلب" بدل "إلغاء القسم" عند المشتري ----------
   * لو الطلب فيه مورد واحد شغّال: "إلغاء الطلب". لو أكتر من مورد: "إلغاء طلب هذا المورد".
   * نفس الكلام في نافذة التأكيد ونافذة النتيجة والرسائل القصيرة. منطق الإلغاء نفسه ما اتغيّر. */
  function secKeys(o) {
    var st = (o && o.st) || {};
    return Object.keys(st).map(function (k) { return { k: k, v: st[k] }; });
  }
  function counts(o) {
    var all = secKeys(o);
    if (!all.length) return { total: 1, active: 1 };
    return { total: all.length, active: all.filter(function (z) { return z.v !== 6; }).length || 1 };
  }
  function orderOf(n) {
    try { return (orders || []).find(function (x) { return x.n == n; }) || null; } catch (e) { return null; }
  }
  var CX = null;
  var TX = {
    one: [
      ["تأكيد إلغاء القسم", "تأكيد إلغاء الطلب"],
      [/<b>سيُلغى قسم المورد «([^»]*)» فقط<\/b> من هذا الطلب\. لا تتأثر أقسام الموردين الآخرين في الطلب نفسه\./, "<b>سيُلغى طلبك من المورد «$1».</b>"],
      ["قيمة هذا القسم", "قيمة هذا الطلب"],
      ["نعم، ألغِ هذا القسم", "نعم، ألغِ الطلب"],
      ["تم إلغاء القسم", "تم إلغاء الطلب"],
      [/أُلغي قسم المورد «([^»]*)» فقط، وبقيت بقية أقسام الطلب كما هي\./, "أُلغي طلبك من المورد «$1»."],
      ["مدفوع لهذا القسم", "مدفوع لهذا الطلب"],
      ["وإلغاء القسم", "وإلغاء الطلب"],
      ["إلغاء القسم", "إلغاء الطلب"],
      ["حالة القسم", "حالة الطلب"],
      ["هذا القسم", "هذا الطلب"]
    ],
    many: [
      ["تأكيد إلغاء القسم", "تأكيد إلغاء طلب المورد"],
      [/<b>سيُلغى قسم المورد «([^»]*)» فقط<\/b> من هذا الطلب\. لا تتأثر أقسام الموردين الآخرين في الطلب نفسه\./, "<b>سيُلغى طلبك من المورد «$1» فقط.</b> طلباتك من الموردين الآخرين في نفس الطلب لا تتأثر."],
      ["قيمة هذا القسم", "قيمة طلب هذا المورد"],
      ["نعم، ألغِ هذا القسم", "نعم، ألغِ طلب هذا المورد"],
      ["تم إلغاء القسم", "تم إلغاء طلب المورد"],
      [/أُلغي قسم المورد «([^»]*)» فقط، وبقيت بقية أقسام الطلب كما هي\./, "أُلغي طلبك من المورد «$1» فقط، وبقية الموردين في الطلب كما هم."],
      ["مدفوع لهذا القسم", "مدفوع لطلب هذا المورد"],
      ["وإلغاء القسم", "وإلغاء طلب المورد"],
      ["إلغاء القسم", "إلغاء طلب المورد"],
      ["حالة القسم", "حالة طلب المورد"],
      ["هذا القسم", "طلب هذا المورد"]
    ]
  };
  function tx(str, mode) {
    if (typeof str !== "string" || !mode || !TX[mode]) return str;
    var L = TX[mode];
    for (var i = 0; i < L.length; i++) {
      var a = L[i][0], b = L[i][1];
      str = typeof a === "string" ? str.split(a).join(b) : str.replace(a, b);
    }
    return str;
  }
  function modeFor(n, key) {
    var c = counts(orderOf(n));
    return c[key] > 1 ? "many" : "one";
  }
  function wrapCancel() {
    var ok = 0;
    if (typeof W.p4BuyerSec1 === "function" && !W.p4BuyerSec1.__mw) {
      var o1 = W.p4BuyerSec1;
      var f1 = function (o, sid, x) {
        var h = o1.apply(this, arguments);
        try {
          if (typeof h === "string" && h.indexOf("القسم") > -1) {
            var c = counts(o);
            var btn = c.active > 1 ? "إلغاء طلب هذا المورد" : "إلغاء الطلب";
            h = h.split(">إلغاء القسم</button>").join(">" + btn + "</button>");
            var many = c.total > 1;
            h = h.split("أُلغي هذا القسم.").join(many ? "أُلغي طلبك من هذا المورد." : "أُلغي هذا الطلب.")
                 .split("رفض المورد هذا القسم.").join(many ? "رفض المورد طلبك." : "رفض المورد هذا الطلب.")
                 .split("انتهت مهلة هذا القسم.").join(many ? "انتهت مهلة رد هذا المورد." : "انتهت مهلة هذا الطلب.");
          }
        } catch (e) {}
        return h;
      };
      f1.__mw = true; W.p4BuyerSec1 = f1; ok++;
    } else if (W.p4BuyerSec1 && W.p4BuyerSec1.__mw) ok++;
    function during(name, key, getN) {
      if (typeof W[name] !== "function") return 0;
      if (W[name].__mw) return 1;
      var orig = W[name];
      var f = function () {
        var prev = CX, args = arguments;
        try { CX = modeFor(getN(args), key); } catch (e) { CX = "one"; }
        var r;
        try { r = orig.apply(this, args); } catch (e) { CX = prev; throw e; }
        Promise.resolve(r).then(function () { CX = prev; }, function () { CX = prev; });
        return r;
      };
      f.__mw = true; W[name] = f; return 1;
    }
    ok += during("p4BuyerCancel", "active", function (a) { return a[0]; });
    during("p4Review", "active", function () { try { return P4.ctx && P4.ctx.n; } catch (e) { return null; } });
    if (typeof W.p4Open === "function" && !W.p4Open.__mw) {
      var o2 = W.p4Open;
      var f2 = function (html) { return o2.call(this, CX ? tx(html, CX) : html); };
      f2.__mw = true; W.p4Open = f2; ok++;
    } else if (W.p4Open && W.p4Open.__mw) ok++;
    if (typeof W.toast === "function" && !W.toast.__mw) {
      var o3 = W.toast;
      var f3 = function (m, k) { return o3.call(this, CX ? tx(m, CX) : m, k); };
      f3.__mw = true; W.toast = f3; ok++;
    } else if (W.toast && W.toast.__mw) ok++;
    return ok >= 4;
  }

  /* ---------- run ---------- */
  function run() { try { fixWallet(document); } catch (e) {} try { fixStrip(document); } catch (e) {} }
  var q = false;
  function sched() { if (q) return; q = true; (W.requestAnimationFrame || setTimeout)(function () { q = false; run(); }); }
  function start() {
    if (!wrapRfq()) { var n = 0, t = setInterval(function () { if (wrapRfq() || ++n > 40) clearInterval(t); }, 250); }
    if (!wrapCancel()) { var n2 = 0, t2 = setInterval(function () { if (wrapCancel() || ++n2 > 40) clearInterval(t2); }, 250); }
    run();
    try { new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    W.addEventListener("resize", function () { document.documentElement.style.setProperty("--mw-hdr-h", hdrH() + "px"); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  W.__mwClar = { fixWallet: fixWallet, fixStrip: fixStrip, okSup: okSup, wrapRfq: wrapRfq, wrapCancel: wrapCancel, tx: tx, counts: counts };
})();
