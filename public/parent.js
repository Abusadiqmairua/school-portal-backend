const $=id=>document.getElementById(id);
const token=localStorage.getItem('token');
let me=null;try{me=JSON.parse(localStorage.getItem('me')||'null');}catch(e){}
if(!token||!me||me.role!=='parent')location.href='/';
let G=null;

async function api(path){
  const r=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token}});
  const d=await r.json().catch(()=>({}));
  if(r.status===401){localStorage.clear();location.href='/';}
  if(!r.ok)throw new Error(d.error||'Error');
  return d;
}
function logout(){localStorage.clear();location.href='/';}
function msg(t){$('m').innerHTML=t?'<p class="err">'+esc(t)+'</p>':'';}
const cl=c=>c.class_name?c.class_name+(c.stream?' - '+c.stream:''):'No class';

async function init(){
  G=await api('/parent/children');
  $('sn').textContent=G.school.name;
  if(!G.children.length){$('out').innerHTML='<div class="card"><p class="muted">No children are linked to your account yet. Please contact the school.</p></div>';$('kid').innerHTML='';return;}
  $('kid').innerHTML=G.children.length>1
    ?'<select id="c">'+G.children.map(c=>'<option value="'+c.id+'">'+esc(c.full_name)+' ('+esc(cl(c))+')</option>').join('')+'</select>'
    :'<p><b>'+esc(G.children[0].full_name)+'</b><br><span class="muted">'+esc(G.children[0].admission_no)+' · '+esc(cl(G.children[0]))+'</span></p><input type="hidden" id="c" value="'+G.children[0].id+'">';
  const cur=G.terms.find(t=>t.is_current)||G.terms[0];
  $('t').innerHTML=G.terms.map(t=>'<option value="'+t.id+'"'+(cur&&t.id===cur.id?' selected':'')+'>'+esc(t.session_name+' - '+t.name)+'</option>').join('');
  if(!G.terms.length)$('out').innerHTML='<div class="card"><p class="muted">No terms have been set up yet.</p></div>';
}
const q=()=>'student_id='+$('c').value+'&term_id='+$('t').value;
function bankHtml(){
  if(!G.bank)return '';
  return '<div class="card"><h2>Payment information</h2><div class="row"><span>Bank</span><b>'+esc(G.bank.bank_name)+'</b></div><div class="row"><span>Account name</span><b>'+esc(G.bank.account_name)+'</b></div><div class="row"><span>Account number</span><b>'+esc(G.bank.account_no)+'</b></div></div>';
}

async function showResult(){
  msg('');
  try{
    const d=await api('/parent/result?'+q());
    if(d.status==='not_released'){$('out').innerHTML='<div class="card"><p class="muted">Results for this term have not been released yet. Please check back later.</p></div>';return;}
    if(d.status==='no_class'){$('out').innerHTML='<div class="card"><p class="muted">No result is available for this term.</p></div>';return;}
    if(d.status==='withheld'){
      $('out').innerHTML='<div class="card"><div class="warn"><b>Result withheld</b><br>'+(d.reason==='arrears'?'There are unpaid fees from previous terms.':'School fees for this term are not fully paid.')+
        '<br>Outstanding balance: <b class="red">'+money(d.balance)+'</b><br>Please pay and contact the school to release the result.</div></div>'+bankHtml();
      return;
    }
    D=d.D;D.students=new Array(D.class_size);
    $('out').innerHTML='<div class="ctl"><button onclick="doPrint()">Print / Save as PDF</button></div>'+card(d.child);
    window.cur=d.child;
  }catch(e){msg(e.message);}
}
function doPrint(){
  const old=document.title;
  document.title='Result_'+(window.cur?window.cur.full_name.replace(/[^A-Za-z0-9]+/g,'_'):'Student');
  window.print();
  setTimeout(()=>{document.title=old;},1500);
}

async function showFees(){
  msg('');
  try{
    const d=await api('/parent/fees?'+q());
    $('out').innerHTML='<div class="card"><h2>Fees</h2>'+
    (d.items.length?d.items.map(x=>'<div class="row"><span>'+esc(x.name)+'</span><b>'+money(x.amount)+'</b></div>').join(''):'<p class="muted">No fees have been set for this term.</p>')+
    '<div class="row"><b>Total billed</b><b>'+money(d.billed)+'</b></div></div>'+
    '<div class="card"><h2>Payments</h2>'+
    (d.payments.length?d.payments.map(x=>'<div class="row"><div><b>'+money(x.amount)+'</b><div class="muted">'+esc(x.paid_on)+' · '+esc(x.method||'')+' · R-'+String(x.receipt_no).padStart(6,'0')+'</div></div></div>').join(''):'<p class="muted">No payments recorded yet.</p>')+
    '<div class="row"><b>Total paid</b><b>'+money(d.paid)+'</b></div>'+
    '<div class="row"><b>Balance</b><b class="'+(d.balance>0?'red':'grn')+'">'+money(d.balance)+'</b></div></div>'+(d.balance>0?bankHtml():'');
  }catch(e){msg(e.message);}
}

async function showAtt(){
  msg('');
  try{
    const d=await api('/parent/attendance?'+q());
    const pct=d.days?Math.round((d.present+d.late)/d.days*100):null;
    const status=pct===null?'-':pct>=90?'Excellent':pct>=75?'Satisfactory':'Needs improvement';
    $('out').innerHTML='<div class="card"><h2>Attendance</h2>'+
    '<div class="row"><span>School days recorded</span><b>'+d.days+'</b></div>'+
    '<div class="row"><span>Present</span><b>'+d.present+'</b></div>'+
    '<div class="row"><span>Absent</span><b class="red">'+d.absent+'</b></div>'+
    '<div class="row"><span>Late</span><b>'+d.late+'</b></div>'+
    '<div class="row"><span>Excused</span><b>'+d.excused+'</b></div>'+
    '<div class="row"><b>Attendance</b><b>'+(pct===null?'-':pct+'% ('+status+')')+'</b></div></div>';
  }catch(e){msg(e.message);}
}
init().catch(e=>msg(e.message));
