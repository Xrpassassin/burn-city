import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHOP_WALLS, registerWalkInShop } from './walk-in-shop-core.mjs';
import { tackleStock } from './shop-fitouts.mjs';
import { tackleExteriorEnabled, tackleVillageEnabled, paintTackleSign, applyTackleExterior, applyTackleVillagePanels, applyTackleVillageLanterns } from './tackle-exterior-art.mjs';

export function mountWalkInShop({ scene, id, position, yaw, label, pick }) {
  const layout=registerWalkInShop(id,position,yaw);
  const group=new THREE.Group(); group.name='walk-in-shop:'+id;
  group.position.copy(position); group.rotation.y=yaw; scene.add(group);
  const box=([w,h,d,x,y,z])=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
  const solids=(name,color,defs,emissive=0)=>{
    const parts=defs.map(box),merged=mergeGeometries(parts);
    for(const p of parts)p.dispose();
    const m=new THREE.Mesh(merged,new THREE.MeshLambertMaterial({color,emissive}));
    m.name=name; group.add(m); return m;
  };
  const walls=solids('shop-walls',0x938467,SHOP_WALLS.slice(0,-1),0x30281c);
  const roof=solids('shop-roof',0x344943,[SHOP_WALLS.at(-1),[9.65,.25,7.65,0,4.77,0]],0x050c09);
  const q=new URLSearchParams(globalThis.location?.search??''),village=tackleVillageEnabled(q,globalThis.__cityScene,id);
  if(tackleExteriorEnabled(q,globalThis.__cityScene,id)){
    applyTackleExterior(walls.material,globalThis.__city?.U,'wall',{village});
    applyTackleExterior(roof.material,globalThis.__city?.U,'roof',{village});
  }
  solids('shop-threshold',0x685442,[[2.35,.075,.6,0,.1725,3.5]],0x160f07);
  // Stock and timber share one vertex-coloured draw call.
  const painted=(geo,color)=>{
    const p=geo.attributes.position,c=new THREE.Color(color),rgb=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++)c.toArray(rgb,i*3);
    geo.setAttribute('color',new THREE.BufferAttribute(rgb,3));return geo;
  };
  const decor=tackleStock({
    box:(w,h,d,x,y,z,color)=>painted(box([w,h,d,x,y,z]),color),
    cyl:(rt,rb,h,x,y,z,color,n)=>painted(new THREE.CylinderGeometry(rt,rb,h,n).translate(x,y,z),color)
  });
  const display=new THREE.Mesh(mergeGeometries(decor),new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x130c08}));
  for(const p of decor)p.dispose();
  display.name='shop-stock-and-floor';group.add(display);
  if(tackleExteriorEnabled(q,globalThis.__cityScene,id))applyTackleVillagePanels(display.material,globalThis.__city?.U,village);
  solids('shop-trim',village?0x493021:0xb5844f,[[.16,3.12,.16,-1.19,1.55,3.53],[.16,3.12,.16,1.19,1.55,3.53],[2.5,.17,.22,0,3.05,3.52],[4.35,.11,.91,0,1.1,-2.2],[8.70,.12,.055,0,4.42,3.53]],0x37230c);
  const lanterns=solids('shop-lanterns',0xffd28c,[[.22,.37,.21,-1.45,2.27,3.58],[.22,.37,.21,1.45,2.27,3.58],[1.48,.10,.46,0,3.99,-1.3]],0xaa6317);
  if(tackleExteriorEnabled(q,globalThis.__cityScene,id))applyTackleVillageLanterns(lanterns.material,globalThis.__city?.U,village);
  const cv=document.createElement('canvas'); cv.width=512; cv.height=104;
  const ctx=cv.getContext('2d');
  paintTackleSign(ctx,label,village);
  const map=new THREE.CanvasTexture(cv); map.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.7,1.16),new THREE.MeshBasicMaterial({map,toneMapped:false}));
  sign.name='shop-fascia-sign';sign.position.set(0,3.77,3.525); group.add(sign);
  const hit=new THREE.Mesh(new THREE.BoxGeometry(4.2,1.55,.76),new THREE.MeshBasicMaterial({visible:false}));
  hit.position.set(0,.77,-2.2); hit.userData={kind:id}; group.add(hit); pick?.push(hit);
  return { group, layout };
}
