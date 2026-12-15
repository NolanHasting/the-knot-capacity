'use strict';
// Called by the release workflow after the new Functions are serving.
// Reuse the deployed training path, never replace a matching fit on routine releases.
const {getFirestore}=require('firebase-admin/firestore');
const {VERSION}=require('./seasonal');
const schedule=require('./schedule');
const {trainSeasonalForecast}=require('./index');
async function initializeModel(){
 const project=process.env.GCLOUD_PROJECT;
 const local=project==='demo-knot-launch'&&process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8080';
 const release=project==='theknotcapacity'&&process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REF==='refs/heads/main';
 if(!local&&!release)throw Error('Refusing to initialize a model outside a release or the demo emulator.');
 const doc=getFirestore().doc('system/seasonalModel');
 const prior=(await doc.get()).data();
 if(prior?.scheduleVersion===schedule.VERSION&&prior.seasonal?.version===VERSION){
  console.log('The current forecast model is already installed.');
  return false;
 }
 await trainSeasonalForecast.run({});
 const trained=(await doc.get()).data();
 if(trained?.scheduleVersion!==schedule.VERSION||trained.seasonal?.version!==VERSION){
  throw Error('Training did not install the expected version. Check eligible observations.');
 }
 console.log('Installed forecast model',VERSION,'with',trained.seasonal.recounts,'recounts on',trained.seasonal.days,'days.');
 return true;
}
module.exports={initializeModel};
if(require.main===module)initializeModel().catch(error=>{
 console.error('Release fit failed. Inspect the scheduled training job.',error.code||'Training unavailable');
 process.exitCode=1;
});
