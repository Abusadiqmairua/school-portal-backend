const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token=localStorage.getItem('token');
let me=null,school=null;
try{me=JSON.parse(localStorage.getItem('me')||'null');school=JSON.parse(localStorage.getItem('school')||'null');}catch(e){localStorage.clear();token=null;}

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
  $('out').style.display=token?'block':'none';
  $('title').textContent=school?school.name:'School Portal';
  if(!token||!me)return loginView();
  if(me.role==='super_admin')return superView();
  if(me.role==='school_admin')return adminView();
if(me.role==='accountant')return accountantView(); if(me.role==='parent')return parentView();
  $('app').innerHTML='<div class="card"><h2>Welcome, '+esc(me.name)+'</h2><p class="muted">Role: '+esc(me.role)+'</p><a href="/scores.html"><button>Enter scores</button></a><p></p><a href="/attendance.html"><button>Attendance</button></a><p></p><a href="/cardsetup.html"><button>Remarks</button></a></div>';
}

function loginView(){
  $('app').innerHTML='<div class="card"><h2>Login</h2><div id="m"></div>'+
  '<input id="e" type="text" placeholder="Email or phone number" autocomplete="username">'+
  '<input id="p" type="password" placeholder="Password" autocomplete="current-password">'+
  '<button onclick="doLogin()">Login</button></div>';
}
async function doLogin(){
  try{
    const d=await api('/login','POST',{email:$('e').value.trim(),password:$('p').value});
    token=d.token;me=d.user;school=d.school;
    localStorage.setItem('token',token);
    localStorage.setItem('me',JSON.stringify(me));
    localStorage.setItem('school',JSON.stringify(school));
    render();
  }catch(e){msg('m',e.message);}
}
