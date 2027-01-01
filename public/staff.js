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
// everything a person can type as username
const logins=u=>[u.phone,u.staff_id,u.email].filter(Boolean).join(' or ');

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
const BT='style="background:#15803d;color:#fff;border:0;padding:12px 16px;border-radius:8px;font-size:16px;width:100%"';
document.head.insertAdjacentHTML('beforeend','<style>'+
 '.sx label.l{display:block;font-size:12px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:#374151;margin:10px 0 4px}'+
 '.sx input[type=text],.sx input[type=tel],.sx input[type=email]{width:100%;padding:12px;margin:0;border:1px solid #d1d5db;border-radius:8px;font-size:16px;background:#fff}'+
 '.sx .two{display:flex;gap:10px}.sx .two>div{flex:1;min-width:0}'+
 '.sx .roles{background:#f9fafb;border:1px solid #eee;border-radius:10px;padding:6px 14px}'+
 '.sx .roles label{display:flex;gap:12px;align-items:center;padding:10px 0;text-transform:uppercase;font-size:13px}'+
 '.sx .roles input{width:20px;height:20px;margin:0}'+
 '.sx .go{background:#4f39f6;color:#fff;border:0;border-radius:8px;padding:13px 20px;font-weight:700;width:auto;margin-top:16px}'+
 '.tw{overflow-x:auto}.tw table{border-collapse:collapse;width:100%;min-width:600px;font-size:14px}'+
 '.tw th{text-align:left;font-size:11px;letter-spacing:.6px;color:#6b7280;padding:12px 8px}'+
 '.tw td{border-top:1px solid #eee;padding:12px 8px;vertical-align:middle}'+
 '.tg{background:#eef2ff;color:#4338ca;border-radius:8px;padding:4px 9px;font-size:12px;font-weight:700;white-space:nowrap}'+
 '.av{display:inline-flex;width:34px;height:34px;border-radius:50%;background:#e0e7ff;color:#4338ca;align-items:center;justify-content:center;font-weight:700;font-size:12px;margin-right:8px;flex:none}'+
 '.tw button.dots{background:none;border:0;color:#6b7280;font-size:22px;width:auto;padding:4px 12px;margin:0}'+
 '.tw .acts{display:flex;flex-wrap:wrap;gap:8px}.tw .acts button{width:auto;margin:0;padding:8px 12px;font-size:13px;background:#fff;color:#15803d;border:1px solid #15803d;border-radius:8px}'+
 '.tw .acts button.del{color:#b91c1c;border-color:#b91c1c}'+
 '</style>');
const staffCard=$('list').closest('.card');
// the old heading and note on the page are not needed with the new table
staffCard.querySelectorAll('h2,p').forEach(el=>{if(el.id!=='m'&&!el.contains($('list')))el.remove();});
const roleBox=(v,t,on)=>'<label><input type="checkbox" class="rl" value="'+v+'" onchange="oneRole(this)"'+(on?' checked':'')+'> '+t+'</label>';
staffCard.insertAdjacentHTML('beforebegin','<div id="cred"></div><div class="card sx"><h2>Add New Staff</h2>'+
  '<label class="l">Staff ID *</label><input id="fs" type="text" placeholder="e.g. 0001 or TCH-042" autocapitalize="characters">'+
  '<div class="muted" style="font-size:12px">Letters and numbers. Must be unique within this school.</div>'+
  '<div class="two"><div><label class="l">First name</label><input id="fn" type="text"></div><div><label class="l">Last name</label><input id="ln" type="text"></div></div>'+
  '<label class="l">Email address (optional)</label><input id="fe" type="email" placeholder="email@school.com" autocapitalize="none">'+
  '<label class="l">Phone number</label><input id="ft" type="tel" placeholder="080...">'+
  '<label class="l">Password (empty = generate one)</label><input id="fp" type="text">'+
  '<label class="l">Assign role</label><div class="roles">'+roleBox('school_admin','Admin')+roleBox('accountant','Bursar')+roleBox('teacher','Teacher',true)+'</div>'+
  '<button class="go" onclick="addStaff()">ADD STAFF MEMBER</button></div>');
// one role per person for now
function oneRole(box){document.querySelectorAll('.rl').forEach(x=>{if(x!==box)x.checked=false;});}

function showCred(name,username,pw){
  credText='Login details for '+name+'\nWebsite: '+link()+'\nUsername: '+username+'\nPassword: '+pw;
  $('cred').innerHTML='<div class="card" style="border:2px solid #15803d"><h2>Login details (shown once)</h2>'+
  '<pre style="white-space:pre-wrap;word-break:break-all;background:#f3f4f6;padding:10px;border-radius:8px;font-size:14px">'+esc(credText)+'</pre>'+
  '<button onclick="copyCred(this)" '+BT+'>Copy</button>'+
  '<a href="https://wa.me/?text='+encodeURIComponent(credText)+'" onclick="sendWa(event)" style="display:block;text-align:center;margin:10px 0;color:#15803d;font-weight:700">Send on WhatsApp</a>'+
  '<p class="muted">Passwords are stored scrambled, so this one cannot be shown again. If it is lost, tap Login details next to the person to make a new one.</p></div>';
  window.scrollTo(0,0);
}
// open the WhatsApp app directly
function sendWa(e){e.preventDefault();location.href='whatsapp://send?text='+encodeURIComponent(credText);}
function copyCred(b){
  if(navigator.clipboard)navigator.clipboard.writeText(credText).then(()=>{b.textContent='Copied';});
  else msg('Press and hold the text to copy it');
}
async function addStaff(){
  const first=$('fn').value.trim(),last=$('ln').value.trim(),name=(first+' '+last).trim(),sid=$('fs').value.trim(),phone=$('ft').value.trim(),email=$('fe').value.trim();
  const picked=document.querySelector('.rl:checked'),role=picked?picked.value:'';
  const pw=$('fp').value.trim()||genPw();
  if(!first||!last||!sid||!phone){msg('Staff ID, first name, last name and phone number are required');return;}
  if(!role){msg('Choose a role');return;}
  try{
    const u=await api('/users','POST',{full_name:name,staff_id:sid,phone:phone,email:email,password:pw,role:role});
    ['fn','ln','fs','ft','fe','fp'].forEach(i=>{$(i).value='';});
    await load();showCred(name,logins(u),pw);
  }catch(e){msg(e.message);}
}
async function load(){
  list=await api('/staff-list');
  const initials=n=>String(n||'').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
  const rows=list.map(u=>{
    const own=u.id===me.id;
    const ids='<button onclick="setId(\''+u.id+'\')">Staff ID</button><button onclick="setPhone(\''+u.id+'\')">Phone</button>';
    const acts=own?ids:'<button onclick="newLogin(\''+u.id+'\')">Login details</button><button onclick="setPw(\''+u.id+'\')">Set password</button>'+ids+'<button class="del" onclick="toggle(\''+u.id+'\','+(!u.is_active)+')">'+(u.is_active?'Switch off':'Switch on')+'</button>';
    const role=u.is_owner?'SUPER ADMIN':(RL[u.role]||u.role).toUpperCase();
    return '<tr'+(u.is_active?'':' style="opacity:.55"')+'>'+
      '<td>'+(u.staff_id?'<span class="tg">'+esc(u.staff_id)+'</span>':'<span style="color:#b91c1c">Missing</span>')+'</td>'+
      '<td><div style="display:flex;align-items:center"><span class="av">'+esc(initials(u.full_name))+'</span><b>'+esc(u.full_name)+'</b></div></td>'+
      '<td>'+(u.phone?esc(u.phone):'<span style="color:#b91c1c">No phone</span>')+(u.email?'<div class="muted">'+esc(u.email)+'</div>':'')+'</td>'+
      '<td><span class="tg">'+esc(role)+'</span>'+(u.is_active?'':'<div class="muted">Switched off</div>')+'</td>'+
      '<td><button class="dots" aria-label="Actions" onclick="more(\''+u.id+'\')">⋮</button></td></tr>'+
      '<tr id="x_'+u.id+'" style="display:none"><td colspan="5"><div class="acts">'+acts+'</div></td></tr>';
  }).join('');
  $('list').innerHTML=list.length?'<div class="tw"><table><tr><th>STAFF ID</th><th>STAFF MEMBER</th><th>CONTACT INFO</th><th>ROLES</th><th>ACTIONS</th></tr>'+rows+'</table></div>':'<p class="muted">No staff yet</p>';
}
function more(id){const r=$('x_'+id);r.style.display=r.style.display==='none'?'':'none';}
async function newLogin(id){
  const u=list.find(x=>x.id===id);
  if(!confirm('Make a new password for '+u.full_name+'? The old password will stop working.'))return;
  const pw=genPw();
  try{
    await api('/users/'+id+'/password','PUT',{password:pw});
    showCred(u.full_name,logins(u),pw);
  }catch(e){msg(e.message);}
}
async function setPw(id){
  const u=list.find(x=>x.id===id);
  const pw=prompt('Type a new password for '+u.full_name+' (at least 6 characters):');
  if(!pw)return;
  try{await api('/users/'+id+'/password','PUT',{password:pw});showCred(u.full_name,logins(u),pw);}catch(e){msg(e.message);}
}
async function setId(id){
  const u=list.find(x=>x.id===id);
  const v=prompt('Staff ID for '+u.full_name+' (for example TCH-001). Leave empty to remove:',u.staff_id||'');
  if(v===null)return;
  try{await api('/users/'+id+'/staff-id','PUT',{staff_id:v});await load();msg('Saved',true);}catch(e){msg(e.message);}
}
async function setPhone(id){
  const u=list.find(x=>x.id===id);
  const v=prompt('Phone number for '+u.full_name+':',u.phone||'');
  if(v===null)return;
  try{await api('/users/'+id+'/phone','PUT',{phone:v});await load();msg('Saved',true);}catch(e){msg(e.message);}
}
async function toggle(id,active){
  const u=list.find(x=>x.id===id);
  if(!confirm((active?'Switch on ':'Switch off ')+u.full_name+'?'))return;
  try{await api('/users/'+id+'/active','PUT',{active:active});await load();msg(active?'Switched on':'Switched off. They can no longer log in.',true);}catch(e){msg(e.message);}
}
load().catch(e=>msg(e.message));
