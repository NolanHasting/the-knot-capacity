'use strict';
(()=>{
 const input=$('historyDate'), summary=$('historySummary');
 const short=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'});
 const long=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric'});
 const atNoon=day=>new Date(day+'T17:00:00Z');
 const add=(day,n)=>new Date(+atNoon(day)+86400000*n).toISOString().slice(0,10);
 const minute=s=>{const p=KnotSchedule.parts(new Date(s));return p.hour*60+p.minute;};
 const map=rows=>(rows||[]).map(p=>({m:minute(p.timestamp),count:p.count}));
 const hours=day=>KnotSchedule.schedule(KnotSchedule.parts(atNoon(day))).hours;
 const clock=h=>(h%12||12)+(h<12?' AM':' PM');
 let today,latest=lastData,chartData,loading=false,visible=false,request;
 function bounds(){
  const day=KnotSchedule.parts(new Date()).day;
  if(today===day)return false;
  if(!today||input.value===today)input.value=day;
  today=day;input.min=add(day,-120);input.max=add(day,30);
  return true;
 }
 function header(day){
  const date=atNoon(day);
  $('dateLabel').textContent=short.format(date);
  $('historyToday').setAttribute('aria-pressed',String(day===today));
  $('historyTomorrow').setAttribute('aria-pressed',String(day===add(today,1)));
  $('historyPrevious').disabled=day===input.min;$('historyNext').disabled=day===input.max;
  $('history-heading').textContent=day<today?'Crowd history':'Crowd forecast';
  $('planDate').textContent=day===today?'Today':long.format(date);
  summary.textContent=day===today?'Today':long.format(date);
  const schedule=KnotSchedule.schedule(KnotSchedule.parts(date));
  const [a,b]=schedule.hours;
  $('selectedHours').textContent=(a===b?'Closed':clock(a)+'–'+clock(b)+' ET')+(schedule.reason?' · '+schedule.reason:'');
 }
 function showToday(){
  const status=latest;
  const live=status?.dataState==='live'&&Number.isFinite(status.count);
  const recent=chartData?.date===today;
  const reports=recent?map(chartData.todayHistory):[];
  const nowMinute=live?minute(status.sourceUpdated):null;
  if(live)reports.push({m:nowMinute,count:status.count});
  const forecasts=live?(status.forecast?.points||[]).filter(p=>p.minutes>0)
   .map(p=>({...p,m:nowMinute+p.minutes})):[];
  if(!reports.length){
   setDayChart.clear(!hours(today)[1]?'Closed today':recent?'No counts recorded yet.':'Loading today’s counts…');
   return;
  }
  setDayChart.draw({date:today,hours:hours(today),reports:live?reports.filter(r=>r.m<=nowMinute):reports,
   forecasts,recounts:recent?map(chartData.recounts):[],nowMinute});
 }
 async function loadTodayChart(){
  if(!visible||loading||input.value!==today||chartData?.date===today&&chartData.revision===(latest?.lastLogged??null))return;
  loading=true;
  try{
   const data=await readView('chart');
   if(data.date!==today||!Array.isArray(data.todayHistory))throw Error('Chart unavailable');
   chartData=data;
   if(input.value===today)showToday();
  }catch{
   if(input.value===today&&!chartData?.todayHistory?.length){
    if(latest?.dataState==='live')$('dayNote').textContent='History unavailable';
    else setDayChart.clear('Timeline unavailable. Refresh to retry.');
   }
  }finally{loading=false;}
 }
 async function load(track=true){
  bounds();
  if(!input.value||!input.validity.valid)input.value=today;
  const date=input.value;
  if(track)window.knotEvent?.('history_date_selected');
  request?.abort();request=null;
  header(date);setDayChart.clear();
  if(date===today){window.updatePlanningDate(null);showToday();loadTodayChart();return;}
  const mode=date>today?'future':'historical';
  window.updatePlanningDate({date,mode,loading:true});
  const controller=new AbortController();request=controller;
  setDayChart.clear('Loading…');
  try{
   const d=await readView('history?date='+date,controller.signal);
   if(controller.signal.aborted)return;
   if(d.date!==date||!Array.isArray(d.points))throw Error('Invalid date');
   window.updatePlanningDate(d);
   if(d.closed||!hours(date)[1]){setDayChart.clear('Gym closed on this date.');return;}
   if(d.mode==='historical'){
    if(d.summary?.readings)summary.textContent+=' · '+d.summary.average+' avg · '+d.summary.max+' peak';
    setDayChart.draw({date,hours:hours(date),reports:map(d.points),recounts:map(d.recounts)});
   }else{
    setDayChart.draw({date,hours:hours(date),forecasts:d.points.map(p=>({...p,m:p.minute}))});
   }
  }catch{
   if(controller.signal.aborted)return;
   window.updatePlanningDate({date,mode,failed:true});
   setDayChart.clear('Could not load this date. Try again.');
  }
 }
 input.addEventListener('change',()=>load());
 window.addEventListener('knot:status',event=>{
  latest=event.detail;
  if(bounds()){chartData=null;load(false);return;}
  if(input.value===today){showToday();loadTodayChart();}
 });
 $('historyToday').onclick=()=>{input.value=today;load();};
 $('historyTomorrow').onclick=()=>{input.value=add(today,1);load();};
 $('historyPrevious').onclick=()=>{if(input.value>input.min){input.value=add(input.value,-1);load();}};
 $('historyNext').onclick=()=>{if(input.value<input.max){input.value=add(input.value,1);load();}};
 new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  if(visible)loadTodayChart();
 },{rootMargin:'350px'}).observe($('dayChart'));
 load(false);
})();
