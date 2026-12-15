// Included only in the temporary Firebase Hosting channel.
const S=require('./seasonal'), L=require('./logic'), H=require('./history'), R=require('./recounts');
let pending, expires=0;
async function read(view,signal) {
 const r=await fetch('/api/'+view,{signal});
 if(!r.ok)throw Error('Preview data unavailable');
 const data=await r.json();
 if(!data.ok)throw Error('No readings available');
 return data;
}
async function status(){
 const data=await read('status',AbortSignal.timeout(12000));
 const now=new Date(), local=L.parts(now);
 data.date=local.day;
 data.recounts=R.groupDrops(data.todayHistory||[]);
 const latest=data.recounts.at(-1);
 data.lastStaffRecount=latest||null;
 data.lastInferredRecount=data.lastStaffRecount;
 data.revision=data.todayHistory.at(-1)?.timestamp || null;
 data.schedule={...L.Schedule.schedule(local),date:local.day};
 data.closureNotice=L.Schedule.notice(local);
 if(!L.openNow(local))return {...data,dataState:'closed',count:null,forecast:null,open:false};
 if(data.dataState==='live'){
  const origin=new Date(data.sourceUpdated);
  const ctx=S.context(data.todayHistory,origin);
  data.forecast=S.project(data.count,data.trendPer30,trained,origin,trained.calibration,ctx);
  if(data.forecast)data.occupancyEstimate={count:data.forecast.estimatedStart,basis:'recount_adjusted',experimental:true};
 }
 return data;
}
window.KnotPreview=async(view,signal)=>{
 if(view.startsWith('history?date=')){
  const date=view.split('=')[1];
  if(date<=L.parts(new Date()).day){
   const history=await read(view,signal);
   if(Array.isArray(history.points))history.recounts=R.groupDrops(history.points);
   return history;
  }
  const schedule=L.Schedule.schedule(L.parts(new Date(date+'T12:00:00Z')));
  const forecast=S.futureDay(date,trained);
  if(!schedule.hours[1])return {...forecast,ok:true,schedule,closed:true};
  const result=!forecast.points.length||forecast.points.some(v=>v.count===null)?H.fillForecastGaps(forecast,await read(view,signal)):forecast;
  return {...result,ok:true,schedule};
 }
 if(!pending || Date.now()>=expires){
  expires=Date.now()+15000;
  pending=status().catch(error=>{pending=null;throw error;});
 }
 return pending;
};
document.querySelector('#feedback form').hidden=true;
document.querySelector('#feedback .fine').textContent='Feedback is off in this preview.';
