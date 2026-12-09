import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHOP_WALLS, SHOP_FURNITURE, registerWalkInShop } from './walk-in-shop-core.mjs';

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
  solids('shop-walls',0x795437,SHOP_WALLS.slice(0,-1),0x221507);
  solids('shop-roof',0x344943,[SHOP_WALLS.at(-1),[9.65,.25,7.65,0,4.77,0]],0x050c09);
  solids('shop-floor',0x685442,[[8.34,.12,6.68,0,-.041,0],[2.35,.12,.6,0,-.03,3.5]],0x160f07);
  solids('shop-counter-and-shelving',0x483328,SHOP_FURNITURE,0x0e0906);
  solids('shop-trim',0xb5844f,[[.16,3.12,.16,-1.19,1.55,3.53],[.16,3.12,.16,1.19,1.55,3.53],[2.5,.17,.22,0,3.05,3.52],[4.35,.11,.91,0,1.1,-2.2]],0x37230c);
  solids('shop-lanterns',0xffd28c,[[.22,.37,.21,-1.45,2.27,3.58],[.22,.37,.21,1.45,2.27,3.58],[1.48,.10,.46,0,3.99,-1.3]],0xaa6317);
  const packs=[]; for(const side of [-1,1]) for(let i=0;i<5;i++)packs.push([.25,.35,.23,side*3.78,1.8,-1.7+i*.55]);
  solids('shop-stock',0x6e8e79,packs,0x17231b);
  const cv=document.createElement('canvas'); cv.width=512; cv.height=104;
  const ctx=cv.getContext('2d');
  ctx.fillStyle='#10241c';ctx.fillRect(0,0,512,104);ctx.strokeStyle='#a8d9b0';ctx.lineWidth=5;ctx.strokeRect(4,4,504,96);
  ctx.fillStyle='#dfefc7';ctx.font='800 50px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText(label,256,68,488);
  const map=new THREE.CanvasTexture(cv); map.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.7,1.16),new THREE.MeshBasicMaterial({map,toneMapped:false}));
  sign.position.set(0,3.77,3.525); group.add(sign);
  const hit=new THREE.Mesh(new THREE.BoxGeometry(4.2,1.55,.76),new THREE.MeshBasicMaterial({visible:false}));
  hit.position.set(0,.77,-2.2); hit.userData={kind:id}; group.add(hit); pick?.push(hit);
  return { group, layout };
}
