import * as THREE from 'three';

// Broadcast-style actual-flight-only ribbon, at most 14 samples from
// the past .42 s and 9 m. Never predict or retain complete shot history.
const MAX_POINTS=15,HISTORY=.42,LENGTH=9,INTERVAL=.03;
export function createFlightTrace(){
  const geometry=new THREE.BufferGeometry();
  const vertices=new Float32Array(MAX_POINTS*2*3);
  const colors=new Float32Array(MAX_POINTS*2*4);
  const indices=new Uint16Array((MAX_POINTS-1)*6);
  for(let i=0;i<MAX_POINTS-1;i++){
    const j=i*6,k=i*2;
    indices.set([k,k+1,k+2,k+1,k+3,k+2],j);
  }
  const position=new THREE.BufferAttribute(vertices,3).setUsage(THREE.DynamicDrawUsage);
  const color=new THREE.BufferAttribute(colors,4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',color);
  geometry.setIndex(new THREE.BufferAttribute(indices,1));
  geometry.setDrawRange(0,0);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='golf-actual-flight-trace';
  // Dynamic bounds need not be recomputed: one small ribbon, only while flying.
  mesh.frustumCulled=false;mesh.visible=false;
  const samples=Array.from({length:MAX_POINTS},()=>({p:new THREE.Vector3(),t:0}));
  const tangent=new THREE.Vector3(),eye=new THREE.Vector3(),side=new THREE.Vector3();
  const current=new THREE.Vector3(),previous=new THREE.Vector3(),next=new THREE.Vector3();
  const startColor=new THREE.Color('#ffd784'),endColor=new THREE.Color('#fff2c3');
  const tint=new THREE.Color();
  let count=0,shot=null,lastT=-Infinity;
  function clear(){
    count=0;shot=null;lastT=-Infinity;
    mesh.visible=false;geometry.setDrawRange(0,0);
  }
  function add(ball,t){
    if(count===MAX_POINTS-1){
      // Reuse the oldest allocated point; no per-frame allocations.
      samples.push(samples.shift());count--;
    }
    const s=samples[count++];s.p.set(ball.x,ball.y+.015,ball.z);s.t=t;lastT=t;
  }
  function update(state,camera){
    const {ball:b,shot:q,shotElapsed:t}=state;
    // Ground shots, first landing/bounce, reset, cancel, penalties and new
    // holes all retire the tracer. On the next shot nothing can bridge lies.
    if(state.phase!=='moving'||state.grounded||!q||q.id==='putter'||q.landings!==0||
      ![b.x,b.y,b.z,t].every(Number.isFinite)){
      clear();return;
    }
    if(shot!==q||t<lastT){clear();shot=q;}
    if(t-lastT>=INTERVAL-1e-6)add(b,t);
    current.set(b.x,b.y+.015,b.z);
    while(count>0&&(t-samples[0].t>HISTORY||samples[0].p.distanceToSquared(current)>LENGTH*LENGTH)){
      samples.push(samples.shift());count--;
    }
    // The leading vertex uses the exact current ball, not the last 30 ms
    // sample, so it remains attached while the camera follows the flight.
    const same=count>0&&samples[count-1].t===t;
    const n=count+(same?0:1);
    if(n<2||count===0){mesh.visible=false;geometry.setDrawRange(0,0);return;}
    const at=i=>i<count?samples[i].p:current;
    for(let i=0;i<n;i++){
      const p=at(i);
      previous.copy(at(Math.max(0,i-1)));next.copy(at(Math.min(n-1,i+1)));
      tangent.subVectors(next,previous);eye.subVectors(camera.position,p);
      side.crossVectors(tangent,eye);
      if(side.lengthSq()<1e-10){
        // Looking exactly along a trace segment, retain a finite width.
        side.setFromMatrixColumn(camera.matrixWorld,0);
      }
      side.normalize();
      const age=i<count?t-samples[i].t:0;
      const freshness=Math.max(0,Math.min(1-age/HISTORY,1-p.distanceTo(current)/LENGTH));
      // A quiet tapered gold/ivory stroke. The head narrows to the existing
      // slightly enlarged display ball; keep the body legible from 16 m.
      const width=(i===n-1?.035:.095)*Math.min(1,freshness*2);
      tint.copy(startColor).lerp(endColor,freshness);
      for(let v=0;v<2;v++){
        const k=i*2+v,sign=v===0?-1:1;
        position.setXYZ(k,p.x+side.x*width*sign,p.y+side.y*width*sign,p.z+side.z*width*sign);
        color.setXYZW(k,tint.r,tint.g,tint.b,.95*Math.pow(freshness,1.25));
      }
    }
    position.needsUpdate=true;color.needsUpdate=true;
    geometry.setDrawRange(0,(n-1)*6);mesh.visible=true;
  }
  function snapshot(){
    return {visible:mesh.visible,points:count,capacity:MAX_POINTS,
      vertices:geometry.drawRange.count,first:count?samples[0].p.toArray():null,last:shot?current.toArray():null};
  }
  return {mesh,update,clear,snapshot};
}
