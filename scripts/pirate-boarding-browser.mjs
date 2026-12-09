import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:8080';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  for (const id of ['xrpl','solana','sui']) {
    const context=await browser.newContext({viewport:{width:940,height:650},serviceWorkers:'block'});
    const page=await context.newPage();
    await context.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==new URL(base).origin)return r.abort();
      if(u.pathname==='/api/universe/routes')return r.fulfill({json:{landingCities:['solana','sui'],railCities:['xrpl','solana','sui']}});
      if(u.pathname==='/api/universe/market'){
        const chain=u.searchParams.get('city'),symbol=chain==='sui'?'SUI':'SOL';
        return r.fulfill({json:{chain,native:{id:chain,name:symbol,symbol,marketCapUsd:5e9,liquidityUsd:4e5,priceUsd:12},projects:[],pools:[],asOf:Date.now()}});
      }
      if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
      return r.continue();
    });
    try {
      await page.goto(base+'/?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&spacegame=0&gof=0&spacemmo=0'+(id==='xrpl'?'':'&city='+id),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(id=>window.__cityScene===id && window.__cityProps?.partyBarge && document.querySelector('#loader.done'),id,{timeout:120000});
      await page.evaluate(()=>{
        const b=window.__cityProps.partyBarge;
        const {base,dir,v1}=b.berth.decks[0], v=v1-9;
        const c=window.__city;
        if(!window.__walkTo(base.x+dir.x*v,base.z+dir.z*v))throw Error('walk spawn failed');
        c.input.yp.yaw=Math.atan2(-dir.x,-dir.z);
      });
      await page.keyboard.down('w');
      try {
        await page.waitForFunction(()=>{
          const b=window.__cityProps.partyBarge, p=window.__city.P.pos;
          const {base,dir,v1}=b.berth.decks[0];
          return (p.x-base.x)*dir.x+(p.z-base.z)*dir.z > v1+1.5 && Math.abs(p.y-b.berth.deckY)<.12;
        },null,{timeout:18000});
      } finally { await page.keyboard.up('w'); }
      const result=await page.evaluate(()=>{
        const b=window.__cityProps.partyBarge;
        const p=new window.__city.P.pos.constructor();
        const s=b.berth.scale,y=b.berth.deckY;
        const localX=new window.__city.P.pos.constructor(1,0,0).transformDirection(b.root.matrixWorld);
        const d=b.berth.decks[0].dir;
        const side=localX.x*d.x+localX.z*d.z>0?1:-1;
        p.set(side*s*.67,y,s*1.245-3.6*Math.min(1,s/12));
        b.root.localToWorld(p);
        return {onGround:window.__city.P.onGround,roost:Math.abs(window.__city.groundAt(p.x,p.z,99)-y)<.001,label:b.interact(p)?.label};
      });
      assert.ok(result.onGround);
      assert.ok(result.roost);
      assert.match(result.label,/Roost|exhibition/i);
      console.log(id,'walked over gangway seam to grounded deck; Roost grounded and interactive');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
