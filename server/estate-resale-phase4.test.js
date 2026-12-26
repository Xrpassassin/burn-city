'use strict';
// Estates Phase 4A: server-side P2P property market across original, bulk-bought and DEV-gifted titles.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {Wallet}=require('xrpl');
const {createEstateResaleMarket,RESERVATION_MS,CONFIRM_GRACE_MS}=require('./estate-resale-market');
const {createEstateBulkCheckout}=require('./estate-bulk-checkout');

const W=()=>Wallet.generate().address;
const DEV=W(),HOLDER=W(),BUYER=W(),RIVAL=W(),OTHER=W();
const H=n=>require('node:crypto').createHash('sha256').update('p4a:'+n).digest('hex').toUpperCase();
const T0=1_790_000_000_000;

function legacySchema(db){
 db.exec(`CREATE TABLE estate_property_ownership (property_id TEXT PRIMARY KEY, acct TEXT NOT NULL, purchase_tx TEXT NOT NULL UNIQUE,
   purchase_amount_drops INTEGER NOT NULL CHECK(purchase_amount_drops >= 0), share_units INTEGER NOT NULL CHECK(share_units > 0), purchased_at INTEGER NOT NULL);
  CREATE TABLE estate_ownership_history (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, from_acct TEXT, to_acct TEXT NOT NULL,
   kind TEXT NOT NULL CHECK(kind IN ('primary','resale')), price_drops INTEGER NOT NULL CHECK(price_drops >= 0), tx_hash TEXT NOT NULL UNIQUE, listing_id TEXT, at INTEGER NOT NULL);`);
}
function own(db,pid,acct,seed,drops=3000000){
 db.prepare('INSERT INTO estate_property_ownership VALUES(?,?,?,?,?,?)').run(pid,acct,H(seed),drops,1,T0-10000);
 db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,NULL,?,'primary',?,?,NULL,?)").run(pid,acct,drops,H(seed),T0-10000);
}
function setup({enabled=true,file=':memory:'}={}){
 const db=new DatabaseSync(file);let t=T0,on=enabled;
 legacySchema(db);
 own(db,'trailer-01',DEV,'orig');           // original catalog lot
 const bulk=createEstateBulkCheckout(db,{isEnabled:()=>true,treasury:W(),now:()=>t});
 bulk.ensureSchema(t);
 // bulk-bought generated lots (as bulk settlement writes them) + a DEV distribution / transfer to HOLDER
 own(db,'trailer-0011',DEV,'bulk11');
 own(db,'trailer-0012',DEV,'bulk12');
 own(db,'trailer-0013',DEV,'bulk13');
 db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,'distribution',0,?,?,?)").run('trailer-0012',DEV,HOLDER,H('dist12'),'dist_1',T0-5000);
 db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER,'trailer-0012');
 db.prepare("INSERT INTO estate_property_gifts(gift_id,property_id,from_acct,to_acct,source,batch_id,status,created_at) VALUES('gft_12','trailer-0012',?,?,'distribution','bc_1','active',?)").run(DEV,HOLDER,T0-5000);
 db.prepare("INSERT INTO estate_ownership_history(property_id,from_acct,to_acct,kind,price_drops,tx_hash,listing_id,at) VALUES(?,?,?,'transfer',0,?,?,?)").run('trailer-0013',DEV,HOLDER,H('tr13'),'trf_1',T0-5000);
 db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER,'trailer-0013');
 db.prepare("INSERT INTO estate_property_gifts(gift_id,property_id,from_acct,to_acct,source,batch_id,status,created_at) VALUES('gft_13','trailer-0013',?,?,'transfer','trf_1','active',?)").run(DEV,HOLDER,T0-5000);
 const mk=()=>createEstateResaleMarket(db,{isEnabled:()=>on,now:()=>t});
 const m=mk();
 return {db,m,mk,bulk,adv:ms=>{t+=ms},set:v=>{on=v},now:()=>t,
  owner:pid=>db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get(pid)?.acct,
  tv:pid=>db.prepare('SELECT title_version FROM estate_property_title_versions WHERE property_id=?').get(pid)?.title_version,
  lstatus:id=>db.prepare('SELECT status FROM estate_resale_listings WHERE listing_id=?').get(id)?.status};
}
const ver=(r,buyer,tx,over={})=>({reservationId:r.reservationId,propertyId:r.propertyId,buyer,destination:r.destination,amountDrops:Number(r.amountDrops),txHash:tx,ledgerIndex:4242,validated:true,settlementVerified:true,...over});

test('title versions: start at 1 and bump on every ownership change incl. ABA',()=>{
 const s=setup();
 assert.equal(s.tv('trailer-01'),1);
 assert.equal(s.tv('trailer-0012'),2,'distribution before market init counted');
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(OTHER,'trailer-01');
 assert.equal(s.tv('trailer-01'),2);
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(DEV,'trailer-01');
 assert.equal(s.tv('trailer-01'),3);
 s.db.prepare('UPDATE estate_property_ownership SET purchase_amount_drops=purchase_amount_drops WHERE property_id=?').run('trailer-01');
 assert.equal(s.tv('trailer-01'),3,'non-owner updates do not bump');
});

for(const [label,pid,seller] of [['original lot','trailer-01',DEV],['bulk-bought lot','trailer-0011',DEV],['DEV-gifted lot','trailer-0012',HOLDER]]){
 test(label+': list + verified fact sheet + atomic settlement + transfer + preserved yard/media/history',()=>{
  const s=setup();
  s.db.exec("CREATE TABLE estate_shared_yard_lots(property_id TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL, grid_version INTEGER NOT NULL, props_json TEXT NOT NULL, upgrade_moves_json TEXT NOT NULL DEFAULT '[]')");
  s.db.prepare('INSERT INTO estate_shared_yard_lots VALUES(?,?,?,?,?)').run(pid,3,1,JSON.stringify([{id:'a'},{id:'b'}]),JSON.stringify([{id:'porch-lights'}]));
  s.db.exec("CREATE TABLE estate_yard_media(id TEXT PRIMARY KEY, property_id TEXT NOT NULL, status TEXT NOT NULL)");
  s.db.prepare('INSERT INTO estate_yard_media VALUES(?,?,?)').run('m1',pid,'active');
  s.db.prepare('INSERT INTO estate_yard_media VALUES(?,?,?)').run('m2',pid,'hidden');
  s.db.prepare('INSERT INTO estate_yard_media VALUES(?,?,?)').run('m3',pid,'removed');
  const before=s.tv(pid);
  const l=s.m.list({seller,propertyId:pid,askDrops:9_000_000,approved:true});
  assert.equal(l.ok,true,JSON.stringify(l));
  assert.equal(l.listing.titleVersion,before);
  const view=s.m.listings().find(x=>x.listingId===l.listing.listingId);
  const f=view.propertyFacts;
  assert.ok(f,'fact sheet present');
  assert.equal(f.tier,'trailer');
  assert.ok(Array.isArray(f.installedUpgrades));
  assert.equal(f.titleVersion,before);
  assert.equal(f.yard.placedProps,2);assert.equal(f.yard.movedUpgrades,1);assert.equal(f.yard.mediaCount,2);
  assert.equal(f.origin,label==='original lot'?'original':label==='bulk-bought lot'?'bulk':'dev_gift');
  assert.ok(f.ownershipHistory.length>=1);
  assert.equal(f.ownershipHistory[0].kind,'primary');
  if(label==='DEV-gifted lot'){assert.equal(f.ownershipHistory.at(-1).kind,'distribution');assert.equal(f.gift.source,'distribution');}
  const sheet=s.m.factSheet(pid);assert.equal(sheet.ok,true);assert.equal(sheet.listed,true);assert.equal(sheet.propertyFacts.titleVersion,before);
  const r=s.m.reserve({buyer:BUYER,listingId:l.listing.listingId,titleVersion:before});
  assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.reservation.titleVersion,before);assert.equal(r.reservation.destination,seller);
  const done=s.m.settle({reservationId:r.reservation.reservationId,verification:ver(r.reservation,BUYER,H('sale-'+pid))});
  assert.equal(done.ok,true,JSON.stringify(done));
  assert.equal(s.owner(pid),BUYER);
  assert.equal(s.tv(pid),before+1,'sale bumps title version');
  assert.equal(done.titleVersion,before+1);
  assert.equal(s.lstatus(l.listing.listingId),'sold');
  const yard=s.db.prepare('SELECT props_json FROM estate_shared_yard_lots WHERE property_id=?').get(pid);
  assert.equal(JSON.parse(yard.props_json).length,2,'yard preserved across sale');
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM estate_yard_media WHERE property_id=?').get(pid).n,3,'media preserved');
  const h=s.m.history(pid);assert.equal(h.at(-1).kind,'resale');assert.equal(h.at(-1).toAcct,BUYER);
  const after=s.m.factSheet(pid);assert.equal(after.listed,false);assert.equal(after.propertyFacts.titleVersion,before+1);assert.equal(after.owner,BUYER);
  const l2=s.m.list({seller:BUYER,propertyId:pid,askDrops:9_500_000,approved:true});
  assert.equal(l2.ok,true);assert.equal(l2.listing.titleVersion,before+1);
 });
}

test('unknown property ids are still rejected; unowned generated ids rejected',()=>{
 const s=setup();
 assert.equal(s.m.list({seller:DEV,propertyId:'castle-9999',askDrops:5e6,approved:true}).error,'unknown_property');
 assert.equal(s.m.list({seller:DEV,propertyId:'trailer-0777',askDrops:5e6,approved:true}).error,'not_property_owner');
 assert.equal(s.m.factSheet('trailer-0777').error,'property_not_owned');
});

test('competing buyers: only one reservation wins; double-sale prevented',()=>{
 const s=setup();
 const l=s.m.list({seller:HOLDER,propertyId:'trailer-0012',askDrops:5e6,approved:true}).listing;
 const r1=s.m.reserve({buyer:BUYER,listingId:l.listingId});assert.equal(r1.ok,true);
 assert.equal(s.m.reserve({buyer:RIVAL,listingId:l.listingId}).error,'listing_reserved');
 assert.equal(s.m.settle({reservationId:r1.reservation.reservationId,verification:ver(r1.reservation,BUYER,H('c1'))}).ok,true);
 assert.equal(s.m.reserve({buyer:RIVAL,listingId:l.listingId}).error,'listing_closed');
 assert.equal(s.owner('trailer-0012'),BUYER);
});

test('duplicate tx hash replay rejected across reservations; underpayment rejected',()=>{
 const s=setup();
 const l=s.m.list({seller:DEV,propertyId:'trailer-0011',askDrops:5e6,approved:true}).listing;
 const r=s.m.reserve({buyer:BUYER,listingId:l.listingId}).reservation;
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('u1'),{amountDrops:4_999_999})}).error,'payment_reservation_mismatch');
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('u1'),{validated:false})}).error,'trusted_payment_verification_required');
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('u1'),{ledgerIndex:0})}).error,'verified_ledger_required');
 assert.equal(s.owner('trailer-0011'),DEV);
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('u1'))}).ok,true);
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('u1'))}).replayed,true);
 const l2=s.m.list({seller:BUYER,propertyId:'trailer-0011',askDrops:6e6,approved:true}).listing;
 const r2=s.m.reserve({buyer:RIVAL,listingId:l2.listingId}).reservation;
 assert.equal(s.m.settle({reservationId:r2.reservationId,verification:ver(r2,RIVAL,H('u1'))}).error,'payment_already_used');
 assert.equal(s.m.settle({reservationId:r2.reservationId,verification:ver(r2,RIVAL,H('bulk11'))}).error,'payment_already_used','primary tx cannot be reused');
 assert.equal(s.owner('trailer-0011'),BUYER);
});

test('stale titleVersion supplied by buyer is rejected',()=>{
 const s=setup();
 const l=s.m.list({seller:DEV,propertyId:'trailer-01',askDrops:5e6,approved:true}).listing;
 assert.equal(s.m.reserve({buyer:BUYER,listingId:l.listingId,titleVersion:l.titleVersion+1}).error,'stale_title_version');
 assert.equal(s.m.reserve({buyer:BUYER,listingId:l.listingId,titleVersion:'abc'}).error,'invalid_title_version');
 const r=s.m.reserve({buyer:BUYER,listingId:l.listingId,titleVersion:String(l.titleVersion)}).reservation;
 assert.equal(s.m.settle({reservationId:r.reservationId,titleVersion:99,verification:ver(r,BUYER,H('s1'))}).error,'stale_title_version');
 assert.equal(s.owner('trailer-01'),DEV);
 assert.equal(s.m.settle({reservationId:r.reservationId,titleVersion:l.titleVersion,verification:ver(r,BUYER,H('s1'))}).ok,true);
});

test('multi-select transfer away and back (ABA) voids listing and cancels live reservation',()=>{
 const s=setup();
 const l=s.m.list({seller:HOLDER,propertyId:'trailer-0013',askDrops:5e6,approved:true}).listing;
 // bulk blocks transfers of listed lots, so move it out of the way by cancelling? No: simulate the title moving via direct writes
 // is not needed; instead cancel, transfer away and back, relist is fine. Here we test ABA with the listing open by
 // temporarily cancelling is not the scenario. Use direct ownership writes which fire the same triggers.
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(OTHER,'trailer-0013');
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER,'trailer-0013');
 assert.equal(s.owner('trailer-0013'),HOLDER,'same wallet owns again');
 assert.equal(s.m.listings().length,0);
 assert.equal(s.lstatus(l.listingId),'void');
 assert.equal(s.m.reserve({buyer:RIVAL,listingId:l.listingId}).error,'listing_void_title_changed');
 const l2=s.m.list({seller:HOLDER,propertyId:'trailer-0013',askDrops:5e6,approved:true}).listing;
 const r=s.m.reserve({buyer:BUYER,listingId:l2.listingId}).reservation;
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(OTHER,'trailer-0013');
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER,'trailer-0013');
 const st=s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('aba'))});
 assert.equal(st.error,'stale_title_version',JSON.stringify(st));
 assert.equal(s.owner('trailer-0013'),HOLDER);
 assert.equal(s.db.prepare('SELECT status FROM estate_resale_reservations WHERE reservation_id=?').get(r.reservationId).status,'cancelled');
});

test('bulk transfer away invalidates listing automatically on read',()=>{
 const s=setup();
 const l=s.m.list({seller:DEV,propertyId:'trailer-0011',askDrops:5e6,approved:true}).listing;
 const tr=s.bulk.transferProperties({fromAcct:DEV,toAcct:OTHER,propertyIds:['trailer-0011']});
 // bulk refuses to transfer a listed lot; the listing stays valid in that case
 if(tr.ok){assert.equal(s.m.listings().length,0);assert.equal(s.lstatus(l.listingId),'void');}
 else {assert.equal(tr.error,'property_listed_for_resale');assert.equal(s.m.listings().length,1);}
 s.m.cancel({seller:DEV,listingId:l.listingId});
 const l2=s.m.list({seller:DEV,propertyId:'trailer-0011',askDrops:5e6,approved:true}).listing;
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(OTHER,'trailer-0011');
 assert.equal(s.m.listings().length,0);
 assert.equal(s.lstatus(l2.listingId),'void');
 assert.equal(s.m.reserve({buyer:BUYER,listingId:l2.listingId}).error,'listing_void_owner_changed');
});

test('gift return invalidates the recipient listing',()=>{
 const s=setup();
 const l=s.m.list({seller:HOLDER,propertyId:'trailer-0012',askDrops:5e6,approved:true}).listing;
 assert.equal(s.m.cancel({seller:HOLDER,listingId:l.listingId}).ok,true);
 const ret=s.bulk.returnGift({recipientAcct:HOLDER,propertyId:'trailer-0012'});
 assert.equal(ret.ok,true,JSON.stringify(ret));
 assert.equal(s.owner('trailer-0012'),DEV);
 assert.equal(s.m.list({seller:HOLDER,propertyId:'trailer-0012',askDrops:5e6,approved:true}).error,'not_property_owner');
 const l2=s.m.list({seller:DEV,propertyId:'trailer-0012',askDrops:5e6,approved:true});
 assert.equal(l2.ok,true,JSON.stringify(l2));assert.equal(l2.listing.titleVersion,s.tv('trailer-0012'));
 const r2=s.m.reserve({buyer:BUYER,listingId:l2.listing.listingId}).reservation;
 s.db.prepare('UPDATE estate_property_ownership SET acct=? WHERE property_id=?').run(HOLDER,'trailer-0012');
 assert.equal(s.m.listings().length,0);
 assert.equal(s.lstatus(l2.listing.listingId),'void');
 assert.equal(s.m.settle({reservationId:r2.reservationId,verification:ver(r2,BUYER,H('gr2'))}).error,'listing_void_title_changed');
 assert.equal(s.owner('trailer-0012'),HOLDER);
});

test('cancellation, expired reservation release, restart recovery',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'p4a-'));
 const file=path.join(dir,'market.db');
 const s=setup({file});
 const l=s.m.list({seller:DEV,propertyId:'trailer-01',askDrops:5e6,approved:true}).listing;
 const r=s.m.reserve({buyer:BUYER,listingId:l.listingId}).reservation;
 s.adv(RESERVATION_MS+CONFIRM_GRACE_MS+1);
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('exp'))}).error,'reservation_expired');
 assert.equal(s.m.listings()[0].status,'active','expired hold releases listing');
 const r2=s.m.reserve({buyer:RIVAL,listingId:l.listingId}).reservation;
 s.db.close();
 const db2=new DatabaseSync(file);
 const m2=createEstateResaleMarket(db2,{isEnabled:()=>true,now:()=>s.now()});
 assert.equal(m2.listings()[0].status,'reserved');
 assert.equal(m2.reserve({buyer:BUYER,listingId:l.listingId}).error,'listing_reserved');
 assert.equal(m2.settle({reservationId:r2.reservationId,verification:ver(r2,RIVAL,H('restart'))}).ok,true);
 assert.equal(db2.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?').get('trailer-01').acct,RIVAL);
 const l3=m2.list({seller:RIVAL,propertyId:'trailer-01',askDrops:5e6,approved:true}).listing;
 const r3=m2.reserve({buyer:BUYER,listingId:l3.listingId}).reservation;
 assert.equal(m2.cancel({seller:RIVAL,listingId:l3.listingId}).ok,true);
 assert.equal(db2.prepare('SELECT status FROM estate_resale_reservations WHERE reservation_id=?').get(r3.reservationId).status,'cancelled');
 assert.equal(m2.settle({reservationId:r3.reservationId,verification:ver(r3,BUYER,H('canc'))}).ok,false);
 assert.equal(m2.listings().length,0);
 db2.close();fs.rmSync(dir,{recursive:true,force:true});
});

test('resale flag OFF fails closed for list, reserve, settle; reads still work; seller can cancel',()=>{
 const s=setup({enabled:false});
 assert.equal(s.m.status().resaleEnabled,false);
 assert.equal(s.m.list({seller:DEV,propertyId:'trailer-0011',askDrops:5e6,approved:true}).error,'estate_resale_disabled');
 s.set(true);
 const l=s.m.list({seller:DEV,propertyId:'trailer-0011',askDrops:5e6,approved:true}).listing;
 const r=s.m.reserve({buyer:BUYER,listingId:l.listingId}).reservation;
 s.set(false);
 assert.equal(s.m.reserve({buyer:RIVAL,listingId:l.listingId}).error,'estate_resale_disabled');
 assert.equal(s.m.settle({reservationId:r.reservationId,verification:ver(r,BUYER,H('off'))}).error,'estate_resale_disabled');
 assert.equal(s.owner('trailer-0011'),DEV);
 assert.equal(s.m.factSheet('trailer-0011').ok,true);
 assert.equal(s.m.cancel({seller:DEV,listingId:l.listingId}).ok,true);
});

test('server keeps ESTATE_RESALE_ENABLED off by default and maps disabled to 403',()=>{
 const src=fs.readFileSync(path.join(__dirname,'server.js'),'utf8');
 assert.match(src,/estateResaleEnabled=\(\)=>process\.env\.ESTATE_RESALE_ENABLED==='1'/);
 assert.match(src,/estate_resale_disabled' \? 403/);
 assert.match(src,/\/api\/estates\/market\/fact-sheet/);
 assert.notEqual(process.env.ESTATE_RESALE_ENABLED,'1');
});
