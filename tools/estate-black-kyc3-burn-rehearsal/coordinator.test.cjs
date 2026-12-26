'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {mkdtempSync,rmSync,symlinkSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {Worker}=require('node:worker_threads');
const {createBurnRehearsal,MODE}=require('./coordinator.cjs');
const {TREASURY,BASELINE,ASSETS}=require('./evidence.cjs');
const NOW=2_000_000_000_000, SENDER='r'+'S'.repeat(28); // fictional classic-address-shaped test string; never an actual transfer
const clone=structuredClone, hash=n=>n.toString(16).padStart(64,'0').toUpperCase();
const amount=(symbol,n)=>({...ASSETS[symbol],value:n});
function ripple(symbol,before,after,{high=false,issuer=ASSETS[symbol].issuer,kind='ModifiedNode'}={}){
 const currency=ASSETS[symbol].currency,low=high?issuer:TREASURY,up=high?TREASURY:issuer;
 const balance=x=>({currency,value:high&&x!=='0'?'-'+x:x});
 const fields={Balance:balance(after),LowLimit:{issuer:low,currency},HighLimit:{issuer:up,currency}};
 return {[kind]:{LedgerEntryType:'RippleState',...(kind==='CreatedNode'?{NewFields:fields}:{FinalFields:fields,PreviousFields:{Balance:balance(before)}})}};
}
function deposit(n,symbol='BLACK',before='0',after='5',delivered='5',extra={}){
 return {validated:true,hash:hash(n),ledger_index:BASELINE+n,tx_json:{TransactionType:'Payment',Account:SENDER,Destination:TREASURY,Amount:amount(symbol,delivered),Flags:0},meta:{TransactionResult:'tesSUCCESS',TransactionIndex:0,delivered_amount:amount(symbol,delivered),AffectedNodes:[ripple(symbol,before,after,extra)]}};
}
function outgoing(intent,n,before=intent.amount,after='0',opts={}){
 const fee=intent.envelope.Fee;
 return {validated:true,hash:intent.simulationHash,ledger_index:BASELINE+n,tx_json:clone(intent.envelope),meta:{TransactionResult:'tesSUCCESS',TransactionIndex:0,delivered_amount:amount(intent.symbol,intent.amount),AffectedNodes:[ripple(intent.symbol,before,after,opts),{ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:'10000000'},FinalFields:{Account:TREASURY,Balance:(10000000n-BigInt(fee)).toString()}}}]}};
}
function evidence({rows=[],black='0',kyc='0',head=80,seq=700,fee='100',closeMs=NOW-1000}={}){
 const index=BASELINE+head,ledgerHash=hash(1000000+head),h={headHash:ledgerHash},marker={page:2};
 const historyBase={validated:true,account:TREASURY,ledger_index_min:BASELINE+1,ledger_index_max:index};
 const linesBase={validated:true,account:TREASURY,ledger_index:index,ledger_hash:ledgerHash};
 const line=(s,balance)=>({account:ASSETS[s].issuer,currency:ASSETS[s].currency,balance,freeze:false,freeze_peer:false,deep_freeze:false,deep_freeze_peer:false});
 return {mode:MODE,network:'isolated-simulated-xrpl',account:TREASURY,head:{validated:true,index,hash:ledgerHash,closeMs},completeLedgers:`1-${index}`,
 historyPages:[{...h,requestedMarker:null,response:{...historyBase,transactions:rows.slice(0,1),marker}},{...h,requestedMarker:marker,response:{...historyBase,transactions:rows.slice(1)}}],
 linePages:[{...h,requestedMarker:null,response:{...linesBase,lines:[line('BLACK',black)],marker}},{...h,requestedMarker:marker,response:{...linesBase,lines:[line('KYC3',kyc)]}}],
 accountInfo:{validated:true,ledger_index:index,ledger_hash:ledgerHash,account_data:{Account:TREASURY,Sequence:seq,Balance:'10000000'}},feeGuard:{mode:MODE,ledger_hash:ledgerHash,unencumberedDrops:fee}};
}
const open=path=>createBurnRehearsal({databasePath:path,mode:MODE});
const withMem=fn=>{const c=open(':memory:');try{return fn(c);}finally{c.close();}};
const config={now:NOW,feeDrops:'12'},fresh={now:NOW};
const one=()=>evidence({rows:[deposit(1)],black:'5'});
function claim(c,e=one()){const r=c.claim(e,config);assert.ok(r.intent,JSON.stringify(r));assert.equal(r.simulationOnly,true);assert.equal(r.actualSubmission,false);return r.intent;}
function prepare(c,i,e=one()){const r=c.prepare(i.id,e,fresh);assert.ok(r.intent?.simulationHash,JSON.stringify(r));assert.equal(r.actualSubmission,false);assert.equal(r.simulatedFingerprintOnly,true);return r.intent;}
function attempt(c,i,e=one()){const r=c.recordAttempt(i.id,e,fresh);assert.equal(r.recordedOnly,true,JSON.stringify(r));assert.equal(r.actualSubmission,false);return r.intent;}
function pending(c,e=one()){return attempt(c,prepare(c,claim(c,e),e),e);}
function denied(r,reason){assert.equal(r.actualSubmission,false);assert.equal(r.simulationOnly,true);assert.ok(r.blocked,JSON.stringify(r));if(reason)assert.equal(r.blocked,reason);}
function snapshotWithReturn(i,tx=outgoing(i,81),opts={}){return evidence({rows:[deposit(1),tx],black:'0',head:82,seq:701,...opts});}
function tmp(){const dir=mkdtempSync(join(tmpdir(),'black-kyc3-rehearsal-'));return {dir,path:join(dir,'isolated.burn-rehearsal.sqlite'),clean:()=>rmSync(dir,{recursive:true,force:true})};}

test('both direct assets, exact amount, one intent, distinct claims, reciprocal issuer returns and fee only',()=>withMem(c=>{
 const a=deposit(1,'BLACK','0','5','5',{kind:'CreatedNode'}),b=deposit(2,'BLACK','5','7.25','2.25'),k=deposit(3,'KYC3','0','0.00031','0.00031',{high:true});
 const initial=evidence({rows:[a,b,k],black:'7.25',kyc:'0.00031'}),first=pending(c,initial);
 assert.deepEqual(first.envelope,{TransactionType:'Payment',Account:TREASURY,Destination:ASSETS.BLACK.issuer,Amount:amount('BLACK','7.25'),Flags:0,Fee:'12',Sequence:700,LastLedgerSequence:BASELINE+90});
 assert.equal(first.receipts.length,2);assert.deepEqual(first.receipts.map(x=>x.hash),[a.hash,b.hash]);denied(c.claim(initial,config),'open_intent_requires_reconciliation');
 const ret=outgoing(first,81,'7.25','0',{kind:'DeletedNode'}),nextEvidence=evidence({rows:[a,b,k,ret],black:'0',kyc:'0.00031',head:82,seq:701});
 const applied=c.reconcile(first.id,nextEvidence,fresh);assert.equal(applied.appliedSimulatedEvidence,true,JSON.stringify(applied));assert.equal(applied.intent.state,'applied');assert.equal(applied.intent.validatedLedger,BASELINE+81);
 assert.equal(c.reconcile(first.id,nextEvidence,fresh).alreadyApplied,true);
 const second=pending(c,nextEvidence);assert.equal(second.symbol,'KYC3');assert.equal(second.amount,'0.00031');assert.deepEqual(second.receipts.map(x=>x.hash),[k.hash]);assert.equal(second.envelope.Destination,ASSETS.KYC3.issuer);assert.notEqual(second.id,first.id);
 const ret2=outgoing(second,83,'0.00031','0',{high:true}),doneEvidence=evidence({rows:[a,b,k,ret,ret2],head:84,seq:702});
 const secondProof=c.reconcile(second.id,doneEvidence,fresh);assert.equal(secondProof.appliedSimulatedEvidence,true,JSON.stringify(secondProof));assert.equal(c.claim(doneEvidence,config).idle,true);assert.equal(c.active(),null);
}));

test('wrong issuer ignored, no unexplained balance, no incoming conversion/partial/path or nominal substitution',()=>{
 const wrong=deposit(1,'BLACK','0','5','5',{issuer:'rWrongIssuer'});wrong.tx_json.Amount.issuer='rWrongIssuer';wrong.meta.delivered_amount.issuer='rWrongIssuer';
 withMem(c=>assert.equal(c.claim(evidence({rows:[wrong]}),config).idle,true));
 withMem(c=>denied(c.claim(evidence({rows:[wrong],black:'5'}),config),'balance_does_not_reconcile'));
 for(const mutate of [r=>r.tx_json.TransactionType='OfferCreate',r=>r.tx_json.Flags=131072,r=>r.tx_json.Flags=2147614720,r=>r.tx_json.Paths=[],r=>r.tx_json.SendMax='1',r=>r.tx_json.DeliverMin=amount('BLACK','1'),r=>r.tx_json.Amount.value='9',r=>r.meta.delivered_amount.value='4',r=>r.tx_json.Destination=SENDER,r=>r.tx_json.Account=TREASURY,r=>r.tx_json.Amount.issuer=ASSETS.KYC3.issuer]){
  const r=deposit(1);mutate(r);withMem(c=>{denied(c.claim(evidence({rows:[r],black:'5'}),config),'unclassified_or_nondirect_credit');assert.equal(c.active(),null);});
 }
 const canonical=deposit(1);canonical.tx_json.Flags=2147483648;withMem(c=>assert.equal(claim(c,evidence({rows:[canonical],black:'5'})).amount,'5'));
});

test('actual target chain, duplicate metadata, unexplained debit, frozen line and exact precision fail closed',()=>{
 const mismatch=deposit(2,'BLACK','0','2','2');withMem(c=>denied(c.claim(evidence({rows:[deposit(1),mismatch],black:'7'}),config),'target_balance_chain_conflict'));
 const duplicate=deposit(1);duplicate.meta.AffectedNodes.push(clone(duplicate.meta.AffectedNodes[0]));withMem(c=>denied(c.claim(evidence({rows:[duplicate],black:'5'}),config),'duplicate_target_trustline_delta'));
 const debit=deposit(2,'BLACK','5','2','3');debit.tx_json.Account=TREASURY;debit.tx_json.Destination=ASSETS.BLACK.issuer;
 withMem(c=>denied(c.claim(evidence({rows:[deposit(1),debit],black:'2'}),config),'unreconciled_debit'));
 const frozen=one();frozen.linePages[0].response.lines[0].freeze_peer=true;withMem(c=>denied(c.claim(frozen,config),'frozen_trustline'));
 const malformed=one();malformed.linePages[0].response.lines[0].freeze='true';withMem(c=>denied(c.claim(malformed,config),'malformed_trustline_flags'));
 const precision='12345678901234567';withMem(c=>denied(c.claim(evidence({rows:[deposit(1,'BLACK','0',precision,precision)],black:precision}),config),'non_exact_token_precision'));
});

test('full fresh pinned evidence, mode, all pages, ranges, markers, duplicates and exact account pin required',()=>{
 for(const mutate of [s=>s.mode='production',s=>s.network='mainnet',s=>s.account=SENDER,s=>s.head.validated=false,s=>s.head.closeMs=NOW-50000,s=>s.head.closeMs=NOW+1,s=>s.completeLedgers=`1-${BASELINE},${BASELINE+2}-${s.head.index}`,s=>s.historyPages.pop(),s=>s.historyPages[1].requestedMarker={page:3},s=>s.historyPages[1].response.marker={page:2},s=>s.historyPages[0].response.ledger_index_min=BASELINE+2,s=>s.historyPages[1].headHash=hash(99),s=>s.linePages[0].response.ledger_hash=hash(99),s=>s.accountInfo.account_data.Account=SENDER,s=>s.accountInfo.ledger_hash=hash(99),s=>s.feeGuard.ledger_hash=hash(99),s=>s.historyPages[0].response.transactions[0].validated=false,s=>s.historyPages[1].response.transactions.push(deposit(1)),s=>s.historyPages[1].response.transactions.push({...deposit(1),hash:hash(50)}),s=>s.linePages[1].response.lines=[]]){
  const s=one();mutate(s);withMem(c=>{denied(c.claim(s,config));assert.equal(c.active(),null);});
 }
});

test('durable restart, idempotent simulated fingerprint/attempt, unknown outcome, exact reconciliation',()=>{
 const t=tmp();let c;try{
  c=open(t.path);const i=claim(c);c.close();c=open(t.path);assert.deepEqual(c.get(i.id),i);
  const prepared=prepare(c,i);assert.equal(prepared.state,'prepared');assert.equal(typeof c.submit,'undefined');assert.equal(typeof c.sign,'undefined');assert.equal(prepared.tx_blob,undefined);c.close();c=open(t.path);
  assert.equal(c.prepare(i.id,one(),fresh).alreadyPrepared,true);assert.equal(c.get(i.id).simulationHash,prepared.simulationHash);
  const p=attempt(c,prepared);c.close();c=open(t.path);assert.equal(c.recordAttempt(i.id,one(),fresh).alreadyRecorded,true);assert.equal(c.get(i.id).state,'pending');
  assert.equal(c.recordUnknown(i.id).intent.state,'unknown');c.close();c=open(t.path);assert.equal(c.recordUnknown(i.id).alreadyRecorded,true);
  denied(c.reconcile(i.id,evidence({rows:[deposit(1)],black:'5',head:81}),fresh),'awaiting_validated_simulated_outcome');denied(c.claim(one(),config),'open_intent_requires_reconciliation');
  const proof=snapshotWithReturn(p,outgoing(p,82),{head:83});const confirmed=c.reconcile(i.id,proof,fresh);assert.equal(confirmed.appliedSimulatedEvidence,true,JSON.stringify(confirmed));c.close();c=open(t.path);assert.equal(c.get(i.id).state,'applied');assert.equal(c.claim(proof,config).idle,true);
 }finally{c?.close();t.clean();}
});

test('one open intent and unique receipt across concurrent independent connections',async()=>{
 const t=tmp();let init;const workers=[];try{
  init=open(t.path);init.close();init=null;
  const entry=require.resolve('./coordinator.cjs'),script=`const {parentPort,workerData}=require('node:worker_threads');const {createBurnRehearsal,MODE}=require(workerData.entry);const c=createBurnRehearsal({databasePath:workerData.path,mode:MODE});parentPort.postMessage('ready');parentPort.once('message',()=>{try{parentPort.postMessage(c.claim(workerData.evidence,workerData.config));}finally{c.close();}});`;
  const results=[],ready=[];
  for(let i=0;i<2;i++){const w=new Worker(script,{eval:true,workerData:{entry,path:t.path,evidence:one(),config}});workers.push(w);ready.push(new Promise((resolve,reject)=>{w.once('error',reject);w.once('message',m=>{assert.equal(m,'ready');resolve();});}));results.push(new Promise((resolve,reject)=>{w.on('error',reject);w.on('message',m=>{if(m!=='ready')resolve(m);});}));}
  await Promise.all(ready);workers.forEach(w=>w.postMessage('go'));const out=await Promise.all(results);
  assert.equal(out.filter(x=>x.intent).length,1);assert.equal(out.filter(x=>x.blocked).length,1);
  init=open(t.path);assert.equal(init.active().receipts.length,1);init.close();init=null;
  const db=new DatabaseSync(t.path,{readOnly:true});try{assert.equal(db.prepare('SELECT COUNT(*) n FROM burn_rehearsal_intents').get().n,1);assert.equal(db.prepare('SELECT COUNT(*) n FROM burn_rehearsal_receipts').get().n,1);}finally{db.close();}
 }finally{init?.close();await Promise.all(workers.map(w=>w.terminate()));t.clean();}
});

test('fee caps/headroom, stale claim, changed receipts or sequence block before simulated attempt',()=>{
 for(const feeDrops of ['0','101','1.5','001','-1','1000000'])withMem(c=>denied(c.claim(one(),{now:NOW,feeDrops}),'simulated_fee_cap_or_headroom'));
 withMem(c=>denied(c.claim(evidence({rows:[deposit(1)],black:'5',fee:'11'}),config),'simulated_fee_cap_or_headroom'));
 for(const s of [evidence({rows:[deposit(1)],black:'5',head:84}),evidence({rows:[deposit(1)],black:'5',head:81,seq:701}),evidence({rows:[deposit(1)],black:'5',head:81,fee:'1'}),evidence({rows:[deposit(1),deposit(81,'BLACK','5','6','1')],black:'6',head:81})])withMem(c=>{
  const i=prepare(c,claim(c));denied(c.recordAttempt(i.id,s,fresh));assert.equal(c.get(i.id).state,'held');denied(c.claim(one(),config),'open_intent_requires_reconciliation');
 });
});

test('checkpoint prohibits old head, same-ledger fork, revised or omitted historical receipts',()=>withMem(c=>{
 const i=claim(c);
 const prior=evidence({rows:[deposit(1)],black:'5',head:79});denied(c.prepare(i.id,prior,fresh),'stale_or_conflicting_history_checkpoint');
 const sameHead=one();sameHead.head.hash=hash(999);sameHead.historyPages.forEach(x=>x.headHash=sameHead.head.hash);sameHead.linePages.forEach(x=>{x.headHash=sameHead.head.hash;x.response.ledger_hash=sameHead.head.hash;});sameHead.accountInfo.ledger_hash=sameHead.head.hash;sameHead.feeGuard.ledger_hash=sameHead.head.hash;
 denied(c.prepare(i.id,sameHead,fresh),'stale_or_conflicting_history_checkpoint');
 const changed=evidence({rows:[deposit(1,'BLACK','0','6','6')],black:'6',head:81});denied(c.prepare(i.id,changed,fresh),'stale_or_conflicting_history_checkpoint');
 const missing=evidence({head:81});denied(c.prepare(i.id,missing,fresh),'stale_or_conflicting_history_checkpoint');assert.equal(c.get(i.id).state,'claimed');assert.equal(prepare(c,i).state,'prepared');
}));

test('outgoing exact transaction envelope, delivered asset, fee-only XRP movement and no second trustline',()=>{
 const mutations=[
  r=>r.tx_json.Account=SENDER,r=>r.tx_json.Destination=SENDER,r=>r.tx_json.Amount.issuer=ASSETS.KYC3.issuer,r=>r.tx_json.Amount.value='4',r=>r.tx_json.Amount='5',r=>r.tx_json.Amount.extra='unexpected',r=>r.tx_json.Flags=131072,r=>r.tx_json.Paths=[],r=>r.tx_json.SendMax='1',r=>r.tx_json.DeliverMin=amount('BLACK','1'),r=>r.tx_json.DestinationTag=0,r=>r.tx_json.Memos=[],r=>r.tx_json.TicketSequence=1,r=>r.tx_json.Fee='101',r=>r.tx_json.Sequence++,r=>r.tx_json.LastLedgerSequence++,r=>r.meta.delivered_amount.value='4',r=>r.meta.delivered_amount.extra='unexpected',r=>r.meta.AffectedNodes[0].ModifiedNode.FinalFields.Balance.value='1',r=>r.meta.AffectedNodes[1].ModifiedNode.FinalFields.Balance='9999900',r=>r.meta.AffectedNodes.pop(),r=>r.meta.AffectedNodes.push(ripple('KYC3','0','1')),r=>r.meta.AffectedNodes.push({ModifiedNode:{LedgerEntryType:'Offer',FinalFields:{}}}),r=>r.meta.AffectedNodes.push({ModifiedNode:{LedgerEntryType:'AccountRoot',FinalFields:{Account:SENDER,Balance:'1'},PreviousFields:{Balance:'0'}}}),r=>r.meta.TransactionResult='tecPATH_DRY',r=>r.ledger_index=BASELINE+91];
 for(const mutate of mutations)withMem(c=>{const i=pending(c),r=outgoing(i,81);mutate(r);const head=Math.max(82,r.ledger_index-BASELINE);denied(c.reconcile(i.id,snapshotWithReturn(i,r,{head}),fresh));assert.equal(c.get(i.id).state,'held');assert.equal(c.get(i.id).receipts.length,1);denied(c.claim(one(),config),'open_intent_requires_reconciliation');denied(c.prepare(i.id,one(),fresh),'intent_not_claimed');});
 withMem(c=>{const i=pending(c),r=outgoing(i,81);r.tx_json.DeliverMax=r.tx_json.Amount;delete r.tx_json.Amount;assert.equal(c.reconcile(i.id,snapshotWithReturn(i,r),fresh).appliedSimulatedEvidence,true);});
 withMem(c=>{const i=pending(c);denied(c.reconcile(i.id,snapshotWithReturn(i,outgoing(i,81),{seq:700}),fresh),'validated_sequence_not_advanced');assert.equal(c.get(i.id).state,'held');});
});

test('uncertain/expired/failure never re-sign, reuse or release receipts; incomplete scan holds pending',()=>withMem(c=>{
 const i=pending(c);c.recordUnknown(i.id);const gap=evidence({rows:[deposit(1)],black:'5',head:92});gap.completeLedgers='1-2';
 denied(c.reconcile(i.id,gap,fresh),'ledger_history_gap');assert.equal(c.get(i.id).state,'unknown');
 const missing=evidence({rows:[deposit(1)],black:'5',head:92});denied(c.reconcile(i.id,missing,fresh),'expired_absence_proven_review_required');assert.equal(c.get(i.id).state,'held');
 denied(c.recordAttempt(i.id,missing,fresh),'intent_not_prepared');denied(c.claim(missing,config),'open_intent_requires_reconciliation');assert.equal(c.get(i.id).receipts.length,1);
}));

test('dedicated DB only and no real transport/signer entry',()=>{
 const t=tmp();try{
  assert.throws(()=>createBurnRehearsal({mode:'production',databasePath:t.path}),/simulation_only_mode_required/);
  assert.throws(()=>open(join(t.dir,'shop.db')),/dedicated_rehearsal_database_required/);
  const foreign=new DatabaseSync(t.path);foreign.exec('CREATE TABLE other(data TEXT); INSERT INTO other VALUES (\'preserve\')');foreign.close();assert.throws(()=>open(t.path),/foreign_database_refused/);
  const read=new DatabaseSync(t.path,{readOnly:true});assert.equal(read.prepare('SELECT data FROM other').get().data,'preserve');read.close();
  const link=join(t.dir,'link.burn-rehearsal.sqlite');symlinkSync(t.path,link);assert.throws(()=>open(link),/dedicated_rehearsal_database_required/);
  const oldFetch=globalThis.fetch;globalThis.fetch=()=>assert.fail('no network');try{withMem(c=>{assert.deepEqual(Object.keys(c).sort(),['active','claim','close','get','prepare','reconcile','recordAttempt','recordUnknown']);const i=pending(c);assert.equal(i.envelope.TransactionType,'Payment');assert.equal(i.envelope.Amount.issuer,ASSETS.BLACK.issuer);assert.equal(i.envelope.Account,TREASURY);assert.equal(i.envelope.Paths,undefined);assert.ok(i.simulationHash);});}finally{globalThis.fetch=oldFetch;}
 }finally{t.clean();}
});

test('ledger failure metadata cannot conceal a target balance change or malformed currency',()=>{
 const failed=deposit(1);failed.meta.TransactionResult='tecPATH_DRY';withMem(c=>denied(c.claim(evidence({rows:[failed],black:'5'}),config),'failed_transaction_target_delta'));
 const other=deposit(1);other.meta.TransactionResult='terRETRY';withMem(c=>denied(c.claim(evidence({rows:[other],black:'5'}),config),'invalid_transaction_history'));
 const malformed=deposit(1);delete malformed.meta.AffectedNodes[0].ModifiedNode.FinalFields.Balance.currency;withMem(c=>denied(c.claim(evidence({rows:[malformed],black:'5'}),config),'malformed_target_trustline'));
 const neutral=deposit(2,'BLACK','5','5','0');neutral.meta.TransactionResult='tecPATH_DRY';withMem(c=>assert.equal(claim(c,evidence({rows:[deposit(1),neutral],black:'5'})).amount,'5'));
});

test('atomic claim rollback even if second receipt insert fails; no partial reservation',()=>{
 const t=tmp();let c;try{
  c=open(t.path);c.close();c=null;
  // Deliberately fault the dedicated test DB at the second receipt insert.
  const db=new DatabaseSync(t.path);db.exec(`CREATE TRIGGER test_fail_second BEFORE INSERT ON burn_rehearsal_receipts WHEN NEW.hash='${hash(2)}' BEGIN SELECT RAISE(ABORT,'simulated_write_fault'); END;`);db.close();
  c=open(t.path);const e=evidence({rows:[deposit(1),deposit(2,'BLACK','5','6','1')],black:'6'});denied(c.claim(e,config));assert.equal(c.active(),null);c.close();c=null;
  const proof=new DatabaseSync(t.path);assert.equal(proof.prepare('SELECT COUNT(*) n FROM burn_rehearsal_intents').get().n,0);assert.equal(proof.prepare('SELECT COUNT(*) n FROM burn_rehearsal_receipts').get().n,0);assert.equal(proof.prepare('SELECT COUNT(*) n FROM burn_rehearsal_checkpoint').get().n,0);proof.exec('DROP TRIGGER test_fail_second');proof.close();
  c=open(t.path);assert.equal(claim(c,e).receipts.length,2);
 }finally{c?.close();t.clean();}
});

test('malformed durable receipt/fingerprint cannot be used after restart',()=>{
 const t=tmp();let c;try{
  c=open(t.path);const i=claim(c);c.close();c=null;
  const db=new DatabaseSync(t.path);db.prepare('UPDATE burn_rehearsal_receipts SET amount=? WHERE hash=?').run('4',hash(1));db.close();
  c=open(t.path);denied(c.prepare(i.id,one(),fresh),'corrupt_rehearsal_receipts');c.close();c=null;
  const repair=new DatabaseSync(t.path);repair.prepare('UPDATE burn_rehearsal_receipts SET amount=? WHERE hash=?').run('5',hash(1));repair.close();
  c=open(t.path);const p=prepare(c,i);c.close();c=null;
  const corrupt=new DatabaseSync(t.path);corrupt.prepare('UPDATE burn_rehearsal_intents SET sim_hash=? WHERE id=?').run(hash(9999),p.id);corrupt.close();
  c=open(t.path);denied(c.recordAttempt(p.id,one(),fresh),'corrupt_rehearsal_fingerprint');
 }finally{c?.close();t.clean();}
});

test('same-head close time cannot be relabelled, clock cannot run backwards, and state ordering is enforced',()=>withMem(c=>{
 const i=claim(c);denied(c.reconcile(i.id,one(),fresh),'intent_not_pending');denied(c.recordAttempt(i.id,one(),fresh),'intent_not_prepared');
 const relabel=one();relabel.head.closeMs+=1;denied(c.prepare(i.id,relabel,fresh),'stale_or_conflicting_history_checkpoint');
 denied(c.prepare(i.id,one(),{now:NOW-1}),'stale_simulated_clock');const p=prepare(c,i);
 denied(c.recordAttempt(p.id,one(),{now:NOW-1}),'stale_simulated_clock');const active=attempt(c,p);
 denied(c.reconcile(active.id,one(),{now:NOW-1}),'stale_simulated_clock');assert.equal(c.get(i.id).state,'pending');
}));

test('a full pinned history cannot retroactively acquire a transaction after recording its absence',()=>withMem(c=>{
 const i=pending(c),emptyThrough=evidence({rows:[deposit(1)],black:'5',head:81});
 denied(c.reconcile(i.id,emptyThrough,fresh),'awaiting_validated_simulated_outcome');
 // Exact otherwise-valid outgoing introduced into already pinned ledger 81.
 denied(c.reconcile(i.id,snapshotWithReturn(i),fresh),'stale_or_conflicting_history_checkpoint');assert.equal(c.get(i.id).state,'pending');
 const later=snapshotWithReturn(i,outgoing(i,82),{head:83});assert.equal(c.reconcile(i.id,later,fresh).appliedSimulatedEvidence,true);
}));

test('fee cap inclusive, expiry boundary and truthful validated failure retain the claim',()=>{
 withMem(c=>{const r=c.claim(one(),{now:NOW,feeDrops:'100'});assert.equal(r.intent.envelope.Fee,'100');});
 withMem(c=>{const i=pending(c),atExpiry=evidence({rows:[deposit(1)],black:'5',head:90});denied(c.reconcile(i.id,atExpiry,fresh),'awaiting_validated_simulated_outcome');assert.equal(c.get(i.id).state,'pending');const expired=evidence({rows:[deposit(1)],black:'5',head:91});denied(c.reconcile(i.id,expired,fresh),'expired_absence_proven_review_required');assert.equal(c.get(i.id).state,'held');});
 withMem(c=>{const i=pending(c),failed=outgoing(i,81);failed.meta.TransactionResult='tecPATH_DRY';delete failed.meta.delivered_amount;failed.meta.AffectedNodes.shift();const e=snapshotWithReturn(i,failed,{black:'5'});denied(c.reconcile(i.id,e,fresh),'validated_failure_held');assert.equal(c.get(i.id).state,'held');assert.equal(c.get(i.id).receipts.length,1);});
});


test('same validated hash cannot relabel account sequence, balance, fee guard or target line flags',()=>withMem(c=>{
 const i=claim(c);for(const mutate of [s=>s.accountInfo.account_data.Sequence++,s=>s.accountInfo.account_data.Balance='20000000',s=>s.feeGuard.unencumberedDrops='99',s=>s.linePages[0].response.lines[0].freeze=true]){
  const s=one();mutate(s);denied(c.prepare(i.id,s,fresh),'stale_or_conflicting_history_checkpoint');assert.equal(c.get(i.id).state,'claimed');
 }
 assert.equal(prepare(c,i).state,'prepared');
}));
