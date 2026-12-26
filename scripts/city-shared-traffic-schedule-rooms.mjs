import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {SHARED_TRAFFIC,SHARED_COURIER_DRIVER,sharedTrafficRow} from '../client/js/city-shared-traffic-core.mjs';
const origin=process.argv[2],connect=()=>new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city=xrpl');
const clients=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,why,ms=145000){const until=Date.now()+ms;while(Date.now()<until){const v=fn();if(v)return v;await sleep(30);}assert.fail(why);}
const send=(c,m)=>c.ws.send(JSON.stringify(m));
const ground=c=>({t:'p',x:0,y:0,z:42,r:0,md:'w',layoutV:c.welcome.fightLayout.v});
function open(){
 const ws=connect(),state={ws,rows:new Map(),events:[],welcome:null,snap:null};clients.push(state);
 ws.on('message',raw=>{
  const m=JSON.parse(raw);
  if(m.t==='w'){assert.equal(m.room,'xrpl');state.welcome=m;send(state,ground(state));}
  if(m.t==='s')state.snap=m;
  if(m.t==='w'||m.t==='s'){
   const r=sharedTrafficRow(m.movingTraffic);assert.ok(r);assert.equal(r[6],SHARED_COURIER_DRIVER.id);
   assert.ok(!m.cv?.some(v=>v[0]===SHARED_TRAFFIC.id));state.rows.set(r[4],r);
  }
  if(['cv','wanted','wanted-dialog'].includes(m.t))state.events.push(m);
 });
 return state;
}
try{
 const a=open(),b=open();
 await wait(()=>a.welcome&&b.welcome,'initial room welcome',12000);
 await wait(()=>[a,b].every(c=>c.snap?.p?.some(r=>r[0]===c.welcome.id)),'ground snapshot',12000);
 const stop=await wait(()=>{
  const r=a.snap?.movingTraffic?.[0];return r?.[5]==='service-stop'&&b.snap?.movingTraffic?.[0]?.[4]===r[4]&&r;
 },'shared live stop');
 assert.deepEqual(b.rows.get(stop[4]),stop);assert.ok(Math.hypot(stop[1],stop[2]-SHARED_TRAFFIC.radius)<.1);
 const late=open(); // fresh ordinary welcome, not a replay of a prior contact
 await wait(()=>late.welcome,'late welcome during live dwell',2500);
 assert.deepEqual(late.welcome.movingTraffic,[stop],'same current identity, phase and revision in late welcome');
 send(a,ground(a));send(a,{t:'wanted',op:'street-start',layoutV:ground(a).layoutV});
 await wait(()=>a.events.find(e=>e.id===a.welcome.id&&e.active&&e.why==='street-start'),'explicit active player',2000);
 send(a,ground(a));send(b,ground(b));
 await wait(()=>a.snap?.wanted?.some(r=>r[0]===a.welcome.id&&r[6]===ground(a).layoutV),'active layout and fresh ground',2000);
 send(a,ground(a));send(a,{t:'wanted',op:'courier-stop',car:SHARED_TRAFFIC.id,layoutV:ground(a).layoutV});
 send(b,ground(b));send(b,{t:'cv',op:'claim',id:SHARED_TRAFFIC.id});
 await wait(()=>a.events.some(e=>e.kind==='courier-busy')&&b.events.some(e=>e.t==='cv'&&e.id===SHARED_TRAFFIC.id&&e.op==='denied'),'busy active contact and denied claim',4000);
 assert.equal(a.events.some(e=>e.why==='courier-stop'),false,'schedule is not a fabricated player action');
 assert.equal([b,late].some(c=>c.events.some(e=>e.t==='wanted'&&e.active===true&&e.id===c.welcome.id)),false);
 await wait(()=>clients.every(c=>[...c.rows.values()].some(r=>r[4]>stop[4]&&r[5]==='rolling')),'all three see resume');
 for(const c of clients)assert.deepEqual(c.rows.get(stop[4]),stop);
 console.log('Actual room snapshots and fresh late welcome agree on stationary row; active contact busy, passive claim denied; same sedan resumes',JSON.stringify(stop));
}finally{clients.forEach(c=>c.ws.close());}
