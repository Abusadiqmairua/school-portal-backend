(function(){
  const ju=k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}};
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function fillBell(){
    const me=ju('me'),box=document.getElementById('nb-bellbox');
    if(!box||!me||me.role!=='school_admin')return;
    box.style.maxHeight='70vh';box.style.overflow='auto';
    try{
      const r=await fetch('/api/audit?limit=8',{headers:{Authorization:'Bearer '+localStorage.getItem('token')}});
      const d=await r.json();
      box.innerHTML='<b>Recent activity</b>'+(Array.isArray(d)&&d.length?d.map(x=>'<div style="padding:8px 0;border-top:1px solid #eee"><div><b>'+esc(x.action)+'</b>'+(x.detail?' · '+esc(x.detail):'')+'</div><div style="color:#6b7280;font-size:12px">'+esc(x.user_name)+' · '+esc(x.at)+'</div></div>').join(''):'<p style="margin:8px 0 0;color:#6b7280">No activity yet.</p>')+
        '<a href="/safety.html#audit" style="display:block;margin-top:8px;color:#15803d;font-weight:700">View full audit log →</a>';
    }catch(e){}
  }
  document.addEventListener('click',ev=>{if(ev.target.closest&&ev.target.closest('#nb-bell'))fillBell();},true);
  function addItem(){
    const me=ju('me');
    if(!me||me.role!=='school_admin')return;
    const dr=document.getElementById('nb-drawer');
    if(!dr||dr.querySelector('a[href="/safety.html"]'))return;
    const c=[].slice.call(dr.querySelectorAll('.nb-cat')).find(x=>x.querySelector('.nb-ch').textContent.indexOf('ADMINISTRATION')>-1);
    if(!c)return;
    const here=location.pathname==='/safety.html';
    const a=document.createElement('a');
    a.className='nb-l'+(here?' on':'');a.href='/safety.html';
    a.innerHTML='<span>🗄️</span>Backup &amp; audit log';
    c.querySelector('.nb-items').appendChild(a);
    if(here)c.classList.add('open');
  }
  setInterval(addItem,700);
})();
