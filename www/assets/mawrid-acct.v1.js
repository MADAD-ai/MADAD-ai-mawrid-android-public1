/* [MAWRID-ACCT] قسم "حسابي": الإعدادات وعناوين التوصيل ولوحة التحكم والملف الشخصي واللغة والوضع الليلي
 * وتسجيل الخروج في صفحة داخلية واحدة بالقائمة الجانبية، عشان القائمة الرئيسية تبقى قصيرة.
 * وفي صفحات الحساب: شريط الأقسام يعرض أقسام المجموعة الحالية بس، و"المزيد" اسمها "حسابي".
 * ما في أي ميزة اتشالت: كل الروابط موجودة، بس اترتبت. للإزالة: احذف الملف وسطره في index.html. */
(function () {
  "use strict";
  if (typeof moreSections !== "function" || typeof moreHtml !== "function" || typeof moreOpen !== "function") return;

  var EN = false; try { EN = window.MADAD_I18N && MADAD_I18N.lang === "en"; } catch (e) {}
  function en() { try { return !!(window.MADAD_I18N && MADAD_I18N.lang === "en"); } catch (e) { return EN; } }
  function L(ar, e) { return en() ? e : ar; }
  function U() { try { return user || null; } catch (e) { return null; } }
  function role() { var u = U(); return u ? u.role : ""; }
  var W = window.MWACCT = { open: false };
  /* MORE معرّف بـ const في app.js فما بيظهر في window */
  function moreIsOpen() { try { return !!MORE.open; } catch (e) { return false; } }

  /* ---------- القائمة الجانبية ---------- */
  var ACC_BUYER = ["account/overview", "account/wallet", "account/profile", "account/addr", "account/settings"];
  var ACC_SUP = ["dash/wallet", "dash/profile", "dash/verify", "dash/factory", "dash/settings", "dash/manage"];

  function isPref(r) { return r && r.h === undefined && /mb-lang|mb-theme/.test(r.x || ""); }
  function isLogout(r) { return r && r.h === undefined && /logout\(\)/.test(r.a || ""); }

  /* يقسم مخرجات moreSections الأصلية: الرئيسية (قصيرة) وصفحة "حسابي" */
  function split() {
    var src = origSections(), r = role(), accKeys = r === "supplier" ? ACC_SUP : ACC_BUYER;
    var acc = [], prefs = [], logout = null, main = [];
    src.forEach(function (s) {
      if (s.card) { main.push(s); return; }
      var keep = [];
      (s.r || []).forEach(function (x) {
        if (x.h !== undefined && accKeys.indexOf(x.h) > -1) acc.push(x);
        else if (isPref(x)) prefs.push(x);
        else if (isLogout(x)) logout = x;
        else keep.push(x);
      });
      if (keep.length) {
        var t = s.t;
        if (r !== "supplier" && t === "حسابي") t = L("التسوق والعروض", "Shopping & quotes");
        if (r === "supplier" && t === "لوحة المورد") t = "";
        if (!t && keep.some(function (x) { return x.h === "help" || x.h === "support"; })) t = L("المساعدة", "Help");
        main.push({ t: t, r: keep });
      }
    });
    acc.sort(function (a, b) { return accKeys.indexOf(a.h) - accKeys.indexOf(b.h); });
    return { main: main, acc: acc, prefs: prefs, logout: logout };
  }

  var origSections = moreSections;
  moreSections = function () {
    var r = role();
    if (!U() || r === "admin") return origSections();
    var p = split();
    var entry = { t: "", r: [{ a: "mwAcctOpen()", l: L("حسابي", "My account"), ic: "user", x: "mb-keep mw-acct-row" }] };
    var out = [entry].concat(p.main);
    return out;
  };

  function esc2(s) { try { return esc(String(s == null ? "" : s)); } catch (e) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); } }
  var AR = '<svg class="mb-ar" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  var BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function ic(k) { try { return mbI(k); } catch (e) { return ""; } }
  function row(x) {
    if (x.h !== undefined) return '<a class="mb-row" href="#' + x.h + '" onclick="moreClose(true)"><span class="mb-ic">' + ic(x.ic) + '</span><span class="mb-t">' + x.l + "</span>" + (x.n ? '<span class="pill">' + x.n + "</span>" : "") + AR + "</a>";
    var keep = /mb-keep/.test(x.x || "");
    var pressed = /mb-theme/.test(x.x || "") ? ' aria-pressed="' + (function () { try { return themeIs(); } catch (e) { return false; } })() + '"' : "";
    return '<button type="button" class="mb-row ' + (x.x || "") + '" onclick="' + (keep ? "" : "moreClose(true);") + x.a + '"' + pressed + '><span class="mb-ic">' + ic(x.ic) + '</span><span class="mb-t">' + x.l + "</span></button>";
  }
  function sec(t, rows) { return rows.length ? '<section class="mb-sec">' + (t ? "<h3>" + t + "</h3>" : "") + '<div class="mb-list">' + rows.map(row).join("") + "</div></section>" : ""; }

  function avatar() {
    var u = U(), c = "";
    try { c = /^(https:\/\/|data:image\/)/i.test(String(u.avatar || "").trim()) ? String(u.avatar).trim() : ""; } catch (e) {}
    return c ? '<img src="' + esc2(c) + '" alt="">' : ic("user");
  }
  function acctHtml() {
    var u = U(), p = split(), rl = "";
    try { rl = ROLE[u.role] || ""; } catch (e) {}
    var head = '<div class="mb-head mw-acct-h"><button type="button" class="mb-x mw-back" aria-label="' + L("رجوع", "Back") + '" onclick="mwAcctBack()">' + BACK + "</button>" +
      '<div class="mw-acct-tt"><h2 id="mbt">' + L("حسابي", "My account") + "</h2></div>" +
      '<button type="button" class="mb-x" aria-label="' + L("إغلاق", "Close") + '" onclick="moreClose()">' + ic("close") + "</button></div>";
    var card = '<div class="mw-acct-card"><span class="mw-acct-av">' + avatar() + '</span><span class="mw-acct-id"><b>' + esc2(u.name || "") + "</b><small>" + esc2(rl) + "</small></span></div>";
    var accT = role() === "supplier" ? L("حساب المورد", "Supplier account") : L("الحساب", "Account");
    return head + '<div class="mb-body mw-acct-b">' + card +
      sec(accT, p.acc) +
      sec(L("التفضيلات", "Preferences"), p.prefs) +
      (p.logout ? sec("", [p.logout]) : "") + "</div>";
  }

  var origHtml = moreHtml;
  moreHtml = function () {
    if (W.open && U() && role() !== "admin") return acctHtml();
    var h = origHtml.apply(this, arguments);
    /* بطاقة الاسم أعلى القائمة تفتح "حسابي" كمان */
    return h.replace('<div class="mb-user" aria-hidden="false">', '<div class="mb-user mw-user-go" role="button" tabindex="0" aria-label="' + L("حسابي", "My account") + '" onclick="mwAcctOpen()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();mwAcctOpen()}">');
  };

  function paint(focusSel) {
    var s = document.getElementById("mbs");
    if (!s || !moreIsOpen()) return;
    s.innerHTML = moreHtml();
    s.classList.toggle("mw-acct", W.open);
    if (!W.open) { var t = s.querySelector("#mbt"); if (t) t.textContent = L("القائمة", "Menu"); }
    var b = focusSel && s.querySelector(focusSel);
    if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
    var body = s.querySelector(".mb-body"); if (body) body.scrollTop = 0;
  }
  window.mwAcctOpen = function () {
    if (!U()) { try { moreClose(true); showLogin("in"); } catch (e) {} return; }
    if (!moreIsOpen()) { try { moreOpen(); } catch (e) {} }
    W.open = true; paint(".mw-back");
  };
  window.mwAcctBack = function () { W.open = false; paint(".mw-acct-row"); };

  var oOpen = moreOpen;
  moreOpen = function () { W.open = false; var r = oOpen.apply(this, arguments); var s = document.getElementById("mbs"); if (s) s.classList.remove("mw-acct"); return r; };
  var oClose = moreClose;
  moreClose = function () { var r = oClose.apply(this, arguments); W.open = false; var s = document.getElementById("mbs"); if (s) s.classList.remove("mw-acct"); return r; };

  /* ---------- صفحات الحساب: "المزيد" بقت "حسابي"، وشريط أقسام أقصر ---------- */
  try { ACN.main.forEach(function (x) { if (x[0] === "more") x[1] = "حسابي"; }); } catch (e) {}
  try { SNAV.main.forEach(function (x) { if (x[0] === "more") x[1] = "حسابي"; }); } catch (e) {}

  var B_SHOP = ["offers", "saved"], B_ACC = ["overview", "wallet", "profile", "addr", "settings"];
  function trimStrip(keys) {
    var nav = document.querySelector("#app .stb[aria-label='أقسام المزيد']") || document.querySelector(".stb[aria-label='أقسام المزيد']");
    if (!nav) return;
    var on = nav.querySelector(".stt.on"), cur = on ? on.getAttribute("data-k") : "";
    var grp = keys.filter(function (g) { return g.indexOf(cur) > -1; })[0];
    if (!grp) return;
    nav.querySelectorAll(".stt").forEach(function (b) { if (grp.indexOf(b.getAttribute("data-k")) < 0) b.remove(); });
    nav.classList.add("mw-stb");
  }

  function hub(groups) {
    var dc = document.getElementById("dc"); if (!dc) return;
    var h = groups.map(function (g) {
      return '<section class="mw-hub-sec">' + (g.t ? '<h3 class="mw-hub-h">' + g.t + "</h3>" : "") + '<div class="sdh-lks">' + g.r.map(function (x) {
        var icn = ""; try { icn = nhIc(x[2]); } catch (e) {}
        var ch = ""; try { ch = acxIc("chev", "sdh-ch"); } catch (e) {}
        return '<button type="button" class="sdh-lk" onclick="go(\'' + x[0] + '\')"><span class="sdh-ic sm">' + icn + '</span><span class="sdh-lt">' + x[1] + "</span>" + ch + "</button>";
      }).join("") + "</div></section>";
    }).join("");
    dc.innerHTML = '<div class="sdh sdh-ov nh mw-hub" id="nhub"><h2 class="nh-h">' + L("حسابي", "My account") + '</h2><div class="acx-list">' + h + "</div></div>";
  }
  function pick(list, keys) { return keys.map(function (k) { return list.filter(function (x) { return x[0] === k; })[0]; }).filter(Boolean); }

  if (typeof account === "function") {
    var oAcc = account;
    account = function (sec) {
      var r = oAcc.apply(this, arguments);
      try {
        if (U() && role() === "buyer") {
          trimStrip([B_SHOP, B_ACC]);
          if (sec === "more") {
            var m = ACN.more.map(function (x) { return [x[2], x[1], x[3], x[0]]; });
            var byK = function (ks) { return ks.map(function (k) { return m.filter(function (x) { return x[3] === k; })[0]; }).filter(Boolean); };
            hub([{ t: L("الحساب", "Account"), r: byK(B_ACC) }, { t: L("التسوق والعروض", "Shopping & quotes"), r: byK(["offers", "rfq", "saved"]) }]);
          }
        }
      } catch (e) {}
      return r;
    };
  }
  if (typeof dash === "function") {
    var oDash = dash;
    dash = function (sec) {
      var r = oDash.apply(this, arguments);
      try {
        if (U() && role() === "supplier" && sec === "more") {
          var m = SNAV.more.map(function (x) { return ["dash/" + x[0], x[1], x[2], x[0]]; });
          var byK = function (ks) { return ks.map(function (k) { return m.filter(function (x) { return x[3] === k; })[0]; }).filter(Boolean); };
          hub([{ t: L("الحساب والمحفظة", "Account & wallet"), r: byK(["wallet", "profile", "settings", "manage"]) }, { t: L("التوثيق", "Verification"), r: byK(["verify", "factory"]) }]);
        }
      } catch (e) {}
      return r;
    };
  }
})();
