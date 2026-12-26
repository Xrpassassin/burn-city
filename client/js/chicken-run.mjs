import { createRoostBirdVisual } from './roost-bird-visual.mjs';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FINISH, LANES, laneX, manualAction, newRace, raceOrder, segmentAt, tickRace } from './chicken-run-core.mjs';
import { buildChickenOval, ovalBirdPose, STANDS_CAM, STANDS_LOOK } from './chicken-run-oval.mjs';
import { ovalPose, STANDS } from './chicken-run-oval-layout.mjs';

let active=null;
export const chickenRunActive=()=>active!==null;
export function renderChickenRun(renderer, dt) {
  if(!active)return false;
  active.draw(renderer,dt);
  return true;
}

const COLORS=[0xffe0ad,0xbb542a,0xe9d9a3,0x696578];
const MOTIONS={ArrowLeft:'left',ArrowRight:'right',KeyQ:'peckLeft',KeyE:'peckRight',Space:'boost'};
const cssURL=new URL('../chicken-run.css',import.meta.url);
const NUM=1/60;

// SkeletonUtils remaps bones. Transient controller state does not belong on a
// visual copy (and may contain circular systems); restore it synchronously.
function cloneVisual(source){
  const records=[];
  source.traverse(node=>{records.push([node,node.userData]);node.userData={};});
  try{return clone(source);}finally{for(const [node,data] of records)node.userData=data;}
}

export function claimChickenView(view){
  if(active)return false;
  active=view;
  return true;
}
export function releaseChickenView(view){if(active===view)active=null;}

function buildScene(asset, avatar, bird, stage) {
  const scene=new THREE.Scene(),root=new THREE.Group();
  const camera=new THREE.PerspectiveCamera(57,1,.08,250);
  scene.background=new THREE.Color(0x93bcc5);
  scene.fog=new THREE.FogExp2(0x93bcc5,.010);
  scene.add(new THREE.HemisphereLight(0xffeee1,0x778a90,2));
  const sun=new THREE.DirectionalLight(0xffd09e,2.35);
  sun.position.set(-25,45,-15);scene.add(sun);
  scene.add(root);
  // Use an exact visual copy of the build in the city, rather than drawing the
  // entire city a second time on phones. The public house races still run in
  // the real waterfront; play sessions remain local single-player.
  const shell=stage?.copyForRace?.();
  const oval=shell?null:buildChickenOval(root);
  if(shell)root.add(shell.course,shell.stands);
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(300,300),new THREE.MeshStandardMaterial({color:0x477b8a,roughness:.55}));
  sea.rotation.x=-Math.PI/2;sea.position.y=-.86;root.add(sea);
  if(stage){
    const shore=new THREE.Mesh(new THREE.PlaneGeometry(84,170),new THREE.MeshStandardMaterial({color:0xcbb283,roughness:.9}));
    shore.rotation.x=-Math.PI/2;shore.position.set(-stage.place.offset-42,-1.10,0);root.add(shore);
    sea.geometry.dispose();sea.geometry=new THREE.PlaneGeometry(300,300).translate(150-stage.place.offset,0,0);
  }
  if(avatar){
    const spectator=cloneVisual(avatar);
    spectator.visible=true;spectator.position.set(STANDS.x+.4,STANDS.deck,4);
    spectator.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2);
    root.add(spectator);
  }
  const flock=buildRaceFigures(root,asset,bird);
  return {scene,camera,root,figures:flock.figures,applyRoster:flock.applyRoster,dispose(){
    flock.dispose();oval?.dispose();
    for(const o of root.children)if(o.geometry?.type==='PlaneGeometry'){o.geometry.dispose();o.material.dispose();}
    root.removeFromParent();
  }};
}
export function buildRaceFigures(root,asset,bird={},count=COLORS.length){
  const resources=new Set(),own=x=>(resources.add(x),x);
  const figures=COLORS.slice(0,count).map((color,i)=>{
    const position=new THREE.Group(), figure=clone(asset.scene), mixer=new THREE.AnimationMixer(figure), featherMats=[];
    figure.scale.setScalar(.13);
    figure.traverse(mesh=>{
      if(mesh.isSkinnedMesh)mesh.frustumCulled=false;
      if(!mesh.isMesh)return;
      const adjust=base=>{
        if(base.name!=='Arena feathers'&&base.name!=='Arena comb')return base;
        const material=own(base.clone());
        if(base.name==='Arena feathers'){
          featherMats.push(material);
          material.color.set(i===0?(bird.palette?.feathers??color):color);
          const look=bird.look;
          if(i===0&&look)material.color.lerp(new THREE.Color(look.alignment<0?0x4b2539:0xf8ddb2),
            Math.abs(look.alignment)*look.intensity*.000058);
        }else if(i===0&&bird.palette?.comb!=null)material.color.set(bird.palette.comb);
        return material;
      };
      mesh.material=Array.isArray(mesh.material)?mesh.material.map(adjust):adjust(mesh.material);
    });
    const motions=Object.fromEntries(asset.animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
    if(i===0&&(bird.outfit||bird.visualLevels||bird.laser)){
      createRoostBirdVisual(position,figure)({outfit:bird.outfit,look:bird.look,levels:bird.visualLevels,laser:!!bird.laser,tint:false});
    }
    const ringGeometry=own(new THREE.RingGeometry(.38,.43,28));
    const disc=own(new THREE.MeshBasicMaterial({color:i===0?0xffce61:0xb7dbe2,side:THREE.DoubleSide,transparent:true,opacity:i===0?.85:.25,depthWrite:false}));
    const marker=new THREE.Mesh(ringGeometry,disc);
    marker.rotation.x=-Math.PI/2;
    root.add(marker,position);position.add(figure);
    return {figure,position,mixer,motions,marker,featherMats,current:null};
  });
  function applyRoster(birds){
    figures.forEach((f,i)=>{
      const {key,name,trainer,feathers}=birds[i];
      f.position.name=trainer?`${name} · ${trainer}’s chicken`:name;
      f.marker.material.opacity=trainer?.25:.85;
      f.marker.material.color.set(trainer?0xb7dbe2:0xffce61);
      if(key)for(const material of f.featherMats)material.color.set(feathers);
    });
  }
  return {figures,applyRoster,dispose(){
    for(const f of figures){f.mixer.stopAllAction();f.mixer.uncacheRoot(f.figure);f.position.removeFromParent();f.marker.removeFromParent();}
    for(const resource of resources)resource.dispose();
  }};
}

export function poseRaceBird(f,b,t,dt){
  const running=t>0&&b.finishedAt===null,peck=t-b.peckAt<.42;
  const p=ovalBirdPose(b.p,b.x,b.id,t,running),{flight:flap,swim,climb}=p;
  const steering=(laneX(b.lane)-b.x)*.18;
  f.position.position.set(p.x,p.y,p.z);
  f.position.rotation.set(flap?-.15*Math.cos((b.p-72)*Math.PI/37):swim?.12:climb?-.23:0,
    p.yaw+(peck?-b.peckDir*.69:steering),flap?steering*.75:0);
  f.marker.position.set(p.x,p.markerY,p.z);
  const name=peck?'Pecking1':running&&!flap&&!swim?'Walk':'Idle1';
  if(f.current!==name){
    f.motions[f.current]?.fadeOut(.08);
    f.motions[name]?.reset().setEffectiveTimeScale(peck?2:1).setEffectiveWeight(1).fadeIn(.08).play();
    f.current=name;
  }
  if(name==='Walk')f.motions.Walk?.setEffectiveTimeScale(climb?1.28:b.boost>0?2.4:1.75);
  f.mixer.update(dt);
}

export function openChickenRun({asset,avatar,bird,xp,canvas,onExit,onUpgrades,fromTrack=false,stage:waterfront}){
  if(active||!asset)return false;
  if(!document.querySelector('link[data-chicken-run]')){
    const link=document.createElement('link');
    link.rel='stylesheet';link.href=cssURL.href;link.dataset.chickenRun='';document.head.append(link);
  }
  const world=buildScene(asset,avatar,bird,waterfront);

  const dialog=document.createElement('dialog');
  dialog.className='chicken-run';dialog.setAttribute('aria-label','Chicken Run');
  dialog.innerHTML=`
  <header><div><small>BLACKTIDE RACE CLUB</small><h2>Chicken Run</h2></div><button type="button" data-exit>${fromTrack?'Back to waterfront':'Back to Roost'}</button></header>
  <section class="cr-hud" aria-label="Race HUD">
    <p data-stage>Dirt · Canal · Flight · Climb · Dirt</p><p data-standings></p>
    <label data-energy hidden>Energy <meter min="0" max="1" value="1"></meter></label>
    <ol data-ranks hidden></ol>
  </section>
  <section class="cr-setup"><p>Race three local trainers’ chickens. Your bird uses its Training Yard skills.</p>
    <div class="cr-rivals"><small>MEET YOUR RIVALS</small><ul data-rivals></ul></div>
    <label><input type="checkbox" data-manual> Manual Mode</label>
    <p data-mode-help>Autopilot: your bird chooses its own lanes, sprints, and pecks.</p>
    <div class="cr-control"><button type="button" data-start>Start race</button>
    <button type="button" data-upgrades ${onUpgrades?'':'hidden'}>My flock &amp; upgrades</button></div>
    <small>Local preview · No stakes or prizes</small>
  </section>
  <p class="cr-log" data-log role="status" aria-live="polite"></p>
  <div class="cr-bottom" hidden><button type="button" data-view>View stands</button>
    <div class="cr-control" hidden aria-label="Manual controls">
      <button type="button" data-act="left">← Lane</button><button type="button" data-act="right">Lane →</button>
      <button type="button" data-act="peckLeft">Peck ←</button><button type="button" data-act="peckRight">Peck →</button>
      <button type="button" data-act="boost">Sprint</button>
    </div>
    <button type="button" data-retry hidden>Race again</button>
  </div>`;
  const q=selector=>dialog.querySelector(selector), choose=q('[data-manual]');
  const start=q('[data-start]'), stage=q('[data-stage]'), names=q('[data-standings]'), log=q('[data-log]');
  const energy=q('[data-energy]'), meter=energy.querySelector('meter'), ranks=q('[data-ranks]');
  const setup=q('.cr-setup'), rivalList=q('[data-rivals]'), bottom=q('.cr-bottom'), controls=q('.cr-control'), retry=q('[data-retry]'), view=q('[data-view]');
  const clean=new AbortController();
  const on=(target,event,fn)=>target.addEventListener(event,fn,{signal:clean.signal});
  const viewport=new THREE.Vector2(), target=new THREE.Vector3(), eye=new THREE.Vector3(), look=new THREE.Vector3();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let race=newRace({bird,xp,seed:Math.floor(Math.random()*0x100000000)}), started=false, fromStands=false, accumulator=0, hudAt=-99, lastEvent=null, done=false;
  const initialCamera=()=>{
    world.camera.position.set(STANDS_CAM.x,STANDS_CAM.y,STANDS_CAM.z);
    look.set(STANDS_LOOK.x,STANDS_LOOK.y,STANDS_LOOK.z);
    world.root.localToWorld(world.camera.position);world.root.localToWorld(look);world.camera.lookAt(look);
  };
  function applyRoster(){
    world.applyRoster(race.birds);
    const rows=[];
    for(const b of race.birds.filter(x=>x.trainer)){
      const li=document.createElement('li');
      li.textContent=`${b.name} · ${b.trainer} · ${b.style}`;
      rows.push(li);
    }
    rivalList.replaceChildren(...rows);
  }
  applyRoster();
  initialCamera();
  function exit(restore=true){
    if(active?.dialog!==dialog)return;
    active=null;clean.abort();
    document.body.classList.remove('chicken-run-open');
    canvas?.classList.remove('chicken-run-world');
    if(dialog.open)dialog.close();
    dialog.remove();world.dispose();if(restore)onExit?.();
  }
  function restart(){
    started=true;done=false;fromStands=false;accumulator=0;hudAt=-99;lastEvent=null;
    // Keep the advertised rivals and lanes when entering. Subsequent laps
    // against these trainers are retries, not a hidden roster reroll.
    race=newRace({bird,xp,manual:choose.checked,seed:race.originalSeed});
    applyRoster();
    setup.hidden=true;bottom.hidden=false;controls.hidden=!race.manual;retry.hidden=true;
    energy.hidden=false;ranks.hidden=true;view.textContent='View stands';
    log.textContent=race.manual?'Arrows change lanes · Q/E peck · Space sprints':'Autopilot · Watch your bird make its own moves';
    dialog.focus({preventScroll:true});
  }
  function updateHud(){
    const b=race.birds[0], order=raceOrder(race), terrain=segmentAt(b.p).name;
    stage.textContent=done?'Race finished':race.t<0?`Starts in ${Math.ceil(-race.t)}`:b.finishedAt!==null?'Waiting for the field':terrain;
    names.textContent=`${b.name} · ${order.indexOf(0)+1}/${LANES} · ${Math.round(b.p)}/${FINISH} m`;
    meter.value=b.energy;
    const event=race.events.at(-1);
    if(event&&event!==lastEvent){
      lastEvent=event;
      const a=race.birds[event.from]?.name,c=race.birds[event.to]?.name;
      log.textContent=event.kind==='miss'?'No rival in pecking range.':event.kind==='counter'?`${c} counters ${a}!`:`${a} pecks ${c}!`;
    }
    if(done&&!ranks.childElementCount){
      for(const id of order){
        const other=race.birds[id], li=document.createElement('li');
        li.textContent=`${other.name}${other.trainer?' · '+other.trainer:' · Your chicken'} · ${other.finishedAt.toFixed(2)} s`;
        ranks.append(li);
      }
      ranks.hidden=false;controls.hidden=true;retry.hidden=false;
      log.textContent=`${race.birds[order[0]].name} wins Chicken Run!`;
    }
  }
  function draw(renderer,dt) {
    if(!dialog.open){exit();return;}
    if(started&&!done&&!document.hidden){
      accumulator+=Math.min(dt,.12);
      while(accumulator>=NUM){tickRace(race,NUM);accumulator-=NUM;}
      done=race.finish.length===LANES;
      if(done||race.t>=hudAt+.10){updateHud();hudAt=race.t;}
    }
    for(let i=0;i<LANES;i++)poseRaceBird(world.figures[i],race.birds[i],race.t,dt);
    renderer.getSize(viewport);
    const aspect=viewport.x/Math.max(1,viewport.y);
    const b=race.birds[0], y=world.figures[0].position.position.y;
    if(!started||fromStands){
      eye.set(STANDS_CAM.x,STANDS_CAM.y,STANDS_CAM.z);
      target.set(STANDS_LOOK.x,STANDS_LOOK.y,STANDS_LOOK.z);
    }else{
      const behind=ovalPose(b.p-(aspect<.8?7.6:6.1),b.x*.84),ahead=ovalPose(b.p+5.1,b.x*.7);
      eye.set(behind.x,2.65+y*.87,behind.z);
      target.set(ahead.x,.76+y*.96,ahead.z);
    }
    world.root.localToWorld(eye);world.root.localToWorld(target);
    const blend=reduce.matches?1:1-Math.exp(-7.8*dt);
    world.camera.position.lerp(eye,blend);look.lerp(target,blend);world.camera.lookAt(look);
    if(world.camera.aspect!==aspect){
      world.camera.aspect=aspect;world.camera.fov=aspect<.8?68:57;world.camera.updateProjectionMatrix();
    }
    const exposure=renderer.toneMappingExposure;
    const oldTarget=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(null);
      renderer.toneMappingExposure=1;
      renderer.info.reset();
      renderer.render(world.scene,world.camera);
    }finally{renderer.toneMappingExposure=exposure;renderer.setRenderTarget(oldTarget);}
  }

  on(q('[data-upgrades]'),'click',()=>{if(!started&&onUpgrades){exit(false);onUpgrades();}});
  on(dialog,'keydown',e=>{
    e.stopPropagation();
    const action=MOTIONS[e.code];
    if(action&&started&&race.manual&&!done){
      if(e.code==='Space'&&e.target.matches?.('button,input'))return;
      e.preventDefault();if(!e.repeat)manualAction(race,action);
    }
  });
  for(const event of ['keyup','pointerdown','pointerup','click','contextmenu','touchstart','touchend'])on(dialog,event,e=>e.stopPropagation());
  on(dialog,'close',exit);
  on(globalThis,'pagehide',()=>{onExit=null;exit();});
  on(q('[data-exit]'),'click',exit);
  on(choose,'change',()=>{
    q('[data-mode-help]').textContent=choose.checked?'Manual: change lanes, sprint, or peck either side. Terrain skills still set your pace.':
      'Autopilot: your bird chooses its own lanes, sprints, and pecks.';
  });
  on(start,'click',restart);
  on(retry,'click',()=>{ranks.replaceChildren();restart();});
  on(view,'click',()=>{fromStands=!fromStands;view.textContent=fromStands?'Follow chicken':'View stands';dialog.focus({preventScroll:true});});
  for(const button of controls.querySelectorAll('[data-act]'))on(button,'click',()=>{
    manualAction(race,button.dataset.act);
    dialog.focus({preventScroll:true});
  });
  dialog.tabIndex=-1;
  document.body.append(dialog);
  active={dialog,draw};
  canvas?.classList.add('chicken-run-world');
  document.body.classList.add('chicken-run-open');
  try{dialog.showModal();}catch(error){exit();throw error;}
  return true;
}
