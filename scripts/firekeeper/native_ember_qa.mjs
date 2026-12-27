import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const origin=process.argv[2]||'http://127.0.0.1:8392',out=process.env.FIREKEEPER_SHOTS;
assert.equal(new URL(origin).hostname,'127.0.0.1');mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const result=[];
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
try {
 for(const [tag,viewport,touch,expected] of [['desktop',{width:1280,height:800},false,{sparks:18,vertices:90,triangles:24}],['phone',{width:390,height:844},true,{sparks:10,vertices:46,triangles:12}]]){
  const ctx=await b.newContext({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await p.goto(origin+'/firekeeper-local-qa.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__firekeeperQA?.ready,null,{timeout:45000});
  const off=await p.evaluate(()=>{const q=window.__firekeeperQA;q.setFrame('Rest',0);q.setView(0,1.6,-1.72,0,1.48,0);return {...q.renderer.info.render};});
  await p.screenshot({path:out+'/'+tag+'-embers-off.png'});
  await p.locator('#stage canvas').screenshot({path:out+'/'+tag+'-collar-off.png'});
  await p.locator('#embers').click();
  const on=await p.evaluate(()=>{const q=window.__firekeeperQA;const e=q.setEffectFrame(.12),m=q.model.getObjectByProperty('isSkinnedMesh',true),uv=m.geometry.attributes.uv,probe=q.camera.position.clone(),anchor=probe.clone().fromArray(e.firstWisp);
    let collarError=Infinity;for(let i=0;i<uv.count;i++){if(uv.getX(i)>.251&&uv.getX(i)<.499&&uv.getY(i)>.501&&uv.getY(i)<.749){m.getVertexPosition(i,probe);m.localToWorld(probe);collarError=Math.min(collarError,probe.distanceTo(anchor));}}
    return {e,collarError,render:{...q.renderer.info.render}};});
  assert.ok(on.collarError<.065,"actual wisp anchor must be within 6.5cm of a rendered collar vertex: "+on.collarError);assert.equal(on.e.sparks,expected.sparks);assert.equal(on.e.vertices,expected.vertices);assert.equal(on.e.triangles,expected.triangles);
  assert.equal(on.render.calls-off.calls,2);assert.equal(on.render.triangles-off.triangles,expected.triangles);assert.equal(on.render.points-off.points,expected.sparks);
  await p.screenshot({path:out+'/'+tag+'-embers-on.png'});
  await p.locator('#stage canvas').screenshot({path:out+'/'+tag+'-collar-on.png'});
  const subsequent=await p.evaluate(()=>{const q=window.__firekeeperQA;return q.setEffectFrame(.55);});
  assert.notEqual(subsequent.pulse,on.e.pulse);
  assert.ok(dist(subsequent.firstSpark,on.e.firstSpark)>.001);
  const move=await p.evaluate(()=>{const q=window.__firekeeperQA;q.setFrame('Idle',.1);const from=q.setEffectFrame(.1);q.setFrame('Jump',.4);const to=q.setEffectFrame(.101);return {from,to};});
  assert.ok(dist(move.from.neck,move.to.neck)>.015);assert.ok(dist(move.from.firstWisp,move.to.firstWisp)>.015);assert.ok(dist(move.from.firstSpark,move.to.firstSpark)<.01);
  await p.screenshot({path:out+'/'+tag+'-embers-moving.png'});
  await p.locator('#embers').click();
  const cleaned=await p.evaluate(()=>{const q=window.__firekeeperQA;q.setFrame('Rest',0);return {e:q.measureEffect(),render:{...q.renderer.info.render},objects:q.scene.children.filter(x=>x.name.startsWith('Firekeeper')).length};});
  assert.equal(cleaned.e.sourceMaterialRestored,true);assert.equal(cleaned.objects,0);assert.equal(cleaned.render.calls,off.calls);
  await p.locator('[data-lod=far]').click();await p.waitForFunction(()=>window.__firekeeperQA.lod==='far');
  const farOff=await p.evaluate(()=>{const q=window.__firekeeperQA;q.setFrame('Rest',0);return {...q.renderer.info.render};});
  await p.locator('#embers').click();
  const farOn=await p.evaluate(()=>{const q=window.__firekeeperQA;return {e:q.setEffectFrame(.12),render:{...q.renderer.info.render}};});
  assert.equal(farOn.e.draws,0);assert.equal(farOn.render.calls,farOff.calls);assert.equal(farOn.render.triangles,farOff.triangles);assert.deepEqual(errors,[]);
  result.push({tag,off,on,subsequent,move,cleaned,farOff,farOn,errors});await ctx.close();
 }
 writeFileSync(out+'/native-ember-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
} finally {await b.close();}
