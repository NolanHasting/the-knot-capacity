'use strict';

// A single plot and one keyboard control for live, historical and future days.
// All geometry is in local minutes, including days with exceptional gym hours.
function bindChartPoints(chart, detail, scrubber, label) {
 const clock=m=>(Math.floor(m/60)%12 || 12)+(m%60?':'+String(m%60).padStart(2,'0'):'')+(m<720?' AM':' PM');
 const small=matchMedia('(max-width: 600px)');
 let points=[],guide,cursor,session,picked=null,last=null,scale,baseline;
 function nearest(m) {
  return points.reduce((best,p,i)=>Math.abs(p.m-m)<Math.abs(points[best].m-m)?i:best,0);
 }
 function show(i,manual=true) {
  const p=points[i];
  if(!p)return;
  const kind=p.close?'scheduled close':p.kind==='forecast'?'forecast':p.kind==='now'?'reported now':p.recount?'staff recount':'reported';
  const info=clock(p.m)+' · '+(p.close?'':p.count+' ')+kind+
   (p.kind==='forecast'&&!p.close&&Number.isFinite(p.low)&&Number.isFinite(p.high)?' · '+p.low+'–'+p.high:'');
  guide.style.visibility=cursor.style.visibility=manual||picked!=null?'visible':'hidden';
  if(manual){picked=p.m;session.setAttribute('visibility','hidden');}
  scrubber.value=String(i);
  scrubber.setAttribute('aria-valuetext',info);
  if(detail.textContent!==info)detail.textContent=info;
  detail.dataset.type=p.kind;
  guide.setAttribute('x1',p.x);guide.setAttribute('x2',p.x);
  cursor.setAttribute('cx',p.x);cursor.setAttribute('cy',p.y);
  cursor.setAttribute('stroke',p.kind==='forecast'?'var(--sun)':p.recount?'var(--coral)':'var(--lime)');
 }
 function inspect(e) {
  const transform=chart.getScreenCTM();
  if(!points.length||!transform)return;
  const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
  const i=points.reduce((best,p,i)=>Math.abs(p.x-local.x)<Math.abs(points[best].x-local.x)?i:best,0);
  show(i);
 }
 chart.addEventListener('pointerdown',inspect);
 chart.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'||e.buttons)inspect(e);
 });
 chart.addEventListener('click',inspect);
 scrubber.addEventListener('input',()=>show(+scrubber.value));
 window.addEventListener('knot:session',({detail:w})=>{
  if(!points.length)return;
  show(nearest(w.start));
  session.setAttribute('x',scale(w.start));
  session.setAttribute('width',scale(w.end)-scale(w.start));
  session.removeAttribute('visibility');
  detail.textContent=clock(w.start)+'–'+clock(w.end)+' · '+w.average+' avg · '+w.peak+' peak';
  $('weekly').focus({preventScroll:true});
  $('weekly').scrollIntoView({block:'nearest'});
 });
 function clear(message='') {
  points=[];picked=null;last=null;label.hidden=true;
  chart.setAttribute('viewBox','0 0 360 120');
  chart.innerHTML='<text x="180" y="62" text-anchor="middle" class="empty"></text>';
  chart.firstChild.textContent=message;
  chart.setAttribute('aria-label',message);
  $('dayNote').textContent='';detail.textContent='';
  for(const key of document.querySelectorAll('[data-series]'))key.hidden=true;
 }
 function draw({date,hours,reports=[],forecasts=[],recounts=[],nowMinute=null}) {
  if(last?.date!==date)picked=null;
  last={date,hours,reports,forecasts,recounts,nowMinute};
  const mobile=small.matches || chart.clientWidth<470;
  const width=mobile?350:655, height=mobile?207:254;
  chart.setAttribute('viewBox','0 0 '+width+' '+height);
  const [open,close]=hours.map(h=>60*h);
  const left=32,right=width-10,top=19,bottom=height-28;
  const timeline=new Map();
  for(const p of reports)if(Number.isFinite(p.count)&&p.m>=open&&p.m<close)timeline.set(p.m,{...p,kind:p.m===nowMinute?'now':'reported'});
  for(const p of recounts){
   const report=timeline.get(p.m);
   if(report)report.recount=true;
  }
  for(const p of forecasts)if(Number.isFinite(p.count)&&p.m>=open&&p.m<=close&&!timeline.has(p.m))timeline.set(p.m,{...p,close:p.m===close,kind:'forecast'});
  const all=[...timeline.values()].sort((a,b)=>a.m-b.m);
  if(!all.length||close<=open){clear('No counts available for this date.');return;}
  const max=Math.max(...all.map(p=>Math.max(p.count,Number.isFinite(p.high)?p.high:0)));
  const step=max<=100?25:Math.ceil(max/40)*10;
  const ceiling=step*4;
  scale=m=>left+(m-open)/(close-open)*(right-left);
  baseline=bottom;
  const y=v=>bottom-(bottom-top)*v/ceiling;
  for(const p of all){p.x=Number(scale(p.m).toFixed(2));p.y=Number(y(p.count).toFixed(2));}
  chart.setAttribute('aria-label','Crowd on '+date+' from '+clock(open)+' to '+clock(close)+'. Use the timeline slider for individual counts.');
  let html='<defs><linearGradient id="forecastBand"><stop stop-color="#f0c468" stop-opacity=".08"/><stop offset="1" stop-color="#f0c468" stop-opacity=".3"/></linearGradient></defs>';
  for(let v=0;v<=ceiling;v+=step){
   html+='<path class="grid" d="M'+left+' '+y(v)+'H'+right+'"/><text x="'+(left-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+v+'</text>';
  }
  const stride=Math.ceil((close-open)/(mobile?4:6)/60)*60;
  for(let m=open;m<=close;m=Math.min(close,m+stride)){
   if(m===open||m===close||(close-m>=stride*.75&&m-open>=stride*.75)){
    html+='<text x="'+scale(m)+'" y="'+(bottom+22)+'" text-anchor="'+(m===open?'start':m===close?'end':'middle')+'">'+clock(m)+'</text>';
   }
   if(m===close)break;
  }
  const reported=all.filter(p=>p.kind!=='forecast'), forecast=all.filter(p=>p.kind==='forecast');
  const live=reported.find(p=>p.kind==='now');
  const line=run=>run.map(p=>p.x+' '+p.y).join(' L');
  function runs(values,gap){
   const groups=[];
   for(const p of values){
    if(!groups.length || p.m-groups.at(-1).at(-1).m>gap)groups.push([]);
    groups.at(-1).push(p);
   }
   return groups;
  }
  html+='<rect id="sessionHighlight" y="'+top+'" height="'+(bottom-top)+'" fill="var(--sun)" opacity=".13" visibility="hidden"/>';
  for(const run of runs(reported,10)){
   if(run.length===1){html+='<circle cx="'+run[0].x+'" cy="'+run[0].y+'" r="3" fill="var(--lime)"/>';continue;}
   const path='M'+line(run);
   html+='<path class="series actual" d="'+path+'"/>';
  }
  let hasRange=false;
  const future=live?[{...live,high:live.count,low:live.count},...forecast]:forecast;
  for(const run of runs(future,16)){
   if(run.length===1){if(run[0]!==future[0]||!live)html+='<circle cx="'+run[0].x+'" cy="'+run[0].y+'" r="3" fill="var(--sun)"/>';continue;}
   if(run.every(p=>Number.isFinite(p.low)&&Number.isFinite(p.high))){
    const upper=run.map(p=>p.x+' '+y(p.high).toFixed(1)),lower=run.slice().reverse().map(p=>p.x+' '+y(p.low).toFixed(1));
    html+='<path fill="url(#forecastBand)" d="M'+[...upper,...lower].join(' L')+'Z"/>';
    hasRange=true;
   }
   html+='<path class="series projected" d="M'+line(run)+'"/>';
  }
  for(const p of reported.filter(p=>p.recount)){
   html+='<path class="recount-mark" d="M'+p.x+' '+(p.y-4.7)+'l4.7 4.7 -4.7 4.7 -4.7 -4.7Z"/>';
  }
  if(live){
   html+='<path d="M'+live.x+' '+top+'V'+bottom+'" stroke="#999" stroke-dasharray="3 6"/>'+
    '<text x="'+clamp(live.x,left+16,right-16)+'" y="12" class="now-text" text-anchor="middle">NOW</text>'+
    '<circle class="now-pulse" cx="'+live.x+'" cy="'+live.y+'" r="5" fill="var(--lime)"/>'+
    '<circle cx="'+live.x+'" cy="'+live.y+'" r="4" fill="var(--lime)" stroke="#000"/>';
  }
  chart.innerHTML=html+'<line id="guide" y1="'+top+'" y2="'+baseline+'"/><circle id="cursor" r="5"/>';
  guide=$('guide');cursor=$('cursor');session=$('sessionHighlight');
  const visible={reported:reported.length,forecast:forecast.length,range:hasRange,recounts:reported.some(p=>p.recount)};
  for(const key of document.querySelectorAll('[data-series]'))key.hidden=!visible[key.dataset.series];
  points=all;
  label.hidden=false;
  scrubber.max=String(points.length-1);scrubber.disabled=points.length<2;
  show(picked===null?(live?points.indexOf(live):0):nearest(picked),false);
  $('dayNote').textContent=mobile?'Drag to explore':'Hover or use arrow keys';
 }
 function clamp(x,lo,hi){return Math.min(hi,Math.max(lo,x));}
 let compact;
 new ResizeObserver(()=>{
  const next=small.matches || chart.clientWidth<470;
  if(compact!==next&&last)draw(last);
  compact=next;
 }).observe(chart);
 return {draw,clear};
}
