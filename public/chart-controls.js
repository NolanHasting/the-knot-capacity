'use strict';

function bindChartPoints(chart, detail, scrubber, label){
 const instructions=detail.textContent;
 const namespace='http://www.w3.org/2000/svg';
 let selected=null,points=[],guide;
 function show(index){
  const point=points[index];
  if(!point)return;
  selected={time:Number(point.dataset.time),kind:point.dataset.kind};
  scrubber.value=String(index);
  scrubber.setAttribute('aria-valuetext',point.dataset.info);
  if(detail.textContent!==point.dataset.info)detail.textContent=point.dataset.info;
  guide.setAttribute('cx',point.getAttribute('cx'));
  guide.setAttribute('cy',point.getAttribute('cy'));
  guide.removeAttribute('visibility');
 }
 scrubber.addEventListener('input',()=>show(Number(scrubber.value)));
 chart.addEventListener('click',event=>{
  if(!points.length)return;
  const point=event.target.closest?.('.chart-point');
  if(point){show(points.indexOf(point));return;}
  const transform=chart.getScreenCTM();
  if(!transform)return;
  const click=chart.createSVGPoint();
  click.x=event.clientX;click.y=event.clientY;
  const x=click.matrixTransform(transform.inverse()).x;
  const closest=points.reduce((best,p,i)=>Math.abs(Number(p.getAttribute('cx'))-x)<
   Math.abs(Number(points[best].getAttribute('cx'))-x)?i:best,0);
  show(closest);
 });
 return (markup,{reset=false}={})=>{
  if(reset)selected=null;
  chart.innerHTML=markup;
  points=[...chart.querySelectorAll('.chart-point')].sort((a,b)=>Number(a.dataset.time)-Number(b.dataset.time));
  label.hidden=!points.length;
  scrubber.disabled=points.length<2;
  if(!points.length){detail.textContent=instructions;return;}
  scrubber.max=String(points.length-1);
  guide=document.createElementNS(namespace,'circle');
  for(const [key,value] of Object.entries({r:5,fill:'#111',stroke:'#fff','stroke-width':2,'pointer-events':'none','aria-hidden':'true',visibility:'hidden'}))guide.setAttribute(key,value);
  chart.append(guide);
  const exact=selected?points.findIndex(p=>Number(p.dataset.time)===selected.time&&p.dataset.kind===selected.kind):-1;
  if(exact>=0){show(exact);return;}
  if(selected){
   const time=selected.time;
   show(points.reduce((best,p,i)=>Math.abs(Number(p.dataset.time)-time)<Math.abs(Number(points[best].dataset.time)-time)?i:best,0));
   return;
  }
  const initial=points.findIndex(p=>p.dataset.kind==='now');
  const index=initial<0?0:initial;
  scrubber.value=String(index);
  scrubber.setAttribute('aria-valuetext',points[index].dataset.info);
  if(detail.textContent!==instructions)detail.textContent=instructions;
 };
}
