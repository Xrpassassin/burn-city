import {sharedHelpPresentation} from './shared-help-presentation.mjs';
// City citizens: replaces the capsule pedestrians (app.js peds + citylife shoppers) with CC BY 3D people.
//  * FAR LOD: ~1.2k-tri mesh per model, walk cycle baked into a vertex-animation texture, drawn as ONE InstancedMesh
//    per model (4 draw calls for the whole crowd). The capsule simulations keep moving the crowd; we only read
//    their instance counts; AION gives every visible actor an independent daily routine and safe route.
//  * NEAR LOD: <=10k-tri rigged GLB with Walk/Idle clips, swapped in for the few agents closest to the camera
//    (a small pool, see BUDGET in citizens-core.mjs).
//  * NAMED citizens: driven by client/data/citizens/<id>.json life scripts (daily schedule between named places).
// Disable with ?citizens=0 (capsules come back). Credits: city-credits.html.
import { fleeTarget, stepCrowdPanicPose, clearCrowdPanicPose, namedCivilianCue, namedCivilianEligible } from './infamous-crowd-core.mjs';
const THREATS_ON = new URLSearchParams(location.search).get('infamous') !== 'classic';
// NPC takedowns (npc-takedown.mjs owns a.ko / a.koHit): a knocked-out person lies where they fell (pitch about the
// feet, same VAT program / near rig, no new programs), then is loaded and SENT TO HOSPITAL. ?npctakedown=0 = off.
import { KO, koPhase, koPitch, staggerPitch } from './npc-takedown-core.mjs';
const KO_ON = new URLSearchParams(location.search).get('npctakedown') !== '0';
const koQ = new THREE.Quaternion(), koX = new THREE.Vector3(1, 0, 0);
const koView = (a, now) => {
  const k = a.ko;
  if (!k) return a.koHit && now - a.koHit < KO.staggerMs ? { stagger: staggerPitch(now - a.koHit) } : null;
  if (k.gone) return { gone: true };
  const pitch = koPitch(koPhase(now - k.at, k.quick));
  return { x: k.x, z: k.z, y: (k.y || 0) + (k.lift || 0) + KO.bodyLift * Math.min(1, -pitch / (Math.PI / 2)), yaw: k.yaw, pitch };
};
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { validateCitizen, activeEntry, resolvePlace, pickNear, budgetFor, sharedResidentRequired, sharedResidentRow, SHARED_OFFICER, socialResidentSlots, sharedSocialPair, sharedSocialActivity, sharedRoutineActivity, validSharedRoutine, validSharedWithdrawal, sharedOfficerActivity, validOfficerRoutine, preserveSocialLocal, restoreSocialLocal, citizenRenderYaw, ambientCitizenPaintable, ambientCitizenTransform, layoutAmbientCitizenTags } from './citizens-core.mjs';
import { initMotion, stepMotion, makeGrid, avoidPush, separateCitizen, MOTION, wrap, stepCitizenChatPose, sharedSocialFrameDelta, stepSharedSocialMotion } from './citizens-motion.mjs';
import { DISTRICT_CAST, districtTargets, makeDistrict } from './citizens-district.mjs';
import { activeNpcChatAgent, syncSharedNpcChat } from './npc-chat.mjs';
import { makeLifeLayer, stepSharedWitnessGesture, clearSharedWitnessGesture, stepDexSurvey, makeDexSurveyPresentation } from './citizens-life.mjs';
import { makeCitizenMemory, observeVisit, recallLine } from './citizens-aion.mjs';
import { npcRecall, npcProfile } from './npc-life-core.mjs';
import { createCitizenLives } from './npc-city-routines.mjs';
import { cityNpcMinutes, npcGreeting, pumpNpcRoutes, cityNpcNavigation, npcLife, npcObserve, acceptedNpcMemoryTime } from './npc-life.mjs';
import { resetNpcAffect } from './npc-affect.mjs';
import { updateBeachVisitor } from './beach-visitor-life.mjs';
import {westCrossingRow,westPoint,stepWestVisual,canFinishWestVisual} from './city-officer-crossing-core.mjs';
import {martVisitRow,martPoint,canFinishMartVisual} from './city-officer-mart-visit-core.mjs';
import {NW_LAYOUT_V,nwCrossingRow,nwCrosswalk,nwRenderedGeometry,nwPoint,canFinishNWVisual} from './city-officer-nw-crossing-core.mjs';
import {makeMartBagPresentation} from './city-aion-mart-bag.mjs';
import {makeFieldLockerPresentation} from './city-aion-field-locker.mjs';

const Q = new URLSearchParams(location.search);
const EXTRA_CAP = 40;   // event crews/suspects/fans + airport travellers drawn as citizens (CC.addExtra)
const ASSETS = new URL('../assets/citizens/', import.meta.url), DATA = new URL('../data/citizens/', import.meta.url);
const CC = window.__cityCitizens = { ready: false, stats: {} };
// ?gait=classic: no idle sway (far LOD people standing still were frozen statues; now they breathe and shift weight,
// each with their own phase, as a whole-body rotation of the instance: no shader or mesh change), and the original
// Walk clip + far walk frames (<id>.classic.*) instead of the human-gait ones (scripts/city-citizens/author-walk.mjs,
// bake-far-walk.mjs, Nov 29 2026).
const GAIT_ON = Q.get('gait') !== 'classic';
// Rollback affects presentation only; accepted memories and routes remain.
const AFFECT_ON=Q.get('aionaffect')!=='0';
const CROWD_POSE_ON=Q.get('crowdreaction')!=='0';
// Optional visual only; the stock receipt and ownership are independent.
const MART_BAG_ON=Q.get('aionbag')!=='0';
const FIELD_LOCKER_ON=Q.get('aionlocker')!=='0';
const DEX_SURVEY_ON=Q.get('dexsurvey')!=='0';
const gaitAsset = file => new URL((GAIT_ON ? file : file.replace(/\.(gltf|far\.json|far\.bin)$/, '.classic.$1')) + (GAIT_ON ? '?gait=4' : '?gait=3c'), ASSETS);
const idleSway = (a, now, out) => { const k = GAIT_ON ? 1 - a.walkWeight : 0, t = now * .001 + a.pace * 37; out.x = k * .016 * Math.sin(t * 1.3 + a.habit); out.z = k * .022 * Math.sin(t * .55 + a.pace * 11); return out; };
const _sw = { x: 0, z: 0 };

function farMaterial(meta, tex, vatP, vatN) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: .85, metalness: 0, emissive: 0x101418,
    alphaTest: meta.alphaCutoff ?? 0, side: meta.alphaCutoff ? THREE.DoubleSide : THREE.FrontSide });
  // One shared program for every far model: the per-model sizes ride in a uniform instead of being baked into the
  // shader text, so the crowd costs one shader compile instead of one per model (each compile stalls the frame
  // when a new model's first instances appear).
  const vatInfo = new THREE.Vector4(meta.verts, meta.frames, meta.walkFrames, meta.idleFrame);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { vatP: { value: vatP }, vatN: { value: vatN }, vatInfo: { value: vatInfo } });
    sh.vertexShader = `attribute float vid;\nattribute vec2 aAnim;\nuniform sampler2D vatP;\nuniform sampler2D vatN;\nuniform vec4 vatInfo;\n` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `float vatF = fract(aAnim.x) * vatInfo.z;
float vf0 = floor(vatF), vft = vatF - vf0, vf1 = mod(vf0 + 1.0, vatInfo.z);
vec2 vu0 = vec2((vid + .5) / vatInfo.x, (vf0 + .5) / vatInfo.y), vu1 = vec2(vu0.x, (vf1 + .5) / vatInfo.y);
vec2 vuIdle = vec2(vu0.x, (vatInfo.w + .5) / vatInfo.y);
vec3 objectNormal = normalize(mix(texture2D(vatN, vuIdle).xyz, mix(texture2D(vatN, vu0).xyz, texture2D(vatN, vu1).xyz, vft), aAnim.y));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(texture2D(vatP, vuIdle).xyz, mix(texture2D(vatP, vu0).xyz, texture2D(vatP, vu1).xyz, vft), aAnim.y);');
  };
  m.customProgramCacheKey = () => 'vat-shared';
  return m;
}

async function loadFar(m, cap) {
  const [meta, bin, tex] = await Promise.all([
    fetch(gaitAsset(m.id + '.far.json')).then(r => r.json()),
    fetch(gaitAsset(m.id + '.far.bin')).then(r => r.arrayBuffer()),
    new THREE.TextureLoader().loadAsync(new URL(m.id + '.far.webp', ASSETS).href)]);
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  const V = meta.verts, Fr = meta.frames;
  const uv = new Float32Array(bin, meta.uvOffset, V * 2), idx = new Uint16Array(bin, meta.idxOffset, meta.indices);
  const qp = new Int16Array(bin.slice(meta.posOffset, meta.posOffset + V * Fr * 6)), qn = new Int8Array(bin, meta.nrmOffset, V * Fr * 3);
  // vertex-animation tables as half floats (~0.5 MB GPU per model instead of ~1 MB)
  const P = new Float32Array(V * Fr * 4), N = new Float32Array(V * Fr * 4), hP = new Uint16Array(V * Fr * 4), hN = new Uint16Array(V * Fr * 4);
  for (let i = 0; i < V * Fr; i++) for (let c = 0; c < 3; c++) {
    P[i * 4 + c] = meta.min[c] + (qp[i * 3 + c] + 32768) / 65535 * meta.size[c]; N[i * 4 + c] = qn[i * 3 + c] / 127;
    hP[i * 4 + c] = THREE.DataUtils.toHalfFloat(P[i * 4 + c]); hN[i * 4 + c] = THREE.DataUtils.toHalfFloat(N[i * 4 + c]);
  }
  const mk = d => { const t = new THREE.DataTexture(d, V, Fr, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  const vatP = mk(hP), vatN = mk(hN), g = new THREE.BufferGeometry(), rest = meta.idleFrame * V;
  const pos = new Float32Array(V * 3), nrm = new Float32Array(V * 3), vid = new Float32Array(V);
  for (let i = 0; i < V; i++) { for (let c = 0; c < 3; c++) { pos[i * 3 + c] = P[(rest + i) * 4 + c]; nrm[i * 3 + c] = N[(rest + i) * 4 + c]; } vid[i] = i; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('vid', new THREE.BufferAttribute(vid, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); anim.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAnim', anim);
  const mesh = new THREE.InstancedMesh(g, farMaterial(meta, tex, vatP, vatN), cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'citizens-far-' + m.id;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  return { meta, mesh, anim, stride: meta.strideMetersPerCycle };
}

async function init() {
  const c = window.__city, L = window.__cityLife;
  const B = budgetFor(c.TIER, c.MOBILE);
  const aionMode = Q.get('aion') ?? '3';
  const aionEnabled = aionMode === '1' || aionMode === '2' || aionMode === '3';
  const coffee = aionMode === '3' && L.shops.find(shop => shop.id === 'coffee');
  let aionStorage = null;
  if (aionMode === '2' || aionMode === '3') {
    try { aionStorage = window.localStorage; } catch { /* Fall back to session recall. */ }
  }
  const arcade = coffee && L.shops.find(shop => shop.id === 'arcade');
  const district = coffee ? makeDistrict(aionStorage, !!arcade) : null;
  const cinderMarket = window.__cityScene === 'xrpl' && Q.get('cinder-market') === '1';
  const man = await fetch(new URL('models.json', ASSETS)).then(r => r.json());
  const ids = man.models.map(m => m.id);
  const crowdIds = man.models.filter(m => !m.namedOnly).map(m => m.id);
  const peds = c.pedMesh, shop = L && L.shopperMesh;
  const named = [];
  try {
    const idx = await fetch(new URL('index.json', DATA)).then(r => r.json());
    const roster = idx.citizens || [];
    const airportGuard = aionMode === '3' && !Q.has('noairport') && window.__airport?.citizenPosts;
    for (const id of airportGuard ? [...roster, 'airport-officer'] : roster) {
      const s = await fetch(new URL(id + '.json', DATA)).then(r => r.json());
      const err = validateCitizen(s, ids); if (err.length) { console.warn('citizen', id, err); continue; } named.push(s);
    }
  } catch (e) { console.warn('citizens: life scripts', e); }
  if (district) {
    for (const profile of DISTRICT_CAST) {
      const errors = validateCitizen(profile, ids);
      if (errors.length) throw new Error('Invalid district cast member: ' + profile.id);
      named.push(profile);
    }
  }
  const models = man.models.filter(m => !m.namedOnly || named.some(profile => profile.modelId === m.id));
  const beachWorld=window.__estate?.beach?.visitorWorld;
  const beachProfiles=(beachWorld?.profiles||[]).filter(p=>crowdIds.includes(p.modelId));
  const cap = (peds ? peds.count : 0) + (shop ? shop.count : 0) + named.length + beachProfiles.length + 1 + EXTRA_CAP; // one optional server-owned beat officer + headroom for extras (event crews, airport travellers)
  const FAR = {}; await Promise.all(models.map(async m => { FAR[m.id] = await loadFar(m, Math.max(1, cap)); }));
  // agents: crowd copies read their source instance; named ones run their own schedule
  const agents = [], rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const tint = i => new THREE.Color().setHSL(rnd(i, 3) * .1, .06 + rnd(i, 4) * .1, .5).multiplyScalar(1.6 + rnd(i, 5) * .35);
  // even mix: crowd member k uses model k mod N
  const add = (src, i, k) => agents.push(initMotion({ src, i, model: crowdIds[k % crowdIds.length], tint: tint(k), x: 0, z: 0, yaw: 0, walkWeight: 0, hidden: true }, rnd(k, 7), rnd(k, 2), rnd(k, 9)));
  let k = 0;
  if (peds) {
    const socialSlots=new Map(socialResidentSlots(peds.count,crowdIds.length));
    for (let i = 0; i < peds.count; i++) {
      add(peds,i,k++);
      const socialId=socialSlots.get(i),a=agents.at(-1);
      if(socialId){a.sharedSocialId=socialId;a.sharedSocialProfile=npcProfile(socialId);}
    }
  }
  if (shop) for (let i = 0; i < shop.count; i++) add(shop, i, k++);
  const world = () => ({ spawn: L.spawn || { x: 0, z: 52 }, police: L.police, fire: L.fire, ems: L.ems, power: L.power, airport: window.__airport?.citizenPosts, shops: L.shops, towers: (c.E && c.E.nodes) || [], colliders: c.colliders });
  const districtPoints = district ? districtTargets(coffee, c.colliders) : null;
  if (districtPoints && arcade) Object.assign(districtPoints, districtTargets(arcade, c.colliders, 'arcade-'));
  const targetFor = place => districtPoints?.[place] ?? resolvePlace(place, world());
  for (const s of named) {
    const p = targetFor(district?.assignment(s.id)?.place ?? activeEntry(s.schedule, nowMin()).place) || { x: 0, z: 52 };
    agents.push(initMotion({ named: s, memory: aionEnabled ? makeCitizenMemory(s.id, aionStorage) : null, model: s.modelId, tint: new THREE.Color(1.8, 1.8, 1.8), x: p.x + 3, z: p.z + 3, yaw: 0, n: { x: p.x + 3, z: p.z + 3, yaw: 0 }, walkWeight: 0, hidden: false, place: null, tgt: null, stuck: 0, last: 0 }, rnd(named.indexOf(s), 7), rnd(named.indexOf(s), 2), rnd(named.indexOf(s), 9)));
  }
  // Share the exact same FAR/near model pool, crowd spacing and chat candidates
  // as city citizens. No legacy beach silhouette or extra near rig budget.
  for(const p of beachProfiles){
    const start=beachWorld.point(p.lane,2.8),idx=k++;
    const agent=initMotion({beach:p,named:p,model:p.modelId,tint:new THREE.Color(1.8,1.8,1.8),x:start.x,z:start.z,y:beachWorld.height,yaw:beachWorld.yaw,n:{...start,yaw:beachWorld.yaw},walkWeight:0,hidden:true},rnd(idx,7),rnd(idx,2),rnd(idx,9));
    agent.mind=aionEnabled?npcLife(p.id,p):null;
    if(agent.mind){agent.habit=agent.mind.profile.habit;agent.curious=agent.mind.profile.curiosity;}
    agent.beachMotion={...MOTION,snap:Infinity,maxSpeed:p.speed};
    agents.push(agent);
  }
  const lives = aionEnabled ? createCitizenLives(c, L) : null;
  CC.agents = agents;   // read-only list for npc-chat.mjs tap picking (x/z/hidden/mind)
  for (const a of agents) if (lives && !a.beach) {
    const id = a.named?.id || (a.src === shop ? 'shopper-' : 'resident-') + a.i;
    const role = a.named?.faction === 'Precinct 1' || id === 'airport-officer' ? 'officer' : a.named?.faction === 'Cinder Crew' ? 'gang' : a.src === shop ? 'shopper' : 'resident';
    lives.attach(a, id, { name: a.named?.name, personality: a.named?.personality, role });
  }
  for (const { id } of models) c.S.add(FAR[id].mesh);
  const hideCapsules = () => { if (c.pedMesh) c.pedMesh.visible = false; if (L && L.shopperMesh) L.shopperMesh.visible = false; };
  hideCapsules();
  CC.far = FAR;   // mark that 3D people are in the scene so a later failure must not bring the capsules back
  // near LOD pool: each model's rigged glTF is fetched only the first time someone of that model comes close.
  // Phones get 512 px textures (<id>-tex-512/) instead of 1024 px.
  const lm = new THREE.LoadingManager(); if (c.MOBILE || c.TIER === 'low') lm.setURLModifier(u => u.replace(/-tex\//, '-tex-512/'));
  const gl = new GLTFLoader(lm), NEAR = {}, loading = {};
  const want = model => { if (!loading[model]) loading[model] = gl.loadAsync(gaitAsset(model + '.gltf').href).then(g => { NEAR[model] = g; }).catch(e => { NEAR[model] = null; console.warn('citizens near', model, e); }); };
  const slots = [];
  const martBag=MART_BAG_ON?makeMartBagPresentation(THREE):null;
  const dexSurvey=DEX_SURVEY_ON?makeDexSurveyPresentation(THREE):null;
  const fieldLocker=FIELD_LOCKER_ON?makeFieldLockerPresentation(THREE,c.S):null;
  const protectedArm = model => ['casual-m-b', 'keys-portrait'].includes(model) ? 'R' : null;
  const getSlot = model => {
    let s = slots.find(o => !o.agent && o.model === model); if (s) return s;   // (an extra holds its slot through .agent too)
    if (slots.filter(o => o.model === model).length >= B.near) return null;
    if (!NEAR[model]) { want(model); return null; }   // far LOD keeps drawing them until the near model has loaded
    const g = NEAR[model], root = SkeletonUtils.clone(g.scene); root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; } });
    const mixer = new THREE.AnimationMixer(root), clip = n => g.animations.find(a => a.name === n) || g.animations[0];
    const walk = mixer.clipAction(clip('Walk')), idle = mixer.clipAction(clip('Idle')); walk.play(); walk.paused = true; idle.play();
    const bones = {}; root.traverse(o => { if (o.isBone) bones[o.name.replace('.', '')] = o; });
    root.rotation.order = 'YXZ';
    s = { model, root, mixer, walk, idle, bones, handsBusy: model === 'keys-portrait', protectedArm: protectedArm(model), agent: null };   // keys stay in hand
    root.visible = false; c.S.add(root); slots.push(s); return s;
  };
  // DOM name tags + dialogue for named citizens
  const css = document.createElement('style'); css.textContent = `.czTag{position:fixed;left:0;top:0;pointer-events:none;z-index:4;font:700 11px system-ui;color:#ffe2b8;text-shadow:0 0 4px #000;white-space:nowrap;transform:translate(-50%,-100%)}
.czBub{position:fixed;left:0;top:0;pointer-events:none;z-index:4;max-width:220px;background:#16101ae6;border:1px solid #ff9b4a88;color:#fff;border-radius:10px;padding:6px 9px;font:12px/1.3 system-ui;opacity:0;transition:opacity .4s}.czBub.on{opacity:1}
/* Intrinsic text widths fit even a narrow viewport. Only actor overlays use
   the clamped transform; independent signs keep their original styling. */
.czTag.czAmbient{box-sizing:border-box;width:max-content;max-width:calc(100vw - 8px);white-space:normal;overflow-wrap:anywhere;text-align:center}
.czBub.czAmbient{max-width:min(220px,calc(100vw - 28px));overflow-wrap:anywhere}
/* The chat sheet already names the speaker and shows the full reply. Keep
   the world and its ambient timers running, but unpaint only actor overlays
   for the duration of the real dialog (not unrelated world/location signs). */
body:has(> #npcChat:not([hidden])) > .czAmbient{visibility:hidden!important}
/* Only a real shared reaction can reappear over a paused chat; unrelated
   ambient dialogue stays suppressed. A normal chat remains unchanged. */
.czTag.czSharedSocial{white-space:pre;text-align:center;line-height:1.15}
.czTag.czAmbient.czSharedSocial{white-space:pre-wrap}
.czTag.czSharedStartled{color:#ffe2b8;background:#231711df;border:1px solid #a8673d;border-radius:5px;padding:2px 5px}
body:has(> #npcChat[data-shared-paused="true"]:not([hidden])) > .czTag.czSharedStartled{visibility:visible!important}
@media (max-width:600px){.czBub{max-width:160px;font-size:10.5px}.czBub.czAmbient{max-width:min(160px,calc(100vw - 28px))}.czTag{font-size:9.5px}}`; document.head.append(css);
  // Layout dimensions are delivered asynchronously only when an intrinsic
  // box changes (text, viewport, visibility or font). No per-frame DOM size
  // reads. Keep the old anchors until a real positive size is known.
  const tagSize=new WeakMap();
  const tagObserver=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
    for(const entry of entries){const b=entry.borderBoxSize?.[0]||entry.borderBoxSize;if(b?.inlineSize>0&&b.blockSize>0)tagSize.set(entry.target,{w:b.inlineSize,h:b.blockSize});}
  }):null;
  const addTag = a => { a.tag = document.createElement('div'); a.tag.className = 'czTag czAmbient'; a.bub = document.createElement('div'); a.bub.className = 'czBub czAmbient'; document.body.append(a.tag, a.bub); tagObserver?.observe(a.tag); tagObserver?.observe(a.bub); a.next = 0; };
  for (const a of agents) if (a.named || a.mind || a.sharedSocialId) addTag(a);
  const districtAgents = district ? new Map(agents.filter(a => a.named).map(a => [a.named.id, a])) : null;
  const closureSign = district ? document.createElement('div') : null;
  if (closureSign) {
    closureSign.className = 'czTag';
    closureSign.textContent = 'Hot Beans · Closed early';
    closureSign.hidden = true;
    document.body.append(closureSign);
  }
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.2), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
  let nearSet = [], pickT = 0, last = performance.now(), lastSocialFrame=last, fpsN = 0;
  const grid = makeGrid(2), liveMotion = {...MOTION, snap: Infinity};
  const FLEE_MOTION = {...MOTION, snap: Infinity, maxSpeed: 4.6, accel: 4.5, catchUp: 3.2, turnWalk: 4.2};
  const cityNav = lives ? cityNpcNavigation() : null;
  const collisionFree = cityNav?.segment;
  agents.forEach((a,i)=>{a.crowdSlot=i;a.crowdSample={actor:a,x:a.x,z:a.z};});
  let officerAgent=null,officerLoad=null,officerFailed=false;
  function ensureOfficer() {
    const row=sharedResidentRow(window.__citySharedResidents,SHARED_OFFICER.id);
    if(!row){officerFailed=false;return;}
    if(officerAgent||officerLoad||officerFailed)return;
    const model=man.models.find(m=>m.id===SHARED_OFFICER.modelId);
    if(!model)return;
    // Reuse Roe's existing FAR/near model pools. If that district is disabled,
    // load the officer model lazily, only on an actual room receipt.
    officerLoad=(FAR[model.id]?Promise.resolve(FAR[model.id]):loadFar(model,Math.max(1,cap))).then(pool=>{
      if(!FAR[model.id]){FAR[model.id]=pool;c.S.add(pool.mesh);}
      const current=sharedResidentRow(window.__citySharedResidents,SHARED_OFFICER.id);
      if(!current)return; // never instantiate an actor from a stale receipt
      const [,x,y,z,yaw]=current;
      const a=initMotion({named:SHARED_OFFICER,model:model.id,tint:new THREE.Color(1.8,1.8,1.8),
        x,y,z,yaw,n:{x,z,yaw},walkWeight:0,hidden:true},.43,.5,.22);
      a.crowdSlot=agents.length;a.crowdSample={actor:a,x,z};
      addTag(a);agents.push(a);officerAgent=a;
    }).catch(e=>{CC.officerError=String(e);officerFailed=true;}).finally(()=>{officerLoad=null;});
  }
  const vis = a => fr.intersectsSphere(sph.set(v.set(a.x, 1, a.z), 1.2));
  function stepNamed(a, dt, now) {
    const e = district?.assignment(a.named.id, cinderMarket ? nowMin() : null) ?? activeEntry(a.named.schedule, nowMin());
    if (a.entry !== e) {
      a.entry = e;
      a.pending = e.say;
      if (a.place !== e.place) {
        a.place = e.place;
        a.tgt = targetFor(e.place);
        a.arrived = false;
      }
    }
    a.scuffling = district?.phase === 'clash' && (a.named.id === 'roe' || a.named.id === 'jax');
    if (a.scuffling) {
      const other = districtAgents.get(a.named.id === 'roe' ? 'jax' : 'roe');
      a.n.yaw = Math.atan2(other.n.x - a.n.x, other.n.z - a.n.z);
    }
    if (lives && a.mind) {
      if (a.tgt) lives.tick(a, dt, now, { id: a.place, ...a.tgt, activity: e.activity });
      return;
    }
    if (!a.tgt || a.arrived) return;
    const n = a.n, dx = a.tgt.x - n.x, dz = a.tgt.z - n.z, d = Math.hypot(dx, dz);
    if (d < 1.2) { a.arrived = true; observeVisit(a.memory, a.place, aionStorage); return; }
    const s = Math.min(d, 1.35 * dt), next = { x: n.x + dx / d * s, z: n.z + dz / d * s };
    if (cityNpcNavigation().segment(n, next)) { n.x = next.x; n.z = next.z; n.yaw = Math.atan2(dx, dz); }

  }
  const lifeLayer = makeLifeLayer(THREE);
  const chatPoses = new Set();
  // Extras: people owned by other City systems (events.js crews/suspects/fans, airport travellers) drawn with the same
  // scanned bodies: far = the shared VAT InstancedMesh of their model (no new program), near = this rigged slot pool
  // (same near budget as the crowd). The owner moves them (x, z, y, yaw); the walk cycle follows the distance they cover.
  // They never join `agents` (chat picking, AION lives and the shared social sync only see the crowd).
  const extras = new Set(), farLoads = {};
  let extraSeq = 0;
  const farFor = id => {
    if (FAR[id]) return FAR[id];
    const m = man.models.find(x => x.id === id);
    if (m && !farLoads[id]) farLoads[id] = loadFar(m, Math.max(1, cap)).then(pool => { if (!FAR[id]) { FAR[id] = pool; c.S.add(pool.mesh); } }).catch(e => console.warn('citizens extra', id, e));
    return null;
  };
  CC.addExtra = ({ model, tint = null, x = 0, z = 0, y = 0, yaw = 0 } = {}) => {
    if (!man.models.some(m => m.id === model) || extras.size >= EXTRA_CAP) return null;
    farFor(model); const k = 900 + extraSeq++;
    const a = { extra: true, model, tint: new THREE.Color(1.8, 1.8, 1.8), nearTint: null, x, z, y, yaw, px: x, pz: z, ph: rnd(k, 7), v: 0, walkWeight: 0, lean: 0, pace: rnd(k, 2), habit: rnd(k, 9) * 6, hidden: false, slot: null };
    if (tint) { a.tint.setRGB(tint[0], tint[1], tint[2]); a.nearTint = new THREE.Color(tint[0] / 1.8, tint[1] / 1.8, tint[2] / 1.8); }
    a.remove = () => { extras.delete(a); if (a.slot) { a.slot.root.visible = false; a.slot.agent = null; a.slot = null; } };
    extras.add(a); return a;
  };
  CC.extras = extras;
  // near slots keep their model's shared materials; a tinted extra (firefighter coat, medic shirt) gets the slot's own copies
  const slotTint = (s, col) => {
    if (!col && !s.tinted) return;
    if (!s.own) { s.own = []; s.root.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material)) { const m = o.material.clone(); s.own.push([o, o.material, m, m.color.clone()]); } }); }
    for (const [o, orig, m, base] of s.own) { o.material = col ? m : orig; if (col) m.color.copy(base).multiply(col); }
    s.tinted = !!col;
  };
  function tick(frameAt=performance.now()) {
    requestAnimationFrame(tick); if (window.__cityPaused) return;
    const now = performance.now(), wallDt=Math.min(.8,(now-last)/1000),dt=Math.min(.1,wallDt); last = now; if (dt <= 0) return;
    const socialDt=sharedSocialFrameDelta(lastSocialFrame,frameAt);lastSocialFrame=frameAt;
    if (lives) pumpNpcRoutes(now);
    hideCapsules();   // keep the legacy capsule crowd hidden; anything that re-shows it would overlay the 3D people
    const cam = c.C; cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    const cx = cam.position.x, cz = cam.position.z;
    if (district) {
      const wasClosed = district.coffeeClosed;
      district.tick(dt, id => {
        const agent = districtAgents.get(id);
        return agent?.arrived && agent.entry === district.assignment(id);
      });
      if (district.coffeeClosed !== wasClosed) L.setShopClosed?.('coffee', district.coffeeClosed);
    }
    // GTA-style locomotion: the crowd sims say where people are headed; each body eases, turns, leans and sidesteps.
    ensureOfficer();
    const P = c.getMode && c.getMode() === 'explore' && c.P && c.P.pos ? c.P.pos : null;
    grid.clear();
    for (const a of agents) if (!a.hidden && (lives || (Math.abs(a.x - cx) < 70 && Math.abs(a.z - cz) < 70))) {
      a.crowdSample.x=a.x;a.crowdSample.z=a.z;grid.add(a.crowdSample);
    }
    const t0 = window.__cityThreats, t1 = KO_ON ? window.__npcThreats : null, threats = t1?.length ? (t0?.length ? t0.concat(t1) : t1) : t0?.length ? t0 : null;
    const socialEnabled=window.__citySharedSocialEnabled===true,socialPair=socialEnabled?sharedSocialPair(window.__citySharedResidents):null;
    for (const a of agents) {
      let tx, tz, tyaw;
      if (KO_ON && a.koHit && now - a.koHit < KO.stunMs && !a.ko) { a.dexSurveyW=0;clearCrowdPanicPose(a); a.v = 0; a.walkWeight *= .85; continue; }   // dazed by a hit
      if (KO_ON && a.ko) { clearCrowdPanicPose(a); const k = a.ko; a.x = k.x; a.z = k.z; a.y = k.y || 0; a.yaw = k.yaw; a.v = 0; a.walkWeight = 0; a.hidden = !!k.gone; a.dexSurveyW=0; a.init = false; a.ptx = undefined; continue; }
      const social=!!a.sharedSocialId&&socialEnabled;
      const sharedId=social?a.sharedSocialId:a.named?.id;
      // Server-shared preview replaces the existing actor's route, not their identity/model.
      const shared = sharedResidentRequired(sharedId,window.__citySharedResidents,window.__citySharedResidentEnabled,socialEnabled);
      if (shared) {
        clearCrowdPanicPose(a);
        if(social)preserveSocialLocal(a);
        const row=social?socialPair?.find(r=>r[0]===sharedId):sharedResidentRow(window.__citySharedResidents,sharedId);
        if(!row){
          // Keep the same actor hidden while awaiting a server receipt. Do
          // not swap in a cosmetic local resident on visibility/reconnect.
          a.hidden=true;a.walkWeight=0;a.authorityBound=false;a.dexSurveyW=0;a.sharedLifeActivity='';delete a.martBinding;delete a.martBindingCheckAt;
          delete a.sharedHelpReturnRevision;delete a.sharedHelpReturnSeq;delete a.sharedHelpApproachVisual;delete a.sharedResidentRevision;delete a.sharedReactionW;delete a.sharedDutyW;delete a.sharedIncidentW;delete a.sharedObserveW;delete a.sharedSupportW;delete a.sharedResidentState;
          clearSharedWitnessGesture(a);
          a.sharedResidentMissing=true;a.sharedSocial=social;a.sharedSocialMeeting=false;
          a.tag?.classList.remove('czSharedStartled');
          syncSharedNpcChat(a,null);
          continue;
        }
        delete a.sharedResidentMissing;
        const martCandidate=martVisitRow(row),nwCandidate=nwCrossingRow(row);
        if(nwCandidate&&(window.__cityScene!=='xrpl'||window.__cityWanted?.layoutV!==NW_LAYOUT_V||!nwRenderedGeometry(window.__traffic?.sim?.()?.G)||!nwCrosswalk(window.__traffic?.sim?.()?.G))){a.hidden=true;a.authorityBound=false;a.walkWeight=0;delete a.westVisualDistance;delete a.westReceipt;delete a.westFinishAt;continue;}
        if(martCandidate){
          // A location that isn't actually mounted in this client's current
          // XRPL scene may not draw a fake shop visit. Bind lazily once; a
          // late scene may retry at a bounded interval, never per frame.
          if(!a.martBinding&&now>=(a.martBindingCheckAt||0)){
            a.martBinding=!!L.aionMartLocation?.();a.martBindingCheckAt=now+2000;
          }
          if(!a.martBinding){a.hidden=true;a.authorityBound=false;a.walkWeight=0;continue;}
        }else{delete a.martBinding;delete a.martBindingCheckAt;}
        a.hidden=false;a.scuffling=false;a.sharedSocial=social;a.sharedSocialMeeting=false;
        const [,x,y,z,yaw,moving,revision,state]=row;
        if(!a.authorityBound){a.x=x;a.z=z;a.yaw=yaw;a.v=0;a.authorityBound=true;delete a.westVisualDistance;delete a.westReceipt;delete a.westFinishAt;if(westCrossingRow(row)||martCandidate||nwCandidate)a.westVisualDistance=row[10];}
        const prevYaw=a.yaw, oldX=a.x, oldZ=a.z;
        const dutyOfficer=sharedId===SHARED_OFFICER.id,observing=['observing','reassured'].includes(state)||['observing','reassured'].includes(a.sharedResidentState);
        const westRow=dutyOfficer&&(westCrossingRow(row)||martCandidate||nwCandidate);
        if(westRow&&a.westReceipt&&a.westReceipt.row[8]!==row[8]){a.hidden=true;a.authorityBound=false;a.walkWeight=0;delete a.westVisualDistance;delete a.westReceipt;delete a.westFinishAt;continue;}
        if(westRow&&a.westReceipt?.row[6]!==row[6]){a.westReceipt={row:row.slice(),at:now};delete a.westFinishAt;}
        if(!westRow&&dutyOfficer&&Number.isFinite(a.westVisualDistance)&&a.westVisualDistance>0){
          a.westFinishAt??=now;
          if(!(a.westReceipt?.row[8]==='aion-north-mart'?canFinishMartVisual:a.westReceipt?.row[8]==='aion-nw-crossing'?canFinishNWVisual:canFinishWestVisual)(a.westReceipt?.row,row,a.westVisualDistance,a.westReceipt?.at,a.westFinishAt,now)){
            // Fail closed on an actually stale/changed journey: hide one
            // frame and rebind latest authority; never replay or visibly
            // interpolate the stale path across intervening buildings.
            a.hidden=true;a.authorityBound=false;a.walkWeight=0;
            delete a.westVisualDistance;delete a.westReceipt;delete a.westFinishAt;delete a.sharedResidentRevision;
            continue;
          }
        }
        const westVisual=!!westRow||(dutyOfficer&&Number.isFinite(a.westVisualDistance)&&a.westVisualDistance>0);
        const withdrawing=validSharedWithdrawal(row),routine=withdrawing||validSharedRoutine(row)||validOfficerRoutine(row)||westVisual;
        const bounded=dutyOfficer||observing||routine,receiptDt=(social||westVisual)?socialDt:bounded?wallDt:dt;
        const ease=1-Math.exp(-12*receiptDt);
        // The beat actor or witness must catch up to its actual server row on a
        // slow phone, but not jump across the plaza after a stalled frame.
        const dutyWalking=dutyOfficer&&(state==='responding'||a.sharedResidentState==='responding'||westVisual),speedCap=dutyWalking?1.6:2.4;
        const gap=Math.hypot(x-a.x,z-a.z),move=bounded&&gap>0?Math.min(ease,receiptDt*speedCap/gap):ease;
        let turn=wrap(yaw-a.yaw)*ease;
        const socialStep=social?stepSharedSocialMotion(a,x,z,receiptDt):0;
        if(westVisual){
          // A severely delayed display may receive the ordinary plaza row
          // after the server has already completed its real return. Finish
          // the existing certified path rather than interpolating across
          // buildings. The latest ordinary row remains sole authority.
          const goal=westRow?row[10]:0;
          if(!Number.isFinite(a.westVisualDistance)){
            const gap=Math.hypot(oldX+3,oldZ-59),step=receiptDt*1.6;
            if(gap>step){a.x=oldX+(-3-oldX)*step/gap;a.z=oldZ+(59-oldZ)*step/gap;}
            else {a.x=-3;a.z=59;a.westVisualDistance=0;}
          }else{
            const dir=Math.sign(goal-a.westVisualDistance)||(westRow?row[11]:-1);
            a.westVisualDistance=stepWestVisual(a.westVisualDistance,goal,receiptDt);
            const q=(a.westReceipt?.row[8]==='aion-north-mart'?martPoint:a.westReceipt?.row[8]==='aion-nw-crossing'?nwPoint:westPoint)(a.westVisualDistance,dir);a.x=q.x;a.z=q.z;turn=wrap(q.yaw-a.yaw)*ease;
          }
        }else if(!social){delete a.westVisualDistance;delete a.westReceipt;delete a.westFinishAt;a.x+=(x-a.x)*move;a.z+=(z-a.z)*move;}
        a.yaw=wrap(a.yaw+(bounded?Math.max(-4*receiptDt,Math.min(4*receiptDt,turn)):turn));
        a.y=y;a.n??={x,z,yaw};a.n.x=x;a.n.z=z;a.n.yaw=yaw;
        a.sharedResidentRevision=revision;a.sharedResidentState=state;
        a.tag?.classList.toggle('czSharedStartled',a.sharedResidentState==='startled');
        if(social){
          // A reserved low-tier model may retain a prior local chat/attention
          // overlay. The server's paired facing is the only body orientation.
          chatPoses.delete(a);delete a.chatYaw;delete a.chatNod;delete a.chatNodTime;
          delete a.socialFocus;delete a.socialUntil;a.chatW=a.chatPivotWeight=0;
        }
        a.sharedReactionW=(a.sharedReactionW||0)+((a.sharedResidentState==='startled'?1:0)-(a.sharedReactionW||0))*(1-Math.exp(-8*dt));
        a.sharedDutyW=(a.sharedDutyW||0)+((state==='acknowledging'?1:0)-(a.sharedDutyW||0))*(1-Math.exp(-8*receiptDt));
        const incidentCheck=dutyOfficer&&state==='responding'&&row[9]==='check'&&Math.hypot(x-a.x,z-a.z)<.25;
        a.sharedIncidentW=(a.sharedIncidentW||0)+((incidentCheck?1:0)-(a.sharedIncidentW||0))*(1-Math.exp(-8*receiptDt));
        a.sharedObserveW=(a.sharedObserveW||0)+((state==='observing'?1:0)-(a.sharedObserveW||0))*(1-Math.exp(-8*receiptDt));
        if(state==='observing'||a.sharedWitnessW>0)stepSharedWitnessGesture(a,state,row[8],receiptDt);
        a.sharedSupportW=(a.sharedSupportW||0)+((state==='reassured'?1:0)-(a.sharedSupportW||0))*(1-Math.exp(-8*receiptDt));
        const returnVisual=social&&sharedId==='resident-19'?sharedHelpPresentation.activity(row,oldX,a.x,now):null;
        const approachVisual=social&&sharedId==='resident-19'?sharedHelpPresentation.approachActivity(row,oldX,a.x,now):null;
        if(returnVisual){a.sharedHelpReturnRevision=returnVisual.revision;a.sharedHelpReturnSeq=returnVisual.seq;}
        else{delete a.sharedHelpReturnRevision;delete a.sharedHelpReturnSeq;}
        if(approachVisual)a.sharedHelpApproachVisual={...approachVisual,fromX:oldX};
        else delete a.sharedHelpApproachVisual;
        a.sharedLifeActivity=social?(returnVisual?'Returning to plaza':approachVisual?'Going to check on Dex':sharedSocialActivity(row,sharedId)):sharedId===SHARED_OFFICER.id?(state==='acknowledging'?'Checking on citizen':state==='responding'?({approach:'Walking to reported incident',check:'Checking incident area',return:'Returning to plaza beat'}[row[9]]):sharedOfficerActivity(row)||(moving?'Walking the plaza beat':'Watching the plaza')):withdrawing?(moving?'Leaving the disturbance':'Taking space') :a.sharedResidentState==='startled'?'Startled':state==='observing'?'Noticed a disturbance':state==='reassured'?(row[9]==='npc-help'?'Reassured by Morgan':'Thanks for checking in'):sharedRoutineActivity(row)|| (sharedId==='dex'?(moving?'Mapping the plaza':'Checking the route'):(moving?'Walking downtown':'Taking a moment'));
        // Chat details and the overhead tag read the same accepted activity.
        syncSharedNpcChat(a,social?null:row);
        // A held server row can still be approaching on a slow display.
        // Advance real gait by covered distance until the visible body arrives.
        const moved=Math.hypot(a.x-oldX,a.z-oldZ);
        const visualSpeed=social?(receiptDt>0?socialStep/receiptDt:a.v):(dutyWalking||routine)?(receiptDt>0?moved/receiptDt:0):(moving?.8:0);
        a.v+=(visualSpeed-a.v)*ease;a.lean=0;
        a.sharedSocialMeeting=social&&row[9]==='meeting'&&Math.hypot(x-a.x,z-a.z)<.06&&a.v<.25&&Math.abs(wrap(yaw-a.yaw))<.18;
        a.yawRate=wrap(a.yaw-prevYaw)/dt;
        const step=social?socialStep:(dutyWalking||routine)?moved:Math.min(.2,moved);
        const pivot=a.v<.35?Math.abs(wrap(a.yaw-prevYaw))*.22:0;
        a.ph=(a.ph+(step+pivot)/FAR[a.model].stride)%1;
        const ww=Math.min(1,Math.max(a.v/.75,pivot>0?Math.min(.6,Math.abs(a.yawRate)*.4):0));
        a.walkWeight+=(ww*ww*(3-2*ww)-a.walkWeight)*ease;
        a.still=a.v<.08?(a.still||0)+dt:0;
        if(sharedId==='dex')stepDexSurvey(a,row,receiptDt,{enabled:DEX_SURVEY_ON,interrupted:state!=='normal'||activeNpcChatAgent()===a||a.chatW>.02||!!a.ko||(!!a.koHit&&now-a.koHit<KO.stunMs)});
        continue;
      }
      if (a.authorityBound || a.sharedLifeActivity || a.sharedResidentMissing) {
        syncSharedNpcChat(a,null);a.tag?.classList.remove('czSharedStartled');
        a.authorityBound=false;a.dexSurveyW=0;a.sharedSocial=false;a.sharedSocialMeeting=false;a.hidden=false;a.init=false;a.ptx=undefined;a.ptz=undefined;
        delete a.sharedHelpReturnRevision;delete a.sharedHelpReturnSeq;delete a.sharedHelpApproachVisual;delete a.sharedResidentRevision;delete a.sharedReactionW;delete a.sharedDutyW;delete a.sharedIncidentW;delete a.sharedObserveW;delete a.sharedSupportW;delete a.sharedResidentState;delete a.sharedLifeActivity;delete a.sharedResidentMissing;a.entry=null;a.place=null;
        clearSharedWitnessGesture(a);delete a.sharedWitnessSeq;
        restoreSocialLocal(a);
      }
      if(a.beach){
        if(!updateBeachVisitor(a,beachWorld,beachWorld.clock(),activeNpcChatAgent()===a,npcObserve))continue;
        tx=a.n.x;tz=a.n.z;tyaw=a.n.yaw;
      }else if (a.named) { stepNamed(a, dt, now); tx = a.n.x; tz = a.n.z; tyaw = a.n.yaw; }
      else if (lives && a.mind) { lives.tick(a, dt, now); tx = a.n.x; tz = a.n.z; tyaw = a.n.yaw; }
      else {
        const e = a.src.instanceMatrix.array, o = a.i * 16;
        a.hidden = o >= e.length || e[o] * e[o] + e[o + 1] * e[o + 1] + e[o + 2] * e[o + 2] < 1e-6;
        if (a.hidden) { clearCrowdPanicPose(a); a.walkWeight = 0; a.init = false; a.ptx = undefined; continue; }
        tx = e[o + 12]; tz = e[o + 14]; tyaw = Math.atan2(e[o + 8], e[o + 10]);
      }
      // INFAMOUS (infamous-crowd-core.mjs): anywhere in the city, people back off wanted players and scatter from
      // shots, blasts and cruisers. window.__cityThreats is kept by city-wanted.mjs from shared room events.
      let fleeing = null;
      if (THREATS_ON && threats && !a.named && !a.beach && a !== activeNpcChatAgent()) fleeing = fleeTarget(a.x, a.z, threats, now, a.flee || (a.flee = {}));
      if (fleeing) { tx = fleeing.x; tz = fleeing.z; tyaw = fleeing.yaw; }
      const close = Math.abs(a.x - cx) < 45 && Math.abs(a.z - cz) < 45;
      const push = (close || lives) ? avoidPush(a, grid, P && Math.hypot(P.x - a.x, P.z - a.z) < 4 ? P : null, a.push || (a.push = { x: 0, z: 0 })) : null;
      const prevYaw = a.yaw;
      const oldX = a.x, oldZ = a.z;
      const canStep=a.beach?(from,to)=>beachWorld.segment(from,to)&&(!collisionFree||collisionFree(from,to)):collisionFree;
      let step = stepMotion(a, tx, tz, tyaw, dt, push, fleeing ? FLEE_MOTION : a.beachMotion|| (a.mind ? liveMotion : MOTION));
      if (canStep && !canStep({ x: oldX, z: oldZ }, a)) {
        a.x = oldX; a.z = oldZ; a.v = 0; step = 0;
        if (a.navigation) { a.navigation.x = oldX; a.navigation.z = oldZ; a.navigation.status = 'blocked'; a.navigation.retry = now + 1500; }
      }
      if ((a.mind||a.beach) && !a.scuffling) step += separateCitizen(a, grid, dt, canStep, a.spaceStep || (a.spaceStep={x:0,z:0}));
      // Existing checked movement owns speed/position; the pose only reads it.
      if (CROWD_POSE_ON && THREATS_ON && !a.hidden && !a.beach && (!a.named || namedCivilianEligible(a)))
        stepCrowdPanicPose(a, !a.scuffling && a !== activeNpcChatAgent() ? (a.named ? namedCivilianCue(a, t0, now) : fleeing) : null, dt);
      else clearCrowdPanicPose(a);
      a.y = a.beach ? beachWorld.height : a.place?.startsWith('airport:') ? (c.groundAt?.(a.x, a.z, 0) || 0) : 0;
      // feet step while pivoting on the spot, so turns are not a slide
      const pivot = a.v < .35 ? Math.abs(wrap(a.yaw - prevYaw)) * .22 : 0;
      a.ph = (a.ph + (step + pivot) / FAR[a.model].stride) % 1;
      const ww = Math.min(1, Math.max(a.v / .75, pivot > 0 ? Math.min(.6, Math.abs(a.yawRate) * .4) : 0));
      a.walkWeight += (ww * ww * (3 - 2 * ww) - a.walkWeight) * (1 - Math.exp(-12 * dt));
      a.still = a.v < .08 ? (a.still || 0) + dt : 0;
    }
    // Only the selected actor and actors finishing a previous turn receive this visual overlay.
    const chatAgent = P ? activeNpcChatAgent() : null;
    if (chatAgent?.crowdSample?.actor === chatAgent) chatPoses.add(chatAgent);
    for (const a of chatPoses) {
      if (!stepCitizenChatPose(a, a === chatAgent ? P : null, dt, FAR[a.model].stride)) chatPoses.delete(a);
    }
    if (lives) lives.perceive(agents, now);
    if ((pickT -= dt) <= 0) {
      pickT = .25; const pool = extras.size ? agents.concat([...extras]) : agents, sel = new Set(pickNear(pool, cx, cz, B.near, B.nearR, vis, true).map(i => pool[i]));
      for (const s of slots) if (s.agent && !sel.has(s.agent)) { lifeLayer.restore(s); if (!s.agent.extra) resetNpcAffect(s.agent); s.agent.slot = null; s.agent = null; s.root.visible = false; }
      for (const a of sel) { if (a.slot) continue; let s = null; try { s = getSlot(a.model); } catch (e) { CC.nearError = String(e && e.stack || e); } if (!s) continue; s.agent = a; a.slot = s; slotTint(s, a.extra ? a.nearTint : null); s.idle.reset().play(); }
      nearSet = slots.filter(s => s.agent).length;
    }
    const affectNow=AFFECT_ON&&window.__cityScene==='xrpl'?acceptedNpcMemoryTime():null;
    for (const s of slots) if (s.agent?.extra) {
      const a = s.agent, kv = KO_ON ? koView(a, now) : null;
      if (kv && !kv.stagger) { s.root.visible = !kv.gone && !a.hidden; if (!kv.gone) { s.root.position.set(kv.x, kv.y, kv.z); s.root.rotation.set(kv.pitch, kv.yaw, 0); s.walk.setEffectiveWeight(0); s.idle.setEffectiveWeight(1); } continue; }
      s.root.position.set(a.x, a.y, a.z); idleSway(a, now, _sw); s.root.rotation.set(_sw.x, a.yaw, _sw.z); s.root.visible = !a.hidden; if (kv?.stagger) s.root.rotation.x += kv.stagger;
      s.walk.time = a.ph * s.walk.getClip().duration; s.walk.setEffectiveWeight(a.walkWeight); s.idle.setEffectiveWeight(1 - a.walkWeight); s.mixer.update(dt);
    }
    for (const s of slots) if (s.agent && !s.agent.extra) {
      const a = s.agent, kv = KO_ON ? koView(a, now) : null;
      if (kv && !kv.stagger) { s.root.visible = !kv.gone; if (!kv.gone) { s.root.position.set(kv.x, kv.y, kv.z); s.root.rotation.set(kv.pitch, kv.yaw, 0); lifeLayer.restore(s); s.walk.setEffectiveWeight(0); s.idle.setEffectiveWeight(1); } continue; }
      s.root.position.set(a.x, a.y, a.z); idleSway(a, now, _sw); s.root.rotation.set((a.scuffling ? Math.sin(now * .009) * .13 : 0) + _sw.x - .18*(a.sharedReactionW||0) + (a.crowdPanicPose?.root||0), citizenRenderYaw(a), a.lean + _sw.z); if (kv?.stagger) s.root.rotation.x += kv.stagger;
      s.root.visible = !a.hidden;
      if (a.hidden) { resetNpcAffect(a); continue; }
      s.walk.time = ((a.ph + (a.chatPhase || 0)) % 1) * s.walk.getClip().duration;
      const weight = Math.max(a.walkWeight, a.chatPivotWeight || 0);
      lifeLayer.restore(s); s.walk.setEffectiveWeight(weight); s.idle.setEffectiveWeight(1 - weight); s.mixer.update(dt);
      lifeLayer(s, a, dt, now, P, affectNow);
    }
    dexSurvey?.sync(slots);
    martBag?.sync(slots,window.__cityAionMartStock,window.__cityAionEconomy,window.__cityScene==='xrpl'?window.__cityRoom:null,window.__cityAionMartLocker);
    fieldLocker?.sync(window.__cityAionMartStock,window.__cityAionEconomy,window.__cityAionMartLocker,window.__cityScene==='xrpl'?window.__cityRoom:null,c.C.position,now,window.__cityLife?.aionFieldLockerLocation);
    for (const id in FAR) FAR[id].mesh.count = 0;
    const eu = new THREE.Euler(0, 0, 0, 'YXZ');
    let drawn = 0;
    for (const a of extras) {   // distance-driven cycle, like the crowd: no foot slide whatever speed the owner moves them at
      if (a.ko) { a.walkWeight = 0; a.px = a.x; a.pz = a.z; continue; }
      const F = FAR[a.model] || farFor(a.model); let step = Math.hypot(a.x - a.px, a.z - a.pz); if (step > 3) step = 0; a.px = a.x; a.pz = a.z;
      a.v += (step / dt - a.v) * (1 - Math.exp(-8 * dt)); if (F) a.ph = (a.ph + step / F.stride) % 1;
      const ww = Math.min(1, a.v / .75); a.walkWeight += (ww * ww * (3 - 2 * ww) - a.walkWeight) * (1 - Math.exp(-12 * dt));
    }
    for (const a of extras.size ? agents.concat([...extras]) : agents) {
      if (a.hidden || a.slot || !FAR[a.model]) continue;
      const kv = KO_ON && (a.ko || a.koHit) ? koView(a, now) : null; if (kv?.gone) continue;
      const dx = a.x - cx, dz = a.z - cz; if (dx * dx + dz * dz > B.farR * B.farR || !vis(a)) continue;
      const F = FAR[a.model], n = F.mesh.count++;
      if (kv && !kv.stagger) { q.setFromEuler(eu.set(kv.pitch, kv.yaw, 0)); m4.compose(pv.set(kv.x, kv.y, kv.z), q, one); F.mesh.setMatrixAt(n, m4); F.mesh.setColorAt(n, a.tint); F.anim.array[n * 2] = a.ph % 1; F.anim.array[n * 2 + 1] = 0; drawn++; continue; }
      idleSway(a, now, _sw); q.setFromEuler(eu.set(_sw.x - .18*(a.sharedReactionW||0) + (a.crowdPanicPose?.root||0), citizenRenderYaw(a), a.lean + _sw.z)); if (kv?.stagger) q.multiply(koQ.setFromAxisAngle(koX, kv.stagger)); m4.compose(pv.set(a.x, a.y, a.z), q, one); F.mesh.setMatrixAt(n, m4); F.mesh.setColorAt(n, a.tint);
      F.anim.array[n * 2] = (a.ph + (a.chatPhase || 0)) % 1; F.anim.array[n * 2 + 1] = Math.max(a.walkWeight, a.chatPivotWeight || 0); drawn++;
    }
    for (const id in FAR) { const M = FAR[id].mesh; M.visible = M.count > 0; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; FAR[id].anim.needsUpdate = true; }
    // named-citizen tags & dialogue
    const W = innerWidth, H = innerHeight;
    if (closureSign && district.coffeeClosed) {
      v.set(coffee.door.x, 2.7, coffee.door.z).project(cam);
      closureSign.hidden = Math.hypot(coffee.door.x - cx, coffee.door.z - cz) >= 35 ||
        v.z >= 1 || Math.abs(v.x) >= 1 || Math.abs(v.y) >= 1;
      closureSign.style.transform = `translate(${(v.x + 1) * W / 2}px,${(1 - v.y) * H / 2}px) translate(-50%,-100%)`;
    } else if (closureSign) closureSign.hidden = true;
    let crowdTags = 0;const paintedTags=[];
    for (const a of agents) if (a.named || a.mind || a.sharedSocialId) {
      // The existing accepted down state has its own Knocked out / medical
      // marker. Do not also advertise a normal activity or old speech over it.
      // Recovery resumes the same label, routine and ordinary speech clock.
      if (KO_ON && a.ko) {
        if(a.tag.style.display!=='none')a.tag.style.display='none';
        if(a.bub.style.display!=='none')a.bub.style.display='none';
        a.bub.classList.remove('on');
        if(a.bub.textContent)a.bub.textContent='';
        a.hideAt=0;a.speechLayoutUntil=0;
        continue;
      }
      const d = Math.hypot(a.x - cx, a.z - cz); v.set(a.x, a.y + 2.15, a.z).project(cam); const on = !a.hidden && (a.named || a.mind || a.sharedSocial) && d < (a.named || a.sharedSocial ? 28 : 9) && (a.named || a.sharedSocial || crowdTags++ < 4) && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      const paint=on&&ambientCitizenPaintable(v);
      const display=paint?'':'none';if(a.tag.style.display!==display)a.tag.style.display=display;if(a.bub.style.display!==display)a.bub.style.display=display;if(!on)continue;
      const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; a.tag.classList.toggle('czSharedSocial',!!a.sharedSocial); const label = a.sharedSocial?a.sharedSocialProfile.name+'\n'+a.sharedLifeActivity:(a.named?.name || a.mind.profile.name) + (a.named?.faction ? ' · ' + a.named.faction : '') + (a.sharedLifeActivity || a.entry?.activity || a.lifeState ? ' · ' + (a.sharedLifeActivity || a.entry?.activity || a.lifeState) : '');
      if(a.tag.textContent!==label)a.tag.textContent=label;
      if(paint){paintedTags.push({a,x,y,distance:Math.hypot(a.x-cam.position.x,a.y-cam.position.y,a.z-cam.position.z)});a.bub.style.transform=ambientCitizenTransform(x,y-16,W);}
      if(a.sharedSocial||['startled','observing','reassured','withdrawing'].includes(a.sharedResidentState)||a.named?.id===SHARED_OFFICER.id){a.bub.classList.remove('on');a.bub.textContent='';a.hideAt=0;continue;}
      if (d < 10 && now > a.next) { const D = a.named?.dialogue || []; const line = district?.recall(a.named?.id) || a.pending || (a.arrived && recallLine(a.memory, a.place)) || (a.mind && (P && Math.hypot(P.x-a.x,P.z-a.z)<6 ? npcGreeting(a.mind, a.place || a.lifeTarget?.id || 'spawn') : npcRecall(a.mind, a.place || a.lifeTarget?.id || 'spawn'))) || D[(Math.random() * D.length) | 0]; a.pending = null; if (line) { a.bub.textContent = line; a.bub.classList.add('on'); a.hideAt = now + 5000; } a.next = now + 9000 + Math.random() * 6000; }
      if (a.hideAt && now > a.hideAt) { a.bub.classList.remove('on'); a.hideAt = 0; }
    }
    // Dialogue retains the original anchor and timing; its measured visible
    // box reserves room for the quieter name/activity labels. The chat sheet
    // owns the screen while open, including the existing startled exception.
    const measured=[];
    for(const item of paintedTags){const {a,x,y,distance}=item;
      if(a.bub.classList.contains('on'))a.speechLayoutUntil=now+400;
      const speech=!!a.bub.textContent&&now<(a.speechLayoutUntil||0),size=tagSize.get(a.tag);
      if(size)measured.push({key:a,x,y,distance,...size,fixed:speech,bubble:speech?tagSize.get(a.bub):null});
    }
    const positions=measured.length>1&&!window.__npcChatOpen?layoutAmbientCitizenTags(measured,W,H):null;
    for(const {a,x,y} of paintedTags){const p=positions?.get(a);a.tag.style.transform=ambientCitizenTransform(p?.x??x,p?.y??y,W);}
    CC.socialFrameAt=frameAt; // same rAF clock as the completed visible state
    CC.stats = { agents: agents.length, far: drawn, near: nearSet, named: named.length, learning: agents.filter(a => a.mind).length, navigation: lives ? cityNpcNavigation().stats : null, budget: B };
  }
  CC.district = district; CC.agents = agents; CC.slots = slots; CC.far = FAR; CC.ready = true; tick();
}
const nowMin = cityNpcMinutes;

if (Q.get('citizens') !== '0') (function wait(n = 0) {
  const c = window.__city, L = window.__cityLife;
  if (c && c.pedMesh && c.S && c.C && L && L.ready) init().catch(e => {
    console.warn('citizens: falling back to capsules', e); CC.error = String(e);
    // Only bring capsules back if the 3D crowd never made it into the scene. Re-showing them after
    // FAR meshes exist is what stacked the old capsule people on top of the current citizens.
    if (!CC.ready && !CC.far) { if (c.pedMesh) c.pedMesh.visible = true; if (L.shopperMesh) L.shopperMesh.visible = true; }
  });
  else if (n < 240) setTimeout(() => wait(n + 1), 500);
})();
