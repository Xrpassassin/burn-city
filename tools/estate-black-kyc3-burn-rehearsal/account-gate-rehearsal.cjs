'use strict';
// Synthetic account-level coordination model. Not a signer, not a treasury
// database migration or implementation, no network or transaction support.
const {DatabaseSync}=require('node:sqlite');
const modes=new Set(['issuer-return','monthly','legacy-reward','capital','native-reward','game-burn','jetpack-burn']);
const states=new Set(['preparing','submitted','validated','held','applied']);
const account=/^SIM-[A-Z0-9]+$/;
const key=/^[a-z0-9:-]{1,100}$/;
const fp=/^SIM-FP-[A-Z0-9]+$/;
function open(file,{create=false}={}){
 const fs=require('node:fs'), path=require('node:path');
 if(!path.basename(file).endsWith('.rehearsal.sqlite'))throw Error('simulation_db_name_required');
 if(create){if(fs.existsSync(file))throw Error('refuse_existing_db');}
 else if(!fs.existsSync(file))throw Error('missing_simulation_db');
 const db=new DatabaseSync(file);db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL');
 if(create){db.exec(`CREATE TABLE rehearsal_marker(version INTEGER PRIMARY KEY CHECK(version=1));INSERT INTO rehearsal_marker VALUES(1);
 CREATE TABLE intent(account TEXT NOT NULL, id TEXT NOT NULL, engine TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('preparing','submitted','validated','held','applied')),
 fingerprint TEXT UNIQUE, seq INTEGER NOT NULL, PRIMARY KEY(account,id));
 CREATE UNIQUE INDEX one_open_account_intent ON intent(account) WHERE state!='applied';`);}
 if(db.prepare('SELECT version FROM rehearsal_marker').get()?.version!==1){db.close();throw Error('wrong_simulation_db');}
 const run=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
 const get=(a,id)=>db.prepare('SELECT * FROM intent WHERE account=? AND id=?').get(a,id);
 function claim({a,id,engine,seq}){
  if(!account.test(a)||!key.test(id)||!modes.has(engine)||!Number.isSafeInteger(seq)||seq<1)throw Error('synthetic_intent_required');
  return run(()=>{
   const prior=get(a,id);if(prior){if(prior.engine!==engine||prior.seq!==seq)throw Error('intent_collision');return {status:'existing',state:prior.state};}
   const busy=db.prepare("SELECT id,engine,state FROM intent WHERE account=? AND state!='applied'").get(a);
   if(busy)return {status:'blocked',...busy};
   // Sequence must advance on successful validated application in this
   // synthetic model; a skipped sequence is not inferred to be safe.
   const last=db.prepare("SELECT MAX(seq) s FROM intent WHERE account=? AND state='applied'").get(a).s;
   if(last!==null&&seq!==last+1)return {status:'blocked_sequence'};
   db.prepare("INSERT INTO intent(account,id,engine,state,seq) VALUES(?,?,?,'preparing',?)").run(a,id,engine,seq);
   return {status:'claimed'};
  });
 }
 function step({a,id,engine,from,to,fingerprint,seq}){
  if(!account.test(a)||!key.test(id)||!modes.has(engine)||!states.has(from)||!states.has(to))throw Error('synthetic_intent_required');
  return run(()=>{
   const row=get(a,id);if(!row||row.engine!==engine||row.seq!==seq||row.state!==from)return false;
   // No timeout/acquire/expire path clears an unresolved intent.
   // The only releasing transition is a matched successful application.
   if(to==='held'&&from!=='applied'&&from!=='held')return db.prepare("UPDATE intent SET state='held' WHERE account=? AND id=?").run(a,id).changes===1;
   if(!fp.test(fingerprint||''))return false;
   if(from==='preparing'&&to==='submitted')return db.prepare("UPDATE intent SET state='submitted',fingerprint=? WHERE account=? AND id=?").run(fingerprint,a,id).changes===1;
   if(row.fingerprint!==fingerprint)return false;
   if((from==='submitted'&&to==='validated')||(from==='validated'&&to==='applied'))return db.prepare("UPDATE intent SET state=? WHERE account=? AND id=?").run(to,a,id).changes===1;
   return false;
  });
 }
 return {claim,step,get,close:()=>db.close()};
}
module.exports={open};
