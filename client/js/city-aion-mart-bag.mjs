// One small, local visual of the server's existing fictional owned-supplies
// receipt. No new equip, purchase, inventory, wallet or gameplay authority.
import {readPublicMartStock} from './city-npc-economy-core.mjs';
import {readPublicMartLocker} from './city-aion-field-locker-core.mjs';
export function martBagReceipt(stock,economy,locker){
 const accepted=readPublicMartStock(stock,economy),visit=economy?.state?.accounts?.['rowan-hale']?.lastVisit;
 const placement=locker===undefined?null:readPublicMartLocker(locker,accepted,economy);
 if(locker!==undefined&&(!placement||placement.carried===0))return null;
 return accepted?.owned>0&&visit?.npc==='rowan-hale'&&visit.shop==='mart'&&Number.isSafeInteger(visit.visitSeq)&&Number.isSafeInteger(visit.arrivedAt)?Object.freeze({sku:accepted.sku,owned:accepted.owned,visitSeq:visit.visitSeq,arrivedAt:visit.arrivedAt,...(placement?{carried:placement.carried}:{})}):null;
}
export function makeMartSupplyBag(THREE){
  const group=new THREE.Group();group.name='aion-owned-mart-supplies';
  const bodyGeom=new THREE.BoxGeometry(.20,.22,.105),pos=bodyGeom.attributes.position;
  for(let i=0;i<pos.count;i++)if(pos.getY(i)>0){pos.setX(i,pos.getX(i)*.91);pos.setZ(i,pos.getZ(i)*.93);}
  pos.needsUpdate=true;bodyGeom.computeVertexNormals();bodyGeom.translate(0,-.17,0);
  const body=new THREE.Mesh(bodyGeom,new THREE.MeshStandardMaterial({color:0xd9b078,roughness:.96,metalness:0}));body.name='mart-paper-sack';group.add(body);
  const kraft=new THREE.MeshStandardMaterial({color:0xb78549,roughness:1,metalness:0});
  for(const z of [-.043,.043]){
   const arc=new THREE.CatmullRomCurve3([[-.056,-.07,z],[-.057,-.024,z],[-.032,.004,z],[0,.01,z],[.032,.004,z],[.057,-.024,z],[.056,-.07,z]].map(p=>new THREE.Vector3(...p)));
   const loop=new THREE.Mesh(new THREE.TubeGeometry(arc,12,.005,4,false),kraft);loop.name='mart-paper-handle';group.add(loop);
  }
  return group;
 }
export function makeMartBagPresentation(THREE){
 let priorStock,priorEconomy,priorLocker,receipt=null,bag=null;
 const worldHand=new THREE.Quaternion(),worldYaw=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);

 function clear(){if(bag){bag.removeFromParent();bag.visible=false;delete bag.userData.receipt;}}
 function sync(slots,stock,economy,room,locker){
  if(stock!==priorStock||economy!==priorEconomy||locker!==priorLocker){priorStock=stock;priorEconomy=economy;priorLocker=locker;receipt=martBagReceipt(stock,economy,locker);}
  const slot=room==='xrpl'&&receipt?slots.find(s=>s.agent?.authorityBound&&s.agent.named?.id==='rowan-hale'&&!s.agent.hidden&&s.root.visible&&s.bones?.handR):null;
  if(!slot){clear();return;}
  if(!bag)bag=makeMartSupplyBag(THREE);const hand=slot.bones.handR;
  if(bag.parent!==hand){hand.add(bag);bag.position.set(0,.055,0);}
  // Existing hand animation controls real attachment. Keep the paper bag
  // upright under gravity without changing any rig or motion animation.
  hand.getWorldQuaternion(worldHand);worldYaw.setFromAxisAngle(up,slot.agent.yaw);
  bag.quaternion.copy(worldHand.invert()).multiply(worldYaw);bag.visible=true;bag.userData.receipt=receipt;
 }
 return Object.freeze({sync,clear});
}
