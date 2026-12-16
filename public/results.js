const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let D=null,rows=[],view='broad';
async function api(path){
  const r=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token}});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t){$('m').innerHTML=t?'<p class="err">'+esc(t)+'</p>':'';}
const cname=c=>c.name+(c.stream?' - '+c.stream:'');
const ord=n=>{const s=['th','st','nd','rd'],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0]);};
const r1=n=>Math.round(n*10)/10;

async function init(){
  const s=await api('/setup');
  $('c').innerHTML='<option value="">Select class</option>'+s.classes.map(c=>'<option value="'+c.id+'">'+esc(cname(c))+'</option>').join('');
  $('t').innerHTML='<option value="">Select term</option>'+s.terms.map(t=>'<option value="'+t.id+'"'+(t.is_current?' selected':'')+'>'+esc(t.session_name+' - '+t.name)+'</option>').join('');
}
function gradeOf(x){
  if(x==null)return {grade:'-',remark:''};
  const v=Math.round(x);
  const g=D.grading.find(g=>v>=g.min_score&&v<=g.max_score);
  return g?{grade:g.grade,remark:g.remark||''}:{grade:'-',remark:''};
}
function compute(){
  const sc={};
  D.scores.forEach(x=>{(sc[x.student_id]=sc[x.student_id]||{})[x.subject_id]={ca:x.ca,exam:x.exam,total:x.ca+x.exam};});
  rows=D.students.map(s=>{
    const m=sc[s.id]||{};const keys=Object.keys(m);
    const total=keys.reduce((a,k)=>a+m[k].total,0);
    return Object.assign({},s,{m:m,n:keys.length,total:total,avg:keys.length?total/keys.length:null});
  });
  D.subjects.forEach(b=>{
    const all=rows.filter(r=>r.m[b.id]).map(r=>r.m[b.id].total);
    rows.forEach(r=>{if(r.m[b.id])r.m[b.id].pos=1+all.filter(t=>t>r.m[b.id].total).length;});
  });
  const have=rows.filter(r=>r.n);
  rows.forEach(r=>{r.pos=r.n?1+have.filter(o=>o.total>r.total).length:null;});
}
async function load(){
  if(!$('c').value||!$('t').value)return msg('Select class and term');
  try{
    D=await api('/results/class?class_id='+$('c').value+'&term_id='+$('t').value);
    msg('');
    if(!D.subjects.length){$('actions').style.display='none';$('out').innerHTML='<div class="card"><p class="muted">No scores entered yet for this class and term.</p></div>';return;}
    compute();
    $('st').innerHTML='<option value="">All students</option>'+rows.map(r=>'<option value="'+r.id+'">'+esc(r.full_name)+'</option>').join('');
    $('actions').style.display='block';
    mode('broad');
  }catch(e){msg(e.message);}
}
function mode(m){
  view=m;
  $('st').style.display=m==='cards'?'block':'none';
  $('pg').textContent=m==='broad'?'@page{size:A4 landscape;margin:8mm}':'@page{size:A4 portrait;margin:10mm}';
  draw();
}
function draw(){if(!D)return;if(view==='broad')broad();else cards();}

function broad(){
  const head='<tr><th>#</th><th>Student</th>'+D.subjects.map(b=>'<th>'+esc(b.name)+'</th>').join('')+'<th>Total</th><th>Avg</th><th>Pos</th></tr>';
  const body=rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td class="l">'+esc(r.full_name)+'</td>'+
    D.subjects.map(b=>'<td>'+(r.m[b.id]?r1(r.m[b.id].total)+' <small>'+gradeOf(r.m[b.id].total).grade+'</small>':'')+'</td>').join('')+
    '<td><b>'+(r.n?r1(r.total):'')+'</b></td><td>'+(r.n?r1(r.avg):'')+'</td><td><b>'+(r.pos||'')+'</b></td></tr>').join('');
  $('out').innerHTML='<div class="scroll"><div style="text-align:center;margin-bottom:8px"><b>'+esc(D.school.name)+'</b><br>Class Broadsheet - '+esc(cname(D.cls))+' - '+esc(D.term.name)+' ('+esc(D.term.session_name)+')</div><table>'+head+body+'</table></div>';
}
function cards(){
  const pick=$('st').value;
  $('out').innerHTML=(pick?rows.filter(r=>r.id===pick):rows).map(card).join('');
}
function card(r){
  const g=gradeOf(r.avg);
  const a=D.attendance[r.id]||{present:0,absent:0,late:0,excused:0};
  const days=D.days;
  const pct=days?Math.round((a.present+a.late)/days*100):null;
  const status=pct===null?'-':pct>=90?'Excellent':pct>=75?'Satisfactory':'Needs improvement';
  const rm=D.remarks[r.id]||{};
  const trs=D.subjects.map(b=>{
    const x=r.m[b.id];
    if(!x)return '<tr><td class="l">'+esc(b.name)+'</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
    const gg=gradeOf(x.total);
    return '<tr><td class="l">'+esc(b.name)+'</td><td>'+r1(x.ca)+'</td><td>'+r1(x.exam)+'</td><td><b>'+r1(x.total)+'</b></td><td>'+gg.grade+'</td><td>'+esc(gg.remark)+'</td><td>'+ord(x.pos)+'</td></tr>';
  }).join('');
  const S=D.school;
  return '<div class="page"><div class="hd">'+(S.logo_url?'<img class="lg" src="'+esc(S.logo_url)+'">':'')+
   '<div><h1>'+esc(S.name)+'</h1>'+(S.address?'<div class="c">'+esc(S.address)+'</div>':'')+(S.phone?'<div class="c">Tel: '+esc(S.phone)+'</div>':'')+(S.motto?'<div class="c"><i>'+esc(S.motto)+'</i></div>':'')+'</div></div>'+
   '<div class="title">STUDENT ACADEMIC REPORT - '+esc(D.term.name.toUpperCase())+' '+esc(D.term.session_name)+'</div>'+
   '<div class="info"><div><b>Name:</b> '+esc(r.full_name)+'</div><div><b>Session:</b> '+esc(D.term.session_name)+'</div>'+
   '<div><b>Admission No:</b> '+esc(r.admission_no)+'</div><div><b>Term:</b> '+esc(D.term.name)+'</div>'+
   '<div><b>Gender:</b> '+esc(r.gender||'')+'</div><div><b>No. of students:</b> '+D.students.length+'</div>'+
   '<div><b>Class:</b> '+esc(cname(D.cls))+'</div><div></div></div>'+
   '<table><tr><th>Subject</th><th>CA /40</th><th>Exam /60</th><th>Total /100</th><th>Grade</th><th>Remark</th><th>Position</th></tr>'+trs+'</table>'+
   '<div class="sum"><div>Total<b>'+(r.n?r1(r.total):'-')+'</b></div><div>Average<b>'+(r.n?r1(r.avg)+'%':'-')+'</b></div><div>Position<b>'+(r.pos?ord(r.pos):'-')+'</b></div><div>Class size<b>'+D.students.length+'</b></div><div>Overall grade<b>'+g.grade+(g.remark?' - '+esc(g.remark):'')+'</b></div></div>'+
   '<table style="margin-top:8px"><tr><th>School days</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Attendance %</th><th>Status</th></tr>'+
   '<tr><td>'+(days||'-')+'</td><td>'+(days?a.present:'-')+'</td><td>'+(days?a.absent:'-')+'</td><td>'+(days?a.late:'-')+'</td><td>'+(days?a.excused:'-')+'</td><td>'+(pct===null?'-':pct+'%')+'</td><td>'+status+'</td></tr></table>'+
   '<div class="box"><b>Class teacher remark:</b> '+esc(rm.teacher||'')+'</div>'+
   '<div class="box"><b>Principal remark:</b> '+esc(rm.principal||'')+'</div>'+
   '<div style="margin-top:8px"><b>Grading:</b> '+D.grading.slice().reverse().map(x=>x.grade+' '+x.min_score+'-'+x.max_score).join(' | ')+'</div>'+
   '<div style="margin-top:6px"><b>Next term resumes:</b> '+esc(D.term.resumption_date||'-')+(D.term.next_term_fee?' &nbsp; <b>Fees due:</b> N'+Number(D.term.next_term_fee).toLocaleString():'')+'</div>'+
   '<div class="sig"><div>Class teacher</div><div>Principal / Stamp</div></div></div>';
}
init().catch(e=>msg(e.message));
