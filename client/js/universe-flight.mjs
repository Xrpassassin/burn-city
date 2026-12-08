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
export async function loadLandingBodies(fetcher = fetch) {
 try {
  const res = await fetcher('/api/universe/routes', {cache:'no-store', signal:AbortSignal.timeout(2200)});
  if(!res.ok)return [];
  const data=await res.json();
  return Array.isArray(data?.landingCities)?landingBodies.filter(b=>data.landingCities.includes(b.city)):[];
 } catch { return []; }
}
export function departureFrom(body) {
 return {x:body.x, y:body.y+130, z:body.z+body.radius+190};
}
