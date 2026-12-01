'use strict';
// Downward corrections are staff headcounts. Positive corrections cannot be
// distinguished from check-ins, so the model does not invent labels for them.
const L=require('./logic'),R=require('./recounts'),S=require('./seasonal');
const VERSION='staff-occupancy-v5',MIN=60000,DAY=86400000;
const HORIZONS=[5,10,15,30,60,120,240,480];
const valid=p=>Number.isFinite(p?.count)&&p.count>=0&&Number.isFinite(Date.parse(p.timestamp))&&L.allowed(p.timestamp);
function context(doc){
 const points=(doc.points||[]).filter(p=>valid(p)&&L.parts(new Date(p.timestamp)).day===doc.date).slice().sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 let state={},previous=null;
 const resets=points.map(p=>{const result=R.update(state,previous,p.count,new Date(p.timestamp));state=result.state;previous=p;return state.lastResetAt||null;});
 const events=R.groupDrops(points),samples=[];
 for(let i=1;i<events.length;i++){
  const e=events[i],p=points.find(p=>p.timestamp===e.startTimestamp);
  if(!p||p.count<=0)continue;
  const age=(Date.parse(p.timestamp)-Date.parse(events[i-1].timestamp))/MIN;
  // Use the complete correction, including small downward steps, once per episode.
  if(age>=10&&age<=240)samples.push({date:doc.date,count:p.count,truth:e.count,age});
 }
 return {date:doc.date,points,resets,events,samples};
}
function fitDeparture(samples){
 let best={loss:Infinity,rate:0};
 for(let step=0;step<=80;step++){
  const rate=step*.0005;
  const loss=samples.reduce((total,p)=>total+Math.abs(p.count*Math.exp(-rate*Math.min(120,p.age))-p.truth),0);
  if(loss<best.loss)best={loss,rate};
 }
 return {rate:best.rate,samples:samples.length,days:new Set(samples.map(p=>p.date)).size,maxAgeMinutes:120};
}
function estimate(count,lastResetAt,departure,now){
 if(!Number.isFinite(count))return null;
 const sameDay=lastResetAt&&Number.isFinite(Date.parse(lastResetAt))&&L.parts(new Date(lastResetAt)).day===L.parts(now).day;
 const age=sameDay?(now-Date.parse(lastResetAt))/MIN:null;
 const trained=departure?.samples>=20&&departure.days>=3&&Number.isFinite(departure.rate)&&departure.rate>=0;
 const adjusted=trained&&age!==null&&age>=0;
 return {count:Math.max(0,Math.round(adjusted?count*Math.exp(-departure.rate*Math.min(age,120)):count)),
  basis:adjusted?'staff_trained':'reported',experimental:true,modelVersion:VERSION,
  ageMinutes:age!==null&&age>=0?age:null,recountAt:sameDay?lastResetAt:null,sourceUpdated:now.toISOString()};
}
function supported(row){return row?.samples>=25&&row.days>=4&&Number.isFinite(row.p80);}
function intervalWidth(calibration,horizon,age){
 const group=age!==null&&age<=15?'fresh':'older';
 const entries=HORIZONS.map(h=>({minute:h,row:supported(calibration?.groups?.[group]?.[h])?calibration.groups[group][h]:calibration?.horizons?.[h]})).filter(x=>supported(x.row));
 let before=null,after=null;
 for(const item of entries){if(item.minute<=horizon)before=item;if(item.minute>=horizon){after=item;break;}}
 if(before&&after){const mix=before.minute===after.minute?0:(horizon-before.minute)/(after.minute-before.minute);return {width:before.row.p80*(1-mix)+after.row.p80*mix,calibrated:true};}
 if(after&&horizon<after.minute){
  // A just-completed staff count is an observed anchor. Otherwise the current
  // estimate remains uncertain; do not draw a falsely exact zero-width origin.
  const scale=age===0?Math.sqrt(horizon/after.minute):1;
  return {width:after.row.p80*scale,calibrated:horizon>0};
 }
 if(before)return {width:before.row.p80*Math.sqrt(horizon/before.minute),calibrated:false};
 return {width:horizon===0&&age===0?0:Math.max(8,12*Math.sqrt(Math.max(5,horizon)/60)),calibrated:false};
}
function interpolate(points,minute,key='count'){
 const b=points.find(p=>p.minutes>=minute),a=points.filter(p=>p.minutes<=minute).at(-1);
 if(!a||!b||!Number.isFinite(a[key])||!Number.isFinite(b[key]))return null;
 return a.minutes===b.minutes?a[key]:a[key]+(b[key]-a[key])*(minute-a.minutes)/(b.minutes-a.minutes);
}
function project(count,trend,model,now,lastResetAt=null){
 const current=estimate(count,lastResetAt,model.departure,now);
 if(!current)return null;
 const base=S.project(current.count,trend,model.seasonal,now,null);
 if(!base)return null;
 const steps=[...new Set([...base.points.map(p=>p.minutes),5,10].filter(m=>m<=base.horizonMinutes))].sort((a,b)=>a-b);
 const near=[];
 const points=steps.map(minutes=>{
  const value=interpolate(base.points,minutes),tillClose=base.horizonMinutes-minutes;
  const closure=minutes===0?1:Math.min(1,tillClose/Math.min(base.horizonMinutes,45));
  const interval=intervalWidth(model.calibration,minutes,current.ageMinutes),width=tillClose===0?0:interval.width;
  if(minutes>0&&minutes<=120)near.push(interval.calibrated);
  return {minutes,count:Math.max(0,Math.round(value)),low:Math.max(0,Math.floor(value-width)),high:Math.max(0,Math.ceil(value+width)),calibrated:interval.calibrated};
 });
 const hour=points.find(p=>p.minutes===60)||points.at(-1);
 return {...base,modelVersion:VERSION,current:count,estimatedStart:current.count,projected:hour.count,change:hour.count-current.count,points,
  closingTaperMinutes:45,method:'Estimated current occupancy + staff headcount patterns',intervalType:near.length&&near.every(Boolean)?'staff-calibrated-near-term-80':'partly-calibrated-or-provisional',
  intervalTarget:.8,calibratedThroughMinutes:near.length&&near.every(Boolean)?Math.min(120,base.horizonMinutes):null,
  disclaimer:'Near-term ranges use past errors against staff headcounts. Longer ranges are extrapolated when needed. Zero at closing is assumed.'};
}
function stats(rows){
 const errors=rows.map(x=>Math.abs(x.error)),days=new Set(rows.map(x=>x.date)).size;
 return {samples:rows.length,days,p80:rows.length>=25&&days>=4?S.quantile(errors,.8):null,
  mae:errors.length?Math.round(errors.reduce((s,x)=>s+x,0)/errors.length*100)/100:null};
}
function summarize(rows){
 const horizons=Object.fromEntries(HORIZONS.map(h=>[h,stats(rows.filter(x=>x.horizon===h))]));
 const groups=Object.fromEntries(['fresh','older'].map(g=>[g,Object.fromEntries(HORIZONS.map(h=>[h,stats(rows.filter(x=>x.horizon===h&&x.group===g))]))]));
 return {version:VERSION,target:.8,windowDays:14,horizons,groups};
}
function calibrationRows(contexts){
 const rows=[];
 for(let di=3;di<contexts.length;di++){
  const day=contexts[di],prior=contexts.slice(Math.max(0,di-60),di),departure=fitDeparture(prior.flatMap(d=>d.samples));
  if(departure.samples<20||departure.days<3)continue;
  const model={departure,seasonal:S.train(prior,new Date(day.date+'T12:00:00Z'))};
  for(const event of day.events)for(const horizon of HORIZONS){
   const target=Date.parse(event.timestamp),origin=target-horizon*MIN;
   let i=day.points.findIndex(p=>Date.parse(p.timestamp)>origin)-1;
   if(i<0)continue;
   const p=day.points[i],now=new Date(p.timestamp);if(origin-now>2*MIN)continue;
   const trend=L.slope(day.points.slice(Math.max(0,i-50),i),now,p.count);
   const estimateNow=estimate(p.count,day.resets[i],departure,now);
   const f=S.project(estimateNow.count,trend,model.seasonal,now,null);
   if(!f)continue;
   const predicted=interpolate(f.points,(target-now)/MIN);
   if(predicted===null)continue;
   rows.push({date:day.date,horizon,error:predicted-event.count,group:estimateNow.ageMinutes!==null&&estimateNow.ageMinutes<=15?'fresh':'older'});
  }
 }
 return rows;
}
function train(docs,now=new Date()){
 const today=L.parts(now).day,lower=Date.parse(today+'T12:00:00Z')-60*DAY;
 const completed=docs.filter(d=>d?.date&&d.date<today&&Date.parse(d.date+'T12:00:00Z')>=lower).sort((a,b)=>a.date.localeCompare(b.date));
 const contexts=completed.map(context),rows=calibrationRows(contexts);
 const recent=rows.filter(x=>Date.parse(today+'T12:00:00Z')-Date.parse(x.date+'T12:00:00Z')<=14*DAY);
 return {version:VERSION,scheduleVersion:L.Schedule.VERSION,departure:fitDeparture(contexts.flatMap(d=>d.samples)),
  seasonal:S.train(completed,now),calibration:summarize(recent),updatedAt:now.toISOString(),recordDays:completed.length};
}
module.exports={VERSION,HORIZONS,context,fitDeparture,estimate,intervalWidth,interpolate,project,stats,summarize,calibrationRows,train};
