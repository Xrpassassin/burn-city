'use strict';
// Dec 27 2026 space escorts / encounters / combat log (Derrik): RACC gating 0/1/5/7 → 0/1/5/5, raccoon wingmen damage is
// server-fixed and bounded, encounter pockets spawn server-side (and honour SPACE_ENCOUNTERS=0), eggs relay only the
// verified flock, combat log lines read like EQ with con colours, merging and filters.
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const W=require('../client/space/space-combat-core.mjs');
const X=require('../client/space/space-escorts-core.mjs');
const E=require('../client/space/space-encounters-core.mjs');
const L=require('../client/space/combat-log-core.mjs');
const Patrol=require('../server/space-patrol.js');
const {BODIES,ISS_SPACE_ORBIT}=require('../client/js/space-roam-core.mjs');
const {STATION_SPACE}=require('../client/js/burn-station-core.mjs');

test('RACC gating: 0/1/5/7 RACC NFTs held → 0/1/5/5 raccoons; holdings lists count only RACC',()=>{
  assert.deepEqual([0,1,5,7].map(X.raccoonCount),[0,1,5,5]);
  assert.deepEqual([-2,'3',null,NaN,2.9].map(X.raccoonCount),[0,3,0,0,2]);
  const list=n=>[...Array.from({length:n},(_,i)=>({id:'R'+i,key:'racc'})),{id:'F',key:'fk'},{id:'S',key:'589'}];
  assert.deepEqual([0,1,5,7].map(n=>X.raccoonCount(X.raccHeld(list(n)))),[0,1,5,5]);
  assert.equal(X.raccHeld(null),0);
  assert.deepEqual([0,1,4,9].map(X.eggCount),[0,1,4,4]);
});

test('raccoon wingmen: own wingtip slots beside the hull, light fixed stats, distinct names',()=>{
  const p={x:0,y:0,z:0,dir:{x:0,y:0,z:-1}};
  const slots=[0,1,2,3,4].map(i=>X.raccoonSlot(p,i));
  for(const s of slots){assert.ok(Math.abs(s.z)<=20,'level with the pilot');assert.ok(Math.abs(s.y)<=10);assert.ok(Math.abs(s.x)<=24,'on a portrait chase-cam screen');assert.ok(Math.hypot(s.x,s.y,s.z)>=16,'clear of the pilot hull');}
  for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)assert.ok(Math.hypot(slots[i].x-slots[j].x,slots[i].y-slots[j].y,slots[i].z-slots[j].z)>=16,'separation radius');
  assert.equal(new Set(slots.map(s=>s.x+','+s.z)).size,5);
  const c=X.raccoonCombat(2);assert.equal(c.raccoon,true);assert.equal(c.name,'Ringtail');assert.equal(c.dps,X.RACC_WING.dps);
  assert.ok(5*X.RACC_WING.dps<=25,'five raccoons together stay under ~25 dps');
  // wingIntent keeps raccoons in their own slot
  const b=W.createBattle();W.setPlayer(b,{x:0,y:0,z:0,yaw:0,pitch:0,speed:0},W.playerLoadout({},'talon'));
  const w=W.addWing(b,{...c,cls:'interceptor'},9);
  assert.deepEqual(W.wingIntent(w,'follow',b).point,X.raccoonSlot(b.player,2));
});

test('presence: cleanWings keeps ≤ 6 squadron + only the verified raccoons, raccoon dps forced server-side',()=>{
  const Space=require('../server/space-mmo.js');
  const p={x:0,y:0,z:0,racc:5};
  const sq=Array.from({length:7},(_,i)=>[i*10,0,30,0,0,i%4,0,12]), rc=Array.from({length:7},(_,i)=>[i*10,-8,40,0,0,4,0,30]);
  const out=Space.cleanWings([...sq,...rc],p);
  assert.equal(out.filter(w=>w.c!==4).length,6,'squadron cap');
  assert.equal(out.filter(w=>w.c===4).length,4,'list cap is 6 + 5 entries: 6 squad + first 5 of the rest, 4 of them raccoons here');
  const only=Space.cleanWings(rc,p);assert.equal(only.length,5,'5 raccoons max');
  assert.ok(only.every(w=>w.dps===X.RACC_WING.dps),'client dps ignored');
  assert.equal(Space.cleanWings(rc,{x:0,y:0,z:0,racc:0}),null,'no RACC → no raccoon wingmen');
  assert.equal(Space.cleanWings(rc,{x:0,y:0,z:0,racc:1}).length,1);
  assert.equal(Space.cleanWings(rc,{x:0,y:0,z:0}),null,'guest: no verified raccoons');
});

function drive(world,p,steps,place,now0=1e6){
  let now=now0;const sent=[];const send=(q,m)=>sent.push(m);
  for(let i=0;i<steps;i++){now+=200;place(i,now);p.seen=now;Patrol.tickPatrol(world,[p],now,send);}
  return sent;
}
test('shared battle: raccoon wing shells do the fixed damage, credit their pilot, and come back as dealt with their index',()=>{
  const zone=W.ZONES.find(z=>z.id==='drift');
  const world=Patrol.createPatrol(),p={id:11,war:true,seen:1e6,x:zone.x,y:zone.y,z:zone.z,yaw:0,pitch:0,ship:'talon',trigger:false,lock:0,racc:5};
  Patrol.tickPatrol(world,[p],1e6,()=>{});
  const tgt=Patrol.snapshot(world)[0];let dealt=0;const idx=new Set();let secs=0;
  const sent=drive(world,p,120,()=>{
    const e=Patrol.snapshot(world).find(o=>o.id===tgt.id);if(!e)return;secs+=.2;
    const d=W.norm(e.dir),pos={x:e.x-d.x*300,y:e.y-d.y*300,z:e.z-d.z*300},to=W.norm({x:e.x-pos.x,y:e.y-pos.y,z:e.z-pos.z});
    const yaw=Math.atan2(to.x,-to.z),pitch=Math.asin(to.y);
    p.wg=Array.from({length:5},(_,i)=>({x:pos.x+(i-2)*15,y:pos.y-6,z:pos.z,yaw,pitch,c:X.RACC_WIRE_CLS,t:tgt.id,dps:999}));
    Object.assign(p,{x:pos.x-60,y:pos.y,z:pos.z,yaw:yaw+1.4,pitch,trigger:false});
    for(const [,dmg,w] of Patrol.feedback(p).dl||[]){dealt+=dmg;idx.add(w);}
  });
  const shells=world.b.ships.filter(s=>s.shell&&s.racc);
  assert.ok(shells.length===0||shells.every(s=>s.dps===X.RACC_WING.dps),'fixed dps');
  assert.ok(dealt>0,'raccoons hit');
  assert.ok([...idx].every(i=>i>=0&&i<5),'wing index survives the 16-slot uid: '+[...idx]);
  assert.ok(dealt<=5*X.RACC_WING.dps*secs*1.25+60,`bounded: ${dealt.toFixed(0)} over ${secs.toFixed(1)} s`);
  const kill=sent.find(m=>m.e==='patrolKill'&&m.id===tgt.id);if(kill)assert.equal(kill.credit,true);
  assert.equal((-Patrol.wingUid({id:3},10)-1e6)%Patrol.WING_SLOTS,10);
});

test('encounter pockets: clear of zones + safe bubbles; spawn server-side near a pilot with pk; kill switch',()=>{
  const safe=[{...ISS_SPACE_ORBIT,x:ISS_SPACE_ORBIT.cx,z:ISS_SPACE_ORBIT.cz,radius:ISS_SPACE_ORBIT.r},{...STATION_SPACE,radius:175},{x:0,y:300,z:600}];
  assert.ok(E.pocketClearOf(W.ZONES,250),'outside every patrol zone');
  assert.ok(E.pocketClearOf(safe,900),'well clear of the ISS, Burn Station and the spawn point');
  assert.ok(E.POCKETS.every(k=>!W.zoneAt(k)));
  const k=E.POCKETS[0];
  assert.equal(E.pocketNear({x:k.x+300,y:k.y,z:k.z}),k);assert.equal(E.pocketNear({x:k.x+5000,y:k.y,z:k.z}),null);
  for(let s=1;s<20;s++){const t=E.pocketTypes(k,1,s);assert.ok(t.length>=2&&t.length<=4&&t.every(id=>W.ENEMIES[id]));}
  assert.ok(E.pocketReady(k,0,new Map(),new Set())&&!E.pocketReady(k,0,new Map([[k.id,10]]),null)&&!E.pocketReady(k,0,{},new Set([k.id])));
  const world=Patrol.createPatrol(),p={id:5,war:true,seen:1e6,x:k.x+200,y:k.y,z:k.z,yaw:0,pitch:0,ship:'talon'};
  Patrol.tickPatrol(world,[p],1e6,()=>{});
  const snap=Patrol.snapshot(world);
  assert.ok(snap.length>=2&&snap.every(f=>f.pk===1),'pack with pocket index');
  assert.ok(snap.every(f=>Math.hypot(f.x-k.x,f.y-k.y,f.z-k.z)<700),'small area');
  assert.equal(Patrol.patrolCount(world),0,'pockets do not use the patrol cap');
  // cleared → cooldown
  for(const s of world.b.ships)if(s.kind==='enemy')s.hull=0;
  p.seen+=200;Patrol.tickPatrol(world,[p],p.seen,()=>{});assert.equal(Patrol.snapshot(world).length,0);
  p.seen+=5000;Patrol.tickPatrol(world,[p],p.seen,()=>{});assert.equal(Patrol.snapshot(world).length,0,'resting');
  process.env.SPACE_ENCOUNTERS='0';
  const w2=Patrol.createPatrol();Patrol.tickPatrol(w2,[{...p,seen:2e6}],2e6,()=>{});assert.equal(Patrol.snapshot(w2).length,0);
  delete process.env.SPACE_ENCOUNTERS;
});

test('eggs: ring around the hull, wanted only while flying free; peers see only the verified flock (eg)',()=>{
  for(let i=0;i<4;i++){const o=X.eggOffset(i,4,i*1.3,16);const r=Math.hypot(o.x,o.y-3,o.z+6);assert.ok(r>10&&r<20,'ring radius '+r);assert.ok(o.z<12,'never swings back into the chase camera');}
  assert.equal(X.eggsWanted({flying:true,n:2}),true);
  for(const f of [{flying:false,n:2},{flying:true,docked:true,n:2},{flying:true,seated:true,n:2},{flying:true,n:0}])assert.equal(X.eggsWanted(f),false);
  delete require.cache[require.resolve('../server/space-mmo.js')];
  const Space=require('../server/space-mmo.js');const socks=[];let clock=Date.now();const real=Date.now;Date.now=()=>clock;
  try{
    const mk=(i,eggs)=>{const ws=new EventEmitter();ws.readyState=1;ws.bufferedAmount=0;ws.msgs=[];ws.send=s=>ws.msgs.push(s);ws.close=()=>{};
      Space.attach(ws,null,{ident:{guest:'g'+i},escortsOf:()=>({eggs,racc:0})});socks.push(ws);};
    mk(0,2);mk(1,0);mk(2,4);
    for(let k=0;k<4;k++){clock+=200;socks.forEach((ws,i)=>ws.emit('message',JSON.stringify({t:'st',v:2,zone:'sys:burn',x:i*50,y:0,z:0,yaw:0,pitch:0,ship:'talon',n:'P'+i,eg:4})));Space._tick();}
    const snap=JSON.parse(socks[2].msgs.filter(m=>m.includes('"e":"snap"')).at(-1));
    const byN=Object.fromEntries(snap.peers.map(q=>[q.id,q.eg||0]));
    const ids=snap.peers.map(q=>q.id).sort();
    assert.deepEqual(ids.map(id=>byN[id]),[2,0],'claims 4, shows the verified 2; a non-owner shows none');
    process.env.SPACE_EGGS='0';clock+=200;socks.forEach((ws,i)=>ws.emit('message',JSON.stringify({t:'st',v:2,zone:'sys:burn',x:i*50,y:0,z:0,yaw:0,pitch:0,ship:'talon',eg:4})));Space._tick();
    const s2=JSON.parse(socks[2].msgs.filter(m=>m.includes('"e":"snap"')).at(-1));assert.ok(s2.peers.every(q=>!q.eg),'SPACE_EGGS=0');
  }finally{delete process.env.SPACE_EGGS;Date.now=real;}
});

test('combat log: EQ-style lines, con colours, merging, filters',()=>{
  const t=ev=>L.plainText(L.formatEvent(ev));
  assert.equal(t({k:'hit',src:'you',target:'Redline Raider',con:'yellow',dmg:42}),'You hit Redline Raider for 42.');
  assert.equal(t({k:'hit',src:'pet',who:'Bandit',target:'Raider Dart',dmg:12.4}),'Your raccoon wingman Bandit hits Raider Dart for 12.');
  assert.equal(t({k:'hit',src:'wing',who:'Kade',target:'Corsair Skiff',dmg:9}),'Your wingman Kade hits Corsair Skiff for 9.');
  assert.equal(t({k:'hurt',attacker:'Corsair Brute',dmg:8}),'Corsair Brute hits YOU for 8.');
  assert.equal(t({k:'hurt',attacker:'Corsair Brute',victim:'Bandit',dmg:5}),'Corsair Brute hits Bandit for 5.');
  assert.equal(t({k:'kill',target:'Raider Scout',credits:80,mine:true}),'Raider Scout has been destroyed! +80 cr');
  assert.equal(L.formatEvent({k:'kill',target:'Raider Scout',credits:80,mine:true}).cat,'loot');
  assert.equal(t({k:'kill',target:'Raider Scout',credits:80}),'Raider Scout has been destroyed!');
  assert.equal(t({k:'ambush',where:'Scrap Eddy',n:3,faction:'Rust Corsairs'}),'Ambush at Scrap Eddy! 3 Rust Corsairs ships drop in.');
  assert.equal(t({k:'down',who:'Bandit',raccoon:true}),'Bandit has been shot down and ejected.');
  assert.deepEqual(['you','pets','pets','enemies'],[{k:'hit',src:'you'},{k:'hit',src:'pet'},{k:'down'},{k:'hurt'}].map(e=>L.formatEvent(e).cat));
  // con: EQ ladder by level difference
  assert.deepEqual([-8,-6,-4,-2,0,2,3].map(d=>L.con(5+d,5)),['grey','green','lightblue','blue','white','yellow','red']);
  assert.equal(L.foeLevel(W.ENEMIES['cor-skiff']),2);assert.equal(L.foeLevel(W.ENEMIES['syn-dread']),10);
  const html=L.lineHtml(L.formatEvent({k:'hit',src:'you',target:'<b>x</b>',con:'red',dmg:3}));
  assert.ok(html.includes('class="con-red"')&&html.includes('&lt;b&gt;')&&!html.includes('<b>'),'escaped + con class');
  // merging: a beam ticking 10× in half a second is one line; a later hit starts a new one
  const log=L.createCombatLog();
  for(let i=0;i<10;i++)log.push({k:'hit',src:'you',target:'Raider Dart',dmg:2},i*.05);
  assert.equal(log.size,1);assert.equal(L.plainText(log.lines()[0]),'You hit Raider Dart for 20. ×10');
  log.push({k:'hit',src:'you',target:'Raider Dart',dmg:5},4);assert.equal(log.size,2);
  log.push({k:'kill',target:'Raider Dart',credits:40,mine:true},4.1);
  assert.equal(log.lines(new Set(['loot'])).length,1);assert.equal(log.lines(new Set(['pets'])).length,0);
  for(let i=0;i<200;i++)log.push({k:'down',who:'W'+i},10+i);assert.equal(log.size,L.MAX_LINES);
});

test('HUD diet: every font-size in the space HUD overrides is ≥ 11 px, buttons it sizes stay ≥ 44 px, no network fonts',()=>{
  const H=require('../client/space/space-hud-style.mjs');
  const css=H.hudCss();
  for(const m of css.matchAll(/(?:font-size:|font:\s*\d+\s+)(\d+(?:\.\d+)?)px/g))assert.ok(+m[1]>=11,'font '+m[0]);
  for(const [sel,body] of H.RULES)if(/\.(tg|fire|sp)\b|button|select/.test(sel)){for(const m of body.matchAll(/(?:^|;)(width|height):(\d+)px/g))assert.ok(+m[2]>=44,sel+' '+m[0]);}
  assert.ok(!/url\(|@import|https?:/.test(css),'self-hosted / system faces only');
  assert.ok(css.includes('Barlow Condensed')&&css.includes('ui-monospace'));
  const LOG=require('node:fs').readFileSync(require.resolve('../client/space/combat-log.mjs'),'utf8');
  for(const m of LOG.matchAll(/font:\s*\d+\s+(\d+(?:\.\d+)?)px/g))assert.ok(+m[1]>=11,'log font '+m[0]);
  for(const m of LOG.matchAll(/min-(?:width|height):(\d+)px/g))assert.ok(+m[1]>=44||+m[1]===17,'log tap '+m[0]);
});

test('raccoon escorts hold their wingtip slots at cruise (no ~100 m arrive lag), straight and turning',()=>{
  for(const turn of [0,.25]){
    const p={x:0,y:0,z:0,dir:{x:0,y:0,z:-1},speed:187};
    const ws=[0,1,2,3,4].map(i=>{const q=X.raccoonSlot(p,i);return{...q,x:q.x+80,z:q.z+120,dir:{x:0,y:0,z:-1},speed:365,turn:1.95,rslot:i};});
    let maxd=0;const dt=1/30;
    for(let t=0;t<20;t+=dt){
      const a=Math.atan2(p.dir.x,-p.dir.z)+turn*dt;p.dir={x:Math.sin(a),y:0,z:-Math.cos(a)};p.x+=p.dir.x*p.speed*dt;p.z+=p.dir.z*p.speed*dt;
      for(const w of ws){const sl=X.raccoonSlot(p,w.rslot);W.escortSteer(w,sl,p,dt);w.x+=w.vel.x*dt;w.y+=w.vel.y*dt;w.z+=w.vel.z*dt;if(t>8)maxd=Math.max(maxd,Math.hypot(w.x-sl.x,w.y-sl.y,w.z-sl.z));}
    }
    assert.ok(maxd<25,`turn ${turn}: slot error ${maxd.toFixed(1)} m`);
    for(const w of ws)assert.ok(Math.hypot(w.x-p.x,w.y-p.y,w.z-p.z)<60);
  }
});
