'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const L=require('../functions/logic'),A=require('../functions/analytics'),H=require('../functions/history'),S=require('../functions/seasonal'),E=require('../public/experience-model');
const at=(day,time)=>new Date(`${day}T${time}:00-05:00`),p=(day,time)=>L.parts(at(day,time));
assert.equal(fs.readFileSync(require.resolve('../functions/schedule'),'utf8'),fs.readFileSync(require.resolve('../public/schedule'),'utf8'));
for(const day of ['2026-11-26','2026-12-25']){
 for(const time of ['00:00','07:00','12:00','22:59']){assert.equal(L.openNow(p(day,time)),false);assert.ok(L.Schedule.notice(p(day,time)));}
}
for(const day of ['2026-12-16','2026-12-24','2026-12-31','2027-01-10']){
 assert.equal(L.openNow(p(day,'16:59')),true);assert.equal(L.openNow(p(day,'17:00')),false);
 assert.equal(L.Schedule.notice(p(day,'16:59')),null);assert.match(L.Schedule.notice(p(day,'17:00')),/Gym closed/);
 assert.equal(L.forecast(30,0,{},at(day,'16:59')).horizonMinutes,1);
}
const party='2026-12-17';
for(const [time,open] of [['09:59',false],['10:00',true],['16:59',true],['17:00',false]]){
 assert.equal(L.openNow(p(party,time)),open);
 assert.equal(L.allowed(at(party,time)),open);
}
assert.match(L.Schedule.notice(p(party,'09:59')),/Opens at 10 AM/);
assert.match(L.Schedule.notice(p(party,'17:00')),/Closed at 5 PM/);
assert.equal(L.forecast(30,0,{},at(party,'16:59')).horizonMinutes,1);
assert.equal(L.openNow(p('2027-01-01','11:59')),false);assert.equal(L.openNow(p('2027-01-01','12:00')),true);
assert.match(L.Schedule.notice(p('2027-01-01','11:59')),/12 PM/);assert.equal(L.Schedule.notice(p('2027-01-01','12:00')),null);
for(const day of ['2026-12-07','2026-12-08','2027-01-09']){
 assert.equal(L.openNow(p(day,'21:59')),true);assert.equal(L.openNow(p(day,'22:00')),false);
 assert.equal(L.Schedule.notice(p(day,'21:59')),null);assert.ok(L.Schedule.notice(p(day,'22:00')));
}
assert.equal(L.openNow(p('2027-01-11','22:30')),true);assert.equal(L.Schedule.notice(p('2027-01-11','22:30')),null);
assert.equal(L.openNow(p('2026-12-04','22:30')),true);
// A UTC date on the following day still observes the previous Eastern closure.
assert.equal(L.allowed('2026-12-26T02:00:00Z'),false);
const point=(day,time,count)=>({timestamp:at(day,time).toISOString(),count});
const closed={date:'2026-11-26',points:[point('2026-11-26','14:00',100),point('2026-11-26','14:01',10)]};
const short={date:'2026-12-16',points:[point('2026-12-16','16:58',30),point('2026-12-16','16:59',20),point('2026-12-16','17:00',0)]};
assert.equal(A.compactDay(closed.date,closed.points).bins.length,0);
assert.deepEqual(S.anchorPoints(closed),[]);assert.equal(S.anchorPoints(short).length,1);assert.equal(S.anchorPoints(short)[0].count,20);
assert.equal(H.historical(short,short.date).summary.average,25);
assert.deepEqual(L.addWeekly({},p('2026-11-26','14:00'),100),{});
assert.equal(S.train([closed],at('2026-11-27','12:00')).recounts,0);
assert.equal(L.slope(closed.points,at('2026-11-26','14:30'),50),null);
assert.equal(L.reportedChange30(closed.points,at('2026-11-26','14:01')),null);
const legacy=[{date:'2026-11-26',bins:[{minute:840,count:100,samples:50}]}];
assert.equal(H.future('2026-12-03',legacy).points.length,0);
const profile={days:5,recounts:10,profiles:Object.fromEntries(Array.from({length:7},(_,dow)=>[dow,Array.from({length:64},(_,i)=>({minute:420+i*15,count:40,days:5}))]))};
assert.equal(S.futureDay(party,profile).points[0].minute,600);
assert.equal(S.futureDay(party,profile).points.at(-1).minute,1020);
assert.equal(H.historical({date:party,points:[point(party,'09:59',100),point(party,'10:00',20),point(party,'16:59',30),point(party,'17:00',100)]},party).summary.average,25);
assert.equal(S.futureDay('2026-12-24',profile).points.at(-1).minute,1020);
assert.equal(S.futureDay('2026-12-25',profile).points.length,0);
assert.equal(S.futureDay('2027-01-01',profile).points[0].minute,720);
const cells=L.heatmap(Object.fromEntries(Array.from({length:112},(_,i)=>[`${Math.floor(i/16)}-${7+i%16}`,{sum:300,n:10,days:3}])));
assert.ok(E.historyWindows(cells,at('2026-12-24','12:00').getTime(),1,{duration:60}).length===0);
const jan=E.historyWindows(cells,at('2026-12-31','12:00').getTime(),1,{duration:60});
assert.ok(jan.length&&jan.every(w=>w.start>=720&&w.end<=1260));
const scored=A.scoreDay(closed.points,[{createdAt:at('2026-11-26','13:45').toISOString(),sourceCount:100,targetMinutes:{15:{predicted:100}}}]);
assert.equal(scored.horizons[15].samples,0);
console.log('Holiday schedule, exclusions, forecasts and recommendation tests passed.');
