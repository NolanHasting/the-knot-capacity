'use strict';
(()=>{
 const el=id=>document.getElementById(id),origin='https://climbtheknot.live/',production=location.origin===origin.slice(0,-1);
 const store={get(k){try{return localStorage.getItem(k);}catch{return null;}},set(k,v){try{localStorage.setItem(k,v);}catch{}},remove(k){try{localStorage.removeItem(k);}catch{}}};
 let messageTimer;
 function msg(text,url){
  const notice=el('toolStatus');
  notice.textContent=text;
  if(url){
   const anchor=document.createElement('a');anchor.href=url;anchor.textContent=url;
   notice.append(' ',anchor);
  }
  notice.hidden=false;clearTimeout(messageTimer);
  if(!url)messageTimer=setTimeout(()=>notice.hidden=true,6000);
 }
 let snapshot=null;
 const motion=el('motionPreference'),motionKey='knot-reduce-motion';
 motion.checked=store.get(motionKey)==='yes';
 document.body.classList.toggle('motion-reduced',motion.checked);
 motion.addEventListener('change',()=>{
  store.set(motionKey,motion.checked?'yes':'no');
  document.body.classList.toggle('motion-reduced',motion.checked);
 });
 el('resetLocal').onclick=()=>{
  window.knotAnalytics.stop();
  for(const key of ['knot-climb-preferences',motionKey,'knot-alert','knot-feedback-token','knot-alert-at'])store.remove(key);
  location.reload();
 };
 if('serviceWorker'in navigator&&production)navigator.serviceWorker.register('/sw.js').catch(()=>{});

 const link=production?origin+'?utm_source=share':location.origin+'/';
 const timestamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
 function usable(d){return d&&['live','delayed'].includes(d.dataState)&&Number.isFinite(d.count)&&Number.isFinite(Date.parse(d.sourceUpdated));}
 function buildImage(d){
  const c=document.createElement('canvas');c.width=900;c.height=720;const x=c.getContext('2d');
  x.fillStyle='#111613';x.fillRect(0,0,900,720);
  const write=(s,y,size,color='#e9eee9',weight=500)=>{x.fillStyle=color;x.font=weight+' '+size+'px system-ui';x.fillText(s,56,y);};
  const stamp=timestamp.format(new Date(d.sourceUpdated));
  write('THE KNOT',88,40,'#fff',750);write('REPORTED COUNT',156,30,'#afbdb1');
  write(String(d.count),388,230,'#fff',750);
  write(d.dataState==='live'?String(d.label||''): 'LAST KNOWN COUNT',470,40,d.dataState==='live'?(d.color||'#9fd39b'):'#f0c468',650);
  write('Recorded '+stamp,540,28,'#bfc9bf');x.fillStyle='#353e36';x.fillRect(56,578,788,2);
  write('climbtheknot.live',640,36,'#fff',650);write('Independent tracker · snapshot',684,24,'#bfc9bf');
  return new Promise(resolve=>c.toBlob(resolve,'image/png'));
 }
 let snapshotVersion=0;
 window.addEventListener('knot:status',e=>{
  const reading=e.detail,version=++snapshotVersion;
  snapshot=null;
  if(!usable(reading)||!production)return;
  buildImage(reading).then(blob=>{
   if(blob&&version===snapshotVersion)snapshot={blob,reading};
  }).catch(()=>{});
 });
 function download(blob){
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='knot-conditions.png';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function share(){
  // Use a finished image so the first share or clipboard call runs directly
  // in the tap handler, including on Safari. Share the link if it isn't ready.
  const img=snapshot,reading=img?.reading;
  const text=reading?'The Knot: '+reading.count+' people reported · '+timestamp.format(new Date(reading.sourceUpdated)):
   'Check the crowd at The Knot';
  const payload={title:'Knot Capacity',text,url:link};
  window.knotEvent('share_initiated');
  try{
   if(img&&navigator.share&&navigator.canShare&&typeof File==='function'){
    const files=[new File([img.blob],'knot-conditions.png',{type:'image/png'})];
    if(navigator.canShare({...payload,files})){
     await navigator.share({...payload,files});
     msg('Conditions shared.');
     return;
    }
   }
   if(img&&navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){
    await navigator.clipboard.write([new ClipboardItem({
     'image/png':img.blob,'text/plain':new Blob([text+' · '+link],{type:'text/plain'})
    })]);
    msg('Image and link copied.');
    return;
   }
   if(navigator.share){
    await navigator.share(payload);
    if(img)download(img.blob);
    msg(img?'Link shared and image downloaded.':'Link shared.');
    return;
   }
   if(navigator.clipboard?.writeText){
    await navigator.clipboard.writeText(link);
    if(img)download(img.blob);
    msg(img?'Link copied and image downloaded.':'Link copied.');
    return;
   }
  }catch(error){if(error.name==='AbortError')return;}
  if(img)download(img.blob);
  msg(img?'Image downloaded. Share this link.':'Share this link.',link);
 }
 el('shareConditions').onclick=share;
 el('widgetGuide').addEventListener('click',()=>window.knotEvent('widget_guide_opened'));
 const navigation=[...document.querySelectorAll('.launch-nav a[href^="#"]')];
 function selectSection(hash){
  if(!['#now','#weekly','#best','#patterns'].includes(hash))hash='#now';
  for(const anchor of navigation){
   if(anchor.hash===hash)anchor.setAttribute('aria-current','location');
   else anchor.removeAttribute('aria-current');
  }
 }
 for(const anchor of navigation)anchor.addEventListener('click',()=>{
  selectSection(anchor.hash);
  window.knotEvent(anchor.hasAttribute('data-plan')?'plan_view':anchor.hasAttribute('data-trends')?'trends_view':'navigation');
 });
 window.addEventListener('hashchange',()=>selectSection(location.hash||'#now'));
 selectSection(location.hash||'#now');
 let pending=false;
 const trackScroll=()=>{
  pending=false;
  const edge=window.innerHeight*.32;
  const active=navigation.map(a=>el(a.hash.slice(1))).filter(n=>n.getBoundingClientRect().top<=edge).at(-1);
  if(active)selectSection('#'+active.id);
 };
 window.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(trackScroll);}},{passive:true});
 el('heatmap').addEventListener('click',()=>window.knotEvent('heatmap_interaction'));
})();
