
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
const photoConfig=window.PHOTO_CONFIG;
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let tab='teach',pRows=[];
const cname=c=>c.name+(c.stream?' - '+c.stream:'');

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
  $('tabs').innerHTML=[['teach','Class teachers'],['photo','Student photos']].map(t=>'<button class="tab'+(t[0]===tab?' on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>').join('');
  if(tab==='teach')teachView();else photoView();
}

async function teachView(){
  try{
    const d=await api('/class-teachers');
    $('box').innerHTML='<div class="card"><h2>Class teachers</h2><p class="muted">Tick every teacher of the class. Their names appear on the report cards of that class. Changes save at once.</p>'+
    (d.teachers.length?d.classes.map(c=>'<div class="row"><b>'+esc(cname(c))+'</b>'+d.teachers.map(t=>'<label style="display:flex;gap:10px;align-items:center;margin:8px 0 0"><input type="checkbox" style="width:20px;height:20px;margin:0" data-c="'+c.id+'" value="'+t.id+'"'+(c.teacher_ids.includes(t.id)?' checked':'')+' onchange="setTeachers(\''+c.id+'\')"><span>'+esc(t.full_name)+'</span></label>').join('')+'</div>').join(''):'<p class="muted">Add teachers in Manage staff first.</p>')+'</div>';
  }catch(e){msg(e.message);}
}

async function setTeachers(cid){
  const ids=[].slice.call(document.querySelectorAll('input[data-c="'+cid+'"]:checked')).map(x=>x.value);
  try{await api('/class-teachers/'+cid,'PUT',{teacher_ids:ids});msg('Saved',true);}catch(e){msg(e.message);}
}

async function photoView(){
  try{
    const s=await api('/setup');
    $('box').innerHTML='<div class="card"><h2>Student photos</h2><p class="muted">Pick a class, then choose a JPG, PNG or WebP photo for each student. Maximum size: 10MB.</p>'+
    '<select id="c"><option value="">Select class</option>'+s.classes.map(c=>'<option value="'+c.id+'">'+esc(cname(c))+'</option>').join('')+'</select>'+
    '<button onclick="loadP()">Load students</button></div><div id="list"></div>';
  }catch(e){msg(e.message);}
}

async function loadP(){
  if(!$('c').value)return msg('Select a class');
  try{
    pRows=await api('/photos?class_id='+$('c').value);msg('');
    if(!pRows.length){$('list').innerHTML='<div class="card"><p class="muted">No students in this class.</p></div>';return;}
    $('list').innerHTML='<div class="card">'+pRows.map((r,i)=>'<div class="pr"><div id="im'+i+'">'+thumb(r.photo_url)+'</div><div class="in"><b>'+esc(r.full_name)+'</b><br><span class="muted">'+esc(r.admission_no)+'</span>'+
      '<input type="file" accept="image/jpeg,image/png,image/webp" onchange="up('+i+',this)"><button class="del" onclick="rmP('+i+')">Remove photo</button></div></div>').join('')+'</div>';
  }catch(e){msg(e.message);}
}

const thumb=p=>p?'<img class="th" src="'+esc(p)+'">':'<div class="nop">No photo</div>';

async function up(i,inp){
  const f=inp.files[0];
  if(!f)return;

  if(!photoConfig||!photoConfig.cloudName||!photoConfig.uploadPreset){
    msg('Photo upload configuration is missing');
    inp.value='';
    return;
  }

  if(!['image/jpeg','image/png','image/webp'].includes(f.type)){
    msg('Choose a JPG, PNG or WebP image');
    inp.value='';
    return;
  }

  if(f.size>10*1024*1024){
    msg('Photo is too large. Maximum size is 10MB');
    inp.value='';
    return;
  }

  inp.disabled=true;
  msg('Uploading photo...',true);

  try{
    const form=new FormData();
    form.append('file',f);
    form.append('upload_preset',photoConfig.uploadPreset);

    const cloudRes=await fetch(
      'https://api.cloudinary.com/v1_1/'+encodeURIComponent(photoConfig.cloudName)+'/image/upload',
      {method:'POST',body:form}
    );

    const cloudData=await cloudRes.json().catch(()=>({}));

    if(!cloudRes.ok||!cloudData.secure_url||!cloudData.public_id){
      throw new Error(cloudData.error?.message||'Cloudinary upload failed');
    }

    if(!cloudData.secure_url.startsWith('https://res.cloudinary.com/'+photoConfig.cloudName+'/image/upload/')){
      throw new Error('Unexpected photo URL returned by Cloudinary');
    }

    msg('Saving photo to student record...',true);

    await api('/students/'+pRows[i].id+'/photo','PUT',{
      photo_url:cloudData.secure_url,
      photo_public_id:cloudData.public_id
    });

    pRows[i].photo_url=cloudData.secure_url;
    pRows[i].photo_public_id=cloudData.public_id;
    $('im'+i).innerHTML=thumb(cloudData.secure_url);
    msg('Photo saved successfully',true);

  }catch(e){
    msg(e.message||'Photo upload failed');
  }finally{
    inp.disabled=false;
    inp.value='';
  }
}

async function rmP(i){
  try{
    await api('/students/'+pRows[i].id+'/photo','PUT',{remove:true});
    pRows[i].photo_url=null;
    pRows[i].photo_public_id=null;
    $('im'+i).innerHTML=thumb(null);
    msg('Photo removed',true);
  }catch(e){msg(e.message);}
}

show();
