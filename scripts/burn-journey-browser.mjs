// Real scene and real Fly controls; synthetic read-only ledger fixture only.
// No black-hole test teleport, injected camera pose, or replay shortcuts.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8080').origin;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const timeout=180000, now=Date.now()-1000;
// Use a genuine city pool ID and explicit synthetic priced-reserve timestamp.
// Old static data must never qualify merely because the lock API is fresh.
const rawData=await fetch(origin+'/data.js').then(r=>{assert.ok(r.ok);return r.text();});
const open=rawData.indexOf('{'),close=rawData.lastIndexOf('}'),eco=JSON.parse(rawData.slice(open,close+1));
const chosen=eco.pools.filter(p=>!p.gone&&(p.a==='XRP'||p.b==='XRP')&&p.tvl_xrp*.64>=2500).sort((a,b)=>b.tvl_xrp-a.tvl_xrp)[0];
assert.ok(chosen?.amm,'committed geometry contains a substantive XRP pool');
const freshData=structuredClone(eco);freshData.live=true;freshData.warming=false;freshData.ts=new Date(now).toISOString();
const quote=freshData.pools.find(p=>p.amm===chosen.amm);quote.tvl_priced=true;quote.tvl_verified_at=now;
const pricedData=rawData.slice(0,open)+JSON.stringify(freshData)+rawData.slice(close+1);
const tokens=Object.fromEntries([
 ['IMM','rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP','IMM',36],
 ['XRPyro','rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va','58525079726F0000000000000000000000000000',92]
].map(([token,issuer,currency,removed_pct])=>[token,{token,t_ms:now,issuer_keys_disabled:true,supply_reconciliation:{
 token,issuer,currency,status:'verified',method:'verified_launch_vs_outstanding_v1',ledger_index:107955066,launch_ledger:90000000,ledger_hash:'A'.repeat(64),issuance_hash:'B'.repeat(64),t_ms:now,removed_pct
}}]));
const read=()=>{const lock=window.__ammLock,city=window.__city,v=lock.view();
 return {holes:lock.holes(),counts:lock.objs.map(o=>o.count),
 picks:city.pick.filter(o=>o.userData?.kind==='ammlock').map(o=>o.userData.token).sort(),
 tokens:v.tokens.map(({token,st,f})=>({token,st,f})),pools:v.pools.map(({amm,st,perm,tl,shown,goldShare})=>({amm,st,perm,tl,shown,goldShare})),
 world:window.__bhDive.state(),burnRoof:city.N.BURN.top||city.N.BURN.h};
};
const out='burn-journey-shots';await mkdir(out,{recursive:true});
try {
 for(const [tag,viewport,mobile] of [['desktop',{width:1000,height:680},false],['phone',{width:390,height:844},true],['landscape',{width:568,height:320},true]]){
  const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',reducedMotion:mobile?'reduce':'no-preference'});
  const amm=chosen.amm,poolRecord={[amm]:{amm,ts:new Date(now).toISOString(),t_ms:now,status:'verified',locked_pct:64,time_locked_pct:0}};let valuationFresh=false;
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/data.js')return r.fulfill({status:200,contentType:'application/javascript',body:valuationFresh?pricedData:rawData});
   if(u.pathname==='/api/amm-lock')return r.fulfill({json:{v:1,ts:new Date(now).toISOString(),tokens,pools:poolRecord||{}}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
   return r.continue();
  });
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  const page=await ctx.newPage(),faults=[];
  page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text());});
  const common='/?q=low&noenv=1&noguide=1&live=0&noaegis=1&synccompile=1&space=0&debug=1&weather=clear&tod=.32';
  const boot=async q=>{
   await page.goto(origin+common+q,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&document.querySelector('#loader.done')&&window.__info?.calls>0&&window.__ammLock?.data&&window.__bhDive?.ready,null,{timeout});
   await page.waitForFunction(()=>window.__buildings2?.ready===true,null,{timeout});
   await page.waitForFunction(()=>window.__ammLock.view().tokens.some(t=>t.token==='IMM'&&t.st==='verified'),null,{timeout});
  };
  await boot('');
  const stale=await page.evaluate(read);
  assert.ok(stale.pools.some(p=>p.amm===amm&&!p.shown&&p.perm===.64&&p.goldShare===0),'fresh lock fact with stale market data is not gold');
  valuationFresh=true;await boot('');
  const old=await page.evaluate(read),b=old.holes.find(h=>h.token==='BURN');
  assert.ok(old.holes.some(h=>h.token==='IMM')&&old.holes.some(h=>h.token==='XRPyro'));
  assert.ok(old.pools.some(p=>p.amm===amm&&p.shown&&p.perm===.64&&p.goldShare===.64),'fresh qualified gold is retained through journey mode');
  assert.ok(b.R>47&&b.R<49);
  // Public share/link camera format. Start at street level below the original BURN tower.
  await boot('&burnjourney=1&mode=fly&cam='+[b.x,4,b.z,b.x,b.y+215.62,b.z].join(','));
  const actual=await page.evaluate(read),h=actual.holes[0];
  assert.equal(actual.holes.length,1);assert.equal(h.token,'BURN');assert.deepEqual(actual.counts,[1,1]);assert.deepEqual(actual.picks,['BURN']);
  assert.deepEqual(actual.tokens,old.tokens);assert.deepEqual(actual.pools,old.pools);
  assert.ok(h.R>61&&h.R<62&&h.y-b.y>210&&h.y-b.y<221&&h.y-h.R*1.45>actual.burnRoof+8,JSON.stringify({b,h}));
  const info=()=>page.evaluate(()=>({state:window.__bhDive.state(),y:window.__city.C.position.y,mode:window.__burnMode(),hud:!document.querySelector('#bhHud').hidden}));
  const init=await info();assert.ok(init.y<8&&init.mode==='fly'&&!init.state.pass&&init.state.warp===1);
  assert.equal(init.state.horizonS,mobile?3.2:6.2);
  const cdp=mobile?await ctx.newCDPSession(page):null;
  const move=async(up,until)=>{
   if(mobile){
    const r=await page.locator(up?'#tUp':'#tDown').boundingBox();
    assert.ok(r&&r.width>0&&r.height>0,'native flight control visible');
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});
   }else await page.keyboard.down(up?'Space':'c');
   try{await page.waitForFunction(until,h,{timeout});}
   finally{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up(up?'Space':'c');}
  };
  await move(true,h=>window.__city.C.position.y>=h.y-2.7*h.R);
  let state=await info();
  assert.equal(state.state.phase,'idle');assert.ok(state.hud&&!state.state.pass&&state.state.warp===1);
  // Verify the actual visible native flight HUD, including signed-out wallet, on both phone orientations.
  const layout=async label=>{
   const probe=()=>{const box=e=>{const r=e?.getBoundingClientRect(),cs=e&&getComputedStyle(e);return r&&r.width>2&&r.height>2&&cs.display!=='none'&&cs.visibility!=='hidden'&&+cs.opacity>0.05?{x:r.left,y:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height}:null};
    const hud=box(document.getElementById('bhHud')),controls={};
    if(!hud)return null;
    for(const id of ['bcWalletChip','vExit','moreBtn','minimap','tUp','tDown','joy','bcMenuGear']){const e=document.getElementById(id),r=box(e);if(!r)continue;
     const hit=document.elementFromPoint((r.x+r.right)/2,(r.y+r.bottom)/2);
     controls[id]={...r,hit:!!hit&&e.contains(hit),hitTarget:hit?.id||hit?.tagName||null,overlap:hud.x<r.right&&hud.right>r.x&&hud.y<r.bottom&&hud.bottom>r.y};}
    return {hud,controls,ok:hud.x>=0&&hud.right<=innerWidth&&hud.y>=0&&hud.bottom<=innerHeight&&Object.values(controls).every(r=>!r.overlap)};
   };
   // Existing HUD-zone observer refreshes measured bounds after the wallet chip becomes visible.
   await page.waitForFunction(probe,null,{timeout:30000}).then(h=>h.dispose());
   await page.waitForFunction(src=>{const hud=document.getElementById('bhHud')?.getBoundingClientRect();if(!hud||!hud.width)return false;return ['bcWalletChip','vExit','moreBtn','minimap','tUp','tDown','joy','bcMenuGear'].every(id=>{const e=document.getElementById(id);if(!e)return true;const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return !r.width||!r.height||cs.display==='none'||cs.visibility==='hidden'||+cs.opacity<=.05||hud.left>=r.right||hud.right<=r.left||hud.top>=r.bottom||hud.bottom<=r.top;});},null,{timeout:30000});
   const r=await page.evaluate(probe);console.log(tag,label,'hud layout',JSON.stringify(r));
   await page.screenshot({path:out+'/'+tag+'-'+label+'.png'});
   assert.ok(r?.ok,JSON.stringify(r));
   if(mobile){assert.ok(r.controls.tUp&&r.controls.tDown);for(const id of ['tUp','tDown','bcWalletChip','vExit'])if(r.controls[id])assert.ok(r.controls[id].hit,id+' must remain hittable: '+JSON.stringify(r.controls[id]));
    const wallet=r.controls.bcWalletChip;
    if(wallet)for(const id of ['tUp','tDown']){const b=r.controls[id];assert.ok(wallet.x>=b.right||wallet.right<=b.x||wallet.y>=b.bottom||wallet.bottom<=b.y,'wallet and '+id+' must not overlap');}
   }
  };
  await layout('quiet');
  await move(true,h=>window.__bhDive.state().pass&&window.__city.C.position.y>=h.y-1.2*h.R);
  state=await info();assert.equal(state.state.phase,'approach');assert.ok(state.state.pass&&state.state.warp>=1);
  await layout('approach');
  // Back away before crossing. Existing hysteresis restores original view.
  await move(false,h=>window.__city.C.position.y<h.y-1.6*h.R&&window.__bhDive.state().phase==='idle');
  state=await info();assert.ok(!state.state.pass&&state.state.warp===1);
  await move(true,()=>['horizon','past'].includes(window.__bhDive.state().phase));
  const escape=page.locator('#bhEscape');
  await escape.waitFor({state:'visible',timeout});
  const past=await page.evaluate(()=>({phase:window.__bhDive.state().phase,day:window.__bhDive.state().past,expected:Math.max(0,window.HISTORY.tok.BURN.l-14),replay:document.body.classList.contains('rpOn')}));
  assert.deepEqual(past,{phase:'past',day:past.expected,expected:past.expected,replay:true});
  await page.screenshot({path:out+'/'+tag+'-past.png'});
  if(tag==='landscape'){
   const boxes=await page.evaluate(()=>{const box=id=>{const e=document.getElementById(id),r=e?.getBoundingClientRect();return r&&r.width&&r.height?{left:r.left,right:r.right,top:r.top,bottom:r.bottom}:null};return Object.fromEntries(['bhHud','bhEscape','bhStamp','rpBar'].map(id=>[id,box(id)]));});
   const separate=(a,b)=>!a||!b||a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
   console.log(tag,'past layout',JSON.stringify(boxes));assert.ok(boxes.bhHud&&boxes.bhEscape&&boxes.rpBar);
   for(const [a,b] of [['bhHud','bhEscape'],['bhStamp','bhEscape'],['bhStamp','bhHud'],['bhStamp','rpBar'],['bhEscape','rpBar']])assert.ok(separate(boxes[a],boxes[b]),a+' overlaps '+b);
  }

  const hittable=await escape.evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#bhEscape')===e&&r.height>=44});
  assert.ok(hittable);
  if(mobile)await escape.tap();else await escape.click();
  await page.waitForFunction(h=>{
   const s=window.__bhDive.state(),p=window.__city.C.position;
   return ['idle','approach'].includes(s.phase)&&s.payoff&&window.__burnMode()==='fly'&&Math.hypot(p.x-h.x,p.y-h.y,p.z-h.z)>3*h.R&&!s.pass&&s.warp===1;
  },h,{timeout});
  assert.deepEqual(faults,[]);
  console.log(tag,JSON.stringify({b,h,past,returned:await info()}));
  await ctx.close();
 }
}finally{await browser.close();}
