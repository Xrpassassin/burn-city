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
 console.log('Stand down during a seat handoff releases the car and keeps the curb position');
}finally{driver.close();observer.close();}
