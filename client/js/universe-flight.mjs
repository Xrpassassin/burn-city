// Web-only pilot destinations. Do not move the saved "burn" system or existing bodies.
import { civilization } from './universe-catalog.mjs';
const slots = [
 ['solana', -4300, 920, -3240, 350],
 ['sui', 4250, -100, -2380, 410],
];
export const landingBodies = Object.freeze(slots.map(([city, x, y, z, radius]) => {
 const c = civilization(city);
 return Object.freeze({id:c.destinationId, city, name:c.planet, kind:'civilization', color:c.color,
  x,y,z,radius,margin:60,prompt:490,action:'land-city',label:'Land on '+c.planet+' · '+c.label});
}));
// Slow phones and loaded CI runners can abort the first routes fetch; an aborted or malformed
// answer used to drop every landable planet for the whole session. Retry those (not a
// well-formed answer, which is the server's real decision) with longer timeouts and backoff.
const ROUTE_TIMEOUTS = [2200, 4000, 6000], ROUTE_BACKOFF = [400, 1200];
const wait = ms => new Promise(r => setTimeout(r, ms));
export async function loadLandingBodies(fetcher = fetch, {retries = 2, sleep = wait} = {}) {
 for (let i = 0; ; i++) {
  try {
   const res = await fetcher('/api/universe/routes', {cache:'no-store', signal:AbortSignal.timeout(ROUTE_TIMEOUTS[Math.min(i, ROUTE_TIMEOUTS.length-1)])});
   if (res?.ok) {
    const data = await res.json();
    if (Array.isArray(data?.landingCities)) return landingBodies.filter(b=>data.landingCities.includes(b.city));
   } else if (res && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) return [];
  } catch {}
  if (i >= retries) return [];
  await sleep(ROUTE_BACKOFF[Math.min(i, ROUTE_BACKOFF.length-1)]);
 }
}
export function departureFrom(body) {
 return {x:body.x, y:body.y+130, z:body.z+body.radius+190};
}

// Only an explicitly identified civilization can depart from a body. In the
// original XRPL city __planetCity is absent, as is .city on ordinary bodies.
export function departureBody(bodies, city) {
 return typeof city === 'string' && city.length > 0
  ? bodies.find(b => b.city === city) || null
  : null;
}
