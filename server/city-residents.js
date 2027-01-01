'use strict';
// Preview only: two existing residents and an optional municipal beat officer, bounded shared room routes,
// no damage/reward state. Re-use the authoritative city footprint.
const { layout, mapped, cityBlocked, ensure } = require('./city-blockers');
const REACTION_MS=3500, OBSERVE_MS=7000, OBSERVE_RADIUS=16, SUPPORT_MS=7000;
const DUTY_WALK=1.15, DUTY_HOLD_MS=3000, DUTY_CLEARANCE=1.8;
const { isMapped }=require('../client/js/city-layout-core.mjs');
const { SHARED_OFFICER }=require('../client/js/citizens-core.mjs');
const {createRoutine,stepRoutine,recordRoutineDisturbance,chooseRoutineWithdrawal}=require('./city-residents-routine');
const {createOfficerRoutine,stepOfficerRoutine,recordOfficerReport}=require('./city-officer-routine');
const OFFICER_ROUTE=Object.freeze({id:SHARED_OFFICER.id,x0:-3,z0:59,x1:1,z1:59,leg:5000,rest:2000});
const ROUTES=Object.freeze([
  Object.freeze({id:'calloway',x0:-9,z0:54,x1:-6,z1:54,leg:3750,rest:2300}),
  // Dex is a city trekker: north/south on the opposite side of the spawn
  // plaza, with a different walking/rest rhythm, never over Calloway's route.
  Object.freeze({id:'dex',x0:4,z0:54,x1:4,z1:57.5,leg:4200,rest:1700})
]);
const p=(x,z)=>({x,y:0,z});
const lerp=(a,b,k)=>a+(b-a)*k;
function checkedRoute({route=ROUTES[0],map=mapped,blocked=cityBlocked}={}) {
  const {x0,z0,x1,z1}=route,dx=x1-x0,dz=z1-z0,len=Math.hypot(dx,dz);
  if(!len)return false;
  const steps=Math.ceil(len/.25);
  for(let i=0;i<=steps;i++) for(const ox of [-.35,0,.35]) for(const oz of [-.35,0,.35])
    if(!map(p(lerp(x0,x1,i/steps)+ox,lerp(z0,z1,i/steps)+oz)))return false;
  return ![-.35,0,.35].some(d=>blocked(p(x0-d*dz/len,z0+d*dx/len),p(x1-d*dz/len,z1+d*dx/len)));
}
// Existing officer and named-resident plaza routes only. The destination is
// a stand-off beside the recorded incident, never the visitor/player. These
// authored offsets separate the officer's whole corridor from both residents'
// original walk lanes. All footprint checks use the live city layout.
function dutyRoute(source,officer){
  if(!source||!officer||!['dex','calloway'].includes(source[0])||officer[0]!==SHARED_OFFICER.id)return null;
  if(![source[1],source[3],officer[1],officer[3]].every(Number.isFinite)||officer[1]<-3||officer[1]>1||officer[3]!==59)return null;
  if(source[0]==='dex'?(source[1]!==4||source[3]<54||source[3]>57.5):(source[1]<-9||source[1]>-6||source[3]!==54))return null;
  return {x0:officer[1],z0:officer[3],x1:source[0]==='dex'?4-DUTY_CLEARANCE:source[1],z1:source[0]==='dex'?source[3]:54+DUTY_CLEARANCE};
}
function dutyFrame(reaction,t,source,blocked){
  const {route,leg,at,incident}=reaction,elapsed=Math.max(0,t-at),heading=Math.atan2(route.x1-route.x0,route.z1-route.z0);
  if(elapsed<leg)return {phase:'approach',x:lerp(route.x0,route.x1,elapsed/leg),z:lerp(route.z0,route.z1,elapsed/leg),yaw:heading,moving:1};
  if(elapsed<leg+DUTY_HOLD_MS){
    const here=p(route.x1,route.z1),person=source&&p(source[1],source[3]);
    // No retargeting or departure from the fixed route. A nearby current
    // citizen may receive a glance; otherwise check the recorded scene area.
    const look=person&&Math.hypot(person.x-here.x,person.z-here.z)<=3.2&&!blocked(here,person)?person:incident;
    return {phase:'check',x:here.x,z:here.z,yaw:Math.atan2(look.x-here.x,look.z-here.z),moving:0};
  }
  const k=Math.min(1,(elapsed-leg-DUTY_HOLD_MS)/leg);
  return {phase:'return',x:lerp(route.x1,route.x0,k),z:lerp(route.z1,route.z0,k),yaw:Math.atan2(route.x0-route.x1,route.z0-route.z1),moving:1};
}
function makeResidents(mark,{view=layout,map=mapped,blocked=cityBlocked,now=Date.now(),officer=false,social=false,decisions=process.env.CITY_SHARED_RESIDENT_DECISIONS==='1',help=process.env.CITY_SHARED_RESIDENT_HELP==='1',routine=process.env.CITY_SHARED_RESIDENT_ROUTINE==='1',routineStore=null,officerDecisions=process.env.CITY_SHARED_RESIDENT_OFFICER_DECISIONS==='1',withdrawal=process.env.CITY_SHARED_RESIDENT_WITHDRAWAL==='1',economy=null,westCrossing=false,martVisit=false,nwCrossing=false,leaseRows=()=>[],movingRows=()=>null,fullLayout=()=>ensure().full}={}) {
  let version=null,revision=0,t=now,economyWarning=false;
  const westModule=officer&&westCrossing?require('./city-officer-crossing'):null,west=westModule?.makeOfficerCrossing(now,leaseRows);
  const martModule=officer&&martVisit&&economy?require('./city-officer-mart-visit'):null,mart=martModule?.makeOfficerMartVisit(now,leaseRows,{acquisition:typeof economy?.settleMartArrival==='function',storage:typeof economy?.settleMartLockerReturn==='function'});
  // Exclusive observation-only northwest safety beat. It cannot compete
  // with the previous crossing or a paid mart journey, even if misconfigured.
  const nwModule=officer&&nwCrossing&&!westCrossing&&!martVisit?require('./city-officer-nw-crossing'):null,nw=nwModule?.makeOfficerNWCrossing(now,leaseRows,movingRows);
  let westValid=false,martValid=false,lockerValid=false,nwValid=false,nwFull=null;
  const started=now,actors=(officer?[...ROUTES,OFFICER_ROUTE]:ROUTES).map(route=>({route,valid:false,key:'',row:null,paused:0,reaction:null,routine:routine?createRoutine(route,now,routineStore):null,officerMind:route===OFFICER_ROUTE&&officerDecisions?createOfficerRoutine(route,now):null}));
  // Lazy require avoids a cycle with the shared route validator. Social rows
  // use the same authoritative room clock and fail closed as a pair.
  const socialModule=social?require('./city-resident-social'):null;
  const helpEnabled=!!socialModule&&decisions&&help===true;
  function helpTarget(seq,at){
    const a=actors.find(q=>q.route.id==='dex'),r=a?.row;
    return helpEnabled&&at===t&&r?.[7]==='startled'&&a.reaction?.state==='startled'&&
      a.reaction.civicSeq===seq&&t<a.reaction.until?r:null;
  }
  function acceptHelp(seq,at,helper){
    const r=helpTarget(seq,at),a=actors.find(q=>q.route.id==='dex');
    if(!r||!helper||Math.abs(helper.x-5.8)>.01||helper.z!==54||helper.y!==0||
      r[1]!==4||r[3]<54||r[3]>55||Math.hypot(helper.x-r[1],helper.z-r[3])>2.4||
      !map(helper)||blocked(helper,p(r[1],r[3])))return false;
    // Same actual incident, existing response pose. This shortens the
    // startled phase without inventing a player support/district event.
    a.reaction={...a.reaction,state:'reassured',seq,npcHelper:'resident-19',
      yaw:Math.atan2(helper.x-r[1],helper.z-r[3]),until:t+socialModule.HELP_PAUSE_MS};
    return true;
  }
  const visit=socialModule?socialModule.makeSocialVisit({now,decisions,help:helpEnabled,helpTarget,acceptHelp,check:route=>socialModule.checkedSocialRoute(route,{map,blocked})}):null;
  let visitRevision=-1,visitRows=[];
  function tick(at) {
    t=Math.max(t,at);
    const v=view().v, changed=v!==version;version=v;
    if(changed&&west){const full=fullLayout();westValid=westModule.checkedWestRoute(full,route=>checkedRoute({route,map:map===mapped?p=>isMapped(full,p):map,blocked}));}
    if(changed&&mart){const full=fullLayout();martValid=martModule.checkedMartRoute(full,route=>checkedRoute({route,map:map===mapped?p=>isMapped(full,p):map,blocked}));lockerValid=typeof economy?.settleMartLockerReturn==='function'&&!!require('../client/js/city-aion-field-locker-core.mjs').canonicalFieldLockerForLayout(full,'xrpl');}
    if(nw){const full=fullLayout();if(changed||full!==nwFull){nwFull=full;nwValid=nwModule.checkedNWRoute(full,route=>checkedRoute({route,map:map===mapped?p=>isMapped(full,p):map,blocked}));}}
    let dirty=false;
    for(const a of actors){
      const {route:r}=a;
      if(changed){
        a.valid=checkedRoute({route:r,map,blocked});
        if(a.reaction?.state==='responding'){
          a.reaction.valid=checkedRoute({route:a.reaction.route,map,blocked});
          if(a.reaction.work&&(!a.reaction.valid||!a.valid))a.reaction.work.invalid=true;
        }
      }
      if(a.reaction && t>=a.reaction.until){
        const duty=a.reaction,work=duty.work;
        // Pay only the actual accepted, observed complete municipal shift.
        // No fabricated offline work, no payout on a missing/blocked phase,
        // and no clock catch-up after the physical return window was missed.
        if(work&&!work.invalid&&work.approach&&work.check&&Number.isSafeInteger(work.lastReturn)&&
          t-work.lastReturn<=1000&&t-duty.until<=1000&&a.valid&&duty.valid&&checkedRoute({route:duty.route,map,blocked})){
          try{const receipt={npc:r.id,seq:duty.seq,target:duty.target,startedAt:duty.at,completedAt:t};if(economy.completedDuty(receipt)&&mart)a.martDuty=receipt;}
          catch{if(!economyWarning){economyWarning=true;console.warn('[city-aion] NPC work ledger unavailable');}}
        }
        a.paused+=duty.until-duty.at;a.reaction=null;if(a.routine)a.routine.last=t;if(a.officerMind)a.officerMind.last=t;
      }
      let row=null,phaseName=null,routineFrame=null;
      if(r===OFFICER_ROUTE&&mart){
        // A newly accepted, real paid duty is the only source of eligibility.
        // Start only from the same genuine completed original beat endpoint.
        if(martValid&&!west?.active()&&!a.reaction&&a.row?.[1]===-3&&a.row?.[3]===59&&a.row?.[5]===0&&a.martDuty&&mart.canPlan()){
          const receipt=a.martDuty;delete a.martDuty;
          try{if(mart.begin(t,receipt,economy.snapshot()))a.martAt=t;}
          catch{if(!economyWarning){economyWarning=true;console.warn('[city-aion] NPC mart eligibility unavailable');}}
        }
        if(mart.active()){
          const f=mart.tick(t,martValid&&a.valid,lockerValid);
          if(mart.active()){
            if(a.officerMind)a.officerMind.last=t;if(a.routine)a.routine.last=t;
            const q=f?[r.id,Math.round(f.x*100)/100,0,Math.round(f.z*100)/100,f.yaw,f.moving]:null;
            const meta=f?['aion-north-mart',f.phase,f.distance,f.direction]:[];
            const key=JSON.stringify([q,meta]);if(key!==a.key){a.key=key;a.row=q?[...q,++revision,'normal',...meta]:null;dirty=true;}
            // Only the actual new counter phase can carry the process-local
            // branded arrival. No client purchase command or replay path.
            if(f?.arrival&&a.row?.[9]==='counter'&&a.row[5]===0&&economy?.settleMartArrival){
              try{economy.settleMartArrival(f.arrival);}
              catch{if(!economyWarning){economyWarning=true;console.warn('[city-aion] NPC mart acquisition unavailable');}}
            }
            if(f?.lockerReturn&&a.row?.[9]==='home'&&a.row[5]===0&&a.row[1]===-3&&a.row[3]===59&&economy?.settleMartLockerReturn){
              try{economy.settleMartLockerReturn(f.lockerReturn);}
              catch{if(!economyWarning){economyWarning=true;console.warn('[city-aion] NPC field locker unavailable');}}
            }
            continue;
          }
          a.paused+=t-a.martAt;delete a.martAt;
        }
      }
      if(r===OFFICER_ROUTE&&west){
        // Only depart from the officer's real completed original endpoint.
        // Preserve the previous ordinary route clock while away.
        if(westValid&&!a.reaction&&a.row?.[1]===-3&&a.row?.[3]===59&&a.row?.[5]===0&&west.ready(t)){west.begin(t);a.westAt=t;}
        if(west.active()){
          const f=west.tick(t,westValid&&a.valid);
          if(west.active()){
            if(a.officerMind)a.officerMind.last=t;if(a.routine)a.routine.last=t;
            const q=f?[r.id,Math.round(f.x*100)/100,0,Math.round(f.z*100)/100,f.yaw,f.moving]:null;
            const meta=f?['aion-west-crossing',f.phase,f.distance,f.direction]:[];
            const key=JSON.stringify([q,meta]);if(key!==a.key){a.key=key;a.row=q?[...q,++revision,'normal',...meta]:null;dirty=true;}
            continue;
          }
          a.paused+=t-a.westAt;delete a.westAt;
        }
      }
      if(r===OFFICER_ROUTE&&nw){
        // The safety check begins only on real known traffic presence and
        // the same genuine stopped origin of the original plaza beat.
        if(nwValid&&!a.reaction&&a.row?.[1]===-3&&a.row?.[3]===59&&a.row?.[5]===0&&a.row?.[7]==='normal'&&nw.ready(t)){nw.begin(t);a.nwAt=t;}
        if(nw.active()){
          const f=nw.tick(t,nwValid&&a.valid);
          if(nw.active()){
            if(a.officerMind)a.officerMind.last=t;if(a.routine)a.routine.last=t;
            const q=f?[r.id,Math.round(f.x*100)/100,0,Math.round(f.z*100)/100,f.yaw,f.moving]:null;
            const meta=f?['aion-nw-crossing',f.phase,f.distance,f.direction,nwFull.v]:[];
            const key=JSON.stringify([q,meta]);if(key!==a.key){a.key=key;a.row=q?[...q,++revision,'normal',...meta]:null;dirty=true;}
            continue;
          }
          a.paused+=t-a.nwAt;delete a.nwAt;
        }
      }
      const withdrawing=a.reaction?.state==='withdrawing';
      if(a.routine)routineFrame=stepRoutine(a.routine,t,!!a.reaction&&(!withdrawing||a.routine.progress===a.routine.goal),a.valid);
      else if(a.officerMind)routineFrame=stepOfficerRoutine(a.officerMind,t,!!a.reaction,a.valid);
      if(a.valid&&a.reaction?.state==='responding'){
        // A changed/blocked layout cannot leak a path through geometry. Hide
        // this one authority row while invalid; no substitute local actor.
        if(a.reaction.valid){
          const source=actors.find(s=>s.route.id===a.reaction.target)?.row;
          const f=dutyFrame(a.reaction,t,source,blocked);phaseName=f.phase;
          const work=a.reaction.work;
          if(work){
            // The already-certified route must actually be observed at
            // normal room ticks all the way through check and return.
            if(t-work.lastAt>1200)work.invalid=true;
            work.lastAt=t;
            if(f.phase==='approach')work.approach=true;
            if(f.phase==='check'&&work.approach)work.check=true;
            if(f.phase==='return'&&work.check)work.lastReturn=t;
          }
          row=[r.id,Math.round(f.x*10)/10,0,Math.round(f.z*10)/10,f.yaw,f.moving];
        }
      }else if(a.valid&&routineFrame){
        const f=routineFrame;
        row=[r.id,Math.round(f.x*10)/10,0,Math.round(f.z*10)/10,a.reaction&&!withdrawing?a.reaction.yaw:f.yaw,a.reaction&&!withdrawing?0:f.moving];
      }else if(a.valid){
        const phase=((a.reaction?a.reaction.at:t)-started-a.paused)%(2*(r.leg+r.rest)),forward=phase<r.leg+r.rest,leg=forward?phase:phase-r.leg-r.rest;
        const k=Math.min(1,leg/r.leg),f=forward?k:1-k;
        const x=Math.round(lerp(r.x0,r.x1,f)*10)/10,z=Math.round(lerp(r.z0,r.z1,f)*10)/10;
        const yaw=forward?Math.atan2(r.x1-r.x0,r.z1-r.z0):Math.atan2(r.x0-r.x1,r.z0-r.z1);
        row=[r.id,x,0,z,a.reaction?a.reaction.yaw:yaw,a.reaction?0:leg<r.leg?1:0];
      }
      const routineMeta=!a.reaction&&routineFrame?.reason?[a.officerMind?'aion-duty':'aion-routine',routineFrame.goal,routineFrame.reason,...(routineFrame.causeSeq?[routineFrame.causeSeq]:[])]:[];
      const next=JSON.stringify([row,a.reaction?.state||'normal',a.reaction?.seq??null,phaseName,a.reaction?.npcHelper??null,routineMeta]);
      if(next!==a.key){a.key=next;a.row=row?[...row,++revision,a.reaction?.state||'normal',...(['observing','reassured'].includes(a.reaction?.state)?[a.reaction.seq,...(a.reaction.npcHelper?['npc-help',a.reaction.npcHelper]:[])]:a.reaction?.state==='responding'?[a.reaction.seq,phaseName]:withdrawing?[a.reaction.seq,a.reaction.goal,'recent-disturbance']:routineMeta)]:null;dirty=true;}
    }
    if(visit){
      const s=visit.tick(t,v);
      if(s.revision!==visitRevision){visitRevision=s.revision;visitRows=s.rows.map(r=>[...r.slice(0,6),++revision,'normal',...r.slice(6)]);dirty=true;}
    }
    if(dirty)mark();
  }
  function confront(id,pos,at) {
    tick(at);
    const a=actors.find(a=>a.route.id===id && a.route!==OFFICER_ROUTE),r=a?.row;
    if(!r||(a.reaction&&!['observing','reassured'].includes(a.reaction.state))||!pos||![pos.x,pos.y,pos.z].every(Number.isFinite)||!map(pos)||Math.abs(pos.y-r[2])>.7||Math.hypot(pos.x-r[1],pos.z-r[3])>2.4||blocked(pos,{x:r[1],y:r[2],z:r[3]}))return false;
    // A valid direct interaction supersedes observation without jumping the
    // route clock back or removing an ordinary confrontation opportunity.
    if(['observing','reassured'].includes(a.reaction?.state))a.paused+=t-a.reaction.at;
    a.reaction={at:t,until:t+REACTION_MS,yaw:Math.atan2(pos.x-r[1],pos.z-r[3]),state:'startled'};
    // Civic acknowledgement of the accepted nearby event, never a pursuer,
    // hit, target selection or wanted-state change. Preserve the officer's own
    // route and ignore additional incidents while acknowledging.
    const duty=actors.find(a=>a.route===OFFICER_ROUTE),o=duty?.row;
    const citizen=p(r[1],r[3]),station=o&&p(o[1],o[3]);
    if(o&&!duty.reaction&&!west?.active()&&!mart?.active()&&!nw?.active()&&Math.hypot(o[1]-r[1],o[3]-r[3])<=13&&!blocked(station,citizen))
      duty.reaction={at:t,until:t+REACTION_MS,yaw:Math.atan2(r[1]-o[1],r[3]-o[3]),state:'acknowledging'};
    tick(t);return true;
  }
  // Only the civic bridge calls this AFTER accepting a genuine resident event.
  // Keep the second named resident on their existing validated route; turn in
  // place and later resume. No new event, participant, damage or pursuit.
  function observeIncident(id,seq,at){
    if(!Number.isSafeInteger(seq)||seq<=0||at!==t)return false;
    const source=actors.find(a=>a.route.id===id&&a.route!==OFFICER_ROUTE),r=source?.row;
    if(!r||source.reaction?.state!=='startled'||source.reaction.at!==t)return false;
    if(helpEnabled&&id==='dex'){
      if(Number.isSafeInteger(source.reaction.civicSeq)&&source.reaction.civicSeq!==seq)return false;
      source.reaction.civicSeq=seq;
    }
    recordRoutineDisturbance(source.routine,seq,at,id);
    // Only this already accepted event can start the executive's actual
    // chosen retreat, and only along his existing certified routine lane.
    if(withdrawal&&source.valid&&id==='calloway'&&checkedRoute({route:source.route,map,blocked})){
      const goal=chooseRoutineWithdrawal(source.routine,t,seq);
      if(goal!==null){
        source.reaction={...source.reaction,state:'withdrawing',seq,goal};
        tick(t);
      }
    }
    const decision=visit?.considerIncident(seq,r,at,blocked);
    if(decision?.choice==='defer'||decision?.choice==='help')tick(t);
    const witness=actors.find(a=>a!==source&&a.route!==OFFICER_ROUTE),w=witness?.row;
    if(!w||witness.reaction||Math.hypot(r[1]-w[1],r[3]-w[3])>OBSERVE_RADIUS||blocked(p(w[1],w[3]),p(r[1],r[3])))return false;
    recordRoutineDisturbance(witness.routine,seq,at,id);
    witness.reaction={at:t,until:t+OBSERVE_MS,yaw:Math.atan2(r[1]-w[1],r[3]-w[3]),state:'observing',seq};
    tick(t);return true;
  }
  // Upgrade only this exact accepted civic event's existing acknowledgement.
  // If the extra walk is not safe in the current map, retain the original
  // harmless acknowledgment. A later event cannot interrupt an active visit.
  function dispatchCivicVisit(id,seq,at){
    if(!Number.isSafeInteger(seq)||seq<=0||at!==t)return false;
    const source=actors.find(a=>a.route.id===id&&a.route!==OFFICER_ROUTE),r=source?.row;
    const duty=actors.find(a=>a.route===OFFICER_ROUTE),o=duty?.row;
    if(!r||!(source.reaction?.state==='startled'||source.reaction?.state==='withdrawing'&&source.reaction.seq===seq)||source.reaction.at!==t||!o||duty.reaction?.state!=='acknowledging'||duty.reaction.at!==t)return false;
    const route=dutyRoute(r,o);if(!route||!checkedRoute({route,map,blocked}))return false;
    const leg=Math.ceil(1000*Math.hypot(route.x1-route.x0,route.z1-route.z0)/DUTY_WALK);
    recordOfficerReport(duty.officerMind,seq,id,t);
    duty.reaction={at:t,until:t+2*leg+DUTY_HOLD_MS,state:'responding',seq,target:id,incident:p(r[1],r[3]),route,leg,valid:true,
      ...(economy?{work:{approach:false,check:false,lastReturn:null,lastAt:t,invalid:false}}:{})};
    tick(t);return true;
  }
  // Existing named, currently recovered resident only. Commit the district
  // receipt synchronously after pose/route validation and before the nod.
  function checkIn(id,pos,at,commit){
    tick(at);
    const a=actors.find(a=>a.route.id===id&&a.route!==OFFICER_ROUTE),r=a?.row;
    if(!r||a.reaction||typeof commit!=='function'||!pos||![pos.x,pos.y,pos.z].every(Number.isFinite)||!map(pos)||Math.abs(pos.y-r[2])>.7||Math.hypot(pos.x-r[1],pos.z-r[3])>2.4||blocked(pos,p(r[1],r[3])))return null;
    const seq=commit();if(!Number.isSafeInteger(seq)||seq<=0)return null;
    a.reaction={at:t,until:t+SUPPORT_MS,yaw:Math.atan2(pos.x-r[1],pos.z-r[3]),state:'reassured',seq};
    tick(t);return seq;
  }
  tick(now);
  return {tick,confront,observeIncident,dispatchCivicVisit,checkIn,clearLeaseMove:(id,from,to,at)=>{if(!west&&!mart&&!nw)return true;tick(at);return (!west||west.clearLeaseMove(id,from,to))&&(!mart||mart.clearLeaseMove(id,from,to))&&(!nw||nw.clearLeaseMove(id,from,to));},social:!!visit,snapshot:()=>[...actors.filter(a=>a.row).map(a=>a.row.slice()),...visitRows.map(r=>r.slice())]};
}
module.exports={makeResidents,checkedRoute,ROUTES,OFFICER_ROUTE,OBSERVE_MS,dutyRoute,DUTY_WALK,DUTY_HOLD_MS};
