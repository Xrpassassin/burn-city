// Burn City traffic realism (Nov 27, 2026): right-hand lanes, signal phases with a protected left arrow, IDM queues,
// slowing + signalling for turns, yielding to pedestrians and sirens, time-of-day density, 8 vehicle types in ONE
// instanced draw (+1 draw for all their lights), turn arrows, Market Street wired into the road graph, and Main Street
// shops with hours, lit windows and awnings. The simulation lives in traffic-core.mjs (pure, node-tested).
// Kill switch: ?traffic=classic (the old left-hand loop cars, no new markings or shop hours). HANDOFF: "Traffic realism".
import { npcLife, npcObserve } from './npc-life.mjs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TC from './traffic-core.mjs';
import { installPedSignals } from './city-ped-signals-render.mjs';
import { SHARED_TRAFFIC, SHARED_COURIER_DRIVER, sharedTrafficLane, sharedTrafficVisual, sharedTrafficFootprint, sharedCourierNearbyPhase, sharedCourierNameplate, sharedCourierNameplateAnchor } from './city-shared-traffic-core.mjs';
import {WEST_CURB,WEST_FAR,westCrossingRow,westCrosswalk} from './city-officer-crossing-core.mjs';
import {MART_CURB,MART_FAR,martVisitRow,martCrosswalk} from './city-officer-mart-visit-core.mjs';
import {NW_LAYOUT_V,NW_CURB,NW_FAR,nwCrossingRow,nwCrosswalk,nwRenderedGeometry} from './city-officer-nw-crossing-core.mjs';
import {CITY_CURB_FLEET} from './city-curb-fleet.mjs';
import {CARJACK,carjackOn} from './carjack-core.mjs';
import {loadStreetFleetData,streetFleetStyle,streetFleetEnabled,writeConditionVapour,courierWindowMask,courierWindowGLSL,cabinGlass,cabinGlassGLSL} from './traffic-art.mjs';
import {occupantsOn} from './traffic-occupants-core.mjs';
import {fleetWearSurface} from './city-vehicle-wear.mjs';
import { planLink as TC_planLink, BLVD } from './market-boulevard-core.mjs';

const Q = new URLSearchParams(location.search);
const CLASSIC = Q.get('traffic') === 'classic';
const LOANER_PREVIEW = Q.get('garage') === 'preview';
const WEAR_PREVIEW=LOANER_PREVIEW&&Q.get('vehicle-wear')==='1';
const TEST = Q.has('traffictest') || Q.get('debug') === '1';
const TINT = occupantsOn(location.search);   // seated drivers + see-through glass (?occupants=0 / ?caranim=0 = off)
const TR = window.__traffic = { on: false, ready: false, classic: CLASSIC, error: null, update: null, ped: null, stats: () => ({ on: false, classic: CLASSIC }) };

// ------------------------------------------------------------ vehicle models (local: +z forward, x right-hand = -x)
function part(g, col, vt) {
  g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new THREE.Color(col), a = new Float32Array(n * 3), t = new Float32Array(n).fill(vt);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('vt', new THREE.BufferAttribute(t, 1));
  if(WEAR_PREVIEW)g.setAttribute('wearSurface',new THREE.Uint8BufferAttribute(new Uint8Array(n).fill(col===GLASS?1:col===TYRE?2:0),1)); if (g.attributes.uv) g.deleteAttribute('uv'); return g;
}
// Lazily reused by the authored INFAMOUS parking bay; no traffic agent or simulation.
TR.makeParkedSedan=()=>new THREE.Mesh(vehicleGeo(0),new THREE.MeshStandardMaterial({vertexColors:true,color:0x849bac,roughness:.51,metalness:.24}));
const PAINT = 0xffffff, GLASS = 0x0b0f16, TYRE = 0x0a0a0c, TRIM = 0x22252b, CHROME = 0x8a9098;
function vehicleGeo(only = -1) {
  const all = [];
  const B = (vt, w, h, d, x, y, z, col) => { if(only<0||only===vt)all.push(part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col, vt)); };
  const wheels = (vt, xs, zs, r = .34) => { if(only>=0&&only!==vt)return; for (const x of xs) for (const z of zs) all.push(part(new THREE.CylinderGeometry(r, r, .26, 8).rotateZ(Math.PI / 2).translate(x, r, z), TYRE, vt)); };
  // 0 sedan
  B(0, 1.8, .52, 4.3, 0, .56, 0, PAINT); B(0, 1.56, .46, 2.0, 0, 1.03, -.2, GLASS); B(0, 1.5, .06, 1.8, 0, 1.28, -.25, PAINT); B(0, 1.82, .16, .2, 0, .42, 2.12, TRIM); B(0, 1.82, .16, .2, 0, .42, -2.12, TRIM); wheels(0, [-.86, .86], [1.32, -1.32]);
  // 1 hatchback
  B(1, 1.72, .52, 3.7, 0, .56, 0, PAINT); B(1, 1.5, .5, 1.95, 0, 1.05, -.42, GLASS); B(1, 1.46, .06, 1.8, 0, 1.31, -.45, PAINT); B(1, 1.74, .16, .2, 0, .42, 1.82, TRIM); wheels(1, [-.82, .82], [1.12, -1.12], .32);
  // 2 SUV
  B(2, 1.9, .72, 4.6, 0, .74, 0, PAINT); B(2, 1.76, .58, 2.7, 0, 1.39, -.4, GLASS); B(2, 1.7, .07, 2.6, 0, 1.71, -.4, PAINT); B(2, .06, .06, 2.4, .7, 1.78, -.4, CHROME); B(2, .06, .06, 2.4, -.7, 1.78, -.4, CHROME); B(2, 1.92, .2, .2, 0, .5, 2.27, TRIM); wheels(2, [-.9, .9], [1.45, -1.45], .4);
  // 3 pickup
  B(3, 1.95, .72, 2.3, 0, .76, 1.35, PAINT); B(3, 1.8, .56, 1.5, 0, 1.4, .75, GLASS); B(3, 1.74, .07, 1.4, 0, 1.71, .75, PAINT); B(3, 1.95, .3, 2.6, 0, .55, -1.25, PAINT);
  B(3, .1, .5, 2.6, .92, .95, -1.25, PAINT); B(3, .1, .5, 2.6, -.92, .95, -1.25, PAINT); B(3, 1.95, .5, .1, 0, .95, -2.52, PAINT); B(3, 1.95, .5, .1, 0, .95, .03, PAINT); wheels(3, [-.92, .92], [1.7, -1.6], .4);
  // 4 van
  B(4, 1.95, 1.75, 4.2, 0, 1.22, -.35, PAINT); B(4, 1.95, .9, .9, 0, .8, 2.05, PAINT); B(4, 1.86, .62, .6, 0, 1.55, 1.75, GLASS); B(4, 1.97, .42, 1.2, 0, 1.6, .9, GLASS); wheels(4, [-.9, .9], [1.75, -1.6], .36);
  // 5 taxi (sedan + roof sign)
  B(5, 1.8, .52, 4.3, 0, .56, 0, PAINT); B(5, 1.56, .46, 2.0, 0, 1.03, -.2, GLASS); B(5, 1.5, .06, 1.8, 0, 1.28, -.25, PAINT); B(5, .72, .22, .26, 0, 1.42, -.2, 0xfff4cc); B(5, 1.82, .16, .2, 0, .42, 2.12, TRIM); wheels(5, [-.86, .86], [1.32, -1.32]);
  // 6 box truck (cab painted, cargo box takes the paint too: whites / greys / a red one)
  B(6, 2.2, 1.6, 1.9, 0, 1.25, 2.4, PAINT); B(6, 2.1, .75, .1, 0, 1.6, 3.36, GLASS); B(6, 2.3, 2.6, 4.6, 0, 1.95, -.85, PAINT); B(6, 2.32, .2, 4.62, 0, .72, -.85, TRIM); wheels(6, [-1.0, 1.0], [2.5, -1.9, -2.6], .45);
  // 7 bus
  B(7, 2.45, 2.55, 9.0, 0, 1.68, 0, PAINT); B(7, 2.47, .85, 7.6, 0, 2.05, -.4, GLASS); B(7, 2.3, .95, .1, 0, 2.0, 4.51, GLASS); B(7, 2.0, .2, 7.0, 0, 3.02, -.3, TRIM); wheels(7, [-1.08, 1.08], [3.0, -2.9], .48);
  return mergeGeometries(all, false);
}
// head / tail / indicator points per type: [x, y, zFront, zRear]
const LIGHT = [[.62, .62, 2.16, -2.16], [.6, .62, 1.86, -1.86], [.68, .86, 2.31, -2.31], [.7, .86, 2.5, -2.58], [.72, .9, 2.5, -2.46], [.62, .62, 2.16, -2.16], [.85, 1.0, 3.36, -3.17], [.95, .9, 4.51, -4.51]];

function vehicleMaterial(preview, streetFleet=false,courierWindow=false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: streetFleet ? .31 : .55, roughness:streetFleet ? .53 : .35, envMapIntensity: 1 });
  m.onBeforeCompile = sh => {
    if(streetFleet){
      const color=THREE.ShaderChunk.color_vertex.replace('vColor.xyz *= instanceColor.xyz;','vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, paintMask);');
      sh.vertexShader='attribute float paintMask;\n'+sh.vertexShader.replace('#include <color_vertex>',color);
      // Tinted see-through cabins (seated drivers, traffic-occupants.mjs); ?occupants=0 keeps the opaque glass.
      if(TINT){
        sh.vertexShader='attribute vec4 cabinBand;\nvarying vec4 vCabinBand;\nvarying vec3 vCabinLocal;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCabinBand=cabinBand;vCabinLocal=position;');
        sh.fragmentShader='varying vec4 vCabinBand;\nvarying vec3 vCabinLocal;\n'+sh.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+cabinGlassGLSL);
      }
      if(courierWindow){
        sh.vertexShader='attribute float courierGlass;\nattribute float iCourierWindow;\nvarying float vCourierOpen;\nvarying vec3 vCourierLocal;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCourierOpen=max(courierGlass,paintMask)*iCourierWindow;vCourierLocal=position;');
        sh.fragmentShader='varying float vCourierOpen;\nvarying vec3 vCourierLocal;\n'+sh.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nif(vCourierOpen>.5&&${courierWindowGLSL})discard;`);
      }
      return;
    }
    sh.vertexShader = 'attribute float vt;\nattribute float iType;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (abs(vt - iType) > .5) transformed = vec3(0.);');
  };
  if(preview){
    const original=m.onBeforeCompile;
    m.onBeforeCompile=sh=>{
      original(sh);
      sh.vertexShader='attribute vec4 iCrash;\nattribute vec2 iFootprint;\n'+sh.vertexShader.replace(
        '#include <begin_vertex>',`#include <begin_vertex>
        float forward = transformed.z / max(iFootprint.y, 0.1);
        float side = transformed.x / max(iFootprint.x, 0.1);
        float nose = iCrash.x * smoothstep(0.43, 1.0, forward);
        float rear = iCrash.y * smoothstep(0.43, 1.0, -forward);
        float rightHit = iCrash.z * smoothstep(0.64, 1.0, side);
        float leftHit = iCrash.w * smoothstep(0.64, 1.0, -side);
        transformed.z += 0.28 * (rear-nose);
        transformed.x += 0.16 * (leftHit-rightHit);
        transformed.y -= 0.09 * max(max(nose,rear),max(rightHit,leftHit));
        #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
          vColor.rgb *= 1.0 - 0.52 * max(max(nose,rear),max(rightHit,leftHit));
        #endif
      `);
    };
  }
  if(WEAR_PREVIEW){
    const prior=m.onBeforeCompile;
    m.onBeforeCompile=sh=>{
      prior(sh);
      sh.vertexShader=`attribute float wearSurface;
attribute float iGlassDamage;
attribute vec4 iFlatTires;
varying float vGlassDamage;
varying vec3 vWearLocal;
`+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vWearLocal=position;
vGlassDamage=wearSurface==1.0?iGlassDamage:0.0;
if(wearSurface==2.0){
 float deflate=position.z>=0.0?(position.x>=0.0?iFlatTires.x:iFlatTires.y):(position.x>=0.0?iFlatTires.z:iFlatTires.w);
 transformed.y *= 1.0-.26*deflate;
 transformed.x *= 1.0+.095*deflate*(1.0-smoothstep(.06,.45,position.y));
}`);
      sh.fragmentShader=`varying float vGlassDamage;
varying vec3 vWearLocal;
`+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
if(vGlassDamage>.5){
 vec2 glass=vec2(vWearLocal.x+vWearLocal.z*.66,vWearLocal.y);
 vec2 h=glass*vec2(17.,24.);
 float chip=fract(sin(dot(floor(h),vec2(12.9898,78.233)))*43758.5453);
 if(vGlassDamage>1.5 && chip>.29) discard;
 float edge=abs(fract(h.x+h.y*.31)-.5);
 float cracks=1.-smoothstep(.014,.054,edge);
 diffuseColor.rgb=mix(diffuseColor.rgb*.74,vec3(.58,.71,.75),cracks*.82);
}`);
    };
  }
  m.customProgramCacheKey = () => (WEAR_PREVIEW?'wear-':'')+(streetFleet?(TINT?'street-tint-':'street-'):'classic-')+(courierWindow?'courier-window-':'')+(preview?'bc-traffic-veh-impact':'bc-traffic-veh-1'); return m;
}
function spriteTex() { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); return t; }

// ------------------------------------------------------------ road paint: turn arrows + STOP (one atlas, one instanced draw)
function arrowAtlas() {
  const W = 512, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.clearRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  const shaft = (cx) => { g.lineWidth = 9; g.beginPath(); g.moveTo(cx, 120); g.lineTo(cx, 52); g.stroke(); };
  const head = (x, y, ang) => { g.save(); g.translate(x, y); g.rotate(ang); g.beginPath(); g.moveTo(0, -20); g.lineTo(15, 4); g.lineTo(-15, 4); g.closePath(); g.fill(); g.restore(); };
  const S = cx => { shaft(cx); g.lineWidth = 9; g.beginPath(); g.moveTo(cx, 52); g.lineTo(cx, 24); g.stroke(); head(cx, 18, 0); };
  const Lt = (cx, d) => { g.lineWidth = 9; g.beginPath(); g.moveTo(cx, 120); g.lineTo(cx, 66); g.quadraticCurveTo(cx, 44, cx + d * 22, 44); g.lineTo(cx + d * 30, 44); g.stroke(); head(cx + d * 34, 44, d * Math.PI / 2); };
  // cells (64 px wide each): 0 S, 1 L, 2 R, 3 S+L, 4 S+R, 5 L+R
  const cells = [[S], [c => Lt(c, -1)], [c => Lt(c, 1)], [S, c => Lt(c, -1)], [S, c => Lt(c, 1)], [c => Lt(c, -1), c => Lt(c, 1)]];
  cells.forEach((fs, i) => { for (const f of fs) f(i * 64 + 32); });
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
}

// ------------------------------------------------------------ main
function build() {
  // app.js establishes the city identity after module import, before traffic build.
  const CURB_FLEET=window.__cityScene==='xrpl';
  const VEHICLE_DAMAGE=LOANER_PREVIEW||CURB_FLEET;
  const STREET_FLEET = streetFleetEnabled(Q.get('street-fleet'),window.__cityScene);
  const c = window.__city, L = window.__cityLife, S = c.S, tier = c.TIER || 'medium', LOW = tier === 'low';
  const st = c.streets, sIdx = s => st.indexOf(s);
  const junctions = (L.signals || []).map(p => ({ x: p.x, z: p.z, s: p.s.map(sIdx), off: p.off, signal: true, ref: p }));
  const cap = Q.get('traffic') && isFinite(+Q.get('traffic')) ? +Q.get('traffic') : LOW ? 64 : tier === 'medium' ? 150 : 260;
  const base = st.map(s => s.type === 'ring' ? { type: 'ring', c: { x: s.c.x, z: s.c.z }, r: s.r } : { type: 'line', kind: s.kind, a: { x: s.a.x, z: s.a.z }, b: { x: s.b.x, z: s.b.z } });
  let sim = TC.createSim({ streets: base, junctions, cap, seed: 11 });
  const grp = new THREE.Group(); grp.name = 'traffic'; S.add(grp);
  // Paired pedestrian signals at existing signalised zebra crossings, driven by the same traffic clock and
  // crossing phase the pedestrians use. Visual only. Placed after the street furniture exists so the poles
  // avoid it, and they never move or displace any existing prop, route or collider.
  let pedSignals = null;
  if (!Q.has('nopedheads')) {
    let tries = 0;
    const placePedSignals = () => {
      const SP = window.__streetProps;
      if (!SP && !Q.has('noprops') && tries++ < 50) { setTimeout(placePedSignals, 300); return; }
      try {
        const lampPosts = window.__props?.lights ?? [], props = SP?.taken ?? [];
        pedSignals = installPedSignals({ scene: grp, graph: sim.G, tier, free: (x, z, r) =>
          !c.colliders.some(o => o.r > 0 && Math.hypot(x - o.x, z - o.z) < o.r + r + .35) &&
          !(L.taken || []).some(o => Math.hypot(x - o.x, z - o.z) < o.r + r + .8) &&
          !props.some(o => Math.hypot(x - o.x, z - o.z) < o.r + r + .6) &&
          !lampPosts.some(([a, b]) => Math.hypot(x - a, z - b) < .9) &&
          !window.__estate?.beach?.contains(x, z, r) &&
          !window.__estate?.inLake?.(x, z, r) && Math.abs(c.groundAt(x, z, 3)) < .18
        });
        // No new colliders: the poles stand outside the sidewalk edge, and leaving the collider list untouched keeps
        // later road planning (Market Street link), NPC avoidance and every existing collision exactly as on main.
      } catch (e) { console.warn('pedestrian signals', e); }
      TR.pedSignals = pedSignals;
    };
    placePedSignals();
  }

  // vehicles: one instanced draw; per-instance type + paint; packed so only visible cars are submitted
  const N = cap + (LOANER_PREVIEW ? 8 : 0) + (CURB_FLEET ? CITY_CURB_FLEET.length + 1 + CARJACK.roomCap : 0), geo = vehicleGeo(), iType = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); iType.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iType', iType);
  const impact = VEHICLE_DAMAGE ? new THREE.InstancedBufferAttribute(new Float32Array(N*4),4).setUsage(THREE.DynamicDrawUsage) : null;
  const footprint = VEHICLE_DAMAGE ? new THREE.InstancedBufferAttribute(new Float32Array(N*2),2).setUsage(THREE.DynamicDrawUsage) : null;
  if(impact){geo.setAttribute('iCrash',impact);geo.setAttribute('iFootprint',footprint);}
  const wearBuffers=g=>{
    if(!WEAR_PREVIEW)return null;
    const glass=new THREE.InstancedBufferAttribute(new Float32Array(N),1).setUsage(THREE.DynamicDrawUsage);
    const tires=new THREE.InstancedBufferAttribute(new Float32Array(N*4),4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iGlassDamage',glass);g.setAttribute('iFlatTires',tires);
    return {glass,tires};
  };
  const legacyWear=wearBuffers(geo);
  const veh = new THREE.InstancedMesh(geo, vehicleMaterial(VEHICLE_DAMAGE), N); veh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); veh.frustumCulled = false; veh.count = 0; veh.name = 'traffic-vehicles'; veh.userData.traffic = true;
  veh.setColorAt(0, new THREE.Color(1, 1, 1)); grp.add(veh);
  let fleet=null, fleetFailed=false, seated=null;
  if(STREET_FLEET)void loadStreetFleetData()
    .then(decoded=>{
      const shared=vehicleMaterial(VEHICLE_DAMAGE,true),glassMask=courierWindowMask(decoded[0]);
      const courierMaterial=glassMask?vehicleMaterial(VEHICLE_DAMAGE,true,true):null;
      fleet=decoded.map((raw,type)=>{
        const part=TINT?cabinGlass(raw):raw,g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(part.positions,3));
        g.setAttribute('normal',new THREE.Int8BufferAttribute(part.normals,3,true));
        g.setAttribute('color',new THREE.Uint8BufferAttribute(part.color,3,true));
        g.setAttribute('paintMask',new THREE.Uint8BufferAttribute(part.paint,1,true));
        g.setIndex(new THREE.Uint16BufferAttribute(part.indices,1));
        if(TINT)g.setAttribute('cabinBand',new THREE.Float32BufferAttribute(part.band??new Float32Array(part.paint.length*4),4));
        if(WEAR_PREVIEW)g.setAttribute('wearSurface',new THREE.Uint8BufferAttribute(part.paint.map((v,i)=>fleetWearSurface(...part.color.slice(i*3,i*3+3),v)),1));
        const wear=wearBuffers(g);
        const dents=VEHICLE_DAMAGE?new THREE.InstancedBufferAttribute(new Float32Array(N*4),4).setUsage(THREE.DynamicDrawUsage):null;
        const size=VEHICLE_DAMAGE?new THREE.InstancedBufferAttribute(new Float32Array(N*2),2).setUsage(THREE.DynamicDrawUsage):null;
        if(dents){g.setAttribute('iCrash',dents);g.setAttribute('iFootprint',size);}
        const window=type===0&&glassMask?new THREE.InstancedBufferAttribute(new Float32Array(N),1).setUsage(THREE.DynamicDrawUsage):null;
        if(window){const mask=new Uint8Array(part.paint.length);mask.set(glassMask);g.setAttribute('courierGlass',new THREE.Uint8BufferAttribute(mask,1,true));g.setAttribute('iCourierWindow',window);}
        const mesh=new THREE.InstancedMesh(g,window?courierMaterial:shared,N);
        mesh.setColorAt(0,new THREE.Color(1,1,1));
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count=0;mesh.frustumCulled=false;mesh.name='street-fleet-'+type;mesh.userData.traffic=true;grp.add(mesh);
        return {mesh,dents,size,wear,window,lamps:part.lamps,count:0};
      });
      veh.visible=false;veh.count=0;
      // Seated drivers / passengers behind the tinted glass (traffic-occupants.mjs); loaded after the fleet.
      if(TINT)void import('./traffic-occupants.mjs').then(({createTrafficOccupants})=>{seated=TR.occupants=window.__trafficOccupants=createTrafficOccupants(c,{group:grp,tier});}).catch(e=>console.warn('occupants',e));
    }).catch(()=>{fleetFailed=true;});
  // lights: 6 points per car (2 head, 2 tail/brake, 2 indicators), additive sprites, one draw
  const lp = new Float32Array((N * 6 + (LOANER_PREVIEW ? 8 : 0)) * 3), lc = new Float32Array((N * 6 + (LOANER_PREVIEW ? 8 : 0)) * 3), lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3).setUsage(THREE.DynamicDrawUsage)); lg.setDrawRange(0, 0);
  const lights = new THREE.Points(lg, new THREE.PointsMaterial({ size: 1.1, map: spriteTex(), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, sizeAttenuation: true, toneMapped: false }));
  lights.frustumCulled = false; lights.name = 'traffic-lights'; grp.add(lights);
  // One small, non-additive, near-car batch. Healthy traffic gets no extra draw.
  // Same sprite texture as lamp glows; alpha and colour are render-only.
  const vapour=VEHICLE_DAMAGE?new THREE.BufferGeometry():null;
  let vapourMesh=null;
  if(vapour){
    vapour.setAttribute('position',new THREE.BufferAttribute(new Float32Array(32*3),3).setUsage(THREE.DynamicDrawUsage));
    vapour.setAttribute('color',new THREE.BufferAttribute(new Float32Array(32*4),4).setUsage(THREE.DynamicDrawUsage));
    vapour.setDrawRange(0,0);
    const material=new THREE.PointsMaterial({size:1.35,map:lights.material.map,vertexColors:true,transparent:true,depthWrite:false,sizeAttenuation:true});
    vapourMesh=new THREE.Points(vapour,material);
    vapourMesh.frustumCulled=false;vapourMesh.visible=false;vapourMesh.name='traffic-condition-vapour';grp.add(vapourMesh);
  }

  // turn arrows + STOP legends painted in the approach lanes (one instanced draw, atlas cells by instance attribute)
  const arrowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: { map: { value: arrowAtlas() }, day: c.U.day },
    vertexShader: 'attribute float aCell;varying vec2 vU;void main(){vU=vec2((uv.x+aCell)/8.,uv.y);gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform sampler2D map;uniform float day;varying vec2 vU;void main(){float a=texture2D(map,vU).a;if(a<.05)discard;gl_FragColor=vec4(vec3(.86,.86,.82)*mix(.42,1.,day),a*.9);}' });
  let arrows = null;
  function paintArrows() {
    if (arrows) { grp.remove(arrows); arrows.geometry.dispose(); arrows = null; }
    const list = [];
    for (const l of sim.G.road) {
      if (l.toJ < 0 || l.L < 16) continue; const J = sim.G.juncs[l.toJ], mv = new Set(l.outs.map(o => o.move));
      const cell = mv.has('S') && mv.has('L') ? 3 : mv.has('S') && mv.has('R') ? 4 : mv.has('L') && mv.has('R') ? 5 : mv.has('L') ? 1 : mv.has('R') ? 2 : 0;
      const p = TC.lanePoint(l, l.L - 9, { i: 0 }); list.push({ x: p.x, z: p.z, yaw: Math.atan2(p.hx, p.hz), cell });
    }
    if (!list.length) return;
    const pg = new THREE.PlaneGeometry(1.1, 2.2).rotateX(-Math.PI / 2).rotateY(Math.PI); const cellA = new THREE.InstancedBufferAttribute(new Float32Array(list.map(o => o.cell)), 1); pg.setAttribute('aCell', cellA);
    arrows = new THREE.InstancedMesh(pg, arrowMat, list.length); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    list.forEach((o, i) => { q.setFromAxisAngle(up, o.yaw); m.compose(v.set(o.x, .115, o.z), q, one); arrows.setMatrixAt(i, m); });
    arrows.name = 'traffic-arrows'; arrows.renderOrder = 1; arrows.computeBoundingSphere(); grp.add(arrows); TR.arrowCount = list.length;
  }
  paintArrows();

  // signal heads follow the new plan (ball + left arrow lamp) via citylife's hook
  // junctions whose only side street is a too-short link run in flashing mode (the ring has priority): amber on the ring, red on the link
  let flashRef = new Set(); const syncFlash = () => { flashRef = new Set(); sim.G.juncs.forEach((J, k) => { if (J.flash && junctions[k]) flashRef.add(junctions[k].ref); }); };
  syncFlash();
  L.phaseFn = (p, t, g) => { if (flashRef.has(p)) return (t * 1.1) % 1 < .5 ? (g === 0 ? 'y' : 'r') : 'o'; const s = TC.signalState(p.off, t, g); return s.thru; };
  L.arrowFn = (p, t, g) => flashRef.has(p) ? null : TC.lampState(p.off, t, g).arrow;

  // ---------------- pedestrians: wait at the curb, cross on the walk phase; cars yield to anyone on a crosswalk
  let PX = TC.pedCrossings(sim.G); const now = () => performance.now() / 1000; let tSig = now();
  // avenue walkers reaching a junction cross the avenue on its crosswalk (walk phase), then head back along the other sidewalk
  const avenueCrossings = () => { const m = new Map(); sim.G.juncs.forEach(J => { for (const si of J.s) { const s = base[si]; if (!s || s.type !== 'line' || si >= st.length) continue; const k = J.xw.findIndex(w => w.street === si); if (k < 0) continue;
    const w = J.xw[k], end = Math.hypot(J.x - s.a.x, J.z - s.a.z) < Math.hypot(J.x - s.b.x, J.z - s.b.z) ? 'a' : 'b'; if (!m.has(si)) m.set(si, {}); m.get(si)[end] = { J, k, m: TC.mOn(s, w.x, w.z) }; } }); return m; };
  let AV = avenueCrossings();
  // Only the real room-managed officer crossing can hold this actual
  // existing painted crosswalk; decorative traffic is still per-client.
  let sharedWest=null,sharedNorth=null,sharedNW=null;
  const occ = (J, k) => J.ped[k] > tSig - .25 || (sharedWest?.junction===J&&sharedWest.index===k)||(sharedNorth?.junction===J&&sharedNorth.index===k)||(sharedNW?.junction===J&&sharedNW.index===k);
  TR.ped = (q, dt) => {
    const s = q.s, si = sIdx(s); if (si < 0) return false;
    if (s.type !== 'ring') {   // avenue walkers: cross the avenue at the junction on the walk phase (about 60 %), or turn back at the ring's sidewalk
      const len = q.len || TC.streetLen(s);
      if (q.cr) { const cr = q.cr; cr.x += Math.sign(cr.to - cr.from) * q.sp * 1.1 * dt; const done = Math.sign(cr.to - cr.x) !== Math.sign(cr.to - cr.from) || Math.abs(cr.to - cr.x) < .05;
        if (done) cr.x = cr.to; q.side = Math.sign(cr.x) || 1; q.lat = Math.abs(cr.x); cr.J.ped[cr.k] = tSig;
        const dx = (s.b.x - s.a.x) / len, dz = (s.b.z - s.a.z) / len, dir = Math.sign(cr.to - cr.from); q.hd = Math.atan2(-dz * dir, dx * dir);
        if (done) { q.cr = null; q.hd = null; q.d *= -1; q.cd = 8; q.waitJ = null; } return true; }
      if (q.cd > 0) q.cd -= dt;
      const m = q.u * len, atB = m > len - 5.2 && q.d > 0, atA = m < 5.2 && q.d < 0;
      if (atA || atB) { const X = (AV.get(si) || {})[atB ? 'b' : 'a'];
        if (X && !(q.cd > 0) && TC.hash(q.ph * 7.3, si) < .6) { const ss = TC.signalState(X.J.off, tSig, X.J.grp.get(si) ?? 1);
          if (X.J.signal !== false && !ss.walk) { q.waitJ = X.J; return true; }   // wait at the curb for the walk signal
          const from = q.lat * q.side; q.u = Math.max(0, Math.min(1, X.m / len)); q.cr = { J: X.J, k: X.k, from, to: -from, x: from }; TR.avX = (TR.avX || 0) + 1; return true; }
        q.d *= -1; }
      return false;
    }
    const xs = PX.get(si); if (!xs) return false;
    const a = q.u * 2 * Math.PI, sideNow = Math.sign(q.lat * q.side) || 1;
    if (q.cr) {   // crossing the ring on a crosswalk: walk straight across, then carry on along the far sidewalk
      const cr = q.cr; cr.x += Math.sign(cr.to - cr.x) * q.sp * 1.1 * dt; const done = Math.abs(cr.to - cr.x) < .05 || Math.sign(cr.to - cr.x) !== Math.sign(cr.to - cr.from);
      if (done) cr.x = cr.to; q.side = Math.sign(cr.x) || 1; q.lat = Math.abs(cr.x); cr.J.ped[cr.k] = tSig;
      const rx = Math.cos(a), rz = Math.sin(a), dir = Math.sign(cr.to - cr.from); q.hd = Math.atan2(rx * dir, rz * dir);
      if (done) { q.cr = null; q.hd = null; q.lat = Math.abs(cr.to); q.side = Math.sign(cr.to); q.cd = 6; } return true;
    }
    if (q.cd > 0) q.cd -= dt;
    for (const X of xs) {
      const arc = TC.angDiff(X.th, a) * s.r * q.d;   // metres ahead to the junction centre along the walk
      if (arc < -6 || arc > 7) continue;
      const J = X.J; if (!J) continue;
      // 1) the avenue mouth (people on the avenue's side of the ring): the crosswalk spans |arc| < 2.3
      if (sideNow === X.side && X.xs >= 0) {
        if (Math.abs(arc) < 2.4) J.ped[X.xs] = tSig;
        if (arc > 2.4 && arc < 3.4) { const ss = TC.signalState(J.off, tSig, J.grp.get(X.stem) ?? 1); if (J.signal !== false && !ss.walk && !(q.walking === J)) { q.waitJ = J; return true; } q.walking = J; }
      }
      // 2) the ring crosswalk before the junction (4 m out): some people cross the ring here, on the walk phase
      if (!q.cd && arc > 3.6 && arc < 4.6) {
        const k = X.xr[q.d > 0 ? 0 : 1]; if (k < 0) continue;
        if (q.want == null) q.want = TC.hash(q.ph * 9.1, X.th) < .4;
        if (!q.want) continue;
        const ringG = J.grp.get(si) ?? 0, ss = TC.signalState(J.off, tSig, ringG);
        if (J.signal !== false && !ss.walk) return true;   // wait at the curb
        const from = q.lat * q.side; q.cr = { J, k, from, to: -from, x: from }; q.want = null; return true;
      }
    }
    if (q.walking && !xs.some(X => X.J === q.walking && Math.abs(TC.angDiff(X.th, a) * s.r) < 4)) q.walking = null;
    if (q.want != null && !xs.some(X => Math.abs(TC.angDiff(X.th, a) * s.r) < 7)) q.want = null;
    return false;
  };

  // ---------------- shops: hours by the city clock, lit windows after dark, awnings (2 instanced draws, culled by distance)
  const shops = L.shops || [], shopGrp = new THREE.Group(); shopGrp.name = 'traffic-shops'; grp.add(shopGrp);
  const winMesh = shops.length ? new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true }), shops.length * 2) : null;
  const AWN = { mart: 0xd8562a, smoke: 0x7a4a9a, disp: 0x2f9a5a, coffee: 0xc8902a, arcade: 0x2a7ad8, pizza: 0xc83a2a, pharmacy: 0x2a8a6a };
  const awnGeo = (() => { const parts = []; for (let i = 0; i < 9; i++) { const g = new THREE.BoxGeometry(1.0, .06, 1.9).translate(-4.0 + i * 1.0, 0, -.95); const cc = new THREE.Color(i % 2 ? 0xf4efe6 : 0xffffff); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) { a[k * 3] = cc.r; a[k * 3 + 1] = cc.g; a[k * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); parts.push(g); } const m = mergeGeometries(parts); m.rotateX(-.32); return m; })();
  const awnMesh = shops.length ? new THREE.InstancedMesh(awnGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0 }), shops.length) : null;
  let shopC = { x: 0, z: 0 };
  if (shops.length) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
    shops.forEach((sp, i) => {
      const cs = Math.cos(sp.yaw), sn = Math.sin(sp.yaw), at = (lx, lz) => [sp.x + lx * cs + lz * sn, sp.z - lx * sn + lz * cs]; q.setFromAxisAngle(up, sp.yaw);
      let [x, z] = at(-1.1, -.1); m.compose(v.set(x, 1.9, z), q, sc.set(5.6, 3.0, 1)); winMesh.setMatrixAt(i * 2, m);           // shop window glow
      [x, z] = at(-3.3, -.12); m.compose(v.set(x, 2.5, z), q, sc.set(1.15, .42, 1)); winMesh.setMatrixAt(i * 2 + 1, m);        // OPEN / CLOSED neon
      [x, z] = at(0, -.2); m.compose(v.set(x, 3.62, z), q, sc.set(1, 1, 1)); awnMesh.setMatrixAt(i, m); awnMesh.setColorAt(i, new THREE.Color(AWN[sp.id] || 0xb05030));
      shopC.x += sp.x / shops.length; shopC.z += sp.z / shops.length;
    });
    for (let i = 0; i < shops.length * 2; i++) winMesh.setColorAt(i, new THREE.Color(0x1a2632));   // instance colours must exist before the first draw (compiles the instancing-colour path)
    winMesh.name = 'shop-windows'; awnMesh.name = 'shop-awnings'; winMesh.frustumCulled = awnMesh.frustumCulled = false; shopGrp.add(winMesh, awnMesh); awnMesh.instanceColor.needsUpdate = true;
  }
  const WIN = { lit: new THREE.Color(.95, .64, .34), day: new THREE.Color(0x1a2632), shut: new THREE.Color(0x0a0e14), open: new THREE.Color(.3, 1.9, .5), closed: new THREE.Color(1.6, .16, .1), off: new THREE.Color(.05, .05, .05) };
  let lastHourKey = '';
  function shopTick(hour, day) {
    if (!winMesh) return; const key = Math.floor(hour * 4) + ':' + (day > .45 ? 'd' : 'n'); if (key === lastHourKey) return; lastHourKey = key;
    shops.forEach((sp, i) => {
      const open = TC.shopOpen(sp.id, hour); sp.afterHours = !open;
      winMesh.setColorAt(i * 2, open ? (day > .45 ? WIN.day : WIN.lit) : WIN.shut);
      winMesh.setColorAt(i * 2 + 1, open && !sp.closed ? WIN.open : day > .45 && !open ? WIN.off : WIN.closed);
    });
    winMesh.instanceColor.needsUpdate = true; TR.shopsOpen = shops.filter(s => !s.afterHours).map(s => s.id);
  }

  // ---------------- Market Street: once the meme quarter is up, wire its approach into the nearest city ring with a link road
  let market = null;
  function tryMarket() {
    const M = window.__memesCircle; if (!M || !M.ready) return false; const mk = M.market; if (!mk) return true;
    const BV = window.__boulevard; if (BV && BV.enabled && !BV.ready) return false;   // market-boulevard.mjs plans first (it owns the corridor)
    const avoid = (x, z, pad) => (c.colliders || []).some(o => o && !o.memes && !o.blvd && o.r > 0 && Math.hypot(o.x - x, o.z - z) < o.r + pad) || (L.taken || []).some(o => Math.hypot(o.x - x, o.z - z) < o.r + pad) || !!(window.__estate?.inLake?.(x, z, pad));
    const ok = (x, z, pad) => avoid(x, z, pad) ? ['building', Math.round(x), Math.round(z)] : Math.abs(c.groundAt(x, z, 3)) > .2 ? ['ground', Math.round(x), Math.round(z)] : null;
    let best, add, J2 = [...junctions]; const i0 = base.length;
    if (BV && BV.plan && BV.plan.ok && BV.graph) {   // the boulevard: link road -> divided boulevard -> quarter ring + inner Market Street
      const g = BV.graph(i0); best = BV.plan.link; add = g.streets; J2.push(...g.junctions); TR.marketWhy = [];
      market = { linked: true, boulevard: true, ring: best.si, at: best.P, bend: best.W, len: Math.round(best.len), blvdLen: Math.round(BV.plan.d), quarterRing: !!BV.ring, gate: mk.gate, why: [] };
    } else {
      const E = mk.roadEnd, r = TC_planLink({ base, junctions, E, ok }); best = r.best; TR.marketWhy = r.why;
      if (!best) { market = { linked: false, reason: 'no clear corridor from a city ring to Market Street', why: r.why.slice(0, 6), boulevard: BV ? (BV.why || BV.error || (BV.enabled ? 'not planned' : 'off')) : null }; return true; }
      const Ep = { x: E.x, z: E.z }; add = [];
      if (best.W) { add.push({ type: 'line', a: best.P, b: best.W, kind: 'link' }, { type: 'line', a: best.W, b: Ep, kind: 'link' }); J2.push({ x: best.P.x, z: best.P.z, s: [best.si, i0], signal: false }, { x: best.W.x, z: best.W.z, s: [i0, i0 + 1], signal: false }); }
      else { add.push({ type: 'line', a: best.P, b: Ep, kind: 'link' }); J2.push({ x: best.P.x, z: best.P.z, s: [best.si, i0], signal: false }); }
      const iA = i0 + add.length; add.push({ type: 'line', a: Ep, b: mk.gate, kind: 'market' }, { type: 'line', a: mk.gate, b: mk.turn, kind: 'market' });
      J2.push({ x: E.x, z: E.z, s: [iA - 1, iA], signal: false }, { x: mk.gate.x, z: mk.gate.z, s: [iA, iA + 1], signal: false });
      market = { linked: true, boulevard: false, ring: best.si, at: best.P, bend: best.W, len: Math.round(best.len), gate: mk.gate, why: r.why.slice(0, 6), boulevardWhy: BV ? (BV.why || BV.error || null) : null };
    }
    const streets2 = [...base, ...add];
    const sim2 = TC.createSim({ streets: streets2, junctions: J2, cap, seed: 12 });
    sim2.adopt(sim); sim = sim2; PX = TC.pedCrossings(sim.G); AV = avenueCrossings(); syncFlash(); paintArrows();
    // road surface for the link, in the City's own street material; the ring gets a proper mouth (rounded curbs, crosswalks)
    try { linkRoad(best); } catch (e) { market.roadErr = String(e); }
    return true;
  }
  function linkRoad(b) {
    const sm = window.__streets; if (!sm) return; const HW = 4.8, W = 9.6, P = [], UV = [], IX = [], AJ = [];
    const strip = (A, B, t0, t1, fromJ) => { const dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, nx = -uz, nz = ux, n = Math.max(2, Math.ceil((l - t0 - t1) / 8)), v0 = P.length / 3;
      for (let i = 0; i <= n; i++) { const m = t0 + (l - t0 - t1) * i / n, x = A.x + ux * m, z = A.z + uz * m; P.push(x + nx * W / 2, .1, z + nz * W / 2, x - nx * W / 2, .1, z - nz * W / 2); UV.push(W / 2, m, -W / 2, m); const j = fromJ ? [m, 999, 2, 0] : [99, 0, 0, 0]; AJ.push(...j, ...j); if (i < n) { const q = v0 + i * 2, r = q + 2; IX.push(q, q + 1, r, q + 1, r + 1, r); } } };
    const E = { x: b.W ? b.W.x : 0, z: b.W ? b.W.z : 0 }, end = b.end || window.__memesCircle.market.roadEnd, tEnd = market.boulevard ? BLVD.PAD_B0 : 0;   // the boulevard's junction pad covers the last metres
    if (b.W) { strip(b.P, b.W, HW - .05, -1.5, true); strip(b.W, end, -1.5, tEnd, false);
      const v0 = P.length / 3, K = 20; P.push(E.x, .098, E.z); UV.push(0, 0); AJ.push(99, 0, 0, 0);   // round joint under the bend (asphalt, curb and sidewalk rings)
      for (let i = 0; i <= K; i++) { const a = i / K * Math.PI * 2; P.push(E.x + Math.cos(a) * HW, .098, E.z + Math.sin(a) * HW); UV.push(HW, a * HW); AJ.push(99, 0, 0, 0); if (i < K) IX.push(v0, v0 + 1 + i + 1, v0 + 1 + i); }
    } else strip(b.P, end, HW - .05, tEnd, true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aj', new THREE.Float32BufferAttribute(AJ, 4)); g.setIndex(IX);
    const mesh = new THREE.Mesh(g, sm.material); mesh.name = 'market-link-road'; mesh.renderOrder = 0; mesh.frustumCulled = true; g.computeBoundingSphere(); grp.add(mesh); market.road = true;
    // ring mouth: rewrite the junction data of the ring's own vertices near the new junction (signed arc metres, side = -1 when the stem leaves outward)
    const ring = st[b.si], ga = sm.geometry.attributes.aj, gp = sm.geometry.attributes.position; let k = 0;
    const out = Math.hypot(b.P.x + b.ux - ring.c.x, b.P.z + b.uz - ring.c.z) > ring.r ? 1 : -1;
    for (let i = 0; i < gp.count; i++) { if (ga.getZ(i) !== 1) continue; const x = gp.getX(i), z = gp.getZ(i), rr = Math.hypot(x - ring.c.x, z - ring.c.z); if (Math.abs(rr - ring.r) > 5) continue;
      const bd = TC.angDiff(Math.atan2(z - ring.c.z, x - ring.c.x), b.th) * ring.r; if (Math.abs(bd) > 40 || Math.abs(bd) > Math.abs(ga.getX(i))) continue; ga.setXY(i, bd, -out); k++; }
    ga.needsUpdate = true; market.mouthVerts = k;
    market.cleared = clearCorridor(b, ring);
    (window.__roadJ || []).push({ ring, x: b.P.x, z: b.P.z, dx: b.ux, dz: b.uz, line: null, market: true });
  }
  // street furniture that stood where the new road now runs (ring-sidewalk lamps, props, trees): hide those instances / sprites
  function clearCorridor(b, ring) {
    const end = b.end || window.__memesCircle.market.roadEnd, segs = [[b.P, b.W || end]]; if (b.W) segs.push([b.W, end]);
    const inside = (x, z) => { for (const [A, B] of segs) { const dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz), u = ((x - A.x) * dx + (z - A.z) * dz) / l, lat = Math.abs(-(x - A.x) * dz + (z - A.z) * dx) / l;
      if (u < -4.9 || u > l + 4.9) continue; if (A === b.P && u < 6) { if (lat < 5.6 && Math.hypot(x - ring.c.x, z - ring.c.z) > ring.r + 2.4) return true; continue; } if (lat < 4.9) return true; } return false; };
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0); let n = 0;
    S.traverse(o => {
      if (o === grp || o.parent === grp || o.name === 'memes-circle' || (o.parent && o.parent.name === 'memes-circle')) return;
      if (o.isInstancedMesh && o !== window.__streets) { let hit = 0; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld); if (inside(p.x, p.z) && p.y < 30) { o.setMatrixAt(i, Z); hit++; } } if (hit) { o.instanceMatrix.needsUpdate = true; n += hit; } }
      else if (o.isPoints && o.geometry?.attributes?.position && !o.userData.traffic) { const a = o.geometry.attributes.position; let hit = 0; o.updateWorldMatrix(true, false); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); if (p.y < 12 && inside(p.x, p.z)) { a.setY(i, -1000); hit++; } } if (hit) { a.needsUpdate = true; n += hit; } }
      else if (o.isMesh && !o.isInstancedMesh && o.geometry && o !== window.__streets) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const bs = o.geometry.boundingSphere; if (!bs || bs.radius > 4) return; o.getWorldPosition(p); if (p.y < 20 && inside(p.x, p.z)) { o.visible = false; n++; } }
    });
    return n;
  }
  if (!Q.has('nomarkettraffic')) { const poll = () => { if (!tryMarket()) setTimeout(poll, 1500); }; setTimeout(poll, 1500); }

  // ---------------- per frame (called from app.js updGround while traffic is on)
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), vv = new THREE.Vector3(), col = new THREE.Color(), damagedPaint=new THREE.Color(0x4c4540);
  const frus = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere();
  const LOD = Q.get('trafficlod') ? +Q.get('trafficlod') : LOW ? 170 : tier === 'medium' ? 280 : 420;
  const realtime = () => { try { return localStorage.getItem('bc_f_realtime') !== '0' && !Q.has('tod'); } catch (e) { return false; } };
  const hourQ = Q.get('traffichour');
  let hour = 12, hourT = 0, visN = 0, tAcc = 0;
  const npcWalkers=new Map();
  const blocksNpcStep=(car,to)=>{if(!car?.on)return false;const dx=to.x-car.x,dz=to.z-car.z,forward=dx*car.hx+dz*car.hz,side=Math.abs(-dx*car.hz+dz*car.hx);
    return side<2.1&&forward>-car.len/2-1&&forward<car.len/2+Math.max(.75,car.v*2.5);};
  TR.canNpcStep=(id,from,to)=>{
    npcWalkers.set(id,{x:from.x,z:from.z,at:performance.now()});
    if(!window.__onRoad?.(to.x,to.z,.2))return true;
    for(const car of sim.cars)if(blocksNpcStep(car,to))return false;
    if(blocksNpcStep(baseSharedObstacle(),to))return false;
    for(const J of sim.G.juncs){if(Math.hypot(to.x-J.x,to.z-J.z)>14)continue;for(const [si,group] of J.grp){
      const road=base[si]||st[si]; if(!road||TC.distToStreet(road,to.x,to.z)>3)continue;
      const crossing=window.__onRoad?.(from.x,from.z,0);
      if(!crossing&&J.signal!==false&&!TC.signalState(J.off,tSig,group).walk)return false;
      J.xw.forEach((crossing,k)=>{if(crossing.street===si)J.ped[k]=tSig;});
    }}return true;
  };
  const npcBuckets=new Map(),npcCell=(x,z)=>Math.floor(x/16)+','+Math.floor(z/16);
  const npcNear=(x,z)=>{const found=[],cx=Math.floor(x/16),cz=Math.floor(z/16);for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const p of npcBuckets.get((cx+dx)+','+(cz+dz))||[])if(Math.abs(p.x-x)<16&&Math.abs(p.z-z)<16)found.push(p);return found;};
  function openVehicles(){
   if(TR.loaners||openVehicles.started||(!LOANER_PREVIEW&&!(CURB_FLEET&&window.__cityCurbCars?.enabled)))return;
   openVehicles.started=true;
   void import('./city-loaners.mjs').then(({createCityLoaners})=>{
    TR.loaners=createCityLoaners(c,()=>sim,{wet:c.isCitySurfaceWet,peopleNear:npcNear,sharedObstacle:baseSharedObstacle,wear:WEAR_PREVIEW,preview:LOANER_PREVIEW,curb:CURB_FLEET});
    // INFAMOUS carjacking of moving traffic (carjack.mjs, server/city-carjack.js); ?carjack=0 = off.
    if(CURB_FLEET&&carjackOn(location.search))void import('./carjack.mjs').then(({createCarjack})=>{TR.carjack=window.__carjack=createCarjack(c,{sim:()=>sim,loaners:()=>TR.loaners});}).catch(e=>console.warn('carjack',e));
   }).catch(error=>console.warn('Vehicle preview unavailable',error));
  }
  openVehicles();
  if(CURB_FLEET)addEventListener('bc-curb-vehicles',openVehicles);
  // Dedicated read-only renderer actor, never part of sim.cars/loaners.
  const sharedCar={id:SHARED_TRAFFIC.id,sharedTraffic:true,type:SHARED_TRAFFIC.type,len:SHARED_TRAFFIC.len,w:SHARED_TRAFFIC.width,col:SHARED_TRAFFIC.color,on:false,brake:0,blink:0,v:SHARED_TRAFFIC.speed};
  let sharedVisual=null,sharedRow=null,sharedDraw=null,sharedRouteOK,sharedGraph=null,sharedVisualAt=0;
  function baseSharedObstacle(){return sharedCar.on&&['rolling-passive','holding-passive'].includes(sharedVisual?.phase)?sharedCar:null;}
  // The actual shared route owns one seated named driver, never an ambient
  // pedestrian slot, second car, local ownership or combat participant.
  const driverSpec={width:SHARED_TRAFFIC.width,len:SHARED_TRAFFIC.len,color:SHARED_TRAFFIC.color};
  const driverLOD=c.MOBILE?14:18,driverGroup='NPC courier driver';
  let driverScene=null,driverLoading=null,driverLabel=null,driverMounted=false;
  function makeDriverLabel(){
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=96;
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
    const label=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
    label.name='courier-driver-name';label.scale.set(2.4,.6,1);label.visible=false;grp.add(label);return label;
  }
  function paintDriverLabel(label,detail){
    if(label.userData.courierDetail===detail)return;
    const tex=label.material.map,canvas=tex.image,ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='rgba(17,25,31,.88)';ctx.fillRect(0,0,384,96);ctx.strokeStyle='#c8a56a';ctx.lineWidth=3;ctx.strokeRect(3,3,378,90);
    ctx.fillStyle='#ffebca';ctx.font='bold 32px system-ui';ctx.textAlign='center';ctx.fillText(SHARED_COURIER_DRIVER.name,192,38);
    ctx.fillStyle='#a8b9bf';ctx.font='24px system-ui';ctx.fillText(detail,192,72);
    label.userData.courierDetail=detail;tex.needsUpdate=true;
  }
  function mountSharedDriver(car,yaw,near,art){
    if(!art?.window||!near||sharedVisual?.driver!==SHARED_COURIER_DRIVER.id)return false;
    driverLoading??=import('./city-seat-scene.mjs').then(({citySeatScene})=>{driverScene=citySeatScene(c,{groupName:driverGroup});}).catch(()=>{});
    if(!driverScene)return false;
    driverScene.approach({...car,yaw,spec:driverSpec},true);
    if(!driverScene.ready)return false;
    const detail=sharedCourierNameplate(sharedVisual),anchor=sharedCourierNameplateAnchor(sharedVisual);
    if(detail&&anchor){
      driverLabel??=makeDriverLabel();paintDriverLabel(driverLabel,detail);driverLabel.visible=true;
      // Same existing world nameplate, slightly narrower on a portrait hold.
      // Do not add HUD elements or alter the shared route/camera/driver pose.
      const narrow=c.MOBILE&&sharedVisual.phase==='holding-passive';
      driverLabel.scale.set(narrow?2:2.4,narrow ? .5 : .6,1);driverLabel.position.set(anchor.x,anchor.y,anchor.z);
    }
    return true;
  }
  function localSharedLane(){
    if(!CURB_FLEET||!fleet||window.__cityMovingTrafficEnabled!==true)return null;
    const lane=sharedTrafficLane(sim.G);
    if(!lane)return null;
    if(sharedGraph!==sim.G){
      sharedGraph=sim.G;sharedRouteOK=true;
      // Static render-scene check only, once on opt-in, not a physics rule.
      for(let i=0;i<128&&sharedRouteOK;i++)for(const p of sharedTrafficFootprint(i*Math.PI*2/128)){
        if(c.groundAt?.(p.x,p.z,0)>.05||c.isCitySurfaceWet?.(p.x,p.z)||c.colliders.some(o=>o.r>0&&o.h>.05&&Math.hypot(p.x-o.x,p.z-o.z)<o.r)){sharedRouteOK=false;break;}
      }
    }
    return sharedRouteOK?lane:null;
  }
  TR.sharedCourierPhase=p=>sharedCourierNearbyPhase(p,window.__cityMovingTraffic,sharedVisual,!!(sharedCar.on&&sharedDraw));
  TR.sharedCourierNear=(p,bd)=>{
    const r=window.__cityMovingTraffic;
    if(!p||r?.[5]!=='rolling'||sharedVisual?.phase!=='rolling'||!sharedCar.on||!sharedDraw||Math.abs(p.y)>.7)return null;
    const d=Math.hypot(p.x-r[1],p.z-r[2]);
    return d<Math.min(4.8,bd)&&Math.hypot(p.x-sharedCar.x,p.z-sharedCar.z)<4.8?{id:sharedCar.id,pos:{x:r[1],y:0,z:r[2]}}:null;
  };
  if(TEST){
    TR.sharedMovingActor=sharedCar;
    TR.sharedMoving=()=>({id:sharedCar.id,on:sharedCar.on,revision:sharedVisual?.revision??null,row:sharedVisual?sharedRow:null,x:sharedCar.x??null,z:sharedCar.z??null,yaw:sharedVisual?.yaw??null,routeOK:sharedRouteOK,phase:sharedVisual?.phase??null,brake:sharedCar.brake,draw:sharedDraw&&{mesh:sharedDraw.mesh.name,slot:sharedDraw.slot},driver:driverMounted?{id:sharedVisual.driver,group:driverGroup,revision:sharedVisual.revision,label:driverLabel?.visible===true,lod:driverLOD}:null,ambientOnReserved:sim.cars.filter(a=>a.on&&a.lane===sharedTrafficLane(sim.G)).length});
  }
  let lastPedTick = -1;
  TR.update = dt => {
    dt = Math.min(dt, .1); tSig = now(); tAcc += dt;
    const pedTick = Math.floor(tSig * 10);
    if (pedSignals && pedTick !== lastPedTick) {
      lastPedTick = pedTick; pedSignals.update(tSig);
      if (pedSignals.root) pedSignals.root.visible = c.C.position.y < 86;
    }
    if ((hourT -= dt) <= 0) { hourT = 2; hour = TC.cityHour({ day: c.U.day.value, realtime: realtime(), override: hourQ != null ? +hourQ : null }); }
    TR.loaners?.syncShowroom();
    const cam = c.C.position, mode = c.getMode && c.getMode(), pl = mode === 'explore' && c.P && c.P.pos ? { x: c.P.pos.x, z: c.P.pos.z } : null;
    for(const [id,p] of npcWalkers)if(performance.now()-p.at>2000)npcWalkers.delete(id);
    npcBuckets.clear();for(const p of npcWalkers.values()){const k=npcCell(p.x,p.z);if(!npcBuckets.has(k))npcBuckets.set(k,[]);npcBuckets.get(k).push(p);}
    const EV = window.__cityEvents, baseUnits = EV && EV.units ? EV.units() : null;
    TR.carjack?.frame();
    const jackUnits = TR.carjack?.units(), units = jackUnits?.length ? (baseUnits || []).concat(jackUnits) : baseUnits;
    const reserved=localSharedLane();
    // Reserve only the isolated authored lane from local scenery simulation,
    // not any player/curb car; no overlapping or invisible ambient collider.
    sim.reservePreviewLoop(reserved);
    // The game physics dt is capped at 50ms, even when a frame took seconds.
    // Use elapsed wall time for this server pose only, never for local physics.
    const elapsed=sharedVisualAt?tSig-sharedVisualAt:0;sharedVisualAt=tSig;
    sharedRow=reserved?window.__cityMovingTraffic:null;
    sharedVisual=sharedTrafficVisual(sharedVisual,sharedRow,elapsed);
    sharedCar.on=!!sharedVisual;sharedDraw=null;driverMounted=false;if(driverLabel)driverLabel.visible=false;
    sharedCar.brake=Number(['braking','stopped','service-stop','holding-passive'].includes(sharedVisual?.phase));
    sharedCar.v=sharedVisual?.phase==='holding-passive'?0:SHARED_TRAFFIC.speed;
    if(sharedVisual){sharedCar.x=sharedVisual.x;sharedCar.z=sharedVisual.z;sharedCar.hx=Math.sin(sharedVisual.yaw);sharedCar.hz=Math.cos(sharedVisual.yaw);}
    const officerRow=window.__citySharedResidents?.find(r=>r[0]==='rowan-hale'),westRow=westCrossingRow(officerRow);
    const actor=westRow&&window.__cityCitizens?.agents?.find(a=>a.named?.id==='rowan-hale'&&a.authorityBound&&!a.hidden);
    const shown=actor?.westVisualDistance;
    // An existing authoritative cross phase holds the real crossing. During
    // bounded catch-up also yield to that same visible body until it exits.
    sharedWest=westRow&&(westRow[9]==='cross'||Number.isFinite(shown)&&shown>WEST_CURB&&shown<WEST_FAR)?westCrosswalk(sim.G):null;
    if(TEST)TR.sharedWestCrossing=sharedWest?{revision:officerRow[6],junction:[sharedWest.junction.x,sharedWest.junction.z],index:sharedWest.index}:null;
    const northRow=martVisitRow(officerRow),northActor=northRow&&window.__cityCitizens?.agents?.find(a=>a.named?.id==='rowan-hale'&&a.authorityBound&&!a.hidden&&a.westReceipt?.row[8]==='aion-north-mart'),northShown=northActor?.westVisualDistance;
    sharedNorth=northRow&&(northRow[9]==='cross'||Number.isFinite(northShown)&&northShown>MART_CURB&&northShown<MART_FAR)?martCrosswalk(sim.G):null;
    if(TEST)TR.sharedNorthCrossing=sharedNorth?{revision:officerRow[6],junction:[sharedNorth.junction.x,sharedNorth.junction.z],index:sharedNorth.index}:null;
    const nwRow=window.__cityWanted?.layoutV===NW_LAYOUT_V&&nwRenderedGeometry(sim.G)&&nwCrossingRow(officerRow),nwActor=nwRow&&window.__cityCitizens?.agents?.find(a=>a.named?.id==='rowan-hale'&&a.authorityBound&&!a.hidden&&a.westReceipt?.row[8]==='aion-nw-crossing'),nwShown=nwActor?.westVisualDistance;
    sharedNW=nwRow&&(nwRow[9]==='cross'||Number.isFinite(nwShown)&&nwShown>NW_CURB&&nwShown<NW_FAR)?nwCrosswalk(sim.G):null;
    if(TEST)TR.sharedNWCrossing=sharedNW?{revision:officerRow[6],junction:[sharedNW.junction.x,sharedNW.junction.z],index:sharedNW.index}:null;
    sim.step(dt, { t: tSig, hour, cam: { x: cam.x, z: cam.z }, units, player: pl, pedestriansNear:npcNear, ped: occ });
    // draw: frustum + distance cull, compact the visible cars to the front of the instance buffer
    pv.multiplyMatrices(c.C.projectionMatrix, c.C.matrixWorldInverse); frus.setFromProjectionMatrix(pv);
    const day = c.U.day.value, night = 1 - Math.min(1, Math.max(0, (day - .15) / .45)), blinkOn = (tSig * 1.6) % 1 < .5;
    const P = lg.attributes.position.array, C = lg.attributes.color.array; let k = 0, vapourCount=0;
    if(fleet){
      for(const part of fleet)part.count=0;
      lights.material.size=.61;
    }
    const drawCars=TR.loaners?sim.cars.concat(TR.loaners.cars):sim.cars;
    for (const car of sharedCar.on?drawCars.concat(sharedCar):drawCars) {
      if (!car.sharedTraffic&&!car.spec && !car.mind) { car.mind=npcLife('traffic-driver-'+car.i,{role:'driver'}); if(car.mind)car.drv=.86+car.mind.profile.patience*.16; }
      if(car.on&&car.lane&&car.mind){const road='road:'+car.lane.id;if(car.aionRoad!==road){npcObserve(car.mind,'visit',road);car.aionRoad=road;}if(car.wait>25)npcObserve(car.mind,'blocked',road);}
      if (!car.on) continue; const dx = car.x - cam.x, dz = car.z - cam.z; if (dx * dx + dz * dz > LOD * LOD) continue;
      sph.center.set(car.x, 1, car.z); sph.radius = (car.spec?.len??car.len) * .6 + 1; if (!frus.intersectsSphere(sph)) continue;
      const yaw=car.spec ? car.yaw : Math.atan2(car.hx,car.hz);
      qq.setFromAxisAngle(UP,yaw); m4.compose(vv.set(car.x, .02, car.z), qq, ONE); col.setHex(car.col);
      const art=fleet?.[streetFleetStyle(car)], mesh=art?.mesh??veh, slot=art?art.count++:k;
      mesh.setMatrixAt(slot,m4);
      if(seated&&art)seated.add(car,m4,streetFleetStyle(car),dx*dx+dz*dz,TR.carjack?.passengerSeats(car));
      if(car.sharedTraffic){
        sharedDraw={mesh,slot};
        driverMounted=mountSharedDriver(car,yaw,dx*dx+dz*dz<driverLOD*driverLOD,art);
      }
      if(art?.window)art.window.setX(slot,car.sharedTraffic&&driverMounted?1:0);
      if(car.spec)col.lerp(damagedPaint,.7*(1-car.body/car.spec.body));
      mesh.setColorAt(slot,col); if(!art)iType.array[k]=car.type;
      const zones=car.damageZones;
      if(vapour&&vapourCount<32&&car.spec&&dx*dx+dz*dz<40*40)
        vapourCount+=writeConditionVapour(vapour.attributes.position.array,vapour.attributes.color.array,vapourCount,car,tSig,night);
      const worn=art?art.wear:legacyWear;
      if(worn){
        const flats=car.wear?.flats;
        worn.glass.setX(slot,car.wear?.glass??0);
        worn.tires.setXYZW(slot,flats?.[0]??0,flats?.[1]??0,flats?.[2]??0,flats?.[3]??0);
      }
      if(impact){
        (art?.dents??impact).setXYZW(slot,zones?.[0]||0,zones?.[1]||0,zones?.[2]||0,zones?.[3]||0);
        (art?.size??footprint).setXY(slot,(car.spec?.width??2)/2,(car.spec?.len??4)/2);
      }
      const Lt = LIGHT[car.type], fx = car.spec ? Math.sin(yaw) : car.hx, fz = car.spec ? Math.cos(yaw) : car.hz, rx = -fz, rz = fx, o = k * 18;
      const head = art ? .12+1.35*night : .35+1.4*night, tail = car.brake ? 2.2 : .25+.75*night, ind = car.blink && blinkOn ? 2.2 : 0;
      const put = (j, lx, y, lz, r, g, b) => { P[o + j * 3] = car.x + rx * lx + fx * lz; P[o + j * 3 + 1] = y; P[o + j * 3 + 2] = car.z + rz * lx + fz * lz; C[o + j * 3] = r; C[o + j * 3 + 1] = g; C[o + j * 3 + 2] = b; };
      const [lx,ly,lz,bx,by,bz]=art?.lamps??[Lt[0],Lt[1],Lt[2],Lt[0],Lt[1]+.04,Lt[3]];
      put(0,lx,ly,lz+.04,head,head*.95,head*.8); put(1,-lx,ly,lz+.04,head,head*.95,head*.8);
      put(2,bx,by,bz-.04,tail,tail*.08,tail*.05); put(3,-bx,by,bz-.04,tail,tail*.08,tail*.05);
      // A severe hit can knock out the lamp nearest the damaged quarter.
      for(let j=0;j<4;j++){
        const zone=j<2?0:1,sideZone=j%2?2:3;
        if(car.body<=0||(zones?.[zone]??0)>.91||(zones?.[sideZone]??0)>.77){
          C[o+j*3]=C[o+j*3+1]=C[o+j*3+2]=0;
        }
      }
      const sign=car.blink>0?1:-1;   // indicator on the turning side, front + rear
      put(4, ind?sign*(lx+.08):0, ind?ly+.1:-50, lz-.1, ind, ind*.55, 0);
      put(5, ind?sign*(bx+.08):0, ind?by+.1:-50, bz+.1, ind, ind*.55, 0);
      k++;
    }
    if(!driverMounted)driverScene?.approach(null,false);
    seated?.commit();
    visN=k;
    if(vapourMesh){
      vapourMesh.visible=vapourCount>0;vapour.setDrawRange(0,vapourCount);
      if(vapourCount){vapour.attributes.position.needsUpdate=true;vapour.attributes.color.needsUpdate=true;}
    }
    if(fleet){
      for(const a of fleet){
        a.mesh.count=a.count;if(!a.count)continue;
        a.mesh.instanceMatrix.needsUpdate=true;a.mesh.instanceColor.needsUpdate=true;
        if(a.dents){a.dents.needsUpdate=true;a.size.needsUpdate=true;}
        if(a.wear){a.wear.glass.needsUpdate=true;a.wear.tires.needsUpdate=true;}
        if(a.window)a.window.needsUpdate=true;
      }
    }else{
      veh.count=k;veh.instanceMatrix.needsUpdate=true;veh.instanceColor.needsUpdate=true;iType.needsUpdate=true;
      if(impact){impact.needsUpdate=true;footprint.needsUpdate=true;}
      if(legacyWear){legacyWear.glass.needsUpdate=true;legacyWear.tires.needsUpdate=true;}
    }
    let sparks=0;
    const fxImpact=TR.loaners?.effect;
    if(fxImpact){
      const age=(performance.now()-fxImpact.at)/1000;
      if(age>=0&&age<.24&&Math.abs(fxImpact.x-cam.x)<40&&Math.abs(fxImpact.z-cam.z)<40){
        sparks=fxImpact.kind==='crash'?8:3;
        for(let j=0;j<sparks;j++){
          const side=(j-(sparks-1)/2)*.7, push=(1+j%3)*age, o=(k*6+j)*3;
          P[o]=fxImpact.x+age*side*fxImpact.nz+push*fxImpact.nx;
          P[o+1]=.43+age*(1.4+j%3)-age*age*5;
          P[o+2]=fxImpact.z-age*side*fxImpact.nx+push*fxImpact.nz;
          const glow=(1-age/.24)*.89;
          C[o]=glow;C[o+1]=glow*.4;C[o+2]=glow*.1;
        }
      }
    }
    lg.setDrawRange(0, k * 6 + sparks); lg.attributes.position.needsUpdate = true; lg.attributes.color.needsUpdate = true;
    // shops: hours + windows; the whole shop dressing is culled past 260 m
    shopTick(hour, day); shopGrp.visible = Math.hypot(cam.x - shopC.x, cam.z - shopC.z) < (LOW ? 200 : 300);
    if (arrows) arrows.visible = cam.y < (LOW ? 90 : 160);
  };

  TR.stats = () => ({ on: TR.on, classic: false, tier, cap, active: sim.st.active, target: sim.st.target, visible: visN, streetFleet:fleet?'ready':fleetFailed?'fallback':STREET_FLEET?'loading':'off', hour: +hour.toFixed(2), demand: +TC.demand(hour).toFixed(2), lanes: sim.G.lanes.length, junctions: sim.G.juncs.length,
    entries: sim.st.entries, redRuns: sim.st.redRuns, rtor: sim.st.rtor, laneChanges: sim.st.laneChanges, lcGiveUp: sim.st.lcGiveUp, longTurns: sim.st.longTurns, thruLinks: sim.st.thru, reroutes: sim.st.reroutes || 0, flashJ: flashRef.size, avenueXings: TR.avX || 0, pedYields: sim.st.pedYields, pullovers: sim.st.pullovers, cleared: sim.st.cleared || 0, arrows: TR.arrowCount || 0, market, shopsOpen: TR.shopsOpen, lod: LOD,
    avgSpeed: +(sim.cars.filter(c => c.on).reduce((a, c) => a + c.v, 0) / Math.max(1, sim.st.active)).toFixed(2), types: sim.cars.filter(c => c.on).reduce((o, c) => (o[c.T.id] = (o[c.T.id] || 0) + 1, o), {}) });
  if (TEST) TR.sim = () => sim;
  TR.on = true; TR.ready = true; TR.grp = grp;
}

(function wait() {
  if (CLASSIC) { TR.ready = true; return; }
  const c = window.__city, L = window.__cityLife;
  if (window.__ready && c && c.streets && c.streets.length && L && L.ready && L.signals) { try { build(); } catch (e) { console.warn('traffic', e); TR.error = String(e && e.stack || e); TR.on = false; TR.ready = true; } }
  else setTimeout(wait, 300);
})();
