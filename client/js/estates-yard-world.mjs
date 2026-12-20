import { createEstateKitCache } from './estates-kit-models.mjs';
import { yardPiece, fitYardPiece, yardPiecePose, yardPieceFootprint } from './estates-yard-assets.mjs';
import { unpackEstateYard } from './estates-yard-zones.mjs';

const colors={block:0x63895a,brick:0xae6849,ramp:0xaaa8a0,crate:0xa07946,hedge:0x448950,
  planter:0x9d724d,bench:0x90694b,fence:0x7f6e54,path:0xa8a49c,'garden-table':0xb38b68};

export function createEstateYardWorld({THREE,parent}){
  const cache=createEstateKitCache(THREE), mounted=new Map(),fallbacks=new Map(),rows=new Map();
  const ghostMat=new THREE.MeshBasicMaterial({transparent:true,opacity:.55,depthWrite:false});
  const unit=new THREE.BoxGeometry(1,1,1),ghost=new THREE.Mesh(unit,ghostMat);
  ghost.visible=false;ghost.name='estate-yard-placement-preview';parent.add(ghost);
  let zones=null,disposed=false,enabled=false,preview=null;
  function unmount(id){mounted.get(id)?.root.removeFromParent();mounted.delete(id);}
  function place(root,prop,yard){
    const spec=yardPiece(prop.kind),pose=yardPiecePose(prop,yard.origin);
    if(!spec||!pose)return;
    let material=fallbacks.get(prop.kind);
    if(!material){material=new THREE.MeshStandardMaterial({color:colors[prop.kind],roughness:.85});fallbacks.set(prop.kind,material);}
    const group=new THREE.Group();group.position.set(pose.x,.03,pose.z);group.rotation.y=pose.yaw;
    const mesh=new THREE.Mesh(unit,material);mesh.scale.set(spec.w,spec.h,spec.d);mesh.position.y=spec.h/2;group.add(mesh);
    root.add(group);
    if(spec.asset)void cache.load([spec.asset]).then(result=>{
      if(disposed||!root.parent)return;
      const asset=result.get(spec.asset),scale=fitYardPiece(prop.kind,asset?.bbox);
      if(!scale)return;
      mesh.removeFromParent();
      for(const {geometry,material} of asset.parts){
        const part=new THREE.Mesh(geometry,material);part.scale.set(...scale);group.add(part);
      }
    });
  }
  const yardFor=id=>unpackEstateYard(zones,id);
  function setWorld(result){
    if(result?.enabled!==true||result.version!==zones?.version||!Array.isArray(result.yards)){
      enabled=false;rows.clear();for(const id of mounted.keys())unmount(id);return;
    }
    enabled=true;
    const next=new Set();
    for(const row of result.yards){
      if(!Object.hasOwn(zones.plots,row.propertyId)||!Array.isArray(row.props))continue;
      next.add(row.propertyId);
      if(rows.get(row.propertyId)?.revision!==row.revision||
         JSON.stringify(rows.get(row.propertyId)?.props)!==JSON.stringify(row.props)){
        rows.set(row.propertyId,row);unmount(row.propertyId);
      }
    }
    for(const id of rows.keys())if(!next.has(id)){rows.delete(id);unmount(id);}
  }
  function tick(x,z){
    if(!zones||disposed)return;
    for(const [id,row] of rows){
      const [ox,oz]=zones.plots[id],near=Math.hypot(x-ox,z-oz)<(mounted.has(id)?64:54);
      if(!near){unmount(id);continue;}
      if(!mounted.has(id)&&row.props.length){
        const yard=yardFor(id),root=new THREE.Group(),boxes=[];
        root.name='estate-shared-yard:'+id;parent.add(root);
        for(const prop of row.props){
          place(root,prop,yard);
          if(prop.kind==='path')continue;
          const dims=yardPieceFootprint(prop.kind,prop.rotation),pose=yardPiecePose(prop,yard.origin);
          if(dims&&pose)boxes.push([pose.x,pose.z,dims[0]/2,dims[1]/2]);
        }
        mounted.set(id,{root,boxes});
      }
    }
  }
  function setPreview(id,prop,props){
    preview?.removeFromParent();preview=null;
    for(const [key,value] of mounted)value.root.visible=key!==id;
    const yard=id&&yardFor(id),pose=prop&&yardPiecePose(prop,yard?.origin);
    if(yard&&Array.isArray(props)){
      preview=new THREE.Group();parent.add(preview);
      for(const item of props)place(preview,item,yard);
    }
    ghost.visible=!!pose;
    if(pose){
      const spec=yardPiece(prop.kind);
      ghost.position.set(pose.x,.05+spec.h/2,pose.z);ghost.rotation.y=pose.yaw;
      ghost.scale.set(spec.w,spec.h,spec.d);ghostMat.color.set(prop.valid?0x81ffc1:0xff8a76);
    }
  }
  return {get enabled(){return enabled;},setZones:v=>{zones=v;},yardFor,setWorld,tick,setPreview,
    blocks(x,z){
      for(const {boxes} of mounted.values())for(const [cx,cz,w,d] of boxes){
        const dx=Math.max(0,Math.abs(x-cx)-w),dz=Math.max(0,Math.abs(z-cz)-d);
        if(dx*dx+dz*dz<.45*.45)return true;
      }
      return false;
    },
    dispose(){disposed=true;setPreview();ghost.removeFromParent();ghostMat.dispose();unit.dispose();for(const m of fallbacks.values())m.dispose();for(const id of mounted.keys())unmount(id);cache.dispose();}
  };
}
