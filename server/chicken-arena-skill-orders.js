'use strict';
const {randomBytes}=require('node:crypto');
const {exactlyOneMemo}=require('./treasury-tx-claims');
const {signingRequest,signedQuote,terminalHistory}=require('./chicken-arena-signing');
const {ROOST_SIGN_MINUTES,ROOST_LEDGER_WINDOW}=require('./chicken-arena-catalog');
const {balanceDelta,sameAmount,value,token}=require('./estate-liquidity-ledger');
const DEST='rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';
const ASSET=Object.freeze({currency:'4B59433300000000000000000000000000000000',issuer:'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn'});
const MEMO='burncity/roost-skill';
const KYC3_LEVEL_PRICE='290000';
const SKILLS=Object.freeze(['speed','swimming','flying','climbing']);
const SKILL_SET=new Set(SKILLS);
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const HASH=/^[A-F0-9]{64}$/;
const ORDER=/^RS[A-F0-9]{24}$/;
const uint=n=>Number.isSafeInteger(n)&&n>0&&n<=0xffffffff;
const hex=s=>Buffer.from(s).toString('hex').toUpperCase();
function priceOf(raw){
 try{return typeof raw==='string'&&/^[1-9]\d{0,14}$/.test(raw)&&token(value(raw))===raw?raw:null;}catch{return null;}
}
function normalizeSkillLevels(sku, raw){
 if(SKILL_SET.has(sku))return raw===undefined?{[sku]:1}:null;
 if(sku!=='bundle'||!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const entries=Object.entries(raw);
 if(!entries.length||entries.length>SKILLS.length||entries.some(([k,n])=>!SKILL_SET.has(k)||!Number.isInteger(n)||n<1||n>3))return null;
 return Object.fromEntries(SKILLS.filter(k=>Object.hasOwn(raw,k)).map(k=>[k,raw[k]]));
}
function priceForSkills(unit,levels){
 if(!priceOf(unit)||!levels)return null;
 return priceOf(String(BigInt(unit)*BigInt(Object.values(levels).reduce((a,b)=>a+b,0))));
}
function storedLevels(row){
 if(SKILL_SET.has(row.skill))return {[row.skill]:1};
 try{return normalizeSkillLevels(row.skill,JSON.parse(row.levels_json));}catch{return null;}
}
function makeSkillOrders({db,lookupValidatedTx,claim,price}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS roost_skills(
  bird TEXT NOT NULL REFERENCES roost_birds(id), skill TEXT NOT NULL,
  xp INTEGER NOT NULL CHECK(xp BETWEEN 0 AND 24), PRIMARY KEY(bird,skill)
 );
 CREATE TABLE IF NOT EXISTS roost_skill_orders(
  tag INTEGER PRIMARY KEY AUTOINCREMENT CHECK(tag BETWEEN 1 AND 4294967295), id TEXT NOT NULL UNIQUE,
  bird TEXT NOT NULL REFERENCES roost_birds(id), owner TEXT NOT NULL, skill TEXT NOT NULL, price TEXT NOT NULL,
  seq INTEGER NOT NULL, first_ledger INTEGER NOT NULL, last_ledger INTEGER NOT NULL, receipt TEXT UNIQUE,
  display_until INTEGER NOT NULL DEFAULT 0, expired_at INTEGER, payload_uuid TEXT, payload_link TEXT, signed_hash TEXT, levels_json TEXT
 );

 `);
 const columns=new Set(db.prepare('PRAGMA table_info(roost_skill_orders)').all().map(c=>c.name));
 for(const [k,type] of [['display_until','INTEGER NOT NULL DEFAULT 0'],['expired_at','INTEGER'],['payload_uuid','TEXT'],['payload_link','TEXT'],['signed_hash','TEXT'],['levels_json','TEXT']])
   if(!columns.has(k))db.exec('ALTER TABLE roost_skill_orders ADD COLUMN '+k+' '+type);
 db.exec(`DROP INDEX IF EXISTS roost_one_unsettled_skill_order;
   CREATE UNIQUE INDEX IF NOT EXISTS roost_skill_active_owner ON roost_skill_orders(owner) WHERE receipt IS NULL AND expired_at IS NULL;
   CREATE UNIQUE INDEX IF NOT EXISTS roost_skill_payload ON roost_skill_orders(payload_uuid);`);
 const select=db.prepare('SELECT * FROM roost_skill_orders WHERE id=? AND owner=?');
 const ownerFor=db.prepare('SELECT owner FROM roost_birds WHERE id=?');
 const points=db.prepare('SELECT xp FROM roost_skills WHERE bird=? AND skill=?');
 const empty=()=>Object.fromEntries(SKILLS.map(id=>[id,0]));
 function xpFor(id){
   const xp=empty();
   for(const r of db.prepare('SELECT skill,xp FROM roost_skills WHERE bird=?').all(id))if(SKILL_SET.has(r.skill))xp[r.skill]=r.xp;
   return xp;
 }
 function tx(r){
   return {TransactionType:'Payment',Account:r.owner,Destination:DEST,DestinationTag:r.tag,Sequence:r.seq,
     LastLedgerSequence:r.last_ledger,Amount:{...ASSET,value:r.price},
     Memos:[{Memo:{MemoType:hex(MEMO),MemoData:hex(r.id)}}]};
 }
 const start=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
 function quote(owner,bird,skill,{sequence,validatedLedger,levels,now=Date.now()}={}){
   const bundle=normalizeSkillLevels(skill,levels);
   if(!bundle)return {status:'invalid'};
   const amount=priceForSkills(price?.(),bundle);
   if(!amount)return {status:'price_not_set'};
   if(!uint(sequence)||!uint(validatedLedger)||!uint(validatedLedger+ROOST_LEDGER_WINDOW)||
     owner===DEST||owner===ASSET.issuer)return {status:'invalid'};
   return start(()=>{
     if(ownerFor.get(bird)?.owner!==owner)return {status:'not_found'};
     const active=db.prepare('SELECT * FROM roost_skill_orders WHERE owner=? AND receipt IS NULL AND expired_at IS NULL').get(owner);
     if(active)return {status:'pending',id:active.id,transaction:validatedLedger<active.last_ledger&&now<active.display_until?tx(active):null};
     if(Object.entries(bundle).some(([key,n])=>(points.get(bird,key)?.xp??0)+n*8>24))return {status:'maxed'};
     const id='RS'+randomBytes(12).toString('hex').toUpperCase();
     db.prepare('INSERT INTO roost_skill_orders(id,bird,owner,skill,price,seq,first_ledger,last_ledger,display_until,levels_json) VALUES(?,?,?,?,?,?,?,?,?,?)')
       .run(id,bird,owner,skill,amount,sequence,validatedLedger+1,validatedLedger+ROOST_LEDGER_WINDOW,now+ROOST_SIGN_MINUTES*60000,skill==='bundle'?JSON.stringify(bundle):null);
     return {status:'quoted',id,transaction:tx(select.get(id,owner))};
   });
 }
 async function settle(owner,id,hash){
   hash=typeof hash==='string'?hash.toUpperCase():'';
   if(!ORDER.test(id)||!HASH.test(hash))return {status:'invalid'};
   const row=select.get(id,owner);
   if(!row||ownerFor.get(row.bird)?.owner!==owner)return {status:'not_found'};
   const bundle=storedLevels(row);
   if(!bundle)return {status:'invalid_receipt'};
   if(row.receipt)return row.receipt===hash?{status:'paid',xp:xpFor(row.bird),levels:bundle}:{status:'already_paid'};
   let r;try{r=await lookupValidatedTx(hash);}catch{return {status:'pending'};}
   if(r?.validated!==true)return {status:'pending'};
   const t=r.tx_json??r.tx??r, m=r.meta,expected=tx(row), ledger=Number(r.ledger_index??t.ledger_index);
   if(m?.TransactionResult!=='tesSUCCESS'||String(r.hash??t.hash).toUpperCase()!==hash||!uint(ledger)||
     ledger<row.first_ledger||ledger>row.last_ledger||t.TransactionType!=='Payment'||t.Account!==owner||
     t.Destination!==DEST||t.DestinationTag!==row.tag||t.Sequence!==row.seq||t.LastLedgerSequence!==row.last_ledger||
     t.TicketSequence!==undefined||t.Paths!==undefined||t.SendMax!==undefined||t.DeliverMin!==undefined||
     ![0,0x80000000].includes(t.Flags??0)||!exactlyOneMemo(t,MEMO,id)||
     !sameAmount(expected.Amount,t.Amount??t.DeliverMax)||!sameAmount(expected.Amount,m.delivered_amount))
      return {status:'invalid_receipt'};
   try{
     if(!balanceDelta(r,DEST,ASSET).eq(value(row.price))||!balanceDelta(r,owner,ASSET).eq(value(row.price).negated()))return {status:'invalid_receipt'};
   }catch{return {status:'invalid_receipt'};}
   return start(()=>{
     const x=select.get(id,owner);
     if(!x||x.expired_at!==null||ownerFor.get(x.bird)?.owner!==owner)return {status:'not_found'};
     if(x.receipt)return x.receipt===hash?{status:'paid',xp:xpFor(x.bird),levels:bundle}:{status:'already_paid'};
     if(Object.entries(bundle).some(([key,n])=>(points.get(x.bird,key)?.xp??0)+n*8>24))return {status:'invalid_receipt'};
     if(!claim(hash,'roost-skill',id).ok)return {status:'receipt_used'};
     const add=db.prepare('INSERT INTO roost_skills(bird,skill,xp) VALUES(?,?,?) ON CONFLICT(bird,skill) DO UPDATE SET xp=xp+excluded.xp');
     for(const [key,n] of Object.entries(bundle))add.run(x.bird,key,n*8);
     db.prepare('UPDATE roost_skill_orders SET receipt=? WHERE id=? AND receipt IS NULL').run(hash,id);
     return {status:'paid',xp:xpFor(x.bird),levels:bundle};
   });
 }
 function summary(r){return {id:r.id,bird:r.bird,sku:r.skill,levels:storedLevels(r),price:r.price,firstLedger:r.first_ledger,lastLedger:r.last_ledger,
    displayUntil:r.display_until,signed:!!r.signed_hash,paid:!!r.receipt,expired:r.expired_at!==null};}
 function ordersFor(owner){return db.prepare('SELECT * FROM roost_skill_orders WHERE owner=? ORDER BY tag DESC').all(owner).map(summary);}
 function signRequestFor(owner,id,head,now=Date.now()){
  const r=select.get(id,owner);
  if(!r||r.receipt||r.expired_at!==null||r.payload_uuid||r.signed_hash||!uint(head)||head<r.first_ledger-1||
     head>=r.last_ledger||now>r.display_until||ownerFor.get(r.bird)?.owner!==owner)return null;
  return signingRequest(tx(r),'mainnet');
 }
 function bindPayload(owner,id,uuid,link){
  if(!UUID.test(uuid??''))return false;
  return db.prepare(`UPDATE OR IGNORE roost_skill_orders SET payload_uuid=?,payload_link=COALESCE(payload_link,?)
    WHERE id=? AND owner=? AND receipt IS NULL AND expired_at IS NULL AND (payload_uuid IS NULL OR payload_uuid=?)`)
    .run(uuid,link,id,owner,uuid).changes===1;
 }
 function stageSigned(owner,id,payload,maxFeeDrops){
  return start(()=>{
   const r=select.get(id,owner);
   if(!r?.payload_uuid||r.receipt||r.expired_at!==null||ownerFor.get(r.bird)?.owner!==owner)return null;
   const checked=signedQuote(payload,{uuid:r.payload_uuid,transaction:tx(r),maxFeeDrops,network:'mainnet'});
   if(!checked||(r.signed_hash&&r.signed_hash!==checked.hash))return null;
   db.prepare('UPDATE roost_skill_orders SET signed_hash=? WHERE id=?').run(checked.hash,id);
   return checked;
  });
 }
 async function resolve(owner,id,request,now=Date.now()){
  const r=select.get(id,owner);
  if(!r)return {status:'not_found'};
  if(r.receipt)return {status:'paid',xp:xpFor(r.bird),levels:storedLevels(r)};
  if(r.expired_at!==null)return {status:'expired'};
  const history=await terminalHistory(request,{...r,buyer:r.owner,account_sequence:r.seq},{destination:DEST,currency:ASSET.currency,memo:MEMO,maxWindow:ROOST_LEDGER_WINDOW});
  if(history.status==='reconcile'){
   const result=await settle(owner,id,history.hash);
   return result.status==='invalid_receipt'||result.status==='receipt_used'?{status:'review'}:result;
  }
  if(history.status!=='expired')return history;
  return start(()=>{
   const cur=select.get(id,owner);
   if(cur.receipt)return {status:'paid',xp:xpFor(cur.bird),levels:storedLevels(cur)};
   if(cur.signed_hash!==r.signed_hash)return {status:'pending'};
   db.prepare('UPDATE roost_skill_orders SET expired_at=? WHERE id=? AND expired_at IS NULL').run(now,id);
   return {status:'expired'};
  });
 }
 return {quote,settle,xpFor,ordersFor,signRequestFor,bindPayload,stageSigned,resolve,
  signingLink:(owner,id)=>select.get(id,owner)?.payload_link??null,
  signingStatus:(owner,id)=>{const r=select.get(id,owner);return r?{uuid:r.payload_uuid,hash:r.signed_hash}:null;}};
}
module.exports={makeSkillOrders,priceOf,DEST,ASSET,MEMO,SKILLS,KYC3_LEVEL_PRICE,normalizeSkillLevels,priceForSkills};
