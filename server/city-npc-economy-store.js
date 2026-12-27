'use strict';
// Isolated optional fictional NPC ledger. No player account/wallet/API.
// The optional first SKU uses the exact same SQLite transaction as credits.
const {DatabaseSync}=require('node:sqlite');
const {initialEconomy,validEconomy,applyCompletedDuty,publicEconomy,chooseNpcShop,applyVerifiedShopVisit,AION_MART_STOCK_SCHEMA,AION_MART_SKU,MART_STOCK_INITIAL,SHOP_PRICES}=require('../client/js/city-npc-economy-core.mjs');
const MAX_JSON=24576,STOCK=MART_STOCK_INITIAL,SKU=AION_MART_SKU,PRICE=SHOP_PRICES.mart;
const sameDuty=(a,b)=>!!a&&!!b&&['npc','seq','target','startedAt','completedAt'].every(k=>a[k]===b[k]);
function createNpcEconomyStore({filename=':memory:',db:supplied=null,stockPreview=false,storagePreview=false}={}){
 const db=supplied||new DatabaseSync(filename);
 try{
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS aion_npc_economy (
 id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL CHECK(length(state)<=${MAX_JSON})
);`);
  const get=db.prepare('SELECT state FROM aion_npc_economy WHERE id=1'),put=db.prepare('UPDATE aion_npc_economy SET state=? WHERE id=1');
  const encode=s=>{if(!validEconomy(s))throw Error('invalid game NPC economy state');const v=JSON.stringify(s);if(Buffer.byteLength(v)>MAX_JSON)throw Error('game NPC economy capacity');return v;};
  const load=()=>{const r=get.get();if(!r)throw Error('missing game NPC economy');const s=JSON.parse(r.state);if(!validEconomy(s))throw Error('invalid stored NPC economy');return s;};
  db.prepare('INSERT OR IGNORE INTO aion_npc_economy VALUES(1,?)').run(encode(initialEconomy()));load();
  let getStock,putStock,canonicalLocation,isAuthenticatedArrival;
  let getLocker,putLocker,lockerLocation,isAuthenticatedLockerReturn;const canStore=stockPreview===true&&storagePreview===true;
  function loadStock(state){
   const r=getStock.get();
   if(!r||![r.stock,r.owned,r.last_visit_seq,r.last_arrived_at,r.last_duty_completed_at].every(Number.isSafeInteger)||
     r.stock<0||r.owned<0||r.stock+r.owned!==STOCK||state.businesses.mart!==r.owned*PRICE||
     (r.owned===0?(r.last_visit_seq!==0||r.last_arrived_at!==0||r.last_duty_completed_at!==0):
       (!state.accounts['rowan-hale'].lastVisit||state.accounts['rowan-hale'].lastVisit.shop!=='mart'||
        state.accounts['rowan-hale'].lastVisit.visitSeq!==r.last_visit_seq||state.accounts['rowan-hale'].lastVisit.arrivedAt!==r.last_arrived_at||
        r.last_visit_seq<1||r.last_visit_seq>=state.revision||r.last_duty_completed_at<1||!state.lastDuty||r.last_duty_completed_at>state.lastDuty.completedAt||r.last_arrived_at<=r.last_duty_completed_at)))throw Error('invalid fictional mart stock state');
   return r;
  }
  function loadLocker(state,stock){
   const row=getLocker.get();
   if(!row||![row.stored,row.last_visit_seq,row.last_arrived_at,row.last_returned_at].every(Number.isSafeInteger)||![0,1].includes(row.stored)||row.stored>stock.owned||
    (row.stored===0?(row.last_visit_seq!==0||row.last_arrived_at!==0||row.last_returned_at!==0):(row.last_visit_seq<1||row.last_visit_seq>stock.last_visit_seq||row.last_arrived_at<1||row.last_arrived_at>stock.last_arrived_at||row.last_returned_at<=row.last_arrived_at||
      (row.last_visit_seq===stock.last_visit_seq&&(row.last_arrived_at!==stock.last_arrived_at||stock.owned!==1)))))throw Error('invalid fictional field locker state');
   return row;
  }
  if(stockPreview){
   canonicalLocation=require('../client/js/city-aion-mart-core.mjs').MART_LOCATION;
   isAuthenticatedArrival=require('./city-officer-mart-visit').isAuthenticatedMartArrival;
   // The fixed-row table is separate from v1 payroll JSON, so disabling the
   // stock preview leaves prior credits readable and does not reset stock.
   db.exec('BEGIN IMMEDIATE');
   try{
    db.exec(`CREATE TABLE IF NOT EXISTS aion_mart_stock(
      id INTEGER PRIMARY KEY CHECK(id=1), stock INTEGER NOT NULL CHECK(stock>=0 AND stock<=${STOCK}),
      owned INTEGER NOT NULL CHECK(owned>=0 AND owned<=${STOCK} AND stock+owned=${STOCK}),
      last_visit_seq INTEGER NOT NULL CHECK(last_visit_seq>=0),
      last_arrived_at INTEGER NOT NULL CHECK(last_arrived_at>=0),
      last_duty_completed_at INTEGER NOT NULL CHECK(last_duty_completed_at>=0)
    );`);
    getStock=db.prepare('SELECT stock,owned,last_visit_seq,last_arrived_at,last_duty_completed_at FROM aion_mart_stock WHERE id=1');
    putStock=db.prepare('UPDATE aion_mart_stock SET stock=?,owned=?,last_visit_seq=?,last_arrived_at=?,last_duty_completed_at=? WHERE id=1');
    if(!getStock.get()){
      if(load().businesses.mart!==0)throw Error('unmapped previous mart purchases');
      db.prepare('INSERT INTO aion_mart_stock VALUES (1,?,0,0,0,0)').run(STOCK);
    }
    loadStock(load());
    // Keep an existing receipt readable even with storage flag off. A fresh
    // disabled preview provisions no new table.
    const existingLocker=db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='aion_mart_locker'").get().n===1;
    if(canStore||existingLocker){
     lockerLocation=require('../client/js/city-aion-field-locker-core.mjs').FIELD_LOCKER;
     isAuthenticatedLockerReturn=require('./city-officer-mart-visit').isAuthenticatedMartLockerReturn;
     if(canStore)db.exec(`CREATE TABLE IF NOT EXISTS aion_mart_locker(
       id INTEGER PRIMARY KEY CHECK(id=1),stored INTEGER NOT NULL CHECK(stored>=0 AND stored<=1),
       last_visit_seq INTEGER NOT NULL CHECK(last_visit_seq>=0),last_arrived_at INTEGER NOT NULL CHECK(last_arrived_at>=0),
       last_returned_at INTEGER NOT NULL CHECK(last_returned_at>=0))`);
     getLocker=db.prepare('SELECT stored,last_visit_seq,last_arrived_at,last_returned_at FROM aion_mart_locker WHERE id=1');
     putLocker=db.prepare('UPDATE aion_mart_locker SET stored=1,last_visit_seq=?,last_arrived_at=?,last_returned_at=? WHERE id=1 AND stored=0');
     if(!getLocker.get()){if(existingLocker||!canStore)throw Error('missing existing field locker');db.prepare('INSERT INTO aion_mart_locker VALUES(1,0,0,0,0)').run();}
     const state=load();loadLocker(state,loadStock(state));
    }
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
  }
  function completedDuty(receipt){
   db.exec('BEGIN IMMEDIATE');
   try{const current=load();if(stockPreview){const st=loadStock(current);if(getLocker)loadLocker(current,st);}const next=applyCompletedDuty(current,receipt);if(next.ok){put.run(encode(next.state));if(stockPreview){const st=loadStock(next.state);if(getLocker)loadLocker(next.state,st);}}db.exec('COMMIT');return next.ok;}
   catch(e){db.exec('ROLLBACK');throw e;}
  }
  function settleMartArrival(arrival){
   if(!isAuthenticatedArrival?.(arrival)||arrival.layoutV!==canonicalLocation.layoutV||arrival.counter!==canonicalLocation.counter)return false;
   db.exec('BEGIN IMMEDIATE');
   try{
    const state=load(),stock=loadStock(state);if(getLocker)loadLocker(state,stock);const choice=chooseNpcShop(state,{npc:'rowan-hale',eligible:['mart'],need:'supplies'});
    if(!sameDuty(state.lastDuty,arrival.duty)||state.revision!==arrival.visitSeq||arrival.visitSeq<=stock.last_visit_seq||
      arrival.duty.completedAt<=stock.last_duty_completed_at||arrival.arrivedAt<=stock.last_arrived_at||arrival.departedAt<arrival.duty.completedAt||
      arrival.arrivedAt<=arrival.departedAt||!choice||choice.method!==arrival.method||choice.price!==PRICE||stock.stock<1||stock.owned>=STOCK){
     db.exec('COMMIT');return false;
    }
    const next=applyVerifiedShopVisit(state,{npc:'rowan-hale',shop:'mart',method:choice.method,visitSeq:arrival.visitSeq,arrivedAt:arrival.arrivedAt});
    if(!next.ok){db.exec('COMMIT');return false;}
    put.run(encode(next.state));
    putStock.run(stock.stock-1,stock.owned+1,arrival.visitSeq,arrival.arrivedAt,arrival.duty.completedAt);
    // Both tables must still satisfy the cross-table conservation contract.
    const committed=load(),committedStock=loadStock(committed);if(getLocker)loadLocker(committed,committedStock);db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  }
  function settleMartLockerReturn(receipt){
   if(!canStore||!isAuthenticatedLockerReturn?.(receipt)||!isAuthenticatedArrival?.(receipt.arrival)||receipt.locker!==lockerLocation||receipt.endpoint!==lockerLocation.endpoint||receipt.layoutV!==lockerLocation.layoutV)return false;
   const a=receipt.arrival;db.exec('BEGIN IMMEDIATE');
   try{const state=load(),stock=loadStock(state),locker=loadLocker(state,stock);
    // Capacity one, exact first still-owned pack only. Never fabricate the
    // identity of older carried packs. No currency or stock transfer.
    if(locker.stored!==0||stock.owned!==1||a.visitSeq!==stock.last_visit_seq||a.arrivedAt!==stock.last_arrived_at||a.duty.completedAt!==stock.last_duty_completed_at||!Number.isSafeInteger(receipt.returnedAt)||receipt.returnedAt<=a.arrivedAt){db.exec('COMMIT');return false;}
    if(putLocker.run(a.visitSeq,a.arrivedAt,receipt.returnedAt).changes!==1)throw Error('field locker write rejected');
    loadLocker(state,stock);db.exec('COMMIT');return true;
   }catch(e){db.exec('ROLLBACK');throw e;}
  }
  const lockerPublic=(r,stock)=>Object.freeze({schema:'burn-city-aion-mart-locker/1',npc:'rowan-hale',sku:SKU,location:lockerLocation.id,layoutV:lockerLocation.layoutV,owned:stock.owned,carried:stock.owned-r.stored,stored:r.stored,revision:r.stored,lastVisitSeq:r.last_visit_seq,lastArrivedAt:r.last_arrived_at,lastReturnedAt:r.last_returned_at,automaticStorage:canStore,publicStorageAuthority:false});
  const stockPublic=r=>Object.freeze({schema:AION_MART_STOCK_SCHEMA,currency:'city-credits',shop:'mart',sku:SKU,npc:'rowan-hale',stock:r.stock,owned:r.owned,unitPrice:PRICE,automaticAcquisition:true,publicPurchaseAuthority:false});
  const stockSnapshot=()=>stockPublic(loadStock(load()));
  function snapshotBundle(){
   db.exec('BEGIN');try{const state=load(),stock=loadStock(state),aionMartStock=stockPublic(stock),extra=getLocker?{aionMartLocker:lockerPublic(loadLocker(state,stock),stock)}:{};db.exec('COMMIT');return {aionEconomy:publicEconomy(state),aionMartStock,...extra};}
   catch(e){db.exec('ROLLBACK');throw e;}
  }
  return Object.freeze({completedDuty,snapshot:()=>publicEconomy(load()),...(stockPreview?{settleMartArrival,stockSnapshot,snapshotBundle,...(canStore?{settleMartLockerReturn}:{})}:{}),close(){if(!supplied)db.close();}});
 }catch(e){if(!supplied)db.close();throw e;}
}
module.exports={createNpcEconomyStore};
