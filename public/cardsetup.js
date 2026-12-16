const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||!['school_admin','teacher'].includes(me.role))location.href='/';
const isAdmin=me&&me.role==='school_admin';
let classes=[],terms=[],rows=[],tab=isAdmin?'school':'remarks',newLogo=null,removeLogo=false;
const cname=c=>c.name+(c.stream?' - '+c.stream:'');

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){const m=$('m');if(m)m.innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';}
async function init(){
  const s=await api('/setup');
  terms=s.terms;classes=s.classes;
  if(!isAdmin){
    const a=await api('/assignments');
    const ids=[...new Set(a.map(x=>x.class_id))];
    classes=classes.filter(c=>ids.includes(c.id));
  }
  show();
}
function go(t){tab=t;show();}
function show(){
  const tabs=isAdmin?[['school','School details'],['remarks','Remarks']]:[['remarks','Remarks']];
  $('tabs').innerHTML=tabs.map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='school')schoolView();else remView();
}

async function schoolView(){
  newLogo=null;removeLogo=false;
  try{
    const d=await api('/school/profile');
    $('box').innerHTML='<div class="card"><h2>School details</h2><div id="m"></div>'+
    '<p class="muted">These appear at the top of every report card.</p>'+
    '<div id="pv">'+(d.logo_url?'<img class="lg" src="'+esc(d.logo_url)+'">':'<p class="muted">No logo yet</p>')+'</div>'+
    '<input id="f" type="file" accept="image/png,image/jpeg" onchange="pickLogo()">'+
    '<button class="alt" onclick="dropLogo()">Remove logo</button>'+
    '<input id="ad" placeholder="School address" value="'+esc(d.address)+'">'+
    '<input id="ph" placeholder="School phone" value="'+esc(d.phone)+'">'+
    '<input id="mo" placeholder="Motto (optional)" value="'+esc(d.motto)+'">'+
    '<button onclick="saveSchool()">Save</button></div>';
  }catch(e){$('box').innerHTML='<div class="card"><p class="err">'+esc(e.message)+'</p></div>';}
}
function pickLogo(){
  const f=$('f').files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      const k=Math.min(1,300/Math.max(img.width,img.height));
      const c=document.createElement('canvas');
      c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      newLogo=c.toDataURL('image/png');removeLogo=false;
      $('pv').innerHTML='<img class="lg" src="'+newLogo+'">';
    };
    img.src=rd.result;
  };
  rd.readAsDataURL(f);
}
function dropLogo(){newLogo=null;removeLogo=true;$('pv').innerHTML='<p class="muted">Logo will be removed when you save</p>';}
async function saveSchool(){
  try{
    await api('/school/profile','PUT',{address:$('ad').value,phone:$('ph').value,motto:$('mo').value,logo_url:newLogo,remove_logo:removeLogo});
    msg('Saved',true);window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}

function remView(){
  $('box').innerHTML='<div class="card"><h2>Remarks</h2><div id="m"></div>'+
  '<select id="c"><option value="">Select class</option>'+classes.map(c=>'<option value="'+c.id+'">'+esc(cname(c))+'</option>').join('')+'</select>'+
  '<select id="t"><option value="">Select term</option>'+terms.map(t=>'<option value="'+t.id+'"'+(t.is_current?' selected':'')+'>'+esc(t.session_name+' - '+t.name)+'</option>').join('')+'</select>'+
  '<button onclick="loadRem()">Load students</button></div><div id="list"></div>';
  if(!isAdmin&&!classes.length)msg('You have no class assigned yet. Ask the school admin.');
}
async function loadRem(){
  if(!$('c').value||!$('t').value)return msg('Select class and term');
  try{
    rows=await api('/remarks?class_id='+$('c').value+'&term_id='+$('t').value);
    msg('');
    if(!rows.length){$('list').innerHTML='<div class="card"><p class="muted">No students in this class.</p></div>';return;}
    $('list').innerHTML='<div class="card"><h2>'+rows.length+' students</h2>'+rows.map((r,i)=>'<div class="stu"><b>'+esc(r.full_name)+'</b>'+
      '<p class="muted">Class teacher remark</p><textarea id="tr'+i+'" rows="2" maxlength="300">'+esc(r.teacher_remark)+'</textarea>'+
      (isAdmin?'<p class="muted">Principal remark</p><textarea id="pr'+i+'" rows="2" maxlength="300">'+esc(r.principal_remark)+'</textarea>':'')+'</div>').join('')+
      '<button onclick="saveRem()">Save remarks</button></div>';
  }catch(e){msg(e.message);}
}
async function saveRem(){
  const out=rows.map((r,i)=>({student_id:r.student_id,teacher_remark:$('tr'+i).value,principal_remark:isAdmin?$('pr'+i).value:null}));
  try{
    const d=await api('/remarks','POST',{class_id:$('c').value,term_id:$('t').value,rows:out});
    msg('Saved '+d.saved+' remark(s)',true);window.scrollTo(0,0);
  }catch(e){msg(e.message);window.scrollTo(0,0);}
}
init().catch(e=>{$('box').innerHTML='<div class="card"><p class="err">'+esc(e.message)+'</p></div>';});
