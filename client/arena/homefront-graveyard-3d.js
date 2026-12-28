import { homefrontPixelRatio, homefrontRendererName, homefrontSoftwareRenderer } from './homefront-render-budget.mjs';
import { createHomefrontSurfaces, worldSurfaceUVs } from './homefront-surface-materials.mjs';
// Three.js shared XRPL Graveyard scene for Homefront.
// Uses the existing Homefront world API as authority; this module owns presentation only.
import * as THREE from './vendor/three.module.min.js';
import { getGuestToken, fetchHomefront } from './homefront-guest.mjs';
import { trustedServer } from '../js/trusted-server.mjs';
import { chunkCoords, chunkKey, visibleChunkSet } from './homefront-world-streaming.mjs';
import { terrainElevation } from './homefront-terrain-generation.mjs';
import { inPineCrossing, nearestPineCreek, pineAmbienceAt, pineRouteDistance, pineSurfaceAt, pineCrossingBuilding, PINE_CROSSING_BOUNDS } from './homefront-pine-crossing.mjs';
import { addPineCrossingScenery, buildPineFacade } from './homefront-pine-scenery.mjs';
import { biomeAt, environmentalCandidates, landmarkCandidates } from './homefront-world-generation.mjs';
import { atmosphereAt, AMBIENT_UPDATE_MS } from './homefront-atmosphere.mjs';
import { groundDetailCandidates } from './homefront-ground-detail.mjs';
import { createHomefrontTuftGeometry, createHomefrontRubbleGeometry } from './homefront-ground-meshes.mjs';
import { createHomefrontFieldPackGeometry } from './homefront-field-pack.mjs';
import { DISTRICTS, LANDMARKS } from './homefront-exploration-content.mjs';
import { explorationGuidance } from './homefront-exploration-guidance.mjs';
import { buildLandmarkSetPiece } from './homefront-landmark-builder.mjs';
import { buildPowerStationSkyline, POWER_STATION_SITE } from './homefront-power-station.mjs';
import { INTERIORS, availableInteriorActions, buildInteriorSetPiece, interiorForLandmark, interiorRoom } from './homefront-interior-world.mjs';
import { sfx } from './sfx.js';
import { createZombieAudio } from './zaudio.js';
import { createZombieRenderer } from './fx.js';
import { attachViewControls, cameraPose, worldMove, walkingCameraHeading, directSprintRequested, releaseMovementControls } from './homefront-view.mjs';
import { createContinuousInput } from './homefront-continuous-input.mjs';
import { createHomefrontMoveTransport, createHomefrontResyncTransport } from './homefront-input-transport.mjs';
import { homefrontContextAction, homefrontActionTarget } from './homefront-context-action.mjs';
import { queueDoorwayTap } from './homefront-context-action-queue.mjs';
import { buildRoverMesh } from './homefront-rover-mesh.mjs';
import { closestStrandedSurvivor, survivorApproachCue, survivorInteraction, SURVIVOR_OFFSET } from './homefront-survivor-encounters.mjs';
import { createRoverControls } from './homefront-rover-controls.mjs';
import { nearestInteriorInteraction } from './homefront-room-proximity.mjs';
import { clipInteriorCamera, interiorCameraProbeOrigins, clipActorCamera } from './homefront-camera-occlusion.mjs';
import { applyInteriorVisualLayers } from './homefront-interior-visibility.mjs';
import { applyInteriorLampProfile } from './homefront-interior-lamps.mjs';
import { mergeSharedInteriorPresence } from './homefront-shared-presence.mjs';
import { nextInteriorEvent } from './homefront-interior-event-feed.mjs';
import { requiresHomefrontSceneRebuild, mergeHomefrontInputSnapshot, playerPositionUpdates, homefrontInputProximity } from './homefront-input-snapshot.mjs';
import { createTracerPool } from './homefront-tracers.mjs';
import { buildPlayerWalker, buildWalker, poseWalker } from '../js/walker.js';
import { buildFolkNpc } from '../js/folk-npc.mjs';   // rescue survivor + escorts on the realistic folk body (?npcs=classic = primitive walker)
import { cullable as cullFolk } from './homefront-folk-survivors.mjs';   // folk parts arrive unculled: cull them like the yard survivors
import * as WP from '../js/walker-phase.mjs';   // explorers' primitive-rig phase from distance (?gait=classic: wall time)
import { getPlayerModel } from '../js/player-model-choice.mjs';
import { lookModel, nftLookFor } from '../js/player-look.mjs';
import {applyHomefrontFieldLook} from './homefront-survivor-appearance.mjs';
import {createHomefrontCommunityArt} from './homefront-community-art.mjs';
import { NFT_PLAYER_AVATARS_ENABLED } from '../js/experience-avatar-policy.mjs';
import * as NftPick from '../js/nftpick.js';
import { infectedPresentation, visibleInfected } from './homefront-infected-presentation.mjs';
import { stepVertical, createMotion, turnToward } from '../js/player-motion.mjs';

function expeditionRiskLabel(self) {
  return (self.homefrontBand || self.frontierBand || 'Perimeter') +
    (Number.isFinite(self.homefrontDistance) ? ' · ' + self.homefrontDistance + ' m from Homefront' : '') +
    ' · Risk ' + (self.risk || 1) + '/5';
}
// Burn City walker avatars (shared with the city) at Graveyard scale; meshes reuse walker.js's cached geometry/materials.
const EXPLORER_SCALE = 1.45, LITE_AVATARS = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const localJump = createMotion();
// Firearm tiers (server table in server/homefront-firearms.js); cadence mirrors the server so autofire never trips attack_cooldown.
const FIREARM_IDS = ['smg', 'assault_rifle', 'machine_gun', 'heavy_machine_gun', 'fifty_cal'];
const WEAPON_IDS = ['pipe_blade', 'pump_shotgun', 'marksman_rifle', 'shock_maul', ...FIREARM_IDS];
const WEAPON_DELAY = { pipe_blade: 950, shock_maul: 950, pump_shotgun: 1150, marksman_rifle: 1350, smg: 950, assault_rifle: 950, machine_gun: 1000, heavy_machine_gun: 1050, fifty_cal: 1150 };
const TRACER_COLOR = { pump_shotgun: 0xffb45c, marksman_rifle: 0xd9f5ff, smg: 0xff9b4a, assault_rifle: 0xffe7a1, machine_gun: 0xffd27a, heavy_machine_gun: 0xffe6a0, fifty_cal: 0xfff2c4 };

const host = document.getElementById('graveyard3d');
// The hidden expedition must not build an entire world behind account entry
// or the refuge. Observe its actual layout, then initialize it once on entry.
if (host) {
  let started = false;
  const startWhenVisible = () => {
    if (started || !host.getClientRects().length || host.clientWidth === 0 || host.clientHeight === 0) return;
    started = true;
    visibilityObserver.disconnect();
    boot(host);
  };
  const visibilityObserver = new ResizeObserver(startWhenVisible);
  visibilityObserver.observe(host);
  startWhenVisible();
}

function boot(host) {
  const status = document.getElementById('graveyard3dStatus');
  const zombieAudio = createZombieAudio(sfx, { base: new URL('./sfx/', import.meta.url).href,
    mobile: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    isVoiceObstructed: pineVoiceObstructed });
  let zombieAudioStarted = false;
  let zombieAudioActive = false;
  const audioDirection = new THREE.Vector3();
  const startZombieAudio = () => { if (zombieAudioStarted) return; zombieAudioStarted = true; zombieAudio.start(); };
  // The touch pad stops bubbling so it can own the gesture. Capture the
  // gesture first, or mobile players can enter and walk in silence.
  for (const gesture of ['pointerdown', 'touchend', 'keydown']) {
    window.addEventListener(gesture, startZombieAudio, { once: true, passive: true, capture: true });
  }
  if (sfx.ctx_?.state === 'running') startZombieAudio();
  window.addEventListener('homefront:interior-breach', event => {
    const landmark = LANDMARKS.find(item => item.id === event.detail?.landmarkId);
    if (!landmark) return;
    startZombieAudio();
    if (sfx.has('attack')) sfx.play('attack', { pos: [landmark.x, terrainElevation(landmark.x, landmark.z) + 1.1, landmark.z], v: 1.1, ref: 4, max: 36, roll: 1.2 });
  });
  window.addEventListener('pagehide', () => { zombieAudio.stop(); stopFieldAudio(); stopRoverMotor(); }, { once: true });
  const API = trustedServer(new URLSearchParams(location.search).get('api'),   // ?api= only via the shared allowlist
    /fly\.dev$|localhost/.test(location.hostname) ? location.origin : 'https://burn-city-game.fly.dev');
  const token = () => getGuestToken() || localStorage.getItem('bcToken') || '';
  const homefrontFetch = (path, options) => fetchHomefront(API, path, options);
  const wantsContinuous = new URLSearchParams(location.search).get('movement') === 'continuous';
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111312);
  scene.fog = new THREE.FogExp2(0x171a18, 0.0038);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 500);
  camera.position.set(0, 5, -7);
  camera.lookAt(0, 0, 0);
  // Favor crisp rendering on desktop while avoiding expensive multisampling and oversized buffers on touch devices.
  const coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  let renderer = new THREE.WebGLRenderer({ antialias: !coarsePointer, alpha: false, powerPreference: 'low-power' });
  const rendererName=homefrontRendererName(renderer);
  if(!coarsePointer&&homefrontSoftwareRenderer(rendererName)){
    // A software renderer cannot afford desktop multisampling. Recreate the
    // still-empty, unattached context before allocating any scene resources.
    renderer.dispose();renderer.forceContextLoss();
    renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'low-power'});
  }
  renderer.setPixelRatio(homefrontPixelRatio(window.devicePixelRatio,coarsePointer,rendererName));
  renderer.shadowMap.enabled = false;
  host.appendChild(renderer.domElement);
  const surfaces=createHomefrontSurfaces(THREE,renderer,{mobile:coarsePointer});
  const communityArt=createHomefrontCommunityArt({mobile:coarsePointer});
  // Small in-world toast, not another dashboard panel. It stays clear of
  // joystick and bottom HUD, and never intercepts walking/interaction taps.
  const eventToast = document.createElement('div');
  eventToast.className = 'hf-event-toast';
  eventToast.style.cssText = 'position:absolute;top:12px;left:50%;transform:translateX(-50%);max-width:min(90%,450px);padding:9px 13px;border:1px solid #ba835b;border-radius:9px;background:#15120fe8;color:#ffddae;font:700 12px system-ui;text-align:center;pointer-events:none;z-index:5;';
  eventToast.hidden = true;
  eventToast.setAttribute('role', 'status');
  eventToast.setAttribute('aria-live', 'polite');
  host.appendChild(eventToast);
  let eventFeedState = null, eventToastUntil = 0;
  function showFieldToast(message) {
    eventToast.textContent = message;
    eventToast.hidden = false;
    eventToastUntil = performance.now() + 4400;
  }
  function showScavengeFeedback(carried, stored, loud) {
    if (!wantsContinuous || (!carried && !stored)) return;
    const lines = [];
    if (carried) lines.push('Pack: ' + carried);
    if (stored) lines.push('Sent to refuge: ' + stored);
    if (loud) lines.push('Loud search. Infected may investigate.');
    showFieldToast(lines.join('\n'));
    if (loud) sfx.radio();
    else sfx.box();
  }
  function showInteriorEvent(instance) {
    const next = nextInteriorEvent(eventFeedState, instance);
    eventFeedState = next.state;
    if (!next.event) return;
    const e = next.event;
    showFieldToast(e.message);
    if (e.kind === 'alarm') sfx.radio();
    else if (e.kind === 'power' || e.kind === 'mechanism') sfx.door();
    else if (e.kind === 'evidence') sfx.box();
  }
  scene.add(new THREE.HemisphereLight(0xaec5cc, 0x24251e, 2.0));
  const moon = new THREE.DirectionalLight(0xffc18a, 1.4);
  moon.position.set(-50, 100, 35); scene.add(moon);
  // Drifting ash gives the scene depth and motion without adding a particle-system dependency.
  const ashCount = 150;
  const ashRandom = value => { const n = Math.sin(value * 127.1) * 43758.5453; return n - Math.floor(n); };
  const ashPositions = new Float32Array(ashCount * 3);
  for (let i = 0; i < ashCount; i++) {
    ashPositions[i * 3] = ashRandom(i + 1) * 190 - 95;
    ashPositions[i * 3 + 1] = 0.5 + ashRandom(i + 101) * 17;
    ashPositions[i * 3 + 2] = ashRandom(i + 201) * 190 - 95;
  }
  const ashGeometry = new THREE.BufferGeometry();
  ashGeometry.setAttribute('position', new THREE.BufferAttribute(ashPositions, 3));
  const ashMotes = new THREE.Points(ashGeometry, new THREE.PointsMaterial({
    color: 0xc2b8a2, size: 0.16, transparent: true, opacity: 0.3, depthWrite: false, sizeAttenuation: true
  }));
  ashMotes.frustumCulled = false;
  scene.add(ashMotes);
  // No additional draw calls or light/shadow passes. Update the existing fog,
  // sky color and one ash batch from area-specific cosmetic profiles.
  let lastAmbientUpdateAt = -Infinity;
  let ambientTarget = atmosphereAt();
  const ambientFogColor = new THREE.Color(ambientTarget.fogColor);
  const ambientSkyColor = new THREE.Color(ambientTarget.skyColor);

  // Color the continuous ground from the same seeded biome sampler as environmental dressing.
  // Elevation remains intentionally flat until movement, hit-testing, and server validation share terrain heights.
  const groundSpan = 204, groundSegments = 96;
  const groundGeometry = new THREE.PlaneGeometry(groundSpan, groundSpan, groundSegments, groundSegments);
  const groundPositions = groundGeometry.attributes.position;
  const groundColors = new Float32Array(groundPositions.count * 3);
  const groundColor = new THREE.Color();
  for (let i = 0; i < groundPositions.count; i++) {
    const worldX = groundPositions.getX(i), worldZ = -groundPositions.getY(i);
    // Shallow broad rises and depressions create visible slopes without yet changing server movement rules.
    groundPositions.setZ(i, (terrainElevation(worldX, worldZ)));
    const biome = biomeAt(worldX, worldZ);
    groundColor.setHex(inPineCrossing(worldX, worldZ) ? (worldZ < -45 ? 0x394331 : 0x514b3b) : biome.ground);
    // Tiny seeded-looking tonal drift from biome fields avoids a completely flat painted appearance.
    const pineVariation = inPineCrossing(worldX, worldZ)
      ? Math.sin(worldX * 1.37 + worldZ * 0.47) * Math.cos(worldZ * 0.86) * 0.013 : 0;
    const drift = (biome.moisture - 0.5) * 0.045 + (biome.urban - 0.5) * 0.025 + pineVariation;
    groundColors[i * 3] = Math.max(0, Math.min(1, groundColor.r + drift));
    groundColors[i * 3 + 1] = Math.max(0, Math.min(1, groundColor.g + drift));
    groundColors[i * 3 + 2] = Math.max(0, Math.min(1, groundColor.b + drift));
  }
  groundGeometry.attributes.position.needsUpdate = true;
  groundGeometry.computeVertexNormals();
  groundGeometry.setAttribute('color', new THREE.BufferAttribute(groundColors, 3));
  // Scanned colour supplies the fine grain; retain gentle biome tint at large scale.
  for(let i=0;i<groundColors.length;i++)groundColors[i]=0.62+groundColors[i]*0.38;
  groundGeometry.attributes.color.needsUpdate=true;
  const groundUV=groundGeometry.attributes.uv;
  for(let i=0;i<groundPositions.count;i++)groundUV.setXY(i,
    groundPositions.getX(i)/3.15,-groundPositions.getY(i)/3.15);
  groundUV.needsUpdate=true;
  const groundMat = surfaces.material('soil',{vertexColors:true});
  const ground = new THREE.Mesh(groundGeometry, groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = 0; scene.add(ground);
  const raycaster = new THREE.Raycaster();
  const cameraWallRaycaster = new THREE.Raycaster();
  cameraWallRaycaster.near = 0.08;
  const cameraEye = new THREE.Vector3(), cameraArm = new THREE.Vector3(), cameraProbeEye = new THREE.Vector3();
  const facadeCameraRay = new THREE.Ray(), facadeCameraHit = new THREE.Vector3();
  const voiceRay = new THREE.Ray(), voiceHit = new THREE.Vector3();
  let lastCameraOcclusionAt = -Infinity, lastCameraOcclusionId = null, lastCameraHitDistance = Infinity;
  const pointer = new THREE.Vector2();
  const poiGroup = new THREE.Group(), lootGroup = new THREE.Group(), playerGroup = new THREE.Group(), cityGroup = new THREE.Group(), combatGroup = new THREE.Group(), impactGroup = new THREE.Group();
  const worldChunkGroups = new Map();
  const environmentVisuals = new Map();
  const environmentStateCache = new Map();
  let activeChunkSignature = '';
  const roverGroup=new THREE.Group(),roverVisuals=new Map();
  scene.add(cityGroup, poiGroup, lootGroup, playerGroup, combatGroup, impactGroup, roverGroup);
  function syncRoverMeshes(vehicles=[]){
    const seen=new Set();
    for(const v of vehicles){
      if(v?.type!=='scrap_rover'||!Number.isFinite(v.x)||!Number.isFinite(v.z)||!v.id)continue;
      seen.add(v.id);
      let model=roverVisuals.get(v.id);
      if(!model){model=buildRoverMesh(THREE);model.name=v.id;roverVisuals.set(v.id,model);roverGroup.add(model);}
      model.position.set(v.x,terrainElevation(v.x,v.z),v.z);
      model.rotation.y=v.heading||0;
    }
    for(const [id,model]of roverVisuals)if(!seen.has(id)){
      roverGroup.remove(model);
      model.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});
      roverVisuals.delete(id);
    }
  }
  const tracerPool = createTracerPool(THREE, scene, { max: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 12 : 32 });
  const combatStatus = document.getElementById('combatStatus');
  const lootActionButton = document.getElementById('collectLoot');
  const lootStatus = document.getElementById('lootStatus');
  let selectedLootId = null;
  const findInfectedButton = document.getElementById('findInfected');
  const attackInfectedButton = document.getElementById('attackInfected');
  // RPG PvP (server/homefront-pvp.js): tap a stranger in range to target them; the server resolves every hit.
  let pvpTargetId = null, pvpBusy = false, lastPvpHitAt = 0;
  const pvpButton = document.createElement('button');
  pvpButton.className = 'btn'; pvpButton.id = 'pvpAttack'; pvpButton.type = 'button'; pvpButton.hidden = true; pvpButton.textContent = '⚔ Attack survivor';
  attackInfectedButton?.after(pvpButton);
  const PVP_ERRORS = { friendly_fire_blocked: 'No friendly fire inside your party.', pvp_disabled_in_homefront: 'PvP is off inside Homefronts.', target_not_found: 'That survivor is out of sight.', target_out_of_range: 'Move closer to attack.', pvp_cooldown: 'Weapon cycling…', target_spawn_protected: 'They just arrived (spawn protection).', reload_required: 'Reload first.' };
  pvpButton.onclick = async () => {
    const target = (worldData?.players || []).find(p => p.id === pvpTargetId);
    if (!target || pvpBusy) return;
    pvpBusy = true; pvpButton.disabled = true;
    try {
      const r = await homefrontFetch('/api/homefront/world/pvp', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify({ targetId: target.id, aimPoint: { x: target.x, z: target.z } }) });
      const data = await r.json();
      if (!r.ok || data.error) throw new Error(data.error || 'pvp_failed');
      if (combatStatus) combatStatus.textContent = 'PvP · ' + data.pvp.hits.filter(h => h.hit).length + '/' + data.pvp.rounds + ' hits · ' + data.pvp.damage + ' damage' + (data.pvp.killed ? ' · survivor downed' : '');
      if (data.pvp.damage > 0 && sfx.has?.('hit')) sfx.play('hit', { v: 0.8 });
      updateWorld(data);
    } catch (e) { if (combatStatus) combatStatus.textContent = PVP_ERRORS[e.message] || e.message; }
    finally { pvpBusy = false; pvpButton.disabled = false; }
  };
  const damageEnvironmentButton = document.getElementById('damageEnvironment');
  let selectedEnvironmentId = null;
  const autoFireButton = document.getElementById('autoFireInfected');
  const reloadWeaponButton = document.getElementById('reloadWeapon');
  const ammoStatus = document.getElementById('ammoStatus');
  let reloadState = null;
  let reloadTimer = null;
  let reloadUiTimer = null;
  let selectedCombatTargetId = null;
  const aimWeaponButton = document.getElementById('aimWeapon');
  const aimStabilityStatus = document.getElementById('aimStability');
  const sprintTravelButton = document.getElementById('sprintTravel');
  let sprintTravel = false;
  let aiming = false;
  let aimStability = 1;
  let authoritativeAimStability = null;
  let aimRecoveryUntil = 0;
  let lastTravelAt = 0;
  let selectedCombatAimPoint = null;
  let autoFireHeld = false;
  let autoFireTimer = null;
  // Keep server-owned infected actors between snapshots so movement is presented smoothly.
  const combatActors = new Map();
  const infectedRenderer = createZombieRenderer(scene, { low: coarsePointer, deathOnRemoval: false, scale: 1.25, renderer, camera });
  // Interpolate explorer positions between authoritative world snapshots.
  const explorerPositions = new Map();
  let weaponSwingUntil = 0;
  let weaponSwingStartedAt = 0;
  let weaponSwingWeaponId = 'pipe_blade';
  function combatEncounterFor(targetId) {
    const primary = worldData?.selfEncounter || worldData?.encounter || null;
    if (!targetId) return primary;
    const matches = item => item && (item.id === targetId || item.members?.some(member => member.id === targetId));
    return matches(primary) ? primary : (worldData?.encounters || []).find(item => item.attackable && matches(item)) || null;
  }
  window.addEventListener('homefront:combat-hit', event => {
    const detail = event.detail || {};
    const active = combatEncounterFor(detail.encounterId);
    const member = active?.members?.find(item => item.id === detail.hitTargetId);
    const hitActor = combatActors.get(detail.hitTargetId || active?.id);
    const point = hitActor?.position || member || active;
    const target = point ? { x: point.x, y: point.y ?? terrainElevation(point.x, point.z), z: point.z, ty: 0 } : null;
    zombieAudio.hit({ hs: detail.hitZone === 'head', k: !!detail.killed }, target);
    const hits = detail.hits?.length ? detail.hits
      : [{ targetId: detail.hitTargetId || active?.id, killed: !!detail.killed }];
    for (const hit of hits) {
      if (!hit.targetId) continue;
      if (hit.killed) infectedRenderer.zdie({ id: hit.targetId });
      else infectedRenderer.zhit({ id: hit.targetId });
      if (hit.killed) {
        const actor = combatActors.get(hit.targetId);
        if (actor) zombieAudio.zdie({ x: actor.position.x, y: actor.position.y, z: actor.position.z });
      }
    }
  });
  window.addEventListener('homefront:combat-hit-feedback', event => {
    // Keep an input-started swing in progress; only start one here for hits
    // arriving from another action path (e.g. a scripted encounter).
    if (performance.now() >= weaponSwingUntil) {
      weaponSwingStartedAt = performance.now();
      weaponSwingUntil = weaponSwingStartedAt + 320;
    }
    const detail = event.detail || {};
    const weaponId = WEAPON_IDS.includes(detail.weaponId) ? detail.weaponId : 'pipe_blade';
    const isAuto = FIREARM_IDS.includes(weaponId);
    const style = weaponId === 'shock_maul' ? 'blunt' : weaponId === 'pump_shotgun' || weaponId === 'marksman_rifle' || isAuto ? 'firearm' : 'sharp';
    weaponSwingWeaponId = weaponId;
    const targetId = detail.hitTargetId || detail.encounterId || detail.encounter?.id || detail.combat?.encounterId;
    const target = targetId ? combatActors.get(targetId) : null;
    // Tracers are emitted only after the server confirms a hit. They are cosmetic: the server's hit result remains authoritative.
    if (target && style === 'firearm' && tracerPool) {
      const shooter = worldData?.self;
      const startX = Number.isFinite(shooter?.x) ? shooter.x : 0, startZ = Number.isFinite(shooter?.z) ? shooter.z : 0;
      const fromY = terrainElevation(startX, startZ) + 1.35;
      // One pooled tracer per server-resolved round, staggered across the burst; spread follows the server hit list.
      const hits = Array.isArray(detail.hits) && detail.hits.length ? detail.hits.slice(0, 6) : [{ hitZone: detail.hitZone }];
      hits.forEach((hit, r) => {
        const hitActor = combatActors.get(hit.targetId) || target;
        const endpoint = {
          x: hitActor.position.x,
          y: hitActor.position.y + (hit.hitZone === 'head' ? 1.75 : hit.hitZone === 'limb' ? 0.72 : 1.15),
          z: hitActor.position.z
        };
        setTimeout(() => {
          tracerPool.emit({ x: startX, y: fromY, z: startZ }, endpoint, TRACER_COLOR[weaponId] || 0xffb45c, weaponId === 'heavy_machine_gun' ? 0.13 : 0.095);
        }, r * 70);
      });
    }
    if (target) {
      const pos = [target.position.x, target.position.y + (detail.hitZone === 'head' ? 1.75 : detail.hitZone === 'limb' ? 0.72 : 1.1), target.position.z];
      // Weapon-specific, short-lived blood mist. Visual feedback never determines damage.
      const count = detail.hitZone === 'head' ? (detail.killed ? 30 : 16) : detail.killed ? (weaponId === 'pump_shotgun' ? 26 : 18) : (weaponId === 'pump_shotgun' ? 15 : 9);
      const spread = weaponId === 'pump_shotgun' ? 0.95 : weaponId === 'marksman_rifle' ? 0.22 : 0.5;
      const lift = detail.hitZone === 'head' ? 3.6 : weaponId === 'shock_maul' ? 1.25 : weaponId === 'pump_shotgun' ? 3.2 : 2.4;
      for (let i = 0; i < count; i++) {
        const radius = (weaponId === 'pump_shotgun' ? 0.04 : 0.035) + Math.random() * 0.045;
        const drop = new THREE.Mesh(new THREE.SphereGeometry(radius, 5, 4), new THREE.MeshBasicMaterial({ color: i % 4 ? 0x842d2b : 0x4b1719, transparent: true, opacity: 0.88, depthWrite: false }));
        drop.position.set(pos[0] + (Math.random() - 0.5) * spread, pos[1] + Math.random() * 0.7, pos[2] + (Math.random() - 0.5) * spread);
        drop.userData.life = 0.35 + Math.random() * 0.4;
        drop.userData.vx = (Math.random() - 0.5) * (weaponId === 'pump_shotgun' ? 4.2 : 2.8);
        drop.userData.vy = weaponId === 'shock_maul' ? 0.3 + Math.random() * 1.3 : 0.6 + Math.random() * lift;
        drop.userData.vz = (Math.random() - 0.5) * (weaponId === 'pump_shotgun' ? 4.2 : 2.8);
        drop.userData.blood = true;
        impactGroup.add(drop);
      }
    }
    // Stylized limb-separation feedback is visual-only and requires a server-confirmed sharp-weapon kill.
    if (detail.killed && style === 'sharp' && target) {
      const origin = target.position.clone();
      for (let i = 0; i < 2; i++) {
        const piece = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.52, 2, 5), mat(0x6e7770));
        piece.position.set(origin.x + (i ? 0.42 : -0.42), origin.y + 1.05 + i * 0.25, origin.z);
        piece.rotation.z = i ? -0.55 : 0.55;
        piece.userData.life = 0.8; piece.userData.vx = i ? 1.1 : -1.1;
        piece.userData.vy = 2.0; piece.userData.vz = 0.4;
        impactGroup.add(piece);
      }
    }
  });


  const mat = (color, roughness = 0.94) => new THREE.MeshStandardMaterial({ color, roughness });
  let equippedWeaponSkinColor = 0x9a7b62;
  let equippedOutfitColor = 0x6d7659;
  let equippedBackpackColor = 0x78604a;
  let equippedWeaponId = 'pipe_blade';
  const parseCosmeticColor = (value, fallback) =>
    typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? Number.parseInt(value.slice(1), 16) : fallback;
  window.addEventListener('homefront:cosmetics', event => {
    const detail = event.detail || {};
    equippedWeaponSkinColor = parseCosmeticColor(detail.weaponColor, equippedWeaponSkinColor);
    equippedOutfitColor = parseCosmeticColor(detail.outfitColor, equippedOutfitColor);
    equippedBackpackColor = parseCosmeticColor(detail.backpackColor, equippedBackpackColor);
    if (WEAPON_IDS.includes(detail.weaponId)) equippedWeaponId = detail.weaponId;
  });
  const roadMat = surfaces.material('asphalt'), buildingMats = [0xaaa99b,0xb6a58d,0x959fa0,0xb5a48e]
    .map(color=>surfaces.material('concrete',{color}));
  const ruinMat = mat(0x292d2a), emberMat = new THREE.MeshStandardMaterial({ color: 0xff7738, emissive: 0x9c2507, emissiveIntensity: 0.8 });
  const addBox = (parent, w, h, d, x, y, z, material) => {
    const geometry=new THREE.BoxGeometry(w,h,d);
    if(material.userData.homefrontTileMetres)worldSurfaceUVs(THREE,geometry,material.userData.homefrontTileMetres);
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y + h / 2, z); parent.add(m); return m;
  };
  // Ruined structures are grouped by spatial chunk so distant scenery can be culled as the world grows.
  function cityChunkAt(x, z) {
    const coords = chunkCoords(x, z);
    const id = chunkKey(coords.x, coords.z);
    if (!worldChunkGroups.has(id)) {
      const group = new THREE.Group(); group.name = id; group.userData.chunkId = id;
      worldChunkGroups.set(id, group); cityGroup.add(group);
    }
    return worldChunkGroups.get(id);
  }
  function updateVisibleChunks(x, z) {
    const visible = visibleChunkSet(x, z, 1);
    const signature = [...visible].sort().join('|');
    if (signature === activeChunkSignature) return;
    activeChunkSignature = signature;
    for (const [id, group] of worldChunkGroups) group.visible = visible.has(id);
  }
  // Deterministic environmental dressing is grouped with structures so chunk visibility culls it together.
  // Props remain presentation-only: they do not grant loot, block movement, or alter server authority.
  const envMats = {
    bark: mat(0x39352b), barkLight: mat(0x51483a), leafless: mat(0x48473b),
    rubble: mat(0x65635a), rubbleDark: mat(0x454740), reed: mat(0x6d7651),
    water: new THREE.MeshStandardMaterial({ color: 0x354b49, roughness: 0.28, metalness: 0.12, transparent: true, opacity: 0.72 }),
    vehicle: mat(0x393f3b), vehicleGlass: mat(0x202b2b), shrub: mat(0x343b2d), stone: mat(0x747166)
  };
  const landmarkMats = {
    fadedOrange: mat(0x9b5838), canvas: mat(0x71694e), metal: mat(0x454b49),
    concrete: mat(0x66645a), warning: mat(0xb18a45), dark: mat(0x292d2b)
  };
  // Thousands of tiny scenic details are batched into two draw calls per visible chunk.
  // They have no collision or gameplay authority and are culled with their parent chunk.
  const microRockGeometry = createHomefrontRubbleGeometry(THREE);
  const microTuftGeometry = createHomefrontTuftGeometry(THREE);
  const microRockMaterial = mat(0x77756a);
  const microTuftMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, side: THREE.DoubleSide
  });
  const microTemp = new THREE.Object3D();
  function addGroundDetailInstances(parent, cx, cz) {
    const candidates = groundDetailCandidates(cx, cz, { count: 52 });
    for (const kind of ['rock', 'tuft']) {
      const items = candidates.filter(item => item.kind === kind);
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(kind === 'rock' ? microRockGeometry : microTuftGeometry, kind === 'rock' ? microRockMaterial : microTuftMaterial, items.length);
      mesh.name = 'ground-detail-' + kind + '-' + cx + ',' + cz;
      mesh.frustumCulled = true;
      items.forEach((item, index) => {
        microTemp.position.set(item.x, item.y + (kind === 'rock' ? 0.12 : 0.015), item.z);
        microTemp.rotation.set(kind === 'rock' ? item.rotation * 0.35 : 0, item.rotation, kind === 'rock' ? item.rotation * 0.7 : (item.rotation % 0.4) - 0.2);
        microTemp.scale.setScalar(item.scale);
        microTemp.updateMatrix();
        mesh.setMatrixAt(index, microTemp.matrix);
        const color = new THREE.Color(kind === 'rock' ? 0x77756a : item.tint === 'marsh' ? 0x4b5944 : item.tint === 'deadwood' ? 0x4b5b3a : 0x62684a);
        color.offsetHSL(0, 0, (item.scale - 1) * 0.1);
        mesh.setColorAt(index, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }
  function registerEnvironmentVisual(id, group) {
    if (!id || !group) return;
    group.userData.environmentId = id;
    environmentVisuals.set(id, group);
  }
  function applyEnvironmentStateSnapshot(structures) {
    for (const state of (Array.isArray(structures) ? structures : [])) {
      if (!state || typeof state.id !== 'string') continue;
      environmentStateCache.set(state.id, state);
    }
    for (const [id, state] of environmentStateCache) {
      const group = environmentVisuals.get(id);
      if (!group) continue;
      const destroyed = state.collisionEnabled === false || state.health <= 0 || state.stage === 'destroyed';
      group.visible = !destroyed;
      if (group.userData.damageStage === state.stage && group.userData.damageDestroyed === destroyed) continue;
      group.userData.damageStage = state.stage;
      group.userData.damageDestroyed = destroyed;
      group.traverse(node => {
        if (!node.isMesh || !node.material) return;
        const source = Array.isArray(node.material) ? node.material : [node.material];
        const materials = source.map(material => {
          if (material.userData?.homefrontDamageMaterial) return material;
          const copy = material.clone();
          copy.userData.homefrontDamageMaterial = true;
          copy.userData.homefrontBaseColor = material.color?.getHex() ?? 0xffffff;
          copy.userData.homefrontBaseEmissive = material.emissive?.getHex() ?? 0;
          copy.userData.homefrontBaseEmissiveIntensity = material.emissiveIntensity ?? 0;
          return copy;
        });
        node.material = Array.isArray(node.material) ? materials : materials[0];
        for (const material of materials) {
          if (!material.color || !material.emissive) continue;
          material.color.setHex(material.userData.homefrontBaseColor);
          material.emissive.setHex(material.userData.homefrontBaseEmissive);
          material.emissiveIntensity = material.userData.homefrontBaseEmissiveIntensity;
          if (state.stage === 'critical') {
            material.color.multiplyScalar(0.58);
            material.emissive.setHex(0x6f2117);
            material.emissiveIntensity = 0.38;
          } else if (state.stage === 'damaged') {
            material.color.multiplyScalar(0.76);
            material.emissive.setHex(0x4b281d);
            material.emissiveIntensity = 0.18;
          } else if (state.stage === 'scuffed') {
            material.color.multiplyScalar(0.9);
            material.emissive.setHex(0x30261d);
            material.emissiveIntensity = 0.06;
          }
          material.needsUpdate = true;
        }
      });
    }
  }
  function addLandmark(parent, landmark) {
    const g = new THREE.Group();
    g.position.set(landmark.x, terrainElevation(landmark.x, landmark.z), landmark.z);
    g.rotation.y = (Math.abs(landmark.x * 7 + landmark.z * 13) % 628) / 100;
    if (landmark.type === 'evacuation_checkpoint') {
      addBox(g, 5.8, 0.18, 0.28, 0, 2.55, 0, landmarkMats.fadedOrange);
      addBox(g, 0.22, 2.7, 0.22, -2.7, 0, 0, landmarkMats.metal);
      addBox(g, 0.22, 2.7, 0.22, 2.7, 0, 0, landmarkMats.metal);
      addBox(g, 4.8, 0.1, 0.14, 0, 2.28, 0.18, landmarkMats.warning);
      for (const x of [-3.5, 3.5]) {
        addBox(g, 0.65, 0.75, 0.65, x, 0, 0, landmarkMats.concrete);
        addBox(g, 0.75, 0.08, 0.75, x, 0.76, 0, landmarkMats.warning);
      }
      // Broken lane barricade and an abandoned checkpoint booth.
      addBox(g, 2.4, 1.3, 1.6, -1.1, 0, -2.2, landmarkMats.concrete);
      addBox(g, 2.2, 0.12, 1.4, -1.1, 1.3, -2.2, landmarkMats.dark);
    } else if (landmark.type === 'survivor_camp') {
      addBox(g, 3.8, 0.12, 3.0, 0, 0.08, 0, landmarkMats.dark);
      addBox(g, 2.7, 1.75, 2.1, -1.1, 0.15, 0.2, landmarkMats.canvas);
      const tarp = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.15, 4), landmarkMats.canvas);
      tarp.position.set(-1.1, 2.0, 0.2); tarp.rotation.y = Math.PI / 4; g.add(tarp);
      addBox(g, 1.2, 0.5, 1.1, 1.0, 0.15, 0.2, landmarkMats.concrete);
      const fire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.18, 8), emberMat);
      fire.position.set(1.2, 0.22, 1.25); g.add(fire);
      for (const x of [-2.2, 2.2]) addBox(g, 0.12, 1.5, 0.12, x, 0, -1.25, landmarkMats.metal);
    } else if (landmark.type === 'radio_tower') {
      for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.95]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.09, 7.5, 5), landmarkMats.metal);
        leg.position.set(x * 0.55, 3.75, z * 0.55); leg.rotation.z = x * -0.06; g.add(leg);
      }
      for (const y of [1.1, 2.7, 4.4, 6.2]) addBox(g, 1.6, 0.08, 1.6, 0, y, 0, landmarkMats.metal);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 2.5, 6), landmarkMats.warning);
      mast.position.y = 8.1; g.add(mast);
      for (const z of [-0.55, 0.55]) {
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 5), landmarkMats.metal);
        antenna.position.set(0, 5.5, z); antenna.rotation.x = z * 0.3; g.add(antenna);
      }
    } else if (landmark.type === 'crashed_bus') {
      const body = addBox(g, 2.35, 2.25, 7.2, 0, 0.25, 0, landmarkMats.fadedOrange);
      body.rotation.x = -0.04; body.rotation.z = -0.1;
      addBox(g, 2.1, 1.1, 4.9, 0, 2.35, -0.05, envMats.vehicleGlass);
      for (const x of [-1.15, 1.15]) for (const z of [-2.35, 2.35]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 9), envMats.rubbleDark);
        wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.45, z); g.add(wheel);
      }
      addBox(g, 0.8, 0.1, 1.5, 0.35, 0.55, 3.1, landmarkMats.dark);
    } else {
      addBox(g, 6.5, 0.28, 5.4, 0, 0.12, 0, landmarkMats.concrete);
      addBox(g, 5.8, 2.5, 0.35, 0, 0.25, -2.4, buildingMats[2]);
      addBox(g, 0.3, 3.2, 0.4, -2.5, 0.25, -2.3, landmarkMats.metal);
      addBox(g, 0.3, 1.7, 0.4, 2.5, 0.25, -2.3, landmarkMats.metal);
      addBox(g, 2.8, 0.18, 2.3, 0.7, 2.8, -1.0, landmarkMats.concrete);
      addBox(g, 1.5, 0.2, 1.3, -1.4, 0.15, 1.0, landmarkMats.dark);
      for (let i = 0; i < 4; i++) addBox(g, 0.18, 0.45, 0.18, -2.5 + i * 1.65, 0.2, -2.75, landmarkMats.warning);
    }
    g.userData.landmarkId = landmark.id;
    g.userData.landmarkType = landmark.type;
    parent.add(g);
  }
  function addEnvironmentalCandidate(parent, prop) {
    const g = new THREE.Group();
    g.position.set(prop.x, terrainElevation(prop.x, prop.z), prop.z);
    g.rotation.y = ((prop.id.length * 37 + Math.floor(Math.abs(prop.x * 13 + prop.z * 7))) % 628) / 100;
    const r = (Math.abs(prop.x * 17 + prop.z * 31) % 1);
    if (prop.type === 'dead_tree') {
      addBox(g, 0.28, 2.5 + r * 1.8, 0.3, 0, 0, 0, envMats.bark);
      for (let i = 0; i < 3; i++) {
        const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.09, 1.05 + i * 0.12, 5), envMats.barkLight);
        branch.position.set((i - 1) * 0.28, 1.1 + i * 0.45, 0); branch.rotation.z = (i - 1) * -0.52; g.add(branch);
      }
    } else if (prop.type === 'fallen_log') {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 2.5 + r, 7), envMats.bark);
      log.rotation.z = Math.PI / 2; log.position.y = 0.25; g.add(log);
    } else if (prop.type === 'rubble' || prop.type === 'stone_debris') {
      for (let i = 0; i < 3; i++) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + ((r + i * 0.21) % 0.4), 0), i % 2 ? envMats.rubble : envMats.stone);
        rock.position.set((i - 1) * 0.38, 0.2 + (i % 2) * 0.16, (i % 2) * 0.32); rock.rotation.set(r * 2, i, r * 3); g.add(rock);
      }
    } else if (prop.type === 'abandoned_vehicle') {
      addBox(g, 1.65, 0.72, 3.1, 0, 0.25, 0, envMats.vehicle);
      addBox(g, 1.35, 0.55, 1.45, 0, 0.86, -0.12, envMats.vehicleGlass);
      for (const x of [-0.72, 0.72]) for (const z of [-0.95, 0.95]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 8), envMats.rubbleDark);
        wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.27, z); g.add(wheel);
      }
    } else if (prop.type === 'dead_reed') {
      for (let i = 0; i < 4; i++) {
        const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.65 + ((r + i * 0.13) % 0.55), 4), envMats.reed);
        reed.position.set((i - 1.5) * 0.13, 0.4, (i % 2) * 0.16); reed.rotation.z = (i % 2 ? 1 : -1) * 0.12; g.add(reed);
      }
    } else if (prop.type === 'standing_water') {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1.1 + r, 9), envMats.water);
      pool.rotation.x = -Math.PI / 2; pool.position.y = 0.025; pool.scale.set(1.3, 0.7, 1); g.add(pool);
    } else {
      for (let i = 0; i < 3; i++) {
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32 + r * 0.18, 0), envMats.shrub);
        bush.position.set((i - 1) * 0.32, 0.24 + (i % 2) * 0.1, (i % 2) * 0.18); bush.scale.y = 0.65; g.add(bush);
      }
    }
    const cell = prop.id.slice(4).split(',');
    const prefix = prop.type === 'dead_tree' ? 'tree' : prop.type === 'fallen_log' ? 'log' : prop.type === 'abandoned_vehicle' ? 'vehicle' : (prop.type === 'rubble' || prop.type === 'stone_debris') ? 'debris' : null;
    if (prefix && cell.length === 2) registerEnvironmentVisual(prefix + ':' + cell[0] + ',' + cell[1], g);
    parent.add(g);
  }
  // Existing server bounds are +/-100; four-by-four chunks cover that playable footprint.
  for (let cz = -2; cz <= 1; cz++) for (let cx = -2; cx <= 1; cx++) {
    const chunk = cityChunkAt(cx * 64 + 0.01, cz * 64 + 0.01);
    addGroundDetailInstances(chunk, cx, cz);
    for (const prop of environmentalCandidates(cx, cz, { density: 0.18 })) {
      if (inPineCrossing(prop.x, prop.z) || (prop.z < -78 && pineRouteDistance(prop.x, prop.z) < 2.5)) continue;
      addEnvironmentalCandidate(chunk, prop);
    }
    for (const landmark of landmarkCandidates(cx, cz)) if (!inPineCrossing(landmark.x, landmark.z, 4)) addLandmark(chunk, landmark);
  }
  // Keep the existing routes beyond Pine Crossing. The new region is shaped by
  // its logging road, main street and return trail rather than the old grid.
  const bounds = PINE_CROSSING_BOUNDS;
  function addOldRoad(vertical, at, width, material, height) {
    const crossMin = vertical ? bounds.minX : bounds.minZ;
    const crossMax = vertical ? bounds.maxX : bounds.maxZ;
    const from = vertical ? bounds.minZ : bounds.minX;
    const to = vertical ? bounds.maxZ : bounds.maxX;
    const spans = at + width / 2 >= crossMin && at - width / 2 <= crossMax
      ? [[-98, from], [to, 98]] : [[-98, 98]];
    for (const [start, end] of spans) {
      const center = (start + end) / 2, length = end - start;
      addBox(cityGroup, vertical ? width : length, 0.035, vertical ? length : width,
        vertical ? at : center, height, vertical ? center : at, material);
    }
  }
  const oldLaneEdge = mat(0x55584d);
  for (let n = -90; n <= 90; n += 20) {
    for (const vertical of [true, false]) {
      addOldRoad(vertical, n, 4.2, roadMat, 0);
      for (const offset of [-7, 7]) addOldRoad(vertical, n + offset, 0.22, oldLaneEdge, 0.025);
    }
  }
  // Drape the roads over the rendered triangles so the mesh and surface
  // do not alternate in front of one another at shallow camera angles.
  function renderedGroundAt(x, z) {
    const gx = (x / groundSpan + 0.5) * groundSegments, gz = (z / groundSpan + 0.5) * groundSegments;
    const ix = Math.floor(gx), iz = Math.floor(gz), tx = gx - ix, tz = gz - iz;
    const stride = groundSegments + 1, a = iz * stride + ix;
    const topRight = groundPositions.getZ(a + 1), bottomLeft = groundPositions.getZ(a + stride);
    if (tx + tz <= 1) {
      return groundPositions.getZ(a) * (1 - tx - tz) + topRight * tx + bottomLeft * tz;
    }
    return groundPositions.getZ(a + stride + 1) * (tx + tz - 1) + topRight * (1 - tz) + bottomLeft * (1 - tx);
  }
  const updatePineScenery = addPineCrossingScenery(THREE, cityChunkAt, renderedGroundAt, surfaces);
  let seed = 8675309;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let x = -90; x <= 90; x += 10) for (let z = -90; z <= 90; z += 10) {
    if (rand() < 0.27 || Math.abs(x % 20) < 5 || Math.abs(z % 20) < 5) continue;
    const bx = x + (rand() - 0.5) * 2.2, bz = z + (rand() - 0.5) * 2.2;
    if (Math.hypot(bx, bz) < 13) continue;
    const w = 3.4 + rand() * 3.4, d = 3.4 + rand() * 3.4, h = 3 + rand() * (Math.hypot(bx, bz) > 65 ? 11 : 6);
    const material = buildingMats[Math.floor(rand() * buildingMats.length)];
    const rotation = (rand() - 0.5) * 0.16;
    const cap = rand() > 0.45 ? { x: rand() - 0.5, z: rand() - 0.5 } : null;
    const emberHeight = rand() > 0.7 ? 1.2 + rand() : 0;
    if (inPineCrossing(bx, bz, 3.5)) continue;
    const chunk = cityChunkAt(bx, bz);
    const baseY = terrainElevation(bx, bz);
    const structure = new THREE.Group();
    const building = addBox(structure, w, h, d, bx, baseY, bz, material);
    building.rotation.y = rotation;
    if (cap) addBox(structure, w * 0.6, 0.45, d * 0.65, bx + cap.x, baseY + h, bz + cap.z, ruinMat);
    if (emberHeight) addBox(structure, 0.35, emberHeight, 0.35, bx + w * .4, baseY, bz - d * .35, emberMat);
    chunk.add(structure);
    registerEnvironmentVisual('building:' + x + ',' + z, structure);
  }
  // Authored landmarks are distinct low-poly set pieces; server POIs remain the interaction authority.
  const landmarkSetPieces = new Map(), pineFacadeBounds = [];
  for (const landmark of LANDMARKS) {
    const pine = pineCrossingBuilding(landmark.id);
    if (pine) {
      const piece = buildPineFacade(THREE, pine, addBox, mat, surfaces);
      cityChunkAt(pine.x, pine.z).add(piece);
      landmarkSetPieces.set(pine.id, piece);
      piece.updateWorldMatrix(true, true);
      pineFacadeBounds.push(...piece.children.filter(mesh => mesh.userData.pineCameraOccluder)
        .map(mesh => new THREE.Box3().setFromObject(mesh).expandByScalar(0.13)));
      continue;
    }
    // Offset the structure slightly from the server marker so its interaction beacon remains readable.
    const hash = [...landmark.id].reduce((sum, char) => (Math.imul(sum ^ char.charCodeAt(0), 16777619) >>> 0), 2166136261);
    const angle = (hash % 8) * Math.PI / 4;
    const visualX = Math.max(-96, Math.min(96, landmark.x + Math.cos(angle) * 4.2));
    const visualZ = Math.max(-96, Math.min(96, landmark.z + Math.sin(angle) * 4.2));
    const piece = buildLandmarkSetPiece(THREE, { ...landmark, x: visualX, z: visualZ }, terrainElevation(visualX, visualZ), surfaces);
    piece.userData.interactionPointId = landmark.id;
    cityChunkAt(visualX, visualZ).add(piece);
    landmarkSetPieces.set(landmark.id, piece);
  }
  // Local, credited GLBs replace visuals only after verified files are installed;
  // the default remains the shipped Homefront scene with no third-party fetches.
  void communityArt.load().then(async()=>{
    if (NFT_PLAYER_AVATARS_ENABLED) { try{await communityArt.preloadNftArt()}catch(e){} }
    communityArt.attachWorld({landmarks:LANDMARKS,landmarkSetPieces,cityChunkAt,terrainElevation});
  });
  function pineVoiceObstructed(listener, source) {
    if (!inPineCrossing(listener[0], listener[2], 4)) return false;
    voiceRay.origin.fromArray(listener);
    voiceRay.direction.fromArray(source).sub(voiceRay.origin);
    const distance = voiceRay.direction.length();
    if (distance < 0.01) return false;
    voiceRay.direction.multiplyScalar(1 / distance);
    return pineFacadeBounds.some(bounds => !bounds.containsPoint(voiceRay.origin) &&
      voiceRay.intersectBox(bounds, voiceHit) && voiceHit.distanceTo(voiceRay.origin) < distance);
  }
  // The distant power station is a skyline anchor beyond the authoritative world
  // boundary. It shares the existing chunk culling and never creates interactables.
  cityChunkAt(POWER_STATION_SITE.x, POWER_STATION_SITE.z).add(
    buildPowerStationSkyline(THREE, terrainElevation(POWER_STATION_SITE.x, POWER_STATION_SITE.z))
  );
  // Authored open-roof room shells are part of the walkable 3D district, not a separate flat menu map.
  const interiorSetPieces = new Map(), interiorCameraOccluders = new Map();
  for (const interior of INTERIORS) {
    const landmark = LANDMARKS.find(item => item.id === interior.landmarkId);
    if (!landmark) continue;
    const piece = buildInteriorSetPiece(THREE, interior, { x: landmark.x, y: terrainElevation(landmark.x, landmark.z), z: landmark.z });
    piece.visible = false; // Opaque street facade shown until an authenticated entry.
    cityChunkAt(landmark.x, landmark.z).add(piece);
    interiorSetPieces.set(interior.landmarkId, piece);
    const occluders = [];
    piece.traverse(node => { if (node.userData?.interiorCameraOccluder) occluders.push(node); });
    interiorCameraOccluders.set(interior.landmarkId, occluders);
  }
  const markerObjects = new Map();
  const refugeReturnMarker = new THREE.Group();
  const refugeReturnSign = labelSprite('REFUGE WAY BACK', '#f0cb78');
  refugeReturnSign.scale.set(5, 0.94, 1);
  refugeReturnSign.position.y = 2.5;
  refugeReturnMarker.add(refugeReturnSign);
  refugeReturnMarker.visible = false;
  scene.add(refugeReturnMarker);
  function labelSprite(text, color = '#f6d8b5') {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const cx = c.getContext('2d'); cx.font = 'bold 34px system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillStyle = 'rgba(11,14,13,.65)'; cx.fillRect(38, 24, 436, 47);
    cx.shadowColor = '#030505'; cx.shadowBlur = 8;
    cx.fillStyle = color; cx.fillText(text.slice(0, 30), 256, 48);
    const texture = new THREE.CanvasTexture(c);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.scale.set(wantsContinuous ? 2.7 : 6.5, wantsContinuous ? 0.54 : 1.22, 1); return sprite;
  }
  function buildPOI(p, rescueReady = true) {
    const g = new THREE.Group(); g.position.set(p.x, terrainElevation(p.x, p.z), p.z);
    let color = 0x78bfe8;
    if (p.type === 'boss') color = 0xff4545;
    else if (p.type === 'cache') color = 0xf0c45e;
    else if (p.type === 'rescue') color = 0xed9a67;
    else if (p.type === 'medical') color = 0x9fce8a;
    else if (p.type === 'industrial') color = 0xe1b65b;
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, p.type === 'boss' ? 5.5 : 2.1, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: p.type === 'boss' ? 0.6 : 0.15, transparent: true, opacity: 0.9 }));
    glow.position.y = p.type === 'boss' ? 2.75 : 1.05;
    if(wantsContinuous&&p.type==='rescue')glow.visible=false; // survivor, not a glowing quest pillar
    g.add(glow);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(p.type === 'boss' ? 5.2 : 3.2, p.type === 'boss' ? 5.2 : 3.2, 0.15, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 }));
    pad.position.y = 0.1;
    if(wantsContinuous&&p.type==='rescue')pad.visible=false;
    g.add(pad);
    const label = labelSprite(p.label, '#' + color.toString(16).padStart(6, '0'));
    label.position.y = p.type === 'boss' ? 7.1 : 4.0;
    if(wantsContinuous&&p.type==='rescue')label.visible=false;
    g.add(label);
    if (p.type === 'cache') addBox(g, 1.7, 1.2, 1.3, 0, 0.15, 0, mat(0x8c6736));
    if (p.type === 'rescue') {
      addBox(g, 2.8, 1.7, 2.4, 0, 0.15, 0, mat(0x62584a));
      addBox(g, 3, 0.12, 2.6, 0, 1.95, 0, mat(0x9c7449));
      // The authored rescue POI actually contains a frightened survivor,
      // using the same cached walker assets as playable characters.
      if (rescueReady) {
        // folk body: a ~1.7 m adult once the walker scale is applied (height is in walker units)
        const npc = buildFolkNpc({onReady:h=>cullFolk(h.root),suit:0x766551,accent:0xdca66c,skin:1,lite:true,armor:'ragged_robe',sex:p.id&&String(p.id).length%2?'f':'m',height:1.7/(EXPLORER_SCALE*0.88)});
        applyHomefrontFieldLook(THREE,npc,{lite:true});
        npc.scale.setScalar(EXPLORER_SCALE*0.88);
        npc.position.set(SURVIVOR_OFFSET.x,0,SURVIVOR_OFFSET.z);
        npc.rotation.y=-Math.PI*0.25;
        npc.traverse(node=>{if(node.isMesh)node.userData.sharedAsset=true;});
        g.add(npc);
        g.userData.rescueActor=npc;
        const rescueNote=labelSprite('SURVIVOR · NEEDS HELP','#ffca9b');
        rescueNote.position.set(SURVIVOR_OFFSET.x,3.5,SURVIVOR_OFFSET.z);rescueNote.scale.set(3.3,.66,1);
        g.add(rescueNote);
      }
    }
    poiGroup.add(g); markerObjects.set(p.id, g);
  }
  function buildLootNode(p) {
    const g = new THREE.Group(); g.position.set(p.x, terrainElevation(p.x, p.z), p.z); g.userData.lootNodeId = p.id;
    if (p.trail && wantsContinuous) {
      const pack = p.kind === 'medical';
      g.name = p.id + (p.available ? ':closed' : ':searched');
      const shell = mat(pack ? 0x747b60 : 0x695948), dark = mat(0x302c25);
      const marking = mat(pack ? 0xd8d0ae : 0xcfab5e);
      const width = pack ? 0.74 : 0.94, height = pack ? 0.27 : 0.32, depth = pack ? 0.48 : 0.57;
      addBox(g, width, 0.075, depth, 0, 0.025, 0, shell);
      for (const x of [-1, 1]) addBox(g, 0.045, height, depth, x * (width / 2 - 0.022), 0.1, 0, shell);
      for (const z of [-1, 1]) addBox(g, width - 0.09, height, 0.045, 0, 0.1, z * (depth / 2 - 0.022), shell);
      const lid = new THREE.Group();
      lid.position.set(0, height + 0.1, -depth / 2);
      lid.rotation.x = p.available ? 0 : -1.21;
      g.add(lid);
      addBox(lid, width, 0.075, depth, 0, 0, depth / 2, shell);
      addBox(lid, 0.25, 0.055, 0.085, 0, 0.075, depth * 0.48, dark);
      if (pack) {
        const patch = mat(0x444d3d);
        addBox(g, 0.28, 0.23, 0.025, 0, 0.11, depth / 2, patch);
        addBox(g, 0.16, 0.045, 0.012, 0, 0.20, depth / 2 + 0.015, marking);
        addBox(g, 0.045, 0.15, 0.012, 0, 0.15, depth / 2 + 0.015, marking);
      } else {
        for (const x of [-0.28, 0.28]) {
          addBox(g, 0.14, 0.075, 0.022, x, 0.20, depth / 2, marking);
          addBox(g, 0.06, 0.12, 0.035, x, height - 0.015, depth / 2, dark);
        }
      }
      g.rotation.y = pack ? 0.68 : -0.38;
      lootGroup.add(g);
      return;
    }
    const color = p.kind === 'medical' ? 0x9fce8a : p.kind === 'materials' ? 0xc5a36b : p.kind === 'highrisk' ? 0xff5a46 : 0xe1b65b;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.15, 1.45), mat(p.kind === 'medical' ? 0x667d5d : 0x6f5437));
    crate.position.y = 0.68; crate.userData.lootNodeId = p.id; g.add(crate);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.13, 1.48), new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:0.18}));
    stripe.position.y = 0.76; stripe.userData.lootNodeId = p.id; g.add(stripe);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(1.55,0.07,5,24), new THREE.MeshBasicMaterial({color,transparent:true,opacity:p.available?0.8:0.2}));
    glow.rotation.x = Math.PI/2; glow.position.y = 0.08; glow.userData.lootNodeId = p.id; g.add(glow);
    // Keep selection presentation attached to the physical node; gameplay availability remains server-owned.
    g.userData.lootGlow = { mesh: glow, color, available: !!p.available };
    const label = labelSprite(p.label, p.available ? '#ffe0a0' : '#8b8278'); label.position.y = 2.5; g.add(label);
    if (!p.available) { crate.material.color.setHex(0x45423e); stripe.material.emissiveIntensity=0; }
    lootGroup.add(g);
  }
  let worldData = null, moving = false;
  let roverMotorBed=null, roverLastDriveAt=0, roverLastMotorUpdateAt=0, roverLastPower=0;
  function stopRoverMotor(){roverMotorBed?.stop();roverMotorBed=null;}
  // The player approaches actual world actors instead of opening another
  // browser-style dialogue screen. Cue each stranded NPC sparingly.
  const survivorCueAt=new Map();
  let survivorCueGlobalAt=0, lastSurvivorCheckAt=0;
  // Experimental direct walking requires BOTH the server flag and explicit ?movement=continuous.
  // Otherwise the established destination-based controls are unchanged.

  let survivalReadout = null;
  if (wantsContinuous) {
    eventToast.style.top = '54px';
    eventToast.style.whiteSpace = 'pre-line';
    if (coarsePointer) {
      eventToast.style.left = 'auto';
      eventToast.style.right = '12px';
      eventToast.style.transform = 'none';
      eventToast.style.maxWidth = '46%';
      eventToast.style.boxSizing = 'border-box';
    }
    survivalReadout = document.createElement('div');
    survivalReadout.className = 'hf-survival-readout';
    survivalReadout.setAttribute('aria-label', 'Survival status');
    survivalReadout.style.cssText = 'position:absolute;top:12px;left:12px;max-width:min(41%,180px);box-sizing:border-box;padding:7px 9px;border:1px solid #9b7555;border-radius:8px;background:#15120fe8;color:#ffddae;font:700 12px/1.45 system-ui;white-space:pre-line;pointer-events:none;z-index:5';
    survivalReadout.hidden = true;
    host.append(survivalReadout);
  }

  let lastSurvivalSnapshot;
  function updateSurvivalReadout(data) {
    if (!survivalReadout || data === lastSurvivalSnapshot) return;
    lastSurvivalSnapshot = data;
    const vitals = data?.selfSurvival;
    survivalReadout.hidden = !data?.self || !Number.isFinite(vitals?.health);
    if (survivalReadout.hidden) return;
    const lines = ['Health ' + Math.ceil(vitals.health)];
    if (data.self.crouched) lines.push('Crouched · quieter movement');
    if (vitals.infection > 0) lines.push('Infection ' + Math.ceil(vitals.infection) + '%');
    if (vitals.thirst <= 25) lines.push(vitals.thirst <= 0 ? 'Dehydrated' : 'Thirsty');
    if (vitals.hunger <= 25) lines.push(vitals.hunger <= 0 ? 'Starving' : 'Hungry');
    if (vitals.stamina < 15) lines.push('Exhausted');
    if (data.director?.noise >= 55) lines.push('Loud · infected may investigate');
    survivalReadout.textContent = lines.join('\n');
  }
  let lastContinuousWorldRefresh = 0;
  let lastEnvironmentInputRefresh = 0;
  let lastRenderedWorldData = null;
  let infectedHitAt = 0;
  const infectedAttackUntilBySource = new Map();
  function acceptInfectedHit(data) {
    const hit = data.selfInfectedHit;
    if (!hit || hit.at <= infectedHitAt) return false;
    infectedHitAt = hit.at;
    const attackSource = hit.sourceId || (!wantsContinuous ? hit.encounterId : null);
    if (attackSource) infectedAttackUntilBySource.set(attackSource, performance.now() + 450);
    zombieAudio.bitten({ x: hit.x, y: terrainElevation(hit.x, hit.z), z: hit.z, ...infectedPresentation(hit.enemy) });
    showFieldToast(hit.defeated ? 'Overrun by infected · relocated to safety' : 'Bitten · −' + Math.ceil(hit.damage) + ' health');
    return hit.defeated;
  }
  function acceptRealtimeSnapshot(data, time) {
    if (!worldData || !data.self) return;
    const previous = worldData;
    const next = mergeHomefrontInputSnapshot(previous, data);
    // Moving should not destroy and rebuild every walker, label and loot mesh
    // each second. Full scene reconciliation is reserved for material changes
    // (new/removed actors, combat damage, outfit or loot state).
    const respawned = next.selfInfectedHit?.defeated && next.selfInfectedHit.at > infectedHitAt;
    if (respawned) view.resetCrouch?.();
    if (respawned || (requiresHomefrontSceneRebuild(lastRenderedWorldData, next) && time - lastContinuousWorldRefresh >= 900)) {
      lastContinuousWorldRefresh = time;
      updateWorld(next);
      return;
    }
    worldData = next;
    acceptInfectedHit(next);
    refreshContinuousProximity(next);
    // Update remote actors using the existing frame interpolator; only the
    // local avatar uses bounded visual prediction from continuousInput.
    for (const p of playerPositionUpdates(next)) {
      if (p.isLocalPlayer) continue;
      explorerPositions.set(p.id, {
        x: p.x, z: p.z, crouched: p.crouched, y: interiorElevationAt(p.x, p.z, terrainElevation(p.x, p.z))
      });
    }
    for (const escort of next.companions || []) {
      explorerPositions.set(escort.id,{
        x:escort.x,z:escort.z,y:terrainElevation(escort.x,escort.z)
      });
    }
    const nextInfected = wantsContinuous ? visibleInfected(next.encounters || []) : next.encounters || [];
    for (const encounter of nextInfected) {
      const actor = combatActors.get(encounter.id);
      if (actor) {
        actor.userData.targetX = encounter.x;
        actor.userData.targetZ = encounter.z;
      }
    }
    if (time - lastEnvironmentInputRefresh >= 1000) {
      lastEnvironmentInputRefresh = time;
      applyEnvironmentStateSnapshot(next.world?.environmentStructures);
    }
    // Server movement can lower the weapon, and a moving player can interrupt
    // local reload sequences; update the small controls without rebuilding meshes.
    if (typeof next.selfWeaponHandling?.aiming === 'boolean') {
      aiming = next.selfWeaponHandling.aiming;
      if (aimWeaponButton) {
        aimWeaponButton.setAttribute('aria-pressed', String(aiming));
        aimWeaponButton.textContent = aiming ? 'Lower weapon' : 'Aim weapon';
      }
    }
  }
  const continuousInput = createContinuousInput({
    // The preview must never stall forever on a missing server response.
    // A timeout aborts the request; controller rollback keeps the local
    // avatar bounded until a fresh validated server acknowledgement.
    send: createHomefrontMoveTransport({ api: API, token, fetchImpl: (_url, options) => homefrontFetch('/api/homefront/world/move-input', options) }),
    onResync: createHomefrontResyncTransport({api:API,token,fetchImpl:(_url,options)=>homefrontFetch('/api/homefront/world',options)}),
    onSnapshot(data, time) {
      if(data.inputProtocol)updateWorld(data);else acceptRealtimeSnapshot(data,time);
    },
    onUnavailable: reason => {
      if (status && reason !== 'returned_to_refuge' && reason !== 'interior_exit') status.textContent =
        'Direct walking unavailable (' + reason + ').';
    }
  });
  let interiorState = null;
  let selectedInteriorLandmarkId = null;
  let explorationProgress = null;
  let explorationEvidence = [];
  let explorationSurveys = [];
  const explorationSurveyPending = new Set();
  const explorationDiscoveryPending = new Set();
  const explorationDiscoveryAttempted = new Set();
  const explorationJournalCount = document.getElementById('explorationJournalCount');
  const explorationJournalContent = document.getElementById('explorationJournalContent');
  const enterInteriorButton = document.getElementById('enterInterior');
  const interiorPanel = document.getElementById('interiorPanel');
  const interiorTitle = document.getElementById('interiorTitle');
  const interiorRoomDescription = document.getElementById('interiorRoomDescription');
  const interiorStatus = document.getElementById('interiorStatus');
  const interiorActions = document.getElementById('interiorActions');
  const leaveInteriorButton = document.getElementById('leaveInterior');
  function setInteriorStatus(message) { if (interiorStatus) { interiorStatus.textContent = message; interiorStatus.classList.toggle('breach', String(message).startsWith('BREACH!')); } }
  function activeInteriorElevation() {
    const interior = interiorForLandmark(interiorState?.landmarkId);
    const room = interiorRoom(interior, interiorState?.roomId);
    const landmark = LANDMARKS.find(item => item.id === interior?.landmarkId);
    if (!room || !landmark || !worldData?.self) return 0;
    const floorY = terrainElevation(landmark.x, landmark.z) + (Number.isFinite(room.elevation) ? room.elevation : 0);
    return floorY - terrainElevation(worldData.self.x, worldData.self.z);
  }
  function interiorElevationAt(x, z, fallbackY) {
    const interior = interiorForLandmark(interiorState?.landmarkId);
    if (!interior || !worldData?.self) return fallbackY;
    const landmark = LANDMARKS.find(item => item.id === interior.landmarkId);
    if (!landmark || Math.hypot(x - landmark.x, z - landmark.z) > 12) return fallbackY;
    let closest = null, closestDistance = Infinity;
    for (const room of interior.rooms) {
      const distance = Math.hypot(x - landmark.x - room.x, z - landmark.z - room.z);
      if (distance < closestDistance) { closest = room; closestDistance = distance; }
    }
    return closest && closestDistance <= 3.5
      ? terrainElevation(landmark.x, landmark.z) + (Number.isFinite(closest.elevation) ? closest.elevation : 0)
      : fallbackY;
  }
  function updateInteriorPanel() {
    // One physical world with two presentation layers, never a second browser
    // game or a privately created room. The server remains authoritative.
    applyInteriorVisualLayers(interiorState?.landmarkId || null, interiorSetPieces, landmarkSetPieces);
    if (interiorState) {
      // Every survivor sees the same powered/unpowered emergency lamps after
      // the authenticated world or 2.4-second building-presence refresh.
      applyInteriorLampProfile(interiorSetPieces.get(interiorState.landmarkId), interiorState);
    }
    if (!interiorPanel) return;
    interiorPanel.hidden = !interiorState;
    if (!interiorState) { if (enterInteriorButton) enterInteriorButton.hidden = !selectedInteriorLandmarkId; return; }
    const interior = interiorForLandmark(interiorState.landmarkId);
    const room = interiorRoom(interior, interiorState.roomId);
    if (!interior || !room) return;
    if (enterInteriorButton) enterInteriorButton.hidden = true;
    if (interiorTitle) interiorTitle.textContent = interior.title + ' · ' + room.title;
    if (interiorRoomDescription) {
      const instance = worldData?.interiorInstance;
      const occupants = instance?.landmarkId === interior.landmarkId ? (instance.occupants || []) : [];
      const sameRoom = occupants.filter(player => player.roomId === interiorState.roomId);
      const otherSurvivors = sameRoom.filter(player => player.label !== 'You');
      interiorRoomDescription.textContent = room.description +
        ' · Shared building · ' + Math.max(1, occupants.length) + ' survivor(s) inside' +
        (otherSurvivors.length ? ' · ' + otherSurvivors.length + ' other survivor(s) in this room' : '') +
        '. Inventory and rewards remain tied to your account.';
    }
    if (interiorActions) {
      interiorActions.replaceChildren();
      for (const item of availableInteriorActions(interior, interiorState)) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn'; button.textContent = item.label;
        button.addEventListener('click', () => { void performInteriorAction(item.id); }); interiorActions.append(button);
      }
      for (const exit of room.exits) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn primary';
        button.textContent = exit.label + ' → ' + (interiorRoom(interior, exit.to)?.title || exit.to);
        button.addEventListener('click', () => { void interactInteriorDoor(exit.id); }); interiorActions.append(button);
      }
      if (!interiorActions.children.length) { const empty = document.createElement('span'); empty.className = 'muted'; empty.textContent = 'Nothing else to interact with in this room.'; interiorActions.append(empty); }
    }
    for (const [landmarkId, root] of interiorSetPieces) root.traverse(node => {
      if (node.userData?.interiorDoorSlab) node.visible = !(interiorState.landmarkId === landmarkId && interiorState.openedDoors?.includes(node.userData.interiorDoorId));
    });
  }
  function enterInterior(landmarkId) {
    const interior = interiorForLandmark(landmarkId); if (!interior) return;
    void postInteriorAction('enter', { landmarkId, ...(wantsContinuous ? { doorway: true } : {}) });
  }
  function leaveInterior() {
    void postInteriorAction('leave', {});
  }
  async function postInteriorAction(action, payload) {
    if (!token()) { setInteriorStatus('Sign in before exploring interiors.'); return null; }
    if (moving) return null;
    moving = true;
    try {
      const response = await homefrontFetch('/api/homefront/world/interior/' + action, {
        method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' },
        body: JSON.stringify(payload || {})
      });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.message || data.error || 'interior_action_failed');
      if ((action === 'leave' || action === 'enter') && payload.doorway && data.inputProtocol) {
        gateRevision++;
        continuousInput.disable('interior_exit');
      }
      updateWorld(data);
      if (action === 'action' && data.interiorEvent?.kind === 'evidence') void fetchExplorationProgress();
      if (action === 'enter') setInteriorStatus('Interior entered. Room state is saved on the server.');
      else if (action === 'leave') setInteriorStatus('Returned to the street. Interior progress is saved.');
      else if (action === 'action') {
        const drops = data.interiorReward || [];
        const rewardText = drops.filter(drop => drop.amount > 0).map(drop => '+' + drop.amount + ' ' + drop.item).join(', ');
        const stored = data.overflowDestination === 'refuge'
          ? drops.filter(drop => drop.overflow > 0).map(drop => '+' + drop.overflow + ' ' + drop.item).join(', ')
          : '';
        showScavengeFeedback(rewardText, stored, data.interiorNoise >= 55);
        setInteriorStatus((data.interiorMessage || 'Interaction complete.') + (rewardText ? ' Found: ' + rewardText + '.' : '') + (data.overflowDestination === 'refuge' ? ' Overflow returned to refuge storage.' : '') + (data.interiorNoise ? ' Noise ' + data.interiorNoise + '/100.' : ''));
      } else if (action === 'door') setInteriorStatus('Door traversed. Room progress saved.');
      return data;
    } catch (error) { setInteriorStatus('Interior action failed: ' + error.message); return null; } finally { moving = false; }
  }
  async function performInteriorAction(actionId) {
    const interior = interiorForLandmark(interiorState?.landmarkId);
    if (!interior || !worldData?.self) return;
    const item = interior.interactables.find(target => target.id === actionId && target.roomId === interiorState.roomId);
    if (!item) { setInteriorStatus('That object is not reachable from this room. Use a connected doorway.'); return; }
    const landmark = LANDMARKS.find(target => target.id === interior.landmarkId);
    const targetX = landmark.x + item.x, targetZ = landmark.z + item.z;
    if (Math.hypot(worldData.self.x - targetX, worldData.self.z - targetZ) > 3) {
      await moveTo(targetX, targetZ);
      if (!worldData?.self || Math.hypot(worldData.self.x - targetX, worldData.self.z - targetZ) > 3) { setInteriorStatus('Move closer to ' + item.label + ', then select it again. Movement remains server-limited.'); return; }
    }
    try {
      await postInteriorAction('action', { actionId });
    } catch (error) { setInteriorStatus('Cannot use that object: ' + error.message); }
  }
  async function interactInteriorDoor(doorId) {
    const interior = interiorForLandmark(interiorState?.landmarkId), room = interiorRoom(interior, interiorState?.roomId);
    const exit = room?.exits.find(item => item.id === doorId), landmark = LANDMARKS.find(item => item.id === interior?.landmarkId);
    if (!interior || !exit || !landmark || !worldData?.self) return;
    const targetX = landmark.x + room.x + (exit.side === 'east' ? room.width / 2 - 0.9 : exit.side === 'west' ? -room.width / 2 + 0.9 : 0);
    const targetZ = landmark.z + room.z + (exit.side === 'south' ? room.depth / 2 - 0.9 : exit.side === 'north' ? -room.depth / 2 + 0.9 : 0);
    if (Math.hypot(worldData.self.x - targetX, worldData.self.z - targetZ) > 3) {
      await moveTo(targetX, targetZ);
      if (!worldData?.self || Math.hypot(worldData.self.x - targetX, worldData.self.z - targetZ) > 3) { setInteriorStatus('Approach the doorway and select it again. The route is not traversed until you reach the threshold.'); return; }
    }
    await postInteriorAction('door', { doorId });
  }
  if (enterInteriorButton) enterInteriorButton.addEventListener('click', () => enterInterior(selectedInteriorLandmarkId));
  if (leaveInteriorButton) leaveInteriorButton.addEventListener('click', leaveInterior);
  function clearGroup(group) {
    const disposeMaterial = material => {
      if (!material) return;
      const materials = Array.isArray(material) ? material : [material];
      for (const m of materials) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    };
    while (group.children.length) {
      const object = group.children[group.children.length - 1];
      group.remove(object);
      object.traverse(node => {
        node.userData?.defaultAvatar?.dispose();
        if (node.userData?.sharedAsset) return; // walker.js geometry/materials are shared by every avatar
        if (node.geometry) node.geometry.dispose();
        disposeMaterial(node.material);
      });
    }
  }
  function updateWorld(data) {
    worldData = data;
    const respawned = acceptInfectedHit(data);
    lastRenderedWorldData = data;
    if(data.selfVehicle)continuousInput.disable('rover_occupied');
    else if (wantsContinuous && Object.prototype.hasOwnProperty.call(data, 'inputProtocol')) {
      continuousInput.sync(data.inputProtocol, data.self, performance.now());
    }
    syncRoverMeshes(data.world?.vehicles||[]);
    if(!data.selfVehicle)stopRoverMotor();
    if (Object.prototype.hasOwnProperty.call(data, 'interior')) {
      const previousInterior = interiorState;
      const nextInterior = data.interior ? { ...data.interior } : null;
      if (previousInterior && nextInterior && previousInterior.landmarkId === nextInterior.landmarkId) {
        const wasOpen = new Set(previousInterior.openedDoors || []);
        for (const doorId of nextInterior.openedDoors || []) {
          if (!wasOpen.has(doorId) && nextInterior.doorDamage?.[doorId] >= 100) {
            const detail = { landmarkId: nextInterior.landmarkId, doorId };
            window.dispatchEvent(new CustomEvent('homefront:interior-breach', { detail }));
            setInteriorStatus('BREACH! Infected forced open ' + doorId.replaceAll('_', ' ') + '. Expect pursuit.');
          }
        }
      }
      interiorState = nextInterior;
    }
    showInteriorEvent(data.interiorInstance);
    // Room occupants are authoritative, not an independent browser-created instance.
    if (interiorState) updateInteriorPanel();
    const objective = document.getElementById('explorationObjective');
    if (objective && data.self) {
      const discovered = Array.isArray(explorationProgress?.discoveredIds) ? explorationProgress.discoveredIds : [];
      const guidance = explorationGuidance({ x: data.self.x, z: data.self.z }, discovered);
      const nearest = guidance.nearest;
      const nearestDistance = guidance.distance;
      if (guidance.discoveredNow && nearest && !discovered.includes(nearest.id)) void discoverExplorationLandmark(nearest.id);
      selectedInteriorLandmarkId = nearest && nearestDistance <= 12 && interiorForLandmark(nearest.id) ? nearest.id : null;
      if (enterInteriorButton) { enterInteriorButton.hidden = !selectedInteriorLandmarkId || !!interiorState; enterInteriorButton.textContent = selectedInteriorLandmarkId ? 'Enter ' + nearest.title : 'Enter nearby building'; }
      if (nearest && nearestDistance <= 20) {
        const district = DISTRICTS[nearest.district];
        const discoveryLabel = guidance.alreadyDiscovered ? 'KNOWN SITE' : guidance.discoveredNow ? 'LOCATION DISCOVERED' : 'UNMAPPED SITE';
        const routeHint = guidance.routeLeads.length ? '  |  ROUTE LEADS · ' + guidance.routeLeads.join(' → ') : '';
        const storyHint = guidance.storyLead ? '  |  FIELD LEAD · ' + guidance.storyLead : '';
        const frontier = expeditionRiskLabel(data.self);
        const threatHint = (data.self.risk || 1) >= 4 ? '  |  HIGH THREAT · Heavy infected likely; keep an extraction route.' : (data.self.risk || 1) >= 3 ? '  |  DANGER RISING · Noise can pull infected from nearby blocks.' : '  |  PERIMETER PATROL · Noise still carries.';
        objective.textContent = discoveryLabel + ' · ' + nearest.title + ' — ' + nearest.objective + '  |  ' + district.title + ' · Site risk ' + district.risk + '/5 · ' + frontier + threatHint + routeHint + storyHint;
      } else {
        const fieldNoteCount = explorationProgress?.discovered?.length || 0;
        const nextStory = explorationProgress?.storyLeads?.find(lead => !lead.complete);
        const journalHint = nextStory ? '  |  STORY LEAD · ' + nextStory.title + (nextStory.nextLandmarkTitle ? ' → ' + nextStory.nextLandmarkTitle : ' · route surveyed; inspect local clues') : '';
        const threatHint = (data.self.risk || 1) >= 4 ? ' HIGH THREAT · Check supplies for the return trip.' : (data.self.risk || 1) >= 3 ? ' DANGER RISING · Gunfire draws infected.' : ' PATROL COUNTRY · Noise carries.';
        objective.textContent = 'EXPEDITION · ' + expeditionRiskLabel(data.self) + ' ·' + threatHint + ' FIELD NOTES ' + fieldNoteCount + ' sites. Survey the skyline and follow road markings for landmarks, shortcuts, caches, and rescue leads.' + journalHint;
      }
    }
    updateInteriorPanel();
    applyEnvironmentStateSnapshot(data.world?.environmentStructures);
    const selectedEnvironment = (data.world?.environmentStructures || []).find(item => item.id === selectedEnvironmentId);
    if (selectedEnvironment && (selectedEnvironment.collisionEnabled === false || selectedEnvironment.health <= 0)) selectedEnvironmentId = null;
    const selectedEnvironmentState = (data.world?.environmentStructures || []).find(item => item.id === selectedEnvironmentId);
    const environmentDistance = selectedEnvironmentState && data.self ? Math.hypot(data.self.x - selectedEnvironmentState.x, data.self.z - selectedEnvironmentState.z) : Infinity;
    if (damageEnvironmentButton) damageEnvironmentButton.disabled = !token() || !selectedEnvironmentState || environmentDistance > 8 || moving;
    if (typeof data.selfWeaponHandling?.aiming === 'boolean') aiming = data.selfWeaponHandling.aiming;
    if (sprintTravelButton) { sprintTravelButton.setAttribute('aria-pressed', String(sprintTravel)); sprintTravelButton.textContent = sprintTravel ? 'Sprint travel: ON' : 'Sprint travel: OFF'; }
    clearGroup(poiGroup); clearGroup(lootGroup); markerObjects.clear();
    for (const p of (data.world?.pointsOfInterest || [])) {
      if (pineCrossingBuilding(p.id)) continue;
      buildPOI(p,p.type!=='rescue'||!(data.world?.rescues?.[p.id]?.readyAt>Date.now()));
      const marker = markerObjects.get(p.id);
      if (p.type === 'cache' && data.world?.caches?.[p.id]?.readyAt > Date.now()) marker.children[0].material.color.setHex(0x77716b);
      if (p.type === 'rescue' && data.world?.rescues?.[p.id]?.readyAt > Date.now()) marker.children[0].material.color.setHex(0x77716b);
    }
    for (const node of (data.world?.lootNodes || [])) buildLootNode(node);
    const previousExplorerPositions = new Map();
    for (const explorer of playerGroup.children) {
      const key = explorer.userData.explorerKey;
      if (key) previousExplorerPositions.set(key, explorer.position.clone());
    }
    communityArt.clearActors();
    clearGroup(playerGroup);
    const encounters = wantsContinuous ? visibleInfected(data.encounters || []) : (data.encounters || []).filter(e => !e.defeated && e.hp > 0);
    const activeEncounterIds = new Set();
    for (const e of encounters) {
      activeEncounterIds.add(e.id);
      let actor = combatActors.get(e.id);
      if (!actor) {
        actor = new THREE.Group();
        actor.position.set(e.x, terrainElevation(e.x, e.z), e.z);
        // Invisible picking proxies preserve Homefront's aim transport. The arena
        // renderer owns all visible infected geometry and reactions.
        const hitboxMaterial = new THREE.MeshBasicMaterial({ visible: false });
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.92, 3, 7), hitboxMaterial);
        body.position.y = 0.9; actor.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 6), hitboxMaterial.clone());
        head.position.y = 2.0; actor.add(head);
        body.userData.combatHitbox = true;
        head.userData.combatHitbox = true;
        actor.userData = {
          encounterId: e.id, parentEncounterId: e.parentEncounterId || e.id,
          enemyType: e.enemy || '', targetX: e.x, targetZ: e.z, hp: e.hp
        };
        combatActors.set(e.id, actor); combatGroup.add(actor);
      } else {
        actor.userData.encounterId = e.id;
        actor.userData.parentEncounterId = e.parentEncounterId || e.id;
        actor.userData.enemyType = e.enemy || actor.userData.enemyType || '';
        actor.userData.targetX = e.x; actor.userData.targetZ = e.z;
        actor.userData.hp = e.hp;
      }
    }
    const recentPatrolDeaths = new Set(data.recentPatrolDeaths || []);
    for (const [id, actor] of combatActors) {
      if (activeEncounterIds.has(id)) continue;
      if (recentPatrolDeaths.has(id)) infectedRenderer.zdie({ id });
      combatGroup.remove(actor); clearGroup(actor); combatActors.delete(id);
      if (selectedCombatTargetId === id) { selectedCombatTargetId = null; selectedCombatAimPoint = null; autoFireHeld = false; if (autoFireTimer) clearTimeout(autoFireTimer); autoFireTimer = null; }
    }
    const magazine = data.selfWeaponMagazine;
    if (ammoStatus) ammoStatus.textContent = magazine?.capacity > 0
      ? 'Magazine ' + magazine.loaded + '/' + magazine.capacity + ' · reserve ' + (data.selfInventory?.ammo ?? data.inventory?.ammo ?? 0)
      : 'Melee weapon · no ammunition';
    const selfEncounter = data.selfEncounter || data.encounter || null;
    const enemyDistance = selfEncounter && data.self
      ? Math.hypot(data.self.x - selfEncounter.x, data.self.z - selfEncounter.z) : Infinity;
    const enemyInReach = !!selfEncounter && enemyDistance <= (selfEncounter.range || 0);
    const targetMatches = !!selfEncounter && selectedCombatTargetId === selfEncounter.id;
    if (aimWeaponButton) { aimWeaponButton.disabled = !data.self || moving || !!reloadState || !targetMatches || !enemyInReach; aimWeaponButton.setAttribute('aria-pressed', String(aiming)); aimWeaponButton.textContent = aiming ? 'Lower weapon' : 'Aim weapon'; }
    if (sprintTravelButton) sprintTravelButton.disabled = !data.self || moving || !!reloadState;
    if (!targetMatches || !enemyInReach) { aiming = false; if (aimWeaponButton) { aimWeaponButton.setAttribute('aria-pressed', 'false'); aimWeaponButton.textContent = 'Aim weapon'; } }
    if (attackInfectedButton) attackInfectedButton.disabled = !selfEncounter || selfEncounter.defeated || selfEncounter.hp <= 0 || !enemyInReach;
    if (autoFireButton) autoFireButton.disabled = !targetMatches || selfEncounter.defeated || selfEncounter.hp <= 0 || !enemyInReach || moving;
    if (combatStatus) combatStatus.textContent = selfEncounter && !selfEncounter.defeated
      ? selfEncounter.enemy + ' · HP ' + selfEncounter.hp + '/' + selfEncounter.maxHp + ' · risk ' + selfEncounter.risk + '/5 · ' + Math.ceil(enemyDistance) + ' units away' + (enemyInReach ? ' · in attack range' : ' · move closer to attack')
      : 'No active encounter. Search for infected to begin a server-authoritative fight.';
    if (pvpTargetId && !(data.players || []).some(p => p.id === pvpTargetId && !p.party)) { pvpTargetId = null; pvpButton.hidden = true; }
    const lastHit = (data.selfPvp?.recentHits || []).at(-1);
    if (lastHit && lastHit.at > lastPvpHitAt) { if (lastPvpHitAt && combatStatus) combatStatus.textContent = '⚠ Hit by ' + lastHit.fromId.slice(9, 14) + ' for ' + lastHit.damage + ' (PvP)'; lastPvpHitAt = lastHit.at; }
    explorerPositions.clear();
    for (const p of (data.players || [])) {
      const key = String(p.id || p.userId || p.accountId || p.label || 'explorer');
      const interiorLocation = p.interior;
      const sharedRoom = interiorLocation
        ? interiorRoom(interiorForLandmark(interiorLocation.landmarkId), interiorLocation.roomId) : null;
      const sharedPoint = interiorLocation
        ? LANDMARKS.find(point => point.id === interiorLocation.landmarkId) : null;
      const targetY = sharedRoom && sharedPoint
        ? terrainElevation(sharedPoint.x, sharedPoint.z) + sharedRoom.elevation
        : p.label === 'You'
          ? terrainElevation(p.x, p.z) + activeInteriorElevation()
          : terrainElevation(p.x, p.z);
      const g = new THREE.Group();
      const previousPosition = respawned && p.label === 'You' ? null : previousExplorerPositions.get(key);
      g.position.set(previousPosition?.x ?? p.x, previousPosition?.y ?? targetY, previousPosition?.z ?? p.z);
      g.userData.explorerKey = key;
      g.userData.targetX = p.x; g.userData.targetZ = p.z; g.userData.targetY = targetY;
      explorerPositions.set(key, { x: p.x, y: targetY, z: p.z, crouched: p.crouched });
      const color = p.label === 'You' ? 0xffdf83 : p.party ? 0x8fd4f4 : 0xd7d1c5;
      const isLocalPlayer = p.label === 'You';
      const bodyColor = isLocalPlayer ? equippedOutfitColor : color;
      const walker = buildPlayerWalker({ suit: bodyColor, accent: isLocalPlayer ? 0xffb45c : p.party ? 0x8fd4f4 : 0xc5aa8a, skin: 1, lite: LITE_AVATARS || !isLocalPlayer, model: isLocalPlayer ? getPlayerModel() : lookModel(p.look) });   // others: their presence look (server/player-look.js; missing = the reaper base)
      applyHomefrontFieldLook(THREE,walker,{lite:LITE_AVATARS || !isLocalPlayer});
      walker.rotation.y = Math.PI; walker.scale.setScalar(EXPLORER_SCALE);
      walker.traverse(node => { if (node.isMesh) node.userData.sharedAsset = true; });
      g.add(walker); g.userData.walker = walker;
      communityArt.decorateExplorer(g,walker,{isLocal:isLocalPlayer,nft:isLocalPlayer?NftPick.current():nftLookFor(p.look,API),srv:API});   // a peer's verified NFT art arrives once per token; the next snapshot wears it
      if(isLocalPlayer) g.userData.publishLook=true;
      g.userData.pvpTarget = !isLocalPlayer && !p.party;   // strangers in interest range are PvP targets; party members never
      // A readable field pack makes the backpack slot visible in-world without affecting gameplay stats.
      const packColor = isLocalPlayer ? equippedBackpackColor : 0x78604a;
      const backpack = new THREE.Mesh(createHomefrontFieldPackGeometry(THREE), mat(packColor));
      backpack.position.set(0, 1.85, -0.42); g.add(backpack);
      const packStrap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.38), mat(0x29251f));
      packStrap.position.set(0, 1.92, -0.43); g.add(packStrap);
      // Visible held weapon silhouette; the local weapon finish and model follow the equipped loadout.
      const weaponId = isLocalPlayer ? equippedWeaponId : 'pipe_blade';
      const weapon = new THREE.Group(); weapon.position.set(0.62, 1.72, 0.12); weapon.rotation.x = -0.12;
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), mat(0x49372b));
      grip.position.y = -0.2; weapon.add(grip);
      const finish = p.label === 'You' ? equippedWeaponSkinColor : 0x9a7b62;
      const isMelee = weaponId === 'pipe_blade' || weaponId === 'shock_maul';
      const isAutoGun = FIREARM_IDS.includes(weaponId);
      const length = weaponId === 'fifty_cal' ? 1.3 : weaponId === 'heavy_machine_gun' ? 1.18 : weaponId === 'machine_gun' ? 1.06 : weaponId === 'assault_rifle' ? 0.98 : weaponId === 'smg' ? 0.7 : weaponId === 'marksman_rifle' ? 1.02 : weaponId === 'pump_shotgun' ? 0.92 : weaponId === 'shock_maul' ? 0.58 : 0.76;
      const width = weaponId === 'fifty_cal' ? 0.27 : weaponId === 'heavy_machine_gun' ? 0.24 : weaponId === 'machine_gun' ? 0.2 : isAutoGun ? 0.17 : weaponId === 'shock_maul' ? 0.28 : weaponId === 'pipe_blade' ? 0.1 : 0.16;
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(width, length, weaponId === 'shock_maul' ? 0.22 : 0.19), mat(finish));
      barrel.position.y = 0.12 + length / 2; weapon.add(barrel);
      if (weaponId === 'shock_maul') {
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.3, 0.32), mat(0x454844));
        head.position.y = 0.12 + length; weapon.add(head);
      } else if (!isMelee) {
        const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.23), mat(0x373a38));
        muzzle.position.y = 0.12 + length + 0.04; weapon.add(muzzle);
        if (weaponId === 'smg' || weaponId === 'assault_rifle') { const mag = new THREE.Mesh(new THREE.BoxGeometry(0.12, weaponId === 'smg' ? 0.28 : 0.34, 0.13), mat(0x343934)); mag.position.set(-0.08, 0.04, 0); weapon.add(mag); }
        if (weaponId === 'machine_gun' || weaponId === 'heavy_machine_gun' || weaponId === 'fifty_cal') {
          const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.28), mat(0x5b5b4c));
          ammoBox.position.set(-0.17, 0.25, 0.02); weapon.add(ammoBox);
          const supportGrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.12), mat(0x292d2b));
          supportGrip.position.set(0.18, 0.42, 0.04); weapon.add(supportGrip);
          const barrelTip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.22, 8), mat(0x171a19));
          barrelTip.rotation.x = Math.PI / 2; barrelTip.position.y = 0.12 + length + 0.13; weapon.add(barrelTip);
        }
      }
      g.add(weapon); g.userData.weapon = weapon; g.userData.isLocalPlayer = p.label === 'You';
      g.userData.avatarParts = [
        { object: backpack, baseY: 1.85, phase: 0.04 },
        { object: packStrap, baseY: 1.92, phase: 0.04 }
      ];
      const name = labelSprite(p.label || 'Explorer', p.label === 'You' ? '#ffe28a' : '#c8d8df'); name.position.y = 4.7; g.add(name);
      if (wantsContinuous && isLocalPlayer) name.visible = false;
      playerGroup.add(g);
    }
    if(/[?&]debug=1/.test(location.search)){
      const local=[...playerGroup.children].find(node=>node.userData?.isLocalPlayer||node.userData?.publishLook);
      window.__hfLook={
        scene:'graveyard',
        nft:!!local?.userData?.nftCharacter,
        survivor:!!local?.userData?.communityActor,
        walkerVisible:!!local?.userData?.walker?.visible,
        card:!!local?.userData?.nftCharacter?.userData?.card,
        peers:[...playerGroup.children].filter(node=>node.userData?.walker&&!node.userData.isLocalPlayer&&!node.userData.publishLook&&String(node.userData.explorerKey||'').startsWith('survivor-')).map(node=>({key:node.userData.explorerKey,model:node.userData.walker.userData?.avatarSkin?.model||null,nft:!!node.userData.nftCharacter,nftModel:node.userData.nftCharacter?.userData?.avatarSkin?.model||null,card:!!node.userData.nftCharacter?.userData?.card,walkerVisible:!!node.userData.walker.visible}))
      };
    }
    // One server-positioned helper per visible account, never a PVP target.
    // Existing world rebuilds, walkers and animation loop are reused.
    for (const escort of (data.companions || [])) {
      if (!Number.isFinite(escort.x)||!Number.isFinite(escort.z))continue;
      const key=escort.id;
      const npc=new THREE.Group();
      const targetY=terrainElevation(escort.x,escort.z);
      const prev=previousExplorerPositions.get(key);
      npc.position.set(prev?.x??escort.x,prev?.y??targetY,prev?.z??escort.z);
      npc.userData.explorerKey=key;
      npc.userData.pvpTarget=false;
      npc.userData.isLocalPlayer=false;
      explorerPositions.set(key,{x:escort.x,y:targetY,z:escort.z});
      const legendary=escort.rarity==='legendary';
      const walker=buildFolkNpc({onReady:h=>cullFolk(h.root),
        suit:legendary?0xa47f39:0x685386,
        accent:legendary?0xffcf67:0xcda4f3,
        skin:1,lite:true,armor:legendary?'wardens_mail':'leather_cuirass',
        sex:String(escort.id).length%2?'f':'m',height:1.74/EXPLORER_SCALE
      });
      applyHomefrontFieldLook(THREE,walker,{lite:true});
      walker.scale.setScalar(EXPLORER_SCALE);
      walker.rotation.y=Math.PI;
      walker.traverse(node=>{if(node.isMesh)node.userData.sharedAsset=true;});
      npc.add(walker);npc.userData.walker=walker;
      const label=labelSprite('ALLY · '+escort.name+' · '+escort.rarity.toUpperCase(),
        legendary?'#ffd375':'#d4aaff');
      label.position.y=4.7;label.scale.set(3.6,.72,1);npc.add(label);
      playerGroup.add(npc);
    }
    const selectedLoot = (data.world?.lootNodes || []).find(n => n.id === selectedLootId);
    const nearSelected = !!selectedLoot && !!data.self && Math.hypot(data.self.x-selectedLoot.x,data.self.z-selectedLoot.z) <= 9;
    if (lootActionButton) lootActionButton.disabled = !selectedLoot || !selectedLoot.available || !nearSelected || moving || !data.self;
    if (lootStatus) lootStatus.textContent = !selectedLoot ? 'Select a physical supply crate in the 3D world to inspect it.' : !selectedLoot.available ? selectedLoot.label + ' has already been searched. It will restock later.' : !nearSelected ? selectedLoot.label + ' selected · move closer to search it.' : selectedLoot.label + ' · within reach. Search the container to collect its supplies.';
    if (status) {
      const self = data.self;
      status.textContent = self
        ? '3D shared world live · ' + (data.players?.length || 0) + ' explorers · ' + expeditionRiskLabel(self) + ' · gunfire draws attention · ' + (continuousInput.enabled ? 'direct WASD/joystick walking (preview)' : 'tap to travel · WASD/joystick to move') + ' · drag to look · right-drag to orbit · scroll to zoom · V or 👁 switches first-/third-person · Overhead view is reserved for base construction'
        : 'Enter the Graveyard expedition below to spawn into the shared 3D world.';
    }
  }
  // Direct walking updates the authenticated position up to eight times a second.
  // Re-evaluate actionable distances without rebuilding Three.js meshes or allowing
  // the client to authorize anything; each server action rechecks its own range.
  function refreshContinuousProximity(data) {
    const self = data.self;
    if (!self) return;
    const checks = homefrontInputProximity(data, {
      selectedLootId, selectedCombatTargetId, selectedEnvironmentId
    });
    if (lootActionButton) lootActionButton.disabled = !checks.canLoot || moving;
    if (lootStatus) lootStatus.textContent = !checks.loot
      ? 'Select a physical supply crate in the 3D world to inspect it.'
      : !checks.loot.available ? checks.loot.label + ' has already been searched. It will restock later.'
      : !checks.nearLoot ? checks.loot.label + ' selected · move closer to search it.'
      : checks.loot.label + ' · within reach. Search the container to collect its supplies.';
    if (checks.environment && !checks.environmentActive && selectedEnvironmentId) selectedEnvironmentId = null;
    if (damageEnvironmentButton) damageEnvironmentButton.disabled = !token() || !checks.canDamageEnvironment || moving;
    if (aimWeaponButton) aimWeaponButton.disabled = moving || !!reloadState || !checks.canAutoFire;
    if (attackInfectedButton) attackInfectedButton.disabled = !checks.canAttack || moving;
    if (autoFireButton) autoFireButton.disabled = !checks.canAutoFire || moving || !!reloadState;
    if (pvpTargetId && !(data.players || []).some(p => p.id === pvpTargetId && !p.party)) {
      pvpTargetId = null; pvpButton.hidden = true;
    }
    const discovered = Array.isArray(explorationProgress?.discoveredIds) ? explorationProgress.discoveredIds : [];
    const guidance = explorationGuidance({ x: self.x, z: self.z }, discovered);
    const nearInterior = guidance.nearest && guidance.distance <= 12 &&
      interiorForLandmark(guidance.nearest.id);
    selectedInteriorLandmarkId = nearInterior ? guidance.nearest.id : null;
    if (enterInteriorButton) {
      enterInteriorButton.hidden = !selectedInteriorLandmarkId || !!interiorState;
      enterInteriorButton.textContent = nearInterior
        ? 'Enter ' + guidance.nearest.title : 'Enter nearby building';
    }
    const objective = document.getElementById('explorationObjective');
    if (objective && guidance.nearest && guidance.distance <= 20) {
      const site = guidance.nearest;
      objective.textContent = (guidance.alreadyDiscovered ? 'KNOWN SITE' : 'UNMAPPED SITE') +
        ' · ' + site.title + ' — ' + site.objective + ' · ' +
        expeditionRiskLabel(self);
    } else if (objective) {
      objective.textContent = 'EXPEDITION · ' +
        expeditionRiskLabel(self) + ' · Scan the skyline for supply caches and landmarks.';
    }
  }

  function renderExplorationJournal() {
    if (!explorationJournalContent) return;
    const progress = explorationProgress || {};
    const discovered = Array.isArray(progress.discovered) ? progress.discovered : [];
    const intel = Array.isArray(progress.intel) ? progress.intel : [];
    const storyLeads = Array.isArray(progress.storyLeads) ? progress.storyLeads : [];
    const routeLeads = Array.isArray(progress.routeLeads) ? progress.routeLeads : [];
    if (explorationJournalCount) explorationJournalCount.textContent = discovered.length + (discovered.length === 1 ? ' site recorded' : ' sites recorded');
    explorationJournalContent.replaceChildren();
    const heading = text => {
      const node = document.createElement('p');
      node.className = 'journal-heading';
      node.textContent = text;
      explorationJournalContent.appendChild(node);
    };
    const entry = (title, description, meta = '') => {
      const node = document.createElement('p');
      node.className = 'journal-entry';
      node.textContent = title;
      if (description) {
        const detail = document.createElement('span');
        detail.textContent = description;
        node.appendChild(document.createElement('br'));
        node.appendChild(detail);
      }
      if (meta) {
        const small = document.createElement('small');
        small.textContent = meta;
        node.appendChild(small);
      }
      explorationJournalContent.appendChild(node);
    };
    if (explorationEvidence.length) {
      heading('Recovered evidence · personal field notes');
      for (const clue of explorationEvidence.slice(-20).reverse()) {
        entry(clue.label, clue.text, clue.site);
      }
    }
    if (explorationSurveys.length) {
      heading('Field survey contracts · one-time supply rewards');
      for (const survey of explorationSurveys) {
        const reward = (survey.supplies || []).map(drop => drop.amount + ' ' + drop.item).join(' + ');
        const remaining = (survey.remaining || []).map(id => LANDMARKS.find(item => item.id === id)?.title || id);
        const statusText = survey.status === 'claimed' ? 'Claimed · supplies added to pack'
          : survey.status === 'ready' ? 'Route surveyed · reward ready'
          : 'Visit: ' + remaining.join(' · ');
        const row = document.createElement('div'); row.className = 'journal-entry';
        const title = document.createElement('strong');
        title.textContent = survey.title + ' · ' + survey.visited + '/' + survey.required;
        const summary = document.createElement('p');
        summary.textContent = survey.description + ' · Reward: ' + reward + ' · ' + statusText;
        row.append(title, summary);
        if (survey.status === 'ready') {
          const claim = document.createElement('button'); claim.type = 'button';
          claim.className = 'btn primary';
          claim.textContent = explorationSurveyPending.has(survey.id) ? 'Claiming…' : 'Claim field supplies';
          claim.disabled = explorationSurveyPending.has(survey.id);
          claim.addEventListener('click', () => { void claimExplorationSurvey(survey.id); });
          row.append(claim);
        }
        explorationJournalContent.appendChild(row);
      }
    }
    if (!discovered.length) {
      entry('No field notes yet', 'Approach a named landmark to record its location and reveal connected leads.');
      return;
    }
    const activeStories = storyLeads.filter(lead => !lead.complete);
    if (activeStories.length) {
      heading('Active story leads');
      for (const lead of activeStories.slice(0, 4)) entry(lead.title, lead.nextLandmarkTitle ? 'Investigate: ' + lead.nextLandmarkTitle : 'All route sites surveyed; inspect local clues to advance the story.', lead.discoveredCount + '/' + lead.totalStops + ' sites surveyed');
    }
    if (routeLeads.length) {
      heading('Connected routes');
      for (const lead of routeLeads.slice(0, 6)) entry(lead.title, 'Route lead from ' + lead.fromTitle);
    }
    if (intel.length) {
      heading('Recent field notes');
      for (const note of intel.slice(-8).reverse()) {
        const site = discovered.find(item => item.id === note.landmarkId);
        entry(site?.title || note.landmarkId, note.text);
      }
    }
  }
  async function claimExplorationSurvey(contractId) {
    if (!token() || explorationSurveyPending.has(contractId) ||
        !explorationSurveys.some(s => s.id === contractId && s.status === 'ready')) return;
    explorationSurveyPending.add(contractId); renderExplorationJournal();
    try {
      const response = await homefrontFetch('/api/homefront/world/exploration/claim', {
        method:'POST', headers: { authorization:'Bearer ' + token(), 'content-type':'application/json' },
        body: JSON.stringify({contractId})
      });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.message || data.error || 'field_survey_claim_failed');
      if (Array.isArray(data.surveys)) explorationSurveys = data.surveys;
      setInteriorStatus('FIELD SURVEY COMPLETE · ' + data.claimed.title +
        ' · supplies added to your field pack.');
      // The same server save commits both the claim and its pack rewards.
      // Never assume a new client-side inventory balance.
      void fetchWorld();
    } catch (error) {
      setInteriorStatus(error.message === 'inventory_full'
        ? 'FIELD PACK FULL · Make space in your pack to claim the survey supplies.'
        : 'Field survey claim failed: ' + error.message);
    } finally {
      explorationSurveyPending.delete(contractId);
      renderExplorationJournal();
    }
  }

  async function fetchExplorationProgress() {
    if (!token()) return;
    try {
      const response = await homefrontFetch('/api/homefront/world/exploration', { headers: { authorization: 'Bearer ' + token() }, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.message || data.error || 'exploration_progress_unavailable');
      if (data.exploration) explorationProgress = data.exploration;
      if (Array.isArray(data.surveys)) explorationSurveys = data.surveys;
      if (Array.isArray(data.evidence)) explorationEvidence = data.evidence;
      renderExplorationJournal();
    } catch { /* Exploration guidance still works offline; server progress retries on the next world load. */ }
  }
  async function discoverExplorationLandmark(landmarkId) {
    if (!token() || explorationDiscoveryPending.has(landmarkId) || explorationDiscoveryAttempted.has(landmarkId)) return;
    explorationDiscoveryPending.add(landmarkId);
    explorationDiscoveryAttempted.add(landmarkId);
    try {
      const response = await homefrontFetch('/api/homefront/world/exploration/discover', {
        method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' },
        body: JSON.stringify({ landmarkId })
      });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.message || data.error || 'landmark_discovery_failed');
      if (data.exploration) explorationProgress = data.exploration;
      if (Array.isArray(data.surveys)) explorationSurveys = data.surveys;
      if (Array.isArray(data.evidence)) explorationEvidence = data.evidence;
      renderExplorationJournal();
      if (data.newlyDiscovered && data.landmark) setInteriorStatus('FIELD NOTES UPDATED · ' + data.landmark.title + ' discovered. New route and story leads recorded.');
    } catch (error) {
      // Permit retry on a later world update if this was a transient network/server error.
      explorationDiscoveryAttempted.delete(landmarkId);
    } finally {
      explorationDiscoveryPending.delete(landmarkId);
    }
  }
  let presencePending = false;
  // Building-scoped polling supplements the slower full-world poll without
  // simulating combat, generating loot, or rebuilding the whole Three.js scene.
  async function fetchBuildingPresence() {
    const instanceId = worldData?.interiorInstance?.id;
    if (presencePending || !view.visible || !interiorState || !instanceId || !token()) return;
    presencePending = true;
    try {
      const response = await homefrontFetch('/api/homefront/world/interior/presence', {
        headers: { authorization: 'Bearer ' + token() }, cache: 'no-store'
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!worldData || worldData.interiorInstance?.id !== instanceId) return;
      const merged = mergeSharedInteriorPresence(worldData, data);
      if (!merged) return;
      worldData = merged.world;
      showInteriorEvent(merged.world.interiorInstance);
      // Shared opened doors and power can change while another player acts.
      if (data.interior && interiorState?.landmarkId === data.interior.landmarkId) {
        interiorState = data.interior;
        updateInteriorPanel();
      }
      for (const p of data.players || []) {
        if (p.label === 'You') continue;
        const landmark = LANDMARKS.find(item => item.id === p.interior?.landmarkId);
        const room = interiorRoom(interiorForLandmark(p.interior?.landmarkId), p.interior?.roomId);
        explorerPositions.set(p.id, {
          x: p.x, z: p.z, crouched: p.crouched,
          y: landmark && room ? terrainElevation(landmark.x, landmark.z) + room.elevation : terrainElevation(p.x,p.z)
        });
      }
      if (merged.rosterChanged) await fetchWorld();
    } catch {
      // Transient presence failures never affect the authoritative world state.
    } finally { presencePending = false; }
  }

  let gateRevision = 0;
  host.addEventListener('homefront:gate-changed', ({ detail }) => {
    gateRevision++;
    if (!detail.self) continuousInput.disable('returned_to_refuge');
    updateWorld(detail);
    if (detail.self) void fetchWorld();
  });

  let worldFetchPending = false;
  async function fetchWorld({ contactOnly = false } = {}) {
    if (document.hidden || worldFetchPending || !token() || moving) {
      if (status && !token()) status.textContent = 'Sign in to load the shared world. Your refuge and Graveyard position are saved to your account.';
      return;
    }
    const revision = gateRevision;
    const previous = worldData;
    worldFetchPending = true;
    try {
      const r = await homefrontFetch('/api/homefront/world', { headers: { authorization: 'Bearer ' + token() }, cache: 'no-store' });
      const data = await r.json();
      if (!r.ok || data.error) throw new Error(data.message || data.error || 'world_unavailable');
      if (!contactOnly) await fetchExplorationProgress();
      if (revision !== gateRevision) return;
      if (contactOnly) {
        // A newer move or combat reply already carries the latest server hit.
        if (worldData !== previous || moving) return;
        if (continuousInput.enabled && data.self) {
          const now = performance.now();
          continuousInput.sync(data.inputProtocol, data.self, now);
          acceptRealtimeSnapshot(data, now);
          return;
        }
      }
      updateWorld(data);
    } catch (e) { if (status && !contactOnly) status.textContent = '3D world unavailable: ' + e.message; }
    finally { worldFetchPending = false; }
  }
  function pollInfectedContact() {
    const self = worldData?.self;
    if (!view.visible || document.hidden || !self || continuousInput.pending) return;
    const encounters = worldData.encounters ?? [worldData.selfEncounter];
    const nearby = encounters.some(encounter => encounter &&
      (encounter.attackable || encounter === worldData.selfEncounter) &&
      !encounter.defeated && encounter.hp > 0 &&
      Math.hypot(encounter.x - self.x, encounter.z - self.z) <= 24);
    if (!nearby) return;
    void fetchWorld({ contactOnly: true });
  }
  async function combatAction(action, targetId = selectedCombatTargetId, missPoint = null) {
    if (reloadState) cancelReload('Reload interrupted by combat.');
    if (!token()) { if (combatStatus) combatStatus.textContent = 'Sign in before fighting in the Graveyard.'; return; }
    if (moving) return;
    // Start the local weapon motion on input, not after the network round-trip.
    // Damage, hit reactions, ammo and tracers still require server confirmation.
    if (action === 'attack' && view.visible && !document.hidden) {
      weaponSwingStartedAt = performance.now();
      weaponSwingUntil = weaponSwingStartedAt + 320;
      weaponSwingWeaponId = WEAPON_IDS.includes(equippedWeaponId) ? equippedWeaponId : 'pipe_blade';
    }
    moving = true;
    if (findInfectedButton) findInfectedButton.disabled = true;
    if (attackInfectedButton) attackInfectedButton.disabled = true;
    try {
      const activeTarget = combatEncounterFor(targetId);
      const aimTarget = activeTarget?.id === targetId ? activeTarget
        : activeTarget?.members?.find(member => member.id === targetId);
      const aimPoint = selectedCombatAimPoint && aimTarget
        ? { x: aimTarget.x, y: selectedCombatAimPoint.y, z: aimTarget.z }
        : selectedCombatAimPoint;
      const r = await homefrontFetch('/api/homefront/world/' + action, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' },
        body: JSON.stringify(missPoint ? { miss: true } : targetId ? { targetId, ...(aimPoint ? { aimPoint } : {}) } : {})
      });
      const data = await r.json();
      if (!r.ok || data.error) throw new Error(data.message || data.error || 'combat_failed');
      if (data.combat) {
        authoritativeAimStability = Number.isFinite(data.combat.aimStability) ? data.combat.aimStability : null;
        const hitDetail = { damage: data.combat.damage, hitZone: data.combat.hitZone, killed: data.combat.killed, weaponId: WEAPON_IDS.includes(data.combat.weaponId) ? data.combat.weaponId : equippedWeaponId, hitTargetId: data.combat.hitTargetId, hits: data.combat.hits, encounterId: data.encounter?.id || data.selfEncounter?.id || data.combat.encounter?.id || data.combat.encounterId, direction: 1 };
        if (data.combat.ammoCost > 0) {
          const revision = gateRevision;
          const playShot = () => {
            if (revision !== gateRevision || !view.visible || document.hidden) return;
            if (hitDetail.weaponId === 'pump_shotgun') {
              if (!sfx.play('shotgun', { v: 0.85, vr: 0.06 })) sfx.shot(2);
            } else sfx.weaponFire(hitDetail.weaponId);
          };
          playShot();
          for (let round = 1; round < Math.min(6, data.combat.ammoCost); round++) {
            setTimeout(playShot, round * 70);
          }
        }
        if (data.combat.missed) {
          weaponSwingStartedAt = performance.now();
          weaponSwingUntil = weaponSwingStartedAt + 320;
          weaponSwingWeaponId = hitDetail.weaponId;
          if (data.combat.ammoCost > 0) {
            const shooter = worldData?.self;
            if (missPoint && shooter) {
              tracerPool?.emit(
                { x: shooter.x, y: terrainElevation(shooter.x, shooter.z) + 1.35, z: shooter.z },
                missPoint, TRACER_COLOR[hitDetail.weaponId] || 0xffb45c, 0.095
              );
            }
          }
        } else {
          window.dispatchEvent(new CustomEvent('homefront:combat-hit', { detail: hitDetail }));
          window.dispatchEvent(new CustomEvent('homefront:combat-hit-feedback', { detail: hitDetail }));
        }
      }
      updateWorld(data);
      if (wantsContinuous && data.combat?.killed && data.combat.reward) {
        const { scrap, embers } = data.combat.reward;
        showFieldToast('Infected down\n+' + scrap + ' scrap · +' + embers + ' Embers');
      }
      if (data.combat && combatStatus) {
        const result = data.combat;
        const precision = result.aimed ? ' · ADS confirmed (' + Math.round((result.aimStability || 0) * 100) + '% stability)' : (result.aimStability < 0.72 ? ' · weapon settling (' + Math.round((result.aimStability || 0) * 100) + '%)' : '');
        const stamina = Number.isFinite(data.selfSurvival?.stamina) ? Math.round(data.selfSurvival.stamina) : null;
        const fatigue = stamina !== null ? ' · stamina ' + stamina + '/100' + (stamina < 15 ? ' · exhausted: damage reduced' : stamina < 35 ? ' · tiring: damage reduced' : '') : '';
        combatStatus.textContent = result.missed ? (result.ammoCost ? 'Shot missed. Ammo spent: ' + result.ammoCost + '.' : 'Swing missed.') : result.killed
          ? 'Defeated the infected! +' + result.reward.scrap + ' scrap, +' + result.reward.embers + ' Embers (' + result.reward.quality + ').' + fatigue
          : (result.hitZone === 'head' ? 'HEADSHOT! ' : result.hitZone === 'limb' ? 'Limb hit. ' : '') + 'Hit for ' + result.damage + '. Ammo spent: ' + result.ammoCost + '.' + fatigue + precision;
      } else if (combatStatus && data.encounter) {
        combatStatus.textContent = (data.reused ? 'Active threat: ' : 'Threat detected: ') + data.encounter.enemy + ' · HP ' + data.encounter.hp + '/' + data.encounter.maxHp + '. Close distance and attack.';
      }
      return !(data.combat?.killed);
    } catch (e) {
      if (combatStatus) combatStatus.textContent = e.message === 'no_infected_nearby'
        ? 'No infected tracks nearby.' : e.message === 'infected_behind_cover'
        ? 'Your target is behind cover.' : e.message === 'enemy_out_of_range'
        ? 'Too far from the infected. Move closer on the map.'
        : e.message === 'attack_cooldown' ? 'Recovering from your last attack. Try again in a moment.'
        : e.message === 'insufficient_ammo' ? 'Magazine empty or short on rounds. Reload before firing.'
        : e.message === 'field_supplies_required' ? 'Not enough carried field supplies.'
        : e.message === 'target_mismatch' ? 'That target is not your active encounter. Select your active infected.'
        : e.message === 'invalid_aim_point' ? 'Aim point fell outside the infected hitbox. Select its body again.'
        : 'Combat unavailable: ' + e.message;
      return false;
    } finally {
      moving = false;
      if (findInfectedButton) findInfectedButton.disabled = false;
      if (attackInfectedButton) {
        const active = worldData?.selfEncounter || worldData?.encounter || null;
        const self = worldData?.self || null;
        const distance = active && self ? Math.hypot(self.x - active.x, self.z - active.z) : Infinity;
        attackInfectedButton.disabled = !active || active.defeated || active.hp <= 0 || distance > (active.range || 0);
        if (autoFireButton) autoFireButton.disabled = !active || selectedCombatTargetId !== active.id || active.defeated || active.hp <= 0 || distance > (active.range || 0);
        if (reloadWeaponButton) reloadWeaponButton.disabled = !worldData?.self;
      }
    }
  }
  async function collectSelectedLoot() {
    if (!selectedLootId || moving || !token()) { if (lootStatus) lootStatus.textContent = 'Sign in and enter an expedition before collecting supplies.'; return; }
    moving = true; if (lootActionButton) lootActionButton.disabled = true;
    try {
      const r = await homefrontFetch('/api/homefront/world/loot', {method:'POST',headers:{authorization:'Bearer '+token(),'content-type':'application/json'},body:JSON.stringify({nodeId:selectedLootId})});
      const data = await r.json();
      if (!r.ok || data.error) throw new Error(data.message || data.error || 'loot_failed');
      updateWorld(data);
      const accepted=(data.loot?.accepted||[]).map(d=>'+'+d.amount+' '+d.item).join(', ');
      const overflow=(data.loot?.overflow||[]).map(d=>d.amount+' '+d.item).join(', ');
      const noiseLevel=Number(data.loot?.noise?.level)||0;
      showScavengeFeedback(accepted, overflow, noiseLevel >= 55);
      const noiseWarning=noiseLevel>=55?' Loud container! Noise '+noiseLevel+'/100 may pull infected into this block. ':' The container made noise; stay alert for nearby infected. ';
      if (lootStatus) lootStatus.textContent = (accepted ? 'Collected: '+accepted+'. ' : 'Your pack could not accept the supplies. ') + (overflow ? 'Pack full; sent to refuge stores: '+overflow+'. ' : '') + noiseWarning + 'This container will restock after its cooldown.';
    } catch (e) {
      if (lootStatus) lootStatus.textContent = e.message === 'too_far_from_loot' ? 'Move closer to the selected supply container.' : e.message === 'loot_node_empty' ? 'Someone has already searched this container. Check back later.' : 'Scavenging unavailable: '+e.message;
    } finally {
      moving=false;
      const node=(worldData?.world?.lootNodes||[]).find(n=>n.id===selectedLootId);
      const near=!!node&&!!worldData?.self&&Math.hypot(worldData.self.x-node.x,worldData.self.z-node.z)<=9;
      if(lootActionButton) lootActionButton.disabled=!node||!node.available||!near||!worldData?.self;
    }
  }
  if (lootActionButton) lootActionButton.addEventListener('click', collectSelectedLoot);
  function clearReloadTimers() {
    if (reloadTimer) clearTimeout(reloadTimer);
    if (reloadUiTimer) clearInterval(reloadUiTimer);
    reloadTimer = null; reloadUiTimer = null;
  }
  function cancelReload(message = 'Reload interrupted.') {
    if (!reloadState) return;
    clearReloadTimers(); reloadState = null;
    if (reloadWeaponButton) { reloadWeaponButton.textContent = 'Reload magazine'; reloadWeaponButton.disabled = !worldData?.self; }
    for (const explorer of playerGroup.children) if (explorer.userData.isLocalPlayer && explorer.userData.weapon) { explorer.userData.weapon.rotation.x = -0.12; explorer.userData.weapon.rotation.z = 0; }
    if (combatStatus && message) combatStatus.textContent = message + ' Any shells already inserted remain loaded.';
  }
  async function requestReloadRounds(rounds) {
    const r = await homefrontFetch('/api/homefront/world/reload', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify({ rounds }) });
    const data = await r.json();
    if (!r.ok || data.error) throw new Error(data.message || data.error || 'reload_failed');
    updateWorld(data);
    return data;
  }
  function scheduleReloadStep(state) {
    if (reloadState !== state) return;
    const shotgun = state.weaponId === 'pump_shotgun';
    reloadTimer = setTimeout(async () => {
      if (reloadState !== state) return;
      moving = true;
      try {
        const data = await requestReloadRounds(shotgun ? 1 : state.capacity);
        if (reloadState !== state) return;
        state.loaded += data.reloaded || 0;
        if (combatStatus) combatStatus.textContent = (shotgun ? 'Inserted shell ' + state.loaded + '. ' : 'Magazine seated. ') + 'Magazine ' + data.selfWeaponMagazine.loaded + '/' + data.selfWeaponMagazine.capacity + ' · reserve ' + data.selfInventory.ammo + '.';
        if (shotgun && state.loaded < state.capacity && data.selfInventory.ammo > 0 && data.selfWeaponMagazine.loaded < state.capacity) {
          state.shellStartedAt = performance.now();
          sfx.reloadWeapon('shotgun');
          scheduleReloadStep(state);
        } else {
          clearReloadTimers(); reloadState = null;
          if (reloadWeaponButton) { reloadWeaponButton.textContent = 'Reload magazine'; reloadWeaponButton.disabled = !worldData?.self; }
          if (combatStatus) combatStatus.textContent = 'Reload complete. Magazine ' + data.selfWeaponMagazine.loaded + '/' + data.selfWeaponMagazine.capacity + ' · reserve ' + data.selfInventory.ammo + '.';
        }
      } catch (e) {
        if (reloadState === state) {
          clearReloadTimers(); reloadState = null;
          if (reloadWeaponButton) { reloadWeaponButton.textContent = 'Reload magazine'; reloadWeaponButton.disabled = !worldData?.self; }
          if (combatStatus) combatStatus.textContent = e.message === 'no_reserve_ammo' ? 'Reload stopped: no reserve ammunition. Inserted shells remain loaded.' : 'Reload failed: ' + e.message;
        }
      } finally { moving = false; }
    }, shotgun ? 680 : 2250);
  }
  function reloadWeapon() {
    if (!token() || moving || reloadState) { if (combatStatus && !token()) combatStatus.textContent = 'Sign in and enter an expedition before reloading.'; return; }
    const magazine = worldData?.selfWeaponMagazine;
    const weaponId = equippedWeaponId;
    if (!['pump_shotgun', 'marksman_rifle'].includes(weaponId)) { if (combatStatus) combatStatus.textContent = 'This melee weapon does not use ammunition.'; return; }
    if (magazine?.loaded >= magazine?.capacity) { if (combatStatus) combatStatus.textContent = 'Magazine is already full.'; return; }
    if (!(worldData?.selfInventory?.ammo > 0)) { if (combatStatus) combatStatus.textContent = 'No reserve ammunition. Pack or scavenge more ammo.'; return; }
    const shotgun = weaponId === 'pump_shotgun';
    reloadState = { weaponId, startedAt: performance.now(), shellStartedAt: performance.now(), capacity: magazine?.capacity || (shotgun ? 6 : 5), loaded: 0 };
    if (reloadWeaponButton) { reloadWeaponButton.disabled = true; reloadWeaponButton.textContent = shotgun ? 'Loading shells…' : 'Reloading rifle…'; }
    if (combatStatus) combatStatus.textContent = shotgun ? 'Reloading shotgun one shell at a time. Combat or movement can interrupt.' : 'Reloading marksman rifle. Combat or movement can interrupt.';
    sfx.reloadWeapon(shotgun ? 'shotgun' : 'marksman_rifle');
    reloadUiTimer = setInterval(() => {
      if (!reloadState) return;
      if (reloadWeaponButton) reloadWeaponButton.textContent = shotgun ? 'Loading shell ' + Math.min(reloadState.capacity, reloadState.loaded + 1) + '/' + reloadState.capacity + '…' : 'Reloading rifle ' + Math.min(99, Math.floor((performance.now() - reloadState.startedAt) / 2250 * 100)) + '%';
    }, 100);
    scheduleReloadStep(reloadState);
  }
  if (reloadWeaponButton) reloadWeaponButton.addEventListener('click', reloadWeapon);
  async function requestAimState(value) {
    const r = await homefrontFetch('/api/homefront/world/aim', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify({ aiming: value }) });
    const data = await r.json();
    if (!r.ok || data.error) throw new Error(data.message || data.error || 'aim_state_failed');
    return data;
  }
  if (aimWeaponButton) aimWeaponButton.addEventListener('click', async () => {
    if (aimWeaponButton.disabled || moving || reloadState || !token()) return;
    const desired = !aiming;
    moving = true; stopAutoFire();
    try {
      const data = await requestAimState(desired);
      updateWorld(data);
      aiming = desired;
      authoritativeAimStability = null;
      if (aiming) aimRecoveryUntil = Math.max(aimRecoveryUntil, performance.now());
      if (combatStatus) combatStatus.textContent = aiming ? 'Aiming: server-confirmed ADS is building. Marksman rifle steadies slowest; travel and sprinting disrupt precision.' : 'Weapon lowered. Sprinting and travel are available.';
    } catch (e) {
      if (combatStatus) combatStatus.textContent = e.message === 'aim_recovering_from_movement' ? 'Recovering from movement before aiming.' : 'Could not change aim stance: ' + e.message;
    } finally {
      moving = false;
      if (worldData) {
        const active = worldData.selfEncounter || worldData.encounter || null;
        const self = worldData.self;
        const distance = active && self ? Math.hypot(self.x-active.x,self.z-active.z) : Infinity;
        if (aimWeaponButton) aimWeaponButton.disabled = !self || !active || selectedCombatTargetId !== active.id || distance > (active.range || 0) || !!reloadState;
        if (autoFireButton) autoFireButton.disabled = !self || !active || selectedCombatTargetId !== active.id || active.defeated || active.hp <= 0 || distance > (active.range || 0);
      }
    }
  });
  if (sprintTravelButton) sprintTravelButton.addEventListener('click', () => {
    if (moving || reloadState) return;
    sprintTravel = !sprintTravel;
    sprintTravelButton.setAttribute('aria-pressed', String(sprintTravel));
    sprintTravelButton.textContent = sprintTravel ? 'Sprint travel: ON' : 'Sprint travel: OFF';
    if (combatStatus) combatStatus.textContent = sprintTravel ? 'Sprint enabled: longer travel steps cost extra stamina and delay weapon accuracy recovery.' : 'Sprint disabled: normal travel pace.';
  });
  function spawnEnvironmentImpact(state, previousState = null) {
    if (!state || !Number.isFinite(state.x) || !Number.isFinite(state.z)) return;
    const destroyed = state.stage === 'destroyed' || state.health <= 0 || state.collisionEnabled === false;
    const worsening = !previousState || state.health < previousState.health || state.stage !== previousState.stage;
    if (!worsening) return;
    const count = destroyed ? 18 : state.stage === 'critical' ? 12 : state.stage === 'damaged' ? 8 : 5;
    const originY = terrainElevation(state.x, state.z) + (destroyed ? 1.05 : 0.7);
    for (let i = 0; i < count; i++) {
      const spark = i % 4 === 0;
      const geometry = spark ? new THREE.SphereGeometry(0.055, 5, 4) : new THREE.BoxGeometry(0.12 + Math.random() * 0.12, 0.1 + Math.random() * 0.12, 0.12 + Math.random() * 0.12);
      const color = spark ? 0xffb35a : (i % 2 ? 0x81776a : 0x4f4942);
      const material = new THREE.MeshStandardMaterial({ color, emissive: spark ? 0x8b2b0d : 0x160f0a, emissiveIntensity: spark ? 0.8 : 0.08, transparent: true, opacity: 1, roughness: 0.95 });
      const piece = new THREE.Mesh(geometry, material);
      piece.position.set(state.x + (Math.random() - 0.5) * 1.1, originY + Math.random() * 0.7, state.z + (Math.random() - 0.5) * 1.1);
      piece.userData.life = (destroyed ? 1.25 : 0.65) + Math.random() * 0.45;
      piece.userData.vx = (Math.random() - 0.5) * (destroyed ? 5.2 : 3.2);
      piece.userData.vy = 1.1 + Math.random() * (destroyed ? 4.2 : 2.4);
      piece.userData.vz = (Math.random() - 0.5) * (destroyed ? 5.2 : 3.2);
      piece.userData.environmentDebris = true;
      piece.userData.blood = false;
      impactGroup.add(piece);
    }
  }
  async function damageSelectedEnvironment() {
    if (!selectedEnvironmentId || moving || !token()) return;
    const selected = (worldData?.world?.environmentStructures || []).find(item => item.id === selectedEnvironmentId);
    if (!selected || !worldData?.self || Math.hypot(worldData.self.x - selected.x, worldData.self.z - selected.z) > 8) {
      if (combatStatus) combatStatus.textContent = 'Move within 8 units of the selected structure before striking it.';
      return;
    }
    moving = true;
    if (damageEnvironmentButton) damageEnvironmentButton.disabled = true;
    try {
      const response = await homefrontFetch('/api/homefront/world/environment/damage', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify({ structureId: selectedEnvironmentId }) });
      const data = await response.json();
      if (!response.ok || data.error) throw new Error(data.message || data.error || 'environment_damage_failed');
      const previousState = selected;
      const state = data.environmentDamage;
      if (state) spawnEnvironmentImpact({ ...selected, ...state }, previousState);
      updateWorld(data);
      if (combatStatus) combatStatus.textContent = state ? (state.kind || 'Structure') + ' · ' + state.stage + ' · integrity ' + state.health + '/' + state.maxHealth : 'Structure damaged.';
    } catch (error) {
      if (combatStatus) combatStatus.textContent = error.message === 'environment_structure_out_of_range' ? 'Too far away. Move within 8 units to strike this structure.' : 'Could not damage structure: ' + error.message;
    } finally {
      moving = false;
      if (damageEnvironmentButton && worldData) {
        const selected = (worldData.world?.environmentStructures || []).find(item => item.id === selectedEnvironmentId);
        damageEnvironmentButton.disabled = !selected || !worldData.self || Math.hypot(worldData.self.x - selected.x, worldData.self.z - selected.z) > 8;
      }
    }
  }
  if (damageEnvironmentButton) damageEnvironmentButton.addEventListener('click', damageSelectedEnvironment);
  if (findInfectedButton) findInfectedButton.addEventListener('click', () => combatAction('encounter'));
  if (attackInfectedButton) attackInfectedButton.addEventListener('click', () => combatAction('attack'));
  const stopAutoFire = () => { autoFireHeld = false; if (autoFireTimer) clearTimeout(autoFireTimer); autoFireTimer = null; if (autoFireButton) autoFireButton.setAttribute('aria-pressed', 'false'); };
  const fireLoop = async () => {
    if (!autoFireHeld || moving) return;
    const active = worldData?.selfEncounter || worldData?.encounter || null;
    const self = worldData?.self || null;
    const distance = active && self ? Math.hypot(self.x - active.x, self.z - active.z) : Infinity;
    if (!active || active.defeated || active.hp <= 0 || selectedCombatTargetId !== active.id || distance > (active.range || 0)) { stopAutoFire(); if (combatStatus) combatStatus.textContent = 'Autofire stopped: target defeated, out of range, or no longer selected.'; return; }
    const fired = await combatAction('attack', selectedCombatTargetId);
    if (!autoFireHeld || fired === false) { stopAutoFire(); return; }
    const delay = WEAPON_DELAY[equippedWeaponId] || 1000;
    autoFireTimer = setTimeout(fireLoop, delay);
  };
  if (autoFireButton) {
    autoFireButton.addEventListener('pointerdown', event => { if (autoFireButton.disabled) return; event.preventDefault(); stopAutoFire(); try { autoFireButton.setPointerCapture(event.pointerId); } catch {} autoFireHeld = true; autoFireButton.setAttribute('aria-pressed', 'true'); fireLoop(); });
    for (const eventName of ['pointerup','pointercancel','lostpointercapture']) autoFireButton.addEventListener(eventName, stopAutoFire);
    window.addEventListener('pointerup', stopAutoFire);
    window.addEventListener('blur', stopAutoFire);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopAutoFire(); });
    autoFireButton.addEventListener('contextmenu', event => event.preventDefault());
  }
  let fireAtReticle;
  const groundHit = ground;
  // Taps arrive from the shared view controller on release, so a drag-to-look never travels.
  const onWorldTap = e => {
    if (e.button === 2 || cameraOrbiting || !worldData?.self || moving) return;
    if (wantsContinuous) {
      if (e.pointerType === 'mouse' && e.button === 0) fireAtReticle?.();
      return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = (e.clientX - rect.left) / rect.width * 2 - 1;
    pointer.y = -(e.clientY - rect.top) / rect.height * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const combatHits = raycaster.intersectObject(combatGroup, true);
    const combatHit = combatHits.find(hit => hit.object.userData?.combatHitbox);
    if (combatHit) {
      let target = combatHit.object;
      while (target && !target.userData?.encounterId) target = target.parent;
      if (target?.userData?.encounterId) {
        selectedCombatTargetId = target.userData.encounterId;
        const hit = combatHit.point;
        selectedCombatAimPoint = { x: hit.x, y: hit.y, z: hit.z };
        const active = worldData?.selfEncounter || worldData?.encounter || null;
        if (combatStatus) combatStatus.textContent = active?.id === selectedCombatTargetId
          ? 'Target locked: ' + (active.enemy || 'infected') + ' · aim point set. Hold autofire to engage.'
          : 'Target selected, but only your active encounter can be attacked right now.';
        updateWorld(worldData);
        return;
      }
    }
    const explorerHits = raycaster.intersectObject(playerGroup, true);
    for (const hit of explorerHits) {
      let node = hit.object; while (node && !node.userData?.explorerKey) node = node.parent;
      if (node?.userData?.pvpTarget) { pvpTargetId = node.userData.explorerKey; pvpButton.hidden = false; if (combatStatus) combatStatus.textContent = 'Survivor targeted · PvP is on out here. Party members can’t be hurt.'; return; }
    }
    const interiorHits = raycaster.intersectObjects([...interiorSetPieces.values()].filter(group => group.visible && group.parent?.visible), true);
    if (interiorHits.length) {
      // Floor panels can be closer to the camera than a switch or door:
      // scan the hit list for an actual authored interactive target.
      let target = null;
      for (const hit of interiorHits) {
        let node = hit.object;
        while (node && !node.userData?.interiorTarget) node = node.parent;
        if (node?.userData?.interiorTarget) { target = node.userData.interiorTarget; break; }
        // Ignore noninteractive floor/debris hits, but never select an object
        // behind a physically opaque wall or another closed door.
        if (hit.object.userData?.interiorCameraOccluder) break;
      }
      if (target) {
        if (!interiorState) {
          const landmark = LANDMARKS.find(item => item.id === target.landmarkId);
          const distance = landmark && worldData?.self ? Math.hypot(worldData.self.x - landmark.x, worldData.self.z - landmark.z) : Infinity;
          if (distance <= 12) { enterInterior(target.landmarkId); setInteriorStatus('Interior opened. Select the object or doorway again to interact.'); }
          else setInteriorStatus('Move close to the landmark and use its Enter button before interacting with the rooms.');
          return;
        }
        if (interiorState.landmarkId !== target.landmarkId) { setInteriorStatus('Leave the current building before entering another interior.'); return; }
        if (target.kind === 'door') void interactInteriorDoor(target.doorId);
        else if (target.kind === 'action') void performInteriorAction(target.actionId);
        return;
      }
    }
    if (!interiorState) {
      // The outside mesh remains clickable even though interior room meshes
      // are culled. A nearby facade uses the exact existing authenticated
      // interior/enter route; it cannot create a client-side private room.
      const facadeHits = raycaster.intersectObjects(
        [...landmarkSetPieces.values()].filter(root =>
          root.visible && root.parent?.visible &&
          interiorForLandmark(root.userData?.interactionPointId)), true
      );
      for (const hit of facadeHits) {
        let node = hit.object;
        while (node && !node.userData?.interactionPointId) node = node.parent;
        const id = node?.userData?.interactionPointId;
        const landmark = LANDMARKS.find(point => point.id === id);
        if (landmark && Math.hypot(worldData.self.x - landmark.x, worldData.self.z - landmark.z) <= 12) {
          enterInterior(id);
          return;
        }
      }
    }
    const environmentHits = raycaster.intersectObjects([...environmentVisuals.values()].filter(group => group.visible && group.parent?.visible), true);
    if (environmentHits.length) {
      let target = environmentHits[0].object;
      while (target && !target.userData?.environmentId) target = target.parent;
      if (target?.userData?.environmentId) {
        selectedEnvironmentId = target.userData.environmentId;
        const state = (worldData.world?.environmentStructures || []).find(item => item.id === selectedEnvironmentId);
        const distance = state ? Math.hypot(worldData.self.x - state.x, worldData.self.z - state.z) : Infinity;
        if (combatStatus) combatStatus.textContent = state ? state.kind + ' selected · ' + state.stage + ' · ' + Math.ceil(distance) + ' units away.' : 'Structure selected. Move closer to interact.';
        updateWorld(worldData);
        return;
      }
    }
    const lootHits = raycaster.intersectObject(lootGroup, true);
    if (lootHits.length) {
      let target = lootHits[0].object;
      while (target && !target.userData?.lootNodeId) target = target.parent;
      if (target?.userData?.lootNodeId) {
        selectedLootId = target.userData.lootNodeId;
        const node = (worldData.world?.lootNodes || []).find(n=>n.id===selectedLootId);
        if (lootStatus) lootStatus.textContent = node ? node.label + ' selected. ' + (node.available ? 'Check distance, then search it.' : 'This container is empty for now.') : 'Supply node unavailable.';
        updateWorld(worldData);
        return;
      }
    }
    if (worldData.party && !worldData.party.leader) return;
    const hits = raycaster.intersectObject(groundHit, false);
    if (!hits.length) return;
    moveTo(Math.max(-100, Math.min(100, hits[0].point.x)), Math.max(-100, Math.min(100, hits[0].point.z)));
  };
  async function moveTo(x, z) {
    if (wantsContinuous) return false;
    if (reloadState) cancelReload('Reload interrupted by movement.');
    aiming = false;
    if (aimWeaponButton) { aimWeaponButton.setAttribute('aria-pressed', 'false'); aimWeaponButton.textContent = 'Aim weapon'; }
    aimRecoveryUntil = performance.now() + (sprintTravel ? 1800 : 900);
    lastTravelAt = performance.now();
    moving = true; if (status) status.textContent = 'Moving through the shared Graveyard…';
    try {
      if (sprintTravel && worldData?.selfWeaponHandling?.aiming) {
        const lowered = await requestAimState(false);
        updateWorld(lowered);
        aiming = false;
      }
      const r = await homefrontFetch('/api/homefront/world/move', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify({ x, z, sprint: sprintTravel }) });
      const data = await r.json();
      if (!r.ok || data.error) throw new Error(data.message || data.error || 'movement_rejected');
      updateWorld(data);
      return true;
    } catch (e) {
      if (status) status.textContent = e.message === 'party_leader_controls_movement' ? 'Your party leader controls group movement.' : e.message === 'movement_too_far' ? 'That destination is too far away. Click closer; movement is server-limited.' : 'Movement failed: ' + e.message;
      return false;
    } finally { moving = false; }
  }
  const resize = () => { const w = Math.max(1, host.clientWidth), h = Math.max(260, host.clientHeight); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(host);
  resize();
  // Exploration remains third-person; overhead views are reserved for base construction.
  let cameraYawOffset = 0;
  let cameraPitchOffset = 0;
  let cameraDistance = 6.2;
  let cameraOrbiting = false;
  let cameraPointerId = null;
  renderer.domElement.addEventListener('contextmenu', event => event.preventDefault());
  renderer.domElement.addEventListener('pointerdown', event => {
    if (event.button !== 2 || masterView !== 'third-person') return;
    if (wantsContinuous) return; // Preview uses the shared mouse/touch look direction.
    cameraOrbiting = true; cameraPointerId = event.pointerId;
    try { renderer.domElement.setPointerCapture(event.pointerId); } catch {}
    event.preventDefault();
  });
  renderer.domElement.addEventListener('pointermove', event => {
    if (!cameraOrbiting || event.pointerId !== cameraPointerId) return;
    cameraYawOffset += event.movementX * 0.006;
    cameraPitchOffset = Math.max(-0.25, Math.min(0.45, cameraPitchOffset - event.movementY * 0.004));
  });
  const stopCameraOrbit = event => {
    if (!cameraOrbiting || (event && event.pointerId !== cameraPointerId)) return;
    cameraOrbiting = false; cameraPointerId = null;
  };
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) renderer.domElement.addEventListener(eventName, stopCameraOrbit);
  window.addEventListener('blur', () => stopCameraOrbit());
  renderer.domElement.addEventListener('wheel', event => {
    if (masterView !== 'third-person') return;
    cameraDistance = Math.max(3.5, Math.min(10.5, cameraDistance + Math.sign(event.deltaY) * 0.65));
    event.preventDefault();
  }, { passive: false });
  // Exploration stays third-person. Overhead views belong to base construction UI,
  // not a hotkey that can pull the player out of the world during combat.
  const masterView = 'third-person';
  // Third-/first-person toggle (V or the on-canvas button), touch joystick + drag-to-look, pinch zoom.
  const view = attachViewControls(host, {
    onTap: onWorldTap, wheel: false, rightDrag: wantsContinuous,
    canCrouch: wantsContinuous ? () => !!worldData?.self && continuousInput.enabled &&
      !(worldData.party && !worldData.party.leader) : null
  });

  // The direct-walk preview uses the camera to aim, with no separate target-selection step.
  let updateWeaponOverlay;
  if (wantsContinuous) {
    const reticle = document.createElement('span');
    reticle.setAttribute('aria-hidden', 'true');
    reticle.textContent = '+';
    reticle.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:white;text-shadow:0 1px 4px black;font:24px system-ui;pointer-events:none;z-index:4';
    host.append(reticle);
    reticle.hidden = true;

    const fire = document.createElement('button');
    fire.type = 'button';
    fire.textContent = 'Fire';
    fire.style.cssText = 'position:absolute;right:12px;bottom:144px;width:68px;height:64px;z-index:6;touch-action:manipulation';
    fire.hidden = true;
    const fieldReload = document.createElement('button');
    fieldReload.type = 'button';
    fieldReload.textContent = 'Reload';
    fieldReload.style.cssText = 'position:absolute;right:12px;bottom:216px;width:68px;height:44px;z-index:6;touch-action:manipulation';
    fieldReload.hidden = true;
    fieldReload.addEventListener('pointerdown', event => event.stopPropagation());
    fieldReload.addEventListener('click', reloadWeapon);
    host.append(fieldReload);
    const unavailable = document.createElement('div');
    unavailable.className = 'hf-movement-status';
    unavailable.setAttribute('role', 'status');
    unavailable.style.cssText = 'position:absolute;top:12px;left:50%;transform:translateX(-50%);max-width:70%;padding:8px 12px;background:#1b120de8;color:white;text-align:center;z-index:5;pointer-events:none';
    unavailable.textContent = 'Direct walking is unavailable on this connection.';
    unavailable.hidden = true;
    host.append(unavailable);
    updateWeaponOverlay = () => {
      const hideUnavailable = !worldData?.self || (continuousInput.enabled&&!continuousInput.recovering) || !!worldData?.selfVehicle;
      unavailable.textContent=continuousInput.recovering?'Reconnecting movement…':'Direct walking is unavailable on this connection.';
      if (unavailable.hidden !== hideUnavailable) unavailable.hidden = hideUnavailable;
      const hidden = !worldData?.self || !continuousInput.enabled || !!worldData?.selfVehicle;
      if (reticle.hidden !== hidden) reticle.hidden = hidden;
      if (coarsePointer && fire.hidden !== hidden) fire.hidden = hidden;
      if (coarsePointer) {
        const magazine = worldData?.selfWeaponMagazine;
        const canReload = magazine?.weaponId === 'pump_shotgun' || magazine?.weaponId === 'marksman_rifle';
        const hideReload = hidden || !canReload;
        if (fieldReload.hidden !== hideReload) fieldReload.hidden = hideReload;
        const reloadDisabled = !!reloadState || moving || !canReload ||
          magazine.loaded >= magazine.capacity || !(worldData?.selfInventory?.ammo > 0);
        if (fieldReload.disabled !== reloadDisabled) fieldReload.disabled = reloadDisabled;
        const fireLabel = magazine?.capacity > 0 ? 'Fire · ' + magazine.loaded : 'Attack';
        if (fire.textContent !== fireLabel) fire.textContent = fireLabel;
      }
    };
    host.append(fire);

    fireAtReticle = () => {
      const self = worldData?.self;
      if (!view.visible || !self || !token() || moving || !continuousInput.enabled ||
          document.querySelector('.hf-sheet:not([hidden]), .homefront-modal:not([hidden])')) return;

      pointer.set(0, 0);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(combatGroup, true)
        .find(entry => entry.object.userData?.combatHitbox);
      let target = hit?.object;
      while (target && !target.userData?.encounterId) target = target.parent;
      const active = combatEncounterFor(target?.userData.encounterId);

      const walls = interiorCameraOccluders.get(interiorState?.landmarkId) || [];
      const obstruction = raycaster.intersectObjects(walls.filter(wall => wall.visible), false)[0];
      if (!hit || !active || active.defeated || active.hp <= 0 ||
          target?.userData.parentEncounterId !== active.id ||
          Math.hypot(self.x - target.position.x, self.z - target.position.z) > (active.range || 0) ||
          (obstruction && obstruction.distance < hit.distance)) {
        const distance = Math.min(24, obstruction?.distance ?? Infinity, hit?.distance ?? Infinity);
        const missPoint = raycaster.ray.at(distance, new THREE.Vector3());
        void combatAction('attack', null, missPoint);
        return;
      }

      selectedCombatTargetId = target.userData.encounterId;
      selectedCombatAimPoint = { x: hit.point.x, y: Math.max(0.05, Math.min(2.7, hit.point.y - target.position.y)), z: hit.point.z };
      void combatAction('attack', selectedCombatTargetId);
    };

    fire.addEventListener('pointerdown', event => event.stopPropagation());
    fire.addEventListener('click', fireAtReticle);
    window.addEventListener('keydown', event => {
      if (event.code !== 'KeyR' || event.repeat || event.defaultPrevented ||
          event.altKey || event.ctrlKey || event.metaKey ||
          event.target?.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(event.target?.tagName || '') ||
          !view.visible || !worldData?.self || !continuousInput.enabled ||
          document.querySelector('.hf-sheet:not([hidden]), .homefront-modal:not([hidden])')) return;
      event.preventDefault();
      void reloadWeapon();
    });
  }

  // Vehicle transport is part of the same world, not a separate game or map.
  // Every rover action goes to the authenticated server. Touch controls are
  // displayed only for the driver and have no independent collision authority.
  async function roverRequest(action,payload={}){
    if(!worldData?.vehicleEnabled||!token())throw Error('homefront_vehicles_unavailable');
    const response=await homefrontFetch('/api/homefront/world/vehicle/'+action,{
      method:'POST',headers:{authorization:'Bearer '+token(),'content-type':'application/json'},
      body:JSON.stringify(payload)
    });
    const data=await response.json();
    if(!response.ok||data.error)throw Error(data.error||'vehicle_action_failed');
    return data;
  }
  async function roverAction(action){
    if(moving)return;
    moving=true;
    try{
      const data=await roverRequest(action);
      updateWorld(data);
      const v=data.vehicle;
      showFieldToast(({
        build:'Scrap rover assembled · 24 scrap, 12 wood.',
        board:'Rover ready · WASD or touch arrows to drive.',
        dismount:'Rover parked · return when you need it.',
        charge:'Recharged rover battery with 2 scrap.'
      })[action]||'Rover ready');
      if(v)roverUI.sync();
    }catch(error){showFieldToast(error?.message==='vehicle_exit_blocked'
      ?'Exit blocked. Clear the area or move the rover.'
      :'Rover: '+String(error?.message||error));}
    finally{moving=false;}
  }
  const roverUI=createRoverControls({
    host,getSnapshot:()=>worldData,visible:()=>view.visible&&
      !document.querySelector('.hf-sheet:not([hidden]), .homefront-modal:not([hidden])'),
    send:roverRequest,
    onResync:async()=>{
      if(!token())throw Error('sign_in_with_xaman');
      const response=await homefrontFetch('/api/homefront/world',{
        headers:{authorization:'Bearer '+token()}
      });
      const fresh=await response.json();
      if(!response.ok||fresh.error)throw Error(fresh.error||'vehicle_resync_failed');
      updateWorld(fresh);
      return fresh;
    },
    onSnapshot:data=>{
      if(!worldData||!data.vehicle)return;
      const previous=worldData.world?.vehicles||[];
      const cars=previous.map(v=>v.id===data.vehicle.id?{...v,...data.vehicle}:v);
      const last=worldData.self;
      roverLastPower=data.vehicleResult?.blocked?0.12:
        Math.hypot(data.self.x-last.x,data.self.z-last.z)>0.035?0.78:0.22;
      roverLastDriveAt=performance.now();
      worldData={...worldData,
        self:{...worldData.self,x:data.self.x,z:data.self.z},
        selfVehicle:{...worldData.selfVehicle,...data.selfVehicle},
        world:{...worldData.world,vehicles:cars}};
      syncRoverMeshes(cars);
      continuousInput.disable('rover_occupied');
    },
    onError:message=>{if(message)showFieldToast(message);}
  });
  window.addEventListener('keydown',event=>{
    if(event.code==='KeyB'&&!event.repeat&&view.visible&&!worldData?.selfVehicle&&
       worldData?.vehicleEnabled&&!(worldData.world?.vehicles||[]).some(v=>v.mine)&&
       refugeReturnDistance()<=7&&
       !/INPUT|TEXTAREA|SELECT/.test(event.target?.tagName||'')){
      event.preventDefault();void roverAction('build');
    }
    if(event.code==='KeyC'&&!event.repeat&&view.visible&&!worldData?.selfVehicle&&
       !/INPUT|TEXTAREA|SELECT/.test(event.target?.tagName||'')){
      if(canRechargeRover()){
        event.preventDefault();void roverAction('charge');
      }
    }
  });
  // In-world contextual interaction (keyboard E / one mobile tap). The real
  // server-authenticated buttons remain the only way gameplay actions execute.
  // Never add a second loot, combat, or permission path here.
  const contextPrompt = document.createElement('button');
  contextPrompt.type = 'button';
  contextPrompt.className = 'hf-context-action';
  contextPrompt.id = 'homefrontContextAction';
  contextPrompt.hidden = true;
  contextPrompt.setAttribute('aria-label', 'Nearby world interaction');
  contextPrompt.style.cssText = 'position:absolute;left:50%;bottom:125px;transform:translateX(-50%);z-index:7;max-width:min(70%,350px);min-height:44px;padding:8px 16px;border:1px solid #efb77e;border-radius:12px;background:#1b120de8;color:#ffe4c5;box-shadow:0 4px 20px #000b;font:700 13px system-ui;cursor:pointer;touch-action:manipulation';
  if (wantsContinuous && coarsePointer) {
    contextPrompt.style.maxWidth = 'calc(100% - 176px)';
    renderer.domElement.style.touchAction = 'none';
  }
  host.append(contextPrompt);
  const rechargePrompt=document.createElement('button');
  rechargePrompt.type='button';
  rechargePrompt.id='homefrontRoverRecharge';
  rechargePrompt.hidden=true;
  rechargePrompt.style.cssText=contextPrompt.style.cssText+';bottom:180px';
  rechargePrompt.textContent='Recharge rover · 2 scrap / +25%';
  rechargePrompt.addEventListener('pointerdown',event=>event.stopPropagation());
  rechargePrompt.addEventListener('click',()=>{if(canRechargeRover())void roverAction('charge');});
  host.append(rechargePrompt);
  function canRechargeRover(){
    const self=worldData?.self,gate=worldData?.refugeReturn;
    const rover=(worldData?.world?.vehicles||[]).find(v=>v.mine);
    return !!(worldData?.vehicleEnabled&&self&&gate&&rover&&view.visible&&!document.hidden&&token()&&
      !moving&&!interiorState&&!worldData.selfVehicle&&!rover.occupied&&rover.charge<99.9&&
      Math.hypot(self.x-rover.x,self.z-rover.z)<=3.5&&
      Math.hypot(gate.x-rover.x,gate.z-rover.z)<=10);
  }
  const contextControls = {
    enter: enterInteriorButton, loot: lootActionButton, damage: damageEnvironmentButton
  };
  let shownContext = null;
  function refugeReturnDistance() {
    const anchor = worldData?.refugeReturn;
    const self = worldData?.self;
    if (!self || !anchor || interiorState || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.z)) return Infinity;
    return Math.hypot(self.x - anchor.x, self.z - anchor.z);
  }
  function updateRefugeReturnMarker() {
    const distance = refugeReturnDistance();
    refugeReturnMarker.visible = distance > 3 && distance <= 36;
    if (!refugeReturnMarker.visible) return;
    const { x, z } = worldData.refugeReturn;
    refugeReturnMarker.position.set(x, terrainElevation(x, z), z);
  }
  function availableContext() {
    if (!worldData?.self || !view.visible || moving || !token()) return null;
    if(worldData.vehicleEnabled && worldData.selfVehicle)
      return {id:'rover-dismount',label:'Park rover · E'};
    // Native exploration controls use only authored, server-authenticated rooms.
    // Show a target after walking within real reach; do not teleport, auto-loot,
    // or unlock doors based on client data.
    if (interiorState) {
      const roomBlueprint = interiorForLandmark(interiorState.landmarkId);
      const roomAnchor = LANDMARKS.find(point => point.id === interiorState.landmarkId);
      if (wantsContinuous && roomBlueprint?.entryRoom === interiorState.roomId && roomAnchor) {
        const entry = interiorRoom(roomBlueprint, roomBlueprint.entryRoom);
        const exitX = roomAnchor.x + entry.x;
        const exitZ = roomAnchor.z + entry.z + entry.depth / 2;
        if (Math.hypot(worldData.self.x - exitX, worldData.self.z - exitZ) <= 1.4) {
          return { id: 'leave-interior', label: 'Step outside' };
        }
      }
      const roomTarget = nearestInteriorInteraction(roomBlueprint, interiorState, roomAnchor, worldData.self);
      return roomTarget ? homefrontContextAction({ roomTarget }) : null;
    }
    if (wantsContinuous) {
      for (const interior of INTERIORS) {
        const landmark = LANDMARKS.find(point => point.id === interior.landmarkId);
        const entry = interiorRoom(interior, interior.entryRoom);
        if (!landmark || !entry) continue;
        const x = landmark.x + entry.x, z = landmark.z + entry.z + entry.depth / 2;
        if (Math.hypot(worldData.self.x - x, worldData.self.z - z) <= 3) {
          return { id: 'enter-doorway', targetId: interior.landmarkId, label: 'Enter ' + interior.title };
        }
      }
    }
    if(worldData.vehicleEnabled&&!interiorState){
      const ownRover=(worldData.world?.vehicles||[]).find(v=>v.mine);
      if(ownRover&&Math.hypot(worldData.self.x-ownRover.x,worldData.self.z-ownRover.z)<=3.5)
        return {id:'rover-board',label:'Board scrap rover · charge '+Math.round(ownRover.charge)+'%'};
      if(!ownRover&&refugeReturnDistance()>3&&refugeReturnDistance()<=6)
        return {id:'rover-build',label:'Assemble scrap rover · 24 scrap + 12 wood'};
    }
    if (refugeReturnDistance() <= 3) return { id: 'return-refuge', label: 'Return to refuge' };
    if(!interiorState&&wantsContinuous){
      const survivor=closestStrandedSurvivor(worldData.world,worldData.self,Date.now());
      const interaction=survivorInteraction(survivor);
      if(interaction)return interaction;
    }
    if (continuousInput.enabled) {
      const self = worldData.self;
      let nearest = null, nearestDistance = 9;
      for (const node of worldData.world?.lootNodes || []) {
        const distance = Math.hypot(self.x - node.x, self.z - node.z);
        if (node.available && distance <= nearestDistance) {
          nearest = node;
          nearestDistance = distance;
        }
      }
      if (nearest) return { id: 'nearby-loot', targetId: nearest.id, label: 'Search ' + nearest.label };
    }
    const loot = (worldData.world?.lootNodes || []).find(node => node.id === selectedLootId);
    const environment = (worldData.world?.environmentStructures || [])
      .find(item => item.id === selectedEnvironmentId);
    const enterTitle = selectedInteriorLandmarkId
      ? (enterInteriorButton?.textContent || '').replace(/^Enter\\s+/, '') : '';
    return homefrontContextAction({
      canEnter: !wantsContinuous && !!selectedInteriorLandmarkId && !!enterInteriorButton &&
        !enterInteriorButton.hidden && !enterInteriorButton.disabled,
      enterTitle,
      canLoot: !!selectedLootId && !!lootActionButton && !lootActionButton.hidden &&
        !lootActionButton.disabled,
      lootLabel: loot?.label || '',
      canDamage: !!selectedEnvironmentId && !!damageEnvironmentButton &&
        !damageEnvironmentButton.hidden && !damageEnvironmentButton.disabled,
      environmentLabel: environment?.label || ''
    });
  }
  function renderContextAction() {
    rechargePrompt.hidden=!canRechargeRover();
    const raw = availableContext();
    // Keep the already-reached doorway tappable during a brief in-flight
    // movement acknowledgment. Any actual entry still rechecks current reach
    // after movement settles, and goes through server-side doorway validation.
    const next = raw || (moving && shownContext?.id === 'enter-doorway' &&
      view.visible && token() ? shownContext : null);
    if (next?.id === shownContext?.id && next?.label === shownContext?.label &&
        next?.targetId === shownContext?.targetId) return;
    shownContext = next;
    contextPrompt.hidden = !next;
    if (next) {
      contextPrompt.textContent = (LITE_AVATARS ? '' : 'E · ') + next.label;
      contextPrompt.setAttribute('aria-label', next.label);
    }
  }
  function activateContextAction() {
    const tapped = shownContext;
    // A touch may land between movement acknowledgement and prompt refresh.
    // Preserve this one explicit doorway tap, but refuse it if the player has
    // walked away, the menu opened or the server is still busy after 1.5s.
    if (tapped?.id === 'enter-doorway' && moving) {
      queueDoorwayTap({
        intent:tapped, isBusy:()=>moving,
        current:()=>availableContext(),
        commit:landmarkId=>enterInterior(landmarkId)
      });
      return;
    }
    const current = availableContext();
    if (!current || current.id !== shownContext?.id || current.targetId !== shownContext?.targetId) return;
    if(current.id==='rover-build'){void roverAction('build');return;}
    if(current.id==='rover-board'){void roverAction('board');return;}
    if(current.id==='rover-dismount'){void roverAction('dismount');return;}
    if(current.id==='rescue-survivor'){
      moving=true;
      void (async()=>{
        try{
          const response=await homefrontFetch('/api/homefront/world/rescue',{
            method:'POST',headers:{authorization:'Bearer '+token(),'content-type':'application/json'},
            body:JSON.stringify({pointId:current.targetId,difficulty:'standard'})
          });
          const data=await response.json();
          if(!response.ok||data.error)throw Error(data.error||'rescue_failed');
          updateWorld(data);
          showFieldToast('Survivor rescued · '+(data.encounter?.survivor?.name||'New survivor')+
            ' is heading toward the refuge. Your supplies have been consumed.');
        }catch(error){
          const message=({rescue_path_blocked:'Move around the cover to reach the survivor.',
            too_far_from_rescue:'Move closer to the survivor.',
            exit_vehicle_before_rescue:'Park and leave the rover before helping.',
            leave_building_before_rescue:'Step outside to reach the survivor.',
            field_supplies_required:'Carry 2 food and 1 ammo to help this survivor.',
            rescue_unavailable:'Another survivor has already helped here.'})[error.message];
          showFieldToast(message||'Survivor: '+String(error.message||error));
        }
        finally{moving=false;}
      })();
      return;
    }
    if (current.id === 'return-refuge') {
      host.dispatchEvent(new CustomEvent('homefront:return-to-refuge'));
      return;
    }
    if (current.id === 'enter-doorway') {
      enterInterior(current.targetId);
      return;
    }
    if (current.id === 'leave-interior') {
      void postInteriorAction('leave', { doorway: true });
      return;
    }
    if (current.id === 'nearby-loot') {
      selectedLootId = current.targetId;
      void collectSelectedLoot();
      return;
    }
    if (current.id === 'interior-action') {
      void performInteriorAction(current.targetId);
      return;
    }
    if (current.id === 'interior-door') {
      void interactInteriorDoor(current.targetId);
      return;
    }
    const button = homefrontActionTarget(current, contextControls);
    if (button) button.click();
  }
  contextPrompt.addEventListener('pointerdown', event => event.stopPropagation());
  contextPrompt.addEventListener('click', event => { event.stopPropagation(); activateContextAction(); });
  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyE' || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        !view.visible || !shownContext || event.target?.isContentEditable ||
        /INPUT|TEXTAREA|SELECT/.test(event.target?.tagName || '') ||
        document.querySelector('.hf-sheet:not([hidden]), .homefront-modal:not([hidden])')) return;
    event.preventDefault();
    activateContextAction();
  });

  const lookTarget = new THREE.Vector3();
  let cameraInitialized = false;
  let lastStickMoveAt = 0;
  let lastFrame = performance.now();
  let fieldWind = null, fieldCreek = null, lastFoot = null, stepDistance = 0, lastAmbientAt = -Infinity;
  let activeCueId = null, cueSince = 0;
  const nextCueAt = new Map();
  function stopFieldAudio() {
    fieldWind?.stop();
    fieldWind = null;
    fieldCreek?.stop();
    fieldCreek = null;
    lastFoot = null;
    stepDistance = 0;
    lastAmbientAt = -Infinity;
    activeCueId = null;
    nextCueAt.clear();
  }
  function updateFieldAudio(point, sprint, crouched, now) {
    if (!zombieAudioStarted || !point || !inPineCrossing(point.x, point.z, 4)) {
      if (fieldWind || lastFoot) stopFieldAudio();
      return;
    }
    fieldWind ||= sfx.fieldWind();
    if (now - lastAmbientAt >= 125) {
      const cue = pineAmbienceAt(point.x, point.z, interiorState?.landmarkId);
      const shelter = interiorState ? 0.08 : cue?.kind === 'canopy' ? 0.73 : 1;
      const gust = 0.17 + 0.05 * Math.sin(now / 3900) + 0.028 * Math.sin(now / 1450);
      fieldWind?.set(gust * shelter);
      const creek = nearestPineCreek(point.x, point.z);
      const proximity = Math.max(0, 1 - creek.distance / 16);
      if (proximity > 0 && !interiorState) fieldCreek ||= sfx.fieldCreek();
      const level = interiorState ? 0 : proximity ** 2 * (0.32 + 0.045 * Math.sin(now / 740));
      fieldCreek?.set(level, creek.x, terrainElevation(creek.x, creek.z), creek.z);
      const cueId = cue?.id ?? null;
      if (activeCueId !== cueId) {
        activeCueId = cueId;
        cueSince = now;
      }
      if (cue && now - cueSince >= 1400 && now >= (nextCueAt.get(cueId) ?? 0) &&
          sfx.fieldCue(cue.kind, cue.x, terrainElevation(cue.x, cue.z) + cue.height, cue.z)) {
        nextCueAt.set(cueId, now + 9000 + Math.random() * 7000);
      }
      lastAmbientAt = now;
    }
    const step = lastFoot ? Math.hypot(point.x - lastFoot.x, point.z - lastFoot.z) : 0;
    lastFoot = { x: point.x, z: point.z };
    if (step > 0.85) { stepDistance = 0; return; }
    if (step < 0.008) return;
    stepDistance += step;
    if (stepDistance >= (sprint ? 2.15 : crouched ? 1.4 : 1.8)) {
      stepDistance = 0;
      sfx.fieldStep(interiorState ? 'wood' : pineSurfaceAt(point.x, point.z), sprint, crouched);
    }
  }
  let sceneWasVisible = true;
  function poseFieldWalker(explorer, movingAvatar, crouched, now, dt) {
    const { walker, isLocalPlayer } = explorer.userData;
    if (!walker) return;
    const desired = crouched ? 1 : 0;
    const current = explorer.userData.crouchBlend || 0;
    const blend = current + (desired - current) * (1 - Math.exp(-11 * dt));
    explorer.userData.crouchBlend = blend;
    explorer.scale.y = 1 - 0.23 * blend;
    // Measured ground speed (dt-smoothed) so the Gas Mask Guy steps by distance, not a fixed rate.
    const last = explorer.userData.lastStep || (explorer.userData.lastStep = { x: explorer.position.x, z: explorer.position.z, v: 0 });
    const raw = dt > 0 ? Math.hypot(explorer.position.x - last.x, explorer.position.z - last.z) / dt : 0;
    last.x = explorer.position.x; last.z = explorer.position.z;
    if (raw < 60) last.v += (raw - last.v) * (1 - Math.exp(-dt * 10));
    const amp = movingAvatar ? 1 - 0.4 * blend : 0;
    const ph = WP.on ? WP.advance(explorer.userData.gaitPhase || (explorer.userData.gaitPhase = { ph: 0 }), movingAvatar && raw < 60 ? raw * dt : 0, dt, amp, explorer.scale.x) : now * (crouched ? 0.008 : 0.012);
    poseWalker(walker, ph, amp, now / 1000, isLocalPlayer && !!view.running?.(), movingAvatar ? last.v : 0, isLocalPlayer && localJump.y > 0.08);
    if (walker.userData.torso) walker.userData.torso.rotation.x -= 0.22 * blend;
    if (isLocalPlayer) {
      const jump = view.takeJump();
      stepVertical(localJump, dt, 0, jump && !crouched, EXPLORER_SCALE);
      walker.position.y = localJump.y;
    }
    communityArt.animateExplorer(explorer,movingAvatar,dt,isLocalPlayer?localJump.y:0, isLocalPlayer&&!!view.running?.());
  }
  const tick = () => { const now = performance.now(), dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
    // Keep server polling authoritative, but do no world animation or scenery
    // work while at the refuge or in a hidden tab. Reset the frame clock above
    // so returning never applies a large catch-up animation step.
    if (!view.visible || document.hidden) {
      releaseMovementControls(view);
      view.resetCrouch?.();
      view.jumpQueued = false;
      if (sceneWasVisible) {
        stopAutoFire();
        if (reloadState) cancelReload('Reload interrupted on leaving the field view.');
        if (zombieAudioActive) { zombieAudio.stop(); zombieAudioActive = false; }
        stopFieldAudio();
        stopRoverMotor();
        tracerPool.update(1);
        infectedRenderer.clear();
        cameraInitialized = false;
        sceneWasVisible = false;
      }
      // A pending movement acknowledgement may delay the release command.
      // Retry the neutral step until the existing transport can send it.
      if (worldData?.self) continuousInput.step({ x: 0, z: 0 }, false, now, 0);
      requestAnimationFrame(tick);
      return;
    }
    sceneWasVisible = true;
    if(worldData?.selfVehicle){
      roverMotorBed ||= sfx.roverMotor();
      if(roverMotorBed&&now-roverLastMotorUpdateAt>120){
        roverLastMotorUpdateAt=now;
        roverMotorBed.set(now-roverLastDriveAt<350?roverLastPower:0.12);
      }
    }else stopRoverMotor();
    view.refreshCrouch?.();
    updatePineScenery(dt);
    tracerPool.update(dt);
    if(wantsContinuous&&worldData?.self&&!worldData.selfVehicle&&!interiorState){
      // Three hand-authored survivors breathe, scan for infected and turn
      // toward an approaching player. Geometry is cached by the world view.
      // This is PRESENTATION, not independent NPC movement authority.
      for(const marker of markerObjects.values()){
        const npc=marker.userData?.rescueActor;
        if(!npc)continue;
        const worldX=marker.position.x+npc.position.x,worldZ=marker.position.z+npc.position.z;
        const dx=worldData.self.x-worldX,dz=worldData.self.z-worldZ;
        if(Math.hypot(dx,dz)<12){
          const facing=Math.atan2(dx,dz);
          npc.rotation.y+=Math.atan2(Math.sin(facing-npc.rotation.y),Math.cos(facing-npc.rotation.y))*Math.min(1,dt*2.2);
        }else npc.rotation.y=-Math.PI/4+Math.sin(now*0.00025+worldX)*0.25;
        npc.position.y=Math.sin(now*0.002+worldX)*0.025;
        npc.userData.defaultAvatar?.update(dt,'idle',0);   // folk body breathes through its Idle clip
      }
      if(now-lastSurvivorCheckAt>=600){
        lastSurvivorCheckAt=now;
        const scene=closestStrandedSurvivor(worldData.world,worldData.self,Date.now());
        const stamp=Date.now();
        const cue=survivorApproachCue(scene,survivorCueAt.get(scene?.id),stamp);
        if(cue&&stamp-survivorCueGlobalAt>16000){
          survivorCueAt.set(cue.id,cue.at);survivorCueGlobalAt=stamp;
          showFieldToast(cue.message);
        }
      }
    }
    if (!eventToast.hidden && now > eventToastUntil) eventToast.hidden = true;
    if (now - lastAmbientUpdateAt >= AMBIENT_UPDATE_MS) {
      lastAmbientUpdateAt = now;
      ambientTarget = atmosphereAt({
        player: worldData?.self, serverDistrict: worldData?.self?.district,
        interior: interiorState, timeMs: Date.now()
      });
      ambientFogColor.setHex(ambientTarget.fogColor);
      ambientSkyColor.setHex(ambientTarget.skyColor);
    }
    const ambientBlend = 1 - Math.exp(-dt * 1.3);
    scene.fog.density += (ambientTarget.fogDensity - scene.fog.density) * ambientBlend;
    scene.fog.color.lerp(ambientFogColor,ambientBlend);
    scene.background.lerp(ambientSkyColor,ambientBlend);
    ashMotes.material.opacity += (ambientTarget.ashOpacity - ashMotes.material.opacity) * ambientBlend;
    ashMotes.visible = ambientTarget.ashVisible || ashMotes.material.opacity > 0.01;
    const ashWind = ambientTarget.windX;
    for (let i = 0; i < ashCount; i++) { const j = i * 3; ashPositions[j + 1] -= dt * (0.35 + (i % 7) * 0.09); ashPositions[j] += (Math.sin(now * 0.0003 + i) * 0.12 + ashWind * 0.16) * dt;
      if (ashPositions[j] > 98) ashPositions[j] = -98;
      if (ashPositions[j] < -98) ashPositions[j] = 98; if (ashPositions[j + 1] < 0) { ashPositions[j + 1] = 12 + (i % 9); ashPositions[j] = ashRandom(i + 1) * 190 - 95; ashPositions[j + 2] = ashRandom(i + 201) * 190 - 95; } } ashGeometry.attributes.position.needsUpdate = true; for (const node of lootGroup.children) { const focus = node.userData.lootGlow; if (!focus) continue; const selected = node.userData.lootNodeId === selectedLootId; const pulse = 1 + Math.sin(now * 0.006) * 0.055; focus.mesh.scale.setScalar(selected ? pulse : 1); focus.mesh.material.color.setHex(selected ? 0xffe08a : focus.color); focus.mesh.material.opacity = focus.available ? (selected ? 0.95 : 0.8) : 0.2; } const recovery = now < aimRecoveryUntil ? Math.max(0, (aimRecoveryUntil - now) / 1250) : 0; const targetStability = aiming ? 1 - recovery * 0.58 : 1 - recovery * 0.3; aimStability += (targetStability - aimStability) * (1 - Math.exp(-dt * (aiming ? 1.8 : 3.5))); if (aimStabilityStatus) aimStabilityStatus.textContent = 'Aim stability · ' + Math.round((authoritativeAimStability === null ? aimStability : Math.min(aimStability, authoritativeAimStability)) * 100) + '%' + (recovery > 0 ? ' · recovering' : aiming ? ' · focused' : ' · ready'); for (const explorer of playerGroup.children) { const target = explorerPositions.get(explorer.userData.explorerKey); let movingAvatar = false; if (target) {
      const dx = target.x - explorer.position.x, dz = target.z - explorer.position.z;
      // The local predictor is already smoothed and bounded to server movement.
      // A second position lerp leaves the avatar trailing its own camera.
      const directLocal = continuousInput.enabled && explorer.userData.isLocalPlayer;
      // Never animate remote players across the map after a teleport, respawn,
      // interior transfer or reconnect. Only smooth ordinary short-distance travel.
      const remoteWarp = !directLocal && Math.hypot(dx, dz) > 12;
      const travelBlend = directLocal || remoteWarp ? 1 : 1 - Math.exp(-8 * dt);
      explorer.position.x += dx * travelBlend;
      explorer.position.y += (target.y - explorer.position.y) * travelBlend;
      explorer.position.z += dz * travelBlend;
      movingAvatar = Math.hypot(dx, dz) > (directLocal ? 0.004 : 0.035);
      if (movingAvatar) explorer.rotation.y = turnToward(explorer.rotation.y, Math.atan2(dx, dz), dt);
    } const bob = movingAvatar ? Math.abs(Math.sin(now * 0.014)) * 0.11 : Math.sin(now * 0.002 + (explorer.userData.isLocalPlayer ? 0 : 1)) * 0.018; for (const part of (explorer.userData.avatarParts || [])) part.object.position.y = part.baseY + bob; poseFieldWalker(explorer, movingAvatar, (explorer.userData.isLocalPlayer && view.crouching?.()) || target?.crouched, now, dt); if (!explorer.userData.isLocalPlayer || !explorer.userData.weapon) continue; if (reloadState) { const phase = Math.max(0, Math.min(1, (now - reloadState.shellStartedAt) / (reloadState.weaponId === 'pump_shotgun' ? 680 : 2250))); if (reloadState.weaponId === 'pump_shotgun') { explorer.userData.weapon.rotation.x = -0.12 + Math.sin(phase * Math.PI) * 0.48; explorer.userData.weapon.rotation.z = 0.16 + Math.sin(phase * Math.PI) * 0.22; } else { const dip = Math.sin(phase * Math.PI); explorer.userData.weapon.rotation.x = -0.12 + dip * 0.62; explorer.userData.weapon.rotation.z = -0.08 - dip * 0.18; } continue; } const remaining = weaponSwingUntil - now; const progress = remaining > 0 ? Math.max(0, Math.min(1, (now - weaponSwingStartedAt) / 320)) : 0; if (remaining <= 0) { explorer.userData.weapon.rotation.x = aiming ? -0.42 : -0.12; explorer.userData.weapon.rotation.z = aiming ? -0.06 : 0; continue; } if (weaponSwingWeaponId === 'pump_shotgun' || weaponSwingWeaponId === 'marksman_rifle' || weaponSwingWeaponId === 'heavy_machine_gun') { const kick = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8); const strength = weaponSwingWeaponId === 'heavy_machine_gun' ? 0.72 : weaponSwingWeaponId === 'marksman_rifle' ? 0.62 : 0.46; explorer.userData.weapon.rotation.x = -0.12 - kick * strength; explorer.userData.weapon.rotation.z = kick * 0.045; } else if (weaponSwingWeaponId === 'shock_maul') { const arc = Math.sin(progress * Math.PI); explorer.userData.weapon.rotation.x = -0.12 + arc * 1.15; explorer.userData.weapon.rotation.z = arc * 0.2; } else { explorer.userData.weapon.rotation.x = -0.12 + Math.sin(progress * Math.PI) * 0.95; explorer.userData.weapon.rotation.z = Math.sin(progress * Math.PI) * 0.38; } } for (const piece of [...impactGroup.children]) { piece.userData.life -= dt; if (piece.userData.tracer) { piece.material.opacity = Math.max(0, piece.userData.life / (piece.userData.maxLife || 0.095)); if (piece.userData.life <= 0) { impactGroup.remove(piece); piece.geometry.dispose(); piece.material.dispose(); } continue; } piece.position.x += (piece.userData.vx || 0) * dt; piece.position.y += (piece.userData.vy || 0) * dt; piece.position.z += (piece.userData.vz || 0) * dt; piece.userData.vy = (piece.userData.vy || 0) - 5.5 * dt; if (piece.rotation) { piece.rotation.x += dt * 5; piece.rotation.z += dt * 3; } if (piece.userData.blood) piece.material.opacity = Math.max(0, piece.userData.life / 0.75); else if (piece.material?.opacity != null) piece.material.opacity = Math.max(0, piece.userData.life / 0.075); if (piece.userData.life <= 0 || piece.position.y < 0) { impactGroup.remove(piece); piece.geometry.dispose(); piece.material.dispose(); } }
    const localForInfected = continuousInput.position() || worldData?.self;
    const presentedInfected = [];
    for (const actor of combatActors.values()) {
      const state = actor.userData;
      const dx = state.targetX - actor.position.x, dz = state.targetZ - actor.position.z;
      // An infected actor may be reassigned after a server-side relocation.
      // Snap large discontinuities instead of sliding through buildings.
      const infectedWarp = Math.hypot(dx, dz) > 12;
      // Nearby threats should track fresh server positions more promptly than
      // distant walkers, without predicting attacks or changing AI authority.
      const closeThreat = localForInfected && Math.hypot(
        actor.position.x - localForInfected.x,
        actor.position.z - localForInfected.z
      ) < 5;
      const blend = infectedWarp ? 1 : 1 - Math.exp(-(closeThreat ? 8 : 3.5) * dt);
      actor.position.x += dx * blend;
      actor.position.z += dz * blend;
      actor.position.y = terrainElevation(actor.position.x, actor.position.z);
      if (Math.hypot(dx, dz) > 0.08) {
        actor.rotation.y = turnToward(actor.rotation.y, Math.atan2(dx, dz), dt);
      }
      const hit = worldData?.selfInfectedHit;
      const attackUntil = infectedAttackUntilBySource.get(state.encounterId) || 0;
      const attacking = now < attackUntil;
      if (attackUntil && !attacking) infectedAttackUntilBySource.delete(state.encounterId);
      if (attacking && localForInfected && !hit.defeated) {
        actor.rotation.y = turnToward(actor.rotation.y, Math.atan2(localForInfected.x - actor.position.x, localForInfected.z - actor.position.z), dt);
      }
      // Local proximity-only anticipation: presentation, not an authoritative damage telegraph.
      const threatDistance = localForInfected ? Math.hypot(actor.position.x - localForInfected.x, actor.position.z - localForInfected.z) : Infinity;
      const windup = worldData?.selfInfectedWindup;
      const serverPreparing = windup?.sourceId === state.encounterId && windup.impactAt > Date.now();
      const preparing = !attacking && state.hp > 0 && (serverPreparing || (threatDistance < 2.8 && threatDistance > 0.35));
      presentedInfected.push({
        id: state.encounterId, x: actor.position.x, y: actor.position.y, z: actor.position.z,
        yaw: actor.rotation.y, ch: attacking, preparing, ...infectedPresentation(state.enemyType),
        speed: Math.hypot(dx, dz) * blend / Math.max(dt, 0.001), hp: state.hp
      });
    }
    infectedRenderer.update(dt, presentedInfected, localForInfected);
      if (worldData?.self) {
      const self = worldData.self;
      if (zombieAudioStarted && view.visible && !document.hidden) {
        const survival = worldData.selfSurvival || {};
        const shownSelf = continuousInput.position() || self;
        camera.getWorldDirection(audioDirection);
        const audioMe = {
          x: shownSelf.x, y: terrainElevation(shownSelf.x, shownSelf.z) + activeInteriorElevation(),
          z: shownSelf.z, yaw: Math.atan2(audioDirection.x, audioDirection.z),
          hp: Number.isFinite(survival.health) ? survival.health : 100,
          max: 100, alive: survival.health !== 0, down: survival.health === 0
        };
        zombieAudio.tick(dt, audioMe, presentedInfected, [], 'homefront-local-player');
        zombieAudioActive = true;
      }
      const localActor = playerGroup.children.find(actor => actor.userData.isLocalPlayer);
      if(localActor)localActor.visible=!worldData.selfVehicle; // occupied seats do not leave an avatar standing behind
      const heading = walkingCameraHeading(localActor?.rotation.y || 0, cameraYawOffset, view.yaw, continuousInput.enabled);
      const stick = worldMove(view.move(), heading, 0);
      const crouched = view.crouching?.() === true;
      const sprint = !crouched && directSprintRequested(sprintTravel, view.running(), aiming);
      if (continuousInput.enabled && !moving && !(worldData.party && !worldData.party.leader)) {
        continuousInput.step(stick, sprint, now, dt, crouched);
      }
      const shownSelf = continuousInput.position() || self;
      if(worldData.selfVehicle){lastFoot=null;stepDistance=0;}
      else updateFieldAudio(shownSelf, sprint, crouched || self.crouched, now);
      updateVisibleChunks(shownSelf.x, shownSelf.z);
      if ((continuousInput.enabled||worldData.selfVehicle) && localActor?.userData.explorerKey) {
        explorerPositions.set(localActor.userData.explorerKey, {
          x: shownSelf.x, y: terrainElevation(shownSelf.x, shownSelf.z) + activeInteriorElevation(), z: shownSelf.z, crouched: crouched || self.crouched
        });
      }
      const followBlend = 1 - Math.exp(-dt * (view.mode === 'first' ? 14 : 6.5));
      const targetY = terrainElevation(shownSelf.x, shownSelf.z) + activeInteriorElevation();
      const pose = cameraPose({ mode: view.mode, x: shownSelf.x, y: targetY, z: shownSelf.z, heading, pitch: view.mode === 'first' ? view.pitch : cameraPitchOffset + view.pitch * 0.5, distance: (cameraDistance+(worldData.selfVehicle?2.1:0)) * view.distance / 6.2 });
      if (crouched || self.crouched) { pose.py -= 0.47; pose.ly -= 0.47; }
      if (continuousInput.enabled && view.mode === 'third') {
        // Place the reticle beside the player's shoulder so their body does not obscure aim.
        const shoulderX = -Math.cos(heading) * 0.9;
        const shoulderZ = Math.sin(heading) * 0.9;
        pose.px += shoulderX; pose.lx += shoulderX;
        pose.pz += shoulderZ; pose.lz += shoulderZ;
        const aimPitch = cameraPitchOffset + view.pitch * 0.5;
        const cameraArmLength = Math.hypot(pose.px - pose.lx, pose.pz - pose.lz);
        pose.py = Math.max(targetY + 0.55, pose.ly - Math.tan(aimPitch) * cameraArmLength);
      }
      // Interior wall and closed-door mesh raycasts are throttled on mobile.
      if (view.mode !== 'first' && interiorState?.landmarkId) {
        const roomRoot = interiorSetPieces.get(interiorState.landmarkId);
        const walls = interiorCameraOccluders.get(interiorState.landmarkId);
        cameraEye.set(pose.lx, pose.ly, pose.lz);
        cameraArm.set(pose.px, pose.py, pose.pz).sub(cameraEye);
        const desiredDistance = cameraArm.length();
        if (roomRoot?.visible && walls?.length && desiredDistance > 0.5) {
          if (lastCameraOcclusionId !== interiorState.landmarkId ||
              now - lastCameraOcclusionAt >= (coarsePointer ? 90 : 45)) {
            lastCameraOcclusionAt = now;
            lastCameraOcclusionId = interiorState.landmarkId;
            cameraWallRaycaster.far = desiredDistance;
            const cameraDirection = cameraArm.normalize();
            const visibleWalls = walls.filter(wall => wall.visible);
            const probes = interiorCameraProbeOrigins(
              {x:cameraEye.x,y:cameraEye.y,z:cameraEye.z},
              {x:pose.px,y:pose.py,z:pose.pz},
              {compact:coarsePointer}
            );
            let nearest = Infinity;
            for (const sample of probes) {
              cameraProbeEye.set(sample.x,sample.y,sample.z);
              cameraWallRaycaster.set(cameraProbeEye,cameraDirection);
              const hits = cameraWallRaycaster.intersectObjects(visibleWalls,false);
              if (hits.length && hits[0].distance < nearest) nearest = hits[0].distance;
            }
            lastCameraHitDistance = nearest;
          }
          const limited = clipInteriorCamera(
            { x: pose.lx, y: pose.ly, z: pose.lz },
            { x: pose.px, y: pose.py, z: pose.pz },
            lastCameraHitDistance
          );
          pose.px = limited.x; pose.py = limited.y; pose.pz = limited.z;
        }
      } else {
        lastCameraOcclusionId = null;
        lastCameraHitDistance = Infinity;
      }
      if (wantsContinuous && view.mode !== 'first' && !interiorState) {
        pose.py = Math.max(pose.py, terrainElevation(pose.px, pose.pz) + 0.65);
      }
      if (!cameraInitialized) {
        camera.position.set(pose.px, pose.py, pose.pz);
        lookTarget.set(pose.lx, pose.ly, pose.lz);
        cameraInitialized = true;
      }
      camera.position.x += (pose.px - camera.position.x) * followBlend;
      camera.position.y += (pose.py - camera.position.y) * followBlend;
      camera.position.z += (pose.pz - camera.position.z) * followBlend;
      if (view.mode === 'third' && !interiorState && inPineCrossing(shownSelf.x, shownSelf.z, 4)) {
        // Clip the actual, smoothed camera arm so it cannot lag through a storefront.
        cameraEye.set(shownSelf.x, pose.ly, shownSelf.z);
        cameraArm.copy(camera.position).sub(cameraEye);
        const distance = cameraArm.length();
        if (distance > 0.01) {
          facadeCameraRay.set(cameraEye, cameraArm.multiplyScalar(1 / distance));
          let nearest = distance;
          for (const bounds of pineFacadeBounds) {
            if (bounds.containsPoint(cameraEye) || !facadeCameraRay.intersectBox(bounds, facadeCameraHit)) continue;
            nearest = Math.min(nearest, facadeCameraHit.distanceTo(cameraEye));
          }
          if (nearest < distance) {
            const safe = clipInteriorCamera(cameraEye, camera.position, nearest, 0.12);
            camera.position.set(safe.x, safe.y, safe.z);
          }
        }
      }
      if(view.mode==='third'){
        cameraEye.set(shownSelf.x,pose.ly,shownSelf.z);
        const cleared=clipActorCamera(cameraEye,camera.position,presentedInfected);
        if(cleared.occluded)camera.position.set(cleared.x,cleared.y,cleared.z);
      }
      lookTarget.x += (pose.lx - lookTarget.x) * followBlend; lookTarget.y += (pose.ly - lookTarget.y) * followBlend; lookTarget.z += (pose.lz - lookTarget.z) * followBlend;
      camera.lookAt(lookTarget);
      if (localActor) localActor.visible = view.mode !== 'first'&&!worldData.selfVehicle&&
        Math.hypot(camera.position.x-shownSelf.x,camera.position.z-shownSelf.z)>0.85;
      // Destination stepping belongs to the legacy page mode only.
      if (!wantsContinuous && stick && !moving && now - lastStickMoveAt > 950 && !(worldData.party && !worldData.party.leader)) {
        lastStickMoveAt = now;
        moveTo(Math.max(-100, Math.min(100, self.x + stick.x * 10)), Math.max(-100, Math.min(100, self.z + stick.z * 10)));
      }
    }
    if (!worldData?.self) {
      view.resetCrouch?.();
      cameraInitialized = false;
      if (fieldWind || lastFoot) stopFieldAudio();
    }
    if (zombieAudioActive && (!worldData?.self || !view.visible || document.hidden)) {
      zombieAudio.stop();
      zombieAudioActive = false;
    }
    updateRefugeReturnMarker();
    renderContextAction();
    updateSurvivalReadout(worldData);
    updateWeaponOverlay?.();
    if (view.visible) renderer.render(scene, camera); requestAnimationFrame(tick); };
  tick(); fetchWorld(); setInterval(fetchWorld, 8000);
  setInterval(pollInfectedContact, 1500);
  setInterval(fetchBuildingPresence, 2400);
}
