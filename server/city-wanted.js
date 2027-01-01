'use strict';
const { POST, PARKED_CAR, PROVOCATION_WINDOW, HEALTH, SHIELD, DURATION, HEAT_INTERVAL, MAX_HEAT, CONTEST_CAPACITY, inContestStreet, moveContest, clearContestLine } = require('../client/js/city-wanted-rules.mjs');
const { layout: fightLayout, mapped, cityBlocked } = require('./city-blockers');
const { CITY_PULSE:PULSE, CITY_LANCER:LANCER } = require('../client/js/city-pulse-spec.mjs');
const { MOTION } = require('../client/js/player-motion.mjs');
const GEAR = require('../client/js/infamous-gear-core.mjs');
const PURSUE = require('../client/js/infamous-pursuit-core.mjs');
// GTA-style evasion (lose the patrol by breaking sight). CITY_INFAMOUS_EVADE=0 restores the always-on patrol pulse.
const evadeEnabled = (env=process.env) => env.CITY_INFAMOUS_EVADE !== '0';
const ROAM_DURATION = 5 * 60 * 1000;
const ROAM_LIMIT = 1200;
const roamPose = (p) => Boolean(p && [p.x,p.y,p.z].every(Number.isFinite) && Math.abs(p.x)<=ROAM_LIMIT && Math.abs(p.z)<=ROAM_LIMIT && p.y>=-5 && p.y<=200);
const inRadius = (a, b, r) => Math.abs(a.y - b.y) < 3 && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r;
const walking = (c, now, citywide) => Boolean(c.seen && now - c.posAt <= 6500 && c.md === 'w' && !c.b && !c.j && !c.sh && (citywide ? roamPose(c) : Math.abs(c.y) < 4));
// Body armor plates absorb a share first (while worn), then the energy shield, then health.
const hit = (state, points) => GEAR.applyDamage(state, points);
const gearView = s => s.gear ? { armor: Math.round(s.gear.armor.plates * 10) / 10, armorMax: s.gear.armor.max, armorWorn: s.gear.armor.worn,
  armorSpare: s.gear.armor.spare, nades: s.gear.nades.count, packs: s.gear.packs } : {};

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
function makeWanted(clients, emit, dirty, { onEvent=()=>{}, evade=evadeEnabled(), skill=null, reply=()=>{}, knownNpc=()=>false, citywide=false, canDrive=()=>false, pulse=false, residentPreview=()=>false, confrontResident=()=>false, contactCourier=()=>null }={}) {
  const warning = new WeakMap();
  const states = new Map();
  const rejoin = new WeakMap();
  const wait = Symbol('wanted request time');
  const warnWait=Symbol('wanted warning request time');
  const reloadWait=Symbol('wanted reload request time');
  const equipWait=Symbol('wanted equip request time');
  const nades = [];
  let nadeSeq = 0;
  // Hourly BURN skill leaderboard hooks (server-verified events only). Best effort: never throws into gameplay.
  const SK = (() => { try { return require('./infamous-hourly-leaderboard'); } catch { return null; } })();
  const skillStore = () => { if (!skill || !SK) return null; try { return SK.gameplayStore(); } catch { return null; } };
  const subj = c => c && c.acct ? c.acct : null;
  // Gameplay hooks for other systems (economy, missions, stats). Server-verified facts only,
  // never money. Listeners must not throw into the room tick; see HANDOFF "INFAMOUS events".
  function fire(type, c, data) {
    try { onEvent(type, { id: c?.id ?? null, acct: subj(c), at: Date.now(), ...data }); } catch {}
  }
  const crime = (c, s, kind, now, extra) => {
    if (s.pursuit) { const t = PURSUE.offence(s.pursuit, s.position, now); if (t) s.pursuitWhy = t; }
    fire('crime', c, { kind, heat: s.heat, x: s.position.x, z: s.position.z, ...extra });
  };
  function sk(fn) { const st = skillStore(); if (!st) return; try { fn(SK, st); } catch {} }
  function skTakedown(attackerId, victimId, now) {
    sk((L, st) => { const a = clients.get(attackerId), v = clients.get(victimId); if (!a || !v || attackerId === victimId) return;
      const vp = states.get(victimId)?.position || v;
      L.recordTakedown(st, { attacker: subj(a) || 'guest:' + attackerId, victim: subj(v) || 'guest:' + victimId, attackerIp: a.ip, victimIp: v.ip, x: vp.x, z: vp.z, at: now }); });
  }
  const noted = m => Number.isInteger(m?.layoutV) && m.layoutV >= 0 && m.layoutV <= 0xFFFFFFFF;
  function remember(s, m) { if (s && noted(m)) s.layoutV = m.layoutV; }
  // Anywhere in the city that is not inside a building. A stale layout can watch and cannot fight.
  const fightReady = s => !citywide || (!!s && s.layoutV === fightLayout().v && mapped(s.position));
  const residentFootReady = (c,s,now) => !!(c&&s&&citywide&&now<s.until&&now-s.inputAt<6500&&s.residentPoseLayoutV===fightLayout().v&&fightReady(s)&&!canDrive(c));
  const obstructed = (a, b) => citywide ? cityBlocked(a, b) : !clearContestLine(a, b);
  function publish(c, state, why, returnTo, hitInfo) {
    const pu=state?.pursuit;
    emit({t:'wanted', id:c.id, active:!!state, health:state?.health ?? HEALTH, shield:state?.shield ?? SHIELD, until:state?.until ?? 0, heat:state?.heat ?? 0, pos:state?.position ?? returnTo, why,
      ...(pu?{ev:pu.state,evMs:PURSUE.PURSUIT.evadeMs[Math.max(1,Math.min(3,state.heat|0))],...(pu.state!==PURSUE.EVADE.SEEN?{seen:{x:Math.round(pu.seen.x*10)/10,z:Math.round(pu.seen.z*10)/10}}:{})}:{}),
      ...(!state&&hitInfo?.down?{down:hitInfo.down}:{}),...(!state&&Number.isSafeInteger(hitInfo?.by)?{by:hitInfo.by}:{}),
      ...(state?.equipped===LANCER.id?{equipped:LANCER.id}:{}), ...(state?.gear?{armor:Math.round(state.gear.armor.plates*10)/10}:{}), ...(hitInfo?{armorHit:Math.round((hitInfo.armor||0)*10)/10,armorBroke:!!hitInfo.broke}:{})});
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
    if(pulse&&citywide){s.pulse={rounds:PULSE.capacity,reserve:PULSE.reserve,reloadAt:0};s.lancer={rounds:LANCER.capacity,reserve:LANCER.reserve,reloadAt:0};s.equipped=null;}
    if(pulse&&citywide)s.gear=GEAR.newGear();
    if(noted({layoutV}))s.layoutV=layoutV;
    if(citywide&&evade)s.pursuit=PURSUE.newPursuit(s.position,now);
    s.lbHeatAt = now;   // hourly leaderboard: heat-survival credit starts after a full minute
    states.set(c.id,s);
    warning.delete(c);
    publish(c,s,why);
    kit(c,s,'ready');
    fire('wanted-start',c,{why,x:s.position.x,z:s.position.z});
    return null;
  }
  function attempt(c, now, why, origin, npc, layoutV) {
    const kind=start(c,now,why,origin,layoutV);
    if(kind)reply(c,{t:'wanted-dialog',kind,...(npc?{npc}:{})});
  }
  // `down` says how a 'caught' round ended: 'busted' (patrol) or 'wasted' (a rival's hit or blast).
  function end(c, why, now, down, by) {
    const state=states.get(c.id);
    if (states.delete(c.id)) {
      if (why === 'caught' || why === 'movement' || why === 'boundary') rejoin.set(c,now+5000);
      Object.assign(c,state.position);
      publish(c,null,why,state.position,why==='caught'?{down:down||'busted',...(down==='wasted'&&Number.isSafeInteger(by)?{by}:{})}:undefined);
      fire(why==='caught'?(down==='wasted'?'wasted':'busted'):why==='leave'?'stand-down':'wanted-end',c,{why,heat:state.heat,x:state.position.x,z:state.position.z});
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
    sk((L, st) => { const sj = subj(c); if (sj) { L.observeMotion(st, { subject: sj, x: next.x, z: next.z, driving, at: now }); L.observeInput(st, { subject: sj, at: now }); } });
    // New shared resident actions require a fresh, accepted ground pose on this layout.
    s.residentPoseLayoutV=!driving&&noted(m)?m.layoutV:undefined;
    return true;
  }
  function kit(c,s,event,extra){
    if(s.pulse||s.gear)reply(c,{t:'wanted-kit',event,rounds:s.pulse?.rounds ?? 0,reserve:s.pulse?.reserve ?? 0,reloading:!!s.pulse?.reloadAt,...(s.lancer?{lancer:{rounds:s.lancer.rounds,reserve:s.lancer.reserve,reloading:!!s.lancer.reloadAt},equipped:s.equipped}:{}),...gearView(s),...extra});
  }
  // Room-wide cosmetic event (arc, fuse blink, blast). Damage itself is applied here on the server tick.
  function broadcast(o){ emit(o); }
  function completeReload(c,s,now){
    for(const [p,spec,event] of [[s.pulse,PULSE,'loaded'],[s.lancer,LANCER,'lancer-loaded']]){
      if(!p?.reloadAt||now<p.reloadAt)continue;
      GEAR.reloadMagazine(p,spec.capacity);
      p.reloadAt=0;
      kit(c,s,event);
    }
  }
  // Throwable frag grenade: server owns the arc, wall bounces, fuse and blast. The client only sends a heading.
  function throwNade(c,s,m,now){
    if(s.equipped===LANCER.id||!citywide||!fightReady(s)||canDrive(c)||!GEAR.validYaw(m.yaw)||!GEAR.canThrow(s.gear,now))return;
    if(nades.length>=24)return;
    s.gear.nades.count--; s.gear.nades.lastThrow=now;
    const n=GEAR.launchGrenade(s.position,m.yaw);
    const g={id:++nadeSeq,by:c.id,n,born:now};
    nades.push(g);
    broadcast({t:'wanted-nade',phase:'throw',id:g.id,by:c.id,x:n.x,y:n.y,z:n.z,yaw:m.yaw,fuse:GEAR.GRENADES.fuseMs});
    kit(c,s,'nade-thrown');
  }
  function detonate(g,now){
    const at={x:g.n.x,y:g.n.y,z:g.n.z}, hits=[];
    for(const [id,v] of states){
      if(now>=v.until)continue;
      const other=clients.get(id);
      if(!other||(citywide&&(canDrive(other)||!fightReady(v))))continue;
      // Blast through walls is blocked, like shots. Passive players are never in `states`, so they take nothing.
      const points=GEAR.blastDamage(at,v.position);
      if(!points||obstructed(at,{x:v.position.x,y:v.position.y+1,z:v.position.z}))continue;
      const res=hit(v,points);
      hits.push({id,points,armor:Math.round(res.armor*10)/10,broke:res.broke});
      if(id!==g.by){const thrower=states.get(g.by);if(thrower){thrower.strikes=Math.min(3,thrower.strikes+1);crime(clients.get(g.by),thrower,'blast',now,{victim:id});}}
      if(!v.health){end(other,'caught',now,id!==g.by?'wasted':'busted',id!==g.by?g.by:undefined);if(id!==g.by){skTakedown(g.by,id,now);fire('takedown',clients.get(g.by),{victim:id,victimAcct:subj(other),weapon:'grenade'});}}else{publish(other,v,'blast',undefined,res);if(v.gear)kit(other,v,res.broke?'armor-broke':res.armor>0?'armor-hit':'blast');}
    }
    broadcast({t:'wanted-nade',phase:'blast',id:g.id,by:g.by,x:at.x,y:at.y,z:at.z,radius:GEAR.GRENADES.radius,hits});
  }
  function tickNades(now,dt){
    for(let i=nades.length-1;i>=0;i--){
      const g=nades[i];
      const burst=GEAR.stepGrenade(g.n,dt,(a,b)=>cityBlocked(a,b));
      if(burst){nades.splice(i,1);detonate(g,now);}
    }
  }
  // Room-wide cosmetic gunfire cue (tracer, sound, crowd scatter). Never damage.
  function shot(c,s,to,weapon,yaw){
    const at=s.position;
    broadcast({t:'wanted-shot',id:c.id,weapon,x:Math.round(at.x*10)/10,y:Math.round(at.y*10)/10,z:Math.round(at.z*10)/10,
      ...(to?{tx:Math.round(to.x*10)/10,tz:Math.round(to.z*10)/10}:{yaw:Math.round((Number.isFinite(yaw)?yaw:0)*1000)/1000})});
  }
  function attack(c,s,m,now){
    const lancer=m.op==='lancer-fire', fired=lancer||m.op==='pulse-fire', p=lancer?s.lancer:s.pulse;
    if(lancer&&s.equipped!==LANCER.id||!lancer&&s.equipped===LANCER.id)return;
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
    sk((L, st) => { const sj = subj(c); if (sj) L.observeInput(st, { subject: sj, at: now }); });
    if(fired){p.rounds--;kit(c,s,lancer?'lancer-fired':'fired');if(lancer)publish(c,s,'lancer-fired');shot(c,s,victim.position,lancer?'lancer':'pulse');}
    s.strikes=Math.min(3,s.strikes+1);
    const heat=Math.min(MAX_HEAT,s.strikes>=3?3:s.strikes+1);
    if(heat!==s.heat){
      s.heat=heat;s.guardAt=Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);publish(c,s,'heat');
    }
    crime(c,s,lancer?'lancer':fired?'pulse':'strike',now,{victim:m.target});
    victim.lastDamage=now;
    const res=hit(victim,fired?PULSE.damage:18);
    if(!victim.health){end(other,'caught',now,'wasted',c.id);skTakedown(c.id,m.target,now);fire('takedown',c,{victim:m.target,victimAcct:subj(other),weapon:lancer?'lancer':fired?'pulse':'baton'});}else publish(other,victim,'strike',undefined,res);
    if(victim.gear)kit(other,victim,res.broke?'armor-broke':res.armor>0?'armor-hit':'hit');
  }
  function handle(c, m, now) {
    if (m.op === 'leave') { warning.delete(c); end(c,'leave'); return; }
    const throttle=m.op==='warn-npc'?warnWait:['pulse-reload','lancer-reload'].includes(m.op)?reloadWait:m.op==='gear-equip'?equipWait:wait;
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
      crime(c,s,'confront',now,{npc:m.npc});
      publish(c,s,'resident-confront');
    } else if(s&&m.op==='courier-stop') {
      if(!residentFootReady(c,s,now)||typeof m.car!=='string')return;
      const result=contactCourier(m.car,s.position,now);
      if(result==='accepted')publish(c,s,'courier-stop');
      else if(result==='busy')reply(c,{t:'wanted-dialog',kind:'courier-busy'});
      else if(result==='unavailable')reply(c,{t:'wanted-dialog',kind:'courier-unavailable'});
    } else if(s&&s.lancer&&m.op==='gear-equip'&&now<s.until&&fightReady(s)&&!canDrive(c)) {
      if(![null,'marshal-baton',PULSE.id,LANCER.id,GEAR.GRENADES.id].includes(m.id))return;
      const previous=s.equipped;s.equipped=m.id;kit(c,s,'equipped');
      if(previous===LANCER.id||s.equipped===LANCER.id)publish(c,s,'gear-equipped');
    } else if(s&&m.op==='lancer-reload'&&s.lancer&&s.equipped===LANCER.id&&now<s.until&&fightReady(s)&&!canDrive(c)) {
      completeReload(c,s,now);const p=s.lancer;
      if(!p.reloadAt&&p.rounds<LANCER.capacity&&p.reserve>0){p.reloadAt=now+LANCER.reloadMs;kit(c,s,'lancer-reloading');publish(c,s,'lancer-reloading');}
    } else if(s&&m.op==='pulse-reload'&&s.pulse&&s.equipped!==LANCER.id&&now<s.until&&fightReady(s)&&!canDrive(c)) {
      completeReload(c,s,now);
      const p=s.pulse;
      if(!p.reloadAt&&p.rounds<PULSE.capacity&&p.reserve>0){p.reloadAt=now+PULSE.reloadMs;kit(c,s,'reloading');}
    } else if(s&&s.gear&&now<s.until&&m.op==='gear-armor'&&fightReady(s)&&!canDrive(c)) {
      const r=GEAR.fitArmor(s.gear);
      kit(c,s,'armor-'+r);
    } else if(s&&s.gear&&now<s.until&&m.op==='gear-armor-toggle'&&fightReady(s)) {
      const worn=GEAR.toggleArmor(s.gear);
      kit(c,s,worn===null?'armor-none':worn?'armor-worn':'armor-stowed');
    } else if(s&&s.gear&&s.pulse&&now<s.until&&m.op==='gear-resupply'&&fightReady(s)&&!canDrive(c)) {
      completeReload(c,s,now);
      kit(c,s,'resupply-'+GEAR.resupply(s.equipped===LANCER.id?s.lancer:s.pulse,s.gear));
    } else if(s&&m.op==='shots-fired'&&citywide&&s.pulse&&now<s.until&&fightReady(s)&&!canDrive(c)&&GEAR.validYaw(m.yaw)&&now-(s.shotsAt??-Infinity)>=4000) {
      // Shooting in public with no rival in sights: a crime of its own (GTA "shots fired"), heat +1, crowd scatters.
      s.shotsAt=now;
      s.strikes=Math.min(3,s.strikes+1);
      const heat=Math.min(MAX_HEAT,s.strikes>=3?3:s.strikes+1);
      if(heat!==s.heat){s.heat=heat;s.guardAt=Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);publish(c,s,'heat');}
      crime(c,s,'shots-fired',now);
      shot(c,s,null,s.equipped===LANCER.id?'lancer':'pulse',m.yaw);
    } else if(s&&s.gear&&now<s.until&&m.op==='grenade') {
      throwNade(c,s,m,now);
    } else if(s&&(m.op==='strike'||m.op==='pulse-fire'||m.op==='lancer-fire'))attack(c,s,m,now);
  }
  let nadeAt = null;
  function tick(now) {
    if (nades.length) { const dt=nadeAt===null?0:Math.min(.5,Math.max(0,(now-nadeAt)/1000)); tickNades(now,dt); }
    nadeAt = now;
    for (const [id,s] of states) {
      const c=clients.get(id);
      if (!c) { states.delete(id); continue; }
      // A claimed curb car is not a standing player. Foot roam pauses through the
      // door animation, and a layout rebuild can stall that pause past the idle window.
      if (now >= s.until || (!canDrive(c) && (s.inputAt??s.at)+6500<=now)) { end(c, 'clear'); continue; }
      completeReload(c,s,now);
      const t=Math.max(0,(now-s.at)/1000);s.at=now;
      if (s.health > 0 && PURSUE.patrolCanHit(s.pursuit)) sk((L, st) => { const sj = subj(c); if (sj && now - (s.lbHeatAt ?? -Infinity) >= 60000) { s.lbHeatAt = now; L.recordHeatSurvival(st, { subject: sj, heat: s.heat, x: s.position.x, z: s.position.z, ip: c.ip, at: now }); } });
      if(s.dir&&now-s.inputAt<=800&&(s.dir[0]||s.dir[1])){
        const p=moveContest(s.position,...s.dir,t);
        if(p.x!==s.position.x||p.z!==s.position.z){s.position=p;dirty();}
      }
      if (s.pursuit) {
        const t = PURSUE.stepPursuit(s.pursuit, s.position, s.heat, now, cityBlocked) || s.pursuitWhy;
        s.pursuitWhy = null;
        if (t === 'lost') { const from=s.heat; s.heat = 1; s.strikes = 0; fire('evaded', c, { heat: from, x: s.position.x, z: s.position.z }); }
        if (t) publish(c, s, t === 'lost' ? 'evaded' : t);
      }
      if (now < s.guardAt || citywide && !fightReady(s)) continue;
      s.guardAt = now+HEAT_INTERVAL[s.heat];
      // Unseen (evading) or lost: the patrol has nobody to pulse.
      if (!PURSUE.patrolCanHit(s.pursuit)) continue;
      // Fictional city patrol pulse, not a projectile simulation. Shield is consumed first.
      const res=hit(s,14);
      if (!s.health) end(c,'caught',now,'busted'); else { publish(c,s,'pulse',undefined,res); if(s.gear)kit(c,s,res.broke?'armor-broke':res.armor>0?'armor-hit':'hit'); }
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
      if(s.equipped===LANCER.id){if(row.length===6)row.push(null);row.push(LANCER.id);}
      return row;
    }),
    // Pursuit view of every evading / lost player, for room snapshots (a player who joins mid-evasion
    // sees the blinking flames and the cruisers searching the last-seen point at once). {id:[ev,x,z]}.
    chases:()=>{let out=null;for(const [id,s] of states){const pu=s.pursuit;if(!pu||pu.state===PURSUE.EVADE.SEEN)continue;(out||(out={}))[id]=[pu.state,Math.round(pu.seen.x*10)/10,Math.round(pu.seen.z*10)/10];}return out;},
    invalidateResidentPose(c){const s=states.get(c.id);if(s)s.residentPoseLayoutV=undefined;},
    // NPC takedowns (server/city-npc-takedown.js): hitting a City NPC is a crime. Off INFAMOUS it starts a
    // pursuit ('assault', like a curb theft); in one it re-spots you and raises heat (3 s cooldown, like shots
    // fired). crime hook kinds: 'assault' (a hit) / 'hospitalized' (an NPC sent to hospital). Never money.
    assault(c, now, { npc = null, down = false } = {}) {
      if (clients.get(c.id)!==c || !citywide) return false;
      let s=states.get(c.id);
      if(!s){
        if(now<(rejoin.get(c)??0)||!walking(c,now,citywide)&&!canDrive(c)||start(c,now,'assault',undefined,c.layoutV))return false;
        s=states.get(c.id); if(!s) return false;
      }else if(now<s.until&&now-(s.assaultAt??-Infinity)>=3000){
        s.assaultAt=now;
        s.strikes=Math.min(3,s.strikes+1);
        const heat=Math.min(MAX_HEAT,s.strikes>=3?3:s.strikes+1);
        if(heat!==s.heat){s.heat=heat;s.guardAt=Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);publish(c,s,'heat');}
      }
      crime(c,s,down?'hospitalized':'assault',now,npc?{npc}:undefined);
      return true;
    },
    // Reserved for an authoritative vehicle service. Never reached via a client Wanted message.
    // Carjacking a traffic car (server/city-carjack.js). Off INFAMOUS it starts a pursuit (why 'carjack', same rejoin
    // cooldown / walking rules as a curb theft); inside one every jack raises heat (+1 strike). Re-entering an abandoned
    // jacked car is the same theft but adds no heat inside a running pursuit. Hooks: 'vehicle-taken' {heat, carjack:1}
    // and 'crime' kind 'carjack'. Never money.
    carjack(c, now, { retake = false, x, z } = {}) {
      if (clients.get(c.id)!==c || !citywide) return false;
      let s=states.get(c.id);
      if(!s||now>=s.until){
        if(s)return false;
        if(now<(rejoin.get(c)??0)||!walking(c,now,citywide)||start(c,now,'carjack',undefined,c.layoutV))return false;
        s=states.get(c.id); if(!s) return false;
      }else if(!retake){
        s.strikes=Math.min(3,s.strikes+1);
        const heat=Math.min(MAX_HEAT,s.strikes>=3?3:s.strikes+1);
        if(heat!==s.heat){s.heat=heat;s.guardAt=Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);publish(c,s,'heat');}
      }
      fire('vehicle-taken',c,{heat:s.heat,carjack:1,...(Number.isFinite(x)?{x,z}:{})});
      crime(c,s,'carjack',now);
      return true;
    },
    carStolen(c, now, activeOnly = false) {
      if (clients.get(c.id)!==c) return false;
      const active=states.get(c.id);
      if(activeOnly){const ok=!!active&&now<active.until;if(ok)fire('vehicle-taken',c,{heat:active.heat});return ok;}
      if(active) return true;
      return walking(c,now,citywide) && (citywide || inRadius(c,POST,POST.range)) && now >= (rejoin.get(c) ?? 0) && !start(c,now,'theft',undefined,c.layoutV);
    }
  };
}
module.exports = {makeWanted,infamousEnabled,infamousStreetsEnabled,infamousPulseEnabled};
