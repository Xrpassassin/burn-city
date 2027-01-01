// Exact token presentation only; callers supply existing verified server receipt.
// No localStorage entitlement, no model/wardrobe unlock, no metadata URL fetch.
import * as THREE from 'three';
import {buildCollectionPlaceholder} from './nft-avatar-placeholder.js';
import {setWalkerBodyHidden} from './walker.js';
import {mountDefaultPlayerAvatar} from './default-player-avatar.mjs';
import {createFirekeeperEmbers} from './firekeeper-ember-effect.mjs';
export const BURNED_KNIGHT_ID='0008C350CBA4A5AF2A8012786865E81067D054E55EB87419AB7EBCCB05B9542F';
// City presentation preference only. Unknown values retain the prior legacy
// fallback; the exact model is the ordinary XRPL look unless explicitly disabled.
export const firekeeperPresentationEnabled=(room,flag)=>room==='xrpl'&&(flag===null||flag==='1');
export const isBurnedKnightReceipt=n=>n?.key==='fk'&&n?.id===BURNED_KNIGHT_ID;
export function firekeeperSelfProof({preview,authenticated,connected,selfId,welcomeId,token,socketToken,picker,receipt}){
 return preview===true&&authenticated===true&&connected===true&&Number.isInteger(selfId)&&selfId>0&&selfId===welcomeId
  &&typeof token==='string'&&token.length>0&&token===socketToken&&isBurnedKnightReceipt(picker)&&isBurnedKnightReceipt(receipt);
}
// Inspect only the existing verified, ready in-world model. No extra grant.
export function firekeeperInspectionReady(proof,root){
 const r=root?.userData;
 return proof===true&&r?.nftId===BURNED_KNIGHT_ID&&r.representation==='burned-knight-verified'&&
  r.defaultAvatar?.ready===true&&r.defaultAvatar.lod==='near'&&typeof r.firekeeperTick==='function';
}
export function buildFirekeeperLook(n,opts={}){
 if(!opts.firekeeperVerified||!isBurnedKnightReceipt(n))return buildCollectionPlaceholder(n,opts);
 const root=buildCollectionPlaceholder(n,opts),walker=root.children[0],fallback=root.userData.defaultAvatar,animate=root.userData.anim;
 const specialRoot=new THREE.Group();specialRoot.rotation.y=Math.PI;specialRoot.name='firekeeper-burned-knight-mount';root.add(specialRoot);
 let visual=null,lod='far',embers=null,disposed=false,ready=false,requestedFar=false,time=0,previous=null;
 function clearEffect(){embers?.dispose();embers=null;}
 const handle=mountDefaultPlayerAvatar(specialRoot,{firekeeper:true,height:2,lod:false,tint:null,
  fallback(show){if(disposed)return;ready=!show;setWalkerBodyHidden(walker,ready);root.userData.representation=ready?'burned-knight-verified':'collection-placeholder';},
  onFirekeeperVisual(v,l){clearEffect();visual=v;lod=l||'far';}});
 function effectiveVisible(){for(let node=root;node;node=node.parent){if(node.visible===false)return false;if(node.isScene)return true;}return false;}
 const tick=()=>{if(disposed)return;const scene=opts.scene;if(requestedFar||!ready||!visual||lod!=='near'||!scene||!effectiveVisible()){clearEffect();return;}if(!embers)embers=createFirekeeperEmbers({THREE,scene,model:visual,phone:!!opts.lite,lod});embers.update(time);};
 root.userData.defaultAvatar={
  get ready(){return ready;},get weights(){return ready?handle.weights:fallback?.weights;},
  setLod(far){requestedFar=!!far;handle.setLod(far);if(far)clearEffect();fallback?.setLod?.(far);},
  poseWeb(...args){return ready?handle.poseWeb(...args):fallback?.poseWeb?.(...args);},
  dispose(){if(disposed)return;disposed=true;clearEffect();handle.dispose();fallback?.dispose();},
  get effect(){return embers?.measure()??null;},get lod(){return lod;},
 };
 root.userData.firekeeperTick=tick;
 root.userData.anim=(t,moving,armsUp,running=false,speed,air=false,down=false,state=null,motion)=>{
  animate(t,moving,armsUp,running,speed,air,down,state,motion);
  const dt=previous===null?0:Math.max(0,Math.min(.1,t-previous));previous=t;time+=dt;
  handle.update(dt,state||(down?'Sit':air?'Air':moving?(running?'Run':'Walk'):'Idle'),speed,motion);
  tick();
 };
 return root;
}
