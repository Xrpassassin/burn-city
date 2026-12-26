import * as THREE from 'three';
import {buildRaceFigures,claimChickenView,releaseChickenView} from './chicken-run.mjs';
import {DRILLS,newYardRun,stepYard} from './roost-yard-core.mjs';

const CSS=new URL('../chicken-run.css',import.meta.url);
const COLORS={swimming:0x54ded7,flying:0xffc067,climbing:0xed9363};
const KEYS={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',
 ArrowDown:'down',KeyS:'down',Space:'action'};
const V=(...a)=>new THREE.Vector3(...a);
function yardWorld(asset,bird){
 const scene=new THREE.Scene(), root=new THREE.Group(), grounds=new THREE.Group();
 scene.background=new THREE.Color(0x95b6c5);
 scene.fog=new THREE.Fog(0x95b6c5,35,90);
 scene.add(root,new THREE.HemisphereLight(0xfff1d9,0x657c80,2.45));
 const sun=new THREE.DirectionalLight(0xffdabe,2.4);sun.position.set(-13,28,14);scene.add(sun);
 root.add(grounds);
 const camera=new THREE.PerspectiveCamera(59,1,.1,160),viewport=new THREE.Vector2();
 const resources=new Set(),own=r=>(resources.add(r),r);
 const material=(color,more={})=>own(new THREE.MeshStandardMaterial({color,roughness:.82,...more}));
 const sand=material(0x8b704f),edge=material(0x47362d),water=material(0x338b92,{metalness:.25,roughness:.38});
 const glows=Object.fromEntries(Object.entries(COLORS).map(([k,c])=>[k,material(c,{emissive:c,emissiveIntensity:.3})]));
 const box=(m,w,h,d,x,y,z)=>{
   const o=new THREE.Mesh(own(new THREE.BoxGeometry(w,h,d)),m);o.position.set(x,y,z);grounds.add(o);return o;
 };
 const hoop=(color,r,x,y,z)=>{
   const o=new THREE.Mesh(own(new THREE.TorusGeometry(r,.085,7,32)),color);
   o.position.set(x,y,z);grounds.add(o);return o;
 };
 const flock=buildRaceFigures(root,asset,bird,1), actor=flock.figures[0];
 actor.marker.visible=false;
 const look=V(),eye=V();
 let shown=null,markers=[];
 function clear(){
   for(const object of [...grounds.children]){
     object.removeFromParent();object.geometry.dispose();resources.delete(object.geometry);
   }
 }
 function layout(skill){
   clear();shown=skill;
   const c=glows[skill],d=DRILLS[skill];
   box(sand,48,.45,65,0,-.3,-18);
   if(skill==='climbing'){
     box(edge,8,.28,5,0,8.88,-2.45);
     for(let x=-3;x<=3;x+=.75)box(edge,.11,9,.15,x,4.5,-.68);
     for(let y=.3;y<9;y+=.38)box(edge,7,.085,.16,0,y,-.68);
     markers=d.gates.map(g=>box(c,3,.13,.14,0,g.y,-.6));
     box(c,6,.10,.16,0,9.02,-.83);
   }else{
     box(skill==='swimming'?water:sand,8,.19,39,0,skill==='swimming'?.18:-.02,-18.5);
     for(const x of [-4.15,4.15]){
       box(edge,.35,.35,39,x,.04,-18.5);
       for(let z=0;z>=-37;z-=4)box(edge,.18,.85,.18,x,.45,z);
     }
     markers=d.gates.map(g=>{
       if(skill==='flying')return hoop(c,1.41,g.x,g.y,-g.z);
       [-1.42,1.42].forEach(o=>box(c,.23,.68,.23,g.x+o,.58,-g.z));
       return box(c,2.9,.07,.13,g.x,.32,-g.z);
     });
     box(c,7.4,.075,.33,0,.31,-d.finish);
   }
 }
 function draw(renderer,state,dt){
   if(shown!==state.skill)layout(state.skill);
   markers.forEach((m,i)=>m.visible=i>=state.next);
   const swim=state.skill==='swimming',fly=state.skill==='flying',climb=state.skill==='climbing';
   const z=-state.z+(climb&&state.done?-1.25:0);
   actor.position.position.set(state.x,state.y+(swim?-.06:.10),z);
   actor.position.rotation.set(climb?-.30:fly?-.10*state.vy:swim?.13:0,Math.PI,0);
   const motion=climb||swim?'Walk':fly&&state.y>0?'Idle1':'Walk';
   if(actor.current!==motion){actor.motions[actor.current]?.stop();actor.motions[motion]?.reset().play();actor.current=motion;}
   actor.motions[motion]?.setEffectiveTimeScale(state.done||climb ? .75 : swim ? 1.35 : 1.65);
   actor.mixer.update(dt);
   eye.set(climb?3.6:state.x*.30,state.y+(swim?3.8:3.4),z+(climb?7:7.3));
   look.set(state.x*.35,state.y+(climb?1.5:.65),z-(climb?0:6));
   camera.position.copy(eye);camera.lookAt(look);
   renderer.getSize(viewport);const aspect=viewport.x/Math.max(1,viewport.y);
   if(camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
   renderer.render(scene,camera);
 }
 return {draw,dispose(){flock.dispose();for(const r of resources)r.dispose();grounds.clear();scene.clear();}};
}

export function placeYardEntrance(parent,gate,place,groundAt,isLake,colliders,open){
 // Keep the sign off the waterfront ramp and reject submerged or elevated landings.
 let point;
 for(const cross of [-6,-10,-14])for(const lane of [7,-7,11,-11]){
   if(point)break;
   const x=gate.x+place.cross.x*cross+place.axis.x*lane,z=gate.z+place.cross.z*cross+place.axis.z*lane;
   if(isLake(x,z)||colliders.some(c=>Number.isFinite(c.r)&&Math.hypot(x-c.x,z-c.z)<c.r+1.2))continue;
   const y=groundAt(x,z);
   if(Number.isFinite(y)&&Math.abs(y)<1.8)point={x,y,z};
 }
 if(!point)return null;
 const root=new THREE.Group();root.name='Roost Training Grounds';root.position.set(point.x,point.y,point.z);
 root.rotation.y=place.yaw;parent.add(root);
 const banner=document.createElement('canvas');banner.width=640;banner.height=230;
 const ctx=banner.getContext('2d');ctx.fillStyle='#231912';ctx.fillRect(0,0,640,230);
 ctx.strokeStyle='#ffbe6d';ctx.lineWidth=9;ctx.strokeRect(7,7,626,216);
 ctx.fillStyle='#ffe2b8';ctx.font='bold 50px system-ui';ctx.textAlign='center';
 ctx.fillText('ROOST TRAINING',320,91);ctx.font='bold 30px system-ui';ctx.fillText('FLY  •  SWIM  •  CLIMB',320,161);
 const tex=new THREE.CanvasTexture(banner);tex.colorSpace=THREE.SRGBColorSpace;
 const post=new THREE.Mesh(new THREE.BoxGeometry(.12,2,.12),new THREE.MeshBasicMaterial({color:0x684d38}));
 post.position.y=1;const sign=new THREE.Mesh(new THREE.PlaneGeometry(3,.98),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
 sign.position.set(0,1.9,.09);root.add(post,sign);
 return {point,interact(pos){
   const d=Math.hypot(pos.x-point.x,pos.z-point.z);
   return d<3.4&&Math.abs(pos.y-point.y)<2.5?{d,label:'Roost Training Grounds · Fly, swim or climb',act:open}:null;
 }};
}

export function openRoostYard({asset,canvas,bird,award,onExit}){
 const view={draw};if(!claimChickenView(view))return false;
 if(!document.querySelector('link[data-chicken-run]')){
   const link=document.createElement('link');link.rel='stylesheet';link.href=CSS.href;link.dataset.chickenRun='';document.head.append(link);
 }
 const dialog=document.createElement('dialog');dialog.className='chicken-run';dialog.setAttribute('aria-label','Roost Training Grounds');
 dialog.innerHTML=`<header><div><small>BLACKTIDE WATERFRONT</small><h2>Training Grounds</h2></div><button type="button" data-exit>Leave yard</button></header>
 <section class="cr-hud"><p data-name></p><p data-progress></p><p data-hint></p></section>
 <section class="cr-setup" data-choose><label>Drill <select><option value="swimming">Swimming · Current gates</option><option value="flying">Flying · Hoop course</option><option value="climbing">Climbing · Cargo net</option></select></label><button type="button" data-begin>Start drill</button><small>Free practice. XP is saved in this browser.</small></section>
 <p class="cr-log" role="status" data-result></p>
 <div class="cr-bottom roost-yard-controls" data-controls hidden><div class="roost-yard-stick" aria-hidden="true"><i></i></div><div class="cr-control"><button type="button" data-move="left">← Left</button><button type="button" data-move="right">Right →</button><button type="button" data-action>Stroke</button></div></div>`;
 const clean=new AbortController(),held=new Set(),ptr=new Map();
 const q=s=>dialog.querySelector(s),on=(target,type,fn,opt={})=>target.addEventListener(type,fn,{...opt,signal:clean.signal});
 const select=q('select'),controls=q('[data-controls]'),choose=q('[data-choose]'),result=q('[data-result]');
 const finish=q('[data-progress]'),hint=q('[data-hint]'),actionBtn=q('[data-action]');
 const stick=q('.roost-yard-stick'),nub=stick.firstElementChild;let stickId=null,steer=0,throttle=0;
 const hints={swimming:'Steer through the lit gates. Tap Stroke repeatedly to swim.',flying:'Flap to gain height, and steer through the hoops.',climbing:'Climb the lit center of the net to the platform.'};
 let course=newYardRun(select.value),running=false,pulse=false,last='',world;
 try{world=yardWorld(asset,bird);}catch(e){releaseChickenView(view);throw e;}
 q('[data-name]').textContent=bird?.name||'Practice chicken';
 const reset=()=>{
   course=newYardRun(select.value);hint.textContent=hints[course.skill]+' Keyboard: arrows or WASD and Space.';
   actionBtn.textContent=DRILLS[course.skill].action;finish.textContent='0 of 3 checkpoints';
 };
 function close(){
   releaseChickenView(view);clean.abort();world.dispose();held.clear();ptr.clear();
   document.body.classList.remove('chicken-run-open');canvas?.classList.remove('chicken-run-world');
   if(dialog.open)dialog.close();dialog.remove();onExit?.();
 }
 function draw(renderer,dt){
   if(running&&!document.hidden){
     const buttons=new Set([...held,...ptr.values()]);
     const input=Object.fromEntries([...buttons].map(k=>[k,true]));input.action=pulse;input.steer=steer;input.throttle=throttle;pulse=false;
     course=stepYard(course,input,dt);
     const progress=course.cleared+' of 3 checkpoints';
     if(progress!==last){finish.textContent=progress;last=progress;}
     if(course.done){
       running=false;controls.hidden=true;choose.hidden=false;held.clear();ptr.clear();resetStick();
       const xp=award(course.skill,course.cleared);
       result.textContent=`Course finished · ${course.cleared}/3 checkpoints · +${xp} ${DRILLS[course.skill].name} XP`;
       q('[data-begin]').textContent='Train again';
     }
   }
   world.draw(renderer,course,dt);
 }
 on(select,'change',reset);
 on(q('[data-begin]'),'click',()=>{
   reset();result.textContent='';last='';choose.hidden=true;controls.hidden=false;running=true;dialog.focus();
 });
 on(q('[data-exit]'),'click',close);on(dialog,'cancel',e=>{e.preventDefault();close();});
 function resetStick(){stickId=null;steer=throttle=0;nub.style.transform='';}
 function moveStick(e){
   const r=stick.getBoundingClientRect(),lim=r.width*.35,x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2;
   const scale=Math.max(lim,Math.hypot(x,y));
   steer=x/scale;throttle=-y/scale;
   nub.style.transform=`translate(${steer*lim}px,${-throttle*lim}px)`;
 }
 on(stick,'pointerdown',e=>{if(!running||stickId!==null)return;e.preventDefault();stickId=e.pointerId;stick.setPointerCapture(e.pointerId);moveStick(e);});
 on(stick,'pointermove',e=>{if(e.pointerId===stickId)moveStick(e);});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(stick,event,e=>{if(e.pointerId===stickId)resetStick();});
 on(window,'blur',()=>{held.clear();ptr.clear();pulse=false;resetStick();});
 for(const btn of controls.querySelectorAll('[data-move]')){
   on(btn,'pointerdown',e=>{e.preventDefault();btn.setPointerCapture(e.pointerId);ptr.set(e.pointerId,btn.dataset.move);});
   for(const name of ['pointerup','pointercancel','lostpointercapture'])on(btn,name,e=>ptr.delete(e.pointerId));
   on(btn,'click',e=>{if(e.detail===0&&running){
     course=stepYard(course,{[btn.dataset.move]:true},.05);
   }});
 }
 on(actionBtn,'click',()=>{if(running)pulse=true;});
 on(window,'keydown',e=>{
   const k=KEYS[e.code];if(!running||!k||e.ctrlKey||e.metaKey||e.altKey)return;
   e.preventDefault();e.stopImmediatePropagation();
   if(k==='action'){if(!e.repeat)pulse=true;}else held.add(k);
 },{capture:true});
 on(window,'keyup',e=>{const k=KEYS[e.code];if(k)held.delete(k);},{capture:true});
 document.body.append(dialog);document.body.classList.add('chicken-run-open');canvas?.classList.add('chicken-run-world');
 reset();dialog.showModal();return true;
}
