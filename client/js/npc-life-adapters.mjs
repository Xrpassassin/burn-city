// Common adapters for actors with scripted jobs: jobs retain their authored constraints.
import { npcLife, npcObserve, npcGreeting, walkNpc, pumpNpcRoutes, cityNpcNavigation } from './npc-life.mjs';
const occupied = new Set();
export function pooledNpc(kind) {
  let i=0;while(occupied.has(kind+':'+i))i++;
  const id='event-'+kind+':'+i;occupied.add(kind+':'+i);
  return { id, mind:npcLife(id,{role:kind}), release(){occupied.delete(kind+':'+i);} };
}
export function attachJobNpc(id,role,name,place) {
  const mind=npcLife(id,{role,name});if(mind&&place)mind.post=place;return mind;
}
export function jobGreeting(mind,place){return npcGreeting(mind,place);}
export function jobEvent(mind,kind,place,other){return npcObserve(mind,kind,place,other);}
export function routeJobNpc(actor,target,dt,speed,now=performance.now()) {
  pumpNpcRoutes(now);
  if(actor.navigation&&['blocked','unreachable'].includes(actor.navigation.status))npcObserve(actor.mind,'blocked',actor.mind?.post||'incident-route');
  return walkNpc(actor,target,dt,speed*(actor.mind?.mood==='wary'?.9:1),now);
}
export { cityNpcNavigation };
