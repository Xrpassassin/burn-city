'use strict';
const { POST, HEALTH, SHIELD, DURATION, HEAT_INTERVAL, MAX_HEAT, ENTRY_SPOTS, moveContest, clearContestLine } = require('../client/js/city-wanted-rules.mjs');
const inRadius = (a, b, r) => Math.abs(a.y - b.y) < 3 && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r;
const walking = (c, now) => Boolean(c.seen && now - c.posAt <= 6500 && c.md === 'w' && !c.b && !c.j && !c.sh && Math.abs(c.y) < 4);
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
function makeWanted(clients, emit, dirty) {
  const states = new Map();
  const rejoin = new WeakMap();
  const wait = Symbol('wanted request time');
  function publish(c, state, why, returnTo) {
    emit({t:'wanted', id:c.id, active:!!state, health:state?.health ?? HEALTH, shield:state?.shield ?? SHIELD, until:state?.until ?? 0, heat:state?.heat ?? 0, pos:state?.position ?? returnTo, why});
    dirty();
  }
  function start(c, now, why) {
    if(states.size>=ENTRY_SPOTS.length)return;
    const position=ENTRY_SPOTS.find(p=>!Array.from(states.values()).some(q=>inRadius(p,q.position,2.2)));
    if(!position)return;
    const s = { health:HEALTH, shield:SHIELD, until:now+DURATION, heat:1, strikes:0, guardAt:now+HEAT_INTERVAL[1], lastAttack:now, lastDamage:-Infinity, position, returnTo:{x:c.x,y:c.y,z:c.z}, at:now, inputAt:now, dir:null };
    states.set(c.id,s);
    publish(c,s,why);
  }
  function end(c, why, now) {
    const state=states.get(c.id);
    if (states.delete(c.id)) {
      if (why === 'caught' || why === 'movement' || why === 'boundary') rejoin.set(c,now+5000);
      publish(c,null,why,state.returnTo);
    }
  }
  // Active participants submit direction, never position. Packet frequency cannot
  // buy speed: the room tick integrates from server time, with bounded catch-up.
  function input(c, raw, now) {
    const s=states.get(c.id);
    if(!s)return false;
    if (Array.isArray(raw)&&raw.length===2&&raw.every(v=>Number.isInteger(v)&&Math.abs(v)<=100)) {
      s.dir=[raw[0]/100,raw[1]/100];s.inputAt=now;
    }else s.dir=null;
    return true;
  }
  function handle(c, m, now) {
    if (m.op === 'leave') { end(c,'leave'); return; }
    if (Number.isFinite(c[wait]) && now-c[wait] < 500) return;
    c[wait] = now;
    const s = states.get(c.id);
    if (!s&&!walking(c,now)) return;
    // An explicit challenge bound to the city NPC's fixed patrol post; no direct toggle.
    if (m.op === 'challenge' && !s && m.npc === POST.id && now >= (rejoin.get(c) ?? 0) && inRadius(c,POST,POST.range)) {
      start(c,now,'challenge');
    } else if (m.op === 'strike' && s && now-s.lastAttack >= 1400 && Number.isSafeInteger(m.target) && c.id !== m.target) {
      const other = clients.get(m.target);
      const victim = states.get(m.target);
      if (!other || !victim || now >= s.until || now >= victim.until || now-victim.lastDamage<1000 || !inRadius(s.position,victim.position,5) || !clearContestLine(s.position,victim.position)) return;
      s.lastAttack = now;
      s.strikes = Math.min(3, s.strikes + 1);
      const heat = Math.min(MAX_HEAT, s.strikes >= 3 ? 3 : s.strikes + 1);
      if (heat !== s.heat) {
        s.heat = heat;
        s.guardAt = Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);
        publish(c,s,'heat');
      }
      victim.lastDamage=now;
      hit(victim,18);
      if (!victim.health) end(other,'caught',now); else publish(other,victim,'strike');
    }
  }
  function tick(now) {
    for (const [id,s] of states) {
      const c=clients.get(id);
      if (!c) { states.delete(id); continue; }
      if (now >= s.until || (s.inputAt??s.at)+6500<=now) { end(c, 'clear'); continue; }
      const t=Math.max(0,(now-s.at)/1000);s.at=now;
      if(s.dir&&now-s.inputAt<=800&&(s.dir[0]||s.dir[1])){
        const p=moveContest(s.position,...s.dir,t);
        if(p.x!==s.position.x||p.z!==s.position.z){s.position=p;dirty();}
      }
      if (now < s.guardAt) continue;
      s.guardAt = now+HEAT_INTERVAL[s.heat];
      // Fictional city patrol pulse, not a projectile simulation. Shield is consumed first.
      hit(s,14);
      if (!s.health) end(c,'caught',now); else publish(c,s,'pulse');
    }
  }
  return { handle, tick, input, position:c=>states.get(c.id)?.position, disconnect:id=>states.delete(id),
    roster:()=>[...states].map(([id,s])=>[id,s.health,s.shield,s.until,s.heat,s.position]),
    // Reserved for an authoritative vehicle service. Never reached via a client Wanted message.
    carStolen(c, now) { if (clients.get(c.id)===c && !states.has(c.id) && walking(c,now) && inRadius(c,POST,POST.range) && now >= (rejoin.get(c) ?? 0)) start(c,now,'theft'); }
  };
}
module.exports = {makeWanted,infamousEnabled};
