// Match real XRPL scene snapshots on desktop and small touch, not a mocked
// material. Locktest here provides synthetic verified LP cases solely for QA.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const output=process.env.RAIL_GLOW_SHOTS;
if(output)mkdirSync(output,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium'],['phone',390,844,true,'low']].filter(v=>!process.env.RAIL_GLOW_DEVICE||process.env.RAIL_GLOW_DEVICE===v[0]);
async function boot([name,w,h,mobile,q],enabled){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram/i.test(m.text()))faults.push(m.text());});
 const params=new URLSearchParams({synccompile:'1',live:'0',noaegis:'1',noenv:'1',noguide:'1',shot:'1',debug:'1',locktest:'1',weather:'clear',tod:'1',q,...(mobile?{rt:'byte'}:{}),...(enabled?{railglow:'1'}:{})});
 await page.goto(base+'/?'+params,{waitUntil:'domcontentloaded',timeout:180000});
 await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__city?.bridges?.length>0&&window.__ammLock?.test&&window.__ammGold?.mesh&&window.__swirl?.n>0&&window.__info?.calls>0&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 return {page,ctx,faults};
}
function sig(){
 const c=window.__city,hash=a=>{let h=2166136261;for(const x of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^x,16777619);return h>>>0;};
 const geom=o=>[hash(o.geometry.attributes.position.array),hash(o.geometry.index.array),o.geometry.index.count];
 const g=window.__ammGold.mesh,shares=g.geometry.attributes.gShare.array;
 return {rails:c.bridges.map(b=>[b.p.amm,b.p.a,b.p.b,b.p.tvl_xrp,b.p.locked_pct,b.act,b.actCol.getHex(),b.r,b.curve.getLength(),geom(b.solid),geom(b.core),c.pick.includes(b.solid)&&b.solid.userData.pool===b.p,b.verifiedGoldShare,b.solid.material.color.getHex()]),
  gold:[geom(g),hash(shares),hash(g.geometry.attributes.gFade.array),g.material.fragmentShader,window.__swirl.veins],
  verified:[...new Set(shares)],swirls:window.__swirl.n,expected:window.__swirl.expected,missing:window.__swirl.missing,
  passes:c.comp.passes.map(p=>p.constructor.name),bloom:[c.bloom.enabled,c.bloom.threshold,c.bloom.radius,c.bloom.strength],
  tier:c.TIER,streamMeshes:c.S.children.filter(x=>['AMM swirls','promoted-rails','promoted-rail-cores','AMM verified permanent LP gold core'].includes(x.name)).map(x=>[x.name,geom(x)])};
}
async function view(page,which,enabled){
 return page.evaluate(({which,enabled})=>{
  const c=window.__city,rails=c.bridges.filter(b=>!b.p.promoted&&!b.minor&&b.verifiedGoldShare===0);
  if(rails.length<2)throw new Error('fixture requires two actual non-gold rails');
  rails.sort((a,b)=>a.act-b.act);
  const b=which==='active'?rails.at(-1):rails[0];
  const mid=b.curve.getPointAt(.5),tan=b.curve.getTangentAt(.5),side=tan.clone().set(tan.z,0,-tan.x).normalize();
  const dist=Math.max(8,b.r*14);
  c.orbit.autoRotate=false;c.orbit.target.copy(mid);c.C.position.copy(mid).addScaledVector(side,dist);c.C.position.y+=Math.max(.8,b.r*1.2);c.orbit.update();c.C.updateMatrixWorld(true);
  const gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,canvas=c.R.domElement;
  const render=()=>{c.R.info.reset();c.comp.render();gl.finish();return [c.R.info.render.calls,c.R.info.render.triangles];};
  const full=render(),image=canvas.toDataURL('image/jpeg',.88).split(',')[1],camera=c.C.position.toArray(),target=c.orbit.target.toArray();
  // Measure only the actual live rail's two existing material surfaces. Hide
  // other scene children for this diagnostic (not the full scene image) and
  // hold only their animation phase/opacity equal across matched snapshots.
  const roots=c.S.children.map(x=>[x,x.visible]),kids=b.group.children.map(x=>[x,x.visible]);
  const time=c.U.t.value,op=b.core.material.uniforms.op.value;
  let isolated,stats,pixels;
  try{
   roots.forEach(([x])=>x.visible=x===b.group);kids.forEach(([x])=>x.visible=x===b.solid||x===b.core);c.U.t.value=.4;b.core.material.uniforms.op.value=.64;
   isolated=render();pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.finish();
   let R=0,G=0,B=0,count=0,outer=0,outerN=0;
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=4*(y*W+x),r=pixels[i],g=pixels[i+1],bl=pixels[i+2],dy=Math.abs(y-H/2)/H,dx=Math.abs(x-W/2)/W;
    if(dx<.20&&dy<.16&&Math.max(r,g,bl)>24){R+=r;G+=g;B+=bl;count++;}
    if(dx<.20&&dy>.30&&dy<.43){outer+=Math.max(r,g,bl);outerN++;}}
   stats={R,G,B,count,hue:(R-B)/Math.max(1,R+G+B),outer:outer/Math.max(1,outerN)};
  }finally{roots.forEach(([x,v])=>x.visible=v);kids.forEach(([x,v])=>x.visible=v);c.U.t.value=time;b.core.material.uniforms.op.value=op;render();}
  return {which,enabled,id:b.p.amm,activity:b.act,color:b.actCol.getHex(),camera,target,full,isolated,stats,image,shader:b.solid.material.fragmentShader,coreColor:b.core.material.color.toArray()};
 },{which,enabled});
}
try{
 for(const config of devices){
  const [name,w,h,mobile]=config;let old;
  for(const enabled of [false,true]){
   const {page,ctx,faults}=await boot(config,enabled);
   try{
    const state=await page.evaluate(sig);
    assert.equal(state.swirls,state.expected);assert.equal(state.missing,0);assert.ok(state.verified.includes(0)&&state.verified.some(x=>x>.8),'actual verified gold fixture and zero/unverified pools both present');
    if(enabled)assert.deepEqual(state,old.state,'rail geometry, exact metrics, ranking, gold, pick and passes unchanged');
    const views={};
    for(const which of ['active','quiet']){
     const v=await view(page,which,enabled);
     assert.ok(v.stats.count>25,'native central rail pixels present');assert.equal(v.shader.includes('vec3(.78,.93,1.),.10'),enabled);
     assert.ok(which==='active'?v.activity>=.6:v.activity<.45,'actual active/quiet ranks selected');
     if(output)writeFileSync(output+'/'+name+'-'+which+'-'+(enabled?'new':'old')+'.jpg',Buffer.from(v.image,'base64'));
     delete v.image;delete v.shader;
     if(enabled){
      const b=old.views[which];for(const k of ['id','activity','color','isolated'])assert.deepEqual(v[k],b[k],k+' unchanged');
      for(const k of ['camera','target'])assert.ok(v[k].every((x,i)=>Math.abs(x-b[k][i])<1e-6),k+' same matched framing');
      assert.ok(which==='active'?v.stats.hue>b.stats.hue+.025:v.stats.hue<b.stats.hue-.025,'more readable original activity hue');
      assert.ok(v.stats.outer<=b.stats.outer+3,'no distant glow spill');
     }
     views[which]=v;console.log(name,enabled,which,JSON.stringify(v));
    }
    // Native pointer/touch selects the currently centered quiet pool. This
    // is the original click-to-inspect hit mesh; no direct card invocation.
    const tap=mobile?page.touchscreen.tap(w/2,h/2):page.mouse.click(w/2,h/2);
    await tap;await page.waitForFunction(id=>window.__infoU?.pool?.amm===id&&getComputedStyle(document.getElementById('info')).display==='block',views.quiet.id,{timeout:15000});
    const card=await page.locator('#info').innerText();assert.match(card,/Activity|Quiet/);assert.match(card,/TVL/);
    await page.locator('#info .x').click();await page.waitForFunction(()=>getComputedStyle(document.getElementById('info')).display==='none');
    assert.deepEqual(faults,[]);
    if(!enabled)old={state,views};
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
