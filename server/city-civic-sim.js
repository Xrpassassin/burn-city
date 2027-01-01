'use strict';
// Original game-only civic condition reducer. This module has no sockets, IO,
// wall clock, ledger, player identifiers or external AI. Feed it only from
// accepted authoritative XRPL-city gameplay callbacks, never from a message.
const VERSION = 1;
const HISTORY_LIMIT = 32;
const RECOVERY_MS = 10_000;
const RECOVERY_STEP = 4;
const MAX_STRAIN = 100;
const MAX_TIME = Number.MAX_SAFE_INTEGER - 1_000_000;
const DISTRICTS = Object.freeze(['civic-plaza', 'ring-road']);
const RULES = Object.freeze({
  'resident-confront': Object.freeze({
    targets: Object.freeze(['calloway', 'dex']),
    district: 'civic-plaza', strain: 12
  }),
  'resident-support': Object.freeze({targets:Object.freeze(['calloway','dex']),district:'civic-plaza',strain:-4}),
  'courier-stop': Object.freeze({
    targets: Object.freeze(['xrp-courier-1']),
    district: 'ring-road', strain: 4
  })
});
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
const int = (n,lo,hi) => Number.isSafeInteger(n) && n>=lo && n<=hi;
const time = n => int(n,0,MAX_TIME);
const keys = (o, names) => o!==null && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===names.length && names.every(k=>own(o,k));
const copy = o => JSON.parse(JSON.stringify(o));
function blankDistrict(){ return {strain:0, nextRecoveryAt:null, cause:null}; }
function eventRule(kind,target) {
  const r = typeof kind==='string' && own(RULES,kind) ? RULES[kind] : null;
  return r?.targets.includes(target) ? r : null;
}
function validAccepted(e){
  const support=e?.kind==='resident-support';
  return keys(e,support?['seq','at','kind','target','causeSeq']:['seq','at','kind','target']) &&
    (!support||int(e.causeSeq,1,e.seq-1)) &&
    int(e.seq,1,Number.MAX_SAFE_INTEGER) && time(e.at) && !!eventRule(e.kind,e.target);
}
function validReason(e, lastSeq, at){
  if (!keys(e,['id','seq','at','kind','target','district','cause'])) return false;
  if (!int(e.seq,1,lastSeq) || !time(e.at) || e.at>at || !DISTRICTS.includes(e.district)) return false;
  const rule=eventRule(e.kind,e.target);
  if(e.kind==='district-calm')return e.target===null && e.id===`recovery:${e.district}:${e.seq}` && e.cause===`event:${e.seq}`;
  return !!rule && rule.district===e.district && e.id===`event:${e.seq}` && (e.kind==='resident-support'?typeof e.cause==='string'&&/^event:[1-9]\d*$/.test(e.cause)&&int(Number(e.cause.slice(6)),1,e.seq-1):e.cause===null);
}
function validateSnapshot(s){
  if(!keys(s,['version','at','lastSeq','revision','updatedAt','districts','history'])||s.version!==VERSION||
     !time(s.at)||!int(s.lastSeq,0,Number.MAX_SAFE_INTEGER)||
     !int(s.revision,s.lastSeq,Number.MAX_SAFE_INTEGER)||!time(s.updatedAt)||s.updatedAt>s.at||
     !keys(s.districts,DISTRICTS)||!Array.isArray(s.history)||s.history.length>HISTORY_LIMIT) return false;
  if((s.lastSeq===0)!==(s.history.length===0)||(s.lastSeq===0)!==(s.revision===0)) return false;
  const ids=new Set();
  let prevAt=-1, acceptedSeq=0;
  for(const e of s.history){
    if(!validReason(e,s.lastSeq,s.at)||ids.has(e.id)||e.at<prevAt)return false;
    if(e.kind!=='district-calm'){
      if(acceptedSeq&&e.seq<=acceptedSeq)return false;
      acceptedSeq=e.seq;
    }
    ids.add(e.id);prevAt=e.at;
    if(e.kind==='resident-support'){
      const cause=s.history.find(h=>h.id===e.cause);
      if((cause&&(cause.kind!=='resident-confront'||cause.target!==e.target||cause.district!==e.district||cause.at>=e.at))||s.history.some(h=>h.kind!=='district-calm'&&h.district===e.district&&h.seq>Number(e.cause.slice(6))&&h.seq<e.seq))return false;
    }
    if(e.kind==='district-calm'){
      const cause=s.history.find(h=>h.id===e.cause);
      if(cause && (cause.kind==='district-calm'||cause.at>=e.at||cause.district!==e.district))return false;
    }
  }
  // The newest accepted event is either retained, or a later compacted
  // recovery cannot possibly reference any higher sequence.
  if(s.lastSeq && (!s.history.some(e=>e.seq===s.lastSeq)||prevAt>s.updatedAt))return false;
  for(const id of DISTRICTS){
    const d=s.districts[id];
    if(!keys(d,['strain','nextRecoveryAt','cause'])||!int(d.strain,0,MAX_STRAIN))return false;
    if(!d.strain){
      if(d.nextRecoveryAt!==null||d.cause!==null)return false;
    }else{
      if(!time(d.nextRecoveryAt)||d.nextRecoveryAt<=s.at||d.nextRecoveryAt-s.at>RECOVERY_MS||
        !validReason(d.cause,s.lastSeq,s.at)||d.cause.kind==='district-calm'||d.cause.district!==id)return false;
      const known=s.history.find(e=>e.id===d.cause.id);
      if(known&&JSON.stringify(known)!==JSON.stringify(d.cause))return false;
      if(s.history.some(e=>e.district===id&&e.kind!=='district-calm'&&e.seq>d.cause.seq)||
         s.history.some(e=>e.cause===d.cause.id))return false;
    }
  }
  return true;
}
function createCivicSim({now=0, snapshot=null}={}){
  if(snapshot!==null&&!validateSnapshot(snapshot))throw new TypeError('invalid civic snapshot');
  if(snapshot===null&&!time(now))throw new TypeError('invalid civic clock');
  const s=snapshot===null ? {
    version:VERSION,at:now,lastSeq:0,revision:0,updatedAt:now,
    districts:Object.fromEntries(DISTRICTS.map(id=>[id,blankDistrict()])),history:[]
  } : copy(snapshot);
  function append(e){
    s.history.push(e);
    if(s.history.length>HISTORY_LIMIT)s.history.splice(0,s.history.length-HISTORY_LIMIT);
  }
  // Absolute recovery cadence avoids variable server tick or frame effects.
  // Catch up arbitrarily long offline intervals in O(number of districts),
  // not by replaying every second or manufacturing unrelated world events.
  function recoverySteps(d,at){
    if(!d.strain||at<d.nextRecoveryAt)return 0;
    return Math.min(Math.floor((at-d.nextRecoveryAt)/RECOVERY_MS)+1,Math.ceil(d.strain/RECOVERY_STEP));
  }
  function revisionFits(at,extra=0){
    const count=DISTRICTS.reduce((n,id)=>n+recoverySteps(s.districts[id],at),extra);
    return Number.isSafeInteger(s.revision+count);
  }
  function advance(at){
    if(!time(at)||at<s.at)return {ok:false,why:'clock'};
    if(!revisionFits(at))return {ok:false,why:'revision'};
    let changed=false;
    const complete=[];
    for(const id of DISTRICTS){
      const d=s.districts[id];
      if(!d.strain||at<d.nextRecoveryAt)continue;
      const steps=recoverySteps(d,at),needed=Math.ceil(d.strain/RECOVERY_STEP);
      s.revision+=steps;
      s.updatedAt=Math.max(s.updatedAt,d.nextRecoveryAt+(steps-1)*RECOVERY_MS);
      if(steps>=needed){
        const when=d.nextRecoveryAt+(needed-1)*RECOVERY_MS,seq=d.cause.seq;
        complete.push({id:`recovery:${id}:${seq}`,seq,at:when,kind:'district-calm',target:null,district:id,cause:d.cause.id});
        Object.assign(d,blankDistrict());
      }else{
        d.strain-=steps*RECOVERY_STEP;
        d.nextRecoveryAt+=steps*RECOVERY_MS;
      }
      changed=true;
    }
    complete.sort((a,b)=>a.at-b.at || DISTRICTS.indexOf(a.district)-DISTRICTS.indexOf(b.district));
    for(const e of complete)append(e);
    s.at=at;
    return {ok:true,changed};
  }
  function accept(e){
    // A single durable writer owns seq. Never accept a gap or a reused ID,
    // including after history compaction. Rejected inputs cannot move time.
    if(!validAccepted(e))return {ok:false,why:'event'};
    if(e.seq<=s.lastSeq)return {ok:false,why:'replay'};
    if(e.seq!==s.lastSeq+1)return {ok:false,why:'gap'};
    if(e.at<s.at||e.at>MAX_TIME-RECOVERY_MS*MAX_STRAIN)return {ok:false,why:'clock'};
    if(!revisionFits(e.at,1))return {ok:false,why:'revision'};
    const r=eventRule(e.kind,e.target),d=s.districts[r.district],support=e.kind==='resident-support';
    // Check BEFORE advancing time: a rejected/replayed or stale support cannot
    // alter the clock, district, or sequence. Support is once per latest actual
    // confrontation, not a farming action; natural decay must leave >=8 strain.
    if(support&&(d.cause?.kind!=='resident-confront'||d.cause.target!==e.target||d.cause.seq!==e.causeSeq||e.at<=d.cause.at||d.strain-recoverySteps(d,e.at)*RECOVERY_STEP<8))return {ok:false,why:'support-unavailable'};
    advance(e.at);
    const event={id:`event:${e.seq}`,seq:e.seq,at:e.at,kind:e.kind,target:e.target,district:r.district,cause:support?`event:${e.causeSeq}`:null};
    if(!d.strain)d.nextRecoveryAt=e.at+RECOVERY_MS;
    d.strain=Math.min(MAX_STRAIN,d.strain+r.strain);
    d.cause=event;
    s.lastSeq=e.seq;s.revision++;s.updatedAt=e.at;
    append(event);
    return {ok:true,changed:true};
  }
  // Wire snapshots omit recovery internals, seq allocation and identities.
  // No fabricated socioeconomic data: strain is explicitly a fictional,
  // derived playtest metric, not a claim about markets or actual damage.
  function publicSnapshot(){
    return {
      version:VERSION,
      lastSeq:s.lastSeq,revision:s.revision,updatedAt:s.updatedAt,
      districts:DISTRICTS.map(id=>{
        const {strain,cause}=s.districts[id];
        return {id,strain,condition:strain===0?'calm':strain<24?'stirred':'busy',cause:cause?.id??null};
      }),
      history:copy(s.history)
    };
  }
  return Object.freeze({advance,accept,snapshot:()=>copy(s),publicSnapshot});
}
module.exports={createCivicSim,validateSnapshot,DISTRICTS,HISTORY_LIMIT,RECOVERY_MS};
