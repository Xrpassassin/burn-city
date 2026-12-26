import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildWalker } from './walker.js';
import { chickenRunActive, buildRaceFigures, poseRaceBird } from './chicken-run.mjs';
import { buildChickenOval, STANDS_DECK, STANDS_CUE } from './chicken-run-oval.mjs';
import { findChickenWaterfront, OVAL_RADIUS, OVAL_HALF_WIDTH, OVAL_STRAIGHT, STANDS, TRACK_BASE_Y, DECK_WORLD_Y, approachLength, approachY } from './chicken-run-oval-layout.mjs';
import { newRace, tickRace, raceOrder, NPC_RACE_BIRDS } from './chicken-run-core.mjs';

const MODEL=new URL('../assets/chicken-arena/blacktide-hen.glb',import.meta.url);
const SLOT=45,STEP=1/60;

export function createChickenWaterfront({scene,parent,lake,shoreAt,decks,colliders,barge,low,openRace}){
  const place=findChickenWaterfront({shoreAt,inLake:lake.inLake,dir:lake.dir,side:lake.side,decks,colliders,blocked:barge.blocksBoat});
  if(!place)return null;
  const root=new THREE.Group();
  root.name='Chicken Run · Blacktide Waterfront Circuit';
  root.position.set(place.x,TRACK_BASE_Y,place.z);root.rotation.y=place.yaw;parent.add(root);
  root.updateWorldMatrix(true,false);
  const course=new THREE.Group();root.add(course);
  buildChickenOval(course,{shoreOffset:place.offset,low});
  const crowd=new THREE.Group(), house=new THREE.Group();
  crowd.name='Chicken Run spectators';house.name='Chicken Run house race';root.add(crowd,house);
  crowd.visible=house.visible=false;
  for(let i=0;i<(low?4:7);i++){
    const row=i%3,x=STANDS.x-1.08-row*.61,z=(i%2?-1:1)*(3.6+i*.92);
    const trainer=NPC_RACE_BIRDS[i];
    const npc=buildWalker({lite:true,skin:i%4,suit:trainer?.coat??[0x354257,0x693b34,0x354b45][row],accent:0xf0b176});
    npc.name=trainer?.trainer??'Waterfront spectator';
    npc.userData.chickenKey=trainer?.key;
    npc.position.set(x,STANDS_DECK+.36+row*.31,z);
    npc.rotation.y=-Math.PI/2;npc.scale.setScalar(.90);
    for(const leg of npc.userData.legs||[])leg.rotation.x=Math.PI/2;
    crowd.add(npc);
  }
  const gate=place.toWorld(-place.offset-3,0),venue=place.toWorld(STANDS_CUE.x,STANDS_CUE.z);
  const worldAisle=new THREE.Vector3(venue.x,root.position.y+STANDS_DECK,venue.z);
  const boardwalk=place.toWorld(-place.offset-6,0);
  // Use the city's real deck layer so people can walk out over the lake.
  const run=approachLength(place.offset),rise=DECK_WORLD_Y;
  decks.push({base:boardwalk,dir:place.cross,side:place.axis,v0:0,v1:run,hw:2.07,heightAt:v=>approachY(v,place.offset)});
  const platform=place.toWorld(STANDS.x,0);
  decks.push({base:platform,dir:place.axis,side:place.cross,v0:-STANDS.halfZ,v1:STANDS.halfZ,hw:STANDS.halfX,h:rise});
  const panel=document.createElement('canvas');panel.width=768;panel.height=400;
  const ctx=panel.getContext('2d'), map=new THREE.CanvasTexture(panel);
  map.colorSpace=THREE.SRGBColorSpace;
  const board=new THREE.Mesh(new THREE.PlaneGeometry(10.8,5.6),new THREE.MeshBasicMaterial({map}));
  board.name='Chicken Run house standings';board.position.set(18.3,3.15,0);board.rotation.y=-Math.PI/2;
  root.add(board);
  let previousBoard='';
  function boardStandings(race){
    const order=raceOrder(race);
    const status=race.t<0?'AT THE START':race.finish.length===race.birds.length?'FINAL RESULTS':'HOUSE RACE';
    const key=status+order.join('');
    if(key===previousBoard)return;previousBoard=key;
    ctx.fillStyle='#181718';ctx.fillRect(0,0,768,400);
    ctx.strokeStyle='#b17440';ctx.lineWidth=6;ctx.strokeRect(10,10,748,380);
    ctx.fillStyle='#ffc785';ctx.font='bold 36px system-ui';ctx.fillText(status,30,59);
    ctx.fillStyle='#fff0d1';ctx.font='bold 38px system-ui';
    order.forEach((i,rank)=>{
      const b=race.birds[i];
      ctx.fillText(`${rank+1}. ${b.name} · ${b.trainer}`,34,123+rank*68,695);
    });
    map.needsUpdate=true;
  }
  boardStandings(newRace({house:true}));
  let loaded=null, loading=false, failedAt=0, race=null, slot=-1, stepNo=0;
  function update(dt,cam,available){
    const near=available&&Math.hypot(cam.x-place.x,cam.z-place.z)<(low?78:126);
    crowd.visible=near||chickenRunActive();
    house.visible=near&&!chickenRunActive()&&!!loaded;
    if(!near||chickenRunActive())return;
    if(!loaded&&!loading&&Date.now()>=failedAt){
      loading=true;new GLTFLoader().loadAsync(MODEL.href).then(asset=>{loaded=buildRaceFigures(house,asset);})
        .catch(()=>{failedAt=Date.now()+15000;}).finally(()=>{loading=false;});
    }
    if(!loaded)return;
    const seconds=Date.now()/1000,index=Math.floor(seconds/SLOT),target=Math.floor((seconds-index*SLOT)/STEP);
    if(index!==slot||target<stepNo){
      slot=index;stepNo=0;race=newRace({house:true,seed:index});loaded.applyRoster(race.birds);
    }
    for(;stepNo<target;stepNo++)tickRace(race,STEP);
    boardStandings(race);
    for(let i=0;i<loaded.figures.length;i++)poseRaceBird(loaded.figures[i],race.birds[i],race.t,dt);
    const nearFinish=race.birds.some(b=>b.p>121&&b.finishedAt===null);
    crowd.children.forEach((npc,i)=>{
      npc.rotation.y=-Math.PI/2+Math.sin(race.t*.55+i)*.21;
      const arm=npc.userData.arms?.[i%2];
      const ownBird=race.birds.find(b=>b.key===npc.userData.chickenKey);
      const cheering=ownBird?ownBird.p>113&&ownBird.finishedAt===null:nearFinish;
      if(arm)arm.rotation.x=cheering?-1.27-Math.sin(race.t*8+i)*.34:-.13;
    });
  }
  function interact(pos){
    const stands=Math.abs(pos.y-worldAisle.y)<2.4&&Math.hypot(pos.x-worldAisle.x,pos.z-worldAisle.z)<3.3;
    const access=Math.abs(pos.y)<2.6&&Math.hypot(pos.x-gate.x,pos.z-gate.z)<3.2;
    if(!stands&&!access)return null;
    const p=stands?worldAisle:gate;
    return {d:Math.hypot(pos.x-p.x,pos.z-p.z),label:'Chicken Run · Race or watch from the stands',
      act:()=>openRace(api)};
  }
  function blocksBoat(x,z){
    const a=x-place.x,b=z-place.z,u=a*place.cross.x+b*place.cross.z,v=a*place.axis.x+b*place.axis.z;
    const inOval=Math.hypot(u,Math.max(0,Math.abs(v)-OVAL_STRAIGHT/2))<=OVAL_RADIUS+OVAL_HALF_WIDTH+1;
    const inStands=Math.abs(u-STANDS.x)<=STANDS.halfX+1&&Math.abs(v)<=STANDS.halfZ+1;
    return inOval||inStands||(u>=-place.offset-6&&u<=STANDS.x+1&&Math.abs(v)<2.7);
  }
  const api={scene,root,place,gate,venue:worldAisle,update,interact,blocksBoat,
    copyForRace(){const stands=new THREE.Group();for(const npc of crowd.children){
      // The low-poly spectators are static posed meshes here; controller
      // metadata may keep references to arms/legs, not needed for the copy.
      function copy(node){
        const out=node.isMesh?new THREE.Mesh(node.geometry,node.material):new THREE.Group();
        out.position.copy(node.position);out.quaternion.copy(node.quaternion);out.scale.copy(node.scale);
        out.visible=node.visible;for(const child of node.children)out.add(copy(child));return out;
      }
      stands.add(copy(npc));
    }return {course:course.clone(true),stands};}};
  return api;
}
