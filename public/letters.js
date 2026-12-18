const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let tab='print',classes=[],found=[],D=null,timer;
const money=n=>'₦'+Number(n||0).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2});

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
async function init(){const s=await api('/setup');classes=s.classes;show();}
function go(t){tab=t;show();}
function show(){
  msg('');
  $('tabs').innerHTML=[['print','Print letters'],['word','Letter wording']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='print')printView();else wordView();
}

function printView(){
  D=null;
  $('box').innerHTML='<div class="card ctl"><h2>Print admission letters</h2>'+
  '<input id="q" placeholder="Search student name or admission number" oninput="find()"><div id="res"></div>'+
  '<p class="muted" style="margin-top:10px">Or prepare letters for a whole class:</p>'+
  '<select id="c"><option value="">Select class</option>'+classes.map(c=>'<option value="'+c.id+'">'+esc(c.name+(c.stream?' - '+c.stream:''))+'</option>').join('')+'</select>'+
  '<button class="alt" onclick="classLetters()">Prepare class letters</button></div><div id="out"></div>';
}
function find(){
  clearTimeout(timer);
  timer=setTimeout(async()=>{
    const q=$('q')?$('q').value.trim():'';
    if(q.length<2){if($('res'))$('res').innerHTML='';return;}
    try{
      found=await api('/students?q='+encodeURIComponent(q));
      $('res').innerHTML=found.slice(0,15).map((s,i)=>'<div class="row" onclick="one('+i+')"><b>'+esc(s.full_name)+'</b><div class="muted">'+esc(s.admission_no)+' · '+esc(s.class_name||'No class')+'</div></div>').join('')||'<p class="muted">No match</p>';
    }catch(e){msg(e.message);}
  },250);
}
async function one(i){
  try{D=await api('/letter/student?student_id='+found[i].id);draw();}catch(e){msg(e.message);}
}
async function classLetters(){
  if(!$('c').value)return msg('Select a class');
  try{D=await api('/letter/class?class_id='+$('c').value);msg('');draw();}catch(e){msg(e.message);}
}
function draw(){
  msg('');
  $('out').innerHTML='<div class="ctl"><p class="ok">'+D.letters.length+' letter(s) ready</p><button onclick="doPrint()">Print / Save as PDF</button></div>'+D.letters.map(letter).join('');
  $('out').scrollIntoView();
}
function doPrint(){
  const old=document.title;
  document.title=D.letters.length===1?'Admission_Letter_'+D.letters[0].full_name.replace(/[^A-Za-z0-9]+/g,'_'):'Admission_Letters_'+(D.letters[0].class_name||'Class').replace(/\s+/g,'_');
  window.print();
  setTimeout(()=>{document.title=old;},1500);
}
function letter(L){
  const S=D.school,B=D.bank;
  const cn=L.class_name?L.class_name+(L.stream?' - '+L.stream:''):'';
  const date=new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  const vals={student:L.full_name,class:cn||'the class',school:S.name,session:D.term?D.term.session_name:'new',admission_no:L.admission_no,date:date};
  const text=D.template.replace(/\{(\w+)\}/g,(m,k)=>vals[k]!=null?vals[k]:m);
  const total=L.fees.reduce((a,x)=>a+x.amount,0);
  const det=[['Name',L.full_name],['Admission No.',L.admission_no],['Class',cn||'-'],['Section',L.section_name||'-'],['Gender',L.gender||'-'],['Date of Birth',L.dob||'-'],['Admission Date',L.admission_date||'-']];
  return '<div class="letter"><div class="hd">'+(S.logo_url?'<img class="lg" src="'+esc(S.logo_url)+'">':'<div></div>')+
   '<div><h1>'+esc(S.name.toUpperCase())+'</h1>'+(S.address?'<div class="c">'+esc(S.address)+'</div>':'')+(S.phone?'<div class="c">Tel: '+esc(S.phone)+'</div>':'')+(S.motto?'<div class="c"><i>"'+esc(S.motto)+'"</i></div>':'')+'</div>'+
   (L.photo_url?'<img class="ph" src="'+esc(L.photo_url)+'">':'<div></div>')+'</div>'+
   '<div style="text-align:right">'+esc(date)+'</div>'+
   '<div style="margin-top:8px"><b>The Parent/Guardian</b>'+(L.guardian_name?'<br>'+esc(L.guardian_name):'')+(L.guardian_phone?'<br>'+esc(L.guardian_phone):'')+'</div>'+
   '<p>Dear Parent/Guardian,</p><div class="ti">OFFER OF ADMISSION — '+esc(L.full_name.toUpperCase())+'</div>'+
   '<div class="bd">'+esc(text)+'</div>'+
   '<table>'+det.map(x=>'<tr><th style="width:38%">'+x[0]+'</th><td>'+esc(x[1])+'</td></tr>').join('')+'</table>'+
   (L.fees.length?'<b>Fees payable'+(D.term?' ('+esc(D.term.name+', '+D.term.session_name)+')':'')+'</b><table>'+L.fees.map(x=>'<tr><td>'+esc(x.name)+'</td><td style="text-align:right">'+money(x.amount)+'</td></tr>').join('')+'<tr><th>Total</th><th style="text-align:right">'+money(total)+'</th></tr></table>':'')+
   (B?'<b>Payment information</b><table><tr><th style="width:38%">Bank</th><td>'+esc(B.bank_name)+'</td></tr><tr><th>Account name</th><td>'+esc(B.account_name)+'</td></tr><tr><th>Account number</th><td>'+esc(B.account_no)+'</td></tr></table>':'')+
   '<p style="margin-top:16px">Yours faithfully,</p>'+
   '<div class="sig"><div>Principal / Headmaster</div><div>Official stamp</div></div></div>';
}

async function wordView(){
  try{
    const d=await api('/letter/template');
    $('box').innerHTML='<div class="card ctl"><h2>Letter wording</h2>'+
    '<p class="muted">You can use these words, and they are filled in for each student: {student} {class} {school} {session} {admission_no} {date}</p>'+
    '<textarea id="tx" rows="12">'+esc(d.text||d.default)+'</textarea>'+
    '<button onclick="saveWord()">Save wording</button><button class="alt" onclick="resetWord()">Use the standard wording</button></div>';
  }catch(e){msg(e.message);}
}
async function saveWord(){
  try{await api('/letter/template','PUT',{text:$('tx').value});msg('Saved',true);}catch(e){msg(e.message);}
}
async function resetWord(){
  if(!confirm('Go back to the standard wording?'))return;
  try{await api('/letter/template','PUT',{text:''});await wordView();msg('Standard wording restored',true);}catch(e){msg(e.message);}
}
init().catch(e=>msg(e.message));
