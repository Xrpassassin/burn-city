// Burn City Estates: lake + shoreline, highway + bridge with instanced car lights, and a fenced "COMING SOON" construction lot.
// Performance-minded procedural architecture: merged geometry and one shader water surface; no external model or texture downloads.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createEstatesCityLakeGeometry, CITY_LAKE_DIMENSIONS } from './estates-city-lake-geometry.mjs';
import {buildBeachAccessRoute,followBeachRoute,beachTrafficAdvance} from './beach-traffic-route.mjs';
import {beachVisitState} from './beach-visit-cycle.mjs';
import {createBeachVisitorWorld} from './beach-visitor-life.mjs';
import {loadStreetFleetData} from './traffic-art.mjs';
import {emberBeachFleetEnabled,beachFleetSlots,buildBeachFleetGeometry} from './beach-fleet-art.mjs';
import {emberShoreEnabled,colorShoreBand} from './beach-shore-art.mjs';
import {beachParkingEnabled,beachParkingLocal,beachParkingPlan,safeBeachWalkEnd,approachMarkOutsideLot} from './beach-parking-plan.mjs';
import {beachPaversEnabled,makeBeachPaverMap,projectBeachPaverUV} from './beach-paver-art.mjs';
import {beachWayfindingEnabled,makeBeachWayfinding} from './beach-wayfinding.mjs';
const box = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); return g.translate(x, y, z); };
// lake frame: depends only on the district nodes (+ avoid points), so the city layout can test it before the Estates are built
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
export function estateLake(nodes, avoid = []) { const f = lakeFrame(nodes, avoid); return (x, z, pad = 0) => f.inside(x, z, f.lakeC, pad); }
export function buildEstate({ S, U, pick, anim, nodes, low, avoid = [], colliders = [], streetMat = null, STRIP = null, cityGround = null, emberWater = false }) {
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
  const G = new THREE.Group(); S.add(G);
  // Public beach access on the city bank: a compact car park plus strolling visitors.
  // All placement is derived from lakeFrame; bridge, fishing and estates follow the shifted lake.
  const beachPark=new THREE.Group();beachPark.name='city-beach-parking';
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
  beachPark.position.copy(parkOrigin);beachPark.rotation.y=yaw;
  G.add(beachPark);
  const beachQuery=new URLSearchParams(globalThis.location?.search||'');
  const beachFleetArt=emberBeachFleetEnabled(beachQuery,window.__cityScene);
  const parkingPreview=beachPlacementFound&&beachParkingEnabled(beachQuery,window.__cityScene);
  const walkEnd=parkingPreview?safeBeachWalkEnd((x,z)=>{
    const p=parkOrigin.clone().addScaledVector(side,x).addScaledVector(dir,z);
    return dryBeachPoint(p.x,p.z)&&!colliders.some(c=>c.r>0&&Math.hypot(p.x-c.x,p.z-c.z)<c.r+.75);
  }):26;
  const localBeach=p=>beachParkingLocal(p,parkOrigin,dir,side);
  // Muted tarmac and painted lane ends instead of glowing lines in this preview.
  const AsphaltMaterial=parkingPreview?THREE.MeshBasicMaterial:THREE.MeshLambertMaterial;
  const asphalt=new AsphaltMaterial({color:parkingPreview?0x383d41:beachFleetArt?0x4c5052:0x36383a,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),stripe=new THREE.MeshBasicMaterial({color:beachFleetArt?0x949187:0xd9d4bd,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5});
  const walkway=new THREE.MeshLambertMaterial({color:0xafa287,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),carPaint=[0x36546b,0x9b4638,0xb9b9ad,0x526656].map(color=>new THREE.MeshLambertMaterial({color}));
  // Follow the same route that the animated arrival car uses. A broad tapered
  // entrance avoids a disconnected asphalt strip or a sharp 90-degree corner.
  const beachArrivalRoute=buildBeachAccessRoute({junction:beachRoadJunction,parking:parkOrigin,dir,side});
  let beachDrivePath=beachArrivalRoute;
  if(beachArrivalRoute.length>1){
    const roadPts=beachArrivalRoute.map(p=>new THREE.Vector3(p.x,.12,p.z));
    const curve=new THREE.CatmullRomCurve3(roadPts,false,'centripetal');
    const roadShape=new THREE.BufferGeometry(),verts=[],inds=[],steps=36;
    beachDrivePath=curve.getPoints(steps).map(p=>({x:p.x,z:p.z}));
    for(let i=0;i<=steps;i++){
      const t=i/steps,p=curve.getPoint(t),d=curve.getTangent(t).normalize();
      const sideways=new THREE.Vector3(-d.z,0,d.x),width=3.7;
      verts.push(p.x+sideways.x*width,.11,p.z+sideways.z*width,p.x-sideways.x*width,.11,p.z-sideways.z*width);
      if(i<steps){const k=i*2;inds.push(k,k+1,k+2,k+1,k+3,k+2)}
    }
    roadShape.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));roadShape.setIndex(inds);
    roadShape.computeVertexNormals();
    const accessMat=asphalt.clone();accessMat.side=THREE.DoubleSide;
    const access=new THREE.Mesh(roadShape,accessMat);G.add(access);
    // A subtle centreline makes the approach readable against dark terrain without adding traffic physics.
    const centerline=new THREE.BufferGeometry(),markVerts=[],markIndices=[];
    for(let i=2;i<steps-2;i+=5){
      const t0=i/steps,t1=Math.min((i+2)/steps,1),p0=curve.getPoint(t0),p1=curve.getPoint(t1);
      if(parkingPreview&&!approachMarkOutsideLot(localBeach(p0),localBeach(p1)))continue;
      const tangent=curve.getTangent((t0+t1)/2).normalize();
      const normal=new THREE.Vector3(-tangent.z,0,tangent.x).multiplyScalar(.085);
      const k=markVerts.length/3;
      for(const p of [p0,p1]){markVerts.push(p.x+normal.x,.125,p.z+normal.z,p.x-normal.x,.125,p.z-normal.z);}
      markIndices.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    centerline.setAttribute('position',new THREE.Float32BufferAttribute(markVerts,3));
    centerline.setIndex(markIndices);
    const markings=new THREE.Mesh(centerline,stripe.clone());markings.material.side=THREE.DoubleSide;G.add(markings);
  }
  const inBeach=(x,z,pad=0)=>{
    const point={x,z},margin=Math.max(.01,pad);
    if(inBeachRect(point,parkOrigin,21,-10.5,10.5,margin)||inBeachRect(point,parkOrigin,2,2,walkEnd,margin))return true;
    for(let i=1;i<beachDrivePath.length;i++){
      const a=beachDrivePath[i-1],b=beachDrivePath[i],dx=b.x-a.x,dz=b.z-a.z;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
      if(Math.hypot(x-a.x-dx*t,z-a.z-dz*t)<3.7+margin)return true;
    }
    return false;
  };
  // Visually join the access curve to the parking surface with a flush entrance apron.
  const apron=new THREE.Mesh(new THREE.BoxGeometry(12,.075,12),asphalt);
  // The curve terminates at the parking center. Match the apron to that endpoint.
  apron.position.set(0,.105,0);beachPark.add(apron);
  // Keep a clear pedestrian boundary: cars stop at painted parking-end bars.
  if(!parkingPreview)for(let i=0;i<6;i++){
    const x=(i-2.5)*6.2;
    const stopBar=new THREE.Mesh(new THREE.BoxGeometry(4.6,.018,.16),stripe);
    stopBar.position.set(x,.106,1.25);beachPark.add(stopBar);
  }
  const parkingSlab=new THREE.Mesh(new THREE.BoxGeometry(42,.12,21),asphalt);parkingSlab.position.set(0,.02,0);beachPark.add(parkingSlab);
  let paverMaterial=null;
  if(parkingPreview){
    const plan=beachParkingPlan(localBeach(beachRoadJunction).x,walkEnd);
    const materials={
      paint:new THREE.MeshBasicMaterial({color:0xa9aaa3,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}),
      hatch:new THREE.MeshBasicMaterial({color:0x918365,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}),
      lane:new THREE.MeshBasicMaterial({color:0x858781,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}),
      walk:new THREE.MeshBasicMaterial({color:0x6e7373,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}),
      curb:new THREE.MeshBasicMaterial({color:0x7e8181,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}),
    };
    if(beachPaversEnabled(beachQuery,window.__cityScene,parkingPreview)){
      paverMaterial=materials.walk;paverMaterial.map=makeBeachPaverMap(THREE);
    }
    // Keep all new shapes in the existing stationary mesh batching pass.
    for(const m of plan.marks){
      const solid=m.kind==='walk'||m.kind==='curb';
      const h=solid?.07:.012,y=solid?.115:.138;
      const geometry=box(m.w,h,m.d,m.x,y,m.z,m.rotation);
      if(paverMaterial&&m.kind==='walk')projectBeachPaverUV(geometry);
      const mesh=new THREE.Mesh(geometry,materials[m.kind]);
      beachPark.add(mesh);
    }
  }else{
    const path=new THREE.Mesh(new THREE.BoxGeometry(4,.10,24),walkway);path.position.set(0,.065,14);beachPark.add(path);
  }
  for(let i=0;i<6;i++){
    const x=(i-2.5)*6.2;
    if(!parkingPreview){const line=new THREE.Mesh(new THREE.BoxGeometry(.12,.025,9),stripe);line.position.set(x-2.9,.10,-4);beachPark.add(line);}
    if(i===2)continue; // open parking bay
    const car=new THREE.Group();car.position.set(x,.16,-4);
    const body=new THREE.Mesh(new THREE.BoxGeometry(2.5,.65,4.4),carPaint[i%carPaint.length]);body.position.y=.5;car.add(body);
    const cab=new THREE.Mesh(new THREE.BoxGeometry(2.05,.6,2.15),carPaint[i%carPaint.length]);cab.position.set(0,1.08,-.2);car.add(cab);
    beachPark.add(car);
  }
  // Batch stationary beach geometry by material to keep mobile draw calls bounded.
  beachPark.updateMatrixWorld(true);
  const beachInverse=beachPark.matrixWorld.clone().invert(),beachBatches=new Map();
  beachPark.traverse(object=>{
    if(!object.isMesh)return;
    const geometry=object.geometry.clone().applyMatrix4(beachInverse.clone().multiply(object.matrixWorld));
    if(!beachBatches.has(object.material))beachBatches.set(object.material,[]);
    beachBatches.get(object.material).push(geometry);
    object.geometry.dispose();
  });
  beachPark.clear();
  const parkedBlocks=[];
  for(const [material,parts] of beachBatches){
    const mesh=new THREE.Mesh(mergeGeometries(parts),material);beachPark.add(mesh);
    if(material===paverMaterial)mesh.name='beach-pavers-preview';
    if(carPaint.includes(material))parkedBlocks.push(mesh);
    parts.forEach(geometry=>geometry.dispose());
  }
  if(beachWayfindingEnabled(beachQuery,window.__cityScene,parkingPreview)){
    const sign=makeBeachWayfinding(THREE,walkEnd);if(sign)beachPark.add(sign);
  }
  let arrivingCar=null;
  // A lightweight visitor vehicle follows the road-to-parking route instead of teleporting.
  // Decorative traffic only: does not interact with city traffic authority.
  if(!low&&beachArrivalRoute.length&&Array.isArray(anim)){
    arrivingCar=new THREE.Group();
    const body=new THREE.Mesh(new THREE.BoxGeometry(2.2,.65,4),carPaint[0]);body.position.y=.48;arrivingCar.add(body);
    const roof=new THREE.Mesh(new THREE.BoxGeometry(1.9,.55,2),carPaint[0]);roof.position.set(0,1,-.2);arrivingCar.add(roof);
    G.add(arrivingCar);
    anim.push(t=>{const state=beachVisitState(t);if(!state)return;
      const p=followBeachRoute(beachDrivePath,state.progress);
      if(p){arrivingCar.position.set(p.x,.17,p.z);arrivingCar.rotation.y=p.yaw+(state.stage==='depart'?Math.PI:0);}
    });
  }
  // Keep the old authored display cars as fallback until every mesh is built.
  // Reuse the exact existing fleet asset request, paint palette and coordinates.
  // These are scenery/visitor cars, not player-selectable street vehicles.
  if(beachFleetArt&&beachPlacementFound)void loadStreetFleetData().then(parts=>{
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.53,metalness:.31});
    const painted=beachFleetSlots().map(slot=>buildBeachFleetGeometry(THREE,parts[slot.type],carPaint[slot.paintIndex].color)
      .translate(slot.x,.085,slot.z));
    const merged=mergeGeometries(painted);painted.forEach(g=>g.dispose());
    if(!merged)throw Error('Beach fleet geometry unavailable');
    const fleet=new THREE.Mesh(merged,material);fleet.name='beach-fleet-preview';
    const arriving=arrivingCar?new THREE.Mesh(buildBeachFleetGeometry(THREE,parts[0],carPaint[0].color,{maxWidth:2.2,maxHeight:1.275,maxDepth:4}),material):null;
    // New geometry is complete before disposal of any fallback, no simulation/route changes.
    beachPark.add(fleet);
    parkedBlocks.forEach(mesh=>{beachPark.remove(mesh);mesh.geometry.dispose();});
    if(arriving){arriving.name='beach-arrival-preview';for(const mesh of arrivingCar.children.slice()){arrivingCar.remove(mesh);mesh.geometry.dispose();}arrivingCar.add(arriving);}
  }).catch(()=>{}); // fallback remains on missing or malformed assets
  // Visitors are drawn only by the shared city citizen LOD pool. Keep the
  // parking geometry anonymous and hand the actual dry walkway to that pool.
  // Match the visitor car's actual animation clock, not a shader uniform.
  // Both visitors and car pause when the city animation loop pauses.
  let visitorClock=0;
  if(beachPlacementFound&&Array.isArray(anim))anim.push(t=>{visitorClock=t;});
  const visitorWorld=beachPlacementFound?createBeachVisitorWorld({origin:parkOrigin,dir,side,isDry:dryBeachPoint,colliders,clock:()=>visitorClock}):null;

  // ---------- lake: animated shader, fake shimmer + streaks of city light ----------
  // tower reflections: the NT towers that matter most from the lake, as vertical glowing columns the reflected ray can hit (no reflection render pass)
  const NT = low ? 0 : 10, NR = 8, NF = 6, V4 = () => new THREE.Vector4(0, 0, -99, 0);
  const TW = Array.from({ length: Math.max(1, NT) }, V4), TC = Array.from({ length: Math.max(1, NT) }, () => new THREE.Color(0, 0, 0)), RP = Array.from({ length: NR }, () => new THREE.Vector4(0, 0, -99, 0)), FS = Array.from({ length: NF }, () => new THREE.Vector4(0, 0, 0, 0));
  const water = new THREE.ShaderMaterial({ fog: true, transparent: true, depthWrite: false, defines: { NT, NR, NF, ...(emberWater ? { EMBER_WATER: '' } : {}) }, uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), t: U.t, day: U.day, wet: U.wet, storm: U.storm || { value: 0 }, emberGrade: U.emberVista || { value: 0 }, sunD: U.sunD || { value: new THREE.Vector3(.55,.3,-.78).normalize() }, cdir: { value: new THREE.Vector2(-dir.x, -dir.z) }, lc: { value: new THREE.Vector2(lakeC.x, lakeC.z) }, ls: { value: new THREE.Vector2(side.x, side.z) }, ld: { value: new THREE.Vector2(dir.x, dir.z) },
      tw: { value: TW }, tcl: { value: TC }, rp: { value: RP }, fs: { value: FS }, mdir: { value: new THREE.Vector3(-300, 400, -500).normalize() } },
    vertexShader: `varying vec3 vW;
#include <fog_pars_vertex>
void main(){ vec4 mvPosition=modelViewMatrix*vec4(position,1.); vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform float t,day,wet,storm,emberGrade; uniform vec2 cdir,lc,ls,ld; uniform vec3 mdir,sunD; uniform vec4 rp[NR]; uniform vec4 fs[NF];
#if NT>0
uniform vec4 tw[NT]; uniform vec3 tcl[NT];
#endif
varying vec3 vW;
#include <fog_pars_fragment>
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec2 wv(vec2 d,float k,float a,float s,vec2 p){return d*k*a*cos(dot(d,p)*k+t*s);}
void main(){ vec2 q=vW.xz-lc; float uu=dot(q,ls)/${Wd.toFixed(1)}, vv=dot(q,ld)/${D.toFixed(1)}, aa=atan(vv,uu); float r=length(vec2(uu,vv))/(1.+.12*sin(3.*aa+1.3)+.07*sin(5.*aa+.4)+.035*sin(9.*aa+2.1)); vec2 p=vW.xz*.08;
  // Ground footprint of a screen pixel. At grazing angles the short waves and
  // pinprick glints cover less than a pixel and otherwise crawl as the camera moves.
  float pixel=max(length(dFdx(vW.xz)),length(dFdy(vW.xz)));
  float detail=1.-smoothstep(.35,2.2,pixel);
  float broad=1.-smoothstep(1.1,5.5,pixel);
  float w=mix(.5,n(p+vec2(t*.25,t*.18))*.6+n(p*2.3-vec2(t*.4,-t*.3))*.4,broad);
  // surface slope: a few travelling waves (choppier in storms) + ripple rings from casts, bites, splashes and boat wakes + rain
  float ch=1.+storm*1.6+wet*.5; vec2 P=vW.xz, g=vec2(0);
  g+=(wv(normalize(vec2(1.,.35)),.55,.05*ch,1.3,P)+wv(normalize(vec2(-.4,1.)),.9,.03*ch,1.9,P))*broad;
  g+=(wv(normalize(vec2(.8,-.6)),1.7,.014*ch,2.7,P)+wv(normalize(vec2(-.9,-.2)),3.1,.007*ch,3.6,P))*detail;
  g+=(vec2(n(p*3.+t*.5),n(p*3.+vec2(5.2,1.3)-t*.45))-.5)*.08*ch*detail;
  for(int i=0;i<NR;i++){ vec2 d=P-rp[i].xy; float rr=length(d), age=t-rp[i].z; if(age<0.||age>4.5) continue; float ph=rr-age*3.2; float env=exp(-ph*ph*.8)*exp(-age*.75)*rp[i].w; g+=d/max(rr,.05)*sin(ph*5.)*env*.9*detail; }
  if(wet>.02){ vec2 gg=P*.45, ci=floor(gg), cf=fract(gg)-.5-(vec2(h(ci+3.1),h(ci+7.7))-.5)*.5; float ph=fract(t*1.1+h(ci)), d=length(cf); g+=cf/max(d,.01)*sin((d-ph*.45)*45.)*exp(-ph*4.)*(1.-smoothstep(0.,.12,abs(d-ph*.45)))*wet*.5*detail; }
  vec3 N=normalize(vec3(-g.x,1.,-g.y)), V=normalize(vW-cameraPosition), R=reflect(V,N); R.y=abs(R.y)+.02;
  float fr=.03+.97*pow(1.-max(dot(-V,N),0.),5.);
  vec3 deep=mix(vec3(.04,.2,.36),vec3(.1,.4,.6),day);
  #ifdef EMBER_WATER
  // Dark blue water body at twilight, vivid enough to distinguish it from
  // the pavement. Same waves, fish masks, reflection rays and shoreline.
  deep=mix(deep,vec3(.045,.145,.245),emberGrade);
  #endif
  vec3 col=(deep+vec3(.04,.12,.16)*w)*mix(.42,.72,day);
  // fish shadows under the surface (driven by the fishing game)
  for(int i=0;i<NF;i++){ if(fs[i].w<=0.) continue; vec2 d=P-fs[i].xy; float c=cos(fs[i].z),s=sin(fs[i].z); vec2 l=vec2(c*d.x+s*d.y,-s*d.x+c*d.y)/fs[i].w; float b=length(vec2(l.x*1.,l.y*2.6)); col*=1.-.55*(1.-smoothstep(.35,1.,b))*(1.-fr); }
  float across=dot(vW.xz,vec2(-cdir.y,cdir.x));
  vec3 lights=vec3(1.,.55,.2)*pow(max(0.,sin(across*.35+w*3.)),18.)*smoothstep(.2,1.,w)*.4 + vec3(.3,.6,1.)*pow(max(0.,sin(across*.21+1.7+w*2.)),24.)*.25;
  // reflected sky (fog colour is the horizon), moon glint, and the city's towers
  vec3 sky=mix(fogColor*1.35+vec3(.01,.02,.05),fogColor*.5+vec3(.0,.01,.03)*(1.-day),clamp(R.y*1.8,0.,1.));
  #ifdef EMBER_WATER
  // The established Fresnel term does the viewing-angle work: cool sky above
  // and a restrained amber horizon facing the existing sun direction.
  float horizon=1.-clamp(R.y*1.8,0.,1.);
  float sunSide=max(dot(R.xz,sunD.xz),0.);
  sky=mix(sky,sky*vec3(.63,.78,1.)+vec3(.17,.09,.036)*horizon*sunSide*sunSide,emberGrade);
  lights*=mix(1.,.55,emberGrade);
  #endif
  vec3 refl=sky+vec3(.75,.85,1.)*(pow(max(dot(R,mdir),0.),400.)*1.4+pow(max(dot(R,mdir),0.),40.)*.035)*(1.-day*.8)*(1.-storm*.7);
#if NT>0
  vec2 Rx=R.xz; float rl=max(dot(Rx,Rx),1e-4);
  for(int i=0;i<NT;i++){ vec2 T=tw[i].xy-P; float s=dot(T,Rx)/rl; if(s<=0.) continue; float dd=length(P+Rx*s-tw[i].xy), y=R.y*s, hh=tw[i].z, rad=tw[i].w;
    float m=(1.-smoothstep(rad*.3,rad,dd))*smoothstep(-1.,4.,y)*(1.-smoothstep(hh*.7,hh,y))/(1.+s*.004); refl+=tcl[i]*m*(.75+.25*sin(y*.9+t*1.5+float(i)))*1.7*(1.-day*.55); }
#endif
  refl=min(refl,vec3(.95));
  col=mix(col,refl,clamp(fr*1.2+.12,0.,.9))+lights*.6*(1.-day*.7)*(1.-fr*.5)*broad;
  float sparkleGain=1.;vec3 shoreTint=vec3(.12,.45,.55);
  #ifdef EMBER_WATER
  sparkleGain=mix(1.,.5,emberGrade);
  shoreTint=mix(shoreTint,vec3(.16,.29,.33),emberGrade);
  #endif
  col+=vec3(.6,.8,1.)*pow(n(p*6.+t*.6),12.)*.25*detail*sparkleGain;col=min(col,vec3(1.1));
  col=mix(col,shoreTint,smoothstep(.92,1.,r)*.5);
  // Keep the surf tint on the water itself rather than depth-testing a second
  // surface a few centimeters higher. Fade the narrow lip before it aliases.
  col=mix(col,vec3(.27,.39,.39),smoothstep(.982,.998,r)*.22*broad);
  gl_FragColor=vec4(col,1.);
#include <fog_fragment>
 gl_FragColor.rgb=mix(gl_FragColor.rgb,col,.9);
}` });
  // keep tower reflections in step with the live tower shapes (heights + footprints ease as market cap / TVL move)
  if (NT) { const cand = nodes.filter(n => n.pos && n.name !== 'XRP' && n.col).map(n => ({ n, d: Math.max(30, n.pos.distanceTo(lakeC)) }));
    const upd = () => { const L = cand.map(o => { const hy = o.n.top || o.n.h || 20, wx = o.n.w || 6; return { o, hy, wx, sc: hy / o.d } }).sort((a, b) => b.sc - a.sc).slice(0, NT);
      for (let i = 0; i < NT; i++) { const e = L[i]; if (!e) { TW[i].set(0, 0, -99, 0); continue } TW[i].set(e.o.n.pos.x, e.o.n.pos.z, e.hy, Math.max(2.5, e.wx * .55)); TC[i].copy(e.o.n.col).multiplyScalar(.85) } };
    upd(); let k = 0; anim && anim.push(() => { if (++k % 45 === 0) upd() }) }
  let rpI = 0; window.__lakeRipple = (x, z, amp = 1) => { const v = RP[rpI]; rpI = (rpI + 1) % NR; v.set(x, z, U.t.value, Math.min(2, amp)) };
  window.__lakeFish = FS; window.__water = water;
  const NS = low ? 64 : 120, ring = (k, sc = 1) => { const pts = []; for (let i = 0; i < NS; i++) { const a = i / NS * Math.PI * 2, rr = rho(a) * sc; pts.push(new THREE.Vector2(Math.cos(a) * Wd * rr + Math.sign(Math.cos(a)) * k, Math.sin(a) * D * rr + Math.sign(Math.sin(a)) * k)); } return pts; };
  const toWorld = g => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const u = P.getX(i), v = P.getY(i); P.setXYZ(i, lakeC.x + side.x * u + dir.x * v, 0, lakeC.z + side.z * u + dir.z * v); } g.computeBoundingSphere(); return g; };
  const lakeShape = new THREE.Shape(ring(0)), shoreShape = new THREE.Shape(ring(11));
  if (cityGround) {
    // The city's depth-biased pavement must not extend under the lake/island:
    // at distance that nearly flat sheet can draw over the grass and shore.
    const {radius, segments}=cityGround.geometry.parameters;
    const circle=Array.from({length:segments},(_,i)=>{
      const a=i/segments*Math.PI*2;return new THREE.Vector2(Math.cos(a)*radius,Math.sin(a)*radius);
    });
    const pavement=new THREE.Shape(circle);
    pavement.holes.push(new THREE.Path(ring(0,.985).map(({x:u,y:v})=>
      new THREE.Vector2(lakeC.x+side.x*u+dir.x*v,-(lakeC.z+side.z*u+dir.z*v)))));
    cityGround.geometry.dispose();
    cityGround.geometry=new THREE.ShapeGeometry(pavement);
  }
  const islandHole=[];for(let i=0;i<96;i++){const a=-i/96*Math.PI*2;islandHole.push(new THREE.Vector2(Math.cos(a)*cityIsland.islandRadiusX,Math.sin(a)*cityIsland.islandRadiusZ));}
  lakeShape.holes.push(new THREE.Path(islandHole));
  shoreShape.holes.push(new THREE.Path(islandHole));
  const lake = new THREE.Mesh(toWorld(new THREE.ShapeGeometry(lakeShape)), water); lake.name='estates-city-lake-water'; lake.position.y = 0.22; lake.renderOrder = 2; G.add(lake);
  const shore = new THREE.Mesh(toWorld(new THREE.ShapeGeometry(shoreShape)), new THREE.MeshBasicMaterial({ color: 0xc8b68d, side: THREE.DoubleSide, fog: false, transparent: true, depthWrite: false })); shore.name='estates-city-lake-sand'; shore.position.y = 0.18; shore.renderOrder = 1; G.add(shore);
  // Thin sand transition outside the water boundary, without changing swimming/fishing geometry.
  // Graded concentric beach shelves: water-adjacent wet sand transitions into dry sand,
  // then muted ground. Geometry is decorative; the authoritative water boundary stays unchanged.
  const shoreArt=emberShoreEnabled(beachQuery,window.__cityScene);
  for(const [inner,outer,color,y] of [
    [0,4,0xb8b1a0,.19],
    [4,11,0xd0c1a0,.187],
    [11,20,0xc1b08b,.184],
    [20,25,0x938d70,.178]
  ]){
    const outerPoints=ring(outer),innerPoints=ring(inner);
    const bandShape=new THREE.Shape(outerPoints);
    bandShape.holes.push(new THREE.Path(innerPoints));
    const geometry=new THREE.ShapeGeometry(bandShape);
    const colored=shoreArt&&colorShoreBand(THREE,geometry,inner,outer,innerPoints,outerPoints,Wd,D);
    const band=new THREE.Mesh(toWorld(geometry),new THREE.MeshBasicMaterial({color:colored?0xffffff:color,vertexColors:colored,side:THREE.DoubleSide,transparent:true,depthWrite:false}));
    band.name='estates-city-shore-band-'+inner+'-'+outer;
    // Equivalent white vertex-colour materials otherwise coalesce at boot.
    // Keep the original four separately sorted transparent band draws.
    if(colored)band.userData.noBatch=1;
    band.position.y=y;band.renderOrder=1;G.add(band);
  }
  lake.material.side = THREE.DoubleSide;
  // A compact neighborhood silhouette makes the gateway visible from the city.
  const proxy=new THREE.Group();proxy.name='estates-city-island-proxy';proxy.position.copy(lakeC);proxy.rotation.y=yaw;G.add(proxy);
  // The city ground (app.js, y .02) is transparent with polygonOffset -2 so it never z-fights the street
  // layers; at a few hundred metres that offset outran the island's 28 cm height and the paved ground
  // painted over the whole island, flickering as the camera moved. A stronger offset on this opaque
  // disc keeps it in front (same slope, larger pull), with no extra draw or program. Standard, not
  // Lambert, so it is lit like the City's other props instead of reading near-black.
  // Use a closed, opaque shore instead of a paper-thin disk above another
  // sheet of sand. Its bank overlaps the water cutout slightly at water level,
  // so a shallow camera cannot see the city ground through the join.
  // #814 kept: Standard materials lit like the City's other props, with the island's
  // stronger polygon offset (-4) so the depth-biased city ground can never paint over it.
  const bank=new THREE.MeshStandardMaterial({color:0x807153,roughness:.95,metalness:0,emissive:0x18140f,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
  const islandGround=new THREE.Mesh(new THREE.CylinderGeometry(.96,1.015,.66,96),[bank,new THREE.MeshStandardMaterial({color:0x526d3b,roughness:.95,metalness:0,emissive:0x18221a,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),bank]);
  islandGround.name='estates-city-island-bank';
  islandGround.scale.set(cityIsland.islandRadiusX,1,cityIsland.islandRadiusZ);islandGround.position.y=.44;proxy.add(islandGround);
  const proxyWall=new THREE.MeshStandardMaterial({color:0xb4ad98,roughness:.85,metalness:0}),proxyRoof=new THREE.MeshStandardMaterial({color:0x50423a,roughness:.8,metalness:0});
  const neighborhood=new THREE.Group();neighborhood.scale.set(2,1.5,1.8);neighborhood.position.y=.33;proxy.add(neighborhood);
  for(const [x,z,w,h,d] of [[-20,-3,9,5,7],[0,4,11,7,8],[19,-2,9,5,7],[-8,-10,6,4,5],[12,10,6,4,5]]){
    const house=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),proxyWall);house.position.set(x,h/2+.3,z);neighborhood.add(house);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.max(w,d)*.7,2.1,4),proxyRoof);roof.rotation.y=Math.PI/4;roof.position.set(x,h+1.3,z);neighborhood.add(roof);
  }
  // City-side gateway and a visible bridge indicate that entry is a transition,
  // not a walkable route onto the small proxy island.
  const gateOffset=nearV+9,bridgeLength=Math.max(1,gateOffset-cityIsland.islandRadiusZ);
  const bridgeStart=lakeC.clone().addScaledVector(dir,-gateOffset);
  const islandEntrance=bridgeStart.clone().addScaledVector(dir,bridgeLength/2);
  const gateway=new THREE.Group();gateway.position.copy(islandEntrance);gateway.rotation.y=yaw;G.add(gateway);
  const postMat=new THREE.MeshLambertMaterial({color:0x38434b}),lightMat=new THREE.MeshBasicMaterial({color:0xffb45b});
  for(const x of [-4.5,4.5]){const post=new THREE.Mesh(new THREE.BoxGeometry(.7,6,.7),postMat);post.position.set(x,3,0);gateway.add(post);}
  const beam=new THREE.Mesh(new THREE.BoxGeometry(9.7,.65,.8),lightMat);beam.position.y=6;gateway.add(beam);
  const signCanvas=document.createElement('canvas');signCanvas.width=1024;signCanvas.height=256;const sx=signCanvas.getContext('2d');
  sx.fillStyle='#101b24';sx.fillRect(0,0,1024,256);sx.textAlign='center';sx.fillStyle='#ffe0a2';sx.font='900 76px system-ui,sans-serif';sx.fillText('ESTATES ISLAND',512,105);sx.font='700 48px system-ui,sans-serif';sx.fillText('ENTER HERE',512,185);
  const gateSign=new THREE.Mesh(new THREE.PlaneGeometry(12,3),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signCanvas),toneMapped:false}));gateSign.name='estates-city-entry-sign';gateSign.position.set(0,8,0);gateSign.rotation.y=Math.PI;gateway.add(gateSign);
  const gateHit=new THREE.Mesh(new THREE.BoxGeometry(12,8,2),new THREE.MeshBasicMaterial({visible:false}));gateHit.position.set(0,4,0);gateHit.userData={kind:'estate',label:'Enter Estates Island'};gateway.add(gateHit);pick.push(gateHit);
  const proxyBridge=new THREE.Mesh(new THREE.BoxGeometry(8,.5,bridgeLength),postMat);proxyBridge.position.set(0,.55,0);gateway.add(proxyBridge);
  const railMat=new THREE.MeshStandardMaterial({color:0x83969b,metalness:.65,roughness:.35});
  for(const sideSign of [-1,1]) {
    const rail=new THREE.Mesh(new THREE.BoxGeometry(.22,.24,bridgeLength),railMat);rail.position.set(sideSign*3.65,1.65,0);gateway.add(rail);
    for(let z=-bridgeLength/2+3;z<bridgeLength/2;z+=8){
      const post=new THREE.Mesh(new THREE.BoxGeometry(.35,1.8,.35),railMat);post.position.set(sideSign*3.65,1.25,z);gateway.add(post);
      const lamp=new THREE.Mesh(new THREE.BoxGeometry(.5,.18,.5),lightMat);lamp.position.set(sideSign*3.65,2.2,z);gateway.add(lamp);
    }
  }
  // Walk to the halfway gateway; the remainder is a visual bridge only.
  (window.__decks=window.__decks||[]).push({base:bridgeStart,dir,side,v0:-2,v1:bridgeLength/2+5,hw:3.8,h:.8});
  // ---------- highway + bridge (one merged mesh) + guide-light strip ----------
  const bridgeH = 3, RL = 16, seg = [];   // road along +z in local space; constant height, gentle ramps only at the bridge
  const roadLen = lotC.clone().sub(roadO).dot(dir) - 70, Y0 = streetMat ? -0.05 : 0.2; let w0 = -1, w1 = -1; for (let z = 0; z < roadLen; z += 1) { const q = roadO.clone().addScaledVector(dir, z); if (inside(q.x, q.z, lakeC, 0)) { if (w0 < 0) w0 = z; w1 = z; } }
  const toLake0 = (w0 < 0 ? toNear : w0) - 6, toLake1 = (w1 < 0 ? toFar : w1) + 6;
  const YL = streetMat ? 0.1 : Y0 + 0.15, ys = z => z < toLake0 - RL || z > toLake1 + RL ? YL : z < toLake0 ? Y0 + 0.15 + (z - toLake0 + RL) / RL * bridgeH : z > toLake1 ? Y0 + 0.15 + (toLake1 + RL - z) / RL * bridgeH : Y0 + 0.15 + bridgeH;
  const flat = (z0, z1, y) => seg.push(box(14, 0.3, z1 - z0, 0, y, (z0 + z1) / 2));
  const ramp = (z0, z1, up) => { const len = Math.hypot(z1 - z0, bridgeH), g = new THREE.BoxGeometry(14, 0.3, len); g.rotateX((up ? -1 : 1) * Math.atan2(bridgeH, z1 - z0)); seg.push(g.translate(0, Y0 + bridgeH / 2, (z0 + z1) / 2)); };
  if (!streetMat) { flat(0, toLake0 - RL, Y0); flat(toLake1 + RL, roadLen, Y0); if (HW_OFF) seg.push(box(HW_OFF + 7, 0.3, 14, HW_OFF / 2, Y0, roadLen - 7)); }   // with the shared street look the land sections are flat street strips at ground level
  ramp(toLake0 - RL, toLake0, true); flat(toLake0, toLake1, Y0 + bridgeH); ramp(toLake1, toLake1 + RL, false);   // turn-in toward the lot
  for (let z = toLake0 + 14; z < toLake1 - 8; z += 22) { seg.push(box(1.4, bridgeH, 1.4, -5.5, bridgeH / 2, z)); seg.push(box(1.4, bridgeH, 1.4, 5.5, bridgeH / 2, z)); }
  for (const [z0, z1, up] of [[toLake0 - RL, toLake0, true], [toLake1, toLake1 + RL, false]]) for (const sx of [-7, 7]) { const len = Math.hypot(z1 - z0, bridgeH), g = new THREE.BoxGeometry(0.4, 1.1, len); g.rotateX((up ? -1 : 1) * Math.atan2(bridgeH, z1 - z0)); seg.push(g.translate(sx, Y0 + bridgeH / 2 + 0.7, (z0 + z1) / 2)); }   // side rails follow the ramps too
  seg.push(box(0.4, 1.1, toLake1 - toLake0, -7, Y0 + bridgeH + 0.7, (toLake0 + toLake1) / 2)); seg.push(box(0.4, 1.1, toLake1 - toLake0, 7, Y0 + bridgeH + 0.7, (toLake0 + toLake1) / 2));
  if (!streetMat) { const mk = []; for (let z = 4; z < roadLen; z += 6) mk.push(box(0.25, 0.05, 2.4, 0, ys(z) + 0.02, z)); seg.push(...mk.map(g => g)); }
  if (streetMat && STRIP) {   // same asphalt/curb/sidewalk/neon shader as the city streets; starts at the ring's asphalt edge (T-junction), follows ramps and bridge
    const P = [], UVs = [], IX = [], pts = [], W = (k) => new THREE.Vector3(roadO.x + dir.x * k, 0, roadO.z + dir.z * k);
    for (let z = 2.5; z <= roadLen; z += 2) pts.push(W(z).setY(ys(z) + 0.02)); STRIP(pts, false, 9.6, P, UVs, IX);
    if (HW_OFF) { const e0 = W(roadLen - 4.8), lp = []; for (let x = 2.5; x <= HW_OFF + 4; x += 2) lp.push(e0.clone().addScaledVector(side, -x).setY(0.1)); STRIP(lp, false, 9.6, P, UVs, IX); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UVs, 2)); g.setIndex(IX);
    const hm = new THREE.Mesh(g, streetMat); hm.frustumCulled = false; hm.visible=false; G.add(hm);
    // bridge guard (explore mode): invisible side walls on the raised deck/ramps + safety respawn at the nearest bridge end if the walker ends up below the deck / in the water
    let onB = false;
    window.__hwGuard = (Pp, vel) => { const dx = Pp.x - roadO.x, dz = Pp.z - roadO.z, al = dx * dir.x + dz * dir.z, lt = dx * side.x + dz * side.z, zone = al > toLake0 - RL - 1 && al < toLake1 + RL + 1, dy = ys(al) + 0.15;
      if (zone && dy > 1 && Math.abs(lt) < 14 && Pp.y >= dy - 1 && Pp.y < dy + 14) {   // on / just above the raised deck: clamp inside the rails
        onB = true; if (Math.abs(lt) > 6.45) { const k = Math.sign(lt) * 6.45 - lt; Pp.x += side.x * k; Pp.z += side.z * k; if (vel) { const vl = vel.x * side.x + vel.z * side.z; if (vl * Math.sign(lt) > 0) { vel.x -= side.x * vl; vel.z -= side.z * vl } } } return false }
      if ((onB && zone && dy > 1 && Pp.y < dy - 2.2 && Math.abs(lt) < 14) || (zone && Math.abs(lt) < 9 && Pp.y < -1)) {   // fell through / below the deck -> nearest bridge end
        onB = false; const end = al < (toLake0 + toLake1) / 2 ? toLake0 - RL - 3 : toLake1 + RL + 3; Pp.set(roadO.x + dir.x * end, 0.1, roadO.z + dir.z * end); if (vel) vel.set(0, 0, 0); return true }
      if (onB && !(zone && dy > 1)) onB = false; return false };
    window.__hwDeck = (x, z) => { const dx = x - roadO.x, dz = z - roadO.z, al = dx * dir.x + dz * dir.z, lat = Math.abs(dx * side.x + dz * side.z); return al > toLake0 - RL && al < toLake1 + RL && lat < 7 ? ys(al) + 0.15 : null }; }
  window.__hwGuard=null; window.__hwDeck=null;
  const road = new THREE.Mesh(mergeGeometries(seg), new THREE.MeshLambertMaterial({ color: 0x2a2d38 })); road.position.copy(roadO); road.rotation.y = yaw; road.visible=false; G.add(road);
  // lamp posts as glowing dots along both rails
  const lamps = []; for (let z = 4; z < roadLen; z += 16) for (const x of [-7.4, 7.4]) lamps.push(x, ys(z) + 3.2, z);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const lampP = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xffc070, size: 2.2, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })); lampP.position.copy(roadO); lampP.rotation.y = yaw; lampP.visible=false; G.add(lampP);
  // cars: two instanced point-pairs (white heads toward the lot, red tails going back to the city)
  const NC = low ? 18 : 40, cars = []; for (let i = 0; i < NC; i++) cars.push({ u: Math.random(), sp: 0.035 + Math.random() * 0.03, lane: i % 2 });
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff2d0, fog: false }), NC * 2), tail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2a1a }), NC * 2);
  head.frustumCulled = tail.frustumCulled = false; const carG = new THREE.Group(); carG.position.copy(roadO); carG.rotation.y = yaw; carG.add(head, tail); carG.visible=false; G.add(carG);
  const M = new THREE.Matrix4();
  const junctionU=Math.max(0,Math.min(1,beachRoadJunction.clone().sub(roadO).dot(dir)/roadLen));
  const laneCars=[cars.filter(c=>c.lane===0),cars.filter(c=>c.lane===1)];
  const advances=new Float64Array(cars.length);
  anim.push((t, dt = 1 / 60) => {
    for(let i=0;i<cars.length;i++)advances[i]=beachTrafficAdvance(cars[i],laneCars[cars[i].lane],roadLen,junctionU,dt);
    let hi = 0, ti = 0; for (let i=0;i<cars.length;i++) { const c=cars[i]; c.u = (c.u + advances[i]) % 1; const out = c.lane === 0, z = (out ? c.u : 1 - c.u) * roadLen, x = out ? 3.5 : -3.5, y = ys(z) + 0.4, f = out ? 1 : -1;
      // a car facing +z shows white heads in front (+z) and red tails behind; cars going back show the opposite
      head.setMatrixAt(hi++, M.makeTranslation(x - 0.7, y, z + 1.6 * f)); head.setMatrixAt(hi++, M.makeTranslation(x + 0.7, y, z + 1.6 * f));
      tail.setMatrixAt(ti++, M.makeTranslation(x - 0.7, y, z - 1.6 * f)); tail.setMatrixAt(ti++, M.makeTranslation(x + 0.7, y, z - 1.6 * f)); }
    head.instanceMatrix.needsUpdate = tail.instanceMatrix.needsUpdate = true; });
  // ---------- Waterfront Estates district: compact geometry, four distinct homes, landscaped plots ----------
  const LW = 230, LD = 180, lot = new THREE.Group(); lot.position.copy(lotC); lot.rotation.y = yaw; G.add(lot);
  const dirt = new THREE.Mesh(new THREE.PlaneGeometry(LW, LD), new THREE.MeshLambertMaterial({ color: 0x394536 }));
  dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.06; lot.add(dirt);
  const roadBits = [], paths = [], foundations = [], walls = [], roofs = [], glass = [], trim = [], greenery = [], trunks = [], canopies = [], parkProps = [], shrubs = [], flowerBeds = [], fences = [];
  const facadeTrim = [], doors = [], windowFrames = [], warmWindows = [], roofRidge = [], balconies = [], poolDeck = [], poolWater = [], drivewayDetails = [], porchLights = [], accentPanels = [];
  const addBox = (arr,w,h,d,x,y,z,ry=0) => arr.push(box(w,h,d,x,y,z,ry));
  const addRoofPanel = (arr,w,h,d,x,y,z,rz) => { const g = new THREE.BoxGeometry(w,h,d); g.rotateZ(rz); g.translate(x,y,z); arr.push(g); };
  const addTintedBox = (arr,w,h,d,x,y,z,color) => { const g = new THREE.BoxGeometry(w,h,d); const c = new THREE.Color(color), values=[]; for (let i=0;i<g.attributes.position.count;i++) values.push(c.r,c.g,c.b); g.setAttribute('color',new THREE.Float32BufferAttribute(values,3)); g.translate(x,y,z); arr.push(g); };
  const addGable = (arr,w,rise,x,y,z) => { const s = new THREE.Shape(); s.moveTo(-w/2,0); s.lineTo(w/2,0); s.lineTo(0,rise); s.closePath(); const g = new THREE.ShapeGeometry(s); g.translate(x,y,z); arr.push(g); };
  // A small internal street grid links every driveway to the bridge approach.
  addBox(roadBits, 10, .16, LD-18, 0, .14, 2);
  addBox(roadBits, LW-18, .16, 8, 0, .14, -35);
  addBox(roadBits, LW-18, .16, 8, 0, .14, 38);
  addBox(roadBits, LW-18, .16, 7, 0, .14, 46);
  for (const x of [-62,62]) addBox(roadBits, 5, .12, 31, x, .18, 1);
  // Curbs/sidewalks flank the boulevard and cross streets.
  for (const x of [-6.2,6.2]) addBox(paths,.5,.22,LD-18,x,.22,2);
  for (const z of [-40,-30,33,43]) addBox(paths,LW-18,.18,1.1,0,.2,z);
  // Five visible housing tiers, ordered from the city-facing entrance toward the lake.
  // These are environmental models only; purchasing, rent, interiors, and ownership need a separate economy/player-system integration.
  const homes = [
    {propertyId:'trailer-01',tier:'trailer',x:-82,z:-57,w:24,d:12,h:3.4,roof:0x303b4c,wall:0xb7a58c},
    {propertyId:'trailer-02',tier:'trailer',x:-50,z:-57,w:24,d:12,h:3.4,roof:0x3d4147,wall:0xc7c1b4},
    {propertyId:'apartment-01',tier:'apartment',x:31,z:-57,w:40,d:27,h:14,roof:0x303945,wall:0xb8bec0},
    {propertyId:'starter-01',tier:'starter',x:-72,z:-10,w:27,d:20,h:7,roof:0x26394a,wall:0xc6d0d0},
    {propertyId:'starter-02',tier:'starter',x:72,z:-10,w:27,d:20,h:7,roof:0x4a3d34,wall:0xd9d0c1},
    {propertyId:'family-01',tier:'family',x:-72,z:30,w:34,d:24,h:9,roof:0x303b4c,wall:0xc8c7bd},
    {propertyId:'family-02',tier:'family',x:72,z:30,w:34,d:24,h:9,roof:0x3d4147,wall:0xd8c7ac},
    {propertyId:'mansion-01',tier:'mansion',x:-65,z:66,w:43,d:27,h:12,roof:0x26394a,wall:0xc6d0d0},
    {propertyId:'mansion-02',tier:'mansion',x:65,z:66,w:43,d:27,h:12,roof:0x4a3d34,wall:0xd9d0c1}
  ];
  for (let i=0;i<homes.length;i++) {
    const h=homes[i], front=h.z+h.d/2;
    const isTrailer=h.tier==='trailer', isApartment=h.tier==='apartment', isMansion=h.tier==='mansion';
    // Larger plots and architectural mass scale with the housing tier.
    const yardPad=isTrailer?2:isApartment?3:isMansion?9:5;
    addBox(foundations,h.w+yardPad*2,.4,h.d+yardPad*2,h.x,.3,h.z);
    addBox(walls,h.w,h.h,h.d,h.x,h.h/2+.5,h.z);
    const tierAccent = isTrailer ? 0x6d7e8b : isApartment ? 0x3b6578 : h.tier === 'starter' ? 0x6b8a91 : h.tier === 'family' ? 0x9a7655 : 0x4b777b;
    // Coloured architectural belt-lines and corner pilasters differentiate the housing tiers without texture assets.
    addTintedBox(accentPanels,h.w-.8,.34,.16,h.x,.92,front+.09,tierAccent);
    for (const edge of [-1,1]) addTintedBox(accentPanels,.28,h.h-.5,.16,h.x+edge*(h.w/2-.3),h.h/2+.5,front+.09,tierAccent);
    // Trailer roofs are low and pitched-looking; other tiers use clean flat roof silhouettes.
    if (isTrailer) {
      addBox(roofs,h.w+1,.45,h.d+1,h.x,h.h+.45,h.z);
      // Small dark wheel pairs make the compact manufactured-home silhouette read clearly.
      for (const wx of [-h.w*.31,h.w*.31]) {
        const wheel=new THREE.CylinderGeometry(.62,.62,.32,8); wheel.rotateZ(Math.PI/2); wheel.translate(h.x+wx,.72,h.z+h.d*.34); foundations.push(wheel);
        const wheel2=new THREE.CylinderGeometry(.62,.62,.32,8); wheel2.rotateZ(Math.PI/2); wheel2.translate(h.x+wx,.72,h.z-h.d*.34); foundations.push(wheel2);
      }
      addBox(glass,4.2,1.3,.14,h.x-h.w*.27,2.2,front+.08);
      addBox(glass,4.2,1.3,.14,h.x+h.w*.05,2.2,front+.08);
      addBox(glass,3.2,1.3,.14,h.x+h.w*.32,2.2,front+.08);
      addBox(trim,3.2,2.5,.18,h.x-h.w*.3,1.65,front+.1);
    } else if (isApartment) {
      addBox(roofs,h.w+1.5,.8,h.d+1.5,h.x,h.h+.9,h.z);
      // Repeated windows and balcony bands suggest a low-rise multi-unit building without individual draw calls.
      for (let floor=0;floor<3;floor++) {
        const wy=2.7+floor*3.7;
        for (let col=0;col<5;col++) {
          const wx=h.x-h.w*.38+col*h.w*.19;
          addBox(windowFrames,4.65,2.35,.18,wx,wy,front+.18);
          addBox(glass,4.2,2.0,.13,wx,wy,front+.3);
          addBox(windowFrames,.12,1.95,.12,wx,wy,front+.39);
          addBox(trim,4.7,.16,.3,wx,wy-1.2,front+.22);
          if ((floor + col) % 3 === 0) addBox(warmWindows,3.7,1.55,.05,wx,wy,front+.39);
        }
      }
      addBox(glass,5,3,.18,h.x,2.1,front+.14);
      addBox(trim,h.w*.72,.35,.4,h.x,10.2,front+.22);
    } else {
      // Distinct pitched roof silhouettes for houses; the apartment keeps its clean flat modern roof.
      if (isMansion || h.tier === 'family' || h.tier === 'starter') {
        const rise = isMansion ? 4.1 : h.tier === 'family' ? 3.4 : 2.7;
        const half = (h.w + (isMansion ? 3 : 1.8)) / 2, run = h.d/2 + (isMansion ? 2 : 1.4);
        const angle = Math.atan2(rise, half), panelW = Math.hypot(half, rise);
        addRoofPanel(roofs,panelW,.75,h.d+(isMansion?4:2.8),h.x-half/2,h.h+rise/2+.6,h.z,angle);
        addRoofPanel(roofs,panelW,.75,h.d+(isMansion?4:2.8),h.x+half/2,h.h+rise/2+.6,h.z,-angle);
        addBox(roofRidge,.55,.55,h.d+(isMansion?4:2.8),h.x,h.h+rise+.6,h.z);
        addGable(walls,h.w,rise*.76,h.x,h.h+.48,front+.1);
        addGable(walls,h.w,rise*.76,h.x,h.h+.48,h.z-h.d/2-.11);
        // Warm fascia and deep eaves make the roof read as a finished architectural feature.
        addBox(facadeTrim,h.w+2,.28,.32,h.x,h.h+.52,front+.08);
      } else {
        addBox(roofs,h.w+1.8,1.0,h.d+1.8,h.x,h.h+1.0,h.z);
      }
      // Mansion wings and a raised central roofline distinguish premium lakefront architecture.
      if (isMansion) {
        addBox(walls,h.w*.34,h.h*.62,h.d*.48,h.x,h.h*.31+h.h+.25,h.z-h.d*.08);
        addBox(roofs,h.w*.39,.9,h.d*.54,h.x,h.h*.62+h.h+.75,h.z-h.d*.08);
      }
      for (const sx of [-.34,-.12,.12,.34]) {
        const wx=h.x+h.w*sx, ww=h.w*.15;
        // Front elevation: recessed dark glazing, blue glass, bronze frames and a slim central mullion.
        addBox(windowFrames,ww+.42,3.0,.2,wx,3.0,front+.2);
        addBox(glass,ww,2.55,.13,wx,3.0,front+.32);
        addBox(windowFrames,.12,2.5,.12,wx,3.0,front+.4);
        addBox(windowFrames,ww,.12,.12,wx,3.0,front+.4);
        if ((i + Math.round((sx+1)*10)) % 3 === 0) addBox(warmWindows,Math.max(1,ww-.55),2.0,.045,wx,3.0,front+.42);
        if (!isMansion) {
          addBox(windowFrames,ww+.3,1.3,.2,wx,6.1,front+.2);
          addBox(glass,ww,1.0,.13,wx,6.1,front+.32);
        } else {
          addBox(windowFrames,ww+.3,1.15,.2,wx,6.3,front+.2);
          addBox(glass,ww,0.9,.13,wx,6.3,front+.32);
        }
      }
      // An asymmetrical, designed entry and a garage give houses a readable human scale.
      const doorX=h.x-h.w*.23, doorH=isMansion?4.4:3.3, doorW=isMansion?2.8:2.2;
      addBox(doors,doorW,doorH,.24,doorX,doorH/2+.52,front+.3);
      addBox(facadeTrim,doorW+.42,.22,.3,doorX,doorH+.55,front+.32);
      addBox(trim,.18,.18,.12,doorX+doorW*.28,doorH/2+.5,front+.46);
      addBox(facadeTrim,isMansion?10:7,.28,.35,h.x+h.w*.25,4.4,front+.27);
      addBox(glass,isMansion?9:6.2,3.0,.15,h.x+h.w*.25,2.7,front+.28);
      addBox(windowFrames,.14,3.0,.12,h.x+h.w*.25,2.7,front+.38);
      addBox(trim,h.w*(isMansion?.72:.56),.3,.38,h.x,5.0,front+.45);
      // Porch deck, two broad steps, and square columns; mansion receives a deeper arrival terrace.
      const porchD=isMansion?7:4.2, porchW=isMansion?15:9;
      addBox(paths,porchW,.35,porchD,h.x, .48,front+porchD/2-0.4);
      addBox(paths,porchW*.72,.18,1.2,h.x,.25,front+porchD+.2);
      for (const px of [-porchW*.42,porchW*.42]) {
        addBox(facadeTrim,.34,isMansion?4.8:3.5,.34,h.x+px,doorH/2+1.0,front+porchD*.55);
        addBox(facadeTrim,.55,.22,.55,h.x+px,doorH+1.0,front+porchD*.55);
      }
      // Recessed garage door, horizontal panel seams, and a narrow side service door.
      if (!isMansion) {
        const gx=h.x+h.w*.27, gw=isApartment?9:8.2, gh=isApartment?3.1:3.0;
        addBox(doors,gw,gh,.22,gx,gh/2+.52,front+.25);
        for (let yy=1;yy<=2;yy++) addBox(facadeTrim,gw-.5,.08,.08,gx,.52+yy*.82,front+.39);
        addBox(doors,1.5,2.6,.2,h.x+h.w*.43,1.85,front+.28);
      }
      if (isMansion) {
        // Lakefront terrace and infinity-edge pool: a high-value silhouette visible from the lake.
        const poolZ=front+18, poolDepth=8.5;
        addBox(poolDeck,h.w+8,.3,14,h.x,.42,poolZ);
        addBox(poolWater,h.w*.66,.12,poolDepth,h.x,.62,poolZ);
        addBox(facadeTrim,h.w*.66,.16,.2,h.x,.72,poolZ+poolDepth/2);
        // Low coping, sun loungers and warm bollard lights around the pool deck.
        for (const px of [-h.w*.43,h.w*.43]) {
          addBox(porchLights,.3,1.3,.3,h.x+px,1.05,front+7);
          addBox(facadeTrim,2.5,.35,1.0,h.x+px*.7,.78,poolZ-poolDepth/2-2.2);
          addBox(facadeTrim,2.5,.12,1.0,h.x+px*.7,1.0,poolZ-poolDepth/2-2.2);
        }
      }
    }
    if (isApartment) {
      // Stacked balcony slabs and fine railings break the apartment facade into individual homes.
      for (let floor=0;floor<3;floor++) for (let col=0;col<4;col++) {
        const bx=h.x-h.w*.36+col*h.w*.24, by=3.9+floor*3.7, bw=5.2;
        addBox(balconies,bw,.22,1.25,bx,by,front+.8);
        addBox(facadeTrim,bw,.12,.12,bx,by+.68,front+1.34);
        for (let rail=-2;rail<=2;rail++) addBox(facadeTrim,.08,.65,.08,bx+rail*.95,by+.34,front+1.34);
      }
      // A glass-and-metal lobby canopy and an address tower cap the entrance.
      addBox(facadeTrim,12,.24,3.0,h.x,4.0,front+1.25);
      addBox(doors,5,3.6,.2,h.x,2.35,front+.24);
      addBox(facadeTrim,7,.22,.25,h.x,4.05,front+.2);
    }
    // Driveway paths lead from each home toward the internal street grid.
    const drivewayLength=isTrailer?8:isApartment?10:isMansion?8:11;
    const drivewayZ=isTrailer?front+4:isApartment?front+5:isMansion?h.z-h.d/2-4:front+4;
    addBox(paths,isTrailer?5:isApartment?9:isMansion?12:8,.12,drivewayLength,h.x, .24, drivewayZ);
    // Private planting; premium plots receive a wider landscape buffer.
    for (const s of [-1,1]) {
      addBox(greenery,isMansion?8:5,.6,2.2,h.x+s*(h.w/2+1.2),.35,h.z);
      for (const dz of [-h.d/2-5,h.d/2+5]) {
        const tx=h.x+s*(h.w/2+(isMansion?8:5)), tz=h.z+dz;
        addBox(trunks,.7,4,.7,tx,2.1,tz);
        const crown=new THREE.ConeGeometry(isMansion?3.2:2.7,isMansion?7:6,5); crown.translate(tx,isMansion?7.2:6.8,tz); canopies.push(crown);
      }
    }
  }
  // Each residence gets its own raycast target so players can inspect individual plots instead of the district as one generic object.
  const tierShareUnits = { trailer:1, apartment:2, starter:3, family:5, mansion:10 };
  const tierLabels = { trailer:'Trailer Home', apartment:'Apartment Unit', starter:'Two-Bedroom Starter Home', family:'Four-Bedroom Family Home', mansion:'Luxury Lakefront Mansion' };
  for (const h of homes) {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(h.w+4,h.h+5,h.d+4),new THREE.MeshBasicMaterial({visible:false}));
    hit.position.set(h.x,h.h/2+.5,h.z);
    hit.userData = { kind:'estate-property', propertyId:h.propertyId, tier:h.tier, label:tierLabels[h.tier], shareUnits:tierShareUnits[h.tier] };
    lot.add(hit); pick.push(hit);
  }
  // ---------- neighborhood life: pocket park, street trees, gardens and public furniture ----------
  // Compact procedural meshes keep this asset-free and batch most repeated scenery into a few draw calls.
  // A small green commons sits between the starter and family-home rows, clear of the central boulevard.
  addBox(greenery,24,.22,20,-34,.18,-8);
  // A simple paved walking loop and cross-path through the park.
  addBox(paths,2.2,.12,17,-34,.32,-8);
  addBox(paths,20,.12,2.2,-34,.32,-8);
  // Raised planting beds and flower clusters add color without texture downloads.
  for (const [x,z,w,d] of [[-42,-15,5,2],[-26,-15,5,2],[-42,-1,5,2],[-26,-1,5,2]]) {
    addBox(flowerBeds,w,.35,d,x,.42,z);
    for (let i=0;i<7;i++) {
      const fx=x-w*.4+i*w*.13, fz=z+(i%2?-.25:.25);
      const bloom=new THREE.SphereGeometry(.32,5,4); bloom.scale(1,.8,1); bloom.translate(fx,.9,fz); shrubs.push(bloom);
    }
  }
  // Benches: seat, back and two supports; picnic tables give the park a usable community purpose.
  for (const [x,z,rot] of [[-40,-8,0],[-28,-8,Math.PI],[-34,-16,Math.PI/2]]) {
    const c=Math.cos(rot), sn=Math.sin(rot);
    const part=(w,h,d,ox,oy,oz)=>{ const px=x+ox*c+oz*sn, pz=z-ox*sn+oz*c; parkProps.push(box(w,h,d,px,oy,pz,rot)); };
    part(3.2,.22,.65,0,1.05,0); part(3.2,.95,.18,0,1.55,-.24);
    part(.18,.85,.18,-1.15,.55,0); part(.18,.85,.18,1.15,.55,0);
  }
  for (const [x,z] of [[-37,-5],[-31,-5]]) {
    addBox(parkProps,3.2,.22,1.2,x,.95,z);
    addBox(parkProps,.22,1.0,.22,x-1,.5,z-.35); addBox(parkProps,.22,1.0,.22,x+1,.5,z-.35);
    addBox(parkProps,.22,1.0,.22,x-1,.5,z+.35); addBox(parkProps,.22,1.0,.22,x+1,.5,z+.35);
    addBox(parkProps,2.7,.14,.35,x,1.4,z);
  }
  // Trash/recycling bins and low posts are simple, merged props.
  for (const [x,z] of [[-44,-8],[-24,-8],[-34,2]]) {
    addBox(parkProps,.8,1.1,.8,x,.65,z);
    addBox(parkProps,.9,.12,.9,x,1.25,z);
  }
  // A small play area: low climbing frame, slide, and safety surface; no physics or gameplay claims.
  addBox(greenery,9,.12,6,-34,.34,5);
  for (const x of [-37,-31]) { addBox(parkProps,.18,3,.18,x,1.9,5); addBox(parkProps,.18,3,.18,x,1.9,9); addBox(parkProps,.18,.18,4,x,3.3,7); }
  addBox(parkProps,1.1,.16,4,-36,1.8,7, -.35);
  // Tree-lined outer edges and occasional shade trees along streets. Geometry is merged per material.
  for (const x of [-105,105]) for (let z=-66;z<=66;z+=22) {
    addBox(trunks,.65,4.8,.65,x,2.5,z);
    const crown=new THREE.ConeGeometry(3.0,7.2,5); crown.translate(x,7.3,z); canopies.push(crown);
    const bush=new THREE.SphereGeometry(1.25,6,5); bush.scale(1.35,.72,1.0); bush.translate(x+(x<0?3:-3),.9,z+4); shrubs.push(bush);
  }
  for (const x of [-15,15]) for (let z=-60;z<=60;z+=24) {
    // Keep the apartment frontage clear; trees are set back from the pavement.
    if (x===15 && z < -35) continue;
    addBox(trunks,.55,3.8,.55,x,2.0,z);
    const crown=new THREE.ConeGeometry(2.5,6.2,5); crown.translate(x,6.1,z); canopies.push(crown);
  }
  // Low privacy fencing distinguishes private yards from the shared public green.
  for (const h of homes) {
    if (h.tier==='apartment') continue;
    const halfW=h.w/2+2, halfD=h.d/2+2, fx=h.x, fz=h.z;
    for (const sideX of [-1,1]) {
      addBox(fences,.18,1.0,halfD*2,fx+sideX*halfW,.6,fz);
      for (const dz of [-halfD,0,halfD]) addBox(fences,.25,1.25,.25,fx+sideX*halfW,.7,fz+dz);
    }
    // Mailbox at the street-facing edge makes each lot read as a lived-in address.
    addBox(parkProps,.55,.8,.45,fx+h.w*.42,.55,fz-h.d/2-3);
    addBox(parkProps,.8,.12,.6,fx+h.w*.42,.98,fz-h.d/2-3);
  }
  const merged = (bits, material) => { if (!bits.length) return null; const g=mergeGeometries(bits); const m=new THREE.Mesh(g,material); lot.add(m); return m; };
  merged(roadBits,new THREE.MeshLambertMaterial({color:0x252a32}));
  merged(paths,new THREE.MeshLambertMaterial({color:0xaaa99f}));
  merged(foundations,new THREE.MeshLambertMaterial({color:0x777b7b}));
  merged(walls,new THREE.MeshLambertMaterial({color:0xbab9b1,side:THREE.DoubleSide}));
  merged(roofs,new THREE.MeshLambertMaterial({color:0x303945}));
  merged(glass,new THREE.MeshBasicMaterial({color:0x79d8ed,transparent:true,opacity:.78}));
  merged(trim,new THREE.MeshLambertMaterial({color:0xffb75b}));
  merged(facadeTrim,new THREE.MeshLambertMaterial({color:0xc89b62}));
  merged(accentPanels,new THREE.MeshLambertMaterial({vertexColors:true}));
  merged(doors,new THREE.MeshLambertMaterial({color:0x263443}));
  merged(windowFrames,new THREE.MeshLambertMaterial({color:0x2c3b4a}));
  merged(warmWindows,new THREE.MeshBasicMaterial({color:0xffc878,transparent:true,opacity:.85}));
  merged(roofRidge,new THREE.MeshLambertMaterial({color:0x171f2a}));
  merged(balconies,new THREE.MeshLambertMaterial({color:0x4e6673}));
  merged(poolDeck,new THREE.MeshLambertMaterial({color:0xd0c2a3}));
  merged(poolWater,new THREE.MeshBasicMaterial({color:0x22c7e8,transparent:true,opacity:.76}));
  merged(drivewayDetails,new THREE.MeshLambertMaterial({color:0x59616b}));
  const porchGlowGeo=new THREE.BufferGeometry(), porchGlowPts=[];
  for (const h of homes) if (h.tier==='mansion') { porchGlowPts.push(h.x-h.w*.43,1.2,h.z+h.d*.5+5,h.x+h.w*.43,1.2,h.z+h.d*.5+5); }
  porchGlowGeo.setAttribute('position',new THREE.Float32BufferAttribute(porchGlowPts,3));
  lot.add(new THREE.Points(porchGlowGeo,new THREE.PointsMaterial({color:0xffbf70,size:3.2,transparent:true,opacity:.95,depthWrite:false,blending:THREE.AdditiveBlending})));
  merged(greenery,new THREE.MeshLambertMaterial({color:0x385d3c}));
  merged(flowerBeds,new THREE.MeshLambertMaterial({color:0x5d5547}));
  merged(parkProps,new THREE.MeshLambertMaterial({color:0x786f62}));
  merged(fences,new THREE.MeshLambertMaterial({color:0xb4a58a}));
  merged(shrubs,new THREE.MeshLambertMaterial({color:0x43804b}));
  merged(trunks,new THREE.MeshLambertMaterial({color:0x57402b}));
  if (canopies.length) merged(canopies,new THREE.MeshLambertMaterial({color:0x2e7548}));
  // Boulevard lighting: one merged pole mesh plus low-cost glowing point markers.
  const poles=[], lights=[];
  for (let z=-LD/2+15;z<LD/2-5;z+=22) for (const x of [-8.5,8.5]) {
    addBox(poles,.28,5,.28,x,2.6,z);
    lights.push(x,5.2,z);
  }
  merged(poles,new THREE.MeshLambertMaterial({color:0x303640}));
  const lampGeo=new THREE.BufferGeometry(); lampGeo.setAttribute('position',new THREE.Float32BufferAttribute(lights,3));
  lot.add(new THREE.Points(lampGeo,new THREE.PointsMaterial({color:0xffc777,size:2.1,transparent:true,opacity:.95,depthWrite:false,blending:THREE.AdditiveBlending})));
  // Entrance sign faces the city; no giant construction billboard blocking the waterfront view.
  const cv=document.createElement('canvas'); cv.width=1024; cv.height=384; const cx=cv.getContext('2d');
  cx.fillStyle='#101b24'; cx.fillRect(0,0,1024,384); cx.strokeStyle='#ffb45b'; cx.lineWidth=12; cx.strokeRect(9,9,1006,366);
  cx.textAlign='center'; cx.shadowColor='#ff9a36'; cx.shadowBlur=22; cx.fillStyle='#ffe0a2';
  cx.font='900 106px system-ui,-apple-system,sans-serif'; cx.fillText('BURN CITY ESTATES',512,170);
  cx.shadowBlur=8; cx.fillStyle='#c5f2ff'; cx.font='700 48px system-ui,-apple-system,sans-serif'; cx.fillText('LAKEFRONT RESIDENCES',512,258);
  const tex=new THREE.CanvasTexture(cv); tex.anisotropy=4;
  const signM=new THREE.MeshBasicMaterial({map:tex,fog:false,toneMapped:false,side:THREE.DoubleSide});
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(74,28),signM); sign.position.set(0,17,-LD/2+8); sign.rotation.y=Math.PI; lot.add(sign);
  merged([box(1.4,18,1.4,-27,9,-LD/2+8),box(1.4,18,1.4,27,9,-LD/2+8)],new THREE.MeshLambertMaterial({color:0x303640}));
  const hitM=new THREE.Mesh(new THREE.BoxGeometry(76,22,3),new THREE.MeshBasicMaterial({visible:false}));
  hitM.position.set(0,11,-LD/2+8); hitM.userData={kind:'estate-legacy',label:'Lakefront Residences'}; lot.add(hitM);
  anim.push(t=>{signM.color.setScalar(.9+.1*Math.sin(t*1.2))});
  // Preserve legacy interiors and their data, but remove the old far-shore
  // neighborhood from the visible city and from exterior selection.
  for(const object of lot.children)object.visible=false;
  for(let i=pick.length-1;i>=0;i--)if(pick[i].parent===lot)pick.splice(i,1);
  // ---------- enterable, furnished residence interiors ----------
  // Interiors are lightweight procedural rooms staged just beyond the visible district.
  // They remain hidden until entered, preserving draw calls during normal city traversal.
  const interiorRooms = {};
  const interiorWood = new THREE.MeshStandardMaterial({color:0x604735, roughness:.78});
  const interiorFloor = new THREE.MeshStandardMaterial({color:0x9b8a72, roughness:.9});
  const interiorWall = new THREE.MeshStandardMaterial({color:0xd7d0c1, roughness:.92});
  const interiorDark = new THREE.MeshStandardMaterial({color:0x273442, metalness:.35, roughness:.5});
  const interiorFabric = new THREE.MeshStandardMaterial({color:0x456b78, roughness:.95});
  const interiorWarm = new THREE.MeshStandardMaterial({color:0xffc878, emissive:0x9c4a12, emissiveIntensity:.45, roughness:.4});
  const interiorGlass = new THREE.MeshStandardMaterial({color:0x79d8ed, emissive:0x174454, emissiveIntensity:.35, roughness:.22, metalness:.15});
  const interiorGold = new THREE.MeshStandardMaterial({color:0xc49a5a,metalness:.55,roughness:.38});
  const interiorGreen = new THREE.MeshStandardMaterial({color:0x426c4c,roughness:.88});
  const interiorLeaf = new THREE.MeshStandardMaterial({color:0x6f9b62,roughness:.82});
  const interiorRugs = {
    trailer:new THREE.MeshStandardMaterial({color:0x765447,roughness:1}),
    apartment:new THREE.MeshStandardMaterial({color:0x3d6672,roughness:1}),
    starter:new THREE.MeshStandardMaterial({color:0x9a7048,roughness:1}),
    family:new THREE.MeshStandardMaterial({color:0x5b7654,roughness:1}),
    mansion:new THREE.MeshStandardMaterial({color:0x6f3e43,roughness:.96})
  };
  const interiorBox = (parent, mat, w,h,d,x,y,z, ry=0) => { const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); m.position.set(x,y,z); m.rotation.y=ry; parent.add(m); return m; };
  const interiorPlant = (parent,x,z,scale=1) => {
    interiorBox(parent,interiorWood,.48*scale,.32*scale,.48*scale,x,.16*scale,z);
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(.055*scale,.08*scale,.72*scale,6),interiorGreen);
    stem.position.set(x,.68*scale,z); parent.add(stem);
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5,leaf=new THREE.Mesh(new THREE.SphereGeometry(.22*scale,7,5),interiorLeaf);
      leaf.scale.set(.7,1.15,.55);leaf.position.set(x+Math.cos(a)*.19*scale,1.12*scale+(i%2)*.12*scale,z+Math.sin(a)*.19*scale);parent.add(leaf);
    }
  };
  const interiorLamp = (parent,x,y,z,color=0xffb76b) => { const m=new THREE.Mesh(new THREE.SphereGeometry(.13,8,6),new THREE.MeshBasicMaterial({color})); m.position.set(x,y,z); parent.add(m); const l=new THREE.PointLight(color,1.25,11,2); l.position.set(x,y-.25,z); parent.add(l); };
  const makeInterior = (h,index) => {
    const apartment=h.tier==='apartment', trailer=h.tier==='trailer', family=h.tier==='family', mansion=h.tier==='mansion';
    const w=apartment?24:mansion?28:20, d=apartment?20:mansion?21:15, ht=apartment?5.5:4.2;
    const col=index%3,row=Math.floor(index/3), cx=270+col*34, cz=-48+row*32;
    const room=new THREE.Group(); room.position.set(cx,0,cz); room.visible=false; lot.add(room);
    interiorBox(room,interiorFloor,w,.35,d,0,.18,0);
    // Wall segments leave a centered, navigable front doorway.
    interiorBox(room,interiorWall,w,ht,.35,0,ht/2+.18,-d/2);
    interiorBox(room,interiorWall,.35,ht,d, -w/2,ht/2+.18,0);
    interiorBox(room,interiorWall,.35,ht,d, w/2,ht/2+.18,0);
    interiorBox(room,interiorWall,(w-3.2)/2,ht,.35,-(w+3.2)/4,ht/2+.18,d/2);
    interiorBox(room,interiorWall,(w-3.2)/2,ht,.35,(w+3.2)/4,ht/2+.18,d/2);
    interiorBox(room,interiorDark,w,.25,d,0,ht+.3,0);
    // Framed window and glowing panes on the back wall.
    interiorBox(room,interiorDark,Math.min(7,w*.42),2,.22,0,2.45,-d/2+.23);
    interiorBox(room,interiorGlass,Math.min(6.5,w*.39),1.55,.08,0,2.5,-d/2+.36);
    // Tier-specific furniture: bed, sofa, table, kitchenette, wardrobes and premium lounge details.
    if (trailer) {
      interiorBox(room,interiorDark,5.2,.55,2.7,-5,.55,-3.7);
      interiorBox(room,interiorFabric,5,.22,2.5,-5,.94,-3.7);
      interiorBox(room,interiorWall,2.4,1.8,.65,6,1.05,-5.2);
      interiorBox(room,interiorDark,5.5,1.05,1.4,4,.72,3.2);
      interiorBox(room,interiorWood,2.4,.25,1.6,-1,.7,3.1);
    } else if (apartment) {
      interiorBox(room,interiorDark,6.2,.45,3.3,-6,.5,-5);
      interiorBox(room,interiorFabric,6,.2,3.1,-6,.82,-5);
      interiorBox(room,interiorWood,5.5,.25,2.2,5,.65,-5);
      interiorBox(room,interiorWall,5,1.1,.65,5,1.3,-5.7);
      interiorBox(room,interiorDark,6,1.05,1.5,6,.7,3.5);
      interiorBox(room,interiorWood,3,.2,2.3,-1,.7,3.7);
    } else {
      const bedW=mansion?7:family?6:5.5, bedZ=-d/2+4;
      interiorBox(room,interiorDark,bedW,.5,4,-w/2+4,.55,bedZ);
      interiorBox(room,interiorFabric,bedW-.25,.2,3.7,-w/2+4,.91,bedZ);
      interiorBox(room,interiorWall,bedW*.48,.7,.25,-w/2+4,1.2,bedZ-1.55);
      interiorBox(room,interiorWood,mansion?8:6,.28,2,w/2-4,.72,d/2-3.4);
      interiorBox(room,interiorFabric,mansion?8.2:6.2,1.0,1.25,w/2-4,1.22,d/2-3.4);
      interiorBox(room,interiorWood,3.2,.25,2.2,0,.72,1.7);
      interiorBox(room,interiorDark,5.5,1.05,1.4,0,.75,-.15);
      interiorBox(room,interiorWood,4.2,.18,1.6,-w/2+3,.85,d/2-2.5);
      interiorBox(room,interiorWall,4.2,1.2,.22,-w/2+3,1.5,d/2-3.3);
      if (family||mansion) {
        interiorBox(room,interiorWood,2.3,.24,1.8,-w/2+3,.7,1.3);
        interiorBox(room,interiorDark,2.4,1.1,.35,-w/2+3,1.25,.25);
      }
      if (mansion) {
        interiorBox(room,interiorDark,3.2,.18,1.2,w/2-3,1.35,-d/2+2.4);
        interiorBox(room,interiorGlass,2.8,.08,.8,w/2-3,1.48,-d/2+2.4);
        interiorBox(room,interiorFabric,2.2,.75,1.0,0,1.05,d/2-2.2);
      }
    }
    // Tier-specific finishing pass: layered rugs, framed art, wall-mounted media/storage,
    // greenery and distinct ceiling fixtures give every residence its own visual identity.
    const rugW=trailer?4.8:apartment?7.2:family?7.8:mansion?9:6.2;
    const rugD=trailer?3.1:apartment?4.2:family?4.6:mansion?5.4:3.8;
    const rugY=.385;
    interiorBox(room,interiorRugs[h.tier]||interiorRugs.starter,rugW,.035,rugD,0,rugY,.15);
    interiorBox(room,interiorGold,rugW*.82,.018,.045,0,rugY+.025,.15-rugD*.39);
    interiorBox(room,interiorGold,rugW*.82,.018,.045,0,rugY+.025,.15+rugD*.39);
    // Art panels flank the back window, avoiding the central glazing.
    for(const side of [-1,1]){
      const ax=side*(w*.29), artW=mansion?2.8:2.15, artZ=-d/2+.245;
      interiorBox(room,interiorGold,artW+.16,1.48,.09,ax,2.45,artZ);
      interiorBox(room,interiorGlass,artW,1.32,.055,ax,2.45,artZ+.055);
      interiorBox(room,interiorWarm,artW*.58,.055,.035,ax,2.45,artZ+.09);
    }
    if(trailer){
      // Compact, practical details: overhead storage and a small wall clock.
      interiorBox(room,interiorWood,3.1,.42,.55,4.5,2.65,-d/2+.65);
      interiorBox(room,interiorGold,.42,.42,.08,1.2,2.45,-d/2+.26);
      interiorPlant(room,w/2-1.35,-d/2+1.45,.72);
    }else if(apartment){
      interiorBox(room,interiorDark,3.6,1.35,.24,0,1.35,d/2-.55);
      interiorBox(room,interiorGlass,3.1,.88,.08,0,1.48,d/2-.39);
      interiorBox(room,interiorWood,4.4,.2,.7,-w/2+2.5,1.2,-d/2+1.15);
      for(let i=0;i<4;i++)interiorBox(room,interiorGold,.06,.34,.52,-w/2+1.1+i*.82,1.48,-d/2+1.15);
      interiorPlant(room,w/2-1.35,d/2-1.5,.9);
    }else if(mansion){
      interiorBox(room,interiorGold,5.6,.12,1.2,0,ht-.38,0);
      for(let i=0;i<3;i++)interiorBox(room,interiorWarm,.1,.62,.1,-.65+i*.65,ht-.75,0);
      interiorPlant(room,-w/2+1.4,-d/2+1.45,1.25);
      interiorPlant(room,w/2-1.4,d/2-1.5,1.15);
      interiorBox(room,interiorGold,4.8,.18,.55,0,.72,d/2-2.35);
      interiorBox(room,interiorDark,4.3,.82,.16,0,1.18,d/2-2.42);
    }else if(family){
      interiorBox(room,interiorWood,2.6,.7,.45,w/2-1.8,1.1,0);
      interiorBox(room,interiorFabric,1.9,.12,.52,w/2-1.8,1.5,0);
      interiorBox(room,interiorGold,.55,.12,.55,w/2-1.8,1.62,0);
      interiorPlant(room,w/2-1.35,-d/2+1.45,.85);
    }else{
      // Starter home gets a practical study nook rather than luxury accents.
      interiorBox(room,interiorWood,3.2,.18,1.05,w/2-2.2,1.05,-d/2+1.15);
      interiorBox(room,interiorDark,2.9,.8,.12,w/2-2.2,1.52,-d/2+1.25);
      interiorBox(room,interiorGold,.8,.08,.08,w/2-2.2,1.18,-d/2+.58);
      interiorPlant(room,w/2-1.35,d/2-1.35,.8);
    }
    // One tier-tuned ceiling bounce light; only the active room is visible at runtime.
    const ceilingColor=trailer?0xffb36a:apartment?0x9edcff:family?0xffd29b:mansion?0xffe0ae:0xffc27b;
    const ceilingGlow=new THREE.Mesh(new THREE.SphereGeometry(mansion ? .24 : .17,8,6),new THREE.MeshBasicMaterial({color:ceilingColor}));
    ceilingGlow.position.set(0,ht-.2,0);room.add(ceilingGlow);
    const ceilingLight=new THREE.PointLight(ceilingColor,mansion?1.45:apartment?1.1:.85,mansion?18:13,2);
    ceilingLight.position.set(0,ht-.45,0);room.add(ceilingLight);
    // A real hinged door makes the threshold readable. It animates with the active residence
    // and is kept outside the walking lane when open; no external model is required.
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-1.55, .18, d/2-.12);
    room.add(doorPivot);
    const doorLeaf = interiorBox(doorPivot, interiorWood, 3.1, 2.65, .14, 1.55, 1.325, 0);
    doorLeaf.castShadow = true;
    interiorBox(doorPivot, interiorWarm, .07, .07, .18, .18, 2.36, .02);
    // Local furniture footprints used by the interior movement guard (X/Z half-extents).
    const obstacles = [];
    const obstacle = (x,z,hw,hd) => obstacles.push({x,z,hw,hd});
    if (trailer) {
      obstacle(-5,-3.7,2.85,1.55); obstacle(4,3.2,2.95,.9); obstacle(-1,3.1,1.35,1.05);
    } else if (apartment) {
      obstacle(-6,-5,3.25,1.85); obstacle(5,-5,3.0,1.35); obstacle(6,3.5,3.15,.95); obstacle(-1,3.7,1.65,1.25);
    } else {
      const collisionBedW=mansion?7:family?6:5.5, collisionBedZ=-d/2+4;
      obstacle(-w/2+4,collisionBedZ,collisionBedW/2+.2,2.15); obstacle(0,-.15,2.95,.9); obstacle(0,1.7,1.85,1.25);
      obstacle(-w/2+3,d/2-2.5,2.25,.95);
      if (family||mansion) obstacle(-w/2+3,1.3,1.35,.9);
      if (mansion) obstacle(w/2-3,-d/2+2.4,1.8,.8);
    }
    // Practical lamps and a small entry mat make the threshold legible.
    interiorBox(room,interiorWood,3.1,.08,1.25,0,.42,d/2-1.2);
    interiorBox(room,interiorDark,.22,2.8,.18,-1.55,1.65,d/2-.25);
    interiorBox(room,interiorDark,.22,2.8,.18,1.55,1.65,d/2-.25);
    interiorLamp(room,-w*.32,3.3,-d*.22);
    interiorLamp(room,w*.30,3.3,d*.18,mansion?0xffd7a0:0xffb76b);
    if (apartment||mansion) interiorLamp(room,0,3.4,0,0x8ddfff);
    const label=new THREE.Mesh(new THREE.BoxGeometry(1.8,.32,.06),new THREE.MeshBasicMaterial({color:0xffb45b}));
    label.position.set(0,2.7,d/2-.25); room.add(label);
    return {id:h.propertyId,tier:h.tier,group:room,yaw:lot.rotation.y,doorPivot,obstacles,localSpawn:new THREE.Vector3(0,.5,d/2-3),localExit:new THREE.Vector3(0,.5,d/2-1.2),exteriorLocal:new THREE.Vector3(h.x,0,h.z+h.d/2+5),halfW:w/2-.6,halfD:d/2-.6,halfH:ht};
  };
  homes.forEach((h,i)=>interiorRooms[h.propertyId]=makeInterior(h,i));
  lot.updateMatrixWorld(true);
  for (const room of Object.values(interiorRooms)) {
    room.spawn=room.group.localToWorld(room.localSpawn.clone());
    room.exit=room.group.localToWorld(room.localExit.clone());
    room.exterior=lot.localToWorld(room.exteriorLocal.clone());
    room.yaw=lot.rotation.y;
  }
  window.__estateRooms=interiorRooms;
  // Smoothly swing the active residence door open and close it after exit.
  anim.push((t,dt=1/60)=>{const active=window.__estateInteriorId;for(const r of Object.values(interiorRooms)){const target=active===r.id?1.35:0;r.doorPivot.rotation.y+=(target-r.doorPivot.rotation.y)*Math.min(1,dt*8)}});
  // Keep the third-person camera inside the active room so it cannot clip through
  // exterior walls or show the world outside the interior while turning in tight spaces.
  window.__estateCameraGuard=(cameraPos)=>{
    const r=interiorRooms[window.__estateInteriorId]; if(!r)return cameraPos;
    const p=r.group.worldToLocal(cameraPos.clone());
    p.x=THREE.MathUtils.clamp(p.x,-r.halfW+.35,r.halfW-.35);
    p.z=THREE.MathUtils.clamp(p.z,-r.halfD+.45,r.halfD-.45);
    p.y=THREE.MathUtils.clamp(p.y,.9,r.halfH-.35);
    return r.group.localToWorld(p);
  };
  // Leave the active residence without moving the player (fly/orbit/travel/tour/respawn
  // relocated them). The guard must never yank a far-away player back into the room.
  window.__estateAutoExit=()=>{
    const r=interiorRooms[window.__estateInteriorId]; if(r)r.group.visible=false;
    window.__estateInteriorId=null;window.__estateAccess=null;window.__estateTourMode=false;
    document.getElementById('estateInteriorHud')?.remove();
  };
  window.__estateInteriorGuard=(pos,vel)=>{
    const id=window.__estateInteriorId, r=interiorRooms[id]; if(!r)return false;
    const p=r.group.worldToLocal(pos.clone());
    if(Math.abs(p.x)>r.halfW+3||Math.abs(p.z)>r.halfD+3||p.y>r.halfH+6){window.__estateAutoExit();return false;}
    p.x=THREE.MathUtils.clamp(p.x,-r.halfW,r.halfW);
    p.z=THREE.MathUtils.clamp(p.z,-r.halfD,r.halfD);
    // Preserve a clear central lane from spawn to the front door/exit. Furniture
    // footprints must never push the player sideways into a wall at the threshold.
    const inEntryLane=Math.abs(p.x)<1.85&&p.z>r.halfD-4.4;
    if(!inEntryLane)for(const o of r.obstacles){const dx=p.x-o.x,dz=p.z-o.z,ox=o.hw+.38-Math.abs(dx),oz=o.hd+.38-Math.abs(dz);if(ox>0&&oz>0){if(ox<oz)p.x=o.x+Math.sign(dx||1)*(o.hw+.38);else p.z=o.z+Math.sign(dz||1)*(o.hd+.38);}}
    p.x=THREE.MathUtils.clamp(p.x,-r.halfW,r.halfW);p.z=THREE.MathUtils.clamp(p.z,-r.halfD,r.halfD);
    p.y=Math.max(.45,p.y);
    pos.copy(r.group.localToWorld(p)); if(vel&&pos.y<=.46)vel.y=0; return true;
  };
  window.__interactors=window.__interactors||[];
  window.__interactors.push(p=>{
    const active=window.__estateInteriorId;
    if(active&&interiorRooms[active]){
      const r=interiorRooms[active],d=Math.hypot(p.x-r.exit.x,p.z-r.exit.z);
      if(d<4.5)return {d,label:'Exit residence',act:()=>window.__estateExit&&window.__estateExit()};
      return null;
    }
    let best=null;
    // Far-shore exteriors are retired; only the exit of an already-open room remains.
    return best;
  });
  const deepC=lakeC.clone().addScaledVector(side,CITY_LAKE_DIMENSIONS.deepOffset);
  return { beach:{placementFound:beachPlacementFound,origin:parkOrigin,junction:beachRoadJunction,route:beachDrivePath,contains:inBeach,walkEnd,parkingPreview,visitorWorld}, lakeC, deepC, lotC, islandEntrance, bridgeStart, bridgeLength, cityIsland, inCityIsland, maxR, dir, side, D, Wd, rho, inLake: (x, z, pad = 0) => inside(x, z, lakeC, pad) && !inCityIsland(x,z), cityEdge, yaw, toNear, toFar, roadO, roadLen, hwJoin, hwOff: HW_OFF };
}
const ESTATE_TIER_INFO = { trailer:{label:'Trailer Home',units:1}, apartment:{label:'Apartment Unit',units:2}, starter:{label:'Two-Bedroom Starter Home',units:3}, family:{label:'Four-Bedroom Family Home',units:5}, mansion:{label:'Luxury Lakefront Mansion',units:10} };
const ESTATE_PLOTS = [{id:'trailer-01',tier:'trailer',address:'Estates Row 01'},{id:'trailer-02',tier:'trailer',address:'Estates Row 02'},{id:'apartment-01',tier:'apartment',address:'Lakeview Apartments'},{id:'starter-01',tier:'starter',address:'Starter Lane 01'},{id:'starter-02',tier:'starter',address:'Starter Lane 02'},{id:'family-01',tier:'family',address:'Family Crescent 01'},{id:'family-02',tier:'family',address:'Family Crescent 02'},{id:'mansion-01',tier:'mansion',address:'Lakefront Estate 01'},{id:'mansion-02',tier:'mansion',address:'Lakefront Estate 02'}];
export const estateCard = (propertyId = '') => {
  const p=ESTATE_PLOTS.find(x=>x.id===propertyId);
  const link='<a href="estate-properties.html#owned" style="display:block;padding:12px;color:#a7d3ff">Owned properties, live sales &amp; wallet rewards</a>';
  if(p){const t=ESTATE_TIER_INFO[p.tier];return `<button class="x" aria-label="Close">✕</button><h2 style="color:#ffb040">🏡 ${t.label}</h2><p><b>${p.address}</b></p><p>Property ID: <code>${p.id}</code></p><button type="button" class="estate-enter" style="display:block;width:100%;margin:12px 0;padding:12px;border:1px solid #ffb45b;border-radius:9px;background:#332014;color:#ffe0b1;font:700 14px system-ui;cursor:pointer">🚪 Enter this residence</button><p>Owners and invited guests have permission-controlled access. Sign in with Xaman to check the current server price and purchase availability below.</p>${link}<p>Rewards depend on verified distributable earnings. No earnings means no new rewards; no fixed payout rate is promised.</p>`;}
  return `<button class="x" aria-label="Close">✕</button><h2 style="color:#ffb040">🏡 BURN CITY ESTATES</h2><p>Explore Estates Island, check current property availability, and view your verified property shares and wallet payments.</p>${link}<p>Current sales and reward status are checked with the server. Earnings vary and rewards are not guaranteed.</p>`;
};
