'use strict';
// One combat simulation per existing Burn-system presence shard. Player pose
// comes from the same capped presence transport; combat output does not.
const {randomUUID}=require('node:crypto');
const W = require('../client/space/space-combat-core.mjs');
const {createMarketState,getShipStats} = require('../client/space/pilot-market.mjs');
const {SITES} = require('../client/space/pilot-sortie.mjs');

const MAX_PATROLS = 2, RESPAWN_MS = 45000, STALE_MS = 1600, HULL_PROXY = 1000;
const sites = new Map(SITES.filter(s => Object.hasOwn(W.SITE_ZONE,s.id)).map(s => [s.id,s]));
const statsFor = ship => W.playerLoadout(getShipStats({...createMarketState(null),ship}),ship);
const angle = (v,n=1) => +v.toFixed(n);
const near = (p,e) => W.dist(p,e) <= 5000;
function createPatrol() { return {epoch:randomUUID(),b:W.createBattle(), groups:new Map(), cooldown:new Map(), seed:1, last:0}; }
function spawn(world,id,now,anchor) {
  if (world.groups.has(id)||now<(world.cooldown.get(id)||0)||world.groups.size>=MAX_PATROLS) return false;
  const zone=W.ZONES.find(z=>z.id===id);
  if(!zone)return false;
  const foes=W.spawnPatrol(world.b,zone,zone.minLevel,world.seed++,anchor||zone);
  if(!foes.length)return false;
  world.groups.set(id,foes);
  return true;
}
function eligible(p,now){return p.war===true&&p.seen>now-STALE_MS;}
function requestEngage(world,p,id,now){
  const site=typeof id==='string'?sites.get(id):null;
  return !!site&&eligible(p,now)&&W.dist(p,site)<=site.range+180&&spawn(world,W.SITE_ZONE[id],now,site);
}
function playerShell(p,b) {
  const l=statsFor(p.ship);
  let s=b.ships.find(o=>o.uid===-p.id);
  if(!s){
    s=W.setPlayer(W.createBattle(),p,l);
    s.uid=-p.id;b.ships.push(s);
  }
  Object.assign(s,l,{hull:HULL_PROXY,maxHull:HULL_PROXY,shield:0,maxShield:0});
  W.syncPlayer({player:s},{...p,speed:0},.05);
  return s;
}
function tickPatrol(world,players,now,send) {
  const b=world.b, active=players.filter(p=>eligible(p,now));
  b.player=null;b.playerTarget=null;
  const owners=new Map(active.map(p=>[-p.id,p]));
  b.ships=b.ships.filter(s=>s.kind!=='player'||owners.has(s.uid));
  // Unattended shards retain HP and respawn timers but do not run AI or shots.
  if(!active.length){b.bolts.length=0;world.last=now;return;}
  const elapsed=world.last?Math.max(0,Math.min(.24,(now-world.last)/1000)):.05;
  world.last=now;
  for(const [key,foes] of world.groups){
    if(foes.every(f=>f.hull<=0)){world.groups.delete(key);world.cooldown.set(key,now+RESPAWN_MS);continue;}
    if(foes.every(f=>active.every(p=>!near(p,f)))){
      world.groups.delete(key);world.cooldown.set(key,now+RESPAWN_MS);
      const abandoned=new Set(foes);b.ships=b.ships.filter(s=>!abandoned.has(s));
    }
  }
  for(const p of active){
    const zone=W.zoneAt(p);
    if(zone)spawn(world,zone.id,now);
  }
  const shells=active.map(p=>[p,playerShell(p,b)]);
  const N=Math.max(1,Math.ceil(elapsed/.05)),dt=elapsed/N;
  for(let i=0;i<N;i++){
    const events=W.stepBattle(b,dt);
    for(const [p,s] of shells){
      if(p.trigger||i===0&&p.special)W.firePilot(b,s,{fire:p.trigger,special:i===0&&p.special},null);
      if(i===0)p.special=false;
    }
    for(const e of events){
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
    id:s.uid,type:s.type,x:angle(s.x),y:angle(s.y),z:angle(s.z),
    dir:{x:angle(s.dir.x,3),y:angle(s.dir.y,3),z:angle(s.dir.z,3)},
    vel:{x:angle(s.vel.x),y:angle(s.vel.y),z:angle(s.vel.z)},
    hull:angle(s.hull),shield:angle(s.shield),maxHull:s.maxHull,maxShield:s.maxShield,
  }))||[];
}
function tracerSnapshot(world){
  if(!world)return [];
  const enemy=world.b.bolts.filter(o=>o.team==='enemy').slice(-12), allied=world.b.bolts.filter(o=>o.team==='ally').slice(-12);
  return [...enemy,...allied].map(o=>
    [angle(o.x),angle(o.y),angle(o.z),angle(o.d.x,3),angle(o.d.y,3),angle(o.d.z,3),o.team==='enemy'?0:-o.from]);
}
module.exports={tracerSnapshot,createPatrol,tickPatrol,requestEngage,snapshot,RESPAWN_MS};
