'use strict';
const {createCivicSim}=require('./city-civic-sim');
const HEARTBEAT_MS=5_000;
const safeAt=at=>Number.isSafeInteger(at)&&at>=0&&at<Number.MAX_SAFE_INTEGER-1_000_000;
// Single bridge instance per server process, outside the transient rooms map.
// No disk/HTTP/AI dependency. An empty room catches up on the next welcome.
function createCivicRoomBridge({enabled=false}={}){
  let sim=null,lastAt=null,wire=null;
  const delivered=new WeakMap(),receipts=new Map();
  const eligible=room=>enabled===true&&room?.key==='xrpl'&&room.wanted?.citywide===true&&(
    typeof room.residents?.confront==='function' ||
    (room.movingTraffic?.interaction===true&&typeof room.movingTraffic.contact==='function')
  );
  const detached=()=>JSON.parse(JSON.stringify(wire));
  function step(at){
    if(!safeAt(at))return false;
    const t=lastAt===null?at:Math.max(lastAt,at);
    if(!sim){sim=createCivicSim({now:t});wire=sim.publicSnapshot();}
    const advanced=sim.advance(t);
    if(!advanced.ok)return false;
    lastAt=t;
    if(advanced.changed)wire=sim.publicSnapshot();
    return true;
  }
  function record(room,kind,target,at){
    if(!eligible(room)||typeof target!=='string'||target.length>64||!step(at))return;
    // Accepted callbacks are already deduplicated by the resident reaction
    // or courier exchange guard. Also refuse identical canonical target/time
    // receipts here; only successful closed-enum events enter this tiny map.
    const key=kind+'|'+String(target);
    if(receipts.get(key)===lastAt)return;
    const r=sim.accept({seq:wire.lastSeq+1,at:lastAt,kind,target});
    if(r.ok){receipts.set(key,lastAt);wire=sim.publicSnapshot();return wire.lastSeq;}
  }
  // These preserve even a rejected callback's exact original return value.
  // Never call the entity again to "verify" success or take a raw WS packet.
  function confront(room,id,pos,at){
    const result=room.residents?.confront(id,pos,at)||false;
    if(result===true){
      const seq=record(room,'resident-confront',id,at);
      if(seq)room.residents?.observeIncident?.(id,seq,at);
    }
    return result;
  }
  function contact(room,id,pos,at){
    const result=room.movingTraffic?.interaction?room.movingTraffic.contact(id,pos,at):null;
    if(result==='accepted')record(room,'courier-stop',id,at);
    return result;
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
  return Object.freeze({confront,contact,welcome,packet});
}
module.exports={createCivicRoomBridge,HEARTBEAT_MS};
