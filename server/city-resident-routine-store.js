'use strict';
// Opt-in, game-only durable AION state. Separate from player/community NPC
// observations (including corroborated reports), financial and identity data.
// Exactly three fixed records: validated civic reducer snapshot and the two
// authoritative named resident histories: completed visits and the latest
// actual unexpired civic cause. No client write/read endpoint.
const {DatabaseSync}=require('node:sqlite');
const {validateSnapshot}=require('./city-civic-sim');
const {DANGER_MS}=require('./city-residents-routine');
const IDS=Object.freeze(['calloway','dex']);
const MEMORY_TTL_MS=86400000,MAX_JSON=24576;
const int=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
const time=n=>int(n,0,Number.MAX_SAFE_INTEGER-1000000);
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function validRecord(r,id){
  if(!IDS.includes(id)||!exact(r,['version','id','updated','lastSeq','episodes','danger'])||r.version!==1||r.id!==id||
    !time(r.updated)||!int(r.lastSeq,0,Number.MAX_SAFE_INTEGER)||!Array.isArray(r.episodes)||r.episodes.length>16)return false;
  let prev=-1;const visits=new Map();
  for(const e of r.episodes){
    if(!exact(e,['kind','place','at'])||e.kind!=='visit'||![id+'-plaza-0',id+'-plaza-1'].includes(e.place)||
      !time(e.at)||e.at<prev||e.at>r.updated||(visits.has(e.place)&&e.at-visits.get(e.place)<120000))return false;
    prev=e.at;visits.set(e.place,e.at);
  }
  const d=r.danger;
  return d===null||exact(d,['index','at','until','seq','target'])&&(d.index===0||d.index===1)&&time(d.at)&&time(d.until)&&
    d.at<=r.updated&&d.until===d.at+DANGER_MS&&int(d.seq,1,r.lastSeq)&&d.seq===r.lastSeq&&IDS.includes(d.target);
}
function causeMatches(civic,d){
  return !!civic&&!!d&&civic.history.some(e=>e.id===`event:${d.seq}`&&e.seq===d.seq&&e.kind==='resident-confront'&&e.target===d.target&&e.at===d.at);
}
function normalize(r,civic,now){
  if(!validRecord(r,r?.id)||!time(now)||r.updated>now||(civic&&civic.at>now))return null;
  if(r.lastSeq>(civic?.lastSeq||0))return null;
  return {...r,episodes:r.episodes.filter(e=>now-e.at<=MEMORY_TTL_MS).map(e=>({...e})),
    danger:r.danger&&r.danger.until>now&&causeMatches(civic,r.danger)?{...r.danger}:null};
}
function createCityRoutineStore({filename=':memory:',db:supplied=null}={}){
  const db=supplied||new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS aion_city_routine (
  id TEXT PRIMARY KEY CHECK(id IN ('civic','calloway','dex')),
  state TEXT NOT NULL CHECK(length(state)<=${MAX_JSON})
);`);
  const get=db.prepare('SELECT state FROM aion_city_routine WHERE id=?');
  const put=db.prepare('INSERT INTO aion_city_routine VALUES(?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state');
  const read=id=>{const row=get.get(id);return row?JSON.parse(row.state):null;};
  const encode=v=>{const s=JSON.stringify(v);if(Buffer.byteLength(s)>MAX_JSON)throw Error('routine state capacity');return s;};
  function txn(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
  function loadCivic(){
    const row=get.get('civic');if(!row)return null;
    const s=JSON.parse(row.state);
    if(!validateSnapshot(s))throw Error('invalid durable civic snapshot');
    return s;
  }
  // Reused civic sequence or backwards revision/time can never overwrite
  // the durable accepted event history. A bad snapshot disables persistence
  // rather than inventing a new durable causal sequence.
  function saveCivic(s){
    if(!validateSnapshot(s))return false;
    return txn(()=>{
      const previous=loadCivic();
      if(previous&&(s.lastSeq<previous.lastSeq||s.revision<previous.revision||s.at<previous.at))return false;
      if(previous&&s.lastSeq===previous.lastSeq&&s.revision===previous.revision&&
        JSON.stringify({...s,at:previous.at})!==JSON.stringify(previous))return false;
      if(previous){
        for(const e of s.history){
          const prior=previous.history.find(q=>q.id===e.id);
          if(prior&&JSON.stringify(prior)!==JSON.stringify(e))return false;
          if(e.kind!=='district-calm'&&e.seq<=previous.lastSeq&&!prior)return false;
        }
      }
      if(previous&&s.lastSeq>previous.lastSeq){
        // The bridge writes every accepted event; never skip the next one.
        if(s.lastSeq!==previous.lastSeq+1||s.revision<=previous.revision||!s.history.some(e=>e.id===`event:${s.lastSeq}`))return false;
      }else if(!previous&&s.lastSeq>1)return false;
      put.run('civic',encode(s));return true;
    });
  }
  function loadRoutine(id,now){
    if(!IDS.includes(id))return null;
    try{const r=read(id);return r&&validRecord(r,id)?normalize(r,loadCivic(),now):null;}
    catch{return null;}
  }
  function saveRoutine(r){
    if(!validRecord(r,r?.id))return false;
    return txn(()=>{
      const civic=loadCivic(),value=normalize(r,civic,r.updated);
      // A new live disturbance must refer to an already durably accepted
      // event. Never persist an unsupported cause from a failed civic write.
      if(!value||(r.danger&&r.danger.until>r.updated&&!value.danger))return false;
      let previous=null;try{previous=read(r.id);}catch{}
      if(previous&&validRecord(previous,r.id)&&(r.updated<previous.updated||r.lastSeq<previous.lastSeq||
        (r.updated===previous.updated&&r.lastSeq===previous.lastSeq&&JSON.stringify(value)!==JSON.stringify(previous))))return false;
      put.run(r.id,encode(value));return true;
    });
  }
  // Fail closed on malformed existing civic state before handing the store
  // to the live bridge. Routine corruption is isolated to the affected actor.
  try{loadCivic();}catch(e){if(!supplied)db.close();throw e;}
  return {loadCivic,saveCivic,loadRoutine,saveRoutine,close(){if(!supplied)db.close();}};
}
module.exports={createCityRoutineStore,validRecord,causeMatches,MEMORY_TTL_MS,DANGER_MS};
