/* [MAWRID-CATS] شريط الأقسام أعلى شاشة الأقسام: شرائح بسطر واحد، زر "الكل"، أيقونة مناسبة لكل قسم وحالة اختيار واضحة.
   يغلّف catSync فقط (تستدعيها results بعد رسم الصفحة) ويعيد بناء #cats. */
(function(){"use strict";
  if(typeof catSync!=="function"||typeof CATS==="undefined")return;
  var P={
    all:"M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
    food:"M12 21v-9 M12 12c0-4 3-6 7-6 0 4-3 6-7 6z M12 14c0-3-2.5-5-6-5 0 3 2.5 5 6 5z",
    clean:"M10 3h4v3h-4z M9 6h6l1 3v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9z M8 13h8",
    home:"M3 11l9-7 9 7 M5 10v10h14V10 M10 20v-6h4v6",
    build:"M3 5h18v14H3z M3 10h18 M3 14.5h18 M9 5v5 M15 10v4.5 M9 14.5V19",
    cloth:"M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z",
    phone:"M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M11 18h2",
    bolt:"M13 3L5 14h6l-1 7 8-11h-6z",
    sun:"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
    pen:"M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4",
    pack:"M12 3l9 4.5v9L12 21l-9-4.5v-9z M3 7.5l9 4.5 9-4.5 M12 12v9",
    agri:"M12 21v-9 M12 12c0-4 3-6 7-6 0 4-3 6-7 6z M12 14c0-3-2.5-5-6-5 0 3 2.5 5 6 5z",
    car:"M5 16h14v-4l-2-5H7l-2 5z M5 12h14 M7.5 19.5h.01 M16.5 19.5h.01",
    med:"M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z",
    beauty:"M9 3h6v4H9z M8 7h8l1 14H7z",
    tool:"M14 6a4 4 0 0 0-5 5l-6 6 3 3 6-6a4 4 0 0 0 5-5l-2 2-2-1-1-2z",
    tag:"M3 12V4h8l10 10-8 8z M7.5 8h.01"
  };
  var RULES=[[/شمس|طاقة|solar/i,"sun"],[/كهرب(?!.*إلكترون)|electric/i,"bolt"],[/إلكترون|الكترون|جوال|هواتف|موبايل|electron|phone/i,"phone"],[/مكتب|قرطاس|stationer|office/i,"pen"],[/بناء|إنشاء|build|construct/i,"build"],[/غذ|مشروب|طعام|food|bever/i,"food"],[/منظف|نظاف|clean/i,"clean"],[/منزل|مطبخ|home|kitchen/i,"home"],[/ملابس|منسوج|أزياء|cloth|textile/i,"cloth"],[/تغليف|ورق|pack|paper/i,"pack"],[/زراع|agri/i,"agri"],[/سيار|قطع غيار|auto|car/i,"car"],[/طب|صيدل|صح|medic|pharm/i,"med"],[/تجميل|عناية|cosmet|beauty/i,"beauty"],[/عدد|أدوات صناعية|tool|hardware/i,"tool"]];
  var KEY={food:"food",clean:"clean",home:"home",build:"build",cloth:"cloth",elec:"bolt",pack:"pack",agri:"agri"};
  function pick(k,l){for(var i=0;i<RULES.length;i++)if(RULES[i][0].test(l))return RULES[i][1];return KEY[k]||"tag"}
  function svg(n){return'<svg viewBox="0 0 24 24" aria-hidden="true">'+(P[n]||P.tag).split(" M").map(function(d,j){return'<path d="'+(j?"M"+d:d)+'"/>'}).join("")+'</svg>'}
  function E(s){try{return esc(s)}catch(e){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}}
  function chip(k,l,ic){var on=(S.cat||"")===k;return'<button type="button" class="mw-cat'+(on?" on":"")+'" data-k="'+E(k)+'" aria-pressed="'+on+'" onclick="pickCat(\''+String(k).replace(/['\\]/g,"")+'\')"><span class="mw-cat-ic">'+svg(ic)+'</span><span class="mw-cat-t">'+E(l)+'</span></button>'}
  function build(b){
    b.classList.add("mw-cats");
    b.innerHTML=chip("","الكل","all")+CATS.map(function(c){return chip(c[0],c[1],pick(c[0],String(c[1])))}).join("");
  }
  var orig=catSync;
  catSync=function(){
    var b=document.getElementById("cats");
    if(b&&(!b.classList.contains("mw-cats")||b.children.length!==CATS.length+1))build(b);
    if(!b)return orig.apply(this,arguments);
    var cur=S.cat||"",sel=null;
    b.querySelectorAll(".mw-cat").forEach(function(x){var on=x.dataset.k===cur;x.classList.toggle("on",on);x.setAttribute("aria-pressed",String(on));if(on)sel=x});
    if(sel&&!b.dataset.mwInit){b.dataset.mwInit="1";try{sel.scrollIntoView({block:"nearest",inline:"center"})}catch(e){}}
  };
})();
