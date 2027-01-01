// Individual City routines layered on the existing instanced/rigged citizen renderer.
import { npcHash, npcRoutine, chooseNpcPlace } from './npc-life-core.mjs';
import { npcLife, npcObserve, cityNpcMinutes, cityNpcNavigation, walkNpc } from './npc-life.mjs';
import { createCitizenSpace, sidewalkPoint } from './citizens-space.mjs';
import { evaluateWitness, createRumor, addRumorToNpc, propagateRumor, npcCourage } from './npc-psychology-core.mjs';

export function createCitizenLives(c,L) {
  const nav=cityNpcNavigation(), space=createCitizenSpace(nav);
  let all = [], perceiveAt = 0, friendsAt = new Map(), venueLoad = new Map();
  const choices=()=>[...(L.shops||[]).map(s=>({id:'shop:'+s.id,x:s.door.x-Math.sin(s.yaw)*2.2,z:s.door.z-Math.cos(s.yaw)*2.2,closed:s.closed||s.afterHours})),...['police','fire','ems'].flatMap(id=>L[id]?.door?[{id,...L[id].door}]:[])];

  function attach(a,id,meta) {
    a.mind=npcLife(id,meta);if(!a.mind)return false;
    const profile=a.mind.profile, streets=c.streets||[];
    const street=streets[profile.seed%Math.max(1,streets.length)];
    const base=L.spawn||{x:0,z:52}, t=.13+(npcHash(id+':home')%740)/1000, side=(profile.seed&1)?1:-1;
    const point=(offset,otherSide=side)=>street?sidewalkPoint(street,Math.max(.06,Math.min(.94,t+offset)),otherSide):
      {x:base.x+Math.cos((t+offset)*Math.PI*2)*11,z:base.z+Math.sin((t+offset)*Math.PI*2)*11};
    const home=space.take(id,point(0),profile.seed,12,'home')||space.take(id,base,profile.seed,25,'home');
    if(!home){a.mind=null;return false;}
    const dir=profile.seed&2?1:-1;
    a.home={id:'home:'+id,...home};
    a.lifePlaces=[{id:'local:work',...point(dir*.18,-side)}, {id:'local:trail',...point(-dir*.23)}, {id:'local:homewalk',...point(-dir*.08,-side)}]
      .flatMap(p=>{const stand=nav.stand(p,profile.seed,4);return stand?[{...p,...stand}]:[];});
    const initial=a.n?space.take(id,a.n,profile.seed,10)||home:home;
    a.n={x:initial.x,z:initial.z,yaw:0};a.x=initial.x;a.z=initial.z;a.hidden=false;
    a.pace=.9+(profile.pace-.95)*.35;a.habit=profile.habit;a.curious=profile.curiosity;
    a.lifeThink=null;a.lifeTarget=null;a.lifeAnchor=null;a.lifeStage='';a.lifeState='At home';a.lifeRetryAt=0;
    return true;
  }
  function targetFor(a, where, now) {
    if (!where) return;
    const id=a.mind.profile.id, seed=a.mind.profile.seed;
    const atHome=where.id===a.home.id;
    const spot=space.take(id,where,seed,atHome?0:10);
    if(!spot){a.lifeRetryAt=now+600;return;}
    a.lifeRetryAt=0;
    a.lifeAnchor={id:where.id,x:where.x,z:where.z};
    a.lifeTarget={...where,...spot};a.arrived=false;a.destination=null;
    a.checkpoint=null;a.progressAt=now;
  }
  function tick(a,dt,now,authored=null,minutes=cityNpcMinutes()) {
    if(!a.mind)return;
    const blocked=!!a.navigation&&['blocked','unreachable'].includes(a.navigation.status);
    if(blocked)npcObserve(a.mind,'blocked',a.lifeTarget?.id||'spawn');
    if(authored){
      const rest=authored.id==='spawn'&&/home|base|night/i.test(authored.activity||'');
      const next=rest?{...authored,...a.home}:authored;
      if(now>=a.lifeRetryAt&&(!a.lifeAnchor || a.lifeAnchor.id!==next.id || Math.hypot(a.lifeAnchor.x-next.x,a.lifeAnchor.z-next.z)>.15))targetFor(a,next,now);
      if(a.lifeTarget&&a.lifeAnchor?.id===next.id)a.lifeTarget.activity=next.activity;
    } else {
      if(a.lifeThink===null)a.lifeThink=now+(a.mind.profile.seed%4000);
      if(now>=a.lifeThink){
        a.lifeThink=now+5000+(a.mind.profile.seed%3000);
        const known=[...a.lifePlaces,...choices()].map(p=>({...p,crowding:venueLoad.get(p.id)||0,friendship:[...a.mind.relationships].reduce((n,[id,bond])=>n+(bond>0&&friendsAt.get(p.id)?.has(id)?bond:0),0)}));
        const next=npcRoutine(a.mind,minutes,known,a.home);
        const closed=known.some(p=>p.id===a.lifeAnchor?.id&&p.closed);
        const danger=a.lifeAvoid===a.lifeAnchor?.id;
        if(next&&(next.stage!==a.lifeStage||!a.lifeTarget||blocked||closed||danger)){
          a.lifeStage=next.stage;
          const avoid=blocked||closed||danger?a.lifeAnchor?.id:null;
          a.lifeAvoid=null;
          const first=avoid===next.id?null:next;
          const alternate=chooseNpcPlace(a.mind,known.filter(p=>p.id!==avoid&&p.id!==first?.id),'detour');
          const previous=a.lifeTarget;
          if(first)targetFor(a,first,now);
          if(a.lifeTarget===previous&&alternate)targetFor(a,{...alternate,stage:next.stage,activity:'Taking a different route'},now);
          if(a.lifeTarget===previous&&(!a.lifeTarget||blocked))targetFor(a,{...a.home,stage:next.stage,activity:'Taking a break at home'},now);
        }
      }
    }
    const target=a.lifeTarget;if(!target)return;
    a.lifeState=target.activity||target.stage||'On the way';
    const p=walkNpc(a,target,dt,a.mind.profile.pace,now);
    a.n.x=p.x;a.n.z=p.z;a.n.yaw=p.yaw;
    if(p.status==='arrived'&&Math.hypot(a.x-p.x,a.z-p.z)<.4&&!a.arrived){
      a.arrived=true;npcObserve(a.mind,target.stage==='work'?'work':'visit',target.id||'spawn');
    }
  }
  function perceive(agents,now) {
    all=agents;if(now<perceiveAt)return;perceiveAt=now+1200;friendsAt=new Map();venueLoad=new Map();
    const grid=new Map(),key=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    for(const a of all){if(!a.mind||a.hidden||a.sharedSocial)continue;const k=key(a.x,a.z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(a);if(a.lifeTarget&&!a.lifeTarget.id.startsWith('local:')&&!a.lifeTarget.id.startsWith('home:'))venueLoad.set(a.lifeTarget.id,(venueLoad.get(a.lifeTarget.id)||0)+1);if(a.arrived&&a.lifeTarget){if(!friendsAt.has(a.lifeTarget.id))friendsAt.set(a.lifeTarget.id,new Set());friendsAt.get(a.lifeTarget.id).add(a.mind.profile.id);}}
    const wallNow=Date.now();
    const rawLocal=globalThis.window?.__npcPsychIncidents||[];
    const localIncidents=rawLocal.filter(ev=>ev&&wallNow-(ev.at||0)<90000);
    if(globalThis.window?.__npcPsychIncidents&&localIncidents.length!==rawLocal.length)globalThis.window.__npcPsychIncidents=localIncidents;
    const incidents=[...(globalThis.window?.__cityEvents?.active||[]),...localIncidents];
    for(const a of all){if(!a.mind||a.hidden||a.sharedSocial)continue;
      let witnessed = false;
      const courage=npcCourage(a.mind.profile);
      const playerRel=a.mind.relationships?.get('local-player')||0;
      for(const event of incidents)if(['crime','fire'].includes(event.type)&&Math.hypot(a.x-event.x,a.z-event.z)<18){
        const w=evaluateWitness({observer:{x:a.x,z:a.z,yaw:a.n?.yaw},incident:event,courage,relationship:playerRel});
        if(!w.saw)continue;
        witnessed = true;
        const place=event.place||a.lifeTarget?.id||a.place||'spawn';
        if(w.decision!=='stay_quiet'){
          const rumor=createRumor({id:event.id||(event.type+':'+Math.round(event.x/4)+','+Math.round(event.z/4)),summary:event.label||(event.type==='fire'?'a fire near '+place:'trouble over by '+place),sourceName:a.mind.profile.name,place,at:wallNow,hops:0});
          if(rumor)addRumorToNpc(a,rumor,wallNow);
        }
        if(w.decision==='flee'||w.decision==='report'||w.decision==='confront'){
          if(npcObserve(a.mind,'danger',a.lifeTarget?.id||a.place||'spawn')){a.lifeThink=0;a.lifeAvoid=a.lifeAnchor?.id||null;}
        }
      }
      if(witnessed || a.still<1)continue;
      const gx=Math.floor(a.x/4),gz=Math.floor(a.z/4);
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const b of grid.get((gx+dx)+','+(gz+dz))||[]){
        if(a===b||b.still<1||Math.hypot(a.x-b.x,a.z-b.z)>2.6)continue;
        if(npcObserve(a.mind,'social',a.lifeTarget?.id||a.place||'spawn',b.mind.profile.id)){
          a.socialFocus=b;a.socialUntil=now+6000;
          propagateRumor(a,b,{now:wallNow})||propagateRumor(b,a,{now:wallNow});
        }
      }
    }
  }
  return {attach,tick,choices,perceive};
}
