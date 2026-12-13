/* [MAWRID-FIN] قائمة "النشاط المالي" في المحفظة: كل حركة في سطرين قصيرين (العنوان والمبلغ، ثم الطلب والوقت والحالة)،
 * الحركات مجمّعة باليوم، وأيقونة ولون مختلف لكل نوع (دفع، إيصال، رفض، تسوية، صرف، احتجاز، استرداد).
 * يشتغل على الـ HTML الجاهز من mwf-js بدون تعديله. للإزالة: احذف الملف وسطره في index.html. */
(function () {
  "use strict";
  var D = document;
  var SVG = {
    payok: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M14.5 14.5l1.6 1.6 3-3"/>',
    proof: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 17v-6"/><path d="M9.5 13.5L12 11l2.5 2.5"/>',
    start: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M7 14.5h4"/>',
    payno: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M14.5 13.5l4 4M18.5 13.5l-4 4"/>',
    set: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-2.5 6a3 3 0 0 0 5 0z"/><path d="M19 7l-2.5 6a3 3 0 0 0 5 0z"/><path d="M8 21h8"/>',
    setok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9.5"/>',
    out: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
    hold: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    ref: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    gen: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'
  };
  function kind(k, t, st) {
    if (k === "pay") {
      if (/رفض/.test(t)) return "payno";
      if (/تأكيد/.test(t)) return "payok";
      if (/إثبات/.test(t) && /بانتظار إثبات/.test(st)) return "start";
      if (/إثبات/.test(t)) return "proof";
      return "start";
    }
    if (k === "set") return /اعتماد/.test(t) ? "setok" : "set";
    return SVG[k] ? k : "gen";
  }
  var p2 = function (n) { return (n < 10 ? "0" : "") + n; };
  function dayKey(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function dayLbl(d) {
    var now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    if (dayKey(d) === dayKey(now)) return "اليوم";
    if (dayKey(d) === dayKey(y)) return "أمس";
    var M = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    return d.getDate() + " " + M[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? " " + d.getFullYear() : "");
  }

  function fixRow(li) {
    li.classList.add("mw-fr");
    var rt = li.querySelector(".mwf-rt"), st = li.querySelector(".mwf-st"), ra = li.querySelector(".mwf-ra");
    var t = rt ? rt.textContent.trim() : "", s = st ? st.textContent.trim() : "";
    /* الحركة الأولى للدفع: الحالة "بانتظار إثبات الدفع" يعني الإيصال لسه ما اترسل */
    if (rt && /إثبات دفع مُرسَل/.test(t) && /بانتظار إثبات/.test(s)) { rt.textContent = "بدء الدفع، بانتظار الإيصال"; t = rt.textContent; }
    if (rt) rt.setAttribute("title", t);
    var k = kind(li.getAttribute("data-k") || "gen", t, s);
    li.setAttribute("data-mk", k);
    var svg = li.querySelector(".mwf-ri svg"); if (svg) svg.innerHTML = SVG[k];
    /* سطر واحد: رقم الطلب · الوقت */
    var subs = li.querySelectorAll(".mwf-rb > .mwf-rs");
    var meta = subs[0], tm = meta && meta.querySelector("time"), when = null;
    if (tm) { var dd = new Date(tm.getAttribute("datetime")); if (!isNaN(dd)) { when = dd; li.setAttribute("data-day", dayKey(dd)); li.setAttribute("data-dlbl", dayLbl(dd)); } }
    if (meta) {
      var bd = meta.querySelector("bdi"), ref = bd ? bd.textContent.trim() : "";
      var parts = [];
      if (ref) parts.push('<bdi class="mw-fref">' + ref.replace(/[<>&]/g, "") + "</bdi>");
      if (when) parts.push('<time datetime="' + tm.getAttribute("datetime") + '">' + p2(when.getHours()) + ":" + p2(when.getMinutes()) + "</time>");
      else if (tm) parts.push(tm.outerHTML);
      meta.innerHTML = parts.join('<span class="mw-fdot" aria-hidden="true">·</span>');
      meta.classList.add("mw-fmeta");
      if (ref) meta.setAttribute("aria-label", "الطلب " + ref);
    }
    if (st) st.classList.add("mw-fst");
    if (ra) ra.classList.add("mw-fra");
  }
  function fixList(ul) {
    ul.querySelectorAll(":scope > li.mwf-r:not(.mw-fr)").forEach(fixRow);
    ul.querySelectorAll(":scope > li.mw-fday").forEach(function (x) { x.remove(); });
    var last = null;
    ul.querySelectorAll(":scope > li.mwf-r").forEach(function (li) {
      var d = li.getAttribute("data-day");
      if (d && d !== last) {
        var h = D.createElement("li"); h.className = "mw-fday"; h.setAttribute("role", "presentation");
        h.textContent = li.getAttribute("data-dlbl") || d;
        ul.insertBefore(h, li); last = d;
      }
    });
    ul.classList.add("mw-fli");
  }
  var busy = false;
  function scan() {
    if (busy) return; busy = true;
    try { D.querySelectorAll("#mwf .mwf-li, #mwf-hs .mwf-li").forEach(function (ul) { if (ul.querySelector(":scope > li.mwf-r:not(.mw-fr)") || !ul.classList.contains("mw-fli")) fixList(ul); }); }
    catch (e) { try { console.warn("[MAWRID-FIN]", e); } catch (_) {} }
    busy = false;
  }
  var pend = false;
  var mo = new MutationObserver(function () { if (pend || busy) return; pend = true; (window.requestAnimationFrame || setTimeout)(function () { pend = false; scan(); }); });
  function start() { scan(); mo.observe(D.body, { childList: true, subtree: true }); }
  if (D.body) start(); else D.addEventListener("DOMContentLoaded", start);
  window.MWFIN = { scan: scan };
})();
