import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const start='/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&mode=explore&pos=0,-269,0&traffictest';
try {
 for(const touch of [false,true]){
  const context=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1000,height:720},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await context.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  try{
   await page.goto(base+start+'&city-roads=preview',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__traffic?.ready&&window.__apDeck,null,{timeout:100000});
   const state=await page.evaluate(()=>{
    const c=window.__city,st=c.streets,airport=st.find(s=>s.tag==='airport-approach');
    const sim=window.__traffic.sim(),g=sim.G,hub=st.find(s=>s.type==='ring'&&s.r===62&&s.c===c.N.XRP.pos);
    const nodesFrom=(street)=>{
     const stack=g.lanes.filter(l=>l.kind==='road'&&l.street===street),seen=new Set(stack),ids=new Set();
     while(stack.length){const lane=stack.pop();if(lane.kind==='road')ids.add(lane.street);
      for(const next of lane.outs)if(!seen.has(next)){seen.add(next);stack.push(next);}
     }
     return ids;
    };
    const hubDrain=nodesFrom(st.indexOf(hub)), airportDrain=nodesFrom(st.indexOf(airport));
    return {roads:st.length,districtLinks:st.filter(r=>r.tag==='district-access').length,
     airport:airport&&[airport.a.x,airport.a.z,airport.b.x,airport.b.z],
     unreachable:st.filter((s,i)=>s.type==='ring'&&!hubDrain.has(i)).length,
     airportReach:hubDrain.has(st.indexOf(airport)),airportExit:airportDrain.has(st.indexOf(hub)),
     paved:window.__onRoad(0,-335)&&window.__onRoad(0,-280)&&window.__apDeck(1,-340)>.01,
     mouths:window.__roadJ.filter(j=>j.line===airport).length,
     airportSignal:window.__cityLife.signals.some(j=>j.s.includes(airport)),
     blockers:c.colliders.filter(o=>o.h>1&&o.r>1&&o.z>-331&&o.z<-223&&Math.abs(o.x)<o.r+2.4).length};
   });
   assert.ok(state.districtLinks>=8,JSON.stringify(state));
   assert.equal(state.unreachable,0,JSON.stringify(state));
   assert.deepEqual(state.airport.slice(0,3),[0,-335,0]);
   assert.ok(state.airportReach&&state.airportExit&&state.paved&&state.airportSignal);
   assert.equal(state.mouths,1);
   assert.equal(state.blockers,0);
   assert.deepEqual(errors,[]);
   console.log(touch?'phone viewport':'desktop',JSON.stringify(state));
  }finally{await context.close();}
 }
}finally{await browser.close();}
