import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { POST } from '../client/js/city-wanted-rules.mjs';
import { indexBoxes, isMapped, segmentBlocked } from '../client/js/city-layout-core.mjs';

const origin=process.argv[2]||'http://127.0.0.1:8382';
const round1=n=>Math.round(n*10)/10;
// Both the native pose packet and the server snapshot round to tenths of a
// metre. Walk a quarter metre beyond the old boundary so the exact same
// strict remote assertion cannot be stranded at -8.0 by pose quantization.
const plazaBoundary=-8;
const walkTarget=plazaBoundary-.25;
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
      if(prev.x<walkTarget)break;
    }
    if(!blocked&&prev.x<walkTarget)found.push(start);
  }
  found.sort((a,b)=>Math.abs(a.z-POST.z)-Math.abs(b.z-POST.z)||Math.abs(a.x+2)-Math.abs(b.x+2));
  if(found.length)return found[0];
  throw new Error('no open westward walk from the marshal');
}
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:920,height:700}});
await ctx.routeWebSocket(url => url.origin !== origin.replace(/^http/, 'ws'), socket => socket.close());
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const page=await ctx.newPage();
let id, activation, stoodDown;
const started=Date.now(), wire=[];
let phase='load', lastSentPose, largestPoseGap=0, pursuing=false;
const record=(kind,value)=>{
  wire.push({ms:Date.now()-started,kind,...value});
  if(wire.length>24)wire.shift();
};
let observed;
const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city');
ws.on('message',str=>{const m=JSON.parse(str);if(m.t==='s')observed=m;});
page.on('websocket',socket=>{
  if(new URL(socket.url()).searchParams.get('mode')!=='city')return;
  socket.on('framesent',({payload})=>{
    try{
      const m=JSON.parse(payload);
      if(m.t==='wanted')record('request',{op:m.op});
      if(m.t==='p'&&pursuing){
        const now=Date.now();
        if(lastSentPose)largestPoseGap=Math.max(largestPoseGap,now-lastSentPose.at);
        lastSentPose={at:now,x:m.x,y:m.y,z:m.z,md:m.md,b:m.b,j:m.j,ship:!!m.sh};
      }
    }catch{}
  });
  socket.on('framereceived',({payload})=>{
    try {
      const m=JSON.parse(payload);
      if(m.t==='w'&&m.wantedCitywide)id=m.id;
      if(m.t==='wanted'&&m.id===id){
        record('authority',{active:m.active,why:m.why,health:m.health,shield:m.shield,pos:m.pos,poseAgeMs:lastSentPose&&Date.now()-lastSentPose.at});
        pursuing=m.active;
      }
      if(m.t==='wanted-correct')record('correct',{pos:m.pos});
      if(m.t==='wanted'&&m.active&&m.id===id&&!activation){activation=m.pos;lastSentPose=undefined;}
      if(m.t==='wanted'&&!m.active&&m.id===id&&m.why==='leave')stoodDown=true;
    }catch{}
  });
});
try {
  const start=walkStart(await readLayout());
  console.log('roam start '+start.x+','+start.z+' layout open to the west');
  await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:start.x+','+start.z+',0',q:'low',noguide:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
  phase='challenge';
  await page.getByRole('button',{name:'Speak to Marshal Vale'}).click({timeout:90000});
  await page.getByRole('button',{name:'Defy the marshal · opt into PvP'}).click();
  await page.getByRole('progressbar',{name:'Shield'}).waitFor();
  assert.ok(id&&activation);
  await page.waitForFunction(({x,z})=>Math.hypot(window.__city.P.pos.x-x,window.__city.P.pos.z-z)<.15,activation);
  const before=await page.evaluate(()=>window.__city.P.pos.toArray());
  phase='walk west';
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyA');
  try {
    await page.waitForFunction(target=>window.__cityWanted.active&&window.__city.P.pos.x<target,walkTarget,{timeout:25000});
  } finally {
    await page.keyboard.up('KeyA');
    await page.keyboard.up('ShiftLeft');
  }
  phase='peer observation';
  let peerPose;
  for(let tries=0;tries<160;tries++){
    const participant=observed?.wanted?.find(r=>r[0]===id);
    const player=observed?.p?.find(r=>r[0]===id);
    if(participant?.[5]?.x<plazaBoundary&&player?.[3]<plazaBoundary){peerPose=participant[5];break;}
    await new Promise(r=>setTimeout(r,70));
  }
  assert.ok(peerPose,'passive client observes Wanted player across the old Plaza boundary');
  const last=await page.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(last[0]<before[0]-4);
  phase='launch readiness';
  await page.waitForFunction(()=>window.__citySpace?.ready,null,{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__citySpace.launch({destination:'free-flight'})),true);
  phase='intercept';
  await page.waitForFunction(()=>window.__cityWanted.active && document.querySelector('#bcSpStatus')?.textContent.includes('Intercepted'),null,{timeout:18000});
  phase='return parked with actionable stand down';
  // Capture a real, enabled, top-hit control in the same rendered frame as
  // the parked pose, then use native pointer input without an extra stability
  // wait. The exact authority leave and position assertions below still apply.
  const parked=await page.waitForFunction(()=>{
    const w=window.__city, button=document.querySelector('.bc-wanted-panel button[aria-label="Stand down"]');
    if(!w||!window.__cityWanted.active||window.__citySpace.state().stage!=='parked'||!button||button.hidden||button.disabled)return false;
    const r=button.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    if(!r.width||!r.height||!button.contains(document.elementFromPoint(x,y)))return false;
    return {grounded:w.P.pos.toArray(),x,y};
  },null,{timeout:18000});
  const {grounded,x,y}=await parked.jsonValue();
  assert.ok(Math.hypot(last[0]-grounded[0],last[2]-grounded[2])<.5,'remains INFAMOUS back at origin');
  phase='stand down click';
  await page.mouse.click(x,y);
  phase='stand down confirmation';
  await page.waitForFunction(()=>!window.__cityWanted.active);
  assert.ok(stoodDown,'server confirmed the player chose Stand down rather than expiring or disconnecting');
  const stopped=await page.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(Math.hypot(stopped[0]-last[0],stopped[2]-last[2])<.5);
  console.log('Full city: INFAMOUS starts in place, walks out of Plaza, remains visible to a passive WebSocket, gets intercepted without losing Wanted, and stands down in place');
} catch (err) {
  // Distinguish a legitimate server clear/catch from a hidden/moving control.
  // Keep the original failure and all success assertions (including why=leave).
  let ui;
  try{
    ui=await Promise.race([page.evaluate(()=>{
      const panel=document.querySelector('.bc-wanted-panel');
      const button=[...(panel?.querySelectorAll('button')||[])].find(b=>b.textContent==='Stand down');
      const rect=button?.getBoundingClientRect();
      return {active:window.__cityWanted?.active,mode:window.__city?.getMode?.(),flight:window.__citySpace?.state?.().stage,
        pos:window.__city?.P?.pos?.toArray(),panelHidden:panel?.hidden,status:panel?.querySelector('.bc-wanted-status')?.textContent,
        buttonHidden:button?.hidden,buttonRect:rect?.toJSON(),visibility:document.visibilityState};
    }),new Promise(resolve=>setTimeout(()=>resolve({unavailable:'renderer unresponsive'}),2000))]);
  }catch(e){ui={unavailable:String(e)};}
  console.error('INFAMOUS roaming failure diagnostic '+JSON.stringify({phase,ms:Date.now()-started,id,wire,
    largestPoseGapMs:largestPoseGap,lastSentPose:lastSentPose&&{...lastSentPose,ageMs:Date.now()-lastSentPose.at},
    peerWanted:observed?.wanted?.find(r=>r[0]===id),peerPlayer:observed?.p?.find(r=>r[0]===id),ui}));
  throw err;
} finally { ws.close();await browser.close(); }
