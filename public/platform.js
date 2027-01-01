const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='super_admin')location.href='/';
const money=n=>'₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:2});
const when=s=>s?esc(s):'never';
let O=null,D=null,cur=null,newCred=null;

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
const RL={accountant:'bursar',school_admin:'admin',teacher:'teacher'};
const actRow=x=>'<div class="row"><div><b>'+esc(x.action)+'</b>'+(x.detail?' · '+esc(x.detail):'')+'<div class="muted" style="margin:0">'+(x.school?esc(x.school)+' · ':'')+esc(x.user_name)+' · '+esc(x.at)+'</div></div></div>';

// ---------- all schools ----------
async function home(){
  cur=null;D=null;msg('');
  try{
    const [o,a]=await Promise.all([api('/platform/overview'),api('/platform/activity')]);
    O=o;
    const t=o.totals;
    const st=(l,v,c)=>'<div class="st"><span class="muted">'+l+'</span><b'+(c?' style="color:'+c+'"':'')+'>'+v+'</b></div>';
    $('box').innerHTML=
    '<div class="card"><h2>Overview</h2><div class="grid">'+st('Schools',t.schools)+st('Students',t.students)+st('Billed',money(t.billed))+st('Received',money(t.paid),'#15803d')+st('Owing to you',money(t.owing),t.owing>0?'#b91c1c':'#15803d')+'</div></div>'+
    '<button onclick="addView()">+ Add a school</button>'+
    '<input type="search" id="q" placeholder="Search schools" oninput="drawList()"><div id="sl"></div>'+
    '<div class="card"><h2>Latest activity in all schools</h2>'+(a.length?a.map(actRow).join(''):'<p class="muted">No activity yet.</p>')+'</div>';
    drawList();
  }catch(e){msg(e.message);}
}
function drawList(){
  const q=($('q')?$('q').value:'').toLowerCase();
  const l=O.schools.filter(s=>(s.name+' '+s.code).toLowerCase().includes(q));
  $('sl').innerHTML=l.length?l.map(s=>'<div class="card tap" onclick="openS(\''+s.id+'\')"><div class="top"><b>'+esc(s.name)+'</b>'+(s.is_active?'':'<span class="badge">Suspended</span>')+'</div>'+
    '<div class="muted">Code '+esc(s.code)+' · '+s.students+' students · '+money(s.fee)+' per student</div>'+
    '<div class="row2"><span>Billed '+money(s.billed)+'</span><span>Paid '+money(s.paid)+'</span><b style="color:'+(s.owing>0?'#b91c1c':'#15803d')+'">Owing '+money(s.owing)+'</b></div>'+
    '<div class="muted" style="margin:0">Last login: '+when(s.last_login)+' · Last activity: '+when(s.last_activity)+' · '+s.acts7+' actions this week</div></div>').join(''):'<p class="muted">No schools yet.</p>';
}

// ---------- add a school ----------
function addView(){
  msg('');
  $('box').innerHTML='<p><button class="alt" onclick="home()">← All schools</button></p><div class="card"><h2>Add a school</h2>'+
  '<input id="sn" placeholder="School name">'+
  '<input id="sc" placeholder="School code (for the login link, e.g. aytam)" autocapitalize="none">'+
  '<input id="fee" type="number" inputmode="decimal" placeholder="Fee per student (₦)">'+
  '<input id="an" placeholder="School admin full name">'+
  '<input id="ae" type="email" placeholder="School admin email" autocapitalize="none">'+
  '<input id="ap" type="text" placeholder="School admin password (at least 6 characters)">'+
  '<button onclick="createSchool()">Create school</button></div>';
}
async function createSchool(){
  const pw=$('ap').value,email=$('ae').value.trim(),name=$('an').value.trim(),code=$('sc').value.trim().toLowerCase();
  try{
    const d=await api('/platform/schools','POST',{name:$('sn').value,code:code,fee_per_student:$('fee').value,admin_name:name,admin_email:email,admin_password:pw});
    newCred='Login details for '+name+'\nWebsite: '+schoolLink(code)+'\nUsername: '+email+'\nPassword: '+pw;
    await openS(d.id);msg('School created',true);
  }catch(e){msg(e.message);}
}

// ---------- one school ----------
async function openS(id){
  cur=id;
  try{D=await api('/platform/school/'+id);draw();window.scrollTo(0,0);}catch(e){msg(e.message);}
}
function copyText(t,btn){
  if(navigator.clipboard)navigator.clipboard.writeText(t).then(()=>{if(btn)btn.textContent='Copied';});
  else msg('Press and hold the text to copy it');
}
function draw(){
  const s=D.school,link=schoolLink(s.code);
  const stat=(l,v)=>'<div class="st"><span class="muted">'+l+'</span><b style="font-size:16px">'+v+'</b></div>';
  $('box').innerHTML=
  '<p class="noprint"><button class="alt" onclick="home()">← All schools</button></p>'+
  (newCred?'<div class="card noprint" style="border:2px solid #15803d"><h2>Login details (shown once)</h2><pre style="white-space:pre-wrap;word-break:break-all;background:#f3f4f6;padding:10px;border-radius:8px;font-size:14px">'+esc(newCred)+'</pre><button onclick="copyText(newCred,this)">Copy</button><a href="https://wa.me/?text='+encodeURIComponent(newCred)+'" target="_blank" rel="noopener" style="display:block;text-align:center;color:#15803d;font-weight:700">Send on WhatsApp</a></div>':'')+
  '<div class="onlyprint"><h2>Statement of account</h2><p>Printed '+new Date().toLocaleDateString('en-GB')+'</p></div>'+
  '<div class="card"><h2>'+esc(s.name)+(s.is_active?'':' <span class="badge">Suspended</span>')+'</h2>'+
  '<p class="muted">Code '+esc(s.code)+' · Created '+esc(s.created)+'</p>'+
  '<p class="muted noprint">School link: <b style="word-break:break-all">'+esc(link)+'</b></p>'+
  '<div class="noprint"><button class="alt" onclick="copyText(\''+esc(link)+'\',this)">Copy school link</button>'+
  '<button class="'+(s.is_active?'warn':'')+'" onclick="toggleActive()">'+(s.is_active?'Suspend this school':'Activate this school')+'</button>'+
  (s.is_active?'<p class="muted">Suspending stops new logins. People already logged in stay in until their login expires.</p>':'')+'</div></div>'+

  '<div class="card"><h2>Usage</h2><div class="grid">'+stat('Students now',s.students)+stat('Students added',s.added)+stat('Staff',s.staff)+stat('Parent logins',s.parents)+
  stat('Last login',when(s.last_login))+stat('Last activity',when(s.last_activity))+stat('Actions this week',s.acts7)+'</div></div>'+

  '<div class="card"><h2>Billing</h2>'+
  '<div class="noprint"><p class="muted">Fee per student (₦). A new fee applies to students added from now on. Students already added keep the fee they were billed.</p>'+
  '<input id="fee" type="number" inputmode="decimal" value="'+s.fee+'"><button onclick="saveFee()">Save fee per student</button></div>'+
  '<div class="row"><span>Fee per student now</span><b>'+money(s.fee)+'</b></div>'+
  '<div class="row"><span>Students added (billed)</span><b>'+s.added+'</b></div>'+
  '<div class="row"><span>Total billed</span><b>'+money(s.billed)+'</b></div>'+
  '<div class="row"><span>Total paid</span><b style="color:#15803d">'+money(s.paid)+'</b></div>'+
  '<div class="row"><span><b>Owing</b></span><b style="color:'+(s.owing>0?'#b91c1c':'#15803d')+'">'+money(s.owing)+'</b></div>'+
  (D.months.length?'<h2 style="margin-top:14px">Students added by month</h2><table><tr><th>Month</th><th>Students</th><th>Billed</th></tr>'+D.months.map(m=>'<tr><td>'+esc(m.month)+'</td><td>'+m.n+'</td><td>'+money(m.fee)+'</td></tr>').join('')+'</table>':'')+
  '<h2 style="margin-top:14px">Payments received</h2>'+
  (D.payments.length?D.payments.map(p=>'<div class="row"><div><b>'+money(p.amount)+'</b><div class="muted" style="margin:0">'+esc(p.paid_on)+(p.note?' · '+esc(p.note):'')+'</div></div><button class="warn sm noprint" onclick="delPay('+p.id+')">Delete</button></div>').join(''):'<p class="muted">No payments yet.</p>')+
  '<div class="noprint" style="margin-top:12px"><h2>Record a payment</h2>'+
  '<input id="pa" type="number" inputmode="decimal" placeholder="Amount received (₦)">'+
  '<input id="pd" type="date" value="'+new Date().toISOString().slice(0,10)+'">'+
  '<input id="pn" placeholder="Note (e.g. transfer, cash)">'+
  '<button onclick="addPay()">Save payment</button>'+
  '<button class="alt" onclick="window.print()">Print statement / Save as PDF</button></div></div>'+

  '<div class="card"><h2>Staff and admins</h2>'+D.staff.map(u=>'<div class="row"><div><b>'+esc(u.full_name)+'</b> <span class="muted">'+esc(RL[u.role]||u.role)+(u.is_active?'':' · switched off')+'</span><div class="muted" style="margin:0">'+esc(u.email||'')+(u.staff_id?' · Staff ID '+esc(u.staff_id):'')+' · Last login: '+when(u.last_login)+'</div></div>'+
    (u.role==='school_admin'?'<button class="alt sm noprint" onclick="resetAdmin(\''+u.id+'\')">New password</button>':'')+'</div>').join('')+'</div>'+

  '<div class="card noprint"><h2>Recent activity</h2>'+(D.activity.length?D.activity.map(actRow).join(''):'<p class="muted">No activity yet.</p>')+'</div>';
}
async function saveFee(){
  try{await api('/platform/school/'+cur+'/fee','PUT',{fee_per_student:$('fee').value});await openS(cur);msg('Fee saved',true);}catch(e){msg(e.message);}
}
async function toggleActive(){
  const on=D.school.is_active;
  if(!confirm((on?'Suspend ':'Activate ')+D.school.name+'?'))return;
  try{await api('/platform/school/'+cur+'/active','PUT',{active:!on});await openS(cur);msg(on?'School suspended':'School activated',true);}catch(e){msg(e.message);}
}
async function addPay(){
  try{
    await api('/platform/school/'+cur+'/payment','POST',{amount:$('pa').value,paid_on:$('pd').value,note:$('pn').value});
    await openS(cur);msg('Payment saved',true);
  }catch(e){msg(e.message);}
}
async function delPay(id){
  if(!confirm('Delete this payment record?'))return;
  try{await api('/platform/payment/'+id,'DELETE');await openS(cur);msg('Deleted',true);}catch(e){msg(e.message);}
}
async function resetAdmin(uid){
  if(!confirm('Make a new password for this admin? The old password stops working.'))return;
  try{
    const d=await api('/platform/school/'+cur+'/reset-admin','POST',{user_id:uid});
    newCred='Login details for '+d.name+'\nWebsite: '+schoolLink(D.school.code)+'\nUsername: '+d.email+'\nPassword: '+d.password;
    draw();window.scrollTo(0,0);
  }catch(e){msg(e.message);}
}
home();
// ---------- billing reminder ----------
const drawSchool=draw;
draw=function(){
  drawSchool();
  const s=D.school;
  document.querySelectorAll('#box p.muted').forEach(p=>{
    if(p.textContent.startsWith('Suspending'))p.textContent='Suspending blocks this school at once, including people already logged in.';
  });
  if(s.owing<=0)return;
  const a=document.createElement('a');
  a.href='https://wa.me/?text='+encodeURIComponent('Hello, this is a reminder from Zenda. '+s.name+' has an outstanding balance of '+money(s.owing)+'. Kindly make payment. Thank you.');
  a.target='_blank';
  a.rel='noopener';
  a.className='noprint';
  a.textContent='Send payment reminder on WhatsApp';
  a.style.cssText='display:block;text-align:center;color:#15803d;font-weight:700;margin-top:12px';
  $('fee').closest('.card').appendChild(a);
};
// reminder button on the school list
const drawSchools=drawList;
drawList=function(){
  drawSchools();
  const q=($('q')?$('q').value:'').toLowerCase();
  const list=O.schools.filter(s=>(s.name+' '+s.code).toLowerCase().includes(q));
  document.querySelectorAll('#sl .card').forEach((card,i)=>{
    const s=list[i];
    if(!s||s.owing<=0)return;
    const a=document.createElement('a');
    a.href='https://wa.me/?text='+encodeURIComponent('Hello, this is a reminder from Zenda. '+s.name+' has an outstanding balance of '+money(s.owing)+'. Kindly make payment. Thank you.');
    a.target='_blank';
    a.rel='noopener';
    a.textContent='Send payment reminder on WhatsApp';
    a.style.cssText='display:block;text-align:center;color:#15803d;font-weight:700;margin-top:12px';
    a.onclick=e=>e.stopPropagation();
    card.appendChild(a);
  });
};
// open the WhatsApp app directly
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="https://wa.me/?text="]');
  if(!a)return;
  e.preventDefault();
  location.href='whatsapp://send?text='+a.href.split('?text=')[1];
},true);
// ---------- School Super Admin ----------
const drawBeforeOwner=draw;
draw=function(){drawBeforeOwner();showOwners(cur);};
async function showOwners(id){
  try{
    const owners=await api('/platform/school/'+id+'/owners');
    if(cur!==id)return;
    const card=[...document.querySelectorAll('#box .card')].find(c=>c.querySelector('h2')&&c.querySelector('h2').textContent==='Staff and admins');
    if(!card)return;
    card.querySelectorAll('.row').forEach((row,i)=>{
      const u=D.staff[i];
      if(!u||u.role!=='school_admin'||row.querySelector('.ownerBtn'))return;
      const on=owners.includes(u.id);
      const b=document.createElement('button');
      b.className=(on?'warn':'alt')+' sm noprint ownerBtn';
      b.textContent=on?'Remove School Super Admin':'Make School Super Admin';
      b.onclick=async()=>{
        if(!confirm(b.textContent+': '+u.full_name+'?'))return;
        try{
          await api('/platform/school/'+id+'/owner','PUT',{user_id:u.id,owner:!on});
          await openS(id);msg('Saved',true);
        }catch(e){msg(e.message);}
      };
      row.querySelector('div').appendChild(b);
    });
  }catch(e){msg(e.message);}
}
