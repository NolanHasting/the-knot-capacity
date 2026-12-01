'use strict';
const L=require('./logic');
const M=require('./occupancy-model');
const SNAPSHOT_MINUTES=[15,30,60,120];
const toMinute=p=>p.hour*60+p.minute;
function compactDay(date,points){
 const bins=new Map(),valid=(points||[]).filter(x=>Number.isFinite(x.count)&&x.count>=0&&Number.isFinite(Date.parse(x.timestamp))&&L.allowed(x.timestamp));
 for(const p of valid){
  const local=L.parts(new Date(p.timestamp));if(local.day!==date)continue;
  const key=Math.floor(toMinute(local)/15)*15;
  const row=bins.get(key)||{sum:0,n:0};row.sum+=p.count;row.n++;bins.set(key,row);
 }
 return {date,updated:new Date().toISOString(),readings:valid.length,
  bins:Array.from(bins,([minute,v])=>({minute,count:Math.round(v.sum/v.n),samples:v.n}))
   .sort((a,b)=>a.minute-b.minute)};
}
function rebuildQuarter(days){
 const quarter={};
 for(const doc of days||[]){
  const date=doc.date;
  if(typeof date!=='string')continue;
  const day=compactDay(date,doc.points||[]);
  // 17:00 UTC is safely inside the same local date in America/New_York.
  const dow=L.parts(new Date(date+'T17:00:00Z')).dow;
  for(const bin of day.bins){
   if(bin.samples<5)continue;
   const key=dow+'-'+Math.floor(bin.minute/15);
   const value=quarter[key]||{completedMeanSum:0,completedDays:0,days:0,sum:0,n:0};
   value.completedMeanSum+=bin.count;value.completedDays++;
   value.days++;value.sum+=bin.count;value.n++;
   quarter[key]={...value,lastDay:'',activeSum:0,activeN:0};
  }
 }
 return quarter;
}
function snapshot(date,now,count,forecast){
 if(!forecast?.points||!Number.isFinite(count))return null;
 const at={};
 for(const horizon of SNAPSHOT_MINUTES){
  const p=forecast.points.find(x=>x.minutes===horizon);
  if(p&&Number.isFinite(p.count))at[horizon]={predicted:p.count,low:p.low,high:p.high};
 }
 return {date,createdAt:now.toISOString(),sourceCount:count,modelVersion:forecast.modelVersion||'v3-recount-provisional',
  targetMinutes:at,estimatedStart:forecast.estimatedStart??count,trajectory:forecast.points.map(p=>({minutes:p.minutes,count:p.count,low:p.low,high:p.high}))};
}
function matchObservation(readings,target,tolerance=5){
 let best=null,distance=Infinity;
 for(const p of readings){
  const t=Date.parse(p.timestamp);
  if(!Number.isFinite(t)||!Number.isFinite(p.count))continue;
  const d=Math.abs(t-target)/60000;
  if(d<distance){best=p;distance=d;}
 }
 return distance<=tolerance?best:null;
}
function scoreDay(readings,snapshots,recountEvents=[],requestedModel=null){
 const rows=[...(readings||[])].filter(x=>L.allowed(x.timestamp)).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 // Staff headcounts are the primary occupancy targets; retain source metrics separately.
 const allDrops=(recountEvents||[]).filter(e=>e.drop>0&&L.allowed(e.timestamp));
 const groups={};
 for(const n of SNAPSHOT_MINUTES)groups[n]={sourceErrors:[],baselineErrors:[],recountErrors:[],staffBaselineErrors:[],staffBands:0,staffBandHits:0,bands:0,bandHits:0};
 const model=requestedModel||snapshots?.at(-1)?.modelVersion||'v3-recount-provisional';
 for(const s of snapshots||[]){
  if((s.modelVersion||'v3-recount-provisional')!==model)continue;
  const start=Date.parse(s.createdAt);
  if(!Number.isFinite(start)||!L.allowed(s.createdAt))continue;
  for(const n of SNAPSHOT_MINUTES){
   const f=s.targetMinutes?.[n];if(!f||!Number.isFinite(f.predicted))continue;
   const target=start+n*60000;
   if(!L.allowed(target))continue;
   const observed=matchObservation(rows,target);
   const g=groups[n];
   if(observed){
    g.sourceErrors.push(Math.abs(f.predicted-observed.count));
    g.baselineErrors.push(Math.abs(s.sourceCount-observed.count));
    if(Number.isFinite(f.low)&&Number.isFinite(f.high)){
     g.bands++;if(observed.count>=f.low&&observed.count<=f.high)g.bandHits++;
    }
   }
   const staff=matchObservation(allDrops,target,10);
   if(staff&&Number.isFinite(staff.count)){
    const elapsed=(Date.parse(staff.timestamp)-start)/60000;
    const prediction=s.trajectory?M.interpolate(s.trajectory,elapsed):f.predicted;
    if(prediction!==null){
     g.recountErrors.push(Math.abs(prediction-staff.count));
     g.staffBaselineErrors.push(Math.abs((s.estimatedStart??s.sourceCount)-staff.count));
     const low=s.trajectory?M.interpolate(s.trajectory,elapsed,'low'):f.low;
     const high=s.trajectory?M.interpolate(s.trajectory,elapsed,'high'):f.high;
     if(Number.isFinite(low)&&Number.isFinite(high)){g.staffBands++;if(staff.count>=low&&staff.count<=high)g.staffBandHits++;}
    }
   }
  }
 }
 const round=n=>Math.round(n*10)/10;
 const avg=a=>a.length?round(a.reduce((x,y)=>x+y,0)/a.length):null;
 const estimates=allDrops.filter(e=>e.estimateBefore?.modelVersion===model&&Number.isFinite(e.estimateBefore.count)&&Date.parse(e.estimateBefore.timestamp)<Date.parse(e.timestamp));
 return {model,currentEstimate:{samples:estimates.length,mae:avg(estimates.map(e=>Math.abs(e.estimateBefore.count-e.count))),reportedMAE:avg(estimates.map(e=>Math.abs(e.estimateBefore.reported-e.count)))},horizons:Object.fromEntries(SNAPSHOT_MINUTES.map(n=>{
  const g=groups[n];return [n,{samples:g.sourceErrors.length,sourceMAE:avg(g.sourceErrors),
   persistenceMAE:avg(g.baselineErrors),candidateRecountSamples:g.recountErrors.length,
   candidateRecountMAE:avg(g.recountErrors),staffSamples:g.recountErrors.length,staffMAE:avg(g.recountErrors),estimatedPersistenceMAE:avg(g.staffBaselineErrors),staffBandCoverage:g.staffBands?round(100*g.staffBandHits/g.staffBands):null,illustrativeBandCoverage:g.bands?round(100*g.bandHits/g.bands):null}];
 })),primaryTarget:'staff_headcounts',explanation:'Staff errors use saved predictions at actual staff-count timestamps. Source errors measure the check-in counter between corrections.'};
}
module.exports={compactDay,rebuildQuarter,snapshot,scoreDay,matchObservation,SNAPSHOT_MINUTES};
