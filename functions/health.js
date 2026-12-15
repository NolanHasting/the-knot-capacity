'use strict';
const L=require('./logic');
const {VERSION}=require('./seasonal');
function health(status={},now=new Date()){
 const p=L.parts(now),scheduledOpen=L.openNow(p);
 const stamp=Date.parse(status.sourceUpdated||'');
 const age=(now.getTime()-stamp)/60000;
 // An old stored open/closed flag is not proof of current opening hours.
 const live=scheduledOpen&&status.open===true&&
  Number.isFinite(age)&&age>=0&&age<=3&&!status.error;
 const state=!scheduledOpen?'closed':live?'live':
  status.open===true&&Number.isFinite(age)&&age>=0&&age<=30?'delayed':'offline';
 return {scheduledOpen,state,sourceAgeMinutes:Number.isFinite(age)&&age>=0?Math.round(age):null};
}
function statusCacheSeconds(status,state,now){
 const time=now.getTime();
 // Opening and closing are minute boundaries. A live response must also
 // expire by the exact freshness cutoff for its source reading.
 const untilMinute=60000-time%60000;
 const limit=state==='live'?3:state==='delayed'?30:null;
 const untilStale=limit?Date.parse(status.sourceUpdated)+limit*60000-time:Infinity;
 return Math.max(0,Math.floor(Math.min(15000,untilMinute,untilStale)/1000));
}
function occupancyEstimate(status,last,state,now,typicalNow){
 const estimate=(count,basis)=>({count:Math.max(0,Math.round(count)),basis,experimental:true});
 if(state==='closed')return estimate(0,'closed');
 const count=status.count;
 if(state==='live'&&Number.isFinite(count)){
  if(status.forecast?.modelVersion===VERSION&&Number.isFinite(status.forecast.estimatedStart)){
   return estimate(status.forecast.estimatedStart,status.estimateBasis==='staff_adjusted'?'staff_adjusted':'recount_adjusted');
  }
  const model=status.recountModel||{};
  const minutes=(Date.parse(status.sourceUpdated)-Date.parse(last?.timestamp))/60000;
  if(last&&model.lastResetAt===last.timestamp&&minutes>=0&&model.rateSamples>=2&&
   Number.isFinite(model.departuresPerMinute)&&model.departuresPerMinute>=0){
   // Limit extrapolation across long gaps. Each new source reading still updates the base.
   const correction=model.departuresPerMinute*Math.min(minutes,60);
   return estimate(count-correction,'recount_adjusted');
  }
  return estimate(count,'reported');
 }
 if(Number.isFinite(typicalNow))return estimate(typicalNow,'historical');
 return Number.isFinite(count)?estimate(count,'last_reported'):null;
}
module.exports={health,statusCacheSeconds,occupancyEstimate};
