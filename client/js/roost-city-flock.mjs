import * as THREE from 'three';
import { MAX_FOLLOWERS, FEED_MS, cityFlockColors } from './roost-city-flock-core.mjs';

// Shared meshes/materials keep a busy city cheap. No asset loads, collisions,
// targets or inventory effects. Missing presence data means no public flock.
const sphere = new THREE.SphereGeometry(1,9,6);
const cone = new THREE.ConeGeometry(1,1,7);
const feather=[0xe9c68d,0x293048,0xad743f,0xa9362d].map(color=>new THREE.MeshStandardMaterial({color,roughness:.87,flatShading:true}));
const comb=new THREE.MeshStandardMaterial({color:0xb92f25,roughness:.81});
const gold=new THREE.MeshStandardMaterial({color:0xefac3c,roughness:.86});
const black=new THREE.MeshBasicMaterial({color:0x231a16});
const grain=new THREE.MeshBasicMaterial({color:0xffdf84});
const grainGeo=new THREE.SphereGeometry(.043,5,4);
const box=new THREE.BoxGeometry(1,1,1);
const PARTS=Array.from({length:12},(_,i)=>[(i/11-.5)*2.1,.65+(i%4)*.16,1.15+((i*7)%11)*.13]);
function part(parent,geo,mat,x,y,z,sx,sy,sz){
 const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m;
}
function makeBird(color){
 const group=new THREE.Group(), body=part(group,sphere,feather[color],0,.30,0,.22,.22,.30);
 const tail=part(group,sphere,feather[color],0,.44,-.22,.095,.16,.20);tail.rotation.x=-.72;
 const head=new THREE.Group();head.position.set(0,.46,.16);group.add(head);
 part(head,sphere,feather[color],0,.07,.045,.13,.14,.13);
 part(head,sphere,comb,0,.215,.035,.045,.08,.092);
 part(head,cone,gold,0,.052,.182,.071,.14,.055).rotation.x=Math.PI/2;
 for(const side of [-1,1])part(head,sphere,black,side*.098,.105,.115,.027,.024,.025);
 const feet=[-.09,.09].map(x=>part(group,box,gold,x,.064,.015,.041,.12,.042));
 return {group,head,body,feet,color};
}
const mix=(a,b,k)=>a+(b-a)*k;
export function makeCityFlock(scene) {
 const root=new THREE.Group();root.name='City chicken followers';root.visible=false;scene.add(root);
 const birds=[],seeds=new THREE.InstancedMesh(grainGeo,grain,PARTS.length);
 const tmp=new THREE.Object3D();seeds.visible=false;seeds.frustumCulled=false;root.add(seeds);
 let seedStart=null,tossUntil=0,old=null,heading=0;
 const clear=()=>{root.visible=false;seeds.visible=false;old=null;seedStart=null;tossUntil=0;};
 function draw(raw,pos,yaw,dt,now,show=true) {
  const colors=cityFlockColors(raw?.[0]); const remaining=Number(raw?.[1]);
  if(!show||!colors.length||!pos){clear();return;}
  const newly=!root.visible, jumped=old&&Math.hypot(old.x-pos.x,old.z-pos.z)>18;root.visible=true;
  if (newly||jumped) {old=null;seedStart=null;tossUntil=0;heading=yaw||0;}
  const moving=old&&Math.hypot(pos.x-old.x,pos.z-old.z)>.55*Math.max(dt,.008);
  if(moving)heading=Math.atan2(pos.x-old.x,pos.z-old.z);
  const cs=Math.cos(heading),sn=Math.sin(heading),k=1-Math.exp(-dt*7);
  old={x:pos.x,z:pos.z};
  if(Number.isFinite(remaining)&&remaining>0&&remaining<=FEED_MS&&(!tossUntil||now>tossUntil+120)){
   seedStart={x:pos.x,y:pos.y,z:pos.z,cs,sn,t:now-(FEED_MS-remaining)};
   tossUntil=now+remaining;
  }
  const peck=seedStart&&now<tossUntil, time=now/1000;
  while(birds.length>colors.length){root.remove(birds.pop().group);}
  for(let i=0;i<colors.length;i++){
   if(!birds[i]||birds[i].color!==colors[i]){
    if(birds[i])root.remove(birds[i].group);
    birds[i]=makeBird(colors[i]);root.add(birds[i].group);birds[i].group.position.copy(pos);
   }
   const b=birds[i],row=Math.floor((i+1)/2),side=i===0?0:(i%2===1?-1:1)*(.52+row*.16),back=1.04+row*.61;
   const goalX=peck?seedStart.x+seedStart.cs*side+seedStart.sn*1.65:pos.x+cs*side-sn*back;
   const goalZ=peck?seedStart.z-seedStart.sn*side+seedStart.cs*1.65:pos.z-sn*side-cs*back;
   const g=b.group,dist=Math.hypot(goalX-g.position.x,goalZ-g.position.z),step=dist>.08;
   if(step)g.rotation.y=Math.atan2(goalX-g.position.x,goalZ-g.position.z);
   else if(peck)g.rotation.y=heading+Math.PI;
   g.position.set(mix(g.position.x,goalX,newly||jumped?1:k),mix(g.position.y,peck?seedStart.y:pos.y,newly||jumped?1:k),mix(g.position.z,goalZ,newly||jumped?1:k));
   const w=time*(moving?17:11)+i*1.1;
   b.body.position.y=.30+(step?Math.abs(Math.sin(w))*.035:0);
   b.feet.forEach((foot,j)=>{foot.rotation.x=step?Math.sin(w+j*Math.PI)*.78:0;});
   b.head.rotation.x=peck&&dist<.6?Math.max(0,Math.sin(time*13+i))*.96:step?Math.sin(w)*.14:0;
  }
  seeds.visible=!!peck;
  if(peck){
   const t=Math.max(0,Math.min(1,(now-seedStart.t)/620));
   PARTS.forEach(([x,r,z],i)=>{
    const a=x*t,d=z*t;
    tmp.position.set(seedStart.x+seedStart.cs*a+seedStart.sn*d,seedStart.y+.045+(1-t)*.96+4*t*(1-t)*r,seedStart.z-seedStart.sn*a+seedStart.cs*d);
    tmp.updateMatrix();seeds.setMatrixAt(i,tmp.matrix);
   });seeds.instanceMatrix.needsUpdate=true;
  }
 }
 return {draw,hide:clear,dispose:()=>{root.removeFromParent();seeds.dispose();},root};
}
export function readCityFlock(storage){
 try {
  if(!storage.getItem('bcToken'))return null;
  const acct=storage.getItem('bcAcct');if(!acct)return null;
  const mode=storage.getItem('bc.roost.follow.'+acct);
  const bird=storage.getItem('bc.roost.owned.selected.'+acct)||'';
  if(mode==='flock')return [MAX_FOLLOWERS,/^RC[A-F0-9]{24}$/.test(bird)?bird:''];
  if(mode==='one'&&/^RC[A-F0-9]{24}$/.test(bird))return [1,bird];
 }catch{}
 return null;
}
