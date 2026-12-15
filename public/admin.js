import {firebaseConfig} from './admin-config.js';
const el=id=>document.getElementById(id),status=s=>el('adminStatus').textContent=s;
const node=(t,v)=>{const n=document.createElement(t);n.textContent=v;return n;};
function table(target,label,headers,rows){
 const t=node('table',''),head=t.createTHead().insertRow(),body=t.createTBody();
 t.setAttribute('aria-label',label);
 if(['Sessions by source','Feature use'].includes(label))t.createCaption().textContent=label;
 for(const value of headers){
  const th=node('th',value);th.scope='col';head.append(th);
 }
 for(const values of rows){
  const row=body.insertRow();
  for(const value of values)row.insertCell().textContent=String(value??'—');
 }
 target.replaceChildren(t);
}
async function start(){
 if(location.origin!=='https://climbtheknot.live'){status('Administrator access is disabled in previews.');el('login').hidden=true;return;}
 if(!firebaseConfig){status('Administrator access is not configured yet. See README.');el('login').hidden=true;return;}
 const {initializeApp}=await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js');
 const {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged,setPersistence,inMemoryPersistence}=await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js');
 const auth=getAuth(initializeApp(firebaseConfig));await setPersistence(auth,inMemoryPersistence);
 el('login').onsubmit=async e=>{e.preventDefault();try{await signInWithEmailAndPassword(auth,el('email').value,el('password').value);}catch{status('Sign-in failed.');}finally{el('password').value='';}};
 el('logout').onclick=()=>signOut(auth);
 el('staffCountForm').onsubmit=async e=>{
  e.preventDefault();
  const user=auth.currentUser;
  if(!user)return;
  const button=e.submitter,count=el('staffCount').valueAsNumber;
  const time=el('staffCountTime').value;
  const feedback=el('staffCountStatus');
  button.disabled=true;
  try{
   const token=await user.getIdToken();
   const body={count,...(time?{timestamp:new Date(time).toISOString()}:{})};
   const response=await fetch('/api/admin',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Unable to record the headcount.');
   e.target.reset();
   feedback.textContent='Headcount recorded at '+new Date(data.timestamp).toLocaleTimeString([],{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})+' ET.';
  }catch(error){feedback.textContent=error.message;}
  finally{button.disabled=false;}
 };

 onAuthStateChanged(auth,async user=>{el('adminData').hidden=true;el('login').hidden=!!user;el('logout').hidden=!user; if(!user){
   for(const id of ['totals','daily','events','reports','health','scores','staffCountStatus'])el(id).replaceChildren();
   el('staffCountForm').reset();
   status('Sign in to continue.');return;
  }try{
  const token=await user.getIdToken(),r=await fetch('/api/admin',{headers:{Authorization:'Bearer '+token},cache:'no-store'}),d=await r.json();if(auth.currentUser!==user)return;if(!r.ok||!d.ok)throw Error(d.error||'Access denied');
  const totals={},events={},channels={};for(const row of d.daily){for(const k of ['visitors','newVisitors','returningVisitors','sessions'])totals[k]=(totals[k]||0)+(row[k]||0);for(const [k,v] of Object.entries(row.events||{}))events[k]=(events[k]||0)+v;for(const [k,v] of Object.entries(row.channels||{}))channels[k]=(channels[k]||0)+v;}
  el('totals').textContent='Visitor-days: '+(totals.visitors||0)+' · New browsers: '+(totals.newVisitors||0)+' · Returning visitor-days: '+(totals.returningVisitors||0)+' · Sessions: '+(totals.sessions||0);
  table(el('daily'),'Daily activity',['Date','Visitors','New','Returning','Sessions'],d.daily.map(r=>[r.date,r.visitors||0,r.newVisitors||0,r.returningVisitors||0,r.sessions||0]));
  table(el('events'),'Sessions by source',['Source','Sessions'],Object.entries(channels).sort((a,b)=>b[1]-a[1]));
  const actions=node('div','');el('events').append(actions);
  table(actions,'Feature use',['Action','Events'],Object.entries(events).sort((a,b)=>b[1]-a[1]));
  el('reports').replaceChildren(...d.feedback.map(r=>node('p',[r.createdAt,r.kind,r.crowd,r.accuracy,r.observedCount,r.message].filter(x=>x!=null).join(' · '))));
  el('health').textContent=JSON.stringify(d.health,null,2);
  table(el('scores'),'Forecast scores',['Date','Horizon','Feed MAE','Staff recounts','Recount MAE','Bias','Recount coverage','Shadow range coverage'],
   d.scores.flatMap(s=>[15,30,60,120,240,480].filter(h=>s.horizons?.[h]).map(h=>{
    const metrics=s.horizons[h],coverage=s.shadowRanges?.[h]?.coverage;
    return [s.date,h+' min',metrics.sourceMAE,metrics.candidateRecountSamples,metrics.candidateRecountMAE,metrics.candidateRecountBias,
     metrics.candidateRecountCoverage==null?'—':metrics.candidateRecountCoverage+'%',coverage==null?'—':coverage+'%'];
   })));
  el('adminData').hidden=false;status('Signed in.');
 }catch(e){if(auth.currentUser===user)status(e.message);}});
}
start().catch(()=>status('Unable to initialize administrator access.'));
