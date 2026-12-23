// Static actual city renderer/inputs. Paired camera and exact deck/geometry signature; no live APIs.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shots=process.env.HARBOR_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
try{
for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
 let prior;
 for(const enabled of [false,true]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;}});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.32&embervista=1&emberfurniture=1&emberharbor='+(enabled?1:0),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__fishWorld&&window.__boatWorld&&window.__cityProps?.ready&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   const state=await page.evaluate(touch=>{
    const c=window.__city,d=window.__fishWorld.dock;
    const point=p=>[p.x,p.y??0,p.z].map(v=>+v.toFixed(6));
    const meshes=['city-fishing-pier','city-motorboat-pier'].map(name=>{
      const mesh=c.S.getObjectByName(name),g=mesh.geometry,attrs=g.attributes;
      return {name,pos:point(mesh.position),rotation:mesh.rotation.y,position:[...attrs.position.array],normal:[...attrs.normal.array],uv:[...attrs.uv.array],index:[...g.index.array],hasColor:!!attrs.color,material:mesh.material.color.getHex(),colors:attrs.color?[...new Set(attrs.color.array)].length:0,bytes:attrs.color?.array.byteLength||0,vertexColors:mesh.material.vertexColors,triangles:g.index.count/3};
    });
    // The lazy dock/barge builders may register in either order; support is
    // the highest reachable floor, so compare every deck in canonical order.
    const decks=window.__decks.map(({base,dir,side,...r})=>({base:point(base),dir:point(dir),side:point(side),...r})).sort((a,b)=>a.base[0]-b.base[0]||a.base[2]-b.base[2]||a.h-b.h);
    const samples=[];for(const dock of [d,window.__boatWorld.privateDock])for(let z=-2;z<=22;z+=2)for(const x of [-2.1,0,2.1,3]){const p=dock.base.clone().addScaledVector(dock.dir,z).addScaledVector(dock.side,x);samples.push(window.__deckAt(p.x,p.z,99)??null);}
    const target=d.base.clone().addScaledVector(d.dir,8).setY(1.2),camera=d.base.clone().addScaledVector(d.dir,-2).addScaledVector(d.side,touch?6:8).setY(touch?6:7);
    c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(camera);c.orbit.update();c.C.updateMatrixWorld(true);
    return {meshes,decks,samples,camera:point(c.C.position),target:point(c.orbit.target)};
   },touch);
   assert.ok(state.meshes.every(m=>m.hasColor===enabled&&m.vertexColors===enabled));
   if(enabled)assert.ok(state.meshes.every(m=>m.colors>10&&m.material===0xffffff&&m.bytes<20000));
   const signature={...state,meshes:state.meshes.map(({hasColor,colors,material,vertexColors,bytes,...m})=>m)};
   if(prior)assert.deepEqual(signature,prior,'identical pier geometry, transforms and deck support');prior=signature;
   const stats=await page.evaluate(()=>new Promise(resolve=>{const hook=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();
      const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===16){hook.splice(hook.indexOf(sample),1);resolve({ms:ms.slice(5),render:{...window.__info},memory:{...window.__city.R.info.memory}})}};
      hook.push(sample);
   }));
   if(shots)await page.screenshot({path:shots+'/'+label+'-'+(enabled?'after':'before')+'.png'});
   console.log(JSON.stringify({label,enabled,meshes:state.meshes.map(({name,colors,bytes,triangles})=>({name,colors,bytes,triangles})),deckSamples:state.samples.length,frameMedianMs:median(stats.ms),render:stats.render,memory:stats.memory}));
   if(enabled){
    // Native dock walking, Cast interaction and boat boarding/exit. Test-only positioning at the existing access point.
    await page.evaluate(()=>{const {base,dir}=window.__fishWorld.dock;let p=base.clone().addScaledVector(dir,8);if(!window.__walkTo(p.x,p.z,{x:p.x+dir.x*10,z:p.z+dir.z*10}))throw Error('dock start failed')});
    await page.waitForFunction(()=>window.__city.P.onGround&&window.__burnMode()==='explore'&&!window.__exploreLock?.());
    const start=await page.evaluate(()=>window.__city.P.pos.toArray());
    if(touch){
     const joy=await page.locator('#joy').boundingBox();assert.ok(joy&&joy.x>=0&&joy.y>=0&&joy.x+joy.width<=width&&joy.y+joy.height<=height);
     const cdp=await ctx.newCDPSession(page),x=joy.x+joy.width/2,y=joy.y+joy.height/2;
     assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.1,start,{timeout:30000});}finally{await page.keyboard.up('KeyW')}}
    await page.waitForFunction(()=>window.__city.P.pos.y>1.05&&window.__city.P.pos.y<1.35);
    await page.evaluate(()=>{const {tip,dir}=window.__fishWorld.dock;if(!window.__walkTo(tip.x,tip.z,{x:tip.x+dir.x*20,z:tip.z+dir.z*20}))throw Error('dock tip spawn failed')});
    const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});if(touch)await fish.tap();else await fish.click();
    const aim=page.locator('#fGo');await aim.waitFor({timeout:12000});if(touch)await aim.tap();else await aim.click();
    const hook=page.getByRole('button',{name:'Hook it!'});await hook.waitFor({timeout:14000});if(touch)await hook.tap();else await hook.click();
    const cancel=page.getByRole('button',{name:'Stop fishing'});await cancel.waitFor({timeout:12000});if(touch)await cancel.tap();else await cancel.click();await cancel.waitFor({state:'hidden'});
    await page.evaluate(()=>{const {base,dir}=window.__boatWorld.privateDock,p=base.clone().addScaledVector(dir,6.5);if(!window.__walkTo(p.x,p.z,{x:p.x+dir.x*10,z:p.z+dir.z*10}))throw Error('boat access failed')});
    const board=page.getByRole('button',{name:/Board boat/});await board.waitFor({timeout:15000});if(touch)await board.tap();else await board.click();
    await page.waitForFunction(()=>window.__boat.active===true);const exit=page.getByRole('button',{name:/Exit boat/});await exit.waitFor();if(touch)await exit.tap();else await exit.click();
    await page.waitForFunction(()=>!window.__boat.active);console.log('native deck, Cast, boat board and exit',label);
   }
   assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
 }
}
}finally{await browser.close()}
