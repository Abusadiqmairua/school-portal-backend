function accountantView(){
  $('app').innerHTML='<div class="card"><h2>Welcome, '+esc(me.name)+'</h2><p class="muted">Use the menu (☰) to open Fees.</p><a href="/fees.html"><button>Open Fees</button></a></div>';
}

function superView(){location.replace('/platform.html');return;
  $('app').innerHTML='<div class="card"><h2>Add a school</h2><div id="m"></div>'+
  '<input id="sn" placeholder="School name">'+
  '<input id="sc" placeholder="School code (e.g. aytam)">'+
  '<input id="an" placeholder="Admin full name">'+
  '<input id="ae" type="email" placeholder="Admin email">'+
  '<input id="ap" type="text" placeholder="Admin password">'+
  '<button onclick="addSchool()">Create school</button></div>'+
  '<div class="card"><h2>Schools</h2><div id="list">Loading...</div></div>';
  loadSchools();
}
async function loadSchools(){
  try{
    const r=await api('/schools');
    $('list').innerHTML=r.length?r.map(s=>'<div class="row"><div><b>'+esc(s.name)+'</b><div class="muted">Code: '+esc(s.code)+'</div></div></div>').join(''):'<p class="muted">No schools yet</p>';
  }catch(e){$('list').textContent=e.message;}
}
async function addSchool(){
  try{
    await api('/schools','POST',{name:$('sn').value.trim(),code:$('sc').value.trim(),admin_name:$('an').value.trim(),admin_email:$('ae').value.trim(),admin_password:$('ap').value});
    superView();msg('m','School created',true);
  }catch(e){msg('m',e.message);}
}

function qa(href,icon,title,desc){
  return '<a href="'+href+'" style="display:flex;gap:12px;align-items:center;text-decoration:none;color:#1f2937;border:1px solid #e5e7eb;border-radius:12px;padding:12px;margin-bottom:8px"><span style="font-size:22px">'+icon+'</span><span><b style="display:block">'+title+'</b><span class="muted">'+desc+'</span></span></a>';
}
function copyLink(){
  const t=document.getElementById('sl').textContent;
  if(navigator.clipboard)navigator.clipboard.writeText(t).then(()=>{document.getElementById('cp').textContent='Copied';});
  else document.getElementById('cp').textContent='Press and hold the link to copy';
}
function adminView(){
  const first=(me.name||'').split(' ')[0]||'Admin';
  const link=location.origin+'/?s='+(school&&school.code?school.code:'');
  $('app').innerHTML=
  '<div style="background:linear-gradient(135deg,#14532d,#15803d);color:#fff;border-radius:16px;padding:20px;margin-bottom:14px">'+
    '<h2 style="margin:0 0 6px;font-size:22px">Welcome back, '+esc(first)+'! 👋</h2>'+
    '<p style="margin:0 0 14px;opacity:.9">Here\'s what\'s happening at your school today.</p>'+
    '<a href="/students.html"><button style="background:#fff;color:#15803d;width:auto;font-weight:700">+ New Student</button></a></div>'+
  '<div id="dash"></div>'+
  '<div class="card"><h2>Quick actions</h2>'+
    qa('/attendance.html','📋','Record Attendance','Mark daily attendance for students across all classes.')+
    qa('/scores.html','📝','Enter Scores','Input continuous assessment and exam scores.')+
    qa('/processing.html','🔄','Process Results','Lock terms and promote students.')+
    qa('/fees.html','💰','Record Fee Payment','Log new payments and generate official receipts.')+
  '</div>'+
  '<div class="card"><h2>Your school link</h2><p class="muted">Share this link with teachers and parents.</p><p id="sl" style="word-break:break-all;font-weight:600">'+esc(link)+'</p><button onclick="copyLink()"><span id="cp">Copy link</span></button></div>';
  loadDash();
}

function parentView(){
  $('app').innerHTML='<div class="card"><h2>Welcome, '+esc(me.name)+'</h2><p class="muted">Parent portal</p><a href="/parent.html"><button>Open parent portal</button></a></div>';
}
