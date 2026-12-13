/* MAWRID chat screen polish v1
 * 1) Order stages strip: scrolls so the current stage is in view.
 * 2) Empty conversation: quick-start messages the user can tap to fill the box (nothing is sent until they press send).
 * Remove: delete this file, mawrid-chat.v1.css and their lines in index.html.
 */
(function () {
  "use strict";
  if (window.__mwChat) return;
  var W = window;

  function role() { try { return (typeof user !== "undefined" && user && user.role) || ""; } catch (e) { return ""; } }
  var QS = {
    buyer: ["هل الكمية المطلوبة متوفرة؟", "متى يمكن التسليم؟", "هل السعر نهائي؟"],
    supplier: ["استلمت طلبك وسأرد عليك قريبًا.", "الكمية متوفرة.", "أحتاج توضيحًا بخصوص الطلب."]
  };

  function centerStage(root) {
    var lists = root.querySelectorAll ? root.querySelectorAll(".mc-sl:not([data-mw])") : [];
    for (var i = 0; i < lists.length; i++) {
      var ol = lists[i];
      ol.setAttribute("data-mw", "1");
      var now = ol.querySelector(".mc-s.now");
      if (!now) continue;
      try {
        var ob = ol.getBoundingClientRect(), nb = now.getBoundingClientRect();
        ol.scrollLeft += (nb.left + nb.width / 2) - (ob.left + ob.width / 2);
      } catch (e) {}
    }
  }

  function quickStarts(root) {
    var box = root.querySelector ? root.querySelector("#mcMsgs > .mc-st") : null;
    var ta = document.getElementById("mcTa");
    if (!box || !ta || box.querySelector(".mw-qs")) return;
    if ((box.textContent || "").indexOf("لا توجد رسائل بعد") === -1) return;
    var list = QS[role()] || QS.buyer;
    var wrap = document.createElement("div");
    wrap.className = "mw-qs";
    wrap.setAttribute("aria-label", "رسائل سريعة");
    list.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = t;
      b.addEventListener("click", function () {
        var a = document.getElementById("mcTa");
        if (!a) return;
        a.value = t;
        try { a.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
        a.focus();
      });
      wrap.appendChild(b);
    });
    box.appendChild(wrap);
  }

  function run() {
    try { centerStage(document); } catch (e) {}
    try { quickStarts(document); } catch (e) {}
  }
  var q = false;
  function sched() { if (q) return; q = true; (W.requestAnimationFrame || setTimeout)(function () { q = false; run(); }); }
  function start() {
    run();
    try { new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  W.__mwChat = { centerStage: centerStage, quickStarts: quickStarts };
})();
