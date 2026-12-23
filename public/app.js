const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token=localStorage.getItem('token');
let me=null,school=null;
try{me=JSON.parse(localStorage.getItem('me')||'null');school=JSON.parse(localStorage.getItem('school')||'null');}catch(e){localStorage.clear();token=null;}

// school code from the link (?s=code), remembered in a cookie
const getCookie=n=>{const m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?decodeURIComponent(m[1]):'';};
let code=(new URLSearchParams(location.search).get('s')||'').trim().toLowerCase();
{const h=location.hostname.toLowerCase(),b='.zenda.name.ng';if(h.endsWith(b)){const sub=h.slice(0,-b.length);if(sub&&sub!=='www'&&sub.indexOf('.')<0)code=sub;}}
if(code)document.cookie='sc='+encodeURIComponent(code)+';path=/;max-age=31536000';
else code=getCookie('sc');

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',
    headers:Object.assign({'Content-Type':'application/json'},token?{Authorization:'Bearer '+token}:{}),
    body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401&&token){logout();throw new Error('Please login again');}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(id,text,ok){$(id).innerHTML='<p class="'+(ok?'ok':'err')+'">'+esc(text)+'</p>';}
function logout(){localStorage.clear();token=null;me=null;school=null;render();}

function render(){
  $('hd').style.display=token?'flex':'none';
  $('out').style.display=token?'block':'none';
  $('title').textContent=school?school.name:'School Portal';
  if(!token||!me)return loginView();
  if(me.role==='super_admin')return superView();
  if(me.role==='school_admin')return adminView();
  if(me.role==='accountant')return accountantView();
  if(me.role==='parent')return parentView();
  $('app').innerHTML='<div class="card"><h2>Welcome, '+esc(me.name)+'</h2><p class="muted">Role: '+esc(me.role)+'</p><a href="/scores.html"><button>Enter scores</button></a><p></p><a href="/attendance.html"><button>Attendance</button></a><p></p><a href="/cardsetup.html"><button>Remarks</button></a></div>';
}

function waLink(phone){
  let p=String(phone||'').split(/[,;\/]/)[0].replace(/\D/g,'');
  if(!p)return '';
  if(p.startsWith('0'))p='234'+p.slice(1);
  return 'https://wa.me/'+p+'?text='+encodeURIComponent('Hello, I forgot my portal password.');
}
async function loginView(){
  let sch=null;
  if(code){try{sch=await fetch('/api/public/school?code='+encodeURIComponent(code)).then(r=>r.json());}catch(e){}}
  const wa=sch?waLink(sch.phone):'';
  $('app').innerHTML='<div class="lcard">'+
   (sch&&sch.logo_url?'<div class="lbadge"><img src="'+esc(sch.logo_url)+'" alt=""></div>':'')+
   '<h1>'+esc(sch?sch.name:'School Portal')+'</h1>'+
   (sch&&sch.motto?'<p class="mo">"'+esc(sch.motto)+'"</p>':'')+
   '<p class="sub">Login to your account</p><div id="m"></div>'+
   '<label>Staff ID, Email or Phone</label><input id="e" type="text" placeholder="Staff ID, Email or Phone Number" autocomplete="username" autocapitalize="none">'+
   '<label>Password</label><input id="p" type="password" placeholder="Password" autocomplete="current-password">'+
   (wa?'<a class="fg" href="'+esc(wa)+'" target="_blank" rel="noopener">Forgot password? Chat with Support</a>':'')+
   '<button class="si" onclick="doLogin()">Sign in</button>'+
   '<div class="ft"><a href="/legal.html#privacy">Privacy Policy</a> &nbsp;&bull;&nbsp; <a href="/legal.html#terms">Terms &amp; Conditions</a><p>&copy; 2026 Abusadiq Integrated Services. All rights reserved.</p></div></div>';
  ['e','p'].forEach(id=>$(id).addEventListener('keydown',ev=>{if(ev.key==='Enter')doLogin();}));
}
async function doLogin(){
  try{
    const d=await api('/login','POST',{email:$('e').value.trim(),password:$('p').value,school:code});
    token=d.token;me=d.user;school=d.school;
    localStorage.setItem('token',token);
    localStorage.setItem('me',JSON.stringify(me));
    localStorage.setItem('school',JSON.stringify(school));
    render();
  }catch(e){msg('m',e.message);}
}
