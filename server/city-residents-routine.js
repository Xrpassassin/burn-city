'use strict';
// The two existing named plaza lanes are already authoritative. This optional
// AION slice replaces their clock-only ping-pong with individual bounded goals.
// Every destination is one endpoint of that same checked lane, not a fabricated
// home, shop, job, incident, or client-provided destination.
const {npcProfile,createNpcMind,learnNpc}=require('../client/js/npc-life-core.mjs');
const PEOPLE={calloway:require('../client/data/citizens/calloway.json'),dex:require('../client/data/citizens/dex.json')};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const DANGER_MS=45000;
let persistenceWarning=false;
const warn=()=>{if(!persistenceWarning){console.warn('[city-aion] routine memory persistence unavailable');persistenceWarning=true;}};
function createRoutine(route,now,store=null){
  const person=PEOPLE[route.id];
  if(!person)return null;
  const mind=createNpcMind(npcProfile(route.id,person));
  // Restore evidence only. Never restore a coordinate, destination, action,
  // fatigue timer, current reaction, or player-related data from storage.
  let saved=null;
  if(store)try{saved=store.loadRoutine(route.id,now);}catch{warn();}
  const evidence=[...(saved?.episodes||[])];
  if(saved?.danger)evidence.push({kind:'danger',place:route.id+'-plaza-'+saved.danger.index,at:saved.danger.at});
  evidence.sort((a,b)=>a.at-b.at);
  for(const e of evidence)learnNpc(mind,e.kind,e.place,e.at);
  return {route,mind,store,progress:0,goal:null,reason:null,yaw:0,last:now,fatigue:0,stationary:0,
    decideAt:now,danger:saved?.danger||null,lastSeq:saved?.lastSeq||0};
}
function place(a,i){return a.route.id+'-plaza-'+i;}
function nearest(a){return a.progress<.5?0:1;}
function point(a,i){
  const r=a.route;
  return {x:r.x0+(r.x1-r.x0)*i,z:r.z0+(r.z1-r.z0)*i};
}
// Brisk executive prefers the quiet end; the trail mapper prefers surveying
// the other end. Needs and physically completed visits alter these stable
// preferences. Danger is accepted observation memory, never a player claim.
function utility(a,i,t,includeDanger){
  const p=a.mind.profile,m=a.mind.places.get(place(a,i)),distance=Math.abs(i-a.progress);
  const preference=a.route.id==='calloway'?(i===0?1.4:0):(i===1?1.4:0);
  const movement=(Math.min(9,a.stationary)*(.25+.12*p.curiosity)-3.4*a.fatigue)*distance;
  const familiar=.4*(m?.value||0)+Math.min(3,m?.visits||0)*.06*(1-p.curiosity);
  const hazard=includeDanger&&a.danger?.index===i&&t<a.danger.until
    ? (3.5+1.5*(1-p.courage))*((a.danger.until-t)/DANGER_MS) : 0;
  return preference+movement+familiar-hazard;
}
function choose(a,t){
  const ordinary=utility(a,1,t,false)>utility(a,0,t,false)?1:0;
  const goal=utility(a,1,t,true)>utility(a,0,t,true)?1:0;
  const reason=goal!==ordinary?'recent-disturbance':goal===nearest(a)&&a.fatigue>.25?'rest-need':
    goal!==nearest(a)&&a.stationary>3?'route-interest':'role-preference';
  a.goal=goal;a.reason=reason;a.causeSeq=reason==='recent-disturbance'?a.danger.seq:null;
  a.decideAt=t+Math.round(2200+1600*a.mind.profile.patience);
}
// A cautious executive can reconsider immediately during a real accepted
// encounter. The same utility used by later ordinary choices must actually
// change the goal; there is no unconditional flee or client destination.
function chooseRoutineWithdrawal(a,t,seq){
  if(!a||a.route.id!=='calloway'||a.mind.profile.courage>=.4||a.danger?.seq!==seq||
    a.danger.at!==t||a.last!==t||a.goal!==null)return null;
  const ordinary=utility(a,1,t,false)>utility(a,0,t,false)?1:0;
  const goal=utility(a,1,t,true)>utility(a,0,t,true)?1:0;
  if(goal===ordinary||Math.abs(goal-a.progress)<.1)return null;
  a.goal=goal;a.reason='recent-disturbance';a.causeSeq=seq;
  a.yaw=Math.atan2((a.route.x1-a.route.x0)*Math.sign(goal-a.progress),(a.route.z1-a.route.z0)*Math.sign(goal-a.progress));
  a.decideAt=t+Math.round(2200+1600*a.mind.profile.patience);
  return goal;
}
function persist(a,t){
  if(!a.store)return;
  try{
    if(!a.store.saveRoutine({version:1,id:a.route.id,updated:t,lastSeq:a.lastSeq,episodes:a.mind.episodes.filter(e=>e.kind==='visit').map(e=>({...e})),
      danger:a.danger&&a.danger.until>t?{...a.danger}:null}))warn();
  }catch{warn();}
}
function recordRoutineDisturbance(a,seq,t,target=a?.route.id){
  if(!a||!Number.isSafeInteger(seq)||seq<=a.lastSeq||t!==a.last||!Object.hasOwn(PEOPLE,target))return false;
  const index=nearest(a);a.lastSeq=seq;
  learnNpc(a.mind,'danger',place(a,index),t);
  a.danger={index,at:t,until:t+DANGER_MS,seq,target};
  persist(a,t);
  // The resident must finish their real current reaction, then reconsider the
  // goal from that exact physical position instead of resuming a stale plan.
  a.goal=null;a.decideAt=t;
  return true;
}
function stepRoutine(a,t,paused=false,valid=true){
  if(!Number.isFinite(t)||t<a.last)return {...point(a,a.progress),yaw:a.yaw,moving:0,goal:a.goal,reason:a.reason,causeSeq:a.causeSeq};
  const dt=clamp((t-a.last)/1000,0,.5);a.last=t;
  if(!valid||paused)return {...point(a,a.progress),yaw:a.yaw,moving:0,goal:a.goal,reason:a.reason,causeSeq:a.causeSeq};
  const r=a.route,len=Math.hypot(r.x1-r.x0,r.z1-r.z0);
  if(a.goal===null||(a.progress===a.goal&&t>=a.decideAt))choose(a,t);
  const delta=a.goal-a.progress;
  const k=Math.min(Math.abs(delta),dt*a.mind.profile.pace/len);
  if(k>0){
    a.progress=k>=Math.abs(delta)?a.goal:a.progress+Math.sign(delta)*k;
    a.yaw=Math.atan2((r.x1-r.x0)*Math.sign(delta),(r.z1-r.z0)*Math.sign(delta));
    a.stationary=0;a.fatigue=clamp(a.fatigue+dt*.19,0,1);
    if(a.progress===a.goal){
      if(learnNpc(a.mind,'visit',place(a,a.goal),t))persist(a,t);
      a.decideAt=t+Math.round(2200+1600*a.mind.profile.patience);
    }
  }else{
    a.stationary=clamp(a.stationary+dt,0,9);
    a.fatigue=clamp(a.fatigue-dt*.17,0,1);
  }
  return {...point(a,a.progress),yaw:a.yaw,moving:a.progress===a.goal?0:1,goal:a.goal,reason:a.reason,causeSeq:a.causeSeq};
}
module.exports={createRoutine,stepRoutine,recordRoutineDisturbance,chooseRoutineWithdrawal,DANGER_MS};
