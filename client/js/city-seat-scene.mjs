import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {advanceCitySeat,seatBoneKey,seatDriverBends,seatDriverCompactBends,seatDriverCabin,seatDriverCompact,seatDriverScale,seatDriverSpine,seatDriverStepDirection,seatDriverStride,seatDriverVisual} from './city-seat-handoff.mjs';

// Only one nearby authored NPC car and one visual actor may be mounted.
export function citySeatScene(c,{groupName='NPC vehicle handoff'}={}) {
 const group=new THREE.Group();group.name=groupName;group.visible=false;c.S.add(group);
 const actor=new THREE.Group();group.add(actor);
 const hinge=new THREE.Group();hinge.visible=false;group.add(hinge);
 const paint=new THREE.MeshStandardMaterial({color:0xda7844,roughness:.42});
 const glass=new THREE.MeshStandardMaterial({color:0x19242b,roughness:.22});
 const panel=new THREE.Mesh(new THREE.BoxGeometry(.065,.46,.91),paint);panel.position.set(0,0,-.455);hinge.add(panel);
 const windowPanel=new THREE.Mesh(new THREE.BoxGeometry(.045,.37,.84),glass);windowPanel.position.set(0,.39,-.455);hinge.add(windowPanel);
 const manager=new THREE.LoadingManager();
 if(c.MOBILE||c.TIER==='low')manager.setURLModifier(u=>u.replace(/-tex\//,'-tex-512/'));
 let load=null, model=null, active=null, failed=false, observerFrame=null, renderedObserver=null;
 const bones={},bends=Object.entries(seatDriverBends),compactBends=Object.entries(seatDriverCompactBends);
 const prepare=()=>load??=new GLTFLoader(manager).loadAsync(new URL('../assets/citizens/casual-m-b.gltf?gait=4',import.meta.url).href).then(g=>{
  model=g.scene;model.scale.setScalar(seatDriverScale);actor.add(model);
  const meshes=[];model.traverse(o=>{if(o.isBone)bones[seatBoneKey(o.name)]={node:o,rest:o.quaternion.clone()};if(o.isSkinnedMesh)meshes.push(o);});
  const mesh=meshes[0];
  // Fail closed if a future replacement rig lacks the required limbs or no
  // longer fits the actual authored cabin. This is one asset-load check,
  // not a per-frame skin/geometry operation.
  if(meshes.length!==1||!mesh?.geometry.index||!mesh.geometry.attributes.position||!bones.spine||!bones.chest||!['L','R'].every(side=>Object.keys(seatDriverBends).every(key=>bones[key+side])))return rejectModel();
  const v=new THREE.Vector3(),p=mesh.geometry.attributes.position,indices=new Set(mesh.geometry.index.array);
  const bounds=type=>{
   driverBones(type,1,0);actor.updateMatrixWorld(true);mesh.skeleton.update();
   const body=new THREE.Box3().makeEmpty(),upper=new THREE.Box3().makeEmpty();
   for(const i of indices){
    mesh.applyBoneTransform(i,v.fromBufferAttribute(p,i));mesh.localToWorld(v);actor.worldToLocal(v);body.expandByPoint(v);
    if(p.getY(i)>1.3)upper.expandByPoint(v);
   }
   return {body,upper};
  };
  const fitted=[bounds(2),bounds(0)];
  for(let i=0;i<6;i++){
   const [x,y,z,roof,side,floor,back,front,compact]=seatDriverCabin(i),{body,upper}=fitted[+compact];
   if(![...body.min.toArray(),...body.max.toArray(),...upper.min.toArray(),...upper.max.toArray()].every(Number.isFinite)
     ||body.max.y+y>roof||body.min.y+y<floor||body.max.x+x>side||body.min.x+x<-.55||upper.min.z+z<back||upper.max.z+z>front)return rejectModel();
  }
  driverBones(2,0,0);
  const after=mesh.onAfterRender;
  mesh.onAfterRender=function(...args){
   after?.apply(this,args);
   if(observerFrame&&group.visible)renderedObserver=observerFrame;
  };
 }).catch(rejectModel);
 function rejectModel(){if(model)actor.remove(model);model=null;failed=true;group.visible=false;hinge.visible=false;}
 const axis=new THREE.Vector3(1,0,0), spin=new THREE.Quaternion(), priorView=new THREE.Quaternion();
 function poseBone(name,x){const b=bones[seatBoneKey(name)];if(b)b.node.quaternion.copy(b.rest).multiply(spin.setFromAxisAngle(axis,x));}
 function driverBones(type,fold,stumble,exit=0,direction=-1){
  const compact=seatDriverCompact(type);
  for(const side of ['L','R']){
   const stride=seatDriverStride(exit,direction,side);
   for(const [key,v] of compact?compactBends:bends)
    poseBone(key+side,v*fold-(key==='upperarm'?.18*stumble:0)+stride[key]);
  }
  poseBone('spine',compact?seatDriverSpine.spine*fold:0);poseBone('chest',compact?seatDriverSpine.chest*fold:0);
 }
 function frame(car, seconds=0, direction=active?.direction, spectator=false){
  const p=seatDriverVisual(car.type,car.spec.width,seconds,direction),side=car.spec.width/2;
  if(!p){group.visible=false;return true;}
  group.visible=!!model;group.position.set(car.x,.02,car.z);group.rotation.y=car.yaw;
  paint.color.setHex(car.spec.color);hinge.position.set(side+.025,.56,Math.min(.82,car.spec.len*.15));
  hinge.rotation.y=-p.door*1.18;hinge.visible=(!!active||spectator)&&p.doorVisible;
  actor.position.set(p.x,p.y,p.z);actor.rotation.set(p.pitch,p.yaw,p.roll);
  driverBones(car.type,p.fold,p.stumble*p.rise,p.exit,direction);
  if(active){const from=active.from;const blend=p.seat;
   c.P.pos.set(from.x+(car.x-from.x)*blend,from.y*(1-blend),from.z+(car.z-from.z)*blend);
   c.P.vel.set(0,0,0);c.avatar.position.copy(c.P.pos);c.avatar.visible=blend<.88&&!c.P.fp;
   c.avatar.rotation.y=car.yaw;
   if(!c.P.fp){
    const camera=c.C, rightX=Math.cos(car.yaw), rightZ=-Math.sin(car.yaw);
    const mix=1-Math.exp(-4*Math.max(0,seconds-active.previous));active.previous=seconds;
    // Portrait's narrower horizontal view used to crop the exiting actor.
    // Ease the existing look target toward both people after doorway
    // clearance; never relocate the camera or alter steering/input.
    const framing=c.MOBILE?p.rise:0,sideFocus=.65+1.1*framing,alongFocus=.5*(p.z+active.along)*framing;
    priorView.copy(camera.quaternion);camera.lookAt(car.x+rightX*sideFocus+Math.sin(car.yaw)*alongFocus,.92+.12*framing,car.z+rightZ*sideFocus+Math.cos(car.yaw)*alongFocus);
    camera.quaternion.slerp(priorView,1-mix);
   }
  }
  return p.done;
 }
 return {
  get failed(){return failed;}, get ready(){return !!model;}, get active(){return !!active;},
  approach(car,visible){if(active)return;observerFrame=renderedObserver=null;if(!visible){group.visible=false;hinge.visible=false;return;}void prepare();if(model)frame(car);},
  observe(car,seconds,direction,at){
   if(active)return;
   void prepare();
   if(model){observerFrame={id:car.publicId,at,time:seconds};frame(car,seconds,direction,true);}
  },
  // The completion beat is only eligible after the actual skinned mesh
  // was drawn by the renderer for this exact prior receipt and phase.
  presented(receipt){return !!receipt&&renderedObserver?.id===receipt.id&&renderedObserver.at===receipt.at&&renderedObserver.time===receipt.time;},
  begin(car,direction){
   if(!model||active)return false;
   observerFrame=renderedObserver=null;
   const from=c.P.pos.clone(),along=(from.x-car.x)*Math.sin(car.yaw)+(from.z-car.z)*Math.cos(car.yaw);
   active={car,from,along,direction:[-1,1].includes(direction)?direction:seatDriverStepDirection(car.type,along),previous:0,seconds:0,began:performance.now()};return true;
  },
  step(timeScale=1,at=null){
   if(!active)return false;
   const now=performance.now(),scaled=active.began+(now-active.began)*timeScale;   // timeScale: carjack debug slow motion only (1 = real time)
   // Real elapsed time avoids stretching the visual handoff past the
   // room lease on low frame rates. A mandatory visual beat may cost one
   // frame; the remaining elapsed time is not discarded.
   active.seconds=Number.isFinite(at)?Math.max(0,Math.min(1.35,at)):advanceCitySeat(active.seconds,(scaled-active.began)/1000-active.seconds);   // at: carjack debug freeze-frame only
   return frame(active.car,active.seconds);
  },
  reset(){active=null;observerFrame=renderedObserver=null;group.visible=false;hinge.visible=false;actor.visible=true;},
  // Carjack (carjack.mjs): hide only the driver body once the shared knock-out stand-in has taken over.
  hideActor(hidden=true){actor.visible=!hidden;},
  get group(){return group;},
 };
}
