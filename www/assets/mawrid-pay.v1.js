/* MAWRID payment matching v1 (المرحلة 1)
 * 1) Buyer payment screen: shows the payment code (رمز الدفع) with a copy button,
 *    so the buyer writes it in the Bankak transfer note.
 * 2) Admin payment review: shows each attempt's payment code, and warns when the
 *    transfer number or receipt image is already used by another payment.
 * Needs docs/sql/phase1-payments.sql on the server. Before that SQL runs, this file
 * does nothing (the functions are missing, so nothing is shown).
 * Remove: delete this file, mawrid-pay.v1.css and their lines in index.html.
 */
(function () {
  "use strict";
  if (window.__mwPay1) return;
  window.__mwPay1 = 1;

  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var OFF = false;            /* set when the server functions are missing */
  var CODE = {};              /* sid -> code | "" | Promise */
  var CHK = {};               /* attempt id -> row | null */
  var CHK_BUSY = false;

  function db() { return (typeof MadadDB !== "undefined" && MadadDB && MadadDB.ready) ? MadadDB : null; }
  function missing(e) {
    var c = e && (e.code || ""), m = String(e && (e.message || "") || "");
    return c === "PGRST202" || c === "42883" || /could not find the function|does not exist/i.test(m);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function copy(text, btn) {
    function done(ok) {
      if (!btn) return;
      btn.textContent = ok ? "تم النسخ" : "انسخه يدويًا";
      btn.classList.toggle("ok", !!ok);
      setTimeout(function () { btn.textContent = "نسخ"; btn.classList.remove("ok"); }, 1800);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacy(text)); });
        return;
      }
    } catch (e) {}
    done(legacy(text));
  }
  function legacy(text) {
    try {
      var t = document.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(t);
      return ok;
    } catch (e) { return false; }
  }

  /* ---------- 1) buyer: payment code card ---------- */
  function paySid() {
    var p = String(location.hash || "").slice(1).split("/");
    return p[0] === "v2" && p[1] === "pay" && UUID.test(p[3] || "") ? p[3].toLowerCase() : null;
  }
  function codeCard(code) {
    var box = el("section", "mw-pc");
    box.setAttribute("aria-label", "رمز الدفع");
    var top = el("div", "mw-pc-top");
    top.appendChild(el("span", "mw-pc-lbl", "رمز الدفع"));
    var row = el("div", "mw-pc-row");
    var c = el("b", "mw-pc-code", code);
    c.setAttribute("dir", "ltr");
    var b = el("button", "mw-pc-copy", "نسخ");
    b.type = "button";
    b.setAttribute("aria-label", "نسخ رمز الدفع");
    b.addEventListener("click", function () { copy(code, b); });
    row.appendChild(c); row.appendChild(b);
    box.appendChild(top); box.appendChild(row);
    box.appendChild(el("p", "mw-pc-tip", "اكتب هذا الرمز في خانة التعليق عند التحويل من بنكك، ليطابق فريق مَوْرِد تحويلك بسرعة."));
    return box;
  }
  function placeCode(sid, code) {
    if (!code) return;
    var send = document.querySelector('[data-v2="paySend"]');
    if (!send || document.querySelector(".mw-pc")) return;
    var sec = document.querySelector(".p2-methods");
    sec = sec ? sec.closest(".p2-sec") : document.querySelector(".p2-sec");
    if (!sec || !sec.parentNode) return;
    sec.parentNode.insertBefore(codeCard(code), sec);
  }
  function buyer() {
    var sid = paySid();
    if (!sid || OFF || !document.querySelector('[data-v2="paySend"]') || document.querySelector(".mw-pc")) return;
    var v = CODE[sid];
    if (typeof v === "string") { placeCode(sid, v); return; }
    if (v) return;
    var d = db(); if (!d) return;
    CODE[sid] = d.rpc("buyer_get_payment_code_v2", { p_order_supplier_id: sid }).then(function (r) {
      CODE[sid] = typeof r === "string" ? r : "";
      if (paySid() === sid) placeCode(sid, CODE[sid]);
    }, function (e) {
      if (missing(e)) OFF = true;
      CODE[sid] = "";
    });
  }

  /* ---------- 2) admin: code + duplicate warning ---------- */
  function decorate(btn, row) {
    var panel = btn.closest(".panel");
    if (!panel || panel.querySelector(".mw-pk")) return;
    var box = el("div", "mw-pk");
    if (row && row.payment_code) {
      var l = el("p", "mw-pk-code");
      l.appendChild(document.createTextNode("رمز الدفع: "));
      var c = el("b", null, row.payment_code); c.setAttribute("dir", "ltr");
      l.appendChild(c);
      box.appendChild(l);
    }
    var ref = row ? +row.ref_used_elsewhere || 0 : 0, img = row ? +row.proof_used_elsewhere || 0 : 0;
    if (ref > 0) box.appendChild(el("p", "mw-pk-warn", "رقم العملية مستخدم في " + ref + " دفعة أخرى. راجع قبل القبول."));
    if (img > 0) box.appendChild(el("p", "mw-pk-warn", "صورة الإيصال مستخدمة في " + img + " دفعة أخرى. راجع قبل القبول."));
    if (!box.childNodes.length) return;
    var cta = panel.querySelector(".cta");
    panel.insertBefore(box, cta || null);
  }
  function admin() {
    if (OFF) return;
    var btns = document.querySelectorAll('[data-v2="payOk"][data-a]');
    if (!btns.length) return;
    var need = [];
    for (var i = 0; i < btns.length; i++) {
      var id = String(btns[i].getAttribute("data-a") || "").toLowerCase();
      if (!UUID.test(id)) continue;
      if (id in CHK) decorate(btns[i], CHK[id]);
      else if (need.indexOf(id) < 0) need.push(id);
    }
    if (!need.length || CHK_BUSY) return;
    var d = db(); if (!d) return;
    CHK_BUSY = true;
    need = need.slice(0, 100);
    d.rpc("admin_payment_checks_v2", { p_attempt_ids: need }).then(function (rows) {
      need.forEach(function (id) { CHK[id] = null; });
      (Array.isArray(rows) ? rows : []).forEach(function (r) {
        if (r && r.attempt_id) CHK[String(r.attempt_id).toLowerCase()] = r;
      });
    }, function (e) {
      if (missing(e)) OFF = true;
      need.forEach(function (id) { CHK[id] = null; });
    }).then(function () { CHK_BUSY = false; sched(); });
  }

  var T = 0;
  function run() { T = 0; try { buyer(); } catch (e) {} try { admin(); } catch (e) {} }
  function sched() { if (!T) T = setTimeout(run, 120); }
  window.addEventListener("hashchange", sched);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sched); else sched();
  try { new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
})();
