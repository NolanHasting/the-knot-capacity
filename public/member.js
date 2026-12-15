'use strict';
(()=>{
 const el=id=>document.getElementById(id),M=window.KnotExperience;
 const time=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
 const clock=m=>{const h=Math.floor(m/60);return (h%12||12)+(m%60?':'+String(m%60).padStart(2,'0'):'')+' '+(h<12?'AM':'PM');};
 const range=w=>clock(w.start)+' – '+clock(w.end);
 const node=(tag,s)=>{const n=document.createElement(tag);n.textContent=s;return n;};
 let latest=null,selectedDate=null,lastResults=null;
 const estimateNotes={
  reported:'Same as reported',
  staff_adjusted:'From a staff count',
  recount_adjusted:'Adjusted for exits',
  historical:'Based on past counts for this hour',
  last_reported:'Using the gym’s last available count',
  closed:'Outside scheduled hours'
 };
 const prefs=()=>({threshold:Number(el("climbLimit").value),duration:Number(el("climbDuration").value),period:el("climbPeriod").value});
 function windows(d){
  const settings=prefs();
  const candidates=selectedDate?M.selectedDateWindows(selectedDate,settings):M.thresholdWindows(d,Date.now(),settings);
  const rows=M.pickWindows(candidates,settings.threshold,3);
  const limit=settings.threshold+' people or fewer';
  el('climbLimit').style.setProperty('--level',(settings.threshold-10)*100/90+'%');
  if(el('climbLimitValue').textContent!==limit)el('climbLimitValue').textContent=limit;
  el('climbLimit').setAttribute('aria-valuetext',limit);
  const heading=rows.length?(rows.some(w=>w.peak<=settings.threshold)?'Suggested sessions':'Closest match'):'No matching sessions';
  const empty=selectedDate?.loading?'Loading the selected date…':selectedDate?.closed?'The gym is closed on this date.':
   selectedDate?.mode==='historical'?'Past dates show reported counts. Choose today or a future date to plan a visit.':
   selectedDate?.failed?'We couldn’t load this forecast. Try the date again.':
   !selectedDate&&d?.dataState==='closed'?'The gym is closed. Choose a future date to plan a climb.':
   !selectedDate&&d?.dataState!=='live'?'Planning for today needs a fresh count. Try another date.':
   'Try a shorter session, a different time or another day.';
  const results=JSON.stringify({heading,rows,threshold:settings.threshold,empty,date:selectedDate?.date});
  if(results===lastResults)return;
  lastResults=results;
  const date=selectedDate?.date;
  el('weeklyPreference').textContent=heading+(date?' · '+new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'}).format(new Date(date+'T17:00:00Z')):'');
  const list=el('besttimes'),fragment=document.createDocumentFragment();
  const add=(w,title)=>{
   const match=w.peak<=settings.threshold;
   const item=node('button','');item.type='button';item.className='threshold-row '+(match?'match':'');
   item.title='Show this session on the chart';
   item.onclick=()=>window.dispatchEvent(new CustomEvent('knot:session',{detail:w}));
   const desc=node('div','');desc.append(node('strong',title));
   const bar=node('div','');bar.className='threshold-track';const fill=node('i','');fill.style.width=Math.min(100,w.average)+'%';bar.append(fill);
   const value=node('div','');value.className='window-count';value.append(node('strong',w.average+' avg'));
   value.append(node('small','Peak of '+w.peak));
   desc.append(node('small',!match?'Above your limit':w.high>settings.threshold?'Range exceeds your limit':Number.isFinite(w.high)?'Within your limit':'Forecast within limit'));
   item.setAttribute('aria-label',title+', '+w.average+' average, peak of '+w.peak+'. '+desc.lastChild.textContent+'. Show on chart.');
   item.append(desc,bar,value);fragment.append(item);
  };
  for(const w of rows)add(w,range(w));
  if(!rows.length)fragment.append(node('p',empty));
  if(!rows.length&&(selectedDate?.date||d?.dataState==='closed'||d?.dataState==='live')){
   const next=node('button',selectedDate?'Back to today':'See tomorrow');
   next.type='button';next.className='refresh';
   next.onclick=()=>el(selectedDate?'historyToday':'historyTomorrow').click();
   fragment.append(next);
  }
  list.replaceChildren(fragment);
 }
 window.updatePlanningDate=d=>{
  selectedDate=d;
  windows(latest);
 };
 window.updateMemberExperience=d=>{
  latest=d;
  const ctx=M.liveContext(d),r=ctx.recount,e=ctx.estimate;
  el('recountNow').textContent=r?r.count:'—';
  el('recountNote').textContent=r?time.format(new Date(r.timestamp))+' ET':ctx.live?'None yet today':'No live count';
  el('estimateNow').textContent=e?(e.basis==='closed'?'0':'~'+e.count):'—';
  el('estimateNote').textContent=e?(estimateNotes[e.basis]||'Estimated occupancy'):
   'Waiting for a count';
  el('comparison').textContent=ctx.live&&Number.isFinite(d.typicalNow)?(d.count===d.typicalNow?'Right on average':Math.abs(d.count-d.typicalNow)+' '+(d.count>d.typicalNow?'above':'below')+' average'):'';
  const local=KnotSchedule.parts(new Date());
  const [open,close]=KnotSchedule.schedule(local).hours;
  el('hoursNow').textContent=close?'Today '+clock(open*60)+'–'+clock(close*60)+' ET':'Closed today';
  windows(d);
 };
 const controls=[el('climbLimit'),el('climbDuration'),el('climbPeriod')];
 try{const saved=JSON.parse(localStorage.getItem('knot-climb-preferences')||'null');if(saved){const v=Number(saved.threshold??({quiet:25,balanced:50,social:75}[saved.preference]||40));if(Number.isFinite(v))el('climbLimit').value=Math.max(10,Math.min(100,v));for(const [id,key] of [['climbDuration','duration'],['climbPeriod','period']])if([...el(id).options].some(o=>o.value===String(saved[key])))el(id).value=String(saved[key]);}}catch{}
 controls.forEach(x=>{x.addEventListener('input',()=>windows(latest));x.addEventListener('change',()=>{try{localStorage.setItem('knot-climb-preferences',JSON.stringify(prefs()));}catch{}windows(latest);window.knotEvent?.('preference_saved');});});
 const form=el('feedbackForm'),crowd=el('crowdFields'),msg=el('message'),consent=el('contactConsent'),contact=el('contact');
 const selected=name=>form.querySelector('input[name="'+name+'"]:checked')?.value;
 function fields(){const isCrowd=selected('feedbackKind')==='crowd';crowd.hidden=!isCrowd;for(const x of crowd.querySelectorAll('input'))x.disabled=!isCrowd;el('messageWrap').hidden=isCrowd;msg.disabled=isCrowd;msg.required=!isCrowd;}
 form.querySelectorAll('[name="feedbackKind"]').forEach(x=>x.addEventListener('change',fields));fields();
 let clientId;try{clientId=localStorage.getItem('knot-feedback-token');if(!clientId){clientId=crypto.randomUUID();localStorage.setItem('knot-feedback-token',clientId);}}catch{clientId=crypto.randomUUID();}
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(location.origin!=='https://climbtheknot.live'){el('feedbackStatus').textContent='Feedback is disabled in preview.';return;}const button=el('submitFeedback'),notice=el('feedbackStatus'),kind=selected('feedbackKind');
  if(contact.value.trim()&&!consent.checked){notice.textContent='Please agree to be contacted or remove your contact details.';return;}
  button.disabled=true;notice.textContent='Sending…';
  const body={kind,clientId,message:kind==='suggestion'?msg.value:'',contactConsent:consent.checked,contact:contact.value};
  if(kind==='crowd')Object.assign(body,{onSite:el('onSite').checked,crowd:selected('crowdRating'),accuracy:selected('accuracyRating')||'unsure',count:el('observedCount').value});
  try{const r=await fetch('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'Unable to send feedback.');form.reset();fields();el('contactDetails').open=false;notice.textContent='Feedback sent. Thank you.';window.knotEvent?.('feedback_submitted');}catch(err){notice.textContent=err instanceof SyntaxError?'Feedback is temporarily unavailable. Please try again later.':err.message||'Unable to send feedback.';}finally{button.disabled=false;}
 });
})();
