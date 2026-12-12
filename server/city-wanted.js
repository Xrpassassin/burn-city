'use strict';
const { POST, HEALTH, SHIELD, DURATION, HEAT_INTERVAL, MAX_HEAT } = require('../client/js/city-wanted-rules.mjs');
const inRadius = (a, b, r) => Math.abs(a.y - b.y) < 3 && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r;
const walking = (c, now) => Boolean(c.seen && now - c.posAt <= 6500 && c.md === 'w' && !c.j && !c.sh && Math.abs(c.y) < 4);
const hit = (state, points) => {
  const absorbed = Math.min(state.shield, points);
  state.shield -= absorbed;
  state.health = Math.max(0, state.health - points + absorbed);
};

function makeWanted(clients, emit, dirty) {
  const states = new Map();
  const wait = Symbol('wanted request time');
  function publish(c, state, why) {
    emit({t:'wanted', id:c.id, active:!!state, health:state?.health ?? HEALTH, shield:state?.shield ?? SHIELD, until:state?.until ?? 0, heat:state?.heat ?? 0, why});
    dirty();
  }
  function start(c, now, why) {
    const s = { health:HEALTH, shield:SHIELD, until:now+DURATION, heat:1, strikes:0, guardAt:now+HEAT_INTERVAL[1], lastAttack:now };
    states.set(c.id,s);
    publish(c,s,why);
  }
  function end(c, why) {
    if (states.delete(c.id)) publish(c,null,why);
  }
  function handle(c, m, now) {
    if (m.op === 'leave') { end(c,'leave'); return; }
    if (Number.isFinite(c[wait]) && now-c[wait] < 500) return;
    c[wait] = now;
    const s = states.get(c.id);
    if (!walking(c,now)) return;
    // An explicit challenge bound to the city NPC's fixed patrol post; no direct toggle.
    if (m.op === 'challenge' && !s && m.npc === POST.id && inRadius(c,POST,POST.range)) {
      start(c,now,'challenge');
    } else if (m.op === 'strike' && s && now-s.lastAttack >= 1400 && Number.isSafeInteger(m.target) && c.id !== m.target) {
      const other = clients.get(m.target);
      const victim = states.get(m.target);
      if (!other || !victim || now >= s.until || now >= victim.until || !walking(other,now) || !inRadius(c,other,5)) return;
      s.lastAttack = now;
      s.strikes = Math.min(3, s.strikes + 1);
      const heat = Math.min(MAX_HEAT, s.strikes >= 3 ? 3 : s.strikes + 1);
      if (heat !== s.heat) {
        s.heat = heat;
        s.guardAt = Math.min(s.guardAt,now+HEAT_INTERVAL[heat]);
        publish(c,s,'heat');
      }
      hit(victim,18);
      if (!victim.health) end(other,'caught'); else publish(other,victim,'strike');
    }
  }
  function tick(now) {
    for (const [id,s] of states) {
      const c=clients.get(id);
      if (!c) { states.delete(id); continue; }
      if (now >= s.until || !walking(c, now)) { end(c, 'clear'); continue; }
      if (now < s.guardAt) continue;
      s.guardAt = now+HEAT_INTERVAL[s.heat];
      // Fictional city patrol pulse, not a projectile simulation. Shield is consumed first.
      hit(s,14);
      if (!s.health) end(c,'caught'); else publish(c,s,'pulse');
    }
  }
  return { handle, tick, disconnect:id=>states.delete(id),
    roster:()=>[...states].map(([id,s])=>[id,s.health,s.shield,s.until,s.heat]),
    // Reserved for an authoritative vehicle service. Never reached via a client Wanted message.
    carStolen(c, now) { if (clients.get(c.id)===c && !states.has(c.id) && walking(c,now)) start(c,now,'theft'); }
  };
}
module.exports = {makeWanted};
