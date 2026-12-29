import {instrumentHud} from './city-loaner-hud.mjs';
import {vehicleWearLabel} from './city-vehicle-wear.mjs';
import {LOANERS,poseClear,stepLoaner,loanerExit,loanerNeedsBrake,loanerExitLabel,chooseRecallBay,boxContact,chaseCamBack,fitChaseCam,easeChaseCam,chaseCamHeight,chaseCamReach} from './city-loaner-core.mjs';
import {distToStreet, lanePoint} from './traffic-core.mjs';
import {CITY_CURB_FLEET,nearCityVehicle} from './city-curb-fleet.mjs';
import {citySeatScene} from './city-seat-scene.mjs';
import {sharedSeatReceipt,sharedSeatFrame} from './city-seat-handoff.mjs';
import {CURB_CONFIRM_LABEL,makeCurbConfirmation,submitCurbClaim,queuedCurbClaimStatus} from './city-curb-confirm.mjs';
// ?chasecam=classic: the old fixed 6.5 m chase camera that jumps to 2 m when a building is behind.
const CHASE_CLASSIC=new URLSearchParams(location.search).get('chasecam')==='classic';

// The garage remains a private local preview. Curb cars use separate room-owned identities.
export function createCityLoaners(c,sim,{wet,peopleNear,sharedObstacle,wear=false,preview=true,curb=false}) {
 const anchor={x:0,z:52}, available=[], cPos=c.P.pos;
 let effect=null, active=null, selected=null, lastCall=-Infinity, cooldown=0, hitLabel=0, msg='';
 const hud=document.createElement('div');
 hud.id='city-loaner-status';hud.role='status';hud.setAttribute('aria-live','off');hud.hidden=true;
 document.body.append(hud);
 const instruments=instrumentHud(hud);
 const getSim=sim;
 const PUBLIC=curb?CITY_CURB_FLEET.map(b=>{
  const spec=LOANERS.find(q=>q.type===b.type);
  return {...b,publicId:b.id,bay:b,body:spec.body,speed:0,spec,col:spec.color,on:false,brake:true,blink:0};
 }):[];
 // Keep the private showroom's stable ordering and eight-car roster; room vehicles
 // are appended only while the server advertises the XRPL fleet.
 let curbMounted=false;
 let pending=null,seatScene=null,observedSeat=null,heartbeatBlocked=false;
 const confirmation=makeCurbConfirmation();
 if(curb){document.addEventListener('visibilitychange',confirmation.clear);window.addEventListener('blur',confirmation.clear);}
 const feedback=text=>{instruments.feedback(text);hitLabel=1.8;};
 const send=(op,id)=>window.__citySend?.({t:'cv',op,id});
 const publicOn=()=>curb&&window.__cityCurbCars?.enabled===true;
 const isPublic=q=>q?.publicId!==undefined;
 function book(snap) {
  if(!publicOn())return;
  for(const v of PUBLIC){
   // A snapshot already received before the grant must not overwrite the
   // driver's authoritative claim when the next render finally arrives.
   if(pending?.granted&&v===pending.car&&snap===pending.snapAtGrant)continue;
   const row=snap.rows.find(q=>q[0]===v.publicId);
   v.on=true;v.driver=row?.[1]||0;v.vacated=!!row?.[5];
   if(v!==active){
    v.x=row?.[2]??v.bay.x;v.z=row?.[3]??v.bay.z;v.yaw=row?.[4]??v.bay.yaw;
   }
  }
 }
 const showroom=document.createElement('details');showroom.id='city-loaner-showroom';showroom.hidden=true;
 Object.assign(showroom.style,{position:'fixed',top:'max(calc(env(safe-area-inset-top) + 70px), 82px)',left:'50%',transform:'translateX(-50%)',width:'min(340px,calc(100vw - 32px))',zIndex:37,border:'1px solid #738a9a',borderRadius:'10px',background:'#111b24f0',color:'#f2e9dd',font:'500 13px system-ui',boxSizing:'border-box'});
 const title=document.createElement('summary');title.textContent='Loaner Garage · Preview';Object.assign(title.style,{cursor:'pointer',padding:'11px 13px',minHeight:'44px',display:'list-item',boxSizing:'border-box'});
 const list=document.createElement('div');Object.assign(list.style,{padding:'0 13px 13px',maxHeight:'min(240px,44dvh)',overflowY:'auto'});
 const note=document.createElement('p');note.textContent='Free local test drives. Approach a curbside loaner and press E or USE. Not for sale.';list.append(note);
 showroom.append(title,list);document.body.append(showroom);
 const overlap=(x,z,r,q,R)=>Math.abs(x-q.x)<r+R&&Math.abs(z-q.z)<r+R&&(x-q.x)**2+(z-q.z)**2<(r+R)**2;
 function solid(x,z,r) {
  return Math.abs(x)+r>900||Math.abs(z)+r>900||wet(x,z)
    ||c.colliders.some(q=>q.r>0&&q.h>.22&&overlap(x,z,r,q,q.r));
 }
 function vehicleContact(q,x,z,r) {
  const fx=q.hx??Math.sin(q.yaw),fz=q.hz??Math.cos(q.yaw),w=q.spec?.width??q.w??q.T?.w,length=q.spec?.len??q.len;
  const dx=x-q.x,dz=z-q.z;
  if(Math.abs(dx)>length*.5+r+1.5||Math.abs(dz)>length*.5+r+1.5)return null;
  const contact=boxContact(dx,dz,fx,fz,w,length,r);
  if(contact&&q.v){contact.vx=fx*q.v;contact.vz=fz*q.v;}
  return contact;
 }
 function sharedVehicleContact(x,z,r){
  const q=sharedObstacle?.();return q?.on?vehicleContact(q,x,z,r):null;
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
   if(q===self||!q.on)continue;
   const contact=vehicleContact(q,x,z,r);if(contact)return contact;
  }
  for(const q of getSim().cars){
   if(!q.on)continue;
   const contact=vehicleContact(q,x,z,r);if(contact)return contact;
  }
  const shared=sharedVehicleContact(x,z,r);if(shared)return shared;
  return (!nearRoad(x,z)||(!isPublic(self)&&Math.hypot(x-anchor.x,z-anchor.z)>118))?{boundary:true}:null;
 }
 function nearRoad(x,z) {return c.streets.some(q=>distToStreet(q,x,z)<5.9);}
 function hit(x,z,r,except=null) {
  return solid(x,z,r)||available.some(q=>q.on&&q!==except&&vehicleContact(q,x,z,r))
    ||getSim().cars.some(q=>q.on&&vehicleContact(q,x,z,r))
    ||!!sharedVehicleContact(x,z,r);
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
 for(const spec of preview?LOANERS:[]){
  for(const t of candidates){
   if(available.some(q=>(!isPublic(q)||publicOn())&&Math.hypot(q.x-t.x,q.z-t.z)<9))continue;
   const car={...t,spec,body:spec.body,speed:0,type:spec.type,col:spec.color,on:true,brake:true,blink:0};
   const check=(x,z,r)=>solid(x,z,r)||!nearRoad(x,z);
   if(!poseClear(car,t.x,t.z,t.yaw,check))continue;
   if(![1,2,3,4].every(m=>poseClear(car,t.x+Math.sin(t.yaw)*m,t.z+Math.cos(t.yaw)*m,t.yaw,check)))continue;
   if(!loanerExit(car,(x,z)=>!solid(x,z,.42)))continue;
   if(wear)car.wear={glass:0,flats:[0,0,0,0]};
   available.push(car);break;
  }
 }
 for(const {spec} of available.filter(q=>!isPublic(q))){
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
 function syncShowroom(){
  const snap=window.__cityCurbCars;
  if(publicOn()){
   if(!curbMounted){available.push(...PUBLIC);curbMounted=true;}
   if(snap!==syncShowroom.previous){syncShowroom.previous=snap;book(snap);}
  }else if(curbMounted){
   confirmation.clear();
   if(isPublic(active)||pending)cancelPublic(false);
   seatScene?.reset();observedSeat=null;
   for(const v of PUBLIC)v.on=false;
   for(const v of PUBLIC){const k=available.indexOf(v);if(k>=0)available.splice(k,1);}   // jacked cars (carjack.mjs) may sit after PUBLIC
   syncShowroom.previous=null;curbMounted=false;
  }
  if(confirmation.pending)confirmation.expects(confirmContext(getNear()),performance.now());
  showroom.hidden=!preview||!available.some(q=>!isPublic(q))||!!active||!accessible()||Math.hypot(cPos.x-anchor.x,cPos.z-anchor.z)>115;
  if(showroom.hidden)showroom.open=false;
  if(publicOn()&&snap.seatReady!==false&&!active&&!pending&&accessible()&&navigator.onLine!==false&&!document.hidden){
   // One nearby authored driver, shared with the real lease receipt. Reuse
   // the parked actor, not another pedestrian. Observer rendering has no
   // camera, avatar, input, combat, or vehicle control side effects.
   const events=snap.rows.map(row=>{
    const car=Array.isArray(row)&&PUBLIC.find(v=>v.publicId===row[0]);
    const receipt=sharedSeatReceipt(row,car?.bay,snap.self);
    return receipt&&Math.hypot(receipt.x-cPos.x,receipt.z-cPos.z)<8?{car,receipt}:null;
   }).filter(Boolean).sort((a,b)=>Math.hypot(a.receipt.x-cPos.x,a.receipt.z-cPos.z)-Math.hypot(b.receipt.x-cPos.x,b.receipt.z-cPos.z));
   const matching=events.find(e=>e.receipt.id===observedSeat?.id),selected=matching||events[0],now=performance.now();
   const priorLease=observedSeat&&seatScene?.presented(observedSeat)&&Math.hypot(observedSeat.x-cPos.x,observedSeat.z-cPos.z)<8
    ?snap.rows.find(row=>row?.[0]===observedSeat.id):null;
   // If a slow frame already showed the exit, complete the same driver
   // standing with the door closed once before removing it; the room's
   // current vacant lease must still validate. No late join can trigger this.
   const finish=!matching&&priorLease?sharedSeatFrame(observedSeat,null,now,priorLease):null;
   const currentLease=matching&&priorLease?priorLease:null;
   observedSeat=finish||sharedSeatFrame(observedSeat,selected?.receipt,now,currentLease);
   if(observedSeat&&!observedSeat.expired){
    const {x,z,yaw,time,direction}=observedSeat,car=PUBLIC.find(v=>v.publicId===observedSeat.id);
    seatScene??=citySeatScene(c);seatScene.observe({...car,x,z,yaw},time,direction,observedSeat.at);return;
   }
   const next=PUBLIC.find(v=>v.on&&!v.driver&&!v.vacated&&v.bay.occupied&&Math.hypot(v.x-cPos.x,v.z-cPos.z)<7);
   if(next){seatScene??=citySeatScene(c);seatScene.approach(next,true);}
   else seatScene?.approach(null,false);
  }else{
   observedSeat=null;
   if(!pending&&!active)seatScene?.approach(null,false);
  }
 }
 function getNear(){
  if (!accessible()||!c.P.onGround||Math.abs(cPos.y)>.45||cooldown>0)return null;
  let closest=null, distance=5.8;
  for(const car of available){
   if(!car.on||car.jack||(isPublic(car)?car.driver||!nearCityVehicle(cPos,car):window.__cityWanted?.active))continue;   // jacked cars: carjack.mjs's Jack button
   const d=Math.hypot(car.x-cPos.x,car.z-cPos.z);
   if(d<Math.max(4.4,car.spec.len*.5+1.3)&&d<distance){closest=car;distance=d;}
  }
  if(!closest)return null;
  // No climb through a solid wall between walker and the car.
  for(const k of [.25,.5,.75])if(solid(cPos.x+(closest.x-cPos.x)*k,cPos.z+(closest.z-cPos.z)*k,.25))return null;
  return closest;
 }
 const seatReady=q=>window.__cityCurbCars?.seatReady!==false&&(!q.bay?.occupied||q.vacated||seatScene?.ready||seatScene?.failed);
 function confirmContext(q){
  if(!q||!publicOn()||!isPublic(q)||!seatReady(q)||q.body<=0||!accessible()||document.hidden||
    window.__cityWanted?.active||window.__npcChatOpen||window.__bcMenu?.isOpen?.()||document.querySelector('dialog[open]'))return null;
  return {id:q.publicId,session:window.__cityCurbCars.self,room:window.__cityRoom,x:cPos.x,y:cPos.y,z:cPos.z};
 }
 function visibleConfirmation(){
  const prompt=document.getElementById('prompt');
  return !!prompt&&prompt.textContent.endsWith(CURB_CONFIRM_LABEL)&&
    c.P.near?.label===CURB_CONFIRM_LABEL&&!prompt.hidden&&!!prompt.getClientRects().length&&
    getComputedStyle(prompt).visibility==='visible';
 }
 let entry=null;
 const takePublic=q=>{
  heartbeatBlocked=false;
  active=q;pending=null;c.P.near=null;
  cPos.set(q.x,0,q.z);c.P.vel.set(0,0,0);
 };
 // Seat choreography is local presentation until the first driving pose.
 function restoreCurb(entry,serverPose) {
  const back=serverPose&&[serverPose.x,serverPose.y,serverPose.z].every(Number.isFinite)?serverPose:entry.origin;
  cPos.set(back.x,back.y,back.z);c.P.vel.set(0,0,0);c.P.onGround=true;c.P.near=null;
  c.avatar.position.copy(cPos);c.avatar.rotation.y=entry.yaw;c.avatar.visible=c.getMode()==='explore'&&!c.P.fp;
 }
 function cancelPublic(notify=true,serverPose) {
  const q=pending?.car??active;
  if(!isPublic(q))return;
  if(notify&&!pending?.leaving&&(!pending||pending.submitted!==null))send('release',q.publicId);
  // Pending visuals may have moved the player toward the car, but until
  // seating succeeds the authoritative walking origin is still the curb.
  if(pending)restoreCurb(pending,serverPose);
  seatScene?.reset();
  pending=null;active=null;entry=null;cooldown=.55;
  hud.hidden=true;
 }
 return {
  // Stop only the visual handoff while Stand down is in flight. The
  // server remains the sole authority for wanted state and vehicle ownership.
  noteLeaveIntent(){
   if(isPublic(active))heartbeatBlocked=true;
   if(!pending||pending.leaving)return;
   pending.leaving=true;seatScene?.reset();restoreCurb(pending);
  },
  cancelWantedHandoff(pos){if(pending)cancelPublic(false,pos);},
  get pendingOrigin(){return pending?.origin.toArray()??null;},
  get sharedSeatVisual(){return observedSeat&&!observedSeat.expired&&seatScene?.ready?{...observedSeat}:null;},
  get pendingClaimQueued(){return !!pending&&pending.submitted===null&&!pending.leaving;},
  acceptsPublic:()=>isPublic(active)||isPublic(getNear())||!!pending,
  get publicDrive(){return isPublic(active)?[active.x,active.z,active.yaw]:null;},
  get publicHeartbeatId(){return !heartbeatBlocked&&!pending&&isPublic(active)&&publicOn()&&accessible()&&active.driver===window.__cityCurbCars?.self?active.publicId:null;},
  reply(m){
   if(m.op==='correct'&&isPublic(active)&&m.id===active.publicId&&Array.isArray(m.pose)){
    const [x,z,yaw]=m.pose;Object.assign(active,{x,z,yaw,speed:0});return;
   }
   if(!pending||pending.submitted===null||m.id!==pending.car.publicId)return;
   if(m.op==='denied'){cancelPublic(false);feedback('That driver’s seat is no longer available.');return;}
   if(m.op!=='granted')return;
   const q=pending.car;
   const canAnimate=!pending.leaving&&q.bay.occupied&&!q.vacated&&seatScene?.begin(q,m.handoffDirection);
   q.driver=window.__cityCurbCars?.self;
   pending.granted=performance.now();
   pending.snapAtGrant=window.__cityCurbCars;
   pending.animate=!!canAnimate;
  },
  cars:available,
  // INFAMOUS carjacking (carjack.mjs): server-owned jacked cars join the drawn / solid list; the jacker takes the
  // seat once the server granted it and the jack animation finished. Release / exit go through the normal 'cv' path.
  addCar(q){if(!available.includes(q))available.push(q);},
  dropCar(q){const k=available.indexOf(q);if(k>=0)available.splice(k,1);if(active===q){active=null;entry=null;hud.hidden=true;cooldown=.55;}},
  takeJacked(q){confirmation.clear();seatScene?.reset();heartbeatBlocked=false;pending=null;entry=null;active=q;c.P.near=null;q.speed=0;cPos.set(q.x,0,q.z);c.P.vel.set(0,0,0);},
  get activeCar(){return active;},
  get effect(){return effect;},
  get active(){return !!active||!!pending;},
  get label(){
   if(pending)return pending.granted?'Taking the driver’s seat…':'Waiting for the driver’s seat…';
   const q=active||getNear();
   const armed=confirmation.pending&&confirmation.expects(confirmContext(q),performance.now());
   return q&&(active?loanerExitLabel(q):q.body<=0?null:isPublic(q)?(!seatReady(q)?'Driver animation loading…':window.__cityWanted?.active?(window.__cityWanted?.curbClaimReady?'Take '+q.spec.name:'Waiting for patrol…'):armed?CURB_CONFIRM_LABEL:'Take '+q.spec.name):'Drive '+q.spec.name);
  },
  // Called only after the actual selected city prompt has been committed to
  // the DOM. Reading label (including during a stalled render) is not consent.
  notePrompt(label){
   if(!confirmation.pending)return;
   if(label!==CURB_CONFIRM_LABEL){confirmation.clear();return;}
   if(!confirmation.presented&&visibleConfirmation())confirmation.present(confirmContext(getNear()),performance.now());
  },
  use(){
   if(pending)return true;
   if(active){
    if(loanerNeedsBrake(active.speed)){msg='Brake before exiting';hitLabel=1.2;return true;}
    const exit=loanerExit(active,exitClear);
    if(!exit){msg='No clear exit. Move away from the obstacle.';hitLabel=1.6;return true;}
    cPos.set(exit.x,c.groundAt(exit.x,exit.z,.3),exit.z);c.P.vel.set(0,0,0);
    c.input.yp.yaw=active.yaw+Math.PI;c.input.yp.pitch=-.13;
    // INFAMOUS jacked car: step out through the opening door (carjack.mjs exit animation)
    if(active.jack)window.__carjack?.exited?.(active,cPos);
    if(isPublic(active))send('release',active.publicId);
    active.speed=0;active=null;entry=null;hud.hidden=true;cooldown=.55;
    return true;
   }
   const q=getNear();if(!q||q.body<=0||!poseClear(q,q.x,q.z,q.yaw,(x,z,r)=>hit(x,z,r,q))){confirmation.clear();return false;}
   if(isPublic(q)){
    if(!seatReady(q)){confirmation.clear();return true;} // do not arm an unavailable action
    const alreadyWanted=window.__cityWanted?.active===true;
    if(alreadyWanted&&!window.__cityWanted?.curbClaimReady)return true;
    // The ordinary first theft still asks passive players to opt in. An
    // existing pursuit needs only one action, but its server op must not
    // start a new pursuit if the local Wanted snapshot expired or was revoked.
    if(!alreadyWanted){
     const ctx=confirmContext(q),now=performance.now();
     if(!ctx){confirmation.clear();return true;}
     if(!confirmation.expects(ctx,now)){
      confirmation.begin(ctx);return true;
     }
     // A rapid second input before the correct visible prompt is ignored,
     // rather than allowing an unadvertised opt-in or restarting the clock.
     if(!visibleConfirmation()||!confirmation.confirm(ctx,now))return true;
    }
    confirmation.clear();pending={car:q,requested:performance.now(),submitted:null,op:alreadyWanted?'claim-active':'claim',session:window.__cityCurbCars.self,socket:window.__cityNet?.ws,room:window.__cityRoom,layoutV:window.__cityWanted?.layoutV,origin:cPos.clone(),yaw:c.avatar.rotation.y};
    submitCurbClaim(pending,send,performance.now());return true;
   }
   confirmation.clear();entry=cPos.clone();active=q;selected=q;c.P.near=null;
   recall.disabled=false;recall.textContent='Call '+q.spec.name;recallStatus.textContent='Park it before calling it back.';
   cPos.set(q.x,0,q.z);c.P.vel.set(0,0,0);return true;
  },
  cancel(){
   confirmation.clear();
   if(pending||isPublic(active))cancelPublic();
   if(active){active.speed=0;active=null;if(entry)cPos.copy(entry);entry=null;cooldown=.55;}
   hud.hidden=true;syncShowroom();
  },
  syncShowroom,
  drive(dt,f,s){
   if(confirmation.pending&&(Math.abs(f)+Math.abs(s)>.05||!accessible()||document.hidden||window.__cityWanted?.active))confirmation.clear();
   if(pending){
    if(pending.submitted===null&&!pending.leaving){
     const q=pending.car,now=performance.now(),activeOnly=pending.op==='claim-active';
     // The user's one existing native action is retained only while it is
     // still wholly unsent. Losing session, target, ground, or intent cancels
     // without sending either a claim or a release. No submitted claim retries.
     const valid=queuedCurbClaimStatus(pending,{
      socket:window.__cityNet?.ws,session:window.__cityCurbCars?.self,room:window.__cityRoom,layoutV:window.__cityWanted?.layoutV,visible:!document.hidden,online:navigator.onLine&&window.__cityNet?.ws?.readyState===1,accessible:publicOn()&&accessible(),
      movement:Math.abs(f)+Math.abs(s)>.05,ground:c.P.onGround&&cPos.distanceTo(pending.origin)<=.15,
      target:!q.driver&&q.body>0&&seatReady(q)&&getNear()===q&&nearCityVehicle(pending.origin,q)&&poseClear(q,q.x,q.z,q.yaw,(x,z,r)=>hit(x,z,r,q)),
      wanted:activeOnly?window.__cityWanted?.curbClaimReady===true:window.__cityWanted?.active===false
     },now);
     if(valid!=='ready'){cancelPublic(false);if(valid==='expired')feedback('City busy. Try the driver’s seat again.');return false;}
     submitCurbClaim(pending,send,now);return true;
    }
    if(pending.granted&&window.__cityWanted?.active&&pending.car.driver!==window.__cityCurbCars?.self){
     // An expired/revoked lease is not a completed seat animation. Stay at
     // the original curb; do not send a drive pose or release a lost lease.
     cancelPublic(false);feedback('That driver’s seat is no longer available.');return false;
    }
    if(pending.granted&&!window.__cityWanted?.active){cancelPublic(false);return false;}
    if(!accessible()||document.hidden||performance.now()-(pending.submitted??pending.requested)>(pending.granted?20000:3100)){cancelPublic();return false;}
    if(pending.leaving)return true;
    if(pending.granted){
     const done=pending.animate?seatScene.step():performance.now()-pending.granted>1350;
     if(done){const q=pending.car;seatScene?.reset();takePublic(q);return true;}
    }
    return true;
   }
   if(!active){cooldown=Math.max(0,cooldown-dt);if(hitLabel>0){hitLabel-=dt;if(hitLabel<=0)hud.hidden=true;}return false;}
   if(isPublic(active)&&(active.driver!==window.__cityCurbCars?.self||!window.__cityWanted?.active)){cancelPublic();return false;}
   if(!accessible()){this.cancel();return false;}
   const q=active;
   hitLabel=Math.max(0,hitLabel-dt);
   const fwd=q.body>0?f:0;
   const impacted=stepLoaner(q,dt,fwd,s,(x,z,r)=>driveContact(x,z,r,q));
   // Once the same speed gate opens, the previous USE rejection is no longer
   // relevant. Leave damage, road-limit and blocked-exit feedback untouched.
   if(msg==='Brake before exiting'&&!loanerNeedsBrake(q.speed)){msg='';hitLabel=0;}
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
   const cam=c.C.position,a=1-Math.exp(-14*dt);
   if(CHASE_CLASSIC){
    const tx=q.x-sx*6.5,tz=q.z-sz*6.5;
    // Avoid pulling the chase camera into buildings.
    const clear=!solid(tx,tz,.55);
    cam.x+=((clear?tx:q.x-sx*2)-cam.x)*a;cam.y+=((clear?3.4:5.1)-cam.y)*a;cam.z+=((clear?tz:q.z-sz*2)-cam.z)*a;
   }else{
    // Pull back with speed; when a building is behind, slide in only as far as needed and ease back out.
    const want=chaseCamBack(q.speed),reach=chaseCamReach(want,(q.x-cam.x)*sx+(q.z-cam.z)*sz);
    const fit=fitChaseCam(reach,d=>!solid(q.x-sx*d,q.z-sz*d,.55));
    q.camBack=easeChaseCam(q.camBack,Math.min(fit,want),dt);
    const back=Math.min(q.camBack,fit+.25);
    cam.x+=(q.x-sx*back-cam.x)*a;cam.y+=(chaseCamHeight(back,want)-cam.y)*a;cam.z+=(q.z-sz*back-cam.z)*a;
    // The lerp trails the car at speed: never let that trail carry the camera past the clear spot.
    const over=(q.x-cam.x)*sx+(q.z-cam.z)*sz-(fit+.5);if(over>0){cam.x+=sx*over;cam.z+=sz*over;}
   }
   c.C.lookAt(q.x+sx*4,1.04,q.z+sz*4);
   const hp=Math.ceil(q.body/q.spec.body*100);
   const state=hp===0?'Disabled':hp<=35?'Critical':hp<=72?'Damaged':hp<100?'Scuffed':'Intact';
   instruments.drive({label:q.spec.name,kmh:Math.round(Math.abs(q.speed)*3.6),hp,state,wear:vehicleWearLabel(q.wear),message:hitLabel>0?msg:''});
   return true;
  }
 };
}
