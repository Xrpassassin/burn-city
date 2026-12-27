import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createFirekeeperEmbers} from './firekeeper-ember-effect.mjs';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const stage=document.querySelector('#stage'),badge=document.querySelector('#badge'),metrics=document.querySelector('#metrics');
const scene=new THREE.Scene();scene.background=new THREE.Color(0x242a24);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.32;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;stage.append(renderer.domElement);
const camera=new THREE.PerspectiveCamera(37,1,.03,25);camera.position.set(1.9,1.45,-3.6);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.94,0);controls.enablePan=false;controls.minDistance=1.4;controls.maxDistance=6;controls.enableDamping=true;controls.dampingFactor=.1;controls.update();
const ambient=new THREE.HemisphereLight(0xeff5e2,0x434033,2.1);scene.add(ambient);
const key=new THREE.DirectionalLight(0xfff1ce,3.1);key.position.set(-2.6,4.1,-3);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=key.shadow.camera.bottom=-1.6;key.shadow.camera.right=key.shadow.camera.top=1.6;key.shadow.bias=-.0003;scene.add(key);
const fill=new THREE.DirectionalLight(0xd4e5ff,1.5);fill.position.set(2,2,-1.7);scene.add(fill);
const rim=new THREE.DirectionalLight(0xff7a32,2.6);rim.position.set(-1.8,2.6,2.6);scene.add(rim);
const floor=new THREE.Mesh(new THREE.CircleGeometry(1.28,80),new THREE.MeshStandardMaterial({color:0x313832,roughness:.83,metalness:.12}));floor.rotation.x=-Math.PI/2;floor.position.y=-.012;floor.receiveShadow=true;scene.add(floor);
const base=new THREE.Mesh(new THREE.CylinderGeometry(1.29,1.32,.085,80),new THREE.MeshStandardMaterial({color:0x252a26,metalness:.3,roughness:.5}));base.position.y=-.06;scene.add(base);
const ring=new THREE.Mesh(new THREE.TorusGeometry(1.29,.009,8,96),new THREE.MeshStandardMaterial({color:0x976237,metalness:.55,roughness:.6}));ring.rotation.x=-Math.PI/2;ring.position.y=-.006;scene.add(ring);
let model=null,mixer=null,clips=[],lod='near',phase='Rest',paused=false,last=performance.now(),turn=false,request=0,grips=false,gripGuides=[];
const geoReport={};
let effect=null,effectEnabled=false,effectFrame=null,effectStart=performance.now(),lastDisposedEffect=null,restBones=[];
function syncEffect(){if(effect){effect.dispose();lastDisposedEffect=effect.measure();effect=null;}if(effectEnabled&&model){effect=createFirekeeperEmbers({THREE,scene,model,phone:matchMedia("(pointer:coarse)").matches||innerWidth<700,lod});effectStart=performance.now();effectFrame=null;effect.update(0);}}
const loader=new GLTFLoader();
function report(){
 let triangles=0,vertices=0,skins=0,joints=0,atlas=[],metallicRoughnessAtlas=[];
 model.traverse(o=>{if(o.isMesh&&!o.userData.qaGuide){triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;vertices+=o.geometry.attributes.position.count;
 if(o.isSkinnedMesh){skins++;joints=o.skeleton.bones.length;}
 for(const t of [o.material.map,o.material.emissiveMap])if(t?.image)atlas.push([t.image.width,t.image.height]);
 if(o.material.metalnessMap?.image)metallicRoughnessAtlas.push([o.material.metalnessMap.image.width,o.material.metalnessMap.image.height]);}});
 const bounds=new THREE.Box3().setFromObject(model,true);return {triangles,vertices,skins,joints,atlas,metallicRoughnessAtlas,clips:clips.map(x=>x.name),bounds:[bounds.min.toArray(),bounds.max.toArray()]};
}
function load(which){
 const n=++request;badge.textContent='Loading '+which+' geometry…';
 return loader.loadAsync(new URL('../assets/nft-avatars/prototypes/burned-knight-local-'+which+'.glb',import.meta.url).href).then(g=>{
  if(n!==request)return;
  if(model){if(effect){effect.dispose();lastDisposedEffect=effect.measure();effect=null;}mixer.stopAllAction();mixer.uncacheRoot(model);scene.remove(model);
   const geos=new Set(),mats=new Set(),textures=new Set();
   model.traverse(o=>{if(!o.isMesh)return;geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){mats.add(m);for(const t of [m.map,m.emissiveMap,m.metalnessMap,m.roughnessMap])if(t)textures.add(t);}});
   geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
  }
  model=g.scene;clips=g.animations;lod=which;mixer=new THREE.AnimationMixer(model);
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.isSkinnedMesh)o.frustumCulled=false;}});
  scene.add(model);model.updateMatrixWorld(true);restBones=[];model.traverse(o=>{if(o.isBone)restBones.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]);});geoReport[which]=report();
  gripGuides=[];model.traverse(o=>{if(o.isBone&&/^hand[._]?[LR]$/.test(o.name)){const marker=new THREE.Mesh(new THREE.BoxGeometry(.022,.055,.022),new THREE.MeshStandardMaterial({color:0xffb147,emissive:0x7a3105}));marker.name='QA grip '+o.name;marker.userData.qaGuide=true;marker.position.set(0,.035,0);marker.visible=grips;o.add(marker);gripGuides.push(marker);}});
  badge.textContent=(which==='near'?'Near detail':'Far distance')+' · original 3D geometry';
  metrics.textContent=geoReport[which].triangles.toLocaleString()+' triangles · '+geoReport[which].joints+' joints · '+clips.length+' inherited motion clips · 1024² atlas';
  document.querySelectorAll('[data-lod]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lod===which)));play(phase);syncEffect();
  return geoReport[which];});
}
function play(name){
 phase=name;if(!mixer)return; mixer.stopAllAction();
 if(name==='Rest'){for(const [o,p,q,s] of restBones){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s);}model.updateMatrixWorld(true);}
 else{const clip=clips.find(c=>c.name===name);if(!clip)throw new Error('Missing '+name);const a=mixer.clipAction(clip);a.reset().play();}
 document.querySelectorAll('[data-clip]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.clip===name)));
}
document.querySelector('#controls').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.clip){paused=false;play(b.dataset.clip);}if(b.dataset.lod)load(b.dataset.lod);if(b.id==='turn'){turn=!turn;b.setAttribute('aria-pressed',String(turn));}if(b.id==='embers'){effectEnabled=!effectEnabled;syncEffect();b.setAttribute('aria-pressed',String(effectEnabled));}if(b.id==='grips'){grips=!grips;gripGuides.forEach(m=>m.visible=grips);b.setAttribute('aria-pressed',String(grips));}});
function size(){const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(size).observe(stage);size();
function render(){const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;if(!paused)mixer?.update(dt);if(turn&&model)model.rotation.y+=dt*.6;controls.update();scene.updateMatrixWorld(true);effect?.update(effectFrame??(now-effectStart)/1000);renderer.render(scene,camera);requestAnimationFrame(render);}
requestAnimationFrame(render);
window.__firekeeperQA={load,play,geoReport,get model(){return model},get mixer(){return mixer},get clips(){return clips},renderer,camera,scene,controls,
 setEffectFrame(t){effectFrame=t;effect?.update(t);renderer.render(scene,camera);return effect?.measure();},measureEffect(){return effect?.measure()??lastDisposedEffect;},
 setFrame(name,t){play(name);paused=true;if(name!=='Rest')mixer.setTime(t);model.updateMatrixWorld(true);renderer.render(scene,camera);},
 setView(x,y,z,tx=0,ty=.94,tz=0){camera.position.set(x,y,z);controls.target.set(tx,ty,tz);controls.update();renderer.render(scene,camera);},
 measure(){return report();},measureGrips(){scene.updateMatrixWorld(true);return gripGuides.map(m=>({name:m.name,parent:m.parent.name,position:m.getWorldPosition(new THREE.Vector3()).toArray(),local:m.position.toArray(),parentPosition:m.parent.getWorldPosition(new THREE.Vector3()).toArray(),visible:m.visible}));},get ready(){return !!model},get lod(){return lod},get phase(){return phase}};
load('near').catch(e=>{badge.textContent='Asset failed to load';console.error(e);});
