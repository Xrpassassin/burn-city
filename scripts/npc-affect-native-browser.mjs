// Real local city server + its actual shared-world DB and public snapshot.
// Only the fictional accepted events are seeded in an isolated test file;
// no injected actor pose, no mocked transport, no live data or wallet.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createNpcWorld } from '../server/npc-world.mjs';
const origin=new URL(process.argv[2]).origin, data=process.argv[3];
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(data&&process.env.DRY_RUN==='true','isolated dry-run fixture only');
const db=createNpcWorld({filename:resolve(data,'npc-world.db')});
const hit=async()=>await (await fetch(origin+'/api/npcs/world')).json();
for(let i=0;i<3;i++)assert.equal(db.verified({key:'affect-preview-danger-'+i,npc:'dex',kind:'danger',place:'spawn'}).status,'confirmed');
const first=await hit(),dex=first.npcs.find(r=>r.id==='dex');assert.equal(first.source,'shared-server');assert.equal(dex.state.episodes.filter(e=>e.kind==='danger').length,3);
const evidence=[];let recovered=false;
const viewports=[['desktop',960,640,false],['phone',390,844,true]];
async function open(name,w,h,touch,rollback=false){
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const c=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),ws=>ws.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
 const url=origin+'/?'+new URLSearchParams({mode:'explore',pos:'2.8,55.8,0',q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',shot:'1',debug:'1',weather:'clear',tod:'.85',citysrv:origin,...(rollback?{aionaffect:'0'}:{})});
 const read=()=>p.evaluate(()=>{const a=window.__cityCitizens?.agents?.find(o=>o.named?.id==='dex'),s=a?.slot,b=s?.bones,ch=b?.chest,neck=b?.neck;
 const angle=x=>x&&s?.saved?.has(x)?x.quaternion.angleTo(s.saved.get(x)):0;
 return {ready:window.__cityCitizens?.ready,mode:window.__npcLife?.shared()?.mode,npc:{x:a?.x,z:a?.z,hidden:a?.hidden,slot:!!s,root:s?.root.visible,revision:a?.mind?.revision,episodes:a?.mind?.episodes,affect:a?.affectVisual?.sample,values:a?.affectVisual?.values,body:angle(ch),head:angle(neck),rootSame:s?Math.hypot(s.root.position.x-a.x,s.root.position.z-a.z)<.001:false,sharedState:a?.sharedResidentState},stats:window.__cityCitizens?.stats,player:window.__city?.P?.pos};});
 try{
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__cityCitizens?.ready&&window.__ready&&window.__npcLife?.shared()?.mode==='shared'&&document.querySelector('#loader.done')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:150000});
  // Use existing player walk route (no page-injected NPC movement).
  await p.waitForFunction(()=>{const city=window.__city,a=window.__cityCitizens.agents.find(x=>x.named?.id==='dex');if(!a||a.hidden||!city.P.onGround)return false;
   if(a.slot?.root.visible)return true;
   const all=window.__npcChat.candidates();
   for(const[dx,dz]of[[1.1,0],[-1.1,0],[0,1.1],[0,-1.1],[1,1],[-1,-1]]){
    const x=a.x+dx,z=a.z+dz;if(all.some(v=>v.id!=='dex'&&Math.hypot(v.x-x,v.z-z)<1.8)||city.colliders.some(v=>v.r>0&&Math.hypot(v.x-x,v.z-z)<v.r+.5))continue;
    if(window.__walkTo(x,z,a))return true;
   }return false;},null,{timeout:40000});
  await p.waitForFunction(({rollback})=>{const a=window.__cityCitizens.agents.find(x=>x.named?.id==='dex');
    return a?.slot?.root.visible&&a.mind?._shared&&a.mind.episodes.length>=3&&(rollback?!a.affectVisual:a.affectVisual?.sample?.affect==='frightened'&&a.affectVisual.values[5]>.9);
  },{rollback},{timeout:60000});
  const row=await read();assert.deepEqual(row.npc.episodes,dex.state.episodes);assert.ok(row.npc.rootSame);assert.ok(row.stats.near<=row.stats.budget.near);
  assert.ok(!row.npc.hidden&&row.npc.slot&&row.npc.root);assert.deepEqual(errors,[]);
  if(rollback)assert.equal(row.npc.affect,undefined);else{assert.equal(row.npc.affect.affect,'frightened');assert.ok(row.npc.body>.07,'actual scanned rig chest offset');assert.ok(row.npc.head>.04,'actual neck offset');}
  console.log(name,rollback?'rollback':'initial',JSON.stringify(row));evidence.push({name,rollback,row});
  if(!rollback&&name==='phone'){
   // A server-verified recovery series, through the existing canonical reducer.
   // A live viewer must recover from its next ordinary shared-memory poll.
   for(let i=0;i<8;i++)assert.equal(db.verified({key:'affect-preview-help-'+i,npc:'dex',kind:'help',place:'spawn'}).status,'confirmed');
   const next=await hit(),expected=next.npcs.find(r=>r.id==='dex').state.episodes;
   await p.waitForFunction(()=>{const a=window.__cityCitizens.agents.find(x=>x.named?.id==='dex');return a?.slot?.root.visible&&a.affectVisual?.sample.affect==='content'&&a.affectVisual.values[0]>.035&&a.affectVisual.values[1]<-.025;},null,{timeout:75000});
   const after=await read();assert.deepEqual(after.npc.episodes,expected);assert.ok(after.npc.rootSame);assert.ok(after.npc.body>.03&&after.npc.body<.055);assert.deepEqual(errors,[]);recovered=true;
   console.log(name,'recovered via actual second snapshot',JSON.stringify(after));evidence.push({name,recovered,row:after});
  }
  await p.screenshot({path:resolve(process.env.AFFECT_SHOTS||'/tmp',name+(rollback?'-rollback':'')+'-affect.png')});
 }catch(e){console.log(name,'diagnostic',JSON.stringify({errors,read:await read().catch(()=>null)}));throw e;}
 finally{await c.close();await browser.close();}
}
try{
 // Rollback while the same actual danger receipt remains present.
 await open(...viewports[0],true);
 for(const v of viewports)await open(...v);
 assert.ok(recovered);assert.equal(evidence.filter(e=>!e.rollback&&!e.recovered).length,2);
 console.log('actual shared-world receipts identical for desktop and simulated phone; native recovery and rollback passed');
}finally{db.close();}
