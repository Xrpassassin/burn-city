'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {finalizeCedarFixture}=require('./estates-cedar-title-fixture.cjs');
const buyer='fixture-buyer',batchId='fixture-batch',hash='A'.repeat(64);
const expectedIds=Array.from({length:150},(_,i)=>'trailer-'+String(i+11).padStart(4,'0'));
function fixture(t,count=150){
 const ids=expectedIds.slice(0,count),drops=3000000*count;
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE estate_bulk_batches (id TEXT PRIMARY KEY,buyer TEXT,total_drops INTEGER,phase TEXT);
 CREATE TABLE estate_bulk_receipts (tx_hash TEXT PRIMARY KEY,batch_id TEXT,amount_drops INTEGER,ledger_index INTEGER);
 CREATE TABLE estate_bulk_items (batch_id TEXT,property_id TEXT,reservation_id TEXT,price_drops INTEGER,share_units INTEGER);
 CREATE TABLE estate_sale_reservations (reservation_id TEXT PRIMARY KEY, property_id TEXT,status TEXT,buyer TEXT,price_drops INTEGER);
 CREATE TABLE estate_property_ownership (property_id TEXT PRIMARY KEY);`);
 db.prepare('INSERT INTO estate_bulk_batches VALUES(?,?,?,?)').run(batchId,buyer,drops,'paid_review');
 db.prepare('INSERT INTO estate_bulk_receipts VALUES(?,?,?,?)').run(hash,batchId,drops,55);
 const item=db.prepare('INSERT INTO estate_bulk_items VALUES(?,?,?,?,?)');
 const hold=db.prepare('INSERT INTO estate_sale_reservations VALUES(?,?,?,?,?)');
 ids.forEach((lot,i)=>{const id='hold-'+i;item.run(batchId,lot,id,3000000,1);hold.run(id,lot,'reserved','bulk-lock:'+batchId,3000000);});
 return {db,finish:(patch={})=>finalizeCedarFixture(db,{buyer,batchId,expectedIds:ids,now:500,...patch})};
}
test('one verified fixture receipt supports 150 individually named titles and replay adds none',t=>{
 const {db,finish}=fixture(t),a=finish();
 assert.equal(a.titleCount,150);assert.equal(a.receiptDrops,'450000000');
 assert.equal(new Set(a.titles.map(x=>x.property_id)).size,150);
 assert.deepEqual([...new Set(a.titles.map(x=>x.tx_hash))],[hash]);
 assert.equal(finish({now:600}).created,false);assert.deepEqual(finish().titles,a.titles);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0,'production title table untouched');
});
test('wrong set or receipt amount fails without assigning any titles',t=>{
 const {db,finish}=fixture(t);
 assert.throws(()=>finish({expectedIds:[...expectedIds.slice(1),'trailer-0161']}),/cart_mismatch/);
 db.exec('UPDATE estate_bulk_receipts SET amount_drops=449999999');
 assert.throws(()=>finish(),/receipt_mismatch/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cedar_fixture_title').get().n,0);
});
test('conflict on the final title rolls back all 149 preceding inserts',t=>{
 const {db,finish}=fixture(t);
 db.prepare('INSERT INTO estate_property_ownership VALUES(?)').run(expectedIds[149]);
 assert.throws(()=>finish(),/title_already_owned/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cedar_fixture_title').get().n,0);
});

test('a smaller validated batch issues exactly the 17 paid titles, never a subset',t=>{
 const {db,finish}=fixture(t,17),ids=expectedIds.slice(0,17);
 assert.throws(()=>finish({expectedIds:ids.slice(0,16)}),/cart_mismatch/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cedar_fixture_title').get().n,0);
 const done=finish();
 assert.equal(done.receiptDrops,'51000000');
 assert.deepEqual(done.titles.map(x=>x.property_id),ids);
 assert.equal(finish().created,false);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM estate_property_ownership').get().n,0);
});
