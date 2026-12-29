/* Safari's engine tests (tests/webkit): a set clock, faked weather, and errors kept for the test. Only in the test copy. */
(function(){
  try{ if(!localStorage.getItem('wk:sw')) delete Navigator.prototype.serviceWorker; }catch(e){}
  try{
    var n = localStorage.getItem('wk:now');
    if(n){ var RD=Date, off=+n - RD.now(); 
      var FD=function(){ var a=arguments; if(!(this instanceof FD)) return new RD(RD.now()+off).toString(); return a.length? new (Function.prototype.bind.apply(RD,[null].concat([].slice.call(a)))) : new RD(RD.now()+off); };
      FD.prototype=RD.prototype; FD.now=function(){return RD.now()+off;}; FD.parse=RD.parse; FD.UTC=RD.UTC; window.Date=FD; }
    var w = localStorage.getItem('wk:wx'), f = window.fetch;
    window.fetch=function(u,o){ var s=String(u&&u.url||u); if(s.indexOf('open-meteo')>=0){ return w? Promise.resolve(new Response(w,{status:200,headers:{'content-type':'application/json'}})) : Promise.reject(new TypeError('offline')); } return f.apply(this,arguments); };
  }catch(e){}
  window.__wk=[]; addEventListener('error',function(e){window.__wk.push(e.message||'load error');},true); addEventListener('unhandledrejection',function(e){window.__wk.push('Promise: '+(e.reason&&(e.reason.message||e.reason)));});
})();
