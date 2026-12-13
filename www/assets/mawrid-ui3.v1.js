/* [MAWRID-UI3] تحسينات فوق app.*.js وmadad-v2/madad-chat (بدون تعديل الملفات الأصلية):
 * 1) كرت مراحل الطلب في المحادثة: الزر فوق، والشرح الطويل مطوي. وتمييز "قبل المورد طلبك" عن "بانتظار المورد".
 * 2) رمز الاستلام: نافذة الإصدار مختصرة والزر فوق، وزر "نسخ الرمز" لما يظهر الرمز.
 * 3) قائمة طلباتي: كرت الطلب المقبول من المورد مميّز بلون وشارة وخطوات.
 * 4) الفاتورة: شكل أنظف، وزر الطباعة/الحفظ يفتح شاشة الطباعة في أندرويد (فيها حفظ PDF).
 * 5) بنكك: رقم العملية أرقام فقط و4 أرقام على الأقل، ولصق نص إشعار بنكك يملأ الرقم والتاريخ.
 * 6) إشعارات الهاتف: تسجيل الجهاز تلقائيًا بعد الدخول لو الإذن مسموح.
 * للإزالة: احذف الملف وسطره في index.html. */
(function () {
  "use strict";
  var D = document;
  function en() { try { return !!(window.MADAD_I18N && MADAD_I18N.lang === "en"); } catch (e) { return false; } }
  function L(a, e) { return en() ? e : a; }
  function U() { try { return user || null; } catch (e) { return null; } }
  function T(m, k) { try { toast(m, k); } catch (e) {} }
  function H(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function native() {
    try { var C = window.Capacitor; return !!(C && (C.isNativePlatform ? C.isNativePlatform() : C.getPlatform && C.getPlatform() !== "web")); } catch (e) { return false; }
  }
  function digits(s) { return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); }); }
  function copyText(t) {
    return new Promise(function (res) {
      var done = function (ok) { res(!!ok); };
      try {
        if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(t).then(function () { done(true); }, fb); return; }
      } catch (e) {}
      fb();
      function fb() {
        try {
          var x = D.createElement("textarea"); x.value = t; x.setAttribute("readonly", ""); x.style.cssText = "position:fixed;top:0;opacity:0";
          D.body.appendChild(x); x.select(); var ok = D.execCommand("copy"); x.remove(); done(ok);
        } catch (e) { done(false); }
      }
    });
  }
  var IC = {
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    paste: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v3H9z"/><path d="M7 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1"/><path d="M9 12h6M9 16h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>'
  };

  /* ================= 1) كرت مراحل الطلب (bsc) ================= */
  var BSC_OPEN = {};
  var ACC_T = ["المورد يُعدّ الفاتورة", "The supplier is preparing the invoice"];
  var WAIT_T = ["بانتظار المورد", "Waiting for the supplier"];
  function fixBsc(el) {
    if (!el || el.classList.contains("mw-bsc")) return;
    el.classList.add("mw-bsc");
    var bd = el.querySelector(".bsc-bd"); if (!bd) return;
    var t = bd.querySelector(".bsc-t"), title = t ? t.textContent.trim() : "";
    var s = bd.querySelector(".bsc-s"), x = bd.querySelector(".bsc-x"), bt = bd.querySelector(".bsc-bt");
    if (ACC_T.indexOf(title) > -1) {
      el.classList.add("mw-bsc-acc");
      if (!bd.querySelector(".bsc-chip")) {
        var c = D.createElement("span"); c.className = "bsc-chip mw-chip-acc"; c.textContent = L("✓ قبل المورد طلبك", "✓ Supplier accepted");
        bd.insertBefore(c, t);
      }
    } else if (WAIT_T.indexOf(title) > -1) el.classList.add("mw-bsc-wait");
    /* الزر فوق، تحت العنوان مباشرة */
    if (bt && t && t.nextSibling !== bt) bd.insertBefore(bt, t.nextSibling);
    /* الشرح الطويل يتطوى */
    var len = (s ? s.textContent.length : 0) + (x ? x.textContent.length : 0);
    if (len > 110 && (s || x)) {
      var key = title || "k";
      var d = D.createElement("details"); d.className = "mw-bsc-more";
      if (BSC_OPEN[key]) d.open = true;
      d.addEventListener("toggle", function () { BSC_OPEN[key] = d.open; });
      var sm = D.createElement("summary"); sm.innerHTML = "<span>" + H(bt ? L("تعليمات مهمة قبل الاستلام", "Important before receipt") : L("التفاصيل", "Details")) + "</span>" + IC.chev;
      d.appendChild(sm);
      if (s) d.appendChild(s); if (x) d.appendChild(x);
      bd.appendChild(d);
    }
  }

  /* ================= 2) رمز الاستلام ================= */
  function fixIssueDlg(box) {
    if (box.classList.contains("mw-otpi")) return;
    box.classList.add("mw-otpi");
    var h = box.querySelector("h3"), cta = box.querySelector(".cta"), err = box.querySelector("#v2e");
    var lab = null; box.querySelectorAll("label").forEach(function (l) { if (l.querySelector("input[type=checkbox]")) lab = l; });
    var notes = [].slice.call(box.querySelectorAll(".note, p.sm-t"));
    if (!h || !cta) return;
    var lead = D.createElement("p"); lead.className = "mw-otpi-lead";
    lead.textContent = L("لا تعطِ الرمز للمورد إلا بعد فحص البضاعة وقبولها.", "Give the code only after inspecting and accepting the goods.");
    var anchor = h.nextSibling;
    box.insertBefore(lead, anchor);
    if (lab) { lab.classList.add("mw-otpi-ack"); box.insertBefore(lab, anchor); }
    if (err) box.insertBefore(err, anchor);
    box.insertBefore(cta, anchor);
    if (notes.length) {
      var d = D.createElement("details"); d.className = "mw-otpi-more";
      var sm = D.createElement("summary"); sm.innerHTML = "<span>" + H(L("تعليمات الفحص والاستلام", "Inspection and receipt rules")) + "</span>" + IC.chev;
      d.appendChild(sm); notes.forEach(function (n) { d.appendChild(n); });
      box.appendChild(d);
    }
  }
  function fixCodeDlg(box) {
    if (box.classList.contains("mw-otps")) return;
    var v = box.querySelector("#v2otpv"); if (!v) return;
    box.classList.add("mw-otps");
    var h = box.querySelector("h3");
    var wrap = D.createElement("div"); wrap.className = "mw-code";
    v.parentNode.insertBefore(wrap, v); wrap.appendChild(v);
    var b = D.createElement("button"); b.type = "button"; b.className = "btn mw-copy";
    b.innerHTML = IC.copy + "<span>" + H(L("نسخ الرمز", "Copy code")) + "</span>";
    b.onclick = function () {
      var code = digits(v.textContent || "").replace(/\D/g, "");
      if (!code) return;
      copyText(code).then(function (ok) {
        if (ok) {
          b.classList.add("done"); b.innerHTML = IC.ok + "<span>" + H(L("تم النسخ", "Copied")) + "</span>";
          T(L("تم نسخ رمز الاستلام.", "Receipt code copied."), "ok");
          setTimeout(function () { b.classList.remove("done"); b.innerHTML = IC.copy + "<span>" + H(L("نسخ الرمز", "Copy code")) + "</span>"; }, 2200);
        } else T(L("تعذّر النسخ تلقائيًا. اضغط مطولًا على الرمز لنسخه.", "Couldn't copy. Long-press the code to copy it."), "err");
      });
    };
    wrap.appendChild(b);
    /* الرمز وزر النسخ أول حاجة تحت العنوان، والتنبيهات تحت */
    if (h && h.nextSibling !== wrap) box.insertBefore(wrap, h.nextSibling);
    var rows = [].slice.call(box.querySelectorAll(".row"));
    rows.forEach(function (r) { r.classList.add("mw-code-row"); box.insertBefore(r, wrap.nextSibling); });
    box.querySelectorAll(".note").forEach(function (n) { n.classList.add("mw-code-note"); });
  }
  function onDlg(o) {
    var box = o.querySelector(".v2b"); if (!box) return;
    var h = box.querySelector("h3"), t = h ? h.textContent.trim() : "";
    if (box.querySelector("#v2otpv")) fixCodeDlg(box);
    else if (t === "إصدار رمز الاستلام" || t === "Issue receipt code") fixIssueDlg(box);
  }

  /* ================= 5) بنكك ================= */
  function isBankak() {
    var m = D.getElementById("v2p_m"), k = m ? String(m.value || "").toLowerCase() : "";
    if (/bankak|bok|بنكك/.test(k)) return true;
    var r = D.querySelector("input[name=v2p_mr]:checked"), card = r && r.closest(".p2-m");
    var nm = card && card.querySelector(".p2-mn") ? card.querySelector(".p2-mn").textContent : "";
    return /بنكك|bankak/i.test(nm);
  }
  function refErr(v) {
    var d = digits(v).replace(/[\s-]/g, "");
    if (!/^\d+$/.test(d)) return L("رقم عملية بنكك أرقام فقط.", "The Bankak transaction number is digits only.");
    if (d.length < 4) return L("رقم عملية بنكك ناقص: لازم يكون 4 أرقام على الأقل.", "The Bankak transaction number needs at least 4 digits.");
    return "";
  }
  function parseBankak(txt) {
    var s = digits(txt).replace(/‏|‎/g, "");
    var out = {};
    var m = s.match(/(?:رقم\s*(?:ال)?(?:عملية|معاملة|مرجع|إشعار|اشعار|العملية|المعاملة)|Trans(?:action)?\.?\s*(?:ID|No\.?|Number|Ref(?:erence)?)|Ref(?:erence)?\.?\s*(?:No\.?|Number)?|TRX\s*(?:ID)?)\s*[:：#\-–]?\s*([0-9][0-9 ]{3,})/i);
    if (m) out.ref = m[1].replace(/\s/g, "");
    var a = s.match(/(?:بمبلغ|مبلغ|المبلغ|Amount|amt)\s*[:：]?\s*(?:SDG|ج\.?\s*س\.?|جنيه)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) || s.match(/(?:SDG|ج\.?\s*س)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) || s.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:SDG|ج\.?\s*س|جنيه)/i);
    if (a) out.amt = +a[1].replace(/,/g, "");
    var t = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:[^\d]{1,6}(\d{1,2}):(\d{2}))?/) || null;
    var iso = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    var y, mo, dd, hh = 0, mi = 0;
    if (iso) { y = +iso[1]; mo = +iso[2]; dd = +iso[3]; hh = +(iso[4] || 0); mi = +(iso[5] || 0); }
    else if (t) { dd = +t[1]; mo = +t[2]; y = +t[3]; if (y < 100) y += 2000; hh = +(t[4] || 0); mi = +(t[5] || 0); if (mo > 12 && dd <= 12) { var z = mo; mo = dd; dd = z; } }
    if (y && mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31) {
      var dt = new Date(y, mo - 1, dd, hh, mi);
      if (!isNaN(dt) && dt <= new Date(Date.now() + 6e4)) {
        var p = function (n) { return (n < 10 ? "0" : "") + n; };
        out.when = dt.getFullYear() + "-" + p(dt.getMonth() + 1) + "-" + p(dt.getDate()) + "T" + p(dt.getHours()) + ":" + p(dt.getMinutes());
        out.hasTime = !!(iso ? iso[4] : t && t[4]);
      }
    }
    return out;
  }
  function payForm() {
    var r = D.getElementById("v2p_r"); if (!r || r.dataset.mw) return;
    r.dataset.mw = "1";
    var box = r.parentNode;
    var hint = D.createElement("p"); hint.className = "mw-ref-hint"; hint.id = "mw_ref_h";
    var tool = D.createElement("div"); tool.className = "mw-bk";
    tool.innerHTML = '<button type="button" class="mw-bk-b" id="mw_bk_open">' + IC.paste + "<span>" + H(L("لصق إشعار بنكك", "Paste Bankak notification")) + "</span></button>" +
      '<div class="mw-bk-p" id="mw_bk_p" hidden><label class="p2-fl" for="mw_bk_t">' + H(L("انسخ نص إشعار أو رسالة بنكك والصقه هنا", "Copy the Bankak notification or SMS text and paste it here")) + "</label>" +
      '<textarea id="mw_bk_t" class="p2-in" rows="3" dir="auto" placeholder="' + H(L("مثال: تم تحويل مبلغ ... رقم العملية: ...", "e.g. Transfer of ... Transaction ID: ...")) + '"></textarea>' +
      '<div class="mw-bk-row"><button type="button" class="btn o sm" id="mw_bk_cb">' + H(L("لصق من الحافظة", "Paste from clipboard")) + '</button><button type="button" class="btn sm" id="mw_bk_go">' + H(L("استخراج البيانات", "Read details")) + "</button></div>" +
      '<p class="mw-bk-out" id="mw_bk_o" role="status"></p><p class="mw-bk-fine">' + H(L("التطبيق ما بيقرأ إشعاراتك ولا رسائلك براه. بيقرأ بس النص اللي إنت بتلصقه هنا.", "The app never reads your notifications or messages. It only reads the text you paste here.")) + "</p></div>";
    box.appendChild(hint); box.appendChild(tool);
    function sync() {
      var bk = isBankak();
      tool.hidden = !bk;
      if (bk) { r.setAttribute("inputmode", "numeric"); r.setAttribute("placeholder", L("مثال: 1234", "e.g. 1234")); hint.textContent = L("رقم العملية من تطبيق بنكك: أرقام فقط، 4 أرقام على الأقل.", "Bankak transaction number: digits only, at least 4."); }
      else { r.removeAttribute("inputmode"); r.removeAttribute("placeholder"); hint.textContent = ""; }
      r.classList.remove("mw-bad");
    }
    D.addEventListener("change", function (e) { if (e.target && (e.target.name === "v2p_mr" || e.target.id === "v2p_m")) setTimeout(sync, 0); }, true);
    r.addEventListener("input", function () {
      if (!isBankak()) return;
      var v = digits(r.value), c = v.replace(/[^\d]/g, "");
      if (v !== c) r.value = c;
      r.classList.toggle("mw-bad", c.length > 0 && c.length < 4);
    });
    var tg = tool.querySelector("#mw_bk_open"), pn = tool.querySelector("#mw_bk_p"), ta = tool.querySelector("#mw_bk_t"), o = tool.querySelector("#mw_bk_o");
    tg.onclick = function () { pn.hidden = !pn.hidden; if (!pn.hidden) try { ta.focus(); } catch (e) {} };
    tool.querySelector("#mw_bk_cb").onclick = function () {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (t) { ta.value = t || ""; run(); }, function () { o.textContent = L("ما قدرنا نقرأ الحافظة. اضغط مطولًا في المربع واختار لصق.", "Couldn't read the clipboard. Long-press the box and choose Paste."); });
          return;
        }
      } catch (e) {}
      o.textContent = L("اضغط مطولًا في المربع واختار لصق.", "Long-press the box and choose Paste.");
    };
    tool.querySelector("#mw_bk_go").onclick = run;
    ta.addEventListener("paste", function () { setTimeout(run, 0); });
    function run() {
      var p = parseBankak(ta.value || ""), msg = [];
      if (!String(ta.value || "").trim()) { o.textContent = L("الصق نص الإشعار أول.", "Paste the notification text first."); return; }
      if (p.ref) {
        if (p.ref.length < 4) msg.push(L("رقم العملية في النص أقل من 4 أرقام، راجعه.", "The transaction number in the text has fewer than 4 digits."));
        else { r.value = p.ref; r.classList.remove("mw-bad"); msg.push(L("رقم العملية: ", "Transaction number: ") + p.ref); }
      } else msg.push(L("ما لقينا رقم العملية في النص. اكتبه بإيدك.", "No transaction number found. Type it in."));
      var tEl = D.getElementById("v2p_t");
      if (p.when && tEl) {
        var max = tEl.getAttribute("max");
        if (!max || p.when <= max) { tEl.value = p.when; msg.push(L("التاريخ: ", "Date: ") + p.when.replace("T", " ") + (p.hasTime ? "" : L(" (راجع الساعة)", " (check the time)"))); }
      }
      if (p.amt != null) {
        var need = +String((D.getElementById("v2p_a") || {}).value || "").replace(/[^\d.]/g, "");
        if (need && Math.abs(need - p.amt) > 0.5) msg.push(L("تنبيه: المبلغ في الإشعار ", "Note: the amount in the notification is ") + p.amt.toLocaleString("en-US") + L(" لا يطابق المبلغ المطلوب ", ", which differs from the amount due ") + need.toLocaleString("en-US") + ".");
        else if (need) msg.push(L("المبلغ يطابق المطلوب.", "The amount matches."));
      }
      o.textContent = msg.join(" · ");
    }
    sync();
  }
  /* يمنع إرسال الإثبات برقم عملية بنكك ناقص (قبل معالج التطبيق الأصلي) */
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-v2="paySend"]');
    if (!b || !isBankak()) return;
    var r = D.getElementById("v2p_r"), er = D.getElementById("v2p_e");
    var m = refErr(r ? r.value : "");
    if (m) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (er) er.textContent = m;
      if (r) { r.classList.add("mw-bad"); try { r.focus(); } catch (x) {} }
    } else if (r) r.value = digits(r.value).replace(/[^\d]/g, "");
  }, true);

  /* ================= 3) كرت الطلب المقبول في "طلباتي" ================= */
  if (typeof bxCard === "function") {
    var oCard = bxCard;
    bxCard = function (I) {
      var h = oCard.apply(this, arguments);
      try {
        if (I && I.ws === "awaiting_invoice" && typeof h === "string" && h.indexOf('<article class="panel so bx') > -1 && h.indexOf("mw-acc") < 0) {
          var steps = [L("إرسال الطلب", "Order sent"), L("تأكيد المورد", "Supplier accepted"), L("الفاتورة", "Invoice"), L("الدفع", "Payment")].map(function (l, k) {
            return '<li class="' + (k < 2 ? "done" : k === 2 ? "now" : "") + '"><i></i><span>' + l + "</span></li>";
          }).join("");
          var rb = '<div class="mw-acc-rb" role="status"><span class="mw-acc-ic">' + IC.check + '</span><span><b>' + L("قبل المورد طلبك", "The supplier accepted your order") + "</b><small>" + L("بيجهّز الفاتورة الآن، وبننبّهك أول ما تصدر.", "They're preparing the invoice. We'll notify you when it's issued.") + '</small></span></div><ol class="mw-steps mw-acc-steps">' + steps + "</ol>";
          h = h.replace('<article class="panel so bx', '<article class="panel so bx mw-acc');
          var i = h.indexOf('<div class="so-st">'), j = i > -1 ? h.indexOf("</div></div>", i) : -1;
          if (j > -1) { j += 12; h = h.slice(0, j) + rb + h.slice(j); }
        }
      } catch (e) {}
      return h;
    };
  }

  /* ================= 4) الفاتورة: شكل أنظف + طباعة أندرويد ================= */
  if (typeof p4InvHtml === "function") {
    var oInv = p4InvHtml;
    p4InvHtml = function (o, sid, v, canReview, slaH) {
      try {
        var s = sup(sid), bn = o.bname || "—", vl = P4_VER[v.ver - 1] || "النسخة " + v.ver, rej = /^rejected$/i.test(String(v.review || ""));
        var T2 = p4Tot(v), cur = v.cur && !/^(SDG|SDP)$/i.test(String(v.cur)) ? esc(String(v.cur)) : "ج.س";
        var money = function (n) { return n == null ? "—" : fmt(n) + " <small>" + cur + "</small>"; };
        var items = (v.items || []).map(function (i) {
          return '<li class="mwi-it"><div class="mwi-in"><b>' + esc(i.n == null ? "—" : String(i.n)) + "</b><small>" + (i.q == null ? "—" : fmt(i.q)) + " × " + (i.u == null ? "—" : fmt(i.u)) + '</small></div><b class="mwi-iv">' + (i.t == null ? "—" : fmt(i.t)) + "</b></li>";
        }).join("") || '<li class="mwi-it mwi-empty">لا توجد أصناف في هذه النسخة.</li>';
        var st = esc(p4RevLbl(v.review));
        return '<div class="p4-v mwi" dir="rtl">' +
          '<div class="mwi-hd"><img src="' + LOGO + '" alt="مَوْرِد" class="mwi-logo"><div class="mwi-ttl"><b>فاتورة</b><span>رقم ' + (v.no != null ? esc(String(v.no)) : "—") + "</span></div>" +
          '<span class="pill mwi-st' + (rej ? " bad" : "") + '">' + st + "</span></div>" +
          '<dl class="mwi-meta"><div><dt>الطلب</dt><dd>#' + esc(String(o.sh || o.n)) + "</dd></div><div><dt>تاريخ الإصدار</dt><dd>" + (v.at ? dt(v.at) : "—") + "</dd></div>" +
          "<div><dt>المورد</dt><dd>" + esc(s ? s.n : "مورد") + "</dd></div><div><dt>المشتري</dt><dd>" + esc(bn) + "</dd></div>" +
          '<div class="mwi-w"><dt>النسخة</dt><dd>' + esc(vl) + " (" + (v.ver == null ? "—" : v.ver) + " من 3) · تاريخ الطلب " + dt(o.t) + "</dd></div></dl>" +
          '<h4 class="mwi-h">الأصناف</h4><ul class="mwi-its">' + items + "</ul>" +
          '<div class="mwi-tot"><div><span>قيمة البضاعة</span><b>' + money(T2.g) + "</b></div><div><span>رسوم التوصيل</span><b>" + money(T2.d) + '</b></div><div class="mwi-grand"><span>الإجمالي النهائي</span><b>' + money(T2.t) + "</b></div></div>" +
          (slaH || "") + (v.reason ? '<div class="note" role="status"><b>سبب الرفض:</b> ' + esc(String(v.reason)) + "</div>" : "") +
          (canReview ? '<div class="cta noprint p4-ver mwi-act"><button class="btn sm" onclick="p4Review(\'' + esc(String(v.id)) + "','accepted'," + v.ver + ')">قبول الفاتورة</button><button class="btn o sm" onclick="p4Review(\'' + esc(String(v.id)) + "','rejected'," + v.ver + ')">رفض الفاتورة</button></div>' + (v.ver >= 3 ? '<div class="sm-t noprint p4-ver" role="alert">هذه آخر نسخة مسموحة: رفضها يلغي هذا القسم من الطلب.</div>' : "") : "") +
          (U() && U().role === "supplier" && p4CommNote() ? '<p class="sm-t mwi-fine">' + esc(p4CommNote()) + "</p>" : "") +
          '<p class="mwi-foot">صادرة من منصة مَوْرِد · MAWRID</p></div>';
      } catch (e) { try { console.warn("[MAWRID-UI3] invoice", e); } catch (x) {} return oInv.apply(this, arguments); }
    };
  }
  var oPrint = window.print ? window.print.bind(window) : function () {};
  function printName() {
    var n = "";
    try { var el = D.querySelector("#p4_ov .mwi-ttl span, #p4_ov .p4-v .sm-t, .inv"); n = el ? digits(el.textContent).replace(/[^\dA-Za-z#-]/g, " ").trim().split(/\s+/).filter(function (x) { return /\d/.test(x); })[0] || "" : ""; } catch (e) {}
    return "MAWRID-Invoice" + (n ? "-" + n.replace(/#/g, "") : "");
  }
  window.print = function () {
    var P = null; try { P = native() && window.Capacitor.Plugins && window.Capacitor.Plugins.MawridPrint; } catch (e) {}
    if (P && typeof P.print === "function") {
      P.print({ name: printName() }).catch(function () { T(L("تعذّر فتح شاشة الطباعة. حدّث التطبيق لآخر نسخة.", "Couldn't open printing. Update the app."), "err"); });
      return;
    }
    if (native()) { T(L("الطباعة تحتاج آخر نسخة من التطبيق.", "Printing needs the latest app version."), "err"); return; }
    return oPrint();
  };
  /* زر الطباعة: اسم أوضح */
  function fixPrintBtns(root) {
    (root || D).querySelectorAll('button[onclick="window.print()"]:not(.mw-pb)').forEach(function (b) {
      b.classList.add("mw-pb");
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/></svg><span>' + H(L("طباعة أو حفظ PDF", "Print or save PDF")) + "</span>";
    });
  }

  /* ================= 6) إشعارات الهاتف: تسجيل الجهاز بعد الدخول ================= */
  var synced = null, lastSync = 0;
  function pushSync(force) {
    try {
      var u = U(), M = window.MawridPush;
      if (!u || !M || !native() || typeof M.sync !== "function") return;
      if (!force && synced === u.id && Date.now() - lastSync < 6 * 36e5) return;
      synced = u.id; lastSync = Date.now();
      Promise.resolve(M.sync(true)).then(function (r) { if (!r || r.reason === "failed") synced = null; }, function () { synced = null; });
    } catch (e) {}
  }
  var tries = 0, tm = setInterval(function () { tries++; if (U()) { pushSync(false); } if (tries > 40) clearInterval(tm); }, 3000);
  D.addEventListener("visibilitychange", function () { if (D.visibilityState === "visible") pushSync(false); });
  window.addEventListener("hashchange", function () { pushSync(false); });

  /* ================= مراقب الصفحة ================= */
  function scan(root) {
    root = root || D;
    if (root.querySelectorAll) {
      root.querySelectorAll(".bsc:not(.mw-bsc)").forEach(fixBsc);
      if (root.classList && root.classList.contains("bsc")) fixBsc(root);
      root.querySelectorAll(".v2o").forEach(onDlg);
      if (root.classList && root.classList.contains("v2o")) onDlg(root);
      if (D.getElementById("v2p_r")) payForm();
      fixPrintBtns(root.nodeType === 1 ? root : D);
    }
  }
  var pend = false;
  var mo = new MutationObserver(function () {
    if (pend) return; pend = true;
    (window.requestAnimationFrame || setTimeout)(function () { pend = false; scan(D); });
  });
  function start() { scan(D); mo.observe(D.body, { childList: true, subtree: true }); }
  if (D.body) start(); else D.addEventListener("DOMContentLoaded", start);

  window.MWUI3 = { parseBankak: parseBankak, refErr: refErr, fixBsc: fixBsc, onDlg: onDlg };
})();
