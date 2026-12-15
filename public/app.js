'use strict';
const $=id=>document.getElementById(id);
let busy=false,lastData=null;
function time(s){return s?new Date(s).toLocaleTimeString([],{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}):'—';}
function hourLabel(h){return (h%12||12)+':00 '+(h<12?'AM':'PM');}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const setDayChart=bindChartPoints($('dayChart'),$('daySelection'),$('dayScrubber'),$('dayScrubberLabel'));
async function readView(view,signal){
 const timeout=AbortSignal.timeout(12000);
 const active=signal&&AbortSignal.any?AbortSignal.any([timeout,signal]):signal||timeout;
 if(window.KnotPreview)return window.KnotPreview(view,active);
 const response=await fetch('/api/'+view,{signal:active,headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Unable to load counts');
 const result=await response.json();
 if(result.ok!==true)throw Error('Invalid count data');
 return result;
}
const HEAT_COLORS=[
 '#243e33','#315442','#416945','#53724b',
 '#8fa954','#b0c65f','#d9ce67','#f1ba62',
 '#eda058','#f8895c','#fa755e','#ff695f'
];
function heatColor(value){
 if(!Number.isFinite(value))return '#202020';
 // 12 equally spaced capacity bands; >100 stays in the hottest band.
 return HEAT_COLORS[Math.min(HEAT_COLORS.length-1,Math.max(0,Math.floor(Math.max(0,value)/100*HEAT_COLORS.length)))];
}
function renderHeat(cells){
 const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 const indexed=new Map((cells||[]).map(x=>[x.dayIndex+'-'+x.hour,x]));
 const heatmap=$('heatmap');
 const selected=heatmap.querySelector('.heat-cell[aria-pressed="true"]')?.dataset.key;
 const focused=heatmap.contains(document.activeElement);
 const tabStop=heatmap.querySelector('[tabindex="0"]')?.dataset.key||KnotSchedule.parts(new Date()).dow+'-17';
 let markup='<div class="heat-heading heat-corner" aria-hidden="true"></div>'+
  days.map(d=>'<div class="heat-heading">'+d+'</div>').join('');
 for(let h=7;h<23;h++){
  markup+='<div class="heat-hour">'+esc(hourLabel(h).replace(':00 ',' '))+'</div>';
  for(let d=0;d<7;d++){
   const closed=h>=(d===0||d===6?22:23);
   const v=closed?null:indexed.get(d+'-'+h),recorded=v&&Number.isFinite(v.average);
   const color=recorded?heatColor(v.average):'#202020';
   const label=closed?days[d]+' '+hourLabel(h)+': Closed':recorded?days[d]+' '+hourLabel(h)+': '+v.average+' people on average, '+(v.days||0)+' day'+(v.days===1?'':'s'):'No data for '+days[d]+' '+hourLabel(h);
   const key=d+'-'+h;
   markup+='<button type="button" class="heat-cell'+(closed?' heat-closed':!recorded?' heat-missing':'')+(selected===key?' is-selected':'')+'" style="--heat-color:'+color+
    '" data-key="'+key+'" data-info="'+esc(label)+'" aria-label="'+esc(label)+
    '" tabindex="'+(tabStop===key?0:-1)+'" aria-pressed="'+(selected===key?'true':'false')+'" data-light="'+Boolean(recorded&&v.average>=100/3)+'">'+(closed?'–':recorded?v.average:'')+'</button>';
  }
 }
 heatmap.innerHTML=markup;
 const active=heatmap.querySelector('[tabindex="0"]');
 if(focused)(active||heatmap).focus({preventScroll:true});
 else if(selected){
  const chosen=heatmap.querySelector('[aria-pressed="true"]');
  showHeatDetail(chosen);
 }
}
function showHeatDetail(cell){
 if(cell&&$('heatDetail').textContent!==cell.dataset.info)$('heatDetail').textContent=cell.dataset.info;
}
function setHeatTabStop(cell){
 const previous=$('heatmap').querySelector('[tabindex="0"]');
 if(previous!==cell){
  if(previous)previous.tabIndex=-1;
  cell.tabIndex=0;
 }
}
$('heatmap').addEventListener('click',event=>{
 const cell=event.target.closest('.heat-cell');
 if(!cell)return;
 const selected=$('heatmap').querySelector('[aria-pressed="true"]');
 selected?.classList.remove('is-selected');
 selected?.setAttribute('aria-pressed','false');
 cell.classList.add('is-selected');
 cell.setAttribute('aria-pressed','true');
 setHeatTabStop(cell);
 showHeatDetail(cell);
});
$('heatmap').addEventListener('focusin',event=>{
 const cell=event.target.closest('.heat-cell');
 if(cell){setHeatTabStop(cell);showHeatDetail(cell);}
});
$('heatmap').addEventListener('pointerover',event=>{
 if(event.pointerType==='mouse'||event.pointerType==='pen')showHeatDetail(event.target.closest('.heat-cell'));
});
$('heatmap').addEventListener('keydown',event=>{
 const cell=event.target.closest('.heat-cell');
 const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
 if(!cell||!move)return;
 event.preventDefault();
 if(matchMedia('(min-width:1000px)').matches)move.reverse();
 const [day,hour]=cell.dataset.key.split('-').map(Number);
 $('heatmap').querySelector('[data-key="'+(day+move[0])+'-'+(hour+move[1])+'"]')?.focus();
});
function renderQuieterLater(d){
 const result=window.KnotExperience?.quieterLater(d);
 const clock=m=>{const h=Math.floor(m/60);return (h%12||12)+(m%60?':'+String(m%60).padStart(2,'0'):'')+' '+(h<12?'AM':'PM');};
 const closed=result?.state==='closed',recommended=result?.state==='recommended',now=result?.state==='not_quieter';
 $('bestQuick').textContent=recommended?clock(result.start):now?'Try now':closed?'Closed':result?.state==='no_window'?'No slot':'—';
 $('bestQuickNote').textContent=recommended?result.average+' people on average':now?'No quieter hour expected':closed?'Choose another date':result?.state==='no_window'?'Too close to closing':'No current forecast';
}
const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
function renderCount(value){
 const count=$('count');
 const old=count.textContent,next=String(value);
 if(old===next)return;
 count.getAnimations?.().forEach(animation=>animation.cancel());
 const box=count.parentElement;
 box.querySelector('.count-outgoing')?.remove();
 count.textContent=next;
 if(reduceMotion.matches||document.body.classList.contains('motion-reduced')||!count.animate||!/^[0-9]+$/.test(old)||!/^[0-9]+$/.test(next))return;
 const direction=Number(next)>Number(old)?1:-1;
 const outgoing=document.createElement('span');
 outgoing.className='big count-outgoing';
 outgoing.setAttribute('aria-hidden','true');
 outgoing.textContent=old;
 box.append(outgoing);
 const options={duration:240,easing:'ease-out'};
 count.animate([{transform:`translateY(${direction*36}%)`,opacity:0},{transform:'translateY(0)',opacity:1}],options);
 const animation=outgoing.animate([{transform:'translateY(0)',opacity:1},{transform:`translateY(${direction*-36}%)`,opacity:0}],options);
 animation.finished.then(()=>outgoing.remove(),()=>outgoing.remove());
}
function render(d){
 lastData=d;window.dispatchEvent(new CustomEvent('knot:status',{detail:d}));

 const state=d.dataState||'offline',live=state==='live',delayed=state==='delayed',closed=state==='closed';
 const color=d.count>=76?'#ff897a':d.count>=51?'#ffc263':'#c1f98a';
 const connection=({live:'Live',delayed:'Delayed',closed:'Closed',offline:'Offline'}[state]||'Offline');
 if($('connection').textContent!==connection)$('connection').textContent=connection;$('liveDot').style.background=live?color:delayed?'#ffc65c':closed?'#a0a0a0':'#ff6767';
 $('liveDot').dataset.state=state;
 renderCount(closed||state==='offline'||!Number.isFinite(d.count)?'—':d.count);
 $('status').textContent=live?({GREAT:'Quiet',GOOD:'Moderate',BAD:'Very busy',QUIET:'Quiet',MODERATE:'Moderate',BUSY:'Busy','VERY BUSY':'Very busy','AT CAPACITY':'At capacity'}[d.label]||''):'';
 if(live&&Number.isFinite(d.max)&&d.count>=d.max)$('status').textContent='At capacity';
 $('status').style.color=live?color:delayed?'#ffc65c':'#ff6767';
 $('open').textContent=closed?'Outside gym hours':live?'':delayed?'Last reported count':'Count unavailable';
 const movement=live?(d.trend==='rising'?['↑','Count rising']:d.trend==='falling'?['↓','Count falling']:['→','Steady']):null;
 const settling=live&&d.trendPer30==null&&(d.lastStaffRecount||d.lastInferredRecount)&&Date.parse(d.sourceUpdated)-Date.parse((d.lastStaffRecount||d.lastInferredRecount).timestamp)<10*60000;
 $('trend').textContent=settling?'After recount':live&&d.trendPer30==null?'Checking trend':movement?movement[0]+' '+movement[1]:'';
 $('trend').style.color=live?'#fff':'#aaa';
 $('fill').style.width=closed||state==='offline'||!Number.isFinite(d.percent)?'0%':Math.min(100,d.percent)+'%';$('fill').style.background=color;
 $('capacity').textContent=(live||delayed)&&Number.isFinite(d.max)?'/ '+d.max:'';
 $('updated').textContent=closed?'Check the forecast for another day':d.sourceUpdated&&state!=='offline'?'Updated '+time(d.sourceUpdated)+' ET':'Waiting for a fresh count';
 const change=live?d.reportedChange30:null;
 $('rate').textContent=change&&Number.isFinite(change.change)?(change.change>0?'+':'')+change.change:'—';
 const recountAt=Date.parse((d.lastStaffRecount||d.lastInferredRecount)?.timestamp);
 $('rateNote').textContent=change?(recountAt>Date.parse(change.from)&&recountAt<=Date.parse(change.to)?'Includes a staff recount':'Reported change'):'No recent comparison';
 $('usual').textContent=d.typicalNow==null?'—':d.typicalNow;
 $('usualNote').textContent=live&&Number.isFinite(d.typicalNow)?'':Number.isFinite(d.typicalNow)?'Average reported count':'No past counts';
 const horizon=d.forecast?.horizonMinutes;
 const hour=live&&horizon>60&&d.forecast.points?.find(p=>p.minutes===60);
 $('next').textContent=Number.isFinite(hour?.count)?hour.count:'—';
 $('nextNote').textContent=Number.isFinite(hour?.count)?(Number.isFinite(hour.low)&&Number.isFinite(hour.high)?'Range of '+hour.low+'–'+hour.high:'Expected crowd'):
  live&&Number.isFinite(horizon)&&horizon<=60?'Closing within an hour':'Forecast unavailable';
 
 renderQuieterLater(d);
 window.updateMemberExperience?.(d);
}
function errorState(){
 lastData=null;window.dispatchEvent(new CustomEvent('knot:status',{detail:null}));
 window.updateMemberExperience?.(null);
 $('connection').textContent='Offline';$('liveDot').style.background='#ff6767';
 $('liveDot').dataset.state='offline';
 $('status').textContent='';$('status').style.color='#ff6767';renderCount('—');
 $('open').textContent='Count unavailable';$('trend').textContent='No live trend';$('fill').style.width='0%';
 $('rate').textContent='—';$('rateNote').textContent='Unavailable';$('next').textContent='—';$('usual').textContent='—';$('bestQuick').textContent='Unavailable';$('bestQuickNote').textContent='Unavailable';$('usualNote').textContent='—';$('nextNote').textContent='Unavailable';
 $('updated').textContent='No reading received';$('capacity').textContent='';
 if(!$('heatmap').children.length)renderHeat([]);
}
let weeklyChecked=0,weeklyLoading=false;
async function refreshWeekly(){
 if(weeklyLoading||Date.now()-weeklyChecked<5*60000)return;
 weeklyLoading=true;
 try{
  const data=await readView('weekly');
  if(!Array.isArray(data.heatmap))throw Error('Weekly patterns unavailable');
  renderHeat(data.heatmap);
  weeklyChecked=Date.now();
 }catch{
  if(!$('heatmap').children.length)renderHeat([]);
 }finally{weeklyLoading=false;}
}
async function refresh(){
 refreshWeekly();
 if(busy)return;
 busy=true;$('refresh').setAttribute('aria-disabled','true');
 try{
  let data=await readView('live');
  if(data.dataState==='live'&&(!Number.isFinite(data.count)||!Number.isFinite(Date.parse(data.sourceUpdated))))throw Error('Invalid reading');
  if(data.dataState==='live'){
   const age=Date.now()-Date.parse(data.sourceUpdated);
   if(age>1800000||age< -60000)throw Error('Unreliable timestamp');
   if(age>180000)data={...data,dataState:'delayed',forecast:null,occupancyEstimate:null};
  }
  render(data);
 }catch{
  if(lastData&&Number.isFinite(lastData.count)&&Number.isFinite(Date.parse(lastData.sourceUpdated))&&
   Date.parse(lastData.sourceUpdated)<=Date.now()+60000&&Date.now()-Date.parse(lastData.sourceUpdated)<=30*60000&&KnotSchedule.open(KnotSchedule.parts(new Date()))){
   render({...lastData,dataState:'delayed',forecast:null,occupancyEstimate:{count:lastData.count,basis:'last_reported',experimental:true}});
  }else errorState();
 }finally{busy=false;$('refresh').removeAttribute('aria-disabled');}
}
$('refresh').onclick=()=>{
 const button=$('refresh');
 if(!busy&&!reduceMotion.matches&&!document.body.classList.contains('motion-reduced'))button.firstElementChild.animate([{transform:'rotate(0)'},{transform:'rotate(360deg)'}],{duration:500});
 refresh();
};
document.querySelector('.how').onclick=()=>$('about').open=true;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
refresh();setInterval(()=>{if(!document.hidden)refresh();},30000);
