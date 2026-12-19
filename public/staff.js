const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let list=[];

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
async function load(){
  list=await api('/staff-list');
  $('list').innerHTML=list.map(u=>{
    const staff=u.role==='teacher'||u.role==='accountant';
    return '<div class="row'+(u.is_active?'':' off')+'"><b>'+esc(u.full_name)+'</b><div class="muted">'+esc(u.role.replace('_',' '))+' · '+esc(u.email||'')+(u.staff_id?' · Staff ID: '+esc(u.staff_id):'')+(u.is_active?'':' · Switched off')+'</div>'+
    (staff?'<div class="btns"><button onclick="reset(\''+u.id+'\')">Reset password</button><button onclick="setId(\''+u.id+'\')">Staff ID</button><button class="del" onclick="toggle(\''+u.id+'\','+(!u.is_active)+')">'+(u.is_active?'Switch off':'Switch on')+'</button></div>':'')+'</div>';
  }).join('')||'<p class="muted">No staff yet</p>';
}
async function reset(id){
  const u=list.find(x=>x.id===id);
  const pw=prompt('New password for '+u.full_name+' (at least 6 characters):');
  if(!pw)return;
  try{await api('/users/'+id+'/password','PUT',{password:pw});msg('Password changed. Tell '+u.full_name+' the new password.',true);}catch(e){msg(e.message);}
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
