'use strict';
const A=require('node:assert/strict'), R=require('../functions/recounts'), S=require('../functions/seasonal');
const row=(minute,count,more={})=>({timestamp:new Date('2026-12-14T15:'+String(minute).padStart(2,'0')+':00Z').toISOString(),count,...more});
const same=[row(0,10),row(1,9),row(2,9),row(3,0)];
A.deepEqual(R.groupDrops(same).map(x=>[x.count,x.verified]),[[9,true],[0,true]]);
for(const bad of [row(1,0,{close:true}),row(1,0,{gap:true}),row(1,0,{synthetic:true}),row(1,0,{source:'forecast'}),row(1,-1),row(1,null)]){
 A.deepEqual(R.groupDrops([row(0,10),bad,row(2,8)]),[]);
}
A.deepEqual(R.groupDrops([{timestamp:'2026-12-14T20:00:00Z',count:20},{timestamp:'2026-12-15T13:00:00Z',count:10}]),[]);
const staff={...row(1,12),source:'staff'};
A.deepEqual(S.anchorPoints({date:'2026-12-14',points:same,staff:[staff]}).map(x=>x.count),[12,0]);
A.equal(S.context(same,new Date(row(1,9).timestamp)).verified,true);
console.log('Confirmed recount semantics passed.');
