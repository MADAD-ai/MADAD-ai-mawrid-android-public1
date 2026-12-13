/* [MAWRID-NTF] نافذة الإشعارات: تصميم أنظف + تعليم الإشعار كمقروء تلقائيًا عند ظهوره على الشاشة.
   ملف إضافي فوق app.*.js: يستبدل ntfPaint ويغلّف ntfOpen وntfClose فقط، ويستخدم نفس RPC الموجود my_notification_mark_read. */
(function(){"use strict";
  if(typeof ntfPaint!=="function"||typeof ntfOpen!=="function"||typeof NTF==="undefined")return;
  var W={fresh:new Set(),q:new Map(),t:0,io:null,busy:false};
  var TABS=[["all","الكل"],["orders","الطلبات"],["quotes","العروض"],["payments","المدفوعات"],["system","الحساب"]];
  function E(s){try{return esc(s)}catch(e){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}}
  function G(id){return document.getElementById(id)}
  function grp(c){return c=="finance"?"payments":c}
  function key(n){return n.s+":"+n.id}
  function num(n){return n>99?"99+":String(n)}
  function isNew(n){return !n.r||W.fresh.has(key(n))}
  function when(ts){
    var d=new Date(ts),now=new Date();if(isNaN(d))return"";
    var m=Math.round((now-d)/6e4);
    if(m<1)return"الآن";if(m<60)return"قبل "+m+" د";
    var hm=d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
    var a=new Date(now);a.setHours(0,0,0,0);
    if(d>=a)return hm;
    if(d>=new Date(a.getTime()-864e5))return"أمس "+hm;
    return d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn",{day:"numeric",month:"short"});
  }
  function dayLbl(ts){
    var d=new Date(ts);d.setHours(0,0,0,0);var a=new Date();a.setHours(0,0,0,0);
    if(d.getTime()>=a.getTime())return"اليوم";if(d.getTime()>=a.getTime()-864e5)return"أمس";
    return new Date(ts).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn",{weekday:"long",day:"numeric",month:"long"});
  }
  /* دمج الإشعارات المتطابقة (نفس العنوان والنص والطلب في نفس الدقيقة) في سطر واحد */
  function groups(list){
    var out=[],idx={};
    list.forEach(function(n){
      var g=[n.t,n.m,n.k,n.oid||"",String(n.d||"").slice(0,16)].join("|");
      if(idx[g]!==undefined){out[idx[g]].all.push(n);return}
      idx[g]=out.length;out.push({n:n,all:[n]});
    });
    return out;
  }
  function unreadIn(k){return NTF.items.filter(function(x){return !x.r&&(k=="all"||grp(x.c)==k)}).length}

  function paintTop(){
    var un=NTF.unread,has=NTF.items.length>0,f=NTF.f||"all";
    var sub=G("ntf-sub");
    if(sub)sub.innerHTML=has?(un?'<b>'+num(un)+'</b> غير مقروءة':'كل الإشعارات مقروءة'):"";
    var h=G("ntf-all");
    if(h)h.innerHTML=un?'<button type="button" class="ntf-all" onclick="ntfRead()">تحديد الكل كمقروء</button>':"";
    var tb=G("ntf-tabs");
    if(tb){
      var vis=TABS.filter(function(t){return t[0]=="all"||t[0]==f||NTF.items.some(function(x){return grp(x.c)==t[0]})});
      tb.hidden=!has||vis.length<2;
      tb.innerHTML=has?vis.map(function(t){var u=unreadIn(t[0]),on=t[0]==f;
        return'<button type="button" role="tab" class="ntf-tab'+(on?" on":"")+'" aria-selected="'+on+'" onclick="ntfFilter(\''+t[0]+'\')">'+t[1]+(u?'<i>'+num(u)+'</i>':"")+'</button>'}).join(""):"";
    }
  }

  var origPaint=ntfPaint;
  ntfPaint=function(){
    var l=G("ntf-l");if(!l)return;
    var ov=G("ntf-ov");if(ov)ov.classList.add("mw-ntf");
    if(!NTF.items.length)return origPaint();   /* التحميل والأخطاء والحالة الفارغة كما هي */
    NTF.uo=false;
    paintTop();
    var f=NTF.f||"all";
    var it=f=="all"?NTF.items:NTF.items.filter(function(x){return grp(x.c)==f});
    it.forEach(function(n){if(!n.r)W.fresh.add(key(n))});
    if(!it.length){l.innerHTML='<div class="ntf-e"><b>لا توجد إشعارات في هذا القسم.</b></div>';return}
    var last=null,html="";
    groups(it).forEach(function(g){
      var n=g.n,k=key(n),nw=g.all.some(isNew),op=NTF.open===k,nav=n.c!="system",wn=/rejected|overdue|expired|failed|cancel/.test(String(n.k||""));
      var dl=dayLbl(n.d);if(dl!==last){last=dl;html+='<div class="ntf-dh">'+E(dl)+'</div>'}
      var ks=g.all.filter(function(x){return !x.r}).map(key).join(",");
      var a="ntfItem('"+n.s+"','"+n.id+"')";
      var ic=(typeof NTF_IC!=="undefined"&&(NTF_IC[grp(n.c)]||NTF_IC.system))||"";
      html+='<div class="mw-n'+(nw?" un":"")+(op?" open":"")+'" role="button" tabindex="0" data-ks="'+E(ks)+'" onclick="'+a+'" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();'+a+'}">'
        +'<span class="mw-n-ic ntf-ic-'+(wn?"warn":E(n.c))+'">'+ic+'</span>'
        +'<div class="mw-n-bd"><div class="mw-n-r1"><b>'+E(n.t)+'</b>'+(g.all.length>1?'<span class="mw-n-x">×'+g.all.length+'</span>':"")+'<time title="'+E(typeof dt==="function"?dt(n.d):"")+'">'+E(when(n.d))+'</time></div>'
        +(n.m?'<p>'+E(n.m)+'</p>':"")+'</div>'
        +(nav?'<span class="mw-n-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></span>':"")
        +(nw?'<span class="mw-n-dot" aria-label="جديد"></span>':"")
        +'</div>';
    });
    l.innerHTML=html;
    watch(l);
  };

  /* تعليم ما يظهر على الشاشة كمقروء */
  function watch(root){
    if(W.io){try{W.io.disconnect()}catch(e){}W.io=null}
    var rows=root.querySelectorAll(".mw-n[data-ks]:not([data-ks=''])");
    if(!rows.length)return;
    if(!("IntersectionObserver" in window)){rows.forEach(queue);return}
    W.io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){queue(e.target);W.io.unobserve(e.target)}})},{root:root,threshold:0.6});
    rows.forEach(function(r){W.io.observe(r)});
  }
  function queue(el){
    (el.getAttribute("data-ks")||"").split(",").forEach(function(k){if(!k)return;var i=k.indexOf(":");W.q.set(k,[k.slice(0,i),k.slice(i+1)])});
    clearTimeout(W.t);W.t=setTimeout(flush,900);
  }
  async function flush(){
    if(W.busy||!W.q.size){return}
    if(typeof MadadDB==="undefined"||!MadadDB.ready)return;
    var by={},sel=[];
    W.q.forEach(function(v){var n=NTF.items.find(function(x){return x.s==v[0]&&String(x.id)==v[1]});if(n&&!n.r){sel.push(n);(by[n.s]=by[n.s]||[]).push(n.id)}});
    W.q.clear();
    if(!sel.length)return;
    W.busy=true;
    try{
      for(var s in by)await MadadDB.rpc("my_notification_mark_read",{p_source:s,p_ids:by[s]});
      sel.forEach(function(x){if(!x.r){x.r=true;NTF.counts[x.c]=Math.max(0,(+NTF.counts[x.c]||0)-1)}});
      try{ntfCalc();ntfBadge()}catch(e){}
      try{supOrdBadge()}catch(e){}
      paintTop();
    }catch(err){try{sbLog("warn","[MAWRID-NTF] mark seen",err)}catch(e){}}
    finally{W.busy=false;if(W.q.size){clearTimeout(W.t);W.t=setTimeout(flush,900)}}
  }

  var origOpen=ntfOpen;
  ntfOpen=function(f){
    W.fresh.clear();
    var r=origOpen.apply(this,arguments);
    var ov=G("ntf-ov");if(ov){ov.classList.add("mw-ntf");var h=ov.querySelector(".ntf-h");if(h&&!h.querySelector(".mw-grab"))h.insertAdjacentHTML("afterbegin",'<span class="mw-grab" aria-hidden="true"></span>')}
    return r;
  };
  var origClose=ntfClose;
  ntfClose=function(){
    if(W.io){try{W.io.disconnect()}catch(e){}W.io=null}
    if(W.q.size){clearTimeout(W.t);flush()}
    W.fresh.clear();
    return origClose.apply(this,arguments);
  };
})();
