'use strict';
// Run by the deployment workflow using its existing Firebase service account.
// Preserve raw history; replace only derived aggregates, summaries and models.
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const L=require('./logic'),A=require('./analytics'),S=require('./seasonal');
initializeApp({projectId:'theknotcapacity'});
const db=getFirestore();
async function rebuild(){
 const result=await db.runTransaction(async tx=>{
  const weeklyRef=db.doc('system/weekly'),previous=await tx.get(weeklyRef);
  if(previous.data()?.scheduleVersion===L.Schedule.VERSION)return {alreadyApplied:true};
  const snapshot=await tx.get(db.collection('days').orderBy(FieldPath.documentId()));
  if(snapshot.size>450)throw new Error('History exceeds atomic migration limit; use a paginated migration.');
  const staff=await tx.get(db.collection('staffHeadcounts').orderBy(FieldPath.documentId(),'desc').limit(S.HISTORY+1));
  const records=snapshot.docs.map(d=>({...d.data(),date:d.id}));
  let weekly={total:0,started:previous.data()?.started||null,scheduleVersion:L.Schedule.VERSION};
  for(const doc of records){
   const points=(doc.points||[]).filter(x=>Number.isFinite(x.count)&&x.count>=0&&L.allowed(x.timestamp)&&L.parts(new Date(x.timestamp)).day===doc.date)
    .sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
   for(const point of points){weekly=L.addWeekly(weekly,L.parts(new Date(point.timestamp)),point.count);weekly.total++;}
   tx.set(db.doc('dailySummaries/'+doc.date),A.compactDay(doc.date,points));
  }
  const now=new Date(),today=L.parts(now).day;
  const lower=new Date(Date.parse(today+'T12:00:00Z')-S.HISTORY*86400000).toISOString().slice(0,10);
  const recent=S.mergeDays(snapshot.docs,staff.docs).filter(d=>d.date>=lower&&d.date<today);
  tx.set(weeklyRef,weekly);
  tx.set(db.doc('system/seasonalModel'),{scheduleVersion:L.Schedule.VERSION,seasonal:S.train(recent,now),updatedAt:now.toISOString(),recordDays:recent.length});
  return {days:records.length,includedPoints:weekly.total};
 });
 console.log('Holiday data rebuild:',result);
}
rebuild().catch(error=>{console.error(error);process.exitCode=1;});
