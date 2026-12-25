const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||!['school_admin','teacher'].includes(me.role))location.href='/';
let setup={classes:[],subjects:[],terms:[]},asg=[],students=[],grading=[],A=[];

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
const cname=c=>c.name+(c.stream?' - '+c.stream:'');

async function init(){
  const [s,a]=await Promise.all([api('/setup'),api('/assignments')]);
  setup=s;asg=a;
  let classes=setup.classes;
  if(me.role==='teacher'){
    const ids=[...new Set(asg.map(x=>x.class_id))];
    classes=setup.classes.filter(c=>ids.includes(c.id));
  }
  $('c').innerHTML='<option value="">Select class</option>'+classes.map(c=>'<option value="'+c.id+'">'+esc(cname(c))+'</option>').join('');
  $('c').onchange=fillSubjects;fillSubjects();
  $('t').innerHTML='<option value="">Select term</option>'+setup.terms.map(t=>'<option value="'+t.id+'"'+(t.is_current?' selected':'')+'>'+esc(t.session_name+' - '+t.name)+'</option>').join('');
  if(me.role==='teacher'&&!asg.length)msg('You have no class assigned yet. Ask the school admin.');
}
function fillSubjects(){
  const cid=$('c').value;
  let list;
  if(me.role==='teacher'){
    const mine=asg.filter(x=>x.class_id===cid);
    if(mine.some(x=>!x.subject_id)){const cl0=setup.classes.find(x=>x.id===cid);list=setup.subjects.filter(s=>!s.section_id||!cl0||!cl0.section_id||s.section_id===cl0.section_id);}
    else list=mine.map(x=>({id:x.subject_id,name:x.subject_name}));
  }else{
    const cl=setup.classes.find(x=>x.id===cid);
    list=setup.subjects.filter(s=>!s.section_id||!cl||!cl.section_id||s.section_id===cl.section_id);
  }
  $('s').innerHTML='<option value="">Select subject</option>'+list.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('');
}
function gradeOf(total){
  const v=Math.round(total);
  const g=grading.find(x=>v>=x.min_score&&v<=x.max_score);
  return g?g.grade:'-';
}
async function load(){
  if(!$('c').value||!$('s').value||!$('t').value)return msg('Select class, subject and term');
  try{
    const d=await api('/scores?class_id='+$('c').value+'&subject_id='+$('s').value+'&term_id='+$('t').value);
    students=d.students;grading=d.grading;A=d.assessments;msg('');
    if(!students.length){$('box').innerHTML='<div class="card"><p class="muted">No students in this class yet.</p></div>';return;}
    $('box').innerHTML='<div class="card"><h2>'+students.length+' students</h2>'+
      '<button style="background:#fff;color:#15803d;border:1px solid #15803d" onclick="tpl()">Download CSV template</button>'+
      '<p class="muted" style="margin:0 0 4px">Import a filled CSV (it fills the boxes, then tap Save):</p>'+
      '<input type="file" id="imp" accept=".csv,text/csv" onchange="imp()">'+
      students.map((s,i)=>'<div class="stu"><div><b>'+esc(s.full_name)+'</b> <span class="muted">'+esc(s.admission_no)+'</span></div><div class="in">'+
        A.map((a,j)=>'<div class="f"><label>'+esc(a.name)+' /'+a.max_score+'</label><input type="number" inputmode="decimal" min="0" max="'+a.max_score+'" id="v'+i+'_'+j+'" value="'+(s.vals[a.id]==null?'':s.vals[a.id])+'" oninput="calc('+i+')"></div>').join('')+
        '<div class="tot" id="tt'+i+'"></div></div></div>').join('')+
      '<br><button onclick="save()">Save scores</button></div>';
    students.forEach((s,i)=>calc(i));
  }catch(e){msg(e.message);}
}
function calc(i){
  const el=$('tt'+i);
  let any=false,tot=0,bad=false;
  A.forEach((a,j)=>{
    const v=$('v'+i+'_'+j).value;
    if(v!=='')any=true;
    const n=Number(v||0);
    if(n<0||n>a.max_score)bad=true;
    tot+=n;
  });
  if(!any){el.textContent='';return;}
  if(bad){el.textContent='Too high';el.style.color='#b91c1c';return;}
  tot=Math.round(tot*100)/100;
  el.style.color='';el.textContent=tot+' ('+gradeOf(tot)+')';
}
async function save(){
  const rows=students.map((s,i)=>{
    const vals={};
    A.forEach((a,j)=>{vals[a.id]=$('v'+i+'_'+j).value;});
    return {student_id:s.student_id,vals:vals};
  });
  try{
    const d=await api('/scores','POST',{class_id:$('c').value,subject_id:$('s').value,term_id:$('t').value,rows:rows});
    msg('Saved '+d.saved+' score(s)',true);window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}

// ----- CSV template and import -----
const cell=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
function dlCsv(name,text){
  const b=new Blob(['\uFEFF'+text],{type:'text/csv;charset=utf-8'});
  const u=URL.createObjectURL(b),a=document.createElement('a');
  a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),5000);
}
function tpl(){
  const head=['admission_no','full_name'].concat(A.map(a=>a.name)).map(cell).join(',');
  const body=students.map((s,i)=>[s.admission_no,s.full_name].concat(A.map((a,j)=>$('v'+i+'_'+j).value)).map(cell).join(','));
  const sub=$('s').options[$('s').selectedIndex].text.replace(/[^A-Za-z0-9]+/g,'_');
  dlCsv('scores-'+sub+'.csv',[head].concat(body).join('\r\n'));
  msg('Template downloaded. Fill in the mark columns, save the file as CSV, then import it here.',true);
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
function imp(){
  const f=$('imp').files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{
    const t=parseCSV(String(rd.result).replace(/^\uFEFF/,''));
    if(t.length<2)return msg('The file has no rows');
    const h=t[0].map(x=>x.trim().toLowerCase());
    const ia=h.indexOf('admission_no'),inm=h.indexOf('full_name');
    const cols=A.map(a=>h.indexOf(a.name.toLowerCase()));
    if(cols.every(c=>c<0))return msg('No mark columns found. Use the template and keep the column names ('+A.map(a=>a.name).join(', ')+').');
    let n=0,miss=0;
    t.slice(1).forEach(r=>{
      const adm=ia>=0?(r[ia]||'').trim().toLowerCase():'';
      const nm=inm>=0?(r[inm]||'').trim().toLowerCase():'';
      const i=students.findIndex(s=>(adm&&s.admission_no.toLowerCase()===adm)||(!adm&&nm&&s.full_name.toLowerCase()===nm));
      if(i<0){miss++;return;}
      A.forEach((a,j)=>{if(cols[j]>=0){$('v'+i+'_'+j).value=String(r[cols[j]]||'').trim();}});
      calc(i);n++;
    });
    msg(n+' student(s) filled in'+(miss?', '+miss+' row(s) not matched':'')+'. Check the marks, then tap Save scores.',true);
    window.scrollTo(0,0);
  };
  rd.readAsText(f);
}
init().catch(e=>msg(e.message));
