'use strict';
// Firebase preview channels share the deployed Functions. Evaluate this PR's
// model against the public feed in the browser without touching those Functions.
// Only run in a disposable preview checkout. The production job never runs it.
const fs=require('node:fs');
const S=require('../functions/seasonal'), L=require('../functions/logic');

async function history(day) {
 const response=await fetch('https://climbtheknot.live/api/history?date='+day,
  {signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('History '+day+' returned '+response.status);
 const data=await response.json();
 if(data.date!==day || !Array.isArray(data.points))throw Error('Invalid history');
 return {date:day,points:data.points.map(({timestamp,count})=>({timestamp,count}))};
}
async function build() {
 const now=new Date(), today=L.parts(now).day;
 const queue=[];
 for(let i=1;i<=S.HISTORY;i++){
  const day=new Date(Date.parse(today+'T12:00:00Z')-i*86400000).toISOString().slice(0,10);
  if(day<'2026-11-10')break;
  queue.push(day);
 }
 const days=[];
 async function load(){
  while(queue.length){
   const day=queue.shift();
   try{days.push(await history(day));}
   catch{days.push(await history(day));}
  }
 }
 await Promise.all([load(),load(),load()]);
 const trained=S.train(days,now);
 if(trained.days<3||trained.recounts<6)throw Error('Insufficient history for model preview');
 console.log('Public preview trained on '+trained.days+' days, '+trained.recounts+' inferred recounts through '+days.map(d=>d.date).sort().at(-1));
 // Only pure model modules and aggregate fits. Never bundle server initialization,
 // admin data, raw scans, environment variables or service credentials.
 const files=['schedule','logic','academic','recounts','seasonal','history'];
 const bundle=files.map(key=>{
  const src=fs.readFileSync('functions/'+key+'.js','utf8');
  return "modules['./"+key+"']=(()=>{const module={exports:{}};\n"+src+"\nreturn module.exports;})();";
 }).join('\n');
 const client=fs.readFileSync('scripts/preview-client.js','utf8');
 fs.writeFileSync('public/preview.js',"'use strict';\n(()=>{const modules={},require=id=>modules[id];\n"+
  bundle+'\nconst trained='+JSON.stringify(trained)+';\n'+client+'\n})();');
 const path='public/index.html';
 const html=fs.readFileSync(path,'utf8').replace('index,follow,max-image-preview:large','noindex,nofollow')
  .replace('<script defer src="/app.js">','<script defer src="/preview.js"></script><script defer src="/app.js">');
 fs.writeFileSync(path,html);
 const config=JSON.parse(fs.readFileSync('firebase.json','utf8'));
 config.hosting.headers.push({source:'**',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow'}]});
 fs.writeFileSync('firebase.json',JSON.stringify(config,null,2));
}
build().catch(error=>{console.error(error);process.exitCode=1;});
