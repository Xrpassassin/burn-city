'use strict';
// One combat simulation per existing Burn-system presence shard (shared enemies, built on Xrpassassin's #842).
// Player pose comes from the same capped presence transport; combat output does not.
//
// Shared rules (all server-side; clients only send pose + trigger + the id they have locked):
// - Patrol groups are visible to everyone in the shard. A group only shoots at players on its hostile list.
// - You join a fight by locking one of its ships and firing (LOCK join), by hitting one of its ships (HIT join), or,
//   for pirates, by flying within CAPS.aggro of them (SPOTTED). Each join sends that player one `patrolJoin` event
//   (the client shows "<faction> now hostile" through notify-lane). No engage prompt is needed.
// - Rival factions fight each other: a skirmish group of a rival faction arrives at an occupied pirate zone, and ships
//   of rival groups shoot each other with the same authoritative bolts (RIVALS).
// - Explicit caps (CAPS) bound what any client can cause: shots per second, damage per second, bolt reach, lock range.
// SPACE_PATROL=0 turns the shared simulation off (clients fall back to their local patrols).
const {randomUUID}=require('node:crypto');
const W = require('../client/space/space-combat-core.mjs');
const {createMarketState,getShipStats} = require('../client/space/pilot-market.mjs');
const {SITES} = require('../client/space/pilot-sortie.mjs');

const MAX_PATROLS = 3, RESPAWN_MS = 45000, STALE_MS = 1600, HULL_PROXY = 1000, SKIRMISH_MS = 120000, SKIRMISH_FIRST_MS = 40000;
const CAPS = Object.freeze({
  boltsPerSec: 24,   // bolts one player can put into the shared sim per second (overdrive guns + one barrage)
  rate: 7,           // gun cycles per second before overdrive (fastest class is 7)
  dps: 160,          // weapon damage per second per player (missiles are 1.6 x dps per missile)
  reach: 1100,       // metres a player bolt can travel before it expires
  lock: 1300,        // a locked ship must be this close (and in the nose cone) for lock-and-fire to join its fight
  lockCone: .8,      // cosine of the lock cone
  aggro: 650,        // pirates turn on any war-enabled pilot this close
});
const RIVALS = Object.freeze({ corsairs: Object.freeze(['raiders', 'syndicate']), raiders: Object.freeze(['corsairs', 'syndicate']), syndicate: Object.freeze(['corsairs', 'raiders']) });
const rivalOf = (a, b) => !!a && !!b && a !== b && !!RIVALS[a]?.includes(b);
const ON = () => process.env.SPACE_PATROL !== '0';
const sites = new Map(SITES.filter(s => Object.hasOwn(W.SITE_ZONE,s.id)).map(s => [s.id,s]));
const statsFor = ship => W.playerLoadout(getShipStats({...createMarketState(null),ship}),ship);
const angle = (v,n=1) => +v.toFixed(n);
const near = (p,e) => W.dist(p,e) <= 5000;
const dirOf = p => ({x:Math.sin(p.yaw)*Math.cos(p.pitch),y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)});

function createPatrol() {
  const world = {epoch:randomUUID(),b:W.createBattle(), groups:new Map(), cooldown:new Map(), seed:1, gid:1, last:0, skirmishAt:0};
  const b = world.b;
  b.maxRange = CAPS.reach;
  // who may shoot whom (space-combat-core consults this when set; the client's own battle never sets it)
  b.relation = (a, t) => {
    if (!a || !t || a === t) return false;
    if (a.kind === 'player') return t.kind === 'enemy';
    if (t.kind === 'player') return a.kind === 'enemy' && !!world.groups.get(a.group)?.hostile.has(-t.uid);
    if (a.kind === 'enemy' && t.kind === 'enemy') { const ga = world.groups.get(a.group), gt = world.groups.get(t.group); return !!ga && !!gt && ga !== gt && rivalOf(ga.faction, gt.faction); }
    return false;
  };
  return world;
}
function addGroup(world,key,zone,foes,now,extra={}) {
  const g = {key,gid:world.gid++,zone:zone.id,faction:zone.faction,foes,hostile:new Set(),since:now,...extra};
  for (const s of foes) s.group = key;
  world.groups.set(key,g);
  if (!world.skirmishAt) world.skirmishAt = now + SKIRMISH_FIRST_MS;
  return g;
}
function spawn(world,id,now,anchor,key=id,extra) {
  if (world.groups.has(key)||now<(world.cooldown.get(key)||0)||world.groups.size>=MAX_PATROLS) return null;
  const zone=W.ZONES.find(z=>z.id===id);
  if(!zone)return null;
  const foes=W.spawnPatrol(world.b,zone,zone.minLevel,world.seed++,anchor||zone);
  if(!foes.length)return null;
  return addGroup(world,key,zone,foes,now,extra);
}
function eligible(p,now){return p.war===true&&p.seen>now-STALE_MS;}
// Old clients still send {t:'engage'}: the site patrol now spawns on approach, so this only spawns it early.
function requestEngage(world,p,id,now){
  const site=typeof id==='string'?sites.get(id):null;
  return !!site&&eligible(p,now)&&W.dist(p,site)<=site.range+180&&!!spawnSite(world,site,now);
}
function spawnSite(world,site,now){ return spawn(world,W.SITE_ZONE[site.id],now,site,'site:'+site.id,{site:site.id}); }
function join(world,g,p,why,send){
  if (g.hostile.has(p.id)) return false;
  g.hostile.add(p.id);
  send(p,{t:'space',e:'patrolJoin',zone:p.zone,epoch:world.epoch,g:g.gid,faction:g.faction,why});
  return true;
}
function playerShell(p,b) {
  const l=statsFor(p.ship);
  let s=b.ships.find(o=>o.uid===-p.id);
  if(!s){
    s=W.setPlayer(W.createBattle(),p,l);
    s.uid=-p.id;b.ships.push(s);
  }
  // explicit caps: whatever the hull table says, one pilot never out-fires these
  const rate=Math.min(l.rate,CAPS.rate);
  Object.assign(s,l,{rate,dps:Math.min(l.dps,CAPS.dps),range:Math.min(l.range,CAPS.reach),hull:HULL_PROXY,maxHull:HULL_PROXY,shield:0,maxShield:0});
  W.syncPlayer({player:s},{...p,speed:0},.05);
  return s;
}
function skirmish(world,active,now){
  if (!world.skirmishAt || now < world.skirmishAt || world.groups.size >= MAX_PATROLS) return null;
  world.skirmishAt = now + SKIRMISH_MS;
  const host=[...world.groups.values()].find(g=>!g.rivalFor&&RIVALS[g.faction]&&g.foes.some(f=>f.hull>0&&active.some(p=>W.dist(p,f)<3000)));
  if (!host) return null;
  const pool=W.ZONES.filter(z=>rivalOf(host.faction,z.faction)); if(!pool.length)return null;
  const rz=pool[world.seed%pool.length], c=host.foes.find(f=>f.hull>0)||W.ZONES.find(z=>z.id===host.zone);
  const at={x:c.x+900,y:c.y+120,z:c.z-600};
  const g=spawn(world,rz.id,now,at,'skirmish:'+host.key,{rivalFor:host.key});
  if (g) for (const s of g.foes) s.home={...(W.ZONES.find(z=>z.id===host.zone))};   // they push into the host's turf
  return g;
}
function tickPatrol(world,players,now,send) {
  const b=world.b, active=players.filter(p=>eligible(p,now));
  b.player=null;b.playerTarget=null;
  const owners=new Map(active.map(p=>[-p.id,p])), ids=new Set(active.map(p=>p.id));
  b.ships=b.ships.filter(s=>s.kind!=='player'||owners.has(s.uid));
  // Unattended shards retain HP and respawn timers but do not run AI or shots.
  if(!active.length){b.bolts.length=0;world.last=now;return;}
  const elapsed=world.last?Math.max(0,Math.min(.24,(now-world.last)/1000)):.05;
  world.last=now;
  for(const [key,g] of world.groups){
    const foes=g.foes;
    for(const id of g.hostile)if(!ids.has(id))g.hostile.delete(id);   // docked, dead (seated) or gone: forget them
    if(foes.every(f=>f.hull<=0)){world.groups.delete(key);world.cooldown.set(key,now+RESPAWN_MS);continue;}
    if(foes.every(f=>active.every(p=>!near(p,f)))){
      world.groups.delete(key);world.cooldown.set(key,now+RESPAWN_MS);
      const abandoned=new Set(foes);b.ships=b.ships.filter(s=>!abandoned.has(s));
    }
  }
  for(const p of active){
    const zone=W.zoneAt(p);
    if(zone)spawn(world,zone.id,now);
    for(const site of sites.values())if(W.dist(p,site)<=site.range+250)spawnSite(world,site,now);
  }
  skirmish(world,active,now);
  const shells=active.map(p=>[p,playerShell(p,b)]);
  // joins: lock-and-fire, or pirates spotting you
  for(const [p,s] of shells){
    if(p.trigger&&p.lock){
      const t=b.ships.find(o=>o.uid===p.lock&&o.kind==='enemy'&&o.hull>0), g=t&&world.groups.get(t.group);
      if(g&&W.dist(s,t)<=CAPS.lock&&W.dot(dirOf(p),W.norm({x:t.x-s.x,y:t.y-s.y,z:t.z-s.z}))>=CAPS.lockCone){join(world,g,p,'lock',send);s.lockOn=t;}
      else s.lockOn=null;
    } else s.lockOn=null;
    for(const g of world.groups.values())if(!g.hostile.has(p.id)&&g.foes.some(f=>f.hull>0&&W.dist(f,s)<CAPS.aggro))join(world,g,p,'spotted',send);
  }
  const N=Math.max(1,Math.ceil(elapsed/.05)),dt=elapsed/N;
  for(let i=0;i<N;i++){
    const events=W.stepBattle(b,dt);
    for(const [p,s] of shells){
      const win=(p.boltWin||=[]);while(win.length&&win[0]<=now-1000)win.shift();
      if(win.length>=CAPS.boltsPerSec){if(i===0)p.special=false;continue;}   // explicit hit-rate cap
      const before=b.bolts.length;
      if(p.trigger||i===0&&p.special)W.firePilot(b,s,{fire:p.trigger,special:i===0&&p.special},s.lockOn||null);
      if(i===0)p.special=false;
      for(let k=b.bolts.length-before;k>0;k--)win.push(now);
      if(win.length>CAPS.boltsPerSec)b.bolts.splice(b.bolts.length-(win.length-CAPS.boltsPerSec));
      if(win.length>CAPS.boltsPerSec)win.length=CAPS.boltsPerSec;
    }
    for(const e of events){
      if(e.type==='hit'&&e.ship.kind==='enemy'){
        const p=owners.get(e.by), g=world.groups.get(e.ship.group);
        if(p&&g)join(world,g,p,'hit',send);
      }
      if(e.type==='kill'){
        const killer=owners.get(e.by);
        for(const p of active)if(near(p,e.ship))send(p,{t:'space',e:'patrolKill',zone:p.zone,epoch:world.epoch,id:e.ship.uid,kind:e.ship.type,x:e.at.x,y:e.at.y,z:e.at.z,credit:p===killer});
      }
      if(e.type==='hit'&&e.ship.kind==='player'&&e.team==='enemy'){
        const p=owners.get(e.ship.uid);
        if(p)send(p,{t:'space',e:'patrolHit',zone:p.zone,epoch:world.epoch,x:e.at.x,y:e.at.y,z:e.at.z,damage:e.damage});
      }
    }
  }
}
function snapshot(world){
  return world?.b.ships.filter(s=>s.kind==='enemy'&&s.hull>0).map(s=>({
    id:s.uid,type:s.type,g:world.groups.get(s.group)?.gid||0,x:angle(s.x),y:angle(s.y),z:angle(s.z),
    dir:{x:angle(s.dir.x,3),y:angle(s.dir.y,3),z:angle(s.dir.z,3)},
    vel:{x:angle(s.vel.x),y:angle(s.vel.y),z:angle(s.vel.z)},
    hull:angle(s.hull),shield:angle(s.shield),maxHull:s.maxHull,maxShield:s.maxShield,
  }))||[];
}
// group ids that are hostile to this pilot (the client tints/marks those ships and counts them as a fight)
function hostileTo(world,p){ const out=[]; if(world)for(const g of world.groups.values())if(g.hostile.has(p.id))out.push(g.gid); return out; }
function tracerSnapshot(world){
  if(!world)return [];
  const enemy=world.b.bolts.filter(o=>o.team==='enemy').slice(-12), allied=world.b.bolts.filter(o=>o.team==='ally').slice(-12);
  return [...enemy,...allied].map(o=>
    [angle(o.x),angle(o.y),angle(o.z),angle(o.d.x,3),angle(o.d.y,3),angle(o.d.z,3),o.team==='enemy'?0:-o.from]);
}
module.exports={tracerSnapshot,createPatrol,tickPatrol,requestEngage,snapshot,hostileTo,RESPAWN_MS,CAPS,RIVALS,SKIRMISH_FIRST_MS,ON};
