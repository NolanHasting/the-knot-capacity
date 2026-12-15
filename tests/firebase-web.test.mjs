import assert from 'node:assert/strict';
import {loadFirebaseConfig} from '../public/firebase-web.js';
const config={projectId:'theknotcapacity',authDomain:'theknotcapacity.firebaseapp.com',
 appId:'1:282497310094:web:demo',apiKey:'demo'};
const saved=globalThis.fetch;
let body={...config,extra:'ignored'};
try{
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,'/__/firebase/init.json');
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  return {ok:true,json:async()=>body};
 };
 assert.deepEqual(await loadFirebaseConfig(),config);
 for(const invalid of [{apiKey:''},{projectId:'demo'},{authDomain:'other.invalid'},{appId:null}]){
  body={...config,...invalid};
  await assert.rejects(loadFirebaseConfig(),/Unexpected Firebase/);
 }
 globalThis.fetch=async()=>({ok:false});
 await assert.rejects(loadFirebaseConfig(),/unavailable/);
}finally{globalThis.fetch=saved;}
console.log('Firebase project identity validated and absent or incorrect configuration rejected.');
