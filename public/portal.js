const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let tab='set',list=[],out=[];

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
function go(t){tab=t;show();}
function show(){
  msg('');
  $('tabs').innerHTML=[['set','Settings'],['par','Parent logins']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='set')setView();else parView();
}

async function setView(){
  try{
    const d=await api('/school/portal');
    const ck=(id,v,t,h)=>'<label class="chk"><input type="checkbox" id="'+id+'"'+(v?' checked':'')+'><span><b>'+t+'</b><br><span class="muted">'+h+'</span></span></label>';
    $('box').innerHTML='<div class="card"><h2>Portal and results</h2>'+
    ck('pe',d.parent_portal_enabled,'Enable parent portal','Parents can log in with their phone number.')+
    ck('wu',d.withhold_unpaid,'Withhold results if fees are outstanding','Parents see the balance instead of the result until it is paid.')+
    ck('ba',d.block_arrears,'Block results if arrears exist from previous terms','Applies even if this term is fully paid.')+
    '</div><div class="card"><h2>Bank account details</h2><p class="muted">Shown to parents on the fees page when all three are filled. Leave all three empty to hide.</p>'+
    '<input type="text" id="bn" placeholder="Bank name" value="'+esc(d.bank_name)+'">'+
    '<input type="text" id="ban" placeholder="Account name" value="'+esc(d.bank_account_name)+'">'+
    '<input type="text" id="bno" placeholder="Account number" value="'+esc(d.bank_account_no)+'"></div>'+
    '<button onclick="saveSet()">Save all settings</button>';
  }catch(e){msg(e.message);}
}
async function saveSet(){
  try{
    await api('/school/portal','PUT',{parent_portal_enabled:$('pe').checked,withhold_unpaid:$('wu').checked,block_arrears:$('ba').checked,bank_name:$('bn').value,bank_account_name:$('ban').value,bank_account_no:$('bno').value});
    msg('Saved',true);window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}

async function parView(){
  try{
    list=await api('/parents');
    $('box').innerHTML='<div id="cred"></div><div class="card"><h2>Parent logins</h2>'+
    '<p class="muted">Parents log in with their phone number. Passwords are shown only once, so copy and send them.</p>'+
    '<button onclick="createAll()">Create logins for all parents</button>'+
    '<input type="search" id="q" placeholder="Search name or phone" oninput="drawList()"><div id="pl"></div></div>';
    drawList();
  }catch(e){msg(e.message);}
}
function drawList(){
  const q=$('q').value.toLowerCase();
  const l=list.filter(x=>(x.full_name+' '+(x.phone||'')).toLowerCase().includes(q));
  $('pl').innerHTML='<p class="muted">'+l.length+' guardian(s)</p>'+l.map(g=>'<div class="row"><div><b>'+esc(g.full_name)+'</b><div class="muted">'+esc(g.phone||'No phone number')+' · '+g.children+' child(ren)'+(g.has_login?' · Has login':'')+'</div></div>'+
    (g.has_login?'<button class="sm" onclick="resetOne(\''+g.id+'\')">Reset password</button>':'<button class="sm" onclick="createOne(\''+g.id+'\')">Create login</button>')+'</div>').join('');
}
function showCreds(l){
  out=l;
  $('cred').innerHTML=l.length?'<div class="card"><h2>New passwords (shown once)</h2><pre>'+esc(l.map(x=>x.name+' | '+x.phone+' | '+x.password).join('\n'))+'</pre><button onclick="copyCreds()">Copy list</button></div>':'';
}
function copyCreds(){
  const t=out.map(x=>x.name+' | '+x.phone+' | '+x.password).join('\n');
  if(navigator.clipboard)navigator.clipboard.writeText(t).then(()=>msg('Copied',true)).catch(()=>msg('Press and hold the text to copy it'));
  else msg('Press and hold the text to copy it');
}
async function after(d){
  showCreds(d.created);
  list=await api('/parents');drawList();
  msg(d.created.length+' login(s) created'+(d.skipped.length?'. Skipped: '+d.skipped.map(x=>x.name+' ('+x.reason+')').join(', '):''),true);
  window.scrollTo(0,0);
}
async function createOne(id){try{after(await api('/parents/create','POST',{guardian_id:id}));}catch(e){msg(e.message);}}
async function createAll(){
  if(!confirm('Create a login for every guardian who has a phone number and no login yet?'))return;
  try{after(await api('/parents/create','POST',{all:true}));}catch(e){msg(e.message);}
}
async function resetOne(id){
  if(!confirm('Reset this parent\'s password?'))return;
  try{const d=await api('/parents/reset','POST',{guardian_id:id});showCreds([d]);msg('Password reset',true);window.scrollTo(0,0);}catch(e){msg(e.message);}
}
show();
