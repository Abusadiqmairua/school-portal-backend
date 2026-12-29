const dmoney=n=>'₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:0});
async function loadDash(){
  const box=$('dash');
  if(!box)return;
  try{
    const d=await api('/dashboard');
    const stat=(l,v)=>'<div style="flex:1;min-width:44%;background:#f3f6f4;border-radius:10px;padding:10px"><div class="muted">'+l+'</div><b style="font-size:22px">'+v+'</b></div>';
    const a=d.attendance,tot=a.present+a.absent+a.late+a.excused;
    let h='<div class="card"><h2>Overview</h2><div style="display:flex;flex-wrap:wrap;gap:8px">'+stat('Students',d.students)+stat('Classes',d.classes)+stat('Staff',d.staff)+stat('Parent logins',d.parents)+'</div>'+
      '<p class="muted" style="margin-top:10px">'+(d.term?'Current term: <b>'+esc(d.term.session_name+' - '+d.term.name)+'</b>'+(d.term.is_locked?' (locked)':''):'No current term set. Add one in School setup.')+'</p>'+
      '<p class="muted">Today: '+(tot?'Present '+a.present+' · Absent '+a.absent+' · Late '+a.late+' · Excused '+a.excused:'no attendance recorded yet')+'</p></div>';
    if(d.fees){
      const out=Math.max(d.fees.billed-d.fees.paid,0),pct=d.fees.billed?Math.min(100,Math.round(d.fees.paid/d.fees.billed*100)):0;
      h+='<div class="card"><h2>Fees this term</h2>'+
        '<div style="background:#e5e7eb;border-radius:8px;height:12px;overflow:hidden"><div style="background:#15803d;height:12px;width:'+pct+'%"></div></div>'+
        '<p class="muted" style="margin-top:6px">'+pct+'% collected</p>'+
        '<div class="row"><span>Billed</span><b>'+dmoney(d.fees.billed)+'</b></div>'+
        '<div class="row"><span>Collected</span><b style="color:#15803d">'+dmoney(d.fees.paid)+'</b></div>'+
        '<div class="row"><span>Outstanding</span><b style="color:#b91c1c">'+dmoney(out)+'</b></div></div>';
    }
    if(d.recent.length)h+='<div class="card"><h2>Recent payments</h2>'+d.recent.map(r=>'<div class="row"><span>'+esc(r.full_name)+'<div class="muted">'+esc(r.paid_on)+'</div></span><b>'+dmoney(r.amount)+'</b></div>').join('')+'</div>';
    let act=[];
    try{act=await api('/audit?limit=5');}catch(e){}
    h+='<div class="card"><h2>Recent activity</h2>'+(act.length?act.map(x=>'<div class="row"><span><b>'+esc(x.action)+'</b>'+(x.detail?' · '+esc(x.detail):'')+'<div class="muted">'+esc(x.user_name)+' · '+esc(x.at)+'</div></span></div>').join(''):'<p class="muted">No activity yet.</p>')+
      '<p style="margin:10px 0 0"><a href="/safety.html#audit" style="color:#15803d;font-weight:700">View full audit log →</a></p></div>';
    box.innerHTML=h;
  }catch(e){}
}
// outstanding balance banner for the school admin
const dashBase=loadDash;
loadDash=async function(){
  await dashBase();
  try{
    const d=await api('/billing/balance');
    const box=$('dash');
    if(!box||!(d.owing>0)||$('billBanner'))return;
    box.insertAdjacentHTML('afterbegin',
      '<div class="card" id="billBanner" style="border:2px solid #b91c1c"><h2 style="color:#b91c1c">Outstanding balance: ₦'+
      Number(d.owing).toLocaleString('en-NG',{maximumFractionDigits:2})+
      '</h2><p class="muted">This is your school’s unpaid Zenda bill. Kindly make payment.</p></div>');
  }catch(e){}
};
