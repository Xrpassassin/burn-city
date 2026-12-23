// Real city render and input regression for the opt-in art preview. Static, offline snapshot: no live sockets/API.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin;
const shots=process.env.EMBER_VISTA_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const closeOnly=process.env.EMBER_VISTA_VIEW==='close';
const views=closeOnly?[['close',{width:900,height:650},false,'-48,15,-133,0,32,-175']]:[
 ['desktop',{width:1024,height:680},false,'-112,69,-85,20,46,-145'],
 ['phone',{width:390,height:844},true,'-112,69,-85,0,43,-175']];
function worldSignature(){
 const c=window.__city;
 const points=v=>v.toArray().map(x=>+x.toFixed(6));
 return {towers:window.__towerShapes(),tokens:c.E.nodes.map(n=>[n.name,n.tvl,n.mc,n.price_xrp,n.pro24h,n.vol24h,n.holders,n.active,n.lockedShare,n.h,n.w,n.tier,points(n.pos)]),
   streets:c.streets.map(s=>[s.type,s.tag||null,s.c?points(s.c):points(s.a),s.c?s.r:points(s.b)]),
   pools:c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.r,points(b.curve.getPoint(0)),points(b.curve.getPoint(.5)),points(b.curve.getPoint(1))]),
   weather:document.getElementById('weather').value,day:c.U.day.value};
}
function frameStats(){return new Promise(resolve=>{
 const city=window.__city,hook=window.__preRender||(window.__preRender=[]),d=[];let prev=performance.now();
 const sample=()=>{const now=performance.now();d.push(now-prev);prev=now;if(d.length===25){hook.splice(hook.indexOf(sample),1);resolve({d:d.slice(7),render:{...window.__info},memory:{...city.R.info.memory},programs:city.R.info.programs.length});}};hook.push(sample);
});}
try {for(const [label,viewport,mobile,cam] of views){
 let previous;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  try {
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   const page=await ctx.newPage(),faults=[];
   page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
   const q=new URLSearchParams({q:closeOnly?'medium':'low',synccompile:'1',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',shadercheck:'1',weather:'clear',tod:'.32',cam});
   if(enabled)q.set('embervista','1');await page.goto(base+'/?'+q,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__traffic?.ready&&window.__cityLife?.ready&&window.__info?.calls>0&&window.__city.U.day.value===.32,null,{timeout:120000});
   const art=await page.evaluate(()=>{
    const c=window.__city,cores=[],variants=new Set();
    for(const n of c.E.nodes){const materials=[];n.group?.traverse(o=>{const m=o.material;if(m?.uniforms?.uEmberCore){materials.push(m);variants.add(Object.hasOwn(m.defines,'EMBER_VISTA'));}});if(materials.some(m=>m.uniforms.uEmberCore.value===1))cores.push(n.name);}
    return {strength:c.U.emberVista.value,cores:cores.sort(),variants:[...variants],camera:c.C.position.toArray(),target:c.orbit.target.toArray(),fog:c.S.fog.density,passCount:c.comp.passes.length,lights:c.S.children.filter(x=>x.isLight).length};
   });
   assert.equal(art.strength,enabled?1:0);assert.ok(art.variants.length>0,'tower shader not found');assert.deepEqual(art.variants,[enabled]);
   assert.deepEqual(art.cores,enabled?['BURN','XRPyro']:[]);
   const signature=await page.evaluate(worldSignature);
   let settled=true;
   try{await page.waitForFunction(()=>[window.__buildings2,window.__cityProps,window.__cityCitizens].every(x=>x?.ready||x?.error),null,{timeout:60000});}
   catch{settled=false;} // art correctness still runs even if an unrelated lazy asset is slow
   const metrics=await page.evaluate(frameStats);
   if(previous){assert.deepEqual(signature,previous.signature,'art pass may not alter token metrics, district placement, AMM or road geometry');
    for(const k of ['camera','target','fog','passCount','lights'])assert.deepEqual(art[k],previous.art[k],k+' changed');
   }else previous={signature,art};
   console.log(JSON.stringify({label,enabled,art,settled,frameMedianMs:median(metrics.d),frameMs:metrics.d,draw:metrics.render,objects:metrics.memory,programs:metrics.programs}));
   if(shots)await page.screenshot({path:`${shots}/${label}-${enabled?'after':'before'}.png`});
   if(enabled){
    // The existing time slider must take the preview in and out of twilight, never force time/weather.
    await page.evaluate(()=>{document.getElementById('tod').value='1'});
    await page.waitForFunction(()=>window.__city.U.day.value===1&&window.__city.U.emberVista.value===0);
    await page.evaluate(()=>{document.getElementById('tod').value='.32';window.__setBurnMode('explore');});
    await page.waitForFunction(()=>window.__burnMode()==='explore'&&window.__city.U.emberVista.value===1&&!window.__exploreLock?.());
    const start=await page.evaluate(()=>window.__city.P.pos.toArray());
    if(mobile){
     const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=viewport.width&&joy.y+joy.height<=viewport.height,'mobile joystick offscreen');
     const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id=== 'joy',{x:joy.x+joy.width/2,y:joy.y+joy.height/2});assert.ok(hit,'mobile joystick covered');
     const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}
     finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
     await page.waitForFunction(()=>window.__city.input.joy.x===0&&window.__city.input.joy.y===0);
    }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}finally{await page.keyboard.up('KeyW');}}
    const end=await page.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(end[0]-start[0],end[2]-start[2])>1.25);
    console.log('native walk', label, start,end);
   }
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 }
}}finally{await browser.close()}
