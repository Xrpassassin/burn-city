'use strict';
// OFFLINE SIMULATION ONLY. This module cannot sign XRPL transactions or submit
// anything. It imports no network/client/wallet, accepts no external signer,
// generates no tx blob, and has no production caller or activation switch.
const {DatabaseSync}=require('node:sqlite');
const {lstatSync}=require('node:fs');
const {value,token}=require('../../server/estate-liquidity-ledger');
const {MODE,TREASURY,BASELINE,ASSETS,stable,hash,fail,readEvidence,historyDigest,checkHistory,candidate,intentEnvelope,outgoingProof,feeOk,exactTx}=require('./evidence.cjs');
const RECEIPT=/^[A-F0-9]{64}$/,ID=/^rehearsal:[A-Z0-9]+:[A-F0-9]{64}$/;
const TABLES=['burn_rehearsal_meta','burn_rehearsal_checkpoint','burn_rehearsal_intents','burn_rehearsal_receipts'];
function openOnlyRehearsal(path){
 if(typeof path!=='string'||(path!==':memory:'&&!path.endsWith('.burn-rehearsal.sqlite')))fail('dedicated_rehearsal_database_required');
 let stat=null;if(path!==':memory:')try{stat=lstatSync(path);}catch(e){if(e.code!=='ENOENT')throw e;}
 if(stat){
  if(!stat.isFile()||stat.isSymbolicLink())fail('dedicated_rehearsal_database_required');
  const ro=new DatabaseSync(path,{readOnly:true});try{
   const tables=ro.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r=>r.name).sort();
   if(stable(tables)!==stable([...TABLES].sort())||ro.prepare('SELECT mode FROM burn_rehearsal_meta WHERE singleton=1').get()?.mode!==MODE)fail('foreign_database_refused');
  }finally{ro.close();}
 }
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL;');
 // Dedicated simulation DB only; no access to existing estate payout tables.
 db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS burn_rehearsal_meta(singleton INTEGER PRIMARY KEY CHECK(singleton=1),mode TEXT NOT NULL CHECK(mode='${MODE}'));
 INSERT OR IGNORE INTO burn_rehearsal_meta VALUES(1,'${MODE}');
 CREATE TABLE IF NOT EXISTS burn_rehearsal_checkpoint(singleton INTEGER PRIMARY KEY CHECK(singleton=1),ledger INTEGER NOT NULL,ledger_hash TEXT NOT NULL,close_ms INTEGER NOT NULL,history_digest TEXT NOT NULL,pin_digest TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS burn_rehearsal_intents(
   id TEXT PRIMARY KEY, symbol TEXT NOT NULL CHECK(symbol IN ('BLACK','KYC3')), amount TEXT NOT NULL,
   state TEXT NOT NULL CHECK(state IN ('claimed','prepared','pending','unknown','held','applied')),
   quote_ledger INTEGER NOT NULL, quote_hash TEXT NOT NULL, envelope_json TEXT NOT NULL,
   sim_hash TEXT UNIQUE, note TEXT, created_ms INTEGER NOT NULL, prepared_ms INTEGER, attempted_ms INTEGER,
   validated_ledger INTEGER, reconciled_ms INTEGER
 );
 CREATE UNIQUE INDEX IF NOT EXISTS burn_rehearsal_one_open ON burn_rehearsal_intents((1)) WHERE state!='applied';
 CREATE TABLE IF NOT EXISTS burn_rehearsal_receipts(
   hash TEXT PRIMARY KEY, ledger INTEGER NOT NULL, symbol TEXT NOT NULL CHECK(symbol IN ('BLACK','KYC3')), amount TEXT NOT NULL,
   intent_id TEXT NOT NULL REFERENCES burn_rehearsal_intents(id)
 ); COMMIT;`);
 return db;
}
const ordered=rs=>[...rs].sort((a,b)=>a.ledger-b.ledger||a.hash.localeCompare(b.hash));
const intentId=(s,rs)=>`rehearsal:${s}:${hash(stable(ordered(rs)))}`;
// Deterministic simulated signer adapter. Returns only a rehearsal ID/hash,
// not an XRPL signature, serialized transaction, blob, key, or submit call.
const simulationSigner=Object.freeze({fingerprint:(id,envelope)=>hash(stable([MODE,'non-transaction-fingerprint',id,envelope]))});
const denied=code=>({simulationOnly:true,blocked:code,actualSubmission:false});
const ok=fields=>({simulationOnly:true,actualSubmission:false,...fields});
function createBurnRehearsal({databasePath,mode}={}){
 if(mode!==MODE)fail('simulation_only_mode_required');
 const db=openOnlyRehearsal(databasePath);
 const raw=id=>db.prepare('SELECT * FROM burn_rehearsal_intents WHERE id=?').get(id);
 const receipts=id=>db.prepare('SELECT hash,ledger,amount FROM burn_rehearsal_receipts WHERE intent_id=? ORDER BY ledger,hash').all(id).map(r=>({...r}));
 const active=()=>db.prepare("SELECT * FROM burn_rehearsal_intents WHERE state!='applied'").get();
 const checkpoint=()=>db.prepare('SELECT ledger,ledger_hash,close_ms,history_digest,pin_digest FROM burn_rehearsal_checkpoint WHERE singleton=1').get();
 function view(row){return row?{id:row.id,symbol:row.symbol,amount:row.amount,state:row.state,quoteLedger:row.quote_ledger,quoteHash:row.quote_hash,envelope:JSON.parse(row.envelope_json),simulationHash:row.sim_hash,note:row.note,validatedLedger:row.validated_ledger,receipts:receipts(row.id)}:null;}
 function atomic(fn){
  // SQLite transaction and uniqueness constraints cover concurrent instances,
  // not only an in-process mutex. A future real signer must use the SHARED
  // treasury-account lock across every payout/purchase/executor, not this DB.
  try{db.exec('BEGIN IMMEDIATE');}catch{return denied('rehearsal_journal_busy');}
  try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');return denied(typeof e?.message==='string'&&/^[a-z0-9_]{1,100}$/.test(e.message)?e.message:'rehearsal_validation_failed');}
 }
 function validateStored(r){
  if(!r||!ID.test(r.id)||!Object.hasOwn(ASSETS,r.symbol)||!Number.isSafeInteger(r.quote_ledger)||r.quote_ledger<=BASELINE||!RECEIPT.test(r.quote_hash))fail('corrupt_rehearsal_intent');
  const rs=receipts(r.id);if(!rs.length||intentId(r.symbol,rs)!==r.id||rs.some(x=>!RECEIPT.test(x.hash)||!Number.isSafeInteger(x.ledger)||x.ledger<=BASELINE||x.ledger>r.quote_ledger||!value(x.amount).gt(0)))fail('corrupt_rehearsal_receipts');
  if(db.prepare('SELECT 1 FROM burn_rehearsal_receipts WHERE intent_id=? AND symbol!=?').get(r.id,r.symbol))fail('corrupt_rehearsal_receipts');
  let sum=value('0');for(const x of rs)sum=sum.plus(value(x.amount));
  if(!sum.eq(value(r.amount))||!value(token(sum)).eq(sum))fail('corrupt_rehearsal_claim_amount');
  const e=JSON.parse(r.envelope_json),expected={TransactionType:'Payment',Account:TREASURY,Destination:ASSETS[r.symbol].issuer,Amount:{...ASSETS[r.symbol],value:r.amount},Flags:0,Fee:e.Fee,Sequence:e.Sequence,LastLedgerSequence:r.quote_ledger+10};
  if(!exactTx(e,expected)||!feeOk(e.Fee)||!Number.isSafeInteger(e.Sequence)||e.Sequence<1)fail('corrupt_rehearsal_envelope');
  if(r.state==='claimed'&&r.sim_hash!==null||['prepared','pending','unknown','applied'].includes(r.state)&&r.sim_hash!==simulationSigner.fingerprint(r.id,e)||r.sim_hash!==null&&r.sim_hash!==simulationSigner.fingerprint(r.id,e))fail('corrupt_rehearsal_fingerprint');
  if(!Number.isSafeInteger(r.created_ms)||r.created_ms<0||r.sim_hash!==null&&(!Number.isSafeInteger(r.prepared_ms)||r.prepared_ms<r.created_ms)||['pending','unknown','applied'].includes(r.state)&&(!Number.isSafeInteger(r.attempted_ms)||r.attempted_ms<r.prepared_ms))fail('corrupt_rehearsal_timestamps');
  if(r.state==='applied'&&(!Number.isSafeInteger(r.validated_ledger)||r.validated_ledger<=r.quote_ledger||r.validated_ledger>e.LastLedgerSequence||!Number.isSafeInteger(r.reconciled_ms)||r.reconciled_ms<r.attempted_ms))fail('corrupt_rehearsal_completion');
  return {rs,e};
 }
 function evidence(snapshot,now){
  const e=readEvidence(snapshot,now),prev=checkpoint();
  if(prev&&(e.head.index<prev.ledger||e.head.index===prev.ledger&&(e.head.hash!==prev.ledger_hash||e.head.closeMs!==prev.close_ms||e.pinDigest!==prev.pin_digest)||e.head.closeMs<prev.close_ms||historyDigest(e.history,prev.ledger)!==prev.history_digest))fail('stale_or_conflicting_history_checkpoint');
  return e;
 }
 function saveCheckpoint(e){db.prepare('INSERT INTO burn_rehearsal_checkpoint VALUES(1,?,?,?,?,?) ON CONFLICT(singleton) DO UPDATE SET ledger=excluded.ledger,ledger_hash=excluded.ledger_hash,close_ms=excluded.close_ms,history_digest=excluded.history_digest,pin_digest=excluded.pin_digest').run(e.head.index,e.head.hash,e.head.closeMs,e.digest,e.pinDigest);}
 function completed(e){
  const map=Object.create(null),spent=new Set();
  for(const r of db.prepare("SELECT * FROM burn_rehearsal_intents WHERE state='applied' ORDER BY validated_ledger,id").all()){
   const {rs}=validateStored(r),found=e.history.find(t=>t.hash===r.sim_hash);
   if(!found||found.ledger_index!==r.validated_ledger||e.sequence<=JSON.parse(r.envelope_json).Sequence)fail('completed_return_missing_or_sequence_conflict');
   map[r.sim_hash]=outgoingProof(found,r);for(const x of rs)spent.add(x.hash);
  }
  return {map,spent};
 }
 function validateAppliedReceipts(p){
  for(const pRow of db.prepare("SELECT r.hash,r.ledger,r.symbol,r.amount FROM burn_rehearsal_receipts r JOIN burn_rehearsal_intents i ON i.id=r.intent_id WHERE i.state='applied'").all()){
   const found=p.plans.find(x=>x.symbol===pRow.symbol)?.receipts.find(x=>x.hash===pRow.hash);
   if(!found||found.ledger!==pRow.ledger||found.amount!==pRow.amount)fail('applied_receipt_missing_or_conflicting');
  }
 }
 function plan(e){const c=completed(e),p=checkHistory(e,c.map);validateAppliedReceipts(p);return {...c,plan:p};}
 function hold(r,reason){db.prepare("UPDATE burn_rehearsal_intents SET state='held',note=? WHERE id=? AND state!='applied'").run(reason,r.id);return denied(reason);}
 function ready(r,e,p){
  const {rs,e:envelope}=validateStored(r);
  if(e.head.index<r.quote_ledger||e.head.index===r.quote_ledger&&e.head.hash!==r.quote_hash||e.head.index>r.quote_ledger+3||e.head.index>=envelope.LastLedgerSequence||e.sequence!==envelope.Sequence||BigInt(envelope.Fee)>BigInt(e.freeFeeDrops))return 'stale_claim_or_fee_review_required';
  const c=candidate(p.plan,r.symbol,p.spent);
  if(!c||c.amount!==r.amount||stable(ordered(c.receipts))!==stable(rs))return 'claimed_receipt_set_changed_review_required';
  return null;
 }
 function claim(snapshot,{now,feeDrops='12'}={}){return atomic(()=>{
  const prior=active();if(prior)return denied('open_intent_requires_reconciliation');
  const e=evidence(snapshot,now),p=plan(e);let selected=null;
  // Evaluate both before selecting to avoid silently ignoring unsafe balance
  // on the other token. Exactly one atomic intent is created per call.
  const options=Object.keys(ASSETS).map(s=>candidate(p.plan,s,p.spent));selected=options.find(Boolean);
  if(!selected){saveCheckpoint(e);return ok({idle:true});}
  const envelope=intentEnvelope(selected,e,feeDrops),rs=ordered(selected.receipts),id=intentId(selected.symbol,rs);
  db.prepare("INSERT INTO burn_rehearsal_intents(id,symbol,amount,state,quote_ledger,quote_hash,envelope_json,created_ms) VALUES(?,?,?,'claimed',?,?,?,?)").run(id,selected.symbol,selected.amount,e.head.index,e.head.hash,stable(envelope),now);
  const insert=db.prepare('INSERT INTO burn_rehearsal_receipts VALUES(?,?,?,?,?)');for(const r of rs)insert.run(r.hash,r.ledger,selected.symbol,r.amount,id);
  saveCheckpoint(e);return ok({intent:view(raw(id))});
 });}
 function prepare(id,snapshot,{now}={}){return atomic(()=>{
  const r=raw(id);if(!r)return denied('unknown_intent');validateStored(r);
  if(r.state==='prepared')return ok({alreadyPrepared:true,intent:view(r)});
  if(r.state!=='claimed')return denied('intent_not_claimed');
  if(!Number.isSafeInteger(now)||now<r.created_ms)return denied('stale_simulated_clock');
  const e=evidence(snapshot,now),p=plan(e),reason=ready(r,e,p);if(reason)return hold(r,reason);
  const envelope=JSON.parse(r.envelope_json),simHash=simulationSigner.fingerprint(r.id,envelope);
  db.prepare("UPDATE burn_rehearsal_intents SET state='prepared',sim_hash=?,prepared_ms=? WHERE id=? AND state='claimed'").run(simHash,now,r.id);
  saveCheckpoint(e);return ok({intent:view(raw(id)),simulatedFingerprintOnly:true});
 });}
 function recordAttempt(id,snapshot,{now}={}){return atomic(()=>{
  const r=raw(id);if(!r)return denied('unknown_intent');validateStored(r);
  if(['pending','unknown'].includes(r.state))return ok({alreadyRecorded:true,intent:view(r)});
  if(r.state!=='prepared')return denied('intent_not_prepared');
  if(!Number.isSafeInteger(now)||now<r.prepared_ms)return denied('stale_simulated_clock');
  const e=evidence(snapshot,now),p=plan(e),reason=ready(r,e,p);if(reason)return hold(r,reason);
  // Durable pending intent before a hypothetical external operation; nothing
  // is submitted by this code, even once. Test ledger supplies later evidence.
  db.prepare("UPDATE burn_rehearsal_intents SET state='pending',attempted_ms=? WHERE id=? AND state='prepared'").run(now,r.id);
  saveCheckpoint(e);return ok({recordedOnly:true,intent:view(raw(id))});
 });}
 function recordUnknown(id){return atomic(()=>{
  const r=raw(id);if(!r)return denied('unknown_intent');validateStored(r);
  if(r.state==='unknown')return ok({alreadyRecorded:true,intent:view(r)});
  if(r.state!=='pending')return denied('intent_not_pending');
  db.prepare("UPDATE burn_rehearsal_intents SET state='unknown',note='simulated_outcome_unknown' WHERE id=? AND state='pending'").run(id);return ok({intent:view(raw(id))});
 });}
 function reconcile(id,snapshot,{now}={}){return atomic(()=>{
  const r=raw(id);if(!r)return denied('unknown_intent');validateStored(r);
  if(r.state==='applied')return ok({alreadyApplied:true,intent:view(r)});
  if(!['pending','unknown'].includes(r.state))return denied(r.state==='held'?'held_review_required':'intent_not_pending');
  if(!Number.isSafeInteger(now)||now<r.attempted_ms)return denied('stale_simulated_clock');
  const e=evidence(snapshot,now),c=completed(e),row=e.history.find(t=>t.hash===r.sim_hash),envelope=JSON.parse(r.envelope_json);
  if(!row){
   // A complete fresh pin may prove no matching hash yet, but absence is not
   // permission to re-sign. Even after expiry, retain claims and hold review.
   try{validateAppliedReceipts(checkHistory(e,c.map));}catch{return hold(r,'unreconciled_history_review_required');}
   saveCheckpoint(e);if(e.head.index>envelope.LastLedgerSequence)return hold(r,'expired_absence_proven_review_required');return denied('awaiting_validated_simulated_outcome');
  }
  try{c.map[r.sim_hash]=outgoingProof(row,r);if(e.sequence<=envelope.Sequence)fail('validated_sequence_not_advanced');validateAppliedReceipts(checkHistory(e,c.map));}catch(err){return hold(r,typeof err.message==='string'&&/^[a-z0-9_]{1,100}$/.test(err.message)?err.message:'validated_proof_review_required');}
  db.prepare("UPDATE burn_rehearsal_intents SET state='applied',validated_ledger=?,reconciled_ms=?,note=NULL WHERE id=? AND state IN ('pending','unknown')").run(row.ledger_index,now,r.id);
  saveCheckpoint(e);return ok({appliedSimulatedEvidence:true,intent:view(raw(id))});
 });}
 return Object.freeze({claim,prepare,recordAttempt,recordUnknown,reconcile,get:id=>view(raw(id)),active:()=>view(active()),close:()=>db.close()});
}
module.exports={createBurnRehearsal,MODE};
