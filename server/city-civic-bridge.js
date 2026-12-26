'use strict';
const {createCivicSim}=require('./city-civic-sim');
const {layout}=require('./city-blockers');
const HEARTBEAT_MS=5_000;
const safeAt=at=>Number.isSafeInteger(at)&&at>=0&&at<Number.MAX_SAFE_INTEGER-1_000_000;
// Single bridge instance per server process, outside the transient rooms map.
// Optional game-only durable store; without it, retain process-local behavior.
// An empty room catches up on the next welcome.
function createCivicRoomBridge({enabled=false,routineStore=null}={}){
  let sim=null,lastAt=null,wire=null,persistenceWarning=false;
  function warn(){if(!persistenceWarning){console.warn('[city-aion] civic persistence unavailable');persistenceWarning=true;}}
  if(enabled&&routineStore)try{
    const saved=routineStore.loadCivic();
    if(saved){sim=createCivicSim({snapshot:saved});lastAt=saved.at;wire=sim.publicSnapshot();}
  }catch{warn();routineStore=null;}
  function persist(){
    if(routineStore)try{if(!routineStore.saveCivic(sim.snapshot()))warn();}catch{warn();}
  }
  const delivered=new WeakMap(),receipts=new Map(),passivePoses=new WeakMap(),supportRequests=new WeakMap();
  const eligible=room=>enabled===true&&room?.key==='xrpl'&&room.wanted?.citywide===true&&(
    typeof room.residents?.confront==='function' ||
    (room.movingTraffic?.interaction===true&&typeof room.movingTraffic.contact==='function')
  );
  const detached=()=>JSON.parse(JSON.stringify(wire));
  function step(at){
    // A restarted host clock can be behind the durable event clock. Keep
    // that state dormant until real time catches up; never publish or admit
    // an event at a fabricated future timestamp. Legacy previews unchanged.
    if(!safeAt(at)||(routineStore&&lastAt!==null&&at<lastAt))return false;
    const t=lastAt===null?at:Math.max(lastAt,at);
    if(!sim){sim=createCivicSim({now:t});wire=sim.publicSnapshot();}
    const advanced=sim.advance(t);
    if(!advanced.ok)return false;
    lastAt=t;
    if(advanced.changed){wire=sim.publicSnapshot();persist();}
    return true;
  }
  function record(room,kind,target,at,causeSeq){
    if(!eligible(room)||typeof target!=='string'||target.length>64||!step(at))return;
    // Accepted callbacks are already deduplicated by the resident reaction
    // or courier exchange guard. Also refuse identical canonical target/time
    // receipts here; only successful closed-enum events enter this tiny map.
    const key=kind+'|'+String(target);
    if(receipts.get(key)===lastAt)return;
    const r=sim.accept({seq:wire.lastSeq+1,at:lastAt,kind,target,...(kind==='resident-support'?{causeSeq}:{})});
    if(r.ok){receipts.set(key,lastAt);wire=sim.publicSnapshot();persist();return wire.lastSeq;}
  }
  // These preserve even a rejected callback's exact original return value.
  // Never call the entity again to "verify" success or take a raw WS packet.
  function confront(room,id,pos,at){
    const result=room.residents?.confront(id,pos,at)||false;
    if(result===true){
      const seq=record(room,'resident-confront',id,at);
      if(seq){room.residents?.observeIncident?.(id,seq,at);room.residents?.dispatchCivicVisit?.(id,seq,at);}
    }
    return result;
  }
  function contact(room,id,pos,at){
    const result=room.movingTraffic?.interaction?room.movingTraffic.contact(id,pos,at):null;
    if(result==='accepted')record(room,'courier-stop',id,at);
    return result;
  }
  // Called only after the ordinary room presence handler accepted the pose.
  // Preserve strict raw ground/vehicle/layout checks rather than trust a
  // clamped coordinate or an action-supplied location. No identity retained.
  function notePassivePose(room,c,m,at){
    if(!eligible(room)||!room.residents?.checkIn)return;
    passivePoses.delete(c);
    if(!safeAt(at)||room.wanted.position?.(c)||room.vehicles?.driver(c.id)||m.md!=='w'||m.b||m.j||m.sh||m.cv||![m.x,m.y,m.z].every(Number.isFinite)||Math.abs(m.y)>.7||!Number.isInteger(m.layoutV))return;
    passivePoses.set(c,{at,layoutV:m.layoutV,x:c.x,y:c.y,z:c.z});
  }
  function support(room,c,m,at){
    if(!eligible(room)||!room.residents?.checkIn||!safeAt(at)||!m||Object.keys(m).length!==4||m.t!=='civic-support'||!['dex','calloway'].includes(m.npc)||!Number.isSafeInteger(m.causeSeq)||m.causeSeq<1||!Number.isInteger(m.layoutV))return null;
    const pos=passivePoses.get(c),last=supportRequests.get(c)??-Infinity;
    if(at-last<750)return null;supportRequests.set(c,at);
    if(!pos||at<pos.at||at-pos.at>6500||pos.layoutV!==m.layoutV||m.layoutV!==layout().v||c.posAt!==pos.at||room.wanted.position?.(c)||room.vehicles?.driver(c.id))return null;
    return room.residents.checkIn(m.npc,pos,at,()=>record(room,'resident-support',m.npc,at,m.causeSeq))||null;
  }
  function welcome(room,at){
    if(!eligible(room)||!step(at))return null;
    // New arrivals must not reset an existing room's receipt cursor:
    // if this welcome advances time, earlier clients still need the revision.
    if(!delivered.has(room))delivered.set(room,{revision:wire.revision,at:lastAt});
    return detached();
  }
  function packet(room,at){
    if(!eligible(room)||!step(at))return null;
    const previous=delivered.get(room);
    if(previous&&previous.revision===wire.revision&&lastAt-previous.at<HEARTBEAT_MS)return null;
    delivered.set(room,{revision:wire.revision,at:lastAt});
    return {t:'civic',room:'xrpl',civic:detached()};
  }
  return Object.freeze({confront,contact,notePassivePose,support,welcome,packet});
}
module.exports={createCivicRoomBridge,HEARTBEAT_MS};
