const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
let rows=[],restrict=true;
const STD=[['A',70,100,'Excellent'],['B',60,69,'Very Good'],['C',50,59,'Good'],['D',45,49,'Pass'],['E',40,44,'Fair'],['F',0,39,'Fail']];

async function api(path,method,body){
  const r=await fetch('/api'+path,{method:method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t,ok){$('m').innerHTML=t?'<p class="'+(ok?'ok':'err')+'">'+esc(t)+'</p>':'';window.scrollTo(0,0);}
async function init(){
  const [g,s]=await Promise.all([api('/grading'),api('/school/scoring')]);
  rows=g.map(x=>({grade:x.grade,min:x.min_score,max:x.max_score,remark:x.remark||''}));
  restrict=s.restrict_scores;
  draw();
}
function draw(){
  $('box').innerHTML='<div class="card"><h2>Grading scale</h2>'+
  '<p class="muted">Ranges must follow each other from 0 to 100 with no gap. Changing the scale changes how all results, including old ones, are graded.</p>'+
  '<div class="gr hd"><span>Grade</span><span>From</span><span>To</span><span>Remark</span><span></span></div>'+
  rows.map((r,i)=>'<div class="gr"><input type="text" maxlength="3" value="'+esc(r.grade)+'" oninput="upd('+i+',\'grade\',this.value)">'+
    '<input type="number" inputmode="numeric" value="'+esc(r.min)+'" oninput="upd('+i+',\'min\',this.value)">'+
    '<input type="number" inputmode="numeric" value="'+esc(r.max)+'" oninput="upd('+i+',\'max\',this.value)">'+
    '<input type="text" maxlength="30" value="'+esc(r.remark)+'" oninput="upd('+i+',\'remark\',this.value)">'+
    '<button onclick="del('+i+')">✕</button></div>').join('')+
  '<button class="alt" onclick="add()">+ Add a grade</button>'+
  '<button class="alt" onclick="std()">Use the standard scale</button>'+
  '<button onclick="saveG()">Save grading scale</button></div>'+
  '<div class="card"><h2>Score entry</h2>'+
  '<label class="chk"><input type="checkbox" id="rs"'+(restrict?' checked':'')+'><span><b>Only assigned teachers can enter scores</b><br><span class="muted">When off, any teacher can enter scores for any class and subject. Admins can always enter scores.</span></span></label>'+
  '<button onclick="saveR()">Save</button></div>';
}
function upd(i,k,v){rows[i][k]=v;}
function del(i){rows.splice(i,1);draw();}
function add(){rows.push({grade:'',min:'',max:'',remark:''});draw();}
function std(){rows=STD.map(x=>({grade:x[0],min:x[1],max:x[2],remark:x[3]}));draw();}
async function saveG(){
  try{
    await api('/grading','PUT',{rows:rows.map(r=>({grade:r.grade,min_score:r.min,max_score:r.max,remark:r.remark}))});
    await init();msg('Grading scale saved',true);
  }catch(e){msg(e.message);}
}
async function saveR(){
  try{await api('/school/scoring','PUT',{restrict_scores:$('rs').checked});restrict=$('rs').checked;msg('Saved',true);}catch(e){msg(e.message);}
}
init().catch(e=>msg(e.message));
