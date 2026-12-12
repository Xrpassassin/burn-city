import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { localShopPoint } from './walk-in-shop-core.mjs';

// Reuses the bundled Kenney Furniture Kit (CC0), already installed for Estates.
// Refits the models to shop scale; buyers do not download them until near a shop.
const BASE = new URL('../assets/estates-kit/furniture/',import.meta.url);
const loader=new GLTFLoader(), templates=new Map();
const specs=Object.freeze({
  mart:[['fridge-small',-3.8,7.74,1.5,Math.PI]],
  disp:[['plant-potted',3.82,6.5,1.25,0]],
  coffee:[['chair',-3.43,4,.84,Math.PI/2],['chair',-3.56,6.1,.84,Math.PI/2]],
});

function template(id){
  if(!templates.has(id)){
    templates.set(id,loader.loadAsync(new URL(id+'.glb',BASE).href).then(({scene})=>{
      const bounds=new THREE.Box3().setFromObject(scene), s=bounds.getSize(new THREE.Vector3()), center=bounds.getCenter(new THREE.Vector3());
      if(!Number.isFinite(s.y)||s.y<=0)throw Error('Empty furniture '+id);
      const centred=new THREE.Group();
      scene.position.set(-center.x,-bounds.min.y,-center.z);centred.add(scene);
      return {group:centred,size:s};
    }).catch(()=>null));
  }
  return templates.get(id);
}

export function mountShopFitoutAssets(parent,shop,position){
  const entries=specs[shop.id];
  if(!entries)return ()=>{};
  const group=new THREE.Group();group.name='shop-furniture:'+shop.id;
  group.position.set(shop.x,0,shop.z);group.rotation.y=shop.yaw;
  parent.add(group);
  let started=false;
  const pending=[];
  return ()=>{
    const distance=Math.hypot(position.x-shop.x,position.z-shop.z);
    const near=distance<26 && position.y<12;
    group.visible=near;
    if(near && pending.length){
      const q=localShopPoint(shop.layout,position);
      for(let i=pending.length-1;i>=0;i--){
        const {model,solid}=pending[i], [w,h,d,x,,z]=solid;
        // An asynchronously loaded chair must not materialize through a player.
        if(q.y<h+.05 && Math.abs(q.x-x)<w*.5+.45 && Math.abs(q.z-z)<d*.5+.45)continue;
        group.add(model);
        shop.layout.solids.push(solid);
        pending.splice(i,1);
      }
    }
    if(started || !near)return;
    started=true;
    void Promise.all(entries.map(async ([id,x,z,height,yaw])=>{
      const t=await template(id);
      if(!t)return;
      const model=t.group.clone(true), scale=height/t.size.y;
      model.position.set(x,.022,z);model.rotation.y=yaw;model.scale.setScalar(scale);
      const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw)),w=(t.size.x*c+t.size.z*s)*scale,d=(t.size.x*s+t.size.z*c)*scale;
      pending.push({model,solid:[w,height,d,x,.022+height*.5,z]});
    }));
  };
}
