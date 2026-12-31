import { sharedResidentRow, sharedResidentInteractable, SHARED_RESIDENT_IDS } from './citizens-core.mjs';
import * as THREE from 'three';
import { CITY_PULSE as PULSE, CITY_LANCER as LANCER } from './city-pulse-spec.mjs';
import { cityPulseVisual } from './city-pulse-visual.mjs';
import { buildPlayerWalker } from './walker.js';
import { makeCityGearWheel } from './city-gear-wheel.mjs';
import { POST, PARKED_CAR, HEALTH, SHIELD, MAX_HEAT, inContestStreet, clearContestLine, moveContest } from './city-wanted-rules.mjs';
import { shopsOcclude } from './city-fight-block.mjs';
import { isMapped, indexBoxes, segmentBlocked } from './city-layout-core.mjs';
import { makeInfamousCombat } from './infamous-combat.mjs';
import { scopedCitySight } from './infamous-ads-core.mjs';
import { cityLook, clampPitch } from './walk-controls-core.mjs';
import { ARMOR, AMMO, GRENADES } from './infamous-gear-core.mjs';
import { makeInfamousGearFx } from './infamous-gear-fx.mjs';
import { INFAMOUS_VEHICLES } from './infamous-vehicle-catalog.mjs';
import { spawnInfamousVehicle } from './infamous-vehicles.mjs';
import { makeInfamousHudFx, endKind } from './infamous-hud-fx.mjs';
import { EVADE, evadeProgress } from './infamous-pursuit-core.mjs';
import { makeInfamousPolice, POLICE_OFF } from './infamous-police.mjs';
import { threat as crowdThreat, prune as pruneThreats } from './infamous-crowd-core.mjs';
import { makeInfamousSharedFx, feedLine, FEED_RANGE } from './infamous-shared-fx.mjs';

// ?infamous=classic: the pre-pursuit-polish presentation (no end card, hit fx, evade meter).
const INFAMOUS_CLASSIC=new URLSearchParams(location.search).get('infamous')==='classic';
// Cruisers integrate at most 0.1 s per frame; ?policetest=1 (with ?debug=1) lets slow software-GL test runs catch up.
const POLICE_DT_CAP=new URLSearchParams(location.search).has('policetest')&&new URLSearchParams(location.search).get('debug')==='1'?1:.1;

const COURIER_LABELS=Object.freeze({braking:'Courier braking',stopped:'Courier stopped',departing:'Courier departing','service-stop':'Courier scheduled stop'});
const LEAVE_CONFIRM_MS=4000;
const LOANER = 'marshal-baton';
const GRENADE = GRENADES.id;
const LOANER_CATALOG = Object.freeze([{id:LOANER,label:'Practice baton',icon:'baton'},{...PULSE,icon:'pulse'},{...LANCER,icon:'pulse'},{id:GRENADE,label:'Frag grenade',icon:'grenade'}]);

export function makeCityWanted({ world, peers, send, self }) {
  let enabled=false, citywide=false, fightLayout=null, panel, post, patrol, css, armed=false, own, eventText='', eventUntil=0;
  let gearWheel, entryDialog, equipped=null, predicted, intentAt=0, parkedCar, carArmed=false;
  const wanted=new Map();
  // Server pursuit view for the local player (ev 0 seen / 1 evading / 2 lost).
  const chase={ev:EVADE.SEEN,evMs:0,since:0,seen:null};
  // Every wanted player's shared pursuit view (from the room's broadcast events) drives the cruisers.
  const chases=new Map();
  const police=makeInfamousPolice();
  let policeAt=0;
  // Crowd threats (infamous-crowd-core): transient shots/blasts + live wanted players and cruisers.
  const transient=[];let threatsAt=0;
  const sharedFx=makeInfamousSharedFx({classic:INFAMOUS_CLASSIC});
  let lastShot=null, vitals=null;
  const hudFx=makeInfamousHudFx({classic:INFAMOUS_CLASSIC,onAgain:()=>goAgain()});
  function goAgain(){
    // The end card's own button is the explicit opt-in (same server op as the entry dialog).
    if(!canStartStreet()){window.__bcNotify?.({text:'Stand on foot in BURN City to start INFAMOUS.',key:'wanted-entry',kind:'hint'});return false;}
    mount();feedback('Contacting city patrol…');enter('street-start');return true;
  }
  const combat=makeInfamousCombat();
  const gearFx=makeInfamousGearFx();
  let gear=null,spawnedVehicle=null,selectedVehicleSku=INFAMOUS_VEHICLES[0]?.sku,previewPending=false,previewGeneration=0,armorFlashUntil=0;
  // Visual vitals read the server kit, never the similarly named Gear button.
  const readArmorKit=()=>gear;
  let aimBtn, sightBtn, firePress=null;
  const pulseVisual=cityPulseVisual();
  const lancerVisual=cityPulseVisual({asset:"vorr-lancer",effect:"plasma",spec:LANCER});
  let lancerKit=null;
  const chargedSpec=()=>equipped===LANCER.id?LANCER:equipped===PULSE.id?PULSE:null;
  const activeKit=()=>equipped===LANCER.id?lancerKit:kit;
  // Camera presentation only: never let an optic survive transfer to a
  // different city camera owner or an unrelated/modal interaction.
  const canAim=()=>!!(enabled&&own&&safe()&&chargedSpec()&&activeKit()&&!leaveUntil&&
    !document.hidden&&!document.querySelector('dialog[open]')&&!window.__npcChatOpen&&!window.__exploreLock?.()&&
    !window.__cityPaused&&!window.__burnTowerOpen&&!window.__undercroft?.active&&!world()?.privateLayer?.active&&
    !window.__citySpace?.isInfamousIntercept?.()&&(!citywide||fightSpot(world()?.P?.pos)));
  function endFirePress(id=null,prime=false){
    if(!firePress||(id!==null&&firePress.id!==id))return;
    const {id:old,button}=firePress;firePress=null;
    combat.setFireAds(false,prime&&canAim()?world():null,performance.now());
    if(button.hasPointerCapture?.(old))try{button.releasePointerCapture(old);}catch{}
  }
  function cancelAiming(){
    endFirePress();combat.cancelOptics();
    aimBtn?.setAttribute('aria-pressed','false');aimBtn?.classList.remove('on');
  }
  function setEquipped(id){
    if(equipped!==id){cancelAiming();equipped=id;}
  }
  window.addEventListener('blur',cancelAiming);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAiming();});
  let kit=null, leaveUntil=0, leaveRetry=false, residentReadyAt=-Infinity, wantedActionAt=-Infinity;
  const point=new THREE.Vector3();
  function make(tag,text,cls) {
    const e=document.createElement(tag); if(text)e.textContent=text; if(cls)e.className=cls; return e;
  }
  // Numeric captions are only a compact visual mirror of the existing
  // server-driven progress elements. Keep their native accessible values.
  function vitalLabel(text,cls) {
    const label=make('label',text,cls),number=make('span',null,'bc-wanted-vital-value');
    number.hidden=true;number.setAttribute('aria-hidden','true');label.append(number);return label;
  }
  function paintVital(label,bar,shown) {
    const number=label.lastElementChild,text=shown?String(Math.round(bar.value*10)/10):'';
    if(number.hidden===shown)number.hidden=!shown;
    if(number.textContent!==text)number.textContent=text;
  }
  const clampHeat = value => Number.isInteger(value) ? Math.max(1,Math.min(MAX_HEAT,value)) : 1;
  function paintHeat(node,value,numeric=false) {
    const level=clampHeat(value);
    if(node.dataset.heat===String(level))return;
    node.dataset.heat=String(level);
    const caption='Wanted level '+level+' of '+MAX_HEAT;
    node.setAttribute('role','img');
    node.setAttribute('aria-label',caption);
    node.title=caption;
    const flames=Array.from({length:MAX_HEAT},(_,i)=>{
      const f=make('i',null,i<level?'bc-flame bc-flame-lit':'bc-flame');
      f.setAttribute('aria-hidden','true');
      return f;
    });
    if(numeric){
      const count=make('span','Wanted · '+level+' of '+MAX_HEAT,'bc-heat-count');
      count.setAttribute('aria-hidden','true');
      flames.unshift(count);
    }
    node.replaceChildren(...flames);
  }
  const feedback=(text) => { eventText=text; eventUntil=performance.now()+2700; };
  const safe = () => {
    const w=world();
    return w?.getMode() === 'explore' && !w.isTour?.() && !window.__fleetShip?.() && !window.__boat?.active && !window.__skate?.active && !window.__traffic?.loaners?.active && !window.__estatesIslandLive?.active && !window.__jetThrust;
  };
  const near = (pos, spot, margin=0) => !!pos && Math.abs(pos.y-spot.y)<2.8 && Math.hypot(pos.x-spot.x,pos.z-spot.z)<=spot.range-margin;
  const carNeighborhood = {...PARKED_CAR,range:42};
  const onFoot = () => safe() && !own && Math.abs(world()?.P?.pos?.y ?? Infinity)<3.8;
  const canStartStreet = () => enabled && citywide && safe() && !own && world()?.P?.onGround &&
    !window.__burnTowerOpen && !window.__undercroft?.active && !window.__exploreLock?.();
  function openStreetEntry(){
    if(!canStartStreet())return false;
    if(!entryDialog){
      entryDialog=make('dialog',null,'bc-gear-wheel');
      entryDialog.setAttribute('aria-label','Start INFAMOUS');
      const title=make('h2','Start INFAMOUS');
      const summary=make('p','The patrol will mark you Wanted right here. Bystanders stay safe. Stand down whenever you want to end the pursuit.');
      const cancel=make('button','Cancel');
      const confirm=make('button','Become INFAMOUS');
      cancel.type=confirm.type='button';cancel.autofocus=true;
      cancel.onclick=()=>entryDialog.close();
      confirm.onclick=()=>{
        entryDialog.close();
        if(!canStartStreet()){
          window.__bcNotify?.({text:'Stand on foot in BURN City to start INFAMOUS.',key:'wanted-entry',kind:'hint'});
          return;
        }
        mount();
        feedback('Contacting city patrol…');
        enter('street-start');
      };
      entryDialog.append(title,summary,cancel,' ',confirm);
      document.body.append(entryDialog);
    }
    if(!entryDialog.open)entryDialog.showModal();
    return true;
  }
  function closest() {
    let dist=chargedSpec()?chargedSpec().range-.1:4.8, result=null;
    const me=world()?.P?.pos;
    if(!me||citywide&&(!fightSpot(me)||window.__traffic?.loaners?.active))return null;
    for(const [id] of wanted) {
      if(id===self())continue;
      const p=peers.get(id);
      const pose=p&&{x:p.tx,y:p.ty,z:p.tz};
      if(!p||p.md!=='w'||Math.abs(me.y-p.ty)>2.9||citywide&&!fightSpot(pose))continue;
      const d=Math.hypot(me.x-p.tx,me.z-p.tz);
      if(d<dist&&shotOpen(me,pose)){dist=d;result=id;}
    }
    return result;
  }
  function acceptLayout(raw){
    if(!raw||!Number.isInteger(raw.v)||raw.v<1||raw.v>0xFFFFFFFF||!raw.bounds||!Number.isFinite(raw.bounds.limit))return null;
    if(!Array.isArray(raw.districts)||!Array.isArray(raw.boxes))return null;
    const shops=Array.isArray(raw.shops)?raw.shops:[];
    const layout={v:raw.v,bounds:raw.bounds,districts:raw.districts,boxes:raw.boxes,shops,index:indexBoxes(raw.boxes)};
    return layout;
  }
  const fightSpot=pos=>pos&&(citywide?isMapped(fightLayout,pos):inContestStreet(pos));
  const shotOpen=(a,b)=>{
    if(!a||!b)return false;
    if(!citywide)return clearContestLine(a,b);
    return !!(fightLayout?.index)&&!segmentBlocked(fightLayout.index,a,b)&&!shopsOcclude(a,b,fightLayout.shops);
  };
  // avatar forward is (-sin r, -cos r); grenade yaw uses (sin yaw, cos yaw)
  const throwYaw=()=>{const r=world()?.avatar?.rotation?.y ?? 0;let y=r+Math.PI;while(y>Math.PI)y-=Math.PI*2;while(y<-Math.PI)y+=Math.PI*2;return Math.round(y*1000)/1000;};
  const gearReady=()=>!!(own&&gear&&citywide&&safe()&&!window.__traffic?.loaners?.active);
  function throwGrenade(){
    if(!gearReady())return;
    if(!(gear.nades>0)){feedback('No frag grenades left this round');return;}
    combat.melee(performance.now(),false);
    tell('grenade',{yaw:throwYaw()});
  }
  // The catalog is the same eligible local preview lineup. Selection never
  // adds a model, charges funds, claims a room vehicle or changes ownership.
  function vehicleChoices(){
    if(!gearReady())return [];
    return INFAMOUS_VEHICLES.map(spec=>({
      id:spec.sku,label:spec.label,icon:spec.cls==='mech'?'mech':spec.cls==='tank'?'tank':'vehicle',
      shortLabel:spec.sku==='cinder-gt'?'Cinder GT':spec.label.split(' ')[0],
      detail:spec.tier+' · '+Math.round(spec.topSpeed*3.6)+' km/h · local preview'
    }));
  }
  function selectVehicle(sku){
    if(!gearReady()||!INFAMOUS_VEHICLES.some(spec=>spec.sku===sku))return false;
    selectedVehicleSku=sku;return true;
  }
  function clearVehiclePreview(){
    previewGeneration++;previewPending=false;
    if(spawnedVehicle){spawnedVehicle.parent?.remove(spawnedVehicle);spawnedVehicle=null;}
  }
  function previewSelectedVehicle(sku){
    const w=world(),p=w?.P?.pos;
    const spec=INFAMOUS_VEHICLES.find(item=>item.sku===sku&&item.sku===selectedVehicleSku);
    if(!w?.S||!p||!spec||!gearReady()||previewPending)return false;
    clearVehiclePreview();
    const generation=previewGeneration;previewPending=true;
    const pursuit=own?.[3];
    const yaw=throwYaw(),d=spec.collider.length/2+3;
    const at={x:p.x+Math.sin(yaw)*d,y:p.y,z:p.z+Math.cos(yaw)*d};
    at.y=w.groundAt?.(at.x,at.z)??p.y;
    // Load detached. A stand down, disconnect, removal or superseding session
    // must not add an asynchronous preview after its authority was revoked.
    void spawnInfamousVehicle(spec.sku,{position:at,yaw:yaw+Math.PI}).then(g=>{
      if(generation!==previewGeneration)return;
      previewPending=false;
      if(!g||!gearReady()||world()!==w||own?.[3]!==pursuit){gearWheel?.update();return;}
      w.S.add(g);spawnedVehicle=g;
      feedback(spec.label+' · '+spec.tier+' tier (preview, purchases off)'+(g.userData.loaded?'':' · model unavailable'));
      gearWheel?.update();
    }).catch(()=>{
      if(generation===previewGeneration){previewPending=false;feedback('Vehicle preview unavailable');gearWheel?.update();}
    });
    return true;
  }
  function removeVehiclePreview(){
    if(!gearReady()||!spawnedVehicle)return false;
    clearVehiclePreview();feedback('Vehicle preview removed');gearWheel?.update();return true;
  }
  function gearDescription(id){
    const cellKit=id===LANCER.id?lancerKit:id===PULSE.id?kit:null;
    return id===PULSE.id||id===LANCER.id?(cellKit?.reloading?'Reloading…':cellKit?cellKit.rounds+' / '+cellKit.reserve+' charges · loaner':'Session loaner'):
      id===GRENADE?(gear?.nades??0)+' left · loaner':id===LOANER?'Melee · session loaner':'No weapon · session only';
  }
  function gearExtras(){
    if(!gearReady())return [];
    const items=[], a=gear;
    if(a.armor<=0&&a.armorSpare>0)items.push({label:'Fit armor plate ('+a.armorSpare+')',icon:'armor',shortLabel:'Fit plate',detail:a.armorSpare+' spare · session only',title:'Fit a spare body armor plate',act:()=>tell('gear-armor')});
    else items.push({label:a.armorWorn?'Stow body armor':'Wear body armor',icon:'armor',shortLabel:a.armorWorn?'Stow armor':'Wear armor',detail:Math.round(a.armor)+' armor · session only',title:'Body armor absorbs '+Math.round(ARMOR.absorb*100)+'% of incoming damage while plates last',disabled:!(a.armor>0),pressed:a.armorWorn,act:()=>tell('gear-armor-toggle')});
    const cells=activeKit();
    if(cells)items.push({label:'Ammo pack ('+a.packs+')',icon:'ammo',shortLabel:'Ammo ×'+a.packs,detail:'+'+AMMO.packSize+' reserve charges',title:'Add '+AMMO.packSize+' reserve energy charges',disabled:!(a.packs>0)||cells.reserve>=AMMO.reserveMax,act:()=>tell('gear-resupply')});
    return items;
  }
  document.addEventListener('keydown',e=>{
    if(e.code!=='KeyH'||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target?.closest?.('input, textarea, select, [contenteditable]')||document.querySelector('dialog[open]'))return;
    if(gearReady()&&equipped===GRENADE){e.preventDefault();throwGrenade();}
  });
  const tell=(op, data={}) => {
    if(!['warn-npc','pulse-reload','cross-npc'].includes(op)){
      residentReadyAt=-Infinity;wantedActionAt=performance.now();
    }
    send({t:'wanted',op,...data,...(Number.isInteger(fightLayout?.v)?{layoutV:fightLayout.v}:{})});
  };
  const residentActionReady=now=>navigator.onLine&&!leaveUntil&&now-residentReadyAt<5000&&now-wantedActionAt>=500;
  // Same actor and native contextual interaction as the ordinary city. This is
  // a server-confirmed fictional confrontation, not a client-side hit or reward.
  function residentNear(p,bd,onlyId=null){
    if(!enabled||!citywide||!own||!safe()||!world()?.P?.onGround||!fightSpot(p)||window.__exploreLock?.())return null;
    let nearest=null,best=Math.min(2.2,bd);
    for(const id of SHARED_RESIDENT_IDS){
      if(onlyId&&id!==onlyId)continue;
      const r=sharedResidentRow(window.__citySharedResidents,id);
      const a=window.__cityCitizens?.agents?.find(actor=>actor.named?.id===id);
      if(!sharedResidentInteractable(r)||!a||a.hidden||!a.authorityBound||Math.abs(p.y-r[2])>.7)continue;
      const pos={x:r[1],y:r[2],z:r[3]},dist=Math.hypot(p.x-pos.x,p.z-pos.z);
      if(dist>=best||!shotOpen(p,pos)||Math.hypot(p.x-a.x,p.z-a.z)>=2.2)continue;
      nearest={id,name:a.named.name};best=dist;
    }
    return nearest;
  }
  function residentCandidate(p,bd){
    const target=residentNear(p,bd);
    if(!target||!residentActionReady(performance.now()))return null;
    return {label:'Confront '+target.name,act:()=>{
      if(residentActionReady(performance.now())&&residentNear(world()?.P?.pos,Infinity,target.id))
        tell('resident-confront',{npc:target.id});
    }};
  }
  function courierCandidate(p,bd){
    if(!enabled||!citywide||!own||!safe()||!world()?.P?.onGround||!fightSpot(p)||window.__exploreLock?.()||!residentActionReady(performance.now()))return null;
    const target=window.__traffic?.sharedCourierNear?.(p,bd);
    if(!target||!shotOpen(p,target.pos))return null;
    return {label:'Flag down courier',act:()=>{
      const at=world()?.P?.pos,live=window.__traffic?.sharedCourierNear?.(at,Infinity);
      if(own&&safe()&&world()?.P?.onGround&&fightSpot(at)&&!window.__exploreLock?.()&&residentActionReady(performance.now())&&live?.id===target.id&&shotOpen(at,live.pos))
        tell('courier-stop',{car:target.id});
    }};
  }
  (window.__nearHooks=window.__nearHooks||[]).push(residentCandidate,courierCandidate);
  function enter(op,data){
    const {x,y,z}=world().P.pos;
    tell(op,{...data,origin:{x,y,z}});
  }
  function leave(){tell('leave');}
  function paintLeaveButton(button,pending){
    if(button.disabled!==pending)button.disabled=pending;
    const text=pending?'Waiting…':'Stand down';
    if(button.textContent!==text)button.textContent=text;
    if(pending){if(!button.hasAttribute('aria-busy'))button.setAttribute('aria-busy','true');}
    else if(button.hasAttribute('aria-busy'))button.removeAttribute('aria-busy');
  }
  function requestLeave(){
    const now=performance.now();
    if(!own||now<leaveUntil)return;
    leaveRetry=false;
    cancelAiming();leaveUntil=now+LEAVE_CONFIRM_MS;
    paintLeaveButton(panel.parts.drop,true);
    leave();
  }
  function applyPose(pos){
    const w=world();if(!w?.P?.pos||!pos)return;
    w.P.pos.set(pos.x,pos.y,pos.z);w.P.vel?.set(0,0,0);w.P.onGround=true;
  }
  function drive(dt,x,z){
    if(!own||citywide)return false;
    const now=performance.now();
    if(!safe()||!predicted){leave();return true;}
    if(document.querySelector('.bc-gear-wheel[open]'))x=z=0;
    const qx=Math.round(Math.max(-1,Math.min(1,x))*100),qz=Math.round(Math.max(-1,Math.min(1,z))*100);
    if (now-intentAt>=250){
      send({t:'p',wd:[qx,qz]});intentAt=now;
    }
    // Predict only against the same static then reconcile every server snapshot.
    predicted=moveContest(predicted,qx/100,qz/100,dt);
    applyPose(predicted);
    return true;
  }
  function mount() {
    if(panel)return;
    panel=make('section',null,'bc-wanted-panel'); panel.setAttribute('aria-label','INFAMOUS city activity'); panel.hidden=true;
    const status=make('div',null,'bc-wanted-status'); status.setAttribute('role','status');
    const mark=make('h2',null,'bc-infamous-title');mark.setAttribute('aria-label','INFAMOUS');
    const letters=[...'INFAMOUS'].map(ch=>make('span',ch));letters.forEach(letter=>letter.setAttribute('aria-hidden','true'));
    mark.append(...letters);
    const heatReadout=make('div',null,'bc-wanted-heat');heatReadout.hidden=true;
    const gauges=make('div',null,'bc-wanted-gauges');
    const hp=make('progress'); hp.max=HEALTH; hp.setAttribute('aria-label','Health');
    const shield=make('progress'); shield.max=SHIELD; shield.setAttribute('aria-label','Shield');
    const healthLabel=vitalLabel('Health'),shieldLabel=vitalLabel('Shield');
    gauges.append(healthLabel,hp,shieldLabel,shield);
    const armorLabel=vitalLabel('Armor','bc-wanted-armor-label'), armorBar=make('progress',null,'bc-wanted-armor');
    armorBar.max=ARMOR.plates; armorBar.setAttribute('aria-label','Body armor');
    armorLabel.hidden=armorBar.hidden=true;
    gauges.append(armorLabel,armorBar);
    const start=make('button','Speak to '+POST.name);
    const car=make('button','Check the parked sedan');
    car.type='button';
    car.onclick=()=>{
      if(!onFoot()||!near(world()?.P?.pos,PARKED_CAR,.2))return;
      if(!citywide&&!inContestStreet(world().P.pos))return feedback('Stand beside the sedan to opt into PvP.');
      if(!carArmed){carArmed=true;feedback('Taking the sedan enables INFAMOUS PvP right here on the street.');return;}
      carArmed=false; enter('take-parked-car',{car:PARKED_CAR.id});
    };
    const strike=make('button','Attack','bc-wanted-action bc-wanted-strike');
    strike.title='Strike with the practice baton when an opted-in rival is in range';
    const ammo=make('span',null,'bc-wanted-ammo'); ammo.hidden=true; ammo.setAttribute('aria-label','Energy charges');
    const reload=make('button','Reload','bc-wanted-action bc-wanted-reload');reload.type='button';reload.hidden=true;
    reload.onclick=()=>{if(own&&safe()&&chargedSpec()&&activeKit()&&!activeKit().reloading)tell(equipped===LANCER.id?'lancer-reload':'pulse-reload');};
    const gear=make('button','Gear','bc-wanted-action bc-wanted-gear'); gear.title='Open gear wheel (hold G)';
    const drop=make('button','Stand down','bc-wanted-action bc-wanted-drop');drop.setAttribute('aria-label','Stand down');
    for(const b of [start,strike,drop,gear])b.type='button';
    start.onclick=()=>{
      const p=world()?.P?.pos;
      if(!p||!safe()||Math.hypot(p.x-POST.x,p.z-POST.z)>POST.range-0.2)return;
      if(!citywide&&!inContestStreet(p))return feedback('Stand on the open street to opt into PvP.');
      if(!armed){armed=true;feedback('Marshal Vale: “Defy me to enter INFAMOUS right here. Stand down to turn PvP off.”');return;}
      armed=false; enter('challenge',{npc:POST.id});
    };
    // Existing loaners fire once on the press itself. Holding a scoped
    // touch can aim the local camera, never repeat the attack on release.
    // The pointer is independent of the movement stick or canvas fingers.
    const doAttack=()=>{
      if(!safe()||!own||strike.disabled)return;
      const now=performance.now();
      const target=closest();
      const charged=!!chargedSpec();
      const lobbed=equipped===GRENADE&&!!gear;
      if(lobbed){throwGrenade();strike.classList.remove('bc-wanted-swing'); void strike.offsetWidth; strike.classList.add('bc-wanted-swing');return;}
      if(charged)combat.shot(now,target!==null); else combat.melee(now,target!==null);
      strike.classList.remove('bc-wanted-swing'); void strike.offsetWidth; strike.classList.add('bc-wanted-swing');
      // No rival in reach: the same press hits a City NPC in front of you / in your sights (npc-takedown.mjs).
      const npcW=charged?(activeKit()?.rounds>0&&!activeKit()?.reloading?(equipped===LANCER.id?'lancer':'pulse'):null):(equipped===LOANER?'baton':'fist');
      if(target===null&&npcW&&window.__npcTakedown?.attack?.(npcW,{ads:combat.ads})){
        if(charged&&citywide)tell('shots-fired',{yaw:throwYaw()});
        feedback(charged?'Hit a bystander · they’re going to hospital if they go down':'Struck a bystander');return;
      }
      if(target===null){
        if(charged&&citywide&&activeKit()?.rounds>0&&!activeKit()?.reloading)tell('shots-fired',{yaw:throwYaw()});
        feedback(charged?'Fired · no rival in sights':'Swing · no rival in range');return;
      }
      if(charged){const cells=activeKit();if(cells?.rounds>0&&!cells.reloading){lastShot={id:target,at:now};tell(equipped===LANCER.id?'lancer-fire':'pulse-fire',{target});}else feedback(cells?.reloading?'Reloading…':'Empty · reload '+chargedSpec().label);}
      else if(equipped===LOANER){lastShot={id:target,at:now};tell('strike',{target});}
      else feedback('Choose a practice loaner in Gear.');
    };
    strike.addEventListener('pointerdown',e=>{
      if((e.button!==undefined&&e.button>0)||firePress||!safe()||!own||strike.disabled)return;
      const autoAim=(e.pointerType==='touch'||e.pointerType==='pen')&&canAim()&&scopedCitySight(combat.sight);
      firePress={id:e.pointerId,button:strike,x:e.clientX,y:e.clientY,autoAim};
      try{strike.setPointerCapture(e.pointerId);}catch{}
      if(autoAim)combat.setFireAds(true,world(),performance.now());
      doAttack();
    });
    strike.addEventListener('pointermove',e=>{
      const press=firePress;
      if(!press||e.pointerId!==press.id||!press.autoAim||!combat.fireAds||!canAim())return;
      const yp=world()?.input?.yp;
      const d=cityLook(e.clientX-press.x,e.clientY-press.y,'touch'),k=combat.lookScale();
      press.x=e.clientX;press.y=e.clientY;
      if(yp){yp.yaw+=d.yaw*k;yp.pitch=clampPitch(yp.pitch+d.pitch*k);}
    });
    // Global release is a fallback for older browsers that miss capture;
    // unrelated pointer IDs (including the walking thumb) are ignored.
    for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>endFirePress(e.pointerId,true),true);
    strike.addEventListener('lostpointercapture',e=>endFirePress(e.pointerId,true));
    strike.addEventListener('contextmenu',e=>e.preventDefault());
    // Pointer-generated clicks are already handled by pointerdown, even
    // after a long hold. Keyboard/accessibility clicks have no pointer.
    strike.onclick=e=>{if(e.detail>0||e.pointerType)return;doAttack();};
    aimBtn=make('button','Aim','bc-wanted-action bc-wanted-aim');aimBtn.type='button';aimBtn.hidden=true;
    aimBtn.setAttribute('aria-pressed','false');aimBtn.title='Toggle aim independently of scoped Fire hold';
    aimBtn.onclick=()=>{if(!canAim())return;combat.setAds(!combat.manualAds,world(),performance.now());aimBtn.setAttribute('aria-pressed',String(combat.manualAds));aimBtn.classList.toggle('on',combat.manualAds);};
    sightBtn=make('button','Iron','bc-wanted-action bc-wanted-sight');sightBtn.type='button';sightBtn.hidden=true;
    sightBtn.title='Cycle sights: iron, red dot, ACOG 4x, scope 8x (ground-battle optics)';
    sightBtn.onclick=()=>{const w=canAim()?world():null,now=performance.now();combat.cycleSight(w,now);if(!scopedCitySight(combat.sight)){if(firePress)firePress.autoAim=false;combat.setFireAds(false,w,now);}};
    drop.onclick=requestLeave;
    panel.append(mark,status,heatReadout,gauges,start,car,gear,strike,aimBtn,sightBtn,ammo,reload,drop);
    gearWheel=makeCityGearWheel({catalog:LOANER_CATALOG,owned:()=>own?(gear?(kit?[LOANER,PULSE.id,...(lancerKit?[LANCER.id]:[]),GRENADE]:[LOANER,GRENADE]):kit?[LOANER,PULSE.id]:[LOANER]):[],selection:()=>equipped,
      equip:id=>{if(lancerKit){cancelAiming();tell('gear-equip',{id});}else setEquipped(id);},isActive:()=>!!(enabled&&own&&safe()),opener:gear,extras:gearExtras,
      describe:gearDescription,vehicles:{available:gearReady,catalog:vehicleChoices,selection:()=>selectedVehicleSku,select:selectVehicle,
        preview:previewSelectedVehicle,remove:removeVehiclePreview,state:()=>({spawned:spawnedVehicle?.userData?.sku??null,busy:previewPending})}});
    panel.parts={mark,letters,status,heatReadout,gauges,hp,shield,healthLabel,shieldLabel,armorLabel,armorBar,start,car,strike,drop,gear,ammo,reload};
    document.body.append(panel);
  }
  function loadProps() {
    if (!post) {
      const w=world(); if(!w?.S)return;
      post=buildPlayerWalker({suit:0x192735,accent:0xfec270,skin:2,lite:true});
      post.position.set(POST.x,w.groundAt?.(POST.x,POST.z)||0,POST.z);
      post.name='wanted-plaza-marshal';
      w.S.add(post);
    }
    if (!patrol&&wanted.size) {
      patrol=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.46),new THREE.MeshBasicMaterial({color:0xff754d}),60);
      patrol.name='wanted-patrol-drones';
      patrol.count=0;patrol.frustumCulled=false;
      world().S.add(patrol);
    }
  }
  const matrix=new THREE.Matrix4();
  function update(now) {
    if(!enabled||!world())return;
    const w=world(), p=w.P?.pos;
    const nearPost=onFoot()&&near(p,POST,.3)&&!window.__npcChatOpen;
    const nearCar=onFoot()&&near(p,PARKED_CAR,.25)&&!window.__npcChatOpen;
    if(!nearCar)carArmed=false;
    if(!window.__cityCurbCars?.enabled&&!parkedCar&&near(p,carNeighborhood)&&w.S){
      parkedCar=window.__traffic?.makeParkedSedan?.();
      if(parkedCar){
        parkedCar.name='infamous-parked-sedan';
        parkedCar.position.set(PARKED_CAR.x,w.groundAt?.(PARKED_CAR.x,PARKED_CAR.z)||0,PARKED_CAR.z);
        parkedCar.rotation.y=Math.PI/2;w.S.add(parkedCar);
      }
    }
    if(parkedCar)parkedCar.visible=!window.__cityCurbCars?.enabled&&near(p,carNeighborhood);
    const nearby=nearPost||nearCar;
    // A returning ship can still own the camera. Stand down comes back once the player is on the street and the intercept has finished, even if the camera mode has not flipped yet.
    const flight=window.__citySpace?.state?.().stage;
    const backOnStreet=citywide&&own&&!window.__citySpace?.isInfamousIntercept?.()&&(!flight||flight==='parked')&&Math.abs(p?.y??9)<3;
    const local=own&&(citywide?(w.getMode()==='explore'&&!window.__citySpace?.isInfamousIntercept?.())||backOnStreet:safe());
    const onStreet=citywide&&onFoot()&&fightSpot(p);
    pulseVisual.frame(w,!!local&&safe()&&equipped===PULSE.id,now);
    lancerVisual.frame(w,!!local&&safe()&&equipped===LANCER.id,now);
    lancerVisual.remoteFrame(w,wanted,peers,self(),now);
    gearFx.frame(w,now);
    gearFx.preview(w,p,throwYaw(),!!local&&gearReady()&&equipped===GRENADE&&gear.nades>0);
    const armedPulse=!!local&&canAim();
    if(!armedPulse&&(combat.ads||firePress?.autoAim))cancelAiming();
    combat.frameCamera(w,armedPulse,now);
    if(aimBtn){const pressed=String(combat.manualAds);if(aimBtn.getAttribute('aria-pressed')!==pressed){aimBtn.setAttribute('aria-pressed',pressed);aimBtn.classList.toggle('on',combat.manualAds);}}
    if(!local&&combat.attacking)combat.reset(w);
    w.poseAttack=()=>combat.poseBody(w);
    if(!nearPost)armed=false;
    if(!panel&&(nearby||local||onStreet))mount();
    if(patrol||nearby||wanted.size)loadProps();
    if(post)post.visible=w.C?.position.distanceToSquared(post.position)<80*80;
    if(patrol) {
      let n=0;
      for(const [id] of wanted) {
        const mob=id===self()?p:peers.get(id)?.g.position;
        if(!mob||!w.C||w.C.position.distanceToSquared(mob)>125*125||n>=60)continue;
        point.copy(mob);point.y+=3.5+Math.sin(now/600+id)*.22;
        point.x+=Math.cos(now/900+id)*1.6;point.z+=Math.sin(now/900+id)*1.6;
        matrix.makeRotationY(now/630+id).setPosition(point);
        patrol.setMatrixAt(n++,matrix);
      }
      patrol.count=n;if(n)patrol.instanceMatrix.needsUpdate=true;
    }
    // Ground cruisers chase every wanted player in view (citywide rooms); the orbiting marker stays
    // only for the legacy checkpoint, ?infamous=classic / ?police=0, or when no road graph exists.
    const dtPolice=policeAt?Math.min(POLICE_DT_CAP,(now-policeAt)/1000):0;policeAt=now;
    const pursuits=[];
    if(citywide)for(const [id,row] of wanted){
      const local=id===self(),pos=local?p:peers.get(id)?.g?.position;
      if(!pos)continue;
      const c=chases.get(id);
      pursuits.push({id,local,heat:row[4]|0,ev:c?.ev??EVADE.SEEN,seen:c?.seen||null,pos:{x:pos.x,z:pos.z}});
    }
    police.frame(w,pursuits,dtPolice,now);
    sharedFx.frame(performance.now());
    if(now>=threatsAt){
      threatsAt=now+200;
      pruneThreats(transient,now);
      const list=transient.slice();
      for(const q of pursuits)list.push(crowdThreat('wanted',q.pos.x,q.pos.z,now));
      for(const car of police.cars())if(car.state!=='leave')list.push(crowdThreat('cruiser',car.x,car.z,now));
      window.__cityThreats=list.length?list:null;
    }
    if(patrol)patrol.visible=!(citywide&&!POLICE_OFF&&window.__cityEvents?.policeKit);
    if(!panel)return;
    gearWheel?.update();
    panel.hidden=!(nearby||local||onStreet||(safe()&&now<eventUntil));
    if(panel.dataset.active!==String(!!local))panel.dataset.active=String(!!local);
    if(panel.dataset.roam!==String(citywide))panel.dataset.roam=String(citywide);
    if(panel.hidden)return;
    const {mark,letters,status,heatReadout,gauges,hp,shield,healthLabel,shieldLabel,armorLabel,armorBar,start,car,strike,drop,gear,ammo,reload}=panel.parts;
    const aimB=aimBtn,sightB=sightBtn;
    const standDownPending=!!local&&leaveUntil>now;
    if(local&&leaveUntil&&!standDownPending){
      // An unanswered request is an outstanding user action, not a passing
      // patrol alert. Keep its retry affordance until the player retries or
      // the room confirms that they are no longer Wanted.
      leaveUntil=0; leaveRetry=true;
    }
    paintLeaveButton(drop,standDownPending);
    const showFeedback=now<eventUntil&&!!eventText&&eventText!=='Courier stopping · roadside exchange only';
    const driving=!!window.__traffic?.loaners?.active;
    // Seated drivers cannot use foot combat/gear. Keep the existing pursuit
    // state and selected kit, but don't advertise unusable actions.
    const drivingHud=!!local&&citywide&&driving;
    if(panel.dataset.driving!==String(drivingHud))panel.dataset.driving=String(drivingHud);
    const courierPhase=!driving&&citywide&&safe()&&w.P?.onGround&&fightSpot(p)&&!window.__npcChatOpen?window.__traffic?.sharedCourierPhase?.(p):null;
    const courierLabel=COURIER_LABELS[courierPhase];
    const courierCue=courierLabel?courierLabel+(local?' · roadside only':' · passive safe'):'';
    // Keep stand-down and important patrol/action notifications ahead of the
    // nearby visual cue. Replace the transient stop receipt with live phase.
    const showCourier=!!courierCue&&!showFeedback;
    status.classList.toggle('bc-wanted-feedback',standDownPending||leaveRetry||showFeedback||showCourier);
    const residentWaiting=local&&!driving&&residentNear(p,Infinity)&&!residentActionReady(now);
    const text=standDownPending?'Standing down… awaiting patrol':local&&leaveRetry?'Still Wanted · tap Stand down to retry.'+(driving?' · driving':''):showCourier?courierCue:residentWaiting&&eventText==='Wanted · patrol dispatched'?'Wanted · confirming street position':showFeedback?eventText+(local&&driving?' · driving':''):local?(chase.ev===EVADE.EVADING&&citywide?'Out of sight · losing them '+Math.round(evadeProgress(chase.ev,chase.since,own[4],now)*100)+'%':chase.ev===EVADE.LOST&&citywide?'Patrol lost you · lay low':driving?'Patrol pursuing · driving':citywide&&!fightSpot(p)?'Wanted · outside the city':residentWaiting?'Wanted · confirming street position':'Wanted · patrol pursuing'):'City streets · passive players are safe';
    if(status.textContent!==text)status.textContent=text;
    const heat=local?clampHeat(own[4]):0;
    if(mark.dataset.heat!==String(heat)){
      mark.dataset.heat=String(heat);
      letters.forEach((el,i)=>{el.classList.toggle('bc-infamous-lit',i<[0,3,5,8][heat]);});
    }
    heatReadout.hidden=!local;
    if(local)paintHeat(heatReadout,heat,true);
    const evadeMark=INFAMOUS_CLASSIC||!local?'0':String(chase.ev|0);
    if(heatReadout.dataset.evade!==evadeMark)heatReadout.dataset.evade=evadeMark;
    gauges.hidden=!local; start.hidden=!!local||!nearPost; car.hidden=!!local||!nearCar||!parkedCar||window.__cityCurbCars?.enabled===true; strike.hidden=!local||citywide&&(!fightSpot(p)||!!window.__traffic?.loaners?.active); drop.hidden=!local; gear.hidden=!local||drivingHud;
    const cells=activeKit();
    const charged=!!local&&!drivingHud&&!!cells&&!!chargedSpec();
    ammo.hidden=reload.hidden=!charged;
    aimB.hidden=sightB.hidden=!charged;
    if(charged){const sl=combat.sight==='iron'?'Iron':combat.sight==='dot'?'Dot':combat.sight==='acog'?'4×':'8×';if(sightB.textContent!==sl){sightB.textContent=sl;sightB.setAttribute('aria-label','Sight: '+sl+' · tap to change');}}
    if(charged){
      const label=cells.reloading?'Reloading…':cells.rounds+' / '+cells.reserve;
      if(ammo.textContent!==label)ammo.textContent=label;
      if(ammo.dataset.reloading!==String(!!cells.reloading))ammo.dataset.reloading=String(!!cells.reloading);
      reload.disabled=cells.reloading||cells.rounds>=chargedSpec().capacity||!cells.reserve||!safe()||!fightSpot(p);
    }
    const lobbing=!!local&&!!gear&&equipped===GRENADE;
    const armorKit=readArmorKit();
    // The legacy checkpoint keeps its existing unarmed placeholder and
    // layout; only a roaming server kit supplies actual armor information.
    armorLabel.hidden=armorBar.hidden=!(local&&(!citywide||armorKit));
    if(local&&(!citywide||armorKit)){
      const worn=!!citywide&&!!armorKit?.armorWorn;
      armorBar.value=worn?armorKit.armor:0;
      const t=citywide?Math.round(armorKit.armor*10)/10+' / '+armorKit.armorMax+(worn?'':' (stowed)')+(armorKit.armorSpare?' · +'+armorKit.armorSpare:''):'Armor unavailable in checkpoint';
      if(armorBar.title!==t){armorBar.title=armorLabel.title=t;armorBar.setAttribute('aria-valuetext',t);}
      armorBar.classList.toggle('bc-wanted-armor-broke',now<armorFlashUntil);
      const caption=worn?'Armor':'Armor off';
      if(armorLabel.firstChild.nodeValue!==caption)armorLabel.firstChild.nodeValue=caption;
    }
    const attackLabel=charged?'Fire':lobbing?'Throw':'Attack';
    if(strike.textContent!==attackLabel){
      strike.textContent=attackLabel;
      strike.title=charged?'Use the equipped energy loaner in the opt-in game':lobbing?'Throw a frag grenade along the dotted arc (H)':'Strike with the practice baton when an opted-in rival is in range';
    }
    if(local){
      hp.value=own[1];shield.value=own[2];
      strike.disabled=!safe()||(charged&&!!cells&&(cells.reloading||!cells.rounds))||(lobbing&&!(gear.nades>0));
      const ready=!strike.disabled&&(lobbing||(closest()!==null&&(charged||equipped===LOANER))||!charged&&!!window.__npcTakedown?.near?.());
      if(strike.dataset.ready!==String(ready))strike.dataset.ready=String(ready);
    }
    paintVital(healthLabel,hp,!!local&&citywide);
    paintVital(shieldLabel,shield,!!local&&citywide);
    paintVital(armorLabel,armorBar,!!local&&citywide&&!!armorKit?.armorWorn);
    const carLabel=carArmed?'Take the sedan · opt into PvP':'Check the parked sedan';
    if(car.textContent!==carLabel)car.textContent=carLabel;
    const label=armed?'Defy the marshal · opt into PvP':'Speak to '+POST.name;
    if(start.textContent!==label)start.textContent=label;
  }
  function repaint() {
    for(const [id,p] of peers){
      const active=wanted.has(id);
      let badge=p.tag.querySelector('.bc-wanted-badge');
      if(active&&!badge){badge=make('span','WANTED','bc-wanted-badge');p.tag.querySelector('.pn')?.prepend(badge);}
      if(active&&badge){paintHeat(badge,wanted.get(id)[4]);const ev=INFAMOUS_CLASSIC?'0':String(chases.get(id)?.ev|0);if(badge.dataset.evade!==ev)badge.dataset.evade=ev;}
      if(!active&&badge)badge.remove();
    }
  }
  function reset(next) {
    // The end card belongs to the previous city session, not the new one.
    hudFx.hide();
    enabled=next;
    if(next&&!css){css=make('link');css.rel='stylesheet';css.href=new URL('../city-wanted.css',import.meta.url);const skin=make('link');skin.rel='stylesheet';skin.href=new URL('../city-wanted-hud.css',import.meta.url);document.head.append(css,skin);}
    cancelAiming();police.clear();chases.clear();transient.length=0;window.__cityThreats=null;own=null;residentReadyAt=wantedActionAt=-Infinity;leaveUntil=0;leaveRetry=false;kit=null;lancerKit=null;gear=null;gearFx.clear();clearVehiclePreview();pulseVisual.frame(null,false,performance.now());lancerVisual.frame(null,false,performance.now());lancerVisual.clearRemotes();combat.reset(world()); predicted=null; equipped=null; gearWheel?.update(); armed=false; wanted.clear(); repaint();
    if(panel)panel.hidden=true;
    if(entryDialog?.open)entryDialog.close();
    dispatchEvent(new Event('bc:wanted-availability'));
    if(post)post.visible=false;
    if(patrol)patrol.count=0;
    if(parkedCar)parkedCar.visible=false;
    carArmed=false;
  }
  function pursuitEvent(m){
    if(m.active&&Number.isInteger(m.ev)){
      if(m.ev===EVADE.EVADING&&chase.ev!==EVADE.EVADING)chase.since=performance.now();
      chase.ev=m.ev;chase.evMs=m.evMs|0;chase.seen=m.seen||null;
    }else if(m.active&&chase.ev!==EVADE.SEEN&&['strike','heat','resident-confront','blast'].includes(m.why)){chase.ev=EVADE.SEEN;chase.seen=null;}
    if(!m.active){chase.ev=EVADE.SEEN;chase.seen=null;}
    // Damage feedback compares the server's vitals before and after.
    const total=m.active?(m.health|0)+(m.shield||0)+(m.armor||0):null;
    if(m.active&&vitals!==null&&total<vitals-.05&&['pulse','strike','blast'].includes(m.why))hudFx.hurt(m.why==='pulse'?'patrol':'rival');
    vitals=total;
    const kind=endKind(m);
    if(kind){cancelAiming();hudFx.showEnd(kind,5000);}
  }
  // GTA Online style kill feed for nearby (or involved) takedowns. Peer names only, low priority lane.
  function sharedFeed(m){
    if(INFAMOUS_CLASSIC)return;
    const line=feedLine(m,id=>peers.get(id)?.name||null,self());
    if(!line)return;
    const me=world()?.P?.pos,at=m.pos,involved=m.id===self()||m.by===self();
    if(!involved&&(!me||!at||Math.hypot(me.x-at.x,me.z-at.z)>FEED_RANGE))return;
    window.__bcNotify?.({text:line,key:'infamous-feed:'+m.id,kind:'hint'});
  }
  function syncOwn(pos){
    const next=wanted.get(self());
    if(!next){
      residentReadyAt=-Infinity;
      leaveUntil=0;leaveRetry=false;
      if (own&&!citywide)applyPose(pos||predicted);
      if(own){cancelAiming();combat.reset(world());}
      equipped=null;kit=null;lancerKit=null;gear=null; predicted=null;gearFx.clear();clearVehiclePreview();
    }else{
      if(!own){
        // A real accepted entry (including a fresh room snapshot) supersedes
        // the previous result, even when the player used a street interaction
        // instead of tapping Go again. Never advertise passive PvP over a chase.
        hudFx.hide();
        equipped=LOANER;intentAt=0;
      }
      const center=next[5];
      if(center&&!citywide){
        const error=predicted?Math.hypot(predicted.x-center.x,predicted.z-center.z):Infinity;
        if(error>1.65||!own) predicted=center;
        else if(error>.35)predicted=moveContest(center,(predicted.x-center.x)/3,(predicted.z-center.z)/3,.28);
        applyPose(predicted);
      }
    }
    own=next;
    gearWheel?.update();
  }
  return {
    // Only the local body and held prop can obstruct this camera. Return
    // actual visible objects for draw-time suppression; remote actors and
    // all independently attached companions remain untouched.
    scopedRenderObjects(){
      if(combat.adsAmount<.72||!scopedCitySight(combat.sight)||!canAim())return null;
      return [world()?.avatar,(equipped===LANCER.id?lancerVisual:pulseVisual).localModel].filter(o=>o?.visible);
    },
    combat, drive, openStreetEntry, goAgain, police, sharedFx, get pursuit(){return {...chase,heat:own?.[4]??0,progress:evadeProgress(chase.ev,chase.since,own?.[4]??1,performance.now())};}, hudFx, get active(){return !!own;}, get canLeaveForPractice(){return !own&&!leaveUntil&&performance.now()-wantedActionAt>5000&&!entryDialog?.open;}, get curbClaimReady(){return !!own&&!leaveUntil;}, get citywide(){return citywide;}, get layoutV(){return fightLayout?.v??null;}, get streetPose(){return citywide?own?.[5]:undefined;}, leave,
    kitEvent(m){
      if(!enabled||!own||!Number.isInteger(m.rounds)||m.rounds<0||m.rounds>PULSE.capacity||
         !Number.isInteger(m.reserve)||m.reserve<0||m.reserve>(Number.isFinite(m.armor)?AMMO.reserveMax:PULSE.reserve))return;
      if(Number.isFinite(m.armor)){
        gear={armor:m.armor,armorMax:m.armorMax||ARMOR.plates,armorWorn:m.armorWorn!==false,armorSpare:m.armorSpare|0,nades:m.nades|0,packs:m.packs|0};
        const msg={'armor-fitted':'Armor plate fitted','armor-intact':'Armor plates still intact','armor-empty':'No spare armor plates','armor-worn':'Body armor worn','armor-stowed':'Body armor stowed',
          'armor-broke':'Armor broken!','resupply-resupplied':'Ammo pack used · reserve refilled','resupply-empty':'No ammo packs left','resupply-full':'Reserve ammo already full','nade-thrown':'Grenade out · '+gear.nades+' left'}[m.event];
        if(msg)feedback(msg);
        if(m.event==='armor-broke')armorFlashUntil=performance.now()+900;
        gearWheel?.update();
        if(!kit&&!m.rounds&&!m.reserve)return; // gear-only kit (Pulse sidearm off): keep kit null
      }
      kit=m;
      const l=m.lancer;
      if(l&&Number.isInteger(l.rounds)&&l.rounds>=0&&l.rounds<=LANCER.capacity&&Number.isInteger(l.reserve)&&l.reserve>=0&&l.reserve<=AMMO.reserveMax){
        lancerKit=l;
        if(m.event==='equipped'&&[null,LOANER,PULSE.id,LANCER.id,GRENADE].includes(m.equipped)){setEquipped(m.equipped);feedback((LOANER_CATALOG.find(x=>x.id===equipped)?.label||'Empty hands')+' · equipped');}
      }
      gearWheel?.update();
      if(m.event==='lancer-fired')lancerVisual.fire(performance.now());
      if(m.event==='lancer-reloading')lancerVisual.recharge(performance.now());
      if(m.event==='fired')pulseVisual.fire(performance.now());
      if(m.event==='reloading')pulseVisual.recharge(performance.now());
    },
    nadeEvent(m){if(!enabled)return;gearFx.event(world(),m);if(m.phase==='blast'&&Number.isFinite(m.x))transient.push(crowdThreat('blast',m.x,m.z,performance.now()));},
    shotEvent(m){
      if(!enabled||!Number.isFinite(m?.x)||!Number.isFinite(m?.z))return;
      transient.push(crowdThreat('shot',m.x,m.z,performance.now()));
      const from=m.id===self()?world()?.P?.pos:peers.get(m.id)?.g?.position;
      sharedFx.shot(world(),m,from,performance.now());
    },
    gearState(){return {gear,equipped,selectedVehicle:selectedVehicleSku,previewPending,spawned:spawnedVehicle?.userData?.sku??null,fx:gearFx.state()};},
    correct(m){if(citywide&&own){residentReadyAt=-Infinity;applyPose(m.pos);}},
    canProvoke(npc){
      const p=world()?.P?.pos, agent=npc?.agent;
      return enabled&&onFoot()&&!!p&&(citywide||inContestStreet(p))&&!!agent&&!agent.hidden&&near(p,{x:agent.x,y:agent.y||0,z:agent.z,range:3.2});
    },
    provoke(npc,confirmed){
      if (!this.canProvoke(npc))return false;
      if(confirmed)enter('cross-npc',{npc:npc.id});
      else tell('warn-npc',{npc:npc.id});
      return true;
    },
    dialog(m){
      if(!enabled)return;
      if(m.kind==='outside'&&!m.npc)feedback(citywide?'Stand on a city street to become INFAMOUS.':'INFAMOUS is only available on the open streets.');
      else if(m.kind==='full'&&!m.npc)feedback(citywide?'All patrol slots are full. Try again shortly.':'Every patrol slot is full. Try again when one opens.');
      else if(m.kind==='courier-busy')feedback('Courier already stopped · wait for it to leave.');
      else if(m.kind==='courier-unavailable')feedback('Courier moved on · try again nearby.');
      else window.__npcWantedReply?.(m);
    },
    welcome(next,roam,layout){citywide=next===true&&roam===true;fightLayout=citywide?acceptLayout(layout):null;window.__fightIndex=fightLayout?.index||null;reset(next===true);}, close(){citywide=false;fightLayout=null;window.__fightIndex=null;reset(false);},
    snapshot(rows,wch){if(!enabled)return;wanted.clear(); for(const row of rows||[])wanted.set(row[0],row);syncOwn();
      // Late join / missed events: the room snapshot carries every evading or lost pursuit ({id:[ev,x,z]}).
      for(const id of [...chases.keys()])if(!wanted.has(id))chases.delete(id);
      for(const [id] of wanted){if(id===self())continue;const v=wch?.[id];
        if(Array.isArray(v)&&Number.isInteger(v[0]))chases.set(id,{ev:v[0],seen:Number.isFinite(v[1])&&Number.isFinite(v[2])?{x:v[1],z:v[2]}:null});
        else if(chases.get(id)?.ev)chases.set(id,{ev:EVADE.SEEN,seen:null});}
      residentReadyAt=own&&citywide&&navigator.onLine&&(window.__citySharedResidentEnabled===true||[6,7].includes(window.__cityMovingTraffic?.length))&&Number.isInteger(fightLayout?.v)&&own[6]===fightLayout.v?performance.now():-Infinity;repaint();},
    event(m){
      if(!enabled)return;
      if(m.active&&Number.isInteger(m.ev))chases.set(m.id,{ev:m.ev,seen:m.seen||null});
      else if(m.active&&['strike','heat','resident-confront','blast'].includes(m.why)&&chases.has(m.id))chases.set(m.id,{ev:EVADE.SEEN,seen:null});
      else if(!m.active)chases.delete(m.id);
      if(m.id===self())pursuitEvent(m);
      else if(m.active&&['strike','blast','pulse'].includes(m.why))sharedFx.hitTag(peers.get(m.id)?.tag);
      sharedFeed(m);
      if(m.id!==self()&&lastShot&&m.id===lastShot.id&&performance.now()-lastShot.at<2500&&(m.why==='strike'||m.active===false&&m.down==='wasted')){hudFx.hitMarker(m.active===false);lastShot=null;}
      if(m.active)wanted.set(m.id,[m.id,m.health,m.shield,m.until,m.heat,m.pos,null,m.equipped===LANCER.id?LANCER.id:null]); else wanted.delete(m.id);
      if(m.id!==self()&&m.equipped===LANCER.id)lancerVisual.remoteCue(m.id,m.why,performance.now());
      syncOwn(m.active?undefined:m.id===self()?m.pos:undefined); repaint();
      if(m.id===self()&&m.why==='provocation')window.__npcWantedReply?.({kind:'joined'});
      if(m.id===self()&&!['gear-equipped','lancer-fired','lancer-reloading','evading'].includes(m.why))feedback(({evaded:'Lost the patrol · lay low or cause trouble',spotted:'Spotted · patrol back on your tail','street-start':'Wanted · patrol dispatched',challenge:'Wanted · patrol dispatched',theft:'Wanted · vehicle reported stolen',assault:'Wanted · assault reported · patrol dispatched',provocation:'Wanted · citizen called the patrol','resident-confront':'Citizen reported confrontation · patrol alerted','courier-stop':'Courier stopping · roadside exchange only',strike:'A rival hit you',heat:'Heat rising · patrol closing in',boundary:'You left the contest area · PvP off',movement:'Position changed · PvP off',pulse:'Patrol pulse hit you',caught:'Patrol ended · you are passive',clear:'Patrol cleared · you are passive',leave:'You stood down · PvP off'})[m.why]||'');
    },
    update
  };
}
