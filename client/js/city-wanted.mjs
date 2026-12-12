import * as THREE from 'three';
import { buildPlayerWalker } from './walker.js';
import { makeCityGearWheel } from './city-gear-wheel.mjs';
import { POST, PARKED_CAR, HEALTH, SHIELD, MAX_HEAT, DECK, COVER, moveContest } from './city-wanted-rules.mjs';

const LOANER = 'marshal-baton';
const LOANER_CATALOG = Object.freeze([{id:LOANER,label:'Practice baton'}]);

export function makeCityWanted({ world, peers, send, self }) {
  let enabled=false, panel, post, patrol, css, armed=false, own, eventText='', eventUntil=0;
  let gearWheel, equipped=null, deck, predicted, returnTo, intentAt=0, parkedCar, carArmed=false;
  const wanted=new Map();
  const point=new THREE.Vector3();
  function make(tag,text,cls) {
    const e=document.createElement(tag); if(text)e.textContent=text; if(cls)e.className=cls; return e;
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
  function closest() {
    let dist=4.8, result=null;
    const me=world()?.P?.pos;
    if(!me)return null;
    for(const [id] of wanted) {
      if(id===self())continue;
      const p=peers.get(id);
      if(!p||p.md!=='w'||Math.abs(me.y-p.ty)>2.9)continue;
      const d=Math.hypot(me.x-p.tx,me.z-p.tz);
      if(d<dist){dist=d;result=id;}
    }
    return result;
  }
  const tell=(op, data={}) => send({t:'wanted',op,...data});
  function leave(){tell('leave');}
  function applyPose(pos){
    const w=world();if(!w?.P?.pos||!pos)return;
    w.P.pos.set(pos.x,pos.y,pos.z);w.P.vel?.set(0,0,0);w.P.onGround=true;
  }
  function drive(dt,x,z){
    if(!own)return false;
    const now=performance.now();
    if(!safe()||!predicted){leave();return true;}
    if(document.querySelector('.bc-gear-wheel[open]'))x=z=0;
    const qx=Math.round(Math.max(-1,Math.min(1,x))*100),qz=Math.round(Math.max(-1,Math.min(1,z))*100);
    if (now-intentAt>=250){
      send({t:'p',wd:[qx,qz]});intentAt=now;
    }
    // Predict only against the same static deck, then reconcile every server snapshot.
    predicted=moveContest(predicted,qx/100,qz/100,dt);
    applyPose(predicted);
    return true;
  }
  function loadDeck(){
    if(deck||!world()?.S)return;
    deck=new THREE.Group();
    deck.name='infamous-contest-deck';
    const add=(x,y,z,w,h,d,color)=>{
      const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.63,metalness:.38}));
      m.position.set(x,y,z);deck.add(m);
    };
    add(DECK.x,DECK.y-.38,DECK.z,DECK.hx*2,.76,DECK.hz*2,0x242c34);
    for(const {x,z,hx,hz,h} of COVER)add(x,DECK.y+h/2,z,2*hx,h,2*hz,0x874c32);
    for(const dir of [-1,1]){
      add(DECK.x,DECK.y+.37,DECK.z+dir*DECK.hz,DECK.hx*2,.74,.2,0x625650);
      add(DECK.x+dir*DECK.hx,DECK.y+.37,DECK.z,.2,.74,DECK.hz*2,0x625650);
    }
    world().S.add(deck);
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
    gauges.append(make('label','Health'),hp,make('label','Shield'),shield);
    const start=make('button','Speak to '+POST.name);
    const car=make('button','Check the parked sedan');
    car.type='button';
    car.onclick=()=>{
      if(!onFoot()||!near(world()?.P?.pos,PARKED_CAR,.2))return;
      if(!carArmed){carArmed=true;feedback('Taking the sedan enters the INFAMOUS deck and enables PvP.');return;}
      carArmed=false; tell('take-parked-car',{car:PARKED_CAR.id});
    };
    const strike=make('button','Attack','bc-wanted-action bc-wanted-strike');
    strike.title='Strike with the practice baton when an opted-in rival is in range';
    const gear=make('button','Gear','bc-wanted-action'); gear.title='Open gear wheel (hold G)';
    const drop=make('button','Stand down','bc-wanted-action');
    for(const b of [start,strike,drop,gear])b.type='button';
    start.onclick=()=>{
      const p=world()?.P?.pos;
      if(!p||!safe()||Math.hypot(p.x-POST.x,p.z-POST.z)>POST.range-0.2)return;
      if(!armed){armed=true;feedback('Marshal Vale: “Defy me to enter the plaza deck. Use Stand down to return to the city.”');return;}
      armed=false; tell('challenge',{npc:POST.id});
    };
    strike.onclick=()=>{const target=closest();if(safe()&&own&&equipped===LOANER&&target!==null)tell('strike',{target});};
    drop.onclick=leave;
    panel.append(mark,status,heatReadout,gauges,start,car,gear,strike,drop);
    gearWheel=makeCityGearWheel({catalog:LOANER_CATALOG,owned:()=>own?[LOANER]:[],selection:()=>equipped,
      equip:id=>{equipped=id;},isActive:()=>!!(enabled&&own&&safe()),opener:gear});
    panel.parts={mark,letters,status,heatReadout,gauges,hp,shield,start,car,strike,drop,gear};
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
    if(!parkedCar&&near(p,carNeighborhood)&&w.S){
      parkedCar=window.__traffic?.makeParkedSedan?.();
      if(parkedCar){
        parkedCar.name='infamous-parked-sedan';
        parkedCar.position.set(PARKED_CAR.x,w.groundAt?.(PARKED_CAR.x,PARKED_CAR.z)||0,PARKED_CAR.z);
        parkedCar.rotation.y=Math.PI/2;w.S.add(parkedCar);
      }
    }
    if(parkedCar)parkedCar.visible=near(p,carNeighborhood);
    const nearby=nearPost||nearCar;
    const local=own&&safe();
    if(!nearPost)armed=false;
    if(!panel&&(nearby||local))mount();
    if(patrol||nearby||wanted.size)loadProps();
    if(nearby||wanted.size)loadDeck();
    if(deck)deck.visible=nearby||wanted.size>0;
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
    if(!panel)return;
    gearWheel?.update();
    panel.hidden=!(nearby||local||(safe()&&now<eventUntil));
    if(panel.dataset.active!==String(!!local))panel.dataset.active=String(!!local);
    if(panel.hidden)return;
    const {mark,letters,status,heatReadout,gauges,hp,shield,start,car,strike,drop,gear}=panel.parts;
    const showFeedback=now<eventUntil&&!!eventText;
    status.classList.toggle('bc-wanted-feedback',showFeedback);
    const text=showFeedback?eventText:local?'Wanted · patrol pursuing':'Plaza contest · passive players are safe';
    if(status.textContent!==text)status.textContent=text;
    const heat=local?clampHeat(own[4]):0;
    if(mark.dataset.heat!==String(heat)){
      mark.dataset.heat=String(heat);
      letters.forEach((el,i)=>{el.classList.toggle('bc-infamous-lit',i<[0,3,5,8][heat]);});
    }
    heatReadout.hidden=!local;
    if(local)paintHeat(heatReadout,heat,true);
    gauges.hidden=!local; start.hidden=!!local||!nearPost; car.hidden=!!local||!nearCar||!parkedCar; strike.hidden=!local; drop.hidden=!local; gear.hidden=!local;
    if(local){ hp.value=own[1];shield.value=own[2];strike.disabled=equipped!==LOANER||closest()===null; }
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
      if(active&&badge)paintHeat(badge,wanted.get(id)[4]);
      if(!active&&badge)badge.remove();
    }
  }
  function reset(next) {
    enabled=next;
    if(next&&!css){css=make('link');css.rel='stylesheet';css.href=new URL('../city-wanted.css',import.meta.url);document.head.append(css);}
    if(own&&returnTo)applyPose(returnTo);
    own=null; predicted=null; returnTo=null; equipped=null; gearWheel?.update(); armed=false; wanted.clear(); repaint();
    if(panel)panel.hidden=true;
    if(post)post.visible=false;
    if(patrol)patrol.count=0;
    if(deck)deck.visible=false;
    if(parkedCar)parkedCar.visible=false;
    carArmed=false;
  }
  function syncOwn(pos){
    const next=wanted.get(self());
    if(!next){
      if (own)applyPose(pos||returnTo);
      equipped=null; predicted=null; returnTo=null;
    }else{
      if(!own){
        const p=world()?.P?.pos;
        returnTo=p&&{x:p.x,y:p.y,z:p.z};
        equipped=LOANER;intentAt=0;
      }
      const center=next[5];
      if(center){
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
    drive, get active(){return !!own;}, leave,
    canProvoke(npc){
      const p=world()?.P?.pos, agent=npc?.agent;
      return enabled&&onFoot()&&!!agent&&!agent.hidden&&near(p,{x:agent.x,y:agent.y||0,z:agent.z,range:3.2});
    },
    provoke(npc,confirmed){
      if (!this.canProvoke(npc))return false;
      tell(confirmed?'cross-npc':'warn-npc',{npc:npc.id});
      return true;
    },
    dialog(m){
      if(!enabled)return;
      if(m.kind==='full'&&!m.npc)feedback('The deck is full. Try again when a seat opens.');
      else window.__npcWantedReply?.(m);
    },
    welcome:next=>reset(next===true), close:()=>reset(false),
    snapshot(rows){if(!enabled)return;wanted.clear(); for(const row of rows||[])wanted.set(row[0],row);syncOwn();repaint();},
    event(m){
      if(!enabled)return;
      if(m.active)wanted.set(m.id,[m.id,m.health,m.shield,m.until,m.heat,m.pos]); else wanted.delete(m.id);
      syncOwn(m.active?undefined:m.id===self()?m.pos:undefined); repaint();
      if(m.id===self()&&m.why==='provocation')window.__npcWantedReply?.({kind:'joined'});
      if(m.id===self())feedback(({challenge:'Wanted · patrol dispatched',theft:'Wanted · vehicle reported stolen',provocation:'Wanted · citizen called the patrol',strike:'A rival hit you',heat:'Heat rising · patrol closing in',boundary:'You left the contest area · PvP off',movement:'Position changed · PvP off',pulse:'Patrol pulse hit you',caught:'Patrol ended · you are passive',clear:'Patrol cleared · you are passive',leave:'You stood down · PvP off'})[m.why]||'');
    },
    update
  };
}
