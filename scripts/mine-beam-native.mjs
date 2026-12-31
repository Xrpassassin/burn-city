// Native A/B for the camera-aligned mine lamp. Actual input only: excavate
// head and feet, walk into the tunnel, dig a floor hatch and climb down/up.
// Matched frames use the normal Classic buttons, not camera/terrain mutation.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_BEAM_SHOTS;
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
if(shots)mkdirSync(shots,{recursive:true});
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const core=s=>Object.fromEntries(['pos','world','eye','yaw','pitch','target','faces','triangles','meshChunks','loadedChunks','draws','renderTriangles','renderTextures','renderGeometries','clear','hub','edits','bag','credits','tier','controls'].map(k=>[k,s[k]]));
function checkLamp(s,beam){
 const l=s.lighting;assert.equal(l.mode,beam?'beam':'point');assert.equal(l.localLights,1);assert.equal(l.shadow,false);
 assert.ok(l.intensity>0&&Number.isFinite(l.intensity));
 if(beam){
  assert.equal(l.distance,12);assert.ok(l.angle<Math.PI/2&&l.angle>.5);
  assert.ok(l.ambient>=.38&&l.ambient<=.65);
  assert.deepEqual(l.position,[s.eye[0],s.eye[1]+.14,s.eye[2]]);
  const d=[Math.sin(s.yaw)*Math.cos(s.pitch),Math.sin(s.pitch),Math.cos(s.yaw)*Math.cos(s.pitch)];
  assert.ok(l.target.every((v,i)=>Math.abs(v-(s.eye[i]+3.5*d[i]))<1e-7),'spot target matches actual gaze');
 }else assert.deepEqual(l.position,[s.eye[0],s.eye[1]+.2,s.eye[2]]);
}
async function compare(page,a,bb,label){
 const stats=await page.evaluate(async({a,bb})=>{
  async function rgba(s){const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);return {w:c.width,h:c.height,data:g.getImageData(0,0,c.width,c.height).data};}
  const A=await rgba(a),B=await rgba(bb);if(A.w!==B.w||A.h!==B.h)throw Error('frame size');
  const region=(x1,x2,y1,y2)=>{let n=0,sa=0,sb=0,qa=0,qb=0,change=0;for(let y=Math.floor(A.h*y1);y<Math.floor(A.h*y2);y++)for(let x=Math.floor(A.w*x1);x<Math.floor(A.w*x2);x++){
   const i=(y*A.w+x)*4,a=A.data[i]*.2126+A.data[i+1]*.7152+A.data[i+2]*.0722,c=B.data[i]*.2126+B.data[i+1]*.7152+B.data[i+2]*.0722;n++;sa+=a;sb+=c;qa+=a*a;qb+=c*c;if(Math.abs(a-c)>5)change++;
  }return {before:sa/n,after:sb/n,sdAfter:Math.sqrt(Math.max(0,qb/n-(sb/n)**2)),changed:change/n};};
  return {center:region(.39,.58,.32,.59),side:region(.05,.23,.30,.68),whole:region(.05,.71,.23,.74),nearBottom:region(.45,.55,.90,.93)};
 },{a:a.toString('base64'),bb:bb.toString('base64')});
 console.log(label,'actual light pixels',JSON.stringify(stats));
 assert.ok(stats.center.after>13&&stats.center.sdAfter>2,'ore/stone visibly readable');
 assert.ok(stats.whole.changed>.12,'actual render changes');
 return stats;
}
try{for(const [name,width,height,touch] of [['desktop',960,640,false],['portrait',390,844,true],['landscape',568,320,true]]){
 let prior;
 for(const enabled of [false,true]){
 const ctx=await b.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const p=await ctx.newPage(),cdp=touch?await ctx.newCDPSession(p):null,errors=[],writes=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});p.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.method());});
 const state=()=>p.evaluate(()=>window.__mineDebug.snapshot()),wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:30000,polling:40});
 const label=name+'-'+(enabled?'beam':'point');
 const tap=id=>touch?p.locator('#'+id).tap():p.locator('#'+id).click();
 const pt=async(id,ox=0,oy=0)=>{const q=await p.locator('#'+id).boundingBox();assert.ok(q,id);return {x:q.x+q.width/2+ox,y:q.y+q.height/2+oy};};
 const evt=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const capture=async tag=>{const s=await state();await wait(n=>window.__mineDebug.snapshot().frames>=n+3,s.frames);const final=await state();checkLamp(final,enabled);const bytes=await p.locator('#world').screenshot();if(shots){writeFileSync(shots+'/'+label+'-'+tag+'-canvas.png',bytes);await p.screenshot({path:shots+'/'+label+'-'+tag+'.png'});}return {s:core(final),bytes,light:final.lighting};};
 async function walk(to){const q=touch?{...await pt('stick',0,-28),id:1}:null;if(touch)await evt('touchStart',[q]);else await p.keyboard.down('KeyW');try{await wait(z=>window.__mineDebug.snapshot().world.z>=z,to);}finally{if(touch)await evt('touchEnd',[]);else await p.keyboard.up('KeyW');}return state();}
 async function aim(target){let s=await state();if(touch){const v=await p.locator('#world').boundingBox();for(let k=0;k<8&&Math.abs(target-s.pitch)>.035;k++){
  const dy=-Math.max(-.45,Math.min(.45,target-s.pitch))/.006,q={x:v.x+v.width*.53,y:v.y+v.height*.48-dy/2,id:2};
  await evt('touchStart',[q]);await evt('touchMove',[{...q,y:q.y+dy}]);await evt('touchEnd',[]);s=await state();
 }}else{const n=Math.round((target-s.pitch)/(Math.PI/12));for(let i=0;i<Math.abs(n);i++)await p.keyboard.press(n<0?'ArrowDown':'ArrowUp');s=await state();}
 assert.ok(Math.abs(s.pitch-target)<.15);checkLamp(s,enabled);return s;}
 async function dig(target,bag){const s=await state();assert.deepEqual([s.target?.x,s.target?.d,s.target?.z,s.target?.material],target);if(touch)await evt('touchStart',[{...await pt('dig'),id:3}]);else{const q=await pt('dig');await p.mouse.move(q.x,q.y);await p.mouse.down();}try{await wait(n=>window.__mineDebug.snapshot().edits===n+1,s.edits);}finally{if(touch)await evt('touchEnd',[]);else await p.mouse.up();}let after=await state();assert.equal(after.bag,bag);assert.equal(after.edits,s.edits+1);await wait(()=>!window.__mineDebug.snapshot().impact);return state();}
 async function climb(dd){if(touch)await evt('touchStart',[{...await pt(dd===1?'lower':'rise'),id:4}]);else await p.keyboard.down(dd===1?'KeyQ':'KeyE');try{await wait(dd=>window.__mineDebug.snapshot().climbing?.dd===dd,dd);checkLamp(await state(),enabled);}finally{if(touch)await evt('touchEnd',[]);else await p.keyboard.up(dd===1?'KeyQ':'KeyE');}await wait(d=>{const s=window.__mineDebug.snapshot();return !s.climbing&&s.depthM===d;},dd===1?4.5:3);return state();}
 try{
  await p.goto(base+'/mine/?debug=1'+(enabled?'':'&minebeam=0'),{waitUntil:'domcontentloaded'});await wait(()=>window.__mineDebug?.snapshot().frames>4);
  let s=await state();assert.equal(s.target.material,'iron');assert.equal(s.edits,0);const initial=await capture('hub');
  // Real direct walk and strikes.
  s=await walk(2.15);s=await dig([0,1,3,'iron'],3);
  s=await aim(Math.atan2(-.9,3.75-s.world.z));s=await dig([0,2,3,'iron'],6);await aim(0);s=await walk(4.1);assert.ok(!s.hub&&s.clear);
  // Ordinary native classic controls give exact repeatable world pose.
  await tap('surface');await tap('control-mode');checkLamp(await state(),false);
  for(let i=0;i<3;i++)await tap('forward');await tap('control-mode');
  s=await state();assert.equal(s.world.z,4.5);assert.equal(s.pitch,0);assert.equal(s.bag,6);assert.equal(s.edits,2);
  const tunnel=await capture('tunnel');
  await aim(-Math.PI*5/12);s=await dig([0,3,3,'iron'],9);s=await climb(1);assert.equal(s.eye[1],-3.45);assert.equal(s.bag,9);
  // Match viewing angle at the bottom via regular classic aim buttons.
  await tap('control-mode');
  // Use ordinary classic aim-up to settle
  // against legal pitch endstop, then return to direct at exact legal pitch.
  for(let i=0;i<12;i++)await tap('aim-up');await tap('control-mode');
  s=await state();assert.equal(s.pitch,1.38);assert.equal(s.depthM,4.5);assert.equal(s.bag,9);
  const bottom=await capture('shaft');
  s=await climb(-1);assert.equal(s.depthM,3);assert.equal(s.bag,9);await tap('surface');await tap('sell');await tap('upgrade');s=await state();assert.equal(s.tier,1);assert.equal(s.credits,12);assert.equal(s.bag,0);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  if(prior){for(const [tag,v] of [['hub',initial],['tunnel',tunnel],['shaft',bottom]]){
   assert.deepEqual(v.s,prior[tag].s,label+' exact matched gameplay, geometry and resource budgets '+tag);
   const stats=await compare(p,prior[tag].bytes,v.bytes,label+' '+tag);
   if(tag==='shaft'){
    // The tall phone's narrow horizontal field frames mostly the *far*
    // face (side ROI is not near wall). Compare the unobscured near stone
    // at the bottom between its controls. Wide views show the real side walls.
    const glare=name==='portrait'?stats.nearBottom:stats.side;
    assert.ok(glare.before>100&&glare.after<glare.before*.90,'actual close shaft surface glare reduced');
   }
  }assert.ok(bottom.light.ambient<tunnel.light.ambient&&tunnel.light.ambient<initial.light.ambient);}
  else prior={hub:initial,tunnel,shaft:bottom};
  console.log(label,'PASS actual walk, mining, climb, return, upgrade',JSON.stringify({initial:initial.s,hubLight:initial.light,tunnelLight:tunnel.light,shaftLight:bottom.light,final:s.tier,errors,writes}));
 }catch(e){console.error(label,'diagnosis',JSON.stringify(await state().catch(()=>null)),errors);throw e;}finally{if(cdp)await cdp.detach().catch(()=>{});await ctx.close();}
 }
}}finally{await b.close();}
