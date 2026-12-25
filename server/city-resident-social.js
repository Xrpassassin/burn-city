'use strict';
// Optional authoritative room schedule for the approved Morgan/Rowan plaza visit.
// The two established resident IDs share only checked and separated lanes.
// Canonical schedule, bounded native-layout legs, no player state or payments.
const {npcProfile}=require('../client/js/npc-life-core.mjs');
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
function makeSocialVisit({now=Date.now(),minute=localMinute,check=route=>checkedSocialRoute(route)}={}){
  let last=now,layoutVersion,valid=false,revision=0,signature='',rows=[];
  const actors=ROUTES.map(route=>({route,profile:npcProfile(route.id),progress:0,goal:0,yaw:0}));
  // Called at the actual room tick; do not run ahead of the authoritative clock.
  function tick(at,version){
    if(!Number.isFinite(at)||at<last)return snapshot();
    const t=Math.max(last,at),dt=Math.min(.5,(t-last)/1000);last=t;
    if(version!==layoutVersion||layoutVersion===undefined){layoutVersion=version;try{valid=actors.every(a=>check(a.route));}catch{valid=false;}}
    if(!valid){
      if(rows.length){rows=[];revision++;signature='';}
      for(const a of actors){a.progress=0;a.goal=0;a.yaw=0;}
      return snapshot();
    }
    const m=minute(t);if(!Number.isFinite(m)){if(rows.length){rows=[];revision++;signature='';}return snapshot();}
    const stages=actors.map(a=>scheduleStage(a.profile,m));
    const social=stages.every(s=>s==='social');
    const wasMeeting=actors.every(a=>a.progress===1)&&!social;
    for(let i=0;i<actors.length;i++){
      const a=actors[i],stage=stages[i],r=a.route,dx=r.x1-r.x0,dz=r.z1-r.z0,len=Math.hypot(dx,dz);
      // Both actual social schedules must overlap. Outside the overlap, use
      // the small existing plaza lanes; their labels report schedule, not a
      // claim to have reached a separate home/shop/workplace.
      if(social)a.goal=1;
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
    const next=actors.map((a,i)=>{
      const r=a.route,k=a.progress;
      const phase=meeting?'meeting':social?'approach':a.moving?'walking':'idle';
      return [r.id,round(r.x0+(r.x1-r.x0)*k),0,round(r.z0+(r.z1-r.z0)*k),a.yaw,a.moving?1:0,stages[i],phase];
    });
    const key=JSON.stringify(next);
    if(key!==signature){signature=key;revision++;rows=next;}
    return snapshot();
  }
  function snapshot(){return {revision,rows:rows.map(r=>r.slice())};}
  return {tick,snapshot};
}
module.exports={ROUTES,checkedSocialRoute,localMinute,scheduleStage,makeSocialVisit};
