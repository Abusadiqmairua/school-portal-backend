const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let D=null,rows=[],view='broad';

const CSS=`
.page.rc{font-size:12.5px;color:#1f2937}
.rc .hd{display:grid;grid-template-columns:80px 1fr 80px;align-items:center;gap:8px}
.rc .lg{height:68px;width:68px;object-fit:contain}
.rc .ph{height:84px;width:72px;object-fit:cover;border:1px solid #cbd5e1;border-radius:4px;justify-self:end}
.rc .hd h1{color:#1e3a8a;font-size:22px;letter-spacing:.5px}
.rc .tw{text-align:center;border-bottom:2px solid #1e3a8a;padding:6px 0 10px;margin-bottom:8px}
.rc .tt{display:inline-block;background:#f3f4f6;border:1px solid #e5e7eb;border-radius:4px;padding:6px 14px;font-weight:700}
.rc .info{display:grid;grid-template-columns:1fr 1fr;border:1px solid #cbd5e1}
.rc .info div{padding:6px 8px;border-bottom:1px solid #e5e7eb}
.rc .info span{color:#475569;font-weight:700;display:inline-block;min-width:105px}
.rc h3{color:#1e3a8a;font-size:13px;border-bottom:1px solid #1e3a8a;margin:12px 0 6px;padding-bottom:2px}
.rc table th{background:#f1f5f9;color:#111827;border:1px solid #cbd5e1;font-size:11px}
.rc table td{border:1px solid #e5e7eb}
.rc .sum{border:2px solid #1e3a8a;display:grid;grid-template-columns:repeat(5,1fr);gap:0}
.rc .sum div{border:0;border-right:1px solid #cbd5e1;padding:7px;text-align:center;font-size:10px;color:#475569;font-weight:700}
.rc .sum b{display:block;font-size:15px;color:#111827;margin-top:3px}
.rc .lgd{text-align:center;color:#475569;font-size:11px;margin:6px 0}
.rc .two{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
.rc .bx{border:1px solid #cbd5e1;border-radius:4px;padding:8px;min-height:92px;display:flex;flex-direction:column;justify-content:space-between}
.rc .bx b{font-size:11px}
.rc .ln{border-top:1px solid #94a3b8;padding-top:3px;font-size:11px;font-weight:700;color:#475569;margin-top:18px}
.rc .nx{background:#eff6ff;border:1px solid #bfdbfe;border-radius:4px;padding:8px;line-height:1.7}
.rc .nx h4{margin:0 0 4px;color:#1e3a8a;font-size:12px}
.rc .ft{text-align:center;font-style:italic;color:#475569;font-size:11px;margin-top:12px;border-bottom:1px solid #e5e7eb;padding-bottom:6px}
.rc .ft2{text-align:center;color:#64748b;font-size:11px;margin-top:6px}
.bs{font-size:11px}
.bs .bh{display:grid;grid-template-columns:80px 1fr 110px;align-items:center;margin-bottom:8px;border-bottom:3px solid #14532d;padding-bottom:6px}
.bs .bh img{height:56px;width:56px;object-fit:contain}
.bs .bn{text-align:center}.bs .bn b{display:block;font-size:20px;color:#14532d}
.bs .bti{display:inline-block;background:#f3f4f6;border-radius:4px;padding:4px 12px;font-weight:700;margin-top:6px}
.bs .gen{text-align:right;color:#64748b;font-size:10px}
.bs th{background:#14532d}
.bs th.sj{max-width:74px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bs td.am{color:#64748b;white-space:nowrap}
.bs td.mu{color:#94a3b8}
.bs td.tt{background:#eef2f7;font-weight:700}
.bs td.ps{color:#1e3a8a;font-weight:700}
.bs .bf{display:flex;justify-content:space-between;margin-top:22px;font-weight:700}
.bs .bf small{display:block;color:#64748b;font-weight:400;border-top:1px dotted #94a3b8;margin-top:22px;padding-top:2px}
@media print{
  .rc th{background:#f1f5f9!important;color:#111827!important}
  .rc .tt{background:#f3f4f6!important;color:#111827!important}
  .bs th{background:#14532d!important;color:#fff!important}
  .rc .nx,.bs td.tt{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;
{const st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);}

async function api(path){
  const r=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token}});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t){$('m').innerHTML=t?'<p class="err">'+esc(t)+'</p>':'';}
const cname=c=>c.name+(c.stream?' - '+c.stream:'');
const ccard=c=>c.name+(c.stream?' — '+c.stream:'');
const r1=n=>Math.round(n*10)/10;
const money=n=>'₦'+Number(n).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2});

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
function AS(){
  return (D.assessments&&D.assessments.length)?D.assessments:[{id:'ca1',name:'CA 1',kind:'ca',max_score:40},{id:'exam',name:'Exam',kind:'exam',max_score:60}];
}
function aHead(){
  return AS().map(a=>'<th>'+esc(String(a.name).toUpperCase())+'<br>/'+a.max_score+'</th>').join('');
}
function aCells(x){
  const v=(x.vals&&Object.keys(x.vals).length)?x.vals:{ca1:x.ca,exam:x.exam};
  return AS().map(a=>'<td>'+(v[a.id]!=null?r1(v[a.id]):'')+'</td>').join('');
}
function compute(){
  const sc={};
  D.scores.forEach(x=>{(sc[x.student_id]=sc[x.student_id]||{})[x.subject_id]={ca:x.ca,exam:x.exam,total:x.ca+x.exam,vals:x.vals||{}};});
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
function draw(){
  if(!D)return;
  try{
    if(view==='broad')broad();else cards();
  }catch(e){
    $('out').innerHTML='<div class="card"><p class="err">Could not show this view: '+esc(e.message)+'</p></div>';
  }
}

function broad(){
  const S=D.school,subs=D.all_subjects||D.subjects;
  const gen=new Date().toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  const title='CLASS BROADSHEET — '+D.cls.name.toUpperCase()+(D.cls.stream?' '+D.cls.stream.toUpperCase():'')+' — '+D.term.name.toUpperCase()+' ('+D.term.session_name+')';
  const head='<tr><th>#</th><th>STUDENT NAME</th><th>ADM NO</th>'+subs.map(b=>'<th class="sj" title="'+esc(b.name)+'">'+esc(b.name.toUpperCase())+'</th>').join('')+'<th>TOTAL</th><th>AVG</th><th>POS</th></tr>';
  const body=rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td class="l"><b>'+esc(r.full_name)+'</b></td><td class="am">'+esc(r.admission_no)+'</td>'+
    subs.map(b=>{const x=r.m[b.id];return x?'<td><b>'+r1(x.total)+'</b><br><small>'+gradeOf(x.total).grade+'</small></td>':'<td class="mu">-</td>';}).join('')+
    '<td class="tt">'+(r.n?r1(r.total):'-')+'</td><td>'+(r.n?r1(r.avg):'-')+'</td><td class="ps">'+(r.pos||'-')+'</td></tr>').join('');
  $('out').innerHTML='<div class="scroll bs"><div class="bh">'+(S.logo_url?'<img src="'+esc(S.logo_url)+'">':'<div></div>')+
    '<div class="bn"><b>'+esc(S.name.toUpperCase())+'</b>'+(S.motto?'<i>"'+esc(S.motto)+'"</i><br>':'')+'<span class="bti">'+esc(title)+'</span></div>'+
    '<div class="gen">Generated:<br>'+esc(gen)+'</div></div><table>'+head+body+'</table>'+
    '<div class="bf"><div>Class Teacher: ______________________<small>Signature &amp; Date</small></div><div>Principal: ______________________<small>Signature &amp; Date</small></div></div></div>';
}

function cards(){
  const pick=$('st').value;
  const list=pick?rows.filter(r=>r.id===pick):rows;
  $('out').innerHTML=list.map(card).join('');
}
function card(r){
  const S=D.school,g=gradeOf(r.avg);
  const a=D.attendance[r.id]||{present:0,absent:0,late:0,excused:0};
  const days=D.days;
  const pct=days?Math.round((a.present+a.late)/days*100):null;
  const status=pct===null?'-':pct>=90?'Excellent':pct>=75?'Satisfactory':'Needs improvement';
  const rm=D.remarks[r.id]||{};
  const empty='<td></td>'.repeat(4+AS().length);
  const trs=D.subjects.map(b=>{
    const x=r.m[b.id];
    if(!x)return '<tr><td class="l"><b>'+esc(b.name)+'</b></td>'+empty+'</tr>';
    const gg=gradeOf(x.total);
    return '<tr><td class="l"><b>'+esc(b.name)+'</b></td>'+aCells(x)+'<td><b>'+r1(x.total)+'</b></td><td><b>'+gg.grade+'</b></td><td>'+esc(gg.remark)+'</td><td><b>'+x.pos+'</b></td></tr>';
  }).join('');
  const nf=D.next&&D.next.fees>0?D.next.fees:(D.term.next_term_fee?Number(D.term.next_term_fee):0);
  const info=[['Student Name','<b>'+esc(r.full_name)+'</b>'],['Session',esc(D.term.session_name)],['Admission No.','<b>'+esc(r.admission_no)+'</b>'],['Term',esc(D.term.name)],
    ['Date of Birth',esc(r.dob||'-')],['Section',esc(D.cls.section_name||'-')],['Gender',esc(r.gender||'-')],['No. of Students',D.students.length],
    ['Class','<b>'+esc(ccard(D.cls))+'</b>'],['Class Teacher',esc(D.cls.teacher_name||'-')]];
  const foot=[S.name,S.address,S.phone?'Tel: '+S.phone:''].filter(Boolean).join('  |  ');
  return '<div class="page rc"><div class="hd">'+(S.logo_url?'<img class="lg" src="'+esc(S.logo_url)+'">':'<div></div>')+
   '<div><h1>'+esc(S.name.toUpperCase())+'</h1>'+(S.address?'<div class="c">'+esc(S.address)+'</div>':'')+(S.phone?'<div class="c">Tel: '+esc(S.phone)+'</div>':'')+(S.motto?'<div class="c"><i>"'+esc(S.motto)+'"</i></div>':'')+'</div>'+
   (r.photo_url?'<img class="ph" src="'+esc(r.photo_url)+'">':'<div></div>')+'</div>'+
   '<div class="tw"><span class="tt">STUDENT ACADEMIC REPORT — '+esc(D.term.name.toUpperCase())+' '+esc(D.term.session_name)+'</span></div>'+
   '<div class="info">'+info.map(x=>'<div><span>'+x[0]+':</span>'+x[1]+'</div>').join('')+'</div>'+
   '<h3>ACADEMIC PERFORMANCE</h3>'+
   '<table><tr><th>SUBJECT</th>'+aHead()+'<th>TOTAL<br>/100</th><th>GRADE</th><th>REMARK</th><th>POSITION</th></tr>'+trs+'</table>'+
   '<div class="sum"><div>TOTAL SCORE<b>'+(r.n?r1(r.total)+' / '+(r.n*100):'-')+'</b></div><div>AVERAGE SCORE<b>'+(r.n?r1(r.avg)+'%':'-')+'</b></div><div>POSITION IN CLASS<b>'+(r.pos||'-')+'</b></div><div>CLASS SIZE<b>'+D.students.length+'</b></div><div>OVERALL GRADE<b>'+g.grade+(g.remark?' — '+esc(g.remark):'')+'</b></div></div>'+
   '<h3>ATTENDANCE RECORD — '+esc(D.term.name.toUpperCase())+' '+esc(D.term.session_name)+'</h3>'+
   '<table><tr><th>TOTAL SCHOOL DAYS</th><th>DAYS PRESENT</th><th>DAYS ABSENT</th><th>DAYS LATE</th><th>DAYS EXCUSED</th><th>ATTENDANCE %</th><th>STATUS</th></tr>'+
   '<tr><td><b>'+(days||0)+'</b></td><td>'+a.present+'</td><td style="color:#b91c1c">'+a.absent+'</td><td>'+a.late+'</td><td>'+a.excused+'</td><td>'+(pct===null?'-':pct+'%')+'</td><td>'+status+'</td></tr></table>'+
   '<div class="lgd">• <b>90%+:</b> Excellent &nbsp; • <b>75–89%:</b> Satisfactory &nbsp; • <b>Below 75%:</b> Needs Improvement</div>'+
   '<div class="two"><div class="bx"><div><b>CLASS TEACHER\'S REMARK:</b><div>'+esc(rm.teacher||'')+'</div></div><div class="ln">SIGNATURE</div></div>'+
   '<div class="bx"><div><b>HEADMASTER/PRINCIPAL\'S REMARK:</b><div><i>'+(rm.principal?'"'+esc(rm.principal)+'"':'')+'</i></div></div><div class="ln">SIGN/DATE/STAMP</div></div></div>'+
   '<div class="two"><div><b style="font-size:11px">GRADING KEY</b><table><tr>'+D.grading.map(x=>'<th>'+x.grade+': '+x.min_score+'–'+x.max_score+'</th>').join('')+'</tr><tr>'+D.grading.map(x=>'<td>'+esc(x.remark||'')+'</td>').join('')+'</tr></table></div>'+
   '<div class="nx"><h4>NEXT TERM INFORMATION</h4><div><b>Resumption Date:</b> '+esc(D.term.resumption_date||'-')+'</div><div><b>Term:</b> '+esc(D.next?D.next.name:'-')+'</div><div><b>Fees Due:</b> '+(nf?money(nf):'-')+'</div></div></div>'+
   '<div class="ft">This result is only valid with the official school stamp and authorised signature of the Headmaster/Principal.</div>'+
   '<div class="ft2">'+esc(foot)+'</div></div>';
}
init().catch(e=>msg(e.message));
