import * as THREE from '../vendor/three/build/three.module.min.js';
import {Mine,CELL,HUB,BAG_CAP,MATERIALS,PICKAXES,nearbyChunks,eye,lookDirection,inHub} from './core.mjs';
import {mineReturnURL} from './city-return.mjs';
import {meshChunk} from './mesh.mjs';
import {makeRockPixels,ROCK_TEXTURE_SIZE,stoneVertexColors} from './rock-texture.mjs';
import {createMinePickaxe} from './pickaxe-viewmodel.mjs';
import {installHubFit} from './hub-fitout.mjs';
import {mineVisualSettings} from './visual-settings.mjs';
import {createMoveHold} from './move-hold.mjs';
const $=x=>document.getElementById(x),canvas=$('world'),now=()=>performance.now();
try{$('city-return').href=mineReturnURL(location.href,sessionStorage);}catch{}
// Set the return link before attempting WebGL so even an unavailable renderer can return.
const mine=new Mine(now()),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(67,1,.05,75);
scene.background=new THREE.Color(0x111820);scene.fog=new THREE.FogExp2(0x111820,.028);
let renderer;
try{renderer=new THREE.WebGLRenderer({canvas,antialias:false,alpha:false});}
catch(error){$('message').textContent='3D rendering is unavailable on this device. Return to City.';document.querySelectorAll('button').forEach(b=>b.disabled=true);throw error;}
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.4));renderer.outputColorSpace=THREE.SRGBColorSpace;
const visuals=mineVisualSettings(location.search);
const stonePreview=visuals.stone,pickaxePreview=visuals.pickaxe;
const hubFit=visuals.hubfit?installHubFit(THREE,scene):null;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=stonePreview ? .86 : 1.2;
const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:.04});
if(stonePreview){
 // One tiny tile, one existing material, no additional meshes or draw calls.
 const rock=new THREE.DataTexture(makeRockPixels(),ROCK_TEXTURE_SIZE,ROCK_TEXTURE_SIZE,THREE.RGBAFormat);
 rock.wrapS=rock.wrapT=THREE.RepeatWrapping;rock.magFilter=THREE.LinearFilter;rock.minFilter=THREE.LinearMipmapLinearFilter;rock.generateMipmaps=true;rock.needsUpdate=true;
 material.map=rock;material.bumpMap=rock;material.bumpScale=.055;material.roughness=.96;
}
scene.add(new THREE.HemisphereLight(0xb1c5d6,0x493323,stonePreview ? .65 : 1.65));
const lamp=new THREE.PointLight(0xffd6a1,stonePreview?15:30,13,2);scene.add(lamp);
const heldTool=pickaxePreview?createMinePickaxe(scene,camera,{reduced:matchMedia('(prefers-reduced-motion: reduce)').matches}):null;
const chunks=new Map(),moveHold=createMoveHold();let faces=0,triangles=0,yaw=0,pitch=0,held=false,activeInput=null,drag=null; // no audio playback in this practice.
const direction=()=>lookDirection(yaw,pitch);
function remove(k){const old=chunks.get(k);if(!old)return;if(old.mesh){scene.remove(old.mesh);old.mesh.geometry.dispose();}chunks.delete(k);}
function updateChunks(dirty=[],reset=false){
 if(reset)for(const k of [...chunks.keys()])remove(k);
 const wanted=new Set(nearbyChunks(mine.pos));for(const k of [...chunks.keys()])if(!wanted.has(k))remove(k);
 for(const k of dirty)if(wanted.has(k))remove(k);
 for(const k of wanted){if(chunks.has(k))continue;
  const m=meshChunk((...p)=>mine.cell(...p),...k.split(',').map(Number));let mesh=null;
  if(m.faces){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(m.positions,3));geo.setAttribute('normal',new THREE.BufferAttribute(m.normals,3));geo.setAttribute('color',new THREE.BufferAttribute(stonePreview?stoneVertexColors(m,CELL):m.colors,3));if(stonePreview)geo.setAttribute('uv',new THREE.BufferAttribute(m.uvs,2));geo.setIndex(new THREE.BufferAttribute(m.indices,1));geo.computeBoundingSphere();
   mesh=new THREE.Mesh(geo,material);mesh.name='rock chunk '+k;scene.add(mesh);}
  chunks.set(k,{mesh,faces:m.faces});
 }
 faces=[...chunks.values()].reduce((n,c)=>n+c.faces,0);triangles=faces*2;
}
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;if(w<1||h<1)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe(canvas);resize();
function pose(){camera.position.fromArray(eye(mine.pos));const d=direction();camera.lookAt(camera.position.x+d[0],camera.position.y+d[1],camera.position.z+d[2]);lamp.position.copy(camera.position);lamp.position.y+=.2;}
function setHeld(v){held=v;$('dig').classList.toggle('held',v);}
function cancel(){activeInput=null;setHeld(false);mine.cancel();}
function visualEpoch(old){if(mine.epoch===old)return false;moveHold.stop();cancel();drag=null;yaw=0;pitch=0;updateChunks([],true);pose();return true;}
function move(dx,dd,dz){cancel();const old=mine.epoch,moved=mine.move(dx,dd,dz,now());if(!visualEpoch(old)){updateChunks();pose();}return moved;}
function relative(f,s){const k=Math.round(yaw/(Math.PI/2)),dx=Math.round(Math.sin(k*Math.PI/2)),dz=Math.round(Math.cos(k*Math.PI/2));return move(f*dx-s*dz,0,f*dz+s*dx);}
function aim(dy,dp){moveHold.stop();cancel();yaw=(yaw+dy)%(Math.PI*2);pitch=Math.max(-1.38,Math.min(1.38,pitch+dp));pose();}
function surface(){moveHold.stop();cancel();const old=mine.epoch;mine.surface(now());updateChunks([],mine.epoch!==old);yaw=0;pitch=0;pose();}
function begin(input){if(held)return;moveHold.stop();const old=mine.epoch;if(mine.begin(direction(),now())){activeInput=input;setHeld(true);}visualEpoch(old);}
const step=Math.PI/12;
const actions={
 'turn-left':()=>aim(Math.PI/2,0),forward:()=>relative(1,0),'turn-right':()=>aim(-Math.PI/2,0),rise:()=>move(0,-1,0),
 left:()=>relative(0,-1),back:()=>relative(-1,0),right:()=>relative(0,1),lower:()=>move(0,1,0),
 'aim-up':()=>aim(0,step),'aim-down':()=>aim(0,-step),surface,
 sell:()=>{cancel();const old=mine.epoch;mine.sell(now());visualEpoch(old);},
 upgrade:()=>{cancel();const old=mine.epoch;mine.upgrade(now());visualEpoch(old);}
};
const movement=new Set(['forward','left','back','right','rise','lower']);
for(const [id,action] of Object.entries(actions)){
 const button=$(id);
 if(!movement.has(id)){button.addEventListener('click',()=>{moveHold.stop();action();});continue;}
 button.classList.add('move-hold');button.title='Tap or hold to move';button.setAttribute('aria-description','Hold for repeated movement until blocked.');
 button.addEventListener('pointerdown',e=>{
  if(e.button!==0||moveHold.active)return;e.preventDefault();
  try{button.setPointerCapture(e.pointerId);}catch{}
  moveHold.begin(e.pointerId,now(),action);
 });
 // The pointer already made its first step; only keyboard/AT click is new.
 button.addEventListener('click',e=>{if(e.detail>0||e.pointerType)return;moveHold.stop();action();});
 button.addEventListener('lostpointercapture',e=>moveHold.stop(e.pointerId));
}
for(const name of ['pointerup','pointercancel'])window.addEventListener(name,e=>moveHold.stop(e.pointerId),true);
// A second finger can escape while the primary finger is holding Dig.
// Ordinary click/keyboard activation still uses the same idempotent action.
$('surface').addEventListener('pointerdown',e=>{if(held||moveHold.active){e.preventDefault();surface();}});
const dig=$('dig');
dig.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;e.preventDefault();dig.setPointerCapture(e.pointerId);begin(['pointer',e.pointerId]);});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])dig.addEventListener(ev,e=>{if(activeInput?.[0]==='pointer'&&activeInput[1]===e.pointerId)cancel();});
dig.addEventListener('keydown',e=>{if((e.code==='Space'||e.code==='Enter')&&!e.repeat){e.preventDefault();begin(['key',e.code]);}});
dig.addEventListener('keyup',e=>{if(activeInput?.[0]==='key'&&activeInput[1]===e.code){e.preventDefault();cancel();}});
canvas.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;moveHold.stop();cancel();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};});
canvas.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;aim(-dx*.006,dy*.006);});
for(const ev of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(ev,e=>{if(drag?.id===e.pointerId)drag=null;});
const keys={KeyW:actions.forward,KeyS:actions.back,KeyA:actions.left,KeyD:actions.right,KeyQ:actions.lower,KeyE:actions.rise,
 ArrowLeft:()=>aim(step,0),ArrowRight:()=>aim(-step,0),ArrowUp:actions['aim-up'],ArrowDown:actions['aim-down'],KeyR:surface};
window.addEventListener('keydown',e=>{
 if(e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement){if(e.code==='Space'||e.code==='Enter')return;}
 if(e.code==='Space'){e.preventDefault();if(!e.repeat)begin(['key','Space']);return;}
 if(keys[e.code]){e.preventDefault();moveHold.stop();if(!e.repeat||e.code!=='KeyR')keys[e.code]();}
});
window.addEventListener('keyup',e=>{if(activeInput?.[0]==='key'&&activeInput[1]===e.code){e.preventDefault();cancel();}});
window.addEventListener('blur',()=>{moveHold.stop();cancel();drag=null;});document.addEventListener('visibilitychange',()=>{if(document.hidden){moveHold.stop();cancel();drag=null;}});
window.addEventListener('pagehide',()=>{moveHold.stop();cancel();});
function text(id,s){const e=$(id);if(e.textContent!==s)e.textContent=s;}
function hud(){
 const s=mine.snapshot(),hit=mine.target(direction()),m=hit&&MATERIALS[hit.material],sec=Math.ceil(s.remaining/1000),next=PICKAXES[s.tier+1];
 text('depth',Math.max(0,(s.pos.d-HUB.d)*CELL).toFixed(1)+' m');
 text('cargo',s.bag+'/'+BAG_CAP);text('credits',String(s.credits));text('timer',String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0'));
 text('tool',PICKAXES[s.tier].name+' pickaxe');text('sell',s.worth?'Sell · '+s.worth:'Sell ore');$('sell').disabled=!s.hub||!s.worth;
 text('upgrade',next?'Upgrade · '+next.cost:'Max tool');$('upgrade').disabled=!s.hub||!next||s.credits<next.cost;
 text('location',inHub(s.pos)?'SAFE HUB':'MINE · LOCAL');text('target',!m?'Open passage':m.tier===99?'Protected rock':m.label+(m.tier>s.tier?' · '+PICKAXES[m.tier].name+' required':''));
 // The progress and instruction belong to the same active native hold.
 // Keep the live status static during a hold; the accessible progress
 // element reports its real value without repeatedly announcing messages.
 const extracting=held&&s.pending;
 $('mining-meter').hidden=!extracting;
 text('message',extracting&&m?'Extracting '+m.label+' · keep holding':s.note||'Clear head + feet to move. Surface preserves cargo.');$('progress').value=mine.progress();
}
let frames=0;
function frame(){
 requestAnimationFrame(frame);const t=now();
 const old=mine.epoch;if(mine.advance(t))visualEpoch(old);
 moveHold.advance(t);
 if(held&&mine.pending){
  const result=mine.finish(direction(),t);
  if(result){updateChunks(result.dirty);setHeld(false);activeInput=null;}
  else if(!mine.pending){setHeld(false);activeInput=null;}
 }
 hud();heldTool?.update(mine.tier,mine.progress(),held&&!!mine.pending);renderer.render(scene,camera);frames++;
}
updateChunks();pose();frame();
// Read-only diagnostics exist only for native acceptance; nothing here can
// mutate time, terrain, economy, player or camera.
if(new URLSearchParams(location.search).get('debug')==='1')window.__mineDebug={snapshot:()=>({...mine.snapshot(),target:mine.target(direction()),yaw,pitch,eye:camera.position.toArray(),loadedChunks:chunks.size,meshChunks:[...chunks.values()].filter(c=>c.mesh).length,faces,triangles,draws:renderer.info.render.calls,renderTriangles:renderer.info.render.triangles,renderTextures:renderer.info.memory.textures,renderGeometries:renderer.info.memory.geometries,frames,visuals:{...visuals},pickaxe:heldTool?.read()??null,hubFit:hubFit?.read()??null})};
