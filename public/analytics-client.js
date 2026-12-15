'use strict';
(()=>{
 const el=id=>document.getElementById(id),origin='https://climbtheknot.live/',production=location.origin===origin.slice(0,-1);
 const store={get(k){try{return localStorage.getItem(k);}catch{return null;}},set(k,v){try{localStorage.setItem(k,v);}catch{}},remove(k){try{localStorage.removeItem(k);}catch{}}};
 let session=null,visitor=null,ga=false;
 const viewId=crypto.randomUUID();
 const consent=el('analyticsConsent'),consentKey='knot-analytics-consent',sessionKey='knot-session';
 const gaId=window.KNOT_CONFIG?.ga4;
 // New visitors are measured automatically; retain explicit opt-outs.
 consent.checked=production&&store.get(consentKey)!=='no';
 consent.disabled=!production;
 const params=new URLSearchParams(location.search);
 const source=(params.get('utm_source')||params.get('source')||'').toLowerCase();
 const channel=['share','print','installed','instagram','facebook','reddit','email','qr','social'].includes(source)?source:
  document.referrer&&new URL(document.referrer).origin!==location.origin?'referral':'direct';
 function clearSession(){
  session=null;
  try{sessionStorage.removeItem(sessionKey);}catch{}
 }
 function analyticsStart(){
  if(!production||!consent.checked||visitor)return;
  visitor=store.get('knot-visitor')||crypto.randomUUID();store.set('knot-visitor',visitor);
  try{session=JSON.parse(sessionStorage.getItem(sessionKey)||'null');}catch{}
  if(gaId)window['ga-disable-'+gaId]=false;
  if(!ga&&/^G-[A-Z0-9]+$/.test(gaId||'')){
   ga=true;window.dataLayer=window.dataLayer||[];
   window.gtag=function(){window.dataLayer.push(arguments);};
   window.gtag('js',new Date());
   window.gtag('config',gaId,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
   const script=document.createElement('script');script.async=true;
   script.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(gaId);document.head.append(script);
  }
  window.knotEvent('page_view');
 }
 function sendEvent(event){
  fetch('/api/event',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
   body:JSON.stringify({event,visitor,session:session.id,channel,...(event==='page_view'?{viewId}:{})})}).catch(()=>{});
  if(ga)window.gtag('event',event,{channel,page_location:origin+location.pathname.slice(1),page_referrer:''});
 }
 window.knotEvent=event=>{
  if(!production||!consent.checked||!visitor)return;
  const now=Date.now();
  if(session?.visitor!==visitor||typeof session.id!=='string'||!Number.isFinite(session.at)||now-session.at<0||now-session.at>=1800000){
   session={id:crypto.randomUUID(),visitor,at:now};
  }
  session.at=now;
  try{sessionStorage.setItem(sessionKey,JSON.stringify(session));}catch{}
  const last=store.get('knot-last-visit'),today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
  store.set('knot-last-visit',today);
  sendEvent(event);
  if(last&&last!==today)sendEvent('return_visit');
 };
 function analyticsStop(){
  if(gaId)window['ga-disable-'+gaId]=true;
  visitor=null;clearSession();store.remove('knot-visitor');store.remove('knot-last-visit');
 }
 consent.onchange=()=>{
  store.set(consentKey,consent.checked?'yes':'no');
  if(consent.checked)analyticsStart();
  else analyticsStop();
 };
 window.addEventListener('storage',event=>{
  if(!production||event.key!==consentKey)return;
  consent.checked=event.newValue!=='no';
  if(consent.checked)analyticsStart();
  else analyticsStop();
 });
 analyticsStart();
 window.knotAnalytics={stop:analyticsStop};
})();
