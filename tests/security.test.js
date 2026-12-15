'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {publicStatus,publicAccuracy,protectResponse}=require('../functions/public-data');
const {validateFeedback,context}=require('../functions/feedback');
const {statusCacheSeconds}=require('../functions/health');
const {hosting}=require('../firebase.json');
const token='ABCDEF00-1234-1234-1234-123456789ABC';
const report={kind:'suggestion',message:'One idea',clientId:token};
assert.equal(validateFeedback(report).clientId,token.toLowerCase());
for(const id of [[token],'0'.repeat(36),'-'.repeat(36),42,null]){
 assert.throws(()=>validateFeedback({...report,clientId:id}));
}
for(const count of ['1e2','  ','0x10','1.0']){
 assert.throws(()=>validateFeedback({...report,kind:'crowd',count,onSite:true,crowd:'quiet',accuracy:'accurate'}));
}
const now=new Date('2026-12-15T15:00:02Z');
assert.equal(context({sourceUpdated:now.toISOString(),open:true,count:33,error:'offline'},now).reportedCount,null);
assert.equal(statusCacheSeconds({sourceUpdated:'2026-12-15T14:30:04Z'},'delayed',now),2);
const hidden={contact:'private',diagnostics:'private',error:'private',recountModel:{rate:2},recent:[{count:55}]};
assert.deepEqual(publicStatus({...hidden,count:29,forecast:{...hidden,points:[{...hidden,minutes:15,count:23}]}}),
 {count:29,forecast:{points:[{minutes:15,count:23}]}});
const score={...hidden,model:'model',horizons:{15:{...hidden,staffMAE:4}}};
assert.equal(publicAccuracy(score,'different'),null);
assert.deepEqual(publicAccuracy(score,'model'),{model:'model',horizons:{15:{staffMAE:4}}});
const api={};
protectResponse({set:(k,v)=>{api[k]=v;}});
assert.equal(api['Cache-Control'],'no-store');
const site=Object.fromEntries(hosting.headers.find(h=>h.source==='**').headers.map(h=>[h.key,h.value]));
for(const headers of [api,site]){
 assert.equal(headers['X-Content-Type-Options'],'nosniff');
 assert.equal(headers['X-Frame-Options'],'DENY');
 assert.match(headers['Content-Security-Policy'],/frame-ancestors 'none'/);
}
const script=site['Content-Security-Policy'].split(';').find(x=>x.trim().startsWith('script-src'));
assert(script.includes("'self'")&&!/unsafe-|\*/.test(script));
for(const page of ['index','widgets','admin','404']){
 const html=readFileSync(join(__dirname,'../public/'+page+'.html'),'utf8');
 assert.doesNotMatch(html,/<script(?![^>]*(?:src=|application\/ld\+json))|\son\w+=/i,page);
}
console.log('Public data boundaries, response headers, feedback tokens and cache limits passed.');
