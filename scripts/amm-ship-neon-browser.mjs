// Offline authored fixture values, using actual city pool IDs/routes and
// existing ship replay entrypoint. No real transactions, no identity claims.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {LEGACY_SHIP_PALETTE,NEON_SHIP_PALETTE} from '../client/js/amm-ship-neon.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8383').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const out='amm-ship-neon-shots';mkdirSync(out,{recursive:true});
const timeout=180000;
try{
 for(const [tag,mobile,neon] of [['desktop',false,true],['phone',true,true],['desktop-rollback',false,false]]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1000,height:680},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
  const page=await ctx.newPage(),faults=[];
  page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
  await page.goto(origin+'/?q='+(mobile?'low':'medium')+'&live=0&shot=1&trade=500&noguide=1&noaegis=1&synccompile=1&debug=1&weather=clear&tod=.32'+(neon?'':'&tx-neon=0'),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready&&document.querySelector('#loader.done')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden'&&window.__city?.bridges?.length&&window.__info?.calls>0&&window.__buildings2?.ready,true,{timeout});
  const initial=await page.evaluate(()=>{
   const city=window.__city,hull=city.S.getObjectByName('AMM pool ships'),lights=city.S.getObjectByName('AMM pool ship lights');
   return {count:window.__ships(),geometry:[hull.geometry.attributes.position.count,hull.geometry.index?.count,hull.count,lights.geometry.attributes.position.count],rails:city.bridges.map(b=>[b.p.amm,b.r,b.actCol.getHexString(),b.verifiedGoldShare||0]),program:hull.material.customProgramCacheKey(),mask:{n:hull.geometry.attributes.shipAccent.count,off:hull.geometry.attributes.shipAccent.array.filter(x=>x===0).length,on:hull.geometry.attributes.shipAccent.array.filter(x=>x===1).length}};
  });
  assert.equal(initial.count,0);
  assert.equal(initial.program==='amm-ship-neon-v2',neon);
  assert.equal(initial.mask.n,initial.geometry[0]);assert.equal(initial.mask.off+initial.mask.on,initial.mask.n);assert.ok(initial.mask.off>initial.mask.on&&initial.mask.on>0,'engine-only emissive mask');
  const fixture=await page.evaluate(neon=>{
   const pool=window.__city.bridges.filter(b=>!b.minor&&b.group.visible&&b.p.amm&&b.p.tvl_xrp>30000).sort((a,b)=>b.r-a.r);
   if(pool.length<2)throw Error('two real distinct visible pool routes required');
   const first=pool[0].p,second=pool[1].p;
   const rows=[
    [first,.01,false,1,false,'swap'],[first,501,false,1,false,'big'],[first,10,false,3,false,'route'],
    [second,501,true,2,true,'arb'],[first,Math.max(500,first.tvl_xrp*.03)+10,false,1,false,'whale'],
    [second,Math.max(500,second.tvl_xrp*.03)+10,true,2,true,'arb'],
   ].map(([p,xrp,arb,hops,reverse,category],i)=>({pool:p,type:'trade',replay:1,hash:'demo-neon-'+i,kind:arb?'Payment':'OfferCreate',xrp,from:reverse?p.b:p.a,to:reverse?p.a:p.b,arb,hops,category,reverse}));
   window.__spawnShip({pool:{amm:'unknown-fixture'},xrp:1,replay:1});
   if(neon){
    window.__spawnShip({pool:first,xrp:5,kind:'Payment',arb:true,replay:1,from:'unknown',to:'unknown'});
    window.__spawnShip({pool:first,xrp:5,kind:'Payment',arb:true,replay:1,from:first.a,to:first.a});
   }
   rows.forEach(row=>window.__spawnShip(row));
   return rows.map(r=>({amm:r.pool.amm,xrp:r.xrp,category:r.category,reverse:r.reverse,from:r.from,to:r.to}));
  },neon);
  await page.waitForFunction(()=>window.__shipState().length===6&&window.__shipState().every(s=>s.t>.8&&s.t/s.dur<.3),null,{timeout});
  const result=await page.evaluate(async ({fixture,neon,legacy})=>{
   const THREE=await import('three'),c=window.__city,hull=c.S.getObjectByName('AMM pool ships'),lights=c.S.getObjectByName('AMM pool ship lights');
   const state=window.__shipState(),col=new THREE.Color(),matrix=new THREE.Matrix4(),position=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();
   const measured=state.map((s,i)=>{
    const f=fixture[i],b=c.bridges.find(b=>b.p.amm===s.amm),p=new THREE.Vector3(...s.p);
    let u=0,dist=Infinity;for(let j=0;j<=200;j++){const x=b.curve.getPoint(j/200).distanceTo(p);if(x<dist){dist=x;u=j/200}}
    hull.getColorAt(s.i,col);hull.getMatrixAt(s.i,matrix);matrix.decompose(position,rotation,scale);
    return {amm:s.amm,sc:s.sc,scale:scale.x,side:s.side,alt:s.alt,color:col.getHex(),u,dist,matrixPos:position.distanceTo(p),t:s.t,dur:s.dur};
   });
   // Freeze actual camera at the naturally advanced green hull, from the side,
   // and compare the actual shader to stock rendering at the identical moment.
   const s=state[3],b=c.bridges.find(b=>b.p.amm===s.amm),target=new THREE.Vector3(...s.p);
   const tangent=b.curve.getTangent(measured[3].u),side=new THREE.Vector3(-tangent.z,0,tangent.x).normalize();
   c.orbit.autoRotate=false;c.orbit.enableDamping=false;c.orbit.target.copy(target);
   c.C.position.copy(target).addScaledVector(side,Math.max(5,s.sc*6)).add(new THREE.Vector3(0,s.sc*.7,0));
   c.orbit.update();c.C.updateMatrixWorld(true);
   const gl=c.R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;
   const read=()=>{c.R.info.reset();c.comp.render();const bytes=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,bytes);gl.finish();return {bytes,calls:c.R.info.render.calls,tri:c.R.info.render.triangles,pts:c.R.info.render.points,img:c.R.domElement.toDataURL('image/png').split(',')[1]}};
   const original=hull.material;
   const liveColors=measured.map(x=>x.color);
   let before,after;
   try{
    const stock=original.clone();
    // Three.clone() uses the stock onBeforeCompile. Test only: legacy instance
    // palette, identical positions, textures, geometry and scene frame.
    hull.material=stock;
    state.forEach((s,i)=>hull.setColorAt(s.i,col.setHex(legacy[i])));
    hull.instanceColor.needsUpdate=true;before=read();
    hull.material=original;state.forEach((s,i)=>hull.setColorAt(s.i,col.setHex(liveColors[i])));
    hull.instanceColor.needsUpdate=true;after=read();stock.dispose();
   }finally{
    hull.material=original;state.forEach((s,i)=>hull.setColorAt(s.i,col.setHex(liveColors[i])));hull.instanceColor.needsUpdate=true;
   }
   let changed=0,green=0,greenAccent=0,corePixels=0,legacyDark=0,retainedDark=0,coreWhite=0;
   // Restrict evidence to a central region around the actual projected hull.
   for(let y=Math.floor(H*.2);y<H*.8;y++)for(let x=Math.floor(W*.2);x<W*.8;x++){
    const i=(y*W+x)*4,A=before.bytes,B=after.bytes,delta=Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])+Math.abs(A[i+2]-B[i+2]);
    if(delta>12){changed++;if(B[i+1]>B[i]+15&&B[i+1]>B[i+2]+15)green++;if(B[i+1]>B[i]+25&&B[i+1]>B[i+2]+25&&B[i+1]>75)greenAccent++;}
    if(Math.abs(x-W/2)<W*.055&&Math.abs(y-H/2)<H*.022){corePixels++;if(Math.min(B[i],B[i+1],B[i+2])>200)coreWhite++;if(Math.max(A[i],A[i+1],A[i+2])<120){legacyDark++;if(Math.max(B[i],B[i+1],B[i+2])<160)retainedDark++;}}
   }
   return {measured,geometry:[hull.geometry.attributes.position.count,hull.geometry.index?.count,hull.count,lights.geometry.attributes.position.count],rails:c.bridges.map(b=>[b.p.amm,b.r,b.actCol.getHexString(),b.verifiedGoldShare||0]),before:[before.calls,before.tri,before.pts],after:[after.calls,after.tri,after.pts],changed,green,greenAccent,corePixels,legacyDark,retainedDark,coreWhite,images:[before.img,after.img]};
  },{fixture,neon,legacy:[LEGACY_SHIP_PALETTE.swap,LEGACY_SHIP_PALETTE.big,LEGACY_SHIP_PALETTE.route,LEGACY_SHIP_PALETTE.arb,LEGACY_SHIP_PALETTE.whale,LEGACY_SHIP_PALETTE.whale]});
  const wanted=fixture.map((f,i)=>neon?NEON_SHIP_PALETTE[f.category]:LEGACY_SHIP_PALETTE[i===5?'whale':f.category]);
  assert.deepEqual(result.measured.map(s=>s.color),wanted);
  assert.ok(result.measured[0].sc<result.measured[1].sc,'larger actual value produces larger fitted hull');
  for(const [i,s] of result.measured.entries()){
   assert.equal(s.amm,fixture[i].amm);assert.ok(s.sc>0&&s.sc<=5&&s.scale>0&&s.matrixPos<.001);
   assert.ok(s.dist<.6&&s.side===0&&s.alt===0,'hull stays on real tube route');
   assert.ok(fixture[i].reverse?s.u>.55:s.u<.45,'actual direction from input asset');
  }
  assert.deepEqual(result.geometry,initial.geometry);assert.deepEqual(result.rails,initial.rails);
  assert.deepEqual(result.before,result.after,'no added draw, triangle or point count');
  if(neon){assert.ok(result.changed>20&&result.green>5,'actual rendered green pixels: '+JSON.stringify({changed:result.changed,green:result.green}));
   assert.ok(result.legacyDark>=result.corePixels*.60,'legacy framing includes actual dark hull center');
   assert.ok(result.retainedDark>=result.legacyDark*.65&&result.coreWhite<=result.corePixels*.08,'readable dark-metal body, not white blob: '+JSON.stringify({corePixels:result.corePixels,legacyDark:result.legacyDark,retainedDark:result.retainedDark,coreWhite:result.coreWhite}));
   assert.ok(result.greenAccent>=Math.max(20,result.corePixels*.015),'saturated visible green engine accents: '+result.greenAccent);
  }
  else assert.equal(result.changed,0,'cold rollback returns stock material/palette');
  writeFileSync(out+'/'+tag+'-legacy.png',Buffer.from(result.images[0],'base64'));
  writeFileSync(out+'/'+tag+'-actual.png',Buffer.from(result.images[1],'base64'));delete result.images;
  // Existing inspection entrypoint shows the actual replay event's pair/size
  // and carefully bounded observation, not a declaration of profit/bot status.
  await page.evaluate(()=>window.__trade.showTrade(3));
  const card=page.locator('#info');
  assert.match(await card.innerText(),/Self-payment loop · possible arbitrage/);
  assert.match(await card.innerText(),/does not establish profit or automated trading/);
  assert.match(await card.innerText(),/Observed loop: payment returns to the sender/);
  assert.match(await card.innerText(),/XRP equivalent/);
  assert.ok((await card.innerText()).includes(fixture[3].from)&&(await card.innerText()).includes(fixture[3].to));
  const close=card.getByRole('button',{name:'Close'});if(mobile)await close.tap();else await close.click();
  await page.evaluate(()=>{
   const pool=window.__city.bridges.find(b=>!b.minor&&b.group.visible).p;
   window.__trade.showTrade(-1,{pool,xrp:5,estimate:true,kind:'OfferCreate',replay:1,from:'unknown',to:'unknown'});
  });
  assert.match(await card.innerText(),/Pool touched · direction unavailable/);
  assert.match(await card.innerText(),/estimated equivalent/);
  assert.ok(await card.getByRole('button',{name:'Ship has docked'}).isDisabled());
  if(mobile)await close.tap();else await close.click();
  assert.deepEqual(faults,[]);
  console.log(tag,JSON.stringify(result));await ctx.close();
 }
}finally{await browser.close();}
