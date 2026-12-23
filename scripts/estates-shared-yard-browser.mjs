// Local only: exercise the real Estates page and routes with seeded SQLite accounts.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const browserRequire=createRequire(join(process.env.PLAYWRIGHT_DIR||process.cwd(),'package.json'));
const {chromium,webkit}=browserRequire('playwright');
const engine=process.env.ESTATES_BROWSER==='webkit'?'webkit':'chromium';
const dir=mkdtempSync(join(tmpdir(),'estate-yard-browser-'));
Object.assign(process.env,{DATA_DIR:dir,PORT:'0',DRY_RUN:'true',BURN_JOB_IN_SERVER:'false',
  ESTATES_SHARED_YARDS_ENABLED:'1',XRPL_NETWORK:'testnet',XRPL_WSS:'ws://127.0.0.1:1'});
const propertyId='trailer-01',owner='rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV';
const guest='rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';
let worker=null,base='',tokens={};
async function stopServer(){
  if(!worker)return;
  const child=worker;worker=null;
  if(child.exitCode!==null||child.signalCode!==null)return;
  const stopped=once(child,'exit');
  child.kill();await stopped;
}
async function startServer(){
  // Start a normal isolated HTTP process for each fresh browser. The SQLite
  // directory is retained so this also proves the save survives a restart.
  // No test rate-limit overrides, mocked Estates routes, or synthetic IPs.
  await stopServer();
  worker=spawn(process.execPath,['-e',`
    const Pay=require('./server/payments'),{server}=require('./server/server');
    const auth=require('./server/auth-sessions'), [propertyId,owner,guest]=process.argv.slice(1);
    Pay.sdb.prepare('INSERT OR IGNORE INTO estate_property_ownership VALUES(?,?,?,?,?,?)')
      .run(propertyId,owner,'B'.repeat(64),3000000,1,Date.now());
    const sign=acct=>{
      const {sid,exp}=auth.create(acct,{trusted:true});
      return Pay.sign({acct,sid,exp,tr:1});
    };
    const ready=()=>process.send({port:server.address().port,tokens:{[owner]:sign(owner),[guest]:sign(guest)}});
    if(server.listening)ready();else server.once('listening',ready);
  `,propertyId,owner,guest],{stdio:['ignore','inherit','inherit','ipc']});
  const child=worker;
  const meta=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Local Estates server did not start')),25000);
    child.once('message',data=>{clearTimeout(timer);resolve(data);});
    const failed=error=>{clearTimeout(timer);reject(error);};
    child.once('error',failed);
    child.once('exit',code=>failed(Error('Local Estates server exited: '+code)));
  });
  base='http://127.0.0.1:'+meta.port;tokens=meta.tokens;
}
const manifest=JSON.parse(readFileSync(new URL('../client/data/estates-yard-zones-v1.json',import.meta.url)));
const [,,flat]=manifest.plots[propertyId],cells=[];
for(let i=0;i<flat.length;i+=3)cells.push({x:flat[i],z:flat[i+1],level:flat[i+2]});
const [first,second]=cells.filter(c=>c.level===0),x0=Math.min(...cells.map(c=>c.x)),z0=Math.min(...cells.map(c=>c.z));
const width=Math.max(...cells.map(c=>c.x))-x0+1,depth=Math.max(...cells.map(c=>c.z))-z0+1;
const args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'];
const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,
  ...(engine==='chromium'?{args,executablePath:process.env.CHROMIUM_PATH}:{} )});
const timeout=60000;
async function open(context,acct=null){
  // The preview exercises the real Estates API, auth, assets and browser
  // controls; unrelated city feeds and financial-information panels must
  // not exhaust the real shared API limit before this yard save. Financial
  // reads are covered by their own tests; leave their UI unavailable rather
  // than inventing a successful response. Ownership, admission, appearances,
  // expansions, settlement/world and every yard request still hit the server.
  const unrelatedEstateReads=new Set([
    '/api/estates','/api/estates/status','/api/estates/portfolio',
    '/api/estates/payout-preference','/api/estates/upgrade/quote'
  ]);
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if((url.pathname.startsWith('/assets/')&&!url.pathname.startsWith('/assets/estates-kit/'))||
      ['image','media','font'].includes(route.request().resourceType())&&!url.pathname.startsWith('/assets/estates-kit/'))return route.abort();
    if(url.origin!==base||url.pathname.startsWith('/api/')&&!/^\/api\/(estates(?:\/|$)|sessions(?:\/|$))/.test(url.pathname))return route.abort();
    if(route.request().method()==='GET'&&unrelatedEstateReads.has(url.pathname))return route.abort();
    return route.continue();
  });
  if(acct)await context.addInitScript(({token,acct})=>{localStorage.setItem('bcToken',token);localStorage.setItem('bcAcct',acct);},{token:tokens[acct],acct});
  const page=await context.newPage();page.setDefaultTimeout(25000);
  page.on('response', r=>{if(r.url().includes('/api/estates/')&&r.status()>=400)console.log('Estates response',r.status(),r.url());});
  page.on('pageerror',e=>console.log('browser error:',e.message));
  const url=base+'/?noguide=1&synccompile=1&trustask=0&live=0&q=low&view=street&estateProperty='+propertyId;
  const yardRead=page.waitForResponse(r=>r.url().endsWith('/api/estates/yards')&&r.ok(),{timeout});
  yardRead.catch(()=>{});
  await page.goto(url,{waitUntil:'domcontentloaded',timeout});
  console.log("Loaded Estates page",page.url());
  await page.waitForFunction(()=>window.__ready&&window.__estatesIslandLive?.manifest,null,{timeout});
  console.log("Estates controller is available");
  await page.waitForFunction(()=>window.__estatesIslandLive?.active,null,{timeout});
  await yardRead;
  console.log('Yard feature loaded',acct?'owner':'visitor');
  return page;
}
async function tapCell(page,cell){
  const map=page.getByRole('dialog',{name:'Edit yard'}).locator('canvas');
  await map.scrollIntoViewIfNeeded();
  const r=await map.boundingBox();
  await page.touchscreen.tap(r.x+(cell.x-x0+.5)*r.width/width,r.y+(cell.z-z0+.5)*r.height/depth);
}
const touch=(width,height)=>browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block'});
async function editor(page){
  const propEdit=page.locator('#bcEstatesWorldPrompt').getByRole('button',{name:'Edit',exact:true});
  await propEdit.tap({timeout});
  await page.getByRole('button',{name:'Edit yard',exact:true}).click({timeout});
  const dlg=page.getByRole('dialog',{name:'Edit yard'});
  try{await dlg.waitFor({timeout:8000});}catch(e){
    console.error(await page.locator('#bcEstatesLivePrompt').textContent());throw e;
  }
  return dlg;
}
function inWorld(page,n){
  return page.waitForFunction(([id,count])=>window.__city?.S?.getObjectByName('estate-shared-yard:'+id)?.children.length===count,
    [propertyId,n],{timeout});
}
let code=0;
try{
  await startServer();
  const phone=await touch(390,844),page=await open(phone,owner),dlg=await editor(page);
  await dlg.getByRole('combobox',{name:'Choose building piece'}).selectOption('crate');
  await tapCell(page,first);
  await dlg.getByRole('button',{name:'Rotate',exact:true}).tap();
  await dlg.getByRole('button',{name:'Place',exact:true}).tap();
  await dlg.getByRole('button',{name:'Move',exact:true}).tap();
  await tapCell(page,second);
  await dlg.getByRole('button',{name:'Confirm move'}).tap();
  await dlg.getByRole('button',{name:'Copy',exact:true}).tap();
  await tapCell(page,first);
  await dlg.getByRole('button',{name:'Place',exact:true}).tap();
  assert.match(await dlg.locator('[data-yard="info"]').textContent(),/2 \/ 64/);
  await dlg.getByRole('button',{name:'Undo',exact:true}).tap();
  assert.match(await dlg.locator('[data-yard="info"]').textContent(),/1 \/ 64/);

  const preSave=await fetch(base+'/api/estates/yards');
  assert.ok(preSave.ok,'pre-save yard listing must succeed, status '+preSave.status);
  assert.equal((await preSave.json()).yards.length,0,'no save while previewing');
  await dlg.getByRole('button',{name:'Clear lot',exact:true}).tap();
  assert.match(await dlg.locator('[data-yard="info"]').textContent(),/1 \/ 64/);
  await dlg.getByRole('button',{name:'Confirm clear',exact:true}).tap();
  assert.match(await dlg.locator('[data-yard="info"]').textContent(),/0 \/ 64/);
  await dlg.getByRole('button',{name:'Undo',exact:true}).tap();
  assert.match(await dlg.locator('[data-yard="info"]').textContent(),/1 \/ 64/);
  await dlg.getByRole('button',{name:'Save yard'}).tap();
  await dlg.getByText('Yard saved. Visitors can see it.').waitFor();
  await dlg.getByRole('button',{name:'Close',exact:true}).tap();
  await inWorld(page,1);
  await phone.close(); // Owner offline.
  await startServer();
  const landscape=await touch(667,375),visitor=await open(landscape);
  await inWorld(visitor,1);
  const visible=await visitor.evaluate(id=>{
    const root=window.__city.S.getObjectByName('estate-shared-yard:'+id);
    return {x:root.children[0].position.x,z:root.children[0].position.z,yaw:root.children[0].rotation.y};
  },propertyId);
  assert.deepEqual(visible,{x:manifest.plots[propertyId][0]+second.x+.5,z:manifest.plots[propertyId][1]+second.z+.5,yaw:Math.PI/2});
  const postSave=await fetch(base+'/api/estates/yards');
  assert.ok(postSave.ok,'persisted yard listing must succeed, status '+postSave.status);
  const layout=(await postSave.json()).yards[0];
  assert.deepEqual(Object.keys(layout).sort(),['propertyId','props','revision']);
  for(const [token,status] of [[null,401],[tokens[guest],403]]){
    const denied=await fetch(base+'/api/estates/yard',{method:'POST',headers:{'content-type':'application/json',
      ...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify({...layout,version:1})});
    assert.equal(denied.status,status);
  }
  await landscape.close();
  await startServer();
  const ownAgain=await touch(667,375),reloaded=await open(ownAgain,owner),landscapeDlg=await editor(reloaded);
  const bounds=await landscapeDlg.boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=667&&bounds.y>=0&&bounds.y+bounds.height<=375);
  assert.match(await landscapeDlg.locator('[data-yard="info"]').textContent(),/1 \/ 64/);
  await ownAgain.close();
  console.log('Shared yard: phone place/move/rotate/save, anonymous visitor, owner reload and permissions passed');
}catch(e){console.error(e);code=1;}
finally{await browser.close();await stopServer();rmSync(dir,{recursive:true,force:true});}
process.exit(code);
