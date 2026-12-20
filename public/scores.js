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
    list=asg.filter(x=>x.class_id===cid).map(x=>({id:x.subject_id,name:x.subject_name}));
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
init().catch(e=>msg(e.message));
