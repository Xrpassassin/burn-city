// Actual isolated WebSocket protocol race. Native E/USE is tested separately.
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {SHARED_TRAFFIC,sharedTrafficPose} from '../client/js/city-shared-traffic-core.mjs';
const origin=process.argv[2];assert.ok(origin);
const peers=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async (fn,label,ms=6000)=>{const limit=Date.now()+ms;while(Date.now()<limit){const x=fn();if(x)return x;await sleep(20);}throw Error(label);};
function connect(){const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city'),p={ws,events:[],snap:null,welcome:null};peers.push(p);ws.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='w')p.welcome=m;if(m.t==='s')p.snap=m;if(m.t==='wanted'||m.t==='wanted-dialog'||m.t==='cv')p.events.push(m);});return p;}
const send=(p,m)=>p.ws.send(JSON.stringify(m));
try{
 const [a,b,c]=[connect(),connect(),connect()];
 await wait(()=>peers.every(p=>p.welcome),'three XRPL welcomes');assert.ok(peers.every(p=>p.welcome.movingTraffic?.[0]?.length===6));
 const first=a.welcome.movingTraffic[0],theta=Math.atan2(first[2],first[1])+19/SHARED_TRAFFIC.radius;
 const pos={...sharedTrafficPose(theta),y:0},ground={t:'p',x:pos.x,y:0,z:pos.z,r:0,md:'w',layoutV:a.welcome.fightLayout.v};
 for(const p of peers)send(p,ground);
 await wait(()=>peers.every(p=>p.snap?.p?.some(r=>r[0]===p.welcome.id)),'accepted ground snapshot');
 const action={t:'wanted',op:'courier-stop',car:SHARED_TRAFFIC.id,layoutV:ground.layoutV};
 send(c,action);
 for(const p of [a,b])send(p,{t:'wanted',op:'street-start',layoutV:ground.layoutV});
 await wait(()=>[a,b].every(p=>p.events.some(e=>e.id===p.welcome.id&&e.active&&e.why==='street-start')),'explicit active entries');
 for(const p of [a,b])send(p,ground);
 await wait(()=>[a,b].every(p=>p.snap?.wanted?.some(r=>r[0]===p.welcome.id&&r[6]===ground.layoutV)),'fresh active foot readiness');
 // A fresh active accepted ground pose outside the actual server range
 // must be rejected before the same stationary players receive the car.
 const out=a.snap?.movingTraffic?.[0];assert.ok(out?.[5]==='rolling'&&Math.hypot(out[1]-pos.x,out[2]-pos.z)>6.5,'actual out-of-range wire sample');
 send(a,action);
 await wait(()=>a.events.find(e=>e.kind==='courier-unavailable'),'out-of-range action refused');
 assert.equal(a.events.filter(e=>e.why==='courier-stop').length,0);
 assert.equal(a.snap.movingTraffic[0][5],'rolling');
 console.log('Actual active player beyond authoritative range refused; car remains rolling.');
 await wait(()=>{const r=a.snap?.movingTraffic?.[0];return r?.[5]==='rolling'&&Math.hypot(r[1]-pos.x,r[2]-pos.z)<3;},'actual car arrives near both players',6000);
 // Refresh accepted truthful same-location test presence and request both
 // actions together through separate real sockets.
 for(const p of [a,b])send(p,ground);
 for(const p of [a,b])send(p,action);
 const accepted=await wait(()=>a.events.find(e=>e.why==='courier-stop'),'one accepted');
 const rejected=accepted.id===a.welcome.id?b:a;
 await wait(()=>rejected.events.find(e=>e.kind==='courier-busy'),'second receives busy');
 assert.equal(a.events.filter(e=>e.why==='courier-stop').length,1);
 const stopped=await wait(()=>a.snap?.movingTraffic?.[0]?.[5]==='stopped'&&a.snap.movingTraffic[0],'shared stopped row');
 await wait(()=>peers.every(p=>p.snap?.movingTraffic?.[0]?.[4]===stopped[4]),'same stopped revision on three sockets');
 for(const p of peers){assert.deepEqual(p.snap.movingTraffic,[stopped]);assert.ok(!p.snap.cv.some(r=>r[0]===SHARED_TRAFFIC.id));assert.equal(p.snap.wanted.some(r=>r[0]===c.welcome.id),false);}
 assert.ok(a.snap.wanted.every(r=>Math.hypot(r[5].x-pos.x,r[5].z-pos.z)<.15));
 console.log('Actual room race: one accepted, other busy, passive unchanged, same stopped revision '+stopped[4]+' across all three; no lease/claim/teleport.');
}finally{for(const p of peers)p.ws.close();}
