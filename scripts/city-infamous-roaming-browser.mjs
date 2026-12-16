import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { POST } from '../client/js/city-wanted-rules.mjs';
import { indexBoxes, isMapped, segmentBlocked } from '../client/js/city-layout-core.mjs';

const origin=process.argv[2]||'http://127.0.0.1:8382';
const round1=n=>Math.round(n*10)/10;
function readLayout(){
  return new Promise((resolve,reject)=>{
    const sock=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city');
    const timer=setTimeout(()=>{sock.close();reject(new Error('welcome layout missing'));},8000);
    sock.on('error',reject);
    sock.on('message',raw=>{
      let m;try{m=JSON.parse(raw.toString());}catch{return;}
      if(m.t!=='w'||!m.fightLayout)return;
      clearTimeout(timer);sock.close();resolve(m.fightLayout);
    });
  });
}
function walkStart(view){
  const layout={...view,index:indexBoxes(view.boxes)};
  const clear=p=>isMapped(layout,p)&&[[0.6,0],[-0.6,0],[0,0.6],[0,-0.6]].every(([dx,dz])=>isMapped(layout,{x:round1(p.x+dx),y:0,z:round1(p.z+dz)}));
  const found=[];
  for(let dx=-8;dx<=8;dx+=0.5)for(let dz=-8;dz<=8;dz+=0.5){
    if(Math.hypot(dx,dz)>POST.range-1)continue;
    const start={x:round1(POST.x+dx),y:0,z:round1(POST.z+dz)};
    if(start.x<=-2||!clear(start))continue;
    let blocked=false,prev=start;
    for(let step=1;step<=28;step++){
      const next={x:round1(start.x-step*0.5),y:0,z:start.z};
      if(!clear(next)||segmentBlocked(layout.index,prev,next)){blocked=true;break;}
      prev=next;
      if(prev.x<-8)break;
    }
    if(!blocked&&prev.x<-8)found.push(start);
  }
  found.sort((a,b)=>Math.abs(a.z-POST.z)-Math.abs(b.z-POST.z)||Math.abs(a.x+2)-Math.abs(b.x+2));
  if(found.length)return found[0];
  throw new Error('no open westward walk from the marshal');
}
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:920,height:700}});
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const page=await ctx.newPage();
let id, activation, stoodDown;
let observed;
const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city');
ws.on('message',str=>{const m=JSON.parse(str);if(m.t==='s')observed=m;});
page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
  try {
    const m=JSON.parse(payload);
    if(m.t==='w'&&m.wantedCitywide)id=m.id;
    if(m.t==='wanted'&&m.active&&m.id===id&&!activation)activation=m.pos;
    if(m.t==='wanted'&&!m.active&&m.id===id&&m.why==='leave')stoodDown=true;
  }catch{}
}));
try {
  const start=walkStart(await readLayout());
  console.log('roam start '+start.x+','+start.z+' layout open to the west');
  await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:start.x+','+start.z+',0',q:'low',noguide:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Speak to Marshal Vale'}).click({timeout:90000});
  await page.getByRole('button',{name:'Defy the marshal · opt into PvP'}).click();
  await page.getByRole('progressbar',{name:'Shield'}).waitFor();
  assert.ok(id&&activation);
  await page.waitForFunction(({x,z})=>Math.hypot(window.__city.P.pos.x-x,window.__city.P.pos.z-z)<.15,activation);
  const before=await page.evaluate(()=>window.__city.P.pos.toArray());
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyA');
  try {
    await page.waitForFunction(()=>window.__cityWanted.active&&window.__city.P.pos.x< -8,null,{timeout:25000});
  } finally {
    await page.keyboard.up('KeyA');
    await page.keyboard.up('ShiftLeft');
  }
  let peerPose;
  for(let tries=0;tries<160;tries++){
    const participant=observed?.wanted?.find(r=>r[0]===id);
    const player=observed?.p?.find(r=>r[0]===id);
    if(participant?.[5]?.x< -8&&player?.[3]< -8){peerPose=participant[5];break;}
    await new Promise(r=>setTimeout(r,70));
  }
  assert.ok(peerPose,'passive client observes Wanted player across the old Plaza boundary');
  const last=await page.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(last[0]<before[0]-4);
  await page.waitForFunction(()=>window.__citySpace?.ready,null,{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})),true);
  await page.waitForFunction(()=>window.__cityWanted.active && document.querySelector('#bcSpStatus')?.textContent.includes('Intercepted'),null,{timeout:18000});
  await page.waitForFunction(()=>window.__cityWanted.active && window.__citySpace.state().stage==='parked',null,{timeout:18000});
  const grounded = await page.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(Math.hypot(last[0]-grounded[0],last[2]-grounded[2])<.5,'remains INFAMOUS back at origin');
  const stand=page.getByRole('button',{name:'Stand down',exact:true});
  await stand.waitFor({state:'visible',timeout:20000});
  await stand.click();
  await page.waitForFunction(()=>!window.__cityWanted.active);
  assert.ok(stoodDown,'server confirmed the player chose Stand down rather than expiring or disconnecting');
  const stopped=await page.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(Math.hypot(stopped[0]-last[0],stopped[2]-last[2])<.5);
  console.log('Full city: INFAMOUS starts in place, walks out of Plaza, remains visible to a passive WebSocket, gets intercepted without losing Wanted, and stands down in place');
} finally { ws.close();await browser.close(); }
