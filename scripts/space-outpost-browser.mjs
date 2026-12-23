import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createSpaceGof} from '../server/space-gof.mjs';
import {defaultState} from '../client/space/gof-core.mjs';
import {newWar,SECTOR} from '../client/space/war-core.mjs';

const origin=process.argv[2]||'http://127.0.0.1:8080',guest='testOutpostPilot';
const dir=mkdtempSync(join(tmpdir(),'outpost-playwright-')),file=join(dir,'gof.json');
let clock=Date.UTC(2026,11,8,16);
const temp=createSpaceGof({now:()=>clock});
const key=temp.playerKey({guest}), sector=SECTOR['ash-field'];
writeFileSync(file,JSON.stringify({
 players:{[key]:{s:{...defaultState(),credits:1200,system:'ashfall',faction:'covenant'},at:clock}},
 war:newWar(clock/1000),outposts:{[sector.id]:{faction:'covenant',mine:1,post:1,ore:0,at:clock}},
}));
const g=createSpaceGof({file,now:()=>clock});
const call=async (method,path,data)=>{let result;
 await g.handle({method,headers:{'x-bc-guest':guest}},{},new URL(path,origin),{
  body:async()=>data,who:()=>null,ip:'test',json:(_r,status,json)=>{result={status,json};}});
 return result;
};
const landing=await call('POST','/api/space/gof',{op:'outpost-visit',sector:sector.id,...sector.at});
assert.equal(landing.status,200);
const browser=await chromium.launch({ args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] });
try {
 const context=await browser.newContext({viewport:{width:390,height:760},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin!==origin)return route.abort();
  if(url.pathname==='/api/space/gof'||url.pathname==='/api/space/gof/war')return call(req.method(),url.pathname,req.method()==='POST'?req.postDataJSON():undefined).then(r=>route.fulfill(r));
  return route.continue();
 });
 const page=await context.newPage();await page.goto(origin+'/city-credits.html');
 const issue=()=>page.evaluate(async({id,pose,guest})=>{
  localStorage.setItem('bc_npc_guest',guest);
  const {beginOrbitDescent,orbitStorage}=await import('/space/orbit-return.mjs');
  return beginOrbitDescent(orbitStorage(),id,{...pose,yaw:0,pitch:0,speed:20});
 },{id:sector.id,pose:sector.at,guest});
 let ticket=await issue();assert.match(ticket,/^[a-f0-9]{32}$/);
 await page.goto(origin+`/conquest/?conquesttest=1&coop=0&guns=0&sector=${sector.id}&orbit=${ticket}`);
 await page.locator('#cqDeploy').waitFor();
 await page.evaluate(()=>window.__conquest.finish({win:'p',why:'tickets'}));
 await page.getByRole('button',{name:'Return to Orbit',exact:true}).waitFor();
 // Then use a freshly issued real server surface pass, exercising the full outpost panel and return.
 ticket=await issue();
 await page.goto(origin+`/conquest/?sector=${sector.id}&orbit=${ticket}&visit=${landing.json.visit.token}&me=covenant`);
 await page.getByRole('heading',{name:/Ore Field/}).waitFor();
 await page.getByRole('button',{name:/Upgrade trading post/}).tap();
 await page.getByText('Trading post upgraded.').waitFor();
 await page.getByRole('button',{name:/Refined alloys/}).tap();
 await page.getByText('Refined alloys loaded.').waitFor();
 await page.getByRole('button',{name:/Upgrade mine/}).tap();
 await page.getByText('Local mine upgraded.').waitFor();
 clock+=10*60_000;
 await page.getByRole('button',{name:'Refresh stock'}).tap();
 await page.getByText(/6 of 24 ore stocked/).waitFor();
 await page.getByRole('button',{name:'Load ore into ship'}).tap();
 await page.getByText('6 ore loaded.').waitFor();
 await page.getByRole('button',{name:'Return to Orbit',exact:true}).tap();
 await page.waitForFunction(()=>window.__citySpace?.state?.().stage==='space'&&window.__citySpace.gof?.system==='ashfall',null,{timeout:180000});
 assert.ok(!new URL(page.url()).searchParams.has('orbitReturn'));
 console.log('Mobile Ground Conquest: Return to Orbit CTA, approved outpost visit, post upgrade, cargo trade, mine upgrade, ore loaded, actual Ashfall orbit resumed.');
}finally{await browser.close();g.flush();rmSync(dir,{recursive:true,force:true});}
