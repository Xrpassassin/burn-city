// Optional, licensed, locally bundled Homefront art upgrade adapter.
// NOT a model downloader. No external URLs, collision, saves, network state,
// payment logic or NPC AI. Existing visuals stay visible until a checked GLB loads.
import { NFT_PLAYER_AVATARS_ENABLED } from '../js/experience-avatar-policy.mjs';
import * as THREE from './vendor/three.module.min.js';
import {enabledCommunityArt} from './community-art-intake.mjs';
import * as GC from './gait-clips.mjs';
import {clipSpeed} from './clip-ground-speed.mjs';
let nftApi=null,nftApiPending=null;
function preloadNftArt(){
 if(nftApi)return Promise.resolve(nftApi);
 if(!nftApiPending){
  nftApiPending=import('../js/nftchar.js').then(mod=>{nftApi=mod;return mod;},err=>{nftApiPending=null;throw err});
 }
 return nftApiPending;
}

const ROADSIDES=Object.freeze([
 // Pine Crossing first: physically visible from the real Main Street and
 // roadside approach, not scattered 60+ metres from the opening settlement.
 // Only cosmetics; keep roads, doorways, clinic approach and authored solid
 // roadside obstacles clear. These nodes share the existing 9.8 MB licensed
 // street pack — no new model downloads or server collision rules.
 {x:-51.4,z:-50.4,kind:'dumpster',area:'pine-crossing',mobile:true},
 {x:-41.4,z:-36.7,kind:'bin',area:'pine-crossing',mobile:false},
 {x:-30.3,z:-36.7,kind:'bench',area:'pine-crossing',mobile:true},
 {x:-13.6,z:-35.8,kind:'barrier',area:'pine-crossing',mobile:false},
 {x:-48.7,z:-36.6,kind:'streetlight',area:'pine-crossing',mobile:true},
 {x:-53.0,z:-38.2,kind:'trashbag',area:'pine-crossing',mobile:true},
 // Existing scattered world dressing stays on desktop. Two examples remain
 // on phones so licensed props aren't confined to the starting settlement.
 {x:31.5,z:-26.3,kind:'dumpster'},
 {x:-66.5,z:17.5,kind:'bin',mobile:true},
 {x:63.3,z:43.6,kind:'bench'},
 {x:71.2,z:-8.5,kind:'barrier',mobile:true},
 {x:-6.8,z:67.3,kind:'streetlight'},
 {x:-71.8,z:-17.4,kind:'trashbag'},
 {x:47.3,z:-62.5,kind:'dumpster'},
 {x:-67.1,z:42.8,kind:'barrier'},
 {x:36.5,z:68.4,kind:'streetlight'},
 {x:43.1,z:17.6,kind:'trashbag'}
]);
const PROP_PATTERNS=Object.freeze({
 dumpster:/^Big Bin Body$/i,bin:/^Red Trash Can(?:\.\d+)?$/i,
 bench:/^Wood Bench$/i,barrier:/^Concrete Barrier$/i,
 streetlight:/^Street Light$/i,trashbag:/^Bag 1$/i
});
const targetLandmarks=Object.freeze([
 {archetype:'road_checkpoint',model:'military-control',width:3.8,height:3.4,depth:2.8},
 {archetype:'freight_depot',model:'abandoned-garage',width:5.8,height:3.1,depth:5}
]);
export const HOMEFRONT_COMMUNITY_PROP_SITES=ROADSIDES;
export const HOMEFRONT_COMMUNITY_MOBILE_PROP_SITES=Object.freeze(ROADSIDES.filter(site=>site.mobile));
export const HOMEFRONT_COMMUNITY_LANDMARKS=targetLandmarks;

export function homefrontAssetQuality(gltf,spec){
 if(!gltf?.scene||!spec)return {valid:false,reason:'missing_scene'};
 let meshes=0,triangles=0,skinned=0;
 gltf.scene.traverse(node=>{
  if(!node.isMesh||!node.geometry)return;
  meshes++;
  if(node.isSkinnedMesh)skinned++;
  const geo=node.geometry;
  triangles+=(geo.index?.count||geo.attributes?.position?.count||0)/3;
 });
 const clips=gltf.animations||[];
 if(!meshes||!Number.isFinite(triangles)||triangles<=0||triangles>spec.triangles*2.5)
  return {valid:false,reason:'mesh_budget',triangles};
 if(spec.rigged&&!skinned)return {valid:false,reason:'missing_skeleton',triangles};
 if(spec.animationRequired&&!clips.some(a=>/walk|run/i.test(a.name)) )
  return {valid:false,reason:'missing_locomotion',triangles};
 const bounds=new THREE.Box3().setFromObject(gltf.scene,true);
 const size=bounds.getSize(new THREE.Vector3());
 if(![size.x,size.y,size.z].every(v=>Number.isFinite(v)&&v>0.01))
  return {valid:false,reason:'invalid_bounds',triangles};
 return {valid:true,triangles,skinned,clips:clips.map(a=>a.name),size};
}
function fitToBox(source,{width=2,height=2.5,depth=2}={},cloneModel=object=>object.clone(true),poseClip=null){
 const model=cloneModel(source);
 // Skinned FBX->glTF humanoids can have bind-pose bounds that differ by
 // 50-250x from the evaluated animation. Measure EXACTLY the posed clone
 // that will be shown, just as the original Zombies renderer does. Otherwise
 // the actual player appears as a gigantic body off to the side of the pack.
 let poseMixer=null,poseAction=null;
 if(poseClip){
  poseMixer=new THREE.AnimationMixer(model);
  poseAction=poseMixer.clipAction(poseClip).play();
  poseMixer.update(.033);
  model.updateMatrixWorld(true);
 }
 const bounds=new THREE.Box3().setFromObject(model,true);
 const size=bounds.getSize(new THREE.Vector3());
 if(!size.x||!size.y||!size.z)return null;
 const scale=Math.min(width/size.x,height/size.y,depth/size.z);
 if(!Number.isFinite(scale)||scale<.005||scale>150)return null;
 const group=new THREE.Group();
 // Keep the source mesh/bone pivot and all local pack transforms intact.
 // Applying the offset directly to a lone imported mesh used to overwrite
 // its artist-authored position, leaving roadside props several meters away.
 const fit=new THREE.Group();
 fit.name='homefront-community-normalize';
 fit.scale.setScalar(scale);
 fit.position.set(-(bounds.min.x+bounds.max.x)*scale*.5,-bounds.min.y*scale,
  -(bounds.min.z+bounds.max.z)*scale*.5);
 fit.add(model);
 model.traverse(node=>{if(node.isMesh){
  // Existing clearGroup must not dispose shared GLB geometry/textures.
  node.userData.sharedAsset=true;node.castShadow=false;node.receiveShadow=false;
 }});
 group.add(fit);
 group.userData.cosmeticNoCollision=true;
 return {group,model,poseMixer,poseAction};
}
export function communityPropNameMatches(kind,names){
 const pattern=PROP_PATTERNS[kind];
 return pattern ? names.some(name=>pattern.test(String(name))) : false;
}
function chooseProp(gltf,kind){
 const pattern=PROP_PATTERNS[kind];
 if(!pattern)return null;
 const matches=[];
 gltf.scene.traverse(node=>{
  // GLTFLoader sanitizes names ("Street Light" -> "Street_Light") but keeps
  // the creator's literal glTF node name in userData.name.
  const sourceName=node.userData?.name||node.name||'';
  if(!pattern.test(sourceName))return;
  // Prefer a distinct mesh/group, not the entire scene containing 37 props.
  if(node.isMesh||(node.isGroup&&node.children.some(x=>x.isMesh)))matches.push(node);
 });
 return matches.find(x=>x.isGroup)||matches[0]||null;
}
export function createHomefrontCommunityArt({
 specs=enabledCommunityArt('homefront'),
 loader=null,
 cloneModel=null,
 mobile=false
}={}){
 const models=new Map(),actors=new Set();
 let loaded=false;
 async function load(){
  if(loaded)return models;
  loaded=true;
  if(!specs.length)return models; // No browser-only imports or downloads on test runners.
  if(!loader){const {GLTFLoader}=await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');loader=new GLTFLoader();}
  if(!cloneModel){const util=await import('../vendor/three/examples/jsm/utils/SkeletonUtils.js');cloneModel=util.clone;}
  await Promise.all(specs.map(async spec=>{
   try{
    const url=new URL('./assets/community/'+spec.file,import.meta.url).href;
    const gltf=await loader.loadAsync(url);
    gltf.animations=GC.pick(gltf.animations||[]);   // re-authored Walk/Run; ?gait=classic: the old clips
    const quality=homefrontAssetQuality(gltf,spec);
    if(!quality.valid)throw Error(quality.reason);
    models.set(spec.id,{spec,gltf,quality});
   }catch(error){
    console.warn('[Homefront art] Keeping original model for',spec.id,error?.message||error);
   }
  }));
  return models;
 }
 function attachWorld({landmarks,landmarkSetPieces,cityChunkAt,terrainElevation}){
  let replaced=0,props=0;
  for(const target of targetLandmarks){
   const asset=models.get(target.model);
   if(!asset)continue;
   const site=landmarks.find(p=>p.archetype===target.archetype);
   const base=site&&landmarkSetPieces.get(site.id);
   if(!base)continue;
   const visual=fitToBox(asset.gltf.scene,target,cloneModel);
   if(!visual)continue;
   // Keep the original POI, marker and streaming group as authoritative.
   for(const old of base.children)old.visible=false;
   base.add(visual.group);
   visual.group.name='homefront-vendored-'+target.model;
   base.userData.communityArt=target.model;
   replaced++;
  }
  const pack=models.get('street-props-pack');
  if(pack){
   const sites=mobile?HOMEFRONT_COMMUNITY_MOBILE_PROP_SITES:ROADSIDES;
   for(const site of sites){
    const node=chooseProp(pack.gltf,site.kind);
    if(!node)continue;
    const visual=fitToBox(node,{width:site.kind==='streetlight'?0.8:1.5,
     height:site.kind==='streetlight'?4.3:1.7,depth:site.kind==='bench'?1.7:1.4},cloneModel);
    if(!visual)continue;
    visual.group.position.set(site.x,terrainElevation(site.x,site.z),site.z);
    visual.group.name='homefront-vendored-street-'+site.kind;
    cityChunkAt(site.x,site.z).add(visual.group);
    props++;
   }
  }
  return {replaced,props};
 }
 function clearExplorer(group){
  const actor=group?.userData?.communityActor;
  if(actor){
   actor.mixer?.stopAllAction();
   actor.visual?.removeFromParent();
   actors.delete(actor);
   group.userData.communityActor=null;
  }
  if(group?.userData?.nftCharacter){
   nftApi?.disposeNftChar(group.userData.nftCharacter);
   group.userData.nftCharacter=null;
  }
  if(group?.userData?.walker)group.userData.walker.visible=true;
 }
 function decorateExplorer(group,walker,{isLocal=false,nft=null,srv=''}={}){
  clearExplorer(group);
  if (!NFT_PLAYER_AVATARS_ENABLED) return false;
  // NFT holders keep the City look: collection-tinted default walker plus a
  // floating real NFT art card. The licensed survivor is only for players
  // who have not selected an NFT. Eternal Grind is the sole exception and
  // is not rendered through this Homefront adapter.
  if(nft){
   if(!nftApi){
    preloadNftArt().then(()=>{ if(group.parent || group.userData.walker) decorateExplorer(group,walker,{isLocal,nft,srv}); });
    return false;
   }
   try{
    const character=nftApi.buildNftChar(nft,{srv,card:true,lite:!!(mobile||!isLocal),model:walker?.userData?.avatarSkin?.model});
    character.name='homefront-nft-look';
    if(walker?.scale)character.scale.copy(walker.scale);
    group.add(character);
    if(walker)walker.visible=false;
    group.userData.nftCharacter=character;
    group.userData.look='nft';
    return true;
   }catch(e){
    if(walker)walker.visible=true;
    group.userData.look='walker';
    return false;
   }
  }
  // The licensed survivor only replaces an explicit Gas Mask Guy body; the Hover Mage (the base model
  // since bc-v193) stays the player's body in Homefront too (bc-v223).
  if(walker?.userData?.avatarSkin&&walker.userData.avatarSkin.model!=='gas-mask-guy')return false;
  const asset=models.get('homefront-male-survivor');
  if(!asset||(mobile&&!isLocal)||actors.size>=8)return false;
  const animations=asset.gltf.animations||[];
  const idle=animations.find(x=>/^Idle$/i.test(x.name))||animations.find(x=>/idle/i.test(x.name))||animations[0];
  const fitted=fitToBox(asset.gltf.scene,{width:1.5,height:2.85,depth:1.3},cloneModel,idle);
  if(!fitted)return false;
  fitted.group.rotation.y=Math.PI;
  fitted.group.name='homefront-licensed-survivor';
  group.add(fitted.group);
  walker.visible=false;
  // The probe mixer already holds the visual rig in the same first Idle
  // pose used to measure its physical bounds. Reuse it: no bind-pose jump.
  const mixer=fitted.poseMixer||new THREE.AnimationMixer(fitted.model);
  const walk=animations.find(x=>/^walk$/i.test(x.name))||animations.find(x=>/walk/i.test(x.name))||idle;
  const run=animations.find(x=>/^run$/i.test(x.name))||animations.find(x=>/run/i.test(x.name))||walk;
  const jump=animations.find(x=>/^jump$/i.test(x.name))||null;
  const actor={group,visual:fitted.group,mixer,idle,walk,run,jump,current:idle,action:fitted.poseAction};
  // ground speed of each loop in the fitted group's units (clip measured on the clone, × the fit scale), for stride-matched playback
  if(GC.on){const k=fitted.model.parent?.scale?.x||1;actor.clipV={walk:clipSpeed(THREE,fitted.model,walk)*k,run:clipSpeed(THREE,fitted.model,run)*k};}
  actors.add(actor);
  group.userData.communityActor=actor;
  group.userData.look='survivor';
  return true;
 }
 function animateExplorer(explorer,moving,dt,jumpY=0,running=false,speed){
  const nft=explorer?.userData?.nftCharacter;
  if(nft?.userData?.anim){
   // speed (world units/s, optional) keeps an NFT holder's Gas Mask Guy stepping in time (#668).
   nft.userData.anim((typeof performance!=='undefined'?performance.now():0)/1000,!!moving,false,!!running,speed,Number.isFinite(jumpY)&&jumpY>0.08);
   nft.position.y=Number.isFinite(jumpY)?jumpY:0;
   return;
  }
  const actor=explorer?.userData?.communityActor;
  if(!actor)return;
  // This remains cosmetic: authoritative movement, jumping and aiming come
  // from the existing Homefront input/network simulation.
  const airborne=Number.isFinite(jumpY)&&jumpY>0.08;
  const clip=airborne&&actor.jump?actor.jump:moving?(running?actor.run:actor.walk):actor.idle;
  if(clip&&clip!==actor.current){
   const action=actor.mixer.clipAction(clip);
   const prev=actor.action,loop=c=>c===actor.walk||c===actor.run;
   action.reset();
   // walk <-> run keep the step cycle (feet stay where they are) instead of restarting at frame 0
   if(GC.on&&prev&&loop(clip)&&loop(actor.current)&&prev.getClip().duration>0)action.time=(prev.time/prev.getClip().duration%1)*clip.duration;
   action.fadeIn(.16).play();
   actor.action?.fadeOut(.16);
   actor.action=action;actor.current=clip;
  }
  if(GC.on&&actor.clipV&&actor.action){const v=actor.current===actor.run?actor.clipV.run:actor.current===actor.walk?actor.clipV.walk:0;
   const ws=actor.visual.getWorldScale?.(_ws).x||1;
   actor.action.timeScale=v>1e-4&&Number.isFinite(speed)&&speed>.05?Math.max(.35,Math.min(2.4,speed/(v*ws))):1;}
  actor.mixer.update(Math.min(.05,Math.max(0,dt)));
  actor.visual.position.y=Number.isFinite(jumpY)?jumpY:0;
 }
 const _ws=new THREE.Vector3();
 function clearActors(){
  for(const actor of actors)actor.mixer.stopAllAction();
  actors.clear();
 }
 return {load,attachWorld,decorateExplorer,animateExplorer,clearExplorer,clearActors,preloadNftArt,models};
}
