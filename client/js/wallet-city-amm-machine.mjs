// Original low-poly geometry based on the supplied furnace reference. No external
// assets, logo, financial statement, or runtime request.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function ammMachineGeometries(){
  const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
  const can=(r,l,x,y,z)=>new THREE.CylinderGeometry(r,r,l,14).rotateZ(Math.PI/2).translate(x,y,z);
  const ring=(r,t,x,y,z)=>new THREE.TorusGeometry(r,t,7,24).translate(x,y,z);
  const pipe=(x,y)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    [x-1,y,0],[x-.6,y+.56,.81],[x+.74,y+.5,.82],[x+1.02,y,.8],
    [x+.72,y-.55,.84],[x-.45,y-.53,.67],[x-.85,y-.18,0]
  ].map(p=>new THREE.Vector3(...p)),false),24,.17,7,false);
  const merge=parts=>{
    const list=parts.map(g=>g.index?g.toNonIndexed():g);
    const out=mergeGeometries(list);for(const g of new Set([...parts,...list]))g.dispose();
    return out;
  };
  return {
    case:merge([box(5.7,.4,2.2,0,-1.3,0),box(2.7,2.9,1.6,0,.15,0),can(.65,2.65,-2.5,.15,0),
      can(.82,.35,-3.7,.15,0),box(1.9,1.8,1.5,2.5,.15,-.25),box(1.2,.6,.8,0,1.79,-.12)]),
    metal:merge([ring(1.04,.13,0,.1,.91),ring(1.2,.08,0,.1,.9),pipe(2.54,.65),pipe(2.54,-.52),
      ...Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return new THREE.CylinderGeometry(.1,.1,.17,6)
        .rotateX(Math.PI/2).translate(Math.cos(a)*1.23,.1+Math.sin(a)*1.23,1);})]),
    core:merge([new THREE.CircleGeometry(.89,24).translate(0,.1,.875),
      box(1.9,.38,.04,-2.57,.17,.66),box(.54,.22,.05,0,1.8,.33)]),
  };
}
