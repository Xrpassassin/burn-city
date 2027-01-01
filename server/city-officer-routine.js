'use strict';
// A municipal civic steward's independent needs and checked beat coverage.
// One actor, two existing duty endpoints, no pursuit, combat, player identity
// or new geography. Recent accepted civic reports affect later ordinary duty,
// not the already-existing scripted incident acknowledgement/visit.
const {npcProfile}=require('../client/js/npc-life-core.mjs');
const PROFILE=npcProfile('rowan-hale',{name:'Officer Rowan Hale',role:'officer',personality:'Calm, patient civic steward; checks the plaza, then takes a quiet break.'});
const PACE=Math.min(1.15,PROFILE.pace),REPORT_MS=45000,HOLD_MS=4000;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function createOfficerRoutine(route,now){
  return {route,profile:PROFILE,progress:0,goal:0,reason:'civic-watch',last:now,yaw:0,fatigue:0,
    visited:[now,now],decideAt:now+HOLD_MS,lastSeq:0,report:null};
}
function point(a){const r=a.route;return {x:r.x0+(r.x1-r.x0)*a.progress,z:r.z0+(r.z1-r.z0)*a.progress};}
function normalGoal(a,t){
  const current=a.progress<.5?0:1;
  if(a.fatigue>.48)return {goal:current,reason:'rest-need'};
  const priority=i=>Math.min(20,Math.max(0,(t-a.visited[i])/1000))+(i===0?1:0)-2*a.fatigue*Math.abs(i-a.progress);
  return {goal:priority(1)>priority(0)?1:0,reason:'civic-watch'};
}
function choose(a,t){
  if(a.report&&t>=a.report.until)a.report=null;
  if(a.goal!==null&&a.progress===a.goal)a.visited[a.goal]=t;
  const ordinary=normalGoal(a,t);
  // A report is one bounded follow-up on the same existing beat. No
  // recurring dispatch loop. A fatigued steward finishes a short break
  // first, then may choose the reported side if the evidence remains fresh.
  const report=a.report;
  const follow=report&&!report.completed&&a.fatigue<=.7;
  a.goal=follow?report.goal:ordinary.goal;
  a.reason=follow?'civic-followup':ordinary.reason;
  a.causeSeq=follow?report.seq:null;
  a.decideAt=t+HOLD_MS;
}
function recordOfficerReport(a,seq,target,t){
  if(!a||!Number.isSafeInteger(seq)||seq<=a.lastSeq||t!==a.last||!['dex','calloway'].includes(target))return false;
  a.lastSeq=seq;a.report={seq,goal:target==='dex'?1:0,until:t+REPORT_MS,completed:false};
  a.goal=null;a.decideAt=t;return true;
}
function stepOfficerRoutine(a,t,paused=false,valid=true){
  const frame=()=>({...point(a),yaw:a.yaw,moving:paused||!valid?0:Number(a.goal!==null&&a.progress!==a.goal),goal:a.goal,reason:a.reason,causeSeq:a.causeSeq});
  if(!Number.isFinite(t)||t<a.last)return frame();
  const dt=clamp((t-a.last)/1000,0,.5);a.last=t;
  if(paused||!valid)return frame();
  // A long dormant/invalid interval cannot trigger a stale report choice.
  if(a.report&&t>=a.report.until){a.report=null;if(a.reason==='civic-followup'){a.goal=null;a.causeSeq=null;}}
  if(a.goal===null||(a.progress===a.goal&&t>=a.decideAt))choose(a,t);
  const d=a.goal-a.progress,len=Math.hypot(a.route.x1-a.route.x0,a.route.z1-a.route.z0);
  const step=Math.min(Math.abs(d),dt*PACE/len);
  if(step>0){
    a.progress=step>=Math.abs(d)?a.goal:a.progress+Math.sign(d)*step;
    a.yaw=Math.atan2((a.route.x1-a.route.x0)*Math.sign(d),(a.route.z1-a.route.z0)*Math.sign(d));
    a.fatigue=clamp(a.fatigue+.24*dt,0,1);
    if(a.progress===a.goal){a.visited[a.goal]=t;a.decideAt=t+HOLD_MS;}
  }else {a.fatigue=clamp(a.fatigue-.06*dt,0,1);}
  // Mark actual completed arrival/hold only; a blocked or paused lane never
  // earns a visit. Coverage timestamp remains a coarse bounded two-slot state.
  if(a.progress===a.goal&&a.reason==='civic-followup'&&a.report?.seq===a.causeSeq){
    if(!a.report.completed){a.report.completed=true;a.visited[a.goal]=t;a.decideAt=t+HOLD_MS;}
  }
  return frame();
}
module.exports={createOfficerRoutine,stepOfficerRoutine,recordOfficerReport,REPORT_MS,HOLD_MS};
