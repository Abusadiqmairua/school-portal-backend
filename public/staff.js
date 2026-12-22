const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null,school=null;
try{me=JSON.parse(localStorage.getItem('me')||'null');school=JSON.parse(localStorage.getItem('school')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let list=[],credText='';
const link=()=>location.origin+'/?s='+(school&&school.code?school.code:'');
const RL={accountant:'bursar',school_admin:'admin',teacher:'teacher'};
function genPw(){const a=new Uint32Array(1);crypto.getRandomValues(a);return String(100000+a[0]%900000);}

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
const IN='style="width:100%;padding:12px;margin:0 0 10px;border:1px solid #d1d5db;border-radius:8px;font-size:16px;background:#fff"';
const BT='style="background:#15803d;color:#fff;border:0;padding:12px 16px;border-radius:8px;font-size:16px;width:100%"';
$('list').closest('.card').insertAdjacentHTML('beforebegin','<div id="cred"></div><div class="card"><h2>Add staff</h2>'+
  '<input id="fn" placeholder="Full name" '+IN+'><input id="fe" type="email" placeholder="Email (this is the username)" autocapitalize="none" '+IN+'>'+
  '<input id="fp" type="text" placeholder="Password (leave empty to generate one)" '+IN+'>'+
  '<select id="fr" '+IN+'><option value="teacher">Teacher</option><option value="accountant">Bursar</option><option value="school_admin">Admin</option></select>'+
  '<button onclick="addStaff()" '+BT+'>Add staff</button></div>');

function showCred(name,username,pw){
  credText='Login details for '+name+'\nWebsite: '+link()+'\nUsername: '+username+'\nPassword: '+pw;
  $('cred').innerHTML='<div class="card" style="border:2px solid #15803d"><h2>Login details (shown once)</h2>'+
  '<pre style="white-space:pre-wrap;word-break:break-all;background:#f3f4f6;padding:10px;border-radius:8px;font-size:14px">'+esc(credText)+'</pre>'+
  '<button onclick="copyCred(this)" '+BT+'>Copy</button>'+
  '<a href="https://wa.me/?text='+encodeURIComponent(credText)+'" target="_blank" rel="noopener" style="display:block;text-align:center;margin:10px 0;color:#15803d;font-weight:700">Send on WhatsApp</a>'+
  '<p class="muted">Passwords are stored scrambled, so this one cannot be shown again. If it is lost, tap Login details next to the person to make a new one.</p></div>';
  window.scrollTo(0,0);
}
function copyCred(b){
  if(navigator.clipboard)navigator.clipboard.writeText(credText).then(()=>{b.textContent='Copied';});
  else msg('Press and hold the text to copy it');
}
async function addStaff(){
  const name=$('fn').value.trim(),email=$('fe').value.trim(),role=$('fr').value;
  const pw=$('fp').value.trim()||genPw();
  try{
    await api('/users','POST',{full_name:name,email:email,password:pw,role:role});
    ['fn','fe','fp'].forEach(i=>{$(i).value='';});
    await load();showCred(name,email,pw);
  }catch(e){msg(e.message);}
}
async function load(){
  list=await api('/staff-list');
  $('list').innerHTML=list.map(u=>{
    const staff=['teacher','accountant','school_admin'].includes(u.role)&&u.id!==me.id;
    return '<div class="row'+(u.is_active?'':' off')+'"><b>'+esc(u.full_name)+'</b><div class="muted">'+esc(RL[u.role]||u.role)+(u.is_active?'':' · Switched off')+'</div>'+
    '<div class="muted">Username: '+esc(u.email||'')+(u.staff_id?' or Staff ID '+esc(u.staff_id):'')+'</div>'+
    (staff?'<div class="btns"><button onclick="newLogin(\''+u.id+'\')">Login details</button><button onclick="setPw(\''+u.id+'\')">Set password</button><button onclick="setId(\''+u.id+'\')">Staff ID</button><button class="del" onclick="toggle(\''+u.id+'\','+(!u.is_active)+')">'+(u.is_active?'Switch off':'Switch on')+'</button></div>':'')+'</div>';
  }).join('')||'<p class="muted">No staff yet</p>';
}
async function newLogin(id){
  const u=list.find(x=>x.id===id);
  if(!confirm('Make a new password for '+u.full_name+'? The old password will stop working.'))return;
  const pw=genPw();
  try{
    await api('/users/'+id+'/password','PUT',{password:pw});
    showCred(u.full_name,u.staff_id?u.email+' or '+u.staff_id:u.email,pw);
  }catch(e){msg(e.message);}
}
async function setPw(id){
  const u=list.find(x=>x.id===id);
  const pw=prompt('Type a new password for '+u.full_name+' (at least 6 characters):');
  if(!pw)return;
  try{await api('/users/'+id+'/password','PUT',{password:pw});showCred(u.full_name,u.staff_id?u.email+' or '+u.staff_id:u.email,pw);}catch(e){msg(e.message);}
}
async function setId(id){
  const u=list.find(x=>x.id===id);
  const v=prompt('Staff ID for '+u.full_name+' (for example TCH-001). Leave empty to remove:',u.staff_id||'');
  if(v===null)return;
  try{await api('/users/'+id+'/staff-id','PUT',{staff_id:v});await load();msg('Saved',true);}catch(e){msg(e.message);}
}
async function toggle(id,active){
  const u=list.find(x=>x.id===id);
  if(!confirm((active?'Switch on ':'Switch off ')+u.full_name+'?'))return;
  try{await api('/users/'+id+'/active','PUT',{active:active});await load();msg(active?'Switched on':'Switched off. They can no longer log in.',true);}catch(e){msg(e.message);}
}
load().catch(e=>msg(e.message));
