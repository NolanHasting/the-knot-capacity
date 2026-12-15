'use strict';
const L=require('./logic');
const SNAPSHOT_MINUTES=[15,30,60,120,240,480];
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
  targetMinutes:at};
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
function scoreDay(readings,snapshots,recountEvents=[],requestedModel=null,staffHeadcounts=[]){
 const rows=[...(readings||[])].filter(x=>L.allowed(x.timestamp)).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
 // Combine feed drops and direct staff entries in one scoring population.
 const allDrops=(recountEvents||[]).filter(e=>e.drop>0&&L.allowed(e.timestamp));
 const direct=staffHeadcounts.filter(x=>x.source==='staff'&&Number.isInteger(x.count)&&x.count>=0&&L.allowed(x.timestamp));
 const confirmed=[...new Map([...allDrops,...direct].map(p=>[Date.parse(p.timestamp),p])).values()];
 const groups={};
 for(const n of SNAPSHOT_MINUTES)groups[n]={sourceErrors:[],baselineErrors:[],recountErrors:[],recountSignedErrors:[],recountBandHits:0,recountBands:0,recountStrongSamples:0,recountStrongErrors:[],staffErrors:[],staffBandHits:0,staffBands:0,bands:0,bandHits:0};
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
   // A verified count is independently scoreable during a feed outage.
   const staff=matchObservation(confirmed,target,7.5);
   if(staff){
    g.staffErrors.push(staff.count-f.predicted);
    if(Number.isFinite(f.low)&&Number.isFinite(f.high)){
     g.staffBands++;
     if(staff.count>=f.low&&staff.count<=f.high)g.staffBandHits++;
    }
   }
   const weak=staff;
   if(weak&&Number.isFinite(weak.count)){
    const residual=weak.count-f.predicted;
    g.recountErrors.push(Math.abs(residual));
    g.recountSignedErrors.push(residual);
    if(Number.isFinite(weak.count)){
     g.recountStrongSamples++;
     g.recountStrongErrors.push(Math.abs(residual));
    }
    if(Number.isFinite(f.low)&&Number.isFinite(f.high)){
     g.recountBands++;
     if(weak.count>=f.low&&weak.count<=f.high)g.recountBandHits++;
    }
   }
  }
 }
 const round=n=>Math.round(n*10)/10;
 const avg=a=>a.length?round(a.reduce((x,y)=>x+y,0)/a.length):null;
 return {model,horizons:Object.fromEntries(SNAPSHOT_MINUTES.map(n=>{
  const g=groups[n];return [n,{samples:g.sourceErrors.length,sourceMAE:avg(g.sourceErrors),
   persistenceMAE:avg(g.baselineErrors),candidateRecountSamples:g.recountErrors.length,
   candidateRecountMAE:avg(g.recountErrors),candidateRecountBias:avg(g.recountSignedErrors.map(n=>-n)),
   candidateRecountCoverage:g.recountBands?round(100*g.recountBandHits/g.recountBands):null,
   strongerRecountSamples:g.recountStrongSamples,strongerRecountMAE:avg(g.recountStrongErrors),
   staffSamples:g.staffErrors.length,staffMAE:avg(g.staffErrors.map(Math.abs)),staffBias:avg(g.staffErrors.map(n=>-n)),
   staffCoverage:g.staffBands?round(100*g.staffBandHits/g.staffBands):null,
   illustrativeBandCoverage:g.bands?round(100*g.bandHits/g.bands):null}];
 })),residuals:Object.fromEntries(SNAPSHOT_MINUTES.map(n=>[n,groups[n].recountSignedErrors])),explanation:'Source error measures reported counts, not verified occupancy; recount errors use confirmed staff counts from the feed and direct entries.'};
}
function validateRecountRanges(records,model){
 const days=records.filter(row=>row.model===model).sort((a,b)=>a.date.localeCompare(b.date));
 const fit=days.slice(0,-7),holdout=days.slice(-7);
 const quantile=(sorted,q)=>sorted[Math.max(0,Math.min(sorted.length-1,Math.ceil(sorted.length*q)-1))];
 return Object.fromEntries(SNAPSHOT_MINUTES.map(h=>{
  const fitDays=fit.filter(row=>row.residuals?.[h]?.length);
  const testDays=holdout.filter(row=>row.residuals?.[h]?.length);
  const training=fitDays.flatMap(row=>row.residuals[h]).sort((a,b)=>a-b);
  const test=testDays.flatMap(row=>row.residuals[h]);
  if(fitDays.length<4||training.length<25||testDays.length<4||test.length<25){
   return [h,{trainingSamples:training.length,holdoutSamples:test.length,holdoutDays:testDays.length}];
  }
  const low=quantile(training,.1),high=quantile(training,.9);
  const coverage=Math.round(1000*test.filter(e=>e>=low&&e<=high).length/test.length)/10;
  return [h,{lowOffset:low,highOffset:high,trainingSamples:training.length,holdoutSamples:test.length,
   holdoutDays:testDays.length,coverage}];
 }));
}
module.exports={compactDay,rebuildQuarter,snapshot,scoreDay,matchObservation,validateRecountRanges,SNAPSHOT_MINUTES};
