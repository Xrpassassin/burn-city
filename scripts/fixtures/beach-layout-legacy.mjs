// Test-only frozen legacy renderer calculation, extracted unchanged from the
// exact pre-refactor estate.js for strict coordinate parity on real city inputs.
import * as THREE from 'three';
import {createEstatesCityLakeGeometry,CITY_LAKE_DIMENSIONS} from '/js/estates-city-lake-geometry.mjs';
import {buildBeachAccessRoute} from '/js/beach-traffic-route.mjs';
function lakeFrame(nodes, avoid = []) {
  // pick the emptiest direction: farthest (in angle) from every district tower and gate
  const pts = nodes.filter(n => n.pos && n.pos.length() > 60).map(n => Math.atan2(n.pos.z, n.pos.x)).concat(avoid.map(p => Math.atan2(p.z, p.x)));
  let best = 0, bestD = -1; for (let k = 0; k < 144; k++) { const a = k / 144 * Math.PI * 2 - Math.PI; let d = 9; for (const b of pts) d = Math.min(d, Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI)); const back = window.__lakePref ?? -1.1, off = Math.abs(((a - back + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (off > 0.7) continue; d -= off * 0.15; if (d > bestD) { bestD = d; best = a; } }
  best = window.__lakePref ?? 0.35;
  const maxR = Math.max(0, ...nodes.filter(n => n.pos).map(n => n.pos.length() + (n.w || 6) * 2));
  const dir = new THREE.Vector3(Math.cos(best), 0, Math.sin(best)), side = new THREE.Vector3(-dir.z, 0, dir.x), yaw = Math.atan2(dir.x, dir.z);
  // on-ramp: starts ON the outer ring street of the district that faces the lake, then runs straight out (parallel to dir)
  const hub = nodes.filter(n => n.pos && !n.minor && n.distR).sort((a, b) => b.pos.dot(dir) - a.pos.dot(dir))[0];
  const cityEdge = hub ? hub.pos.clone().setY(0).addScaledVector(dir, hub.distR * 0.98) : dir.clone().multiplyScalar(maxR);
  // organic lake, long across the city->Estates axis: city shore on one side, Estates on the other
  const D = CITY_LAKE_DIMENSIONS.depthRadius, Wd = CITY_LAKE_DIMENSIONS.widthRadius, rho = a => 1 + 0.12 * Math.sin(3 * a + 1.3) + 0.07 * Math.sin(5 * a + 0.4) + 0.035 * Math.sin(9 * a + 2.1);
  const loc = (x, z, c) => { const dx = x - c.x, dz = z - c.z; return [dx * side.x + dz * side.z, dx * dir.x + dz * dir.z]; };
  const inside = (x, z, c, pad = 0) => { const [u, v] = loc(x, z, c), a = Math.atan2(v / D, u / Wd); return Math.hypot(u / (Wd + pad), v / (D + pad)) < rho(a); };
  const blockers = nodes.filter(n => n.pos).map(n => [n.pos.x, n.pos.z, (n.distR || n.w * 2 || 10) + 6]).concat(avoid.map(p => [p.x, p.z, 40]));
  let k0 = 6; for (; k0 < 400; k0 += 4) { const c = cityEdge.clone().addScaledVector(dir, k0 + D); if (!blockers.some(([x, z, r]) => inside(x, z, c, r))) break; }
  // Small additional city-side setback for a public beach arrival / parking strip.
  k0 += 24;
  const lakeC = cityEdge.clone().addScaledVector(dir, k0 + D), nearV = D * rho(-Math.PI / 2), farV = D * rho(Math.PI / 2);
  return { best, maxR, dir, side, yaw, hub, cityEdge, D, Wd, rho, loc, inside, k0, lakeC, nearV, farV };
}

export function legacyBeachLayout({nodes,avoid,colliders}){
  const { best, maxR, dir, side, yaw, hub, cityEdge, D, Wd, rho, loc, inside, k0, lakeC, nearV, farV } = lakeFrame(nodes, avoid);
  // The small city-view island is a visual proxy. The playable community is reached
  // only through the separate Estates entry; its footprint is excluded from water.
  const cityIsland = createEstatesCityLakeGeometry({islandRadiusX:CITY_LAKE_DIMENSIONS.islandRadiusX,islandRadiusZ:CITY_LAKE_DIMENSIONS.islandRadiusZ,waterWidth:20});
  const inCityIsland = (x,z) => {const [u,v]=loc(x,z,lakeC);return cityIsland.isIsland(u,v);};
  const toNear = k0 + D - nearV, toFar = k0 + D + farV, lotC = cityEdge.clone().addScaledVector(dir, toFar + 26 + 65), WW = toFar - toNear, LR = Wd;
  // highway origin: shifted sideways (away from the docks) so it clears the hub district by >= 20 m, then traced back to the nearest ring street
  let HW_OFF = 0, roadO = cityEdge.clone(), hwJoin = null;
  if (hub) { const rings = nodes.filter(n => n.pos && !n.minor && n.distR && n !== hub).flatMap(n => (n.name === 'XRP' ? [40, 62] : [n.distR * 0.98, n.distR * 0.62]).map(r => [n, r]));
    const endA = lotC.clone().sub(cityEdge).dot(dir) - 70, near = cl => cl.r > 0 && Math.hypot(cl.x - hub.pos.x, cl.z - hub.pos.z) < hub.distR * 2.2;
    const clear = (o, z0) => { for (let z = z0; z < endA; z += 2) { const x = o.x + dir.x * z, y = o.z + dir.z * z; if (Math.hypot(x - hub.pos.x, y - hub.pos.z) < hub.distR + 22) return false; for (const cl of colliders) if (cl.r > 0 && Math.hypot(x - cl.x, y - cl.z) < cl.r + (near(cl) ? 22 : 8)) return false; } return true; };
    search: for (let L = hub.distR + 24; L < hub.distR + 120; L += 4) { const o = cityEdge.clone().addScaledVector(side, L);
      for (let b = 0; b <= 90; b += 0.5) { const q = o.clone().addScaledVector(dir, -b); for (const [n, r] of rings) if (Math.abs(Math.hypot(q.x - n.pos.x, q.z - n.pos.z) - r) < 0.6 && clear(o, -b)) { HW_OFF = L; roadO = q; hwJoin = n.name; break search; } } }
    if (!hwJoin) { HW_OFF = hub.distR + 26; roadO = cityEdge.clone().addScaledVector(side, HW_OFF); } }
  // Public beach access on the city bank: a compact car park plus strolling visitors.
  // All placement is derived from lakeFrame; bridge, fishing and estates follow the shifted lake.
  const beachRoadJunction=roadO.clone().addScaledVector(dir,Math.max(12,k0-34));
  let parkOrigin=beachRoadJunction.clone().addScaledVector(side,33);
  const dryBeachPoint=(x,z)=>!inside(x,z,lakeC,0)&&!inCityIsland(x,z);
  const inBeachRect=(p,c,halfW,minZ,maxZ,pad=0)=>{
    const dx=p.x-c.x,dz=p.z-c.z,u=dx*side.x+dz*side.z,v=dx*dir.x+dz*dir.z;
    return Math.hypot(Math.max(0,Math.abs(u)-halfW),Math.max(0,minZ-v,v-maxZ))<pad;
  };
  let beachPlacementFound=false;
  // Keep the parking surface clear of existing city poles/buildings and out of water.
  parkingPlacement:for(const shift of [0,12,-12,24,-24,36,-36])for(const across of [33,-33,45,-45,57,-57,69,-69,81,-81,105,-105,129,-129,153,-153])for(const along of [0,6,12,18,24,30,36,42,-6,-12,-18,-24,-30,-36,-42]){
    const candidateJunction=beachRoadJunction.clone().addScaledVector(dir,shift);
    const candidate=candidateJunction.clone().addScaledVector(side,across).addScaledVector(dir,along);
    const blocked=colliders.some(c=>c.r>0&&(inBeachRect(c,candidate,21,-10.5,10.5,c.r+.75)||inBeachRect(c,candidate,2,2,26,c.r+.75)));
    if(blocked)continue;
    let dry=true;
    for(const x of [-21,-10,0,10,21])for(const z of [-10.5,0,10.5,26]){
      if(!dryBeachPoint(candidate.x+side.x*x+dir.x*z,candidate.z+side.z*x+dir.z*z))dry=false;
    }
    if(!dry)continue;
    const trial=buildBeachAccessRoute({junction:candidateJunction,parking:candidate,dir,side});
    const samples=new THREE.CatmullRomCurve3(trial.map(p=>new THREE.Vector3(p.x,0,p.z)),false,'centripetal').getPoints(36);
    if(samples.some(p=>!dryBeachPoint(p.x,p.z)||colliders.some(c=>c.r>0&&Math.hypot(p.x-c.x,p.z-c.z)<c.r+4.5)))continue;
    parkOrigin=candidate;beachRoadJunction.copy(candidateJunction);beachPlacementFound=true;break parkingPlacement;
  }
  const controls=buildBeachAccessRoute({junction:beachRoadJunction,parking:parkOrigin,dir,side});
  const route=controls.length>1?new THREE.CatmullRomCurve3(controls.map(p=>new THREE.Vector3(p.x,.12,p.z)),false,'centripetal').getPoints(36).map(p=>({x:p.x,z:p.z})):controls;
  return {best,maxR,dir,side,yaw,cityEdge,D,Wd,k0,lakeC,nearV,farV,lotC,roadO,hwJoin,hwOff:HW_OFF,junction:beachRoadJunction,origin:parkOrigin,placementFound:beachPlacementFound,controlPoints:controls,route,isDry:dryBeachPoint};
}
