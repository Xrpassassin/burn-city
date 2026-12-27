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
const {createMarketState,getShipStats,ITEMS} = require('../client/space/pilot-market.mjs');
const {SITES} = require('../client/space/pilot-sortie.mjs');
const {RACC_MAX,RACC_WING,RACC_WIRE_CLS} = require('../client/space/space-escorts-core.mjs');
const E = require('../client/space/space-encounters-core.mjs');

const MAX_PATROLS = 3, RESPAWN_MS = 45000, STALE_MS = 1600, HULL_PROXY = 1000, SKIRMISH_MS = 120000, SKIRMISH_FIRST_MS = 40000;
const CAPS = Object.freeze({
  boltsPerSec: 24,   // bolts one player can put into the shared sim per second (overdrive guns + one barrage)
  rate: 7,           // gun cycles per second before overdrive (fastest class is 7)
  dps: 160,          // weapon damage per second per player (missiles are 1.6 x dps per missile)
  reach: 1100,       // metres a player bolt can travel before it expires
  lock: 1300,        // a locked ship must be this close (and in the nose cone) for lock-and-fire to join its fight
  lockCone: .8,      // cosine of the lock cone
  aggro: 650,        // pirates turn on any war-enabled pilot this close
  wings: 6,          // shared wingmen per pilot (Space War party cap is 6)
  wingDps: 30,       // weapon damage per second per wingman (elite troops top out ~27)
  wingBoltsPerSec: 24,// all of one pilot's wingmen together
  wingLeash: 3000,   // a reported wingman further than this from its pilot is ignored
  wingCone: .5,      // cosine: a wingman only fires at a ship roughly ahead of its reported nose
});
const WING_CLS = Object.freeze(['fighter', 'interceptor', 'gunship', 'support']);
// weapon types (plasma / acid / beam, space-combat-core.mjs WEAPON_TYPES) come from the fitted gun; SPACE_WEAPONTYPES=0 = bolts only
if (process.env.SPACE_WEAPONTYPES === '0') W.WEAPONS.on = false;
// AI gunnery (Dec 10 2026, AIM in space-combat-core.mjs): reaction delay, lagged lead, range/crossing aim error, flinches.
// SPACE_AIMFIX=0 = the old near-perfect pirate aim in the shared battle.
if (process.env.SPACE_AIMFIX === '0') W.AIM.on = false;
// Squadron wingmen (Dec 9 2026): each pilot's launched wingmen ride presence as `wg` (space-mmo.js sanitises it) and become
// shells in the shared battle, like the pilot's own shell: pose from the client, fired by the server at the shared ship the
// client says that wingman is shooting (checked: range, nose cone, leash), damage capped. Before this, wingmen bolts only
// existed on the owner's screen and hit nothing. SPACE_WINGSHARE=0 (or ?wingshare=0 on the client) = no wing shells.
const WINGS_ON = () => process.env.SPACE_WINGSHARE !== '0';
// 16 slots per pilot (Dec 27 2026: 6 squadron + up to 5 raccoon wingmen; was 8). The wing index is (-uid - 1e6) % 16.
const WING_SLOTS = 16;
const wingUid = (p, i) => -(1e6 + p.id * WING_SLOTS + i);
// Pop-up encounter pockets (space-encounters-core.mjs): small packs that drop in when a pilot flies near a pocket.
// SPACE_ENCOUNTERS=0 = none. They don't count toward MAX_PATROLS (own cap E.MAX_POCKET_GROUPS).
const POCKETS_ON = () => process.env.SPACE_ENCOUNTERS !== '0';
const RIVALS = Object.freeze({ corsairs: Object.freeze(['raiders', 'syndicate']), raiders: Object.freeze(['corsairs', 'syndicate']), syndicate: Object.freeze(['corsairs', 'raiders']) });
const rivalOf = (a, b) => !!a && !!b && a !== b && !!RIVALS[a]?.includes(b);
const ON = () => process.env.SPACE_PATROL !== '0';
const sites = new Map(SITES.filter(s => Object.hasOwn(W.SITE_ZONE,s.id)).map(s => [s.id,s]));
// the pilot's fitted gun (presence `gun`, a weapon item id) sets the shared shell's damage; before Dec 9 2026 every pilot fired
// the default Pulse emitter here (14 dps) whatever they had bought, so a Plasma lance did a third of its damage on shared ships
const GUNS = new Set(Object.values(ITEMS).filter(i => i.slot === 'weapon').map(i => i.id));
const statsRaw = (ship,gun) => { const m={...createMarketState(null),ship}; if(gun&&GUNS.has(gun))m.fitted={...m.fitted,weapon:gun},m.inventory={...m.inventory,[gun]:1}; return W.playerLoadout(getShipStats(m),ship); };
// Dec 26 2026 smoothness pass: the loadout only depends on (hull, gun), but was rebuilt (a whole market state + stats) for
// every pilot on every 200 ms tick. Cached per pair (≤ 9 hulls × 10 guns); returns a fresh copy so callers may mutate it.
const statsCache = new Map();
const statsFor = (ship,gun) => { const k=ship+'|'+(gun||''); let v=statsCache.get(k); if(!v){v=statsRaw(ship,gun);statsCache.set(k,v);} return {...v}; };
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
    if (a.kind === 'player' || a.shell) return t.kind === 'enemy';
    if (t.kind === 'player') return a.kind === 'enemy' && !!world.groups.get(a.group)?.hostile.has(-t.uid);
    if (t.shell) return a.kind === 'enemy' && !!world.groups.get(a.group)?.hostile.has(t.pid);   // pirates in your fight shoot your wingmen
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
const patrolCount = world => { let n=0; for (const g of world.groups.values()) if (!g.pocket) n++; return n; };
function spawn(world,id,now,anchor,key=id,extra) {
  if (world.groups.has(key)||now<(world.cooldown.get(key)||0)||patrolCount(world)>=MAX_PATROLS) return null;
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
function spawnPocket(world,k,now){
  const key='pocket:'+k.id;
  if (!POCKETS_ON()||world.groups.has(key)||now<(world.cooldown.get(key)||0)) return null;
  let n=0; for (const g of world.groups.values()) if (g.pocket) n++;
  if (n>=E.MAX_POCKET_GROUPS) return null;
  const foes=W.spawnTypes(world.b,E.pocketTypes(k,k.minLevel,world.seed++),k,k.minLevel,world.seed++);
  if(!foes.length)return null;
  const g=addGroup(world,key,{id:key,faction:k.faction},foes,now,{pocket:E.pocketIndex(k.id)+1});
  for (const s of foes) s.home={x:k.x,y:k.y,z:k.z};
  return g;
}
function spawnSite(world,site,now){ return spawn(world,W.SITE_ZONE[site.id],now,site,'site:'+site.id,{site:site.id}); }
function join(world,g,p,why,send){
  if (g.hostile.has(p.id)) return false;
  g.hostile.add(p.id);
  send(p,{t:'space',e:'patrolJoin',zone:p.zone,epoch:world.epoch,g:g.gid,faction:g.faction,why});
  return true;
}
function playerShell(p,b,byUid) {
  const l=statsFor(p.ship,p.gun);
  let s=byUid?byUid.get(-p.id):b.ships.find(o=>o.uid===-p.id);
  if(!s){
    s=W.setPlayer(W.createBattle(),p,l);
    s.uid=-p.id;b.ships.push(s);
  }
  // explicit caps: whatever the hull table says, one pilot never out-fires these
  const rate=Math.min(l.rate,CAPS.rate);
  Object.assign(s,l,{rate,dps:Math.min(l.dps,CAPS.dps),range:Math.min(l.range,CAPS.reach),hull:HULL_PROXY,maxHull:HULL_PROXY,shield:0,maxShield:0,pid:p.id,
    hullId:W.HULL_DIMS[p.ship]?p.ship:null});
  W.syncPlayer({player:s},{...p,speed:0},.05);
  return s;
}
// the pilot's wingmen as shells (no AI: pose from presence); returns [[shell, target-or-null], …]
function wingShells(p,b,byUid){
  const want=WINGS_ON()&&Array.isArray(p.wg)?p.wg.slice(0,CAPS.wings+RACC_MAX):[], out=[], keep=new Set();
  let squad=0,raccN=0;const raccMax=Math.min(RACC_MAX,p.racc|0);
  want.forEach((w,i)=>{
    if(w.c===RACC_WIRE_CLS?raccN++>=raccMax:squad++>=CAPS.wings)return;   // ≤ 6 squadron shells + the pilot's verified raccoons
    if(W.dist(p,w)>CAPS.wingLeash)return;
    const racc=w.c===RACC_WIRE_CLS, uid=wingUid(p,i), cls=racc?RACC_WING.cls:WING_CLS[w.c]||'fighter', c=W.CLASSES[cls];
    let s=byUid?byUid.get(uid):b.ships.find(o=>o.uid===uid);
    if(!s){s={uid,kind:'wing',team:'ally',shell:true,vel:{x:0,y:0,z:0},dir:{x:0,y:0,z:-1},cool:0,lastHit:99,evade:0,specialCd:99,over:0};b.ships.push(s);}
    const d=dirOf(w);
    // a raccoon wingman's damage is fixed server-side (RACC_WING.dps), whatever the presence frame said
    Object.assign(s,{cls,x:w.x,y:w.y,z:w.z,dir:d,rate:racc?RACC_WING.rate:Math.max(2,c.rate-2),dps:racc?RACC_WING.dps:Math.min(CAPS.wingDps,Math.max(0,w.dps)||0),range:Math.min(racc?RACC_WING.range:c.range*.85,CAPS.reach),racc,
      radius:11,hull:HULL_PROXY,maxHull:HULL_PROXY,shield:0,maxShield:0,pid:p.id,wi:i,hullId:null});
    keep.add(uid);
    const t0=w.t?(byUid?byUid.get(w.t):b.ships.find(o=>o.uid===w.t)):null, t=t0&&t0.kind==='enemy'&&t0.hull>0?t0:null;
    out.push([s,t&&W.dist(s,t)<=s.range*1.2&&W.dot(d,W.norm({x:t.x-s.x,y:t.y-s.y,z:t.z-s.z}))>=CAPS.wingCone?t:null]);
  });
  b.ships=b.ships.filter(o=>!(o.shell&&o.pid===p.id)||keep.has(o.uid));
  return out;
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
  b.ships=b.ships.filter(s=>s.shell?ids.has(s.pid):s.kind!=='player'||owners.has(s.uid));
  // Unattended shards retain HP and respawn timers but do not run AI or shots.
  if(!active.length){b.bolts.length=0;world.last=now;return;}
  const elapsed=world.last?Math.max(0,Math.min(.24,(now-world.last)/1000)):.05;
  world.last=now;
  for(const [key,g] of world.groups){
    const foes=g.foes;
    for(const id of g.hostile)if(!ids.has(id))g.hostile.delete(id);   // docked, dead (seated) or gone: forget them
    if(foes.every(f=>f.hull<=0)){world.groups.delete(key);world.cooldown.set(key,now+(g.pocket?E.COOLDOWN_MS:RESPAWN_MS));continue;}
    if(foes.every(f=>active.every(p=>!near(p,f)))){
      world.groups.delete(key);world.cooldown.set(key,now+(g.pocket?E.COOLDOWN_MS:RESPAWN_MS));
      const abandoned=new Set(foes);b.ships=b.ships.filter(s=>!abandoned.has(s));
    }
  }
  for(const p of active){
    const zone=W.zoneAt(p);
    if(zone)spawn(world,zone.id,now);
    else { const k=E.pocketNear(p,E.TRIGGER_R); if(k)spawnPocket(world,k,now); }
    for(const site of sites.values())if(W.dist(p,site)<=site.range+250)spawnSite(world,site,now);
  }
  skirmish(world,active,now);
  // one uid → ship index per tick (the shell/target lookups were a linear find per pilot and per wingman: 16 pilots × 7 shells × ~130 ships)
  const byUid=new Map();for(const o of b.ships)byUid.set(o.uid,o);
  const shells=active.map(p=>[p,playerShell(p,b,byUid)]);
  const wings=active.map(p=>[p,wingShells(p,b,byUid)]);
  for(const [p,list] of wings)for(const [s] of list)owners.set(s.uid,p);   // wing bolts credit (and join) their pilot
  // joins: lock-and-fire, or pirates spotting you
  for(const [p,s] of shells){
    if(p.trigger&&p.lock){
      const t0=byUid.get(p.lock), t=t0&&t0.kind==='enemy'&&t0.hull>0?t0:null, g=t&&world.groups.get(t.group);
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
      if(p.trigger||i===0&&p.special||s.wtype==='beam')W.firePilot(b,s,{fire:p.trigger,special:i===0&&p.special},s.lockOn||null);   // a beam also cools while the trigger is up
      if(i===0)p.special=false;
      for(let k=b.bolts.length-before;k>0;k--)win.push(now);
      if(win.length>CAPS.boltsPerSec)b.bolts.splice(b.bolts.length-(win.length-CAPS.boltsPerSec));
      if(win.length>CAPS.boltsPerSec)win.length=CAPS.boltsPerSec;
    }
    for(const [p,list] of wings){
      const win=(p.wingWin||=[]);while(win.length&&win[0]<=now-1000)win.shift();
      for(const [s,t] of list){
        if(!t||t.hull<=0||s.cool>0||!s.dps||win.length>=CAPS.wingBoltsPerSec)continue;
        const before=b.bolts.length;
        W.firePilot(b,s,{fire:true},t);
        if(b.bolts.length>before)win.push(now);
      }
    }
    for(const e of events){
      if(e.type==='hit'&&e.ship.kind==='enemy'){
        const p=owners.get(e.by), g=world.groups.get(e.ship.group);
        if(p&&g)join(world,g,p,'hit',send);
        // hit confirmation for the shooter (rides their next snapshot as `dl`): the local bolt is only a picture
        if(p){const d=(p.dealt||=new Map()),k=e.ship.uid+':'+(e.by===-p.id?-1:(-e.by-1e6)%WING_SLOTS);d.set(k,(d.get(k)||0)+e.damage);}
      }
      if(e.type==='hit'&&e.ship.shell&&e.team==='enemy'){   // a pirate hit one of your wingmen: the owner's client applies it
        const p=owners.get(e.ship.uid);
        if(p){const h=(p.wingHit||=new Map());h.set(e.ship.wi,(h.get(e.ship.wi)||0)+e.damage);}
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
    hull:angle(s.hull),shield:angle(s.shield),maxHull:s.maxHull,maxShield:s.maxShield,...(s.corrode>0&&{ac:1}),...(world.groups.get(s.group)?.pocket&&{pk:world.groups.get(s.group).pocket}),
  }))||[];
}
// group ids that are hostile to this pilot (the client tints/marks those ships and counts them as a fight)
function hostileTo(world,p){ const out=[]; if(world)for(const g of world.groups.values())if(g.hostile.has(p.id))out.push(g.gid); return out; }
// weapon kind per tracer (index into W.WTYPE_IDS; 0 = bolt), aligned with tracerSnapshot, and the live beams:
// bm = [[ax,ay,az,ex,ey,ez,hit 0|1,pilot id], …] (≤ 8). Old clients ignore both fields.
function tracerKinds(world){
  if(!world)return [];
  const enemy=world.b.bolts.filter(o=>o.team==='enemy').slice(-12), allied=world.b.bolts.filter(o=>o.team==='ally').slice(-12);
  return [...enemy,...allied].map(o=>Math.max(0,W.WTYPE_IDS.indexOf(o.kind||'bolt')));
}
function beamSnapshot(world){
  return (world?.b.beams||[]).slice(0,8).map(q=>[angle(q.a.x),angle(q.a.y),angle(q.a.z),angle(q.e.x),angle(q.e.y),angle(q.e.z),q.hit?1:0,q.owner?.pid||0]);
}
function tracerSnapshot(world){
  if(!world)return [];
  const enemy=world.b.bolts.filter(o=>o.team==='enemy').slice(-12), allied=world.b.bolts.filter(o=>o.team==='ally').slice(-12);
  // source = the pilot id (wing bolts too), so each client skips the tracers it already draws itself
  return [...enemy,...allied].map(o=>
    [angle(o.x),angle(o.y),angle(o.z),angle(o.d.x,3),angle(o.d.y,3),angle(o.d.z,3),o.team==='enemy'?0:(o.owner?.pid??-o.from)]);
}
// per-pilot combat feedback since the last snapshot: dl = [[shipId, damage, wing (-1 = you)], …], wh = [[wing, damage], …]
function feedback(p){
  const out={};
  if(p.dealt?.size){out.dl=[...p.dealt].slice(0,24).map(([k,d])=>{const [id,w]=k.split(':').map(Number);return [id,angle(d),w];});p.dealt.clear();}
  if(p.wingHit?.size){out.wh=[...p.wingHit].slice(0,CAPS.wings+RACC_MAX).map(([i,d])=>[i,angle(d)]);p.wingHit.clear();}
  return out;
}
module.exports={WING_SLOTS,spawnPocket,patrolCount,tracerKinds,beamSnapshot,GUNS,feedback,WING_CLS,wingUid,tracerSnapshot,createPatrol,tickPatrol,requestEngage,snapshot,hostileTo,RESPAWN_MS,CAPS,RIVALS,SKIRMISH_FIRST_MS,ON};
