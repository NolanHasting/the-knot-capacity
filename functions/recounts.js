'use strict';
const L=require('./logic');
const MAX_SAMPLE_GAP=10; // chart / arrival continuity, not a cutoff for valid staff corrections
const MAX_PAUSE=6; // retained for callers
const valid=p=>Number.isInteger(p?.count)&&p.count>=0&&!p.synthetic&&!p.close&&!p.gap&&!p.reset&&!['estimated','forecast'].includes(p.source)&&Number.isFinite(Date.parse(p.timestamp))&&L.allowed(p.timestamp);
function eventFor(previous,point){
 if(!valid(previous)||!valid(point))return null;
 const a=Date.parse(previous.timestamp),b=Date.parse(point.timestamp),gap=(b-a)/60000;
 if(!(gap>0)||L.parts(new Date(a)).day!==L.parts(new Date(b)).day||point.count>=previous.count)return null;
 return {startTimestamp:previous.timestamp,timestamp:point.timestamp,previousCount:previous.count,
  count:point.count,drop:previous.count-point.count,steps:1,classification:'staff_recount',verified:true};
}
const sorted=points=>(points||[]).filter(p=>Number.isFinite(Date.parse(p?.timestamp))).slice().sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
function groupDrops(points){
 let previous=null;const events=[];
 for(const point of sorted(points)){
  const event=eventFor(previous,point);if(event)events.push(event);
  previous=point;
 }
 return events;
}
function update(state={},previous,reading,now){
 const next={...state},iso=now.toISOString();
 if(next.lastResetAt&&L.parts(new Date(next.lastResetAt)).day!==L.parts(now).day){
  next.lastResetAt=null;next.lastResetCount=null;
 }
 const event=eventFor(previous,{timestamp:iso,count:reading}),isReset=!!event;
 if(event){
  const elapsed=(+now-Date.parse(next.lastResetAt||''))/60000;
  if(elapsed>=20&&elapsed<=240){
   const implied=Math.min(2,event.drop/elapsed);
   next.departuresPerMinute=Number.isFinite(next.departuresPerMinute)?
    .8*next.departuresPerMinute+.2*implied:implied;
   next.rateSamples=Math.min(100,(next.rateSamples||0)+1);
  }
  next.lastResetAt=iso;next.lastResetCount=reading;next.resetCount=(state.resetCount||0)+1;
 }
 const age=(+now-Date.parse(next.lastResetAt||''))/60000;
 const rate=Number.isFinite(next.departuresPerMinute)&&next.rateSamples>=2?next.departuresPerMinute:null;
 const estimatedNow=isReset?reading:rate!==null&&Number.isFinite(age)&&age>=0&&age<=90?
  Math.max(0,Math.round(reading-rate*age)):null;
 return {state:next,isReset,isStrongReset:isReset,event,estimatedNow,
  estimateAgeMinutes:Number.isFinite(age)&&age>=0?Math.round(age):null,
  departureRate:rate,estimateBasis:estimatedNow===null?'insufficient_recounts':'recount_adjusted'};
}
function inspect(points){
 let state={},previous=null;const results=[];
 for(const point of sorted(points)){
  const result=update(state,previous,point.count,new Date(point.timestamp));
  if(valid(point)){state=result.state;results.push({...point,...result});}
  previous=point;
 }
 return {results,state,events:groupDrops(points)};
}
module.exports={valid,update,inspect,groupDrops,MAX_SAMPLE_GAP,MAX_PAUSE};
