async function sessMode(){
  if(!D)return;
  view='sess';
  $('st').style.display='none';
  $('pg').textContent='@page{size:A4 landscape;margin:8mm}';
  try{
    const S=await api('/results/session?class_id='+$('c').value+'&term_id='+$('t').value);
    msg('');
    const grade=x=>{if(x==null)return '-';const v=Math.round(x);const q=S.grading.find(q=>v>=q.min_score&&v<=q.max_score);return q?q.grade:'-';};
    const sc={};
    S.scores.forEach(x=>{
      const a=sc[x.student_id]=sc[x.student_id]||{};
      const b=a[x.subject_id]=a[x.subject_id]||{};
      b[x.term_id]=x.ca+x.exam;
    });
    const list=S.students.map(st=>{
      const m=sc[st.id]||{};
      const avgs={};let total=0,n=0;
      S.subjects.forEach(b=>{
        const t=m[b.id];
        if(t){const v=Object.values(t);const a=v.reduce((p,q)=>p+q,0)/v.length;avgs[b.id]=a;total+=a;n++;}
      });
      const tt=S.terms.map(tm=>{
        let has=false,sum=0;
        S.subjects.forEach(b=>{if(m[b.id]&&m[b.id][tm.id]!=null){has=true;sum+=m[b.id][tm.id];}});
        return has?sum:null;
      });
      return Object.assign({},st,{avgs:avgs,total:total,n:n,avg:n?total/n:null,tt:tt});
    });
    const have=list.filter(r=>r.n);
    list.forEach(r=>{r.pos=r.n?1+have.filter(o=>o.total>r.total).length:null;});

    const gen=new Date().toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
    const title='CLASS BROADSHEET — '+S.cls.name.toUpperCase()+(S.cls.stream?' '+S.cls.stream.toUpperCase():'')+' — '+S.session_name+' SESSION';
    const head='<tr><th>#</th><th>STUDENT NAME</th><th>ADM NO</th>'+S.subjects.map(b=>'<th class="sj" title="'+esc(b.name)+'">'+esc(b.name.toUpperCase())+'</th>').join('')+
      S.terms.map(t=>'<th>'+esc(t.name.replace(/ term/i,'').toUpperCase())+'</th>').join('')+'<th>TOTAL</th><th>AVG</th><th>POS</th></tr>';
    const body=list.map((r,i)=>'<tr><td>'+(i+1)+'</td><td class="l"><b>'+esc(r.full_name)+'</b></td><td class="am">'+esc(r.admission_no)+'</td>'+
      S.subjects.map(b=>{const a=r.avgs[b.id];return a!=null?'<td><b>'+r1(a)+'</b><br><small>'+grade(a)+'</small></td>':'<td class="mu">-</td>';}).join('')+
      r.tt.map(v=>'<td>'+(v==null?'-':r1(v))+'</td>').join('')+
      '<td class="tt">'+(r.n?r1(r.total):'-')+'</td><td>'+(r.n?r1(r.avg):'-')+'</td><td class="ps">'+(r.pos||'-')+'</td></tr>').join('');
    const Sc=S.school;
    $('out').innerHTML='<div class="scroll bs"><div class="bh">'+(Sc.logo_url?'<img src="'+esc(Sc.logo_url)+'">':'<div></div>')+
      '<div class="bn"><b>'+esc(Sc.name.toUpperCase())+'</b>'+(Sc.motto?'<i>"'+esc(Sc.motto)+'"</i><br>':'')+'<span class="bti">'+esc(title)+'</span></div>'+
      '<div class="gen">Generated:<br>'+esc(gen)+'</div></div>'+
      '<p class="muted">Each subject shows the average of the terms scored. TOTAL is the sum of those averages.</p>'+
      '<table>'+head+body+'</table>'+
      '<div class="bf"><div>Class Teacher: ______________________<small>Signature &amp; Date</small></div><div>Principal: ______________________<small>Signature &amp; Date</small></div></div></div>';
  }catch(e){msg(e.message);}
}

async function doPrint(){
  try{const st=await api('/terms/status');const tt=st.find(x=>x.id===$('t').value);if(tt&&!tt.is_locked){msg('Lock this term in Result Processing first, then print or save as PDF.');window.scrollTo(0,0);return;}}catch(e){}
  const d=new Date().toISOString().slice(0,10).replace(/-/g,'');
  const cn=D?(D.cls.name+(D.cls.stream?'_'+D.cls.stream:'')).replace(/\s+/g,'_'):'';
  const tn=D?D.term.name.replace(/\s+/g,'_'):'';
  let t='Results';
  if(view==='broad')t='Broadsheet_'+cn+'_Term_'+d;
  else if(view==='sess')t='Broadsheet_'+cn+'_Session_'+d;
  else{
    const pick=$('st').value;
    const r=pick&&rows.find(x=>x.id===pick);
    t=r?'Result_'+r.full_name.replace(/[^A-Za-z0-9]+/g,'_'):'Results_'+cn+'_'+tn;
  }
  const old=document.title;
  document.title=t;
  window.print();
  setTimeout(()=>{document.title=old;},1500);
}
function aHead(){
  return (D.assessments||[]).map(a=>'<th>'+esc(String(a.name).toUpperCase())+'<br>/'+a.max_score+'</th>').join('');
}
function aCells(x){
  return (D.assessments||[]).map(a=>'<td>'+(x.vals&&x.vals[a.id]!=null?r1(x.vals[a.id]):'')+'</td>').join('');
}
