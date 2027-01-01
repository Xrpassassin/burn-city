import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const origin=process.argv[2]||'http://127.0.0.1:8391',out=process.env.FIREKEEPER_SHOTS;
assert.equal(new URL(origin).hostname,'127.0.0.1');mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const result=[];
try{
 for(const [tag,viewport,touch] of [['desktop',{width:1280,height:800},false],['phone',{width:390,height:844},true]]){
  const ctx=await b.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin+'/firekeeper-local-qa.html',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__firekeeperQA?.ready,null,{timeout:45000});
  const ready=await p.evaluate(()=>window.__firekeeperQA.measure());
  assert.equal(ready.skins,1);assert.equal(ready.joints,18);assert.equal(ready.clips.length,8);
  assert.ok(ready.triangles<=10000);assert.deepEqual(ready.atlas,[[1024,1024],[1024,1024]]);assert.deepEqual(ready.metallicRoughnessAtlas,[[512,512]]);
  await p.screenshot({path:out+'/'+tag+'-front.png'});
  if(!touch){
   await p.evaluate(()=>window.__firekeeperQA.setView(0,1.58,-2.4,0,1.48,0));await p.screenshot({path:out+'/desktop-helmet.png'});
   await p.evaluate(()=>window.__firekeeperQA.setView(-2.6,1.45,2.8));await p.screenshot({path:out+'/desktop-rear.png'});
   await p.evaluate(()=>window.__firekeeperQA.setView(1.85,1.35,-3.4));
  }
  await p.locator('[data-clip=Walk]').click();await p.locator('#grips').click();
  const liveA=await p.evaluate(()=>window.__firekeeperQA.measureGrips());
  await p.waitForFunction(first=>window.__firekeeperQA.measureGrips().some((v,i)=>Math.hypot(...v.position.map((x,j)=>x-first[i].position[j]))>.025),liveA,{timeout:15000});
  const liveB=await p.evaluate(()=>window.__firekeeperQA.measureGrips());
  assert.equal(liveA.length,2);assert.equal(liveB.length,2);
  assert.ok(liveA.every((v,i)=>v.visible&&liveB[i].visible&&v.parent===liveB[i].parent&&v.local.every((x,j)=>x===liveB[i].local[j])));
  assert.ok(liveA.some((v,i)=>Math.hypot(...v.position.map((x,j)=>x-liveB[i].position[j]))>.025),'actual continuously animated hand attachment moves');
  // Developer guides only, actual bone attachments; no runtime weapon/IK claim.
  if(!touch)await p.screenshot({path:out+'/desktop-actual-grip-guides.png'});
  await p.locator('#grips').click();
  const poses=[];
  for(const clip of ['Idle','Walk','Run','Sprint','Air','Ride','Sit','Jump']){
    await p.locator('[data-clip="'+clip+'"]').click();
    const info=await p.evaluate(name=>{
      const q=window.__firekeeperQA,clip=q.clips.find(c=>c.name===name);
      q.setFrame(name,clip.duration*.36);
      const obj=q.model.getObjectByProperty('isSkinnedMesh',true);
      const bones={};for(const k of ['hips','head','hand.L','hand.R','foot.L','foot.R']){const bone=obj.skeleton.bones.find(b=>b.name.replace(/\./g,'')===k.replace(/\./g,''));bones[k]=bone?.getWorldPosition(bone.position.clone()).toArray();}
      return {clip:name,duration:clip.duration,bones,geometry:q.measure(),frame:q.renderer.info.render};
    },clip);
    assert.ok(info.duration>0);assert.ok(Object.values(info.bones).every(v=>v?.every(Number.isFinite)));
    poses.push(info);if(!touch||['Walk','Ride','Jump'].includes(clip))await p.screenshot({path:out+'/'+tag+'-'+clip.toLowerCase()+'.png'});
    if(!touch&&['Ride','Sit'].includes(clip)){await p.evaluate(()=>window.__firekeeperQA.setView(3.4,1.45,0));await p.screenshot({path:out+'/desktop-'+clip.toLowerCase()+'-side.png'});await p.evaluate(()=>window.__firekeeperQA.setView(1.85,1.35,-3.4));}
  }
  await p.locator('[data-lod=far]').click();await p.waitForFunction(()=>window.__firekeeperQA.lod==='far');
  const far=await p.evaluate(()=>{const q=window.__firekeeperQA;q.setFrame('Walk',.34);return q.measure();});
  assert.ok(far.triangles<5000&&far.skins===1&&far.joints===18);assert.equal(far.clips.length,8);
  await p.screenshot({path:out+'/'+tag+'-far.png'});
  assert.deepEqual(errors,[]);result.push({tag,ready,poses,far,grips:{before:liveA,after:liveB},errors});
  await ctx.close();
 }
 writeFileSync(out+'/native-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result.map(x=>({tag:x.tag,near:x.ready,far:x.far,clips:x.poses.map(v=>[v.clip,v.duration]),errors:x.errors}))));
}finally{await b.close();}
