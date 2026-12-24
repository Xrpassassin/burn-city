import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { CITY_CURB_FLEET } from '../client/js/city-curb-fleet.mjs';

const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const [driver,observer]=Array.from({length:2},()=>new WebSocket(base.replace(/^http/,'ws')+'/?mode=city'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function collect(ws){
 const rows=[];ws.on('message',raw=>rows.push(JSON.parse(raw.toString())));
 return async fn=>{
  for(let i=0;i<100;i++){const v=rows.find(fn);if(v)return v;await delay(40);}
  assert.fail('missing city reply: '+JSON.stringify(rows.slice(-4)));
 };
}
const see=collect(observer), recv=collect(driver), send=(ws,body)=>ws.send(JSON.stringify(body));
try{
 const me=await recv(m=>m.t==='w'); await see(m=>m.t==='w');
 assert.ok(me.curbVehicles);
 const car=CITY_CURB_FLEET[21];
 const x=Math.round((car.x+2.15*Math.cos(car.yaw))*10)/10,z=Math.round((car.z-2.15*Math.sin(car.yaw))*10)/10;
 send(driver,{t:'p',x,y:0,z,r:0,md:'w'});
 await see(m=>m.t==='s'&&m.p.some(r=>r[0]===me.id&&r[3]===x&&r[5]===z));
 send(driver,{t:'cv',op:'claim-active',id:car.id});
 await recv(m=>m.t==='cv'&&m.op==='denied');
 assert.ok(!(await see(m=>m.t==='s'&&m.p.some(r=>r[0]===me.id))).wanted.some(r=>r[0]===me.id));
 send(driver,{t:'cv',op:'claim',id:car.id});
 await recv(m=>m.t==='cv'&&m.op==='granted');
 await see(m=>m.t==='s'&&m.cv.some(r=>r[0]===car.id&&r[1]===me.id));
 // Simulate the normal visual pose heartbeat before the first drive packet.
 send(driver,{t:'p',x:car.x,y:0,z:car.z,r:0,md:'w'});
 send(driver,{t:'wanted',op:'leave'});
 const leave=await recv(m=>m.t==='wanted'&&m.why==='leave');
 assert.deepEqual(leave.pos,{x,y:0,z},'standing down during the handoff leaves you at the original curb');
 const parked=await see(m=>m.t==='s'&&m.cv.some(r=>r[0]===car.id&&r[1]===0));
 assert.ok(!parked.wanted.some(r=>r[0]===me.id));
 assert.ok(parked.p.some(r=>r[0]===me.id&&r[3]===x&&r[5]===z));
 // Reconnect-equivalent passive status after revocation: a stale active-only claim
 // must be denied rather than reactivating the freshly stood-down driver.
 // The same real socket has already sent five messages. Respect the
 // existing six-per-second room message cap before the fresh pose + claim;
 // otherwise the last request can be dropped rather than explicitly denied.
 await delay(1100);
 const rejectedAt=Date.now();
 send(driver,{t:'p',x,y:0,z,r:0,md:'w'});
 let deniedAfterLeave=false;
 driver.on('message',raw=>{const m=JSON.parse(raw.toString());if(m.t==='cv'&&m.op==='denied'&&Date.now()>=rejectedAt)deniedAfterLeave=true;});
 send(driver,{t:'cv',op:'claim-active',id:car.id});
 for(let i=0;i<100&&!deniedAfterLeave;i++)await delay(40);
 assert.ok(deniedAfterLeave,'stale active-only claim rejected after stand down');
 let freshPassive;
 observer.on('message',raw=>{const m=JSON.parse(raw.toString());if(m.t==='s'&&m.p.some(r=>r[0]===me.id))freshPassive=m;});
 send(driver,{t:'p',x,y:0,z,r:0,md:'w'});
 for(let i=0;i<100&&!freshPassive;i++)await delay(40);
 assert.ok(freshPassive,'fresh observer snapshot after active-only denial');
 assert.ok(!freshPassive.wanted.some(r=>r[0]===me.id));
 assert.ok(!freshPassive.cv.some(r=>r[0]===car.id&&r[1]===me.id));
 console.log('Stand down during a seat handoff releases the car and keeps the curb position; active-only claims cannot opt in or re-enter');
}finally{driver.close();observer.close();}
