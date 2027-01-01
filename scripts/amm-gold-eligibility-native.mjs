// Isolated actual game entry, with explicitly synthetic API fixtures and
// two-sided swap relay events. Tests PRODUCTION pricing gate without locktest
// override. No real account, payment, trade, or write.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1:/);
const out=process.env.GOLD_ELIGIBILITY_SHOTS||'/tmp/gold-eligibility-qa';
mkdirSync(out,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const data=snapshots.get('/data.js').toString(),eco=JSON.parse(data.slice(data.indexOf('{'),data.lastIndexOf('}')+1));
const priced=p=>p.a==='XRP'||p.b==='XRP'||p.tvl_priced===true;
const big=eco.pools.filter(p=>p.amm&&p.tvl_xrp>5000&&priced(p)).sort((a,b)=>b.tvl_xrp-a.tvl_xrp);
const small=eco.pools.find(p=>p.amm&&p.tvl_xrp<100);
const locks=Object.fromEntries([[big[0],100],[big[1],90.5],[big[2],10],[small,64]].map(([p,share])=>[p.amm,{amm:p.amm,pair:p.a+'/'+p.b,status:'verified',locked_pct:share,locked_lp:1e4*share,lp_supply:1e6,time_locked_pct:0}]));
const poolRows=Object.fromEntries(eco.pools.filter(x=>x.amm).map(p=>[p.amm,{tvl_xrp:p.tvl_xrp,tvl_priced:priced(p),tvl_verified_at:Date.now(),gone:false,locked_pct:p.locked_pct}]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const devices=[['desktop',960,640,false,'medium'],['phone',390,844,true,'low']].filter(v=>!process.env.RAIL_GLOW_DEVICE||process.env.RAIL_GLOW_DEVICE===v[0]);
try{
 for(const [name,width,height,mobile,q] of devices){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const errors=[],writes=[],apiCalls=[];
  let market={v:1,live:false,warming:true,ts:new Date().toISOString(),pools:structuredClone(poolRows),nodes:{}};
  const setMarket=async (patch,poolPatch)=>{market={...market,...patch,v:market.v+1,ts:patch.ts??new Date().toISOString(),pools:poolPatch??market.pools};
   // Same visibility listener as ordinary game resume; no direct pose/state injection.
   await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  };
  await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);return r.abort()}if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname==='/api/amm-lock'){apiCalls.push('locks');const now=Date.now();return r.fulfill({status:200,json:{pools:Object.fromEntries(Object.entries(locks).map(([id,r])=>[id,{...r,t_ms:now,ts:new Date(now).toISOString()}])),tokens:{}}});}if(u.pathname==='/api/eco/live'){apiCalls.push('eco:'+market.v);return r.fulfill({status:200,json:market});}if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
  await ctx.routeWebSocket('**/*',s=>s.close());
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram/i.test(m.text()))errors.push(m.text())});
  try {
   const flags=new URLSearchParams({synccompile:'1',live:'1',noaegis:'1',noenv:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',q,...(mobile?{rt:'byte'}:{})});
   await page.goto(base+'/?'+flags,{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(()=>window.__ready===true&&window.__ammLock?.view&&window.__city?.bridges&&__ammLock.view().pools.some(v=>v.st==='verified'&&v.perm===1)&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
   const warm=await page.evaluate(()=>__ammLock.view().pools.filter(v=>v.st==='verified'&&v.perm>0).map(v=>({perm:v.perm,shown:v.shown,lockedXrp:v.lockedXrp})));
   assert.ok(warm.some(v=>v.perm===1));assert.ok(warm.every(v=>!v.shown&&v.lockedXrp===null),'warm/ancient data with fresh lock proof never turns gold');
   await setMarket({live:true,warming:false});
   await page.waitForFunction(()=>__ammLock.view().pools.some(v=>v.perm===1&&v.shown),null,{timeout:45000});
   // A recent live flag cannot qualify an actually expired or missing per-pool valuation.
   await setMarket({live:true,warming:false,ts:new Date(Date.now()-31*60e3).toISOString()});
   await page.waitForFunction(()=>__ammLock.view().pools.filter(v=>v.perm>0).every(v=>!v.shown&&v.lockedXrp===null),null,{timeout:30000});
   await setMarket({live:true,warming:false});
   await page.waitForFunction(()=>__ammLock.view().pools.some(v=>v.perm===1&&v.shown),null,{timeout:30000});
   const initial=await page.evaluate(()=>{
    const c=__city,rows=__ammLock.view().pools.filter(x=>x.perm>0),gl=c.R.getContext(),a=__ammGold.mesh.geometry.attributes.gShare.array;
    return {rows,shareValues:[...new Set(Array.from(a,x=>Math.round(x*1000)/1000))],verifiedForever:__gold.pools,rails:c.bridges.length,stats:{calls:c.R.info.render.calls,triangles:c.R.info.render.triangles,textures:c.R.info.memory.textures},gl:gl.getParameter(gl.VERSION)};
   });
   assert.ok(initial.rows.some(x=>x.perm===.1&&!x.shown&&x.goldShare===0));
   assert.ok(initial.rows.some(x=>x.perm===.64&&!x.shown&&x.goldShare===0));
   assert.ok(initial.rows.filter(x=>x.shown).every(x=>x.perm>=.15&&x.lockedXrp>=2500));
   const focused=await page.evaluate(()=>{
    const c=__city,b=c.bridges.find(b=>b.goldEligibility?.verified&&b.goldEligibility.share===1&&b.goldEligibility.eligible);
    if(!b)throw Error('full verified fixture missing');
    const mid=b.curve.getPointAt(.5),tan=b.curve.getTangentAt(.5),side=tan.clone().set(tan.z,0,-tan.x).normalize();
    c.orbit.autoRotate=false;c.orbit.enableDamping=false;c.orbit.target.copy(mid);c.C.position.copy(mid).addScaledVector(side,Math.max(8,b.r*14));c.C.position.y+=Math.max(.8,b.r*1.2);c.orbit.update();c.C.updateMatrixWorld(true);
    c.comp.render();
    return {id:b.p.amm,share:b.verifiedGoldShare,locked:b.goldEligibility.lockedXrp,cert:b.verifiedForever};
   });
   assert.equal(focused.share,1);
   await page.screenshot({path:out+'/'+name+'-eligible.png'});
   const originalRows=structuredClone(market.pools),belowRows=structuredClone(market.pools);
   belowRows[focused.id].tvl_xrp=2499.99;
   await setMarket({live:true,warming:false},belowRows);
   await page.waitForFunction(id=>{const b=__city.bridges.find(x=>x.p.amm===id);return b.p.tvl_xrp===2499.99&&b.verifiedGoldShare===0&&!b.verifiedForever;},focused.id,{timeout:45000});
   const down=await page.evaluate(id=>{const b=__city.bridges.find(x=>x.p.amm===id);return {share:b.verifiedGoldShare,fact:b.goldEligibility.share,eligible:b.goldEligibility.eligible,cert:b.verifiedForever,plaque:__gold.pools.includes(b.p.a+'/'+b.p.b)};},focused.id);
   assert.equal(down.share,0);assert.equal(down.fact,1);assert.equal(down.cert,false);assert.equal(down.plaque,false);
   await page.screenshot({path:out+'/'+name+'-below.png'});
   await setMarket({live:true,warming:false},originalRows);
   await page.waitForFunction(id=>__city.bridges.find(x=>x.p.amm===id).verifiedGoldShare===1,focused.id,{timeout:45000});
   const omitted=structuredClone(originalRows);delete omitted[focused.id];
   await setMarket({live:true,warming:false},omitted);
   await page.waitForFunction(id=>{const b=__city.bridges.find(x=>x.p.amm===id);return b.goldEligibility?.lockedXrp===null&&b.goldEligibility.share===1&&b.verifiedGoldShare===0},focused.id,{timeout:45000});
   const staleReserve=structuredClone(originalRows);staleReserve[focused.id].tvl_verified_at=Date.now()-121*60e3;
   await setMarket({live:true,warming:false},staleReserve);
   await page.waitForFunction(({id,stamp})=>{const b=__city.bridges.find(x=>x.p.amm===id);return b.p.tvl_verified_at===stamp&&b.goldEligibility?.lockedXrp===null&&b.goldEligibility.share===1&&b.verifiedGoldShare===0},{id:focused.id,stamp:staleReserve[focused.id].tvl_verified_at},{timeout:45000});
   await setMarket({live:true,warming:false},originalRows);
   await page.waitForFunction(id=>__city.bridges.find(x=>x.p.amm===id).verifiedGoldShare===1,focused.id,{timeout:45000});
   const up=await page.evaluate(id=>{const b=__city.bridges.find(x=>x.p.amm===id);return {share:b.verifiedGoldShare,eligible:b.goldEligibility.eligible,cert:b.verifiedForever};},focused.id);
   assert.equal(up.share,1);assert.equal(up.eligible,true);assert.equal(up.cert,focused.cert);
   const pulse=await page.evaluate(async()=>{
    const c=__city,b=c.bridges.find(x=>x.goldEligibility?.verified&&!x.goldEligibility.eligible&&!x.minor),other=c.bridges.find(x=>x!==b&&!x.minor),src=b.p,alt=other.p;
    const no=()=>Number.isFinite(b.tradePulseAt)?b.tradePulseAt:null,send=(o)=>dispatchEvent(new CustomEvent('bc-amm-trades',{detail:{t:'ammx',x:[o]}}));
    const packet={hash:'a'.repeat(64),amm:src.amm,xrp:.01,from:src.a,to:src.b,t:Date.now(),kind:'Payment'};
    const before=no();
    send({...packet,hash:'b'.repeat(64),t:Date.now()-60000}); const stale=no();
    send({...packet,hash:'c'.repeat(64),from:null});const oneSided=no();
    send({...packet,hash:'demo-fixture'});const demo=no();
    send(packet);const first=no(),untouched=other.tradePulseAt;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const progressed=c.U.t.value;send(packet);const duplicate=no();
    send({...packet,amm:alt.amm,from:alt.a,to:alt.b});const otherAt=other.tradePulseAt;
    return {before,stale,oneSided,demo,first,progressed,untouched:untouched??null,duplicate,otherAt,pool:src.amm,otherPool:alt.amm,firstOp:b.core.material.opacity};
   });
   assert.equal(pulse.before,null);assert.equal(pulse.stale,null);assert.equal(pulse.oneSided,null);assert.equal(pulse.demo,null);assert.ok(Number.isFinite(pulse.first));assert.equal(pulse.untouched,null);assert.ok(pulse.progressed>pulse.first);assert.ok(pulse.duplicate===pulse.first||pulse.duplicate===null);assert.ok(Number.isFinite(pulse.otherAt));
   await page.waitForFunction(({pool,otherPool})=>__city.bridges.filter(b=>[pool,otherPool].includes(b.p.amm)).every(b=>b.tradePulseAt===undefined),pulse,{timeout:30000});
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   const result={warm,staleAndMissingValueAndReserveRejected:true,initial,focused,down,up,pulse,errors,writes,apiCalls};
   writeFileSync(out+'/'+name+'.json',JSON.stringify(result,null,2));
   console.log('PASS actual native gold thresholds and per-pool event pulse',name,JSON.stringify({rows:initial.rows.length,visible:initial.rows.filter(x=>x.shown).length,focused,down,up,pulse,stats:initial.stats}));
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
