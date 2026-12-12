// Synthetic ownership fixtures only: run against this branch's local server.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from "node:fs";
const require=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/');
const {chromium}=require('playwright');
const base=process.argv[2]||'http://127.0.0.1:8080';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/,'run against a loopback build only');
const output=process.env.ESTATES_CURB_ARTIFACTS;
if(output)mkdirSync(output,{recursive:true});
const browser=await chromium.launch({
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']
});
try{
 for(const [w,h,touch] of [[1200,750,false],[390,844,true]]){
  const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  const faults=[],writes=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('console',e=>{if(/Shader Error|VALIDATE_STATUS/.test(e.text()))faults.push(e.text());});
  await page.route('**/*',r=>{
   const req=r.request();
   if(req.method()!=='GET'){writes.push(req.url());return r.abort();}
   if(!req.url().startsWith(base+'/'))return r.abort();
   if(new URL(req.url()).pathname!=='/curb-fixture.html')return r.continue();
   return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js","three/addons/":"/vendor/three/examples/jsm/"}}</script><body style="margin:0">Estates curb render fixture</body>'});
  });
  await page.goto(base+'/curb-fixture.html?q='+(touch?'low':'high'));
  const tiers=await page.evaluate(async()=>{
   const THREE=await import('three');
   const {buildEstatesIslandScene}=await import('/js/estates-island-scene.mjs');
   const {createEstatesIslandRenderer}=await import('/js/estates-island-renderer.mjs');
   const {planEstateLotDressing}=await import('/js/estates-lot-dressing.mjs');
   const {estatesLowGraphics}=await import('/js/estates-kit-models.mjs');
   const catalog=await fetch('/data/estate-catalog.json').then(r=>r.json());
   const manifest=buildEstatesIslandScene({catalog});
   const byTier=new Map(manifest.lots.filter(l=>l.propertyId).map(l=>[l.tier,l]));
   const lots=[...byTier.values()];
   const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(innerWidth<500?66:51,innerWidth/innerHeight,.1,400);
   scene.background=new THREE.Color(0xadc6d0);
   const light=new THREE.DirectionalLight(0xffebd8,2.1);light.position.set(1,9,8);
   scene.add(light,new THREE.HemisphereLight(0xfff9e8,0x799065,1.6));
   const webgl=new THREE.WebGLRenderer({preserveDrawingBuffer:true});webgl.setSize(innerWidth,innerHeight);
   document.body.appendChild(webgl.domElement);
   const view=createEstatesIslandRenderer({THREE,scene,manifest});
   const yard=view.root.getObjectByName('estates-lot-dressing');
   const owner='r'+'A'.repeat(29); // syntax-only synthetic owner, never submitted
   const mat=new THREE.Matrix4(), v=new THREE.Vector3();
   const within=(l,x,z)=>Math.abs(x-l.position.x)<10&&Math.abs(z-l.position.z)<9;
   const count=lot=>{
    let total=0;
    for(const mesh of yard.children){
     if(mesh.isInstancedMesh){
      for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,mat);v.setFromMatrixPosition(mat);if(within(lot,v.x,v.z))total++;}
     }else if(within(lot,mesh.position.x,mesh.position.z))total++;
    }
    return total;
   };
   const low=estatesLowGraphics();
   window.curb={
    pick(i,owned,step){const lot=lots[i];view.setOwnership(owned?[{propertyId:lot.propertyId,owner}]:[]);view.setYardLevels([{propertyId:lot.propertyId,level:step}]);view.setAppearance(owned?[{propertyId:lot.propertyId,level:step}]:[]);},
    preview(i){const l=lots[i];view.setAppearance([{propertyId:l.propertyId,level:5}]);},
    resetPreview(){view.setAppearance([]);},
    count(i){return count(lots[i]);},
    render(i){const l=lots[i];const d=Math.max(15,l.buildingFootprint.width/(2*Math.tan(camera.fov*Math.PI/360)*camera.aspect)*1.37);camera.position.set(l.position.x+2.2,6+d*.22,l.position.z+d);camera.lookAt(l.position.x,1.7,l.position.z+3.1);webgl.render(scene,camera);return [webgl.info.render.calls,webgl.domElement.toDataURL()];},
    baseline(i){return planEstateLotDressing(lots[i],{low}).length}
   };
   return lots.map(l=>l.tier);
  });
  assert.deepEqual(new Set(tiers),new Set(['trailer','apartment','starter','family','mansion']));
  for(let i=0;i<tiers.length;i++){
   await page.evaluate(i=>curb.pick(i,false,5),i);
   await page.waitForFunction(i=>curb.count(i)>=curb.baseline(i),i);
   const baseCount=await page.evaluate(i=>curb.count(i),i);
   const [calls,before]=await page.evaluate(i=>curb.render(i),i);
   assert(calls>5);
   await page.evaluate(i=>curb.preview(i),i);
   assert.equal(await page.evaluate(i=>curb.count(i),i),baseCount,'local facade preview does not assert a confirmed yard level');
   await page.evaluate(()=>curb.resetPreview());
   let prior=baseCount;
   for(let step=1;step<=5;step++){
    await page.evaluate(([i,step])=>curb.pick(i,true,step),[i,step]);
    await page.waitForFunction(([i,prior])=>curb.count(i)>prior,[i,prior]);
    prior=await page.evaluate(i=>curb.count(i),i);
   }
   const [upgradedCalls,after]=await page.evaluate(i=>curb.render(i),i);
   assert.notEqual(after,before);
   if(output&&touch&&["trailer","mansion"].includes(tiers[i])){
    writeFileSync(output+"/"+tiers[i]+"-before.png",Buffer.from(before.split(",")[1],"base64"));
    writeFileSync(output+"/"+tiers[i]+"-after.png",Buffer.from(after.split(",")[1],"base64"));
   }
   assert(upgradedCalls-calls<25,'no per-prop draw-call explosion');
   await page.evaluate(i=>curb.pick(i,false,5),i);
   await page.waitForFunction(([i,baseCount])=>curb.count(i)===baseCount,[i,baseCount]);
   console.log(w+'px '+tiers[i]+': base → 5 confirmed stages → unowned');
  }
  assert.deepEqual(faults,[]);
  assert.deepEqual(writes,[]);
  await page.close();
 }
}finally{await browser.close();}
