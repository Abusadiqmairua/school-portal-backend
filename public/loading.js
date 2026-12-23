(function(){
  if(window.__ld)return;window.__ld=1;
  var css='#ld-bar{position:fixed;top:0;left:0;height:3px;width:0;opacity:0;background:#facc15;box-shadow:0 0 6px #facc15;z-index:99999;transition:width .5s,opacity .3s}'+
   '#ld-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#14532d;color:#fff;padding:10px 18px;border-radius:24px;font:600 14px system-ui,sans-serif;z-index:99999;display:none;box-shadow:0 4px 14px #0004;max-width:90%;text-align:center}'+
   '#ld-toast i{display:inline-block;width:12px;height:12px;border:2px solid #fff;border-top-color:transparent;border-radius:50%;margin-right:8px;vertical-align:-2px;animation:ldspin .7s linear infinite}'+
   '@keyframes ldspin{to{transform:rotate(360deg)}}@media print{#ld-bar,#ld-toast{display:none!important}}';
  var st=document.createElement('style');st.textContent=css;(document.head||document.documentElement).appendChild(st);
  var n=0,bar,toast,t1,t2,t3,held=null,lastBtn=null,lastClick=0;
  function ready(f){if(document.body)f();else document.addEventListener('DOMContentLoaded',f);}
  function ensure(){
    if(bar)return;
    bar=document.createElement('div');bar.id='ld-bar';
    toast=document.createElement('div');toast.id='ld-toast';
    document.body.appendChild(bar);document.body.appendChild(toast);
  }
  function begin(){
    ready(function(){
      ensure();
      bar.style.opacity='1';bar.style.width='75%';
      clearTimeout(t1);clearTimeout(t2);
      t1=setTimeout(function(){toast.innerHTML='<i></i>Loading…';toast.style.display='block';},300);
      t2=setTimeout(function(){toast.innerHTML='<i></i>Please wait, the server may be waking up…';toast.style.display='block';},6000);
    });
  }
  function end(){
    clearTimeout(t1);clearTimeout(t2);
    if(!bar)return;
    bar.style.width='100%';
    clearTimeout(t3);
    t3=setTimeout(function(){bar.style.opacity='0';bar.style.width='0';},250);
    toast.style.display='none';
  }
  function start(){
    n++;
    if(n===1){
      begin();
      if(lastBtn&&Date.now()-lastClick<1500&&document.body&&document.body.contains(lastBtn)&&!lastBtn.disabled){
        held={b:lastBtn,h:lastBtn.innerHTML};
        lastBtn.disabled=true;lastBtn.innerHTML='Please wait…';
      }
    }
  }
  function stop(){
    n=Math.max(0,n-1);
    setTimeout(function(){
      if(n!==0)return;
      end();
      if(held){held.b.disabled=false;held.b.innerHTML=held.h;held=null;}
    },150);
  }
  var of=window.fetch;
  window.fetch=function(){
    start();
    return of.apply(this,arguments).then(function(r){stop();return r;},function(e){stop();throw e;});
  };
  document.addEventListener('click',function(e){
    var t=e.target;if(!t||!t.closest)return;
    var b=t.closest('button');
    if(b&&!b.closest('#topbar,#nb-drawer,#nb-bellbox')&&!b.classList.contains('tab')&&!b.hasAttribute('data-noload')){lastBtn=b;lastClick=Date.now();}
    var a=t.closest('a[href]');
    if(a&&!a.target&&!a.hasAttribute('download')&&a.origin===location.origin&&!a.hash&&(a.pathname+a.search)!==(location.pathname+location.search)){begin();}
  },true);
  window.addEventListener('pageshow',function(){n=0;held=null;end();});
})();
