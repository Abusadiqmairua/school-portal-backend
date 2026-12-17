const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let tab='proc',stu=[],P=null;

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
function go(t){tab=t;show();}
function show(){
  msg('');
  $('tabs').innerHTML=[['proc','Result processing'],['promo','Promote students']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='proc')procView();else promoView();
}

async function procView(){
  try{
    const terms=await api('/terms/status');
    $('box').innerHTML='<div class="card"><h2>Terms</h2><p class="muted">Locking a term stops changes to scores, attendance and remarks, and allows printing results as PDF.</p>'+
    (terms.length?terms.map(t=>'<div class="row"><div><b>'+esc(t.session_name+' - '+t.name)+'</b><div class="muted">'+(t.is_locked?'Locked':'Open')+(t.is_current?' · Current':'')+'</div></div>'+
      '<div class="btns"><button class="sm" onclick="check(\''+t.id+'\')">Check</button><button class="'+(t.is_locked?'sm':'del')+'" onclick="lock(\''+t.id+'\','+(!t.is_locked)+')">'+(t.is_locked?'Unlock':'Lock')+'</button></div></div>').join(''):'<p class="muted">No terms yet. Add them in School setup.</p>')+
    '</div><div id="sum"></div>';
  }catch(e){msg(e.message);}
}
async function check(id){
  try{
    const r=await api('/processing/summary?term_id='+id);
    $('sum').innerHTML='<div class="card"><h2>Completeness check</h2>'+(r.map(c=>{
      const bad=c.scored<c.students;
      return '<div class="row"><div><b>'+esc(c.name+(c.stream?' - '+c.stream:''))+'</b><div class="muted">'+c.students+' students · attendance days recorded: '+c.att_days+'</div></div><div class="'+(bad?'red':'grn')+'">'+c.scored+'/'+c.students+' scored</div></div>';
    }).join('')||'<p class="muted">No classes yet</p>')+'</div>';
    $('sum').scrollIntoView();
  }catch(e){msg(e.message);}
}
async function lock(id,v){
  if(!confirm(v?'Lock this term? Scores, attendance and remarks cannot be changed until you unlock it.':'Unlock this term?'))return;
  try{await api('/terms/'+id+'/lock','PUT',{locked:v});await procView();msg(v?'Term locked':'Term unlocked',true);}
  catch(e){msg(e.message);}
}

const opts=()=>P.classes.map(c=>'<option value="'+c.id+'">'+esc(c.name+(c.stream?' - '+c.stream:''))+'</option>').join('');
async function promoView(){
  try{
    P=await api('/promote/status');
    if(!P.ok){$('box').innerHTML='<div class="card"><h2>Promotion locked</h2><p class="muted">'+esc(P.reason)+'</p><p class="muted">1. Lock all terms of the previous session.<br>2. Create the new session in School setup and make it current.</p></div>';return;}
    $('box').innerHTML='<div class="card"><h2>Promote students</h2><p class="muted">From session '+esc(P.from.name)+' to '+esc(P.to.name)+'. Promote the highest class first, then work down.</p>'+
    '<select id="fc"><option value="">Select class to promote from</option>'+opts()+'</select><button onclick="loadStu()">Load students</button></div><div id="list"></div>';
  }catch(e){msg(e.message);}
}
async function loadStu(){
  if(!$('fc').value)return msg('Select a class');
  try{
    stu=await api('/promote/students?class_id='+$('fc').value);msg('');
    if(!stu.length){$('list').innerHTML='<div class="card"><p class="muted">No students left to promote in this class.</p></div>';return;}
    $('list').innerHTML='<div class="card"><h2>'+stu.length+' students</h2><p class="muted">Tick the students who pass. Untick those who repeat the class.</p>'+
    '<select id="tc"><option value="">Promote to...</option>'+opts()+'<option value="grad">Graduate (leave school)</option></select>'+
    stu.map((s,i)=>'<label class="chk"><input type="checkbox" id="k'+i+'" checked><span><b>'+esc(s.full_name)+'</b> <span class="muted">'+esc(s.admission_no)+'</span></span></label>').join('')+
    '<br><button onclick="doPromote()">Promote</button></div>';
  }catch(e){msg(e.message);}
}
async function doPromote(){
  const tc=$('tc').value;
  const ids=stu.filter((s,i)=>$('k'+i).checked).map(s=>s.id);
  const rep=stu.filter((s,i)=>!$('k'+i).checked).map(s=>s.id);
  if(ids.length&&!tc)return msg('Choose the class to promote into');
  if(!confirm('Promote '+ids.length+' student(s) and keep '+rep.length+' in the same class?'))return;
  try{
    const d=await api('/promote','POST',{from_class_id:$('fc').value,to_class_id:tc==='grad'?null:tc,graduate:tc==='grad',promote_ids:ids,repeat_ids:rep});
    await loadStu();
    msg('Done: '+d.promoted+' promoted, '+d.repeating+' staying in the class',true);
    window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}
show();
