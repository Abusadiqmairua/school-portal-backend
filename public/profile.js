const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me)location.href='/';

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
async function init(){
  const d=await api('/me');
  const parent=d.role==='parent';
  $('box').innerHTML='<div class="card"><h2>Personal details</h2>'+
  '<p class="muted">Full name</p><input id="fn" value="'+esc(d.full_name)+'">'+
  (d.email?'<p class="muted">Email (cannot be changed)</p><input value="'+esc(d.email)+'" readonly>':'')+
  '<p class="muted">'+(parent?'Phone number (your login, cannot be changed)':'Phone number (optional)')+'</p><input id="ph" type="tel" value="'+esc(d.phone)+'"'+(parent?' readonly':'')+'>'+
  '<p class="muted">Role: '+esc(d.role.replace('_',' '))+'</p>'+
  '<button onclick="saveMe()">Save details</button></div>'+
  '<div class="card"><h2>Change password</h2>'+
  '<input id="cp" type="password" placeholder="Current password" autocomplete="current-password">'+
  '<input id="np" type="password" placeholder="New password (at least 6 characters)" autocomplete="new-password">'+
  '<input id="np2" type="password" placeholder="Confirm new password" autocomplete="new-password">'+
  '<button onclick="savePw()">Update password</button></div>';
}
async function saveMe(){
  try{
    await api('/me','PUT',{full_name:$('fn').value,phone:$('ph').value});
    me.name=$('fn').value.trim();localStorage.setItem('me',JSON.stringify(me));
    msg('Saved',true);
  }catch(e){msg(e.message);}
}
async function savePw(){
  if($('np').value!==$('np2').value)return msg('The new passwords do not match');
  try{
    await api('/me/password','POST',{current:$('cp').value,new_password:$('np').value});
    $('cp').value='';$('np').value='';$('np2').value='';
    msg('Password changed',true);
  }catch(e){msg(e.message);}
}
init().catch(e=>msg(e.message));
