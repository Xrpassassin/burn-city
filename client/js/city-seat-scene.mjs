import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {advanceCitySeat,citySeatPose} from './city-seat-handoff.mjs';

// Only one nearby authored NPC car and one visual actor may be mounted.
export function citySeatScene(c) {
 const group=new THREE.Group();group.name='NPC vehicle handoff';group.visible=false;c.S.add(group);
 const actor=new THREE.Group();group.add(actor);
 const hinge=new THREE.Group();group.add(hinge);
 const paint=new THREE.MeshStandardMaterial({color:0xda7844,roughness:.42});
 const glass=new THREE.MeshStandardMaterial({color:0x19242b,roughness:.22});
 const panel=new THREE.Mesh(new THREE.BoxGeometry(.065,.46,.91),paint);panel.position.set(0,0,-.455);hinge.add(panel);
 const windowPanel=new THREE.Mesh(new THREE.BoxGeometry(.045,.37,.84),glass);windowPanel.position.set(0,.39,-.455);hinge.add(windowPanel);
 const manager=new THREE.LoadingManager();
 if(c.MOBILE||c.TIER==='low')manager.setURLModifier(u=>u.replace(/-tex\//,'-tex-512/'));
 let load=null, model=null, active=null, failed=false;
 const bones={};
 const prepare=()=>load??=new GLTFLoader(manager).loadAsync(new URL('../assets/citizens/casual-m-b.gltf?gait=4',import.meta.url).href).then(g=>{
  model=g.scene;actor.add(model); model.traverse(o=>{if(o.isBone)bones[o.name]={node:o,rest:o.quaternion.clone()};});
 }).catch(()=>{failed=true;});
 const axis=new THREE.Vector3(1,0,0), spin=new THREE.Quaternion(), priorView=new THREE.Quaternion();
 function poseBone(name,x){const b=bones[name];if(b)b.node.quaternion.copy(b.rest).multiply(spin.setFromAxisAngle(axis,x));}
 function frame(car, seconds=0){
  const p=citySeatPose(seconds), side=car.spec.width/2;
  group.visible=!!model;group.position.set(car.x,.02,car.z);group.rotation.y=car.yaw;
  paint.color.setHex(car.spec.color);hinge.position.set(side+.025,.56,Math.min(.82,car.spec.len*.15));hinge.rotation.y=-p.door*1.18;
  actor.position.set(.39+(side+1.55-.39)*p.exit,.47*(1-p.exit),.22-.41*p.exit);
  actor.rotation.set(-.22*p.stumble,p.exit*.56,-.55*p.stumble);
  const sit=1-p.exit;
  for(const suffix of ['.L','.R']){poseBone('thigh'+suffix,-1.2*sit);poseBone('shin'+suffix,1.26*sit);}
  poseBone('upperarm.L',-.65*sit-.23*p.stumble);poseBone('upperarm.R',-.65*sit-.23*p.stumble);
  if(active){const from=active.from;const blend=p.seat;
   c.P.pos.set(from.x+(car.x-from.x)*blend,from.y*(1-blend),from.z+(car.z-from.z)*blend);
   c.P.vel.set(0,0,0);c.avatar.position.copy(c.P.pos);c.avatar.visible=blend<.88&&!c.P.fp;
   c.avatar.rotation.y=car.yaw;
   if(!c.P.fp){
    const camera=c.C, rightX=Math.cos(car.yaw), rightZ=-Math.sin(car.yaw);
    const mix=1-Math.exp(-4*Math.max(0,seconds-active.previous));active.previous=seconds;
    priorView.copy(camera.quaternion);camera.lookAt(car.x+rightX*.65,.92,car.z+rightZ*.65);
    camera.quaternion.slerp(priorView,1-mix);
   }
  }
  return p.done;
 }
 return {
  get failed(){return failed;}, get ready(){return !!model;}, get active(){return !!active;},
  approach(car,visible){if(active)return;if(!visible){group.visible=false;return;}void prepare();if(model)frame(car);},
  begin(car){if(!model||active)return false;active={car,from:c.P.pos.clone(),previous:0,seconds:0,began:performance.now()};return true;},
  step(){
   if(!active)return false;
   const now=performance.now();
   // Real elapsed time avoids stretching the visual handoff past the
   // room lease on low frame rates. A mandatory visual beat may cost one
   // frame; the remaining elapsed time is not discarded.
   active.seconds=advanceCitySeat(active.seconds,(now-active.began)/1000-active.seconds);
   return frame(active.car,active.seconds);
  },
  reset(){active=null;group.visible=false;},
 };
}
