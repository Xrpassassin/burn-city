// Exact token presentation only; callers supply existing verified server receipt.
// No localStorage entitlement, no model/wardrobe unlock, no metadata URL fetch.
import * as THREE from 'three';
import {buildCollectionPlaceholder} from './nft-avatar-placeholder.js';
import {setWalkerBodyHidden} from './walker.js';
import {mountDefaultPlayerAvatar} from './default-player-avatar.mjs';
import {createFirekeeperEmbers} from './firekeeper-ember-effect.mjs';
export const BURNED_KNIGHT_ID='0008C350CBA4A5AF2A8012786865E81067D054E55EB87419AB7EBCCB05B9542F';
export const DROP_KING_ID='0008C350CBA4A5AF2A8012786865E81067D054E55EB874197DB31AC905B9542D';
export const KALUNGA_ID='0008C350CBA4A5AF2A8012786865E81067D054E55EB87419221BD6C505B95429';
export const FIREKEEPER_WOLF_ID='0008C350CBA4A5AF2A8012786865E81067D054E55EB874199078E6D505B95439';

export const FIREKEEPER_AVATARS=Object.freeze({
 [BURNED_KNIGHT_ID]:Object.freeze({id:BURNED_KNIGHT_ID,slug:'burned-knight',name:'The Burned Knight',firekeeper:true,height:2,representation:'burned-knight-verified',mountName:'firekeeper-burned-knight-mount',embers:true}),
 [DROP_KING_ID]:Object.freeze({id:DROP_KING_ID,slug:'firekeeper-drop-king',name:'Drop King, Sovereign of Supply',firekeeper:'firekeeper-drop-king',height:1.92,representation:'firekeeper-drop-king-verified',mountName:'firekeeper-drop-king-mount',embers:false}),
 [KALUNGA_ID]:Object.freeze({id:KALUNGA_ID,slug:'firekeeper-kalunga',name:'Kalunga, The Inferno Warden',firekeeper:'firekeeper-kalunga',height:1.96,representation:'firekeeper-kalunga-verified',mountName:'firekeeper-kalunga-mount',embers:false}),
 [FIREKEEPER_WOLF_ID]:Object.freeze({id:FIREKEEPER_WOLF_ID,slug:'firekeeper-wolf',name:'The Wolf',firekeeper:'firekeeper-wolf',height:1.95,representation:'firekeeper-wolf-verified',mountName:'firekeeper-wolf-mount',embers:false}),
});

// City presentation preference only. Unknown values retain the prior legacy
// fallback; the exact model is the ordinary XRPL look unless explicitly disabled.
export const firekeeperPresentationEnabled=(room,flag)=>room==='xrpl'&&(flag===null||flag==='1');
export const firekeeperAvatarForReceipt=n=>(n?.key==='fk'&&typeof n?.id==='string'&&Object.prototype.hasOwnProperty.call(FIREKEEPER_AVATARS,n.id))?FIREKEEPER_AVATARS[n.id]:null;
export const isFirekeeperAvatarReceipt=n=>Boolean(firekeeperAvatarForReceipt(n));
export const isBurnedKnightReceipt=n=>n?.key==='fk'&&n?.id===BURNED_KNIGHT_ID;
export function firekeeperSelfProof({preview,authenticated,connected,selfId,welcomeId,token,socketToken,picker,receipt}){
 return preview===true&&authenticated===true&&connected===true&&Number.isInteger(selfId)&&selfId>0&&selfId===welcomeId
  &&typeof token==='string'&&token.length>0&&token===socketToken
  &&isFirekeeperAvatarReceipt(picker)&&isFirekeeperAvatarReceipt(receipt)&&picker.id===receipt.id;
}
// Inspect only the existing verified, ready in-world model. No extra grant.
export function firekeeperInspectionReady(proof,root){
 const r=root?.userData;
 const spec=r?.nftId&&Object.prototype.hasOwnProperty.call(FIREKEEPER_AVATARS,r.nftId)?FIREKEEPER_AVATARS[r.nftId]:null;
 return proof===true&&Boolean(spec)&&r.representation===spec.representation&&
  r.defaultAvatar?.ready===true&&r.defaultAvatar.lod==='near'&&typeof r.firekeeperTick==='function';
}
export function buildFirekeeperLook(n,opts={}){
 const spec=firekeeperAvatarForReceipt(n);
 if(!opts.firekeeperVerified||!spec)return buildCollectionPlaceholder(n,opts);
 const root=buildCollectionPlaceholder(n,opts),walker=root.children[0],fallback=root.userData.defaultAvatar,animate=root.userData.anim;
 const specialRoot=new THREE.Group();specialRoot.rotation.y=Math.PI;specialRoot.name=spec.mountName;root.add(specialRoot);
 let visual=null,lod='far',embers=null,disposed=false,ready=false,requestedFar=false,time=0,previous=null;
 function clearEffect(){embers?.dispose();embers=null;}
 const handle=mountDefaultPlayerAvatar(specialRoot,{firekeeper:spec.firekeeper,height:spec.height,lod:false,tint:null,
  fallback(show){if(disposed)return;ready=!show;setWalkerBodyHidden(walker,ready);root.userData.representation=ready?spec.representation:'collection-placeholder';},
  onFirekeeperVisual(v,l){clearEffect();visual=v;lod=l||(spec.embers?'far':'near');}});
 function effectiveVisible(){for(let node=root;node;node=node.parent){if(node.visible===false)return false;if(node.isScene)return true;}return false;}
 const tick=()=>{if(disposed)return;if(!spec.embers)return;const scene=opts.scene;if(requestedFar||!ready||!visual||lod!=='near'||!scene||!effectiveVisible()){clearEffect();return;}if(!embers)embers=createFirekeeperEmbers({THREE,scene,model:visual,phone:!!opts.lite,lod});embers.update(time);};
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
