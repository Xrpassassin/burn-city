import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function session(mobile,x) {
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:mobile?{width:390,height:660}:{width:1100,height:700},isMobile:mobile,hasTouch:mobile});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await ctx.newPage();
  const received=[];
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{try {const m=JSON.parse(payload);if(m.t==='wanted'||m.t==='w')received.push(m);}catch{}}));
  page.on('pageerror',e=>console.warn('Page warning:',e.message));
  const q=new URLSearchParams({citysrv:origin,mode:'explore',pos:x+',54,0',quality:'low'});
  await page.goto(origin+'/?'+q,{waitUntil:'domcontentloaded'});
  return {ctx,page,received};
}
async function challenge({page,mobile}) {
  const act=async (name)=> {
    const b=page.getByRole('button',{name,exact:true});
    await b.waitFor({state:'visible',timeout:50000});
    if(mobile)await b.tap();else await b.click();
  };
  await act('Speak to Marshal Vale');
  await act('Defy the marshal · opt into PvP');
  await page.getByRole('progressbar',{name:'Shield'}).waitFor({state:'visible'});
}
try {
  const a=await session(true,4), b=await session(false,5);
  a.mobile=true;
  await Promise.all([a,b].map(s=>s.page.getByRole('button',{name:'Speak to Marshal Vale'}).waitFor({timeout:60000})));
  assert.ok(a.received.find(m=>m.t==='w')?.wantedPreview);
  await challenge(a);
  await b.page.waitForFunction(()=>[...window.__peers.values()].some(p=>p.tag.querySelector('.bc-wanted-badge')));
  assert.equal(await b.page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  assert.equal(await a.page.getByRole('button',{name:'Challenge nearby rival'}).isDisabled(),true);
  await b.page.waitForFunction(()=>window.__city.S.getObjectByName('wanted-patrol-drones')?.count>0);
  await challenge(b);
  const rival=a.page.getByRole('button',{name:'Challenge nearby rival'});
  await rival.waitFor({state:'visible'});
  await a.page.waitForFunction(()=>[...document.querySelectorAll('.bc-wanted-panel button')].find(b=>b.textContent.startsWith('Challenge nearby'))?.disabled===false);
  await a.page.waitForTimeout(1500);
  await rival.tap();
  await b.page.waitForFunction(()=>document.querySelector('.bc-wanted-status').textContent==='A rival hit you');
  await b.page.getByRole('button',{name:'Stand down'}).click();
  await a.page.waitForFunction(()=>document.querySelector('.bc-wanted-panel button:nth-last-child(2)').disabled);
  assert.equal(await b.page.getByRole('progressbar',{name:'Shield'}).isVisible(),false);
  console.log('Phone tap joins the same live city room; desktop sees Wanted badge/patrol while passive; both opt in before damage; stand down restores immunity.');
}finally{await browser.close();}
