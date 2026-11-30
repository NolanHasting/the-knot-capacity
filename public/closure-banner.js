'use strict';
(function(){
 function render(){
  const banner=document.getElementById('closureBanner');
  if(!banner)return;
  const message=KnotSchedule.notice(KnotSchedule.parts(new Date()));
  banner.textContent=message||'';banner.hidden=!message;
 }
 render();setInterval(render,1000);
 document.addEventListener('visibilitychange',render);
})();
