const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let classes=[],students=[],tab='register',editing=null,fq='',fc='',gid=null,found=[],timer;

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){const m=$('m');if(m)m.innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
async function loadStudents(){students=await api('/students?q='+encodeURIComponent(fq)+'&class_id='+encodeURIComponent(fc));}
function classOpts(sel,label){return '<option value="">'+label+'</option>'+classes.map(c=>'<option value="'+c.id+'"'+(c.id===sel?' selected':'')+'>'+esc(c.name+(c.stream?' - '+c.stream:''))+'</option>').join('');}
function go(t){tab=t;if(t!=='register')editing=null;show();}
function show(){
  $('tabs').innerHTML=[['register','Register'],['list','All students'],['bulk','Bulk upload'],['set','Settings']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='register')regView();else if(tab==='list')listView();else if(tab==='bulk')bulkView();else setView();
}

// saved name parts, or a suggestion from the full name for older students
function nameParts(s){
  if(s.first_name||s.last_name)return{first:s.first_name||'',middle:s.middle_name||'',last:s.last_name||'',guess:false};
  const w=String(s.full_name||'').trim().split(/\s+/).filter(Boolean);
  return{first:w[0]||'',middle:w.slice(1,-1).join(' '),last:w.length>1?w[w.length-1]:'',guess:w.length>0};
}

async function regView(){
  const s=(editing&&students.find(x=>x.id===editing))||{};
  gid=s.guardian_id||null;found=[];
  let no=s.admission_no||'';
  if(!editing){try{no=(await api('/students/next-no')).admission_no;}catch(e){}}
  const v=k=>esc(s[k]);
  const p=nameParts(s);
  $('box').innerHTML='<div class="card"><h2>'+(editing?'Edit':'Register')+' student</h2><div id="m"></div>'+
  '<h3>Personal information</h3>'+
  '<input id="a" placeholder="Admission number" value="'+esc(no)+'">'+
  (p.guess?'<p class="muted">Please check that the names are in the right boxes.</p>':'')+
  '<input id="fn" placeholder="First name" value="'+esc(p.first)+'">'+
  '<input id="mn" placeholder="Middle name (optional)" value="'+esc(p.middle)+'">'+
  '<input id="ln" placeholder="Last name (surname)" value="'+esc(p.last)+'">'+
  '<select id="c"><option value="">Gender</option><option'+(s.gender==='Male'?' selected':'')+'>Male</option><option'+(s.gender==='Female'?' selected':'')+'>Female</option></select>'+
  '<p class="muted">Date of birth</p><input id="d" type="date" value="'+v('date_of_birth')+'">'+
  '<input id="r" placeholder="Religion (optional)" value="'+v('religion')+'">'+
  '<input id="mt" placeholder="Mother tongue (optional)" value="'+v('mother_tongue')+'">'+
  '<h3>Enrollment</h3>'+
  '<select id="e">'+classOpts(s.class_id,'Select class')+'</select>'+
  '<p class="muted">Admission date</p><input id="ad" type="date" onchange="refreshNo()" value="'+(s.admission_date||new Date().toISOString().slice(0,10))+'">'+
  '<h3>Guardian</h3>'+
  '<input id="gs" placeholder="Find existing guardian (name or phone)" oninput="findG()"><div id="gres"></div>'+
  '<input id="gn" placeholder="Guardian full name" value="'+v('guardian_name')+'">'+
  '<input id="gp" type="tel" placeholder="Phone number" value="'+v('guardian_phone')+'">'+
  '<input id="gw" type="tel" placeholder="WhatsApp number (optional)" value="'+v('guardian_whatsapp')+'">'+
  '<input id="gr" placeholder="Relationship (e.g. Father, Mother)" value="'+v('guardian_relationship')+'">'+
  '<button onclick="save()">'+(editing?'Update':'Save')+'</button>'+
  (editing?'<button class="gray" onclick="go(\'list\')">Cancel</button>':'')+'</div>';
}
async function refreshNo(){if(editing)return;try{const d=await api('/students/next-no?date='+$('ad').value);$('a').value=d.admission_no;}catch(e){}}
function findG(){
  clearTimeout(timer);
  timer=setTimeout(async()=>{
    const q=$('gs')?$('gs').value.trim():'';
    if(q.length<2){if($('gres'))$('gres').innerHTML='';return;}
    try{
      found=await api('/guardians?q='+encodeURIComponent(q));
      $('gres').innerHTML=found.map((g,i)=>'<div class="row tap" onclick="pickG('+i+')"><div><b>'+esc(g.full_name)+'</b><div class="muted">'+esc(g.phone||'')+'</div></div></div>').join('')||'<p class="muted">No match. Fill the fields below for a new guardian.</p>';
    }catch(e){}
  },250);
}
function pickG(i){
  const g=found[i];gid=g.id;
  $('gn').value=g.full_name||'';$('gp').value=g.phone||'';$('gw').value=g.whatsapp||'';
  $('gres').innerHTML='<p class="ok">Guardian selected</p>';
}
async function save(){
  const g=n=>$(n).value.trim();
  if(!g('fn')||!g('ln')){msg('First and last name required');window.scrollTo(0,0);return;}
  const body={admission_no:g('a'),first_name:g('fn'),middle_name:g('mn'),last_name:g('ln'),gender:$('c').value,date_of_birth:g('d'),religion:g('r'),mother_tongue:g('mt'),class_id:$('e').value,admission_date:g('ad'),
    guardian:{id:gid,full_name:g('gn'),phone:g('gp'),whatsapp:g('gw'),relationship:g('gr')}};
  try{
    if(editing){await api('/students/'+editing,'PUT',body);editing=null;await loadStudents();tab='list';show();return;}
    await api('/students','POST',body);await loadStudents();await regView();msg('Saved',true);window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}

function listView(){
  $('box').innerHTML='<div class="card"><h2>All students</h2><div id="m"></div>'+
  '<input id="q" placeholder="Search name or admission no" value="'+esc(fq)+'" oninput="search()">'+
  '<select id="cf" onchange="search()">'+classOpts(fc,'All classes')+'</select><div id="res"></div></div>';
  renderRes();
}
async function search(){fq=$('q').value.trim();fc=$('cf').value;try{await loadStudents();renderRes();}catch(e){msg(e.message);}}
function renderRes(){
  $('res').innerHTML='<p class="muted">'+students.length+' student(s)</p>'+students.map(s=>'<div class="row"><div><b>'+esc(s.full_name)+'</b><div class="muted">'+esc(s.admission_no)+' · '+esc(s.class_name?s.class_name+(s.stream?' - '+s.stream:''):'No class')+'</div>'+
  (s.guardian_name?'<div class="muted">Guardian: '+esc(s.guardian_name)+(s.guardian_phone?' · '+esc(s.guardian_phone):'')+'</div>':'')+'</div>'+
  '<div class="btns"><button class="sm" onclick="edit(\''+s.id+'\')">Edit</button><button class="del" onclick="del(\''+s.id+'\')">Delete</button></div></div>').join('');
}
function edit(id){editing=id;tab='register';show();}
async function del(id){
  if(!confirm('Delete this student?'))return;
  try{await api('/students/'+id,'DELETE');await loadStudents();renderRes();}catch(e){msg(e.message);}
}

function bulkView(){
  $('box').innerHTML='<div class="card"><h2>Bulk upload</h2><div id="m"></div>'+
  '<p class="muted">First line must be:<br><b>admission_no,first_name,middle_name,last_name,gender,date_of_birth,class,guardian_name,guardian_phone,relationship</b><br>Leave admission_no empty to auto-generate. Date format: 2015-03-21. Class must match School Setup, e.g. Primary 5.</p>'+
  '<button style="background:#fff;color:#15803d;border:1px solid #15803d" onclick="tplStudents()">Download CSV template</button><input id="f" type="file" accept=".csv,text/csv" onchange="readFile()">'+
  '<textarea id="t" rows="8" placeholder="Or paste your rows here"></textarea>'+
  '<button onclick="upload()">Upload</button><div id="r"></div></div>';
}
function readFile(){
  const f=$('f').files[0];if(!f)return;
  const rd=new FileReader();rd.onload=()=>{$('t').value=rd.result;};rd.readAsText(f);
}
function parseCSV(t){
  const rows=[];let row=[],cur='',q=false;
  for(let i=0;i<t.length;i++){
    const ch=t[i];
    if(q){if(ch==='"'){if(t[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
    else if(ch==='"')q=true;
    else if(ch===','){row.push(cur);cur='';}
    else if(ch==='\n'||ch==='\r'){
      if(ch==='\r'&&t[i+1]==='\n')i++;
      row.push(cur);cur='';
      if(row.some(x=>x.trim()!==''))rows.push(row);
      row=[];
    }else cur+=ch;
  }
  row.push(cur);
  if(row.some(x=>x.trim()!==''))rows.push(row);
  return rows;
}
async function upload(){
  const rows=parseCSV($('t').value.replace(/^\uFEFF/,''));
  if(rows.length<2)return msg('Add the first line and at least one student');
  const h=rows[0].map(x=>x.trim().toLowerCase());
  const data=rows.slice(1).map(r=>{const o={};h.forEach((k,i)=>{o[k]=(r[i]||'').trim();});return o;});
  try{
    const d=await api('/students/bulk','POST',{rows:data});
    await loadStudents();
    $('r').innerHTML='<p class="ok">Added: '+d.added+' · Already existed: '+d.skipped+'</p>'+(d.errors.length?'<p class="err">'+d.errors.map(esc).join('<br>')+'</p>':'');
  }catch(e){msg(e.message);}
}

async function setView(){
  try{
    const d=await api('/school/settings');
    $('box').innerHTML='<div class="card"><h2>Admission numbers</h2><div id="m"></div>'+
    '<p class="muted">Prefix before the number. Example: UAAFT/2026/ gives UAAFT/2026/0001. Leave empty to use the default: '+esc(d.current)+'</p>'+
    '<input id="px" value="'+esc(d.admission_prefix)+'" placeholder="'+esc(d.current)+'">'+
    '<button onclick="savePx()">Save prefix</button></div>';
  }catch(e){$('box').innerHTML='<div class="card"><p class="err">'+esc(e.message)+'</p></div>';}
}
async function savePx(){
  try{await api('/school/settings','PUT',{admission_prefix:$('px').value.trim()});msg('Saved',true);}catch(e){msg(e.message);}
}

(async()=>{
  try{
    const d=await api('/setup');classes=d.classes;
    await loadStudents();show();
  }catch(e){$('box').textContent=e.message;}
})();
function tplStudents(){
  const text='admission_no,first_name,middle_name,last_name,gender,date_of_birth,class,guardian_name,guardian_phone,relationship\r\n,Example,,Pupil,Male,2015-03-21,Primary 5,Example Guardian,08030000000,Father\r\n';
  const b=new Blob(['\uFEFF'+text],{type:'text/csv;charset=utf-8'});
  const u=URL.createObjectURL(b),a=document.createElement('a');
  a.href=u;a.download='students-template.csv';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),5000);
}
