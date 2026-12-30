// Exact isolated renderer + shared actor regression. No movement injection:
 // normal shared actor receipt and native keyboard/joystick player movement.
import A from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {MART_LOCATION} from '../client/js/city-aion-mart-core.mjs';
import {CITY_CURB_FLEET} from '../client/js/city-curb-fleet.mjs';
import WebSocket from 'ws';
const base=new URL(process.argv[2]).origin;A.equal(new URL(base).hostname,'127.0.0.1');
const shots=resolve(process.env.NPC_DOOR_SHOTS||'/tmp/npc-door-shots');mkdirSync(shots,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const views=[],sockets=[];
const wait=async(fn,msg,ms=90000)=>{let end=Date.now()+ms;while(Date.now()<end){const x=fn();if(x)return x;await delay(80);}throw Error(msg)};
const officer=m=>m?.residents?.find(r=>r[0]==='rowan-hale');
const raw=()=>{const c={ws:new WebSocket(base.replace(/^http/,'ws')+'/?mode=city&city=xrpl'),events:[],rows:new Map()};sockets.push(c);c.ws.on('message',d=>{const m=JSON.parse(d);if(m.t==='w')c.w=m;if(m.t==='s')c.s=m;if(officer(m))c.rows.set(officer(m)[6],officer(m));if(['wanted','cv'].includes(m.t))c.events.push(m);});return c};
const send=(c,m)=>c.ws.send(JSON.stringify(m));
const ground=(c,x,z)=>({t:'p',x,y:0,z,r:0,md:'w',layoutV:c.w.fightLayout.v});
const yaw=MART_LOCATION.anchor.yaw, local=(x,z)=>[MART_LOCATION.anchor.x+x*Math.cos(yaw)+z*Math.sin(yaw), MART_LOCATION.anchor.z-x*Math.sin(yaw)+z*Math.cos(yaw)];
async function open(mobile){
 const ctx=await b.newContext({viewport:mobile?{width:390,height:844}:{width:960,height:640},deviceScaleFactor:.6,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),ws=>ws.close());
 const p=await ctx.newPage(),v={p,ctx,mobile,errors:[],rows:new Map()};views.push(v);p.on('pageerror',e=>v.errors.push(e.message));p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')==='city')ws.on('framereceived',({payload})=>{try{const r=officer(JSON.parse(payload));if(r)v.rows.set(r[6],r)}catch{}})});
 const pos=[...local(-3.25,-1.2),yaw+Math.PI/2].join(',');
 await p.goto(base+'/?'+new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:base,traffic:'1',traffictest:''}),{waitUntil:'commit',timeout:120000});
 await p.waitForFunction(()=>window.__ready&&window.__cityProps?.ready&&window.__cityCitizens?.ready&&window.__cityCitizens.agents.some(a=>a.named?.id==='rowan-hale'&&a.authorityBound)&&window.__city?.comp?.render,null,{timeout:150000});
 const init=await p.evaluate(async()=>{const c=window.__city,props=window.__cityProps,shop=window.__cityLife.shops.find(s=>s.id==='mart'),i=props.doors.findIndex(d=>d.shop==='mart'),d=props.doors[i],panels=props.group.children.filter(m=>m.name==='prop-door'),dist=a=>Math.hypot(a.x-d.x,a.z-d.z);
 window.__doorTrace=[];const orig=c.comp.render;let last=0; c.comp.render=function(...args){const res=orig.apply(this,args);const now=performance.now();if(now-last>65){last=now;const a=window.__cityCitizens.agents.find(a=>a.named?.id==='rowan-hale'),others=window.__cityCitizens.agents.filter(q=>q!==a&&!q.hidden&&!q.ko&&Number.isFinite(q.y)&&Math.abs(q.y)<=.6); window.__doorTrace.push({at:now,distance:dist(a),revision:a.sharedResidentRevision,id:a.named.id,bound:a.authorityBound,phase:a.sharedLifeActivity,door:d.open,player:dist(c.P.pos),playerPose:c.P.pos.toArray(),other:Math.min(Infinity,...others.map(dist)),panels:panels.map(m=>[m.instanceMatrix.array[i*16+12],m.instanceMatrix.array[i*16+14]]),visible:panels.every(m=>m.visible),pos:[a.x,a.z]});}return res;};return {player:dist(c.P.pos),door:d,panels:panels.length,shop:shop.door,oldVisible:window.__cityLife.shopperMesh.visible};});
 console.log('ready',mobile,init);A.ok(init.player>4.5,'player must not trigger');return v;
}
async function playerProof(v){
 const {p,ctx,mobile}=v;await p.bringToFront();
 const state=()=>p.evaluate(()=>window.__doorTrace.at(-1));
 await p.waitForFunction(()=>{const q=window.__doorTrace.at(-1);return q?.door<.12&&q.player>5&&q.distance>3.2&&q.other>3.2},null,{timeout:60000});
 const start=await state();A.ok(start.player>5.5&&start.door<.12);
 let cdp;if(mobile)cdp=await ctx.newCDPSession(p);
 const move=async(sign,condition)=>{
   let release;
   try{
    if(mobile){const b=await p.locator('#joy').boundingBox();A.ok(b);const x=b.x+b.width/2,y=b.y+b.height/2;
      A.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+sign*30}]});
    }else{const key=sign>0?'s':'w';release=()=>p.keyboard.up(key);await p.keyboard.down(key);}
    await p.waitForFunction(condition,null,{timeout:40000,polling:70});
   }finally{if(release)await release();}
 };
 try{
  await move(1,()=>window.__doorTrace.at(-1)?.player<3.95);
  await p.waitForFunction(()=>{const q=window.__doorTrace.at(-1);return q?.door>.65&&q.player<4.5&&q.distance>2.5&&q.other>2.5},null,{timeout:45000});
  const open=await state();A.ok(Math.hypot(open.playerPose[0]-start.playerPose[0],open.playerPose[2]-start.playerPose[2])>1.5,'real player movement');A.ok(new Set(open.panels.map(p=>p.join(','))).size>1);
  await p.screenshot({path:shots+'/'+(mobile?'phone':'desktop')+'-player-open.png'});
  await move(-1,()=>window.__doorTrace.at(-1)?.player>5.5);
  await p.waitForFunction(()=>{const q=window.__doorTrace.at(-1);return q?.door<.12&&q.player>4.5&&q.distance>2.5&&q.other>2.5},null,{timeout:45000});
  const closed=await state();A.deepEqual(v.errors,[]);console.log('native player approach and leave',JSON.stringify({mobile,start,open,closed}));
 }finally{if(cdp)await cdp.detach()}
}

try{
 const actor=raw(),driver=raw(),observer=raw();await wait(()=>[actor,driver,observer].every(c=>c.w&&c.s),'room ready');
 await Promise.all([open(false),open(true)]);
 const bay=CITY_CURB_FLEET[2],p=ground(driver,bay.x+2.15*Math.cos(bay.yaw),bay.z-2.15*Math.sin(bay.yaw));
 send(driver,p);await delay(500);send(driver,{t:'wanted',op:'street-start',origin:{x:p.x,y:0,z:p.z},layoutV:p.layoutV});await wait(()=>driver.events.some(e=>e.t==='wanted'&&e.active),'lease driver');
 send(driver,p);await delay(500);send(driver,{t:'cv',op:'claim-active',id:bay.id});await wait(()=>driver.events.some(e=>e.t==='cv'&&e.op==='granted'&&e.id===bay.id),'grant');await delay(1400);
 const drive=(x,z)=>send(driver,{...p,x,z,cv:[x,z,bay.yaw]});drive(4.1,67.5);await delay(650);drive(4.1,62);await delay(650);
 const keep=setInterval(()=>drive(4.1,62),350);
 try{
  const foot=ground(actor,2.8,55.8);send(actor,foot);await delay(500);send(actor,{t:'wanted',op:'street-start',origin:{x:foot.x,y:0,z:foot.z},layoutV:foot.layoutV});await wait(()=>actor.events.some(e=>e.t==='wanted'&&e.active),'actor');send(actor,foot);await delay(700);send(actor,{t:'wanted',op:'resident-confront',npc:'dex',layoutV:foot.layoutV});await wait(()=>actor.events.some(e=>e.t==='wanted'&&e.why==='resident-confront'),'civic event');await wait(()=>officer(observer.s)?.[9]==='wait','officer crossing wait',50000);
 }finally{clearInterval(keep)}
 await delay(650);drive(9.2,62);
 const keep2=setInterval(()=>drive(9.2,62),350);
 try{
 await wait(()=>officer(observer.s)?.[9]==='counter','counter',60000);
 await delay(5000);
 for(const v of views){
  const trace=await v.p.evaluate(()=>window.__doorTrace);const qualified=trace.filter(q=>q.distance<2.5&&q.player>4.5&&q.other>2.5&&q.visible&&q.door>.3&&q.bound&&v.rows.has(q.revision)&&observer.rows.has(q.revision));
  console.log('trace',v.mobile,JSON.stringify({size:trace.length,near:trace.filter(q=>q.distance<3),qualified:qualified.length,errors:v.errors,initial:trace[0]}));
  A.ok(qualified.length,'genuine shared Rowan opens actual door independently of player/other citizens');
  A.deepEqual(v.rows.get(qualified[0].revision),observer.rows.get(qualified[0].revision));
  const distinct=new Set(qualified[0].panels.map(p=>p.join(',')));A.ok(distinct.size>1,'actual GPU panel instance matrices differ');
  A.deepEqual(v.errors,[]);await v.p.screenshot({path:shots+'/'+(v.mobile?'phone':'desktop')+'-npc-context.png'});
 }
 }finally{clearInterval(keep2)}
 for(const v of views)await playerProof(v);
}finally{for(const c of sockets)c.ws.close();await b.close()}
