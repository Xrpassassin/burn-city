// Original game streets: short local links between two collectors.
// Reference principles: FHWA functional hierarchy and NACTO compact crossings.
// Layout computed at boot only so both the road renderer and traffic share the same geometry.
import { distToStreet } from './traffic-core.mjs';

const at = (r, angle) => ({ x: r.c.x + Math.cos(angle) * r.r, z: r.c.z + Math.sin(angle) * r.r });
const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const turn = 2 * Math.PI;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export function plazaStreetLinks({ inner, outer, streets, colliders = [], plaza, park }) {
  if (!finite(inner?.c) || !finite(outer?.c) || !Number.isFinite(inner.r) ||
      !Number.isFinite(outer.r) || inner.r < 20 || outer.r - inner.r < 20 ||
      distance(inner.c,outer.c) > .01 || !Array.isArray(streets)) return [];
  const others = streets.filter(s => s !== inner && s !== outer);
  const rows = [];
  // Five degree candidates keep stable sightlines, but can shift to preserve gaps.
  for (let i=0;i<72;i++) {
    const angle = i * turn / 72;
    const a=at(inner,angle), b=at(outer,angle);
    let safe=true, clearance=24;
    for (let f=0;f<=12;f++) {
      const p={ x:a.x+(b.x-a.x)*f/12,z:a.z+(b.z-a.z)*f/12 };
      if ((finite(plaza) && distance(plaza,p) < 14) ||
          (finite(park) && Math.abs(park.x-p.x)<park.hx+6 && Math.abs(park.z-p.z)<park.hz+6) ||
          colliders.some(o=>finite(o) && o.r>0 && distance(o,p)<o.r+6)) { safe=false; break; }
      for (const road of others) clearance=Math.min(clearance,distToStreet(road,p.x,p.z));
      if (clearance < 17) { safe=false; break; }
    }
    if (safe) rows.push({angle,a,b,score:clearance - 2 * Math.abs(Math.sin(angle * 2))});
  }
  rows.sort((a,b) => b.score-a.score || a.angle-b.angle);
  const first=rows[0];
  if (!first) return [];
  const second=rows.find(r => Math.cos(r.angle-first.angle) < -.35);
  return (second?[first,second]:[first]).map(({a,b})=>({type:'line',kind:'quarter',tag:'plaza-access',a,b}));
}
