// Exercise the actual city on-foot tick. No network or WebGL needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as THREE from '../vendor/three/build/three.module.min.js';
import {MOTION} from './player-motion.mjs';
import {stopAtShopWalls,guardShopCamera} from './walk-in-shop-core.mjs';

const src=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const section=(start,end)=>{
 const a=src.indexOf(start), b=src.indexOf(end,a+1);
 assert.ok(a>=0&&b>a);
 return src.slice(a,b);
};
const vec=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
function scenario({touch=false,start=4,step=false}={}){
 const roof=step?.25:12, collider={x:0,z:0,r:2,h:roof};
 const P={pos:vec(0,0,start),vel:vec(),onGround:true,fp:true,walk:0,district:''};
 const keys={KeyW:!touch,ShiftLeft:!touch},joy={x:0,y:touch?-1:0},tb={run:touch};
 const poses=[],peer=[];
 const ctx={stopAtShopWalls,guardShopCamera,walkShopPrevious:vec(),P,keys,joy,tb,MOTION,THREE,window:{},colliders:[collider],yp:{yaw:0},moonwalk:{active:false},WEB:{mom:vec()},JET:{},
  speedFor:()=>6,avatar:{position:vec(),rotation:{y:0},userData:{}},C:{position:vec(),lookAt(){}},
  me:{set(...r){peer.push(r[2])}},E:{nodes:[]},turnToward:(_,angle)=>angle,webStep:()=>false,jetStep:()=>false,
  poseMe:(...r)=>poses.push(r[4]),webPose(){},dirOf:()=>vec(0,0,-1),nearestInteract:()=>null,
  $:()=>({style:{},classList:{toggle(){}}}),MOBILE:touch};
 runInNewContext(section('function groundAt(', 'const dirOf=')+
  section('function updExplore(', 'function nearestInteract(')+'\nthis.tick=updExplore;',ctx);
 for(let i=0;i<150;i++)ctx.tick(1/60);
 return {P,keys,joy,tb,poses,peer,collider,tick:ctx.tick};
}
for(const touch of [false,true]){
 const {P,keys,tb,poses,peer,tick}=scenario({touch});
 assert.ok(P.pos.z>=2.38-1e-8,'forward input does not penetrate the tower');
 assert.equal(P.pos.y,0,'holding forward/sprint never scales a tower wall');
 assert.ok(poses.every(x=>x!=='Climb')&&peer.every(x=>x!=='climb'));
 if(touch)tb.jump=true;else keys.Space=true;
 tick(1/60);
 assert.ok(P.pos.y>0&&P.pos.y<1,'jump is still a normal jump at a wall');
 assert.ok(P.pos.z>=2.38-1e-8);
}
assert.equal(scenario({step:true,start:2.08}).P.pos.y,0,'finishes on lower ground after crossing a short step');
const step=scenario({step:true,start:2.08});
step.P.pos.z=2.08;step.P.pos.y=0;step.P.vel.set(0,0,0);
step.tick(1/60);
assert.equal(step.P.pos.y,.25,'existing small step-up remains intact');
console.log('city wall collision: keyboard and touch stop at towers, jumps and steps retained');
