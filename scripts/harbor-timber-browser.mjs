// Static actual city renderer/inputs. Paired camera and exact deck/geometry signature; no live APIs.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const shots=process.env.HARBOR_SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
// Arm before casting: report the first visibly hit-testable timed bite to
// the test runner, which sends native touchscreen input immediately. Waiting
// for action stability over multiple rAFs can miss the real 2.4s bite window
// on slow software-rendered CI. Never call a DOM click or force the action.
async function armNativeHook(page){
 let finish;
 const tapped=new Promise(resolve=>finish=resolve);
 await page.exposeBinding('__harborTestHookHit',async({page:origin,frame},hit)=>{
  try{
   assert.equal(origin,page);assert.equal(frame,page.mainFrame());
   assert.ok(Number.isFinite(hit.x)&&Number.isFinite(hit.y));
   await page.touchscreen.tap(hit.x,hit.y);
   finish(null);
  }catch(error){finish(error);}
 });
 await page.evaluate(()=>{
  const inspect=()=>{
   const b=document.getElementById('fHook');if(!b||b.textContent!=='Hook it!'||b.disabled)return;
   const r=b.getBoundingClientRect(),style=getComputedStyle(b),x=r.left+r.width/2,y=r.top+r.height/2;
   if(!r.width||!r.height||style.visibility!=='visible'||style.display==='none'||Number(style.opacity)===0||x<0||x>=innerWidth||y<0||y>=innerHeight)return;
   if(document.elementFromPoint(x,y)!==b)return;
   observer.disconnect();
   window.__harborTestHookHit({x,y});
  };
  const observer=new MutationObserver(inspect);
  observer.observe(document.getElementById('fUI'),{subtree:true,childList:true,attributes:true,attributeFilter:['style','hidden','class']});
  inspect();
 });
 return {
  async wait(){
   let timer;
   try{
    const error=await Promise.race([tapped,new Promise(resolve=>{timer=setTimeout(()=>resolve(new Error('No visible, hit-testable Hook it! received a native touch within 14000 ms')),14000)})]);
    if(error)throw error;
   }finally{clearTimeout(timer);}
  }
 };
}

try{
for(const [label,width,height,touch] of [['desktop',1024,680,false],['phone',390,844,true]]){
 let prior, timber;
 for(const phase of ['base','timber','rails']){
  const enabled=phase!=='base',rails=phase==='rails';
  const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>ws.close());
   await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;}});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text())});
   await page.goto(base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.32&embervista=1&emberfurniture=1&emberharbor='+(enabled?1:0)+'&emberpierrails='+(rails?1:0),{waitUntil:'domcontentloaded'});
   // City props sets ready before its lazy lake tick has registered all four
   // Blacktide/Chicken Run deck supports. Wait for the actual public waterfront
   // builders, not a fixed number of frames, so every phase compares the entire
   // existing deck registry. Missing waterfront construction remains a failure.
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__fishWorld&&window.__boatWorld&&window.__cityProps?.ready&&window.__cityProps.partyBarge&&window.__cityProps.chickenWaterfront&&window.__buildings2?.ready&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   const state=await page.evaluate(touch=>{
    const c=window.__city,d=window.__fishWorld.dock;
    const point=p=>[p.x,p.y??0,p.z].map(v=>+v.toFixed(6));
    const meshes=['city-fishing-pier','city-motorboat-pier'].map(name=>{
      const mesh=c.S.getObjectByName(name),g=mesh.geometry,attrs=g.attributes;
      return {name,pos:point(mesh.position),rotation:mesh.rotation.y,position:[...attrs.position.array],normal:[...attrs.normal.array],uv:[...attrs.uv.array],index:[...g.index.array],vertexColor:attrs.color?[...attrs.color.array]:null,hasColor:!!attrs.color,material:mesh.material.color.getHex(),colors:attrs.color?[...new Set(attrs.color.array)].length:0,bytes:attrs.color?.array.byteLength||0,vertexColors:mesh.material.vertexColors,triangles:g.index.count/3};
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
   const signature={...state,meshes:state.meshes.map(({vertexColor,hasColor,colors,material,vertexColors,bytes,...m})=>m)};
   if(phase==='base')prior=signature;
   if(phase==='timber'){
    assert.deepEqual(signature,prior,'identical pier geometry, transforms and deck support');timber=state;
   }
   if(rails){
    const {meshes,...world}=state,{meshes:oldMeshes,...oldWorld}=timber;
    assert.deepEqual(world,oldWorld,'unchanged camera, docks, deck support and reachable area');
    assert.deepEqual(meshes[1],oldMeshes[1],'motorboat pier including boarding edge is entirely unchanged');
    const a=meshes[0],b=oldMeshes[0];assert.deepEqual([a.name,a.pos,a.rotation,a.material,a.vertexColors],[b.name,b.pos,b.rotation,b.material,b.vertexColors]);
    // The exact original planks/supports are a prefix. Only replace the final
    // two edge boxes with geometry inside their previous occupied envelopes.
    for(const [attr,tail] of [['position',2*24*3],['normal',2*24*3],['uv',2*24*2],['index',2*36],['vertexColor',2*24*3]]){
     const count=b[attr].length-tail;assert.deepEqual(a[attr].slice(0,count),b[attr].slice(0,count),'unchanged existing deck structure '+attr);
    }
    assert.equal(a.triangles-b.triangles,264,'bounded additional rail geometry in existing mesh');
    assert.ok(a.bytes-b.bytes<=6400,'bounded rail vertex colors');
    const tail=a.position.slice(b.position.length-2*24*3);
    assert.ok(tail.length>0);
    for(let i=0;i<tail.length;i+=3){const x=tail[i],y=tail[i+1],z=tail[i+2],cx=Math.sign(x)*2.05,eps=1e-5;
     assert.ok(x>=cx-.075-eps&&x<=cx+.075+eps&&y>=1.15-eps&&y<=2.05+eps&&z>=-1-eps&&z<=21+eps,'no new occupied space outside former rails');
    }
   }
   const stats=await page.evaluate(()=>new Promise(resolve=>{const hook=window.__preRender||(window.__preRender=[]),ms=[];let prev=performance.now();
      const sample=()=>{const n=performance.now();ms.push(n-prev);prev=n;if(ms.length===16){hook.splice(hook.indexOf(sample),1);resolve({ms:ms.slice(5),render:{...window.__info},memory:{...window.__city.R.info.memory}})}};
      hook.push(sample);
   }));
   if(shots)await page.screenshot({path:shots+'/'+label+'-'+(rails?'rail-after':enabled?'after':'before')+'.png'});
   console.log(JSON.stringify({label,phase,enabled,rails,meshes:state.meshes.map(({name,colors,bytes,triangles})=>({name,colors,bytes,triangles})),deckSamples:state.samples.length,frameMedianMs:median(stats.ms),render:stats.render,memory:stats.memory}));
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
    const fish=page.locator('#fCast');await fish.waitFor({timeout:15000});
    const aim=page.locator('#fGo');
    if(touch){
     await fish.tap();const touchHook=await armNativeHook(page);
     await aim.waitFor({timeout:12000});await aim.tap();
     await touchHook.wait();
    }else{
     await fish.focus();await page.keyboard.press('Enter');await aim.waitFor({timeout:12000});assert.equal(await page.evaluate(()=>document.activeElement.id),'fGo');await page.keyboard.press('Enter');
     const hook=page.getByRole('button',{name:'Hook it!'});await hook.waitFor({timeout:14000});
     assert.equal(await page.evaluate(()=>document.activeElement.id),'fHook');await page.keyboard.press('Enter');
    }
    await page.locator('#fReel').waitFor({state:'visible',timeout:8000});
    const cancel=page.getByRole('button',{name:'Stop fishing'});await cancel.waitFor({timeout:12000});if(touch)await cancel.tap();else await cancel.click();await cancel.waitFor({state:'hidden'});
    await page.evaluate(()=>{const {base,dir}=window.__boatWorld.privateDock,p=base.clone().addScaledVector(dir,6.5);if(!window.__walkTo(p.x,p.z,{x:p.x+dir.x*10,z:p.z+dir.z*10}))throw Error('boat access failed')});
    const board=page.getByRole('button',{name:/Board boat/});await board.waitFor({timeout:15000});if(touch)await board.tap();else await board.click();
    await page.waitForFunction(()=>window.__boat.active===true);const exit=page.getByRole('button',{name:/Exit boat/});await exit.waitFor();if(touch)await exit.tap();else await exit.click();
    await page.waitForFunction(()=>!window.__boat.active);console.log('native deck, Cast, boat board and exit',label,phase);
   }
   assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
 }
}
}finally{await browser.close()}
