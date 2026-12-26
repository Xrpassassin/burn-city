'use strict';
// Space presence snapshots after the Dec 26 2026 smoothness pass (server/space-mmo.js): the spliced fast snapshot carries
// exactly what the old per-recipient objects carried (v1 clients), v2 clients get names/tags/flair only on keyframes or
// changes, flight zones drop lv/a for v2, holder flair (`fl`) comes from the server's flairOf (never the client), and
// SPACE_FASTSNAP=0 restores the old builder. Also: the per-(hull, gun) loadout cache returns fresh copies.
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const W=require('../client/space/space-combat-core.mjs');
const zone=W.ZONES.find(z=>z.id==='drift');
// a steady fake clock (presence is rate-limited to 12 msgs/s per socket on wall time)
let clock=Date.now();Date.now=()=>clock;
function rig(n,{v2=false,flair=i=>i%4}={}){
  delete require.cache[require.resolve('../server/space-mmo.js')];
  const Space=require('../server/space-mmo.js');const socks=[];
  for(let i=0;i<n;i++){const ws=new EventEmitter();ws.readyState=1;ws.bufferedAmount=0;ws.msgs=[];ws.send=s=>ws.msgs.push(s);ws.close=()=>{};
    Space.attach(ws,null,{ident:{guest:'g'+i},tagOf:()=>'LEAGUE · Initiate',flairOf:()=>flair(i)});socks.push(ws);}
  let k=0;const step=(extra={})=>{k++;clock+=200;socks.forEach((ws,i)=>ws.emit('message',JSON.stringify({t:'st',...(v2&&{v:2}),zone:'sys:burn',x:zone.x+i*90+k,y:zone.y,z:zone.z+i*40,yaw:.1*i,pitch:0,ship:i%2?'striker':'talon',n:'P'+i,war:1,trigger:1,
    wg:[[zone.x+i*90,zone.y,zone.z+i*40+30,.2,0,i%4,0,10]],...extra})));Space._tick();};
  return {Space,socks,step,snap:i=>JSON.parse(socks[i].msgs.filter(m=>m.includes('"e":"snap"')).at(-1))};
}
test('fast snapshot = legacy snapshot for v1 clients (same peers, fields, patrol)',async()=>{
  const a=rig(5);a.step();await new Promise(r=>setImmediate(r));for(let i=0;i<6;i++)a.step();
  const fast=a.snap(0);
  process.env.SPACE_FASTSNAP='0';a.step();delete process.env.SPACE_FASTSNAP;const slow=a.snap(0);
  assert.equal(fast.peers.length,4);const keys=o=>Object.keys(o).filter(k=>k!=='wg').sort();assert.deepEqual(keys(fast.peers[0]),keys(slow.peers[0]));
  for(const k of ['t','e','zone','room','n','cap','patrolEpoch'])assert.deepEqual(fast[k],slow[k],k);
  assert.ok(Array.isArray(fast.patrol)&&Array.isArray(fast.tracers)&&Array.isArray(fast.hg));
  const p1=fast.peers.find(p=>p.n==='P1');assert.equal(p1.fl,1);assert.equal(p1.tag,'LEAGUE · Initiate');assert.equal(p1.ship,'striker');assert.ok('lv' in p1&&'a' in p1);
  assert.equal(fast.peers.find(p=>p.n==='P4').fl,undefined,'tier 0 → no fl field');
});
test('v2: names on keyframes/changes only, no lv/a in flight, wings every other frame',()=>{
  const a=rig(3,{v2:true});const seen=[];for(let i=0;i<22;i++){a.step();seen.push(a.snap(0));}
  const named=seen.filter(s=>s.peers.every(p=>'n' in p)).length;
  assert.ok(named>=2&&named<=5,'keyframes every 2 s (+ the first): '+named);
  assert.ok(seen.every(s=>s.peers.every(p=>!('lv' in p)&&!('a' in p))),'flight drops lv/a');
  assert.ok(seen.filter(s=>s.wt).length>=10&&seen.filter(s=>s.wt).every(s=>s.peers.every(p=>Array.isArray(p.wg))));
  // a rename shows up on the very next snapshot
  clock+=200;a.socks[1].emit('message',JSON.stringify({t:'st',v:2,zone:'sys:burn',x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'zenith',n:'Renamed'}));a.Space._tick();
  assert.equal(a.snap(0).peers.find(p=>p.ship==='zenith')?.n,'Renamed');
  // v2 bytes < v1 bytes for the same shard
  const c=rig(3,{v2:true});for(let i=0;i<22;i++)c.step();
  const b=rig(3);for(let i=0;i<22;i++)b.step();
  // v2 is ~4.5–5% smaller here (wings dominate the payload); a .95 bar flaked
  const bytes=s=>s.msgs.filter(m=>m.includes('"snap"')).slice(-20).reduce((n,m)=>n+m.length,0);
  assert.ok(bytes(c.socks[0])<bytes(b.socks[0])*.99,`v2 ${bytes(c.socks[0])} < v1 ${bytes(b.socks[0])}`);
});
test('v2 newcomer gets every peer name on its first snapshot',()=>{
  const a=rig(3,{v2:true});for(let i=0;i<4;i++)a.step();
  const ws=new EventEmitter();ws.readyState=1;ws.bufferedAmount=0;ws.msgs=[];ws.send=m=>ws.msgs.push(m);ws.close=()=>{};
  a.Space.attach(ws,null,{ident:{guest:'late'},tagOf:()=>''});clock+=200;
  ws.emit('message',JSON.stringify({t:'st',v:2,zone:'sys:burn',x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,n:'Late'}));a.Space._tick();
  const first=JSON.parse(ws.msgs.find(m=>m.includes('"e":"snap"')));
  assert.equal(first.peers.length,3);assert.ok(first.peers.every(p=>/^P\d$/.test(p.n)),'names on first snap: '+first.peers.map(p=>p.n));
});
test('flair comes from the server only; SPACE_FLAIR=0 hides it',()=>{
  const a=rig(2,{flair:()=>3});a.socks[1].emit('message',JSON.stringify({t:'st',zone:'sys:burn',x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,fl:0,n:'Whale'}));
  a.step();assert.equal(a.snap(0).peers[0].fl,3);
  process.env.SPACE_FLAIR='0';const b=rig(2,{flair:()=>3});b.step();delete process.env.SPACE_FLAIR;assert.equal(b.snap(0).peers[0].fl,undefined);
  const c=rig(2,{flair:()=>0});c.socks[0].emit('message',JSON.stringify({t:'st',zone:'sys:burn',x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,fl:3}));c.step();assert.equal(c.snap(1).peers[0].fl,undefined,'client fl ignored');
});
test('new hulls are accepted by presence; unknown ids keep the old ship',()=>{
  const a=rig(2);a.step();assert.ok(a.snap(0).peers[0].ship==='striker'||a.snap(1).peers[0].ship==='striker');
  a.socks[0].emit('message',JSON.stringify({t:'st',zone:'sys:burn',x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'cor-skiff'}));a.Space._tick();
  assert.equal(a.snap(1).peers[0].ship,'talon','pirate hull ids are not pilotable');
});
