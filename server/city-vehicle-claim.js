'use strict';
const { CITY_CURB_FLEET, nearCityVehicle } = require('../client/js/city-curb-fleet.mjs');
const { seatDriverStepDirection, SHARED_SEAT_MS } = require('../client/js/city-seat-handoff.mjs');

const ENTER_MS = 1300, INITIAL_EXPIRE_MS = 7000, EXPIRE_MS = 3500, PARK_MS = 45000;
const angle = n => Math.atan2(Math.sin(n), Math.cos(n));
const quantize = n => Math.round(n * 100) / 100;
const finite = n => typeof n === 'number' && Number.isFinite(n);

function makeCityVehicles({ mark, startWanted, bays = CITY_CURB_FLEET }) {
  const cars = new Map(bays.map(b => [b.id, { bay:b, x:b.x, z:b.z, yaw:b.yaw }]));
  const drivers = new Map();
  const resolve = c => drivers.get(c.id);
  const release = (id, now, reset = false) => {
    const v = drivers.get(id);
    if (!v) return false;
    drivers.delete(id);
    v.driver = null;
    v.handoff = null;
    v.resetAt = reset ? now : now + PARK_MS;
    mark();
    return true;
  };
  function claim(c, id, now, origin, activeOnly = false) {
    const v = typeof id === 'string' ? cars.get(id) : undefined;
    if (!v || v.driver || resolve(c) || !nearCityVehicle(origin, v)
        || c.b || c.j || c.sh || c.md!=='w' || !c.seen || now - c.posAt > 1800) return false;
    if (!startWanted(c, now, activeOnly)) return false;
    drivers.set(c.id, v);
    v.driver = c.id;
    v.claimedAt = v.last = now;
    v.resetAt = Infinity;
    // Presentation receipt only: record the existing NPC's original bay
    // and the authored exit-side cue after the real successful grant.
    if(v.bay.occupied&&!v.vacated){
      const along=(origin.x-v.x)*Math.sin(v.yaw)+(origin.z-v.z)*Math.cos(v.yaw);
      v.handoff={at:now,dir:seatDriverStepDirection(v.bay.type,along),x:v.x,z:v.z,yaw:v.yaw};
    }
    v.vacated = true;
    mark();
    return true;
  }
  function move(c, update, now, accept=()=>true) {
    const v = resolve(c);
    if (!v || !Array.isArray(update) || update.length !== 3) return null;
    const [x,z,yaw] = update;
    if (![x,z,yaw].every(finite) || Math.abs(x)>900 || Math.abs(z)>900
        || now < v.claimedAt + ENTER_MS) return null;
    const dt = Math.max(0, Math.min(.65, (now-v.last)/1000));
    const reach = (v.bay.max + .5) * dt + .35;
    if (Math.hypot(x-v.x,z-v.z) > reach ||
        Math.abs(angle(yaw-v.yaw)) > 2.6 * dt + .2) return null;
    const clean={x:quantize(x),z:quantize(z),yaw:quantize(angle(yaw))};
    if(!accept(clean))return null;
    Object.assign(v,clean,{last:now});
    mark();
    return v;
  }
  function tick(now) {
    for (const v of cars.values()) {
      if(v.handoff&&now-v.handoff.at>=SHARED_SEAT_MS){v.handoff=null;mark();}
      if (v.driver && now - v.last > (v.last===v.claimedAt?INITIAL_EXPIRE_MS:EXPIRE_MS)) release(v.driver, now);
      if (!v.driver && v.resetAt <= now) {
        v.resetAt=Infinity; v.x=v.bay.x; v.z=v.bay.z; v.yaw=v.bay.yaw; v.vacated=false;
        mark();
      }
    }
  }
  return { claim, move, release, tick, driver:id=>drivers.get(id),
    snapshot:(now=Date.now())=>[...cars.values()].filter(v=>v.driver||v.vacated)
      .map(v=>{
        const h=v.handoff,age=h&&now-h.at;
        return [v.bay.id,v.driver||0,v.x,v.z,v.yaw,v.vacated?1:0,
          ...(h&&v.driver&&age>=0&&age<SHARED_SEAT_MS?[[h.at,age,h.dir,h.x,h.z,h.yaw]]:[])];
      }) };
}
module.exports={makeCityVehicles};
