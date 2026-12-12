// Original game streets: short local links between two collectors.
// Reference principles: FHWA functional hierarchy and NACTO compact crossings.
// Layout computed at boot only so both the road renderer and traffic share the same geometry.
import { distToStreet, findJunctions } from './traffic-core.mjs';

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

// Reuse the same geometric junction finder used by traffic. No per-frame work.
const joined = (roads, junctions) => {
  const parent = roads.map((_,i)=>i);
  const root = i => { while(parent[i]!==i)i=parent[i];return i; };
  for(const {s} of junctions)for(const i of s.slice(1))parent[root(i)]=root(s[0]);
  return roads.map((_,i)=>root(i));
};
const keepOut = (a,b,colliders,park,isWet) => {
  const steps=Math.ceil(distance(a,b)/2);
  for(let i=0;i<=steps;i++){
    const x=a.x+(b.x-a.x)*i/steps,z=a.z+(b.z-a.z)*i/steps;
    if(isWet(x,z,5.8) || (finite(park)&&Math.abs(x-park.x)<park.hx+6&&Math.abs(z-park.z)<park.hz+6) ||
       colliders.some(c=>finite(c)&&c.r>0&&Math.hypot(x-c.x,z-c.z)<c.r+5.8))return false;
  }
  return true;
};

export function connectedStreetPreview({streets, hub, airport, colliders=[], park, isWet=()=>false}) {
  if(!Array.isArray(streets)||!finite(hub)||!streets.length)return [];
  const roads=[...streets],extra=[], jp=findJunctions(roads);
  const labels=joined(roads,jp);
  const main=roads.findIndex(r=>r.type==='ring'&&distance(r.c,hub)<.01&&r.r>=60);
  if(main<0)return [];
  const trunk=labels[main];
  for(const [i,inner] of streets.entries()){
    if(inner.type!=='ring'||labels[i]===trunk)continue;
    const candidates=streets.filter((s,j)=>s.type==='ring'&&labels[j]===trunk&&distance(s.c,inner.c)<.01&&s.r-inner.r>=10);
    const outer=candidates.sort((a,b)=>a.r-b.r)[0];
    if(!outer)continue;
    const unrelated=roads.filter(r=>r!==inner&&r!==outer);
    let best=null;
    for(let n=0;n<72;n++){
      const angle=n*turn/72,a=at(inner,angle),b=at(outer,angle);
      const clearance=Math.min(30,...unrelated.flatMap(r=>[distToStreet(r,a.x,a.z),distToStreet(r,b.x,b.z)]),
        ...jp.filter(j=>j.s.includes(streets.indexOf(outer))).map(j=>distance(j,b)));
      if(clearance<13||(best&&clearance<=best.clearance)||!keepOut(a,b,colliders,park,isWet))continue;
      const link={type:'line',kind:'quarter',tag:'district-access',a,b};
      const mouths=findJunctions([inner,outer,...unrelated,link]).filter(j=>j.s.includes(unrelated.length+2));
      if(mouths.length!==2||mouths.some(j=>j.s.length!==2))continue;
      best={clearance,link};
    }
    if(best){extra.push(best.link);roads.push(best.link);}
  }

  // Join the airport's existing entrance on its own centerline, leaving its
  // terminal loop and pickup traffic untouched. Only use a proven connected ring.
  if(finite(airport)){
    const runwaySide = airport.z < hub.z;
    const sign=runwaySide?-1:1;
    const rows=streets.map((r,j)=>{
      if(r.type!=='ring'||labels[j]!==trunk)return null;
      const offset=airport.x-r.c.x;
      if(Math.abs(offset)>r.r*.32)return null; // radial-like junction for a real curb mouth
      const b={x:airport.x,z:r.c.z+sign*Math.sqrt(r.r*r.r-offset*offset)};
      const gap=(airport.z-b.z)*sign;
      return gap>=24&&gap<=260?{b,r,gap}:null;
    }).filter(Boolean).sort((a,b)=>a.gap-b.gap);
    for(const {b,r} of rows){
      const a={...airport};
      if(!keepOut(a,b,colliders,park,isWet))continue;
      const link={type:'line',kind:'line',tag:'airport-approach',a,b};
      const mouths=findJunctions([...roads,link]).filter(j=>j.s.includes(roads.length));
      if(mouths.length===1&&mouths[0].s.length===2&&mouths[0].s.includes(roads.indexOf(r))){
        extra.push(link);
        break;
      }
    }
  }
  return extra;
}
