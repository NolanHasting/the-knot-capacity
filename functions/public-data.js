'use strict';

// Keep the widget contract independent of Firestore's internal document shape.
// A field written for diagnostics or staff must never become public by default.
const pick=(record,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(record,k)).map(k=>[k,record[k]]));
const statusKeys=['scheduleVersion','level','label','color','open','count','trend','trendLabel',
 'trendArrow','trendPer30','updated','sourceUpdated','lastLogged','estimatedNow','estimateBasis',
 'estimateAgeMinutes','isPossibleRecount','lastRecountCandidateAt'];
const forecastKeys=['modelVersion','current','estimatedStart','projected','change','closing','horizonMinutes',
 'confidence','matchingDays','method','intervalType','disclaimer'];
function publicStatus(status){
 const result=pick(status,statusKeys);
 const forecast=status.forecast;
 result.forecast=Array.isArray(forecast?.points)?{
  ...pick(forecast,forecastKeys),
  points:forecast.points.map(p=>pick(p,['minutes','count','low','high','assumedClose']))
 }:null;
 return result;
}
function publicAccuracy(score,model){
 if(!score||score.model!==model)return null;
 const result=pick(score,['model','date','updated','explanation']);
 result.horizons={};
 for(const h of [15,30,60,120,240,480]){
  const entry=score.horizons?.[h];
  if(entry)result.horizons[h]=pick(entry,['samples','sourceMAE','persistenceMAE',
   'candidateRecountSamples','candidateRecountMAE','candidateRecountBias','candidateRecountCoverage',
   'strongerRecountSamples','strongerRecountMAE','staffSamples','staffMAE','staffBias',
   'staffCoverage','illustrativeBandCoverage']);
 }
 return result;
}
function protectResponse(res){
 res.set('Cache-Control','no-store');
 res.set('X-Content-Type-Options','nosniff');
 res.set('X-Frame-Options','DENY');
 res.set('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
 res.set('Referrer-Policy','no-referrer');
}
module.exports={publicStatus,publicAccuracy,protectResponse};
