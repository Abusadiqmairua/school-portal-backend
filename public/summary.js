const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='school_admin')location.href='/';
async function api(path){
  const r=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token}});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function msg(t){$('m').innerHTML=t?'<p class="err">'+esc(t)+'</p>':'';}
async function init(){
  const s=await api('/setup');
  $('c').innerHTML='<option value="">Select class</option>'+s.classes.map(c=>'<option value="'+c.id+'">'+esc(c.name+(c.stream?' - '+c.stream:''))+'</option>').join('');
  $('t').innerHTML='<option value="">Select term</option>'+s.terms.map(t=>'<option value="'+t.id+'"'+(t.is_current?' selected':'')+'>'+esc(t.session_name+' - '+t.name)+'</option>').join('');
}
async function load(){
  if(!$('c').value||!$('t').value)return msg('Select class and term');
  try{
    const d=await api('/results/summary?class_id='+$('c').value+'&term_id='+$('t').value);
    msg('');
    const st=(l,v)=>'<div class="st"><span class="muted">'+l+'</span><b>'+v+'</b></div>';
    const cn=d.cls.name+(d.cls.stream?' - '+d.cls.stream:'');
    if(!d.scored){$('out').innerHTML='<div class="card"><p class="muted">No scores entered yet for '+esc(cn)+' in this term.</p></div>';return;}
    const max=Math.max.apply(null,d.distribution.map(x=>x.count))||1;
    const person=(x,i)=>'<div class="row"><span>'+(i+1)+'. '+esc(x.name)+'</span><b>'+x.avg+'% ('+esc(x.grade)+')</b></div>';
    $('out').innerHTML=
    '<div class="ctl"><button onclick="window.print()">Print / Save as PDF</button></div>'+
    '<div class="card"><h2>'+esc(cn)+' · '+esc(d.term.name)+' ('+esc(d.term.session_name)+')</h2><div class="grid">'+
      st('Students',d.students)+st('With scores',d.scored)+st('Class average',d.avg+'%')+st('Pass rate',d.pass_rate+'%')+
      st('Highest average',d.highest.avg+'%<br><span class="muted">'+esc(d.highest.name)+'</span>')+
      st('Lowest average',d.lowest.avg+'%<br><span class="muted">'+esc(d.lowest.name)+'</span>')+
    '</div><p class="muted" style="margin-top:8px">A student passes with an average of '+d.pass_mark+' or more.</p></div>'+
    '<div class="card"><h2>Grade spread (overall average)</h2>'+d.distribution.map(x=>'<div style="margin-bottom:8px"><div class="row" style="border:0;padding:0"><span><b>'+esc(x.grade)+'</b> <span class="muted">'+x.from+'-'+x.to+'</span></span><b>'+x.count+'</b></div><div class="bar"><div style="width:'+Math.round(x.count/max*100)+'%"></div></div></div>').join('')+'</div>'+
    '<div class="card"><h2>Top students</h2>'+d.top.map(person).join('')+'</div>'+
    (d.bottom.length?'<div class="card"><h2>Students needing support</h2>'+d.bottom.map(person).join('')+'</div>':'')+
    '<div class="card"><h2>Subject performance</h2><div style="overflow-x:auto"><table><tr><th>Subject</th><th>Avg</th><th>High</th><th>Low</th><th>Pass %</th></tr>'+
      d.subjects.map(x=>'<tr><td class="l"><b>'+esc(x.name)+'</b></td><td>'+x.avg+'</td><td>'+x.high+'</td><td>'+x.low+'</td><td>'+x.pass_rate+'%</td></tr>').join('')+'</table></div></div>';
  }catch(e){msg(e.message);}
}
init().catch(e=>msg(e.message));
