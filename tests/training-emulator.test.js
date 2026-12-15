'use strict';
// Run in a separate process so this test cannot affect the HTTP emulator suite.
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const fromFunctions=createRequire(require.resolve('../functions/package.json'));
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.GCLOUD_PROJECT,'demo-knot-launch');
const f=require('../functions/index');
const {getFirestore}=fromFunctions('firebase-admin/firestore');
const {VERSION}=require('../functions/seasonal');
const db=getFirestore();
const RealDate=Date, realFetch=fetch;
// Fixed time inside regular collection hours. Never query the actual gym.
const now='2026-12-14T20:45:00.000Z';
const when=(day,hour,minute=0)=>new RealDate(RealDate.UTC(2026,11,day,hour,minute)).toISOString();
(async()=>{
 const batch=db.batch();
 for(let day=7;day<=13;day++){
  const iso=when(day,12).slice(0,10);
  const points=Array.from({length:180},(_,m)=>({timestamp:when(day,18,m),count:20+Math.floor(m/5)}));
  const staff=[30,60,90,120,150].map(m=>({timestamp:when(day,18,m),source:'staff',count:10+Math.floor(m/6)}));
  batch.set(db.doc('days/'+iso),{points});
  batch.set(db.doc('staffHeadcounts/'+iso),{points:staff});
 }
 batch.set(db.doc('staffHeadcounts/2026-12-14'),{points:[{timestamp:when(14,20,45),source:'staff',count:31}]});
 batch.set(db.doc('days/2026-12-14'),{points:[{timestamp:when(14,20,44),count:50}]});
 await batch.commit();
 global.Date=class extends RealDate{
  constructor(...args){super(...(args.length?args:[now]));}
  static now(){return RealDate.parse(now);}
 };
 global.fetch=async url=>{
  assert.equal(url,'https://climbtheknot.com/api/capacity.json');
  return {ok:true,json:async()=>({ok:true,currentCapacity:52})};
 };
 try{
  const {initializeModel}=require('../functions/initialize-model');
  assert.equal(await initializeModel(),true);
  assert.equal(await initializeModel(),false);
  const model=(await db.doc('system/seasonalModel').get()).data().seasonal;
  assert.equal(model.staff,35);
  assert.equal(model.version,VERSION);
  await f.collectOccupancy.run({});
  await f.collectOccupancy.run({});
  const status=(await db.doc('system/current').get()).data();
  assert.equal(status.forecast.modelVersion,VERSION);
  assert.equal(status.count,52);
  assert.equal(status.forecast.estimatedStart,31);
  assert.equal(status.estimateBasis,'staff_adjusted');
  assert.equal((await db.doc('days/2026-12-14').get()).data().points.length,2);
  const frozen=(await db.doc('forecastSnapshots/2026-12-14_1545').get()).data();
  assert.equal(frozen.modelVersion,VERSION);
  assert.ok(frozen.targetMinutes[120]);
  console.log('Emulated training, verified live correction, collection retry and frozen forecast passed.');
 }finally{
  global.Date=RealDate;global.fetch=realFetch;
  await db.terminate();
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
