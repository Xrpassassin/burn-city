import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8080';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const [width,height,touch] of [[1000,720,false],[390,844,true]]){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  try{
   let polls=0,models=0;
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base)return r.abort();
    if(u.pathname.endsWith('/cinder-airport-preview.glb'))models++;
    if(u.pathname==='/api/space/gof/cinder')polls++;
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});
    return r.continue();
   });
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   await p.goto(base+'/?mode=explore&pos=225,-590,0&q=low&noguide=1&noenv=1&synccompile=1&live=0&noaegis=1&spacetest=1&fleet=0&spacemmo=0&skybox=0&cinderArt=1',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__citySpace?.cinder?.()?.art==='airport-preview'&&window.__citySpace.cinder().landmark,null,{timeout:90000});
   const art=await p.evaluate(async()=>{
    const {Box3,Vector3}=await import('three');
    const station=window.__city.S.getObjectByName('Cinder Battery · Airport');
    const group=station.children.at(-1), size=new Box3().setFromObject(group).getSize(new Vector3());
    return {span:Math.max(size.x,size.y,size.z),allocated:window.__citySpace.cinder().allocated};
   });
   assert.equal(models,1);
   assert.equal(polls,0);
   assert.ok(Math.abs(art.span-7.5)<.01 && !art.allocated);
   assert.deepEqual(faults,[]);
   console.log(width+'×'+height+': visible fixed game prop, one asset load, no event requests');
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
