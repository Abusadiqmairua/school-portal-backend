(function(){
  if(window.__nav)return;window.__nav=1;
  const css=`
html.nb-on header:not(#topbar){display:none!important}
#topbar{position:sticky;top:0;z-index:50;background:#fff;color:#14532d;display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #e5e7eb;box-shadow:0 1px 3px #0001}
#topbar b{flex:1;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#14532d}
#topbar button{width:auto!important;background:none!important;color:#14532d!important;border:0;padding:6px 8px;font-size:22px;margin:0!important;line-height:1}
#topbar img{height:34px;width:34px;object-fit:contain}
#nb-ov{position:fixed;inset:0;background:#0007;z-index:60;display:none}
html.nb-open #nb-ov{display:block}
#nb-drawer{position:fixed;top:0;left:0;bottom:0;width:84%;max-width:320px;background:linear-gradient(#15803d,#14532d);color:#fff;z-index:70;transform:translateX(-102%);transition:transform .25s;display:flex;flex-direction:column;font-family:system-ui,sans-serif}
html.nb-open #nb-drawer{transform:none}
#nb-drawer button{width:100%;background:none;color:#fff;border:0;margin:0;font-size:15px;text-align:left}
.nb-h{display:flex;align-items:center;gap:10px;padding:14px;border-bottom:1px solid #ffffff30}
.nb-logo{width:44px;height:44px;border-radius:10px;background:#fff;color:#15803d;display:flex;align-items:center;justify-content:center;font-weight:700;overflow:hidden;flex:none}
.nb-logo img{max-width:38px;max-height:38px}
.nb-hn{flex:1;min-width:0}.nb-hn b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nb-hn span{font-size:12px;color:#bbf7d0}
.nb-x{width:auto!important;font-size:20px!important;padding:4px 8px}
.nb-nav{flex:1;overflow-y:auto;padding:8px 8px}
.nb-l{display:flex;gap:10px;align-items:center;padding:11px 10px;border-radius:10px;color:#fff;text-decoration:none;font-size:15px}
.nb-l.on{background:#ffffff26;font-weight:700}
.nb-ch{display:flex!important;justify-content:space-between;padding:12px 10px!important;font-size:12px!important;letter-spacing:1px;font-weight:700;color:#bbf7d0!important;opacity:.95}
.nb-items{display:none;padding-left:4px}
.nb-cat.open .nb-items{display:block}
.nb-f{border-top:1px solid #ffffff30;padding:12px}
.nb-u{display:flex;gap:10px;align-items:center;margin-bottom:8px}
.nb-av{width:38px;height:38px;border-radius:50%;background:#facc15;color:#713f12;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}
.nb-u div{min-width:0}.nb-u b{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nb-u small{color:#bbf7d0;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#nb-bellbox{position:fixed;top:56px;right:10px;width:250px;background:#fff;color:#374151;border-radius:12px;box-shadow:0 4px 18px #0003;padding:14px;z-index:80;display:none;font-family:system-ui,sans-serif;font-size:14px}
html.nb-bell #nb-bellbox{display:block}
@media print{#topbar,#nb-drawer,#nb-ov,#nb-bellbox{display:none!important}}`;
  const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const L=(label,href,ic)=>({label:label,href:href,ic:ic});
  const C=(label,items)=>({cat:label,items:items});
  const MENUS={
    school_admin:[
      L('Dashboard','/','🏠'),
      C('STUDENTS',[L('Students','/students.html','👥'),L('Photos & class teachers','/extras.html','📷'),L('Admission letters','/letters.html','✉️')]),
      C('ATTENDANCE',[L('Attendance','/attendance.html','✅')]),
      C('SCORES & RESULTS',[L('Enter scores','/scores.html','📝'),L('Results & broadsheet','/results.html','📄'),L('Report card setup','/cardsetup.html','🧾'),L('Result summary','/summary.html','📊'),L('Result processing & promotion','/processing.html','🛡️')]),
      C('FEES & FINANCE',[L('Fees','/fees.html','💰')]),
      C('ACADEMIC SETUP',[L('School setup','/setup.html','⚙️'),L('Assign teachers','/assign.html','👩‍🏫'),L('Grading & scoring','/grading.html','🎯')]),
      C('ADMINISTRATION',[L('Backup & audit log','/safety.html','🗄️'),L('Manage staff','/staff.html','🔑'),L('Parent portal & settings','/portal.html','🌐'),L('My profile','/profile.html','👤')])
    ],
    teacher:[
      L('Dashboard','/','🏠'),
      C('ATTENDANCE',[L('Attendance','/attendance.html','✅')]),
      C('SCORES & RESULTS',[L('Enter scores','/scores.html','📝'),L('Remarks','/cardsetup.html','🧾')]),
      C('ACCOUNT',[L('My profile','/profile.html','👤')])
    ],
    accountant:[
      L('Dashboard','/','🏠'),
      C('FEES & FINANCE',[L('Fees','/fees.html','💰')]),
      C('ACCOUNT',[L('My profile','/profile.html','👤')])
    ],
    parent:[
      L('Parent portal','/parent.html','🏠'),
      C('ACCOUNT',[L('My profile','/profile.html','👤')])
    ],
    super_admin:[
     L('Schools & billing','/platform.html','🏫') ,
      C('ACCOUNT',[L('My profile','/profile.html','👤')])
    ]
  };
  const ROLE={school_admin:'Admin Portal',teacher:'Teacher Portal',accountant:'Accountant Portal',parent:'Parent Portal',super_admin:'Platform Admin'};
  const ju=k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}};

  function build(){
    const me=ju('me'),school=ju('school');
    if(!me||!MENUS[me.role])return;
    const path=location.pathname,isHome=path==='/'||path==='/index.html';
    const here=h=>h==='/'?isHome:path===h;
    const oh=document.querySelector('header b');
    const title=isHome?(me.role==='super_admin'?'Schools':'Overview Dashboard'):(oh?oh.textContent:document.title);
    const sname=school&&school.name?school.name:'School Portal';
    const logo=school&&school.logo_url?'<img src="'+esc(school.logo_url)+'" alt="">':esc(sname.charAt(0));
    const nav=MENUS[me.role].map(x=>{
      if(x.cat){
        const open=x.items.some(i=>here(i.href));
        return '<div class="nb-cat'+(open?' open':'')+'"><button class="nb-ch"><span>'+x.cat+'</span><span>▾</span></button><div class="nb-items">'+
          x.items.map(i=>'<a class="nb-l'+(here(i.href)?' on':'')+'" href="'+i.href+'"><span>'+i.ic+'</span>'+esc(i.label)+'</a>').join('')+'</div></div>';
      }
      return '<a class="nb-l'+(here(x.href)?' on':'')+'" href="'+x.href+'"><span>'+x.ic+'</span>'+esc(x.label)+'</a>';
    }).join('');
    const ini=(me.name||'U').split(/\s+/).map(w=>w.charAt(0)).join('').slice(0,2).toUpperCase();

    const bar=document.createElement('header');bar.id='topbar';
    bar.innerHTML='<button id="nb-menu" aria-label="Menu">☰</button>'+(school&&school.logo_url?'<img src="'+esc(school.logo_url)+'" alt="">':'')+'<b>'+esc(title)+'</b><button id="nb-bell" aria-label="Notifications">🔔</button>';
    const ov=document.createElement('div');ov.id='nb-ov';
    const dr=document.createElement('aside');dr.id='nb-drawer';
    dr.innerHTML='<div class="nb-h"><div class="nb-logo">'+logo+'</div><div class="nb-hn"><b>'+esc(sname)+'</b><span>'+ROLE[me.role]+'</span></div><button class="nb-x" id="nb-x">✕</button></div>'+
      '<div class="nb-nav">'+nav+'</div>'+
      '<div class="nb-f"><div class="nb-u"><span class="nb-av">'+esc(ini)+'</span><div><b>'+esc(me.name)+'</b><small>'+esc(me.email||'')+'</small></div></div><button id="nb-out">⎋ Sign Out</button></div>';
    const bb=document.createElement('div');bb.id='nb-bellbox';bb.innerHTML='<b>Notifications</b><p style="margin:8px 0 0;color:#6b7280">No new notifications.</p>';
    document.body.insertBefore(bar,document.body.firstChild);
    document.body.appendChild(ov);document.body.appendChild(dr);document.body.appendChild(bb);
    document.documentElement.classList.add('nb-on');
    const root=document.documentElement;
    const close=()=>root.classList.remove('nb-open');
    bar.querySelector('#nb-menu').onclick=()=>{root.classList.remove('nb-bell');root.classList.add('nb-open');};
    bar.querySelector('#nb-bell').onclick=()=>root.classList.toggle('nb-bell');
    ov.onclick=close;dr.querySelector('#nb-x').onclick=close;
    dr.querySelectorAll('.nb-ch').forEach(b=>b.onclick=()=>b.parentNode.classList.toggle('open'));
    dr.querySelector('#nb-out').onclick=()=>{localStorage.clear();location.href='/';};
  }
  function remove(){
    ['topbar','nb-ov','nb-drawer','nb-bellbox'].forEach(id=>{const e=document.getElementById(id);if(e)e.remove();});
    document.documentElement.classList.remove('nb-on','nb-open','nb-bell');
  }
  function tick(){
    const t=localStorage.getItem('token');
    const on=!!document.getElementById('topbar');
    if(t&&!on)build();
    else if(!t&&on)remove();
  }
  tick();setInterval(tick,700);
})();
