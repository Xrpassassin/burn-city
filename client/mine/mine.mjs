import * as THREE from '../vendor/three/build/three.module.min.js';
import {Mine,CELL,HUB,BAG_CAP,MATERIALS,PICKAXES,nearbyChunks,lookDirection,inHub} from './core.mjs';
import {mineReturnURL} from './city-return.mjs';
import {meshChunk} from './mesh.mjs';
import {makeRockPixels,ROCK_TEXTURE_SIZE,stoneVertexColors,makeRockDetailPixels,rockDetailAttributes,installRockDetail} from './rock-texture.mjs';
import {makeRockReliefPixels,RELIEF_SIZE,rockReliefUVs} from './rock-relief.mjs';
import {createMinePickaxe} from './pickaxe-viewmodel.mjs';
import {installHubFit} from './hub-fitout.mjs';
import {mineVisualSettings} from './visual-settings.mjs';
import {createMoveHold} from './move-hold.mjs';
import {stickVector,walkDelta,lanternIntensity,mineBeamProfile,lockedLook} from './direct-control.mjs';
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
const rockDetail=stonePreview&&new URLSearchParams(location.search).get('rockdetail')!=='0';
const rockRelief=rockDetail&&new URLSearchParams(location.search).get('rockrelief')!=='0';
const hubFit=visuals.hubfit?installHubFit(THREE,scene):null;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=stonePreview ? .86 : 1.2;
const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:.04});
if(stonePreview){
 // One tiny tile, one existing material, no additional meshes or draw calls.
 const size=rockRelief?RELIEF_SIZE:ROCK_TEXTURE_SIZE;
 const rock=new THREE.DataTexture(rockRelief?makeRockReliefPixels():rockDetail?makeRockDetailPixels():makeRockPixels(),size,size,THREE.RGBAFormat);
 rock.wrapS=rock.wrapT=THREE.RepeatWrapping;rock.magFilter=THREE.LinearFilter;rock.minFilter=THREE.LinearMipmapLinearFilter;rock.generateMipmaps=true;rock.needsUpdate=true;
 material.map=rock;if(!rockRelief){material.bumpMap=rock;material.bumpScale=rockDetail?.085:.055;}material.roughness=.96;
 if(rockDetail)installRockDetail(material,{relief:rockRelief});
}
const ambient=new THREE.HemisphereLight(0xb1c5d6,0x493323,stonePreview?.65:1.65);scene.add(ambient);
const lamp=new THREE.PointLight(0xffd6a1,stonePreview?15:30,13,2);scene.add(lamp);
// A soft, finite lamp cone follows the player's gaze rather than lighting
// the rock behind the viewer. One active local light, no shadows or new
// draw/texture allocation. Legacy/button controls keep the original lamp.
const beamEnabled=stonePreview&&new URLSearchParams(location.search).get('minebeam')!=='0';
const beam=beamEnabled?new THREE.SpotLight(0xffe2b7,19,12,.83,.63,2):null;
if(beam){beam.visible=false;scene.add(beam,beam.target);}
function setLampMode(){if(beam){beam.visible=direct;lamp.visible=!direct;}ambient.intensity=stonePreview?.65:1.65;}
const heldTool=pickaxePreview?createMinePickaxe(scene,camera,{reduced:matchMedia('(prefers-reduced-motion: reduce)').matches}):null;
const chunks=new Map(),moveHold=createMoveHold(),pressed=new Set();let faces=0,triangles=0,yaw=0,pitch=0,held=false,activeInput=null,drag=null;
let direct=new URLSearchParams(location.search).get('controls')!=='classic',stick=null,stickAxes=[0,0],lastFrame=now(),impactAt=-Infinity,impactPoint=null,lockEntry=false,climbHold=null;
const impactGeo=new THREE.BufferGeometry(),impactPositions=new Float32Array(36);impactGeo.setAttribute('position',new THREE.BufferAttribute(impactPositions,3));
const impactMaterial=new THREE.PointsMaterial({color:0xb8a18a,size:.055,transparent:true,opacity:0,depthWrite:false});
const dust=new THREE.Points(impactGeo,impactMaterial);dust.visible=false;dust.frustumCulled=false;scene.add(dust);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
function clearStick(){stick=null;stickAxes=[0,0];$('stick').style.setProperty('--stick-x','0px');$('stick').style.setProperty('--stick-y','0px');}
function stopMovement(){moveHold.stop();pressed.clear();clearStick();climbHold=null;}
function stopImpact(){impactAt=-Infinity;impactPoint=null;dust.visible=false;document.querySelector('.reticle').classList.remove('impact');}
function setControlMode(){setLampMode();document.getElementById('mine').classList.toggle('direct',direct);$('control-mode').textContent=direct?'Button controls':'First-person controls';$('control-mode').setAttribute('aria-pressed',String(!direct));$('control-hint').textContent=direct?'WASD · Q/E climb · mouse look · hold mouse/Space to swing':'WASD · arrows look · Q/E lower/climb · hold Space to dig · R surface';}
setControlMode();
$('control-mode').addEventListener('click',()=>{if(mine.climb)return;stopMovement();cancel();drag=null;stopImpact();if(document.pointerLockElement===canvas)document.exitPointerLock();direct=!direct;setControlMode();}); // no audio playback in this practice.
const direction=()=>lookDirection(yaw,pitch);
function remove(k){const old=chunks.get(k);if(!old)return;if(old.mesh){scene.remove(old.mesh);old.mesh.geometry.dispose();}chunks.delete(k);}
function updateChunks(dirty=[],reset=false){
 if(reset)for(const k of [...chunks.keys()])remove(k);
 const wanted=new Set(nearbyChunks(mine.pos));for(const k of [...chunks.keys()])if(!wanted.has(k))remove(k);
 for(const k of dirty)if(wanted.has(k))remove(k);
 for(const k of wanted){if(chunks.has(k))continue;
  const m=meshChunk((...p)=>mine.cell(...p),...k.split(',').map(Number));let mesh=null;
  if(m.faces){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(m.positions,3));geo.setAttribute('normal',new THREE.BufferAttribute(m.normals,3));const detail=rockDetail?rockDetailAttributes(m,CELL,MATERIALS):null;geo.setAttribute('color',new THREE.BufferAttribute(detail?detail.colors:stonePreview?stoneVertexColors(m,CELL):m.colors,3));if(stonePreview)geo.setAttribute('uv',new THREE.BufferAttribute(rockRelief?rockReliefUVs(m):detail?detail.uvs:m.uvs,2));if(detail)geo.setAttribute('rockOre',new THREE.BufferAttribute(detail.oreMask,1,true));geo.setIndex(new THREE.BufferAttribute(m.indices,1));geo.computeBoundingSphere();
   mesh=new THREE.Mesh(geo,material);mesh.name='rock chunk '+k;scene.add(mesh);}
  chunks.set(k,{mesh,faces:m.faces});
 }
 faces=[...chunks.values()].reduce((n,c)=>n+c.faces,0);triangles=faces*2;
}
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;if(w<1||h<1)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe(canvas);resize();
function pose(){camera.position.fromArray(mine.eye());const d=direction();camera.lookAt(camera.position.x+d[0],camera.position.y+d[1],camera.position.z+d[2]);lamp.position.copy(camera.position);lamp.position.y+=.2;
 if(beam){beam.position.copy(camera.position);beam.position.y+=.14;beam.target.position.set(camera.position.x+d[0]*3.5,camera.position.y+d[1]*3.5,camera.position.z+d[2]*3.5);}
}
function setHeld(v){held=v;$('dig').classList.toggle('held',v);}
function cancel(){activeInput=null;setHeld(false);mine.cancel();}
function visualEpoch(old){if(mine.epoch===old)return false;stopMovement();cancel();drag=null;stopImpact();yaw=0;pitch=0;updateChunks([],true);pose();return true;}
function move(dx,dd,dz){cancel();const old=mine.epoch,moved=mine.move(dx,dd,dz,now());if(!visualEpoch(old)){updateChunks();pose();}return moved;}
function beginClimb(dd){const old=mine.epoch,started=mine.beginClimb(dd,now());visualEpoch(old);return started;}
function climbDirection(){const key=Number(pressed.has('KeyQ'))-Number(pressed.has('KeyE')),touch=climbHold?.dd||0;return Math.sign(key+touch);}
function releaseClimb(id){if(climbHold?.id===id)climbHold=null;}
function relative(f,s){const k=Math.round(yaw/(Math.PI/2)),dx=Math.round(Math.sin(k*Math.PI/2)),dz=Math.round(Math.cos(k*Math.PI/2));return move(f*dx-s*dz,0,f*dz+s*dx);}
function aim(dy,dp){if(!direct){moveHold.stop();cancel();}yaw=(yaw+dy)%(Math.PI*2);pitch=Math.max(-1.38,Math.min(1.38,pitch+dp));pose();}
function surface(){stopMovement();cancel();drag=null;stopImpact();if(document.pointerLockElement===canvas)document.exitPointerLock();const old=mine.epoch;mine.surface(now());updateChunks([],mine.epoch!==old);yaw=0;pitch=0;pose();}
function begin(input){if(held)return;if(!direct)moveHold.stop();const old=mine.epoch;
 if(direct){activeInput=input;setHeld(true);if(!pressed.size&&!stickAxes.some(Boolean)&&!mine.climb&&!climbHold)mine.begin(direction(),now());}else if(mine.begin(direction(),now())){activeInput=input;setHeld(true);}visualEpoch(old);}
function impact(result,t){if(!direct)return;const d=direction(),origin=mine.eye();impactPoint=origin.map((v,i)=>v+d[i]*Math.max(0,result.dist-.045));impactAt=t;impactMaterial.color.setHex(MATERIALS[result.material].color);}
function paintImpact(t){const age=(t-impactAt)/1000,show=direct&&impactPoint&&age<.50&&age>=0;document.querySelector('.reticle').classList.toggle('impact',!!show&&age<.14);dust.visible=!!show&&!reducedMotion;
 if(!dust.visible)return;for(let i=0;i<12;i++){const a=i*2.399963,spread=.6+((i*7)%11)*.09;impactPositions[i*3]=impactPoint[0]+Math.cos(a)*age*spread;impactPositions[i*3+1]=impactPoint[1]+(.55+Math.sin(a)*.6)*age-3*age*age;impactPositions[i*3+2]=impactPoint[2]+Math.sin(a)*age*spread;}impactGeo.attributes.position.needsUpdate=true;impactMaterial.opacity=Math.max(0,1-age/.50);}

const step=Math.PI/12;
const actions={
 'turn-left':()=>aim(Math.PI/2,0),forward:()=>relative(1,0),'turn-right':()=>aim(-Math.PI/2,0),rise:()=>direct?beginClimb(-1):move(0,-1,0),
 left:()=>relative(0,-1),back:()=>relative(-1,0),right:()=>relative(0,1),lower:()=>direct?beginClimb(1):move(0,1,0),
 'aim-up':()=>aim(0,step),'aim-down':()=>aim(0,-step),surface,
 sell:()=>{cancel();const old=mine.epoch;mine.sell(now());visualEpoch(old);},
 upgrade:()=>{cancel();const old=mine.epoch;mine.upgrade(now());visualEpoch(old);}
};
let surfacePointerHandled=false;
const movement=new Set(['forward','left','back','right','rise','lower']),vertical=new Set(['rise','lower']);
for(const [id,action] of Object.entries(actions)){
 const button=$(id);
 if(!movement.has(id)){button.addEventListener('click',e=>{if(id==='surface'&&(e.detail>0||e.pointerType)&&(direct||surfacePointerHandled)){surfacePointerHandled=false;return;}moveHold.stop();action();});continue;}
 button.classList.add('move-hold');button.title='Tap or hold to move';button.setAttribute('aria-description','Hold for repeated movement until blocked.');
 button.addEventListener('pointerdown',e=>{
  if(e.button!==0||moveHold.active)return;
  if(direct&&vertical.has(id)){if(climbHold)return;e.preventDefault();try{button.setPointerCapture(e.pointerId);}catch{}climbHold={id:e.pointerId,dd:id==='rise'?-1:1};climbDirection()&&beginClimb(climbDirection());return;}
  e.preventDefault();try{button.setPointerCapture(e.pointerId);}catch{}
  moveHold.begin(e.pointerId,now(),action);
 });
 // The pointer already made its first step; only keyboard/AT click is new.
 button.addEventListener('click',e=>{if(e.detail>0||e.pointerType)return;moveHold.stop();action();});
 button.addEventListener('lostpointercapture',e=>{moveHold.stop(e.pointerId);releaseClimb(e.pointerId);});
}
for(const name of ['pointerup','pointercancel'])window.addEventListener(name,e=>{moveHold.stop(e.pointerId);releaseClimb(e.pointerId);},true);
// A second finger can escape while the primary finger is holding Dig.
// Ordinary click/keyboard activation still uses the same idempotent action.
$('surface').addEventListener('pointerdown',e=>{surfacePointerHandled=false;if(e.button===0&&(direct||held||moveHold.active||stick!==null||pressed.size)){surfacePointerHandled=true;e.preventDefault();surface();}});
const dig=$('dig');
dig.addEventListener('pointerdown',e=>{if((!direct&&!e.isPrimary)||e.button!==0||held)return;e.preventDefault();dig.setPointerCapture(e.pointerId);begin(['pointer',e.pointerId]);});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])dig.addEventListener(ev,e=>{if(activeInput?.[0]==='pointer'&&activeInput[1]===e.pointerId)cancel();});
dig.addEventListener('keydown',e=>{if((e.code==='Space'||e.code==='Enter')&&!e.repeat){e.preventDefault();begin(['key',e.code]);}});
dig.addEventListener('keyup',e=>{if(activeInput?.[0]==='key'&&activeInput[1]===e.code){e.preventDefault();cancel();}});
const stickButton=$('stick');
function updateStick(e){const r=stickButton.getBoundingClientRect(),dx=e.clientX-r.x-r.width/2,dy=e.clientY-r.y-r.height/2,rad=Math.min(r.width,r.height)*.33;stickAxes=stickVector(dx,dy,rad);stickButton.style.setProperty('--stick-x',Math.round(stickAxes[0]*rad)+'px');stickButton.style.setProperty('--stick-y',Math.round(-stickAxes[1]*rad)+'px');}
stickButton.addEventListener('pointerdown',e=>{if(!direct||stick!==null||e.button!==0)return;e.preventDefault();stick=e.pointerId;stickButton.setPointerCapture(e.pointerId);updateStick(e);});
stickButton.addEventListener('pointermove',e=>{if(stick===e.pointerId)updateStick(e);});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])stickButton.addEventListener(ev,e=>{if(stick===e.pointerId)clearStick();});
canvas.addEventListener('pointerdown',e=>{if((!direct&&!e.isPrimary)||e.button!==0||drag)return;canvas.focus({preventScroll:true});
 if(direct&&e.pointerType==='mouse'&&document.pointerLockElement===canvas){e.preventDefault();begin(['pointer',e.pointerId]);return;}
 if(!direct){moveHold.stop();cancel();}canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
 if(direct&&e.pointerType==='mouse'&&canvas.requestPointerLock){try{const r=canvas.requestPointerLock();r?.catch(()=>{});}catch{}}});
document.addEventListener('pointerlockchange',()=>{drag=null;lockEntry=document.pointerLockElement===canvas;if(!lockEntry){stopMovement();cancel();}});
document.addEventListener('mousemove',e=>{if(direct&&document.pointerLockElement===canvas){const [dy,dp]=lockedLook(e.movementX,e.movementY,lockEntry);lockEntry=false;if(dy||dp)aim(dy,dp);}});
window.addEventListener('pointerup',e=>{if(activeInput?.[0]==='pointer'&&activeInput[1]===e.pointerId)cancel();},true);
window.addEventListener('pointercancel',e=>{if(activeInput?.[0]==='pointer'&&activeInput[1]===e.pointerId)cancel();},true);
canvas.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;aim(-dx*.006,(direct?-dy:dy)*.006);});
for(const ev of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(ev,e=>{if(drag?.id===e.pointerId)drag=null;});
const keys={KeyW:actions.forward,KeyS:actions.back,KeyA:actions.left,KeyD:actions.right,KeyQ:actions.lower,KeyE:actions.rise,
 ArrowLeft:()=>aim(step,0),ArrowRight:()=>aim(-step,0),ArrowUp:actions['aim-up'],ArrowDown:actions['aim-down'],KeyR:surface};
window.addEventListener('keydown',e=>{
 if(e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement){if(e.code==='Space'||e.code==='Enter')return;}
 if(e.code==='Space'){e.preventDefault();if(!e.repeat)begin(['key','Space']);return;}
 if(direct&&['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE'].includes(e.code)){e.preventDefault();pressed.add(e.code);if(!e.repeat&&(e.code==='KeyQ'||e.code==='KeyE')&&climbDirection())beginClimb(climbDirection());return;}
 if(keys[e.code]){e.preventDefault();moveHold.stop();if(!e.repeat||e.code!=='KeyR')keys[e.code]();}
});
window.addEventListener('keyup',e=>{pressed.delete(e.code);if(activeInput?.[0]==='key'&&activeInput[1]===e.code){e.preventDefault();cancel();}});
window.addEventListener('blur',()=>{stopMovement();cancel();drag=null;});document.addEventListener('visibilitychange',()=>{if(document.hidden){stopMovement();cancel();drag=null;stopImpact();}});
window.addEventListener('pagehide',()=>{stopMovement();cancel();stopImpact();});
function text(id,s){const e=$(id);if(e.textContent!==s)e.textContent=s;}
function hud(){
 const s=mine.snapshot(),hit=mine.target(direction()),m=hit&&MATERIALS[hit.material],sec=Math.ceil(s.remaining/1000),next=PICKAXES[s.tier+1];
 // First-person players can stand close to rock: keep actual texture readable.
 const lampBase=stonePreview?15:30;
 if(beam?.visible){const p=mineBeamProfile(s.world.x,s.world.z,s.depthM,hit?.dist);ambient.intensity=p.ambient;beam.intensity=p.intensity;}
 else lamp.intensity=direct?lanternIntensity(lampBase,hit?.dist):lampBase;
 text('depth',Math.max(0,s.depthM-HUB.d*CELL).toFixed(1)+' m');$('control-mode').disabled=direct&&!!s.climbing;
 text('cargo',s.bag+'/'+BAG_CAP);text('credits',String(s.credits));text('timer',String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0'));
 text('tool',PICKAXES[s.tier].name+' pickaxe');text('sell',s.worth?'Sell · '+s.worth:'Sell ore');$('sell').disabled=!!s.climbing||!s.hub||!s.worth;
 text('upgrade',next?'Upgrade · '+next.cost:'Max tool');$('upgrade').disabled=!!s.climbing||!s.hub||!next||s.credits<next.cost;
 text('location',inHub(s.pos)?'SAFE HUB':'MINE · LOCAL');text('target',!m?'Open passage':m.tier===99?'Protected rock':m.label+(m.tier>s.tier?' · '+PICKAXES[m.tier].name+' required':''));
 // The progress and instruction belong to the same active native hold.
 // Keep the live status static during a hold; the accessible progress
 // element reports its real value without repeatedly announcing messages.
 const extracting=held&&s.pending;
 $('mining-meter').hidden=!extracting;
 text('message',extracting&&m?'Extracting '+m.label+' · keep holding':s.note||(direct?'Move freely · aim at rock · hold to swing.':'Clear head + feet to move. Surface preserves cargo.'));$('progress').value=mine.progress();
}
let frames=0;
function frame(){
 requestAnimationFrame(frame);const t=now();
 const old=mine.epoch;if(mine.advance(t))visualEpoch(old);
 moveHold.advance(t);
 const seconds=Math.max(0,(t-lastFrame)/1000);lastFrame=t;
 const climbWasActive=!!mine.climb;
 if(direct&&climbWasActive){const p=mine.pos;if(mine.climbStep(seconds,t)){if(p.d!==mine.pos.d)updateChunks();pose();}}
 const nextClimb=direct&&!climbWasActive&&!mine.climb?climbDirection():0;if(nextClimb)beginClimb(nextClimb);
 const climbingFrame=climbWasActive||!!mine.climb;
 const [dx,dz]=direct&&!climbingFrame?walkDelta(yaw,stickAxes[0]+Number(pressed.has('KeyD'))-Number(pressed.has('KeyA')),stickAxes[1]+Number(pressed.has('KeyW'))-Number(pressed.has('KeyS')),seconds):[0,0];
 let walking=false;if(dx||dz){const p=mine.pos;walking=mine.walk(dx,dz,t);if(walking){if(p.x!==mine.pos.x||p.z!==mine.pos.z)updateChunks();pose();}}
 if(held&&!walking&&!climbingFrame){
  if(mine.pending){const result=mine.finish(direction(),t);if(result){updateChunks(result.dirty);impact(result,t);if(!direct){setHeld(false);activeInput=null;}}else if(!mine.pending&&!direct){setHeld(false);activeInput=null;}}
  else if(direct&&t-impactAt>180)mine.begin(direction(),t);
 }
 paintImpact(t);hud();heldTool?.update(mine.tier,direct&&t-impactAt<130?1:mine.progress(),held&&!!mine.pending||direct&&t-impactAt<130,direct);renderer.render(scene,camera);frames++;
}
updateChunks();pose();frame();
// Read-only diagnostics exist only for native acceptance; nothing here can
// mutate time, terrain, economy, player or camera.
if(new URLSearchParams(location.search).get('debug')==='1')window.__mineDebug={snapshot:()=>({...mine.snapshot(),target:mine.target(direction()),yaw,pitch,eye:camera.position.toArray(),loadedChunks:chunks.size,meshChunks:[...chunks.values()].filter(c=>c.mesh).length,faces,triangles,draws:renderer.info.render.calls,renderTriangles:renderer.info.render.triangles,renderTextures:renderer.info.memory.textures,renderGeometries:renderer.info.memory.geometries,frames,visuals:{...visuals},rockDetail,rockRelief,rockTextureSize:material.map?.image?.width||0,controls:direct?'direct':'classic',impact:!!impactPoint&&now()-impactAt<500,impactPoint:impactPoint?.slice()??null,lighting:{mode:beam?.visible?'beam':'point',localLights:Number(lamp.visible)+Number(!!beam?.visible),ambient:ambient.intensity,intensity:beam?.visible?beam.intensity:lamp.intensity,distance:beam?.visible?beam.distance:lamp.distance,position:(beam?.visible?beam:lamp).position.toArray(),target:beam?.visible?beam.target.position.toArray():null,angle:beam?.visible?beam.angle:null,shadow:beam?.visible?beam.castShadow:lamp.castShadow},pickaxe:heldTool?.read()??null,hubFit:hubFit?.read()??null})};
