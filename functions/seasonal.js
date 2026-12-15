'use strict';
const L = require('./logic');
const R = require('./recounts');
const academic = require('./academic');

const VERSION = 'recount-seasonal-v7';
const MIN = 60000, DAY = 86400000, HISTORY = 90;
const HORIZONS = [0, 15, 30, 60, 120, 240, 480];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const dayNumber = date => Date.parse(date + 'T12:00:00Z') / DAY;
const minuteOf = p => p.hour * 60 + p.minute;
const weekend = dow => dow === 0 || dow === 6;
const dateParts = day => L.parts(new Date(day + 'T12:00:00Z'));
const quantile = (values, q) => {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
  return sorted[clamp(Math.ceil(q * (sorted.length + 1)) - 1, 0, sorted.length - 1)] ?? null;
};

function anchorPoints(doc, events) {
  if (!doc?.date) return [];
  const staff = (doc.staff || []).filter(p => p.source === 'staff' && Number.isInteger(p.count) &&
    p.count >= 0 && p.count <= 1000 && L.allowed(p.timestamp) && L.parts(new Date(p.timestamp)).day === doc.date);
  // A signed-in observation replaces an exact timestamp duplicate, including
  // when the staff count rose. Each valid drop contributes its ending count.
  const drops = (events || R.groupDrops(doc.points || [])).filter(p => p.count >= 0 &&
    L.parts(new Date(p.timestamp)).day === doc.date &&
    !staff.some(s => Math.abs(Date.parse(s.timestamp) - Date.parse(p.timestamp)) === 0));
  return [...drops, ...staff].map(p => {
    const local = L.parts(new Date(p.timestamp));
    return {date:doc.date, weekday:local.dow, minute:minuteOf(local), timestamp:p.timestamp,
      count:p.count, verified:true, direct:p.source==='staff'};
  }).sort((a,b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

function prepare(doc) {
  const date = doc.date, local = dateParts(date);
  const [open, close] = L.hoursFor(local).map(h => 60*h);
  // Compute decreases once. The as-of lookup in context still excludes future events.
  const drops = R.groupDrops(doc.points || []);
  const points = (doc.points || []).filter(r => R.valid(r) && L.parts(new Date(r.timestamp)).day === date)
    .map(r => ({...r, ms:Date.parse(r.timestamp)})).sort((a,b) => a.ms-b.ms);
  const labels = anchorPoints(doc,drops);
  return {date, open, close, dow:local.dow, period:academic.period(date), points, labels, drops, staff:doc.staff || []};
}

// A day can contribute at most one interpolated value per quarter hour.
// All confirmed recounts have equal provenance weight.
function atMinute(day, m) {
  if (m < day.open || m >= day.close) return null;
  let left, right;
  for (const a of day.labels) {
    if (a.minute <= m) left = a;
    if (a.minute >= m) { right = a; break; }
  }
  const gap = right && left ? right.minute - left.minute : Infinity;
  const nearest = m - (left?.minute ?? -Infinity) < (right?.minute ?? Infinity) - m ? left : right;
  if (!nearest) return null;
  const distance = Math.abs(nearest.minute - m);
  if (distance > 60 && gap > 150) return null;
  const mix = gap > 0 && gap <= 150 ? (m-left.minute)/gap : null;
  const count = mix === null ? nearest.count : left.count*(1-mix) + right.count*mix;
  return {count, weight:Math.exp(-0.5*(distance/45)**2)};
}

function makeProfiles(days, asOf, targetPeriod, onlyDow) {
  const profiles = {};
  const weighted = days.map(d => {
    const calendar = d.period === targetPeriod ? 1 : [d.period,targetPeriod].includes('exams') ? .45 : .18;
    return {day:d, weight:calendar*Math.pow(.5,(dayNumber(asOf)-dayNumber(d.date))/35)};
  });
  for (let dow=0; dow<7; dow++) {
    if (onlyDow !== undefined && dow !== onlyDow) continue;
    const slots = profiles[dow] = [];
    for (let m=420; m<L.HOURS[dow][1]*60; m+=15) {
      let total=0, sum=0, square=0, used=0;
      for (const {day,weight} of weighted) {
        const sample = atMinute(day,m);
        if (!sample) continue;
        const similarity = day.dow === dow ? 3 : weekend(dow) === weekend(day.dow) ? 1 : .23;
        const w = sample.weight*weight*similarity;
        total+=w; sum+=w*sample.count; square+=w*sample.count**2; used++;
      }
      slots.push({minute:m, count:total ? Math.round(sum/total) : null, days:used,
        spread:used>1 ? Math.round(Math.sqrt(Math.max(0,square/total-(sum/total)**2))) : null});
    }
  }
  return profiles;
}

function interpolate(slots, minute) {
  if (!Array.isArray(slots)) return null;
  let left, right;
  for (const p of slots) {
    if (!Number.isFinite(p.count)) continue;
    if (p.minute <= minute) left=p;
    if (p.minute >= minute) { right=p; break; }
  }
  if (!left || !right) {
    const p = left || right;
    return p && Math.abs(p.minute-minute)<=15 ? p : null;
  }
  if (left === right) return left;
  if (right.minute-left.minute > 30) return null;
  return {count:left.count+(right.count-left.count)*(minute-left.minute)/(right.minute-left.minute),
    days:Math.min(left.days,right.days), spread:Math.max(left.spread || 0,right.spread || 0)};
}

function profile(model, p) {
  const period = academic.period(p.day);
  const slots = model?.calendar?.[period]?.[p.dow] || model?.profiles?.[p.dow];
  const normal = interpolate(slots, minuteOf(p));
  if (period !== 'break' || !academic.termShare(p.day)) return normal;
  const term = interpolate(model?.profiles?.[p.dow],minuteOf(p));
  if (!term || !normal) return term || normal;
  return {...normal, count:normal.count + (term.count-normal.count)*academic.termShare(p.day),
    spread:Math.max(normal.spread || 0,term.spread || 0)};
}

// Only data available at the issuance time. Count increases are a proxy for
// arrivals. Gaps in collection cannot be interpreted as measured check-ins.
function context(points, now, staff=[], preparedDrops) {
  const end = +now;
  let last, reset, gains30=0, gains90=0;
  const drop=(preparedDrops || R.groupDrops(points)).findLast(p=>Date.parse(p.timestamp)<=end);
  if(drop) reset={ms:Date.parse(drop.timestamp),count:drop.count};
  for (const p of points) {
    const ms = p.ms ?? Date.parse(p.timestamp);
    if (ms>end) break;
    if (!Number.isFinite(ms) || !Number.isFinite(p.count)) continue;
    if (last && ms-last.ms <= 10*MIN) {
      const delta=p.count-last.count;
      if (delta>=0) {
        if (ms>end-30*MIN) gains30+=delta;
        if (ms>end-90*MIN) gains90+=delta;
      }
    }
    last={ms, count:p.count};
  }
  if (!last) return null;
  let staffAt = -Infinity, staffCount = null;
  for (const s of staff) {
    const ms=Date.parse(s.timestamp);
    if (s.source==='staff' && Number.isInteger(s.count) && s.count>=0 && s.count<=1000 &&
        ms<=end && end-ms<=90*MIN && ms>staffAt && Date.parse(s.recordedAt || s.timestamp)<=end && L.allowed(ms)) {
      staffAt=ms; staffCount=s.count;
    }
  }
  const verified = staffAt >= (reset?.ms ?? 0) && end-staffAt<=90*MIN;
  const since = verified ? staffAt : reset?.ms;
  const reportedAtHeadcount = verified ? points.reduce((n,p) => {
    const ms=p.ms ?? Date.parse(p.timestamp);
    return ms<=staffAt ? p.count : n;
  }, last.count) : null;
  const count = verified ? Math.max(0, staffCount + last.count-reportedAtHeadcount) : last.count;
  return {count, age:since ? (end-since)/MIN : null, verified:verified||!!reset, direct:verified, gains30, gains90,
    anchor:verified ? staffCount : reset?.count ?? 0};
}

// Ridge regression of deviations from the historical profile. The regularized
// solution shrinks toward the prior in sparse hours and during cold starts.
function design(ctx, start, target, local, h, remaining) {
  const age = Math.min(150,ctx.age ?? Math.min(120,minuteOf(local)-L.hoursFor(local)[0]*60));
  const correction = Math.min(ctx.count*.65, age*.24);
  const today = ctx.count-correction;
  const base = target ?? today;
  const offset = today-(start ?? today);
  const prior = base+offset*Math.exp(-h/75);
  const x = [1,(base-40)/25,offset/25,ctx.count/60,age/90,age*ctx.count/6000,
    ctx.gains30/15,ctx.gains90/35,ctx.anchor/50, Number(weekend(local.dow)),
    Math.max(0,1-(remaining-h)/120), Number(minuteOf(local)+h<12*60)];
  return {x,prior};
}

function solve(rows, asOf) {
  if (rows.length<25 || new Set(rows.map(r=>r.day)).size<4) return null;
  const n=rows[0].x.length;
  // Shrink noisier multi-hour adjustments toward the seasonal prior.
  const penalty=12*Math.max(1,rows[0].h/60);
  const matrix=Array.from({length:n},(_,i)=>Array.from({length:n+1},(_,j)=>i===j ? penalty : 0));
  for (const r of rows) {
    const w=Math.pow(.5,(dayNumber(asOf)-dayNumber(r.day))/35);
    for (let i=0;i<n;i++) {
      for (let j=0;j<n;j++) matrix[i][j]+=w*r.x[i]*r.x[j];
      matrix[i][n]+=w*r.x[i]*clamp(r.actual-r.prior,-50,50);
    }
  }
  // X'WX + lambda I is positive definite.
  for (let i=0;i<n;i++) {
    const pivot=matrix[i][i];
    for (let k=i;k<=n;k++) matrix[i][k]/=pivot;
    for (let j=0;j<n;j++) if (j!==i) {
      const factor=matrix[j][i];
      for (let k=i;k<=n;k++) matrix[j][k]-=factor*matrix[i][k];
    }
  }
  return matrix.map(row=>row[n]);
}

function between(h, value) {
  const i=HORIZONS.findIndex(t=>t>=h);
  if (i===-1) return value(480)*Math.exp(-(h-480)/90);
  if (h===HORIZONS[i]) return value(h);
  const a=HORIZONS[i-1], b=HORIZONS[i];
  return value(a)*(b-h)/(b-a)+value(b)*(h-a)/(b-a);
}
function predict(row, weights, ctx, h, remaining) {
  const adjustment = between(h,k=>weights?.[k]?.reduce((sum,v,i)=>sum+v*row.x[i],0) ?? 0);
  let predicted = row.prior + clamp(adjustment,-45,45);
  if (!h) {
    const reliability = clamp((ctx.age ?? 60)/15,0,1);
    predicted = clamp(ctx.count + (predicted-ctx.count)*reliability,0,ctx.count);
  }
  const taper = h===0 ? 1 : clamp((remaining-h)/Math.min(remaining,30),0,1);
  return Math.max(0,Math.round(predicted*taper));
}

function fitIntervals(rows, now) {
  const horizons = {};
  for (const h of [...HORIZONS,'future']) {
    const errors = rows.filter(r=>r.h===h && Number.isFinite(r.error));
    const supported = a=>a.length>=25 && new Set(a.map(r=>r.day)).size>=4;
    const subset = errors;
    horizons[h]={samples:subset.length, days:new Set(subset.map(r=>r.day)).size,
      staff:subset.length, basis:'recounts',
      p80:supported(subset) ? quantile(subset.map(r=>Math.abs(r.error)),.8) : null};
  }
  return {version:VERSION,updatedAt:now.toISOString(),horizons};
}
function band(calibration,horizon,hasHistory) {
  if (!horizon) return 0;
  const entries=calibration?.horizons || {};
  const get=h=>{
    const a=entries[h];
    return a?.days>=4 && a.samples>=25 && Number.isFinite(a.p80) ? a.p80 : null;
  };
  const a=HORIZONS.filter(k=>k>0 && k<=horizon && get(k)!==null).at(-1);
  const b=HORIZONS.find(k=>k>0 && k>=horizon && get(k)!==null);
  if (a===b && a) return get(a);
  if (a && b) return get(a)+(get(b)-get(a))*(horizon-a)/(b-a);
  if (a) return get(a)*Math.min(1.35,Math.sqrt(horizon/a));
  if (b && horizon>=b*.66) return get(b)*Math.sqrt(horizon/b);
  return (hasHistory?12:18)*Math.sqrt(Math.min(3,horizon/60));
}

function fit(days, rows, now, onlyDow) {
  const asOf=L.parts(now).day;
  const profiles=makeProfiles(days,asOf,'term',onlyDow);
  const calendar={break:makeProfiles(days,asOf,'break',onlyDow),exams:makeProfiles(days,asOf,'exams',onlyDow)};
  const weights=Object.fromEntries(HORIZONS.map(h=>[h,solve(rows.filter(r=>r.h===h),asOf)]));
  const labels=days.flatMap(d=>d.labels);
  // Calibrate the future-day profile on earlier, out-of-sample errors only.
  const errors=rows.filter(r=>r.h==='future');
  const futureBias=errors.length>=25 && new Set(errors.map(r=>r.day)).size>=4 ?
    clamp(quantile(errors.map(r=>r.rawError),.5),-10,10)*errors.length/(errors.length+50) : 0;
  return {version:VERSION,futureBias,trainedAt:now.toISOString(),days:days.filter(d=>d.labels.length).length,
    recounts:labels.length, staff:labels.filter(a=>a.verified).length, directStaff:labels.filter(a=>a.direct).length, profiles,calendar,weights};
}
function features(model, local, ctx, h) {
  const m=minuteOf(local)+h;
  const target=profile(model,{...local,hour:Math.floor(m/60),minute:m%60});
  const start=profile(model,local);
  return design(ctx,start?.count,target?.count,local,h,L.remainingMinutes(local));
}
function forecastDaySlot(slot, remaining, futureBias=0) {
  if (!slot?.days) return null;
  return Math.max(0,Math.round((slot.count-futureBias)*clamp(remaining/30,0,1)));
}

// Replay from the actual scan available h minutes before each later label.
// No use of the next reset, its size or the outcome day in historical fitting.
// The optional observer is for reproducible offline comparison only.
function train(docs, now=new Date(), observe) {
  const asOf=L.parts(now).day;
  const days=(docs || []).filter(d=>d?.date<asOf && dayNumber(d.date)>=dayNumber(asOf)-HISTORY)
    .sort((a,b)=>a.date.localeCompare(b.date)).map(prepare);
  const rows=[];
  for (let i=0;i<days.length;i++) {
    const d=days[i];
    if (!d.labels.length) continue;
    const start=new Date(d.date+'T12:00:00Z');
    const model=fit(days.slice(0,i),rows,start,d.dow);
    const ready=model.days>=3 && model.recounts>=6;
    const calibration=observe && fitIntervals(rows,start);
    for (const label of d.labels) {
      const actual=label.count, verified=label.verified, ms=Date.parse(label.timestamp);
      const slot=profile(model,L.parts(new Date(ms)));
      const dayEstimate=forecastDaySlot(slot,d.close-label.minute,model.futureBias);
      if (ready && Number.isFinite(dayEstimate)) {
        rows.push({day:d.date,h:'future',verified,rawError:forecastDaySlot(slot,d.close-label.minute)-actual,error:dayEstimate-actual});
        observe?.({day:d.date,h:'future',label,predicted:dayEstimate,calibration});
      }
      for (const h of HORIZONS) {
        // h=0 is evaluated immediately before the observed count changes.
        const cutoff=ms-(h ? h*MIN : 1);
        const origin=d.points.findLast(p=>p.ms<=cutoff);
        if (!origin || cutoff-origin.ms>2*MIN) continue;
        const when=new Date(origin.ms), local=L.parts(when);
        const ctx=context(d.points,when,d.staff,d.drops);
        const row=features(model,local,ctx,h);
        const predicted=predict(row,model.weights,ctx,h,L.remainingMinutes(local));
        rows.push({...row,day:d.date,h,actual,verified,error:ready ? predicted-actual : null});
        if (ready) observe?.({day:d.date,h,label,origin,predicted,calibration});
      }
    }
  }
  return {...fit(days,rows,now),calibration:fitIntervals(rows,now)};
}
function backtest(docs,now=new Date()) { return train(docs,now).calibration; }

function project(count, trend, seasonal, now, calibration=seasonal?.calibration, live=null) {
  const local=L.parts(now), remaining=L.remainingMinutes(local);
  if (!remaining || !Number.isFinite(count)) return null;
  const ctx=live || {count,age:0,gains30:Math.max(0,trend || 0),gains90:0,anchor:count};
  const support=profile(seasonal,local)?.days || 0;
  const point=h=>predict(features(seasonal,local,ctx,h),seasonal.weights,ctx,h,remaining);
  const estimatedStart=point(0);
  // Keep the reported dot at now. Only forward predictions use the estimate.
  const points=[{minutes:0,count,low:count,high:count}];
  for (let m=15;m<remaining;m+=15) {
    const value=point(m), width=band(calibration,m,support>0);
    points.push({minutes:m,count:value,low:Math.max(0,Math.round(value-width)),high:Math.round(value+width)});
  }
  points.push({minutes:remaining,count:0,low:0,high:0,assumedClose:true});
  const hour=points.find(p=>p.minutes===60) || points.at(-1);
  const covered=HORIZONS.filter(h=>h>0 && h<remaining);
  const informed=covered.length>0 && covered.every(h=>Number.isFinite(calibration?.horizons?.[h]?.p80));
  return {modelVersion:VERSION,current:count,estimatedStart,projected:hour.count,change:hour.count-estimatedStart,
    closing:0,points,horizonMinutes:remaining,confidence:support>=4?'DEVELOPING':'EARLY',matchingDays:support,
    method:'Check-ins, recounts and the UF calendar',intervalType:informed?'recount-informed-provisional':'partly-calibrated-or-provisional',
    disclaimer:'Ranges reflect past errors where available. Zero at close is assumed.'};
}

function futureDay(date,model) {
  const local=dateParts(date);
  const [open,close]=L.hoursFor(local).map(h=>60*h);
  const points=[];
  for (let m=open;m<close;m+=15) {
    const slot=profile(model,{...local,hour:Math.floor(m/60),minute:m%60});
    const count=forecastDaySlot(slot,close-m,model.futureBias);
    const width=model.calibration?.horizons?.future?.p80 ?? Math.max(12,slot?.spread || 0);
    points.push({minute:m,count,low:count===null?null:Math.max(0,count-width),
      high:count===null?null:count+width,days:slot?.days || 0});
  }
  const covered=points.filter(p=>Number.isFinite(p.count)).length;
  if (covered) points.push({minute:close,count:0,low:0,high:0,days:0,assumedClose:true});
  return {mode:'future',date,points:covered?points:[],basis:'recounts and academic calendar',
    summary:{referenceDays:model.days || 0,coveredSlots:covered,totalSlots:(close-open)/15,
      possibleRecounts:model.recounts || 0,recountAdjusted:true},
    note:covered?'Based on past recounts. Zero at close is assumed.':'No matching history.'};
}
// Staff-only dates are useful even if the public feed was down all day.
function mergeDays(scans,staff) {
  const byDate=new Map(scans.map(d=>[d.id,{date:d.id,points:d.data().points || []}]));
  for (const d of staff) {
    const day=byDate.get(d.id) || {date:d.id,points:[]};
    day.staff=d.data().points || [];
    byDate.set(d.id,day);
  }
  return [...byDate.values()];
}
module.exports={VERSION,HISTORY,mergeDays,anchorPoints,train,profile,band,context,project,backtest,futureDay,quantile};
