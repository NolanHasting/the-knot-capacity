'use strict';
// Run by the deployment workflow using its existing Firebase service account.
// Preserve raw history; replace only derived aggregates, summaries and models.
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const L=require('./logic'),A=require('./analytics'),M=require('./occupancy-model');
initializeApp({projectId:'theknotcapacity'});
const db=getFirestore();
async function rebuild(){
 const result=await db.runTransaction(async tx=>{
  const weeklyRef=db.doc('system/weekly'),previous=await tx.get(weeklyRef);
  const modelRef=db.doc('system/seasonalModel'),previousModel=await tx.get(modelRef);
  const calendarCurrent=previous.data()?.scheduleVersion===L.Schedule.VERSION;
  if(calendarCurrent&&previousModel.data()?.version===M.VERSION)return {alreadyApplied:true};
  const snapshot=await tx.get(db.collection('days').orderBy(FieldPath.documentId()));
  if(snapshot.size>450)throw new Error('History exceeds atomic migration limit; use a paginated migration.');
  const records=snapshot.docs.map(d=>({...d.data(),date:d.id}));
  let weekly={total:0,started:previous.data()?.started||null,scheduleVersion:L.Schedule.VERSION};
  if(!calendarCurrent)for(const doc of records){
   const points=(doc.points||[]).filter(x=>Number.isFinite(x.count)&&x.count>=0&&L.allowed(x.timestamp)&&L.parts(new Date(x.timestamp)).day===doc.date)
    .sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
   for(const point of points){weekly=L.addWeekly(weekly,L.parts(new Date(point.timestamp)),point.count);weekly.total++;}
   tx.set(db.doc('dailySummaries/'+doc.date),A.compactDay(doc.date,points));
  }
  const now=new Date(),today=L.parts(now).day;
  const recent=records.filter(d=>d.date<today&&Date.parse(d.date+'T12:00:00Z')>=Date.parse(today+'T12:00:00Z')-65*86400000);
  if(!calendarCurrent)tx.set(weeklyRef,weekly);
  tx.set(modelRef,M.train(recent,now));
  return {days:records.length,includedPoints:weekly.total};
 });
 console.log('Holiday data rebuild:',result);
}
rebuild().catch(error=>{console.error(error);process.exitCode=1;});
