import * as THREE from 'three';
import { POD_SECONDS, STATION, canBoard, railPoint } from './universe-transit-core.mjs';

export { STATION };

export function mountUniverseTransit({scene,camera,player,mode,blocked,focus,landing,places,feedback,jump}) {
 const el=document.createElement('button');el.type='button';el.id='universe-train';el.textContent='Board the Starline';el.hidden=true;
 el.style.cssText='position:fixed;z-index:49;top:max(env(safe-area-inset-top),58px);left:50%;transform:translateX(-50%);min-height:42px;padding:5px 14px;border:1px solid #84ebff;border-radius:10px;background:#0d2035;color:#dbf9ff;font:bold 14px system-ui';
 document.body.append(el);
 const dial=document.createElement('dialog');dial.setAttribute('aria-label','Starline destinations');
 dial.style.cssText='max-width:min(430px,88vw);border:1px solid #84ebff;border-radius:14px;background:#0d2035;color:#dbf9ff;font:16px system-ui;padding:18px';
 document.body.append(dial);
 const flash=document.createElement('div');flash.hidden=true;flash.setAttribute('role','status');
 flash.style.cssText='position:fixed;inset:0;z-index:95;display:none;place-items:center;background:repeating-conic-gradient(from 0deg at 50% 50%,#e0fcff 0deg,#0b3859 1deg,#020616 7deg);color:white;font:bold 22px system-ui;text-shadow:1px 2px #041020';document.body.append(flash);
 const group=new THREE.Group();group.name='universe-starline';scene.add(group);
 const metal=new THREE.MeshStandardMaterial({color:0x336080,metalness:.6,roughness:.3});
 const glow=new THREE.MeshBasicMaterial({color:0x76e7ff,toneMapped:false});
 const add=(geo,mat,x,y,z)=>{const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);group.add(o);return o;};
 add(new THREE.BoxGeometry(13,.3,13),metal,STATION.x,.18,STATION.z);
 add(new THREE.BoxGeometry(13,.12,.22),glow,STATION.x,.35,STATION.z+6);
 add(new THREE.BoxGeometry(2,.18,.22),glow,STATION.x,.35,STATION.z+4);
 const samples=Array.from({length:49},(_,i)=>railPoint(i/48)).map(p=>new THREE.Vector3(p.x,p.y-.9,p.z));
 add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(samples),48,.19,4,false),metal,0,0,0);
 const pod=add(new THREE.CapsuleGeometry(1,4,3,10),metal,0,0,0);
 const windowBar=new THREE.Mesh(new THREE.BoxGeometry(.09,.95,3),glow);pod.add(windowBar);windowBar.position.x=.93;
 const v=p=>new THREE.Vector3(p.x,p.y,p.z);
 const up=new THREE.Vector3(0,1,0);
 let ride=null;
 function start(dest){
  if(!eligible())return;
  const saved=focus(null,'capture');
  ride={dest,saved,start:performance.now()};document.body.classList.add('bc-starline-ride');dial.close();el.hidden=true;
  focus(null,'ride');
  if(jump){flash.textContent='STARLINE · LIGHTSPEED';flash.style.display='grid';flash.hidden=false;}
 }
 const eligible=()=>canBoard({mode:mode(),player:player(),blocked:blocked(),riding:!!ride});
 function open(){
  if(!eligible())return;
  dial.replaceChildren();
  const title=document.createElement('h2');title.textContent='Starline';dial.append(title);
  for(const c of places()){
   const b=document.createElement('button');b.type='button';b.textContent=c.label;b.onclick=()=>start(c.id);
   b.style.cssText='display:block;width:100%;margin:6px 0;min-height:42px';dial.append(b);
  }
  const back=document.createElement('button');back.textContent='Cancel';back.onclick=()=>dial.close();dial.append(back);
  dial.showModal();
 }
 el.onclick=open;
 const from=v(railPoint(0)), aim=new THREE.Vector3(), tangent=new THREE.Vector3(), chase=new THREE.Vector3();
 function tick(dt){
  const show=!blocked();
  group.visible=show;el.hidden=!eligible();
  if(!show&&dial.open)dial.close();
  if(!ride){pod.position.copy(from);pod.rotation.set(0,0,Math.PI/2);return;}
  const r=ride;
  if(r.finishing)return;
  if(!show){ride=null;document.body.classList.remove('bc-starline-ride');focus(r.saved,'restore');return;}
  const u=Math.min(1,(performance.now()-r.start)/(POD_SECONDS*1000)), e=u*u*(3-2*u), p=railPoint(e);
  pod.position.set(p.x,p.y,p.z);
  const next=railPoint(e<.995?e+.005:e-.005);
  aim.set(next.x,next.y,next.z);
  tangent.subVectors(aim,pod.position).normalize();if(e>=.995)tangent.negate();
  pod.quaternion.setFromUnitVectors(up,tangent);
  chase.copy(pod.position).addScaledVector(tangent,-12);chase.y+=5;
  camera.position.lerp(chase,Math.min(1,dt*8));camera.lookAt(pod.position);
  if(jump&&u>=.45){r.finishing=true;jump(r.dest);return;}
  if(u<1)return;
  r.finishing=true;
  void landing(r.dest,{move:false}).then(result=>{
   if(result?.ok)focus({x:STATION.x,z:STATION.z+9},'walk');
   else {focus(r.saved,'restore');feedback('Route unavailable. You stayed at your departure station.');}
  },()=>{focus(r.saved,'restore');feedback('Route unavailable. You stayed at your departure station.');})
   .finally(()=>{if(ride===r)ride=null;document.body.classList.remove('bc-starline-ride');});
 }
 return {tick,get riding(){return !!ride;}};
}
