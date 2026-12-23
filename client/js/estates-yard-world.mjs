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
  // Crisp 1m lot placement grid: completely hidden during normal viewing, shown only while editing.
  let gridOverlay=null,gridOverlayKey='';
  let zones=null,disposed=false,enabled=false,preview=null;
  function unmount(id){mounted.get(id)?.root.removeFromParent();mounted.delete(id);}
  function clearGridOverlay(){
    if(!gridOverlay)return;
    gridOverlay.traverse?.(o=>{o.geometry?.dispose?.();o.material?.dispose?.();});
    gridOverlay.removeFromParent();
    gridOverlay=null;gridOverlayKey='';
  }
  function ensureGridOverlay(id,yard,level){
    const key=id+'@'+level;
    if(gridOverlay&&gridOverlayKey===key){gridOverlay.visible=true;return;}
    clearGridOverlay();
    if(!yard||!THREE.LineSegments||!THREE.BufferGeometry||!THREE.Float32BufferAttribute||!THREE.LineBasicMaterial)return;
    const verts=[];
    const maxLevel=Number.isInteger(level)?level:0;
    for(const c of yard.cells.values()){
      if(c.level>maxLevel)continue;
      const x0=yard.origin.x+c.x,z0=yard.origin.z+c.z,y=.045;
      verts.push(x0,y,z0, x0+1,y,z0, x0+1,y,z0, x0+1,y,z0+1, x0+1,y,z0+1, x0,y,z0+1, x0,y,z0+1, x0,y,z0);
    }
    if(!verts.length)return;
    const group=new THREE.Group();group.name='estate-yard-grid-overlay';
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    const mat=new THREE.LineBasicMaterial({color:0x81ffc1,transparent:true,opacity:.32,depthWrite:false});
    group.add(new THREE.LineSegments(geo,mat));
    parent.add(group);
    gridOverlay=group;gridOverlayKey=key;
  }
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
      const prev=rows.get(row.propertyId);
      if(prev?.revision!==row.revision||
         JSON.stringify(prev?.props)!==JSON.stringify(row.props)||
         JSON.stringify(prev?.upgradeMoves||[])!==JSON.stringify(row.upgradeMoves||[])){
        rows.set(row.propertyId,row);unmount(row.propertyId);
      }
    }
    for(const id of rows.keys())if(!next.has(id)){rows.delete(id);unmount(id);}
  }
  function upgradeMovesMap(){
    const out=new Map();
    for(const [id,row] of rows){
      if(Array.isArray(row.upgradeMoves)&&row.upgradeMoves.length)out.set(id,row.upgradeMoves);
    }
    return out;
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
  function setPreview(id,prop,props,options){
    preview?.removeFromParent();preview=null;
    for(const [key,value] of mounted)value.root.visible=key!==id;
    const yard=id&&yardFor(id);
    if(yard&&options?.showGrid){
      ensureGridOverlay(id,yard,options.level??0);
    }else{
      clearGridOverlay();
    }
    if(yard&&Array.isArray(props)){
      preview=new THREE.Group();parent.add(preview);
      for(const item of props)place(preview,item,yard);
    }
    if(prop?.isUpgrade&&yard&&Number.isSafeInteger(prop.x)&&Number.isSafeInteger(prop.z)){
      const [rw,rd]=prop.rotation%180===0?[prop.w||1,prop.d||1]:[prop.d||1,prop.w||1];
      ghost.visible=true;
      ghost.position.set(yard.origin.x+prop.x+rw/2,.65,yard.origin.z+prop.z+rd/2);
      ghost.rotation.y=(prop.rotation||0)*Math.PI/180;
      ghost.scale.set(prop.w||1,1.2,prop.d||1);
      ghostMat.color.set(prop.valid?0x81ffc1:0xff8a76);
      return;
    }
    const pose=prop&&yardPiecePose(prop,yard?.origin);
    ghost.visible=!!pose;
    if(pose){
      const spec=yardPiece(prop.kind);
      ghost.position.set(pose.x,.05+spec.h/2,pose.z);ghost.rotation.y=pose.yaw;
      ghost.scale.set(spec.w,spec.h,spec.d);ghostMat.color.set(prop.valid?0x81ffc1:0xff8a76);
    }
  }
  return {get enabled(){return enabled;},get zones(){return zones;},setZones:v=>{zones=v;},yardFor,setWorld,upgradeMovesMap,tick,setPreview,
    blocks(x,z){
      for(const {boxes} of mounted.values())for(const [cx,cz,w,d] of boxes){
        const dx=Math.max(0,Math.abs(x-cx)-w),dz=Math.max(0,Math.abs(z-cz)-d);
        if(dx*dx+dz*dz<.45*.45)return true;
      }
      return false;
    },
    dispose(){disposed=true;setPreview();clearGridOverlay();ghost.removeFromParent();ghostMat.dispose();unit.dispose();for(const m of fallbacks.values())m.dispose();for(const id of mounted.keys())unmount(id);cache.dispose();}
  };
}
