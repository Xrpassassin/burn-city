import * as THREE from 'three';
import { buildPlayerWalker } from './walker.js';
import { makeCityGearWheel } from './city-gear-wheel.mjs';
import { POST, HEALTH, SHIELD, MAX_HEAT, PERIMETER } from './city-wanted-rules.mjs';

const LOANER = 'marshal-baton';
const LOANER_CATALOG = Object.freeze([{id:LOANER,label:'Practice baton'}]);

export function makeCityWanted({ world, peers, send, self }) {
  let enabled=false, panel, post, patrol, css, armed=false, own, eventText='', eventUntil=0;
  let gearWheel, equipped=null;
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
    return w?.getMode() === 'explore' && !w.isTour?.() && !window.__fleetShip?.() && !window.__boat?.active && !window.__jetThrust;
  };
  function closest() {
    let dist=4.8, result=null;
    const me=world()?.P?.pos;
    if(!me)return null;
    for(const [id] of wanted) {
      if(id===self())continue;
      const p=peers.get(id);
      if(!p||p.md!=='w'||Math.abs(me.y-p.ty)>2.9||Math.hypot(p.tx-POST.x,p.tz-POST.z)>PERIMETER)continue;
      const d=Math.hypot(me.x-p.tx,me.z-p.tz);
      if(d<dist){dist=d;result=id;}
    }
    return result;
  }
  const tell=(op, data={}) => send({t:'wanted',op,...data});
  function leave(){tell('leave');}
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
    const strike=make('button','Challenge nearby rival');
    const gear=make('button','Gear'); gear.title='Open gear wheel (hold G)';
    const drop=make('button','Stand down');
    for(const b of [start,strike,drop,gear])b.type='button';
    start.onclick=()=>{
      const p=world()?.P?.pos;
      if(!p||!safe()||Math.hypot(p.x-POST.x,p.z-POST.z)>POST.range-0.2)return;
      if(!armed){armed=true;feedback('Marshal Vale: “Defy me to enter the plaza contest. Walk out to stand down.”');return;}
      armed=false; tell('challenge',{npc:POST.id});
    };
    strike.onclick=()=>{const target=closest();if(safe()&&own&&equipped===LOANER&&target!==null)tell('strike',{target});};
    drop.onclick=leave;
    panel.append(mark,status,heatReadout,gauges,start,gear,strike,drop);
    gearWheel=makeCityGearWheel({catalog:LOANER_CATALOG,owned:()=>own?[LOANER]:[],selection:()=>equipped,
      equip:id=>{equipped=id;},isActive:()=>!!(enabled&&own&&safe()),opener:gear});
    panel.parts={mark,letters,status,heatReadout,gauges,hp,shield,start,strike,drop,gear};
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
    const near=!!p&&safe()&&Math.hypot(p.x-POST.x,p.z-POST.z)<POST.range-0.3;
    const local=own&&safe();
    if(!near)armed=false;
    if(!panel&&(near||local))mount();
    if(patrol||near||wanted.size)loadProps();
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
    panel.hidden=!(near||local||(safe()&&now<eventUntil));
    if(panel.hidden)return;
    const {mark,letters,status,heatReadout,gauges,hp,shield,start,strike,drop,gear}=panel.parts;
    const text=now<eventUntil?eventText:local?'Wanted · patrol pursuing':'Plaza contest · passive players are safe';
    if(status.textContent!==text)status.textContent=text;
    const heat=local?clampHeat(own[4]):0;
    if(mark.dataset.heat!==String(heat)){
      mark.dataset.heat=String(heat);
      letters.forEach((el,i)=>{el.classList.toggle('bc-infamous-lit',i<[0,3,5,8][heat]);});
    }
    heatReadout.hidden=!local;
    if(local)paintHeat(heatReadout,heat,true);
    gauges.hidden=!local; start.hidden=!!local||!near; strike.hidden=!local; drop.hidden=!local; gear.hidden=!local;
    if(local){ hp.value=own[1];shield.value=own[2];strike.disabled=equipped!==LOANER||closest()===null; }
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
    own=null; equipped=null; gearWheel?.update(); armed=false; wanted.clear(); repaint();
    if(panel)panel.hidden=true;
    if(post)post.visible=false;
    if(patrol)patrol.count=0;
  }
  function syncOwn() {
    const next=wanted.get(self());
    if(!next)equipped=null;
    else if(!own)equipped=LOANER;
    own=next;
    gearWheel?.update();
  }
  return {
    welcome:next=>reset(next===true), close:()=>reset(false),
    snapshot(rows){if(!enabled)return;wanted.clear(); for(const row of rows||[])wanted.set(row[0],row);syncOwn();repaint();},
    event(m){
      if(!enabled)return;
      if(m.active)wanted.set(m.id,[m.id,m.health,m.shield,m.until,m.heat]); else wanted.delete(m.id);
      syncOwn(); repaint();
      if(m.id===self())feedback(({challenge:'Wanted · patrol dispatched',theft:'Wanted · vehicle reported stolen',strike:'A rival hit you',heat:'Heat rising · patrol closing in',boundary:'You left the contest area · PvP off',movement:'Position changed · PvP off',pulse:'Patrol pulse hit you',caught:'Patrol ended · you are passive',clear:'Patrol cleared · you are passive',leave:'You stood down · PvP off'})[m.why]||'');
    },
    update
  };
}
