'use strict';
const { POST, PARKED_CAR, PROVOCATION_WINDOW, HEALTH, SHIELD, DURATION, HEAT_INTERVAL, MAX_HEAT, CONTEST_CAPACITY, inContestStreet, moveContest, clearContestLine } = require('../client/js/city-wanted-rules.mjs');
const { layout: fightLayout, mapped, cityBlocked } = require('./city-blockers');
const { CITY_PULSE:PULSE } = require('../client/js/city-pulse-spec.mjs');
const { MOTION } = require('../client/js/player-motion.mjs');
const ROAM_DURATION = 5 * 60 * 1000;
const ROAM_LIMIT = 1200;
const roamPose = (p) => Boolean(p && [p.x,p.y,p.z].every(Number.isFinite) && Math.abs(p.x)<=ROAM_LIMIT && Math.abs(p.z)<=ROAM_LIMIT && p.y>=-5 && p.y<=200);
const inRadius = (a, b, r) => Math.abs(a.y - b.y) < 3 && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r;
const walking = (c, now, citywide) => Boolean(c.seen && now - c.posAt <= 6500 && c.md === 'w' && !c.b && !c.j && !c.sh && (citywide ? roamPose(c) : Math.abs(c.y) < 4));
const hit = (state, points) => {
  const absorbed = Math.min(state.shield, points);
  state.shield -= absorbed;
  state.health = Math.max(0, state.health - points + absorbed);
};

// Match the existing Fly public-pilot convention: only the production web app
// defaults on; staging and dry-run remain opt-in. Scope is never switchable by query.
function infamousEnabled(room,env=process.env) {
  if (room !== 'xrpl') return false;
  if (env.CITY_INFAMOUS !== undefined) return env.CITY_INFAMOUS === '1';
  return env.FLY_APP_NAME === 'burn-city-game' && env.DRY_RUN !== 'true';
}
// Citywide streets + the Pulse sidearm are the live INFAMOUS experience on the production web app by
// default. Explicit env values still win (CITY_INFAMOUS_STREETS=0 / CITY_INFAMOUS_PULSE=0 shut them off).
function infamousStreetsEnabled(env=process.env) {
  if (env.CITY_INFAMOUS_STREETS !== undefined) return env.CITY_INFAMOUS_STREETS === '1';
  return env.FLY_APP_NAME === 'burn-city-game' && env.DRY_RUN !== 'true';
}
function infamousPulseEnabled(env=process.env) {
  if (!infamousStreetsEnabled(env)) return false;
  if (env.CITY_INFAMOUS_PULSE !== undefined) return env.CITY_INFAMOUS_PULSE === '1';
  return env.FLY_APP_NAME === 'burn-city-game' && env.DRY_RUN !== 'true';
}
function makeWanted(clients, emit, dirty, { reply=()=>{}, knownNpc=()=>false, citywide=false, canDrive=()=>false, pulse=false, residentPreview=()=>false, confrontResident=()=>false }={}) {
  const warning = new WeakMap();
  const states = new Map();
  const rejoin = new WeakMap();
  const wait = Symbol('wanted request time');
  const warnWait=Symbol('wanted warning request time');
  const reloadWait=Symbol('wanted reload request time');
  const noted = m => Number.isInteger(m?.layoutV) && m.layoutV >= 0 && m.layoutV <= 0xFFFFFFFF;
  function remember(s, m) { if (s && noted(m)) s.layoutV = m.layoutV; }
  // Anywhere in the city that is not inside a building. A stale layout can watch and cannot fight.
  const fightReady = s => !citywide || (!!s && s.layoutV === fightLayout().v && mapped(s.position));
  const residentFootReady = (c,s,now) => !!(c&&s&&citywide&&now<s.until&&now-s.inputAt<6500&&s.residentPoseLayoutV===fightLayout().v&&fightReady(s)&&!canDrive(c));
  const obstructed = (a, b) => citywide ? cityBlocked(a, b) : !clearContestLine(a, b);
  function publish(c, state, why, returnTo) {
    emit({t:'wanted', id:c.id, active:!!state, health:state?.health ?? HEALTH, shield:state?.shield ?? SHIELD, until:state?.until ?? 0, heat:state?.heat ?? 0, pos:state?.position ?? returnTo, why});
    dirty();
  }
  function start(c, now, why, reported, layoutV) {
    // Passive presence is rounded/coalesced. Preserve the trigger point only if
    // consistent with that last ground snapshot and the same server-owned footprint.
    const position=reported===undefined ? {x:c.x,y:c.y,z:c.z} : reported;
    const valid = citywide ? roamPose : inContestStreet;
    if(!position||typeof position!=='object'||!valid(c)||!valid(position)||
      Math.abs(position.y-c.y)>.1||!inRadius(c,position,1.1))return 'outside';
    if(states.size>=CONTEST_CAPACITY)return 'full';
    const s = { health:HEALTH, shield:SHIELD, until:now+(citywide?ROAM_DURATION:DURATION), heat:1, strikes:0, guardAt:now+HEAT_INTERVAL[1], lastAttack:now, lastDamage:-Infinity, position:{x:position.x,y:position.y,z:position.z}, at:now, inputAt:now, dir:null };
    if(pulse&&citywide)s.pulse={rounds:PULSE.capacity,reserve:PULSE.reserve,reloadAt:0};
    if(noted({layoutV}))s.layoutV=layoutV;
    states.set(c.id,s);
    warning.delete(c);
    publish(c,s,why);
    kit(c,s,'ready');
    return null;
  }
  function attempt(c, now, why, origin, npc, layoutV) {
    const kind=start(c,now,why,origin,layoutV);
    if(kind)reply(c,{t:'wanted-dialog',kind,...(npc?{npc}:{})});
  }
  function end(c, why, now) {
    const state=states.get(c.id);
    if (states.delete(c.id)) {
      if (why === 'caught' || why === 'movement' || why === 'boundary') rejoin.set(c,now+5000);
      Object.assign(c,state.position);
      publish(c,null,why,state.position);
    }
  }
  // Active participants submit direction, never position. Packet frequency cannot
  // buy speed: the room tick integrates from server time, with bounded catch-up.
  function input(c, raw, now) {
    const s=states.get(c.id);
    if(!s||citywide)return false;
    if (Array.isArray(raw)&&raw.length===2&&raw.every(v=>Number.isInteger(v)&&Math.abs(v)<=100)) {
      s.dir=[raw[0]/100,raw[1]/100];s.inputAt=now;
    }else s.dir=null;
    return true;
  }
  // Terrain stays on the city controller. A step through an authored blocker is rejected.
  function roam(c,m,now) {
    const s=states.get(c.id);
    if(!citywide||!s)return null;
    const driving=canDrive(c);
    remember(s,m);
    const next={x:m.x,y:m.y,z:m.z};
    const dt=Math.min(.8,Math.max(0,now-s.inputAt)/1000);
    const a=s.position;
    const ground=m.md==='w'&&!m.b&&!m.j&&!m.sh;
    if (!ground||!roamPose(next)||Math.hypot(next.x-a.x,next.z-a.z)>(driving?65:MOTION.run)*dt+.35||
      Math.abs(next.y-a.y)>(driving?42:34)*dt+.35||cityBlocked(a,next)) {
      reply(c,{t:'wanted-correct',pos:a});
      return false;
    }
    s.inputAt=now;
    s.position=next;
    // New shared resident actions require a fresh, accepted ground pose on this layout.
    s.residentPoseLayoutV=!driving&&noted(m)?m.layoutV:undefined;
    return true;
  }
  function kit(c,s,event){
    if(s.pulse)reply(c,{t:'wanted-kit',event,rounds:s.pulse.rounds,reserve:s.pulse.reserve,reloading:!!s.pulse.reloadAt});
  }
  function completeReload(c,s,now){
    const p=s.pulse;
    if(!p?.reloadAt||now<p.reloadAt)return;
    const add=Math.min(PULSE.capacity-p.rounds,p.reserve);
    p.rounds+=add;p.reserve-=add;p.reloadAt=0;
    kit(c,s,'loaded');
  }
  function attack(c,s,m,now){
    const fired=m.op==='pulse-fire', p=s.pulse;
    if(fired){
      if(!p)return;
      completeReload(c,s,now);
      if(p.reloadAt||!p.rounds)return;
    }
    if(now-s.lastAttack<(fired?PULSE.shotMs:1400)||!Number.isSafeInteger(m.target)||c.id===m.target)return;
    const other=clients.get(m.target),victim=states.get(m.target);
    if(!other||!victim||now>=s.until||now>=victim.until||now-victim.lastDamage<1000||
      !inRadius(s.position,victim.position,fired?PULSE.range:5)||obstructed(s.position,victim.position)||
      (citywide&&(canDrive(c)||canDrive(other)||!fightReady(s)||!fightReady(victim))))return;
    s.lastAttack=now;
    if(fired){p.rounds--;kit(c,s,'fired');}
    s.strikes=Math.min(3,s.strikes+1);
    const heat=Math.min(MAX_HEAT,s.strikes>=3?3:s.strikes+1);
    if(heat!==s.heat){
      s.heat=heat;s.guardAt=Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);publish(c,s,'heat');
    }
    victim.lastDamage=now;
    hit(victim,fired?PULSE.damage:18);
    if(!victim.health)end(other,'caught',now);else publish(other,victim,'strike');
  }
  function handle(c, m, now) {
    if (m.op === 'leave') { warning.delete(c); end(c,'leave'); return; }
    const throttle=m.op==='warn-npc'?warnWait:m.op==='pulse-reload'?reloadWait:wait;
    if (m.op !== 'cross-npc') {
      if (Number.isFinite(c[throttle]) && now-c[throttle]<500) return;
      c[throttle]=now;
    }
    const s = states.get(c.id);
    remember(s,m);
    if (!s&&!walking(c,now,citywide)) return;
    // An explicit citywide entry can only affect the requesting grounded player.
    if (m.op === 'street-start' && citywide && !s && now >= (rejoin.get(c) ?? 0)) {
      attempt(c,now,'street-start',m.origin,undefined,m.layoutV);
    // Keep the marshal as an optional encounter rather than a required entry point.
    } else if (m.op === 'challenge' && !s && m.npc === POST.id && now >= (rejoin.get(c) ?? 0) && inRadius(c,POST,POST.range) && (!m.origin || inRadius(m.origin,POST,POST.range))) {
      attempt(c,now,'challenge',m.origin,undefined,m.layoutV);
    } else if (!s && m.op === 'take-parked-car' && m.car === PARKED_CAR.id && inRadius(c,PARKED_CAR,PARKED_CAR.range) && (!m.origin || inRadius(m.origin,PARKED_CAR,PARKED_CAR.range))) {
      // Resolve the authored interaction here; no arbitrary theft claims or ownership changes.
      if (now >= (rejoin.get(c) ?? 0)) attempt(c,now,'theft',m.origin,undefined,m.layoutV);
    } else if (!s && (m.op === 'warn-npc' || m.op === 'cross-npc') && typeof m.npc==='string' && m.npc.length<=64 && knownNpc(m.npc)) {
      if (now < (rejoin.get(c) ?? 0)) return;
      if (m.op === 'warn-npc') {
        warning.set(c,{npc:m.npc,until:now+PROVOCATION_WINDOW,x:c.x,y:c.y,z:c.z});
        reply(c,{t:'wanted-dialog',kind:'warning',npc:m.npc});
      } else {
        const w=warning.get(c);
        if (!w || w.npc!==m.npc || now>=w.until || !inRadius(c,w,4) || (m.origin && !inRadius(m.origin,w,4))) {
          warning.delete(c);
          return reply(c,{t:'wanted-dialog',kind:'expired',npc:m.npc});
        }
        attempt(c,now,'provocation',m.origin,m.npc,m.layoutV);
      }
    } else if(m.op==='resident-confront'&&residentFootReady(c,s,now)&&typeof m.npc==='string'&&confrontResident(m.npc,s.position,now)) {
      s.strikes=Math.min(3,s.strikes+1);
      const heat=Math.min(MAX_HEAT,s.strikes>=3?3:s.strikes+1);
      if(heat!==s.heat){s.heat=heat;s.guardAt=Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);}
      publish(c,s,'resident-confront');
    } else if(s&&m.op==='pulse-reload'&&s.pulse&&now<s.until&&fightReady(s)&&!canDrive(c)) {
      completeReload(c,s,now);
      const p=s.pulse;
      if(!p.reloadAt&&p.rounds<PULSE.capacity&&p.reserve>0){p.reloadAt=now+PULSE.reloadMs;kit(c,s,'reloading');}
    } else if(s&&(m.op==='strike'||m.op==='pulse-fire'))attack(c,s,m,now);
  }
  function tick(now) {
    for (const [id,s] of states) {
      const c=clients.get(id);
      if (!c) { states.delete(id); continue; }
      // A claimed curb car is not a standing player. Foot roam pauses through the
      // door animation, and a layout rebuild can stall that pause past the idle window.
      if (now >= s.until || (!canDrive(c) && (s.inputAt??s.at)+6500<=now)) { end(c, 'clear'); continue; }
      completeReload(c,s,now);
      const t=Math.max(0,(now-s.at)/1000);s.at=now;
      if(s.dir&&now-s.inputAt<=800&&(s.dir[0]||s.dir[1])){
        const p=moveContest(s.position,...s.dir,t);
        if(p.x!==s.position.x||p.z!==s.position.z){s.position=p;dirty();}
      }
      if (now < s.guardAt || citywide && !fightReady(s)) continue;
      s.guardAt = now+HEAT_INTERVAL[s.heat];
      // Fictional city patrol pulse, not a projectile simulation. Shield is consumed first.
      hit(s,14);
      if (!s.health) end(c,'caught',now); else publish(c,s,'pulse');
    }
  }
  return { handle, tick, input, roam, citywide, layout:fightLayout, position:c=>states.get(c.id)?.position, disconnect:id=>states.delete(id),
    // Preview-only optional layout marker in the existing room snapshot, not a
    // new packet. Ground authority and global action cooldown remain server-owned.
    roster:(now=Date.now())=>[...states].map(([id,s])=>{
      const row=[id,s.health,s.shield,s.until,s.heat,s.position];
      if(residentPreview()){
        const c=clients.get(id);
        row.push(residentFootReady(c,s,now)&&now-(c[wait]??-Infinity)>=500?s.residentPoseLayoutV:null);
      }
      return row;
    }),
    invalidateResidentPose(c){const s=states.get(c.id);if(s)s.residentPoseLayoutV=undefined;},
    // Reserved for an authoritative vehicle service. Never reached via a client Wanted message.
    carStolen(c, now) {
      if (clients.get(c.id)!==c) return false;
      if(states.has(c.id)) return true;
      return walking(c,now,citywide) && (citywide || inRadius(c,POST,POST.range)) && now >= (rejoin.get(c) ?? 0) && !start(c,now,'theft',undefined,c.layoutV);
    }
  };
}
module.exports = {makeWanted,infamousEnabled,infamousStreetsEnabled,infamousPulseEnabled};
