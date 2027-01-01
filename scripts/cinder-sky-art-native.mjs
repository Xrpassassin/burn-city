// Actual city renderer; deterministic read-only fictional event fixture.
// This test measures only presented meshes, visibility, and pooling.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const out=process.env.CINDER_SKY_PROOF, results=[];
await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [version,base] of [['before','http://127.0.0.1:8440'],['after','http://127.0.0.1:8441']]) for(const [label,viewport,touch] of [['desktop',{width:1100,height:720},false],['phone',{width:390,height:844},true],['reduced',{width:390,height:844},true]]){
  if(version==='before'&&label==='reduced')continue;
  const reduced=label==='reduced',ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'}),errors=[],writes=[];
  await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);return r.abort();}if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
  await ctx.routeWebSocket('**/*',s=>s.close());const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(/Shader Error|VALIDATE_STATUS/.test(e.text()))errors.push(e.text())});
  await p.goto(base+'/?mode=explore&pos=225,-590,0&q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&fleet=0&spacemmo=0&skybox=0&weather=clear&tod=.12',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&window.__citySpace.cinder?.().model&&window.__citySpace.cinder().landmark,null,{timeout:180000});
  await p.evaluate(async()=>{
   const T=await import('three'),{createCinderBatteries}=await import('/js/cinder-batteries.mjs');
   const {S,C,P,input}=__city,station=S.getObjectByName('Cinder Battery · Airport'),ground=station.position.clone();
   // Native city camera and actual in-world art. The isolated event provider
   // is only for a reproducible screenshot, not proof of public event data.
   const x=ground.x-40,z=ground.z+150;
   if(!__walkTo(x,z,{x:ground.x-32,z:ground.z-30}))throw Error('camera fixture');
   input.yp.pitch=.5;const yaw=input.yp.yaw;
   C.position.set(x+Math.sin(yaw)*4,P.pos.y+.65,z+Math.cos(yaw)*4);C.lookAt(x-Math.sin(yaw)*4,P.pos.y+3.45,z-Math.cos(yaw)*4);
   const group=new T.Group();group.name='private sky art fixture';S.add(group);
   let t=0;const at=Date.UTC(2026,11,11,21);
   const render=createCinderBatteries({THREE:T,parent:group,ground,orbit:ground,orbitalLayer:1,clock:()=>t,fetchCue:async()=>({ok:true,json:async()=>({serverTime:at+1600,scene:{id:'fixture-art',at,until:at+46000,lanes:[{name:'BURN',rate:1000000,ledger:1}]}})})});
   render.frame('street',false,false);await Promise.resolve();await Promise.resolve();await Promise.resolve();
   window.__skyArtFixture={render,group,stage(v){t=v;render.frame('street',false,false);return render.stats();}};
  });
  await p.waitForFunction(()=>Math.hypot(__city.C.position.x-__city.P.pos.x,__city.C.position.z-__city.P.pos.z)<9,null,{timeout:120000});
  for(const [stage,ms] of [['glow',900],['breakup',1520],['idle',2050]]){
   const state=await p.evaluate(v=>{
    const f=window.__skyArtFixture,a=f.stage(v),root=f.group.getObjectByName('Cinder Batteries');
    let meshes=0;root?.traverseVisible(o=>{if(o.isMesh||o.isPoints)meshes++});
    return {view:a.last?.view,cleared:a.last?.cleared,stage:a.last?.t,visible:a.visible,skyGlows:a.skyGlows,skySparkles:a.skySparkles,meshes,camera:__city.C.position.toArray(),player:__city.P.pos.toArray(),allocations:f.group.children.length};
   },ms);
   assert.equal(state.visible,stage!=='idle');assert.equal(state.allocations,1);
   if(stage!=='idle'){assert.equal(state.view,'street');assert.equal(state.cleared,true);}
   if(version==='after'){if(stage==='glow')assert.ok(state.skyGlows>=1&&state.skyGlows<=3);if(stage==='breakup')assert.equal(state.skySparkles,!reduced);if(stage==='idle'){assert.equal(state.skyGlows,0);assert.equal(state.skySparkles,false);}}
   if(stage!=='idle'){await p.waitForTimeout(200);await p.screenshot({path:out+'/'+version+'-'+label+'-'+stage+'.png'});}
   results.push({version,label,stage,state});console.log('SKY ART',version,label,stage,JSON.stringify(state))
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);await ctx.close();
 }
 await writeFile(out+'/report.json',JSON.stringify(results,null,2));
}finally{await browser.close();}
