// Actual licensed sedan triangles and existing authored human skin, not a
// dummy shape or guessed cabin: check the driver can really be seen through
// only the small presented pane from the native south-ring camera.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadCitizen,restWorld,THREE} from './city-citizens/citizen-gltf.mjs';
import {seatDriverCompactBends,seatDriverSpine,seatDriverScale,seatDriverCabin} from '../client/js/city-seat-handoff.mjs';
import {decodeStreetFleet,courierWindowMask,courierWindowOpening} from '../client/js/traffic-art.mjs';
test('actual compact seated human head has clear ray through inset open pane; opaque original shell and all protected surfaces remain',()=>{
 const {Vector3,Quaternion,Matrix4}=THREE,c=loadCitizen('casual-m-b'),J=c.json;
 for(const n of J.nodes){
  let angle=seatDriverSpine[n.name];
  for(const [part,v] of Object.entries(seatDriverCompactBends))if(n.name===part+'.L'||n.name===part+'.R')angle=v;
  if(angle!==undefined)n.rotation=new Quaternion(...n.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),angle)).toArray();
 }
 const W=restWorld(c),skin=J.skins[0],bind=c.view(skin.inverseBindMatrices).arr,M=skin.joints.map((idx,j)=>W[idx].clone().multiply(new Matrix4().fromArray(bind,j*16)));
 const prim=J.meshes[0].primitives[0],P=c.view(prim.attributes.POSITION),JO=c.view(prim.attributes.JOINTS_0).arr,WE=c.view(prim.attributes.WEIGHTS_0).arr;
 const [sx,sy,sz,roof,side,floor]=seatDriverCabin(0),head=[],all=[];
 for(let i=0;i<P.count;i++){
  const p=new Vector3().fromArray(P.arr,i*3),q=new Vector3();
  for(let j=0;j<4;j++)q.addScaledVector(p.clone().applyMatrix4(M[JO[i*4+j]]),WE[i*4+j]);
  q.multiplyScalar(seatDriverScale).add(new Vector3(sx,sy,sz));all.push(q);
  if(p.y>1.45)head.push(q);
 }
 const bounds=new THREE.Box3().setFromPoints(all);
 assert.ok(bounds.min.y>=floor&&bounds.max.y<=roof&&bounds.max.x<=side);
 assert.equal(head.length,2956);
 const b=readFileSync(new URL('../client/assets/traffic/street-fleet.bin',import.meta.url)),part=decodeStreetFleet(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))[0],mask=courierWindowMask(part);
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(part.positions,3));geo.setIndex(new THREE.Uint16BufferAttribute(part.indices,1));
 const proxy=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),ray=new THREE.Raycaster(),camera=new Vector3(0,2.3+Math.sin(.12)*6.5,42+Math.cos(.12)*6.5);
 const counts=[];
 for(const x of [.5,1.5,3]){
  const z=Math.sqrt(38.75**2-x*x),yaw=-Math.atan2(z,x);
  proxy.matrixWorld.compose(new Vector3(x,.02,z),new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw),new Vector3(1,1,1));
  const inverse=proxy.matrixWorld.clone().invert();let glassOnly=0,opening=0;
  for(let i=0;i<head.length;i+=4){
   const target=head[i].clone().applyMatrix4(proxy.matrixWorld),dir=target.clone().sub(camera),len=dir.length();ray.set(camera,dir.normalize());
   const hits=ray.intersectObject(proxy).filter(h=>h.distance<len-.012);
   if(hits.length&&hits.every(h=>[h.face.a,h.face.b,h.face.c].every(k=>mask[k])))glassOnly++;
   if(hits.length&&hits.every(h=>{const v=h.point.clone().applyMatrix4(inverse);return courierWindowOpening(v.x,v.y,v.z)&&[h.face.a,h.face.b,h.face.c].every(k=>mask[k]||part.paint[k]===255)}))opening++;
  }
  assert.equal(glassOnly,0,'original opaque coachwork would hide driver even with glass removed');
  assert.ok(opening>250,'actual inset opening exposes real skinned head vertices '+x+': '+opening);
  counts.push({x,glassOnly,opening});
 }
 // Quarter pane, windshield, roof, sill, opposite side, rear pane and
 // door body below glass cannot be discarded by the aperture condition.
 for(const p of [[.54,1.1,.7],[.4,1.1,.8],[.54,1.24,.3],[.54,.94,.3],[-.54,1.1,.3],[.54,1.1,-.3],[.54,.6,.3]])assert.equal(courierWindowOpening(...p),false);
 assert.equal(courierWindowOpening(.537,1.1,.3),true);
 console.log('actual authored courier head rays',JSON.stringify({counts,bounds:[bounds.min.toArray(),bounds.max.toArray()]}));
 geo.dispose();proxy.material.dispose();
});

test('front cabin nameplate offset stays within authored sedan cabin and clears measured portrait edge without shrinking',async()=>{
 const {sharedCourierNameplateAnchor,SHARED_COURIER_DRIVER}=await import('../client/js/city-shared-traffic-core.mjs');
 const camera=new THREE.PerspectiveCamera(58,390/844,.1,1000),lookYaw=-.325,lookPitch=-.12;
 camera.position.set(-2.6153532908484576,3.287625710133584,49.761895555901994);
 const dir=new THREE.Vector3(-Math.sin(lookYaw)*Math.cos(lookPitch),Math.sin(lookPitch),-Math.cos(lookYaw)*Math.cos(lookPitch));
 camera.lookAt(new THREE.Vector3(0,1.6,42).addScaledVector(dir,4));camera.updateMatrixWorld(true);
 const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion),up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
 const rightEdge=anchor=>Math.max(...[-1,1].flatMap(i=>[-1,1].map(j=>{const p=new THREE.Vector3(anchor.x,anchor.y,anchor.z).addScaledVector(right,i).addScaledVector(up,j*.25).project(camera);return (p.x+1)*195;})));
 const cabin=seatDriverCabin(0);assert.ok(.35>cabin[6]&&.35<cabin[7],'actual front cabin span');
 for(const [x,yaw] of [[3.5,-1.481],[3.6,-1.479]]){const visual={x,z:38.6,yaw,revision:496,phase:'holding-passive',driver:SHARED_COURIER_DRIVER.id};const anchor=sharedCourierNameplateAnchor(visual);assert.ok(Math.abs(Math.hypot(anchor.x-x,anchor.z-38.6)-.35)<1e-9);const before=rightEdge({x,y:1.9,z:38.6}),after=rightEdge(anchor);assert.ok(before>390,'reproduces measured camera edge clip');assert.ok(after<380,'same 2m plate with cabin anchor leaves margin');console.log('measured camera roof anchor geometric right edge',JSON.stringify({x,before,after}));}
});
