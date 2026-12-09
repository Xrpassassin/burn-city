import * as THREE from 'three';
import { HULL_MODEL, loadShipModels, noseQuat } from '../space/space-ship-models.mjs';

export const berthHull=id=>Object.hasOwn(HULL_MODEL,id)?id:'cb1';
const size=new THREE.Vector3(), center=new THREE.Vector3();
export function fitBerthShip(asset,{x,y,z,rx,rz}){
 const wrap=new THREE.Group();wrap.add(asset);
 const box=new THREE.Box3().setFromObject(asset);box.getSize(size);box.getCenter(center);
 if(box.isEmpty()||![size.x,size.y,size.z].every(v=>Number.isFinite(v)&&v>0))return null;
 const scale=Math.min(14.5/size.z,4.1/size.y,.93/Math.hypot(size.x*.5/rx,size.z*.5/rz));
 wrap.scale.setScalar(scale);
 wrap.position.set(x-center.x*scale,y+.35-box.min.y*scale,z-center.z*scale);
 return wrap;
}
// A display model, not a network entity, reservation or collider. Quantized ship
// assets are shared with flight; detach only, so another scene keeps its buffers.
export function createPrivateBerth({parent,layer,pad,low=false,loadDefault,loadModels=loadShipModels}){
 let active=false,id=null,node=null,serial=0,queued=null,defaultModel=null;
 function clear(){serial++;id=null;queued=null;node?.removeFromParent();node=null;}
 async function make(hull){
  if(hull==='cb1'){
   defaultModel ||= Promise.resolve().then(loadDefault);
   try{return await defaultModel;}catch(e){defaultModel=null;throw e;}
  }
  const model=(await loadModels({lo:low})).models.get(HULL_MODEL[hull]);
  if(!model)return null;
  const a=new THREE.Mesh(model.geometry,model.material);
  const q=noseQuat(HULL_MODEL[hull]);if(q)a.quaternion.copy(q);
  return a;
 }
 function update(visible,hull){
  if(!visible){if(active){active=false;clear();}return;}
  active=true;const wanted=berthHull(hull);
  if(id===wanted)return queued;
  clear();id=wanted;const generation=serial;
  queued=make(wanted).then(asset=>{
   if(!active||serial!==generation||!asset)return false;
   const fitted=fitBerthShip(asset,pad);if(!fitted)return false;
   fitted.name='bst_ship';fitted.userData.hull=wanted;
   fitted.traverse(o=>o.layers.set(layer));parent.add(fitted);node=fitted;return true;
  }).catch(()=>false).finally(()=>{if(serial===generation)queued=null;});
  return queued;
 }
 return {update,clear:()=>{active=false;clear();},state:()=>({ship:!!node,shipHull:node?.userData.hull||null,shipLoading:!!queued})};
}
