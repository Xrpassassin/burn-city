import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FINISH, LANES, laneX, manualAction, newRace, raceOrder, segmentAt, tickRace } from './chicken-run-core.mjs';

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

function buildScene(asset, avatar, bird) {
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x93bcc5);
  scene.fog=new THREE.FogExp2(0x93bcc5,.010);
  const camera=new THREE.PerspectiveCamera(57,1,.08,250);
  const resources=new Set(), own=x=>(resources.add(x),x);
  const paint=(color, roughness=.86)=>own(new THREE.MeshStandardMaterial({color,roughness}));
  const box=own(new THREE.BoxGeometry(1,1,1));
  const sand=paint(0xb08653), path=paint(0x9d643e), pilings=paint(0x313839),
    boards=paint(0x60412e), cream=paint(0xf3cf90), brass=paint(0xf6a153), red=paint(0xa85442),
    water=paint(0x256e82,.4), foam=paint(0x79c7c5), sea=paint(0x477b8a,.55), rock=paint(0x636e73),
    dark=paint(0x2e2b2c), canopy=paint(0x693436);
  const block=(material,x,y,z,w,h,d,root=scene)=>{
    const mesh=new THREE.Mesh(box,material);
    mesh.scale.set(w,h,d);mesh.position.set(x,y,z);root.add(mesh);return mesh;
  };
  scene.add(new THREE.HemisphereLight(0xffeee1,0x778a90,2));
  const sun=new THREE.DirectionalLight(0xffd09e,2.35);
  sun.position.set(-25,45,-15);scene.add(sun);
  block(sea,0,-1.3,75,230,.25,270);
  block(path,0,-.29,13,8,.58,52);
  block(sand,0,-.28,125.5,8,.56,33);
  block(water,0,-.16,55.5,8,.24,33);
  block(rock,0,-1.06,90.5,8,.1,37);
  for(const side of [-1,1]){
    block(boards,side*4.47,-.13,64,1.1,.44,158);
    block(pilings,side*4.97,.54,64,.09,.1,158);
    for(let k=-10;k<146;k+=6){
      block(pilings,side*5.03,.02,k,.35,2.1,.36);
      if(k%12===2){
        block(brass,side*5.03,1.12,k,.28,.16,.29);
        block(cream,side*5.03,1.24,k,.18,.12,.17);
      }
    }
  }
  for(let z=-5;z<140;z+=3.6){
    if(z>=39&&z<109)continue;
    for(let lane=0;lane<LANES-1;lane++)block(cream,(laneX(lane)+laneX(lane+1))/2,.012,z,.052,.024,1.45);
  }
  const ripples=[];
  for(let i=0;i<35;i++){
    const x=((i*3.73)%7)-3.5,z=40+(i*4.17)%31;
    const wave=block(foam,x,-.023,z,.44+(i%2)*.24,.01,.05);
    ripples.push({wave,x,z,phase:i*1.45});
  }
  for(let z=76;z<108;z+=8){
    block(pilings,0,-.72,z,8,.14,.22);
    for(const side of [-1,1]){
      block(brass,side*3.8,1.85,z,.13,3.3,.14);
      block(brass,side*2.0,3.54,z,3.65,.13,.14);
      block(cream,side*3.8,3.58,z,.37,.31,.4);
    }
  }
  for(const z of [0,FINISH]){
    for(let i=0;i<12;i++)block(i%2?cream:dark,i*.66-3.63,.041,z,.66,.058,.55);
    for(const side of [-1,1])block(pilings,side*4.05,1.55,z,.27,3.1,.27);
    block(red,0,3.16,z,8.3,.39,.26);
    block(brass,0,3.4,z,8.3,.07,.26);
  }
  // Low timber stands on the starboard edge, not in the racers’ flight path.
  for(let row=0;row<4;row++){
    block(boards,-6.18-row*1.1,row*.45-.08,11,1.28,.36,18.5);
    block(cream,-6.25-row*1.1,row*.45+.13,11,1.08,.14,18);
  }
  for(const z of [2,20]){
    block(pilings,-9.85,1.8,z,.19,4.8,.19);
    block(pilings,-6.0,1.8,z,.19,4.8,.19);
  }
  block(canopy,-7.88,4.23,11,4.5,.25,18.7);
  for(let i=0;i<14;i++){
    const px=(i%2?1:-1)*(13+i%4*5), z=((i*13.7)%160)-3;
    const s=2+(i%4)*.7;
    const shoal=block(rock,px,-.63,z,s,s*.42,s*.77);
    shoal.rotation.y=i*.75;
  }

  if(avatar){
    const spectator=cloneVisual(avatar);
    spectator.visible=true; spectator.position.set(-7.42,.66,9);
    spectator.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2);
    // Use the same active avatar, posed at the bench, without moving the city player.
    const legs=avatar.userData.legs||[];
    for(const leg of legs){
      const steps=[];let node=leg;
      while(node&&node!==avatar){steps.unshift(node.parent?.children.indexOf(node));node=node.parent;}
      if(node===avatar){
        const seated=steps.reduce((parent,index)=>parent?.children[index],spectator);
        if(seated)seated.rotation.x=Math.PI/2;
      }
    }
    scene.add(spectator);
  }

  const figures=COLORS.map((color,i)=>{
    const position=new THREE.Group(), figure=clone(asset.scene), mixer=new THREE.AnimationMixer(figure);
    figure.scale.setScalar(.13);
    figure.traverse(mesh=>{
      if(mesh.isSkinnedMesh)mesh.frustumCulled=false;
      if(!mesh.isMesh)return;
      const adjust=base=>{
        if(base.name!=='Arena feathers'&&base.name!=='Arena comb')return base;
        const material=own(base.clone());
        if(base.name==='Arena feathers'){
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
    const ringGeometry=own(new THREE.RingGeometry(.38,.43,28));
    const disc=own(new THREE.MeshBasicMaterial({color:i===0?0xffce61:0xb7dbe2,side:THREE.DoubleSide,transparent:true,opacity:i===0?.85:.25,depthWrite:false}));
    const marker=new THREE.Mesh(ringGeometry,disc);
    marker.rotation.x=-Math.PI/2;
    scene.add(marker,position);position.add(figure);
    return {figure,position,mixer,motions,marker,current:null};
  });
  return {scene,camera,figures,ripples,dispose(){
    for(const f of figures){f.mixer.stopAllAction();f.mixer.uncacheRoot(f.figure);}
    for(const resource of resources)resource.dispose();
  }};
}

function flightAltitude(p){
  if(p<=72||p>=109)return 0;
  const t=(p-72)/37;
  return Math.sin(Math.PI*t)**.78*4.3;
}
function pose(f,b,t,dt){
  const leg=segmentAt(b.p), flap=b.p>72&&b.p<109, swim=leg.skill==='swimming';
  const running=t>0&&b.finishedAt===null;
  const peck=t-b.peckAt<.42;
  const y=swim?-.08:flightAltitude(b.p);
  f.position.position.set(b.x,y+(running?Math.sin(t*(flap?15:swim?8:14)+b.id)*(flap?.12:swim?.06:.028):0),b.p);
  const steering=(laneX(b.lane)-b.x)*.18;
  f.position.rotation.set(flap?-.15*Math.cos((b.p-72)*Math.PI/37):swim?.12:0,
    peck? -b.peckDir*.69 : steering,flap?steering*.75:0);
  f.marker.position.set(b.x,flap?-.94:Math.max(.06,y+.10),b.p);
  const name=peck?'Pecking1':running&&!flap&&!swim?'Walk':'Idle1';
  if(f.current!==name){
    f.motions[f.current]?.fadeOut(.08);
    f.motions[name]?.reset().setEffectiveTimeScale(peck?2:1).setEffectiveWeight(1).fadeIn(.08).play();
    f.current=name;
  }
  if(name==='Walk')f.motions.Walk?.setEffectiveTimeScale(b.boost>0?2.4:1.75);
  f.mixer.update(dt);
}

export function openChickenRun({asset,avatar,bird,xp,canvas,onExit}){
  if(active||!asset)return false;
  if(!document.querySelector('link[data-chicken-run]')){
    const link=document.createElement('link');
    link.rel='stylesheet';link.href=cssURL.href;link.dataset.chickenRun='';document.head.append(link);
  }
  const world=buildScene(asset,avatar,bird);
  const dialog=document.createElement('dialog');
  dialog.className='chicken-run';dialog.setAttribute('aria-label','Chicken Run');
  dialog.innerHTML=`
  <header><div><small>BLACKTIDE RACE CLUB</small><h2>Chicken Run</h2></div><button type="button" data-exit>Back to Roost</button></header>
  <section class="cr-hud" aria-label="Race HUD">
    <p data-stage>Dirt · Canal · Flight · Dirt</p><p data-standings></p>
    <label data-energy hidden>Energy <meter min="0" max="1" value="1"></meter></label>
    <ol data-ranks hidden></ol>
  </section>
  <section class="cr-setup"><p>Race three house rivals. Your bird runs, swims, and flies using its Training Yard skills.</p>
    <label><input type="checkbox" data-manual> Manual Mode</label>
    <p data-mode-help>Autopilot: your bird chooses its own lanes, sprints, and pecks.</p>
    <button type="button" data-start>Start race</button>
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
  const setup=q('.cr-setup'), bottom=q('.cr-bottom'), controls=q('.cr-control'), retry=q('[data-retry]'), view=q('[data-view]');
  const clean=new AbortController();
  const on=(target,event,fn)=>target.addEventListener(event,fn,{signal:clean.signal});
  const viewport=new THREE.Vector2(), target=new THREE.Vector3(), eye=new THREE.Vector3(), look=new THREE.Vector3();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let race=newRace({bird,xp}), started=false, fromStands=false, accumulator=0, hudAt=-99, lastEvent=null, done=false, visualTime=0;
  const initialCamera=()=>{world.camera.position.set(-9,4.7,-7.8);look.set(-1,1,8);world.camera.lookAt(look);};
  initialCamera();
  function exit(){
    if(active?.dialog!==dialog)return;
    active=null;clean.abort();
    document.body.classList.remove('chicken-run-open');
    canvas?.classList.remove('chicken-run-world');
    if(dialog.open)dialog.close();
    dialog.remove();world.dispose();onExit?.();
  }
  function restart(){
    started=true;done=false;fromStands=false;accumulator=0;hudAt=-99;lastEvent=null;
    race=newRace({bird,xp,manual:choose.checked,seed:Math.floor(Math.random()*0x100000000)});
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
        li.textContent=`${other.name}${id?' · House bot':''} · ${other.finishedAt.toFixed(2)} s`;
        ranks.append(li);
      }
      ranks.hidden=false;controls.hidden=true;retry.hidden=false;
      log.textContent=`${race.birds[order[0]].name} wins Chicken Run!`;
    }
  }
  function draw(renderer,dt) {
    if(!dialog.open){exit();return;}
    visualTime+=dt;
    if(started&&!done&&!document.hidden){
      accumulator+=Math.min(dt,.12);
      while(accumulator>=NUM){tickRace(race,NUM);accumulator-=NUM;}
      done=race.finish.length===LANES;
      if(done||race.t>=hudAt+.10){updateHud();hudAt=race.t;}
    }
    for(let i=0;i<LANES;i++)pose(world.figures[i],race.birds[i],race.t,dt);
    if(!reduce.matches)for(const {wave,x,z,phase} of world.ripples){
      wave.position.x=x+Math.sin(visualTime*1.2+phase)*.3;wave.position.z=z+Math.cos(visualTime*.86+phase)*.38;
    }
    renderer.getSize(viewport);
    const aspect=viewport.x/Math.max(1,viewport.y);
    const b=race.birds[0], y=world.figures[0].position.position.y;
    if(!started){
      eye.set(-10.9,3.05,.6);target.set(-4.6,1.1,6.6);
    }else if(fromStands){
      eye.set(-11.8,6.8,1.8);target.set(-3.6,.9,10.2);
    }else{
      eye.set(b.x,2.55+y*.82,b.p-(aspect<.8?7.8:6.15));
      target.set(b.x*.72,.83+y*.95,b.p+6.7);
    }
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
