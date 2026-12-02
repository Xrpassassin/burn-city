import {createRequire} from 'node:module';
const req=createRequire(process.cwd()+'/package.json');
const {chromium}=req('playwright');
const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
for(const q of ['aion=0','','aion=0','']){
 const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
 await ctx.addInitScript(()=>{window.__lt=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push([Math.round(e.startTime),Math.round(e.duration)]);}).observe({type:'longtask',buffered:true});}catch{}
  window.__pq={};const iv=setInterval(()=>{const L=document.getElementById('loader');if(!L)return;
  if(!window.__pq.done&&L.classList.contains('done'))window.__pq.done=Math.round(performance.now());
  if(window.__pq.done&&!window.__pq.hidden&&getComputedStyle(L).visibility==='hidden'){window.__pq.hidden=Math.round(performance.now());clearInterval(iv);}},20);});
 const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message.slice(0,200)));
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,160));});
 const t=Date.now();
 await page.goto('http://127.0.0.1:8080/?debug=1&locktest=1&noguide=1&shot=1&weather=clear&'+q,{waitUntil:'domcontentloaded',timeout:45000});
 try{await page.waitForFunction(()=>window.__pq.done,null,{timeout:90000});}catch{}
 try{await page.waitForFunction(()=>window.__pq.hidden,null,{timeout:40000});}catch{}
 const r=await page.evaluate(()=>({pq:window.__pq,tier:window.__city?.TIER,lt:window.__lt.filter(x=>x[1]>250),npc:window.__npcLife?.stats?.(),progs:window.__city?.R?.info?.programs?.length,calls:window.__city?.R?.info?.render?.calls,tris:window.__city?.R?.info?.render?.triangles}));
 console.log('DIAG',q||'default','wall',(Date.now()-t)/1e3,'gap',r.pq.hidden-r.pq.done,JSON.stringify(r));
 console.log('DIAG errs',JSON.stringify(errs.slice(0,15)));
 await ctx.close();
}
await browser.close();
