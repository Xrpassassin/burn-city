import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {FINISH,LANES,laneX,COURSE,segmentAt} from './chicken-run-core.mjs';
import {OVAL_HALF_WIDTH, STANDS, TRACK_BASE_Y, DECK_WORLD_Y, APPROACH_START_Y, approachLength, approachY, cargoElevation, ovalPose} from './chicken-run-oval-layout.mjs';

export const STANDS_DECK=.25;
// top of a stands seat row (local y): row 0 = its white cap, higher rows = their riser block (the block outgrows the cap there);
// the people's feet rest on the row in front (row-1), or the deck for row 0. Matches the boxes built below.
export function standsSeatTop(row){const y=STANDS_DECK+.14+row*.31;return Math.max(y+.25,y-.06+(.52+row*.31)/2);}
export const standsFootTop=row=>row?standsSeatTop(row-1):STANDS_DECK;
export const STANDS_CUE=Object.freeze({x:STANDS.x+.88,y:STANDS_DECK,z:0});
export const STANDS_CAM=Object.freeze({x:-23.9,y:3.24,z:-10.3});
export const STANDS_LOOK=Object.freeze({x:-8,y:.9,z:5});

export function buildChickenOval(root,{shoreOffset=0,low=false}={}){
  const resources=new Set(), own=x=>(resources.add(x),x);
  const color=(c,extra={})=>own(new THREE.MeshStandardMaterial({color:c,roughness:.8,...extra}));
  const dirt=color(0xa36d42), cargo=color(0x795842), bank=color(0x46382f), board=color(0x694938), steel=color(0x2e353a),
    white=color(0xe6cc9e), dark=color(0x24262a), water=color(0x348e9e,{roughness:.46}),
    copper=color(0xd19048,{emissive:0x7d400e,emissiveIntensity:.12}), red=color(0x783330);
  const box=own(new THREE.BoxGeometry(1,1,1)), batches=new Map(), strips=new Map(), matrix=new THREE.Object3D();
  function cube(mat,x,y,z,w,h,d,angle=0,roll=0){
    matrix.position.set(x,y,z);matrix.scale.set(w,h,d);matrix.rotation.set(0,angle,roll);matrix.updateMatrix();
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(matrix.matrix.clone());
  }
  function ribbon(mat,start,end,l,r,y){
    const vert=[],ind=[],steps=Math.max(1,Math.ceil((end-start)/(low?2:1.2)));
    for(let j=0;j<=steps;j++){
      const d=start+(end-start)*j/steps,a=ovalPose(d,l),b=ovalPose(d,r);
      const h=y+cargoElevation(d);
      vert.push(a.x,h,a.z,b.x,h,b.z);
      if(j>0){const k=j*2;ind.push(k-2,k,k-1,k-1,k,k+1);}
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(vert,3));g.setIndex(ind);g.computeVertexNormals();
    if(!strips.has(mat))strips.set(mat,[]);
    strips.get(mat).push(g);
  }
  let last=0;
  for(const leg of COURSE){
    const swim=leg.skill==='swimming', flight=leg.skill==='flying',climb=leg.skill==='climbing';
    if(!flight)ribbon(swim?water:climb?cargo:dirt,last,leg.end,-OVAL_HALF_WIDTH,OVAL_HALF_WIDTH,swim?-.16:0);
    for(const side of [-1,1]){
      const edge=side*OVAL_HALF_WIDTH;
      ribbon(bank,last,leg.end,edge-.38,edge+.38,.05);
    }
    if(climb){
      for(let d=last+.6;d<leg.end;d+=1)ribbon(white,d,d+.12,-3.6,3.6,.025);
      for(let side=-3;side<=3;side++)ribbon(board,last,leg.end,side-.026,side+.026,.027);
    }
    if(!swim&&!flight&&!climb)for(let x=0;x<LANES-1;x++){
      const lateral=(laneX(x)+laneX(x+1))/2;
      for(let d=last+1;d<=leg.end-2;d+=4)ribbon(white,d,d+1.4,lateral-.037,lateral+.037,.025);
    }
    last=leg.end;
  }
  for(let d=0;d<FINISH;d+=5){
    for(const side of [-1,1]){
      const p=ovalPose(d,side*OVAL_HALF_WIDTH);
      const lift=cargoElevation(d);
      cube(steel,p.x,-.38+lift*.5,p.z,.22,1.85+lift,.22,p.yaw);
      if(d%10===0)cube(copper,p.x,.62+lift,p.z,.34,.15,.34,p.yaw);
    }
  }
  for(let d=77;d<108;d+=8){
    const center=ovalPose(d);
    for(const side of [-1,1]){
      const p=ovalPose(d,side*3.86);
      cube(copper,p.x,1.72,p.z,.13,3.3,.14,p.yaw);
    }
    cube(copper,center.x,3.37,center.z,7.95,.10,.14,center.yaw);
  }
  for(let i=0;i<14;i++){
    const p=ovalPose(.40,-3.38+i*.52);
    cube(i%2?white:dark,p.x,.042,p.z,.51,.058,.69,p.yaw);
  }
  const line=ovalPose(.4);
  for(const side of [-1,1]){
    const p=ovalPose(.4,side*4.25);cube(steel,p.x,1.47,p.z,.23,2.95,.2,p.yaw);
  }
  cube(red,line.x,3,line.z,8.55,.35,.25,line.yaw);

  const {x,halfX,halfZ}=STANDS;
  cube(board,x,STANDS_DECK-.20,0,halfX*2,.40,halfZ*2);
  // The middle aisle is level and traversable; seats rise on the wings.
  for(let row=0;row<3;row++){
    const sx=x-1.08-row*.61,y=STANDS_DECK+.14+row*.31;
    for(const side of [-1,1]){
      cube(board,sx,y-.06,side*7,.59,.52+row*.31,9.6);
      cube(white,sx,y+.20,side*7,.59,.10,9.6);
    }
  }
  for(const z of [-11.7,11.7]){
    for(const standX of [x-2.7,x+2.7])cube(steel,standX,1.78,z,.25,3.9,.25);
    cube(steel,x,.72,z,5.6,.08,.12);
  }
  cube(red,x-1.87,3.78,0,1.68,.21,24.2);
  if(shoreOffset){
    const a=-shoreOffset-6,run=approachLength(shoreOffset),b=a+run;
    const lift=DECK_WORLD_Y-APPROACH_START_Y,angle=Math.atan2(lift,run),length=Math.hypot(run,lift);
    const midTop=approachY(run/2,shoreOffset)-TRACK_BASE_Y;
    cube(board,(a+b)/2,midTop-.15,0,length,.30,4.15,0,angle);
    for(let u=a+.5;u<b;u+=2.6)for(const side of [-1,1]){
      cube(steel,u,approachY(u-a,shoreOffset)-TRACK_BASE_Y-.05,side*2.04,.13,1.08,.15);
    }
    for(const z of [-2.06,2.06])cube(steel,(a+b)/2,midTop+.48,z,length,.08,.09,0,angle);
  }
  const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=128;
  const ctx=signCanvas.getContext('2d');ctx.fillStyle='#191417';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='#cf9150';ctx.lineWidth=5;ctx.strokeRect(7,7,498,114);
  ctx.fillStyle='#fff0ca';ctx.font='bold 58px system-ui';ctx.textAlign='center';ctx.fillText('CHICKEN RUN',256,78);
  ctx.fillStyle='#efbe7c';ctx.font='bold 17px system-ui';ctx.fillText('BLACKTIDE  •  WATERFRONT CIRCUIT',256,110);
  const tex=own(new THREE.CanvasTexture(signCanvas));tex.colorSpace=THREE.SRGBColorSpace;
  const signMat=own(new THREE.MeshBasicMaterial({map:tex}));
  for(const sx of [x-2.85,x+2.85]){
    const sign=new THREE.Mesh(own(new THREE.PlaneGeometry(6.4,1.6)),signMat);
    sign.rotation.y=sx<x?-Math.PI/2:Math.PI/2;
    sign.position.set(sx,2.91,-1.1);root.add(sign);
  }
  for(const [mat,pieces] of strips){
    root.add(new THREE.Mesh(own(mergeGeometries(pieces)),mat));
    pieces.forEach(p=>p.dispose());
  }
  for(const [mat,matrices] of batches){
    const b=new THREE.InstancedMesh(box,mat,matrices.length);
    matrices.forEach((m,i)=>b.setMatrixAt(i,m));b.computeBoundingSphere();root.add(b);
  }
  return {dispose:()=>{for(const r of resources)r.dispose();}};
}

export function ovalBirdPose(progress,lateral,id=0,time=0,moving=true){
  const p=ovalPose(progress,lateral), leg=segmentAt(progress);
  const flight=leg.skill==='flying', swim=leg.skill==='swimming', climb=leg.skill==='climbing';
  const altitude=flight?Math.sin(Math.PI*(progress-72)/37)**.78*4.3:swim?-.10:cargoElevation(progress);
  const bob=moving?Math.sin(time*(flight?15:swim?8:14)+id)*(flight?.12:swim?.06:.028):0;
  return {...p,flight,swim,climb,y:altitude+bob,markerY:flight?-.90:Math.max(.06,altitude+.1)};
}
