import A from 'node:assert/strict';
import { chromium } from 'playwright';

const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const qs='?q=low&noenv=1&synccompile=1&live=0&noaegis=1&noguide=1&planetary=1&skybox=0&space=0&mode=explore&city=xrpl&traffic=1&traffictest&debug=1';
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});

async function enter(touch){
 const ctx=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const p=await ctx.newPage();
 p.on('pageerror',e=>console.error(e));
 await p.goto(base+'/'+qs+'&citysrv='+encodeURIComponent(base),{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__cityCurbCars?.enabled&&window.__traffic?.loaners?.cars.some(c=>c.publicId&&c.on),null,{timeout:90000});
 return p;
}
async function approach(p,id){
 return p.evaluate(id=>{
  const c=window.__city,q=window.__traffic.loaners.cars.find(c=>c.publicId===id);
  c.P.pos.set(q.x+Math.cos(q.yaw)*2.15,0,q.z-Math.sin(q.yaw)*2.15);
  c.P.onGround=true;c.P.vel.set(0,0,0);c.P.spawned=1;
  window.__carFrames=[];
  window.__preRender.push(()=>{
   const pose=c.S.getObjectByName('NPC vehicle handoff');
   if(pose?.visible&&window.__carFrames.length<320)
    window.__carFrames.push([pose.children[1].rotation.y,pose.children[0].position.x]);
  });
  return [q.x,q.z];
 },id);
}
const use=async(p,touch)=>touch?p.locator('#tUse').tap():p.keyboard.press('e');
const waitOptions={timeout:30000};
try{
 const desk=await enter(false), watch=await enter(true);
 const id='curb-21', start=await approach(desk,id); // edge of the eastern district, not the Plaza
 await approach(watch,id);
 await desk.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take '),null,waitOptions);
 await desk.waitForTimeout(1200);
 await use(desk,false);
 await desk.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,waitOptions);
 A.equal(await desk.evaluate(()=>window.__cityWanted.active),false,'confirmation does not silently start mode');
 await use(desk,false);
 await desk.waitForFunction(()=>window.__cityWanted.active&&window.__traffic.loaners.label?.startsWith('Exit '),null,waitOptions);
 const poses=await desk.evaluate(()=>window.__carFrames);
 A.ok(poses.some(([angle,x])=>Math.abs(angle)>.7&&x>1.8),'the driver visibly exits through an open door');
 await watch.waitForFunction(id=>window.__cityCurbCars.rows.some(r=>r[0]===id&&r[1]!==0),id,waitOptions);
 A.equal(await watch.evaluate(()=>window.__cityWanted.active),false,'a passive witness does not enter INFAMOUS');
 await desk.keyboard.down('w');
 try{
  await watch.waitForFunction(({id,start})=>window.__cityCurbCars.rows.some(r=>r[0]===id&&Math.hypot(r[2]-start[0],r[3]-start[1])>.5),{id,start},waitOptions);
 }finally{await desk.keyboard.up('w');}
 const [collected,x,z]=await watch.evaluate(id=>{
  const q=window.__traffic.loaners.cars.find(c=>c.publicId===id);
  return [q.driver,q.x,q.z];
 },id);
 A.ok(collected&&Math.hypot(x-start[0],z-start[1])>.2,'same renderer car available to observer');
 await approach(watch,'curb-27');
 await watch.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take '),null,waitOptions);
 await watch.waitForTimeout(1200);
 await use(watch,true);
 await watch.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,waitOptions);
 await use(watch,true);
 await watch.waitForFunction(()=>window.__cityWanted.active&&window.__traffic.loaners.label?.startsWith('Exit '),null,waitOptions);
 console.log('Desktop outer-district animated seat transition, shared car pose with passive mobile witness, and separate phone-tap district claim passed.');
}finally{await b.close();}
