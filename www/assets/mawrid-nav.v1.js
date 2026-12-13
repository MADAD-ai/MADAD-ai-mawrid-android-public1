/* [MAWRID-NAV] المحفظة في الشريط السفلي، و"المزيد" صار قائمة جانبية تفتح من زر في الأعلى.
   ملف إضافي فوق app.*.js: يعدّل قوائم الشريط ويغلّف bnGo وbnActive وmoreOpen وmoreClose فقط. */
(function(){"use strict";
  if(typeof bnGo!=="function"||typeof bnActive!=="function"||typeof moreOpen!=="function"||typeof BNAVS==="undefined")return;
  var WAL="M3 8a2 2 0 0 1 2-2h13v3 M3 8v9a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z M16 14h2";
  try{BNP.wallet=WAL}catch(e){}
  var EN=false;try{EN=window.MADAD_I18N&&MADAD_I18N.lang==="en"}catch(e){}
  var L_WAL=EN?"Wallet":"المحفظة",L_MENU=EN?"Menu":"القائمة";
  function swapMore(list){for(var i=0;i<list.length;i++){if(list[i][0]==="more"){list[i]=["wallet",L_WAL];return}}}
  swapMore(BNAVS);try{swapMore(BNAVS_S)}catch(e){}
  function role(){try{return user?user.role:""}catch(e){return""}}
  function walletHash(){var r=role();return r==="supplier"?"dash/wallet":r==="admin"?"":"account/wallet"}

  var origGo=bnGo;
  bnGo=function(k){
    if(k!=="wallet")return origGo(k);
    try{moreClose(true)}catch(e){}
    var u=null;try{u=user}catch(e){}
    if(!u){showLogin("in");return}
    var h=walletHash();if(h)go(h);else try{moreOpen()}catch(e){}
  };

  var origAct=bnActive;
  bnActive=function(r){
    var s=(location.hash.slice(1).split("/")[1]||"");
    var ro=role();
    if(ro==="supplier"&&r==="dash"&&/^(wallet|earnings|payout|txns)$/.test(s))return"wallet";
    if(ro&&ro!=="supplier"&&r==="account"&&/^(wallet|refund|txns)$/.test(s))return"wallet";
    return origAct(r);
  };

  /* زر القائمة الجانبية في رأس الصفحة (يظهر على الجوال فقط) */
  var MENU='<svg class="sv" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M4 7h16"/><path pathLength="1" d="M4 12h16"/><path pathLength="1" d="M4 17h10"/></svg>';
  function addBtn(){
    if(document.getElementById("mw-menu"))return;
    var row=document.querySelector("header .hrow");if(!row)return;
    var b=document.createElement("button");
    b.type="button";b.id="mw-menu";b.className="ic mw-menu";
    b.setAttribute("aria-label",L_MENU);b.setAttribute("title",L_MENU);
    b.setAttribute("aria-haspopup","dialog");b.setAttribute("aria-controls","mbs");b.setAttribute("aria-expanded","false");
    b.innerHTML=MENU;
    b.onclick=function(){try{MORE.open?moreClose():moreOpen()}catch(e){}};
    row.insertBefore(b,row.firstChild);
  }
  function sync(){var b=document.getElementById("mw-menu");if(b)b.setAttribute("aria-expanded",String(!!(MORE&&MORE.open)))}

  var origOpen=moreOpen;
  moreOpen=function(){
    origOpen.apply(this,arguments);
    var s=document.getElementById("mbs");
    if(s){s.classList.add("mw-drawer");var t=s.querySelector("#mbt");if(t)t.textContent=L_MENU}
    var bk=document.getElementById("mbb");if(bk)bk.classList.add("mw-drawer");
    sync();
  };
  var origClose=moreClose;
  moreClose=function(nf){
    var was=!!(MORE&&MORE.open);
    origClose.apply(this,arguments);
    sync();
    if(was&&!nf){var b=document.getElementById("mw-menu");if(b)try{b.focus({preventScroll:true})}catch(e){}}
  };

  addBtn();
  try{bnRender()}catch(e){}
})();
