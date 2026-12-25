'use strict';
// Optional authoritative room schedule for the approved Morgan/Rowan plaza visit.
// The two established resident IDs share only checked and separated lanes.
// Canonical schedule, bounded native-layout legs, no player state or payments.
const {npcProfile,createNpcMind,learnNpc,chooseNpcPlace}=require('../client/js/npc-life-core.mjs');
const {checkedRoute}=require('./city-residents');
const {SHARED_SOCIAL_ROUTES:ROUTES,socialRouteOffAsphalt}=require('../client/js/citizens-core.mjs');
const {ensure}=require('./city-blockers');
function checkedSocialRoute(route,options={}){
  return checkedRoute({route,...options})&&socialRouteOffAsphalt(route,ensure().full.streets);
}
const localMinute=at=>((at/60000-420)%1440+1440)%1440; // Arizona time has no DST.
function scheduleStage(profile,minute){
  const t=((minute-profile.wake)%1440+1440)%1440;
  return t<75?'breakfast':t<540+profile.shift?'work':t<720+profile.shift?'errands':t<960?'social':'rest';
}
const round=v=>Math.round(v*10)/10;
const MEETING='plaza-meeting',QUIET='plaza-quiet';
const socialChoices=(a,other,closed=false)=>[
  {id:MEETING,x:a.route.x1,z:a.route.z1,friendship:a.mind.relationships.get(other.route.id)||0,closed},
  {id:QUIET,x:a.route.x0,z:a.route.z0}
];
// Same compact NPC brain used by local residents, but evidence and choice
// here belong to this authoritative room and its real paired encounter.
function chooseSocialGoal(actor,partner,meetingUnavailable=false){
  return chooseNpcPlace(actor.mind,socialChoices(actor,partner,meetingUnavailable),'social')?.id||QUIET;
}
function makeSocialVisit({now=Date.now(),minute=localMinute,check=route=>checkedSocialRoute(route),decisions=false}={}){
  let last=now,layoutVersion,valid=false,revision=0,signature='',rows=[];
  const actors=ROUTES.map(route=>{const profile=npcProfile(route.id);return {route,profile,mind:decisions?createNpcMind(profile):null,progress:0,goal:0,yaw:0};});
  let lastIncidentSeq=0,deferred=null,meetingRecorded=false,currentStages=[];
  const position=a=>({x:a.route.x0+(a.route.x1-a.route.x0)*a.progress,y:0,z:a.route.z0+(a.route.z1-a.route.z0)*a.progress});
  // Called solely after the existing civic bridge accepted a real resident
  // confrontation. No client request, actor identity, or player pose stored.
  function considerIncident(seq,source,at,blocked){
    if(!decisions||!valid||!Number.isSafeInteger(seq)||seq<=lastIncidentSeq||at!==last||!Array.isArray(source)||
       !['dex','calloway'].includes(source[0])||source[7]!=='startled'||![source[1],source[2],source[3]].every(Number.isFinite)||
       source[2]!==0||typeof blocked!=='function')return null;
    lastIncidentSeq=seq; // even an irrelevant accepted event cannot be replayed later
    if(deferred||!currentStages.every(s=>s==='social')||currentStages.length!==2)return null;
    const incident={x:source[1],y:0,z:source[3]};
    const witnesses=actors.map(a=>({a,pos:position(a)})).map(o=>({...o,distance:Math.hypot(o.pos.x-incident.x,o.pos.z-incident.z)}))
      .filter(o=>o.distance<=4+8*o.a.profile.curiosity&&!blocked(o.pos,incident)).sort((a,b)=>a.distance-b.distance);
    if(!witnesses.length)return null;
    // Nearest eligible resident makes the first independent decision using
    // actual observed disturbance and any real previous shared meetings.
    const a=witnesses[0].a,b=actors.find(q=>q!==a);
    learnNpc(a.mind,'danger',MEETING,at); // no blame assigned to the distressed resident
    const choice=chooseSocialGoal(a,b);
    if(choice===MEETING)return {seq,initiator:a.route.id,choice:'continue',reason:'social-utility'};
    // The other resident's next choice changes because their actual planned
    // meeting partner has withdrawn. No orphan conversation or rerouting.
    const partnerChoice=chooseSocialGoal(b,a,true);
    if(partnerChoice!==QUIET)return null;
    deferred={seq,initiator:a.route.id,source:source[0],until:at+Math.round((8+4*a.profile.patience)*1000)};
    return {...deferred,choice:'defer',reason:'nearby-disturbance'};
  }
  // Called at the actual room tick; do not run ahead of the authoritative clock.
  function tick(at,version){
    if(!Number.isFinite(at)||at<last)return snapshot();
    const t=Math.max(last,at),dt=Math.min(.5,(t-last)/1000);last=t;
    if(version!==layoutVersion||layoutVersion===undefined){layoutVersion=version;try{valid=actors.every(a=>check(a.route));}catch{valid=false;}}
    if(!valid){
      if(rows.length){rows=[];revision++;signature='';}
      for(const a of actors){a.progress=0;a.goal=0;a.yaw=0;}
      deferred=null;meetingRecorded=false;currentStages=[];
      return snapshot();
    }
    const m=minute(t);if(!Number.isFinite(m)){currentStages=[];deferred=null;if(rows.length){rows=[];revision++;signature='';}return snapshot();}
    const stages=actors.map(a=>scheduleStage(a.profile,m));currentStages=stages;
    const scheduledSocial=stages.every(s=>s==='social');
    if(deferred&&(!scheduledSocial||t>=deferred.until))deferred=null;
    const social=scheduledSocial&&!deferred;
    const wasMeeting=actors.every(a=>a.progress===1)&&!social;
    for(let i=0;i<actors.length;i++){
      const a=actors[i],stage=stages[i],r=a.route,dx=r.x1-r.x0,dz=r.z1-r.z0,len=Math.hypot(dx,dz);
      // Both actual social schedules must overlap. Outside the overlap, use
      // the small existing plaza lanes; their labels report schedule, not a
      // claim to have reached a separate home/shop/workplace.
      if(deferred)a.goal=0;
      else if(social)a.goal=1;
      else if(wasMeeting||stage==='rest'||stage==='breakfast')a.goal=0;
      else if(a.progress===a.goal)a.goal=a.goal===0?1:0;
      const delta=a.goal-a.progress,step=Math.min(Math.abs(delta),dt*a.profile.pace/len);
      const before=a.progress;
      if(step>=Math.abs(delta))a.progress=a.goal;
      else a.progress+=Math.sign(delta)*step;
      a.moving=a.progress!==before;
      if(a.moving)a.yaw=Math.atan2(dx*Math.sign(delta),dz*Math.sign(delta));
    }
    const meeting=social&&actors.every(a=>a.progress===1);
    if(meeting){actors[0].yaw=Math.PI/2;actors[1].yaw=-Math.PI/2;for(const a of actors)a.moving=false;}
    if(decisions&&meeting&&!meetingRecorded){
      // Real simultaneous held encounter is the only social-memory input.
      for(const a of actors)learnNpc(a.mind,'social',MEETING,t,actors.find(q=>q!==a).route.id);
    }
    meetingRecorded=meeting;
    const next=actors.map((a,i)=>{
      const r=a.route,k=a.progress;
      const phase=deferred?'defer':meeting?'meeting':social?'approach':a.moving?'walking':'idle';
      return [r.id,round(r.x0+(r.x1-r.x0)*k),0,round(r.z0+(r.z1-r.z0)*k),a.yaw,a.moving?1:0,stages[i],phase,
        ...(deferred?[deferred.seq,deferred.initiator,r.id===deferred.initiator?'nearby-disturbance':'partner-deferred']:[])];
    });
    const key=JSON.stringify(next);
    if(key!==signature){signature=key;revision++;rows=next;}
    return snapshot();
  }
  function snapshot(){return {revision,rows:rows.map(r=>r.slice())};}
  return {tick,snapshot,considerIncident};
}
module.exports={ROUTES,checkedSocialRoute,localMinute,scheduleStage,makeSocialVisit,chooseSocialGoal};
