const dmoney=n=>'₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:0});

async function loadDash(){
  const box=$('dash');
  if(!box)return;
  try{
    const d=await api('/dashboard');
    let me={};try{me=JSON.parse(localStorage.getItem('me')||'{}')||{};}catch(e){}
    const isAdmin=me.role==='school_admin';
    const first=String(me.name||'').trim().split(/\s+/)[0]||'';

    const label=t=>'<div class="muted" style="font-size:12px;letter-spacing:.5px;text-transform:uppercase">'+t+'</div>';
    const big=v=>'<div style="font-size:28px;font-weight:800;margin:4px 0 8px">'+v+'</div>';
    const pill=t=>'<span style="background:#ecfdf5;color:#15803d;border-radius:20px;padding:3px 10px;font-size:13px;font-weight:600">'+t+'</span>';
    const link=(href,t)=>'<a href="'+href+'" style="color:#2563eb;font-size:14px;text-decoration:none">'+t+' ›</a>';

    let h='<div style="background:linear-gradient(135deg,#14532d,#4d7c0f 60%,#d97706);color:#fff;border-radius:16px;padding:24px;margin-bottom:14px">'+
      '<div style="font-size:26px;font-weight:800">Welcome back'+(first?', '+esc(first):'')+'! 👋</div>'+
      '<p style="margin:8px 0 16px;opacity:.9">Here’s what’s happening at your school today.</p>'+
      (isAdmin?'<a href="/students.html" style="display:inline-block;background:#ffffff33;border:1px solid #ffffff66;color:#fff;border-radius:10px;padding:10px 18px;font-weight:700;text-decoration:none">+ New Student</a>':'')+'</div>';

    h+='<div class="card">'+label('Total students')+big(Number(d.students)||0)+pill('Active')+' <span class="muted">Enrolled currently</span></div>';
    h+='<div class="card">'+label('Active term')+big(d.term?esc(d.term.name):'Not set')+(d.term?pill(d.term.is_locked?'Locked':'● Ongoing'):'')+'</div>';
    h+='<div class="card">'+label('Academic session')+big(d.term?esc(d.term.session_name):'Not set')+(isAdmin?link('/setup.html','Manage sessions'):'')+'</div>';

    if(isAdmin){
      h+='<div style="background:#111827;color:#fff;border-radius:12px;padding:18px;margin-bottom:14px">'+
        '<div style="font-size:12px;letter-spacing:.5px;opacity:.7">QUICK SETUP</div><div style="font-size:20px;font-weight:800;margin:6px 0 12px">School Configuration</div>'+
        '<a href="/setup.html" style="display:inline-block;background:#ffffff22;color:#fff;border-radius:8px;padding:9px 14px;text-decoration:none">Open school setup →</a></div>';

      const action=(href,icon,bg,t,s)=>'<a href="'+href+'" style="display:flex;gap:12px;align-items:center;border:1px solid #eee;border-radius:12px;padding:14px;margin-bottom:10px;text-decoration:none;color:#1f2937">'+
        '<span style="background:'+bg+';border-radius:10px;width:44px;height:44px;display:flex;align-items:center;justify-content:center;font-size:20px;flex:none">'+icon+'</span>'+
        '<span><b>'+t+'</b><div class="muted">'+s+'</div></span></a>';
      h+='<div class="card"><h2>Quick Actions</h2>'+
        action('/attendance.html','📋','#eff6ff','Record Attendance','Mark daily attendance for students.')+
        action('/scores.html','✏️','#fff7ed','Enter Scores','Input continuous assessment and exam scores.')+
        action('/results.html','🔄','#eef2ff','View Results','Grades, averages and student positions.')+
        action('/fees.html','💰','#ecfdf5','Record Fee Payment','Log new payments and print receipts.')+'</div>';
    }

    const a=d.attendance||{},tot=(a.present||0)+(a.absent||0)+(a.late||0)+(a.excused||0);
    h+='<div class="card"><h2>Today</h2><p class="muted">'+(tot?'Present '+a.present+' · Absent '+a.absent+' · Late '+a.late+' · Excused '+a.excused:'No attendance recorded yet')+'</p>'+
      '<p class="muted">Classes '+(Number(d.classes)||0)+' · Staff '+(Number(d.staff)||0)+' · Parent logins '+(Number(d.parents)||0)+'</p></div>';

    if(d.fees){
      const out=Math.max(d.fees.billed-d.fees.paid,0),pct=d.fees.billed?Math.min(100,Math.round(d.fees.paid/d.fees.billed*100)):0;
      h+='<div class="card"><h2>Fees this term</h2>'+
        '<div style="background:#e5e7eb;border-radius:8px;height:12px;overflow:hidden"><div style="background:#15803d;height:12px;width:'+pct+'%"></div></div>'+
        '<p class="muted" style="margin-top:6px">'+pct+'% collected</p>'+
        '<div class="row"><span>Billed</span><b>'+dmoney(d.fees.billed)+'</b></div>'+
        '<div class="row"><span>Collected</span><b style="color:#15803d">'+dmoney(d.fees.paid)+'</b></div>'+
        '<div class="row"><span>Outstanding</span><b style="color:#b91c1c">'+dmoney(out)+'</b></div></div>';
    }
    if(d.recent&&d.recent.length)h+='<div class="card"><h2>Recent payments</h2>'+d.recent.map(r=>'<div class="row"><span>'+esc(r.full_name)+'<div class="muted">'+esc(r.paid_on)+'</div></span><b>'+dmoney(r.amount)+'</b></div>').join('')+'</div>';

    let act=[];
    try{act=await api('/audit?limit=5');}catch(e){}
    h+='<div class="card"><h2>Recent Activity</h2>'+(act.length?act.map(x=>'<div class="row"><span><b>'+esc(x.action)+'</b>'+(x.detail?' · '+esc(x.detail):'')+'<div class="muted">'+esc(x.user_name)+' · '+esc(x.at)+'</div></span></div>').join(''):'<p class="muted">No activity yet.</p>')+
      '<p style="margin:10px 0 0"><a href="/safety.html#audit" style="color:#15803d;font-weight:700">View full audit logs →</a></p></div>';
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
