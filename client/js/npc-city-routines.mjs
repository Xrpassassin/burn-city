// Individual City routines layered on the existing instanced/rigged citizen renderer.
import { npcHash, npcRoutine, chooseNpcPlace } from './npc-life-core.mjs';
import { npcLife, npcObserve, cityNpcNavigation, walkNpc } from './npc-life.mjs';
export function createCitizenLives(c,L) {
  const nav=cityNpcNavigation();
  let all = [], perceiveAt = 0, friendsAt = new Map();
  const choices=()=>[{id:'spawn',...(L.spawn||{x:0,z:52})},...L.shops.map(s=>({id:'shop:'+s.id,x:s.door.x-Math.sin(s.yaw)*2.2,z:s.door.z-Math.cos(s.yaw)*2.2,closed:s.closed||s.afterHours})),...['police','fire','ems'].flatMap(id=>L[id]?.door?[{id,...L[id].door}]:[])];
  function attach(a,id,meta) {
    a.mind=npcLife(id,meta);if(!a.mind)return false;
    const profile=a.mind.profile;
    const streets=c.streets||[];const street=streets[profile.seed%Math.max(1,streets.length)];
    let home=L.spawn||{x:0,z:52};
    if(street){const t=.1+(npcHash(id+':home')%800)/1000;const side=(profile.seed&1)?1:-1;
      if(street.type==='ring'){const angle=t*Math.PI*2;home={x:street.c.x+Math.cos(angle)*(street.r+side*4.2),z:street.c.z+Math.sin(angle)*(street.r+side*4.2)};}
      else{const dx=street.b.x-street.a.x,dz=street.b.z-street.a.z,d=Math.hypot(dx,dz)||1;home={x:street.a.x+dx*t-dz/d*side*4.2,z:street.a.z+dz*t+dx/d*side*4.2};}}
    a.home={id:'home:'+id,...(nav.stand(home,profile.seed)||nav.stand(L.spawn||{x:0,z:52},profile.seed)||home)};
    const initial=nav.stand(a.n||a.home,profile.seed)||a.home;
    a.n={x:initial.x,z:initial.z,yaw:0};a.x=initial.x;a.z=initial.z;a.hidden=false;
    a.pace=.9+(profile.pace-.95)*.35;a.habit=profile.habit;a.curious=profile.curiosity;
    a.lifeThink=0;a.lifeTarget=null;a.lifeState='rest';a.lifeRevision=-1;
    return true;
  }
  function tick(a,dt,now,authored=null) {
    if(!a.mind)return;
    const mins=new Date().getHours()*60+new Date().getMinutes();
    const blocked=!!a.navigation&&['blocked','unreachable'].includes(a.navigation.status);
    if(blocked&&npcObserve(a.mind,'blocked',a.lifeTarget?.id||'spawn')){a.lifeRevision=-1;}
    if(authored){
      if(a.lifeTarget?.id!==authored.id || !a.lifeTarget || Math.hypot(a.lifeTarget.x-authored.x,a.lifeTarget.z-authored.z)>.15){a.lifeTarget=authored;a.arrived=false;a.destination=null;}
    } else if(now>=a.lifeThink||a.lifeRevision!==a.mind.revision){
      a.lifeThink=now+5000+(a.mind.profile.seed%3000);a.lifeRevision=a.mind.revision;
      const known=choices().map(p=>({...p,friendship:[...a.mind.relationships].reduce((n,[id,bond])=>n+(bond>0&&friendsAt.get(p.id)?.has(id)?bond:0),0)}));
      let next=npcRoutine(a.mind,mins,known,a.home);
      if(blocked)next=chooseNpcPlace(a.mind,choices().filter(p=>p.id!==a.lifeTarget?.id),'detour')||next;
      if(next&&a.lifeTarget?.id!==next.id){
        if(next.id!==a.home.id){const angle=(a.mind.profile.seed%360)*Math.PI/180, radius=1.3+(a.mind.profile.seed%24)/10;const spot=nav.stand({x:next.x+Math.cos(angle)*radius,z:next.z+Math.sin(angle)*radius},a.mind.profile.seed);if(spot)next={...next,...spot};}
        a.lifeTarget=next;a.arrived=false;a.destination=null;}
    }
    const target=a.lifeTarget;if(!target)return;
    a.lifeState=target.activity||target.stage||'On the way';
    const p=walkNpc(a,target,dt,a.mind.profile.pace,now);
    a.n.x=p.x;a.n.z=p.z;a.n.yaw=p.yaw;
    if(p.status==='arrived'&&Math.hypot(a.x-p.x,a.z-p.z)<.4&&!a.arrived){a.arrived=true;npcObserve(a.mind,'visit',target.id||'spawn');}
  }
  function perceive(agents,now) {
    all=agents;if(now<perceiveAt)return;perceiveAt=now+1200;friendsAt=new Map();
    const grid=new Map(),key=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    for(const a of all){if(!a.mind||a.hidden)continue;const k=key(a.x,a.z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(a);if(a.arrived&&a.lifeTarget){if(!friendsAt.has(a.lifeTarget.id))friendsAt.set(a.lifeTarget.id,new Set());friendsAt.get(a.lifeTarget.id).add(a.mind.profile.id);}}
    const incidents=globalThis.window?.__cityEvents?.active||[];
    for(const a of all){if(!a.mind||a.hidden)continue;
      let witnessed = false;
      for(const event of incidents)if(['crime','fire'].includes(event.type)&&Math.hypot(a.x-event.x,a.z-event.z)<18){
        witnessed = true;
        if(npcObserve(a.mind,'danger',a.lifeTarget?.id||a.place||'spawn'))a.lifeThink=0;
      }
      if(witnessed || a.still<1)continue;
      const gx=Math.floor(a.x/4),gz=Math.floor(a.z/4);
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const b of grid.get((gx+dx)+','+(gz+dz))||[]){
        if(a===b||b.still<1||Math.hypot(a.x-b.x,a.z-b.z)>2.6)continue;
        if(npcObserve(a.mind,'social',a.lifeTarget?.id||a.place||'spawn',b.mind.profile.id)){a.socialFocus=b;a.socialUntil=now+6000;}
      }
    }
  }
  return {attach,tick,choices,perceive};
}
