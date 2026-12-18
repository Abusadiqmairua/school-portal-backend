function accountantView(){
  $('app').innerHTML='<div class="card"><h2>Welcome, '+esc(me.name)+'</h2><p class="muted">Role: accountant</p><a href="/fees.html"><button>Fees</button></a></div>';
}

function superView(){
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
    $('list').innerHTML=r.length?r.map(s=>'<div class="row"><b>'+esc(s.name)+'</b><div class="muted">Code: '+esc(s.code)+'</div></div>').join(''):'<p class="muted">No schools yet</p>';
  }catch(e){$('list').textContent=e.message;}
}
async function addSchool(){
  try{
    await api('/schools','POST',{name:$('sn').value.trim(),code:$('sc').value.trim(),admin_name:$('an').value.trim(),admin_email:$('ae').value.trim(),admin_password:$('ap').value});
    superView();msg('m','School created',true);
  }catch(e){msg('m',e.message);}
}

function adminView(){
  $('app').innerHTML='<div id="dash"></div><div class="card"><h2>School menu</h2>'+
  '<a href="/setup.html"><button>School setup</button></a><p></p>'+
  '<a href="/students.html"><button>Students</button></a><p></p>'+
  '<a href="/assign.html"><button>Assign teachers</button></a><p></p>'+
  '<a href="/attendance.html"><button>Attendance</button></a><p></p>'+
  '<a href="/cardsetup.html"><button>Report card setup</button></a><p></p>'+
  '<a href="/extras.html"><button>Photos and class teachers</button></a><p></p>'+
  '<a href="/processing.html"><button>Result processing and promotion</button></a><p></p>'+
  '<a href="/portal.html"><button>Parent portal and settings</button></a><p></p>'+
  '<a href="/staff.html"><button>Manage staff</button></a><p></p>'+
  '<a href="/letters.html"><button>Admission letters</button></a><p></p>'+
  '<a href="/scores.html"><button>Enter scores</button></a><p></p>'+
  '<a href="/results.html"><button>Results</button></a><p></p>'+
  '<a href="/fees.html"><button>Fees</button></a></div>'+
  '<div class="card"><h2>Add staff</h2><div id="m"></div>'+
  '<input id="fn" placeholder="Full name">'+
  '<input id="fe" type="email" placeholder="Email">'+
  '<input id="fp" type="text" placeholder="Password">'+
  '<select id="fr"><option value="teacher">Teacher</option><option value="accountant">Accountant</option></select>'+
  '<button onclick="addStaff()">Add staff</button></div>'+
  '<div class="card"><h2>Staff</h2><div id="list">Loading...</div></div>';
  loadStaff();loadDash();
}
async function loadStaff(){
  try{
    const r=await api('/users');
    $('list').innerHTML=r.map(u=>'<div class="row"><b>'+esc(u.full_name)+'</b><div class="muted">'+esc(u.role)+' · '+esc(u.email)+'</div></div>').join('');
  }catch(e){$('list').textContent=e.message;}
}
async function addStaff(){
  try{
    await api('/users','POST',{full_name:$('fn').value.trim(),email:$('fe').value.trim(),password:$('fp').value,role:$('fr').value});
    adminView();msg('m','Staff added',true);
  }catch(e){msg('m',e.message);}
}

function parentView(){
  $('app').innerHTML='<div class="card"><h2>Welcome, '+esc(me.name)+'</h2><p class="muted">Parent portal</p><a href="/parent.html"><button>Open parent portal</button></a></div>';
}
