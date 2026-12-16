const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||!['school_admin','teacher'].includes(me.role))location.href='/';
let classes=[],terms=[],rows=[],tab='record';
const today=()=>new Date().toISOString().slice(0,10);
const cname=c=>c.name+(c.stream?' - '+c.stream:'');

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){const m=$('m');if(m)m.innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
function classOpts(){return '<option value="">Select class</option>'+classes.map(c=>'<option value="'+c.id+'">'+esc(cname(c))+'</option>').join('');}
function termOpts(){return '<option value="">Select term</option>'+terms.map(t=>'<option value="'+t.id+'"'+(t.is_current?' selected':'')+'>'+esc(t.session_name+' - '+t.name)+'</option>').join('');}

async function init(){
  const s=await api('/setup');
  terms=s.terms;classes=s.classes;
  if(me.role==='teacher'){
    const a=await api('/assignments');
    const ids=[...new Set(a.map(x=>x.class_id))];
    classes=classes.filter(c=>ids.includes(c.id));
  }
  show();
}
function go(t){tab=t;show();}
function show(){
  $('tabs').innerHTML=[['record','Record'],['report','Class report']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  rows=[];
  if(tab==='record')recView();else repView();
}

function recView(){
  $('box').innerHTML='<div class="card"><h2>Record attendance</h2><div id="m"></div>'+
  '<p class="muted">Date</p><input id="dt" type="date" value="'+today()+'">'+
  '<select id="c">'+classOpts()+'</select><select id="t">'+termOpts()+'</select>'+
  '<button onclick="loadRec()">Load class</button></div><div id="list"></div>';
  if(me.role==='teacher'&&!classes.length)msg('You have no class assigned yet. Ask the school admin.');
}
async function loadRec(){
  if(!$('c').value||!$('t').value||!$('dt').value)return msg('Select date, class and term');
  try{
    const d=await api('/attendance?class_id='+$('c').value+'&date='+$('dt').value);
    rows=d.map(x=>({student_id:x.student_id,name:x.full_name,adm:x.admission_no,st:x.status||'present',fresh:!x.status}));
    msg('');drawRec();
  }catch(e){msg(e.message);}
}
function drawRec(){
  if(!rows.length){$('list').innerHTML='<div class="card"><p class="muted">No students in this class yet.</p></div>';return;}
  const cnt=s=>rows.filter(r=>r.st===s).length;
  const names={present:'Present',absent:'Absent',late:'Late',excused:'Excused'};
  $('list').innerHTML='<div class="card"><h2>'+rows.length+' students</h2>'+
  '<p class="muted">Present '+cnt('present')+' · Absent '+cnt('absent')+' · Late '+cnt('late')+' · Excused '+cnt('excused')+'</p>'+
  '<button class="alt" onclick="allPresent()">Mark everyone present</button>'+
  rows.map((r,i)=>'<div class="stu"><b>'+esc(r.name)+'</b> <span class="muted">'+esc(r.adm)+(r.fresh?' · not yet recorded':'')+'</span><div class="sts">'+
    ['present','absent','late','excused'].map(s=>'<button class="st'+(r.st===s?' '+s:'')+'" onclick="setSt('+i+',\''+s+'\')">'+names[s]+'</button>').join('')+'</div></div>').join('')+
  '<br><button onclick="saveRec()">Save attendance</button></div>';
}
function setSt(i,s){rows[i].st=s;drawRec();}
function allPresent(){rows.forEach(r=>r.st='present');drawRec();}
async function saveRec(){
  try{
    const d=await api('/attendance','POST',{class_id:$('c').value,term_id:$('t').value,date:$('dt').value,rows:rows.map(r=>({student_id:r.student_id,status:r.st}))});
    rows.forEach(r=>r.fresh=false);drawRec();msg('Saved '+d.saved+' student(s)',true);window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}

function repView(){
  $('box').innerHTML='<div class="card"><h2>Class report</h2><div id="m"></div>'+
  '<select id="c">'+classOpts()+'</select><select id="t">'+termOpts()+'</select>'+
  '<button onclick="loadRep()">Load report</button></div><div id="list"></div>';
}
async function loadRep(){
  if(!$('c').value||!$('t').value)return msg('Select class and term');
  try{
    const d=await api('/attendance/report?class_id='+$('c').value+'&term_id='+$('t').value);
    msg('');
    if(!d.students.length){$('list').innerHTML='<div class="card"><p class="muted">No students in this class.</p></div>';return;}
    $('list').innerHTML='<div class="card"><h2>School days recorded: '+d.days+'</h2>'+d.students.map(s=>{
      const pct=d.days?Math.round((s.present+s.late)/d.days*100):null;
      return '<div class="row"><div><b>'+esc(s.full_name)+'</b><div class="muted">Present '+s.present+' · Absent '+s.absent+' · Late '+s.late+' · Excused '+s.excused+'</div></div><div class="'+(pct!==null&&pct<75?'red':'grn')+'">'+(pct===null?'-':pct+'%')+'</div></div>';
    }).join('')+'</div>';
  }catch(e){msg(e.message);}
}
init().catch(e=>{$('box').innerHTML='<div class="card"><p class="err">'+esc(e.message)+'</p></div>';});
