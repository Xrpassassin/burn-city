import {shipNeonEnabled,LEGACY_SHIP_PALETTE,NEON_SHIP_PALETTE,shipIsWhale,shipLegacyClass,shipVisualClass,shipNaturalScale,shipWhaleScale,installShipNeon,selfPaymentLoop,shipDirection,shipEstimated,LOOP_LABEL,LOOP_NOTE} from './amm-ship-neon.mjs';
import {clampShipScale,nearestBuildings,nearbyPoolInterest} from './amm-tube-core.mjs';   // pneumatic glass AMM tubes: ships fly inside, nearby-building interest
import {emberVistaEnabled,emberVistaStrength,emberVistaCore,emberRailEnabled,EMBER_RAIL_SURFACE_GLSL,EMBER_RAIL_CORE_WHITE,EMBER_RAIL_CORE_GAIN,emberArchitectureEnabled,EMBER_LANDMARK_TRIM,emberFireEnabled,emberFireStyle,emberWaterEnabled,emberLandscapeEnabled,EMBER_FOLIAGE,emberStreetEnabled,emberHubEnabled,emberHubRibVertex,emberCrownEnabled,emberCrownEligible,emberCrownProfile} from './ember-vista.mjs';
import { lowStreetWalkerCounts } from './citizens-core.mjs';
import { placeDistrictBuildings, placeStreetInfill } from './city-building-placement.mjs';
import {districtParkCenters,monorailWaypoints,PARK_SCATTER_RADIUS,PARK_TREE_COLLIDER,MONORAIL_PYLON_COLLIDER} from './city-scenery-geography.mjs';
import { pushOutOfLayout } from './city-layout-core.mjs';
import { plazaStreetLinks, connectedStreetPreview } from './city-street-links.mjs';
import { FORECOURT } from './airport-forecourt.mjs';
import {BURN_DEX_MARKETS,xrplDexFromKey,planetDexUrl} from './burn-dex-links.mjs';
import { stopAtShopWalls, guardShopCamera, insideShop } from './walk-in-shop-core.mjs';
import { enabledPlanet, universeRoutes as getUniverseRoutes } from './planet-entry-policy.mjs';
import {loadPlanetCity,planetUrl,rankedPlanetPlots} from './planet-city.mjs';
import {mountChainCity,chainCity} from './chain-city.mjs';
import {PAD as PLANET_PAD} from './city-space-core.mjs';
import {districtArrival,moveWithinCity} from './wallet-city-travel.mjs';
import {chooseUniverseEntry,readHome} from './universe-entry.mjs';
import {applyArrival} from './starline-travel-core.mjs';
import {bootCarry,departWorld} from './starline-travel.mjs';
import {destination as starlineDestination} from './starline-destinations.mjs';
import {createPrivateCityLayer} from './city-private-layer.mjs';
import { mountNpcSuggestions } from './npc-suggestions-ui.mjs';
import { npcLife, startSharedNpcLife, npcIdeasReport } from './npc-life.mjs';
import { startNpcChat } from './npc-chat.mjs';   // tap/click a citizen to talk (POST /api/npcs/chat; ?npcchat=0 off)
import {mountEstatePurchase} from './estate-purchase-ui.mjs';
import {installNotifyLane} from './notify-lane.mjs';
import {eventTimeLabel as tStr} from './event-time.mjs';
import {trustedServer} from './trusted-server.mjs';   // ?citysrv= only via the shared allowlist
import {openLots,newlyGraduated,bannersDue,readSeen,markSeen,parseLaunchpad} from './launchpad-core.mjs';   // Launchpad lots/graduations (live /launchpad.js)
import {escapeHtml as escH,neutralizeEcoNames} from './safe-html.mjs';   // on-chain token names are attacker-chosen: escape before innerHTML   // one queue + one lane for every toast/banner (quiet while sheets, typing, touch-moving or loading)
const notifyLane=installNotifyLane(window);
// BURN CITY v2 — read-only 3D visualization of the BURN ecosystem AMM graph on the XRP Ledger.
import * as THREE from 'three';
import {createCityJetpackVisual,createJetSmokeMaterial} from './city-jetpack-visual.mjs';
import {buildEstate,estateCard,estateLake} from './estate.js';
import {XRPL_LAUNCHPAD_ANGLE,XRPL_LAUNCHPAD_RADIUS,XRPL_LAUNCHPAD_CENTER,XRPL_LAKE_PREFERENCE,launchpadKeepOutRadius} from './city-fixed-geography.mjs';
import {initDrone} from './drone.js';
import {installMoonwalk} from './moonwalk.mjs';
import {buildPlayerWalker,poseWalker,setWalkerModel} from './walker.js';
import { getPlayerModel } from './player-model-choice.mjs';
import { login, refreshWardrobe } from './wardrobe-state.mjs';
import {buildNftChar,disposeNftChar} from './nftchar.js';   // Estates Island peers wear their NFT look like city peers
import {NFT_PLAYER_AVATARS_ENABLED} from './experience-avatar-policy.mjs';
import {MOTION,speedFor,turnToward,JETPACK,jetHorizontal,jetVertical} from './player-motion.mjs';   // shared walk/run/jump physics (also used by Homefront)
import './skate.js';
import './citylife.js';
import {chickenRunActive,renderChickenRun} from './chicken-run.mjs';
import './cityprops.mjs';   // CC BY street props: sliding shop doors, vending/arcade machines, pigeons, ducks, moored boat, see city-credits.html
import './citizens.mjs';   // CC BY 3D people for the sidewalk crowd (far VAT instancing + near rigged LOD), see city-credits.html
import './citybuildings2.mjs';   // CC BY sci-fi street buildings around the BURN, IMM, XRPyro, IMG, DRGN and RACC towers (lazy, ?buildings2=0), see city-credits.html
import './streetprops.js';
import './events.js';
import './market-boulevard.mjs';   // Market Street boulevard into the meme quarter + the quarter ring road (?boulevard=0 = the #715 link only)
import './traffic.mjs';   // traffic realism: right-hand lanes, signal phases, queues, turns, peds at crosswalks, shop hours (?traffic=classic = the old loop cars)
import './airport.js';
import './airport-shuttle.mjs';   // BURN Air 1: shared scenic flight, ride + cabin/cockpit camera, quiet WebAudio sounds (?shuttle=0 disables)
import {streetFxChunks,installStreetShafts} from './street-fx.mjs';   // AAA street cues: wet asphalt + puddle reflections, wear/grime, aerial fade, depth-tinted river, light shafts (?streetfx=0 disables)
import './blackhole-dive.mjs';   // fly into a token black hole: lensing, time dilation, the horizon opens BURN City's past (Replay); ?bhdive=0 disables
import './city-space.mjs';   // CC BY ISS (BlendRuN) + CB1 (Keremz) in the City sky and on the airport pad, in-City docking flight; ?space=0 disables, see city-credits.html
import './ember-bar-building.mjs';   // THE EMBER BAR: its own tavern on the BURN ring road (procedural exterior; interior = tower-interior.js 'ember' venue); ?emberbar=0 disables
import './memes-circle.mjs';   // CIRCLE OF XRPL MEMES quarter + downtown ALPHA LIST (data /api/memes-circle; ?memes=0 disables; zone atmosphere never touches the weather)
import {MINE_TRIP,canLaunchMine,tripFor,takeCityTrip,mineCityEnabled,minePortalEnabled} from '../mine/city-return.mjs';
import {copyMineVisualFlags} from '../mine/visual-settings.mjs';
import {installMineEntrance} from './mine-entrance.mjs';
import {canonicalMineSite,reserveMineSite,releaseMineReservations} from './mine-entrance-core.mjs';
import { createBurnCityExperienceRegistry, registerGolfPractice } from './experience-registry.mjs';
import {RETURN_KEY as GOLF_RETURN,golfCityEnabled,prepareGolfLaunch,takeGolfCityReturn,hasGolfHistoryMarker,clearGolfHistoryMarker,takeGolfHistoryReturn,resumeCachedGolfOrigin} from '../golf/return.mjs';
import { installEstatesIslandLive } from './estates-island-live.mjs';
import {makeRainbow} from './rainbow.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {BokehPass} from 'three/addons/postprocessing/BokehPass.js';
import {getBloomComparisonPreset,isBloomComparisonPreset} from './bloom-comparison-presets.mjs';
import {cityBloomClarityEnabled,cityBloomThreshold} from './city-bloom-clarity.mjs';
import {parkFurnitureEnabled,parkBenchParts,parkLanternGeometry,parkBenchMaterial,PARK_LANTERN_MATERIAL} from './park-furniture-art.mjs';
import {civicGroundEnabled,CIVIC_GROUND_GLSL} from './civic-ground.mjs';
import {mausoleumProfile,columnPlan,makeClassicalColumn,makeClassicalCornice,makeClassicalPlinth,flatMausoleumShaft,mausoleumEntranceDirection,scaleStoneUV,loadMausoleumTextures,loadMausoleumArt,mausoleumBodyMaterial,burnPedimentEnabled,burnPedimentPlan,makeBurnPedimentParts} from './civic-mausoleum.mjs';
import {companionLowCost,companionFrontDirection,companionColumnPlan,makeCompanionColumn,makeCompanionCornice,makeCompanionPlinth,makeCompanionPediment,companionFill,makeCompanionArt,companionBodyMaterial} from './civic-mausoleum-companions.mjs';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {PlayerState,NetClient} from './net.js';
import {initAmmLock} from './amm-lock.js';
import {GOLD_RAIL_MIN_LOCKED_XRP,GOLD_RAIL_MIN_LOCK_PCT,railValuationSnapshot,isFreshRailSwap,railSwapPulse,goldCoreRadiusFraction,towerHelixRadius,towerStreamTaper,towerStreamOpacity,towerSpiralLane,towerJunctionGradient,towerJunctionOpacity} from './amm-gold-vein-profile.mjs';
import {createCityBlimp} from './city-blimp.mjs';
import {installCityNature} from './city-nature-render.mjs';
import {buildCityTreeGeometry,makeCityTreeMaterial} from './street-tree-geometry.mjs';
import {waterbirdsEnabled} from './city-waterbirds-plan.mjs';
import {installCityBirds} from './city-birds-render.mjs';   // verified LP-lock halos + per-token black-hole singularities (/api/amm-lock, +3 draws)
import {placePromoted,HOME as PROMO_HOME,quarterA0} from './memes-promote-core.mjs';   // promoted meme districts: placement beside the Meme Circle quarter
import {towerShape,shapeMode,plotMaxW,sameLook} from './tower-shape-core.mjs';   // tower shape: base = AMM liquidity, height = market cap, grade (?shape=classic = old ruler)
import {loadLogos,crownBadges,spriteCss,logoUrl,logosOff} from './token-logos.mjs';   // token logos on crowns + cards (?logos=0 kill switch)
import {CITY_WALK,cityStick,cityLook,clampPitch} from './walk-controls-core.mjs';   // the City's stick/look numbers, shared with the station interiors (Dec 9, 2026)
import './goldlock.js';   // globalThis.BCGold: the ONE strict gold rule (>=95% LP black-holed AND TVL >= 5000 XRP), shared with server/eco.js

// ---------- config / device ----------
const Q=new URLSearchParams(location.search);
// Legacy experiences stay hidden until the authoritative server allows entry.
const LEGACY_AVAILABILITY={homefront:false,blacktide:false};
const legacyStatusUrl=location.hostname==='xrpassassin.github.io'
 ? 'https://burn-city-game.fly.dev/api/experience-availability'
 : new URL('../api/experience-availability',import.meta.url);
void fetch(legacyStatusUrl,{cache:'no-store'}).then(r=>r.ok?r.json():null).then(flags=>{
 if(flags){for(const mode of ['homefront','blacktide'])LEGACY_AVAILABILITY[mode]=flags[mode]===true;dispatchEvent(new Event('bc:homefront-directory'));}
}).catch(()=>{});
function showExperienceTransition(theme, icon, title, subtitle) {
 return new Promise(resolve => {
  let style=document.getElementById('bcExperienceTransitionStyle');
  if(!style){
   style=document.createElement('style'); style.id='bcExperienceTransitionStyle';
   style.textContent=`
    #bcExperienceTransition{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;overflow:hidden;background:radial-gradient(ellipse at 50% 55%,#112a3b 0%,#03060d 72%);color:#f2fbff;font:600 15px system-ui;text-align:center}
    #bcExperienceTransition .bc-travel-panel{position:relative;width:min(90vw,560px);padding:28px 20px;border:1px solid #5deaff77;border-radius:18px;background:#06111beF;box-shadow:0 0 42px #22d8ff20}
    #bcExperienceTransition .bc-travel-icon{font-size:clamp(56px,12vw,94px);line-height:1.2;display:block;margin:0 auto 18px;animation:bcTravelMove 1.55s ease-in-out both}
    #bcExperienceTransition h2{margin:0 0 9px;font-size:clamp(17px,4vw,25px);letter-spacing:.1em}
    #bcExperienceTransition p{margin:0;color:#b8d8e8}
    #bcExperienceTransition .bc-travel-track{height:3px;margin:22px auto 0;max-width:330px;overflow:hidden;background:#173346;border-radius:3px}
    #bcExperienceTransition .bc-travel-track i{display:block;height:100%;width:36%;background:#36f3ff;box-shadow:0 0 12px #36f3ff;animation:bcTravelProgress 1.5s ease-in-out both}
    #bcExperienceTransition.neon{background:linear-gradient(#07101c,#02040a);background-image:linear-gradient(#36f3ff12 1px,transparent 1px),linear-gradient(90deg,#36f3ff12 1px,transparent 1px),radial-gradient(ellipse at center,#102d4a,#02040a 72%);background-size:32px 32px,32px 32px,auto}
    #bcExperienceTransition.neon .bc-travel-panel{border-color:#36f3ff99;box-shadow:0 0 48px #36f3ff28}
    #bcExperienceTransition.neon .bc-travel-track i{background:#b1a5ff;box-shadow:0 0 12px #36f3ff}
    @keyframes bcTravelMove{0%{transform:translateX(-42vw) translateY(12px) rotate(-9deg);opacity:.2}35%{opacity:1}100%{transform:translateX(42vw) translateY(-8px) rotate(4deg);opacity:1}}
    @keyframes bcTravelProgress{0%{transform:translateX(-120%)}100%{transform:translateX(330%)}}
   `;
   document.head.append(style);
  }
  document.getElementById('bcExperienceTransition')?.remove();
  const overlay=document.createElement('div'); overlay.id='bcExperienceTransition'; overlay.className=theme; overlay.setAttribute('role','status'); overlay.setAttribute('aria-live','polite');
  overlay.innerHTML='<div class="bc-travel-panel"><span class="bc-travel-icon"></span><h2></h2><p></p><div class="bc-travel-track"><i></i></div></div>';
  overlay.querySelector('.bc-travel-icon').textContent=icon;
  overlay.querySelector('h2').textContent=title;
  overlay.querySelector('p').textContent=subtitle;
  document.body.append(overlay);
  setTimeout(resolve,1600);
 });
}
// Back/forward cache: coming back from the arena must not leave the full-screen boarding overlay or a disabled travel card up.
addEventListener('pageshow',e=>{if(!e.persisted)return;document.getElementById('bcExperienceTransition')?.remove();const i=document.getElementById('info');if(i&&window.__infoU&&window.__infoU.kind==='experience')i.style.display='none'});
function launchCb1(destination) {
 if(tlOn()||window.__boat?.active||!window.__citySpace?.launch?.({destination}))throw new Error('CB1 is not ready for departure');
 try{sessionStorage.removeItem('bc_ret')}catch(_){}
 return { inCity: true };
}
function mineSafeGround(p){
 if(wet(p.x,p.z)||Math.abs(groundAt(p.x,p.z,p.y+.05)-p.y)>.06)return false;
 // Restrict to public city-grade surfaces, never private rooms or roof decks.
 if(p.y>3.5)return false;
 const checked=p.clone();collide(checked);return checked.distanceToSquared(p)<.000001;
}
function launchEmberMine(){
 const pose={pos:P.pos.toArray(),yaw:Math.atan2(Math.sin(yp.yaw),Math.cos(yp.yaw)),pitch:yp.pitch,zoom:exploreCamDistance,fp:P.fp};
 const blocked=!!(tlOn()||privateCityLayer.active||chickenRunActive()||window.__estatesIslandLive?.active||window.__estateInteriorId||
  window.__burnTowerOpen||window.__undercroft?.active||window.__exploreLock?.()||window.__boat?.active||window.__skate?.active||
  window.__traffic?.loaners?.active||window.__fleetShip?.()||window.__jetThrust||JET.on||JET.fly||WEB.a||WEB.mom.lengthSq()>.01||
  window.__npcChatOpen||document.querySelector('dialog[open]'));
 if(!canLaunchMine({preview:mineCityEnabled(Q),ready:window.__ready===true,xrpl:!planet,mode,grounded:P.onGround,passive:window.__cityWanted?.canLeaveForPractice===true,blocked,safeGround:mineSafeGround(P.pos),pose}))
  throw Error('Stand safely on foot in BURN City, outside a pursuit or vehicle.');
 const ticket=crypto.randomUUID(),v=tripFor(location.href,pose,ticket);
 if(!v)throw Error('Could not preserve your city position.');
 try{sessionStorage.setItem(MINE_TRIP,JSON.stringify(v));}catch{throw Error('This browser cannot preserve your city position.');}
 const target=new URL('../mine/',import.meta.url);target.searchParams.set('trip',ticket);copyMineVisualFlags(Q,target.searchParams);
 if(Q.get('debug')==='1')target.searchParams.set('debug','1');
 location.assign(target.href);return {navigating:true};
}
const EXPERIENCE_REGISTRY = window.__burnExperienceRegistry = createBurnCityExperienceRegistry({
 launchers: {
  ...(mineCityEnabled(Q) ? {'ember-mine':launchEmberMine} : {}),
  ...(golfCityEnabled(Q,'xrpl') ? {'golf-practice': () => launchGolfPractice()} : {}),
  ...(Q.get('space') !== '0' ? {
   'orbital-flight': () => launchCb1('iss'),
   'cb1-free-flight': () => launchCb1('free-flight'),
   ...(Q.get('memes') !== '0' ? { 'memes-planet': () => launchCb1('memes-planet') } : {})
  } : {}),
  zombies: async ({ returnTo }) => {
   await showExperienceTransition('flight','🚁','BURN CITY INTERNATIONAL','Proceeding to the flight staging pad…');
   location.href = 'arena/flight-lobby.html?from=' + encodeURIComponent(returnTo);
   return { navigating: true };
  },
  homefront: async ({ returnTo }) => {
   if(!LEGACY_AVAILABILITY.homefront)throw new Error('Homefront is paused');
   await showExperienceTransition('flight','🏚','HOMEFRONT','Flying to your personal survival refuge…');
   location.href = 'arena/homefront.html?from=' + encodeURIComponent(returnTo);
   return { navigating: true };
  },
  'light-cycles': async ({ returnTo }) => {
   await showExperienceTransition('neon','🏍','AEGIS TRANSIT','Entering the Light Cycles neon grid…');
   location.href = 'arena/?mode=tron&from=' + encodeURIComponent(returnTo);
   return { navigating: true };
  }
 }
});
const MOBILE=matchMedia('(pointer:coarse)').matches||/Mobi|Android|iPhone|iPad/.test(navigator.userAgent)||Q.has('mobile');
const TIERS={low:{pr:1,cars:48,rain:600,trees:50,bloomScale:.35,reflect:false,sats:.3,fx:.2,aa:false},medium:{pr:1.25,cars:160,rain:2200,trees:160,bloomScale:.5,reflect:false,sats:.6,fx:.45,aa:false},high:{pr:1.75,cars:480,rain:6500,trees:360,bloomScale:1,reflect:true,sats:1,fx:1,aa:true}};
const qPref=Q.get('q')||localStorage.getItem('bc_quality')||'auto';
// Software WebGL (SwiftShader, llvmpipe, Microsoft Basic Render: blocklisted GPUs, VMs, remote desktops, headless CI) rasterizes on
// the CPU, so 'high' (1.75x pixel ratio, reflections, 480 cars) runs at well under 1 fps there; cap it at 'medium'.
const softGL=()=>{try{const c=document.createElement('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return false;const e=gl.getExtension('WEBGL_debug_renderer_info'),r=String(e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));gl.getExtension('WEBGL_lose_context')?.loseContext();return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r)}catch{return false}};
const autoTier=()=>{const cores=navigator.hardwareConcurrency||4,mem=navigator.deviceMemory||4;if(MOBILE)return(cores<=4||mem<=3)?'low':'medium';return(cores<=2||mem<=2||softGL())?'medium':'high'};
const TIER=TIERS[qPref]?qPref:autoTier();const SFX=streetFxChunks(TIER,location.search);const LV=TIERS[TIER],COMPANION_LITE=companionLowCost(TIER,Q);
// phones: High = medium+ (no 2nd-scene reflector, capped DPR, no MSAA, half-res bloom, fewer cars/rain/trees)
if(MOBILE&&TIER==='high')Object.assign(LV,{pr:1.4,aa:false,bloomScale:.5,reflect:false,cars:240,rain:3000,trees:200,sats:.8});
const stage=(p,txt)=>new Promise(r=>{window.__load&&window.__load(p,txt);requestAnimationFrame(()=>setTimeout(r,0))});
const requestedPlanet=Q.get('city');
const openPlanet=chainCity(requestedPlanet)&&enabledPlanet(requestedPlanet,await getUniverseRoutes());
const planetary=openPlanet?await loadPlanetCity(Q):null;
const planet=planetary?.graph?planetary.profile:null;
const EMBER_RAIL=emberRailEnabled(Q,planet);
const EMBER_ARCHITECTURE=emberArchitectureEnabled(Q,planet);
const EMBER_FIRE=emberFireEnabled(Q,planet);
const EMBER_WATER=emberWaterEnabled(Q,planet);
const EMBER_STREET=emberStreetEnabled(Q,planet);
const EMBER_HUB=emberHubEnabled(Q,planet);
const EMBER_CROWN=emberCrownEnabled(Q,planet);
const EMBER_LANDSCAPE=emberLandscapeEnabled(Q,planet);
const CITY_CLARITY=cityBloomClarityEnabled(Q,planet);
const CIVIC_GROUND=civicGroundEnabled(Q,planet);
const EMBER_VISTA=emberVistaEnabled(Q,planet); // staged, default-off art preview; neither weather nor city data changes
const vistaDefines=()=>({...((TIER==='low')?{LOWQ:''}:{}),...(EMBER_VISTA?{EMBER_VISTA:''}:{}),...(EMBER_ARCHITECTURE?{EMBER_ARCHITECTURE:''}:{}),...(EMBER_STREET?{EMBER_STREET:''}:{})});
const E=planet?planetary.graph:neutralizeEcoNames(window.ECO);
let railValuation=railValuationSnapshot(E);
const tokenName=n=>planet?(n?.symbol||n?.display||'Civic district'):n?.name||'';
const moneyUnit=planet?'USD':'XRP';
if(planet){window.__planetCity=planet.id;window.__cityScene=planet.id;document.documentElement.dataset.planetCity=planet.id;document.documentElement.dataset.cityScene=planet.id;document.title=planet.label+' · '+planet.planet;mountChainCity(planet);}else{window.__cityScene='xrpl';document.documentElement.dataset.cityScene='xrpl';}const $=id=>document.getElementById(id);
if(planet&&golfCityEnabled(Q,planet.id))registerGolfPractice(EXPERIENCE_REGISTRY,()=>launchGolfPractice());
dispatchEvent(new Event('bc:golf-availability'));
// promoted meme districts (server/memes-promote.js, `n.promoted`): ordinary city districts placed beside the Meme Circle quarter.
// They always sit at the END of E.nodes, so every index-based table built for the existing districts is unchanged. ?promote=0 drops them.
const PROMO_ON=Q.get('promote')!=='0';{const isP=n=>!!n.promoted,drop=new Set(E.nodes.filter(isP).map(n=>n.name));
 if(!PROMO_ON){E.nodes=E.nodes.filter(n=>!drop.has(n.name));E.pools=E.pools.filter(p=>!drop.has(p.a)&&!drop.has(p.b))}else E.nodes=[...E.nodes.filter(n=>!isP(n)),...E.nodes.filter(isP)]}
const BASE_NODES=E.nodes.filter(n=>!n.promoted);
const fmt=(n,d)=>n==null||isNaN(n)?'—':(+n).toLocaleString(undefined,{maximumFractionDigits:d??(Math.abs(n)<1?10:0)});
const pct=n=>n==null?'—':(n>=0?'▲':'▼')+Math.abs(n).toFixed(2)+'%';
const rnd=(s=>()=>(s=(s*16807)%2147483647)/2147483647)(1337); // deterministic layout

// ---------- renderer / scene ----------
const R=new THREE.WebGLRenderer({antialias:LV.aa,powerPreference:'high-performance',preserveDrawingBuffer:Q.has('shot')});
// production: skip the per-shader error queries (getShaderInfoLog/getProgramParameter) that force a GPU sync for every program at startup
R.debug.checkShaderErrors=Q.has('debug')||Q.has('shadercheck');window.__progs=()=>R.info.programs.length;window.__R=R;
let PR=Math.min(devicePixelRatio,LV.pr);R.setPixelRatio(PR);R.setSize(innerWidth,innerHeight);
R.info.autoReset=false;R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.05;document.body.prepend(R.domElement);
const S=new THREE.Scene();window.__S=S;S.fog=new THREE.FogExp2(0x060a1c,0.0019);
// ---- image-based lighting: one small prefiltered env map (built once, ~1 ms per frame cost at most) so metals, gold and glass
// reflect a dark night sky with a warm ember horizon and a few soft city panels instead of rendering as flat plastic.
// Deliberately dim: reflections should read as sheen, never as extra neon. ?noenv=1 disables it for A/B checks.
if(!Q.has('noenv'))try{const es=new THREE.Scene(),pm=new THREE.PMREMGenerator(R);
 es.add(new THREE.Mesh(new THREE.SphereGeometry(50,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 d;void main(){float y=d.y;vec3 zen=vec3(.012,.016,.035),hor=vec3(.16,.07,.035),gnd=vec3(.02,.016,.02);vec3 c=y>0.?mix(hor,zen,pow(clamp(y,0.,1.),.45)):mix(hor*.6,gnd,clamp(-y*4.,0.,1.));c+=vec3(.5,.16,.04)*exp(-abs(y)*28.)*.5;gl_FragColor=vec4(c,1.);}'})));
 const pan=(c,k,w,h,x,y,z)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k),side:2}));m.position.set(x,y,z);m.lookAt(0,0,0);es.add(m)};
 pan(0xffb070,1.6,14,3,0,22,-36);pan(0xff6a2a,1.2,18,2,34,8,10);pan(0x9fb8ff,.7,10,8,-32,14,14);pan(0xffd6a0,1.1,6,6,10,40,8);pan(0x6a8cff,.45,30,4,0,6,38);
 S.environment=pm.fromScene(es,.04).texture;pm.dispose();es.traverse(o=>{o.geometry&&o.geometry.dispose();o.material&&o.material.dispose()})}catch(e){console.warn('env map',e)}

const C=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,0.3,4000);C.position.set(210,140,260);
const hemi=new THREE.HemisphereLight(0x4466ff,0x180a22,.55);S.add(hemi);const amb=new THREE.AmbientLight(0x223355,.35);S.add(amb);
const moonL=new THREE.DirectionalLight(0x9db8ff,.35);moonL.position.set(-300,400,-500);S.add(moonL);
// Reuse the original lights; no added shadow maps, textures or draw calls.
const vistaColors=EMBER_VISTA?{sky:new THREE.Color(0x9cb9d7),sky0:hemi.color.clone(),ground:new THREE.Color(0x66503c),ground0:hemi.groundColor.clone(),ambient:new THREE.Color(0x667c99),ambient0:amb.color.clone(),sun:new THREE.Color(0xffb365),moon0:moonL.color.clone()}:null;
const U={t:{value:0},day:{value:0},wet:{value:0},flash:{value:0},storm:{value:0},emberVista:{value:0},sunD:{value:new THREE.Vector3(.55,.3,-.78).normalize()}};   // no AEGIS sky tint: the AEGIS feed never touches weather or sky
const GT=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#fff');g.addColorStop(.25,'rgba(255,255,255,.65)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
const glowMat=(color,size,opts={})=>new THREE.PointsMaterial({size,map:GT,color,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,sizeAttenuation:true,...opts});
const NOISE=`float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}`;
const FOGV=`#include <fog_pars_vertex>`,TAIL=`#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>`;
const fogU=()=>THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);

// ---------- layout (deterministic, data-driven) ----------
const THEME={XRP:{c:0x9fd8ff},BURN:{c:0xff5a1a,fire:1},XRPyro:{c:0xff2a00,fire:2},IMM:{c:0x3a8bff,ice:1},IMG:{c:0x8a6bff},RACC:{c:0x00ffa8},VEGAS:{c:0xff2bd6},'666':{c:0xb026ff},RLUSD:{c:0x2bffd9},Budzy:{c:0x4dff5a},'$BTCK':{c:0xf7931a},BCHAMP:{c:0xffb347}};
const MINORC=[0x00e5ff,0x66ff99,0xffd166,0xff66c4,0x7aa2ff,0x9effe0];
const CORE=['BURN','XRPyro','IMM','IMG','RLUSD','666','VEGAS','RACC'];
const N={};E.nodes.forEach(n=>N[n.name]=n);
let pools=E.pools.filter(p=>N[p.a]&&N[p.b]);
const RING=175; // core district ring (was 135; widened so active-wallet blocks have room)
CORE.filter(c=>N[c]).forEach((c,i,arr)=>{const a=i/arr.length*Math.PI*2-Math.PI/2;Object.assign(N[c],{core:true,ang:a,pos:new THREE.Vector3(Math.cos(a)*RING,0,Math.sin(a)*RING)})});
Object.assign(N.XRP,{pos:new THREE.Vector3(),core:true,ang:0});
// $BCHAMP landmark: inner plaza between XRP and the core ring, opposite the BURN district
if(N.BCHAMP){const a=Math.PI/2+Math.PI/CORE.length;Object.assign(N.BCHAMP,{core:true,landmark:true,ang:a,pos:new THREE.Vector3(Math.cos(a)*122,0,Math.sin(a)*122)})}
if(planet&&E.ranked){
 const outer=E.nodes.filter(n=>!n.pos&&!n.promoted);
 rankedPlanetPlots(outer.length).forEach((p,i)=>Object.assign(outer[i],{
  parent:p.parent,ang:p.ang,pos:new THREE.Vector3(p.x,0,p.z),minor:true
 }));
}
const kids={};E.nodes.filter(n=>!n.pos&&!n.promoted).forEach(n=>{const ps=pools.filter(p=>p.a===n.name||p.b===n.name).sort((a,b)=>b.tvl_xrp-a.tvl_xrp);
 const par=ps.map(p=>p.a===n.name?p.b:p.a).find(x=>N[x].core&&x!=='XRP')||'BURN';n.parent=par;(kids[par]=kids[par]||[]).push(n)});
Object.entries(kids).forEach(([par,ks])=>{const P0=N[par];ks.sort((a,b)=>b.tvl-a.tvl).forEach((n,i)=>{const a=P0.ang+(i-(ks.length-1)/2)*.1;const r=RING+92+(i%2)*38;
 n.ang=a;n.pos=new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r);n.minor=true})});
// ---------- tower scale: height = log10(market cap), one fixed ruler for every token (100 XRP -> 12 u, +15.4 u per 10x, 1B XRP ~ 120 u);
// footprint AREA = TVL (width = sqrt of TVL relative to the deepest non-XRP token). XRP is the hub and keeps its own fixed size.
const mcOf=n=>n.name==='XRP'?null:n.mcap!=null?n.mcap:n.mcap_amm!=null?n.mcap_amm:null;
let MAXT=Math.max(1,...E.nodes.filter(n=>n.name!=='XRP'&&!n.promoted).map(n=>n.tvl||0));   // promoted districts never re-scale the existing towers
function towerH(n){if(n.name==='XRP')return 125;const v=n.mc!=null?n.mc:n.tvl;return Math.min(122,Math.max(12,12+15.4*(Math.log10(Math.max(100,v||0))-2)))}
function towerWClassic(n){return n.name==='XRP'?11:+(2+7.5*Math.sqrt(Math.min(1,Math.max(0,n.tvl||0)/MAXT))).toFixed(2)}
// tower shape (tower-shape-core.mjs, Derrik Nov 28): base width = total AMM liquidity on an ABSOLUTE log ruler, fitted to the plot the
// district already has (n.wMax: positions and district radii never move); height = the same mcap ruler as towerH. ?shape=classic = old sqrt ruler.
const SHAPE=shapeMode(location.search)==='shaped';window.__shapeMode=SHAPE?'shaped':'classic';
function towerW(n){return n.name==='XRP'?11:SHAPE&&n.wMax!=null?towerShape(n.tvl,n.mc,{maxW:n.wMax}).w:towerWClassic(n)}
const PZC={kings:0xffc44d,grinders:0x3dff8a,degens:0xc04dff};E.nodes.forEach(n=>{if(n.promoted)n.minor=true});
E.nodes.forEach((n,i)=>{const th=(planet?{c:n.name==='XRP'?planet.accent:i%3?planet.color:planet.accent}:THEME[n.name])||(n.promoted?{c:PZC[n.promoted.q]||0xffc44d}:{c:MINORC[i%MINORC.length]});n.th=th;n.col=new THREE.Color(th.c);
 // HEIGHT = market cap in XRP (circulating supply x AMM price, log scale); BASE WIDTH = pool TVL in XRP (sqrt scale)
 n.mc=mcOf(n);n.h=towerH(n);
 n.w=towerWClassic(n);
 n.distR=n.name==='XRP'?66:n.minor?n.w*3.4+5:n.landmark?n.w*2.4+14:n.w*3+28;   // district radius from the classic width: every plot stays where it was
 if(SHAPE&&n.name!=='XRP'){n.wMax=+plotMaxW(n.distR,n.minor).toFixed(2);const sh=towerShape(n.tvl,n.mc,{maxW:n.wMax});n.w=sh.w;n.h=sh.h;n.grade=sh.grade;n.pencil=sh.pencil;n.shapeQ=sh.q}});
window.__towerShapes=()=>E.nodes.filter(n=>n.name!=='XRP').map(n=>({name:n.name,tvl:n.tvl,mc:n.mc,w:n.w,h:n.h,grade:n.grade||'classic',pencil:!!n.pencil,regrades:n.regrades||0,wMax:n.wMax,promoted:!!n.promoted,x:n.pos?+n.pos.x.toFixed(1):null,z:n.pos?+n.pos.z.toFixed(1):null}));
// promoted districts: just outside the Meme Circle quarter, beside their own zone's wedge (memes-promote-core.mjs), clear of everything
{const PN=E.nodes.filter(n=>n.promoted);if(PN.length){const cen=PROMO_HOME,a0=quarterA0(cen),taken=BASE_NODES.filter(n=>n.pos).map(n=>({x:n.pos.x,z:n.pos.z,r:n.distR}));
 const P=placePromoted(PN.map(n=>({name:n.name,q:n.promoted.q,r:n.distR})),{cen,a0,taken}),by=new Map(P.map(p=>[p.name,p]));
 const lost=new Set(PN.filter(n=>!by.has(n.name)).map(n=>n.name));if(lost.size){E.nodes=E.nodes.filter(n=>!lost.has(n.name));E.pools=E.pools.filter(p=>!lost.has(p.a)&&!lost.has(p.b));for(const k of lost)delete N[k];pools=pools.filter(p=>N[p.a]&&N[p.b])}
 PN.forEach(n=>{const p=by.get(n.name);if(!p)return;n.pos=new THREE.Vector3(p.x,0,p.z);n.ang=Math.atan2(p.z,p.x);n.promoZone=p.zone});
 window.__memesPromote={cen,a0,keys:new Set(PN.filter(n=>by.has(n.name)).map(n=>n.key)),nodes:PN.filter(n=>by.has(n.name)).map(n=>({name:n.name,key:n.key,q:n.promoted.q,rank:n.promoted.rank,x:n.pos.x,z:n.pos.z,r:n.distR})),unplaced:[...lost]}}}

await stage(0.12,'Sky & terrain');
// ---------- sky, moon, stars, aurora, mountains ----------
const sky=new THREE.Mesh(new THREE.SphereGeometry(3000,48,24),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:U,defines:vistaDefines(),
vertexShader:`varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:`uniform float t,day,flash,storm,emberVista;uniform vec3 sunD;varying vec3 d;${NOISE}
void main(){float y=max(d.y,0.);vec3 night=mix(vec3(.02,.03,.09),vec3(.004,.006,.02),pow(max(0.,y),.5));
vec2 p=d.xz/(d.y+.25);float neb=fbm(p*1.2+vec2(t*.003,0.));vec3 nebc=mix(vec3(.25,.05,.4),vec3(.02,.2,.45),fbm(p*.7+3.))*smoothstep(.45,.9,neb)*.55*(1.-storm);
float aur=smoothstep(.02,.3,y)*(1.-smoothstep(.22,.65,y))*smoothstep(-.2,.6,-d.z);float band=sin(d.x*9.+fbm(vec2(d.x*3.,t*.05))*6.+t*.2)*.5+.5;
vec3 aurc=mix(vec3(0.,1.,.6),vec3(.3,.4,1.),y*2.)*aur*band*fbm(vec2(d.x*12.,t*.1+y*4.))*.9*(1.-storm*.9)*(1.-day);
vec3 c=night+nebc*(1.-day)+aurc;vec3 dayc=mix(vec3(.62,.74,.88),vec3(.16,.36,.74),pow(max(0.,y),.55));vec3 sd=sunD;float sdt=max(dot(d,sd),0.);
dayc+=vec3(1.,.92,.75)*(pow(sdt,1400.)*8.+pow(sdt,90.)*.5+pow(sdt,8.)*.18);
float cu=fbm(p*.32+vec2(t*.012,t*.004));
#ifdef LOWQ
float cmk=smoothstep(.6,.82,cu)
#else
float cmk=smoothstep(.52,.78,cu)
#endif
*smoothstep(.0,.14,y)*(1.-storm);
vec3 cloud=mix(vec3(.7,.74,.82),vec3(1.,.99,.97),smoothstep(.5,.9,fbm(p*1.1+1.7)))+vec3(1.,.85,.6)*pow(sdt,6.)*.4;dayc=mix(dayc,cloud,cmk*.8);
float gh=smoothstep(.02,.15,day)*(1.-smoothstep(.18,.42,day));
vec3 ncl=mix(vec3(.03,.035,.06)*(.7+cu*.5),mix(vec3(.55,.32,.38),vec3(1.,.55,.3),pow(sdt,3.))*(.55+cu*.4),gh*1.6);c=mix(c,ncl,cmk*.7*(1.-day));
c=mix(c,dayc,day);
float se=smoothstep(-.05,.03,sd.y)*(1.-storm*.9);vec3 sc=mix(vec3(1.,.42,.12),vec3(1.,.95,.82),smoothstep(.15,.6,day));
c+=sc*(smoothstep(.9993,.9996,sdt)*1.6*(1.-cmk*.6)+pow(sdt,400.)*.45+pow(sdt,30.)*.06)*se*(1.-day*.5);c+=vec3(1.,.48,.22)*pow(1.-y,5.)*gh*.5*(1.-storm);
float cl=fbm(p*.9+vec2(t*.02,t*.01));c=mix(c,mix(vec3(.04,.045,.06),vec3(.45,.47,.5),day)*(.6+cl*.6),storm*smoothstep(.3,.7,cl+.2));
#ifdef EMBER_VISTA
// Use the existing low sun and cloud field; no extra noise samples, sky layers or pass.
float hor=1.-y,hor2=hor*hor,sun2=sdt*sdt;
float glow=hor2*hor2*(.32+.68*sun2*sdt);
vec3 dusk=c*vec3(.57,.56,.62)+vec3(.43,.155,.035)*glow;
// Higher sky stays in the cool blue hour; the brighter clouds catch the low sun.
dusk+=vec3(.12,.047,.015)*cmk*sun2;
c=mix(c,dusk,emberVista);
#endif
c+=vec3(.6,.65,1.)*flash*(.4+cl);c+=vec3(.25,.1,.05)*pow(max(0.,1.-y),8.)*(1.-day);gl_FragColor=vec4(c,1.);}`}));sky.userData.estatesKeep=true;S.add(sky);
const moonTexOld=0&&(()=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');const g=x.createRadialGradient(128,128,40,128,128,128);g.addColorStop(0,'rgba(220,230,255,1)');g.addColorStop(.42,'rgba(200,215,255,.95)');g.addColorStop(.47,'rgba(150,170,255,.25)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,256,256);
 x.globalAlpha=.12;x.fillStyle='#4a5a8a';for(let i=0;i<14;i++){x.beginPath();x.arc(90+rnd()*80,90+rnd()*80,4+rnd()*14,0,7);x.fill()}return new THREE.CanvasTexture(c)})();
// moon: real lunar phase (synodic 29.53 d from the 2000-01-06 new moon), soft crater mottling, separate additive glow
const moonPh=(((Date.now()-947182440000)/864e5)%29.530588)/29.530588;
const moonTex=(()=>{const N=256,c=document.createElement('canvas');c.width=c.height=N;const x=c.getContext('2d'),R0=74,m=N/2;
 x.fillStyle='rgba(40,50,80,.55)';x.beginPath();x.arc(m,m,R0,0,7);x.fill();   // earthshine on the dark side
 x.save();x.beginPath();const k=Math.cos(moonPh*2*Math.PI),wax=moonPh<.5;   // lit region = half disc + terminator ellipse
 x.arc(m,m,R0,-Math.PI/2,Math.PI/2,!wax);x.ellipse(m,m,Math.abs(k)*R0,R0,0,Math.PI/2,-Math.PI/2,(k>0)!==wax);x.closePath();
 const g=x.createRadialGradient(m-20,m-20,10,m,m,R0);g.addColorStop(0,'#f4f6ff');g.addColorStop(1,'#bcc8ec');x.fillStyle=g;x.fill();x.clip();
 x.globalAlpha=.13;x.fillStyle='#4a5a8a';for(let i=0;i<16;i++){x.beginPath();x.arc(m-50+rnd()*100,m-50+rnd()*100,4+rnd()*13,0,7);x.fill()}x.restore();return new THREE.CanvasTexture(c)})();
const glowTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(190,210,255,.55)');g.addColorStop(.3,'rgba(150,175,255,.18)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c)})();
const moon=new THREE.Sprite(new THREE.SpriteMaterial({map:moonTex,fog:false,depthWrite:false,transparent:true}));moon.scale.setScalar(230);moon.renderOrder=-1;S.add(moon);
const moonGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,fog:false,depthWrite:false,transparent:true,blending:THREE.AdditiveBlending}));moonGlow.scale.setScalar(900);moonGlow.renderOrder=-2;S.add(moonGlow);
function placeSky(day,storm){const h=phxHourA(),y=Math.max(-.3,Math.min(.85,day*.95-.18)),am=h>=2&&h<12.5&&!Q.has('tod'),xz=Math.sqrt(1-y*y);
 U.sunD.value.set((am?-.58:.58)*xz,y,-.81*xz).normalize();const mv=V3(-U.sunD.value.x*.4,Math.max(.16,.3-y*.35),-.85).normalize().multiplyScalar(2000);
 moon.position.copy(mv);moonGlow.position.copy(mv);const nm=Math.min(1,Math.max(0,(.55-day)/.4))*(1-storm*.85);moon.material.opacity=Math.max(nm,(1-day)*.2);moonGlow.material.opacity=nm*(.35+.65*Math.sin(moonPh*Math.PI));
 moonL.position.copy(mv).multiplyScalar(.25);}
function phxHourA(){const d=new Date(Date.now()-7*3600e3);return d.getUTCHours()+d.getUTCMinutes()/60}
const stars=(()=>{const N=TIER==='low'?1400:TIER==='medium'?3200:5200,g=new THREE.BufferGeometry(),p=[],c=[],q=[];for(let i=0;i<N;i++){const th=rnd()*6.283,ph=Math.acos(rnd()*.95);const r=2600;p.push(r*Math.sin(ph)*Math.cos(th),r*Math.cos(ph),r*Math.sin(ph)*Math.sin(th));const k=.6+rnd()*.4,w=rnd();c.push(k*(w<.15?1:.85+w*.15),k*(w>.9?.85:1),1);q.push(rnd()*6.283,rnd()<.06?3.2:1.2+rnd()*1.4)}
 g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.setAttribute('tw',new THREE.Float32BufferAttribute(q,2));
 const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,vertexColors:true,uniforms:{t:U.t,opacity:{value:1},pr:{value:R.getPixelRatio()}},
  vertexShader:`attribute vec2 tw;uniform float t,pr;varying vec3 vc;varying float a;void main(){vc=color;float s=sin(t*(1.3+fract(tw.x)*2.)+tw.x*7.);a=.55+.45*s;gl_PointSize=tw.y*pr*(.85+.25*s);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float opacity;varying vec3 vc;varying float a;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d);if(r>.25)discard;gl_FragColor=vec4(vc,opacity*a*(1.-r*3.2));}`});
 const s=new THREE.Points(g,m);s.frustumCulled=false;S.add(s);m.uniforms.opacity.value=1;s.material.__op=m.uniforms.opacity;return s})();
const shoot={line:new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(1,0,0)]),new THREE.LineBasicMaterial({color:0xcfe8ff,fog:false,transparent:true,opacity:0})),t:-1};shoot.line.frustumCulled=false;S.add(shoot.line);
{const geo=new THREE.BufferGeometry(),pos=[],col=[],idx=[];let base=0;
 [[1500,70,0x0a1230],[1750,120,0x070c20],[2050,190,0x050914]].forEach(([r,amp,hex],L)=>{const cc=new THREE.Color(hex),seg=360;
  for(let i=0;i<=seg;i++){const a=i/seg*Math.PI*2;const n=Math.abs(Math.sin(a*(5+L*2)+L)*.5+Math.sin(a*23+L*3)*.3+Math.sin(a*51+L)*.2);const h=amp*(.3+n);
   pos.push(Math.cos(a)*r,-60,Math.sin(a)*r,Math.cos(a)*r,h,Math.sin(a)*r);col.push(cc.r*.5,cc.g*.5,cc.b*.5,cc.r*1.1+.01,cc.g*1.1+.015,cc.b*1.2+.03);
   if(i<seg){const k=base+i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2)}}base+=(seg+1)*2});
 geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.setIndex(idx);
 S.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:2,fog:false})))}

// ---------- ground: reflector + data-driven surface shader (streets, scorched/frost zones, puddles) ----------
const GROUND=1420;
if(LV.reflect){const ref=new Reflector(new THREE.CircleGeometry(560,64),{textureWidth:1024,textureHeight:1024,color:0x0a0e1a});ref.rotation.x=-Math.PI/2;ref.position.y=-.5;S.add(ref)}
const zoneU=BASE_NODES.map(n=>new THREE.Vector4(n.pos.x,n.pos.z,n.distR,n.th.fire?n.th.fire:n.th.ice?-1:0));
const groundMat=new THREE.ShaderMaterial({defines:CIVIC_GROUND?{CIVIC_GROUND:''}:{},transparent:true,depthWrite:false,fog:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,uniforms:{...fogU(),zones:{value:zoneU},refl:{value:LV.reflect?1:0},t:U.t,day:U.day,wet:U.wet,flash:U.flash},
 vertexShader:`varying vec2 v;\n${FOGV}\nvoid main(){v=vec2(position.x,-position.y);vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform float t,day,wet,flash,refl;uniform vec4 zones[${zoneU.length}];varying vec2 v;\n#include <fog_pars_fragment>\n${NOISE}
 void main(){vec2 p=v;float d=length(p);vec3 base=mix(vec3(.014,.018,.032),vec3(.105,.11,.122),day);float a=refl>.5?mix(.84,1.,smoothstep(420.,555.,d)):1.;
 vec2 g=abs(fract(p/14.)-.5);float grid=smoothstep(.485,.5,max(g.x,g.y))*.5;
 vec2 blk=floor(p/42.);float bt=h21(blk);vec2 tl=abs(fract(p/2.8)-.5);float seam=smoothstep(.47,.5,max(tl.x,tl.y));
 vec3 pave=base*(.93+.14*bt)*(1.-.22*seam)*(.9+.2*vn(p*.7));pave=mix(pave,pave*vec3(1.06,1.,.92),day*bt);
 vec3 c=mix(pave,base,smoothstep(380.,700.,d))+vec3(.5,.2,.06)*grid*.22*exp(-d*.004)*(.5+.5*sin(d*.04-t*1.2))*(1.-day*.8);
 ${CIVIC_GROUND_GLSL}
 c+=vec3(.0,.02,.04)*fbm(p*.08);
 for(int i=0;i<${zoneU.length};i++){vec4 z=zones[i];float zd=length(p-z.xy);float inside=1.-smoothstep(z.z*.7,z.z,zd);
#ifdef CIVIC_GROUND
  civicCourt=max(civicCourt,inside*.72);
  groundTransmission*=1.-inside*.2;
#endif
  float ring1=(1.-smoothstep(.0,.9,abs(zd-z.z*.62)))+(1.-smoothstep(0.,.9,abs(zd-z.z*.98)));c+=vec3(.5,.7,1.)*ring1*.2*inside*(1.-day*.6);
  c=mix(c,c*.6+vec3(.02,.025,.04),inside*.5);
  if(z.w>.5){float s=z.w;float burn=smoothstep(z.z*(1.+.35*s)+10.,0.,zd);float n=fbm(p*.18+vec2(t*.05,0.));float e=smoothstep(.62,.8,fbm(p*.6-t*.15))*burn;
 #ifdef CIVIC_GROUND
   groundTransmission*=1.-burn*.8;
 #endif
   c=mix(c,vec3(.05,.015,.005),burn*.8);c+=vec3(1.,.3,.05)*e*(1.2+s*.6)*(.6+.4*sin(t*3.+n*20.))+vec3(.4,.08,.0)*burn*n*.4*s;}
  if(z.w<-.5){float fr=1.-smoothstep(0.,z.z*1.4+8.,zd);float cr=(1.-smoothstep(.0,.04,abs(fbm(p*.25)-.5)))+(1.-smoothstep(0.,.03,abs(vn(p*.9)-.5)))*.6;
 #ifdef CIVIC_GROUND
   groundTransmission*=1.-fr*.55;
 #endif
   c=mix(c,vec3(.12,.2,.32),fr*.55);c+=vec3(.4,.75,1.)*cr*fr*.5;}}
#ifdef CIVIC_GROUND
 // Apply the forecourt tint through the original blend transmission, so no
 // later district can paint over a preceding district's fire/frost effects.
 c+=(courtStone-serviceStone)*civicCourt*civicMix*groundTransmission;
#endif
 float pud=smoothstep(.55,.7,fbm(p*.05))*wet;a*=1.-pud*.45*refl;c=mix(c,c*.6+vec3(.03,.05,.1),pud);
 vec2 cell=floor(p/3.);vec2 f=fract(p/3.)-.5;float ph=fract(t*.9+h21(cell));float rip=(1.-smoothstep(.0,.05,abs(length(f)-ph*.5)))*(1.-ph)*wet*step(.5,h21(cell+7.));c+=vec3(.5,.7,1.)*rip*.6;
 c+=vec3(.5,.55,.8)*flash*.15;gl_FragColor=vec4(c,a);if(any(isnan(gl_FragColor))||any(isinf(gl_FragColor)))gl_FragColor=vec4(0.);\n${TAIL}\n}`});
const ground=new THREE.Mesh(new THREE.CircleGeometry(GROUND,96),groundMat);ground.rotation.x=-Math.PI/2;ground.position.y=.02;ground.renderOrder=-1;S.add(ground);

// ---------- river ring around the XRP hub ----------
const RIVER_BR={value:Array.from({length:24},()=>new THREE.Vector2())};   // avenues crossing the river: unit directions, filled once the streets exist (deck = the road below, ember rails)
const river=new THREE.Mesh(new THREE.RingGeometry(75,87,160,1),new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:true,uniforms:{...fogU(),t:U.t,day:U.day,brd:RIVER_BR,storm:U.storm},
 vertexShader:`varying vec2 v;\n${FOGV}\nvoid main(){v=position.xy;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform float t,day;uniform vec2 brd[24];varying vec2 v;\n#include <fog_pars_fragment>\n${NOISE}\n${SFX.water.fpars}
 void main(){vec2 w=vec2(v.x,-v.y);float rail=0.;for(int i=0;i<24;i++){vec2 d=brd[i];if(dot(d,d)<.5)continue;float lat=abs(w.x*d.y-w.y*d.x);if(dot(w,d)>0.){if(lat<4.8)discard;rail=max(rail,1.-smoothstep(.05,.3,abs(lat-5.)));}}
 float a=atan(v.y,v.x);float r=length(v);vec2 q=vec2(a*90.,r*1.5);float flow=fbm(q*.15+vec2(t*.6,0.));float sp=smoothstep(.8,.95,vn(q*.9+vec2(t*2.,0.)));
 float edge=(1.-smoothstep(0.,1.2,abs(r-75.)))+(1.-smoothstep(0.,1.2,abs(r-87.)));vec3 c=mix(vec3(.0,.04,.1),vec3(.0,.2,.4),flow)+vec3(.4,.9,1.)*sp*.7+vec3(.2,.9,1.)*edge*.55;
 c=mix(c,vec3(.2,.35,.45),day*.5);${SFX.water.fmain}c=mix(c,vec3(1.,.45,.12)*(1.4-day*.7),rail);gl_FragColor=vec4(c,max(.55+edge*.2,rail));\n${TAIL}\n}`}));
river.rotation.x=-Math.PI/2;river.position.y=.12;S.add(river);

// ---------- building material: shader windows, fake AO, top-edge glow (instanced + non-instanced) ----------
function bMat(color=0xffffff,dens=1,lit=0,emberCore=0){return new THREE.ShaderMaterial({fog:true,defines:vistaDefines(),uniforms:{...fogU(),c:{value:new THREE.Color(color)},d:{value:dens},uLit:{value:lit},t:U.t,day:U.day,flash:U.flash,sfxWet:U.wet,storm:U.storm,emberVista:U.emberVista,uEmberCore:{value:emberCore}},   // lit: extra lit-window share (grand towers), a uniform so every facade keeps ONE program
 vertexShader:`varying vec3 wp,wn,vC,vN,vV;varying float ly;\n${FOGV}\nvoid main(){mat4 M=modelMatrix;\n#ifdef USE_INSTANCING\nM=modelMatrix*instanceMatrix;\n#endif\n
 vec4 w=M*vec4(position,1.);wp=w.xyz;wn=normalize(transpose(inverse(mat3(M)))*normal);ly=position.y;\n#ifdef USE_INSTANCING_COLOR\nvC=instanceColor;\n#else\nvC=vec3(1.);\n#endif\nvec4 mvPosition=viewMatrix*w;vV=-mvPosition.xyz;vN=normalize((viewMatrix*vec4(wn,0.)).xyz);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform vec3 c;uniform float d,t,day,flash,uLit,emberVista,uEmberCore;varying vec3 wp,wn,vC,vN,vV;varying float ly;\n#include <fog_pars_fragment>\n${NOISE}\n${SFX.base.fpars}
 // procedural facade: glass curtain wall w/ mullions + floor bands, gradient-sky reflection, random lit windows (more at night), distance LOD, base AO. NaN-safe (clamped pow/normalize).
 void main(){vec3 col=c*vC;vec3 o=mix(vec3(.016,.02,.038),vec3(.12,.135,.16),day);vec3 N=normalize(wn+vec3(0.,1e-5,0.)),vw=normalize(cameraPosition-wp+vec3(1e-4));
 float ndv=clamp(abs(dot(N,vw)),0.,1.),fr=pow(1.-ndv,3.);
 if(abs(N.y)<.6){vec2 uv=vec2(abs(N.x)>abs(N.z)?wp.z:wp.x,wp.y)*vec2(.95,.75)*d;vec2 cell=floor(uv),f=fract(uv);
  float win=step(.16,f.x)*step(f.x,.84)*step(.22,f.y)*step(f.y,.78);float lit=step(mix(.42,.78,day)-uLit,h21(cell+floor(t*.04+h21(cell)*30.)));lit*=mix(.2,1.,step(.28,h21(vec2(cell.y*1.9+7.,floor((wp.x+wp.z)*.09)))));float warm=step(.8,h21(cell*3.1));
  vec3 wc=mix(col,vec3(1.,.82,.58),warm*.65)*(.25+.55*h21(cell*1.7))*(1.-day*.75);
 #ifdef LOWQ
  o+=wc*win*lit;
 #else
  float lod=1.-smoothstep(200.,520.,length(cameraPosition-wp));
  vec3 R=reflect(-vw,N);float sk=clamp(R.y*.5+.5,0.,1.);
  vec3 env=mix(mix(vec3(.09,.05,.07),vec3(.34,.33,.36),day),mix(vec3(.012,.018,.05),vec3(.1,.17,.3),day),sk)+vec3(1.,.42,.12)*exp(-(R.y-.03)*(R.y-.03)/.0049)*mix(.22,.1,day);
  float band=step(.86,f.y)+step(f.y,.1);float mull=1.-win;
  vec3 glass=env*(.15+.55*fr)+wc*lit*1.15;vec3 metal=(mix(vec3(.028,.031,.042),vec3(.21,.225,.25),day)+col*.035+env*.16*fr)*(.9+.2*h21(vec2(floor(uv.x*2.+f.y*.2),floor(wp.y*9.))));
  vec3 det=mix(metal*(1.+band*.35),glass,win);
  vec3 far=env*(.15+.5*fr)+wc*.42*(1.-day*.5);
  o+=mix(far,det,lod);
 #endif
#ifdef EMBER_VISTA
  // Dark glass and brushed steel between the original colored panes. Sparse vertical
  // amber window stacks on the two fire landmarks only, drawn inside the same shader.
  vec3 steel=o*vec3(.68,.76,.88)+vec3(.018,.024,.034)*fr;
  vec3 duskGlass=steel+vec3(.30,.125,.036)*win*lit*warm*.55;
  if(uEmberCore>.5){float warmStack=smoothstep(.70,.9,h21(vec2(cell.x,11.7)))*win;
   #ifndef LOWQ
   warmStack*=lod;
   #endif
   #ifdef EMBER_ARCHITECTURE
    // Focal skyscrapers: graphite pilasters, bronze slab seams and cool glass.
    // Repeat every fifth window column; the amber windows remain sparse and
    // run uninterrupted up the shaft. No additional raymarch, mesh or texture.
    float g=fract(uv.x*.2),pier=1.-smoothstep(.035,.09,min(g,1.-g));
    float slab=1.-smoothstep(.018,.055,min(f.y,1.-f.y));
    vec3 glass=steel*.82+vec3(.025,.038,.057)*(.30+.70*fr);
    vec3 frame=vec3(.035,.040,.046)+vec3(.055,.060,.065)*fr;
    duskGlass=mix(glass,frame,max(pier,slab*.75));
    duskGlass+=vec3(.75,.26,.052)*warmStack*(1.-pier)*mix(.28,.78,lit);
   #else
    duskGlass+=vec3(.78,.29,.055)*warmStack*mix(.52,1.,lit);
   #endif
  }
  o=mix(o,duskGlass,emberVista);
#endif
  float trimGain=1.;
 #ifdef EMBER_ARCHITECTURE
  if(uEmberCore>.5)trimGain=mix(1.,.22,emberVista);
 #endif
  o+=col*smoothstep(.47,.5,ly)*1.2*trimGain;o+=col*step(.975,fract(wp.y*.07))*.35*(1.-day*.5)*trimGain;
  o+=vec3(1.,.4,.1)*(1.-smoothstep(.0,.06,abs(fract(wp.y*.045+.5)-.5)*22.2-.04))*mix(.9,.12,day)*step(8.,wp.y)*trimGain;}
 else o+=col*.05;
 float shop=0.;if(abs(N.y)<.6&&wp.y<3.65&&wp.y>.02){float u=(abs(N.x)>abs(N.z)?wp.z:wp.x)/3.4;float fu=fract(u),cid=floor(u)+floor(wp.x*.013)*17.+floor(wp.z*.013)*31.;
  float pane=step(.07,fu)*step(fu,.93)*step(.22,wp.y)*step(wp.y,2.75);float on=step(.22,h21(vec2(cid,7.3)));
  vec3 wi=mix(vec3(1.,.76,.48),col*1.3+vec3(.15),step(.62,h21(vec2(cid,2.1))));vec3 skyR=mix(vec3(.02,.03,.06),vec3(.26,.3,.38),day)*(.3+.7*fr);
  vec3 sf=mix(vec3(.035,.035,.045),vec3(.24,.24,.26),day)*(1.-pane)+pane*(wi*on*(.95-.55*day)*(.55+.45*smoothstep(.22,2.5,wp.y))+skyR);
  float sg=step(2.95,wp.y)*step(wp.y,3.45)*step(.45,h21(vec2(cid,5.)));sf=mix(sf,col*(1.5-day*.7)+vec3(.05),sg);
  float awn=step(2.78,wp.y)*step(wp.y,2.95);sf=mix(sf,mix(vec3(.5,.12,.08),vec3(.1,.3,.5),step(.5,h21(vec2(cid,9.))))*(.5+.5*day),awn*step(.4,h21(vec2(cid,3.))));
#ifdef EMBER_STREET
  // Street-level scale: graphite window recesses, masonry pilasters and
  // a narrow shaded cornice. All details stay inside the existing surface.
  float bay=fract(u),post=1.-smoothstep(.055,.095,min(bay,1.-bay));
  float glassPane=smoothstep(.12,.15,bay)*(1.-smoothstep(.85,.88,bay))*smoothstep(.4,.48,wp.y)*(1.-smoothstep(2.63,2.7,wp.y));
  float mullion=1.-smoothstep(.012,.025,abs(bay-.5));
  float joints=1.-smoothstep(.015,.04,abs(fract(wp.y/.42)-.5));
  vec3 masonry=mix(vec3(.055,.050,.047),vec3(.25,.225,.19),day)*(.87+.13*h21(vec2(cid,floor(wp.y/.42))));
  masonry*=1.-joints*.18;
  vec3 recess=vec3(.009,.014,.021)+skyR*.38+vec3(.33,.17,.068)*on*(1.-day*.72)*smoothstep(.45,1.45,wp.y);
  recess=mix(recess,vec3(.028,.033,.04),mullion*.92);
  vec3 grounded=mix(masonry,recess,glassPane*(1.-post));
  float cornice=smoothstep(2.74,2.79,wp.y)*(1.-smoothstep(2.97,3.05,wp.y));
  grounded=mix(grounded,vec3(.032,.035,.04),cornice);
  float signBand=smoothstep(3.1,3.15,wp.y)*(1.-smoothstep(3.37,3.42,wp.y));
  grounded+=col*.16*signBand*sg;
  float nearStreet=1.-smoothstep(45.,105.,length(cameraPosition-wp));
  sf=mix(sf,grounded,emberVista*nearStreet);
#endif
  o=sf;shop=1.;}
 o*=mix((.3+.7*smoothstep(0.,6.,wp.y))*(.6+.4*smoothstep(0.,22.,wp.y)),1.,shop);o+=col*fr*.3;o+=vec3(.6,.65,1.)*flash*.25;${SFX.base.fmain}o=clamp(o,0.,16.);gl_FragColor=vec4(o,1.);\n${TAIL}\n}`})}
const matCache={};const towerMat=c=>matCache[c]||(matCache[c]=bMat(c,1.15));
const stdCache={};const neonStd=(c,k)=>stdCache[c+'_'+k]||(stdCache[c+'_'+k]=new THREE.MeshStandardMaterial({color:0x0b1020,emissive:c,emissiveIntensity:k,metalness:.9,roughness:.3}));

await stage(0.3,'Raising towers');
// Classical landmarks share two small local albedos. BURN uses them by
// default; on failure the original profile falls back safely.
const MAUSOLEUM_PROFILES_ACTIVE=E.nodes.map(n=>mausoleumProfile(n,Q,planet)).filter(Boolean);
const MAUSOLEUM_TEXTURES=MAUSOLEUM_PROFILES_ACTIVE.length?await loadMausoleumTextures(THREE,R):null;
const MAUSOLEUM_ARTS=new Map();
for(const profile of MAUSOLEUM_PROFILES_ACTIVE)MAUSOLEUM_ARTS.set(profile.name,profile.order==='burn'?await loadMausoleumArt(THREE,document,R,MAUSOLEUM_TEXTURES):makeCompanionArt(THREE,document,R,profile,MAUSOLEUM_TEXTURES,COMPANION_LITE));
// ---------- towers (hero buildings) ----------
const pick=[],colliders=[],anim=[],labelEls=[];
const segGeo=new THREE.CylinderGeometry(.82,1,1,4,1);segGeo.rotateY(Math.PI/4);
const LOCKT=[[0,'Under construction'],[.15,'Framed'],[.4,'Standard'],[.7,'Premium'],[.92,'Flagship']];
const lockTier=L=>{let t=0;LOCKT.forEach(([th],i)=>{if(L>=th)t=i});return t};
const TDENS=[.6,.85,1.15,1.35,1.55];const tierMat=(c,t,key=0)=>{const id=c+'|'+t+(key?'|ember':'');return matCache[id]||(matCache[id]=bMat(c,TDENS[t],0,key))};const grandMat=(c,t,key=0)=>{const id=c+'|'+t+'|g'+(key?'|ember':'');return matCache[id]||(matCache[id]=bMat(c,TDENS[t],.2,key))};   // grand: same program, more lit windows
// shared tier part materials (keeps batching keys identical across towers)
const PM={scaf:new THREE.LineBasicMaterial({color:0xffb000,transparent:true,opacity:.5}),warn:new THREE.SpriteMaterial({map:GT,color:0xffa000,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true}),
 glass:new THREE.MeshStandardMaterial({color:0x9fd8ff,metalness:.95,roughness:.08,transparent:true,opacity:.22,depthWrite:false}),chrome:new THREE.MeshStandardMaterial({color:0xdfe8ff,metalness:1,roughness:.18}),
 padM:new THREE.MeshStandardMaterial({color:0x10182c,metalness:.8,roughness:.3})};
const WARN=[[],[]];const scafGeo=new THREE.EdgesGeometry(new THREE.BoxGeometry(1,1,1,1,3,1));
function tierParts(n,g,si,y,spH,cw,sides){const T=n.tier,col=n.col;if(n.grade==='plain'&&T>=2)return;   // plain / pencil towers stay plain (no glass sheath, trims or flagship crown)
 if(T<=1){// under construction: amber scaffold cage on the upper body + blinking work lights + tower crane
  const top=si[si.length-1],cover=T===0?si.slice(-2):[top];cover.forEach(q=>{const sc=new THREE.LineSegments(scafGeo,PM.scaf);sc.scale.set(q.cw*2.25,q.sh*1.02,q.cw*2.25);sc.position.y=q.y+q.sh/2;g.add(sc)});
  const ly=top.y+top.sh;if(!HT_RB)for(let k=0;k<(n.minor?1:2);k++)WARN[k].push(n.pos.x+(k?-1:1)*top.cw*1.1,ly+.5,n.pos.z);
  if(!n.minor){const mast=new THREE.Mesh(new THREE.BoxGeometry(.5,spH*1.4,.5),PM.chrome);mast.position.set(top.cw*.6,y+spH*.7,0);g.add(mast);
   const jib=new THREE.Mesh(new THREE.BoxGeometry(n.w*3.2,.35,.35),PM.chrome);jib.position.set(top.cw*.6+n.w*.9,y+spH*1.4,0);g.add(jib)}
  return}
 if(T>=3){// premium: glass curtain wall + chrome trims; flagship adds crown, light strips and a landing pad
  si.forEach((q,i)=>{if(i===si.length-1&&n.minor)return;const gl=new THREE.Mesh(new THREE.CylinderGeometry(q.top*1.06,q.cw*1.06,q.sh*.96,sides,1,true),PM.glass);gl.position.y=q.y+q.sh/2;g.add(gl);
   const tr=new THREE.Mesh(new THREE.TorusGeometry(q.top*1.12,.12,4,sides*3),neonStd(n.th.c,1.2));tr.rotation.x=Math.PI/2;tr.position.y=q.y+q.sh;g.add(tr)});
  if(T>=4&&!n.minor){const crown=new THREE.Group();for(let k=0;k<6;k++){const a=k/6*Math.PI*2;const sp=new THREE.Mesh(new THREE.ConeGeometry(.35,spH*.55,4),PM.chrome);sp.position.set(Math.cos(a)*cw*.9,y+spH*.27,Math.sin(a)*cw*.9);g.add(sp)}
   const strip=new THREE.Mesh(new THREE.CylinderGeometry(.18,.18,si[0].sh*.9+si[1].sh,4),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.9}));strip.userData.noBatch=1;strip.position.set(n.w*1.02,(si[0].sh*.9+si[1].sh)/2,0);g.add(strip);
   const s2=strip.clone();s2.position.set(-n.w*1.02,s2.position.y,0);g.add(s2);anim.push(t=>{const o=.35+.65*(.5+.5*Math.sin(t*2.2+n.pos.z));strip.material.opacity=o});
   const pad=new THREE.Mesh(new THREE.CylinderGeometry(cw*1.5,cw*1.5,.25,24),PM.padM);pad.position.y=si[si.length-1].y+si[si.length-1].sh+.6;pad.position.x=0;
   const ring=new THREE.Mesh(new THREE.RingGeometry(cw*1.25,cw*1.45,24),new THREE.MeshBasicMaterial({color:0x3cf3ff,side:2}));ring.rotation.x=-Math.PI/2;ring.position.y=pad.position.y+.14;g.add(pad);g.add(ring)}}}
// signature crowns for the flagships (+ $BCHAMP landmark); cheap shared-material meshes, opaque, no transparency
const emberLandmark=n=>EMBER_ARCHITECTURE&&emberVistaCore(n.name);
function civicCrownGeometry(radius,height,sides){
 // A single bounded mesh per existing cone; the profile uses the same origin
 // as ConeGeometry and is faceted at its engineered setback shoulders.
 const points=emberCrownProfile(radius,height).map(([r,h])=>new THREE.Vector2(r,h));
 const indexed=new THREE.LatheGeometry(points,sides);const geo=indexed.toNonIndexed();indexed.dispose();geo.computeVertexNormals();
 // LatheGeometry inserts uv before normal; our static batching requires the
 // same attribute insertion order as the existing Cone/Box/Cylinder meshes.
 const uv=geo.getAttribute('uv');geo.deleteAttribute('uv');geo.setAttribute('uv',uv);return geo;
}
function signatureTop(n,g,y,spH,cw,civicCrown=false){const k=n.name,em=civicCrown?PM.padM:neonStd(n.th.c,emberLandmark(n)?EMBER_LANDMARK_TRIM.crown:2.2);
 if(k==='BURN'){for(let i=0;i<5;i++){const a=i/5*6.283;const h=spH*(.55+.25*(i%2)),geo=civicCrown?civicCrownGeometry(cw*.32,h,5):new THREE.ConeGeometry(cw*.32,h,5);const f=new THREE.Mesh(geo,em);f.position.set(Math.cos(a)*cw*.55,y+spH*.3,Math.sin(a)*cw*.55);f.rotation.set(Math.sin(a)*.25,0,-Math.cos(a)*.25);g.add(f)}}
 else if(k==='IMM'){const c=new THREE.Mesh(new THREE.OctahedronGeometry(cw*.75,0),em);c.scale.y=1.8;c.position.y=y+spH*.62;c.userData.noBatch=1;g.add(c);anim.push((t,dt)=>c.rotation.y+=dt*.4)}
 else if(k==='IMG'){const r=new THREE.Mesh(new THREE.TorusGeometry(cw*.95,cw*.12,6,32),em);r.position.y=y+spH*.55;r.userData.noBatch=1;g.add(r);anim.push((t,dt)=>r.rotation.y+=dt*.5)}
 else if(k==='XRPyro'){for(let i=0;i<3;i++){const a=i/3*6.283;const p=new THREE.Mesh(new THREE.CylinderGeometry(.12,cw*.22,spH*1.1,5),em);p.position.set(Math.cos(a)*cw*.6,y+spH*.55,Math.sin(a)*cw*.6);p.rotation.set(Math.sin(a)*.18,0,-Math.cos(a)*.18);g.add(p)}}
 else if(k==='BCHAMP'){const c=new THREE.Group();for(let i=0;i<5;i++){const a=i/5*6.283;const p=new THREE.Mesh(new THREE.ConeGeometry(cw*.2,spH*.45,4),em);p.position.set(Math.cos(a)*cw*.85,spH*.22,Math.sin(a)*cw*.85);c.add(p)}
  const band=new THREE.Mesh(new THREE.TorusGeometry(cw*.9,cw*.1,5,30),em);band.rotation.x=Math.PI/2;c.add(band);c.position.y=y+spH*.15;g.add(c)}}
let HT_RB=false;   // live restyle: heroTower(n,true) builds a tower's parts into a loose group (no label, light, roof units, warn lights or collider of its own)
function heroTower(n,rb){rb=rb===true;const g=new THREE.Group();if(!rb){g.position.copy(n.pos);S.add(g)}const col=n.col,a0=anim.length;
 const locked=pools.filter(p=>p.a===n.name||p.b===n.name).reduce((s,p)=>s+p.tvl_xrp*p.locked_pct/100,0)/Math.max(1,n.tvl);n.lockedShare=locked;const T=n.tier=n.name==='XRP'?4:lockTier(locked);
 // architecture by lock tier (base width n.w and total height n.h unchanged): 0 boxy concrete, 1 stepped setbacks, 2 tapered glass, 3+ twisted spires
 // tower shape grade (tower-shape-core.mjs): grand = stepped setbacks + richer lit facade + crown & taller spire (same draw count:
 // crown parts share the spire material, batchStatic merges them); plain / pencil = slim and plain (no fins, edges, glass or crowns)
 const GR=n.name==='XRP'?null:n.grade,grand=GR==='grand',plain=GR==='plain',pen=!!n.pencil;
 const SIL=n.name==='XRP'?2:grand?1:pen?2:Math.min(3,T),sides=n.name==='XRP'?12:grand?(n.minor?6:8):SIL===0?4:SIL===1?(n.minor?4:6):n.minor?6:8;
 let y=0,cw=n.w;const segs=n.minor?2:n.name==='XRP'?5:4;const key=EMBER_VISTA&&emberVistaCore(n.name)?1:0;const profile=mausoleumProfile(n,Q,planet),art=profile&&MAUSOLEUM_ARTS.get(profile.name),mausoleum=art&&profile,companion=mausoleum&&profile.order!=='burn';const mat=mausoleum?(n.mausoleumMat||(n.mausoleumMat=(companion?companionBodyMaterial:mausoleumBodyMaterial)(THREE,{art,node:n,profile:mausoleum,sides,silhouette:SIL,U,fogU,FOGV,TAIL}))):grand?grandMat(n.th.c,T,key):tierMat(n.th.c,T,key);const segInfo=[];
 if(mausoleum){mat.uniforms.facets.value=sides;mat.uniforms.silhouette.value=SIL;mat.uniforms.entranceDir.value.set(...(companion?companionFrontDirection(n,sides):mausoleumEntranceDirection(sides)));const fill=()=>{mat.uniforms.artScale.value.set(n.sxz||1,(n.sy||1)*(n.gk||1));if(companion){const f=companionFill(profile,U.day.value);art.stone.emissiveIntensity=f.stone;art.cornice.emissiveIntensity=f.cornice;}else{art.stone.emissiveIntensity=.16+.44*U.day.value;art.cornice.emissiveIntensity=.12+.35*U.day.value;}};fill();anim.push(fill);}
 for(let s=0;s<segs;s++){const sh=n.h*(s===0?.42:.58/(segs-1)),top=pen?cw*.96:cw*(SIL===0?.97:SIL===1?1:s===segs-1?.62:.84);const geo=new THREE.CylinderGeometry(top,cw,sh,sides,1);let ug=new THREE.CylinderGeometry(top/cw,1,1,sides,1);
  if(sides===4){ug.rotateY(Math.PI/4);geo.rotateY(Math.PI/4)}if(mausoleum){const flat=flatMausoleumShaft(ug);ug.dispose();ug=flat;}const m=new THREE.Mesh(ug,mat);m.scale.set(cw,sh,cw);m.position.y=y+sh/2;if(SIL===3&&!n.minor){m.rotation.y=s*.32;}g.add(m);segInfo.push({y,sh,cw,top});
  if(!n.minor&&T>=2&&!plain){const e=new THREE.LineSegments(new THREE.EdgesGeometry(geo),new THREE.LineBasicMaterial({color:col,transparent:true,opacity:mausoleum?.17:emberLandmark(n)?EMBER_LANDMARK_TRIM.edge:.45}));e.position.copy(m.position);g.add(e)}
  const ledgeGeo=mausoleum?(companion?makeCompanionCornice(THREE,profile,top,sides):makeClassicalCornice(THREE,top,sides)):new THREE.CylinderGeometry(top*1.14,top*1.18,.6,sides);if(mausoleum)scaleStoneUV(ledgeGeo,Math.max(1,top*2.1),1);const ledge=new THREE.Mesh(ledgeGeo,mausoleum?art.cornice:neonStd(n.th.c,emberLandmark(n)?EMBER_LANDMARK_TRIM.ledge:.9));ledge.position.y=y+sh;g.add(ledge);
  if(s===0&&!n.minor&&T>=1&&!plain)for(let k=0;k<sides;k++){const a=k/sides*Math.PI*2+Math.PI/sides;const hub=EMBER_HUB&&n.name==='XRP';
   // The civic tower alone has a fixed, non-data-scaled footprint. Replace its
   // existing ribs rather than add ground props, traversable geometry or lights.
   const plan=mausoleum?(companion?companionColumnPlan(profile,cw,sh,sides,COMPANION_LITE):columnPlan(cw,sh,sides)):null;const rib=plan?(companion?makeCompanionColumn(THREE,plan):makeClassicalColumn(THREE,plan)):hub?new THREE.BoxGeometry(1,1,1):new THREE.BoxGeometry(.35,sh*.9,cw*.28);
   if(hub){const p=rib.attributes.position;for(let i=0;i<p.count;i++)p.setXYZ(i,...emberHubRibVertex(p.getX(i),p.getY(i),p.getZ(i),cw,sh));rib.computeVertexNormals();}
   const fin=new THREE.Mesh(rib,plan?art.stone:hub?PM.padM:neonStd(n.th.c,emberLandmark(n)?EMBER_LANDMARK_TRIM.fin:.35));
   if(plan){const an=k/sides*Math.PI*2+(plan.phase||0);fin.position.set(Math.cos(an)*plan.center,plan.foot+plan.height*.5,Math.sin(an)*plan.center);}
   else if(!hub)fin.position.set(Math.cos(a)*cw*.98,sh*.45,Math.sin(a)*cw*.98);fin.rotation.y=-a;g.add(fin)}
  y+=sh;cw=pen?top:grand?top*.8:SIL===0?top*.96:SIL===1?top*.78:top*.9}
 if(companion&&!n.minor&&!plain){const pediment=makeCompanionPediment(THREE,profile,segInfo[0],sides,companionFrontDirection(n,sides));g.add(new THREE.Mesh(pediment,art.cornice));}
 if(mausoleum&&!companion&&!n.minor&&!plain&&burnPedimentEnabled(n,Q,planet)){
   const plan=burnPedimentPlan(segInfo[0],sides);
   if(plan){const parts=makeBurnPedimentParts(THREE,plan,mergeGeometries);for(const [role,geometry] of Object.entries(parts))if(geometry)g.add(new THREE.Mesh(geometry,role==='frame'?art.cornice:role==='recess'?art.darkStone:art.stone));}
 }

 const civicCrown=EMBER_CROWN&&emberCrownEligible(n.name,T,plain,pen,n.minor);
 // Keep amber ledges and crown-band accents as before; only the stepped
 // main shaft and signature pinnacles become dark shared structural metal.
 const spM=mausoleum?art.darkStone:neonStd(n.th.c,emberLandmark(n)?EMBER_LANDMARK_TRIM.spire:1.4),spH=n.h*(pen?.14:grand?(n.minor?.24:.34):n.minor?.18:.3);const spR=cw*(pen?.98:.55),spire=new THREE.Mesh(civicCrown?civicCrownGeometry(spR,spH,sides):new THREE.ConeGeometry(spR,spH,sides),civicCrown?PM.padM:spM);spire.position.y=y+spH/2;g.add(spire);
 if(grand&&!(T>=4&&!n.minor)){// grand crown: corner pinnacles + a crown band, all on the spire material (merged into the spire's draw)
  const pk=sides>=8?4:3;for(let k=0;k<pk;k++){const a=k/pk*6.283+Math.PI/sides,p=new THREE.Mesh(new THREE.ConeGeometry(cw*.13,spH*.42,4),spM);p.position.set(Math.cos(a)*cw*.86,y+spH*.21,Math.sin(a)*cw*.86);g.add(p)}
  const band=new THREE.Mesh(new THREE.CylinderGeometry(cw*1.02,cw*1.08,Math.max(.5,n.h*.012),sides,1,true),spM);band.position.y=y-Math.max(.5,n.h*.012)*.5-.4;g.add(band)}
 const antH=n.h*.16;const ant=new THREE.Mesh(new THREE.CylinderGeometry(.08,.14,antH,4),new THREE.MeshBasicMaterial({color:0xdde8ff}));ant.position.y=y+spH+antH/2;g.add(ant);
 const beacon=new THREE.Sprite(new THREE.SpriteMaterial({map:GT,color:col,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true}));beacon.scale.setScalar(n.w*1.3+2);beacon.position.y=y+spH+antH;g.add(beacon);
 const red=new THREE.Sprite(new THREE.SpriteMaterial({map:GT,color:0xff2222,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true}));red.scale.setScalar(2.5);red.position.y=y+spH*.6;g.add(red);
 anim.push(t=>{beacon.material.opacity=.65+.35*Math.sin(t*2+n.pos.x);red.material.opacity=.35+.65*Math.pow(.5+.5*Math.sin(t*1.6+n.pos.z),3)});
 n.top=y+spH+antH;n.roofY=y;n.roofCw=cw;n.spH=spH;n.seg0=Object.assign({sides},segInfo[0]);
 signatureTop(n,g,y,spH,cw,civicCrown);
 if(!rb&&!n.minor&&TIER!=='low'){const k=T>=3?4:T>=1?3:2;for(let q=0;q<k;q++){const an=q/k*6.283+.4,r=cw*.78;ROOF.push([n.pos.x+Math.cos(an)*r,y,n.pos.z+Math.sin(an)*r,cw*(.22+.08*(q%2)),.9+.5*(q%3),an])}
  if(T>=2&&T<4)ROOF.push([n.pos.x,y,n.pos.z,-cw*.5,0,0]);}
 tierParts(n,g,segInfo,y,spH,cw,sides);
 const padGeo=mausoleum?(companion?makeCompanionPlinth(THREE,profile,n.w):makeClassicalPlinth(THREE,n.w)):new THREE.CylinderGeometry(n.w*1.85,n.w*2.05,.5,40);if(mausoleum)scaleStoneUV(padGeo,Math.max(1,n.w*1.4));const pad=new THREE.Mesh(padGeo,mausoleum?art.darkStone:new THREE.MeshStandardMaterial({color:0x0b1020,metalness:.85,roughness:.35}));pad.position.y=.25;g.add(pad);
 const pr=new THREE.Mesh(new THREE.RingGeometry(n.w*1.9,n.w*2.05,64),new THREE.MeshBasicMaterial({color:col,side:2}));pr.rotation.x=-Math.PI/2;pr.position.y=.52;g.add(pr);
 const hit=new THREE.Mesh(new THREE.CylinderGeometry(n.w*1.2,n.w*1.2,n.top,8),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=n.top/2;hit.userData={kind:'tower',node:n};g.add(hit);
 if(rb){const i=pick.indexOf(n.hit);if(i>=0)pick[i]=hit;else pick.push(hit);n.hit=hit;n.animR=[a0,anim.length];g.children.forEach(c=>c.userData.hero=1);return g}
 pick.push(hit);n.hit=hit;
 n.coll={x:n.pos.x,z:n.pos.z,r:n.w*1.05,h:n.h*.42,node:n};colliders.push(n.coll);
 g.children.forEach(c=>c.userData.hero=1);n.animR=[a0,anim.length];   // hero parts (the live restyle swaps exactly these; FX, halos and the light stay)
 if((TIER==='low'?['XRP']:['XRP','BURN','XRPyro','IMM','666']).includes(n.name)){const pl=new THREE.PointLight(col,n.name==='XRP'?700:260,170,1.6);pl.position.y=n.h*.45;g.add(pl)}
 const el=document.createElement('div');el.className='lbl'+(n.minor?' minor':'');el.style.setProperty('--c','#'+col.getHexString());el.innerHTML=escH(tokenName(n))+(n.minor||n.scenery?'':`<small>${fmt(n.tvl)} ${moneyUnit} TVL</small>`);$('labels').appendChild(el);
 n.lblEl=el;n.lbl={el,pos:new THREE.Vector3(n.pos.x,n.top+4,n.pos.z),pri:n.name==='XRP'?1e9:n.tvl,minor:n.minor};labelEls.push(n.lbl);
 n.group=g;n.h0=n.h;n.w0=n.w;n.top0=n.top;n.sy=n.ty=n.sxz=n.txz=1}
const ROOF=[];E.nodes.forEach(n=>heroTower(n));   // (an arrow: a bare forEach callback would pass the index as rb)
// rooftop details: HVAC units (instanced boxes) + helipad discs on tier 2-3 towers (tier 4 keeps its landing pad)
if(ROOF.length){const hv=ROOF.filter(r=>r[3]>0),hp=ROOF.filter(r=>r[3]<0),o=new THREE.Object3D();
 const box=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x2a3142,metalness:.7,roughness:.45,emissive:0x05070c}),hv.length);
 hv.forEach((r,i)=>{o.position.set(r[0],r[1]+r[4]/2,r[2]);o.rotation.set(0,r[5],0);o.scale.set(r[3]*2,r[4],r[3]*1.4);o.updateMatrix();box.setMatrixAt(i,o.matrix)});S.add(box);
 if(hp.length){const pad=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,.18,20),new THREE.MeshStandardMaterial({color:0x1a2030,metalness:.6,roughness:.5,emissive:0x0a2a30,emissiveIntensity:.6}),hp.length);
  hp.forEach((r,i)=>{const R=-r[3];o.position.set(r[0],r[1]+.1,r[2]);o.rotation.set(0,0,0);o.scale.set(R,1,R);o.updateMatrix();pad.setMatrixAt(i,o.matrix)});S.add(pad)}}
// work lights on under-construction towers: two Points draw calls total, alternating blink
WARN.forEach((arr,k)=>{if(!arr.length)return;const bg=new THREE.BufferGeometry();bg.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));const m=glowMat(0xffa000,2.6);S.add(new THREE.Points(bg,m));anim.push(t=>m.opacity=Math.sin(t*3.4+k*Math.PI)>0?1:.08)});

// ---------- energy spirals (replace the old halo rings): ONE merged ribbon mesh + ONE spark Points for the whole city ----------
// flow speed = 24h volume · colour = 24h price change (teal up / orange-red down / blue-white flat) · thickness+brightness = % LP locked
// turns = active wallets (fallback holders) · drifting sparks = recent burns worth >10 XRP
{const SEG=TIER==='low'?40:TIER==='medium'?70:110,P=[],UV=[],PR=[],CO=[],IX=[],CT=[];let vb=0;const sp=[],spP=[],mo=[],moP=[],moC=[],NMO=TIER==='low'?4:TIER==='medium'?7:10;
 const vmax=Math.max(1,...E.nodes.map(n=>n.vol24h||0));
 E.nodes.forEach(n=>{if(n.minor||!n.h||n.name==='XRP'&&!n.w)return;const act=n.active!=null?n.active:n.holders!=null?n.holders/10:0,turns=2+Math.round(Math.min(5,Math.log10(1+act)*1.6));
  const speed=.15+1.6*Math.log10(1+(n.vol24h||0))/Math.log10(1+vmax),lock=Math.min(1,n.lockedShare||0),ch=n.pro24h;
  const c=ch==null||Math.abs(ch)<.5?new THREE.Color(0xbfdcff):ch>0?new THREE.Color(0x2dffc0).lerp(new THREE.Color(0x30ff6a),Math.min(1,ch/15)):new THREE.Color(0xff8a2a).lerp(new THREE.Color(0xff2a1a),Math.min(1,-ch/15));
  const R=n.w*1.55,H=n.h*.92,wid=.35+lock*1.1;
  for(const [ph,ws,ga] of [[0,1,1],[3.1416,.6,.55]]){for(let k=0;k<=SEG;k++){const u=k/SEG,a=u*turns*6.283+ph,y=.8+u*H,rr=R*(1-.25*u)*(ph?1.08:1);for(const sd of [-1,1]){P.push(n.pos.x+Math.cos(a)*rr,y+sd*wid*ws*.9,n.pos.z+Math.sin(a)*rr);UV.push(u*turns,sd*.5+.5);PR.push(speed,(.35+.65*lock)*ga);CO.push(c.r,c.g,c.b);CT.push(n.pos.x,n.pos.z)}
   if(k<SEG){const q=vb+k*2;IX.push(q,q+1,q+2,q+1,q+3,q+2)}}vb+=(SEG+1)*2}
  for(let j=0;j<NMO;j++){moP.push(n.pos.x,0,n.pos.z);mo.push(R,H,Math.random()*100,speed);moC.push(c.r,c.g,c.b)}
  const nb=Math.min(TIER==='low'?6:16,(n.scar_txs??n.burn_txs??0));for(let j=0;j<nb;j++){spP.push(n.pos.x,0,n.pos.z);sp.push(R,H,Math.random()*100,j)}});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2));g.setAttribute('pr',new THREE.Float32BufferAttribute(PR,2));g.setAttribute('col',new THREE.Float32BufferAttribute(CO,3));g.setAttribute('ctr',new THREE.Float32BufferAttribute(CT,2));g.setIndex(IX);
 const m=new THREE.ShaderMaterial({uniforms:{t:U.t},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
  vertexShader:'uniform float t;attribute vec2 pr;attribute vec2 ctr;attribute vec3 col;varying vec2 vU;varying vec2 vP;varying vec3 vC;varying float vD;void main(){vU=uv;vP=pr;vC=col;float ra=t*(.08+.12*pr.x);vec2 o=position.xz-ctr;vec3 q=vec3(ctr.x+o.x*cos(ra)-o.y*sin(ra),position.y,ctr.y+o.x*sin(ra)+o.y*cos(ra));vec4 w=modelMatrix*vec4(q,1.);float d=distance(w.xyz,cameraPosition);vD=clamp((d-120.)/380.,0.,1.);w.y+=(uv.y-.5)*vD*(1.2+2.2*pr.y);gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader:'uniform float t;varying vec2 vU;varying vec2 vP;varying vec3 vC;varying float vD;void main(){float y=vU.y*2.-1.;float e=exp(-y*y*4.5);float core=exp(-y*y*40.);float f=fract(vU.x*2.-t*vP.x*.6);float flow=.55+.45*sin(f*6.2832);float pulse=.8+.2*sin(t*1.6+vU.x*.7);float fade=smoothstep(0.,.6,vU.x);float a=min(.55,(e*.42+core*.35)*flow*pulse*vP.y*(.7+.3*vD))*fade;vec3 c=mix(vC,vec3(1.),core*.55);gl_FragColor=vec4(c*a,a);}'});
 const mesh=new THREE.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=3;S.add(mesh);
 if(mo.length){const mg=new THREE.BufferGeometry();mg.setAttribute('position',new THREE.Float32BufferAttribute(moP,3));mg.setAttribute('mo',new THREE.Float32BufferAttribute(mo,4));mg.setAttribute('mc',new THREE.Float32BufferAttribute(moC,3));
  const mm=new THREE.ShaderMaterial({uniforms:{t:U.t,px:{value:R.getPixelRatio()}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
   vertexShader:'attribute vec4 mo;attribute vec3 mc;uniform float t,px;varying float vA;varying vec3 vC;void main(){float k=fract(t*(.04+.03*mo.w)+mo.z*.173);float a=mo.z*2.1+t*(.25+.2*mo.w)+k*9.;float r=mo.x*(1.05-.25*k);vec3 p=position+vec3(cos(a)*r,.8+mo.y*k,sin(a)*r);vA=sin(k*3.1416)*(.6+.4*sin(t*7.+mo.z*13.));vC=mix(mc,vec3(1.),.6);vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(10.,px*60./-mv.z);}',
   fragmentShader:'varying float vA;varying vec3 vC;void main(){vec2 d=gl_PointCoord-.5;float r=length(d);float star=max(smoothstep(.5,.0,r)*.6,smoothstep(.06,.0,abs(d.x))*smoothstep(.5,.1,abs(d.y))+smoothstep(.06,.0,abs(d.y))*smoothstep(.5,.1,abs(d.x)));float a=star*vA*.9;gl_FragColor=vec4(vC*a,a);}'});
  const mp=new THREE.Points(mg,mm);mp.frustumCulled=false;S.add(mp)}
 if(sp.length){const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.Float32BufferAttribute(spP,3));sg.setAttribute('sp',new THREE.Float32BufferAttribute(sp,4));
  const sm=new THREE.ShaderMaterial({uniforms:{t:U.t,px:{value:R.getPixelRatio()}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
   vertexShader:'attribute vec4 sp;uniform float t,px;varying float vA;void main(){float k=fract(t*.08+sp.z*.137);float a=sp.z+t*.6+k*6.;vec3 p=position+vec3(cos(a)*sp.x*(1.+k*.6),sp.y*(.25+k*.85),sin(a)*sp.x*(1.+k*.6));vA=sin(k*3.1416);vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(14.,px*90./-mv.z);}',
   fragmentShader:'varying float vA;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.0,d)*vA*.8;gl_FragColor=vec4(vec3(1.,.55,.15)*a,a);}'});
  const pts=new THREE.Points(sg,sm);pts.frustumCulled=false;S.add(pts)}}
// ---------- permanent burn marks v5: noise-shader fire, one instanced draw call + one embers draw call for the whole city ----------
// Every real burn (Payment of a token to its own issuer) leaves a flame on that tower. Each mark = 3 instances in the SAME draw call:
// kind 0 = flame (fbm-noise tongues, flicker, heat-shimmer wobble), kind 1 = molten scorch cracks on the facade, kind 2 = smoke wisp (med/high).
// Count is capped per tower and globally (by graphics tier); beyond the cap flames burn hotter/larger. Bigger burns -> bigger flames.
const MARK_CAP=TIER==='low'?10:TIER==='medium'?16:24,MARK_GLOBAL=TIER==='low'?140:TIER==='medium'?280:460,MK_SMOKE=TIER!=='low',MK_PER=MK_SMOKE?3:2;
// per-token fire themes: outer colour + core colour. BURN orange-gold, IMM blue plasma, XRPyro white-hot w/ red core, others = brand colour
const FIRE={BURN:[0xff6a10,0xffd860],IMM:[0x2a7bff,0xbff0ff],XRPyro:[0xff1a00,0xfff6e8]};
const fireCols=n=>{const f=FIRE[n.name];if(f)return f;const c=n.col.clone();return [c.getHex(),c.clone().lerp(new THREE.Color(0xffffff),.65).getHex()]};
const MK={geo:new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1,1.6,1,TIER==='low'?1:4).translate(0,.55,0)),byNode:new Map()};
const MKN=MARK_GLOBAL*MK_PER;MK.off=new THREE.InstancedBufferAttribute(new Float32Array(MKN*4),4);MK.col=new THREE.InstancedBufferAttribute(new Float32Array(MKN*4),4);MK.core=new THREE.InstancedBufferAttribute(new Float32Array(MKN*4),4);
MK.geo.setAttribute('iOff',MK.off);MK.geo.setAttribute('iCol',MK.col);MK.geo.setAttribute('iCore',MK.core);MK.geo.instanceCount=0;
const FNOISE=`float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<OCT;i++){v+=a*vn(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}`;
MK.mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{t:U.t},defines:{OCT:TIER==='low'?2:TIER==='medium'?3:4},
 vertexShader:`attribute vec4 iOff;attribute vec4 iCol;attribute vec4 iCore;uniform float t;varying vec2 vUv;varying vec4 vC;varying vec4 vK;varying float vF;
 void main(){vUv=uv;vC=iCol;vK=iCore;float sd=fract(iOff.x*.137+iOff.z*.311+iOff.y*.071);float kind=floor(iCore.a);float birth=fract(iCore.a)*1000.;
  float age=t-birth;float flare=birth>0.&&age>0.?1.+2.6*exp(-age*1.1):1.;
  float f=.86+.14*sin(t*(6.+5.*sd)+sd*40.)+.07*sin(t*17.+sd*9.);vF=f*flare;
  vec3 p=position;float sz=iOff.w;
  if(kind<.5){p.x+=sin(t*9.+p.y*5.+sd*20.)*.06*uv.y;p.y*=mix(1.,f,.6);sz*=flare;}          // flame: flicker + heat-shimmer wobble
  else if(kind<1.5){sz*=1.25;p.y-=.35;}                                                    // scorch cracks: slightly larger, lower on facade
  else{float ph=fract(t*.12+sd);p.y=p.y*2.2+ph*3.;p.x+=sin(t*.8+sd*7.+p.y)*.35*uv.y;sz*=1.1+ph;vF=ph;}   // smoke wisp: tall, drifting
  vec4 mv=viewMatrix*vec4(iOff.xyz,1.);mv.xy+=p.xy*sz*(1.+.3*(iCol.a-1.));gl_Position=projectionMatrix*mv;}`,
 fragmentShader:`uniform float t;varying vec2 vUv;varying vec4 vC;varying vec4 vK;varying float vF;
 ${FNOISE}
 void main(){float kind=floor(vK.a);vec2 uv=vUv;float sd=vC.r*7.+vK.g*3.;
  if(kind<.5){ // ---- volumetric-looking flame tongues
   vec2 q=vec2(uv.x*3.,uv.y*2.-t*2.2);float n=fbm(q+sd);float n2=fbm(q*2.+vec2(5.,-t*1.5)+sd);
   float x=(uv.x-.5)*2.+(n-.5)*1.5*uv.y;float w=(1.-uv.y)*.85+.06;float g=1.-abs(x)/w;
   float tongue=g*1.25-uv.y*.95+(n2-.5)*1.5;float body=smoothstep(0.,.22,tongue)*smoothstep(0.,.08,uv.y);
   float heat=clamp(tongue*1.5,0.,1.);
   vec3 col=mix(vC.rgb*vec3(.55,.25,.2),vC.rgb,smoothstep(.0,.35,heat));col=mix(col,vK.rgb,smoothstep(.45,.9,heat));
   float k=min(1.5,.6+.2*vC.a)*vF;gl_FragColor=vec4(col*body*k,body);
  }else if(kind<1.5){ // ---- glowing molten cracks on the scorched facade
   vec2 p=(uv-vec2(.5,.35))*vec2(1.,1.6);float r=length(p);float e=fbm(p*6.+sd);float cr=1.-smoothstep(.0,.05,abs(fbm(p*4.+sd*1.3)-.5));
   float m=(1.-smoothstep(.1,.5,r));float glow=(.55+.45*sin(t*2.+e*9.))*cr*m;vec3 col=mix(vC.rgb,vK.rgb,.35)*glow*1.6+vec3(.02,.01,0.)*m;
   gl_FragColor=vec4(col,m*.5);
  }else{ // ---- faint smoke wisp (additive: kept dim and warm-lit at the base)
   float n=fbm(vec2(uv.x*3.,uv.y*2.-t*.5)+sd);float x=abs(uv.x-.5+(n-.5)*.5)*2.;float a=(1.-smoothstep(.2,.9,x))*smoothstep(0.,.25,uv.y)*(1.-smoothstep(.4,1.,uv.y))*n*(1.-vF);
   vec3 col=mix(vC.rgb*.25,vec3(.16,.15,.17),smoothstep(.0,.5,uv.y));gl_FragColor=vec4(col*a*.55,a*.3);}
  if(any(isnan(gl_FragColor))||any(isinf(gl_FragColor)))gl_FragColor=vec4(0.);gl_FragColor=clamp(gl_FragColor,0.,4.);
 }`});
MK.mesh=new THREE.Mesh(MK.geo,MK.mat);MK.mesh.frustumCulled=false;MK.mesh.userData.noBatch=1;MK.mesh.renderOrder=3;S.add(MK.mesh);
// rising/drifting embers from every mark: one Points draw call, animated fully on the GPU
const EMBN=TIER==='low'?120:TIER==='medium'?420:960,EM={geo:new THREE.BufferGeometry()};EM.base=new Float32Array(EMBN*4);EM.col=new Float32Array(EMBN*3);
EM.geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(EMBN*3),3));EM.geo.setAttribute('aBase',new THREE.BufferAttribute(EM.base,4));EM.geo.setAttribute('aCol',new THREE.BufferAttribute(EM.col,3));EM.geo.setDrawRange(0,0);
EM.mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{t:U.t,px:{value:R.getPixelRatio()*innerHeight*.5}},
 vertexShader:`attribute vec4 aBase;attribute vec3 aCol;uniform float t,px;varying vec3 vC;varying float vA;
 void main(){float sd=fract(float(gl_VertexID)*.61803);float sp=.25+.35*sd;float ph=fract(t*sp+sd*13.);
  vec3 p=aBase.xyz+vec3(sin(t*1.3+sd*40.)*1.6*ph+cos(sd*90.)*.6,ph*(7.+aBase.w*5.),cos(t*1.1+sd*31.)*1.6*ph+sin(sd*70.)*.6);
  vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;vA=smoothstep(0.,.08,ph)*(1.-ph)*(.6+.4*sin(t*20.+sd*50.));vC=aCol;
  gl_PointSize=clamp(px*(.18+.22*sd)*(1.+aBase.w*.3)/-mv.z,1.,9.);}`,
 fragmentShader:`varying vec3 vC;varying float vA;void main(){vec2 d=gl_PointCoord-.5;float a=(1.-smoothstep(0.,.5,length(d)))*vA;gl_FragColor=vec4(mix(vC,vec3(1.,.95,.8),.35)*a*2.,a);}`});
EM.pts=new THREE.Points(EM.geo,EM.mat);EM.pts.frustumCulled=false;EM.pts.userData.noBatch=1;EM.pts.renderOrder=4;S.add(EM.pts);
addEventListener('resize',()=>EM.mat.uniforms.px.value=R.getPixelRatio()*innerHeight*.5);
function markSpot(n,i){const r=((i*2654435761)>>>0)/4294967296,r2=((i*40503+n.name.length*977)>>>0)%1000/1000;const hb=n.h*.42;
 const y=1.5+(i===0?hb*.5:(r2*.92)*(n.h*.95)),wr=y<hb?n.w*1.02:n.w*.86*(1-.25*(y-hb)/(n.h-hb+1));const a=i*2.399+n.pos.x*.01;return [n.pos.x+Math.cos(a)*(wr+.25),y,n.pos.z+Math.sin(a)*(wr+.25)]}
// size of one burn relative to supply -> flame scale (bigger burns, bigger flames)
const burnScale=(n,amt)=>{const f=n.circ&&amt?amt/(n.circ+amt):0;return Math.max(.85,Math.min(2.6,.85+.42*Math.log10(1+f*1e5)))};
function layoutMarks(){const want=E.nodes.filter(n=>(n.scar_txs??n.burn_txs??0)+(n.liveBurns||0)>0).map(n=>{const c=(n.scar_txs??n.burn_txs??0)+(n.liveBurns||0);return {n,c,k:Math.min(MARK_CAP,c)}});
 let tot=want.reduce((s,w)=>s+w.k,0);if(tot>MARK_GLOBAL){const f=MARK_GLOBAL/tot;want.forEach(w=>w.k=Math.max(1,Math.floor(w.k*f)))}
 let j=0,m=0,ej=0;const c3=new THREE.Color(),k3=new THREE.Color();const embPer=Math.max(1,Math.floor(EMBN/Math.max(1,want.reduce((s,w)=>s+w.k,0))));
 want.forEach(w=>{const n=w.n,[oc,cc]=fireCols(n);c3.set(oc);k3.set(cc);const inten=1+Math.max(0,Math.log2(w.c/w.k));
  const vx=n.burn_vol&&n.price_amm?n.burn_vol*n.price_amm:0;const base=(1.1+.25*Math.min(6,Math.log10(1+vx)))*Math.min(1.6,.6+n.w*.12);
  const avg=n.scars&&n.scars.length?n.scars.reduce((q,x)=>q+x[1],0)/n.scars.length:n.burn_vol&&n.burn_txs?n.burn_vol/n.burn_txs:0,live=n.liveAmt||[];n.markIdx=[];
  for(let i=0;i<w.k&&m<MARK_GLOBAL;i++,m++){const [x,y,z]=markSpot(n,i);const li=live.length-(w.k-i);   // newest marks map to the live burns
   const amt=li>=0?live[li].amt:avg*(.4+1.2*(((i*7919)>>>0)%100)/100);const sz=base*(i===0?1.5:1)*burnScale(n,amt)*1.5;
   const birth=li>=0?live[li].birth:0,bf=Math.min(.999,birth/1000);
   for(let kd=0;kd<MK_PER;kd++,j++){MK.off.setXYZW(j,x,y,z,sz);MK.col.setXYZW(j,c3.r,c3.g,c3.b,inten);MK.core.setXYZW(j,k3.r,k3.g,k3.b,kd+(kd===0?bf:0))}
   n.markIdx.push([x,y,z,sz]);
   for(let e=0;e<embPer&&ej<EMBN;e++,ej++){EM.base.set([x,y+sz*.6,z,Math.min(3,sz*.6)],ej*4);EM.col.set([c3.r,c3.g,c3.b],ej*3)}}
  n.marks=w.k;n.markInt=inten});
 MK.geo.instanceCount=j;MK.off.needsUpdate=MK.col.needsUpdate=MK.core.needsUpdate=true;EM.geo.setDrawRange(0,ej);EM.geo.attributes.aBase.needsUpdate=EM.geo.attributes.aCol.needsUpdate=true;
 window.__marks={instances:m,cap:MARK_GLOBAL,perTower:MARK_CAP,shaderInstances:j,embers:ej}}
layoutMarks();
// birth times are packed into iCore.a's fraction (seconds/1000), so flare-ups stay exact for ~16 min of uptime and then just stop flaring
function burnMark(n,amt){if(!arguments[2]&&n.price_amm!=null&&(amt||0)*n.price_amm<=10)return;n.liveBurns=(n.liveBurns||0)+1;(n.liveAmt=n.liveAmt||[]).push({amt:amt||0,birth:U.t.value<999?U.t.value:0,demo:arguments[2]});if(n.liveAmt.length>MARK_CAP)n.liveAmt.shift();layoutMarks()}


const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_v=new THREE.Vector3(),_t=new THREE.Vector3(),_s=new THREE.Vector3(),UPV=new THREE.Vector3(0,1,0),_one=new THREE.Vector3(1,1,1),ORIGIN=new THREE.Vector3();
// ---------- Launchpad district: unbonded bonding-curve tokens (xrpl.fun crucible, served live by server/launchpad.js at /launchpad.js) ----------
// Each lot: excavated pit + dirt, instanced cranes, wireframe ghost of the future tower, bonding-progress ring. Capped, mostly shared geometry.
// A graduated token (or one already a city district, e.g. KYC3 found by ECO discovery) is never drawn as a lot (launchpad-core.mjs).
const LP_DATA=(!planet&&window.LAUNCHPAD)||{lots:[],graduated:[]},LOT_CAP=TIER==='low'?4:8;
const LPD={a:XRPL_LAUNCHPAD_ANGLE,r:XRPL_LAUNCHPAD_RADIUS,lots:[]};LPD.c=new THREE.Vector3(XRPL_LAUNCHPAD_CENTER.x,0,XRPL_LAUNCHPAD_CENTER.z);
{const lots=openLots(LP_DATA,E.nodes,LOT_CAP);colliders.push({x:LPD.c.x,z:LPD.c.z,r:launchpadKeepOutRadius(lots.length),h:0});
 const pitM=new THREE.MeshStandardMaterial({color:0x2a1c12,roughness:1,metalness:0,side:2}),dirtM=new THREE.MeshStandardMaterial({color:0x4a3220,roughness:1}),
  ghostM=new THREE.LineBasicMaterial({color:0x3cf3ff,transparent:true,opacity:.35,depthWrite:false}),craneM=new THREE.MeshStandardMaterial({color:0xffb000,metalness:.6,roughness:.4,emissive:0x221400}),
  ringBg=new THREE.MeshBasicMaterial({color:0x332211,side:2}),ringFg=new THREE.MeshBasicMaterial({color:0xff8a2a,side:2});
 const ghostG=new THREE.EdgesGeometry(new THREE.CylinderGeometry(.62,1,1,8,4));
 const nC=lots.length*2,mast=new THREE.InstancedMesh(new THREE.BoxGeometry(.5,1,.5),craneM,Math.max(1,nC)),jib=new THREE.InstancedMesh(new THREE.BoxGeometry(1,.4,.4),craneM,Math.max(1,nC));let ci=0;
 lots.forEach((L,i)=>{const cols=Math.min(lots.length,4),row=Math.floor(i/4),col=i%4;const tang=new THREE.Vector3(-Math.sin(LPD.a),0,Math.cos(LPD.a)),rad=new THREE.Vector3(Math.cos(LPD.a),0,Math.sin(LPD.a));
  const pos=LPD.c.clone().addScaledVector(tang,(col-(cols-1)/2)*15).addScaledVector(rad,row*15);const g=new THREE.Group();g.position.copy(pos);S.add(g);
  const pit=new THREE.Mesh(new THREE.CylinderGeometry(5,4,1.6,16,1,true),pitM);pit.position.y=-.4;g.add(pit);const floor=new THREE.Mesh(new THREE.CircleGeometry(4,16).rotateX(-Math.PI/2),pitM);floor.position.y=-1.15;g.add(floor);
  const rim=new THREE.Mesh(new THREE.RingGeometry(5,6.3,16).rotateX(-Math.PI/2),dirtM);rim.position.y=.06;g.add(rim);
  for(let k=0;k<3;k++){const m=new THREE.Mesh(new THREE.ConeGeometry(1.2+k*.3,1+k*.4,7),dirtM);const a=k*2.1+i;m.position.set(Math.cos(a)*6.6,.4,Math.sin(a)*6.6);g.add(m)}
  const H=Math.max(14,Math.min(60,16*Math.log10((L.mcap||1000)+10)-14)),W=3;const ghost=new THREE.LineSegments(ghostG,ghostM);ghost.scale.set(W,H,W);ghost.position.y=H/2;ghost.userData.noBatch=1;g.add(ghost);
  const pct=L.bond_pct!=null?Math.max(0,Math.min(100,L.bond_pct)):null;
  const rb=new THREE.Mesh(new THREE.RingGeometry(6.6,7.2,48).rotateX(-Math.PI/2),ringBg);rb.position.y=.1;g.add(rb);
  if(pct!=null&&pct>0){const rf=new THREE.Mesh(new THREE.RingGeometry(6.6,7.2,48,1,Math.PI/2,-Math.PI*2*pct/100).rotateX(-Math.PI/2),ringFg);rf.position.y=.14;rf.userData.noBatch=1;g.add(rf)}
  const nCr=i%2?1:2;for(let k=0;k<nCr;k++){const a=k*Math.PI+i*.7,mh=H*.8+6,x=Math.cos(a)*5.5,z=Math.sin(a)*5.5;
   _m.compose(_v.set(pos.x+x,mh/2,pos.z+z),_q.identity(),_s.set(1,mh,1));mast.setMatrixAt(ci,_m);
   _m.compose(_v.set(pos.x+x-Math.cos(a)*4,mh,pos.z+z-Math.sin(a)*4),_q.setFromAxisAngle(UPV,-a),_s.set(13,1,1));jib.setMatrixAt(ci++,_m)}
  const hit=new THREE.Mesh(new THREE.CylinderGeometry(6,6,H,8),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=H/2;hit.userData={kind:'lot',lot:L};g.add(hit);pick.push(hit);
  const el=document.createElement('div');el.className='lbl lot';el.style.setProperty('--c','#ff8a2a');el.innerHTML=`🚧 ${escH(L.ticker)}<small>${pct!=null?pct.toFixed(0)+'% bonded':'bonding'}</small>`;$('labels').appendChild(el);
  labelEls.push({el,pos:new THREE.Vector3(pos.x,H+4,pos.z),pri:1,minor:true});LPD.lots.push({L,g,ghost,H,pos})});
 mast.count=jib.count=ci;S.add(mast);S.add(jib);
 anim.push(t=>{ghostM.opacity=.22+.18*(.5+.5*Math.sin(t*1.7))});
 {const el=document.createElement('div');el.className='lbl'+(lots.length?'':' lot');el.style.setProperty('--c','#ffb000');el.innerHTML=lots.length?'LAUNCHPAD<small>unbonded tokens</small>':'LAUNCHPAD<small>no open launches</small>';$('labels').appendChild(el);labelEls.push({el,pos:LPD.c.clone().setY(lots.length?32:10),pri:lots.length?5e3:1,minor:!lots.length})}
 window.__launchpad={lots:()=>LPD.lots.map(x=>x.L.ticker),data:()=>LP_DATA}}
// Bonding ceremony: ghost rises and solidifies into a tower. Triggered when a lot shows up as graduated in a refreshed launchpad.js.
const risers=[];function bondLot(ticker){const lo=LPD.lots.find(x=>x.L.ticker===ticker&&!x.done);if(!lo)return;lo.done=1;lo.ghost.material=lo.ghost.material.clone();markSeen(localStorage,ticker);
 const m=new THREE.Mesh(new THREE.CylinderGeometry(.62*3,3,1,8),towerMat(0xff8a2a));m.position.copy(lo.pos);m.scale.y=.01;S.add(m);risers.push({m,H:lo.H,t:0,lo});
 evBanner(`🏗️ ${escH(ticker)} BONDED<small>graduated on xrpl.fun · its AMM pool goes live</small>`,'#ffb000')}
anim.push((t,dt)=>{for(const r of risers){if(r.t>=1)continue;r.t=Math.min(1,r.t+dt/4);const k=1-Math.pow(1-r.t,3);r.m.scale.y=Math.max(.01,r.H*k);r.m.position.y=r.H*k/2;r.lo.ghost.material.opacity=.35*(1-k)}});
window.__bondLot=bondLot;window.__card=name=>N[name]&&showInfo({node:N[name]});
// live list re-read every 10 min (the server caches xrpl.fun): a drawn lot that graduated runs the ceremony once; on load, a graduation
// the server saw in the last 48 h that this browser never announced gets its BONDED banner once (localStorage bcBonded)
setInterval(async()=>{if(!LPD.lots.length||document.hidden)return;try{const d=parseLaunchpad(await (await fetch('launchpad.js',{cache:'no-cache'})).text());
 newlyGraduated(LPD.lots.filter(lo=>!lo.done).map(lo=>lo.L.ticker),d).forEach(bondLot)}catch{}},10*60000);
setTimeout(()=>{for(const t of bannersDue(LP_DATA,readSeen(localStorage))){markSeen(localStorage,t);evBanner(`🏗️ ${escH(t)} BONDED<small>graduated on xrpl.fun · now a city district with its own AMM pool</small>`,'#ffb000')}},Q.has('shot')?0:9000);

// ---------- satellite buildings (one instanced draw call) + rooftops + neon signs ----------
const sats=[];window.__sats=sats;   // read-only layout hook (spacing audit)
// keep-out zones known before anything is placed: the Ember Yard skatepark (built lazily on first skate) and the Estates lake (built later from the same nodes)
const PARKA=window.__skate&&window.__skate.parkArea;
// neighbourhood density = active wallets (n.active: xrpl.to 24h unique traders, else XRPLMeta 24h takers, else holders), log scale, capped per tower
const segD=(x,z,p,q)=>{const dx=q.x-p.x,dz=q.z-p.z,l=dx*dx+dz*dz||1,u=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/l));return Math.hypot(p.x+u*dx-x,p.z+u*dz-z)};
const poolSegsAll=pools.map(p=>[N[p.a].pos,N[p.b].pos]);let poolSegs=pools.filter(p=>!N[p.a].promoted&&!N[p.b].promoted).map(p=>[N[p.a].pos,N[p.b].pos]);   // existing districts + infill lay out exactly as before; promoted districts get their satellites after the infill
const streets=[];
// district ring streets must never cross a neighbouring district's rings: split the gap between overlapping districts in proportion to their radii (deterministic, depends only on positions/sizes), never below the podium + a street
const DR=new Map();{const hubs=E.nodes.filter(n=>!n.minor&&n.pos);hubs.forEach(n=>{let R=n.distR;if(n.name!=='XRP'){hubs.forEach(m=>{if(m===n)return;const d=Math.hypot(n.pos.x-m.pos.x,n.pos.z-m.pos.z),sum=n.distR+m.distR;if(d<sum+10)R=Math.min(R,d*n.distR/sum-5)});R=Math.max(R,n.w*2.05+7)}DR.set(n,R)})}
E.nodes.filter(n=>!n.minor).forEach(n=>{const R=DR.get(n)||n.distR,pr=n.w*2.05;if(n.name==='XRP'){streets.push({type:'ring',c:n.pos,r:40},{type:'ring',c:n.pos,r:62});return}
 if(R*.62>pr+3.5)streets.push({type:'ring',c:n.pos,r:R*.62});streets.push({type:'ring',c:n.pos,r:R*.98})});E.nodes.forEach((n,i)=>{const r=DR.get(n);if(r&&zoneU[i])zoneU[i].z=r});window.__districtR=()=>[...DR].map(([n,r])=>[n.name,+r.toFixed(1),+n.distR.toFixed(1)]);
CORE.filter(c=>N[c]).forEach(c=>{const n=N[c];streets.push({type:'line',a:new THREE.Vector3(Math.cos(n.ang)*62,0,Math.sin(n.ang)*62),b:new THREE.Vector3(Math.cos(n.ang),0,Math.sin(n.ang)).multiplyScalar(RING-(DR.get(n)||n.distR)*.98)})});   // ends ON the district's outer ring (DR may shrink it below distR; the old end left a 2-7 m stub short of the ring, with no junction)
{const segC=(x,z,a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz||1,u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2));return Math.hypot(a.x+u*dx-x,a.z+u*dz-z)};
 [...DR.keys()].filter(n=>n.name!=='XRP'&&!CORE.includes(n.name)&&n.pos).forEach(n=>{const d=Math.hypot(n.pos.x,n.pos.z),R=DR.get(n);if(d-R*.98<80)return;const ux=n.pos.x/d,uz=n.pos.z/d;
  const a=new THREE.Vector3(ux*62,0,uz*62),b=new THREE.Vector3(ux*(d-R*.98),0,uz*(d-R*.98));
  if([...DR].every(([m,r])=>m===n||m.name==='XRP'||segC(m.pos.x,m.pos.z,a,b)>r+3))streets.push({type:'line',a,b,ave:1})})
 const hs=[...DR.keys()].filter(n=>n.name!=='XRP'&&n.pos),seen=new Set();hs.forEach(n=>{hs.filter(m=>m!==n).map(m=>[m,Math.hypot(m.pos.x-n.pos.x,m.pos.z-n.pos.z)]).sort((x,y)=>x[1]-y[1]).slice(0,2).forEach(([m,d])=>{const k=[n.name,m.name].sort().join('|');if(seen.has(k))return;seen.add(k);
  const R1=DR.get(n)*.98,R2=DR.get(m)*.98,gap=d-R1-R2;if(gap<6||gap>110)return;const ux=(m.pos.x-n.pos.x)/d,uz=(m.pos.z-n.pos.z)/d;
  const a=new THREE.Vector3(n.pos.x+ux*R1,0,n.pos.z+uz*R1),b=new THREE.Vector3(m.pos.x-ux*R2,0,m.pos.z-uz*R2);
  if(Math.min(Math.hypot(a.x,a.z),Math.hypot(b.x,b.z),segC(0,0,a,b))<90)return;
  if([...DR].every(([o,r])=>o===n||o===m||o.name==='XRP'||segC(o.pos.x,o.pos.z,a,b)>r+3))streets.push({type:'line',a,b,ave:2})})})}
// A BURN City preview: reserve the road corridor before surrounding parcels
// are laid out. Both ends join real junctions in the existing renderer and traffic graph.
const connectedRoads=Q.get('city-roads')==='preview';
if(!planet&&(Q.get('street-links')==='1'||connectedRoads)&&N.XRP){
 const hub=streets.filter(s=>s.type==='ring'&&s.c===N.XRP.pos);
 for(const link of plazaStreetLinks({inner:hub[0],outer:hub[1],streets,colliders,plaza:{x:0,z:52},park:PARKA})){
  streets.push({...link,a:new THREE.Vector3(link.a.x,0,link.a.z),b:new THREE.Vector3(link.b.x,0,link.b.z)});
 }
}
if(!planet&&connectedRoads&&N.XRP){
 const linkRoads=connectedStreetPreview({streets,hub:N.XRP.pos,
  airport:Q.has('noairport')?null:{x:0,z:FORECOURT.entranceZ},colliders,park:PARKA,
  isWet:estateLake(BASE_NODES,[LPD.c])});
 for(const link of linkRoads)streets.push({...link,a:new THREE.Vector3(link.a.x,0,link.a.z),b:new THREE.Vector3(link.b.x,0,link.b.z)});
}
// road clearance (streets are 9.6 m incl. sidewalks); used deterministically by every placement below and by the load-time audit
const ROAD_HW=4.8,onRoad=(x,z,pad=0)=>streets.some(s=>(s.type==='ring'?Math.abs(Math.hypot(x-s.c.x,z-s.c.z)-s.r):segD(x,z,s.a,s.b))<ROAD_HW+pad);window.__streetsDef=streets;window.__onRoad=onRoad;
// Reserve the same physical mine site before quality-dependent scenery.
const mineEntranceSite=!planet&&minePortalEnabled(Q)&&EXPERIENCE_REGISTRY.get('ember-mine')?.available?
 canonicalMineSite({streets,colliders,launchpad:LPD.c,park:PARKA,lakeAngle:window.__lakePref??XRPL_LAKE_PREFERENCE,inLake:estateLake(BASE_NODES,[LPD.c])}):null;
const mineEntranceReservations=reserveMineSite(mineEntranceSite,colliders);
let mineSurfaceCollider=null;


const ROLEC={amm:0x3cf3ff,blackhole:0x2a2a33,exchange:0xffc23a};
function satsFor(n){
 n.holderB=[];
 n.dens=placeDistrictBuildings(n,{colliders,poolSegs,segD,onRoad,park:PARKA,densityScale:LV.sats,emit:(s)=>{
  const role=s.holder?.role;
  const cell={...s,n,c:s.holder?(role?new THREE.Color(ROLEC[role]):n.col.clone().lerp(new THREE.Color(0xffffff),.15)):n.col};
  sats.push(cell);if(s.holder)n.holderB.push(cell);
 }});
}
BASE_NODES.forEach(satsFor);
// Infill uses the same placement data as its walking collision footprint.
{const cap=TIER==='low'?160:TIER==='medium'?520:1000;
 const hubs=E.nodes.filter(n=>n.pos),maxRadius=Math.max(...[...DR].map(([n,r])=>Math.hypot(n.pos.x,n.pos.z)+r*.9));
 const IPAL=[0x9aa6b8,0x8fb3c9,0xc2b59b,0xa59bc0,0x9cc0b0,0xc9a99a,0xb8c4d0,0x7f93ad].map(c=>new THREE.Color(c));
 window.__infill=placeStreetInfill({colliders,streets,poolSegs,segD,hubs,districtRadius:n=>DR.get(n)||n.distR,maxRadius,cap,
  park:PARKA,inLake:estateLake(BASE_NODES,[LPD.c]),emit:({palette,shade,...s})=>sats.push({...s,c:IPAL[palette].clone().multiplyScalar(shade),n:null,infill:1})});}
poolSegs=poolSegsAll;E.nodes.filter(n=>n.promoted).forEach(satsFor);   // promoted districts' blocks come after the infill (same per-district rules)
{const segs=[],trims=[],crowns=[];sats.forEach(s=>{let y=0,w=s.w;const ns=s.h>22?4:s.h>12?3:s.h>6?2:(rnd()<.4?2:1),FR=[[1],[.62,.38],[.5,.3,.2],[.4,.26,.2,.14]][ns-1].map(f=>f*(.85+rnd()*.3)),fs=FR.reduce((a,b)=>a+b,0),slab=rnd()<.28,shr=.7+rnd()*.18,ca=Math.cos(s.rot),sa=Math.sin(s.rot);let ox=0,oz=0;s._seg=segs.length;s._trim=trims.length;
 for(let j=0;j<ns;j++){const sh=s.h*FR[j]/fs,ax=slab?1.2:1,az=slab?.8:1;if(j&&rnd()<.6){const o=(rnd()-.5)*w*.22;ox+=o*ca;oz+=o*sa}
  segs.push({x:s.x+ox,z:s.z+oz,y:y+sh/2,w,sx:w*ax,sz:w*az,h:sh,c:s.c,rot:s.rot});if(ns>1&&j<ns-1||s.h>9)trims.push({x:s.x+ox,z:s.z+oz,y:y+sh,sx:w*ax*(j===ns-1?.86:.9),sz:w*az*(j===ns-1?.86:.9),c:s.c,rot:s.rot});y+=sh;w*=shr}
 s._seg1=segs.length;s._trim1=trims.length;s.top=y;s.topW=w;s.ox=ox;s.oz=oz;if(TIER!=='low'&&s.h>14&&rnd()<.42)crowns.push(s)});
 const im=new THREE.InstancedMesh(segGeo,bMat(0xffffff,1.6),segs.length);
 segs.forEach((s,i)=>{_m.compose(_v.set(s.x,s.y,s.z),_q.setFromAxisAngle(UPV,s.rot),_s.set(s.sx,s.h,s.sz));im.setMatrixAt(i,_m);im.setColorAt(i,s.c)});S.add(im);
 let TM=null,CM=null;{const tg=new THREE.CylinderGeometry(.84,.84,.22,4).rotateY(Math.PI/4),tm=new THREE.InstancedMesh(tg,new THREE.MeshBasicMaterial({color:0xffffff}),Math.max(1,trims.length));trims.forEach((t,i)=>{_m.compose(_v.set(t.x,t.y,t.z),_q.setFromAxisAngle(UPV,t.rot),_s.set(t.sx,1,t.sz));tm.setMatrixAt(i,_m);tm.setColorAt(i,new THREE.Color(t.c).lerp(new THREE.Color(0xffffff),.35).multiplyScalar(.95))});tm.count=trims.length;S.add(tm);TM=tm;
  if(crowns.length){const cg=new THREE.ConeGeometry(.7,1,4).rotateY(Math.PI/4),cm=new THREE.InstancedMesh(cg,new THREE.MeshBasicMaterial({color:0xffffff}),crowns.length);crowns.forEach((c,i)=>{const hh=c.topW*(1.6+rnd()*1.4);_m.compose(_v.set(c.x+c.ox,c.top+hh/2,c.z+c.oz),_q.setFromAxisAngle(UPV,c.rot),_s.set(c.topW*1.3,hh,c.topW*1.3));cm.setMatrixAt(i,_m);cm.setColorAt(i,new THREE.Color(c.c).multiplyScalar(.8));c.top2=c.top+hh;c._crown=i});S.add(cm);CM=cm}}
 const ac=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x1a2030,metalness:.7,roughness:.5,emissive:0x0a1020}),sats.length*2);let ai=0;const antG=[],padG=[],blink=[];
 sats.forEach(s=>{s._ac=ai;for(let j=0;j<2;j++){_m.compose(_v.set(s.x+(rnd()-.5)*s.topW,s.top+.3,s.z+(rnd()-.5)*s.topW),_q.setFromAxisAngle(UPV,s.rot),_s.set(.5+rnd()*.5,.6,.5+rnd()*.4));ac.setMatrixAt(ai++,_m)}
  if(rnd()<.35){s._ant=antG.length;s._blink=blink.length;antG.push(s);blink.push(s.x,s.top+s.h*.25+.6,s.z)}else if(rnd()<.3){s._pad=padG.length;padG.push(s)}});ac.count=ai;S.add(ac);
 const ant=new THREE.InstancedMesh(new THREE.CylinderGeometry(.05,.07,1,3),new THREE.MeshBasicMaterial({color:0x8899bb}),Math.max(1,antG.length));antG.forEach((s,i)=>{_m.compose(_v.set(s.x,s.top+s.h*.125,s.z),_q.identity(),_s.set(1,s.h*.25,1));ant.setMatrixAt(i,_m)});ant.count=antG.length;S.add(ant);
 const bg=new THREE.BufferGeometry();bg.setAttribute('position',new THREE.Float32BufferAttribute(blink,3));const blinkP=bg.attributes.position;const bm=glowMat(0xff3030,2.2);S.add(new THREE.Points(bg,bm));anim.push(t=>bm.opacity=Math.sin(t*2.6)>.3?1:.15);
 const pad=new THREE.InstancedMesh(new THREE.RingGeometry(.55,.7,20).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xffffff,side:2}),Math.max(1,padG.length));padG.forEach((s,i)=>{_m.compose(_v.set(s.x,s.top+.05,s.z),_q.identity(),_s.set(s.topW,1,s.topW));pad.setMatrixAt(i,_m)});pad.count=padG.length;S.add(pad);
 const signs=sats.filter(()=>rnd()<.45);const sg=new THREE.InstancedMesh(new THREE.BoxGeometry(.25,1,.9),new THREE.MeshBasicMaterial({color:0xffffff}),Math.max(1,signs.length));
 const NEON=[0xff2bd6,0x00e5ff,0xffd166,0x66ff99,0xff5a1a];signs.forEach((s,i)=>{const a=s.rot+Math.PI/4;const hh=Math.min(6,s.h*.35);_m.compose(_v.set(s.x+Math.cos(a)*s.w*.95,s.h*.35+hh/2,s.z-Math.sin(a)*s.w*.95),_q.setFromAxisAngle(UPV,a),_s.set(1,hh,1));sg.setMatrixAt(i,_m);sg.setColorAt(i,new THREE.Color(NEON[i%NEON.length]).multiplyScalar(.9))});sg.count=signs.length;S.add(sg)
 // hide / restore one lot's procedural exterior (segments, trims, crown, roof boxes, antenna + blink, pad, sign) for the CC BY street
 // buildings in citybuildings2.mjs; matrices are kept so a failed model load or ?buildings2=0 simply leaves the lot as it was. Rendering-only:
 // the lot's collider, layout and the shared rnd() sequence are untouched.
 signs.forEach((s,i)=>s._sign=i);const _z=new THREE.Matrix4().makeScale(0,0,0),_kept=new Map();
 const sw=(m,i,on,key)=>{if(i==null||i<0)return;const k=key+i;if(!on){if(!_kept.has(k)){const t=new THREE.Matrix4();m.getMatrixAt(i,t);_kept.set(k,t)}m.setMatrixAt(i,_z)}else if(_kept.has(k)){m.setMatrixAt(i,_kept.get(k));_kept.delete(k)}m.instanceMatrix.needsUpdate=true};
 window.__satHide=(s,hide=true)=>{const on=!hide;for(let i=s._seg;i<s._seg1;i++)sw(im,i,on,'s');for(let i=s._trim;i<s._trim1;i++)sw(TM,i,on,'t');if(s._crown!=null&&CM)sw(CM,s._crown,on,'c');
  for(let i=s._ac;i<s._ac+2;i++)sw(ac,i,on,'a');sw(ant,s._ant,on,'n');sw(pad,s._pad,on,'p');sw(sg,s._sign,on,'g');
  if(s._blink!=null){const j=s._blink/3;if(on&&s._by!=null){blinkP.setY(j,s._by);s._by=null}else if(!on&&s._by==null){s._by=blinkP.getY(j);blinkP.setY(j,-1e4)}blinkP.needsUpdate=true}}}

await stage(0.45,'Igniting districts');
// ---------- fire / inferno / ice ----------
function fireFX(n){const optical=emberFireStyle(EMBER_FIRE,n.name),lvl=n.th.fire,cnt=Math.round((lvl===2?2400:900)*(LV.fx)),geo=new THREE.BufferGeometry(),life=new Float32Array(cnt).map(()=>Math.random()),seed=new Float32Array(cnt).map(()=>Math.random());
 geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(cnt*3),3));const fp=new THREE.Points(geo,glowMat(lvl===2?0xff3a0a:0xff7a20,lvl===2?2.8:2,{opacity:optical.plume}));fp.name='District fire plume';fp.frustumCulled=false;n.group.add(fp);
 const ec=lvl===2?500:260,eg=new THREE.BufferGeometry(),el=new Float32Array(ec).map(()=>Math.random());eg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(ec*3),3));const emb=new THREE.Points(eg,glowMat(0xffb040,1.1,{opacity:optical.embers}));emb.name='District fire embers';emb.frustumCulled=false;n.group.add(emb);
 const fl=new THREE.PointLight(0xff4400,(lvl===2?1100:450)*optical.light,110,1.5);fl.name='District fire light';fl.position.y=n.h+4;n.group.add(fl);
 if(lvl===2){const sh=new THREE.Mesh(new THREE.ConeGeometry(n.w*2.4,n.h*1.4,32,10,true),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:2,uniforms:{t:U.t,fireOpacity:{value:optical.sheath}},
  vertexShader:`uniform float t;varying vec2 vu;void main(){vu=uv;vec3 p=position;p.x+=sin(p.y*.4+t*9.)*.6;p.z+=cos(p.y*.5+t*7.)*.6;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader:`uniform float t,fireOpacity;varying vec2 vu;void main(){float a=(1.-vu.y)*.16*(.6+.4*sin(vu.x*40.+t*12.+vu.y*20.));gl_FragColor=vec4(1.,.35,.08,a*fireOpacity);}`}));sh.name='District fire sheath';sh.position.y=n.h*.85;n.group.add(sh)}
 const H=n.h,Wd=n.w;anim.push((t,dt)=>{const a=geo.attributes.position;for(let i=0;i<cnt;i++){life[i]+=dt*(lvl===2?.95:.65)*(.6+seed[i]*.8);if(life[i]>1)life[i]-=1;const l=life[i];
   const r=Wd*(lvl===2?1.35:.95)*(1.15-l*.95)*(.25+seed[i]*.75),an=seed[i]*40+t*(lvl===2?3.2:1.6)+l*3;a.setXYZ(i,Math.cos(an)*r,H*.93+l*(lvl===2?34:20)+Math.sin(t*9+i)*.4,Math.sin(an)*r)}a.needsUpdate=true;
  const b=eg.attributes.position;for(let i=0;i<ec;i++){el[i]+=dt*.12*(lvl===2?1.6:1);if(el[i]>1)el[i]-=1;const l=el[i],an=i*2.4+l*4,rr=Wd*1.2+l*25+Math.sin(i)*6;b.setXYZ(i,Math.cos(an)*rr,H*.6+l*(lvl===2?120:80),Math.sin(an)*rr)}b.needsUpdate=true;
  fl.intensity=(lvl===2?1100:450)*optical.light*(.7+.5*Math.random())})}
function iceFX(n){const sh=new THREE.Mesh(new THREE.IcosahedronGeometry(n.w*2,1),new THREE.MeshBasicMaterial({color:0x6ab8ff,wireframe:true,transparent:true,opacity:.28}));sh.position.y=n.h*.55;n.group.add(sh);
 const cr=new THREE.Mesh(new THREE.OctahedronGeometry(n.w*.9,0),new THREE.MeshBasicMaterial({color:0xbfe8ff,transparent:true,opacity:.85}));cr.position.y=n.top+n.w;n.group.add(cr);
 const bolts=[...Array(4)].map(()=>{const l=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xbfeaff,transparent:true}));l.frustumCulled=false;n.group.add(l);return l});
 const sc=300,sg=new THREE.BufferGeometry(),sp=new Float32Array(sc*3);for(let i=0;i<sc;i++){const a=Math.random()*6.28,r=n.w*2+Math.random()*30;sp.set([Math.cos(a)*r,Math.random()*n.h,Math.sin(a)*r],i*3)}sg.setAttribute('position',new THREE.BufferAttribute(sp,3));const snow=new THREE.Points(sg,glowMat(0xcfeeff,.9));n.group.add(snow);
 anim.push((t,dt)=>{sh.rotation.y+=dt*.25;sh.rotation.x+=dt*.07;cr.rotation.y+=dt*.8;cr.position.y=n.top+n.w+Math.sin(t*1.5)*1.2;snow.rotation.y+=dt*.05;
  bolts.forEach(b=>{if(Math.random()<.12){const p=[];let y=n.h*(.2+Math.random()*.7),a=Math.random()*6.28;for(let k=0;k<9;k++){p.push(new THREE.Vector3(Math.cos(a)*n.w*(1+k*.22),y+(Math.random()*3-1.2),Math.sin(a)*n.w*(1+k*.22)));a+=Math.random()*.5-.25}b.geometry.setFromPoints(p);b.visible=Math.random()<.7}})})}
E.nodes.forEach(n=>{if(n.th.fire)fireFX(n);if(n.th.ice)iceFX(n)});

await stage(0.55,'Building pool bridges');
// ---------- bridges (AMM pools): locked = solid cyan light-road, unlocked = thin flickering scaffold rails ----------
// Keep the original hit geometry and bridge data; the art variant changes
// only its rendered material. The gold core retains its own later draw.
function emberRailMaterial(curve,color,opacity){
 const m=new THREE.ShaderMaterial({fog:true,transparent:true,depthWrite:false,blending:THREE.NormalBlending,
  uniforms:{...fogU(),c:{value:color},op:{value:opacity},sections:{value:Math.max(1,Math.round(curve.getLength()/7))}},
  vertexShader:`varying vec2 vU;varying vec3 vN;
#include <fog_pars_vertex>
void main(){vU=uv;vN=mat3(modelMatrix)*normal;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
  fragmentShader:`uniform vec3 c;uniform float op,sections;varying vec2 vU;varying vec3 vN;
#include <fog_pars_fragment>
${EMBER_RAIL_SURFACE_GLSL}
void main(){gl_FragColor=emberRail(c,op,vN,vU.x,sections);
${TAIL}
}`});
 m.color=m.uniforms.c.value;
 // Bridge activity, replay and pulse writes continue to use the same property.
 Object.defineProperty(m,'opacity',{configurable:true,get:()=>m.uniforms.op.value,set:v=>{m.uniforms.op.value=v}});
 return m;
}
// ---------- pneumatic glass AMM tubes: translucent glass shell + subtle glowing ribs/rim (Futurama-style), ships fly inside ----------
// One ShaderMaterial per rail replaces the old additive tube material (same draw count). Activity colour/opacity keep flowing in through
// .color / .opacity, so bridgeLook, activity ranking and the promoted merged batch are unchanged. ?tubes=0 restores the old rails.
const GLASS_TUBES=Q.get('tubes')!=='0'&&!planet;
// Optional XRPL-local material art. The normal/legacy tube and other cities
// stay untouched; activity rank and verified LP geometry remain authoritative.
const RAIL_GLOW=GLASS_TUBES&&Q.get('railglow')!=='0';
const RAIL_PULSE=!planet&&Q.get('railpulse')!=='0'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
// Preserve activity hue throughout the moving additive core, even at bright streak peaks.
// Glass-only tint; optional ember/legacy rails retain their existing color profiles.
const RAIL_CORE_WHITE=RAIL_GLOW?.17:EMBER_RAIL?EMBER_RAIL_CORE_WHITE:GLASS_TUBES?.22:.55;
const RAIL_CORE_GRADIENT=RAIL_GLOW?.04:EMBER_RAIL?.04:.10;
const GLASS_RIBS=TIER==='low'?0.55:1.0;   // softer ribs on Low quality
function glassTubeMaterial(curve,color,opacity){
 const m=new THREE.ShaderMaterial({fog:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.NormalBlending,
  uniforms:{...fogU(),c:{value:color},op:{value:opacity},ribs:{value:GLASS_RIBS},sections:{value:Math.max(2,Math.round(curve.getLength()/6))}},
  vertexShader:`varying vec2 vU;varying vec3 vN;varying vec3 vV;
#include <fog_pars_vertex>
void main(){vU=uv;vN=normalize(normalMatrix*normal);vec4 mvPosition=modelViewMatrix*vec4(position,1.);vV=normalize(-mvPosition.xyz);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
  fragmentShader:`uniform vec3 c;uniform float op,ribs,sections;varying vec2 vU;varying vec3 vN;varying vec3 vV;
#include <fog_pars_fragment>
${GLASS_GLSL}
void main(){gl_FragColor=glassTube(c,op,vN,vV,vU.x,sections,ribs,gl_FrontFacing);
${TAIL}
}`});
 m.color=m.uniforms.c.value;
 Object.defineProperty(m,'opacity',{configurable:true,get:()=>m.uniforms.op.value,set:v=>{m.uniforms.op.value=v}});
 return m;
}
// The preview restores a narrow neon glow WITHIN the existing material.
// No extra surface, draw, screen halo, or synthetic pool activity. Both
// ordinary and promoted merged tubes use this exact same shader.
const GLASS_GLSL=RAIL_GLOW?`
vec4 glassTube(vec3 activity,float opacity,vec3 n,vec3 v,float u,float sections,float ribs,bool front){
 float ndv=abs(dot(normalize(n),normalize(v)));
 float rim=pow(1.-ndv,.9);
 float f=fract(u*sections),rib=(1.-smoothstep(.025,.08,min(f,1.-f)))*ribs;
 vec3 glass=mix(activity,vec3(.78,.93,1.),.10);
 vec3 col=glass*(.18+.80*rim)+activity*rib*(.48+.24*rim);
 float a=opacity*(front?(.06+.40*rim):(.02+.12*rim))+rib*opacity*(front?.42:.16);
 return vec4(col,clamp(a,0.,.55));
}`:`
vec4 glassTube(vec3 activity,float opacity,vec3 n,vec3 v,float u,float sections,float ribs,bool front){
 float ndv=abs(dot(normalize(n),normalize(v)));
 float rim=pow(1.-ndv,.9);                                   // glass edges catch the light (Fresnel-like rim)
 float f=fract(u*sections),rib=(1.-smoothstep(.025,.08,min(f,1.-f)))*ribs;   // glowing ribs every ~6 m
 vec3 glass=mix(activity,vec3(.78,.93,1.),.55);               // activity hue through clear glass
 vec3 col=glass*(.16+.55*rim)+vec3(.7,.95,1.)*rib*(.3+.2*rim)+activity*rib*.35;
 float a=opacity*(front?(.07+.34*rim):(.03+.12*rim))+rib*opacity*(front?.42:.16);   // visible glass body, brighter rim + ribs, still see-through
 return vec4(col,clamp(a,0.,.5));
}`;
const maxT=Math.max(...pools.filter(p=>!p.promoted).map(p=>p.tvl_xrp));const bridges=[];const rankT=[...pools.filter(p=>!p.promoted)].sort((a,b)=>b.tvl_xrp-a.tvl_xrp);
// garage decks: on a tower with many bridges, neighbouring bridges land on alternating levels so each gets a full-size hangar bay
const DECK={};E.nodes.forEach(n=>{if(!n.seg0)return;const ends=[];pools.forEach(p=>{if(p.promoted&&!n.promoted)return;const o=p.a===n.name?N[p.b]:p.b===n.name?N[p.a]:null;if(o)ends.push({p,a:Math.atan2(o.pos.z-n.pos.z,o.pos.x-n.pos.x)})});if(!ends.length)return;
 ends.sort((x,y)=>x.a-y.a);const R=(n.seg0.cw+n.seg0.top)/2,need=3.6/Math.max(1,R*Math.cos(Math.PI/n.seg0.sides)),Lv=Math.max(1,Math.min(4,Math.ceil(ends.length*need*1.5/6.283),Math.floor((n.seg0.sh-3)/3.2)||1)),dy=3.2;
 const mid=Math.min(n.h*.33,40),y0=Math.max(2.2,Math.min(mid-(Lv-1)*dy/2,n.seg0.sh-1.6-(Lv-1)*dy));const lvA=[...Array(Lv)].map(()=>[]),gapTo=(L,x)=>L.reduce((m,y)=>Math.min(m,Math.abs(Math.atan2(Math.sin(x-y),Math.cos(x-y)))),9);
 ends.forEach(e=>{let best=0,bg=-1;for(let l=0;l<Lv;l++){const g=gapTo(lvA[l],e.a);if(g>bg+1e-6){bg=g;best=l}}lvA[best].push(e.a);DECK[n.name+'|'+e.p.amm+'|'+e.p.a+e.p.b]={y:y0+best*dy,lv:best}})});
const deckY=(n,p)=>{const d=DECK[n.name+'|'+p.amm+'|'+p.a+p.b];return d?d.y:Math.min(n.h*.33,40)};
// rails land on the tower TOP: roof edge facing the partner tower (landing-pad height on flagship tier); falls back to the old deck height
// tall / busy towers (e.g. XRP): rails fan out to staggered landing points on a ring below the top; a much lower partner lands on a lower tier
const RCNT={},RTOT={},RTB={};pools.forEach(p=>{RTOT[p.a]=(RTOT[p.a]||0)+1;RTOT[p.b]=(RTOT[p.b]||0)+1;if(!p.promoted){RTB[p.a]=(RTB[p.a]||0)+1;RTB[p.b]=(RTB[p.b]||0)+1}});
const RT=p=>p&&p.promoted?RTOT:RTB;   // existing rails keep their own fan-out / dimming; promoted rails count everything
const roofTop=n=>n.roofY==null?null:n.roofY*(n.sy||1)+(n.tier>=4?.95:.4);
const topAt=(n,o,p)=>{const top=roofTop(n);if(top==null)return n.pos.clone().setY(deckY(n,p));const d=_v.set(o.pos.x-n.pos.x,0,o.pos.z-n.pos.z).normalize(),ot=roofTop(o)??deckY(o,p);
 const busy=(RT(p)[n.name]||0)>6||top>90,slot=RCNT[n.name]=(RCNT[n.name]||0)+1;let y=top,R=(n.roofCw||n.w)*(n.sxz||1)*.6,ang=0;
 if(busy||top-ot>25){y=Math.max(12,Math.min(top,ot+10+(slot%6)*3.2));if(y<top-1){R=n.w*(n.sxz||1)*1.08+.6;ang=((slot%5)-2)*.09}}
 const c=Math.cos(ang),s_=Math.sin(ang),dx=d.x*c-d.z*s_,dz=d.x*s_+d.z*c;return new THREE.Vector3(n.pos.x+dx*R,y,n.pos.z+dz*R)};
// gentle arc, raised until it clears every other tower it passes over (top + 3 m, spires included)
const arcMid=(a,b,A,B,i,r)=>{const mid=a.clone().add(b).multiplyScalar(.5);mid.y=Math.max(a.y,b.y)+6+a.distanceTo(b)*.06+(i%3)*2;const q=new THREE.Vector3();
 for(let it=0;it<6;it++){let need=0;const c=new THREE.QuadraticBezierCurve3(a,mid,b);for(let k=1;k<24;k++){c.getPoint(k/24,q);for(const n of E.nodes){if(n===A||n===B||!n.group||n.top==null)continue;
  if(Math.hypot(q.x-n.pos.x,q.z-n.pos.z)<n.w*1.15+r+1.5)need=Math.max(need,n.top+3-q.y)}}if(need<=0)break;mid.y+=need*1.2}mid.y=Math.min(mid.y,Math.max(a.y,b.y)+18+a.distanceTo(b)*.22);return mid};   // capped: never a towering loop
// Rail sync: each major rail ENDS where it meets its tower's swirl helix (same point, radius and height as the helix start, tangent-continuous),
// instead of running on to the roof near the tower axis. helixAt() is the swirl's own helix (same params, same per-tower order/cap), computed from the
// plain arc; railSync() rebuilds the rail as two cubics: helix start -> arc midpoint (horizontal, same clearance height) -> other helix start. +0 draws.
// A pool must have one spiral on EACH connected tower. No liquidity, height,
// or tower-degree cap; busy towers distribute wraps into measured radial lanes.
// On debug ?railsync=0 the legacy unsnapped end remains available for comparison.
const HXN={},RAILSYNC=!(/[?&]debug=1/.test(location.search)&&Q.get('railsync')==='0');
const helixAt=(cu,end,n)=>{
 if(!n)return null;
 const k=HXN[n.name]=(HXN[n.name]||0)+1,slot=towerSpiralLane(k);
 const p0=cu.getPoint(end?1:0),tA=cu.getTangent(end?1:0).clone();
 if(!end)tA.negate();
 const dx=p0.x-n.pos.x,dz=p0.z-n.pos.z,Rin=n.w*(n.sxz||1)*1.1+.6;
 const R=Math.max(Math.hypot(dx,dz),Rin)+slot.radialOffset,a0=Math.atan2(dz,dx);
 const dir=(dx*tA.z-dz*tA.x)>0?-1:1;
 const drop=Math.max(.25,Math.min(22,p0.y-1.2)),lead=.22,TT=slot.turns*6.28318530718;
 const H=(u,o)=>{const a=a0+dir*(lead+u*(1-lead))*TT,rr=towerHelixRadius(R,Rin,u);
  return o.set(n.pos.x+Math.cos(a)*rr,p0.y-drop*(.08+.92*u),n.pos.z+Math.sin(a)*rr)};
 const q=H(0,new THREE.Vector3()),ht=H(.002,new THREE.Vector3()).sub(q).normalize();
 return {k,H,q,ht,R,slot};
};
const railSync=(c0,hx)=>{if(!hx[0]&&!hx[1])return c0;const P0=hx[0]?hx[0].q.clone():c0.v0.clone(),P3=hx[1]?hx[1].q.clone():c0.v2.clone(),d0=hx[0]?hx[0].ht.clone().negate():c0.getTangent(0),d3=hx[1]?hx[1].ht.clone():c0.getTangent(1);
 const M=c0.getPoint(.5),T=c0.getTangent(.5),l0=P0.distanceTo(M)*.5,l3=P3.distanceTo(M)*.5,cp=new THREE.CurvePath();
 cp.add(new THREE.CubicBezierCurve3(P0,P0.clone().addScaledVector(d0,l0),M.clone().addScaledVector(T,-l0),M.clone()));cp.add(new THREE.CubicBezierCurve3(M.clone(),M.clone().addScaledVector(T,l3),P3.clone().addScaledVector(d3,-l3),P3));
 const gp=THREE.CurvePath.prototype.getPoint;cp.getPoint=(t,o)=>gp.call(cp,Math.min(1-1e-7,Math.max(0,t)),o);   // CurvePath.getPoint(1) can return null (float), clamp
 cp.v0=P0;cp.v2=P3;return cp};   // v0/v2 kept: garage decks read the end heights
pools.forEach((p,i)=>{const A=N[p.a],B=N[p.b];const a=topAt(A,B,p),b=topAt(B,A,p);
 const mid=arcMid(a,b,A,B,i,.18+2.1*Math.sqrt(Math.min(1,p.tvl_xrp/maxT)));
 const curve0=new THREE.QuadraticBezierCurve3(a,mid,b);const share=Math.sqrt(Math.min(1,p.tvl_xrp/maxT)),r=.18+2.1*share,L=p.locked_pct/100,minor=p.tvl_xrp<100;const hx=RAILSYNC?[helixAt(curve0,0,A),helixAt(curve0,1,B)]:null,curve=hx?railSync(curve0,hx):curve0;const g=new THREE.Group();S.add(g);const b0={rail:1,pulse:0};const lite=!!p.promoted||TIER==='low'&&rankT.indexOf(p)>=12;   // promoted rails: no kiosk / side rails (their tubes draw in one merged batch)
 const solid=new THREE.Mesh(new THREE.TubeGeometry(curve,64,r,8),(GLASS_TUBES?glassTubeMaterial(curve,new THREE.Color(0x3cf3ff).multiplyScalar(.15+.95*L),minor?.25:.18+.75*L):EMBER_RAIL?emberRailMaterial(curve,new THREE.Color(0x3cf3ff).multiplyScalar(.15+.95*L),minor?.25:.18+.75*L):new THREE.MeshBasicMaterial({color:new THREE.Color(0x3cf3ff).multiplyScalar(.15+.95*L),transparent:true,opacity:minor?.25:.18+.75*L,depthWrite:false,blending:THREE.AdditiveBlending})));
 solid.userData={kind:'bridge',pool:p};if(GLASS_TUBES)solid.renderOrder=3;g.add(solid);pick.push(solid);
 const core=new THREE.Mesh(new THREE.TubeGeometry(curve,64,Math.max(.06,r*.28),5),new THREE.MeshBasicMaterial({color:0xe8ffff,transparent:true,opacity:minor?.3:.35+.65*L}));g.add(core);b0.solid=solid;b0.core=core;
 if(L<.999&&!lite){const colU=L<.3?0xff3b2f:0xffb000,pts=curve.getPoints(48),side=new THREE.Vector3(),rail=[[],[]],ties=[],flk=[];
  pts.forEach((q,k)=>{side.crossVectors(curve.getTangent(k/48),UPV).normalize().multiplyScalar(r+.9);const l=q.clone().add(side),rr=q.clone().sub(side);l.y-=r*.6;rr.y-=r*.6;rail[0].push(l);rail[1].push(rr);if(k%2===0)ties.push(l,rr)});
  const op=(minor?.12:.25+.45*share)*(1-L)+.05;rail.forEach(rp=>{const m=new THREE.LineBasicMaterial({color:colU,transparent:true,opacity:op});g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rp),m));flk.push({m,op})});
  const tm=new THREE.LineBasicMaterial({color:colU,transparent:true,opacity:op*.7});g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ties),tm));flk.push({m:tm,op:op*.7});
  const ph=Math.random()*10,u=1-L,b=b0;b0.flk=flk;anim.push(t=>flk.forEach(f=>f.m.opacity=f.op*b.rail*(.72+.28*Math.sin(t*(1.6+u*1.6)+ph))))}
 if(false)for(let k=1;k<4;k++){const q=curve.getPoint(k/4);const py=new THREE.Mesh(new THREE.CylinderGeometry(.25,.45,q.y,6),new THREE.MeshStandardMaterial({color:0x10172a,metalness:.9,roughness:.4,emissive:L>=.7?0x0a3a40:0x2a1a05}));py.position.set(q.x,q.y/2,q.z);g.add(py)}
 const term=new THREE.Group();const tp=A.pos.clone().add(b.clone().sub(a).setY(0).normalize().multiplyScalar(A.w*2.25));term.position.set(tp.x,0,tp.z);
 const sc=L>=.7?0x3cf3ff:L>=.3?0xffb000:0xff3b2f;const kiosk=new THREE.Mesh(new THREE.BoxGeometry(.9,2.2,.5),new THREE.MeshStandardMaterial({color:0x0b1222,metalness:.8,roughness:.3,emissive:sc,emissiveIntensity:.12}));kiosk.position.y=1.1;if(!lite)term.add(kiosk);
 const scr=new THREE.Mesh(new THREE.PlaneGeometry(.8,.6),new THREE.MeshBasicMaterial({color:sc}));scr.position.set(0,1.6,.26);if(!lite)term.add(scr);term.lookAt(b.x,0,b.z);S.add(term);
 const th=new THREE.Mesh(new THREE.BoxGeometry(1.4,3,1.4),new THREE.MeshBasicMaterial({visible:false}));th.position.y=1.5;th.userData={kind:'terminal',pool:p};term.add(th);pick.push(th);
 bridges.push(Object.assign(b0,{p,curve,r,L,minor,group:g,term,share,Lv:L,hx}))});

// Preserve the old served strict tier only for existing rail navigation
// (no change to gameplay). The visible gold certification and plaques use
// fresh verified LP evidence below, never the cached served gold flag.
let refreshGoldPlaques=()=>{};
{
 const GL=globalThis.BCGold;
 bridges.forEach(b=>{b.lockedXrp=b.p.tvl_xrp*b.L;b.forever=GL.isGold(b.p);b.verifiedForever=false});
 window.__gold={min_tvl:GL.GOLD_MIN_TVL_XRP,min_pct:GL.GOLD_MIN_LOCK_PCT,
   vein_min_locked_xrp:GOLD_RAIL_MIN_LOCKED_XRP,vein_min_pct:GOLD_RAIL_MIN_LOCK_PCT,pools:[]};
 const candidates=planet?[]:bridges.filter(b=>!b.minor);
 if(candidates.length){
  const cv=document.createElement('canvas');cv.width=256;cv.height=96;const x=cv.getContext('2d');x.fillStyle='#1a1205';x.fillRect(0,0,256,96);x.strokeStyle='#ffc64a';x.lineWidth=6;x.strokeRect(0,0,256,96);x.fillStyle='#ffd77a';x.font='900 44px system-ui,sans-serif';x.textAlign='center';x.fillText('∞ FOREVER',128,64);
  const pm=new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6,1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv),side:THREE.DoubleSide,toneMapped:false}),candidates.length*2);
  pm.count=0;pm.name='AMM forever plaques';pm.frustumCulled=false;pm.visible=false;S.add(pm);
  refreshGoldPlaques=()=>{let k=0;for(const b of candidates)if(b.verifiedForever)for(const [A,B] of [[N[b.p.a],N[b.p.b]],[N[b.p.b],N[b.p.a]]]){
    const d=B.pos.clone().sub(A.pos).setY(0).normalize(),tp=A.pos.clone().addScaledVector(d,A.w*2.25);_m.compose(_v.set(tp.x,3.3,tp.z),_q.setFromAxisAngle(UPV,Math.atan2(d.x,d.z)),_s.set(1,1,1));pm.setMatrixAt(k++,_m)}
    pm.count=k;pm.visible=k>0;pm.instanceMatrix.needsUpdate=true;
  };
  anim.push(t=>pm.material.color.setScalar(.5+.08*Math.sin(t*1.6)));
 }
}
// Gold and verified factual labels can appear/disappear with the same
// evidence refresh. Reporting-only labels retain an explicit neutral note.
function updateGoldLabel(b){
 if(planet||b.minor)return;
 const g=b.goldEligibility,pct=g?.verified?g.share*100:b.p.locked_pct;
 const show=Number.isFinite(pct)&&pct>=10;
 if(!show&&!b.goldLabel)return;
 if(!b.goldLabel){
  const el=document.createElement('div');el.className='lbl lockLbl part';el.style.left='0';el.style.top='0';$('labels').appendChild(el);
  const top=b.curve.getPoint(.5),l={el,pos:top.clone().setY(top.y+b.r+2.5),pri:0,minor:true};labelEls.push(l);b.goldLabel=l;
 }
 const l=b.goldLabel;
 l.disabled=!show;if(!show){l.el.style.display='none';l.vis=false;return;}
 const strict=!!g?.forever,eligible=!!g?.eligible;
 l.el.className='lbl lockLbl'+(eligible?'':' part');l.el.style.setProperty('--c',eligible?'#ffc64a':'#8fd8ff');
 const label=(strict?'🔒 LOCKED FOREVER · ':g?.verified?'🔒 LP permanently locked · ':'LP locked (reported) · ')+pct.toFixed(1)+'%';
 if(l.el.textContent!==label){l.el.textContent=label;l.w=0;l.h=0;}
 l.pri=b.p.tvl_xrp*pct/200;
}

// The gold bar is a real nested TubeGeometry rather than a view-facing
// stripe. Every segment shares the surrounding activity-coloured path.
let swirlRecolor=null;
// ---------- AMM rails: one activity-coloured animated tube; gold bar rendered inside ----------
// Locked = LP tokens held by verified black-holed wallets (server/eco.js isBlackhole: DisableMaster, no usable RegularKey, no SignerList).
// Phone-light: one shared shader program for the flow, ONE instanced draw for every seal ring/chain link, DOM labels via the existing declutter.
{const FV='varying vec2 vU;varying vec3 vN;void main(){vU=uv;vN=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  FF='uniform float t,op,sp;uniform vec3 c;varying vec2 vU;varying vec3 vN;void main(){float s=fract(vU.x*9.-t*sp);float streak=smoothstep(0.,.18,s)*smoothstep(.55,.2,s);'+
  'vec3 col=c*(.55+1.1*streak);gl_FragColor=vec4(col,op*(.55+.45*streak)*'+(EMBER_RAIL?EMBER_RAIL_CORE_GAIN:'1.0')+');}';
 const LOCKC=new THREE.Color(0xffb020),EMBC=new THREE.Color(0xff5a1a);
 bridges.forEach(b=>{if(!b.core)return;const o=b.core.material,L=b.L;b.core.material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
   uniforms:{t:U.t,op:{value:o.opacity},sp:{value:.25+.9*Math.min(1,b.share*2)},c:{value:new THREE.Color(0xbff8ff)}},vertexShader:FV,fragmentShader:FF});const nm=b.core.material,dim=Math.min(1,6/Math.max(RT(b.p)[b.p.a]||1,RT(b.p)[b.p.b]||1))**.5;nm.color=nm.uniforms.c.value;Object.defineProperty(nm,'opacity',{get:()=>nm.uniforms.op.value,set:v=>{nm.uniforms.op.value=v*dim}});{const sm=b.solid.material;let so=sm.opacity;Object.defineProperty(sm,'opacity',{get:()=>so,set:v=>{so=v*dim;if((EMBER_RAIL||GLASS_TUBES)&&sm.uniforms?.op)sm.uniforms.op.value=so}});sm.opacity=so}o.dispose()});
}

// One real gold cylinder runs continuously through every rail and its tower
// helix. Shader scales each cross-section by sqrt(VERIFIED permanent LP share).
// The activity-coloured outer tubes remain independent, and no guessed or
// unverified LP percentage can create a gold bar.
const ammGoldGeos=[],ammGoldRanges=[];let ammGoldCount=0,refreshAmmGold=()=>{};
function addAmmGoldTube(b,curve,segments,radius,taper){
 if(b.p.promoted)segments=Math.max(8,Math.round(segments/2));   // promoted districts: half the gold-core segments (long, distant rails)
 const sides=TIER==='low'?4:6,geo=new THREE.TubeGeometry(curve,segments,radius,sides,false),
  pos=geo.getAttribute('position'),centers=new Float32Array(pos.count*3),
  lock=new Float32Array(pos.count),fadeA=new Float32Array(pos.count),v=new THREE.Vector3();
 for(let i=0;i<=segments;i++){
  const u=i/segments;curve.getPointAt(u,v);
  for(let j=0;j<=sides;j++){
   const id=i*(sides+1)+j,at=id*3;
   centers[at]=v.x;centers[at+1]=v.y;centers[at+2]=v.z;
   fadeA[id]=taper?towerStreamOpacity(u):1;
   if(taper){const scale=taper(u);
    pos.setXYZ(id,v.x+(pos.getX(id)-v.x)*scale,v.y+(pos.getY(id)-v.y)*scale,
      v.z+(pos.getZ(id)-v.z)*scale);}
  }
 }
 pos.needsUpdate=true;geo.setAttribute('gCenter',new THREE.BufferAttribute(centers,3));
 geo.setAttribute('gShare',new THREE.BufferAttribute(lock,1));
 geo.setAttribute('gFade',new THREE.BufferAttribute(fadeA,1));
 ammGoldRanges.push({amm:b.p.amm,start:ammGoldCount,end:ammGoldCount+pos.count,b});
 ammGoldCount+=pos.count;ammGoldGeos.push(geo);
}
bridges.forEach(b=>{if(!b.curve||!b.core)return;
 addAmmGoldTube(b,b.curve,64,Math.max(.06,b.r*.28));});

// ---------- AMM swirls: each rail end flows tangent-continuously into a helix wrapping its tower (ONE merged draw) + drifting sparks on the same path (ONE Points draw) ----------
// Join: cubic Bezier lead-in leaves the rail end along the rail tangent and lands on the helix along the helix tangent (C1, no kink);
// flow phase/speed/thickness/colour continue the rail core's so it reads as one stream; tube tapers + fades at the tail.
{const LOW=TIER==='low',SEGH=LOW?16:MOBILE?24:36,SEGB=LOW?5:MOBILE?7:10,RAD=LOW?4:5,geos=[],paths=[],ranges=[],per={},LOCKC=new THREE.Color(0xffb020),CYC=new THREE.Color(0xbff8ff),GOLD=new THREE.Color(0xffc64a),kAt=(cu,t)=>{const h=1e-3;t=Math.min(1-2*h,Math.max(2*h,t));const a=cu.getPoint(t-h),m=cu.getPoint(t),z=cu.getPoint(t+h),d1=z.clone().sub(a),d2=z.clone().add(a).addScaledVector(m,-2);return 4*d1.clone().cross(d2).length()/Math.max(1e-12,d1.length()**3)},kRail=(cu,end)=>{const h=.002;return kAt(cu,end?1-h:h)},tA=new THREE.Vector3(),cP=new THREE.Vector3();
 bridges.forEach(b=>{if(!b.core)return;const Lr=b.curve.getLength(),dim=Math.min(1,6/Math.max(RT(b.p)[b.p.a]||1,RT(b.p)[b.p.b]||1))**.5,cr=Math.max(.06,b.r*.28);
 [0,1].forEach(end=>{const n=N[end?b.p.b:b.p.a];if(!n)return;const hs=b.hx&&b.hx[end];if(b.hx&&!hs)return;const k=hs?hs.k:(per[n.name]=(per[n.name]||0)+1),slot=hs?.slot||towerSpiralLane(k);
  const p0=b.curve.getPoint(end?1:0);b.curve.getTangent(end?1:0,tA);if(!end)tA.negate();   // rail's travel direction at the tower end
  const dx=p0.x-n.pos.x,dz=p0.z-n.pos.z,Rin=n.w*(n.sxz||1)*1.1+.6,R=Math.max(Math.hypot(dx,dz),Rin)+slot.radialOffset,a0=Math.atan2(dz,dx);
  const dir=(dx*tA.z-dz*tA.x)>0?-1:1,drop=Math.max(.25,Math.min(22,p0.y-1.2)),turns=slot.turns,lead=.22,TT=turns*6.28318530718;   // spin the way the rail is already curving
  const H=hs?hs.H:(u,o)=>{const a=a0+dir*(lead+u*(1-lead))*TT,rr=towerHelixRadius(R,Rin,u);return o.set(n.pos.x+Math.cos(a)*rr,p0.y-drop*(.08+.92*u),n.pos.z+Math.sin(a)*rr)};
  const q1=H(0,new THREE.Vector3()),ht=H(.002,new THREE.Vector3()).sub(q1).normalize(),D=p0.distanceTo(q1),kr=kRail(b.curve,end),hb=D*.42;
   // G2-ish join: pick the first handle so the lead-in starts with the rail's own curvature (no sudden tightening), penalising any sharp bend inside it
   let bz=null,best=1e9;if(!hs)for(const f of [.3,.4,.5,.6,.75,.9]){const c3=new THREE.CubicBezierCurve3(p0.clone(),p0.clone().addScaledVector(tA,D*f),q1.clone().addScaledVector(ht,-hb),q1.clone());let km=0;for(let j=1;j<6;j++)km=Math.max(km,kAt(c3,j/6));const cost=Math.abs(kAt(c3,0)-kr)+.5*km;if(cost<best){best=cost;bz=c3}}
  const pts=hs?[hs.q.clone(),hs.H(.01,new THREE.Vector3())]:bz.getPoints(SEGB);if(!hs)for(const p of pts.slice(1)){const ox=p.x-n.pos.x,oz=p.z-n.pos.z,d=Math.hypot(ox,oz);if(d<Rin){p.x=n.pos.x+ox/d*Rin;p.z=n.pos.z+oz/d*Rin}}   // never cut through the tower
  for(let j=1;j<=SEGH;j++)pts.push(H(j/SEGH,new THREE.Vector3()));
  const cv=new THREE.CatmullRomCurve3(pts,false,'centripetal'),SL=cv.getLength(),NS=(hs?0:SEGB)+SEGH,lock=b.forever?1:0,UB=(hs?1:SEGB)/NS,c=CYC.clone().lerp(LOCKC,lock*.55),op=(.35+.65*b.L)*dim,sp=.25+.9*Math.min(1,b.share*2);
  // colour starts cyan (activity colours do not exist yet at build) and is repainted from b.actCol by swirlRecolor(); vein width is packed into fl.y (= sp + 8*round(100*vw))
  const P={cv,b,c:c.clone(),sp,fw:end?1:-1,lock,cx:n.pos.x,cz:n.pos.z,end,slot:k};
  const shell=(rad,aMul,core)=>{const tg=new THREE.TubeGeometry(cv,NS,rad,RAD,false),pa=tg.attributes.position,cnt=pa.count,ca=new Float32Array(cnt*4),fl=new Float32Array(cnt*4),fy=sp;
   // The very first pixel is identical to the parent rail's material. A
   // smooth 30%-of-helix gradient then settles into the tower illumination,
   // instead of snapping from the bridge's solid/neon render styles.
   const railOp=core?(b.minor?.4:.95):(b.minor?.3:.85),helixOp=op*aMul;
   for(let i=0;i<=NS;i++){const u=i/NS;cv.getPointAt(u,cP);const tap=towerStreamTaper(u),alpha=towerJunctionOpacity(railOp,helixOp,u),ph=9*(end?1+u*SL/Lr:-u*SL/Lr);
    for(let r=0;r<=RAD;r++){const v=i*(RAD+1)+r;pa.setXYZ(v,cP.x+(pa.getX(v)-cP.x)*tap,cP.y+(pa.getY(v)-cP.y)*tap,cP.z+(pa.getZ(v)-cP.z)*tap);ca.set([c.r,c.g,c.b,alpha],v*4);fl.set([ph,fy,lock*THREE.MathUtils.smoothstep(u,0,UB*1.5),u],v*4)}}
   tg.setAttribute('sc',new THREE.BufferAttribute(ca,4));tg.setAttribute('fl',new THREE.BufferAttribute(fl,4));geos.push(tg);
   const st0=ranges.length?ranges[ranges.length-1].end:0;ranges.push({P,core,segments:NS,sides:RAD+1,start:st0,end:st0+cnt})};
  shell(cr,1,1);if(!LOW)shell(b.r,.72,0);
  addAmmGoldTube(b,cv,NS,cr,towerStreamTaper);   // core matches the rail core exactly; soft glow sheath (same draw) makes it read from a distance
  paths.push(P)})});
 if(geos.length){const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,uniforms:{t:U.t},
   // Both glow sheaths and main cores follow the exact activity-colour
   // palette and flow phase of the bridge. Gold is a separate physical bar.
   vertexShader:'attribute vec4 sc;attribute vec4 fl;varying vec4 vF;varying vec4 vC;void main(){vF=fl;vC=sc;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'uniform float t;varying vec4 vF;varying vec4 vC;void main(){float s=fract(vF.x-t*vF.y);float st=smoothstep(0.,.18,s)*smoothstep(.55,.2,s);gl_FragColor=vec4(vC.rgb*(.55+1.1*st),vC.a*(.55+.45*st)*'+(EMBER_RAIL?EMBER_RAIL_CORE_GAIN:'1.0')+');}'
   });
  const merged=mergeGeometries(geos),mesh=new THREE.Mesh(merged,m);mesh.frustumCulled=false;mesh.name='AMM swirls';S.add(mesh);let recolor=null;
  // sparks: light, one Points draw on the exact swirl path, moving with the flow; phones ≤150, desktop ≤360 TOTAL (incl. gold dispersal), Low = off
  // gold dispersal (same Points draw, +0 calls): gold swirls shed golden motes over their lower half that drift outward + up with the flow and fade
  const CAP=LOW?0:MOBILE?150:360,gp=paths.filter(P=>P.lock),ND=CAP?Math.min(Math.round(CAP*.5),gp.length*(MOBILE?10:24)):0,NS0=Math.min(CAP-ND,paths.length*(MOBILE?3:5)),NP=NS0+ND;
  if(NP){const pg=new THREE.BufferGeometry(),pp=new Float32Array(NP*3),pc=new Float32Array(NP*3),st=[],ds=[],dq=new THREE.Vector3(),dt3=new THREE.Vector3();
   for(let i=0;i<NS0;i++){const P=paths[i%paths.length];st.push({P,u:Math.random()*.9,v:.05+Math.random()*.08});pc.set([P.c.r,P.c.g,P.c.b],i*3)}
   const spawn=(d,first)=>{const P=d.P,u=.5+Math.random()*.45;P.cv.getPointAt(u,dq);P.cv.getTangentAt(u,dt3);if(P.fw<0)dt3.negate();const ox=dq.x-P.cx,oz=dq.z-P.cz,ol=Math.hypot(ox,oz)||1,vr=.5+Math.random()*1.1,vt=.6+Math.random()*1.2;
    d.x=dq.x;d.y=dq.y;d.z=dq.z;d.vx=ox/ol*vr+dt3.x*vt;d.vy=.35+Math.random()*.7+Math.max(0,dt3.y)*vt;d.vz=oz/ol*vr+dt3.z*vt;d.life=1.6+Math.random()*1.8;d.age=first?Math.random()*d.life:0};
   for(let j=0;j<ND;j++){const d={P:gp[j%gp.length]};spawn(d,true);ds.push(d)}
   pg.setAttribute('position',new THREE.BufferAttribute(pp,3));pg.setAttribute('color',new THREE.BufferAttribute(pc,3));
   const pts=new THREE.Points(pg,new THREE.PointsMaterial({size:MOBILE?.55:.45,vertexColors:true,transparent:true,opacity:.8,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));pts.frustumCulled=false;pts.name='AMM swirl sparks';S.add(pts);
   const q=new THREE.Vector3();let acc=0;anim.push((t,dt)=>{acc+=dt;if(MOBILE&&acc<1/30)return;const d=Math.min(acc,.1);acc=0;st.forEach((s,i)=>{s.u+=s.P.fw*s.v*d*s.P.sp;if(s.u>.9)s.u-=.9;else if(s.u<0)s.u+=.9;s.P.cv.getPointAt(s.u,q);pp[i*3]=q.x;pp[i*3+1]=q.y+Math.sin(t*2+i)*.08;pp[i*3+2]=q.z});
    if(ND){const off=window.__aq&&!window.__aq.bloom;   // adaptive quality already shed bloom: hide motes too
     for(let j=0;j<ND;j++){const m=ds[j],i=NS0+j;m.age+=d;if(m.age>=m.life)spawn(m,false);m.vy+=.25*d;m.x+=m.vx*d;m.y+=m.vy*d;m.z+=m.vz*d;pp[i*3]=m.x;pp[i*3+1]=m.y;pp[i*3+2]=m.z;
      const k=off||!m.P.b.verifiedForever?0:Math.sin(Math.PI*Math.min(1,m.age/m.life))*(1-.5*m.age/m.life)*1.3;pc[i*3]=1*k;pc[i*3+1]=.78*k;pc[i*3+2]=.3*k}pg.attributes.color.needsUpdate=true}
    pg.attributes.position.needsUpdate=true});
   recolor=()=>{for(let i=0;i<NS0;i++){const c=st[i].P.c;pc[i*3]=c.r;pc[i*3+1]=c.g;pc[i*3+2]=c.b}pg.attributes.color.needsUpdate=true}}
  // repaint every swirl (and its sparks) from its pool's live activity colour; gold pools keep gold sparks + vein. Called from actScore(), CPU-only, +0 draws.
  const scA=merged.getAttribute('sc'),sca=scA.array,tc=new THREE.Color();
  swirlRecolor=()=>{for(const P of paths)if(P.b.actCol)P.c.copy(P.b.actCol);
   for(const R of ranges){const ac=R.P.b.actCol;if(!ac)continue;
    for(let i=0;i<=R.segments;i++){
     const gradient=towerJunctionGradient(i/R.segments);
     // Preserve each pool's activity hue: the inner core matches the
     // bridge's local white mix at the seam, then gently grows warmer/brighter.
     tc.copy(ac).lerp(WHITE_C,R.core?RAIL_CORE_WHITE-RAIL_CORE_GRADIENT*gradient:.06*gradient);
     for(let j=0;j<R.sides;j++){const v=R.start+i*R.sides+j;sca[v*4]=tc.r;sca[v*4+1]=tc.g;sca[v*4+2]=tc.b;}
    }}
   scA.needsUpdate=true;if(recolor)recolor()};
  window.__swirl={n:paths.length,expected:bridges.length*2,missing:bridges.length*2-paths.length,perTower:Object.fromEntries(Object.entries(RTOT).map(([name,count])=>[name,{expected:count,actual:paths.filter(P=>name=== (P.end?P.b.p.b:P.b.p.a)).length}])),minor:paths.filter(P=>P.b.minor).length,geos:geos.length,particles:NP,sparks:NS0,disperse:ND,gold:gp.length,veins:[],goldTubeSegments:ammGoldGeos.length};if(/[?&]debug=1/.test(location.search))window.__swirl.paths=paths}}

// Single draw for all permanently locked LP gold cores (both rail and tower).
// The dynamic attribute is updated ONLY by fresh verified /api/amm-lock
// responses; on verification failure every core shrinks to zero. No time-lock,
// supply burn, or explorer-reported percentage can appear as permanent gold.
if(ammGoldGeos.length){
 const merged=mergeGeometries(ammGoldGeos),shareA=merged.getAttribute('gShare'),data=shareA.array;
 const material=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,blending:THREE.NormalBlending,toneMapped:false,
  vertexShader:'attribute vec3 gCenter;attribute float gShare,gFade;varying float vS,vFade;varying vec3 vN;void main(){vS=clamp(gShare,0.,1.);vFade=gFade;float core=.88*sqrt(vS);vec3 p=gCenter+(position-gCenter)*core;vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
  fragmentShader:'varying float vS,vFade;varying vec3 vN;void main(){if(vS<.00001||vFade<.001)discard;vec3 n=normalize(vN);float light=.4+.4*max(0.,dot(n,normalize(vec3(.35,.72,.55))));float gleam=pow(max(0.,dot(n,normalize(vec3(-.3,.9,.2)))),18.);vec3 gold=vec3(.67,.40,.09)*light+vec3(.52,.38,.19)*gleam;gl_FragColor=vec4(gold,vFade);}'
 });
 const mesh=new THREE.Mesh(merged,material);mesh.frustumCulled=false;mesh.renderOrder=3;mesh.name='AMM verified permanent LP gold core';S.add(mesh);
 const perPool=new Map();for(const range of ammGoldRanges){
  if(!perPool.has(range.amm))perPool.set(range.amm,[]);
  perPool.get(range.amm).push(range);
 }
 refreshAmmGold=(account,eligibility)=>{
  const ranges=perPool.get(account);if(!ranges)return;
  const b=ranges[0].b,strict=!!eligibility?.forever,v=eligibility?.eligible?eligibility.goldShare:0;
  const change=b.verifiedForever!==strict;
  b.goldEligibility=eligibility;b.verifiedForever=strict;
  if(b.verifiedGoldShare!==v){
   for(const range of ranges)data.fill(v,range.start,range.end);
   b.verifiedGoldShare=v;shareA.needsUpdate=true;
  }
  updateGoldLabel(b);
  if(change){refreshGoldPlaques();window.__gold.pools=bridges.filter(x=>x.verifiedForever).map(x=>x.p.a+'/'+x.p.b);}
  if(window.__swirl)window.__swirl.veins=bridges.filter(x=>x.verifiedGoldShare>0).map(x=>({
    pool:x.p.a+'/'+x.p.b,lockedPercent:+(x.verifiedGoldShare*100).toFixed(2),
    lockedXrp:Math.round(x.goldEligibility.lockedXrp),
    radiusFraction:+goldCoreRadiusFraction(x.verifiedGoldShare).toFixed(3),
    source:'verified_permanent_lp'
  }));
 };
 if(/[?&]debug=1/.test(location.search))
  window.__ammGold={mesh,segments:ammGoldRanges.length,refresh:refreshAmmGold};
}

// ---------- pool traffic basis (activity colour + card): min 24h volume of the pair ----------
const vol=n=>n.name==='XRP'?null:(n.vol24h??null);
bridges.forEach(b=>{if(planet){b.vol=b.p.volumeUsd;b.volEst=false;return;}const vs=[vol(N[b.p.a]),vol(N[b.p.b])].filter(v=>v!=null);const v=vs.length?Math.min(...vs):b.p.tvl_xrp*.02;b.vol=v;b.volEst=!vs.length});
// ---------- pool activity colouring: percentile of (24h volume + live trades), calm blue -> purple -> orange -> fire red; busier = faster pulse ----------
const WHITE_C=new THREE.Color(0xffffff);const ACT_STOPS=[[0,new THREE.Color(0x2f7bff)],[.45,new THREE.Color(0x9a4bff)],[.75,new THREE.Color(0xff8a2a)],[1,new THREE.Color(0xff3d14)]];
function actColor(a,out){for(let i=1;i<ACT_STOPS.length;i++)if(a<=ACT_STOPS[i][0]){const [a0,c0]=ACT_STOPS[i-1],[a1,c1]=ACT_STOPS[i];return out.copy(c0).lerp(c1,(a-a0)/(a1-a0))}return out.copy(ACT_STOPS[3][1])}
function actScore(){const sc=bridges.map(b=>Math.log10(1+Math.min(b.vol||0,Math.max(1,b.p.tvl_xrp)*3)+(b.liveVol||0)*6));const ord=sc.map((v,i)=>[v,i]).filter(([v,i])=>!bridges[i].p.promoted).sort((x,y)=>x[0]-y[0]),n=Math.max(1,ord.length-1);
 ord.forEach(([v,i],r)=>{const b=bridges[i];b.act=r/n;b.actCol=actColor(b.act,b.actCol||new THREE.Color());if(b.solid)bridgeLook(b)});
 // promoted rails are coloured on the existing rails' scale (where they would rank among them), so adding them never recolours the city
 bridges.forEach((b,i)=>{if(!b.p.promoted)return;let k=0;for(const [v] of ord)if(v<sc[i])k++;b.act=Math.min(1,k/n);b.actCol=actColor(b.act,b.actCol||new THREE.Color());if(b.solid)bridgeLook(b)});if(swirlRecolor)swirlRecolor()}
let actDirty=0;setInterval(()=>{bridges.forEach(b=>{if(b.liveVol)b.liveVol*=.93});if(actDirty){actDirty=0;actScore()}},10000);

const hoverGeo=(()=>{const col=(g,r,gg,b,accent=0)=>{const n=g.attributes.position.count,c=new Float32Array(n*3);for(let i=0;i<n;i++)c.set([r,gg,b],i*3);g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setAttribute('shipAccent',new THREE.BufferAttribute(new Float32Array(n).fill(accent),1));return g};
 return mergeGeometries([col(new THREE.SphereGeometry(1,14,8).scale(1.15,.26,.5),1,1,1),col(new THREE.SphereGeometry(1,12,6,0,6.283,0,1.6).scale(.5,.3,.36).translate(-.12,.08,0),.25,.55,1),
  col(new THREE.CapsuleGeometry(.11,.7,2,6).rotateZ(Math.PI/2).translate(-.15,-.12,.5),.6,.6,.7,1),col(new THREE.CapsuleGeometry(.11,.7,2,6).rotateZ(Math.PI/2).translate(-.15,-.12,-.5),.6,.6,.7,1)])})();
// ---------- garages: every bridge ends in a lit hangar bay on the tower face; ships fly in and out of them ----------
// one bay per bridge end (instanced: dark vestibule, neon frame + canopy, lit slatted interior) · frames flash when a ship docks or departs
// garage bays retired (rails now land on tower tops): DOOR keeps only the dock points ships use; its meshes are not added to the scene
const DOOR=(()=>{const list=[],byN={},byL={};bridges.forEach(b=>[0,1].forEach(end=>{const n=N[end?b.p.b:b.p.a],o=N[end?b.p.a:b.p.b];if(!n||!n.seg0)return;
  const dk=DECK[n.name+'|'+b.p.amm+'|'+b.p.a+b.p.b],d={lv:dk?dk.lv:0,b,end,n,dir:new THREE.Vector3(o.pos.x-n.pos.x,0,o.pos.z-n.pos.z).normalize(),pulse:0,i:list.length};d.ang=Math.atan2(d.dir.z,d.dir.x);list.push(d);(byN[n.name]=byN[n.name]||[]).push(d);(byL[n.name+'|'+d.lv]=byL[n.name+'|'+d.lv]||[]).push(d);(b.doors=b.doors||[])[end]=d}));
 // bay width: sized to the bridge, never wider than the tower face or the gap to the neighbouring bay
 Object.values(byL).forEach(ds=>{ds.sort((a,b)=>a.ang-b.ang);ds.forEach((d,k)=>{const n=d.n,s0=n.seg0,R=(s0.cw+s0.top)/2,rin=R*Math.cos(Math.PI/s0.sides);
  let gap=6.283;if(ds.length>1){const pa=ds[(k-1+ds.length)%ds.length].ang,na=ds[(k+1)%ds.length].ang;gap=Math.min((d.ang-pa+6.283)%6.283||6.283,(na-d.ang+6.283)%6.283||6.283)}
  d.w=Math.max(1.4,Math.min(2.4+d.b.r*1.4,5.2,2*R*Math.sin(Math.PI/s0.sides)*.8,gap*rin*.85));d.h=Math.min(2.9,d.w*.62+.55)})});
 const recG=new THREE.BoxGeometry(1,1,1),bar=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
 const frG=mergeGeometries([bar(.09,1.08,1.08,-.52,0,0),bar(.09,1.08,1.08,.52,0,0),bar(1.14,.1,1.5,0,.54,.2),bar(1.04,.04,.06,0,-.5,.5)]);
 const cv=document.createElement('canvas');cv.width=64;cv.height=64;const cx=cv.getContext('2d');const gr=cx.createLinearGradient(0,0,0,64);gr.addColorStop(0,'#2a1606');gr.addColorStop(.55,'#ff9a3c');gr.addColorStop(1,'#fff1c9');cx.fillStyle=gr;cx.fillRect(0,0,64,64);
 cx.fillStyle='rgba(0,0,0,.38)';for(let y=3;y<40;y+=6)cx.fillRect(0,y,64,2);cx.fillStyle='rgba(255,255,255,.5)';cx.fillRect(10,58,44,2);const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
 const inG=new THREE.PlaneGeometry(.9,.9);
 const rec=new THREE.InstancedMesh(recG,new THREE.MeshStandardMaterial({color:0x090d18,metalness:.8,roughness:.45}),Math.max(1,list.length));
 const fr=new THREE.InstancedMesh(frG,new THREE.MeshBasicMaterial({color:0xffffff}),Math.max(1,list.length));
 const lit=new THREE.InstancedMesh(inG,new THREE.MeshBasicMaterial({map:tex,color:0xffffff}),Math.max(1,list.length));
 [rec,fr,lit].forEach(m=>{m.frustumCulled=false;m.userData.noBatch=1});const _c=new THREE.Color(),_o=new THREE.Object3D();
 function place(d){const n=d.n,s0=d.n.seg0,sx=n.sxz||1,yb=d.end?d.b.curve.v2.y:d.b.curve.v0.y,R=(s0.cw+(s0.top-s0.cw)*Math.min(1,yb/(s0.sh*(n.sy||1))))*sx,rin=R*Math.cos(Math.PI/s0.sides),c=d.b.curve,len=d.b.len||(d.b.len=c.getLength());
  // where the bridge crosses the bay's front face (and a point just inside the wall, where ships vanish/appear)
  const at=dist=>{for(let k=0;k<=240;k++){const u=k/240,uu=d.end?1-u:u;c.getPoint(uu,_v);if(Math.hypot(_v.x-n.pos.x,_v.z-n.pos.z)>=dist)return uu}return d.end?0:1};
  const front=R+.25;d.uF=at(front);d.uIn=at(Math.max(.3,rin*.55));c.getPoint(d.uF,_v);d.y=_v.y;
  const depth=front-rin+.6,mid=(front+rin-.6)/2,w=Math.min(d.w,2*R*Math.sin(Math.PI/s0.sides)*.8+.2),h=d.h;d.wn=w;
  _o.position.set(n.pos.x+d.dir.x*mid,d.y,n.pos.z+d.dir.z*mid);_o.lookAt(_o.position.x+d.dir.x,d.y,_o.position.z+d.dir.z);_o.scale.set(w*1.12,h*1.08,depth);_o.updateMatrix();rec.setMatrixAt(d.i,_o.matrix);
  _o.position.set(n.pos.x+d.dir.x*(front-.5),d.y,n.pos.z+d.dir.z*(front-.5));_o.scale.set(w,h,1);_o.updateMatrix();fr.setMatrixAt(d.i,_o.matrix);
  _o.position.set(n.pos.x+d.dir.x*(front+.02),d.y,n.pos.z+d.dir.z*(front+.02));_o.scale.set(w,h,1);_o.updateMatrix();lit.setMatrixAt(d.i,_o.matrix)}
 function tint(d){_c.copy(d.n.col).lerp(new THREE.Color(0xffffff),.25).multiplyScalar(.9+d.pulse*2.6);fr.setColorAt(d.i,_c);_c.setScalar(.75+d.pulse*.9);lit.setColorAt(d.i,_c)}
 list.forEach(d=>{place(d);tint(d)});[rec,fr,lit].forEach(m=>{m.instanceMatrix.needsUpdate=true});if(fr.instanceColor)fr.instanceColor.needsUpdate=true;if(lit.instanceColor)lit.instanceColor.needsUpdate=true;
 const hot=new Set();
 anim.push((t,dt)=>{if(!hot.size)return;for(const d of hot){d.pulse=Math.max(0,d.pulse-dt*1.4);tint(d);if(!d.pulse)hot.delete(d)}fr.instanceColor.needsUpdate=lit.instanceColor.needsUpdate=true});
 return {list,byN,flash(d){if(!d)return;d.pulse=1;hot.add(d)},reflow(n){const ds=byN[n.name];if(!ds)return;ds.forEach(place);rec.instanceMatrix.needsUpdate=fr.instanceMatrix.needsUpdate=lit.instanceMatrix.needsUpdate=true}}})();
window.__doors=()=>DOOR.list.length;

// ---------- pool traffic = real XRPL swaps: one ship per validated transaction through an AMM pool ----------
// Sails from asset paid in toward asset taken out; size ∝ log(XRP value) subject to tube fit.
// Neon palette: cyan swap, amber large, pale whale, violet multi-pool, green possible self-payment loop.
const TX_NEON=shipNeonEnabled(Q),SHIPN=Math.min(LV.cars,240),ships=new Array(SHIPN).fill(null);let shipI=0,shipLive=0;
const cars=new THREE.InstancedMesh(hoverGeo,installShipNeon(new THREE.MeshStandardMaterial({vertexColors:true,color:0xffffff,metalness:.85,roughness:.3,emissive:0x0a1430}),TX_NEON),SHIPN);cars.frustumCulled=false;cars.name='AMM pool ships';if(GLASS_TUBES){cars.material.transparent=true;cars.renderOrder=5}S.add(cars);   // drawn after the glass shell + gold core so ships inside stay crisp
const _hid=new THREE.Matrix4().makeScale(0,0,0),SHIPC=Object.fromEntries(Object.entries(TX_NEON?NEON_SHIP_PALETTE:LEGACY_SHIP_PALETTE).map(([k,v])=>[k,new THREE.Color(v)]));const SHIPW=Array.from({length:SHIPN},()=>new THREE.Vector3());
const isWhale=shipIsWhale;
for(let i=0;i<SHIPN;i++){cars.setMatrixAt(i,_hid);cars.setColorAt(i,SHIPC.swap)}
const carLG=new THREE.BufferGeometry();carLG.setAttribute('position',new THREE.BufferAttribute(new Float32Array(SHIPN*6).fill(-9999),3));const carC=new Float32Array(SHIPN*6);for(let i=0;i<SHIPN;i++)carC.set([1,.95,.85,1,.12,.1],i*6);carLG.setAttribute('color',new THREE.BufferAttribute(carC,3));
const carL=new THREE.Points(carLG,glowMat(0xffffff,1.6,{vertexColors:true}));carL.frustumCulled=false;carL.name='AMM pool ship lights';if(GLASS_TUBES)carL.renderOrder=6;S.add(carL);const _q2=new THREE.Quaternion().setFromAxisAngle(UPV,Math.PI/2),_sv=new THREE.Vector3(),_sd=new THREE.Vector3();
function spawnShip(e){const b=bridges.find(x=>(e.pool&&e.pool.amm&&x.p.amm===e.pool.amm)||x.p===e.pool);if(!b||!(e.xrp>0))return;
 const observed=shipDirection(e,b.p),wh=isWhale(e),kind=shipLegacyClass(e,TRADE_MIN,wh);
 // Preserve the actual event and gameplay dispatch even where a direction
 // cannot be justified. Do not invent a one-way ship in the new visualization.
 if(TX_NEON&&observed===null){if(wh&&!e.replay)whaleToast(e,-1,b.p);if(window.__cityEvent&&!e.replay)window.__cityEvent('swap',e,kind);return}
 const fwd=TX_NEON?observed:e.from?e.from===b.p.a:e.to?e.to===b.p.b:Math.random()<.5,sc=shipNaturalScale(e.xrp);
 const visualKind=shipVisualClass(e,TRADE_MIN,TX_NEON,wh),i=shipI;shipI=(shipI+1)%SHIPN;if(!ships[i])shipLive++;
 const D0=b.doors&&b.doors[fwd?0:1],D1=b.doors&&b.doors[fwd?1:0];
 const sc0=shipWhaleScale(sc,wh);   // pneumatic tubes: fly down the centreline INSIDE the glass tube, scaled to fit inside b.r
 ships[i]={e,wh,b,fwd,t:0,dur:(5+b.curve.getLength()/40)*(.85+.08*sc)*(wh?1.6:1),sc:GLASS_TUBES?clampShipScale(sc0,b.r):sc0,sc0,side:GLASS_TUBES?0:(fwd?1:-1)*(b.r+1.1+sc*.55),alt:GLASS_TUBES?0:1.4+sc*.55+(i%3)*.7,D0,D1,docked:0};DOOR.flash(D0);cars.setColorAt(i,SHIPC[visualKind]);cars.instanceColor.needsUpdate=true;if(wh&&!e.replay)whaleToast(e,i);if(window.__cityEvent&&!e.replay)window.__cityEvent('swap',e,kind)}
window.__ships=()=>ships.filter(Boolean).length;window.__spawnShip=e=>spawnShip(e);
window.__shipState=()=>ships.map((s,i)=>s&&{i,amm:s.b.p.amm,r:s.b.r,sc:s.sc,side:s.side,alt:s.alt,t:s.t,dur:s.dur,p:SHIPW[i].toArray(),c:s.b.curve.getPoint(Math.min(1,Math.max(0,s.t/s.dur))).toArray()}).filter(Boolean);window.__bridges=()=>bridges.map(b=>({amm:b.p.amm,a:b.p.a,b:b.p.b,r:b.r,promoted:!!b.p.promoted,glass:!!(b.solid&&b.solid.material&&b.solid.material.uniforms&&b.solid.material.uniforms.ribs)}));
function updCars(dt){if(!shipLive)return;const P=carLG.attributes.position;
 for(let i=0;i<SHIPN;i++){const s=ships[i];if(!s)continue;s.t+=dt;
  if(s.t>=s.dur){ships[i]=null;shipLive--;cars.setMatrixAt(i,_hid);P.setXYZ(i*2,0,-9999,0);P.setXYZ(i*2+1,0,-9999,0);continue}
  const u=s.t/s.dur,e=u*u*(3-2*u)*.9+u*.1,c=s.b.curve,D0=s.D0,D1=s.D1;
  // travel from inside the origin bay to inside the destination bay; lanes merge into the bay over the last ~14 m
  const a0=D0?D0.uIn:s.fwd?0:1,a1=D1?D1.uIn:s.fwd?1:0,uu=a0+(a1-a0)*e;c.getPoint(uu,_v);c.getTangent(uu,_t);if(!s.fwd)_t.negate();_sd.crossVectors(_t,UPV).normalize();
  const len=s.b.len||(s.b.len=c.getLength()),dA=D0?Math.abs(uu-D0.uF)*len*Math.sign((uu-D0.uF)*(a1-a0)):99,dB=D1?Math.abs(D1.uF-uu)*len*Math.sign((D1.uF-uu)*(a1-a0)):99;
  const near=Math.min(dA,dB),D=dA<dB?D0:D1,f=D?Math.min(1,Math.max(0,near/14)):1,ff=f*f*(3-2*f);
  const sideD=GLASS_TUBES?0:D?Math.sign(s.side)*D.wn*.2:s.side,altD=GLASS_TUBES?0:D?.12*D.h:s.alt;_v.addScaledVector(_sd,sideD+(s.side-sideD)*ff);_v.y+=altD+(s.alt-altD)*ff;
  if(D1&&!s.docked&&dB<=0){s.docked=1;DOOR.flash(D1)}
  const fit=D?Math.min(s.sc,D.wn*.5):s.sc,k=(fit+(s.sc-fit)*ff)*Math.min(1,s.t/.35,(s.dur-s.t)/.35);_m.lookAt(_t,ORIGIN,UPV);_q.setFromRotationMatrix(_m).multiply(_q2);_m.compose(_v,_q,_sv.setScalar(k));cars.setMatrixAt(i,_m);SHIPW[i].copy(_v);
  P.setXYZ(i*2,_v.x+_t.x*.95*k,_v.y+_t.y*.95*k,_v.z+_t.z*.95*k);P.setXYZ(i*2+1,_v.x-_t.x*.95*k,_v.y-_t.y*.95*k,_v.z-_t.z*.95*k)}
 cars.instanceMatrix.needsUpdate=true;P.needsUpdate=true}

// ---------- tappable ships: every ship is a real XRPL trade ----------
const XL='https://livenet.xrpl.org';let followI=-1,followH=null;
const ago=w=>{const d=Math.max(0,(Date.now()-new Date(w).getTime())/1e3);return d<60?Math.round(d)+'s ago':d<3600?Math.round(d/60)+'m ago':Math.round(d/3600)+'h ago'};
function descTrade(e,wh){const p=e.pool||{},dir=shipDirection(e,p),buy=dir===null?null:dir?p.b:p.a,sell=dir===null?null:dir?p.a:p.b,estimated=shipEstimated(e,p),acc=e.account||'';
 const loop=selfPaymentLoop(e),type=loop?LOOP_LABEL:e.hops>1?`Routed through ${e.hops} pools`:e.kind==='OfferCreate'?'DEX offer':'Swap';
 return `<button class="x" aria-label="Close">✕</button><h2>${wh?'🐋 Whale trade':'🚀 Live trade'} · ${escH(p.a)} ⇄ ${escH(p.b)}</h2><table>
<tr><td>Trade</td><td>${loop?`<b>Self-payment</b> through ${escH(p.a)}/${escH(p.b)}`:dir===null?'Pool touched · direction unavailable':`<b>Bought ${escH(buy)}</b> with ${escH(sell)}`}</td></tr>
<tr><td>Size (XRP equivalent)</td><td><b style="color:${wh?'#fff2a0':'#9fe8ff'}">${estimated?'~':''}${fmt(e.xrp,e.xrp<1?4:e.xrp<10?2:0)} XRP</b>${estimated?' <span class="dim">estimated equivalent</span>':''}${p.tvl_xrp&&e.xrp/p.tvl_xrp>=1e-4?` <span class="dim">${(100*e.xrp/p.tvl_xrp).toFixed(e.xrp/p.tvl_xrp<.01?2:1)}% of pool</span>`:''}</td></tr>
<tr><td>Type</td><td>${type}${loop?`<br><span class="dim">${LOOP_NOTE}</span>`:''}</td></tr>
<tr><td>Trader</td><td>${acc?`<a href="${XL}/accounts/${acc}" target="_blank" rel="noopener">${acc.slice(0,6)}…${acc.slice(-4)}</a>`:'—'}</td></tr>
<tr><td>When</td><td>${e.when?ago(e.when):'just now'}${e.ledger?` · ledger ${fmt(e.ledger)}`:''}</td></tr></table>
<div style="display:flex;gap:6px;margin-top:8px">${e.hash?`<a class="tbtn" href="${XL}/transactions/${e.hash}" target="_blank" rel="noopener">View on XRPL ↗</a>`:''}<button class="tbtn" data-follow>🎥 Follow ship</button></div>`}
function tradeCSS(){if(document.getElementById('tradeCSS'))return;const st=document.createElement('style');st.id='tradeCSS';st.textContent='#info .tbtn{flex:1;text-align:center;background:#ffffff12;border:1px solid #ffffff2a;color:#fff;border-radius:7px;padding:6px 4px;font:600 12px system-ui,sans-serif;text-decoration:none;cursor:pointer}#info .tbtn:disabled{opacity:.45;cursor:default}#info td a{color:#9fe8ff}';document.head.appendChild(st)}
function showTrade(i,e){tradeCSS();e=e||(ships[i]&&ships[i].e);if(!e)return;if(!(e.pool&&e.pool.a)&&ships[i]&&ships[i].e===e)e.pool=ships[i].b.p;const el=$('info'),wh=isWhale(e);el.innerHTML=descTrade(e,wh);el.classList.remove('v2');el.style.display='block';el.scrollTop=0;
 el.querySelector('.x').onclick=()=>{el.style.display='none';followI=-1};const f=el.querySelector('[data-follow]');
 if(f){const live=i>=0&&ships[i]&&ships[i].e===e;f.disabled=!live||mode!=='orbit';if(!live)f.textContent='Ship has docked';else if(mode!=='orbit')f.textContent='Follow (orbit view)';f.onclick=()=>{followI=i;followH=e;f.textContent='Following…'}}}
function pickShip(x,y,touch){if(!cars.visible)return -1;let best=-1,bd=touch?44:26;for(let i=0;i<SHIPN;i++){const s=ships[i];if(!s||s.t<.3)continue;_p.copy(SHIPW[i]).project(C);if(_p.z>1)continue;
 const sx=(_p.x+1)/2*innerWidth,sy=(1-_p.y)/2*innerHeight,d=Math.hypot(sx-x,sy-y)-(s.wh?14:0);if(d<bd){bd=d;best=i}}return best}
anim.push(()=>{if(followI<0)return;const s=ships[followI];if(!s||s.e!==followH||mode!=='orbit'){followI=-1;return}orbit.target.lerp(SHIPW[followI],.12);
 const d=C.position.distanceTo(orbit.target);if(d>90)C.position.lerp(orbit.target,.02)});
let lastToast=0,tradeCssOn=false;function whaleToast(e,i,p=e.pool||{}){if(!cars.visible)return;const now=performance.now();if(now-lastToast<12e3||Q.has('shot'))return;lastToast=now;
 if(!tradeCssOn){tradeCssOn=true;tradeCSS()}
 // Through the notification lane: low priority, deduped, never over a sheet/joystick; tap to watch.
 const dir=shipDirection(e,p),buy=dir===null?null:dir?p.b:p.a,estimated=shipEstimated(e,p);
 notifyLane({text:`🐋 Whale: ${estimated?'~':''}${fmt(e.xrp)} XRP equivalent ${buy?'into '+buy:'· pool touched'} · tap for details`,color:'#fff2a0',priority:'low',key:'whale',ttl:6000,
  onClick:()=>{showTrade(i,e);if(mode==='orbit'&&ships[i]&&ships[i].e===e){followI=i;followH=e}}});
 if(window.__sfx)try{window.__sfx('whale')}catch(_){}}
window.__trade={showTrade,pickShip,whaleToast};
// ---------- live tower shapes: height follows market cap, footprint follows TVL; towers ease to new size as the numbers move ----------
const RESHAPE=new Set();
function reshapeTowers(){MAXT=Math.max(1,...E.nodes.filter(n=>n.name!=='XRP'&&!n.promoted).map(n=>n.tvl||0));
 E.nodes.forEach(n=>{if(!n.group||n.name==='XRP')return;const ty=Math.min(2,Math.max(.5,towerH(n)/n.h0)),tx=Math.min(1.8,Math.max(.55,towerW(n)/n.w0));
  if(Math.abs(ty-n.ty)>.01||Math.abs(tx-n.txz)>.01){n.ty=ty;n.txz=tx;RESHAPE.add(n)}
  if(n.lblEl&&!n.minor){const sm=n.lblEl.querySelector('small');if(sm)sm.textContent=fmt(n.tvl)+' XRP TVL'}
  if(SHAPE&&n.grade&&n.wMax!=null&&!n.rg&&!(RP&&RP.on)){const sh=towerShape(n.tvl,n.mc,{maxW:n.wMax,prev:{grade:n.grade,pencil:n.pencil}});
   if(!sameLook(sh,n)&&performance.now()-(n.gradeAt||-1e9)>=GRADE_HOLD&&REGRADE.size<2)regrade(n,sh)}})}
window.__reshape=reshapeTowers;
// ---------- live restyle (Nov 28, 2026): a tower's shape grade (grand / standard / plain / pencil) follows liquidity + market cap while
// the page is open. tower-shape-core's hysteresis bands stop flip-flopping on a line, and a tower changes look at most once per
// GRADE_HOLD (10 min). The swap: the tower eases down to 65% height, its hero parts are rebuilt with the new grade at the size it was
// built at (so the live size easing, FX, halos, light and label stay as they are), merged per material like batchStatic (same draw
// count), then it eases back up. Only existing materials/programs are used (bMat facades = one program, uLit uniform), never a new light.
const REGRADE=new Set(),GRADE_HOLD=(Q.has('gradetest')||Q.has('debug'))&&Q.has('gradehold')?+Q.get('gradehold'):10*60e3,RG_DOWN=.55,RG_UP=.8,NOOP=()=>{};
function regrade(n,look){n.rg={look,t:0,ph:0};n.gk=1;REGRADE.add(n);RESHAPE.delete(n)}
function rebuildTower(n,look){const live={w:n.w,h:n.h};n.grade=look.grade;n.pencil=!!look.pencil;n.w=n.w0;n.h=n.h0;
 if(n.animR)for(let i=n.animR[0];i<n.animR[1];i++)anim[i]=NOOP;   // retire the old parts' animations (strips, spinning crowns, beacons)
 HT_RB=true;let tg;try{tg=heroTower(n,true)}finally{HT_RB=false}batchGroup(tg);
 for(const c of n.group.children.filter(c=>c.userData.hero)){n.group.remove(c);if(c.geometry&&c.geometry!==scafGeo&&c.geometry!==segGeo)c.geometry.dispose()}
 for(const c of tg.children.slice())n.group.add(c);
 n.top0=n.top;n.w=live.w;n.h=live.h;n.top=n.top0*n.sy;if(n.lbl)n.lbl.pos.y=n.top+4;n.coll.r=n.w*1.05;n.coll.h=n.h*.42;try{DOOR.reflow(n)}catch(_){}RAILS=null;
 n.gradeAt=performance.now();n.regrades=(n.regrades||0)+1}
anim.push((t,dt)=>{if(!REGRADE.size)return;const ez=x=>x*x*(3-2*x);
 for(const n of REGRADE){const r=n.rg;r.t+=dt;
  if(r.ph===0){const p=Math.min(1,r.t/RG_DOWN);n.gk=1-.35*ez(p);if(p>=1){rebuildTower(n,r.look);r.ph=1;r.t=0}}
  else{const p=Math.min(1,r.t/RG_UP);n.gk=.65+.35*ez(p);if(p>=1){n.gk=1;n.rg=null;REGRADE.delete(n)}}
  n.group.scale.set(n.sxz,n.sy*n.gk,n.sxz)}});
if(Q.has('debug')||Q.has('gradetest'))window.__regrade=(name,grade,pencil)=>{const n=N[name];if(!n||!n.group||n.name==='XRP')return false;regrade(n,{grade,pencil:!!pencil});return true};
anim.push((t,dt)=>{if(!RESHAPE.size)return;const k=1-Math.exp(-dt*1.1);
 for(const n of RESHAPE){n.sy+=(n.ty-n.sy)*k;n.sxz+=(n.txz-n.sxz)*k;if(Math.abs(n.ty-n.sy)<.001&&Math.abs(n.txz-n.sxz)<.001){n.sy=n.ty;n.sxz=n.txz;RESHAPE.delete(n)}
  n.group.scale.set(n.sxz,n.sy*(n.gk||1),n.sxz);n.h=n.h0*n.sy;n.w=n.w0*n.sxz;n.top=n.top0*n.sy;n.lbl.pos.y=n.top+4;n.coll.r=n.w*1.05;n.coll.h=n.h*.42;DOOR.reflow(n)}});
await stage(0.65,'Streets & traffic');
// ---------- streets: district ring roads + hub avenues, ground traffic, street lights ----------
// streets v3: opaque asphalt/composite strips (no blending, no overlap): rings carry junction "mouth" data so the curb turns into a rounded
// corner where an avenue joins, avenues are trimmed to the ring's sidewalk edge, lane lines / crosswalks / stop bars line up with the car lanes
// (cars drive ±1.25 m from the centreline, asphalt ±2.5, curb to 2.78, sidewalk to 4.8 = ROAD_HW). uv.x = metres across, uv.y = metres along.
// aj = (junction metres, side/second end, kind, skew): kind 1 = ring (signed arc metres to nearest junction, side of the mouth), 2 = avenue
// (metres from start / end junction centres), 0 = plain strip (estate road etc).
{let k=0;streets.forEach(s=>{if(s.type!=='line'||k>=24)return;const m=s.b.clone().sub(s.a);const la=s.a.length(),lb=s.b.length();if(Math.min(la,lb)<88&&Math.max(la,lb)>74){const d=(la<lb?s.b:s.a).clone().setY(0).normalize(),c=Math.abs(m.clone().normalize().dot(d));if(c>.98)RIVER_BR.value[k++].set(d.x,d.z)}})}
const STRIP=(pts,closed,W,P,UV,IX,AJ,ajf)=>{const n=pts.length,v0=P.length/3,m=closed?n+1:n;let along=0;for(let k=0;k<m;k++){const i=k%n,a=pts[i],b=pts[closed?(i+1)%n:Math.min(n-1,i+1)],c=pts[closed?(i-1+n)%n:Math.max(0,i-1)];const tx=b.x-c.x,tz=b.z-c.z,l=Math.hypot(tx,tz)||1,nx=-tz/l,nz=tx/l;if(k)along+=a.distanceTo(pts[(k-1)%n]);
  P.push(a.x+nx*W/2,a.y,a.z+nz*W/2,a.x-nx*W/2,a.y,a.z-nz*W/2);UV.push(W/2,along,-W/2,along);if(AJ){const j=ajf(a,along,nx,nz);AJ.push(...j,...j)}if(k<m-1){const q=v0+k*2,r=q+2;IX.push(q,q+1,r,q+1,r+1,r)}}};
let STREETM=null,STREETML=null;const ROADJ=[];const RHS=/[?&]traffic=classic/.test(location.search)?'1.':'-1.';{   // RHS: -1 = right-hand traffic (stop bars on the approach lane of traffic.mjs), 1 = classic left-hand
const P=[],UV=[],IX=[],AJ=[],SW=9.6,HW=SW/2,RF=2.0;
 const onRing=(p,s)=>s.type==='ring'&&Math.abs(Math.hypot(p.x-s.c.x,p.z-s.c.z)-s.r)<.75;
 // junctions: every avenue end that sits on a ring centreline (avenues are radial, so they meet the ring square-on)
 streets.forEach(s=>{if(s.type!=='line')return;for(const [p,q] of [[s.a,s.b],[s.b,s.a]]){const r=streets.find(o=>onRing(p,o));if(!r)continue;const dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)||1;ROADJ.push({ring:r,x:p.x,z:p.z,dx:dx/l,dz:dz/l,line:s})}});
 const ringJ=r=>ROADJ.filter(j=>j.ring===r);
 streets.forEach(s=>{if(s.type==='line'){const L=s.a.distanceTo(s.b),ja=ROADJ.some(j=>j.line===s&&j.x===s.a.x&&j.z===s.a.z),jb=ROADJ.some(j=>j.line===s&&j.x===s.b.x&&j.z===s.b.z),t0=ja?HW-.05:0,t1=jb?HW-.05:0;if(L-t0-t1<2)return;
   const k=Math.max(2,Math.ceil((L-t0-t1)/8)),pts=[],d=s.b.clone().sub(s.a).setY(0).normalize();for(let i=0;i<=k;i++){const m=t0+(L-t0-t1)*i/k;pts.push(s.a.clone().addScaledVector(d,m).setY(.1))}
   STRIP(pts,false,SW,P,UV,IX,AJ,(a,al)=>[ja?t0+al:999,jb?L-t0-al:999,2,0])}
  else{const k=Math.max(64,Math.round(s.r*1.6)),pts=[];for(let i=0;i<k;i++){const a=i/k*6.2832;pts.push(new THREE.Vector3(s.c.x+Math.cos(a)*s.r,.09,s.c.z+Math.sin(a)*s.r))}
   const js=ringJ(s).map(j=>({th:Math.atan2(j.z-s.c.z,j.x-s.c.x),j}));
   STRIP(pts,true,SW,P,UV,IX,AJ,(a,al,nx,nz)=>{const th=Math.atan2(a.z-s.c.z,a.x-s.c.x);let best=null,bd=1e9;for(const o of js){let dd=th-o.th;dd=Math.atan2(Math.sin(dd),Math.cos(dd));const m=dd*s.r;if(Math.abs(m)<Math.abs(bd)){bd=m;best=o}}
    if(!best||Math.abs(bd)>40)return[99,0,1,0];const side=Math.sign(best.j.dx*nx+best.j.dz*nz)||1;return[bd,side,1,0]})}});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2));g.setAttribute('aj',new THREE.Float32BufferAttribute(AJ,4));g.setIndex(IX);
 const mk=off=>new THREE.ShaderMaterial({side:THREE.DoubleSide,fog:true,polygonOffset:true,polygonOffsetFactor:off,polygonOffsetUnits:off,uniforms:{...fogU(),t:U.t,day:U.day,wet:U.wet,storm:U.storm,flash:U.flash,sunD:U.sunD},
  vertexShader:`attribute vec4 aj;varying vec2 vS;varying vec4 vJ;${SFX.road.vpars}\n${FOGV}\nvoid main(){vS=uv;vJ=aj;${SFX.road.vmain}vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
  fragmentShader:`uniform float t,day,wet;varying vec2 vS;varying vec4 vJ;\n#include <fog_pars_fragment>\n${NOISE}\n${SFX.road.fpars}
  void main(){float sx=vS.x,a=abs(sx),v=vS.y,e=a-2.5,lit=mix(1.,2.5,day),kind=vJ.z,jl=99.,ap=0.,cw=0.,sb=0.,mouth=0.,nocl=0.,noed=0.;const float RF=${RF.toFixed(1)};
   if(kind>.5&&kind<1.5){jl=abs(vJ.x);ap=sx*vJ.y;
    if(vJ.y!=0.&&ap>0.&&jl<2.5+RF+.01){vec2 q=vec2(ap-2.5-RF,jl-2.5-RF);e=(q.x<0.&&q.y<0.)?RF-length(q):RF+min(q.x,q.y);mouth=1.;
     if(ap>2.95&&ap<4.65&&jl<2.3)cw=step(.5,fract(vJ.x+.25));}
    if(jl>3.1&&jl<4.9&&a<2.3)cw=step(.5,fract(sx+.25));
    if(jl>5.05&&jl<5.4&&vJ.x*sx*${RHS}>0.&&a<2.3&&a>.2)sb=1.;
    if(vJ.y!=0.){nocl=step(jl,5.45);noed=step(2.95,jl)*step(jl,5.05);}}
   else if(kind>1.5){float dj=min(vJ.x,vJ.y);if(((vJ.y<vJ.x&&sx*${RHS}<0.)||(vJ.x<vJ.y&&sx*${RHS}>0.))&&dj>4.95&&dj<5.3&&a<2.3&&a>.2)sb=1.;nocl=step(dj,5.35);}
   vec3 c;
   if(e<0.){float n=vn(vS*3.1)*.55+vn(vS*13.)*.3+h21(floor(vS*40.))*.15;c=vec3(.036,.039,.046)*lit*(.82+.36*n);
    float wear=exp(-((abs(a-1.25)-.5)*(abs(a-1.25)-.5))/.0484);c*=1.-.12*wear;c+=vec3(.5,.55,.65)*step(.985,h21(floor(vS*55.)))*.05*lit;
    vec3 mkc=vec3(.86,.86,.82)*mix(.55,1.,day);
    if(mouth<.5){float cl=step(abs(a-.13),.055)*(1.-nocl);c=mix(c,vec3(.95,.62,.2)*mix(.55,1.,day),cl*.85);   // double amber centre line, stops short of crosswalks + junction boxes
     c=mix(c,mkc,step(abs(a-2.24),.06)*.8*(1.-noed));}
    c=mix(c,mkc,max(cw,sb)*.85);
    c+=vec3(1.,.45,.12)*max(cw*.12,0.)*(1.-day);}
   else if(e<.28){float bev=smoothstep(.0,.06,e)*(1.-smoothstep(.16,.28,e));c=vec3(.11,.115,.13)*lit*(.65+.55*bev);c*=.55+.45*smoothstep(0.,.03,e);
    c+=vec3(1.,.36,.07)*exp(-(e-.07)*(e-.07)/.0009)*(1.-day*.85)*1.6*(.85+.15*sin(v*.21-t*1.3));}
   else{float u=(e-.28),tl=max(step(.94,fract(v/1.6)),step(.94,fract(u/1.15)));float n=vn(vec2(floor(v/1.6),floor(u/1.15))*3.7);c=vec3(.085,.087,.094)*lit*(.9+.18*n)*(1.-.28*tl);
    c+=vec3(1.,.5,.18)*exp(-(a-4.58)*(a-4.58)/.0016)*.35*(1.-day);c*=1.-.35*smoothstep(4.62,4.8,a);}
   c=mix(c,c*.65+vec3(.02,.03,.05),wet*.5*step(e,0.));${SFX.road.fmain}
   gl_FragColor=vec4(c,1.);\n${TAIL}\n}`});
 STREETM=mk(-3);STREETML=mk(-4);const sm=new THREE.Mesh(g,STREETM);sm.renderOrder=0;sm.frustumCulled=false;S.add(sm);window.__streets=sm;window.__roadJ=ROADJ}
// Physical travel entrances are registered through experience-registry.mjs when their destination is genuinely wired.
const gT=[],SLp=[],SLd=[];streets.forEach(s=>{const len=s.type==='ring'?2*Math.PI*s.r:s.a.distanceTo(s.b);const k=Math.round(len/(MOBILE?12:7));for(let i=0;i<k;i++)gT.push({s,u:Math.random(),d:i%2?1:-1,sp:(6+Math.random()*5)/len});
 const nl=Math.round(len/16);for(let i=0;i<nl;i++){const u=i/nl;const L0=SLp.length;SLp.push(s.type==='ring'?new THREE.Vector3(s.c.x+Math.cos(u*6.283)*(s.r+4.4),0,s.c.z+Math.sin(u*6.283)*(s.r+4.4)):s.a.clone().lerp(s.b,u).add(_v.set(s.b.z-s.a.z,0,s.a.x-s.b.x).setLength(4.4)));const lv=SLp[L0];if(onRoad(lv.x,lv.z,-2.0)){SLp.pop();continue}SLd.push(s.type==='ring'?new THREE.Vector3(s.c.x-lv.x,0,s.c.z-lv.z).normalize():_v.clone().normalize().negate())}});
// ground traffic v2: real low-poly cars (one instanced draw call) with head/tail lights, right-hand lanes, U-turns at avenue ends
{const cap=TIER==='low'?70:TIER==='medium'?220:480;if(gT.length>cap){for(let i=gT.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[gT[i],gT[j]]=[gT[j],gT[i]]}gT.length=cap}}
const carGeo=(()=>{const parts=[],col=(g,r,gg,b)=>{const n=g.attributes.position.count,c=new Float32Array(n*3);for(let i=0;i<n;i++)c.set([r,gg,b],i*3);g.setAttribute('color',new THREE.BufferAttribute(c,3));g.deleteAttribute('uv');return g};
 parts.push(col(new THREE.BoxGeometry(1.8,.5,4.1).translate(0,.52,0),1,1,1));
 parts.push(col(new THREE.BoxGeometry(1.5,.46,2.1).translate(0,.99,-.25),.09,.11,.15));
 parts.push(col(new THREE.BoxGeometry(1.56,.06,2.0).translate(0,1.24,-.25),1,1,1));
 for(const [x,z] of [[.86,1.3],[-.86,1.3],[.86,-1.3],[-.86,-1.3]])parts.push(col(new THREE.CylinderGeometry(.34,.34,.26,10).rotateZ(Math.PI/2).translate(x,.34,z),.04,.04,.05));
 return mergeGeometries(parts)})();
const CPAL=[0xc8ccd4,0x1c1f26,0xe8e8ea,0x8a1020,0x16325e,0x2b3a2e,0xb8860b,0x5a5f68,0x7a1e5a,0x0f4a5a];
const gcar=new THREE.InstancedMesh(carGeo,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.55,roughness:.35,envMapIntensity:1}),Math.max(1,gT.length));gcar.frustumCulled=false;gcar.userData.traffic=true;
gT.forEach((g,i)=>{gcar.setColorAt(i,new THREE.Color(CPAL[(Math.random()*CPAL.length)|0]));g.side=g.d>0?1:-1;if(g.s.type!=='ring')g.u=.05+g.u*.9});if(gcar.instanceColor)gcar.instanceColor.needsUpdate=true;S.add(gcar);
const gtG=new THREE.BufferGeometry();gtG.setAttribute('position',new THREE.BufferAttribute(new Float32Array(gT.length*12),3));const gtc=new Float32Array(gT.length*12);gT.forEach((g,i)=>gtc.set([1,.95,.8,1,.95,.8,1,.1,.06,1,.1,.06],i*12));gtG.setAttribute('color',new THREE.BufferAttribute(gtc,3));
const gtP=new THREE.Points(gtG,glowMat(0xffffff,1.5,{vertexColors:true}));gtP.frustumCulled=false;S.add(gtP);
const _gp=new THREE.Vector3(),_gt=new THREE.Vector3(),_gn=new THREE.Vector3(),_gm=new THREE.Matrix4(),_gq=new THREE.Quaternion(),_gs=new THREE.Vector3(1,1,1),_gU=new THREE.Vector3(0,1,0);
// pedestrians: instanced low-poly walkers on both sidewalks of every street (shirt colour per instance), walking bob
const peds=[];{const cap=TIER==='low'?40:TIER==='medium'?140:320;const lengths=streets.map(s=>s.type==='ring'?6.283*s.r:s.a.distanceTo(s.b)),tot=lengths.reduce((a,b)=>a+b,0);
 const lowCounts=TIER==='low'?lowStreetWalkerCounts(lengths,cap):null;
 streets.forEach((s,index)=>{const len=lengths[index];const k=lowCounts?lowCounts[index]:Math.round(cap*len/tot);for(let i=0;i<k;i++)peds.push({s,len,u:Math.random(),d:Math.random()<.5?1:-1,side:Math.random()<.5?1:-1,sp:1.1+Math.random()*.6,ph:Math.random()*6.283,lat:3.4+Math.random()*.9})})}
const pedGeo=(()=>{const col=(g,r,gg,b)=>{const n=g.attributes.position.count,c=new Float32Array(n*3);for(let i=0;i<n;i++)c.set([r,gg,b],i*3);g.setAttribute('color',new THREE.BufferAttribute(c,3));g.deleteAttribute('uv');return g};
 return mergeGeometries([col(new THREE.CapsuleGeometry(.2,.5,2,6).translate(0,1.12,0),1,1,1),col(new THREE.SphereGeometry(.15,8,6).translate(0,1.66,0),.86,.66,.5),
  col(new THREE.BoxGeometry(.13,.7,.15).translate(.1,.38,0),.08,.09,.12),col(new THREE.BoxGeometry(.13,.7,.15).translate(-.1,.38,0),.08,.09,.12)])})();
const SHIRT=[0xd23b3b,0x2f6fd8,0xe8e2d6,0x2a2a30,0x3fa66b,0xe0a030,0x8a4fd0,0x1fb5c0,0xf06292,0x6d7480];
const pedM=new THREE.InstancedMesh(pedGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,metalness:0,emissive:0x101418}),Math.max(1,peds.length));pedM.frustumCulled=false;
peds.forEach((q,i)=>{q.mind=npcLife('resident-'+i,{role:'resident'});if(q.mind)q.sp=q.mind.profile.pace;pedM.setColorAt(i,new THREE.Color(SHIRT[(Math.random()*SHIRT.length)|0]))});if(pedM.instanceColor)pedM.instanceColor.needsUpdate=true;S.add(pedM);
const _pp=new THREE.Vector3(),_pq=new THREE.Quaternion(),_pm=new THREE.Matrix4(),_ps=new THREE.Vector3(1,1,1),_pu=new THREE.Vector3(0,1,0);
function updPeds(dt){const T=performance.now()*.001,TP=window.__traffic&&window.__traffic.on?window.__traffic.ped:null;peds.forEach((q,i)=>{const s=q.s;const held=TP?TP(q,dt):false;if(held){}else if(q.w>0)q.w-=dt;else{q.u+=q.sp*dt*q.d/q.len;if(Math.random()<dt/50)q.w=2.5+Math.random()*5}let hx,hz;   // q.w: a short stop (look around, check the phone); citizens.mjs eases the body in and out
 if(s.type==='ring'){q.u=(q.u+1)%1;const a=q.u*6.283,rr=s.r+q.lat*q.side;_pp.set(s.c.x+Math.cos(a)*rr,0,s.c.z+Math.sin(a)*rr);hx=-Math.sin(a)*q.d;hz=Math.cos(a)*q.d}
 else{if(q.u>1||q.u<0){q.u=Math.max(0,Math.min(1,q.u));q.d*=-1}const dx=(s.b.x-s.a.x)/q.len,dz=(s.b.z-s.a.z)/q.len;_pp.copy(s.a).lerp(s.b,q.u);_pp.x+=-dz*q.lat*q.side;_pp.z+=dx*q.lat*q.side;_pp.y=0;hx=dx*q.d;hz=dz*q.d}
 _pp.y=q.w>0||held&&!q.cr?0:Math.abs(Math.sin(T*q.sp*5.2+q.ph))*.05;_pq.setFromAxisAngle(_pu,q.hd!=null?q.hd:Math.atan2(hx,hz));_pm.compose(_pp,_pq,_ps);pedM.setMatrixAt(i,_pm)});pedM.instanceMatrix.needsUpdate=true}
function updGround(dt){updPeds(dt);const TR=window.__traffic;if(TR&&TR.on){if(gcar.visible){gcar.visible=gtP.visible=false}TR.update(dt);return}if(window.__cityLife&&window.__cityLife.traffic)window.__cityLife.traffic(gT,dt,performance.now()/1000);   // red lights, car-following, yielding to sirens
const P=gtG.attributes.position;gT.forEach((g,i)=>{const s=g.s;
 if(s.type==='ring'){g.u=(g.u+g.sp*dt*g.d*(g.k??1)+1)%1;const a=g.u*6.283,rr=s.r+1.25*g.side;_gp.set(s.c.x+Math.cos(a)*rr,.02,s.c.z+Math.sin(a)*rr);_gt.set(-Math.sin(a)*g.d,0,Math.cos(a)*g.d)}
 else{g.u+=g.sp*dt*g.d*(g.k??1);if(g.u>1||g.u<0){g.u=Math.max(0,Math.min(1,g.u));g.d*=-1;g.side*=-1}_gt.subVectors(s.b,s.a).setY(0).normalize().multiplyScalar(g.d);_gp.copy(s.a).lerp(s.b,g.u).setY(.02)}
 _gn.set(-_gt.z,0,_gt.x);if(s.type==='ring')_gp.y=.02;else _gp.addScaledVector(_gn,-1.25);
 _gq.setFromAxisAngle(_gU,Math.atan2(_gt.x,_gt.z));_gm.compose(_gp,_gq,_gs);gcar.setMatrixAt(i,_gm);
 const fx=_gp.x+_gt.x*2.08,fz=_gp.z+_gt.z*2.08,rx=_gp.x-_gt.x*2.08,rz=_gp.z-_gt.z*2.08;
 P.setXYZ(i*4,fx+_gn.x*.62,.62,fz+_gn.z*.62);P.setXYZ(i*4+1,fx-_gn.x*.62,.62,fz-_gn.z*.62);P.setXYZ(i*4+2,rx+_gn.x*.62,.66,rz+_gn.z*.62);P.setXYZ(i*4+3,rx-_gn.x*.62,.66,rz-_gn.z*.62)});
 gcar.instanceMatrix.needsUpdate=true;P.needsUpdate=true}
// sleek street lights: tapered brushed-metal mast + swept arm over the curb lane, slim LED bar head (warm white) with an ember accent ring; 2 instanced draws + 1 glow sprite pass
{const n=SLp.length,ARM=1.9,H=5.6;const mast=new THREE.CylinderGeometry(.045,.1,H,6).translate(0,H/2,0),arm=new THREE.BoxGeometry(.07,.06,ARM).translate(0,H-.05,ARM/2),cap=new THREE.BoxGeometry(.2,.09,.62).translate(0,H-.1,ARM-.05),base=new THREE.CylinderGeometry(.16,.2,.32,8).translate(0,.16,0);
 for(const g of [mast,arm,cap,base])g.deleteAttribute('uv');const pole=new THREE.InstancedMesh(mergeGeometries([mast,arm,cap,base]),new THREE.MeshStandardMaterial({color:0x2a2f3a,metalness:.85,roughness:.32}),Math.max(1,n));
 const bar=new THREE.InstancedMesh(mergeGeometries([new THREE.BoxGeometry(.12,.025,.5).translate(0,H-.16,ARM-.05),new THREE.CylinderGeometry(.13,.13,.04,10).translate(0,1.1,0)]),new THREE.MeshBasicMaterial({color:0xffe6c4,toneMapped:false}),Math.max(1,n));
 const lp=[],q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),Y=new THREE.Vector3(0,1,0);SLp.forEach((p,i)=>{const d=SLd[i]||_v.set(0,0,1);q.setFromAxisAngle(Y,Math.atan2(d.x,d.z));_m.compose(p,q,one);pole.setMatrixAt(i,_m);bar.setMatrixAt(i,_m);lp.push(p.x+d.x*(ARM-.05),H-.2,p.z+d.z*(ARM-.05))});
 pole.count=bar.count=n;pole.computeBoundingSphere();bar.computeBoundingSphere();S.add(pole,bar);window.__lamps={n,pole,bar};
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(lp,3));S.add(new THREE.Points(g,glowMat(0xffd9a8,2.0)))}

// ---------- bioluminescent parks + fireflies ----------
{const parks=districtParkCenters(CORE,c=>N[c],RING).map(p=>new THREE.Vector3(p.x,p.y,p.z));
 const trees=[];parks.forEach(pk=>{for(let i=0;i<LV.trees/parks.length;i++){const a=rnd()*6.283,r=Math.sqrt(rnd())*PARK_SCATTER_RADIUS;const x=pk.x+Math.cos(a)*r,z=pk.z+Math.sin(a)*r;
  if(Math.abs(Math.hypot(x,z)-81)<8)continue;if(onRoad(x,z,.8))continue;if(colliders.some(c=>Math.hypot(c.x-x,c.z-z)<c.r+1))continue;trees.push({x,z,h:2+rnd()*4})}});
 const PAL=[0x00ffc8,0xff3df2,0x7dff3a,0x38b6ff,0xb06bff];
 const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.08,.16,1,5),new THREE.MeshStandardMaterial(EMBER_LANDSCAPE?{color:0x514332,roughness:1}:{color:0x1a1030,emissive:0x100820}),trees.length);
 const can=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),EMBER_LANDSCAPE?new THREE.MeshLambertMaterial({color:0xffffff}):new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.75}),trees.length);
 trees.forEach((t,i)=>{_m.compose(_v.set(t.x,t.h/2,t.z),_q.identity(),_s.set(1,t.h,1));trunk.setMatrixAt(i,_m);const s=.45+rnd()*.5;_m.compose(_v.set(t.x,t.h+s*.8,t.z),_q.identity(),_s.set(s,s*1.7,s));can.setMatrixAt(i,_m);const tint=rnd();can.setColorAt(i,EMBER_LANDSCAPE?new THREE.Color(EMBER_FOLIAGE[i%EMBER_FOLIAGE.length]):new THREE.Color(PAL[i%PAL.length]).multiplyScalar(.2+tint*.3));colliders.push({x:t.x,z:t.z,r:PARK_TREE_COLLIDER,h:t.h})});
 trunk.name='district-park-trunks';can.name='district-park-canopies';S.add(trunk,can);
 const fc=Math.round(500*Math.max(.25,LV.fx)),ff=new THREE.BufferGeometry(),fo=[];for(let i=0;i<fc;i++){const pk=parks[i%parks.length];fo.push([pk.x+(rnd()-.5)*40,1+rnd()*6,pk.z+(rnd()-.5)*40,rnd()*6])}
 ff.setAttribute('position',new THREE.BufferAttribute(new Float32Array(fc*3),3));const ffm=glowMat(0xc8ff6a,.9);const ffp=new THREE.Points(ff,ffm);ffp.frustumCulled=false;S.add(ffp);
 anim.push(t=>{const a=ff.attributes.position;fo.forEach((o,i)=>a.setXYZ(i,o[0]+Math.sin(t*.5+o[3])*2,o[1]+Math.sin(t*.9+o[3]*2)*.8,o[2]+Math.cos(t*.4+o[3])*2));a.needsUpdate=true;ffm.opacity=.6+.4*Math.sin(t*1.3)})}

// ---------- elevated monorail loop ----------
{const pts=monorailWaypoints().map(p=>new THREE.Vector3(p.x,p.y,p.z));const loop=new THREE.CatmullRomCurve3(pts,true);
 S.add(new THREE.Mesh(new THREE.TubeGeometry(loop,256,.45,6,true),new THREE.MeshStandardMaterial({color:0x111a2c,metalness:.9,roughness:.3,emissive:0x0a2a40})));
 S.add(new THREE.Mesh(new THREE.TubeGeometry(loop,256,.08,4,true),new THREE.MeshBasicMaterial({color:0x7ee0ff})));
 const pyG=new THREE.CylinderGeometry(.35,.6,1,6),pyM=new THREE.MeshStandardMaterial({color:0x10172a,metalness:.9,roughness:.4});for(let i=0;i<32;i++){let p=loop.getPoint(i/32);for(let k=1;k<16&&onRoad(p.x,p.z,.8);k++)p=loop.getPoint(((i+(k%2?1:-1)*Math.ceil(k/2)*.06)/32+1)%1);if(onRoad(p.x,p.z,.8))continue;const py=new THREE.Mesh(pyG,pyM);py.scale.y=p.y;py.position.set(p.x,p.y/2,p.z);S.add(py);colliders.push({x:p.x,z:p.z,r:MONORAIL_PYLON_COLLIDER,h:p.y})}
 const train=new THREE.InstancedMesh(new THREE.CapsuleGeometry(.9,3.6,4,10).rotateZ(Math.PI/2),bMat(0x7ee0ff,3),6);train.frustumCulled=false;S.add(train);
 anim.push(t=>{for(let i=0;i<6;i++){const u=((t*.012)+i*.0075)%1;loop.getPoint(u,_v);loop.getTangent(u,_t);_v.y+=1.2;_m.lookAt(_t,ORIGIN,UPV);_q.setFromRotationMatrix(_m).multiply(_q2);_m.compose(_v,_q,_one);train.setMatrixAt(i,_m)}train.instanceMatrix.needsUpdate=true})}

// ---------- holographic billboards (ticker per core token) ----------
function billTex(n){const c=document.createElement('canvas');c.width=512;c.height=256;const x=c.getContext('2d');const hex='#'+n.col.getHexString();
 x.fillStyle='rgba(4,10,24,.55)';x.fillRect(0,0,512,256);x.strokeStyle=hex;x.lineWidth=6;x.strokeRect(6,6,500,244);x.shadowColor=hex;x.shadowBlur=18;
 x.fillStyle='#fff';x.font='bold 64px monospace';x.fillText(n.scenery?'Civic district':n.name==='XRP'?tokenName(n):'$'+tokenName(n),24,78);x.font='30px monospace';x.fillStyle='#cfe8ff';x.fillText(n.name==='XRP'?(planet?'NATIVE CURRENCY · ':'LEDGER HUB · ')+pools.filter(p=>p.a==='XRP'||p.b==='XRP').length+' pools':fmt(n.price_xrp,n.price_xrp<1?12:4)+' XRP',24,130);
 x.fillStyle=n.pro24h==null?'#888':n.pro24h>=0?'#3dff8a':'#ff4a4a';x.fillText(n.name==='XRP'?'MOOD '+pct(MOOD):'24h '+pct(n.pro24h),24,176);x.fillStyle='#7ee0ff';x.fillText('TVL '+fmt(n.tvl)+' '+moneyUnit,24,222);
 for(let y=0;y<256;y+=4){x.fillStyle='rgba(0,0,0,.18)';x.fillRect(0,y,512,1)}return new THREE.CanvasTexture(c)}
const moodTok=E.nodes.filter(n=>n.pro24h!=null&&n.name!=='XRP'&&n.name!=='RLUSD'&&!n.promoted);/* weather = the existing city market: promoted meme districts never move it */const MOOD=moodTok.reduce((s,n)=>s+n.pro24h*n.tvl,0)/Math.max(1,moodTok.reduce((s,n)=>s+n.tvl,0));
E.nodes.filter(n=>!n.minor).forEach(n=>{const out=n.name==='XRP'?new THREE.Vector3(1,0,1).normalize():n.pos.clone().setY(0).normalize();const m=new THREE.Mesh(new THREE.PlaneGeometry(20,10),new THREE.MeshBasicMaterial({map:billTex(n),transparent:true,side:2,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.9}));
 m.position.copy(n.pos).addScaledVector(out,n.w*1.9+3).setY(Math.min(n.h*.5,48));m.lookAt(m.position.clone().add(out));m.userData={kind:'billboard',node:n};S.add(m);pick.push(m);const ph=Math.random()*9;anim.push(t=>m.material.opacity=Math.random()<.01?.3:.82+.12*Math.sin(t*2+ph))});

// (AEGIS alert faces no longer take over the tower billboards: AEGIS lives on its Pyramid HQ, js/aegis-pyramid.js)

// ---------- searchlights, steam vents, drones, freighter airship ----------
const search=[];const SL=[['XRP',0x9fd8ff],['BURN',0xffa060],['IMM',0x8fc8ff],['BCHAMP',0xffd59a],['666',0xd08cff]].slice(0,TIER==='low'?2:5);
const lampGeo=new THREE.CylinderGeometry(.9,1.2,1.4,10),lampM=new THREE.MeshStandardMaterial({color:0x1a2030,metalness:.9,roughness:.35}),lensGeo=new THREE.CircleGeometry(.85,14);
const beamGeo=new THREE.CylinderGeometry(.85,14,240,20,1,true).translate(0,120,0);
SL.forEach(([k,c],i)=>{const n=N[k];if(!n||n.roofY==null)return;const g=new THREE.Group();const off=n.roofCw*.55;
 // lamp sits on the roof deck beside the spire; beam origin = lens centre
 g.position.set(n.pos.x+off,n.roofY+.7,n.pos.z);S.add(g);
 const base=new THREE.Mesh(lampGeo,lampM);g.add(base);const head=new THREE.Group();head.position.y=.7;g.add(head);
 const lens=new THREE.Mesh(lensGeo,new THREE.MeshBasicMaterial({color:c}));lens.rotation.x=-Math.PI/2;lens.position.y=.01;head.add(lens);
 const cone=new THREE.Mesh(beamGeo,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:2,uniforms:{c:{value:new THREE.Color(c)},wet:U.wet,day:U.day},
  vertexShader:`varying float y;void main(){y=clamp(position.y/240.,0.,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform vec3 c;uniform float wet,day;varying float y;void main(){float f=1.-y;float a=f*f*(.08+.04*wet)*clamp(1.-day*1.6,0.,1.);gl_FragColor=vec4(c*clamp(a,0.,.2),clamp(a,0.,.2));}`}));
 cone.frustumCulled=false;head.add(cone);
 const bcol=new THREE.Color(c),amber=new THREE.Color(0xffa040);let ph=0,lt=0;
 search.push(t=>{const th=window.__aegisThreat||0,dt=Math.min(.1,t-lt);lt=t;ph+=dt*(1+th*.7);const vis=U.day.value<(th?.75:.6);cone.visible=vis;cone.material.uniforms.c.value.lerpColors(bcol,amber,th>=2?.8:0);head.rotation.z=.4*Math.sin(ph*.21+i*2);head.rotation.x=.4*Math.cos(ph*.15+i)})});
const steam=(()=>{const spots=sats.filter(()=>rnd()<.06);const cnt=Math.max(1,spots.length)*14,g=new THREE.BufferGeometry(),l=new Float32Array(cnt).map(()=>Math.random());g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(cnt*3),3));
 const pts=new THREE.Points(g,glowMat(0x8090a8,5,{blending:THREE.NormalBlending,opacity:.12}));pts.frustumCulled=false;S.add(pts);return dt=>{if(!spots.length)return;const a=g.attributes.position;for(let i=0;i<cnt;i++){l[i]+=dt*.25;if(l[i]>1)l[i]=0;const s=spots[i%spots.length];a.setXYZ(i,s.x+Math.sin(i+l[i]*3)*l[i]*2,s.top+l[i]*9,s.z+Math.cos(i)*l[i]*2)}a.needsUpdate=true}})();
const drones=(()=>{const D=[];CORE.concat('XRP').filter(c=>N[c]).forEach(c=>{for(let i=0;i<(MOBILE?3:6);i++)D.push({n:N[c],r:N[c].w*2.6+i*1.5,y:N[c].h*(.3+rnd()*.6),sp:(.3+rnd()*.5)*(i%2?1:-1),ph:rnd()*6})});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(D.length*3),3));const m=glowMat(0xaaffff,1.4);const p=new THREE.Points(g,m);p.frustumCulled=false;S.add(p);
 let dph=0,dlt=0;const dc0=m.color.clone();
 return t=>{const th=window.__aegisThreat||0;dph+=Math.min(.1,t-dlt)*(1+th*.6);dlt=t;const a=g.attributes.position;D.forEach((d,i)=>a.setXYZ(i,d.n.pos.x+Math.cos(dph*d.sp+d.ph)*d.r,d.y+Math.sin(t*2+i)*.6,d.n.pos.z+Math.sin(dph*d.sp+d.ph)*d.r));a.needsUpdate=true;m.opacity=.6+.4*Math.sin(t*8);if(th>=2&&!window.__reducedMotion)m.color.setHex(Math.floor(t*3)%2?0xff4040:0x4a7aff);else m.color.copy(dc0)}})();
const blimp=createCityBlimp({scene:S,renderer:R,skyLight:()=>U.day.value});
const freighter=blimp.update;

// ---------- sponsored ads (xrpburn.com paid placements, via ads.js built server-side). Only real active ads; labelled "Sponsored". ----------
const ADS=((!planet&&window.ADS&&window.ADS.active)||[]).filter(a=>a&&a.ticker).slice(0,8);
if(ADS.length){const bills=pick.filter(m=>m.userData.kind==='billboard');bills.forEach(m=>m.userData.orig=m.material.map);
 const logos={};const loadLogo=a=>{if(!a.logo_url||logos[a.ticker]!==undefined)return;logos[a.ticker]=null;const im=new Image();im.crossOrigin='anonymous';im.decoding='async';im.onload=()=>{logos[a.ticker]=im;if(ADS[ai]===a)drawAd(a)};im.onerror=()=>{logos[a.ticker]=false};im.src=a.logo_url};
 const adC=document.createElement('canvas');adC.width=512;adC.height=256;const adX=adC.getContext('2d');const adTex=new THREE.CanvasTexture(adC);
 const esc=t=>String(t||'').slice(0,40);
 function badge(x,a,cx,cy,r,col){const im=logos[a.ticker];x.save();x.beginPath();x.arc(cx,cy,r,0,7);x.closePath();if(im){x.clip();try{x.drawImage(im,cx-r,cy-r,r*2,r*2)}catch{}}else{x.fillStyle=col;x.fill();x.fillStyle='#120600';x.font=`bold ${r*.8}px monospace`;x.textAlign='center';x.textBaseline='middle';x.fillText(esc(a.ticker).slice(0,3).toUpperCase(),cx,cy+2)}x.restore()}
 function drawAd(a){const col=a.color||'#ff8a2a',x=adX;x.clearRect(0,0,512,256);x.fillStyle='rgba(16,8,2,.7)';x.fillRect(0,0,512,256);x.strokeStyle=col;x.lineWidth=6;x.strokeRect(6,6,500,244);
  x.fillStyle=col;x.fillRect(6,6,180,34);x.fillStyle='#120600';x.font='bold 22px monospace';x.fillText('SPONSORED',18,31);badge(x,a,420,120,58,col);
  x.fillStyle='#fff';x.shadowColor=col;x.shadowBlur=14;x.font='bold 58px monospace';x.fillText('$'+esc(a.ticker).slice(0,9),22,108);x.shadowBlur=0;x.font='26px monospace';x.fillStyle='#ffe2c4';x.fillText(esc(a.name).slice(0,20),22,150);
  x.fillStyle='#cfd8ef';x.font='20px monospace';x.fillText(esc(a.tagline).slice(0,30),22,186);x.fillStyle=col;x.font='bold 22px monospace';x.fillText('TRADE ON XRPBURN.COM ▸',22,228);adTex.needsUpdate=true;
  blimp.setSponsor(a,logos[a.ticker]);}
 let ai=0,showAd=false;ADS.forEach(loadLogo);drawAd(ADS[0]);
 for(const panel of blimp.panels){panel.userData={kind:'ad',get ad(){return ADS[ai]}};pick.push(panel)}
 // billboards alternate: 10s token stats, 6s sponsored; blimp always shows the current ad
 let next=0;anim.push(t=>{if(t<next)return;showAd=!showAd;next=t+(showAd?6:10);if(showAd){ai=(ai+1)%ADS.length;drawAd(ADS[ai])}
  bills.forEach(m=>{m.material.map=showAd?adTex:m.userData.orig;m.userData.ad=showAd?ADS[ai]:null})});}

await stage(0.78,'Weather from market mood');
// ---------- weather driven by market mood ----------
// market weather tiers: mood = TVL-weighted 24h change, share = fraction of city tokens green
const GREEN=moodTok.length?moodTok.filter(n=>n.pro24h>0).length/moodTok.length:.5;
const WTIERS={crash:['⛈','Crash · storm'],red:['🌧','Red · rain'],flat:['☁️','Flat · clouds'],green:['☀️','Green · sunny'],vgreen:['🌈','Very green · rainbow'],gold:['🪙','Whole market green · gold rush']};
const tierFor=(m,g=.5)=>m==null?'flat':(m<-4||(m<-2&&g<.25))?'crash':m<-.5?'red':m<1?'flat':(g>=.9&&m>0)?'gold':m<4?'green':'vgreen';
let moodNow=MOOD,greenNow=GREEN,moodWeather=tierFor(MOOD,GREEN);
$('mood').innerHTML=`<b>Market mood</b> <span style="color:${MOOD>=0?'#3dff8a':'#ff5a5a'}">${pct(MOOD)}</span> <span class="dim">TVL-weighted 24h change of ${moodTok.length} tokens · ${Math.round(GREEN*100)}% green</span><br>→ market weather <b>${WTIERS[moodWeather][1]}</b><br><span class="dim">&lt;−4% crash · −4…−0.5% rain · −0.5…+1% clouds · +1…+4% sunny · &gt;+4% rainbow · ≥90% of tokens green: gold rush</span>`;
const W0={rays:0,rainbow:0,coins:0};
const W={clear:{fog:.0022,rain:0,wet:0,storm:0,banks:0,...W0},fog:{fog:.0046,rain:0,wet:.25,storm:0,banks:1,...W0},rain:{fog:.0042,rain:1,wet:1,storm:.35,banks:.4,...W0},storm:{fog:.005,rain:1.6,wet:1,storm:1,banks:.6,...W0}};
Object.assign(W,{crash:{...W.storm,fog:.0056,rain:1.9},red:{...W.rain},flat:{...W.fog,fog:.0032,banks:.55,wet:.1},green:{...W.clear,rays:1},vgreen:{...W.clear,rays:.7,rainbow:1},gold:{...W.clear,rays:.8,rainbow:1,coins:1}});
let wMode='auto',wTarget=W[moodWeather],wRate=.5;
const autoKey=()=>moodWeather;   // Auto weather follows the market only (the AEGIS feed drives Response Ops in aegis.js, never the weather)
const setW=()=>{wRate=.5;wMode=$('weather').value;if(wMode==='auto')wTarget=W[autoKey()];else if(wMode!=='cycle')wTarget=W[wMode]};
function wchip(){const el=$('wchip');if(!el)return;const k=wMode==='auto'?moodWeather:null;el.textContent=k?`${WTIERS[k][0]} Market ${moodNow>=0?'+':''}${moodNow.toFixed(1)}% · ${WTIERS[k][1].split(' · ')[1]}`:`🌤 Weather: ${wMode} (manual)`;el.title=k?`${Math.round(greenNow*100)}% of city tokens green in 24h. Tap for weather settings.`:'Manual weather override. Tap for settings.'}
window.setMarketMood=(m,g)=>{if(m==null||!isFinite(m))return;moodNow=+m;if(g!=null&&isFinite(g))greenNow=+g;const k=tierFor(moodNow,greenNow);if(k!==moodWeather){moodWeather=k}if(wMode==='auto')wTarget=W[autoKey()];wchip()};
window.setAegisWeather=()=>false;window.__weatherMode=()=>wMode;window.__marketMood=()=>({mood:moodNow,green:greenNow,tier:moodWeather});   // read-only (memes-circle.mjs fireworks on green days)
   // setAegisWeather: kept as a no-op (AEGIS never changes the weather)
if(Q.get('weather'))$('weather').value=Q.get('weather');setW();$('weather').onchange=()=>{setW();wchip()};wchip();$('wchip').onclick=()=>{$('hud').classList.add('open');$('weather').focus()};let wCur={...(Q.get('weather')?wTarget:W.clear)};
const rain=(()=>{const n=LV.rain,pos=new Float32Array(n*6),tail=new Float32Array(n*2);for(let i=0;i<n;i++){const x=(Math.random()-.5)*260,y=Math.random()*140,z=(Math.random()-.5)*260;pos.set([x,y,z,x,y,z],i*6);tail[i*2+1]=1}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('tail',new THREE.BufferAttribute(tail,1));
 const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{t:U.t,cam:{value:new THREE.Vector3()},amt:{value:0}},
  vertexShader:`attribute float tail;uniform float t,amt;uniform vec3 cam;varying float a;void main(){vec3 p=position;p.y=mod(p.y-t*70.,140.);p.x=cam.x+mod(p.x-cam.x+130.,260.)-130.;p.z=cam.z+mod(p.z-cam.z+130.,260.)-130.;p.y+=cam.y-50.-tail*2.6;p.x+=tail*.5;
   a=amt*(.22+.3*(1.-tail));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,fragmentShader:`varying float a;void main(){gl_FragColor=vec4(.72,.82,1.,a);}`});
 const l=new THREE.LineSegments(g,m);l.frustumCulled=false;S.add(l);return m})();
const banks=(()=>{const arr=[];const D=new Uint8Array(64*64*4);for(let y=0;y<64;y++)for(let x=0;x<64;x++){const r=Math.min(1,Math.hypot(x-31.5,y-31.5)/31.5),i=(y*64+x)*4,a=(1-r)*(1-r)*(3-2*(1-r))*.4;D[i]=120;D[i+1]=135;D[i+2]=175;D[i+3]=Math.round(a*255)}const tex=new THREE.DataTexture(D,64,64);tex.magFilter=tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;// raw texels: Safari's 2D-canvas texture upload turned these fog banks into dark rectangles

 for(let i=0;i<(MOBILE?14:30);i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:0,alphaTest:.004}));const a=rnd()*6.283,r=40+rnd()*260;s.position.set(Math.cos(a)*r,4+rnd()*14,Math.sin(a)*r);s.scale.set(90+rnd()*80,22+rnd()*12,1);S.add(s);arr.push(s)}
 return (k,t)=>arr.forEach((s,i)=>{s.material.opacity=k*.28;s.visible=k>.01;s.position.x+=Math.sin(t*.05+i)*.03})})();
// ---- good-market sky FX (thin geometry + additive basic materials only: Safari-safe, no big transparent planes) ----
const SKY=(()=>{const add=(c,o=0)=>new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:o,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
 // soft god-rays: tapered open cylinders, view-angle + length fade (no hard edges), plus a few dust motes drifting down each shaft
 const rays=new THREE.Group(),rayM=new THREE.ShaderMaterial({uniforms:{op:{value:0},rb:{value:0},t:U.t},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
  vertexShader:'varying vec2 vU;varying float vF;void main(){vU=uv;vec3 n=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vF=abs(dot(n,normalize(-mv.xyz)));gl_Position=projectionMatrix*mv;}',
  fragmentShader:'uniform float op,rb,t;varying vec2 vU;varying float vF;void main(){float a=op*pow(vF,2.5)*smoothstep(0.,.45,vU.y)*smoothstep(1.,.75,vU.y);vec3 sp=.6+.4*cos(6.2832*(vU.x*2.+vU.y*.6+t*.03+vec3(0.,.33,.67)));gl_FragColor=vec4(mix(vec3(1.,.86,.6),sp,rb*.6)*a,a);}'});
 const NR=TIER==='low'?3:6,RAYS=[];for(let i=0;i<NR;i++){const m=new THREE.Mesh(new THREE.CylinderGeometry(2+i%3,18+i*3,700,16,1,true),rayM);m.position.set(-500+i*90,260,-700+i*40);m.rotation.z=-.5+i*.06;m.rotation.x=.25;rays.add(m);RAYS.push(m)}
 const DPS=TIER==='low'?6:MOBILE?8:14,DN=NR*DPS,dP=new Float32Array(DN*3),dC=new Float32Array(DN*3),dS=[];for(let i=0;i<DN;i++)dS.push({r:i%NR,u:Math.random(),a:Math.random()*6.283,rr:Math.random()*.8,sp:.004+Math.random()*.006});
 const dG=new THREE.BufferGeometry();dG.setAttribute('position',new THREE.BufferAttribute(dP,3));dG.setAttribute('color',new THREE.BufferAttribute(dC,3));
 const dust=new THREE.Points(dG,new THREE.PointsMaterial({size:MOBILE?2.2:2.8,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));dust.frustumCulled=false;rays.add(dust);
 const _dv=new THREE.Vector3(),updDust=(dt,k)=>{rays.updateMatrixWorld();dS.forEach((d,i)=>{d.u+=d.sp*dt*6;if(d.u>1){d.u=0;d.a=Math.random()*6.283;d.rr=Math.random()*.8}const m=RAYS[d.r],r=m.geometry.parameters,rad=(r.radiusTop+(r.radiusBottom-r.radiusTop)*d.u)*d.rr;
   _dv.set(Math.cos(d.a)*rad,350-700*d.u,Math.sin(d.a)*rad).applyMatrix4(m.matrix);dP[i*3]=_dv.x;dP[i*3+1]=_dv.y;dP[i*3+2]=_dv.z;const f=Math.sin(Math.PI*Math.min(1,Math.max(0,(d.u-.25)/.7)))*k*.55;dC[i*3]=f;dC[i*3+1]=f*.88;dC[i*3+2]=f*.65});dG.attributes.position.needsUpdate=dG.attributes.color.needsUpdate=true};
 rays.visible=false;S.add(rays);
 const bow=makeRainbow(S,U,C,TIER==='low'?24:32);
 const NC=TIER==='low'?24:MOBILE?60:140,coinG=new THREE.CylinderGeometry(2.2,2.2,.4,14).rotateX(Math.PI/2),coinM=new THREE.MeshStandardMaterial({color:0xffc83a,emissive:0x8a5a00,emissiveIntensity:.9,metalness:1,roughness:.22});
 const coins=new THREE.InstancedMesh(coinG,coinM,NC);coins.frustumCulled=false;coins.visible=false;S.add(coins);const cs=[...Array(NC)].map(()=>({x:(Math.random()-.5)*160,y:Math.random()*120,z:(Math.random()-.5)*160,v:10+Math.random()*12,r:Math.random()*6,s:2+Math.random()*4}));
 const o=new THREE.Object3D(),sp=new THREE.Vector3();
 return (dt,t,w,day)=>{const rk=w.rays*(.35+.65*day);rays.visible=rk>.01;rayM.uniforms.op.value=rk*.18*(.85+.15*Math.sin(t*.4));rayM.uniforms.rb.value+=((w.rainbow||0)-rayM.uniforms.rb.value)*Math.min(1,dt);if(rays.visible)updDust(dt,Math.min(1,rk));
  bow(w.rainbow||0,day);
  coins.visible=w.coins>.01;if(!coins.visible)return;const n=Math.max(1,Math.round(NC*Math.min(1,w.coins)));coins.count=n;coinM.emissiveIntensity=.7+.5*Math.sin(t*9);
  for(let i=0;i<n;i++){const c=cs[i];c.y-=c.v*dt;c.r+=c.s*dt;if(c.y<0){c.y=110+Math.random()*30;c.x=(Math.random()-.5)*160;c.z=(Math.random()-.5)*160}
   o.position.set(C.position.x+c.x,C.position.y-60+c.y,C.position.z+c.z);o.rotation.set(c.r*.7,c.r,0);o.updateMatrix();coins.setMatrixAt(i,o.matrix)}coins.instanceMatrix.needsUpdate=true}})();
const bolt=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xdfe8ff,transparent:true,fog:false}));bolt.visible=false;bolt.frustumCulled=false;S.add(bolt);
const flashL=new THREE.DirectionalLight(0xbfd0ff,0);flashL.position.set(100,500,50);S.add(flashL);let nextBolt=Q.get('weather')==='storm'?.5:3,boltT=0;
const tallest=[...E.nodes].sort((a,b)=>b.h-a.h).slice(0,6);
function lightning(){const tg=tallest[Math.floor(Math.random()*tallest.length)];const p=[];let x=tg.pos.x+(Math.random()-.5)*60,z=tg.pos.z+(Math.random()-.5)*60;
 for(let y=520;y>tg.top;y-=18){p.push(new THREE.Vector3(x,y,z));x+=(Math.random()-.5)*16+(tg.pos.x-x)*.08;z+=(Math.random()-.5)*16+(tg.pos.z-z)*.08}p.push(new THREE.Vector3(tg.pos.x,tg.top,tg.pos.z));bolt.geometry.setFromPoints(p);bolt.visible=true;boltT=.3;thunder()}

// ---------- procedural ambient audio (default muted) ----------
let AC=null,aud={},soundWanted=false,soundEpoch=0,soundUnlock=null;
function initAudio(){AC=new (window.AudioContext||window.webkitAudioContext)();const master=AC.createGain();master.gain.value=0;aud.on=false;master.connect(AC.destination);
 const nb=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate),d=nb.getChannelData(0);let last=0;for(let i=0;i<d.length;i++){last=(last+.02*(Math.random()*2-1))/1.02;d[i]=last*3.5}
 const rs=AC.createBufferSource();rs.buffer=nb;rs.loop=true;const rf=AC.createBiquadFilter();rf.type='highpass';rf.frequency.value=700;const rg=AC.createGain();rg.gain.value=0;rs.connect(rf).connect(rg).connect(master);rs.start();
 const lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=380;const dg=AC.createGain();dg.gain.value=.05;[55,55.4,82.4].forEach(f=>{const o=AC.createOscillator();o.type='sawtooth';o.frequency.value=f;o.connect(lp);o.start()});lp.connect(dg).connect(master);aud={master,rg,nb,on:false}}
function thunder(){if(!AC||!aud.on)return;const s=AC.createBufferSource();s.buffer=aud.nb;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=160;const g=AC.createGain();const t0=AC.currentTime+.3+Math.random();
 g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(1.4,t0+.08);g.gain.exponentialRampToValueAtTime(.001,t0+3.5);s.connect(f).connect(g).connect(aud.master);s.start(t0);s.stop(t0+4)}
function showSoundState(on,status,remember=true){
 const b=$('audio');aud.on=on;b.textContent=on?'🔊':'🔇';b.setAttribute('aria-pressed',on);b.dataset.soundStatus=status;
 if(remember)try{localStorage.setItem('bc_sound',on?'1':'0')}catch{}
}
function muteCitySound(status='off'){
 soundWanted=false;if(AC&&aud.master)try{aud.master.gain.setTargetAtTime(0,AC.currentTime,.2)}catch{}
 showSoundState(false,status);
}
function clearSoundUnlock(){
 if(!soundUnlock)return;removeEventListener('pointerdown',soundUnlock,true);removeEventListener('keydown',soundUnlock,true);soundUnlock=null;
}
function setSound(on){
 clearSoundUnlock();const request=++soundEpoch;soundWanted=!!on;
 if(!on){muteCitySound();return}
 const failed=()=>{if(request===soundEpoch&&soundWanted)muteCitySound('unavailable')};
 try{
  if(!AC){
   initAudio();const ctx=AC;
   ctx.addEventListener('statechange',()=>{if(AC===ctx&&aud.on&&ctx.state!=='running'){++soundEpoch;muteCitySound('unavailable')}});
  }
  showSoundState(false,'starting',false);
  // Gain remains muted until the actual context is running. A later mute
  // or retry supersedes this attempt even if the browser resolves it late.
  Promise.resolve(AC.resume()).then(()=>{
   if(request!==soundEpoch||!soundWanted)return;
   if(AC.state!=='running'){failed();return}
   aud.master.gain.setTargetAtTime(.6,AC.currentTime,.2);showSoundState(true,'on');
  }).catch(failed);
 }catch{
  if(AC&&!aud.master){try{Promise.resolve(AC.close()).catch(()=>{})}catch{}AC=null}
  failed();
 }
}
$('audio').onclick=()=>setSound(!soundWanted);
// remembered "on": browsers require a gesture before audio, so resume on the first tap/click
if(localStorage.getItem('bc_sound')==='1'){
 // The saved preference is not an active audio context. The real sound
 // control must consume its own first activation rather than have the
 // capture listener enable sound just before that control toggles it.
 showSoundState(false,'awaiting',false);
 soundUnlock=e=>{
  if(e.target?.closest?.('#audio,#gm_audio,[data-id="audio"]'))return;
  clearSoundUnlock();if(localStorage.getItem('bc_sound')==='1')setSound(true);
 };
 addEventListener('pointerdown',soundUnlock,true);addEventListener('keydown',soundUnlock,true);
}
function crackle(k=1){if(!AC||!aud.on)return;const t0=AC.currentTime;for(let i=0;i<14;i++){const s=AC.createBufferSource();s.buffer=aud.nb;const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1500+Math.random()*2500;f.Q.value=2;const g=AC.createGain();const t=t0+Math.random()*1.4;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5*k,t+.005);g.gain.exponentialRampToValueAtTime(.001,t+.06+Math.random()*.08);s.connect(f).connect(g).connect(aud.master);s.start(t,Math.random());s.stop(t+.2)}
 const s=AC.createBufferSource();s.buffer=aud.nb;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=600;const g=AC.createGain();g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(.5,t0+.15);g.gain.exponentialRampToValueAtTime(.001,t0+1.8);s.connect(f).connect(g).connect(aud.master);s.start(t0);s.stop(t0+2)}
function chime(){if(!AC||!aud.on)return;const t0=AC.currentTime;[880,1318.5,1760].forEach((fr,i)=>{const o=AC.createOscillator();o.type='sine';o.frequency.value=fr;const g=AC.createGain();const t=t0+i*.09;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.01);g.gain.exponentialRampToValueAtTime(.0005,t+1.6);o.connect(g).connect(aud.master);o.start(t);o.stop(t+1.7)})}
window.__sfx={crackle,chime};

await stage(0.85,'Post-processing');
// ---------- post-processing ----------
// Apple GPUs / Safari: half-float render targets + a single NaN/Inf pixel -> UnrealBloom's blur pyramid smears it into a big black square that flickers.
// 1) sanitize pass right after the scene render (NaN/Inf/negative -> 0, clamp HDR) so nothing poisoned reaches bloom;
// 2) on Safari/Apple (or ?rt=byte) use 8-bit render targets everywhere in the post chain.
const APPLE_GPU=(()=>{try{const gl=R.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return /apple/i.test(e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'')}catch(x){return false}})();
const SAFARI=/^((?!chrome|chromium|crios|fxios|android|edg).)*safari/i.test(navigator.userAgent);
const RT_BYTE=Q.get('rt')==='byte'||(Q.get('rt')!=='half'&&(SAFARI||APPLE_GPU));
const comp=RT_BYTE?new EffectComposer(R,new THREE.WebGLRenderTarget(innerWidth*PR,innerHeight*PR,{type:THREE.UnsignedByteType})):new EffectComposer(R);comp.setPixelRatio(PR);comp.addPass(new RenderPass(S,C));
const sanitize=new ShaderPass({uniforms:{tDiffuse:{value:null}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform sampler2D tDiffuse;varying vec2 vUv;float ok(float v){return (v>=0.&&v<=64.)?v:(v>64.?64.:0.);}
 void main(){vec4 c=texture2D(tDiffuse,vUv);gl_FragColor=vec4(ok(c.r),ok(c.g),ok(c.b),(c.a>=0.&&c.a<=1.)?c.a:1.);}`});comp.addPass(sanitize);
window.__streetFx={cfg:SFX.cfg,shafts:installStreetShafts(THREE,ShaderPass,{comp,sanitize,R,C,U,S},SFX.cfg)};   // light shafts: one pass after sanitize, desktop high tier only, warmed now

const bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth*LV.bloomScale,innerHeight*LV.bloomScale),.7,.4,.5);comp.addPass(bloom);
let bloomPresetName='balanced',bloomStrengthScale=1;
// Only the public city's existing bright-pass cutoff changes. Private scene
// swaps, Estates, space transit and graphicslab retain their original profile.
const applyCityClarity=(day=U.day.value)=>{
 if(!CITY_CLARITY)return;
 const publicCity=comp.passes[0].scene===S&&!window.__estatesIslandLive?.active&&!window.__cityPaused&&!window.__burnTowerOpen&&!window.__universeRailActive?.();
 bloom.threshold=cityBloomThreshold(day,publicCity);
};
if(Q.has('graphicslab'))window.__graphicsTest={
 setBloomPreset(name){if(!isBloomComparisonPreset(name))return {ok:false,reason:'unknown-preset',preset:bloomPresetName};const p=getBloomComparisonPreset(name);bloomPresetName=name;bloomStrengthScale=p.strength;bloom.radius=p.radius;bloom.threshold=p.threshold;bloom.highPassUniforms.luminosityThreshold.value=p.threshold;return {ok:true,preset:name,profile:p}},
 getBloomPreset(){return {preset:bloomPresetName,profile:getBloomComparisonPreset(bloomPresetName)}}
};
if(RT_BYTE){const fix=rt=>{if(rt&&rt.texture&&rt.texture.type!==THREE.UnsignedByteType){rt.texture.type=THREE.UnsignedByteType;rt.dispose()}};[...bloom.renderTargetsHorizontal,...bloom.renderTargetsVertical,bloom.renderTargetBright].forEach(fix)}
const bokeh=new BokehPass(S,C,{focus:120,aperture:.00015,maxblur:.006});bokeh.enabled=false;comp.addPass(bokeh);
const haze=new ShaderPass({uniforms:{tDiffuse:{value:null},c:{value:new THREE.Vector2(.5,.5)},k:{value:0},t:{value:0},asp:{value:innerWidth/innerHeight}},
 vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform sampler2D tDiffuse;uniform vec2 c;uniform float k,t,asp;varying vec2 vUv;
 void main(){vec2 d=(vUv-c)*vec2(asp,1.);float r=length(d);float m=k*(1.-smoothstep(.0,.45,r));
  vec2 o=vec2(sin(vUv.y*90.+t*14.)+sin(vUv.y*37.-t*9.),cos(vUv.x*80.-t*12.))*.0035*m;gl_FragColor=texture2D(tDiffuse,vUv+o);gl_FragColor.rgb+=vec3(.06,.025,0.)*m;}`});
haze.enabled=false;haze.userData={t:0,p:new THREE.Vector3()};comp.addPass(haze);comp.addPass(new OutputPass());
if(TIER==='low'){$('minor').checked=false;bridges.forEach(b=>{if(b.minor)b.group.visible=false})}
$('dof').onchange=e=>bokeh.enabled=e.target.checked;$('minor').onchange=e=>bridges.forEach(b=>{if(b.minor)b.group.visible=e.target.checked});

// ---------- HUD totals + info panels ----------
function renderTot(){if(planet){$('tot').textContent=planet.label+' · '+pools.length+' observed liquidity pairs · '+E.nodes.filter(n=>!n.scenery).length+' assets';return}const T=pools.reduce((s,p)=>s+(p.tvl_xrp||0),0),LK=pools.reduce((s,p)=>s+(p.tvl_xrp||0)*(p.locked_pct||0)/100,0);
$('tot').innerHTML=`Pools <b>${pools.length}</b> · Districts <b>${E.nodes.length}</b> · TVL <b>${fmt(T)} XRP</b><br>Locked LP <b style="color:#3cf3ff">${(LK/T*100).toFixed(1)}%</b> · insider-held pools ⚑ <b style="color:#ffb000">${pools.filter(p=>p.insider_pct>=50).length}</b><br><span class="dim">read-only · sources below</span>`;}renderTot();
$('hudToggle').onclick=()=>$('hud').classList.toggle('open');
const lpTag=t=>t.tag==='rpUaH8'||t.tag==='rNbR4'?`<b style="color:#ffb000">⚑ ${t.tag}</b>`:t.tag==='BH'?'<span style="color:#3cf3ff">locked</span>':'';
const BURNED=(!planet&&window.BURNED&&window.BURNED.tokens)||{};
const dexAction=(href,label)=>`<a class="trade" href="${escH(href||BURN_DEX_MARKETS)}" target="_blank" rel="noopener noreferrer">${escH(href?label:'Browse BURN DEX markets')} ↗</a>`;
const xrplTrade=n=>dexAction(xrplDexFromKey(n.key),'Trade '+n.name+' on BURN DEX');
const issuerOf=n=>n.key&&n.key.includes('-')?n.key.split('-')[0]:null;
const na='<span class="dim">n/a</span>';
function descNodeTable(n){const ps=pools.filter(p=>p.a===n.name||p.b===n.name).sort((a,b)=>b.tvl_xrp-a.tvl_xrp),iss=issuerOf(n),bu=n.burn_complete&&n.burned_pct!=null?{burned_pct:n.burned_pct,burned:n.burn_vol,burn_txs:n.burn_txs,outstanding:n.circ}:BURNED[n.name];
 const burnRow=n.name==='XRP'?'':`<tr><td>Burned to issuer</td><td>${bu&&bu.burned_pct!=null?`<b style="color:#ff8a2a">${bu.burned_pct.toFixed(2)}%</b> <i class="est" title="${fmtS(bu.burned)} burned in ${bu.burn_txs} txs vs ${fmtS(bu.outstanding)} outstanding (ledger scan)">est.</i>`:`${na} <span class="dim" title="Issuer history too long to scan fully; no number shown rather than a partial one">(not verified)</span>`}</td></tr>`;
 return `<button class="x" aria-label="Close">✕</button><h2 style="color:#${n.col.getHexString()}">${n.key&&window.__tokenLogos&&window.__tokenLogos.has(n.key)&&logoUrl(n.key)?`<img class="tok-logo" src="${logoUrl(n.key)}" alt="" width="40" height="40" loading="lazy" decoding="async" style="width:40px;height:40px;vertical-align:middle;margin-right:8px;border-radius:50%;background:#0b0d14">`:''}${escH(n.name)}${n.minor?' <small style="opacity:.6">minor · near '+escH(n.parent)+'</small>':''}</h2><table>
 <tr><td>Price</td><td>${n.name==='XRP'?'1 XRP':n.price_xrp!=null?fmt(n.price_xrp,12)+' XRP <i class="est" title="market price (XRPLMeta / xrpl.to)">est.</i>':na}</td></tr><tr><td>24h / 1h</td><td>${pct(n.pro24h)} / ${pct(n.pro1h)}</td></tr>
 ${n.name==='XRP'?'':`<tr><td>Market cap <span class="dim">(height)</span></td><td>${n.mc!=null?fmt(n.mc)+' XRP'+(n.mcap_src==='xrpl.to'||n.mcap_src==='market'?` <i class="est" title="AMM liquidity under 1,000 XRP, so the market cap is the market data's (XRPLMeta / xrpl.to)">mkt</i>`:n.mcap_src==='amm-thin'?` <i class="est" title="price from a thin pool (<1,000 XRP depth)">thin</i>`:n.mcap==null?'':n.price_src&&n.price_src!=='amm-xrp'?` <i class="est" title="priced via ${n.price_src.replace('amm-via-','')} AMM">est.</i>`:''):na}</td></tr>`}${n.grade&&n.name!=='XRP'?`<tr><td>Tower shape <span class="dim">(base = AMM liquidity · height = market cap)</span></td><td>${({grand:'Grand',standard:'Standard',plain:'Plain'})[n.grade]}${n.pencil?' · pencil <span class="dim">(thin liquidity, high cap)</span>':''} <span class="dim">· base ${(+n.w).toFixed(1)} · height ${Math.round(n.h)}</span></td></tr>`:''}
 ${n.top10_pct!=null?`<tr><td>Top 10 holders hold</td><td>${n.top10_pct}%${n.top_partial?' (partial scan)':''}${n.myHold?` · <b style="color:#fff2a0">you: ${n.myHold<.01?'<0.01':n.myHold.toFixed(2)}%</b>`:''}</td></tr>`:''}${burnRow}${n.name==='XRP'?'':`<tr><td>Burn txs <span class="dim">(${n.scar_txs??0} flames · >10 XRP each; sparks on the energy spiral)</span></td><td>${(n.burn_txs||0)+(n.liveBurns||0)?`${n.burn_complete?'':'≥'}${fmt((n.burn_txs||0)+(n.liveBurns||0))}${n.burn_vol?' · '+fmtS(n.burn_vol)+' '+escH(n.name):''}${n.burn_complete?'':' <span class="dim" title="Only recent issuer history was scanned">(partial scan)</span>'}`:n.burn_txs===0&&n.burn_complete?'0':na}</td></tr>`}
 <tr><td>LP locked <span class="dim">(build tier)</span></td><td>${(n.lockedShare*100).toFixed(1)}% · <b>${LOCKT[n.tier][1]}</b></td></tr>
 <tr><td>Pool TVL <span class="dim">(width)</span></td><td>${fmt(n.tvl)} XRP${ps.some(p=>p.a!=='XRP'&&p.b!=='XRP')?' <i class="est" title="non-XRP pools valued at market price">est.</i>':''}</td></tr><tr><td>24h volume</td><td>${n.vol24h!=null?fmt(n.vol24h)+' XRP':na}</td></tr><tr><td>Holders</td><td>${n.holders!=null?fmt(n.holders):na}</td></tr><tr><td>Active wallets <span class="dim">(block density)</span></td><td>${n.active!=null?fmt(n.active)+(n.active_src==='holders'?' <i class="est" title="no trader data: holder count">holders</i>':' <span class="dim" title="unique wallets that traded in the last 24h (xrpl.to)">24h traders</span>'):na}</td></tr></table>
 <div class="dim" style="margin-top:4px">${ps.slice(0,5).map(p=>`${escH(p.a)}⇄${escH(p.b)} ${fmt(p.tvl_xrp)} XRP · ${(+p.locked_pct).toFixed(1)}%🔒${p.insider_pct>=50?' ⚑':''}`).join('<br>')}${ps.length>5?'<br>+'+(ps.length-5)+' more':''}</div>
 <div class="cardBtns">${xrplTrade(n)}${iss?`<a href="https://livenet.xrpl.org/accounts/${iss}" target="_blank" rel="noopener" title="${iss}">Issuer ↗</a>`:''}</div>`}
function priceFmt(v){if(v==null)return '—';const a=Math.abs(v);return a>=1?fmt(v,a>=100?0:3):a>=1e-4?(+v).toPrecision(4):(+v).toExponential(2)}
function descPlanetAsset(n){
 const trade=(n.scenery||n.name==='XRP')?'':`<div class="cardBtns">${dexAction(planetDexUrl(planet.chain,n.symbol,n.marketAddress),'Trade '+n.symbol+' on BURN DEX')}</div>`;
 const rows=n.scenery?'':`<table><tr><td>Price (USD)</td><td>${fmt(n.priceUsd)}</td></tr><tr><td>Global circulating market cap (USD)</td><td>${fmt(n.mcap)}</td></tr><tr><td>Sampled network liquidity (USD)</td><td>${fmt(n.tvl)}</td></tr></table><p>Burn and LP lock evidence: not verified.</p>`;
 return `<button class="x" aria-label="Close">✕</button><h2>${escH(n.display||tokenName(n))}</h2>${rows}${trade}<p>${escH(planet.label)} · Read-only snapshot${E.stale?' · Last known data':''}${E.partial?' · Partial provider coverage':''}</p>`;
}
function descNode(n){if(planet)return descPlanetAsset(n);const iss=issuerOf(n),col='#'+n.col.getHexString(),bu=n.burn_complete&&n.burned_pct!=null?{burned_pct:n.burned_pct,burned:n.burn_vol}:BURNED[n.name],isX=n.name==='XRP';
 const nb=(n.burn_txs||0)+(n.liveBurns||0),ch=n.pro24h,full=descNodeTable(n),tbl=full.slice(full.indexOf('<table>'),full.indexOf('<div class="cardBtns">'));
 const kp=(l,v,sub)=>`<div class="kpi"><span>${l}</span><b>${v}</b>${sub?`<i>${sub}</i>`:''}</div>`;
 return `<button class="x" aria-label="Close">✕</button><div class="chead" style="--tc:${col}"><div class="tk">${escH(n.name.slice(0,2))}</div><div><h2 style="color:${col}">${escH(n.name)}</h2><div class="dim">$${escH(n.name)}${iss?` · <span title="${iss}">${iss.slice(0,6)}…${iss.slice(-4)}</span>`:''}${n.promoted?'':n.minor?' · minor':''}</div>${n.promoted?`<div class="dim" style="color:${col}">🏙 Meme Circle · ${escH(({kings:'Kings Row',grinders:'Grinder Yards',degens:'Degen Strip'})[n.promoted.q]||'Meme Circle')} · Alpha #${+n.promoted.rank||'—'}${n.promoted.alpha!=null?' · α '+(+n.promoted.alpha).toFixed(1):''} · promoted district</div>`:''}</div>${ch!=null?`<span class="chg ${ch>=0?'up':'dn'}">${pct(ch)}</span>`:''}</div>
 <div class="kpis">${kp('Price',isX?'1 XRP':n.price_xrp!=null?priceFmt(n.price_xrp)+' XRP':na,'')}${isX?'':kp('Market cap',n.mc!=null?fmtS(n.mc)+' XRP':na,n.mc!=null?'tower height':'height from TVL')}${kp('TVL',fmtS(n.tvl)+' XRP','base width')}${kp('LP locked',(n.lockedShare*100).toFixed(1)+'%',LOCKT[n.tier][1])}${isX?'':kp('Burned',bu&&bu.burned_pct!=null?`<span style="color:#ff8a2a">${bu.burned_pct.toFixed(2)}%</span>`:nb?'🔥 '+fmt(nb)+' txs':na,bu&&bu.burned!=null?fmtS(bu.burned)+' '+n.name:nb?'supply % not verified':'')}</div>
 ${isX||!iss?'':`<div class="rb"><div class="rbh">🔥 Recent burns <span class="dim">sent to issuer</span></div><div class="rbl" data-iss="${escH(iss)}" data-cur="${escH(n.key.split('-')[1])}" data-tok="${escH(n.name)}"><span class="dim">Loading from the ledger…</span></div></div>`}
 <div class="cardBtns">${xrplTrade(n)}${iss?`<a href="https://livenet.xrpl.org/accounts/${iss}" target="_blank" rel="noopener" title="${iss}">Issuer ↗</a>`:''}</div>
 <details class="more"><summary>More stats &amp; pools</summary>${tbl}</details>
 <div class="attr dim">Trades open on xrpburn.com and are signed in your own wallet; Burn City never holds funds. Prices: <a href="https://xrplmeta.org" target="_blank" rel="noopener">XRPLMeta</a> · <a href="https://xrpl.to" target="_blank" rel="noopener">Data by xrpl.to</a></div>`}
function descPool(p){if(planet)return `<button class="x" aria-label="Close">✕</button><h2>${escH(tokenName(N[p.a]))} ⇄ ${escH(tokenName(N[p.b]))}</h2><table><tr><td>Liquidity (USD)</td><td>${fmt(p.tvl_xrp)}</td></tr><tr><td>24h trading volume (USD)</td><td>${fmt(p.volumeUsd)}</td></tr></table><p>LP lock not verified.</p><p>${escH(p.amm)}</p>`;const b=bridges.find(x=>x.p===p);return `<button class="x" aria-label="Close">✕</button><h2>${escH(p.a)} ⇄ ${escH(p.b)}</h2><table><tr><td>Gold rail</td><td><b style="color:${b?.goldEligibility?.eligible?'#ffc64a':'#8fd8ff'}">${b?.goldEligibility?.eligible?(b.goldEligibility.forever?'∞ FOREVER certified':'Eligible'):'Not eligible'}</b> <span class="dim">${b?.goldEligibility?.lockedXrp!=null?'≈ '+fmt(b.goldEligibility.lockedXrp)+' XRP-equivalent permanently locked':'Fresh verified locked value unavailable'}</span></td></tr><tr><td>Activity <span class="dim">(line colour)</span></td><td>${b&&b.act!=null?`<b style="color:#${b.actCol.getHexString()}">${b.act>=.85?'Very active':b.act>=.6?'Active':b.act>=.3?'Moderate':'Quiet'}</b> · top ${Math.max(1,Math.round((1-b.act)*100))}%`:'—'}</td></tr><tr><td>TVL</td><td>${fmt(p.tvl_xrp)} XRP</td></tr><tr><td>Trading fee</td><td>${p.fee_pct}%</td></tr>
 <tr><td>Locked LP</td><td style="color:${p.locked_pct>=70?'#3cf3ff':p.locked_pct>=30?'#ffb000':'#ff3b2f'}">${window.__ammLock?window.__ammLock.lpText(p):p.locked_pct+'%'}</td></tr><tr><td>Insider LP</td><td>${p.insider_pct}% ${p.insider_pct>=50?'⚑':''}</td></tr><tr><td>LP holders</td><td>${p.lp_holders}</td></tr>
 <tr><td>Traffic basis</td><td>${b&&b.volEst?'est. 2% of TVL':'min 24h vol of pair'} ≈ ${fmt(b&&b.vol)} XRP</td></tr></table>
 <div class="actLeg"><span>Quiet</span><i></i><span>Very active</span></div><div style="margin-top:4px">Top LP:<br>${p.top_lp.map(t=>`${t.acct.slice(0,10)}… ${t.pct}% ${lpTag(t)}`).join('<br>')}</div><div class="dim" style="margin-top:4px;word-break:break-all">AMM ${p.amm}</div>`}
function descLot(L){return `<button class="x" aria-label="Close">✕</button><h2 style="color:#ffb000">🚧 ${escH(L.ticker)} <small style="opacity:.6">unbonded · Launchpad</small></h2><table><tr><td>Bonding progress</td><td>${L.bond_pct!=null?L.bond_pct.toFixed(1)+'%':'<span class="dim">n/a</span>'}</td></tr><tr><td>Market cap</td><td>${L.mcap!=null?fmt(L.mcap)+' XRP <i class="est" title="bonding-curve price reported by xrpl.fun">est.</i>':'<span class="dim">n/a</span>'}</td></tr><tr><td>Curve liquidity</td><td>${L.liquidity!=null?fmt(L.liquidity)+' XRP <i class="est">est.</i>':'<span class="dim">n/a</span>'}</td></tr><tr><td>Paired with</td><td>${L.base_pair||'—'}</td></tr></table><div class="dim" style="margin-top:4px">No AMM pool yet. When it bonds it rises into a real tower. Data: xrpl.fun, refreshed nightly.</div><div class="cardBtns"><a class="trade" href="${L.url}" target="_blank" rel="noopener">View on xrpl.fun</a>${L.issuer?`<a href="https://livenet.xrpl.org/accounts/${L.issuer}" target="_blank" rel="noopener">Issuer ↗</a>`:''}</div>`}
function descAd(a){const e=t=>String(t||'').replace(/[<&"]/g,'');return `<button class="x" aria-label="Close">✕</button><div class="spons">Sponsored · ${e(a.tier||'xrpburn.com')}</div><h2 style="color:${a.color||'#ff8a2a'}">$${e(a.ticker)} <small style="opacity:.7">${e(a.name)}</small></h2>${a.tagline?`<div>${e(a.tagline)}</div>`:''}<div class="dim" style="margin-top:4px">Paid placement on xrpburn.com, not an endorsement. DYOR.</div><div class="cardBtns"><a class="trade" href="${encodeURI(a.url||'https://xrpburn.com/')}" target="_blank" rel="noopener sponsored">Open on xrpburn.com</a>${a.issuer?`<a href="https://livenet.xrpl.org/accounts/${e(a.issuer)}" target="_blank" rel="noopener">Issuer ↗</a>`:''}</div>`}
// my own holder building glows (visible only to me): fetch MY trust lines, compute band locally, match a published band. Nothing is sent anywhere.
(async()=>{if(planet)return;const acct=localStorage.bcAcct;if(!acct||!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(acct))return;let lines=[];
 try{const r=await (await fetch('https://xrplcluster.com/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method:'account_lines',params:[{account:acct,limit:400}]})})).json();lines=r.result?.lines||[]}catch(e){return}
 const gm=new THREE.MeshBasicMaterial({color:0xfff2a0,transparent:true,opacity:.45,blending:THREE.AdditiveBlending,depthWrite:false});
 E.nodes.forEach(n=>{if(!n.holderB?.length||!n.circ)return;const [iss,cur]=n.key.split('-');const l=lines.find(x=>x.account===iss&&x.currency===cur);if(!l||+l.balance<=0)return;
  const pc=100*(+l.balance)/n.circ,b=pc<.5?0:pc<1?1:pc<2?2:pc<5?3:pc<10?4:5;const sb=n.holderB.find(x=>!x.holder.role&&x.holder.b===b);if(!sb||(b===0&&pc<.05))return;
  const m=new THREE.Mesh(new THREE.BoxGeometry(sb.w*1.5,sb.h*1.15,sb.w*1.5),gm);m.position.set(sb.x,sb.h*.55,sb.z);S.add(m);n.myHold=pc;anim.push(t=>m.material.opacity=.3+.2*Math.sin(t*2.5))})})();
window.__holderNick=null; // hook: opt-in nickname for your own holder building (later)
const ESTATE=buildEstate({S,U,pick,anim,nodes:BASE_NODES,low:TIER==='low',avoid:[LPD.c],colliders,streetMat:STREETML,STRIP,cityGround:ground,emberWater:EMBER_WATER});window.__estate=ESTATE;
// ---------- ledger veins: faint light trails in the ground under every AMM bridge; a pulse runs along on each live trade ----------
{const NV=Math.min(TIER==='low'?8:(TIER==='medium'||MOBILE)?14:40,bridges.length),P=[],UV=[],IX=[],BI=[],act=new Float32Array(40),pt=new Float32Array(40).fill(-99);
 bridges.slice(0,NV).forEach((b,i)=>{if(!b.curve)return;const pts=[];for(let k=0;k<=32;k++){const q=b.curve.getPoint(k/32);pts.push(new THREE.Vector3(q.x,.07,q.z))}const n0=P.length/3;STRIP(pts,false,1.3,P,UV,IX);for(let k=n0;k<P.length/3;k++)BI.push(i)});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2));g.setAttribute('bi',new THREE.Float32BufferAttribute(BI,1));g.setIndex(IX);
 const m=new THREE.ShaderMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{t:U.t,day:U.day,act:{value:act},pt:{value:pt}},
  vertexShader:'attribute float bi;uniform float act[40],pt[40];varying vec2 vS;varying float vA,vP;void main(){vS=uv;int i=int(bi+.5);vA=act[i];vP=pt[i];gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform float t,day;varying vec2 vS;varying float vA,vP;void main(){float x=vS.x/.65;float core=exp(-x*x*6.);float dt=t-vP;float head=dt*45.;float d=vS.y-head;float pul=dt>0.&&dt<8.?exp(-d*d/40.)*exp(-dt*.35):0.;float flow=.5+.5*sin(vS.y*.25-t*(.6+1.6*vA));float a=core*(.05+.16*vA*flow+1.1*pul)*(1.-day*.55);vec3 c=mix(vec3(.2,.7,1.),vec3(1.,.55,.15),clamp(vA*1.2+pul,0.,1.));gl_FragColor=vec4(c*a,a);}'});
 const vm=new THREE.Mesh(g,m);vm.frustumCulled=false;vm.renderOrder=1;S.add(vm);
 let nx=0;anim.push(t=>{if(t<nx)return;nx=t+1;bridges.slice(0,NV).forEach((b,i)=>{act[i]=b.act||0;pt[i]=b.pulseT??-99})});window.__veins={bridges:()=>bridges.slice(0,NV),pt}}
// ---------- parks & plazas: lake-shore park + central plaza (grass, low-poly trees, benches, lamps), all instanced ----------
{const lowT=TIER==='low',e=ESTATE,spots=[],grass=[],benches=[],lamps=[],trees=[];
 const free=(x,z,r)=>!onRoad(x,z,r)&&!colliders.some(c=>c.r>0&&Math.hypot(c.x-x,c.z-z)<c.r+r)&&!e.inLake(x,z,4)&&!e.beach.contains(x,z,r)&&Math.abs((x-e.roadO.x)*e.dir.z-(z-e.roadO.z)*e.dir.x)>13;
 // lake shore (city side), skipping the docks stretch
 for(let u=-160;u<=160;u+=lowT?14:8){if(u>-118&&u<-34)continue;const p=e.lakeC.clone().addScaledVector(e.side,u).addScaledVector(e.dir,-e.D*2.2);let k=0;while(k++<200&&!e.inLake(p.x,p.z,5))p.addScaledVector(e.dir,1);if(k>=200)continue;p.addScaledVector(e.dir,-5);
  for(const off of [3,9,15]){const q=p.clone().addScaledVector(e.dir,-off);if(free(q.x,q.z,2.5))spots.push([q.x,q.z,'shore',u,off])}}
 // central plaza around the hub
 for(let i=0;i<(lowT?12:24);i++){const a=i/(lowT?12:24)*6.2832,r=48+(i%2)*6,x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.hypot(x,z-52)<6)continue;/* keep the explore spawn (0,52) clear */if(free(x,z,2))spots.push([x,z,'plaza',i,0])}
 spots.forEach(([x,z,kind,u,off],j)=>{if(kind==='shore'){if(off===9)grass.push(x,z,4+(j%3));if(off===15&&j%2===0)trees.push(x,z);if(off===3&&j%3===0)benches.push(x,z,Math.atan2(e.dir.x,e.dir.z));if(off===3&&j%3===1)lamps.push(x,z)}
  else{if(u%2===0){grass.push(x,z,3.2);trees.push(x+1.5,z)}else{benches.push(x,z,Math.atan2(-x,-z));lamps.push(x*1.04,z*1.04)}}});
 const g0=new THREE.CircleGeometry(1,10).rotateX(-Math.PI/2),gm=new THREE.InstancedMesh(g0,new THREE.MeshLambertMaterial(EMBER_LANDSCAPE?{color:0xffffff}:{color:0x2f7a3a,emissive:0x0c3016}),grass.length/3);
 for(let i=0;i<grass.length/3;i++){_m.compose(_v.set(grass[i*3],.06,grass[i*3+1]),_q.identity(),_s.set(grass[i*3+2],1,grass[i*3+2]*.8));gm.setMatrixAt(i,_m);if(EMBER_LANDSCAPE)gm.setColorAt(i,new THREE.Color(EMBER_FOLIAGE[(i+1)%EMBER_FOLIAGE.length]))}
 const tN=trees.length/2,tr=new THREE.InstancedMesh(new THREE.CylinderGeometry(.12,.18,1.6,5).translate(0,.8,0),new THREE.MeshLambertMaterial({color:0x3a2a1c}),tN),cr=new THREE.InstancedMesh(EMBER_LANDSCAPE?new THREE.IcosahedronGeometry(1,1).scale(1.2,1.45,1.2).translate(0,3,0):new THREE.ConeGeometry(1.2,3.2,6).translate(0,3,0),new THREE.MeshLambertMaterial(EMBER_LANDSCAPE?{color:0xffffff}:{color:0x2f6e3a,emissive:0x061a0c}),tN);
 // Realistic shade trees (branching trunks, layered irregular canopies, two species) replace the cone/ball crowns.
 // Every existing park tree stays where it was, with the same .4 m collider; the original trunk/canopy instances stay
 // allocated (hidden) so named-mesh audits keep their counts, transforms and triangle budgets.
 for(let i=0;i<tN;i++){const s2=.8+((i*37)%10)/20;_m.compose(_v.set(trees[i*2],0,trees[i*2+1]),_q.identity(),_s.set(s2,s2,s2));tr.setMatrixAt(i,_m);cr.setMatrixAt(i,_m);if(EMBER_LANDSCAPE)cr.setColorAt(i,new THREE.Color(EMBER_FOLIAGE[i%EMBER_FOLIAGE.length]));colliders.push({x:trees[i*2],z:trees[i*2+1],r:.4,h:4})}
 tr.visible=false;cr.visible=false;
 const parkTreeSets=[[],[]];for(let i=0;i<tN;i++)parkTreeSets[i%2].push(i);
 const parkTreeMat=makeCityTreeMaterial(),parkTrees=[],parkTreeTris={};
 parkTreeSets.forEach((group,k)=>{
  if(!group.length)return;
  const kind=k?'willow':'oak',geo=buildCityTreeGeometry({kind,low:lowT});parkTreeTris[kind]=geo.attributes.position.count/3;
  const im=new THREE.InstancedMesh(geo,parkTreeMat,group.length);im.name='park-shade-tree-'+kind;
  group.forEach((index,n)=>{const scale=.8+((index*37)%10)/20;_m.compose(_v.set(trees[index*2],0,trees[index*2+1]),_q.setFromEuler(new THREE.Euler(0,index*2.399963,0)),_s.set(scale,scale,scale));im.setMatrixAt(n,_m);
   if(EMBER_LANDSCAPE)im.setColorAt(n,new THREE.Color(EMBER_FOLIAGE[index%EMBER_FOLIAGE.length]).multiplyScalar(1.6))});
  im.computeBoundingSphere();parkTrees.push(im);
 });
 const parkFurniture=parkFurnitureEnabled(Q,planet),parts=parkFurniture?parkBenchParts(THREE):[new THREE.BoxGeometry(1.8,.1,.5).translate(0,.45,0),new THREE.BoxGeometry(1.8,.5,.08).translate(0,.75,-.22),new THREE.BoxGeometry(.08,.45,.45).translate(-.8,.22,0),new THREE.BoxGeometry(.08,.45,.45).translate(.8,.22,0)];
 const bN=benches.length/3,bg=mergeGeometries(parts),bm=new THREE.InstancedMesh(bg,parkFurniture?parkBenchMaterial(THREE,U):new THREE.MeshLambertMaterial({color:0x6a4a2e}),bN);for(const g of parts)g.dispose();bm.name='public-park-benches';
 for(let i=0;i<bN;i++){_m.compose(_v.set(benches[i*3],0,benches[i*3+1]),_q.setFromEuler(new THREE.Euler(0,benches[i*3+2],0)),_s.set(1,1,1));bm.setMatrixAt(i,_m)}
 const lN=lamps.length/2,lpm=new THREE.InstancedMesh(parkFurniture?parkLanternGeometry(THREE,lowT):new THREE.CylinderGeometry(.05,.07,3.4,5).translate(0,1.7,0),new THREE.MeshStandardMaterial(parkFurniture?PARK_LANTERN_MATERIAL:{color:0x2a3040,metalness:.7}),lN),lg=[];lpm.name='public-park-lanterns';
 for(let i=0;i<lN;i++){_m.makeTranslation(lamps[i*2],0,lamps[i*2+1]);lpm.setMatrixAt(i,_m);lg.push(lamps[i*2],3.5,lamps[i*2+1])}
 const lgg=new THREE.BufferGeometry();lgg.setAttribute('position',new THREE.Float32BufferAttribute(lg,3));gm.name='shore-park-grass';tr.name='shore-park-trunks';cr.name='shore-park-canopies';const parkGlow=new THREE.Points(lgg,glowMat(0xffd9a0,1.8));parkGlow.name='public-park-lamp-glow';S.add(gm,tr,cr,...parkTrees,bm,lpm,parkGlow);
 window.__parks={grass:grass.length/3,trees:tN,benches:bN,lamps:lN,shadeTrees:parkTrees.reduce((a,m)=>a+m.count,0),treeTris:parkTreeTris};
 const items=[];for(let i=0;i<bN;i++)items.push([benches[i*3],benches[i*3+1],1]);for(let i=0;i<lN;i++)items.push([lamps[i*2],lamps[i*2+1],.2]);for(let i=0;i<grass.length/3;i++)items.push([grass[i*3],grass[i*3+1],0]);window.__props={items,lights:SLp.map(v=>[v.x,v.z])};
 // load-time audit: count anything solid standing on a street/sidewalk or the highway (should be 0)
 {const o=e.roadO||e.cityEdge,d=e.dir,hw=(x,z,r)=>{const al=(x-o.x)*d.x+(z-o.z)*d.z;return al>-2&&al<e.roadLen&&Math.abs((x-o.x)*d.z-(z-o.z)*d.x)<7.5+r};let solid=0,props=0;
  for(const k of colliders)if(k.r>0&&!k.node&&(onRoad(k.x,k.z,k.r)||hw(k.x,k.z,k.r)))solid++;for(const [x,z,r] of items)if(onRoad(x,z,r)||hw(x,z,r))props++;
  window.__roadAudit={solid,props};if(solid||props)console.warn('[roads] objects on roads:',solid,props)}}

function showInfo(u){window.__infoU=u;
if(u.kind==='experience'){
 const panel=$('info'); panel.classList.remove('v2'); panel.replaceChildren();
 const close=document.createElement('button'); close.className='x'; close.type='button'; close.textContent='×'; close.setAttribute('aria-label','Close travel details');
 close.onclick=()=>{panel.style.display='none'};
 const title=document.createElement('h3'); title.textContent=u.label||'Travel destination';
 const detail=document.createElement('p'); detail.textContent=u.description||'Choose whether to enter this experience.';
 detail.style.cssText='margin:8px 0 14px;line-height:1.45';
 const enter=document.createElement('button'); enter.type='button'; enter.textContent=u.experienceId==='zombies'?'🚁 Queue for Zombie Survival':u.experienceId==='homefront'?'🏚 Fly to Homefront':'⚡ Enter Light Cycles';
 enter.style.cssText='display:block;width:100%;min-height:44px;margin:8px 0;padding:11px 14px;border-radius:10px;border:1px solid #43eaff;background:#082433;color:#e7fbff;font:700 14px system-ui;cursor:pointer';
 const launchExperience=async experienceId=>{
  if(enter.disabled)return;
  enter.disabled=true; enter.textContent='Preparing transition…';
  const rx=Number(u.returnX), rz=Number(u.returnZ);
  try{
   sessionStorage.bc_ret=JSON.stringify({m:'explore',p:[rx,groundAt(rx,rz,0),rz],c:[C.position.x,C.position.y,C.position.z],yaw:Number.isFinite(u.returnYaw)?u.returnYaw:yp.yaw});
  }catch(_){}
  const result=await EXPERIENCE_REGISTRY.enter(experienceId,{source:'airport-terminal'});
  if(!result.ok){document.getElementById('bcExperienceTransition')?.remove();try{sessionStorage.removeItem('bc_ret')}catch(_){}enter.disabled=false;enter.textContent=u.experienceId==='zombies'?'🚁 Queue for Zombie Survival':u.experienceId==='homefront'?'🏚 Fly to Homefront':'⚡ Enter Light Cycles';detail.textContent='Travel could not start ('+result.reason+'). You are still in BURN City; try again.'}
 };
 enter.onclick=e=>{e.stopPropagation();launchExperience(u.experienceId)};
 const homefront=document.createElement('button');
 homefront.type='button';homefront.textContent='🏚 Fly to Homefront';
 homefront.style.cssText='display:block;width:100%;min-height:44px;margin:8px 0;padding:11px 14px;border-radius:10px;border:1px solid #e99a52;background:#28170d;color:#ffe0c4;font:700 14px system-ui;cursor:pointer';
 homefront.onclick=e=>{e.stopPropagation();launchExperience('homefront')};
 const orbital=[];
 if(u.experienceId==='zombies')for(const [id,label] of [
  ['cb1-free-flight','Pilot CB1 · free flight'],
  ['orbital-flight','Fly CB1 to the ISS'],
  ['memes-planet','Fly CB1 to the Meme Planet']
 ]){
  if(!EXPERIENCE_REGISTRY.get(id)?.available)continue;
  const spaceButton=document.createElement('button');
  spaceButton.type='button';spaceButton.textContent=label;spaceButton.style.cssText=enter.style.cssText;
  spaceButton.onclick=e=>{e.stopPropagation();launchExperience(id)};
  orbital.push(spaceButton);
 }
 const cancel=document.createElement('button'); cancel.type='button'; cancel.textContent='Stay in BURN City'; cancel.style.cssText='display:block;width:100%;min-height:44px;padding:10px;border-radius:10px;border:1px solid #ffffff35;background:#ffffff0a;color:#fff;font:600 13px system-ui;cursor:pointer'; cancel.onclick=()=>{panel.style.display='none'};
 panel.replaceChildren(close,title,detail,...(u.experienceId==='zombies'?[...(LEGACY_AVAILABILITY.homefront?[homefront]:[]),enter,...orbital]:[enter]),cancel); panel.style.display='block'; panel.scrollTop=0; return;
}
if(u.kind==='ammlock'){window.__ammLock&&window.__ammLock.open(u);return}if(u.kind==='aegis'){$('info').style.display='none';window.__aegis&&window.__aegis.open(u.cam);return}if(u.kind==='tackle'){window.__fish&&window.__fish.openShop();return}if(u.kind==='estate' && window.__estatesIslandLive?.enterFromCity){
 const info=$('info');info.replaceChildren();info.classList.remove('v2');info.style.display='block';
 const heading=document.createElement('h3');heading.textContent='ESTATES ISLAND';
 const detail=document.createElement('p');detail.textContent='Travel to the separate Estates Island, surrounded by a lake. Public paths are open; private property remains permission-controlled.';
 const enter=document.createElement('button');enter.type='button';enter.textContent='Enter Estates Island';enter.style.cssText='padding:12px;margin:8px 8px 8px 0;background:#ffb45b;color:#241508;border:0;border-radius:8px;font-weight:700';
 enter.onclick=()=>{if(window.__estatesIslandLive?.enterFromCity())info.style.display='none'};
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Stay in BURN City';cancel.onclick=()=>info.style.display='none';
 info.append(heading,detail,enter,cancel);return;
 }
 if(u.kind==='estate-property'||u.kind==='estate'){$('info').innerHTML=estateCard(u.kind==='estate-property'?u.propertyId:'');$('info').classList.remove('v2');$('info').style.display='block';$('info').querySelector('.x').onclick=()=>$('info').style.display='none';const enterEstate=$('info').querySelector('.estate-enter');if(enterEstate)enterEstate.onclick=()=>window.__estateEnter&&window.__estateEnter(u.propertyId);if(u.kind==='estate-property'&&u.propertyId){mountEstatePurchase($('info'),u.propertyId);const manage=document.createElement('button');manage.type='button';manage.textContent='🔑 Manage guest access';manage.style.cssText='display:block;width:100%;margin:8px 0;padding:10px;border:1px solid #ffb45b88;border-radius:9px;background:#24150e;color:#ffe0b1;font:700 13px system-ui;cursor:pointer';manage.onclick=()=>window.__estateManageAccess&&window.__estateManageAccess(u.propertyId);$('info').appendChild(manage)}$('info').scrollTop=0;return}const ih=document.getElementById('iosHint');ih&&ih.remove();if(u.kind==='ad'||u.ad){$('info').innerHTML=descAd(u.ad);$('info').style.display='block';$('info').querySelector('.x').onclick=()=>$('info').style.display='none';return}$('info').innerHTML=u.lot?descLot(u.lot):u.node?descNode(u.node):descPool(u.pool);$('info').classList.toggle('v2',!!(u.node&&!u.lot));$('info').style.display='block';if(!planet&&u.node&&u.node.name==='BURN'&&window.__openBurnTowerInterior&&!u.lot){const eb=document.createElement('button');eb.type='button';eb.textContent='🔥 Enter the PYRETHEUM';eb.style.cssText='display:block;margin:10px 0 2px;padding:9px 14px;border-radius:10px;border:1px solid #ff9d43;background:#29120b;color:#ffd4a0;font:700 13px system-ui;cursor:pointer';eb.onclick=e=>{e.stopPropagation();$('info').style.display='none';window.__openBurnTowerInterior()};$('info').appendChild(eb)}window.__ammLock&&window.__ammLock.card($('info'),u);$('info').scrollTop=0;window.__onCard&&window.__onCard($('info'));$('info').querySelector('.x').onclick=()=>$('info').style.display='none'}

// ---------- controls: Orbit / Fly / Explore ----------
const orbit=new OrbitControls(C,R.domElement);orbit.enableDamping=true;orbit.maxPolarAngle=1.5;orbit.target.set(0,30,0);orbit.minDistance=8;orbit.maxDistance=900;orbit.autoRotateSpeed=.35;
let mode='orbit',tour=null;const keys={},yp={yaw:0,pitch:0};let exploreCamDistance=6.5;const EXPLORE_CAM_MIN=2.5,EXPLORE_CAM_MAX=14;
const P={pos:new THREE.Vector3(0,0,55),vel:new THREE.Vector3(),onGround:true,fp:false,spawned:0,district:'',walk:0,near:null};
const me=new PlayerState();
// The city avatar keeps the selected model's own clothing. No permanent fake backpack;
// the actual equipped jetpack is its own group created below, gated by jetStep.
const avatar=(()=>{const g=buildPlayerWalker({suit:0x2c4468,accent:0x7ee0ff,skin:1,model:getPlayerModel()});
 const ring=new THREE.Mesh(new THREE.RingGeometry(.45,.55,32),new THREE.MeshBasicMaterial({color:0x7ee0ff,transparent:true,opacity:.3,side:2}));ring.rotation.x=-Math.PI/2;ring.position.y=.035;g.add(ring);
 const pl=new THREE.PointLight(0x7ee0ff,0,6,2);S.add(pl);g.userData.pl=pl;g.visible=false;S.add(g);return g})();
// avatar glow stays in the scene at 0 intensity while hidden: toggling a light's visibility changes the light count and recompiles every lit shader (hitch on entering Explore)
anim.push(()=>{const pl=avatar.userData.pl;pl.intensity=avatar.visible?2:0;if(avatar.visible)pl.position.set(avatar.position.x,avatar.position.y+1.5,avatar.position.z)});
let NET=null;const peers=new Map();window.__city={pedMesh:pedM,audio:()=>({AC,on:!!aud.on,master:aud.master}),pick,colliders,groundAt,isCitySurfaceWet:wet,streets,drone:()=>DRONE&&DRONE.grp,avatar,S,C,P,R,N,orbit,streetMaterial:STREETM,MOBILE,bridges,comp,bloom,sanitize,RT_BYTE,APPLE_GPU,U,E,TIER,sfx:{whoosh:()=>{if(!AC||!aud.on)return;const t0=AC.currentTime,s=AC.createBufferSource();s.buffer=aud.nb;const f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.2;f.frequency.setValueAtTime(300,t0);f.frequency.exponentialRampToValueAtTime(2400,t0+.7);const g=AC.createGain();g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(.5,t0+.25);g.gain.exponentialRampToValueAtTime(.001,t0+1.1);s.connect(f).connect(g).connect(aud.master);s.start(t0);s.stop(t0+1.2)}},isTour:()=>!!tour,getMode:()=>mode,soundOn:()=>!!aud.on,showInfo,input:{keys,yp,get joy(){return joy},get tb(){return tb}},get bokeh(){return bokeh}};
function tlOn(){return !!(window.__wildsTravelLocked&&window.__wildsTravelLocked())}
// Local player pose for every on-foot path (city, Estates island, home interiors): the shared
// walker, plus an NFT holder's own Gas Mask Guy, which otherwise stayed frozen off the city
// streets. `speed` is the measured ground speed: it picks Walk/Run/Sprint and steps the feet by
// distance travelled (no sliding; pushing into a wall = Idle). `air` (city/island gravity paths only)
// plays the airborne pose; a short grace keeps curbs and steps from flashing it.
function poseMe(dt,amp,run,air=false,state=null){const L=avatar.userData,t=performance.now()/1000,q=L.lastPos||(L.lastPos={x:P.pos.x,z:P.pos.z});
 const raw=dt>0?Math.hypot(P.pos.x-q.x,P.pos.z-q.z)/dt:0;q.x=P.pos.x;q.z=P.pos.z;
 const prev=L.groundSpeed||0;L.groundSpeed=raw>40?prev:prev+(raw-prev)*(1-Math.exp(-Math.max(0,dt)*12)); // ignore teleports
 L.airT=air?(L.airT||0)+dt:0;const up=air&&(L.airT>.12||P.vel.y>2),sp=L.groundSpeed;
 const motion={verticalSpeed:P.vel.y};
 poseWalker(avatar,P.walk,amp,t,run,sp,up,state,motion);
 if(L.nftCharacter&&L.nftCharacter.userData.anim)L.nftCharacter.userData.anim(t,amp>.05,false,run,L.groundSpeed,up,false,state,motion);
 window.__city?.poseAttack?.();window.__npcTakedown?.poseBody?.();}
function setMode(m,options={}){if(m!=='explore'&&window.__cityWanted?.active&&!(m==='orbit'&&window.__citySpace?.isInfamousIntercept?.())){if(!window.__cityWanted.citywide)window.__cityWanted.leave();return}if((tlOn()||window.__estatesIslandLive?.active)&&m!=='explore')return;const prev=mode;if(!options?.instant){if(options?.cinematic&&window.__cityGhost?.handleModeTransition?.(prev,m,next=>setMode(next,{instant:true})))return;window.__cityGhost?.cancelTransmat?.()}if(m!=='explore')window.__traffic?.loaners?.cancel();mode=m;tour=null;window.__modeReset&&window.__modeReset();$('tourCap')&&$('tourCap').classList.remove('show');document.querySelectorAll('#btns [data-m]').forEach(b=>b.classList.toggle('on',b.dataset.m===m));orbit.enabled=m==='orbit';avatar.visible=m==='explore'&&!P.fp;
 $('touch').classList.toggle('on',MOBILE&&(m==='explore'||m==='fly'));['tUp','tDown'].forEach(i=>$(i).style.display=m==='fly'?'':'none');['tJump','tRun','tUse'].forEach(i=>$(i).style.display=m==='explore'?'':'none');
 if(m!=='orbit'&&prev!==m){const d=C.getWorldDirection(new THREE.Vector3());yp.yaw=Math.atan2(-d.x,-d.z);yp.pitch=Math.asin(Math.max(-1,Math.min(1,d.y)))}
 if(m==='explore'){if(prev==='fly'){/* drop the walker right under the drone, same heading; over the lake -> nearest shore */const q=C.position,es=window.__estate;let x=q.x,z=q.z;if(es&&es.inCityIsland?.(x,z)){x=es.islandEntrance.x;z=es.islandEntrance.z;}else if(es&&es.inLake(x,z)){let dx=x-es.lakeC.x,dz=z-es.lakeC.z;if(Math.hypot(dx,dz)<1){dx=-es.dir.x;dz=-es.dir.z}const dl=Math.hypot(dx,dz);for(let k=0;k<400&&(es.inLake(x,z)||es.inCityIsland?.(x,z));k++){x+=dx/dl;z+=dz/dl}x+=dx/dl*2;z+=dz/dl*2}
  x=Math.max(-900,Math.min(900,x));z=Math.max(-900,Math.min(900,z));{const g0=groundAt(x,z,q.y);P.pos.set(x,Math.max(g0,Math.min(q.y-2.5,g0+30)),z)}P.vel.set(0,0,0);P.onGround=false;P.spawned=1;avatar.rotation.y=yp.yaw}
 else if(!P.spawned){P.pos.set(0,0,52);P.spawned=1;yp.yaw=0;yp.pitch=-.12}}
 if((m==='explore'||m==='fly')&&document.pointerLockElement){window.__lockSwap=1;document.exitPointerLock()}
 if(m==='orbit'){if(document.pointerLockElement)document.exitPointerLock();orbit.target.copy(C.position).add(C.getWorldDirection(new THREE.Vector3()).multiplyScalar(80));orbit.target.y=Math.max(5,orbit.target.y)}
 $('prompt').style.display='none';
 $('help').textContent=m==='orbit'?'Drag orbit · scroll/pinch zoom · click a tower, road, billboard or terminal for live stats':m==='fly'?(MOBILE?'Left stick fly · drag to look · ▲ up · ▼ down · tap things to inspect':'WASD move · right-click drag to look · left-click objects to inspect · Space up · C down · Shift fast'):MOBILE?'Left stick walk · drag to look · pinch camera zoom · tap to inspect · USE to interact':'WASD walk · Shift run · Space jump · right-drag look · scroll zoom · click select · E interact · V 1st/3rd person'+(NET?' · Enter chat':'')}
window.__setBurnMode=setMode;window.__setBurnModeCinematic=m=>setMode(m,{cinematic:true});window.__burnMode=()=>mode;
window.__estateCan=(action)=>{const a=window.__estateAccess;return !!(a&&a.propertyId===window.__estateInteriorId&&a.permissions.includes(action))};   // gate any interior ownership action (furniture edits, invites, rights); the server re-checks
window.__estateManageAccess=async(propertyId)=>{
 if(window.__estateTourMode){alert('You are touring this residence. Tour visitors cannot invite guests or change rights.');return;}
 const token=localStorage.getItem('bcToken')||'';
 if(!token){alert('Sign in with Xaman to manage property access.');return;}
 const API='https://burn-city-game.fly.dev/api/estates/access', headers={authorization:'Bearer '+token,'content-type':'application/json'};
 let state; try {const r=await fetch(API+'?propertyId='+encodeURIComponent(propertyId),{headers});state=await r.json();} catch {alert('Could not load access settings.');return;}
 if(!state.ok){alert(state.error==='owner_only'?'Only the verified property owner can manage guest access.':'Could not load property access settings.');return;}
 document.getElementById('estateAccessDialog')?.remove();
 const overlay=document.createElement('div');overlay.id='estateAccessDialog';overlay.style.cssText='position:fixed;inset:0;z-index:100001;background:#02060bdc;display:grid;place-items:center;padding:16px;font:14px system-ui;color:#f5e6d3';
 const panel=document.createElement('section');panel.style.cssText='width:min(520px,100%);max-height:85vh;overflow:auto;background:#17100d;border:1px solid #ffb45b88;border-radius:14px;padding:16px;box-shadow:0 18px 60px #0009';
 const title=document.createElement('h2');title.textContent='🔑 Guest access · '+propertyId;title.style.cssText='font-size:17px;margin:0 0 6px';
 const note=document.createElement('p');note.textContent='Only registered wallets appear. Guests can enter this property but cannot invite others or change ownership.';note.style.cssText='color:#c7b6a4;font-size:12px;line-height:1.45';
 const input=document.createElement('input');input.type='text';input.autocomplete='off';input.spellcheck=false;input.placeholder='Start typing a registered XRPL wallet…';input.style.cssText='box-sizing:border-box;width:100%;padding:11px;border-radius:8px;border:1px solid #8b6545;background:#080b10;color:#fff;font:13px monospace';
 const options=document.createElement('div');options.style.cssText='display:grid;gap:5px;margin:6px 0 12px';
 const selected=document.createElement('div');selected.style.cssText='font:12px monospace;color:#ffd28c;overflow-wrap:anywhere;min-height:16px';
 const list=document.createElement('div');list.style.cssText='display:grid;gap:7px;margin-top:12px';
 const footer=document.createElement('div');footer.style.cssText='display:flex;justify-content:flex-end;gap:8px;margin-top:16px';
 const close=document.createElement('button');close.type='button';close.textContent='Close';close.style.cssText='padding:9px 14px;border-radius:8px;border:1px solid #8b6545;background:#211914;color:#ffe0b1;font:600 13px system-ui';close.onclick=()=>overlay.remove();
 const add=document.createElement('button');add.type='button';add.textContent='Invite wallet';add.disabled=true;add.style.cssText='padding:9px 14px;border-radius:8px;border:1px solid #ffb45b;background:#54280e;color:#ffe0b1;font:700 13px system-ui;opacity:.55';footer.append(close,add);
 let picked='',timer=null;
 const refresh=async()=>{try{const r=await fetch(API+'?propertyId='+encodeURIComponent(propertyId),{headers});const d=await r.json();if(!d.ok)return;list.replaceChildren();if(!d.guests.length){const empty=document.createElement('p');empty.textContent='No invited wallets yet.';empty.style.color='#c7b6a4';list.append(empty)}for(const g of d.guests){const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:8px;padding:9px;border:1px solid #49382b;border-radius:8px';const a=document.createElement('code');a.textContent=g.acct;a.style.cssText='flex:1;overflow-wrap:anywhere;font-size:11px';const rm=document.createElement('button');rm.type='button';rm.textContent='Revoke';rm.style.cssText='padding:6px 9px;border-radius:6px;border:1px solid #8b6545;background:#211914;color:#ffd0ae';rm.onclick=async()=>{rm.disabled=true;const rr=await fetch(API+'/revoke',{method:'POST',headers,body:JSON.stringify({propertyId,guestAcct:g.acct})});const rd=await rr.json();if(rd.ok)refresh();else alert(rd.error||'Could not revoke access.')};row.append(a,rm);list.append(row)}}catch{}};
 input.addEventListener('input',()=>{picked='';selected.textContent='';add.disabled=true;add.style.opacity='.55';clearTimeout(timer);options.replaceChildren();const q=input.value.trim();if(q.length<4)return;timer=setTimeout(async()=>{try{const r=await fetch(API+'/search?q='+encodeURIComponent(q),{headers});const d=await r.json();options.replaceChildren();for(const w of d.wallets||[]){const b=document.createElement('button');b.type='button';b.textContent=w.label+'  ·  '+w.acct;b.title=w.acct;b.style.cssText='text-align:left;padding:9px;border:1px solid #49382b;border-radius:7px;background:#211914;color:#ffe0b1;font:12px monospace;overflow-wrap:anywhere';b.onclick=()=>{picked=w.acct;input.value=w.acct;selected.textContent='Selected: '+w.acct;options.replaceChildren();add.disabled=false;add.style.opacity='1'};options.append(b)}if(!(d.wallets||[]).length){const p=document.createElement('p');p.textContent='No registered wallets match that prefix.';p.style.cssText='color:#c7b6a4;font-size:12px';options.append(p)}}catch{}},180)});
 add.onclick=async()=>{if(!picked)return;add.disabled=true;try{const r=await fetch(API+'/invite',{method:'POST',headers,body:JSON.stringify({propertyId,guestAcct:picked})});const d=await r.json();if(!d.ok){alert(d.error||'Could not invite wallet.');add.disabled=false;return}input.value='';picked='';selected.textContent='';options.replaceChildren();await refresh()}catch{alert('Could not invite wallet.')}finally{add.disabled=!picked;add.style.opacity=add.disabled?'.55':'1'}};
 panel.append(title,note,input,options,selected,list,footer);overlay.append(panel);overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});document.body.append(overlay);await refresh();
};
window.__estateEnter=async(propertyId)=>{
 const r=window.__estateRooms&&window.__estateRooms[propertyId]; if(!r||!r.group)return;
 const accessToken=localStorage.getItem('bcToken')||'',ESRV=trustedServer(new URLSearchParams(location.search).get('citysrv'));
 // Server decides: unowned → tour (anyone, enter/inspect only); owned → owner or invited wallet only (#237).
 let access;
 try { const ar=await fetch(ESRV+'/api/estates/tour?propertyId='+encodeURIComponent(propertyId),{headers:accessToken?{authorization:'Bearer '+accessToken}:{}}); access=await ar.json(); }
 catch { alert('Could not verify property access. Please try again.'); return; }
 if(!access||!access.allowed){alert(access&&access.reason==='sign_in_required'?'This residence is privately owned. Sign in with Xaman; only its owner and invited wallets may enter.':access&&access.reason==='slow_down'?'Too many requests. Please wait a moment.':'Access denied. The owner must invite your wallet.');return;}
 window.__estateAccess={propertyId,role:access.role,mode:access.mode||access.role,permissions:Array.isArray(access.permissions)?access.permissions.slice():[]};
 window.__estateTourMode=access.role==='tour';
 if(mode!=='explore')setMode('explore');
 document.getElementById('info').style.display='none';
 window.__estateInteriorId=propertyId;
 for(const q of Object.values(window.__estateRooms))q.group.visible=q.id===propertyId;
 P.pos.copy(r.spawn); P.vel.set(0,0,0); P.onGround=true; P.spawned=1;
 yp.yaw=r.yaw+Math.PI; yp.pitch=0; avatar.rotation.y=yp.yaw;
 // Persistent in-room orientation cue: show the exact residence ID and a clear exit prompt.
 let hud=document.getElementById('estateInteriorHud');
 if(!hud){hud=document.createElement('div');hud.id='estateInteriorHud';hud.style.cssText='position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:35;max-width:92vw;padding:8px 12px;border:1px solid #ffb45b99;border-radius:10px;background:#101923e8;color:#ffe0b1;font:700 12px/1.4 system-ui,sans-serif;letter-spacing:.04em;text-align:center;pointer-events:none;box-shadow:0 4px 18px #0005';document.body.appendChild(hud)}
 hud.textContent=(window.__estateTourMode?'TOUR · ':'')+'ESTATES · '+propertyId.toUpperCase()+' · E / USE TO EXIT';
 hud.dataset.mode=window.__estateAccess.mode;
 hud.setAttribute('aria-label','Current residence '+propertyId+'. Press E or Use to exit.');
};
window.__estateExit=()=>{
 const id=window.__estateInteriorId,r=window.__estateRooms&&window.__estateRooms[id]; if(!r)return;
 P.pos.copy(r.exterior); P.pos.y=.5; P.vel.set(0,0,0); P.onGround=true;
 r.group.visible=false; window.__estateInteriorId=null; window.__estateAccess=null; window.__estateTourMode=false;
 document.getElementById('estateInteriorHud')?.remove();
 yp.yaw=r.yaw; yp.pitch=0; avatar.rotation.y=yp.yaw;
};

document.querySelectorAll('#btns [data-m]').forEach(b=>b.onclick=()=>setMode(b.dataset.m,{cinematic:true}));
addEventListener('keydown',e=>{if(window.__npcChatOpen||document.activeElement===$('chatIn'))return;keys[e.code]=1;if(mode==='explore'){if(e.code==='KeyE'&&(!e.repeat||!window.__traffic?.loaners?.active))interact();if(e.code==='KeyV'&&!window.__traffic?.loaners?.active){P.fp=!P.fp}}if(e.code==='Enter'&&NET){$('chatIn').focus();e.preventDefault()}});
addEventListener('keyup',e=>{keys[e.code]=0;if(window.__npcChatOpen)clearNpcChatInput();});
// Third-person camera zoom: keep scroll from moving the page while exploring, and clamp to a comfortable collision-safe range.
R.domElement.addEventListener('wheel',e=>{if(mode!=='explore'||P.fp)return;e.preventDefault();exploreCamDistance=THREE.MathUtils.clamp(exploreCamDistance+Math.sign(e.deltaY)*.85,EXPLORE_CAM_MIN,EXPLORE_CAM_MAX)},{passive:false});
addEventListener('mousemove',e=>{const lk=document.pointerLockElement===R.domElement&&(mode==='fly'||mode==='explore'),rl=(mode==='explore'||mode==='fly')&&!MOBILE&&RLOOK&&(e.buttons&2);if(lk||rl){const d=cityLook(e.movementX,e.movementY,rl?'mouse':'lock'),aimScale=mode==='explore'?(window.__cityWanted?.combat?.lookScale?.()??1):1;yp.yaw+=d.yaw*aimScale;yp.pitch=clampPitch(yp.pitch+d.pitch*aimScale)}});
// Explore on PC: cursor stays visible. Hold right mouse to look around, left-click things (towers, ships, shop, signs).
let RLOOK=false;R.domElement.addEventListener('contextmenu',e=>{if(mode==='explore'||mode==='fly')e.preventDefault()});
R.domElement.addEventListener('pointerdown',e=>{if((mode==='explore'||mode==='fly')&&e.pointerType==='mouse'&&e.button===2){RLOOK=true;R.domElement.style.cursor='grabbing';$('tip').style.display='none'}});
addEventListener('pointerup',e=>{if(e.button===2&&RLOOK){RLOOK=false;R.domElement.style.cursor=''}});addEventListener('blur',()=>{RLOOK=false;R.domElement.style.cursor=''});
// Fly mode keeps the cursor available: right-drag looks, left-click inspects objects.
const joy={x:0,y:0,id:null},look={id:null,x:0,y:0},tb={jump:0,run:0,up:0,down:0};let pinchDist=0;const jEl=$('joy'),kEl=$('knob');
function clearNpcChatInput(){
 // The dialogue releases the existing keyboard keys on open; release the same
 // city's touch ownership as well. Old contacts must lift before moving again.
 for(const k of Object.keys(keys))keys[k]=0;for(const k of Object.keys(tb))tb[k]=0;
 joy.id=null;joy.x=joy.y=0;kEl.style.left=kEl.style.top='35px';look.id=null;pinchDist=0;
 if(RLOOK){RLOOK=false;R.domElement.style.cursor=''}
}
jEl.addEventListener('touchstart',e=>{if(!window.__npcChatOpen)joy.id=e.changedTouches[0].identifier;e.preventDefault()},{passive:false});
const camTouches=e=>[...e.touches].filter(t=>t.identifier!==joy.id&&t.target===R.domElement);
// A pinch only takes ownership of the canvas contacts, never the thumb on the movement stick.
addEventListener('touchmove',e=>{if(window.__npcChatOpen)return;const ct=mode==='explore'&&!P.fp&&pinchDist?camTouches(e):null;const pinching=ct&&ct.length>=2;if(pinching){const a=ct[0],b=ct[1],d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);exploreCamDistance=THREE.MathUtils.clamp(exploreCamDistance+(pinchDist-d)*.025,EXPLORE_CAM_MIN,EXPLORE_CAM_MAX);pinchDist=d}for(const t of e.changedTouches){if(t.identifier===joy.id){const r=jEl.getBoundingClientRect(),j=cityStick(t.clientX-r.left-CITY_WALK.stickSize/2,t.clientY-r.top-CITY_WALK.stickSize/2);joy.x=j.x;joy.y=j.y;kEl.style.left=35+j.x*CITY_WALK.knobTravel+'px';kEl.style.top=35+j.y*CITY_WALK.knobTravel+'px'}
 else if(!pinching&&t.identifier===look.id&&mode!=='orbit'){const d=cityLook(t.clientX-look.x,t.clientY-look.y,'touch'),aimScale=mode==='explore'?(window.__cityWanted?.combat?.lookScale?.()??1):1;yp.yaw+=d.yaw*aimScale;yp.pitch=clampPitch(yp.pitch+d.pitch*aimScale);look.x=t.clientX;look.y=t.clientY}}},{passive:true});
R.domElement.addEventListener('touchstart',e=>{if(window.__npcChatOpen)return;const ct=mode==='explore'&&!P.fp?camTouches(e):[];if(ct.length>=2){const a=ct[0],b=ct[1];pinchDist=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);look.id=null;return}const t=e.changedTouches[0];if(mode!=='orbit'){look.id=t.identifier;look.x=t.clientX;look.y=t.clientY}},{passive:true});
// Native interruptions must release the same tracked fingers as a normal lift.
const endCityTouch=e=>{for(const t of e.changedTouches){if(t.identifier===joy.id){joy.id=null;joy.x=joy.y=0;kEl.style.left=kEl.style.top='35px'}if(t.identifier===look.id)look.id=null}if(camTouches(e).length<2)pinchDist=0};
addEventListener('touchend',endCityTouch);
addEventListener('touchcancel',endCityTouch);
const hold=(id,k)=>{const el=$(id);el.addEventListener('touchstart',e=>{if(!window.__npcChatOpen)tb[k]=1;e.preventDefault()},{passive:false});el.addEventListener('touchend',()=>tb[k]=0);el.addEventListener('touchcancel',()=>tb[k]=0)};['tJump:jump','tRun:run','tUp:up','tDown:down'].forEach(s=>hold(...s.split(':')));
$('tUse').addEventListener('touchstart',e=>{interact();e.preventDefault()},{passive:false});

// ---------- explore: physics, collisions, districts, interaction ----------
function groundAt(x,z,y,previousY=y){let g=0;for(const c of colliders){if(c.mineRock){const h=c.mineRock.heightAt(x,z);if(h!=null&&h<=Math.max(y+.35,previousY+.05)&&h>g)g=h;continue}if(c.h<=y+.35&&c.h>g&&Math.hypot(x-c.x,z-c.z)<c.r)g=c.h}if(window.__deckAt){const dk=window.__deckAt(x,z,y+1.4);if(dk!=null&&dk<=y+1.4&&dk>g)g=dk}if(window.__hwDeck){const hd=window.__hwDeck(x,z);if(hd!=null&&hd<=y+1.4&&hd>g)g=hd}if(window.__apDeck){const ad=window.__apDeck(x,z);if(ad!=null&&ad<=y+1.4&&ad>g)g=ad}return g}
// walkers stay out of the water except on docks and the lake bridge
function wet(x,z){const es=window.__estate;if(!es)return false;if(es.inCityIsland?.(x,z))return true;if(!es.inLake(x,z))return false;if(window.__deckAt&&window.__deckAt(x,z)!=null)return false;return true}
function collide(p){for(const c of colliders){if(c.mineRock){c.mineRock.pushOut(p);continue}if(p.y>=c.h-.05)continue;const dx=p.x-c.x,dz=p.z-c.z,m=c.r+.38;if(Math.abs(dx)>m||Math.abs(dz)>m)continue;const d=Math.hypot(dx,dz);if(d<m){const k=(m-d)/(d||1);p.x+=dx*k;p.z+=dz*k}}if(window.__fightIndex)pushOutOfLayout(window.__fightIndex,p)}
const dirOf=()=>_t.set(-Math.sin(yp.yaw)*Math.cos(yp.pitch),Math.sin(yp.pitch),-Math.cos(yp.yaw)*Math.cos(yp.pitch)).clone();
// ---------- web shooters: Web mode on -> HOLD jump = attach to the best anchor ahead & above and swing; release = let go, keep momentum ----------
const WEB={on:localStorage.bcWeb==='1',a:null,L:0,prev:false,cd:0,mom:new THREE.Vector3(),line:null};
{const g=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);WEB.line=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.9}));WEB.line.frustumCulled=false;WEB.line.visible=false;S.add(WEB.line)}
const webBtn=document.createElement('button');webBtn.id='webBtn';webBtn.textContent='🕸 Web';webBtn.style.cssText='position:fixed;right:12px;bottom:calc(400px + env(safe-area-inset-bottom));z-index:31;display:none;font:700 14px system-ui;padding:9px 13px;border-radius:12px;border:1px solid #ffffff66;background:#0b1220e0;color:#fff';document.body.append(webBtn);
const webSet=v=>{WEB.on=v;localStorage.bcWeb=v?'1':'0';webBtn.style.background=v?'#e8f0ff':'#0b1220e0';webBtn.style.color=v?'#0b1220':'#fff';webBtn.setAttribute('aria-pressed',v);if(!v)webDrop()};webSet(WEB.on);
function toggleWeb(){webSet(!WEB.on);if(WEB.on&&window.__jet?.on)jetBtn.click()}
webBtn.onclick=e=>{e.stopPropagation();toggleWeb()};
addEventListener('keydown',e=>{if(!e.repeat&&e.code==='KeyQ'&&mode==='explore'&&!tlOn()&&!document.activeElement?.matches('input,textarea,select,[contenteditable]'))toggleWeb()});
function webDrop(){if(WEB.a){WEB.mom.set(P.vel.x,0,P.vel.z);P.vel.x=P.vel.z=0}WEB.a=null;WEB.line.visible=false}
function webAnchor(){const f=V3(-Math.sin(yp.yaw),0,-Math.cos(yp.yaw));let best=null,bs=-1e9;for(const c of colliders){if(c.mineRock||!c.r||c.h<P.pos.y+5)continue;const dx=c.x-P.pos.x,dz=c.z-P.pos.z,d=Math.hypot(dx,dz);if(d<4||d>80)continue;const dot=(dx*f.x+dz*f.z)/d;if(dot<.35)continue;
  const y=Math.min(c.h-.5,P.pos.y+28),ax=c.x-dx/d*c.r,az=c.z-dz/d*c.r,dd=Math.hypot(ax-P.pos.x,y-P.pos.y,az-P.pos.z);if(dd>80)continue;if(y<P.pos.y+8)continue;const sc=dot*2-Math.abs(dd-32)/40+(y-P.pos.y)/25;if(sc>bs){bs=sc;best=V3(ax,y,az)}}
  for(const q of railPts()){const dx=q.x-P.pos.x,dz=q.z-P.pos.z,d=Math.hypot(dx,dz);if(d<4||d>80||q.y<P.pos.y+8)continue;const dot=(dx*f.x+dz*f.z)/d;if(dot<.35)continue;const dd=Math.hypot(d,q.y-P.pos.y);if(dd>80)continue;
   const sc=dot*2-Math.abs(dd-32)/40+Math.min(28,q.y-P.pos.y)/25;if(sc>bs){bs=sc;best=q.clone()}}return best}
let RAILS=null;function railPts(){if(RAILS)return RAILS;RAILS=[];for(const n of E.nodes){if(!n.group||n.roofY==null)continue;const top=n.roofY*(n.sy||1),R=n.w*(n.sxz||1)*1.1+.5;for(let y=12;y<Math.min(top,64);y+=9)for(let k=0;k<6;k++){const a=k/6*6.283+y*.37;RAILS.push(V3(n.pos.x+Math.cos(a)*R,y,n.pos.z+Math.sin(a)*R))}}   // mid-height tower-face anchors so street-level swings still have targets
 for(const b of bridges){if(!b.curve||b.minor&&!b.forever)continue;let L=12;try{L=b.curve.getLength()}catch(e){}const n=Math.max(1,Math.round(L/12));for(let i=1;i<n;i++){const v=b.curve.getPoint(i/n);if(v.y>6)RAILS.push(v)}}return RAILS}
const JET={on:false,f:1,thr:false,fly:false,v:new THREE.Vector3()};
const jetBtn=document.createElement('button');jetBtn.id='jetBtn';jetBtn.textContent='🚀 Jet';jetBtn.style.cssText=webBtn.style.cssText.replace('400px','452px');document.body.append(jetBtn);
const jetBar=document.createElement('div');jetBar.style.cssText='position:fixed;right:12px;bottom:calc(504px + env(safe-area-inset-bottom));z-index:31;width:84px;height:7px;border-radius:4px;background:#ffffff22;display:none;overflow:hidden';jetBar.innerHTML='<i style="display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff5a1f,#ffd27a)"></i>';document.body.append(jetBar);
// Phones: tuck optional movement gear out of the world view until asked.
// An already active mode remains a direct, one-touch off/dismount action.
if(MOBILE){const st=document.createElement('style');st.textContent=`#gearBar{position:fixed;right:calc(10px + env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + 128px);display:none;flex-direction:column;gap:8px;z-index:31}
#gearBar.on{display:flex}#gearBar button{position:static!important;min-width:76px;height:44px;padding:0 10px;font:700 14px system-ui;border-radius:12px;border:1px solid #ffffff66;background:#0b1220e0;color:#fff;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#gearBar button.on{background:#ff7a18!important;color:#140600!important;border-color:#ffd2a8}
@media (max-height:520px){#gearBar{flex-direction:row;top:calc(env(safe-area-inset-top) + 58px);right:auto;left:50%;transform:translateX(-50%)}}
#gearBar.travel-compact{width:max-content;max-width:calc(100vw - 24px);align-items:stretch}
#gearBar.travel-compact:not(.travel-open)>button:not(.on):not(#gbTravelOpen),#gearBar.travel-compact.travel-active:not(.travel-open)>#gbTravelOpen{display:none!important}
#gearBar.travel-compact #gbTravelOpen{min-width:72px!important;height:44px!important;padding:0 9px!important;justify-content:center;font-size:13px!important}
#gearBar.travel-compact.on.travel-open{display:grid;grid-template-columns:repeat(2,96px);grid-template-areas:'board toggle' 'jet web';gap:6px}
#gearBar.travel-compact.on.travel-open>button{width:96px!important;min-width:96px!important;height:44px!important;padding:0 9px!important}
#gearBar.travel-compact.travel-open #gbTravelOpen{grid-area:toggle}
#gearBar.travel-compact.travel-open #gbSkate{grid-area:board}
#gearBar.travel-compact.travel-open #webBtn{grid-area:web}
#gearBar.travel-compact.travel-open #jetBtn{grid-area:jet}
@media(max-height:500px) and (orientation:landscape){
 #gearBar.travel-compact.on.travel-open{grid-template-columns:none;grid-template-areas:none;grid-auto-flow:column;grid-auto-columns:82px}
 #gearBar.travel-compact.on.travel-open>button{grid-area:auto!important;width:82px!important;min-width:82px!important;padding:0 6px!important;font-size:12px!important;gap:3px}
 #gearBar.travel-compact.on.travel-open .bc-ico{width:16px;height:16px;margin-right:3px}
}
/* During an active pursuit, keep the transient picker within the original
   96px edge column; the adjacent INFAMOUS readout remains clear. */
body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.on.travel-open{grid-template-columns:repeat(2,44px);grid-template-areas:'board toggle' 'jet web';gap:6px}
body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.on.travel-open>button{width:44px!important;min-width:44px!important;height:44px!important;padding:0 2px!important;justify-content:center;gap:0}
body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.on.travel-open>button:not(#gbTravelOpen){font-size:0!important}
body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.on.travel-open>#gbTravelOpen{width:44px!important;min-width:44px!important;font-size:11px!important}
body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.on.travel-open .bc-ico{width:22px;height:22px;margin:0}
@media(max-height:500px) and (orientation:landscape){
 body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.on.travel-open{grid-template-areas:'toggle board' 'web jet';grid-auto-flow:row}
 body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.travel-open #gbTravelOpen{grid-area:toggle!important}
 body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.travel-open #gbSkate{grid-area:board!important}
 body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.travel-open #webBtn{grid-area:web!important}
 body.touch:has(.bc-wanted-panel[data-active="true"][data-roam="true"]:not([hidden])) #gearBar.travel-compact.travel-open #jetBtn{grid-area:jet!important}
}
#gearBar.travel-compact button:focus-visible{outline:2px solid #ffd2a8;outline-offset:2px}
body.wl-travel #gearBar.travel-compact{display:none!important}`;document.head.append(st);
 const gb=document.createElement('div');gb.id='gearBar';gb.classList.add('travel-compact');
 const opener=document.createElement('button');opener.id='gbTravelOpen';opener.type='button';opener.textContent='Ride ▾';opener.setAttribute('aria-label','Movement gear');opener.setAttribute('aria-expanded','false');opener.setAttribute('aria-controls','gbSkate webBtn jetBtn');
 const sk=document.createElement('button');sk.id='gbSkate';sk.textContent='🛹 Board';sk.setAttribute('aria-label','Skateboard');sk.title='Skateboard';webBtn.setAttribute('aria-label','Web');webBtn.title='Web travel';jetBtn.setAttribute('aria-label','Jetpack');
 sk.onclick=e=>{e.stopPropagation();e.preventDefault();if(JET.on)jetBtn.click();if(WEB.on)webSet(false);window.__skate&&window.__skate.toggle()};
 gb.append(opener,sk,webBtn,jetBtn);document.body.append(gb);
 let expanded=false;const setExpanded=v=>{expanded=!!v;gb.classList.toggle('travel-open',expanded);opener.setAttribute('aria-expanded',String(expanded));opener.textContent=expanded?'Ride ▴':'Ride ▾'};
 const syncGear=()=>{
  const allowed=mode==='explore'&&!(window.__boat&&window.__boat.active)&&!window.__burnTowerOpen&&!window.__wildsTravelLocked?.();
  const blocked=document.body.classList.contains('bcMenuOpen')||document.body.classList.contains('moreOpen')||document.body.classList.contains('uiHudOpen')||document.body.classList.contains('bc-estates-interior')||window.__npcChatOpen;
  gb.classList.toggle('on',allowed);if((!allowed||blocked)&&expanded)setExpanded(false);
  const skating=!!window.__skate?.active,web=WEB.on,jet=JET.on&&!!window.__jetOK;
  sk.classList.toggle('on',skating);sk.setAttribute('aria-pressed',String(skating));webBtn.classList.toggle('on',web);jetBtn.classList.toggle('on',jet);
  gb.classList.toggle('travel-active',skating||web||jet);
 };
 opener.addEventListener('click',e=>{e.stopPropagation();setExpanded(!expanded)});
 // Preserve the original actions/availability; only dismiss the disclosure.
 [sk,webBtn,jetBtn].forEach(b=>b.addEventListener('click',()=>{setExpanded(false);queueMicrotask(syncGear)}));
 // Let outside buttons receive their actual click before layout can reflow.
 // A world/joystick press can dismiss immediately because their hit areas
 // are fixed and cannot jump when the right column shrinks.
 const dismissOutside=e=>{if(expanded&&!gb.contains(e.target))setExpanded(false)};
 addEventListener('click',dismissOutside,{capture:true,passive:true});
 addEventListener('pointerdown',e=>{if(e.target===R.domElement||jEl.contains(e.target))dismissOutside(e)},{capture:true,passive:true});
 gb.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){e.preventDefault();e.stopPropagation();setExpanded(false);opener.focus({preventScroll:true})}});
 syncGear();setInterval(syncGear,250)}

jetBtn.onclick=e=>{if(e)e.stopPropagation();JET.on=!JET.on;if(JET.on&&WEB.on)webSet(false);if(JET.on&&window.__skate&&window.__skate.active)window.__skate.toggle(false);jetBtn.style.background=JET.on?'#7a2a08e0':'#0b1220e0';jetBtn.setAttribute('aria-pressed',JET.on);jetBtn.classList.toggle('on',JET.on)};jetBtn.title='Jetpack: Space up · C/Ctrl down · WASD steer';
const jetVisual=createCityJetpackVisual(THREE),{pack}=jetVisual;avatar.add(pack);
const SMN=40,smG=new THREE.BufferGeometry(),smP=new Float32Array(SMN*3),smV=new Float32Array(SMN*4);smG.setAttribute('position',new THREE.BufferAttribute(smP,3));const smoke=new THREE.Points(smG,createJetSmokeMaterial(THREE));smP.fill(-999);smoke.visible=false;smoke.frustumCulled=false;smoke.userData.estatesKeep=true;S.add(smoke);let smI=0;
function jetStep(dt,mv){const ok=!!window.__jetOK&&mode==='explore'&&!(window.__boat&&window.__boat.active);jetBtn.style.display=ok?'':'none';jetBar.style.display='none';pack.visible=ok&&JET.on;
  if(!ok)JET.on=false;JET.f=1;   // infinite fuel: no drain, no fuel bar
  const up=!!(keys.Space||tb.jump||tb.up),dn=!!(keys.KeyC||keys.ControlLeft||tb.down);
  if(MOBILE){const sh=mode==='fly'||(ok&&JET.on)?'':'none';if($('tUp').style.display!==sh){$('tUp').style.display=sh;$('tDown').style.display=sh}}
  // flying = jet on and airborne (or lifting off); on the ground with the jet on you walk normally until you ascend
  JET.fly=JET.on&&(!P.onGround||up);JET.thr=JET.fly;
  if(JET.fly){const run=keys.ShiftLeft||keys.ShiftRight||tb.run;
   // horizontal: steer toward the stick / WASD direction relative to the camera, responsive accel, quick stop when released (shared JETPACK physics, client/js/player-motion.mjs)
   jetHorizontal(JET.v,dt,mv.x,mv.z,run);
   // vertical: hover by default, ascend / descend while held (gravity is cancelled here, it is applied after this call)
   P.vel.y=jetVertical(P.vel.y,dt,up,dn)+MOTION.gravity*dt;if(P.pos.y>JETPACK.ceiling&&P.vel.y>0)P.vel.y=Math.min(P.vel.y,MOTION.gravity*dt);P.onGround=false;
  }else JET.v.multiplyScalar(Math.pow(.02,dt));
  // Explicit plume references survive static batching; the equipped shell is never animated.
  jetVisual.update(JET.thr,up,dt);smoke.visible=JET.thr;
  if(JET.thr){
   for(let k=0;k<2;k++){const i=smI++%SMN;smP[i*3]=P.pos.x+(Math.random()-.5)*.3;smP[i*3+1]=P.pos.y+.9;smP[i*3+2]=P.pos.z+(Math.random()-.5)*.3;smV[i*4]=(Math.random()-.5);smV[i*4+1]=-2-Math.random()*2;smV[i*4+2]=(Math.random()-.5);smV[i*4+3]=1}}
  for(let i=0;i<SMN;i++){if(smV[i*4+3]<=0)continue;smV[i*4+3]-=dt;smP[i*3]+=smV[i*4]*dt;smP[i*3+1]+=smV[i*4+1]*dt;smP[i*3+2]+=smV[i*4+2]*dt;smV[i*4+1]*=.94;if(smV[i*4+3]<=0)smP[i*3+1]=-999}smG.attributes.position.needsUpdate=true;
  window.__jetThrust=JET.thr;return JET.thr}
window.__jet=JET;window.__modeReset=()=>{if(WEB.on)webSet(false);WEB.mom.set(0,0,0);JET.on=false;JET.thr=false;JET.fly=false;JET.v.set(0,0,0);pack.visible=false;jetVisual.update(false,false);smoke.visible=false;jetBtn.style.background='#0b1220e0';jetBtn.classList.remove('on')};
// The Wilds travel lock (wilds-gate.js): on foot only while in the forest. Blocks Orbit/Fly/Tour (setMode/tour guards), web (Q), jetpack, skateboard; restores web/jet toggles on unlock.
const TL={on:false,web:false,jet:false};window.__wildsTravelLocked=()=>TL.on;
window.__wildsTravelLock=on=>{on=!!on;if(on===TL.on)return TL.on;if(on){if(mode!=='explore')setMode('explore');TL.web=WEB.on;TL.jet=JET.on;if(WEB.on)webSet(false);if(JET.on)jetBtn.click();JET.fly=false;if(window.__skate&&window.__skate.active)window.__skate.toggle(false);TL.on=true}
 else{TL.on=false;if(TL.web&&!WEB.on)webSet(true);if(TL.jet&&!JET.on)jetBtn.click();TL.web=TL.jet=false}document.body.classList.toggle('wl-travel',TL.on);return TL.on};
const _hv=new THREE.Vector3(),_hd=new THREE.Vector3(),_dn=new THREE.Vector3(0,-1,0);
function webPose(dt){
 const look=avatar.userData.nftCharacter||avatar,{arms,defaultAvatar}=look.userData;
 if(!WEB.a){defaultAvatar?.poseWeb?.(null,WEB.hand,_hv,dt);for(const arm of arms)arm.rotation.y=0;return}
 if(!defaultAvatar?.poseWeb?.(WEB.a,WEB.hand,_hv,dt)){
  const arm=arms[WEB.hand===1?1:0];if(arm.userData.elbow)arm.userData.elbow.rotation.x=0;
  const pivot=arm.parent;_hd.copy(WEB.a);pivot.worldToLocal(_hd).sub(arm.position).normalize();
  arm.quaternion.setFromUnitVectors(_dn,_hd);arm.localToWorld(_hv.set(0,-.55,0));
 }
 const la=WEB.line.geometry.attributes.position;la.setXYZ(0,_hv.x,_hv.y,_hv.z);la.setXYZ(1,WEB.a.x,WEB.a.y,WEB.a.z);la.needsUpdate=true;WEB.line.visible=true;
}
function webStep(dt,mv){webBtn.style.display=mode==='explore'&&!(window.__boat&&window.__boat.active)?'':'none';const held=!!(keys.Space||tb.jump),rise=held&&!WEB.prev;WEB.prev=held;WEB.cd=Math.max(0,WEB.cd-dt);
  if(!WEB.on){if(WEB.a)webDrop();return false}
  if(WEB.a&&!held){webDrop();WEB.cd=.4;return false}
  if(!WEB.a&&rise&&WEB.cd<=0){const a=webAnchor();if(!a)return false;WEB.a=a;WEB.hand=WEB.hand?0:1;WEB.L=a.distanceTo(P.pos);const carry=WEB.mom.lengthSq()>.01;
   P.vel.x=carry?WEB.mom.x:(P.vel.x||mv.x);P.vel.z=carry?WEB.mom.z:(P.vel.z||mv.z);WEB.mom.set(0,0,0);
   {const t=a.clone().sub(P.pos).normalize();P.vel.addScaledVector(t,16);P.vel.y=Math.max(P.vel.y,7)}P.onGround=false}
  if(!WEB.a)return false;
  // pendulum: gravity + a little steering + slow reel-in, then the rope constraint removes outward velocity
  P.vel.y-=20*dt;P.vel.x+=mv.x*1.2*dt;P.vel.z+=mv.z*1.2*dt;WEB.L=Math.max(5,WEB.L-10*dt);
  const ox=P.pos.x,oz=P.pos.z;P.pos.addScaledVector(P.vel,dt);if(wet(P.pos.x,P.pos.z)){P.pos.x=ox;P.pos.z=oz;P.vel.x*=-.3;P.vel.z*=-.3}
  const r=P.pos.clone().sub(WEB.a),d=r.length();if(d>WEB.L){r.multiplyScalar(1/d);P.pos.copy(WEB.a).addScaledVector(r,WEB.L);const out=P.vel.dot(r);if(out>0)P.vel.addScaledVector(r,-out)}
  const sp=P.vel.length();if(sp>40)P.vel.multiplyScalar(40/sp);
  if(P.vel.x||P.vel.z)avatar.rotation.y=Math.atan2(-P.vel.x,-P.vel.z);return true}
window.__web={WEB,webSet,webAnchor,railPts};
function canMoonwalk(){
 return mode==='explore'&&P.onGround&&!P.fp&&!WEB.a&&!JET.fly&&!JET.on&&!tlOn()&&
 !window.__estatesIslandLive?.active&&!window.__boat?.active&&!window.__skate?.active&&!window.__burnTowerOpen&&!window.__exploreLock?.()
 ? avatar.rotation.y : null;
}
const moonwalk=installMoonwalk(canMoonwalk,()=>window.__bcToast?.('Moonwalk while standing on a city street.'));
window.__moonwalk=moonwalk;
function starlineCity(){return {getMode:()=>mode,setMode,camera:C,orbit,player:P,avatar,skate:window.__skate,jet:JET,jetButton:jetBtn,ground:(x,z)=>groundAt(x,z,99),clearTransient(){moonwalk.stop();if(WEB.a)webDrop();WEB.mom.set(0,0,0);}};}
window.__starlineArrive=(carry,at)=>applyArrival(carry,at||starlineDestination('burn-city')?.spawn,starlineCity());
const walkShopPrevious=new THREE.Vector3();
function updExplore(dt){const locked=window.__exploreLock?.();
 // Also cover dialogue opens that did not originate from a city input event.
 if(window.__npcChatOpen)clearNpcChatInput();
 if(moonwalk.active&&canMoonwalk()==null)moonwalk.stop();
 if(WEB.a&&(locked||window.__estatesIslandLive?.active||window.__skate?.active||window.__boat?.active)){webDrop();WEB.mom.set(0,0,0)}
 if(locked){window.__traffic?.loaners?.cancel();P.near=null;$('prompt').style.display='none';P.vel.set(0,0,0);me.set(P.pos,avatar.rotation.y,'idle',P.district);return}   // a modal owns the player (The Wilds: warning / encounter / dialogue)
 const run=keys.ShiftLeft||keys.ShiftRight||tb.run,sp=speedFor(run);
 const f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-joy.y,s=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+joy.x;
 const contest=window.__cityWanted;
 if(contest?.active&&!contest.citywide){
  const u=-Math.sin(yp.yaw)*f+Math.cos(yp.yaw)*s,v=-Math.cos(yp.yaw)*f-Math.sin(yp.yaw)*s;
  const ml=Math.min(1,Math.hypot(u,v));
  if(moonwalk.active)moonwalk.stop();if(WEB.a)webDrop();
  contest.drive(dt,u,v);
  if(ml>.05)avatar.rotation.y=turnToward(avatar.rotation.y,Math.atan2(-u,-v),dt);
  P.walk+=dt*ml*MOTION.walkCadence;poseMe(dt,ml,false);
  avatar.position.copy(P.pos);avatar.visible=!P.fp;
  const dir=dirOf(), looking=P.pos.clone().setY(P.pos.y+1.6);
  if(P.fp){C.position.copy(looking);C.lookAt(looking.clone().add(dir));}
  else {C.position.lerp(P.pos.clone().setY(P.pos.y+2.3).addScaledVector(dir,-exploreCamDistance),1-Math.pow(.0005,dt));C.lookAt(looking.addScaledVector(dir,4));}
  P.near=null;$('prompt').style.display='none';$('tUse')?.classList.remove('hot');
  me.set(P.pos,avatar.rotation.y,ml>.05?'walk':'idle',P.district);return;
 }
 const loaner=window.__traffic?.loaners;
 if(loaner?.drive(dt,f,s)){
  P.near=null;const prompt=$('prompt');prompt.style.display='block';prompt.textContent=(MOBILE?'Tap USE · ':'E · ')+loaner.label;
  $('tUse')?.classList.add('hot');me.set(P.pos,avatar.rotation.y,'idle',P.district);return;
 }
 if(window.__estatesIslandLive?.active){
  const island=window.__estatesIslandLive;
  if(island.flightActive){
   // Aircraft motion owns the entire airborne frame. Do not run on-foot gravity,
   // skating/jetpack physics or the walking avatar pose after this update.
   island.tick(dt,f,s,run);
   avatar.position.copy(P.pos);avatar.visible=!P.fp&&!island.flightActive;
   P.near=null;$('prompt').style.display='none';$('tUse')?.classList.remove('hot');
   me.set(P.pos,avatar.rotation.y,'idle',P.district);
   return;
  }
  if(island.interiorActive){
   // Indoor movement is fully owned by the private 3D room controller. Avoid
   // applying city gravity, jetpack jumps and skate physics to a room avatar.
   const ml=Math.min(1,Math.hypot(f,s));
   island.tick(dt,f,s,run);
   P.walk+=Math.max(0,Math.min(dt,.1))*ml*(run?MOTION.runCadence:MOTION.walkCadence);
   poseMe(dt,ml,run);
   avatar.position.copy(P.pos);avatar.visible=!P.fp;
   P.near=null;$('prompt').style.display='none';$('tUse')?.classList.remove('hot');
   me.set(P.pos,avatar.rotation.y,ml>.05?(run?'run':'walk'):'idle',P.district);
   return;
  }
  const board=window.__skate,ml=Math.min(1,Math.hypot(f,s));let desiredDelta=null,boardHeading=null;
  if(board?.active){const oldX=P.pos.x,oldZ=P.pos.z;board.drive(dt,f,s);desiredDelta={x:P.pos.x-oldX,z:P.pos.z-oldZ};P.pos.x=oldX;P.pos.z=oldZ;boardHeading=avatar.rotation.y;}
  else {const fw=new THREE.Vector3(-Math.sin(yp.yaw),0,-Math.cos(yp.yaw)),rt=new THREE.Vector3(-fw.z,0,fw.x),mv=fw.multiplyScalar(f).add(rt.multiplyScalar(s));if(ml>.05)mv.normalize().multiplyScalar(sp*ml);
   if(jetStep(dt,mv))desiredDelta={x:JET.v.x*dt,z:JET.v.z*dt};else if((keys.Space||tb.jump)&&P.onGround){P.vel.y=MOTION.jump;P.onGround=false;}
   P.vel.y-=MOTION.gravity*dt;P.pos.y+=P.vel.y*dt;if(P.pos.y<=0){P.pos.y=0;P.vel.y=0;P.onGround=true;}else P.onGround=false;
  }
  island.tick(dt,f,s,run,desiredDelta);if(boardHeading!==null)avatar.rotation.y=boardHeading;
  else{P.walk+=dt*ml*(run?MOTION.runCadence:MOTION.walkCadence);poseMe(dt,ml,run,!P.onGround);}
  avatar.position.copy(P.pos);avatar.visible=!P.fp;P.near=null;$('prompt').style.display='none';$('tUse')&&$('tUse').classList.remove('hot');me.set(P.pos,avatar.rotation.y,ml>.05?(run?'run':'walk'):'idle',P.district);return;
 }
 if(window.__estatesIslandLive&&window.__estatesIslandLive.tick(dt,f,s,run))return;
 if(window.__skate&&window.__skate.active){window.__skate.drive(dt,f,s);const dir=dirOf();if(P.fp){C.position.copy(P.pos).setY(P.pos.y+1.6);C.lookAt(C.position.clone().add(dir))}else{const want=P.pos.clone().setY(P.pos.y+2.2).addScaledVector(dir,-6.2);want.y=Math.max(want.y,P.pos.y+.8,.6);C.position.lerp(want,1-Math.pow(.0005,dt));C.lookAt(P.pos.clone().setY(P.pos.y+1.3).addScaledVector(dir,4))}P.near=null;$('prompt').style.display='none';me.set(P.pos,avatar.rotation.y,'idle',P.district);return}   // skateboarding rides on top of explore, like the boat
 if(window.__boat&&window.__boat.active){const st=window.__boat.drive(dt,f,s);P.pos.copy(st);P.vel.set(0,0,0);P.onGround=true;avatar.position.copy(st);avatar.rotation.y=window.__boat.cur.h;avatar.visible=true;$('prompt').style.display='none';me.set(P.pos,avatar.rotation.y,'idle',P.district);return}
 const fw=new THREE.Vector3(-Math.sin(yp.yaw),0,-Math.cos(yp.yaw)),rt=new THREE.Vector3(-fw.z,0,fw.x);const mv=fw.multiplyScalar(f).add(rt.multiplyScalar(s));const ml=Math.min(1,mv.length());
 if(moonwalk.active&&(canMoonwalk()==null||ml>.05||keys.Space||tb.jump||keys.KeyE||tb.use))moonwalk.stop();
 if(moonwalk.active){mv.set(Math.sin(moonwalk.yaw),0,Math.cos(moonwalk.yaw)).multiplyScalar(moonwalk.speed);avatar.rotation.y=moonwalk.yaw}
 if(ml>.05){mv.normalize().multiplyScalar(sp*ml);avatar.rotation.y=turnToward(avatar.rotation.y,Math.atan2(-mv.x,-mv.z),dt)}
 walkShopPrevious.copy(P.pos);
 if(!webStep(dt,mv)){ const ox=P.pos.x,oz=P.pos.z,hv=JET.fly?JET.v:mv;P.pos.x+=hv.x*dt;P.pos.z+=hv.z*dt;if(wet(P.pos.x,P.pos.z)){if(moonwalk.active)moonwalk.stop();if(!wet(P.pos.x,oz))P.pos.z=oz;else if(!wet(ox,P.pos.z))P.pos.x=ox;else if(!wet(ox,oz)){P.pos.x=ox;P.pos.z=oz}}if(jetStep(dt,mv)){}else if((keys.Space||tb.jump)&&P.onGround){P.vel.y=MOTION.jump;P.onGround=false}P.vel.y-=MOTION.gravity*dt;P.pos.y+=P.vel.y*dt;if(WEB.mom.lengthSq()>.01){const wx=P.pos.x,wz=P.pos.z;P.pos.x+=WEB.mom.x*dt;P.pos.z+=WEB.mom.z*dt;if(wet(P.pos.x,P.pos.z)){P.pos.x=wx;P.pos.z=wz;WEB.mom.set(0,0,0)}if(P.onGround)WEB.mom.multiplyScalar(Math.pow(.01,dt))}}
 const g=groundAt(P.pos.x,P.pos.z,P.pos.y,walkShopPrevious.y);if(P.pos.y<=g){P.pos.y=g;P.vel.y=0;P.onGround=true}else P.onGround=P.pos.y-g<.05;
 const emX=P.pos.x,emZ=P.pos.z;collide(P.pos);stopAtShopWalls(P.pos,walkShopPrevious,P.vel);if(moonwalk.active&&Math.hypot(P.pos.x-emX,P.pos.z-emZ)>.015)moonwalk.stop(); if(window.__estateInteriorGuard&&window.__estateInteriorGuard(P.pos,P.vel)){P.onGround=true;}
 {const XL=window.__exploreLim||900;P.pos.x=Math.max(-XL,Math.min(XL,P.pos.x));P.pos.z=Math.max(-XL,Math.min(XL,P.pos.z))}if(window.__hwGuard&&window.__hwGuard(P.pos,P.vel)){P.onGround=true}
 P.walk+=dt*ml*(run?MOTION.runCadence:MOTION.walkCadence);const L=avatar.userData;poseMe(dt,Math.min(1,ml)*(P.onGround?1:.25),run,!P.onGround,WEB.a?'Swing':moonwalk.active?'Moonwalk':null);
 avatar.position.copy(P.pos);avatar.position.y+=(moonwalk.active||L.defaultAvatar?.ready?0:Math.abs(Math.sin(P.walk))*.06*ml);/* animated rigs carry their own pelvis bob */avatar.visible=!P.fp;webPose(dt);const dir=dirOf();
 if(P.fp){C.position.copy(P.pos).setY(P.pos.y+1.7);C.lookAt(C.position.clone().add(dir))}
 else{const want=P.pos.clone().setY(P.pos.y+2.3).addScaledVector(dir,-exploreCamDistance);want.y=Math.max(want.y,P.pos.y+.6,.6);const estateCam=window.__estateCameraGuard&&window.__estateCameraGuard(want);const desired=guardShopCamera(P.pos,estateCam||want);mineSurfaceCollider?.mineRock.clipCamera(P.pos,desired);C.position.lerp(desired,1-Math.pow(.0005,dt));guardShopCamera(P.pos,C.position);mineSurfaceCollider?.mineRock.clipCamera(P.pos,C.position);C.lookAt(P.pos.clone().setY(P.pos.y+1.6).addScaledVector(dir,4))}
 let best=null,bd=1e9;E.nodes.forEach(n=>{const d=Math.hypot(P.pos.x-n.pos.x,P.pos.z-n.pos.z);if(d<n.distR&&d<bd){bd=d;best=n}});const dn=best?best.name:'';
 if(dn!==P.district){P.district=dn;if(dn){const b=$('banner');b.innerHTML=`${dn} DISTRICT<small>${fmt(best.tvl)} XRP pool TVL · ${best.pools} pools${best.pro24h!=null?' · 24h '+pct(best.pro24h):''}</small>`;b.style.color='#'+best.col.getHexString();b.style.textShadow='0 0 14px #'+best.col.getHexString();b.style.opacity=1;clearTimeout(P.bt);P.bt=setTimeout(()=>b.style.opacity=0,2800)}}
 P.near=nearestInteract();let loanerPrompt=null;if(loaner&&!P.near?.act){const driveLabel=loaner.label;if(driveLabel){loanerPrompt=driveLabel;P.near={label:driveLabel,act:()=>loaner.use()};}}$('prompt').style.display=P.near?'block':'none';if(P.near)$('prompt').textContent=(MOBILE?'👆 Tap here · ':'E · ')+P.near.label;$('tUse')&&$('tUse').classList.toggle('hot',!!P.near);loaner?.notePrompt?.(loanerPrompt);
 me.set(P.pos,avatar.rotation.y,ml>.05?(run?'run':'walk'):'idle',dn)}
// Ghost warp cutscene (ghost-warp.mjs) holds control via __ghostTransmatActive and walks the body itself.
if(window.__city)window.__city.poseWalk=(dt,amp)=>{P.walk+=dt*amp*MOTION.walkCadence;poseMe(dt,amp,false)};
// Called only from Wallet City's own navigation, not from market refreshes.
if(window.__city)window.__city.jumpWalletDistrict=target=>{
 if(window.__exploreLock?.()||window.__burnTowerOpen||window.__estatesIslandLive?.active||
    window.__boat?.active||window.__fleetShip?.()||window.__wildsTravelLocked?.())return false;
 const skate=window.__skate;
 const dest=districtArrival(target,{colliders,wet,limit:window.__exploreLim||900,
   ground:(x,z)=>groundAt(x,z,0),clearance:mode==='fly'?12:skate?.active?1.35:.85,preferRoad:onRoad,ceiling:JETPACK.ceiling});
 return moveWithinCity(mode,dest,{camera:C,orbit,player:P,avatar,skate,jet:JET,
   clearTransient:()=>{moonwalk.stop();if(WEB.a)webDrop();WEB.mom.set(0,0,0);}});
};
function nearestInteract(){let best=null,bd=10;const p=P.pos;
 E.nodes.forEach(n=>{const d=Math.hypot(p.x-n.pos.x,p.z-n.pos.z)-n.w*1.2;if(d<bd){bd=d;best=!planet&&n.name==='BURN'&&window.__openBurnTowerInterior?{label:'Enter PYRETHEUM',u:{node:n},tower:'burn'}:{label:'Inspect '+tokenName(n)+' tower',u:{node:n}}}});
 bridges.forEach(b=>{if(!b.group.visible)return;const d=Math.hypot(b.term.position.x-p.x,b.term.position.z-p.z);if(d<4&&d<bd+3){bd=d-3;best={label:`Pool terminal ${b.p.a}⇄${b.p.b}`,u:{pool:b.p}}}
  for(let k=0;k<=20;k++){b.curve.getPoint(k/20,_v);const dd=_v.distanceTo(p);if(dd<b.r+3&&dd<bd){bd=dd;best={label:`Bridge ${b.p.a}⇄${b.p.b}`,u:{pool:b.p}}}}});
 for(const f of window.__interactors||[]){const r=f(p);if(r&&r.d<bd){bd=r.d;best=r}}   // other modules (The Wilds) offer things to USE
 for(const f of window.__nearHooks||[]){const ex=f(p,bd);if(ex){best=ex;break}}   // optional modules (aegis.js) offer a closer thing to USE: {label,act}
 return best}
function interact(){if(window.__ghostTransmatActive)return;if(window.__npcChatOpen)return;if(window.__cityWanted?.active&&!window.__cityWanted.citywide)return;if(window.__burnTowerOpen){window.__towerInteract&&window.__towerInteract();return}if(window.__traffic?.loaners?.active){window.__traffic.loaners.use();return}const n=P.near||nearestInteract();if(!n)return;if(n.act){n.act();return}if(n.tower==='burn'&&window.__openBurnTowerInterior){window.__openBurnTowerInterior();return}showInfo(n.u)}   // BURN Tower entrance -> js/tower-interior.js overlay (only once that module has loaded)
let DRONE=null;function updFly(dt){if(!DRONE)DRONE=initDrone(window.__city,{keys,tb,MOBILE});const sp=(keys.ShiftLeft?140:60)*DRONE.speedMul()*dt,dir=dirOf(),rt=new THREE.Vector3(-dir.z,0,dir.x).normalize();const f=(keys.KeyW?1:0)-(keys.KeyS?1:0)-joy.y,s=(keys.KeyD?1:0)-(keys.KeyA?1:0)+joy.x;
 C.position.addScaledVector(dir,f*sp).addScaledVector(rt,s*sp);C.position.y=Math.max(1.5,C.position.y+((keys.Space||tb.up?1:0)-(keys.KeyC||keys.ControlLeft||tb.down?1:0))*sp);C.lookAt(C.position.clone().add(dir));DRONE.update(dt,U.t.value,dir,f,s,colliders)}

// ---------- multiplayer hooks (optional: ?ws=ws://host:8787) ----------
const LEGACY_WS=Q.get('ws')?trustedServer(Q.get('ws').replace(/^ws/i,'http'),null):null;   // same allowlist as ?citysrv= (local pages: any)
if(LEGACY_WS){$('chat').classList.add('on');NET=new NetClient(LEGACY_WS.replace(/^http/,'ws'),me,{
 onPeer:s=>{let g=peers.get(s.id);if(!g){g=avatar.clone();g.visible=true;S.add(g);peers.set(s.id,g)}g.position.set(...s.pos);g.rotation.y=s.rotY},
 onLeave:id=>{const g=peers.get(id);if(g){S.remove(g);peers.delete(id)}},
 onChat:m=>{const d=document.createElement('div');d.textContent=m.name+': '+m.text;$('chatLog').appendChild(d);while($('chatLog').children.length>8)$('chatLog').firstChild.remove()},
 onStatus:s=>$('chatIn').placeholder='multiplayer '+s+' · Enter to chat'})}
$('chatIn').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){if(NET&&e.target.value.trim())NET.chat(e.target.value.trim());e.target.value='';e.target.blur()}});

// ---------- cinematic tour (overview → hub river → BURN → XRPyro inferno → street level → IMM ice → airship → 666 → park) ----------
const V3=(x,y,z)=>new THREE.Vector3(x,y,z),np=(k,s,y)=>V3(N[k].pos.x*s,y,N[k].pos.z*s);
// portrait phones: pull wide shots back so the horizontal spread of the city fits the narrow view
const fitW=(c,t)=>{const a=innerWidth/innerHeight,k=a<1.2?Math.min(2.2,Math.pow(1.45/a,.75)):1;return t.clone().add(c.clone().sub(t).multiplyScalar(k))};
let tourStops=[[fitW(V3(330,200,380),V3(0,40,0)),V3(0,40,0)],[V3(110,40,90),V3(0,70,0)],[V3(60,5,60),V3(0,30,0)],[np('BURN',.55,46),np('BURN',.3,28)],[np('BURN',1.4,34),np('BURN',1,50)],[np('XRPyro',1.35,26),np('XRPyro',1,62)],
 [np('XRPyro',.62,3.5),np('BURN',.8,14)],[np('IMM',1.38,24),np('IMM',1,36)],[V3(0,200,-170),V3(0,168,0)],[np('666',1.5,60),np('666',1,30)],[V3(-70,5,-40),V3(-110,6,-90)],[fitW(V3(330,200,380),V3(0,40,0)),V3(0,40,0)]];
let tourCaps=['Burn City: every tower is a token, every bridge an XRPL AMM pool','The XRP hub: tallest tower = deepest liquidity','Street level: traffic follows real 24h volume','Bridges: blue quiet → red busy · brief pulse on new swaps · gold vein requires ≥15% permanent LP and ≥2,500 XRP equivalent locked','BURN: fire district. Live burns to the blackholed issuer erupt from this tower','XRPyro: the inferno','Scaffold rails = LP that could still be withdrawn','IMM: electric ice district','From above: weather follows market mood (TVL-weighted 24h change)','666 district','Bioluminescent parks','Replay history with the time-lapse slider · Copy link to share any view'];
function tourCap(t){const i=Math.min(tourCaps.length-1,Math.round(t*(tourStops.length-1)));const el=$('tourCap');if(el.dataset.i!=i){el.dataset.i=i;el.classList.remove('show');setTimeout(()=>{el.textContent=tourCaps[i];el.classList.add('show')},450)}}
if(/[?&]debug=1/.test(location.search))window.__tourDbg={get:()=>tour,caps:()=>tourCaps};const TS0=tourStops,TC0=tourCaps;function tourBuild(){tourStops=TS0.slice(0,-1);tourCaps=TC0.slice(0,-1);try{const e=window.__estate,f=window.__fishWorld,bw=window.__boatWorld;
  if(e&&e.lakeC){const L=e.lakeC,d=e.dir||V3(1,0,0);tourStops.push([V3(L.x-d.x*140,70,L.z-d.z*140),V3(L.x,0,L.z)]);tourCaps.push('The lake: fishing and boating · Burn City Estates · Coming soon')}
  if(f&&f.shopPos){const sp=f.shopPos,d=f.dock.dir;tourStops.push([V3(sp.x+d.x*16+d.z*10,9,sp.z+d.z*16-d.x*10),V3(sp.x,2,sp.z)]);tourCaps.push('Fishing dock + Tackle & Bait: free rod & worms, catch ~20 species, sell for lake coins (no real value), upgrade rods/bait')}
  if(bw&&bw.base){const b=bw.base,d=f.dock.dir;tourStops.push([V3(b.x-d.x*16+d.z*12,8,b.z-d.z*16-d.x*12),V3(b.x+d.x*4,0,b.z+d.z*4)]);tourCaps.push('Boat dock: hop in and drive a boat around the lake')}
 for(const h of window.__tourHooks||[]){try{const r=h(V3);if(r){tourStops.push([r[0],r[1]]);tourCaps.push(r[2])}}catch(_){}}   // optional modules add stops (ember-bar-building.mjs)
 }catch(err){}tourStops.push(TS0[TS0.length-1]);tourCaps.push(TC0[TC0.length-1])}
$('tour').onclick=()=>{if(tlOn()||window.__estatesIslandLive?.active)return;tourBuild();setMode('orbit');orbit.enabled=false;mode='tour';tour={cam:new THREE.CatmullRomCurve3(tourStops.map(s=>s[0])),look:new THREE.CatmullRomCurve3(tourStops.map(s=>s[1])),t:0}};

// ---------- picking, labels (screen-space de-cluttering), minimap ----------
const ray=new THREE.Raycaster(),mv2=new THREE.Vector2();
const hit=e=>{if(window.__estatesIslandLive?.active)return null;mv2.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(mv2,C);return ray.intersectObjects(pick.filter(o=>o.parent.visible!==false),false)[0]};
R.domElement.addEventListener('pointermove',e=>{if((mode!=='orbit'&&mode!=='explore'&&mode!=='fly')||e.pointerType==='touch'||RLOOK||document.pointerLockElement)return;const h=hit(e),tip=$('tip');if(h){const u=h.object.userData;tip.style.display='block';tip.style.left=e.clientX+14+'px';tip.style.top=e.clientY+14+'px';
 tip.textContent=u.kind==='ammlock'?(window.__ammLock?window.__ammLock.tip(u):'Black hole'):u.kind==='aegis'?(u.cam?`AEGIS City Watch · ${u.cam.name} · tap for the live feed`:u.label||'AEGIS City Watch'):u.kind==='tackle'?'Tackle & Bait · tap to open':u.kind==='estate'?'Burn City Estates · Coming soon':u.kind==='arena'?`Arena gate · ${u.label} · tap to play (free)`:u.kind==='experience'?`${u.label} · tap to travel`:(u.kind==='ad'||u.ad)?`Sponsored · $${u.ad.ticker}`:u.lot?`Launchpad · ${u.lot.ticker} · ${u.lot.bond_pct!=null?u.lot.bond_pct.toFixed(0)+'% bonded':'bonding'}`:u.node?`${u.kind==='billboard'?'Billboard · ':''}${u.node.name} · ${fmt(u.node.tvl)} XRP TVL`:`${u.kind==='terminal'?'Terminal · ':''}${u.pool.a}⇄${u.pool.b} · ${fmt(u.pool.tvl_xrp)} XRP · ${window.__ammLock?window.__ammLock.lpText(u.pool):u.pool.locked_pct+'% locked'}${u.pool.insider_pct>=50?' ⚑':''}`}else tip.style.display='none'});
// Mark both world contacts of an exploration pinch until each lifts/cancels.
// The last finger may not have moved at all; it still belongs to the pinch,
// not the tap-to-inspect picker.
let downXY=null;const exploreTouchPointers=new Set(),pinchPickPointers=new Set();
R.domElement.addEventListener('pointerdown',e=>{
 downXY=[e.clientX,e.clientY];
 if(e.pointerType==='touch'&&mode==='explore'&&!P.fp){exploreTouchPointers.add(e.pointerId);if(exploreTouchPointers.size>1)for(const id of exploreTouchPointers)pinchPickPointers.add(id)}
});
function releaseExplorePick(e){exploreTouchPointers.delete(e.pointerId);return pinchPickPointers.delete(e.pointerId)}
R.domElement.addEventListener('pointercancel',releaseExplorePick);
R.domElement.addEventListener('pointerup',e=>{if(releaseExplorePick(e)||e.button===2||window.__burnTowerOpen||window.__ghostTransmatActive)return;if((mode!=='orbit'&&!(e.pointerType==='touch'&&(mode==='explore'||mode==='fly'))&&!((mode==='explore'||mode==='fly')&&e.pointerType==='mouse'&&!MOBILE))||!downXY||Math.hypot(e.clientX-downXY[0],e.clientY-downXY[1])>6)return;for(const f of window.__tapHooks||[])if(f(e))return;   // optional modules claim a tap first (Wallet City wallets/routes)
 if(window.__npcChatPick&&window.__npcChatPick(e))return;{const si=pickShip(e.clientX,e.clientY,e.pointerType==='touch');if(si>=0){showTrade(si);return}}const h=hit(e);tapRing(e,!!h);if(h&&h.object.userData.kind==='arena'){try{sessionStorage.bc_ret=JSON.stringify({m:mode,p:[P.pos.x,P.pos.y,P.pos.z],c:[C.position.x,C.position.y,C.position.z],yaw:yp.yaw})}catch(_){}location.href='arena/?mode='+h.object.userData.arena;return}if(h)showInfo(h.object.userData);else{$('info').style.display='none';if(e.pointerType==='touch'&&mode==='explore'&&(window.__missT=(window.__missT||0)+1)<=3)tipToast('Tap a tower, ship, sign or shop to inspect it · pinch to zoom')}});
const _p=new THREE.Vector3();
const cityLabelLayer=$('labels');
function updLabels(){
 const tackle=window.__fishWorld?.shop?.layout;
 const indoors=mode==='explore' && !!tackle && insideShop(tackle,P.pos);
 if(cityLabelLayer.hidden!==indoors)cityLabelLayer.hidden=indoors;
 if(indoors)return; // HTML world labels do not obey walls; suspend only this room's overlay.
 const placed=[],W2=innerWidth,H2=innerHeight;labelEls.sort((a,b)=>b.pri-a.pri).forEach(l=>{if(l.disabled)return;_p.copy(l.pos).project(C);const dist=C.position.distanceTo(l.pos);
 let show=_p.z<1&&Math.abs(_p.x)<1.05&&Math.abs(_p.y)<1.05&&(!l.minor||dist<220)&&dist<1400;
 if(show){const x=(_p.x+1)/2*W2,y=(1-_p.y)/2*H2,w=l.w||(l.w=l.el.offsetWidth||60),h=l.h||(l.h=l.el.offsetHeight||18);const r=[x-w/2-3,y-h-3,x+w/2+3,y+3];
  if(placed.some(q=>!(r[2]<q[0]||r[0]>q[2]||r[3]<q[1]||r[1]>q[3])))show=false;else{placed.push(r);l.el.style.transform=`translate(${x-w/2}px,${y-h}px)`}}
 if(l.vis!==show){l.el.style.display=show?'block':'none';l.vis=show}})}
labelEls.forEach(l=>{l.el.style.left='0';l.el.style.top='0'});
const mm=$('minimap').getContext('2d');
let MMX=null;function mmExtras(){const e=window.__estate;if(!e)return null;if(MMX)return MMX;const P2=(u,v,c=e.lakeC)=>[c.x+e.side.x*u+e.dir.x*v,c.z+e.side.z*u+e.dir.z*v],lake=[];for(let i=0;i<96;i++){const a=i/96*6.2832,r=e.rho(a);lake.push(P2(e.Wd*r*Math.cos(a),e.D*r*Math.sin(a)))}
 const lot=Array.from({length:48},(_,i)=>{const a=i/48*Math.PI*2;return P2(e.cityIsland.islandRadiusX*Math.cos(a),e.cityIsland.islandRadiusZ*Math.sin(a))}),R=Math.max(375,...lake.map(([x,z])=>Math.hypot(x,z)+30));return MMX={lake,lot,R,road:[[e.bridgeStart.x,e.bridgeStart.z],[e.bridgeStart.x+e.dir.x*e.bridgeLength,e.bridgeStart.z+e.dir.z*e.bridgeLength]],lab:[e.lakeC.x,e.lakeC.z]}}
function updMinimap(){const X=mmExtras(),cw=mm.canvas.width,sc=cw/2/(X?X.R:375);mm.clearRect(0,0,cw,cw);mm.save();mm.translate(cw/2,cw/2);
 if(X){const poly=(pts,close)=>{mm.beginPath();pts.forEach(([x,z],i)=>i?mm.lineTo(x*sc,z*sc):mm.moveTo(x*sc,z*sc));if(close)mm.closePath()};
  poly(X.lake,1);mm.fillStyle='rgba(40,140,230,.55)';mm.fill();mm.strokeStyle='#6fe8ff';mm.lineWidth=1;mm.stroke();
  poly(X.road);mm.strokeStyle='rgba(255,220,150,.75)';mm.lineWidth=2;mm.stroke();
  poly(X.lot,1);mm.setLineDash([3,2]);mm.strokeStyle='#ffb060';mm.lineWidth=1;mm.stroke();mm.setLineDash([]);
  mm.fillStyle='#ffd9a8';mm.font=Math.round(cw/26)+'px system-ui';mm.textAlign='center';{const tx='Estates · Coming soon',hw=mm.measureText(tx).width/2+3;mm.fillText(tx,Math.max(-cw/2+hw,Math.min(cw/2-hw,X.lab[0]*sc)),Math.max(-cw/2+12,Math.min(cw/2-6,X.lab[1]*sc+3)))}
  for(const d of (window.__decks||[])){const a=[d.base.x,d.base.z],b=[d.base.x+d.dir.x*d.v1,d.base.z+d.dir.z*d.v1];poly([a,b]);mm.strokeStyle='#d8a060';mm.lineWidth=2.5;mm.stroke()}}
 mm.strokeStyle='rgba(60,200,255,.3)';mm.lineWidth=12*sc;mm.beginPath();mm.arc(0,0,81*sc,0,7);mm.stroke();
 bridges.forEach(b=>{if(!b.group.visible)return;const A=N[b.p.a].pos,B=N[b.p.b].pos;mm.strokeStyle=b.actCol?'#'+b.actCol.getHexString():'#3cf3ff';mm.globalAlpha=.45+.5*b.L;mm.lineWidth=.5+b.share*3;mm.beginPath();mm.moveTo(A.x*sc,A.z*sc);mm.lineTo(B.x*sc,B.z*sc);mm.stroke()});mm.globalAlpha=1;
 E.nodes.forEach(n=>{mm.fillStyle='#'+n.col.getHexString();mm.beginPath();mm.arc(n.pos.x*sc,n.pos.z*sc,n.minor?1.6:2.5+n.w*.22,0,7);mm.fill()});
 peers.forEach(g=>{mm.fillStyle='#ff66c4';mm.fillRect(g.position.x*sc-2,g.position.z*sc-2,4,4)});if(window.__peers&&window.__peers.size){mm.save();mm.shadowColor='#ff66c4';mm.shadowBlur=6;window.__peers.forEach(p=>{const g=p.g.position;mm.fillStyle=p.k?'#ffb020':p.b?'#4ad8ff':'#ff66c4';mm.beginPath();mm.arc(Math.max(-cw/2+4,Math.min(cw/2-4,g.x*sc)),Math.max(-cw/2+4,Math.min(cw/2-4,g.z*sc)),3,0,7);mm.fill()});mm.restore()}
 for(const f of window.__mmHooks||[])try{f(mm,sc,cw)}catch(e){}   // optional modules draw markers (aegis.js beacons)
 const p=mode==='explore'?P.pos:C.position,d=C.getWorldDirection(_p),yaw=mode==='explore'?avatar.rotation.y:Math.atan2(-d.x,-d.z);
 mm.translate(Math.max(-cw/2+8,Math.min(cw/2-8,p.x*sc)),Math.max(-cw/2+8,Math.min(cw/2-8,p.z*sc)));mm.rotate(-yaw);mm.fillStyle='#fff';mm.shadowColor='#7ee0ff';mm.shadowBlur=6;mm.beginPath();mm.moveTo(0,-7);mm.lineTo(4.5,5);mm.lineTo(-4.5,5);mm.fill();mm.restore()}

// ---------- screenshot / deep-link presets (?view=overview|street|burn|imm|hub|explore) ----------
const mid=(a,b,s,y)=>V3((N[a].pos.x+N[b].pos.x)/2*s,y,(N[a].pos.z+N[b].pos.z)/2*s);
const near=(p,d,h,ty)=>{const o=V3(p.x,0,p.z).normalize(),q=V3(-o.z,0,o.x);return[V3(p.x+o.x*d+q.x*d*.55,h,p.z+o.z*d+q.z*d*.55),V3(p.x,ty,p.z)]};
const BX=N['BURN'].pos.clone().add(N['XRPyro'].pos).multiplyScalar(.5);
const VIEWS={overview:[fitW(V3(352,190,297),V3(0,32,0)),V3(0,32,0)],street:[np('BURN',.6,2.6),np('BURN',.95,16)],burn:near(BX,90,58,44),imm:near(N['IMM'].pos,70,55,38),hub:[V3(58,8,62),V3(0,62,0)],fire:(()=>{const p=N['BURN'].pos,h=N['BURN'].top||N['BURN'].h||60;return [V3(p.x-.75*h,h*.62,p.z+.55*h),V3(p.x,h*.62,p.z)]})()};
const VQ0=Q.get('view')||'';const tokV=Object.keys(N).find(k=>k.toLowerCase()===VQ0.toLowerCase());
if(!VIEWS[VQ0]&&tokV){const n=N[tokV];VIEWS[VQ0]=tokV==='XRP'?VIEWS.hub:near(n.pos,50+n.h*1.5,8+n.h*.6,n.h*.62)}
if(Q.get('cam')){const c=Q.get('cam').split(',').map(Number);if(c.length===6&&c.every(isFinite))VIEWS.__cam=[V3(c[0],c[1],c[2]),V3(c[3],c[4],c[5])]}
const VQ=VIEWS.__cam?'__cam':VQ0;if(VIEWS[VQ]){C.position.copy(VIEWS[VQ][0]);orbit.target.copy(VIEWS[VQ][1]);C.lookAt(VIEWS[VQ][1]);setTimeout(()=>{if(mode==='orbit')orbit.target.copy(VIEWS[VQ][1])},50)}
if(/[?&]debug=1/.test(location.search))window.__cam={C,orbit,N};
if(/[?&]debug=1/.test(location.search))window.__cam={C,orbit},window.__dbg=()=>({c:C.position.toArray(),t:orbit.target.toArray(),b:N.BURN.pos.toArray(),y:N.XRPyro.pos.toArray(),i:N.IMM.pos.toArray(),bh:N.BURN.h,bw:N.BURN.w,bt:N.BURN.top,nn:['Budzy','$BTCK','$BWTZ'].filter(k=>N[k]).map(k=>({k,p:N[k].pos.toArray(),h:N[k].h,w:N[k].w,tier:N[k].tier,locked:N[k].lockedShare,marks:N[k].marks}))});
if(Q.get('tod'))$('tod').value=Q.get('tod');

// ---------- live ledger events: burns, big trades, lock ceremonies (pooled FX, queued + rate-limited) ----------
const ease=x=>x<0?0:x>1?1:x*x*(3-2*x),easeOut=x=>1-Math.pow(1-Math.min(1,Math.max(0,x)),3);
const FXW=+(Q.get('fxwarp')||1);const TRADE_MIN=+(Q.get('trade')||localStorage.getItem('bc_trade')||500);
const fxMat=(col)=>new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{c:{value:new THREE.Color(col)},o:{value:0},t:U.t},
 vertexShader:`varying vec3 vn;varying vec3 vp;void main(){vn=normalize(normalMatrix*normal);vp=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform vec3 c;uniform float o,t;varying vec3 vn;varying vec3 vp;void main(){float f=pow(max(0.,1.-abs(vn.z)),1.4);float n=.6+.4*sin(vp.x*5.+t*7.)*sin(vp.y*6.-t*9.);gl_FragColor=vec4(c*(.55+1.2*f)*n,o*(.35+.65*f));}`});
const ringMat=col=>new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
const FXP={balls:[],rings:[],sparks:[],flashes:[]};const fxObjs=[];
for(let i=0;i<2;i++){const m=new THREE.Mesh(new THREE.IcosahedronGeometry(1,2),fxMat(0xff7a1a));m.visible=false;m.frustumCulled=false;S.add(m);FXP.balls.push({m,t:-1});fxObjs.push(m)}
for(let i=0;i<4;i++){const m=new THREE.Mesh(new THREE.RingGeometry(.86,1,64),ringMat(0xffa040));m.rotation.x=-Math.PI/2;m.visible=false;m.frustumCulled=false;S.add(m);FXP.rings.push({m,t:-1});fxObjs.push(m)}
for(let i=0;i<4;i++){const m=new THREE.Sprite(new THREE.SpriteMaterial({map:GT,color:0xbff8ff,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));m.visible=false;S.add(m);FXP.sparks.push({m,t:-1});fxObjs.push(m)}
for(let i=0;i<2;i++){const m=new THREE.Sprite(new THREE.SpriteMaterial({map:GT,color:0x9ffcff,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));m.visible=false;S.add(m);FXP.flashes.push({m,t:-1});fxObjs.push(m)}
const EMB=Math.round(420*Math.max(.3,LV.fx)),embG=new THREE.BufferGeometry(),embP=new Float32Array(EMB*3),embV=new Float32Array(EMB*3);embG.setAttribute('position',new THREE.BufferAttribute(embP,3));
const embM=new THREE.PointsMaterial({map:GT,color:0xffa24a,size:1.6,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});const emb=new THREE.Points(embG,embM);emb.frustumCulled=false;emb.visible=false;S.add(emb);fxObjs.push(emb);let embT=-1;
const fxLight=new THREE.PointLight(0xff7a2a,0,110,1.8);if(TIER!=='low')S.add(fxLight); // pre-created: never changes light count (no shader recompiles)
// Reserved PointLight slots for props that load late (the Blacktide barge on the lake). three.js bakes the light count into every lit
// shader, so a light added after the first frames recompiles the whole city at once (a 15-20 s main-thread freeze in SwiftShader,
// a visible hitch on real GPUs). Late props borrow a slot (window.__city.lightSlots) instead of adding a new light.
const lightSlots=(MOBILE||TIER==='low')?[]:[0,1].map(()=>{const l=new THREE.PointLight(0xffffff,0,1,2);S.add(l);return l});window.__city.lightSlots=lightSlots;
const take=a=>a.find(x=>x.t<0)||a.reduce((o,x)=>x.t>o.t?x:o);
// fireball trail: pooled Points (one per ball), positions = recent ball path
for(const B of FXP.balls){const g=new THREE.BufferGeometry();B.tp=new Float32Array(28*3);g.setAttribute('position',new THREE.BufferAttribute(B.tp,3));
 const al=new Float32Array(28);for(let i=0;i<28;i++)al[i]=1-i/28;g.setAttribute('aA',new THREE.BufferAttribute(al,1));
 B.trail=new THREE.Points(g,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{c:{value:new THREE.Color()},k:{value:0},px:{value:innerHeight}},
  vertexShader:`attribute float aA;uniform float px;varying float vA;void main(){vA=aA;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(px*(1.2+4.*aA)/-mv.z,1.,64.);}`,
  fragmentShader:`uniform vec3 c;uniform float k;varying float vA;void main(){float a=(1.-smoothstep(0.,.5,length(gl_PointCoord-.5)))*vA*k;gl_FragColor=vec4(mix(c,vec3(1.,.95,.8),vA*vA)*a*1.6,a);}`}));
 B.trail.frustumCulled=false;B.trail.visible=false;S.add(B.trail);fxObjs.push(B.trail)}
// fire tornado / pillar for big burns: one pooled open cylinder with a swirling noise-fire shader
const TOR={m:new THREE.Mesh(new THREE.CylinderGeometry(.55,1,1,TIER==='low'?14:28,TIER==='low'?6:16,true).translate(0,.5,0),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
 defines:{OCT:TIER==='low'?2:4},uniforms:{t:U.t,o:{value:0},c:{value:new THREE.Color()},k:{value:new THREE.Color()}},
 vertexShader:`uniform float t;varying vec2 vUv;void main(){vUv=uv;vec3 p=position;float a=t*3.+p.y*4.;p.xz*=1.+.18*sin(a*1.7+p.y*9.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
 fragmentShader:`uniform float t,o;uniform vec3 c,k;varying vec2 vUv;${FNOISE}
 void main(){vec2 q=vec2(vUv.x*6.+vUv.y*3.-t*1.2,vUv.y*4.-t*3.2);float n=fbm(q);float n2=fbm(q*2.3+4.);float b=smoothstep(.35,.85,n+.25*n2)*(1.-smoothstep(.55,1.,vUv.y+.2*n2))*smoothstep(0.,.06,vUv.y);
  vec3 col=mix(c,k,smoothstep(.55,.95,n));gl_FragColor=vec4(col*b*1.8*o,b*o);}`})),t:-1};
TOR.m.visible=false;TOR.m.frustumCulled=false;S.add(TOR.m);fxObjs.push(TOR.m);
const SHAKE={on:Q.get('shake')!=='0'&&localStorage.getItem('bc_shake')!=='0',a:0};window.__shake=v=>{SHAKE.on=!!v;localStorage.setItem('bc_shake',v?'1':'0')};{const el=document.getElementById('shakeOpt');if(el){el.checked=SHAKE.on;el.onchange=e=>window.__shake(e.target.checked)}}
const _hz=new THREE.Vector3();
function burnFX(n,amt,demo){const [oc,cc]=fireCols(n);const big=!!amt&&((n.circ&&amt>=.01*n.circ)||(n.burn_vol&&n.burn_txs&&amt>=10*n.burn_vol/n.burn_txs));
 // the new flame for this burn: permanent for real burns, temporary (25 s) for demo burns so demos never fake the ledger history
 burnMark(n,amt,demo);if(demo)setTimeout(()=>{n.liveBurns=Math.max(0,(n.liveBurns||0)-1);n.liveAmt=(n.liveAmt||[]).filter(x=>!x.demo||U.t.value-x.birth<20);layoutMarks()},25000);
 const mi=n.markIdx&&n.markIdx.length?n.markIdx[n.markIdx.length-1]:[n.pos.x,n.h*.6,n.pos.z,2];const hit=V3(mi[0],mi[1]+mi[3]*.5,mi[2]);
 // sender in the sky: a deterministic direction per tower, high above the city
 const ang=(n.pos.x*.013+n.pos.z*.007)+Math.PI*.75,from=V3(n.pos.x+Math.cos(ang)*140,(n.top||n.h)+150,n.pos.z+Math.sin(ang)*140);
 const b=take(FXP.balls);b.t=0;b.from=from;b.to=hit;b.n=n;b.big=big;b.oc=oc;b.cc=cc;b.hit=false;b.m.material.uniforms.c.value.set(cc);b.m.visible=true;
 b.trail.material.uniforms.c.value.set(oc);b.trail.visible=true;for(let i=0;i<28;i++)b.tp.set([from.x,from.y,from.z],i*3)}
function burnImpact(b){const n=b.n,hit=b.to,hot=new THREE.Color(b.oc);
 [[hit,0,1],[V3(n.pos.x,.6,n.pos.z),.2,1.6]].forEach(([p,d,s])=>{const r=take(FXP.rings);r.t=-d;r.p=p;r.s=s;r.m.material.color.copy(hot);r.m.position.copy(p);r.m.visible=true});
 const f=take(FXP.flashes);f.t=0;f.m.position.copy(hit);f.m.material.color.set(b.cc);f.m.visible=true;f.burn=1;
 for(let i=0;i<EMB;i++){embP[i*3]=hit.x;embP[i*3+1]=hit.y;embP[i*3+2]=hit.z;const a=Math.random()*6.283,u=Math.random()*2-1,s=(8+Math.random()*22)*(b.big?1.5:1),k=Math.sqrt(1-u*u);embV[i*3]=Math.cos(a)*k*s;embV[i*3+1]=Math.abs(u)*s+6;embV[i*3+2]=Math.sin(a)*k*s}
 embM.color.copy(hot);embT=0;emb.visible=true;fxLight.position.copy(hit);fxLight.color.copy(hot);fxLight.userData.t=0;
 haze.enabled=true;haze.userData.t=0;haze.userData.p=hit.clone();
 if(b.big){TOR.t=0;TOR.n=n;TOR.m.position.set(n.pos.x,0,n.pos.z);TOR.m.scale.set(n.w*1.7+3,(n.top||n.h)*1.25+10,n.w*1.7+3);TOR.m.material.uniforms.c.value.copy(hot);TOR.m.material.uniforms.k.value.set(b.cc);TOR.m.visible=true;if(SHAKE.on)SHAKE.a=1.6}
 else if(SHAKE.on)SHAKE.a=Math.max(SHAKE.a,.35)}
function pulseFX(b,xrp){const s=take(FXP.sparks);s.t=0;s.b=b;s.dir=Math.random()<.5;s.k=Math.min(1,Math.log10(xrp/TRADE_MIN+1)/1.3);s.m.visible=true}
function lockFX(b,L){b.lock={from:b.Lv,to:Math.max(b.Lv,L),t:0};const f=take(FXP.flashes);f.t=0;f.burn=0;f.m.material.color.set(0x9ffcff);f.m.position.copy(b.curve.getPoint(.5));f.m.visible=true}
function bridgeLook(b){const L=b.Lv,minor=b.minor;// neon is activity-only again (full intensity for every pool); locked share is shown by the gold Forever Rails layer
 if(b.actCol)b.solid.material.color.copy(b.actCol);else b.solid.material.color.set(0x3cf3ff);b.baseOp=minor?.3:.85;b.core.material.opacity=minor?.4:.95;b.solid.material.opacity=b.baseOp;if(b.flk)b.rail=Math.max(0,(1-L)/Math.max(.001,1-b.L))}
actScore();bridges.forEach(b=>{b.baseOp=b.solid.material.opacity});
try{if(!planet)initAmmLock({THREE,S,bridges,N,U,anim,TIER,MOBILE,pick,onVerifiedPool:refreshAmmGold,getRailValuation:()=>railValuation})}catch(e){console.warn('amm-lock',e)}
// ---------- promoted meme districts (memes-promote-core.mjs): every promoted rail's tubes in TWO merged draws, towers swap to ONE
// instanced impostor draw beyond a per-tier distance. The per-bridge meshes stay (hidden) as the data source: their colours,
// opacities, pulses and activity are copied into a tiny per-bridge texture each frame, so every existing rail behaviour still applies.
{const PB=bridges.filter(b=>b.p.promoted&&b.solid&&b.core),PT=E.nodes.filter(n=>n.promoted&&n.group),ST={bridges:PB.length,towers:PT.length,near:0,draws:0};window.__promoteStats=()=>({...ST,lod:LODD});
 const LODD=Q.get('promotelod')?+Q.get('promotelod'):TIER==='low'?420:TIER==='medium'?650:950;
 if(PB.length){const W=PB.length,data=new Uint8Array(W*3*4),tex=new THREE.DataTexture(data,W,3,THREE.RGBAFormat);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.needsUpdate=true;
  const SEG=TIER==='low'?28:MOBILE?36:48,merged=key=>{const gs=PB.map((b,i)=>{const g=key==='solid'?new THREE.TubeGeometry(b.curve,SEG,b.r,TIER==='low'?5:7):new THREE.TubeGeometry(b.curve,SEG,Math.max(.06,b.r*.28),4);for(const k of Object.keys(g.attributes))if(k!=='position'&&k!=='uv'&&!(GLASS_TUBES&&key==='solid'&&k==='normal'))g.deleteAttribute(k);   // lighter tubes than the per-bridge 64x8 (these rails are long and far from downtown)
g.setAttribute('bi',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i),1));return g});const m=mergeGeometries(gs,false);gs.forEach(g=>g.dispose());return m};
  const VS=`attribute float bi;varying float vB;varying vec2 vU;\n#include <fog_pars_vertex>\nvoid main(){vB=bi;vU=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`;
  const at=row=>`texture2D(tex,vec2((floor(vB+.5)+.5)/${W}.,${(row+.5)/3}))`;
  const solidM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:GLASS_TUBES?THREE.DoubleSide:THREE.FrontSide,blending:GLASS_TUBES?THREE.NormalBlending:THREE.AdditiveBlending,fog:true,uniforms:{...fogU(),tex:{value:tex},ribs:{value:GLASS_RIBS}},vertexShader:GLASS_TUBES?VS.replace('varying vec2 vU;','varying vec2 vU;varying vec3 vN;varying vec3 vV;varying vec3 vW;').replace('vU=uv;','vU=uv;vN=normalize(normalMatrix*normal);vW=(modelMatrix*vec4(position,1.)).xyz;{vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);}'):VS,
   fragmentShader:GLASS_TUBES?`uniform sampler2D tex;uniform float ribs;varying float vB;varying vec2 vU;varying vec3 vN;varying vec3 vV;varying vec3 vW;\n#include <fog_pars_fragment>\n${GLASS_GLSL}\nvoid main(){vec4 s=${at(0)};if(s.a<.004)discard;vec4 g=glassTube(s.rgb,s.a,vN,vV,vU.x,max(2.,length(vW)/6.),ribs,gl_FrontFacing);gl_FragColor=vec4(g.rgb,g.a);\n${TAIL}\n}`:`uniform sampler2D tex;varying float vB;varying vec2 vU;\n#include <fog_pars_fragment>\nvoid main(){vec4 s=${at(0)};if(s.a<.004)discard;gl_FragColor=vec4(s.rgb,s.a*${EMBER_RAIL?'.42':'1.0'});\n${TAIL}\n}`});
  const coreM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,uniforms:{t:U.t,tex:{value:tex}},vertexShader:VS.replace(/\n#include <fog_pars_vertex>\n/,'\n').replace(/\n#include <fog_vertex>\n/,'\n'),
   fragmentShader:`uniform sampler2D tex;uniform float t;varying float vB;varying vec2 vU;void main(){vec4 c=${at(1)};if(c.a<.004)discard;float sp=${at(2)}.r*2.;float s=fract(vU.x*9.-t*sp);float streak=smoothstep(0.,.18,s)*smoothstep(.55,.2,s);gl_FragColor=vec4(c.rgb*(.55+1.1*streak),c.a*(.55+.45*streak)*${EMBER_RAIL?EMBER_RAIL_CORE_GAIN:'1.0'});}`});
  const mS=new THREE.Mesh(merged('solid'),solidM),mC=new THREE.Mesh(merged('core'),coreM);if(GLASS_TUBES)mS.renderOrder=3;mS.userData.noBatch=mC.userData.noBatch=1;mS.name='promoted-rails';mC.name='promoted-rail-cores';S.add(mS,mC);ST.draws+=2;
  PB.forEach(b=>{b.solid.visible=false;b.core.visible=false});   // still picked (raycasts ignore .visible), still animated, just not drawn one by one
  const B=v=>Math.max(0,Math.min(255,Math.round(v*255)));
  anim.push(()=>{for(let i=0;i<W;i++){const b=PB[i],v=b.group.visible,sm=b.solid.material,cm=b.core.material,o0=i*4,o1=(W+i)*4,o2=(2*W+i)*4;
   data[o0]=B(sm.color.r);data[o0+1]=B(sm.color.g);data[o0+2]=B(sm.color.b);data[o0+3]=v?B(sm.opacity):0;
   const cc=cm.uniforms?cm.uniforms.c.value:cm.color;data[o1]=B(cc.r);data[o1+1]=B(cc.g);data[o1+2]=B(cc.b);data[o1+3]=v?B(cm.uniforms?cm.uniforms.op.value:cm.opacity):0;
   data[o2]=B((cm.uniforms?cm.uniforms.sp.value:.5)/2)}tex.needsUpdate=true})}
 // far LOD: hide each promoted tower group past LODD and show it in one instanced impostor draw instead (replay keeps control of its own visibility)
 if(PT.length){const imM=new THREE.ShaderMaterial({fog:true,uniforms:{...fogU()},vertexShader:`varying vec3 vC;varying vec2 vF;varying float vY;\n#include <fog_pars_vertex>\nvoid main(){vC=instanceColor;vY=position.y;vF=vec2(position.x+position.z,position.y)*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
   fragmentShader:`varying vec3 vC;varying vec2 vF;varying float vY;\n#include <fog_pars_fragment>\nvoid main(){vec2 g=fract(vF/vec2(2.4,3.2));float win=step(.2,g.x)*step(g.x,.8)*step(.25,g.y)*step(g.y,.75);vec3 c=vec3(.03,.035,.05)+vC*(.18+.5*win)+vC*smoothstep(.9,1.,vY)*1.2;gl_FragColor=vec4(c,1.);\n${TAIL}\n}`});
  const im=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1).translate(0,.5,0),imM,PT.length);im.frustumCulled=false;im.name='promoted-impostors';
  PT.forEach((n,i)=>im.setColorAt(i,n.col.clone()));S.add(im);ST.draws+=1;const z0=new THREE.Matrix4().makeScale(0,0,0),M=new THREE.Matrix4(),_pv=new THREE.Vector3(),_ps=new THREE.Vector3(),_pq=new THREE.Quaternion();let acc=1;
  anim.push((t,dt)=>{if((acc+=dt||.016)<.35)return;acc=0;let far=0;ST.near=0;for(let i=0;i<PT.length;i++){const n=PT[i];if(n.rp){im.setMatrixAt(i,z0);continue}
   const near=C.position.distanceTo(_pv.set(n.pos.x,Math.min(C.position.y,n.h*.5),n.pos.z))<LODD;if(n.group.visible!==near)n.group.visible=near;
   if(near){ST.near++;im.setMatrixAt(i,z0)}else{far++;const g=n.group.scale,w=n.w0*1.25*g.x;M.compose(_pv.set(n.pos.x,0,n.pos.z),_pq.identity(),_ps.set(w,n.h0*g.y,w));im.setMatrixAt(i,M)}}
   im.visible=far>0;im.instanceMatrix.needsUpdate=true})}}

// Optional physical local-practice entrance. Same validated launcher and return.
if(!planet&&minePortalEnabled(Q)&&EXPERIENCE_REGISTRY.get('ember-mine')?.available){
 try{mineSurfaceCollider=installMineEntrance({THREE,scene:S,site:mineEntranceSite,reservations:mineEntranceReservations,streets,colliders,props:window.__props,estate:ESTATE,isWet:wet,
  canOffer:p=>window.__ready===true&&mode==='explore'&&P.onGround&&window.__cityWanted?.canLeaveForPractice===true&&mineSafeGround(p),
  enter:()=>void EXPERIENCE_REGISTRY.enter('ember-mine').then(result=>{if(!result.ok)window.__bcToast?.(result.error?.message||'Ember Mine entrance unavailable');}),debug:Q.get('debug')==='1'})?.collider??null;}
 catch(e){releaseMineReservations(colliders,mineEntranceReservations);console.warn('Ember Mine entrance optional preview',e);}
}
try { if(!Q.has('nonature')) window.__cityNature=installCityNature({scene:S,nodes:BASE_NODES,onRoad:(x,z,r)=>onRoad(x,z,r)||ESTATE.beach.contains(x,z,r),colliders,tier:TIER}); } catch(e) { console.warn('city nature optional pass',e); }
try { if(!Q.has('nobirds')) {
 let shoreBirdColliders=null;
 const water=waterbirdsEnabled(Q,window.__cityScene)&&ESTATE?{
  frame:{base:ESTATE.bridgeStart,side:ESTATE.side,dir:ESTATE.dir,waterY:S.getObjectByName('estates-city-lake-water')?.position.y},
  U,ready:()=>window.__cityProps?.ready===true,
  isWater:(x,z)=>ESTATE.inLake(x,z),
  isBlocked:(x,z)=>{
   if(!shoreBirdColliders)shoreBirdColliders=colliders.filter(c=>{if(!(c.r>0))return false;const dx=c.x-ESTATE.bridgeStart.x,dz=c.z-ESTATE.bridgeStart.z,u=dx*ESTATE.side.x+dz*ESTATE.side.z,v=dx*ESTATE.dir.x+dz*ESTATE.dir.z;return Math.abs(u)<42+c.r&&v>-2-c.r&&v<38+c.r;});
   return window.__deckAt?.(x,z)!=null||!!window.__cityProps?.partyBarge?.blocksBoat(x,z)||!!window.__cityProps?.chickenWaterfront?.blocksBoat(x,z)||shoreBirdColliders.some(c=>Math.hypot(x-c.x,z-c.z)<c.r+1);
  }
 }:null;
 window.__cityBirds=installCityBirds({scene:S,nodes:BASE_NODES,tier:TIER,anim,waterfront:water});
} } catch(e) {console.warn('city birds optional pass',e)}
{let af=0;anim.push(t=>{if(MOBILE&&(af++%3))return;for(const b of bridges){if(b.act==null||(!b.group.visible&&!(b.p.promoted&&Number.isFinite(b.tradePulseAt))))continue;const k=b.act,sp=.6+4.4*k*k;b.core.material.color.copy(b.actCol).lerp(WHITE_C,RAIL_CORE_WHITE);const base=(b.minor?.3:.35+.65*b.Lv)*(.55+.45*(.5+.5*Math.sin(t*sp+b.r*7)));b.core.material.opacity=Math.min(1,base+.18*railSwapPulse(t,b.tradePulseAt));if(Number.isFinite(b.tradePulseAt)&&t-b.tradePulseAt>=.9)b.tradePulseAt=undefined}})}

function updFX(t,dt){
 FXP.balls.forEach(b=>{if(b.t<0)return;b.t+=dt;const k=b.t/1.5;
  if(k<1){const e=k*k;_hz.lerpVectors(b.from,b.to,e);_hz.y+=Math.sin(Math.PI*k)*30*(1-k);b.m.position.copy(_hz);b.m.scale.setScalar(2.2+(b.big?2:0)+Math.sin(t*40)*.25);b.m.material.uniforms.o.value=1;
   b.tp.copyWithin(3,0,b.tp.length-3);b.tp.set([_hz.x,_hz.y,_hz.z],0);b.trail.geometry.attributes.position.needsUpdate=true;b.trail.material.uniforms.k.value=1;return}
  if(!b.hit){b.hit=true;b.m.visible=false;burnImpact(b)}
  const k2=(b.t-1.5)/.6;b.trail.material.uniforms.k.value=Math.max(0,1-k2);if(k2>=1){b.t=-1;b.trail.visible=false}})
 if(TOR.t>=0){TOR.t+=dt;const k=TOR.t/3.8;if(k>=1){TOR.t=-1;TOR.m.visible=false}else{TOR.m.material.uniforms.o.value=Math.min(1,k*5)*Math.min(1,(1-k)*3);TOR.m.rotation.y+=dt*2.2}}
 if(haze.enabled){const ht=haze.userData.t+=dt;_hz.copy(haze.userData.p).project(C);haze.uniforms.c.value.set(_hz.x*.5+.5,_hz.y*.5+.5);haze.uniforms.t.value=t;haze.uniforms.asp.value=innerWidth/innerHeight;
  haze.uniforms.k.value=_hz.z<1?Math.min(1,ht*6)*Math.max(0,1-ht/1.6):0;if(ht>1.6)haze.enabled=false}
 FXP.rings.forEach(r=>{if(r.t===-1)return;r.t+=dt;if(r.t<0)return;const k=r.t/2.6;if(k>=1){r.t=-1;r.m.visible=false;return}r.m.scale.setScalar((2+70*easeOut(k))*(r.s||1));r.m.material.opacity=.8*(1-k)*(1-k)})
 if(embT>=0){embT+=dt;const k=embT/3.4;if(k>=1){embT=-1;emb.visible=false}else{for(let i=0;i<EMB;i++){embV[i*3+1]-=9*dt;embP[i*3]+=embV[i*3]*dt;embP[i*3+1]+=embV[i*3+1]*dt;embP[i*3+2]+=embV[i*3+2]*dt;embV[i*3]*=.985;embV[i*3+2]*=.985}embG.attributes.position.needsUpdate=true;embM.opacity=(1-k)*.95}}
 if(fxLight.userData.t!=null){const lt=fxLight.userData.t+=dt;fxLight.intensity=lt<.25?lt/.25*260:Math.max(0,260*(1-(lt-.25)/2.4));if(lt>2.7){fxLight.intensity=0;fxLight.userData.t=null}}
 FXP.sparks.forEach(s=>{if(s.t<0)return;s.t+=dt;const k=s.t/2.4;if(k>=1){s.t=-1;s.m.visible=false;return}s.b.curve.getPoint(s.dir?ease(k):1-ease(k),s.m.position);s.m.position.y+=1;s.m.scale.setScalar((12+18*s.k)*(1-.3*k));s.m.material.opacity=Math.sin(Math.PI*k)})
 FXP.flashes.forEach(f=>{if(f.t<0)return;f.t+=dt;const k=f.t/2.2;if(k>=1){f.t=-1;f.m.visible=false;return}f.m.scale.setScalar(f.burn?(10+40*easeOut(k)):(20+90*easeOut(k)));if(k>=.99)f.burn=0;f.m.material.opacity=.85*Math.sin(Math.PI*Math.min(1,k*1.3))*(1-k)})
 bridges.forEach(b=>{if(b.lock){b.lock.t+=dt;const k=ease(b.lock.t/2.6);b.Lv=b.lock.from+(b.lock.to-b.lock.from)*k;bridgeLook(b);if(b.lock.t>=2.6)b.lock=null}
  if(b.pulse>0||b.tl!=null){b.pulse=Math.max(0,b.pulse-dt*.45);b.solid.material.opacity=Math.min(1,b.baseOp*(b.tl??1)+.55*b.pulse)}})}
// ---- event queue: dedupe by tx hash, coalesce burns, rate-limit visuals ----
window.__evq=[];const evQ=window.__evq,seenTx=new Set(),burned={},burnedDemo={};let nextBig=0,nextSmall=0,evCount=0;const sinceStr=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});

const short=h=>h&&!/^(demo|recheck)/.test(h)?`<a href="https://livenet.xrpl.org/transactions/${h}" target="_blank" rel="noopener">tx ${h.slice(0,6)}…</a>`:'';
function pushEvent(e){const key=e.hash&&(e.type==='trade'&&e.pool?e.hash+':'+(e.pool.amm||e.pool.a+e.pool.b):e.hash);if(key&&seenTx.has(key))return;if(key){seenTx.add(key);if(seenTx.size>2000)seenTx.delete(seenTx.values().next().value)}
 if(e.type==='trade'){
  const b=RAIL_PULSE&&bridges.find(x=>x.p.amm===e.pool?.amm);
  if(b&&isFreshRailSwap(e,b.p))b.tradePulseAt=U.t.value;
  spawnShip(e);if(e.xrp<TRADE_MIN&&!(e.arb&&e.xrp>=Math.min(50,TRADE_MIN)))return}
 if(e.type==='burn'){const q=evQ.find(x=>x.type==='burn'&&x.token===e.token&&!!x.demo===!!e.demo);if(q){q.amount+=e.amount;q.n=(q.n||1)+1;return}}
 evQ.push(e);if(evQ.length>8){let i=evQ.findIndex(x=>x.type==='aegis');if(i<0)i=evQ.findIndex(x=>x.type==='trade');evQ.splice(i>=0?i:0,1)}}
// Phones: burn/lock banners ride the compact notification lane instead of a wide banner across the top of the view.
const laneCompact=()=>innerWidth<600||document.body.classList.contains('touch')&&innerWidth<820;
function evBanner(html,col){if(laneCompact()&&!Q.has('shot'))return void toast(html,col,{key:'ev:'+html,ttl:4200});notifyLane.banner({key:html,duration:4200,show:()=>{const b=$('evbanner');b.dataset.src='game';b._gameUntil=performance.now()+4200;b.innerHTML=html;b.style.setProperty('--c',col);b.classList.remove('show');void b.offsetWidth;b.classList.add('show');clearTimeout(b._t);if(!Q.has('shot'))b._t=setTimeout(()=>b.classList.remove('show'),4200)}})}
// All toasts go through the notification lane (client/js/notify-lane.mjs): deduped, rate-limited,
// deferred while a sheet/menu/Xaman flow is open, chat is focused, a touch is steering, or loading.
function toast(html,col,opts={}){return notifyLane({html,color:col||'#3cf3ff',persist:Q.has('shot'),...opts})}
const fmtS=v=>v>=1e12?(v/1e12).toFixed(2)+'T':v>=1e9?(v/1e9).toFixed(2)+'B':v>=1e6?(v/1e6).toFixed(2)+'M':v>=1e3?(v/1e3).toFixed(1)+'k':(+v).toFixed(v<10?2:0);
function updCounter(){const r=Object.entries(burned).map(([k,v])=>`<b>${fmtS(v)}</b> ${escH(k)}`).join(' · '),d=Object.entries(burnedDemo).map(([k,v])=>`${fmtS(v)} ${escH(k)}`).join(' · ');
 $('burnCount').innerHTML=`🔥 Burned live since ${sinceStr}: ${r||'<span class="dim">none yet</span>'}${d?` <span class="dim">· demo: ${d}</span>`:''}`}
function runEvent(e){evCount++;try{window.__onLive&&window.__onLive(e)}catch(x){}const tag=e.demo?' <i class="demo">DEMO</i>':'';
 if(e.type==='burn'){const n=N[e.token];if(!n)return;burnFX(n,e.amount,!!e.demo);(e.demo?burnedDemo:burned)[e.token]=((e.demo?burnedDemo:burned)[e.token]||0)+e.amount;updCounter();
  evBanner(`🔥 ${fmtS(e.amount)} ${escH(e.token)} burned${tag}<small>sent to blackholed issuer${e.n>1?` · ${e.n} txs`:''} · ${tStr(e.when)} · XRPL ledger ${short(e.hash)}</small>`,e.token==='IMM'?'#7ac8ff':'#ff8a2a');ambient(e)}
 else if(e.type==='aegis'){dispatchEvent(new CustomEvent('bc:aegis-news',{detail:{text:e.text,level:e.level==='CRITICAL'?2:e.level==='ELEVATED'?1:0}}))}
 else if(e.type==='trade'){const b=bridges.find(x=>x.p.amm===e.pool.amm||x.p===e.pool);if(!b)return;b.pulseT=U.t.value;b.liveVol=(b.liveVol||0)+(+e.xrp||0);actDirty=1;pulseFX(b,e.xrp);
  const dir=shipDirection(e,b.p),estimated=shipEstimated(e,b.p);
  toast(`<b>${escH(dir===null?b.p.a+' ⇄ '+b.p.b:dir?b.p.a+' → '+b.p.b:b.p.b+' → '+b.p.a)}</b> ${estimated?'≈':''}${fmt(Math.round(e.xrp))} XRP equivalent ${selfPaymentLoop(e)?`<b style="color:${TX_NEON?'#21ff65':'#ffc64a'}">self-payment loop</b>`+(e.hops>1?' · '+e.hops+' pools':''):e.hops>1?'routed swap · '+e.hops+' pools':e.kind==='OfferCreate'?'DEX/AMM fill':'swap'}${estimated?' <i class="est">est.</i>':''}${tag}<br><span class="dim">${tStr(e.when)} · ${short(e.hash)||'XRPL'}</span>`,'#3cf3ff',{priority:'low',key:'swap:'+b.p.a+'/'+b.p.b})}
 else if(e.type==='lock'){const b=bridges.find(x=>x.p.amm===e.pool.amm||x.p===e.pool);if(!b)return;const L=e.pct!=null?e.pct/100:Math.min(1,b.Lv+.15);lockFX(b,L);chime();b.p.locked_pct=Math.max(b.p.locked_pct,L*100);
  evBanner(`🔒 LP LOCKED · ${escH(b.p.a)} ⇄ ${escH(b.p.b)}${tag}<small>${(L*100).toFixed(1)}% of LP tokens now in blackholed wallets · ${e.source==='recheck'?'periodic ledger recheck':'XRPL ledger '+short(e.hash)} · ${tStr(e.when)}</small>`,'#3cf3ff')}}
function ambient(e){if(e&&e.type==='burn')crackle()}
function pumpEvents(t){if(!evQ.length)return;const now=performance.now();let i=evQ.findIndex(e=>e.type!=='trade'&&e.type!=='aegis');if(i<0&&now>=nextBig+2500)i=evQ.findIndex(e=>e.type==='aegis');
 if(i>=0&&now>=nextBig){runEvent(evQ.splice(i,1)[0]);nextBig=now+4800;nextSmall=Math.max(nextSmall,now+900);return}
 const j=evQ.findIndex(e=>e.type==='trade');if(j>=0&&now>=nextSmall){runEvent(evQ.splice(j,1)[0]);nextSmall=now+1400}}
// ---- status dot ----
function setStatus(s,info){const el=$('live');el.className=s;el.querySelector('span').textContent=s==='live'?`Live · ledger ${info.ledger?(+info.ledger).toLocaleString():'…'}`:s==='connecting'?'Connecting to XRPL…':s==='reconnecting'?`Reconnecting${info.inMs?` in ${Math.round(info.inMs/1000)}s`:''}…`:s==='demo'?'Demo events (no live feed)':'Offline';el.title=info.endpoint?`XRPL websocket: ${info.endpoint} (read-only)`:''}
// ---- demo triggers: ?demo=1 (random stream), ?demo=burn|trade|lock|all (one shot each, for previews/tests), ?live=0 disables ws ----
const DEMO=Q.get('demo');let demoN=0;
function demoEvent(kind){const big=bridges.filter(b=>!b.minor).sort((a,b)=>b.p.tvl_xrp-a.p.tvl_xrp);const id='demo-'+(demoN++);
 if(kind==='burn'){const tk=['BURN','BURN','XRPyro','IMM','IMG'][demoN%5];return{type:'burn',token:tk,amount:Math.round(1e6+Math.random()*4e7),hash:id,demo:1,when:new Date()}}
 if(kind==='bigburn'){const tk=Q.get('demoToken')||'BURN',n=N[tk]||N.BURN;return{type:'burn',token:n.name,amount:Math.max(1e9,(n.circ||1e9)*.015),hash:id,demo:1,when:new Date()}}
 if(kind==='trade'){const b=big[demoN%Math.min(10,big.length)];return{type:'trade',pool:b.p,xrp:TRADE_MIN*(1+Math.random()*6),hash:id,demo:1,when:new Date(),kind:Math.random()<.5?'Payment':'OfferCreate',from:demoN%2?b.p.a:b.p.b,to:demoN%2?b.p.b:b.p.a,estimate:!(b.p.a==='XRP'||b.p.b==='XRP')}}
 const cand=big.filter(b=>b.Lv<.6);const b=cand[demoN%Math.max(1,cand.length)]||big[0];return{type:'lock',pool:b.p,pct:Math.min(100,b.Lv*100+20+Math.random()*15),hash:id,demo:1,when:new Date(),source:'demo'}}
if(DEMO){const kinds=DEMO==='1'?null:DEMO==='all'?['burn','trade','lock']:DEMO==='burn'?['burn','bigburn']:DEMO.split(',');
 if(kinds){window.__startDemo=()=>{let d=+(Q.get('demoDelay')||600);kinds.forEach(k=>{setTimeout(()=>pushEvent(demoEvent(k)),d);d+=k==='trade'?300:k==='burn'?+(Q.get('bigDelay')||5000):600})}}
 else{const loop=()=>{const r=Math.random();pushEvent(demoEvent(r<.5?'trade':r<.8?'burn':'lock'));setTimeout(loop,+(Q.get('demoMs')||4000)*(.6+Math.random()*.8))};setTimeout(loop,1500)}}
let feed=null;
// AEGIS live feed (screens, command table, response ops, ticker): optional module, loaded on its own so any failure leaves the city untouched
if(!Q.has('nopyramid'))import('./aegis-pyramid.js').catch(e=>console.warn('aegis pyramid',e));   // AEGIS Pyramid HQ landmark (idle without the feed)
if(!Q.has('noaegis')&&!Q.has('shot'))import('./aegis.js').catch(e=>console.warn('aegis',e));
// The Wilds (forest north of town): js/wilds-gate.js draws only the trailhead gate and lazy-loads the forest (js/wilds.js) when you walk in; ?nowilds turns it off
if(!Q.has('nowilds'))import('./wilds-gate.js').catch(e=>console.warn('wilds',e));
// The Undercroft (stair down to the Ember Crossroads, the Eternal Grind lobby): js/underground-gate.js draws only the entrance; the hub (underground-hub.js) is lazy; ?nounder turns it off
if(!Q.has('nounder'))import('./underground-gate.js').catch(e=>console.warn('undercroft',e));
if(!planet&&Q.get('live')!=='0'&&!Q.has('shot')){import('./live.js').then(({LiveFeed})=>{feed=new LiveFeed(E,{onEvent:pushEvent,onStatus:setStatus,burnTokens:['BURN','IMM','IMG','XRPyro','Budzy','$BTCK','BCHAMP']}).start();window.__feed=feed}).catch(()=>setStatus('offline',{}))}
else setStatus(DEMO?'demo':'offline',{});
// Nearby buildings: every few seconds (or after moving ~25 m) tell the city server which AMM tubes connect to the ~20 token/AMM
// buildings closest to this player; the server unions these across players and relays validated swaps for them ({t:'ammx'}).
// Ships spawn through the same deduped pushEvent path, so a swap seen by both the direct XRPL feed and the relay flies once.
if(GLASS_TUBES&&!planet&&Q.get('live')!=='0'){
 let lastNear='',lastNearAt=0,lastNearPos=null,nearOff=false;
 const meXZ=()=>{if(mode==='explore')return [P.pos.x,P.pos.z];if(mode==='fly'){return [C.position.x,C.position.z]}return [orbit.target.x,orbit.target.z]};
 const reportNear=()=>{if(nearOff||document.hidden||typeof window.__citySend!=='function')return;const [x,z]=meXZ(),now=performance.now();
  if(now-lastNearAt<4000)return;if(lastNearPos&&Math.hypot(x-lastNearPos[0],z-lastNearPos[1])<25&&now-lastNearAt<20000)return;
  const near=nearestBuildings(E.nodes.filter(n=>N[n.name]&&N[n.name].pos).map(n=>({name:n.name,pos:N[n.name].pos})),x,z,20);
  const a=nearbyPoolInterest(E.pools,near.map(n=>n.name)),key=a.slice().sort().join(',');
  lastNearAt=now;lastNearPos=[x,z];lastNear=key;window.__citySend({t:'ammn',a});window.__ammNear={buildings:near.map(n=>n.name),amms:a,at:Date.now()}};
 setInterval(reportNear,2000);
 addEventListener('bc-amm-trades',ev=>{const m=ev.detail;if(!m||!Array.isArray(m.x))return;for(const r of m.x){const b=bridges.find(x=>x.p.amm===r.amm);if(!b||!(r.xrp>0))continue;
   pushEvent({type:'trade',pool:b.p,hash:r.hash,account:r.acct,when:r.t,kind:r.kind,xrp:r.xrp,from:r.from,to:r.to,arb:r.arb,hops:r.hops,relay:1})}});
}
updCounter();

// ---------- Replay: real day-by-day city history (js/replay.js lazily loads history.js) ----------
let RP=null;
window.__BC={E,N,bridges,layoutMarks,orbit,C,$,setMode:m=>setMode(m),minorVisible:()=>$('minor').checked,
 overview:()=>({cam:fitW(V3(352,235,348),V3(0,22,0)),tgt:V3(0,22,0)}),
 replay:async()=>{RP=RP||(await import('./replay.js')).init(window.__BC);return RP}};   // replay(): the shared Replay instance (black-hole dive opens BURN City's past through it)
$('tlOpen').onclick=async()=>{try{RP=RP||(await import('./replay.js')).init(window.__BC);RP.open()}catch(e){console.warn('replay',e)}};
if(Q.get('replay')==='1')setTimeout(()=>$('tlOpen').click(),1500);
function updTL(dt){if(RP)RP.update(dt)}

// ---------- graphics setting + shareable links + data-source labels ----------
// A new wallet or equipment selection is reflected in the live avatar and its presence.
$('playerModel').onclick=()=>void import('./wardrobe-dialog.mjs').then(({openWardrobe})=>openWardrobe()).catch(()=>window.__bcToast?.('Wardrobe unavailable'));
addEventListener('bc-player-model',()=>{setWalkerModel(avatar,getPlayerModel())});
const syncWardrobe=()=>{setWalkerModel(avatar,getPlayerModel());if(login().token)void refreshWardrobe().catch(()=>{})};
addEventListener('bc:wallet-changed',syncWardrobe);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&login().token)void refreshWardrobe().catch(()=>{})});
addEventListener('storage',e=>{if(['bcAcct','bcToken','bc-equipped-character'].includes(e.key))syncWardrobe()});
syncWardrobe();
if(Q.get('aion')!=='0')startSharedNpcLife({server:trustedServer(Q.get('citysrv'),location.hostname==='localhost'||location.hostname==='127.0.0.1'?location.origin:undefined)});
startNpcChat({server:trustedServer(Q.get('citysrv'),location.hostname==='localhost'||location.hostname==='127.0.0.1'?location.origin:undefined)});
mountNpcSuggestions($('npcSuggestionsOpen'),()=>window.__npcLife.records.values(),{getReport:npcIdeasReport});
$('quality').value=TIERS[qPref]?qPref:'auto';$('qInfo').textContent=qPref==='auto'?`auto → ${TIER}`:'';
$('quality').onchange=e=>{localStorage.setItem('bc_quality',e.target.value);$('loader').classList.remove('done');window.__load(.05,'Applying graphics: '+e.target.value);setTimeout(()=>{const u=new URL(location.href);u.searchParams.delete('q');location.replace(u)},250)};
$('copyLink').onclick=()=>{const u=new URL(location.origin+location.pathname),r1=v=>v.toFixed(1);
 if(planet){u.searchParams.set('planetary','1');u.searchParams.set('city',planet.id);}
 if(!planet&&Q.get('cityclarity')==='0')u.searchParams.set('cityclarity','0');
 if(!planet&&!CIVIC_GROUND)u.searchParams.set('civicground','0');
 if(GLASS_TUBES&&!RAIL_GLOW)u.searchParams.set('railglow','0');
 if(Q.get('railpulse')==='0')u.searchParams.set('railpulse','0');
 for(const profile of MAUSOLEUM_PROFILES_ACTIVE)u.searchParams.set(profile.flag,'1');
 if(mode==='explore'){u.searchParams.set('mode','explore');u.searchParams.set('pos',[P.pos.x,P.pos.z,yp.yaw].map(r1).join(','))}
 else{const tg=orbit.target;u.searchParams.set('cam',[C.position.x,C.position.y,C.position.z,tg.x,tg.y,tg.z].map(r1).join(','));if(mode==='fly')u.searchParams.set('mode','fly')}
 if(EMBER_VISTA){u.searchParams.set('embervista','1');if(!EMBER_RAIL)u.searchParams.set('emberrails','0');if(!EMBER_ARCHITECTURE)u.searchParams.set('emberarchitecture','0');if(!EMBER_FIRE)u.searchParams.set('emberfire','0');if(EMBER_CROWN)u.searchParams.set('embercrown','1');}if(wMode!=='auto')u.searchParams.set('weather',wMode);if(+$('tod').value>0)u.searchParams.set('tod',$('tod').value);
 const s=u.toString();const ok=()=>toast(`🔗 Link copied<br><span class="dim">${s.length>70?s.slice(0,70)+'…':s}</span>`,'#9ffcff');
 (navigator.clipboard?navigator.clipboard.writeText(s).then(ok,()=>prompt('Copy this link',s)):prompt('Copy this link',s))};
{const renderSrc=()=>{if(planet){$('src').textContent='CoinGecko / GeckoTerminal · Observed pools and global market caps · '+(E.partial?'Partial coverage · ':'')+new Date(E.ts).toLocaleString();return}const d=new Date(E.ts.replace(' ','T')+(E.ts.endsWith('Z')?'':'Z'));const ds=isNaN(d)?E.ts:d.toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
 $('src').innerHTML=`${window.__tokenLogos?'Token logos: issuers\u2019 xrp-ledger.toml · <a href="https://xrplmeta.org" target="_blank" rel="noopener">XRPLMeta</a> · <a href="https://bithomp.com" target="_blank" rel="noopener">Bithomp</a><br>':''}Pools, TVL &amp; LP locks: ${E.live?'live from the XRP Ledger · updated':'XRPL ledger snapshot'} <b>${ds}</b>${E.ledger?' · ledger '+(+E.ledger).toLocaleString():''}<br>Prices, 24h change &amp; volume: <a href="https://xrplmeta.org" target="_blank" rel="noopener">XRPLMeta</a> · 1h change &amp; traders: <a href="https://xrpl.to" target="_blank" rel="noopener">Data by xrpl.to</a><br>Live events: XRPL websocket · <i class="est">est.</i> = estimated (non-XRP pools valued at market price) · big trade ≥ ${fmt(TRADE_MIN)} XRP`};renderSrc();
// live values: server re-reads every pool on each validated ledger tx; refresh numbers in place (cards, totals, sources)
let lv=0;const poll=async()=>{if(planet||document.hidden)return;try{const r=await fetch('/api/eco/live',{cache:'no-cache'});if(!r.ok)return;const L=await r.json();if(!L||L.v===lv)return;const first=!lv;lv=L.v;
 if(first&&Array.isArray(L.recent)){const now=Date.now(),rec=L.recent.filter(r=>now-r.t<30*60e3).slice(-60);rec.forEach((r,j)=>{const key=r.hash+':'+r.amm;if(seenTx.has(key))return;seenTx.add(key);setTimeout(()=>spawnShip({type:'trade',replay:1,pool:(bridges.find(x=>x.p.amm===r.amm)||{p:{amm:r.amm}}).p,hash:r.hash,account:r.acct,when:r.t,kind:r.kind,xrp:r.xrp,from:r.from,to:r.to,arb:r.arb,hops:r.hops}),j*(15000/Math.max(1,rec.length)))})}
 E.ts=L.ts;E.ledger=L.ledger;E.live=true;for(const [k,o] of Object.entries(L.nodes||{})){const n=N[k];if(!n)continue;Object.assign(n,o);n.mc=mcOf(n)}
 reshapeTowers();
 for(const p of E.pools){const o=p.amm&&L.pools&&L.pools[p.amm];if(o)Object.assign(p,o)}
 railValuation=railValuationSnapshot(L);window.__ammLock?.refreshPools();
 renderTot();renderSrc();const u=window.__infoU,el=$('info');if(u&&el&&el.style.display==='block'&&(u.node||u.pool)&&!u.lot){const st=el.scrollTop;showInfo(u);el.scrollTop=st}}catch(e){}};
setInterval(poll,15e3);setTimeout(poll,3e3);document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})}

// ---------- main loop ----------
const clk=new THREE.Clock();let fpsN=0,fpsT0=performance.now(),fpsA=60,lowT=0,lastHud=-1,fr=0;
// Optional input-to-next-frame sampling is only enabled with ?perf=1; this measures browser scheduling, not GPU/display presentation.
let perfPendingInputAt=0;const perfInputSamples=[];
if(Q.has('perf')){const markInput=()=>{perfPendingInputAt=performance.now()};for(const ev of ['pointerdown','pointermove','pointerup','keydown','keyup','wheel','touchstart'])addEventListener(ev,markInput,{passive:true});}
// ---- ?perf=1 : honest on-device numbers (fps, frame time, draw calls, triangles, GPU memory objects, JS heap, tier) ----
const PERF=Q.has('perf')?(()=>{const el=document.createElement('div');el.id='perfHud';el.style.cssText='position:fixed;right:6px;top:calc(env(safe-area-inset-top) + 56px);z-index:60;font:11px/1.35 ui-monospace,Menlo,monospace;color:#ffd2a8;background:rgba(8,6,10,.78);border:1px solid #ff7a1855;border-radius:8px;padding:6px 8px;pointer-events:none;white-space:pre';document.body.appendChild(el);
 const ft=[];let acc=0,n=0,last=0;window.__perf={};return raw=>{ft.push(raw*1000);if(ft.length>240)ft.shift();acc+=raw;n++;if(acc<.5)return;
 const s=[...ft].sort((a,b)=>a-b),avg=ft.reduce((a,b)=>a+b,0)/ft.length,p95=s[Math.floor(s.length*.95)]||0;
 const ins=[...perfInputSamples].sort((a,b)=>a-b),inputP95=ins[Math.floor(ins.length*.95)]||0,i=R.info,m=performance.memory;
 const o={fps:+(n/acc).toFixed(1),ms:+avg.toFixed(1),p95:+p95.toFixed(1),inputP95:+inputP95.toFixed(1),inputSamples:ins.length,calls:i.render.calls,tris:i.render.triangles,geo:i.memory.geometries,tex:i.memory.textures,heapMB:m?Math.round(m.usedJSHeapSize/1048576):null,tier:TIER,pr:+R.getPixelRatio().toFixed(2),res:innerWidth+'x'+innerHeight,tower:!!window.__burnTowerOpen};
 window.__perf=o;el.textContent=`${o.fps} fps  ${o.ms} ms (frame p95 ${o.p95})\ninput→frame p95 ${o.inputP95} ms (${o.inputSamples} samples)\ncalls ${o.calls}  tris ${(o.tris/1000).toFixed(0)}k\ngeo ${o.geo}  tex ${o.tex}${o.heapMB!=null?'  heap '+o.heapMB+'MB':''}\n${o.tier} · pr ${o.pr} · ${o.res}${o.tower?' · tower':''}`;acc=0;n=0}})():null;
const privateCityLayer=createPrivateCityLayer({pass:comp.passes[0],mainScene:S,mainCamera:C,depthOfField:bokeh,
 blocked:()=>!!(window.__burnTowerOpen||window.__estatesIslandLive?.active||window.__boat?.active||tlOn()),
 clearInput:()=>{for(const k of Object.keys(keys))keys[k]=0;}});
window.__city.privateLayer=privateCityLayer;
function frame(){requestAnimationFrame(frame);
 if(window.__burnTowerOpen&&document.getElementById('towerGolf')?.open){clk.getDelta();return}
 if(!privateCityLayer.active&&chickenRunActive()){
   if(renderChickenRun(R,Math.min(.12,clk.getDelta())))return;
 }
 if(privateCityLayer.active){
   const elapsed=Math.min(.05,clk.getDelta());
   if(privateCityLayer.tick(elapsed,clk.elapsedTime)){R.info.reset();applyCityClarity();comp.render();return;}
 }if(perfPendingInputAt){perfInputSamples.push(Math.max(0,performance.now()-perfPendingInputAt));if(perfInputSamples.length>240)perfInputSamples.shift();perfPendingInputAt=0}R.info.reset();const _rd=clk.getDelta();clk.__raw=Math.min(_rd,.25);const TW=window.__timeWarp>1?Math.min(8,window.__timeWarp):1;if(TW>1)clk.__tw=(clk.__tw||0)+Math.min(_rd,.05)*(TW-1);const dt=Math.min(_rd,.05),t=clk.elapsedTime+(clk.__tw||0);   // TW: black-hole time dilation (blackhole-dive.mjs) runs the outside world's clock faster; the player's own dt stays real.
 U.t.value=t;fr++;
 if($('todCycle').checked)$('tod').value=(.5-.5*Math.cos(t*.02)).toFixed(3);const day=+$('tod').value;U.day.value=day;
 if(wMode==='cycle'){const seq=['clear','fog','rain','storm'];wTarget=W[seq[Math.floor(t/30)%4]]}
 for(const k in wCur)wCur[k]+=(wTarget[k]-wCur[k])*Math.min(1,dt*wRate);SKY(dt,t,wCur,+$('tod').value);
 S.fog.density=wCur.fog*.8*(1-day*.6)*Math.min(1,480/Math.max(1,C.position.length()));{const dk=1-.6*wCur.storm;S.fog.color.setRGB((.032+day*.33)*dk,(.034+day*.40)*dk,(.075+day*.52)*dk)}U.wet.value=wCur.wet;U.storm.value=wCur.storm;U.emberVista.value=EMBER_VISTA?emberVistaStrength(day,wCur.storm):0;rain.uniforms.amt.value=Math.min(1,wCur.rain);rain.uniforms.cam.value.copy(C.position);banks(wCur.banks,t);
 hemi.intensity=(.55+day*1.4)*(1-.45*wCur.storm);amb.intensity=.35+day*.6;R.toneMappingExposure=1.05+day*.05;stars.material.__op.value=Math.pow(Math.max(0,1-day/.45),1.5)*(1-wCur.storm*.9)*(1-wCur.fog*.5);placeSky(day,wCur.storm);
 if(vistaColors){const k=U.emberVista.value;const pal=vistaColors;
  // Warm distant haze and a low warm key over cool blue shadows. Existing fog density stays authoritative.
  const dk=1-.6*wCur.storm;S.fog.color.setRGB((.032+day*.33+.055*k)*dk,(.034+day*.40-.02*k)*dk,(.075+day*.52-.075*k)*dk);
  hemi.color.copy(pal.sky0).lerp(pal.sky,k*.72);hemi.groundColor.copy(pal.ground0).lerp(pal.ground,k*.72);
  amb.color.copy(pal.ambient0).lerp(pal.ambient,k*.7);
  moonL.color.copy(pal.moon0).lerp(pal.sun,k);moonL.intensity=.35+.7*k;
  moonL.position.multiplyScalar(1-k).addScaledVector(U.sunD.value,500*k);
 }bloom.strength=(.7-day*.35+wCur.wet*.08)*bloomStrengthScale;
 if(wCur.storm>.5){nextBolt-=dt;if(nextBolt<0){lightning();nextBolt=3+Math.random()*7}}
 if(boltT>0){boltT-=dt;U.flash.value=Math.max(0,boltT*3.3)*(Math.random()<.7?1:.3);flashL.intensity=U.flash.value*3;bolt.material.opacity=Math.min(1,boltT*5)}else{bolt.visible=false;U.flash.value=0;flashL.intensity=0}
 if(aud.rg)aud.rg.gain.value=Math.min(1,wCur.rain)*.35;
 if(shoot.t<0&&day<.5&&Math.random()<dt*.08){shoot.t=0;shoot.a=V3((Math.random()-.5)*3000,900+Math.random()*500,-1500-Math.random()*800);shoot.d=V3(-Math.random()-.5,-.35,Math.random()*.4).normalize()}
 if(shoot.t>=0){shoot.t+=dt;const a=shoot.a.clone().addScaledVector(shoot.d,shoot.t*1400);shoot.line.geometry.setFromPoints([a,a.clone().addScaledVector(shoot.d,-160)]);shoot.line.material.opacity=Math.max(0,1-shoot.t);if(shoot.t>1){shoot.t=-1;shoot.line.material.opacity=0}}
 const _cp=!!window.__cityPaused;if(!_cp){anim.forEach(f=>f(t,dt))}updFX(t,dt*FXW*TW);pumpEvents(t);if(!_cp){updTL(dt);search.forEach(f=>f(t));updCars(Math.min(.1,dt*TW));updGround(Math.min(.1,dt*TW));steam(dt);drones(t);freighter(t)}   // __cityPaused: The Wilds deep area (city hidden) skips the city's per-frame work
 if(DRONE)DRONE.show(mode==='fly'&&!window.__ghostTransmatActive);
 if(window.__burnTowerOpen&&window.__towerFrame){window.__towerFrame(dt,t);me.set(P.pos,avatar.rotation.y,'idle',P.district)}   // inside PYRETHEUM: the interior drives the camera from the same input; the avatar waits at the door
 else if(window.__ghostTransmatActive){}
 else if(mode==='explore')updExplore(dt);else if(mode==='fly')updFly(dt);
 else if(mode==='tour'&&tour){tour.t=Math.min(1,tour.t+dt/80);C.position.copy(tour.cam.getPoint(tour.t));C.lookAt(tour.look.getPoint(tour.t));tourCap(tour.t);if(tour.t>=1){setMode('orbit');$('tourCap').classList.remove('show')}}
 else if(!window.__universeRailActive?.()){orbit.autoRotate=!Q.has('shot')&&$('info').style.display!=='block';orbit.update()}
 let _sh=null;if(SHAKE.a>.01){SHAKE.a*=Math.exp(-dt*3);_sh=V3((Math.random()-.5),(Math.random()-.5),(Math.random()-.5)).multiplyScalar(SHAKE.a);C.position.add(_sh)}
 if(bokeh.enabled)bokeh.uniforms.focus.value=mode==='explore'?6.5:C.position.distanceTo(orbit.target);
 if(window.__preRender)for(const f of window.__preRender)f(dt,t);   // late per-frame hooks (fog/camera tweaks) right before the frame is drawn
 applyCityClarity(day);
 // A fully raised scoped view needs an unobstructed lens. Suppress only
 // the local cosmetic body/held prop for this draw, restore immediately;
 // never affect the walking/peer state, camera pose, pets or other actors.
 const scopedLocal=window.__cityWanted?.scopedRenderObjects?.();
 if(scopedLocal){for(const o of scopedLocal)o.visible=false;
  try{comp.render()}finally{for(const o of scopedLocal)o.visible=true}
 }else comp.render();
 if(_sh)C.position.sub(_sh);if(PERF)PERF(_rd);   // while PYRETHEUM is open its scene/camera are swapped into this same composer (one renderer, one loop)
if(!_cp){updLabels();if(t-lastHud>.25){updMinimap();lastHud=t}}
 {const now=performance.now();fpsN++;if(now-fpsT0>=1000){fpsA=fpsN*1000/(now-fpsT0);fpsN=0;fpsT0=now;window.__info={calls:R.info.render.calls,tris:R.info.render.triangles,geo:R.info.memory.geometries,tex:R.info.memory.textures,progs:R.info.programs.length}}}if(fr%15===0)$('fps').textContent=Math.round(fpsA)+' fps'+(MOBILE?' · mobile':'')+(AQ.on&&PR<AQ.max-.01?' · res '+Math.round(PR/AQ.max*100)+'%':'')+(AQ.bloomOff?' · glow off':'');window.__fps=fpsA;
 adapt(dt,t)}
// ---------- adaptive quality: watch smoothed frame time; step render resolution (then bloom) down when the device struggles, back up when it has headroom ----------
// Manual quality choices keep only the old emergency floor; 'auto' adapts both ways and remembers the last level per device.
const AQ={on:(qPref==='auto'||MOBILE)&&!Q.has('shot')&&!Q.has('noadapt'),ft:1/60,down:0,up:0,cool:4,max:Math.min(devicePixelRatio,LV.pr),bloomOff:false};
{const saved=+localStorage.getItem('bc_pr_'+TIER);if(AQ.on&&saved>=.6&&saved<PR){PR=saved;R.setPixelRatio(PR);comp.setPixelRatio(PR)}}
function setPR(v){v=Math.round(v*100)/100;if(v===PR)return;PR=v;R.setPixelRatio(PR);comp.setPixelRatio(PR);if(AQ.on)try{localStorage.setItem('bc_pr_'+TIER,PR)}catch(e){}}
function adapt(dt,t){if(t<5||document.hidden)return;const raw=clk.__raw||dt;AQ.ft+=(raw-AQ.ft)*Math.min(.5,raw*3);const fps=1/AQ.ft;AQ.cool-=raw;window.__aq={pr:PR,fps:Math.round(fps),bloom:!AQ.bloomOff};
 if(!AQ.on){if(fpsA<28){lowT+=dt;if(lowT>3&&PR>.8){setPR(Math.max(.75,PR-.25));lowT=0}}else lowT=0;return}
 const lowFps=MOBILE?40:48,okFps=MOBILE?55:58;
 if(fps<lowFps){AQ.down+=raw;AQ.up=0}else if(fps>okFps){AQ.up+=raw;AQ.down=0}else{AQ.down=Math.max(0,AQ.down-raw);AQ.up=Math.max(0,AQ.up-raw)}
 if(AQ.cool>0)return;
 if(AQ.down>1.5){AQ.down=0;AQ.cool=2.5;if(PR>.6)setPR(Math.max(.6,PR-.15));else if(!AQ.bloomOff&&fps<30){AQ.bloomOff=true;bloom.enabled=false}}
 else if(AQ.up>8){AQ.up=0;AQ.cool=4;if(AQ.bloomOff){AQ.bloomOff=false;bloom.enabled=true}else if(PR<AQ.max)setPR(Math.min(AQ.max,PR+.1))}}
setMode('orbit');
if(VQ==='explore'){setMode('explore');P.pos.copy(np('BURN',.66,0));yp.yaw=Math.atan2(-(N.BURN.pos.x-P.pos.x),-(N.BURN.pos.z-P.pos.z));yp.pitch=.05;C.position.copy(P.pos).add(V3(0,3,0))}
if(Q.get('mode')==='fly')setMode('fly');
// back from the arena (Zombies / Light Cycles): restore the view the player left in, not the Orbit default (phones in landscape have no mode dock in Orbit)
let restoredCityView=false,restoredGolfView=false;
{let rt=null,golfPose=null;const golfReturn=Q.has('golfReturn'),golfBack=hasGolfHistoryMarker(history.state);
 try{rt=JSON.parse(sessionStorage.bc_ret||'null');delete sessionStorage.bc_ret}catch(_){}
 try{golfPose=takeGolfCityReturn(sessionStorage,Q,planet?.id??'xrpl');
  if(golfBack&&!golfReturn)golfPose=takeGolfHistoryReturn(sessionStorage,location.href,history.state,planet?.id??'xrpl',performance.getEntriesByType('navigation')[0]?.type==='back_forward')?.pose??null;
 }catch(_){}
 // A failed/mismatched golf return must never fall through to another game's
 // stale ticket (e.g. a Solana pose applied to a disabled-planet BURN fallback).
 if(golfReturn||golfBack)rt=golfPose;
 if(rt&&!Q.has('mode')&&!VIEWS[VQ]&&(rt.m==='explore'||rt.m==='fly')&&!tlOn()){restoredCityView=true;restoredGolfView=golfReturn||golfBack;const ok=a=>Array.isArray(a)&&a.length===3&&a.every(isFinite);setMode(rt.m);
  if(rt.m==='explore'&&ok(rt.p)){P.pos.set(rt.p[0],groundAt(rt.p[0],rt.p[2],rt.p[1]+2),rt.p[2]);P.vel.set(0,0,0);P.spawned=1}else if(rt.m==='fly'&&ok(rt.c))C.position.set(rt.c[0],rt.c[1],rt.c[2]);
  if(isFinite(rt.yaw)){yp.yaw=rt.yaw;if(rt.m==='explore')avatar.rotation.y=rt.yaw}
  if(restoredGolfView){P.onGround=true;P.fp=false;avatar.visible=true;
   if(Number.isFinite(rt.pitch))yp.pitch=rt.pitch;
   if(Number.isFinite(rt.zoom))exploreCamDistance=rt.zoom;
   C.position.set(...rt.c);
  }}
 if(golfReturn||golfBack){const clean=new URL(location.href);clean.searchParams.delete('golfReturn');history.replaceState(clearGolfHistoryMarker(history.state),'',clean.href)}
}
addEventListener('pageshow',event=>{
 if(!event.persisted||!hasGolfHistoryMarker(history.state))return;
 let target=null;try{target=resumeCachedGolfOrigin(sessionStorage,location.href,history.state,planet?.id??'xrpl')}catch(_){}
 history.replaceState(clearGolfHistoryMarker(history.state),'',location.href);
 if(target)location.replace(target);
});
if(Q.get('mode')==='explore'&&VQ!=='explore'){setMode('explore');const p=(Q.get('pos')||'').split(',').map(Number);if(p.length===3&&p.every(isFinite)){P.pos.set(p[0],groundAt(p[0],p[1],99),p[1]);yp.yaw=p[2]}else{P.pos.copy(np('BURN',.66,0))}C.position.copy(P.pos).add(V3(0,3,0))}
// A mine return is opt-in, one use and finite. Do not use an arbitrary URL pose.
if(!planet&&Q.has('mineReturn')){
 let rt=null;try{rt=takeCityTrip(sessionStorage,location.search);}catch(_){}
 if(rt){
  const candidate=new THREE.Vector3(...rt.pos);
  if(mineSafeGround(candidate)){setMode('explore');P.pos.copy(candidate);P.vel.set(0,0,0);P.onGround=true;P.spawned=1;P.fp=rt.fp;
    yp.yaw=rt.yaw;yp.pitch=rt.pitch;exploreCamDistance=rt.zoom;avatar.rotation.y=rt.yaw;avatar.visible=!P.fp;
    C.position.copy(P.pos).add(V3(0,2.3,0)).addScaledVector(dirOf(),-exploreCamDistance);restoredCityView=true;}
 }
 const clean=new URL(location.href);clean.searchParams.delete('mineReturn');history.replaceState(history.state,'',clean.href);
}
if(Q.get('from')==='starline')bootCarry(location.search,starlineCity());
// Free golf preview: leave only from a passive, ordinary grounded Explore session.
function launchGolfPractice(){
 if(!window.__ready||!golfCityEnabled(Q,planet?.id??'xrpl')||mode!=='explore'||!P.onGround||P.fp||tlOn()||JET.on||WEB.on||window.__cityWanted?.active||
    privateCityLayer.active||chickenRunActive()||window.__estatesIslandLive?.active||window.__boat?.active||window.__skate?.active||window.__traffic?.loaners?.active||
    window.__burnTowerOpen||window.__exploreLock?.()||(window.__citySpace?.state?.()?.stage||'parked')!=='parked'){
   if(Q.get('debug')==='1')console.info('[golf-native] '+JSON.stringify({guard:'blocked',ready:!!window.__ready,planet:!!planet,golf:Q.get('golf'),mode,onGround:!!P.onGround,fp:!!P.fp,wilds:tlOn(),jet:JET.on,web:WEB.on,wanted:!!window.__cityWanted?.active,privateLayer:privateCityLayer.active,chickenRun:chickenRunActive(),estates:!!window.__estatesIslandLive?.active,boat:!!window.__boat?.active,skate:!!window.__skate?.active,loaner:!!window.__traffic?.loaners?.active,tower:!!window.__burnTowerOpen,exploreLocked:!!window.__exploreLock?.(),space:window.__citySpace?.state?.()?.stage||'parked'}));
   throw new Error('Return to ordinary city streets before entering golf practice');
 }
 if(Q.get('debug')==='1')console.info('[golf-native] '+JSON.stringify({guard:'allowed',mode,grounded:P.onGround}));
 const pose={m:'explore',p:P.pos.toArray(),c:C.position.toArray(),yaw:yp.yaw,pitch:yp.pitch,zoom:exploreCamDistance};
 if(![...pose.p,...pose.c,pose.yaw,pose.pitch,pose.zoom].every(Number.isFinite))throw new Error('City return position unavailable');
 const entry=prepareGolfLaunch(location.href,pose,planet?.id??'xrpl',history.state,crypto.randomUUID());
 if(!entry)throw new Error('Could not preserve your golf return.');
 try{sessionStorage.setItem(GOLF_RETURN,JSON.stringify(entry.record));history.replaceState(entry.historyState,'',entry.originHref);}
 catch(_){try{sessionStorage.removeItem(GOLF_RETURN)}catch(_){}throw new Error('Could not preserve your golf return.');}
 if(Q.get('debug')==='1')console.info('[golf-native] '+JSON.stringify({navigationTarget:new URL(entry.target).pathname,before:location.pathname}));
 location.href=entry.target;return {navigating:true};
}

// ---- view menu: Esc releases pointer lock + pause menu, 1-4 hotkeys, touch Exit button, smooth camera hand-off
(()=>{const css=document.createElement('style');css.textContent=`body>#vExit{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:60}#vExit{min-width:44px;min-height:44px;padding:0 16px;font:600 15px monospace;color:#fff;background:rgba(20,8,4,.82);border:1px solid #ff7a1a;border-radius:10px;cursor:pointer;display:none}
#vMenu{position:fixed;inset:0;z-index:70;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}#vMenu.on{display:flex}
#vMenu>div{background:rgba(18,10,8,.95);border:1px solid #ff7a1a;border-radius:14px;padding:18px;display:grid;gap:10px;min-width:220px;font:14px monospace;color:#ffd9b0;text-align:center}
#vMenu button{min-height:44px;font:600 15px monospace;color:#fff;background:#2a140a;border:1px solid #ff9a3a;border-radius:10px;cursor:pointer}#vMenu button:hover{background:#ff7a1a}
#vHint{position:fixed;top:auto;bottom:calc(200px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:4;white-space:nowrap;max-width:92vw;padding:8px 14px;font:14px monospace;color:#fff;background:rgba(0,0,0,.7);border-radius:8px;pointer-events:none;opacity:0;transition:opacity .4s}#vHint.on{opacity:1}`;document.head.appendChild(css);
const ex=document.createElement('button');ex.id='vExit';ex.textContent='✕ Exit';ex.setAttribute('aria-label','Exit view / view menu');(document.getElementById('btns')||document.body).prepend(ex);   // in the toolbar flow so it can never sit on top of 🏠 Estates / Play (was fixed + centred)
const hint=document.createElement('div');hint.id='vHint';document.body.appendChild(hint);
const mn=document.createElement('div');mn.id='vMenu';mn.innerHTML='<div><b>Paused · choose view</b><button data-v="orbit">1 ◎ Orbit</button><button data-v="fly">2 ✈ Fly</button><button data-v="tour">3 ▶ Tour</button><button data-v="explore">🚶 Explore</button><button data-v="resume">4 ↩ Resume</button></div>';document.body.appendChild(mn);
for(const [id,label] of [['cb1-free-flight','Pilot CB1'],['memes-planet','Fly to the Meme Planet']]){
 if(!EXPERIENCE_REGISTRY.get(id)?.available)continue;
 const spaceButton=document.createElement('button');spaceButton.type='button';
 spaceButton.dataset.v=id;spaceButton.textContent=label;
 mn.querySelector('[data-v="resume"]').before(spaceButton);
}
// Movement & Games hub (movement-games-menu.js): city toasts + "take me there" (Explore at a known world spot, facing `face`). Refuses during the Wilds travel lock, in a boat or the tower.
window.__bcToast=(text,col,opts)=>notifyLane({text:String(text),color:col||'#3cf3ff',...(opts||{})});
window.__walkTo=(x,z,face)=>{if(tlOn()||window.__estatesIslandLive?.active||window.__burnTowerOpen||(window.__boat&&window.__boat.active)||!isFinite(x)||!isFinite(z))return false;window.__cityGhost?.cancelTransmat?.();if(mode!=='explore')setMode('explore');if(mode!=='explore')return false;P.pos.set(x,groundAt(x,z,99),z);P.vel.set(0,0,0);P.spawned=1;if(face&&isFinite(face.x)&&isFinite(face.z)){yp.yaw=Math.atan2(x-face.x,z-face.z);avatar.rotation.y=yp.yaw}return true};
// Estates Island live public traversal: renderer + bridge + existing third-person frame loop.
const cityRevealed=()=>window.__ready&&getComputedStyle($('loader')).visibility==='hidden';
void installEstatesIslandLive({THREE,scene:S,player:P,avatar,camera:C,cityRevealed,buildWalker:buildPlayerWalker,poseWalker,setWalkerModel,buildNftLook:NFT_PLAYER_AVATARS_ENABLED?buildNftChar:null,disposeNftLook:disposeNftChar,getYaw:()=>yp.yaw,setYaw:y=>{yp.yaw=y;avatar.rotation.y=y},getPitch:()=>yp.pitch,setPitch:p=>{yp.pitch=p},domElement:R.domElement,getMode:()=>mode,setMode,isInteractPressed:()=>Boolean(keys.KeyE),cityGate:ESTATE.islandEntrance,onStatus:event=>{if(event.state==='ready')window.__bcToast?.('Estates Island ready · public paths, permission-gated properties','#ffbd68');else if(event.state==='error')window.__bcToast?.('Estates Island could not load: '+event.message,'#ff7755')}}).catch(error=>{console.error('[Estates Island] live integration failed',error);window.__bcToast?.('Estates Island unavailable; see console for details','#ff7755')});

// Directory shortcut to the real airport kiosk, not an alternate Homefront admission.
function homefrontDirectoryGate(){
 if(planet||!LEGACY_AVAILABILITY.homefront||window.__airport?.ready!==true)return null;
 return pick.find(o=>o.userData?.kind==='experience'&&o.userData.experienceId==='zombies'&&o.userData.returnTo==='airport')||null;
}
window.__homefrontDirectory=Object.freeze({
 get available(){return !!homefrontDirectoryGate()},
 open(){
  const gate=homefrontDirectoryGate();
  if(!gate||!cityRevealed()||!['orbit','explore'].includes(mode)||
   (mode==='explore'&&!P.onGround)||window.__cityWanted?.canLeaveForPractice===false||window.__cityWanted?.active||
   tlOn()||privateCityLayer.active||chickenRunActive()||window.__estatesIslandLive?.active||window.__estateInteriorId||
   window.__burnTowerOpen||window.__undercroft?.active||window.__exploreLock?.()||window.__wildsTravelLocked?.()||
   window.__boat?.active||window.__skate?.active||window.__traffic?.loaners?.active||window.__fleetShip?.()||
   window.__jetThrust||JET.on||JET.fly||WEB.a||WEB.mom.lengthSq()>.01||window.__npcChatOpen||document.querySelector('dialog[open]')||
   (window.__citySpace?.state?.()?.stage||'parked')!=='parked')return false;
  const u=gate.userData;
  if(!window.__walkTo(u.returnX,u.returnZ,{x:gate.position.x,z:gate.position.z}))return false;
  showInfo(u); // Same physical gate, availability and explicit boarding/return flow.
  return true;
 }
});
dispatchEvent(new Event('bc:homefront-directory'));

window.__launchGolfPractice=()=>EXPERIENCE_REGISTRY.enter('golf-practice');
window.__launchBlacktide=()=>{if(!LEGACY_AVAILABILITY.blacktide||document.body.classList.contains('wl-travel'))return false;try{sessionStorage.bc_ret=JSON.stringify({m:mode,p:[P.pos.x,P.pos.y,P.pos.z],c:[C.position.x,C.position.y,C.position.z],yaw:yp.yaw})}catch(_){}location.href='blacktide/';return true};
let tw=null;const menuOn=()=>mn.classList.contains('on'),hide=()=>mn.classList.remove('on');
const show=()=>{if(window.__estatesIslandLive?.active)return;if(document.pointerLockElement)document.exitPointerLock();mn.classList.add('on')};
function go(v){hide();if(window.__estatesIslandLive?.active&&v!=='resume')return;const from=mode;
 if(v==='explore'&&mode==='explore')v='resume';   // already walking: Explore just closes the menu (setMode would reset the jetpack/web + pitch)
 if(v==='resume'){if(!MOBILE&&mode==='fly')R.domElement.requestPointerLock?.();return}
 if(v==='tour'){$('tour').click();return}
 if(v==='memes-planet'||v==='cb1-free-flight'){
  void EXPERIENCE_REGISTRY.enter(v).then(result=>{if(!result.ok)window.__bcToast('CB1 is not ready for departure','#ff7755')});
  return;
 }
 
 const p0=C.position.clone(),q0=C.quaternion.clone();setMode(v,{cinematic:true});
 if(v==='orbit'&&(from==='explore'||from==='fly')){const tgt=orbit.target.clone(),dir=p0.clone().sub(tgt).setY(0);if(dir.lengthSq()<1)dir.set(0,0,1);
  const p1=tgt.clone().add(dir.normalize().multiplyScalar(140)).setY(Math.max(70,p0.y));tw={t:0,p0,p1,q0,tgt}}}
mn.addEventListener('click',e=>{const b=e.target.closest('button');if(b)go(b.dataset.v);else if(e.target===mn)go('resume')});
ex.onclick=e=>{e.stopPropagation();menuOn()?go('resume'):show()};if(Q.has('debug')||Q.has('exploretest'))window.__vMenu={show,go,on:menuOn};
let hintT;const tip=m=>{if(laneCompact()){notifyLane({text:'Tap ✕ Exit to change view',color:'#7ee0ff',key:'vhint',kind:'hint',ttl:3000});return}hint.textContent=MOBILE?'Tap ✕ Exit to change view':'Esc to exit · 1 Orbit · 2 Fly · 3 Tour';hint.classList.add('on');clearTimeout(hintT);hintT=setTimeout(()=>hint.classList.remove('on'),4000)};
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&mode==='fly'&&!tw&&!window.__lockSwap)show();window.__lockSwap=0});
addEventListener('keydown',e=>{if(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;
 if(e.code==='Escape'){if(menuOn())go('resume');else if(mode!=='orbit')show();return}
 const k={Digit1:'orbit',Digit2:'fly',Digit3:'tour',Digit4:'resume'}[e.code];if(k&&(menuOn()||mode!=='orbit'||k!=='resume'))go(k)});
// phones: the view button stays up in every mode (Orbit and Tour too), so there is always a way to the view menu even when the mode dock is hidden (landscape)
const sm=setMode;let last='';setInterval(()=>{const fp=mode==='explore'||mode==='fly',vis=fp||MOBILE;ex.style.display=vis?'block':'none';const lb=fp?'✕ Exit':'☰ View';if(ex.textContent!==lb)ex.textContent=lb;if(fp&&last!==mode)tip();last=mode},150);
addEventListener('pageshow',e=>{if(e.persisted){hide();last=''}});
(function step(){requestAnimationFrame(step);if(!tw)return;if(mode!=='orbit'){tw=null;return}tw.t=Math.min(1,tw.t+1/60);const k=tw.t*tw.t*(3-2*tw.t);
 C.position.lerpVectors(tw.p0,tw.p1,k);const q1=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(C.position,tw.tgt,C.up));C.quaternion.slerpQuaternions(tw.q0,q1,k);if(tw.t>=1)tw=null})();
})();
// ---------- static batching: merge non-animated meshes that share an equivalent material, per parent group ----------
// Animated objects are detected by simulating the animation callbacks and diffing transforms/material state, so nothing that moves gets frozen.
function batchStatic(){const t0=performance.now();bridges.forEach(b=>{b.solid.userData.noBatch=b.core.userData.noBatch=1});
 const mk=m=>[m.type,m.color&&m.color.getHex(),m.emissive&&m.emissive.getHex(),m.emissiveIntensity,m.metalness,m.roughness,m.opacity,m.transparent,m.blending,m.side,m.depthWrite,m.vertexColors,m.map&&m.map.uuid,m.wireframe,m.fog].join('|');
 const cand=[];S.traverse(o=>{if(!(o.isMesh||o.isLineSegments)||o.isInstancedMesh||!o.parent||o.userData.kind||o.userData.noBatch||!o.visible||!o.material||Array.isArray(o.material)||o.material.isShaderMaterial||o.material.visible===false||o.morphTargetInfluences||!o.geometry.attributes.position)return;
  if(o.isLine&&!o.isLineSegments)return;cand.push(o)});
 const snap=()=>cand.map(o=>{o.updateMatrix();let v=o.visible;for(let p=o.parent;p;p=p.parent)if(p.userData.noBatch)v='x';return o.matrix.elements.join(',')+mk(o.material)+v});
 const a=snap();for(const tt of [0.37,1.91,4.43,7.7]){anim.forEach(f=>f(tt,.016));search.forEach(f=>f(tt));drones(tt);freighter(tt)}const b2=snap();
 const groups=new Map();cand.forEach((o,i)=>{if(a[i]!==b2[i])return;const k=o.parent.uuid+'#'+(o.isLineSegments?'L':'M')+mk(o.material);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(o)});
 let removed=0;groups.forEach(list=>{removed+=mergeBatch(list)});
 return {removed,ms:Math.round(performance.now()-t0)}}
const BATCH_KEY=m=>[m.type,m.color&&m.color.getHex(),m.emissive&&m.emissive.getHex(),m.emissiveIntensity,m.metalness,m.roughness,m.opacity,m.transparent,m.blending,m.side,m.depthWrite,m.vertexColors,m.map&&m.map.uuid,m.wireframe,m.fog].join('|');
// merge static meshes that share a parent + material into one draw (batchStatic at boot, batchGroup for a live-restyled tower)
function mergeBatch(list){if(list.length<2)return 0;
  const gs=list.map(o=>{let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();o.updateMatrix();g.applyMatrix4(o.matrix);for(const k of Object.keys(g.attributes))if(!['position','normal','uv','color'].includes(k))g.deleteAttribute(k);return g});
  const keys=Object.keys(gs[0].attributes).join();if(!gs.every(g=>Object.keys(g.attributes).join()===keys)){gs.forEach(g=>g.dispose());return 0}
  const mg=mergeGeometries(gs,false);gs.forEach(g=>g.dispose());if(!mg)return 0;
  const M=list[0].isLineSegments?new THREE.LineSegments(mg,list[0].material):new THREE.Mesh(mg,list[0].material);M.renderOrder=list[0].renderOrder;list[0].parent.add(M);
  if(list[0].userData.hero)M.userData.hero=1;let removed=0;list.forEach(o=>{o.parent.remove(o);if(o.geometry!==scafGeo&&o.geometry!==segGeo)o.geometry.dispose();removed++});M.userData.batched=list.length;return removed}
function batchGroup(root){const groups=new Map();root.traverse(o=>{if(!(o.isMesh||o.isLineSegments)||o.isInstancedMesh||!o.parent||o.userData.kind||o.userData.noBatch||!o.visible||!o.material||Array.isArray(o.material)||o.material.isShaderMaterial||o.material.visible===false||!o.geometry.attributes.position)return;
  if(o.isLine&&!o.isLineSegments)return;const k=o.parent.uuid+'#'+(o.isLineSegments?'L':'M')+BATCH_KEY(o.material);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(o)});
 let removed=0;groups.forEach(list=>{removed+=mergeBatch(list)});return removed}
await stage(.88,'Optimizing draw calls');window.__batch=batchStatic();
// token logos (token-logos.mjs): medium/high = ONE instanced crown-badge draw, created now so its program compiles with the city
// (the atlas arrives later as a texture swap); low tier = 0 extra draws (logo in the DOM label as a CSS sprite of the 32 px atlas)
const LOGO_CB=!logosOff(location.search)&&TIER!=='low'?crownBadges(THREE,{fogUniforms:fogU(),tail:TAIL,fogV:FOGV}):null;if(LOGO_CB)S.add(LOGO_CB.mesh);
await stage(.92,'Compiling shaders');fxObjs.forEach(o=>o.visible=true);
// compile every material off the main thread where the GPU allows it (KHR_parallel_shader_compile): the loader keeps animating and drivers compile in parallel
// compile against the composer's render target: the scene is drawn into it (linear, no tone mapping), so warming against the canvas built the wrong shader variants
{const rt0=R.getRenderTarget();R.setRenderTarget(comp.readBuffer);try{if(R.compileAsync&&!Q.has('synccompile'))await R.compileAsync(S,C);else R.compile(S,C)}catch(e){R.compile(S,C)}R.setRenderTarget(rt0)}window.__compiledMs=performance.now();applyCityClarity(+$('tod').value);comp.render();fxObjs.forEach(o=>o.visible=false);
await stage(.98,'Starting');
frame();window.__ready=true;window.__readyMs=performance.now();
// The flight controller and share links use the same lazy-loaded surface.
const universeEntry=chooseUniverseEntry(Q,{home:readHome(),restored:restoredCityView});
let universeSurface, universeRail;
const getUniverseSurface=()=>universeSurface ||= import('./universe-surface.mjs').then(({makeUniversePreview})=>{
 const blocked=()=>!!(privateCityLayer.active||chickenRunActive()||window.__citySpace?.state?.()?.stage!=='parked'&&!!window.__citySpace||window.__burnTowerOpen||window.__estatesIslandLive?.active||window.__boat?.active||tlOn());
 const focus=(p,action)=>{
  if(action==='capture')return {camera:C.position.clone(),target:orbit.target.clone(),player:P.pos.clone(),mode,fp:P.fp,skate:!!window.__skate?.active,jet:!!JET.on,jetFly:!!JET.fly,airborne:!!JET.fly&&!P.onGround,camY:C.position.y,playerY:P.pos.y};
  $('info').style.display='none';
  if(action==='ride'){setMode('orbit');orbit.enabled=false;return;}
  if(action==='restore'){applyArrival(p,{x:p.player.x,y:p.player.y,z:p.player.z,exact:true},starlineCity());if(p.target)orbit.target.copy(p.target);return;}
  if(action==='arrive'){applyArrival(p.carry,{x:p.x,y:p.y,z:p.z},starlineCity());return;}
  if(action==='walk'){document.activeElement?.blur?.();setMode('explore');P.pos.set(p.x,0,p.z);P.vel.set(0,0,0);P.spawned=1;P.onGround=true;yp.yaw=0;yp.pitch=-.1;return;}
  setMode('orbit');C.position.set(p.x+142,158,p.z+224);orbit.target.set(p.x,32,p.z);orbit.update();
 };
 const handoff=id=>{
  if(!chainCity(id)&&(id!=='xrpl'||!planet))return false;
  const url=planetUrl(location.href,id,id==='xrpl'?'orbit':(Q.get('arrival')==='starline'?'starline':'orbit'));
  if(!url||url.href===location.href)return false;
  try{window.__cityNet?.ws?.close()}catch(e){}
  location.replace(url.href);return true;
 };
 const surface=makeUniversePreview({scene:S,camera:C,canvas:R.domElement,colliders,streetMaterial:STREETM,focus,blocked,includeWaveTwo:universeEntry.wave,notice:universeEntry.notice,ownCity:planet?.id,handoff,
  canDepart:id=>planet?.id===id||window.__citySpace?.canDepart?.(id),depart:id=>window.__citySpace?.launch?.(planet?.id===id?{destination:'free-flight'}:{destination:'free-flight',departCity:id})});
 window.__universePreview=surface;
 (window.__tapHooks||=[]).push(surface.tap);anim.push(surface.tick);
 void (async()=>{
  try{
   const {railCities,fullCityPreview}=(await getUniverseRoutes())||{};
   if(!Array.isArray(railCities)||railCities.length<2)return;
   const [{mountUniverseTransit,STATION},{previewCivilizations}]=await Promise.all([import(Q.get('starlinepods')==='0'?'./universe-transit-classic.mjs':'./universe-transit.mjs'),import('./universe-catalog.mjs')]);
   const destinations=previewCivilizations(true).filter(c=>railCities.includes(c.id));
   const home=starlineDestination('burn-city');
   const templateJump=(id,probe)=>{
    if(!chainCity(id)&&(id!=='xrpl'||!planet))return false;
    const url=planetUrl(location.href,id,'starline');
    if(!url||url.href===location.href)return false;
    if(probe)return true;
    try{window.__cityNet?.ws?.close()}catch(e){}
    location.replace(url.href);
    return true;
   };
   universeRail=mountUniverseTransit({scene:S,camera:C,player:()=>P.pos,mode:()=>mode,focus,blocked,
    landing:(id,opts)=>surface.land(id,opts),catalog:()=>destinations,
    places:()=>destinations.filter(c=>c.id!==(planet?.id||surface.state?.id||'xrpl')),
    travel:(place,carry)=>departWorld(place,carry,{launch:destination=>window.__citySpace?.launch?.({destination}),focus,notify:text=>window.__bcNotify?.({text,key:'starline',kind:'hint'}),returnSpawn:home?.spawn,originCity:planet?.id}),
    jump:templateJump,
    feedback:text=>window.__bcNotify?.({text,key:'starline',kind:'hint'})});
   surface.setStarlineGuide(()=>focus({x:STATION.x,z:STATION.z+9},'walk'),destinations.some(c=>c.waveTwo));
   (window.__preRender||=[]).push(dt=>universeRail.tick(dt));
   window.__universeRailActive=()=>universeRail.riding;
  }catch(e){console.warn('Starline unavailable',e);}
 })();
 return surface;
}).catch(e=>{universeSurface=null;throw e;});
window.__universeLand=async(id,opts)=>{
 if(enabledPlanet(id,await getUniverseRoutes())||id==='xrpl'&&planet){const url=planetUrl(location.href,id,'orbit');if(url&&url.href!==location.href){try{window.__cityNet?.ws?.close()}catch(e){}location.replace(url.href);return {ok:true};}}
 return (await getUniverseSurface()).land(id,opts);
};
if(planet&&!restoredGolfView){
 const via=Q.get('arrival');
 const pos=via==='starline'?{x:-610,z:659}:via==='orbit'?{x:PLANET_PAD.x,z:PLANET_PAD.z+PLANET_PAD.r+5}:{x:0,z:55};
 window.__walkTo(pos.x,pos.z,{x:0,z:0});
}
if(planetary?.unavailable)window.__bcNotify?.({text:planetary.profile.label+' market snapshot unavailable. You’re in BURN City.',key:'planet-fallback',kind:'hint'});
if((planet||!universeEntry.load)&&!restoredCityView&&!Q.has('game')){
 void getUniverseRoutes()
  .then(d=>{if(d?.railCities?.length>1)return getUniverseSurface();}).catch(()=>{});
}
if(universeEntry.load&&!planet&&chainCity(universeEntry.city)){
 void getUniverseRoutes().then(routes=>{
  if(!enabledPlanet(universeEntry.city,routes)){
   window.__bcNotify?.({text:'That planet is not open right now. You’re in BURN City.',key:'planet-unavailable',kind:'hint'});return;
  }
  const url=planetUrl(location.href,universeEntry.city);if(url&&url.href!==location.href)location.replace(url.href);
 });
}
else if(universeEntry.load&&!planet&&!planetary?.unavailable) void getUniverseSurface().then(s=>universeEntry.city&&s.land(universeEntry.city,{arriveOnFoot:true})).catch(e=>console.warn('universe preview unavailable',e));

if(!planet&&!logosOff(location.search))setTimeout(()=>loadLogos({tier:TIER}).then(L=>{if(!L)return;const towers=E.nodes.filter(n=>n.group&&n.name!=='XRP'&&n.key);
 if(LOGO_CB){const tex=new THREE.Texture(L.img);tex.flipY=true;tex.generateMipmaps=false;tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;tex.needsUpdate=true;
  LOGO_CB.set(towers,L,tex);let k=0;anim.push(()=>{if(++k%6===0)LOGO_CB.update()})}
 else towers.forEach(n=>{if(!n.lblEl||!L.has(n.key))return;const sp=document.createElement('span'),c=spriteCss(L.index(n.key),L.cols,L.rows,n.minor?12:15);sp.className='lbl-logo';
  sp.style.cssText=`display:inline-block;vertical-align:-2px;width:${n.minor?12:15}px;height:${n.minor?12:15}px;margin-right:4px;border-radius:50%;background:url("${L.src}") ${c.pos}/${c.size} no-repeat`;n.lblEl.prepend(sp)});
 if(Q.has('debug'))window.__showTower=name=>{const n=N[name];if(n&&n.group)showInfo({kind:'tower',node:n});return !!n};
 window.__logoStats=()=>({tier:TIER,mode:LOGO_CB?'crown-badges':'labels',towers:LOGO_CB?LOGO_CB.count():towers.filter(n=>L.has(n.key)).length,atlas:L.src,cell:L.cell,n:Object.keys(L.idx.keys).length});
 const u=window.__infoU,el=$('info');if(u&&u.node&&el&&el.style.display==='block')showInfo(u)}).catch(()=>{}),Q.has('shot')?0:1500);window.__startDemo&&window.__startDemo();{const lift=()=>{if($('loader').classList.contains('done'))return;window.__load(1,'Ready');if(Q.has('shot')){const loader=$('loader');loader.style.transition='none';void loader.offsetWidth;loader.style.visibility='hidden';loader.style.opacity='0'} $('loader').classList.add('done')};
 // lift the loading screen after the first painted frames; the timer covers phones where the first frames stall (shader compile, tab briefly hidden) so the overlay never sits over the menu
 requestAnimationFrame(()=>requestAnimationFrame(lift));setTimeout(lift,1200)}
addEventListener('resize',()=>{C.aspect=innerWidth/innerHeight;C.updateProjectionMatrix();R.setSize(innerWidth,innerHeight);comp.setSize(innerWidth,innerHeight);labelEls.forEach(l=>l.w=0)});

;addEventListener('pointerdown',function f(){removeEventListener('pointerdown',f,true);try{AC&&AC.state==='suspended'&&AC.resume()}catch(e){}},true);

// ---- PC key legend: ⌨ button + H key, contents follow the current mode ----
(()=>{if(MOBILE||/Android/i.test(navigator.userAgent)||!matchMedia('(hover:hover)').matches)return;   // no key legend on phones/tablets (Android can report a fine pointer)
const kb=s=>`<kbd style="display:inline-block;min-width:20px;padding:0 6px;margin:1px 0;border:1px solid #9ab8ff;border-radius:5px;background:#16233f;color:#fff;font-weight:700;text-align:center">${s}</kbd>`;
const sec=(t,rows)=>`<div style="margin-top:8px"><b style="color:#9fd0ff">${t}</b><br>`+rows.map(([k,v])=>kb(k)+' '+v).join('<br>')+'</div>';
const btn=document.createElement('button');btn.id='keysBtn';btn.textContent='⌨ Keys';btn.title='Key legend (H)';btn.style.cssText='position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:32;font:700 12px system-ui;padding:7px 11px;border-radius:10px;border:1px solid #ffffff40;background:#0b1220e0;color:#fff;cursor:pointer';
const box=document.createElement('div');box.id='keysBox';box.hidden=true;box.style.cssText='position:fixed;left:12px;bottom:calc(52px + env(safe-area-inset-bottom));z-index:33;max-height:70vh;overflow:auto;background:#0b1220f2;border:1px solid #ffffff30;border-radius:14px;padding:12px 16px;color:#e8f0ff;font:13px/1.65 system-ui;min-width:270px;box-shadow:0 10px 30px #0008';
const fill=()=>{const m=mode,ex=sec('Explore (walking)',[['W A S D','walk'],['Shift','run'],['Space','jump'],['Hold right-click','look around'],['Left-click','select towers, ships, shops, signs'],['E','interact / talk / board'],['V','1st / 3rd person'],['Q','web swing on / off']]),
 fl=sec('Fly',[['Click','capture mouse'],['Mouse','look'],['W A S D','move'],['Space / C','up / down'],['Shift','fast'],['Esc','release mouse']]),
 or=sec('Orbit (map)',[['Drag','orbit'],['Scroll','zoom'],['Click','tower, road, billboard or terminal stats']]),
 dr=sec('Drone',[['R','race mode'],['F / Right Shift','boost (in race)']]),
 fi=sec('Fishing (at the dock)',[['F','start fishing'],['Space / F','cast, hook, reel (or click the buttons)'],['Esc','reel in early']]),
 gl=sec('Anywhere',[['1','Orbit'],['2','Fly'],['3','Tour'],['Esc','view menu'],['Enter','chat (when online)'],['H','show / hide this legend']]);
 box.innerHTML='<b style="font-size:14px">⌨ Keyboard &amp; mouse</b><span style="float:right;cursor:pointer;opacity:.7" data-x>✕</span>'+(m==='explore'?ex+fi+dr:m==='fly'?fl+dr:or+ex)+gl;box.querySelector('[data-x]').onclick=e=>{e.stopPropagation();tog(false)}};
const tog=v=>{v=v??box.hidden;if(v){fill();if(document.pointerLockElement)document.exitPointerLock()}box.hidden=!v;btn.style.background=v?'#e8f0ff':'#0b1220e0';btn.style.color=v?'#0b1220':'#fff'};
btn.onclick=e=>{e.stopPropagation();tog()};btn.onpointerdown=e=>e.stopPropagation();box.onpointerdown=e=>e.stopPropagation();
addEventListener('keydown',e=>{if(e.code!=='KeyH'||e.repeat||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||''))return;tog()});
document.body.append(btn,box);window.__keys=tog})();

// ---- touch Explore: visible tap feedback, a tappable prompt, a glowing Use button when something is in reach, and a one-time hint ----
function tapRing(e,ok){if(e.pointerType!=='touch'&&!(mode==='explore'&&e.pointerType==='mouse'))return;const d=document.createElement('div');d.style.cssText=`position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:3px solid ${ok?'#7ee0ff':'#ffffff88'};pointer-events:none;z-index:40;transition:transform .45s ease-out,opacity .45s`;document.body.appendChild(d);requestAnimationFrame(()=>{d.style.transform='scale(4)';d.style.opacity='0'});setTimeout(()=>d.remove(),500)}
// Tap hints go through the notification lane (one key, so repeated missed taps bump one card instead of popping mid-screen).
function tipToast(t){notifyLane({text:t,color:'#7ee0ff',key:'taptip',kind:'hint',ttl:3000})}
{const pr=$('prompt');if(pr){pr.style.pointerEvents='auto';pr.style.cursor='pointer';pr.addEventListener('click',e=>{e.stopPropagation();if(mode==='explore')interact()});pr.addEventListener('touchstart',e=>{e.stopPropagation();e.preventDefault();if(mode==='explore')interact()},{passive:false})}
 const st=document.createElement('style');st.textContent='#tUse{font-size:13px!important;font-weight:800}#tUse.hot{background:#7ee0ff!important;color:#0b1220!important;box-shadow:0 0 0 0 #7ee0ffaa;animation:usePulse 1.2s infinite}@keyframes usePulse{0%{box-shadow:0 0 0 0 #7ee0ffaa}70%{box-shadow:0 0 0 14px #7ee0ff00}100%{box-shadow:0 0 0 0 #7ee0ff00}}';document.head.appendChild(st);
 const tu=$('tUse');if(tu){tu.textContent='USE';tu.setAttribute('aria-label','Use / inspect')}
 if(MOBILE){let shown=localStorage.bcTapHint==='1';setInterval(()=>{if(!shown&&mode==='explore'){shown=true;localStorage.bcTapHint='1';tipToast('Pinch to zoom · drag to look · tap to inspect · USE to interact')}},1000)}}
