const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let tab=location.hash==='#audit'?'audit':'backup',log=[];

function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
function go(t){tab=t;show();}
function show(){
  msg('');
  $('tabs').innerHTML=[['backup','Backup & export'],['audit','Audit log']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='backup')backupView();else auditView();
}
async function dl(path,fallback){
  try{
    msg('Preparing the file...',true);
    const r=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token}});
    if(r.status===401){localStorage.clear();location.href='/';return;}
    if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Download failed');}
    const m=/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition')||'');
    const b=await r.blob(),u=URL.createObjectURL(b),a=document.createElement('a');
    a.href=u;a.download=m?m[1]:fallback;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),5000);
    msg('Downloaded: '+(m?m[1]:fallback)+'. Keep it in a safe place.',true);
    return true;
  }catch(e){msg(e.message);}
}
function backupView(){
  const last=localStorage.getItem('lastBackup');
  $('box').innerHTML='<div class="card"><h2>Full backup</h2>'+
  '<p class="muted">One file with all your school data: students, guardians, scores, attendance, fees, payments, staff and settings. Passwords are never included. Back up at least once a week, and before promoting students or locking a term.</p>'+
  (last?'<p class="muted">Last backup from this phone: <b>'+esc(last)+'</b></p>':'<p class="muted">No backup made from this phone yet.</p>')+
  '<label class="chk"><input type="checkbox" id="ph"> Include student photos and school logo (bigger file)</label>'+
  '<button onclick="fullBackup()">Download full backup</button></div>'+
  '<div class="card"><h2>Excel exports</h2><p class="muted">CSV files that open in Excel or Google Sheets.</p>'+
  '<button class="alt" onclick="dl(\'/export/students\',\'students.csv\')">Students</button>'+
  '<button class="alt" onclick="dl(\'/export/payments\',\'payments.csv\')">Payments</button>'+
  '<button class="alt" onclick="dl(\'/export/scores\',\'scores.csv\')">Scores</button></div>';
}
async function fullBackup(){
  const ok=await dl('/backup'+($('ph').checked?'?photos=1':''),'backup.json');
  if(ok){localStorage.setItem('lastBackup',new Date().toLocaleString('en-GB'));backupView();msg('Backup downloaded. Keep it in a safe place.',true);}
}
async function auditView(){
  try{
    const r=await fetch('/api/audit?limit=300',{headers:{Authorization:'Bearer '+token}});
    if(r.status===401){localStorage.clear();location.href='/';return;}
    log=await r.json();
    $('box').innerHTML='<div class="card"><h2>Audit log</h2><p class="muted">Who changed what, newest first. Recording started when this feature was added.</p>'+
    '<input type="search" id="q" placeholder="Search action, detail or person" oninput="drawLog()"><div id="lg"></div></div>';
    drawLog();
  }catch(e){msg(e.message);}
}
function drawLog(){
  const q=$('q').value.toLowerCase();
  const l=log.filter(x=>(x.action+' '+(x.detail||'')+' '+x.user_name).toLowerCase().includes(q));
  $('lg').innerHTML=l.length?l.map(x=>'<div class="row"><b>'+esc(x.action)+'</b>'+(x.detail?' · '+esc(x.detail):'')+'<div class="muted" style="margin:2px 0 0">'+esc(x.user_name)+' ('+esc(String(x.role||'').replace('_',' '))+') · '+esc(x.at)+'</div></div>').join(''):'<p class="muted">Nothing yet.</p>';
}
show();
