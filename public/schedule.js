'use strict';
// Canonical holiday calendar. public/schedule.js is an identical browser copy.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.KnotSchedule=api;})(globalThis,function(){
 const VERSION='holiday-2026-2027-v1',TZ='America/New_York';
 const HOURS={0:[7,22],1:[7,23],2:[7,23],3:[7,23],4:[7,23],5:[7,23],6:[7,22]};
 const exceptions={
  '2026-11-26':{hours:[0,0],reason:'Thanksgiving'},
  '2026-12-16':{hours:[7,17],reason:'Staff holiday party'},
  '2026-12-17':{hours:[10,17],reason:'Staff holiday party'},
  '2026-12-24':{hours:[7,17],reason:'Christmas Eve'},
  '2026-12-25':{hours:[0,0],reason:'Christmas Day'},
  '2026-12-31':{hours:[7,17],reason:'New Year’s Eve'},
  '2027-01-01':{hours:[12,22],reason:'New Year’s Day'},
  '2027-01-10':{hours:[7,17],reason:'Staff meeting'}
 };
 const formatter=new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function parts(date){
  const o=Object.fromEntries(formatter.formatToParts(date).map(x=>[x.type,x.value]));
  return {day:`${o.year}-${o.month}-${o.day}`,dow:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(o.weekday),hour:+o.hour,minute:+o.minute};
 }
 function schedule(p){
  if(exceptions[p.day])return exceptions[p.day];
  if(p.day>='2026-12-07'&&p.day<'2027-01-11')return {hours:[7,22],reason:'Holiday hours'};
  return {hours:HOURS[p.dow],reason:null};
 }
 function open(p){const [a,b]=schedule(p).hours;return p.hour>=a&&p.hour<b;}
 function allowed(timestamp){const date=new Date(timestamp);return Number.isFinite(date.getTime())&&open(parts(date));}
 function notice(p){
  const s=schedule(p),[a,b]=s.hours;
  if(!s.reason||open(p))return null;
  if(a===b)return `Gym closed today · ${s.reason}`;
  // Show the banner for the exceptional closure, not ordinary overnight hours.
  if(p.hour>=HOURS[p.dow][0]&&p.hour<a)return `Gym closed · ${s.reason}. Opens at ${a===12?'12 PM':a+' AM'} today.`;
  if(p.hour>=b)return `Gym closed · ${s.reason}. Closed at ${b>12?b-12:b} PM today.`;
  return null;
 }
 return {VERSION,TZ,HOURS,parts,schedule,open,allowed,notice};
});
