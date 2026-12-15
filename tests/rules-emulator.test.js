'use strict';
// Client REST requests exercise Firestore rules. The Admin SDK used to seed
// the integration tests is privileged and cannot test client permissions.
const assert=require('node:assert/strict');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(process.env.GCLOUD_PROJECT,'demo-knot-launch');
const root='http://127.0.0.1:8080/v1/projects/demo-knot-launch/databases/(default)/documents/';
(async()=>{
 for(const path of ['system/current','days/2026-12-14','staffHeadcounts/2026-12-14','memberFeedback/test','feedbackContacts/test','productVisitors/test']){
  const r=await fetch(root+path);
  assert.equal(r.status,403,'Client read must be denied for '+path);
  const w=await fetch(root+path,{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{"fields":{}}'});
  assert.equal(w.status,403,'Client write must be denied for '+path);
 }
 console.log('Firestore emulator denied unauthenticated client reads and writes on all six paths.');
})().catch(e=>{console.error(e);process.exitCode=1;});
