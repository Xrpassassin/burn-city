// Real game renderer before/after, read-only static origins, one context at a time.
import assert from 'node:assert/strict';import {chromium} from 'playwright';import {mkdir,writeFile} from 'node:fs/promises';
const out=process.env.CINDER_PROOF,origins=[['before','http://127.0.0.1:8400'],['after','http://127.0.0.1:8401']],facts=[];
await mkdir(out,{recursive:true});const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [version,base] of origins)for(const [label,viewport,touch,q] of [['desktop',{width:1000,height:720},false,'medium'],['phone',{width:390,height:844},true,'low']]){
  const ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,serviceWorkers:'block',reducedMotion:touch?'reduce':'no-preference'});
  const errors=[],writes=[];await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);return r.abort();}if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
  await ctx.routeWebSocket('**/*',s=>s.close());const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base+'/?mode=explore&pos=225,-590,0&q='+q+'&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&fleet=0&spacemmo=0&skybox=0&weather=clear&tod=.5',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__ready&&window.__citySpace?.ready&&window.__citySpace.cinder?.().model&&window.__citySpace.cinder?.().landmark,null,{timeout:180000});
  await p.evaluate(()=>{const obj=__city.S.getObjectByName('Cinder Battery · Airport'),v=obj.position; if(!__walkTo(v.x+8,v.z+15,{x:v.x,z:v.z}))throw Error('fixture approach failed');});
  await p.waitForTimeout(1200);
  const state=await p.evaluate(async()=>{const T=await import('three'),b=__city.S.getObjectByName('Cinder Battery · Airport'),bb=new T.Box3();b.updateWorldMatrix(true,true);let parts=0,triangles=0;b.traverseVisible(m=>{if(m.isMesh){m.geometry.computeBoundingBox();bb.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));parts++;triangles+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;}});
   return {position:b.position.toArray(),bounds:bb.getSize(new T.Vector3()).toArray(),parts,triangles,visible:b.visible,city:__cityScene,landmark:__citySpace.cinder().landmark,allocated:__citySpace.cinder().allocated,frames:__city.R.info.render.frame,calls:__city.R.info.render.calls,player:__city.P.pos.toArray(),camera:__city.C.position.toArray(),oldDish:!b.getObjectByName('Cinder Guardian · fictional emitter'),newProp:!!b.getObjectByName('Cinder Guardian · fictional emitter')};});
  assert.equal(state.city,'xrpl');assert.equal(state.visible,true);assert.equal(state.allocated,false);assert.ok(state.parts>0);
  assert.equal(state.newProp,version==='after');assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  await p.screenshot({path:out+'/'+version+'-'+label+'.png'});facts.push({version,label,state,errors,writes});console.log('NATIVE ART',version,label,JSON.stringify(state));
  await ctx.close();
 }
 for(const label of ['desktop','phone']){const x=facts.find(f=>f.version==='before'&&f.label===label).state,y=facts.find(f=>f.version==='after'&&f.label===label).state;assert.deepEqual(x.position,y.position);assert.ok(y.bounds[0]<=10.01&&y.bounds[2]<=10.01);assert.ok(y.parts<=15);}
 await writeFile(out+'/art-report.json',JSON.stringify(facts,null,2));
}finally{await browser.close();}
