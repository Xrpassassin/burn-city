// Presentation-only field cabinet on the certified plaza beat. No interaction
// control, loot, collision, storage command, venue or player authority.
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {FIELD_LOCKER,readPublicMartLocker} from './city-aion-field-locker-core.mjs';
import {makeMartSupplyBag} from './city-aion-mart-bag.mjs';
export function makeFieldLockerPresentation(THREE,scene){
 let bundle=null,priorStock,priorEconomy,priorLocker,checkedAt=-Infinity,placement=null,root=null,contents=null;
 function make(){
  root=new THREE.Group();root.name='aion-field-supply-locker';
  const box=(w,h,d,x,y,z,color)=>{const g=new THREE.BoxGeometry(w,h,d).translate(x,y,z),c=new THREE.Color(color),rgb=[];for(let i=0;i<g.attributes.position.count;i++)rgb.push(c.r,c.g,c.b);g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));return g;};
  const parts=[box(.035,.72,.34,-.1725,.36,0,0x34475c),box(.035,.72,.34,.1725,.36,0,0x34475c),box(.31,.65,.025,0,.35,-.1575,0x526276),box(.38,.04,.34,0,.02,0,0x22364a),box(.38,.04,.34,0,.70,0,0x5c7896),box(.31,.025,.30,0,.23,0,0x879bab),box(.31,.09,.025,0,.635,.16,0x27445f),box(.34,.028,.03,0,.26,.155,0x9babb0)];
  const cabinet=new THREE.Mesh(mergeGeometries(parts,false),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.2}));cabinet.name='aion-field-locker-cabinet';root.add(cabinet);for(const g of parts)g.dispose();
  const label=document.createElement('canvas');label.width=256;label.height=64;const ctx=label.getContext('2d');ctx.fillStyle='#213c57';ctx.fillRect(0,0,256,64);ctx.fillStyle='#dfe9ed';ctx.textAlign='center';ctx.font='bold 24px sans-serif';ctx.fillText('PRECINCT 1',128,25);ctx.font='bold 22px sans-serif';ctx.fillText('SUPPLY LOCKER',128,51);
  const tex=new THREE.CanvasTexture(label);tex.colorSpace=THREE.SRGBColorSpace;const tag=new THREE.Mesh(new THREE.PlaneGeometry(.30,.075),new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide}));tag.position.set(0,.635,.176);tag.name='aion-field-locker-label';root.add(tag);
  contents=makeMartSupplyBag(THREE);contents.name='aion-stored-mart-supplies';contents.position.set(0,.52,0);contents.visible=false;root.add(contents);
  root.position.set(FIELD_LOCKER.center.x,0,FIELD_LOCKER.center.z);root.rotation.y=FIELD_LOCKER.yaw;root.visible=false;
 }
 function clear(){if(root){root.removeFromParent();root.visible=false;contents.visible=false;delete root.userData.receipt;delete contents.userData.receipt;}}
 function sync(stock,economy,locker,room,camera,now,check){
  if(stock!==priorStock||economy!==priorEconomy||locker!==priorLocker){priorStock=stock;priorEconomy=economy;priorLocker=locker;bundle=readPublicMartLocker(locker,stock,economy);}
  if(room!=='xrpl'||!bundle||(!bundle.automaticStorage&&bundle.stored===0)||!camera||Math.hypot(camera.x-FIELD_LOCKER.center.x,camera.z-FIELD_LOCKER.center.z)>28){clear();return;}
  if(!placement||now-checkedAt>=2000){if(now-checkedAt>=2000){checkedAt=now;placement=check?.()===FIELD_LOCKER?FIELD_LOCKER:null;}}
  if(!placement){clear();return;}
  if(!root)make();if(root.parent!==scene)scene.add(root);root.visible=true;root.userData.receipt=bundle;
  contents.visible=bundle.stored===1;if(contents.visible)contents.userData.receipt={sku:bundle.sku,visitSeq:bundle.lastVisitSeq,arrivedAt:bundle.lastArrivedAt,returnedAt:bundle.lastReturnedAt};else delete contents.userData.receipt;
 }
 return Object.freeze({sync,clear});
}
