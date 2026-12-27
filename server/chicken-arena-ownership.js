'use strict';

// Internal, offline-testable purchase ledger. Nothing in this module exposes a
// route, calls Xaman, moves money, or awards anything based on a match.
const { DatabaseSync } = require('node:sqlite');
const { randomBytes } = require('node:crypto');
const { isValidClassicAddress, getBalanceChanges } = require('xrpl');
const { CATALOG, ISSUER, CURRENCY, MEMO, ROOST_SIGN_MINUTES, ROOST_LEDGER_WINDOW, checkPurchaseReceipt } = require('./chicken-arena-catalog');
const Claims = require('./treasury-tx-claims');
const {makeSkillOrders}=require('./chicken-arena-skill-orders');
const {ROOST_FINISHES, ROOST_ACCESSORIES, roostCompanionName} = require('../client/js/chicken-arena-core.mjs');
const { signingRequest, signedQuote, terminalHistory } = require('./chicken-arena-signing');

const UINT = 0xffffffff;
const positive32 = n => Number.isSafeInteger(n) && n > 0 && n <= UINT;
const HASH = /^[A-F0-9]{64}$/;
const ORDER = /^RC[A-F0-9]{24}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hex = s => Buffer.from(s, 'utf8').toString('hex').toUpperCase();

// With Destination == issuer, the Payment field can describe a counterparty,
// not the actual issue moved. Inspect the buyer's exact BLACK line as well.
function returnedIssuerUnits(meta, buyer, amount) {
  const nodes = meta?.AffectedNodes;
  if (!Array.isArray(nodes)) return false;
  const matches = [];
  for (const wrapper of nodes) {
    const node = wrapper?.ModifiedNode || wrapper?.DeletedNode;
    const f = node?.FinalFields;
    if (node?.LedgerEntryType !== 'RippleState' || f?.Balance?.currency !== CURRENCY) continue;
    const low = f.LowLimit?.issuer, high = f.HighLimit?.issuer;
    if (!((low === buyer && high === ISSUER) || (high === buyer && low === ISSUER))) continue;
    const final = f.Balance.value;
    if (typeof final !== 'string' || !/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(final)) return false;
    const isZero = /^-?0+(?:\.0+)?(?:[eE][+-]?\d+)?$/.test(final);
    if (!isZero && (final.startsWith('-') !== (high === buyer))) return false;
    if (wrapper.DeletedNode && !isZero) return false;
    matches.push(wrapper);
  }
  if (matches.length !== 1) return false;
  try {
    const debit = getBalanceChanges({AffectedNodes:matches}).find(x=>x.account===buyer)?.balances;
    return debit?.length === 1 && debit[0].issuer === ISSUER && debit[0].value === '-'+amount;
  } catch { return false; }
}

function openOwnership({ file, network, lookupValidatedTx, claim = Claims.claim, skillPrice=()=>null }) {
  // The adapter must get transactions from the server's configured mainnet
  // client. Never pass a tx/result supplied by a browser into settlement.
  if (!file || network !== 'mainnet' || typeof lookupValidatedTx !== 'function') throw new Error('ownership_config');
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS roost_orders (
      tag INTEGER PRIMARY KEY AUTOINCREMENT CHECK(tag BETWEEN 1 AND 4294967295),
      id TEXT NOT NULL UNIQUE, buyer TEXT NOT NULL, sku TEXT NOT NULL,
      account_sequence INTEGER NOT NULL, first_ledger INTEGER NOT NULL, last_ledger INTEGER NOT NULL,
      created_at INTEGER NOT NULL, display_until INTEGER NOT NULL,
      tx_hash TEXT UNIQUE, expired_at INTEGER, payload_uuid TEXT, signed_hash TEXT
    );
    CREATE TABLE IF NOT EXISTS roost_birds (
      id TEXT PRIMARY KEY REFERENCES roost_orders(id), owner TEXT NOT NULL,
      sku TEXT NOT NULL, finish TEXT NOT NULL, face TEXT NOT NULL DEFAULT 'none',
      neck TEXT NOT NULL DEFAULT 'none', acquired_at INTEGER NOT NULL,
      name TEXT NOT NULL DEFAULT 'Deckhand', wardrobe_revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS roost_birds_by_owner ON roost_birds(owner,acquired_at);
  `);
  // A draft database created before signing support still opens with all
  // unsettled orders intact.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns=new Set(db.prepare('PRAGMA table_info(roost_orders)').all().map(x=>x.name));
    for(const [column,type] of [['expired_at','INTEGER'],['payload_uuid','TEXT'],['signed_hash','TEXT'],['payload_link','TEXT']]){
      if(!columns.has(column))db.exec('ALTER TABLE roost_orders ADD COLUMN '+column+' '+type);
    }
    const birdColumns=new Set(db.prepare('PRAGMA table_info(roost_birds)').all().map(x=>x.name));
    if(!birdColumns.has('name'))db.exec("ALTER TABLE roost_birds ADD COLUMN name TEXT NOT NULL DEFAULT 'Deckhand'");
    if(!birdColumns.has('wardrobe_revision'))db.exec('ALTER TABLE roost_birds ADD COLUMN wardrobe_revision INTEGER NOT NULL DEFAULT 0');
    // Per-bird character look + laser (t649u). Defaults keep every existing row looking as before.
    for(const [column,ddl] of [['look_alignment','INTEGER NOT NULL DEFAULT 0'],['look_temperament','INTEGER NOT NULL DEFAULT 0'],['look_fear','INTEGER NOT NULL DEFAULT 0'],['look_intensity','INTEGER NOT NULL DEFAULT 60'],['laser','INTEGER NOT NULL DEFAULT 0']]){
      if(!birdColumns.has(column))db.exec('ALTER TABLE roost_birds ADD COLUMN '+column+' '+ddl);
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS roost_open_quote ON roost_orders(buyer) WHERE tx_hash IS NULL AND expired_at IS NULL');
    db.exec('DROP INDEX IF EXISTS roost_one_open_per_buyer');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS roost_payload_uuid ON roost_orders(payload_uuid)');
    db.exec('COMMIT');
  } catch(err){ db.exec('ROLLBACK');db.close();throw err; }
  const skills=makeSkillOrders({db,lookupValidatedTx,claim,price:skillPrice});
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); db.exec('COMMIT'); return value; }
    catch (err) { db.exec('ROLLBACK'); throw err; }
  };
  const rowFor = db.prepare('SELECT * FROM roost_orders WHERE buyer=? AND id=?');
  const birdFor = db.prepare('SELECT * FROM roost_birds WHERE owner=? AND id=?');
  const summary = row => ({
    id: row.id, sku: row.sku, displayUntil: row.display_until,
    firstLedger: row.first_ledger, lastLedger: row.last_ledger,
    paid: row.tx_hash !== null, expired: row.expired_at !== null && row.tx_hash === null,
    signed: row.signed_hash !== null,
  });
  const instructions = row => ({
    TransactionType:'Payment', Account:row.buyer, Destination:ISSUER,
    DestinationTag:row.tag, Sequence:row.account_sequence, LastLedgerSequence:row.last_ledger,
    Amount:{currency:CURRENCY,issuer:ISSUER,value:CATALOG[row.sku].amount},
    Memos:[{Memo:{MemoType:hex(MEMO),MemoData:hex(row.id)}}],
  });

  // Quote recovery always returns the original ledger lock. The presentation
  // deadline is not permission to create a replacement payable order.
  function quote(buyer, sku, { sequence, validatedLedger, now = Date.now() }) {
    if (!isValidClassicAddress(buyer) || buyer === ISSUER || !Object.hasOwn(CATALOG,sku) ||
        !positive32(sequence) || !positive32(validatedLedger) || !positive32(validatedLedger+ROOST_LEDGER_WINDOW)) throw new Error('invalid_quote');
    return transaction(() => {
      let row = db.prepare('SELECT * FROM roost_orders WHERE buyer=? AND tx_hash IS NULL AND expired_at IS NULL').get(buyer);
      const reused = !!row;
      if (!row) {
        const id = 'RC' + randomBytes(12).toString('hex').toUpperCase();
        db.prepare('INSERT INTO roost_orders(id,buyer,sku,account_sequence,first_ledger,last_ledger,created_at,display_until) VALUES(?,?,?,?,?,?,?,?)')
          .run(id,buyer,sku,sequence,validatedLedger+1,validatedLedger+ROOST_LEDGER_WINDOW,now,now+ROOST_SIGN_MINUTES*60000);
        row = rowFor.get(buyer,id);
      }
      const current = validatedLedger < row.last_ledger && now <= row.display_until;
      return { order:summary(row), reused, transaction:current && !row.signed_hash ? instructions(row) : null };
    });
  }

  function signRequestFor(buyer,id,validatedLedger,now=Date.now()){
    const row=rowFor.get(buyer,id);
    if(!row || row.tx_hash || row.expired_at!==null || row.signed_hash || row.payload_uuid ||
       !positive32(validatedLedger) || validatedLedger<row.first_ledger-1 || validatedLedger>=row.last_ledger || now>row.display_until) return null;
    return signingRequest(instructions(row),network);
  }

  function bindPayload(buyer,id,uuid,link=null){
    if(typeof uuid!=='string'||!UUID.test(uuid))return false;
    return transaction(()=>{
      const row=rowFor.get(buyer,id);
      if(!row || row.tx_hash || row.expired_at!==null || (row.payload_uuid && row.payload_uuid!==uuid))return false;
      return db.prepare('UPDATE OR IGNORE roost_orders SET payload_uuid=?,payload_link=COALESCE(payload_link,?) WHERE id=?').run(uuid,link,id).changes===1;
    });
  }

  function stageSigned(buyer,id,payload,maxFeeDrops){
    return transaction(()=>{
      const row=rowFor.get(buyer,id);
      if(!row?.payload_uuid || row.tx_hash || row.expired_at!==null)return null;
      const signed=signedQuote(payload,{uuid:row.payload_uuid,transaction:instructions(row),maxFeeDrops,network});
      if(!signed || (row.signed_hash && signed.hash!==row.signed_hash))return null;
      db.prepare('UPDATE roost_orders SET signed_hash=? WHERE id=?').run(signed.hash,id);
      // Keep the bearer authorization out of SQLite. The signing service's
      // payload UUID can recover the same signed blob, checked again before use.
      return signed;
    });
  }

  function signingStatus(buyer,id){
    const row=rowFor.get(buyer,id);
    return row ? {uuid:row.payload_uuid,hash:row.signed_hash} : null;
  }

  async function resolve(buyer,id,request,now=Date.now()){
    const row=rowFor.get(buyer,id);
    if(!row)return {status:'not_found'};
    if(row.tx_hash)return {status:'paid',bird:birdFor.get(buyer,id)};
    if(row.expired_at!==null)return {status:'expired'};
    const history=await terminalHistory(request,row,{maxWindow:ROOST_LEDGER_WINDOW});
    if(history.status==='reconcile'){
      const outcome=await settle(buyer,id,history.hash,now);
      return outcome.status==='invalid_receipt'||outcome.status==='receipt_used' ? {status:'review'} : outcome;
    }
    if(history.status!=='expired')return history;
    return transaction(()=>{
      const current=rowFor.get(buyer,id);
      if(current.tx_hash)return {status:'paid',bird:birdFor.get(buyer,id)};
      if(current.signed_hash!==row.signed_hash)return {status:'pending'};
      db.prepare('UPDATE roost_orders SET expired_at=? WHERE id=? AND expired_at IS NULL').run(now,id);
      return {status:'expired'};
    });
  }

  async function settle(buyer, id, receiptHash, now = Date.now()) {
    const hash = typeof receiptHash === 'string' ? receiptHash.toUpperCase() : '';
    if (!ORDER.test(id) || !HASH.test(hash)) return {status:'invalid_receipt'};
    const row = rowFor.get(buyer,id);
    if (!row) return {status:'not_found'};
    if (row.tx_hash) return row.tx_hash === hash ? {status:'paid', bird:birdFor.get(buyer,id)} : {status:'already_paid'};
    let r;
    try { r = await lookupValidatedTx(hash); }
    catch { return {status:'pending'}; }
    if (r?.validated !== true) return {status:'pending'};
    const order = {...row, network, destination:ISSUER};
    const tx = r.tx_json || r.tx || r;
    const ledgerIndex = r.ledger_index ?? tx.ledger_index;
    if (!positive32(ledgerIndex) || ledgerIndex < row.first_ledger || ledgerIndex > row.last_ledger ||
        tx.Sequence !== row.account_sequence || tx.LastLedgerSequence !== row.last_ledger || tx.TicketSequence !== undefined ||
        !checkPurchaseReceipt(r,order,hash) ||
        !returnedIssuerUnits(r.meta || r.metaData,buyer,CATALOG[row.sku].amount)) return {status:'invalid_receipt'};
    return transaction(() => {
      const current = rowFor.get(buyer,id);
      if (current.tx_hash) return current.tx_hash === hash ? {status:'paid', bird:birdFor.get(buyer,id)} : {status:'already_paid'};
      // A crash after the shared claim but before COMMIT can retry this exact hash and order.
      if (!claim(hash,'roost-chicken',id).ok) return {status:'receipt_used'};
      db.prepare('INSERT INTO roost_birds(id,owner,sku,finish,acquired_at) VALUES(?,?,?,?,?)')
        .run(id,buyer,row.sku,CATALOG[row.sku].finish,now);
      db.prepare('UPDATE roost_orders SET tx_hash=? WHERE id=?').run(hash,id);
      return {status:'paid',bird:birdFor.get(buyer,id)};
    });
  }

  // Only server-owned birds can be customized. Callers must bind owner to a
  // server-verified session; never accept it as a browser-supplied identity.
  // Wardrobe changes do not alter combat power, XP, race strength, or results.
  function setWardrobe(owner,id,patch,revision){
    const fields=['name','finish','face','neck'];
    const lookFields={look_alignment:[-100,100],look_temperament:[-100,100],look_fear:[-100,100],look_intensity:[0,100]};
    if(!isValidClassicAddress(owner)||!ORDER.test(id)||!Number.isSafeInteger(revision)||revision<0||
       !patch||typeof patch!=='object'||Array.isArray(patch))return {status:'invalid'};
    const keys=Object.keys(patch);
    const known=k=>fields.includes(k)||Object.hasOwn(lookFields,k)||k==='laser';
    if(!keys.length||keys.some(k=>!known(k)))return {status:'invalid'};
    if(keys.some(k=>fields.includes(k)&&(typeof patch[k]!=='string'||patch[k].length>96)))return {status:'invalid'};
    for(const [k,[lo,hi]] of Object.entries(lookFields)){
      if(Object.hasOwn(patch,k)&&(!Number.isInteger(patch[k])||patch[k]<lo||patch[k]>hi))return {status:'invalid'};
    }
    if(Object.hasOwn(patch,'laser')&&![0,1,true,false].includes(patch.laser))return {status:'invalid'};
    if((Object.hasOwn(patch,'finish')&&!Object.hasOwn(ROOST_FINISHES,patch.finish))||
       (Object.hasOwn(patch,'face')&&!Object.hasOwn(ROOST_ACCESSORIES.face,patch.face))||
       (Object.hasOwn(patch,'neck')&&!Object.hasOwn(ROOST_ACCESSORIES.neck,patch.neck)))return {status:'invalid'};
    return transaction(()=>{
      const row=birdFor.get(owner,id);
      if(!row)return {status:'not_found'};
      if(row.wardrobe_revision!==revision)return {status:'stale',revision:row.wardrobe_revision};
      if(patch.finish==='midnight'&&row.sku!=='deluxe')return {status:'locked'};
      const name=Object.hasOwn(patch,'name')?roostCompanionName(patch.name):row.name;
      const laser=Object.hasOwn(patch,'laser')?(patch.laser===true||patch.laser===1?1:0):(row.laser?1:0);
      const fields=[name,patch.finish??row.finish,patch.face??row.face,patch.neck??row.neck,
        patch.look_alignment??row.look_alignment??0,patch.look_temperament??row.look_temperament??0,
        patch.look_fear??row.look_fear??0,patch.look_intensity??row.look_intensity??60,laser];
      const before=[row.name,row.finish,row.face,row.neck,row.look_alignment??0,row.look_temperament??0,row.look_fear??0,row.look_intensity??60,row.laser?1:0];
      if(fields.every((item,i)=>item===before[i]))return {status:'saved',bird:row};
      const changed=db.prepare('UPDATE roost_birds SET name=?,finish=?,face=?,neck=?,look_alignment=?,look_temperament=?,look_fear=?,look_intensity=?,laser=?,wardrobe_revision=wardrobe_revision+1 WHERE owner=? AND id=? AND wardrobe_revision=?')
        .run(...fields,owner,id,revision);
      if(changed.changes!==1)return {status:'stale'};
      return {status:'saved',bird:birdFor.get(owner,id)};
    });
  }

  return {
    close: () => db.close(), quote, settle, setWardrobe,
    skillQuote:skills.quote, settleSkill:skills.settle, skillOrders:skills,
    skillXpForOwned:(buyer,id)=>birdFor.get(buyer,id)?skills.xpFor(id):null,
    signingLink: (buyer,id) => rowFor.get(buyer,id)?.payload_link??null, signRequestFor, bindPayload, stageSigned, signingStatus, resolve,
    ordersFor: buyer => db.prepare('SELECT * FROM roost_orders WHERE buyer=? ORDER BY tag DESC').all(buyer).map(summary),
    birdsFor: buyer => db.prepare('SELECT * FROM roost_birds WHERE owner=? ORDER BY acquired_at,id').all(buyer),
  };
}
module.exports = { openOwnership };
