'use strict';
// node scripts/replay.js /path/to/date-json /path/to/previous/functions 2026-12-14
const fs=require('node:fs'), path=require('node:path');
const S=require('../functions/seasonal'), L=require('../functions/logic');
const [dir,previous,asOf]=process.argv.slice(2);
if(!dir || !previous || !require('../functions/history').dateOnly(asOf)){
 throw Error('Usage: node scripts/replay.js DATE_DIRECTORY PRIOR_FUNCTIONS_DIRECTORY YYYY-MM-DD');
}
const old=require(path.resolve(previous,'seasonal.js'));
const legacy=require(path.resolve(previous,'logic.js'));
// Reuse timezone formatters. Both implementations use Eastern local time.
legacy.parts=L.parts;
legacy.allowed=L.allowed;
const docs=fs.readdirSync(dir).filter(f=>/^\d{4}-\d\d-\d\d\.json$/.test(f) && f.slice(0,10)<asOf)
  .sort().map(f=>JSON.parse(fs.readFileSync(path.join(dir,f)))).filter(d=>d.points?.length);
if(docs.length<8)throw Error('At least eight completed dates are needed for a seven-day comparison.');
const start=docs.at(-7).date;
const results=[],estimates=[];
let date, model, points;
const now=new Date(asOf+'T12:00:00Z');
const trained=S.train(docs,now,({day,h,origin,label,predicted,calibration})=>{
  if (h==='future' || h===0){
    estimates.push({day,h,error:predicted-label.count});
    return;
  }
  if (day!==date) {
    date=day;
    const prior=docs.filter(d=>d.date<day);
    model=old.train(prior,new Date(day+'T12:00:00Z'));
    points=docs.find(d=>d.date===day).points;
  }
  const t=new Date(origin.timestamp);
  const recent=points.filter(r=>Date.parse(r.timestamp)<+t && +t-Date.parse(r.timestamp)<50*60000);
  const rate=legacy.slope(recent,t,origin.count);
  const v4=old.project(origin.count,rate,model,t)?.points.find(p=>p.minutes===h);
  if (!v4) return;
  const delta=predicted-label.count;
  const width=Math.round(S.band(calibration,h,true));
  results.push({day,h,staff:label.verified,current:Math.abs(origin.count-label.count),
    previous:Math.abs(v4.count-label.count),candidate:Math.abs(delta),bias:delta,hit:Math.abs(delta)<=width?100:0,width});
});
console.log('Readings',docs.reduce((n,d)=>n+d.points.length,0),'training days',trained.days,'recount targets',trained.recounts,'direct staff entries',trained.directStaff);
console.log('Last seven observed days start',start);
for (const after of [false,true]) {
  const rows=results.filter(r=>(r.day>=start)===after);
  console.log(after?'Last seven days':'Earlier dates');
  for(const h of [0,'future']){
    const a=estimates.filter(r=>r.h===h&&(r.day>=start)===after);
    const mae=a.length?(a.reduce((n,r)=>n+Math.abs(r.error),0)/a.length).toFixed(2):'—';
    console.log(h===0?'Pre-recount estimate':'Future-day profile','n',a.length,'MAE',mae);
  }
  console.table([15,30,60,120,240,480].map(h=>{
    const a=rows.filter(r=>r.h===h);
    return {h,n:a.length,...Object.fromEntries(['current','previous','candidate','bias','hit','width'].map(k=>
      [k,Number((a.reduce((n,r)=>n+r[k],0)/a.length).toFixed(2))]))};
  }));
}
console.log('Next fit',trained.calibration.horizons);
