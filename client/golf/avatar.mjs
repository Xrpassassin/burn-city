// Reuse the project's licensed Quaternius skinned folk and its real two-bone arm IK.
// Original practice swing with a rigid club; animation is cosmetic and never scores a shot.
import * as THREE from 'three';
import {Hero,loadFolk} from '../undercroft/hero.js';
import {freeHumanLook} from '../js/wardrobe-catalog.mjs';
import {getWardrobeModel} from '../js/wardrobe-state.mjs';
import {golfPose,actualPalm} from './rig-pose.mjs';
function mesh(g,m){return new THREE.Mesh(g,m)}
export function makeGolfer(scene){
  const holder=new THREE.Group(),club=new THREE.Group();scene.add(holder,club);
  const metal=new THREE.MeshStandardMaterial({color:0xbfc9ca,metalness:.55,roughness:.38});
  const grip=mesh(new THREE.CylinderGeometry(.018,.017,.24,10),new THREE.MeshStandardMaterial({color:0x2a2a27,roughness:.8}));grip.position.y=.92;
  const shaft=mesh(new THREE.CylinderGeometry(.0075,.010,1.0,8),metal);shaft.position.y=.51;
  const clubhead=mesh(new THREE.BoxGeometry(.10,.045,.045),metal);club.add(grip,shaft,clubhead);
  // Small simplified fallback, only visible if the real rig cannot load.
  const fallback=new THREE.Group();const jacket=new THREE.MeshStandardMaterial({color:0x465e52}),pants=new THREE.MeshStandardMaterial({color:0x303b3c}),skin=new THREE.MeshStandardMaterial({color:0xcba48d});
  for(const [g,m,p] of [[new THREE.CapsuleGeometry(.18,.39,4,10),jacket,[0,1.13,0]],[new THREE.SphereGeometry(.135,12,10),skin,[0,1.70,.02]],[new THREE.CapsuleGeometry(.075,.50,4,8),pants,[-.13,.37,0]],[new THREE.CapsuleGeometry(.075,.50,4,8),pants,[.13,.37,0]]]){const o=mesh(g,m);o.position.fromArray(p);fallback.add(o)}
  holder.add(fallback);
  const groundShadow=mesh(new THREE.CircleGeometry(.63,24),new THREE.MeshBasicMaterial({color:0x263d2c,transparent:true,opacity:.24,depthWrite:false}));
  groundShadow.rotation.x=-Math.PI/2;groundShadow.position.y=.035;groundShadow.scale.set(1,.68,1);holder.add(groundShadow);
  const look=freeHumanLook(getWardrobeModel())||freeHumanLook('human');
  let hero=null,rest=null,status='loading',disposed=false;
  loadFolk([look.sex]).then(F=>{
    if(disposed)return;
    hero=new Hero(F,{race:'human',sex:look.sex,skin:look.skin,armor:'leather_cuirass',hair:0});
    hero.root.name='golf-folk';hero.blob.visible=false;holder.add(hero.root);
    // Use the bind pose as a stable golfer's base. Real arm constraints are solved each frame.
    rest=new Map(Object.values(hero.bones).map(b=>[b,b.quaternion.clone()]));
    fallback.visible=false;status='ready';
  }).catch(()=>{status='fallback'});
  let lastGrip=null;
  function pose(origin,angle,t,kind,show,heightAt){
    holder.visible=club.visible=show;
    if(!show)return;
    const {head,axis,len,top,bottom}=golfPose(holder,hero,rest,origin,angle,t,kind,heightAt);
    club.position.copy(head);club.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis);club.scale.y=len;
    clubhead.scale.set(kind==='putter'?1.12:1,kind==='putter'?.86:1,kind==='putter'?1.12:1);
    if(hero)lastGrip={left:actualPalm(hero,'l').distanceTo(top),right:actualPalm(hero,'r').distanceTo(bottom)};
  }
  function dispose(){
    disposed=true;
    if(!hero)return;
    // Hero borrows cached folk geometry and textures. Detach it before the
    // environment disposer walks owned meshes; free only this rig's resources.
    hero.root.removeFromParent();
    const skeletons=new Set();
    hero.root.traverse(o=>{if(o.skeleton)skeletons.add(o.skeleton)});
    for(const skeleton of skeletons)skeleton.dispose();
    hero.dispose();
    hero=rest=null;
  }
  return {holder,club,pose,dispose,get status(){return status},get rig(){return hero},get gripError(){return lastGrip}};
}
