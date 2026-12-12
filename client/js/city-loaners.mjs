import {LOANERS,poseClear,stepLoaner,loanerExit,chooseRecallBay,boxContact} from './city-loaner-core.mjs';
import {distToStreet, lanePoint} from './traffic-core.mjs';
import {citySeatScene} from './city-seat-scene.mjs';

// The public city does not load this unless the explicit loaner preview is requested.
// Cars are a local road test, not authority for taking another player's/NPC's vehicle.
export function createCityLoaners(c,sim,{wet,peopleNear}) {
 const anchor={x:0,z:52}, available=[], cPos=c.P.pos;
 let effect=null, active=null, selected=null, lastCall=-Infinity, cooldown=0, hitLabel=0, msg='', lastStatus='';
 const hud=document.createElement('div');
 hud.id='city-loaner-status';hud.role='status';hud.setAttribute('aria-live','off');hud.hidden=true;
 Object.assign(hud.style,{position:'fixed',zIndex:35,top:'max(calc(env(safe-area-inset-top) + 70px), 82px)',left:'50%',transform:'translateX(-50%)',maxWidth:'calc(100vw - 36px)',padding:'8px 12px',border:'1px solid #8597a0',borderRadius:'8px',background:'#15212aee',color:'#f2e9dd',font:'600 13px system-ui',textAlign:'center',pointerEvents:'none'});
 document.body.append(hud);
 const getSim=sim;
 const seatScene = new URLSearchParams(location.search).get('seat-preview')==='1'&&window.__cityScene==='xrpl' ? citySeatScene(c) : null;
 let npcCar=null;
 const showroom=document.createElement('details');showroom.id='city-loaner-showroom';showroom.hidden=true;
 Object.assign(showroom.style,{position:'fixed',top:'max(calc(env(safe-area-inset-top) + 70px), 82px)',left:'50%',transform:'translateX(-50%)',width:'min(340px,calc(100vw - 32px))',zIndex:37,border:'1px solid #738a9a',borderRadius:'10px',background:'#111b24f0',color:'#f2e9dd',font:'500 13px system-ui',boxSizing:'border-box'});
 const title=document.createElement('summary');title.textContent='Loaner Garage · Preview';Object.assign(title.style,{cursor:'pointer',padding:'11px 13px',minHeight:'44px',display:'list-item',boxSizing:'border-box'});
 const list=document.createElement('div');Object.assign(list.style,{padding:'0 13px 13px',maxHeight:'min(240px,44dvh)',overflowY:'auto'});
 const note=document.createElement('p');note.textContent=seatScene?'Local animation test. Approach the driver’s side of the Ember sedan. This does not start shared INFAMOUS.':'Free local test drives. Approach a curbside loaner and press E or USE. Not for sale.';list.append(note);
 showroom.append(title,list);document.body.append(showroom);
 const overlap=(x,z,r,q,R)=>Math.abs(x-q.x)<r+R&&Math.abs(z-q.z)<r+R&&(x-q.x)**2+(z-q.z)**2<(r+R)**2;
 function solid(x,z,r) {
  return Math.abs(x)+r>900||Math.abs(z)+r>900||wet(x,z)
    ||c.colliders.some(q=>q.r>0&&q.h>.22&&overlap(x,z,r,q,q.r));
 }
 function vehicleContact(q,x,z,r) {
  const fx=q.hx??Math.sin(q.yaw),fz=q.hz??Math.cos(q.yaw),w=q.spec?.width??q.T.w,length=q.spec?.len??q.len;
  const dx=x-q.x,dz=z-q.z;
  if(Math.abs(dx)>length*.5+r+1.5||Math.abs(dz)>length*.5+r+1.5)return null;
  const contact=boxContact(dx,dz,fx,fz,w,length,r);
  if(contact&&q.v){contact.vx=fx*q.v;contact.vz=fz*q.v;}
  return contact;
 }
 function driveContact(x,z,r,self) {
  // A road-limit stop isn't a crash into an invisible object.
  if(Math.abs(x)+r>900||Math.abs(z)+r>900||wet(x,z))return {boundary:true};
  for(const q of c.colliders){
   if(!(q.r>0&&q.h>.22&&overlap(x,z,r,q,q.r)))continue;
   const dx=x-q.x,dz=z-q.z,d=Math.hypot(dx,dz);
   if(d<1e-5)return true;
   return {nx:dx/d,nz:dz/d};
  }
  for(const q of available){
   if(q===self)continue;
   const contact=vehicleContact(q,x,z,r);if(contact)return contact;
  }
  for(const q of getSim().cars){
   if(!q.on)continue;
   const contact=vehicleContact(q,x,z,r);if(contact)return contact;
  }
  return (!nearRoad(x,z)||Math.hypot(x-anchor.x,z-anchor.z)>118)?{boundary:true}:null;
 }
 function nearRoad(x,z) {return c.streets.some(q=>distToStreet(q,x,z)<5.9);}
 function hit(x,z,r,except=null) {
  return solid(x,z,r)||available.some(q=>q!==except&&vehicleContact(q,x,z,r))
    ||getSim().cars.some(q=>q.on&&vehicleContact(q,x,z,r));
 }
 const accessible=()=>c.getMode()==='explore'&&!window.__cityPaused&&!window.__burnTowerOpen&&!window.__estatesIslandLive?.active
   &&!window.__skate?.active&&!window.__boat?.active&&!window.__exploreLock?.()&&!window.__wildsTravelLocked?.();
 const exitClear=(x,z)=>!hit(x,z,.4)&&c.groundAt(x,z,.4)<.3;
 // Deterministically choose legal curb bays near the default arrival point (no new geometry/roads).
 const candidates=[];
 for(const lane of getSim().G.road){
  const da=lane.L>65?8:4;
  for(let at=da;at<lane.L-da;at+=5){
   const p=lanePoint(lane,at,{i:0}),d=Math.hypot(p.x-anchor.x,p.z-anchor.z);
   if(d>94)continue;
   for(const side of [-1,1]){
    const x=p.x+p.hz*side*3.8,z=p.z-p.hx*side*3.8;
    if(c.streets.some(road=>distToStreet(road,x,z)<4.25)) continue;
    candidates.push({x,z,yaw:Math.atan2(p.hx,p.hz),d});
   }
  }
 }
 candidates.sort((a,b)=>a.d-b.d);
 for(const spec of LOANERS){
  for(const t of candidates){
   if(available.some(q=>Math.hypot(q.x-t.x,q.z-t.z)<9))continue;
   const car={...t,spec,body:spec.body,speed:0,type:spec.type,col:spec.color,on:true,brake:true,blink:0};
   const check=(x,z,r)=>solid(x,z,r)||!nearRoad(x,z);
   if(!poseClear(car,t.x,t.z,t.yaw,check))continue;
   if(![1,2,3,4].every(m=>poseClear(car,t.x+Math.sin(t.yaw)*m,t.z+Math.cos(t.yaw)*m,t.yaw,check)))continue;
   if(!loanerExit(car,(x,z)=>!solid(x,z,.42)))continue;
   if(seatScene&&spec.type===0){
    // Fixed local preview; always start the animation on the clear curb side.
    const x0=t.x+Math.cos(t.yaw)*2.45,z0=t.z-Math.sin(t.yaw)*2.45;
    if(solid(x0,z0,.75))continue;
    npcCar=car;
   }
   available.push(car);break;
  }
 }
 for(const {spec} of available){
  const row=document.createElement('p');row.textContent=spec.name+' · '+Math.round(spec.max*3.6)+' km/h · Body '+spec.body+' · Accel '+spec.accel.toFixed(1)+' m/s²';list.append(row);
 }
 const recall=document.createElement('button');recall.type='button';recall.textContent='Call my loaner';recall.disabled=true;
 Object.assign(recall.style,{minHeight:'44px',width:'100%',border:'1px solid #9bb1bb',background:'#263c49',color:'#f5e9d8',borderRadius:'8px',font:'600 13px system-ui'});
 const recallStatus=document.createElement('p');recallStatus.id='city-loaner-recall';recallStatus.role='status';recallStatus.textContent='Drive a loaner first to call it back.';recall.setAttribute('aria-describedby',recallStatus.id);
 list.append(recall,recallStatus);
 recall.addEventListener('click',()=>{
  if(active||!selected||!accessible()||!c.P.onGround||Math.abs(cPos.y)>.45||Math.hypot(cPos.x-anchor.x,cPos.z-anchor.z)>115||window.__npcChatOpen)return;
  if(selected.body<=0){recallStatus.textContent='This loaner is disabled. Calling it won’t repair it.';return;}
  if(Math.hypot(cPos.x-selected.x,cPos.z-selected.z)<8){recallStatus.textContent='Your '+selected.spec.name+' is already nearby.';return;}
  if(performance.now()-lastCall<2800){recallStatus.textContent='Wait a moment before calling again.';return;}
  lastCall=performance.now();
  const peers=[...(window.__peers?.values()??[])].map(p=>({x:p.tx,y:p.ty,z:p.tz})).filter(p=>p.y>=-.5&&p.y<2);
  const occupied=(x,z,r)=>hit(x,z,r,selected)||overlap(x,z,r,cPos,.8)
    ||(peopleNear?.(x,z)??[]).some(p=>overlap(x,z,r,p,.65))
    ||peers.some(p=>overlap(x,z,r,p,.85));
  const bay=chooseRecallBay(selected,cPos,candidates,
    (x,z,r)=>Math.hypot(x-anchor.x,z-anchor.z)>116||occupied(x,z,r)||!nearRoad(x,z),
    (x,z)=>!occupied(x,z,.4)&&c.groundAt(x,z,.4)<.3);
  if(!bay){recallStatus.textContent='No clear curb nearby. Try from another block.';return;}
  Object.assign(selected,{x:bay.x,z:bay.z,yaw:bay.yaw,speed:0,brake:true});
  const dx=bay.x-cPos.x,dz=bay.z-cPos.z;
  const direction=dx>=0?'east':'west',heading=dz>=0?'south':'north';
  const facing=Math.abs(dx)>Math.abs(dz)?direction:heading;
  recallStatus.textContent=selected.spec.name+' parked '+Math.round(bay.d)+' m '+facing+'.';
 });
 function syncShowroom(){if(npcCar)seatScene.approach(npcCar,!npcCar.vacated&&accessible()&&Math.hypot(cPos.x-npcCar.x,cPos.z-npcCar.z)<18);showroom.hidden=!available.length||!!active||!accessible()||Math.hypot(cPos.x-anchor.x,cPos.z-anchor.z)>115;if(showroom.hidden)showroom.open=false;}
 function getNear(){
  if (!accessible()||!c.P.onGround||Math.abs(cPos.y)>.45||cooldown>0)return null;
  let closest=null, distance=5.8;
  for(const car of available){
   const d=Math.hypot(car.x-cPos.x,car.z-cPos.z);
   if(d<Math.max(4.4,car.spec.len*.5+1.3)&&d<distance){closest=car;distance=d;}
  }
  if(!closest)return null;
  // No climb through a solid wall between walker and the car.
  for(const k of [.25,.5,.75])if(solid(cPos.x+(closest.x-cPos.x)*k,cPos.z+(closest.z-cPos.z)*k,.25))return null;
  return closest;
 }
 let entry=null;
 function takeSeat(q){
   active=q;selected=q;c.P.near=null;
   recall.disabled=false;recall.textContent='Call '+q.spec.name;recallStatus.textContent='Park it before calling it back.';
   cPos.set(q.x,0,q.z);c.P.vel.set(0,0,0);
 }

 return {
  cars:available,
  get effect(){return effect;},
  get active(){return !!active || !!seatScene?.active;},
  get label(){const q=active||getNear();return seatScene?.active?'Taking the driver’s seat…':q&&(active?'Exit '+q.spec.name:q.body>0?(q===npcCar&&!q.vacated?(seatScene.ready?'Take occupied '+q.spec.name:'Driver loading…'):'Drive '+q.spec.name):null);},
  use(){
   if(seatScene?.active)return true;
   if(active){
    if(Math.abs(active.speed)>1){msg='Brake before exiting';hitLabel=1.2;return true;}
    const exit=loanerExit(active,exitClear);
    if(!exit){msg='No clear exit. Move away from the obstacle.';hitLabel=1.6;return true;}
    cPos.set(exit.x,c.groundAt(exit.x,exit.z,.3),exit.z);c.P.vel.set(0,0,0);
    c.input.yp.yaw=active.yaw+Math.PI;c.input.yp.pitch=-.13;
    active.speed=0;active=null;entry=null;hud.hidden=true;cooldown=.55;
    return true;
   }
   const q=getNear();if(!q||q.body<=0||!poseClear(q,q.x,q.z,q.yaw,(x,z,r)=>hit(x,z,r,q)))return false;
   if(q===npcCar&&!q.vacated){
    const side=(cPos.x-q.x)*Math.cos(q.yaw)-(cPos.z-q.z)*Math.sin(q.yaw);
    if(!seatScene.ready||side<q.spec.width/2||!exitClear(q.x+Math.cos(q.yaw)*2.45,q.z-Math.sin(q.yaw)*2.45))return false;
    if(!seatScene.begin(q))return false;
    entry=cPos.clone();c.P.near=null;return true;
   }
   entry=cPos.clone();takeSeat(q); return true;
  },
  cancel(){
   if(seatScene?.active){seatScene.reset();if(entry)cPos.copy(entry);entry=null;cooldown=.55;}
   if(active){active.speed=0;active=null;if(entry)cPos.copy(entry);entry=null;cooldown=.55;}
   hud.hidden=true;syncShowroom();
  },
  syncShowroom,
  drive(dt,f,s){
   if(seatScene?.active){
    if(!accessible()||document.hidden){this.cancel();return false;}
    if(seatScene.step()){npcCar.vacated=true;seatScene.reset();takeSeat(npcCar);}
    return true;
   }
   if(!active){cooldown=Math.max(0,cooldown-dt);return false;}
   if(!accessible()){this.cancel();return false;}
   const q=active;
   hitLabel=Math.max(0,hitLabel-dt);
   const fwd=q.body>0?f:0;
   const impacted=stepLoaner(q,dt,fwd,s,(x,z,r)=>driveContact(x,z,r,q));
   if(impacted){
    const {kind,damage}=q.lastImpact;
    if(damage&&kind!=='edge')effect={...q.lastImpact,at:performance.now()};
    const label={edge:'Road limit',crash:'Hard impact',scrape:'Sideswipe',bump:'Bump'}[kind];
    if(damage||hitLabel===0){hitLabel=.9;msg=q.body>0?label:'Disabled · Exit vehicle';}
   }
   q.brake=impacted||f<=0;
   c.P.pos.set(q.x,0,q.z);c.P.vel.set(0,0,0);c.P.onGround=true;
   c.avatar.position.copy(cPos);c.avatar.visible=false;
   const sx=Math.sin(q.yaw),sz=Math.cos(q.yaw);
   const tx=q.x-sx*6.5,tz=q.z-sz*6.5;
   // Avoid pulling the chase camera into buildings.
   const clear=!solid(tx,tz,.55);
   const cam=c.C.position,a=1-Math.exp(-14*dt);
   cam.x+=((clear?tx:q.x-sx*2)-cam.x)*a;cam.y+=((clear?3.4:5.1)-cam.y)*a;cam.z+=((clear?tz:q.z-sz*2)-cam.z)*a;
   c.C.lookAt(q.x+sx*4,1.04,q.z+sz*4);
   const hp=Math.ceil(q.body/q.spec.body*100);
   const state=hp===0?'Disabled':hp<=35?'Critical':hp<=72?'Damaged':hp<100?'Scuffed':'Intact';
   const label=q.spec.name+' · '+Math.round(Math.abs(q.speed)*3.6)+' km/h · Condition '+hp+'% · '+state+(hitLabel>0?' · '+msg:'');
   if(label!==lastStatus){hud.textContent=label;lastStatus=label;}hud.hidden=false;
   return true;
  }
 };
}
