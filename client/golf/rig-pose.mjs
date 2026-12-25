// Original, bounded golf motion. Pose independent from ball physics and shared by the rig test.
import * as THREE from 'three';
import {heightAt as defaultHeightAt} from './course.mjs';
import {IMPACT_TIME,SWING_DURATION} from './physics.mjs';
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z), UP=V(0,1,0);
const lerp=(a,b,t)=>a+(b-a)*t, smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
export function swingAngle(t,putt){
  if(t<=0)return 0;
  const back=putt?-.30:-1.8,follow=putt?.35:2.02;
  if(t<.36)return lerp(0,back,smooth(t/.36));
  if(t<IMPACT_TIME)return lerp(back,0,smooth((t-.36)/(IMPACT_TIME-.36)));
  return lerp(0,follow,smooth((t-IMPACT_TIME)/(SWING_DURATION-IMPACT_TIME)));
}
// A two-bone planted stance uses real leg lengths, with the knees bending
// toward the ball while the original foot world orientation stays upright.
function plantedLeg(hero,which,target,orientation,bend){
  const upper=hero.bones['thigh_'+which],lower=hero.bones['calf_'+which],foot=hero.bones['foot_'+which];
  if(!upper||!lower||!foot)return;
  const a=upper.getWorldPosition(V()),b=lower.getWorldPosition(V()),c=foot.getWorldPosition(V()),
    l1=a.distanceTo(b),l2=b.distanceTo(c),delta=target.clone().sub(a),n=delta.clone().normalize();
  const d=Math.max(Math.abs(l1-l2)+1e-5,Math.min(l1+l2-1e-5,delta.length()));
  const pole=bend.clone().addScaledVector(n,-bend.dot(n)).normalize(),cos=(l1*l1+d*d-l2*l2)/(2*l1*d);
  const knee=a.clone().addScaledVector(n,l1*cos).addScaledVector(pole,l1*Math.sqrt(Math.max(0,1-cos*cos)));
  const rot=(bone,from,to)=>{
    const world=bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize()));
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));bone.updateMatrixWorld(true);
  };
  rot(upper,b.sub(a),knee.clone().sub(a));
  const bb=lower.getWorldPosition(V()),cc=foot.getWorldPosition(V());rot(lower,cc.sub(bb),target.clone().sub(bb));
  foot.quaternion.copy(foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(orientation));foot.updateMatrixWorld(true);
}
export function golfPose(holder,hero,rest,origin,angle,t,kind,heightAt=defaultHeightAt){
  const rad=angle*Math.PI/180,forward=V(Math.sin(rad),0,Math.cos(rad)),side=V(Math.cos(rad),0,-Math.sin(rad)),y=heightAt(origin.x,origin.z);
  const b=V(origin.x,y,origin.z),p=kind==='putter',theta=swingAngle(t,p),len=p?1.10:1.17;
  const root=b.clone().addScaledVector(side,-.57);root.y=heightAt(root.x,root.z);
  holder.position.copy(root);holder.rotation.y=rad+Math.PI/2;
  const addressHead=b.clone().addScaledVector(UP,.035).addScaledVector(forward,-.050);
  const addressAxis=side.clone().multiplyScalar(p?-.31:-.34).addScaledVector(UP,p?.91:1.02).normalize();
  const axis=addressAxis.clone().applyAxisAngle(side,theta);
  const center=addressHead.clone().addScaledVector(addressAxis,len*.88)
    .addScaledVector(forward,.17*Math.sin(theta*.65))
    .addScaledVector(UP,(p?.06:.23)*Math.abs(Math.sin(theta*.65)));
  const head=center.clone().addScaledVector(axis,-len*.88);
  const top=center.clone().addScaledVector(axis,.045),bottom=center.clone().addScaledVector(axis,-.045);
  if(hero){
    for(const [bone,q] of rest)bone.quaternion.copy(q);
    hero.model.position.y=0;
    holder.updateMatrixWorld(true);
    const feet=['l','r'].map((which,i)=>{
      const foot=hero.bones['foot_'+which],point=foot.getWorldPosition(V()),h=point.y-heightAt(point.x,point.z);
      point.addScaledVector(forward,i===0?-.085:.085);point.y=heightAt(point.x,point.z)+h;
      return {which,point,orientation:foot.getWorldQuaternion(new THREE.Quaternion())};
    });
    hero.model.position.y=p?-.10:-.08;holder.updateMatrixWorld(true);
    for(const f of feet){plantedLeg(hero,f.which,f.point,f.orientation,side);holder.updateMatrixWorld(true)}

    const spine=hero.bones.spine_01;
    if(spine){
      const inv=spine.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),tw=forward.clone().negate().applyQuaternion(inv);
      spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(tw,p?.85:.75));
      spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(UP.clone().applyQuaternion(inv),theta*.22));
    }
    holder.updateMatrixWorld(true);
    const hint=side.clone().negate().addScaledVector(forward,.35).normalize();
    hero.grip('l',top,axis,hint,1);holder.updateMatrixWorld(true);
    hero.grip('r',bottom,axis,hint,1);holder.updateMatrixWorld(true);
  }
  return {head,axis,len,top,bottom};
}
export function actualPalm(hero,side){
  const hand=hero.bones['hand_'+side],q=hand.getWorldQuaternion(new THREE.Quaternion()),
    scale=hero.root.getWorldScale(V()).x*hero.model.scale.x;
  return V(side==='l'?.03:-.03,.085,.015).multiplyScalar(scale).applyQuaternion(q).add(hand.getWorldPosition(V()));
}
