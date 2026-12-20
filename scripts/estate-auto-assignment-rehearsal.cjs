'use strict';
// Isolated SQLite rehearsal. Identity and ledger eligibility are injected
// by tests; do not expose this module as a live endpoint or payment system.
const {randomUUID}=require('node:crypto');
const wallet=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const lotId=/^[a-z0-9]+(?:-[a-z0-9]+)+$/i;
const opaqueId=/^[a-z0-9-]{1,64}$/i;
const int=(n,min)=>Number.isSafeInteger(n)&&n>=min;
const need=(test,code)=>{if(!test)throw Error(code);};

function autoAssignmentRehearsal(db,{recipientEligible,clock=Date.now,recipientCap=5}){
 need(typeof recipientEligible==='function'&&typeof clock==='function'&&int(recipientCap,1),'invalid_fixture_policy');
 db.exec(`
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS fixture_titles(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, sponsor TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, weight INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS fixture_batches(
    id TEXT PRIMARY KEY, sender TEXT NOT NULL, ledger INTEGER NOT NULL, expires INTEGER NOT NULL,
    plan TEXT NOT NULL, assigned_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS fixture_transfers(
    id INTEGER PRIMARY KEY, batch TEXT NOT NULL REFERENCES fixture_batches(id),
    lot TEXT NOT NULL REFERENCES fixture_titles(id), sender TEXT NOT NULL, recipient TEXT NOT NULL,
    weight INTEGER NOT NULL, UNIQUE(batch,lot)
  );
 `);
 const q=sql=>db.prepare(sql), title=id=>q('SELECT * FROM fixture_titles WHERE id=?').get(id);
 const journal=id=>q('SELECT lot,sender,recipient,weight FROM fixture_transfers WHERE batch=? ORDER BY id').all(id);
 const ready=id=>q('SELECT * FROM fixture_batches WHERE id=?').get(id);
 const fmt=(b,at)=>({id:b.id,assignedAt:at,transfers:journal(b.id),previewOnly:true});
 function time(){const t=clock();need(int(t,0)&&t<=Number.MAX_SAFE_INTEGER-600000,'invalid_clock');return t;}
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}
  catch(error){db.exec('ROLLBACK');throw error;}
 }
 return {
  seed({id,owner,sponsor=owner,weight=1,blocked=false}){
   need(lotId.test(id)&&wallet.test(owner)&&wallet.test(sponsor)&&int(weight,1),'invalid_fixture_title');
   q('INSERT INTO fixture_titles(id,owner,sponsor,weight,blocked) VALUES(?,?,?,?,?)').run(id,owner,sponsor,weight,Number(blocked));
  },
  approve({sender,snapshotLedger,moves}){
   need(wallet.test(sender??'')&&int(snapshotLedger,1)&&Array.isArray(moves)&&moves.length>=1&&moves.length<=150,'invalid_plan');
   const seen=new Set();
   for(const v of moves){
    need(lotId.test(v?.lot??'')&&v.lot.length<=80&&!seen.has(v.lot)&&int(v.revision,0)&&
      v.revision<Number.MAX_SAFE_INTEGER&&wallet.test(v.recipient??'')&&v.recipient!==sender,'invalid_assignment');
    seen.add(v.lot);
   }
   const plan=moves.map(({lot,recipient,revision})=>({lot,recipient,revision}));
   const id=randomUUID();
   q('INSERT INTO fixture_batches(id,sender,ledger,expires,plan) VALUES(?,?,?,?,?)').run(id,sender,snapshotLedger,time()+600000,JSON.stringify(plan));
   return id;
  },
  execute({id,actor}){
   need(opaqueId.test(id??'')&&wallet.test(actor??''),'invalid_request');
   return atomic(()=>{
    const b=ready(id);
    need(b?.sender===actor,'sender_approval_required');
    if(b.assigned_at!==null)return fmt(b,b.assigned_at);
    const now=time();need(now<b.expires,'approval_expired');
    const plan=JSON.parse(b.plan),added=new Map();
    for(const v of plan){
     const current=title(v.lot);
     need(current?.owner===actor&&current.revision===v.revision,'stale_owner_or_revision');
     need(!current.blocked,'conflicting_lot_operation');
     if(!added.has(v.recipient)){
      need(recipientEligible(v.recipient,b.ledger)===true,'recipient_ineligible');
      added.set(v.recipient,q('SELECT COUNT(*) AS n FROM fixture_titles WHERE owner=?').get(v.recipient).n);
     }
     added.set(v.recipient,added.get(v.recipient)+1);
     need(added.get(v.recipient)<=recipientCap,'recipient_capacity');
    }
    const transfer=q('UPDATE fixture_titles SET owner=?, revision=revision+1 WHERE id=? AND owner=? AND revision=? AND blocked=0');
    const audit=q('INSERT INTO fixture_transfers(batch,lot,sender,recipient,weight) VALUES(?,?,?,?,?)');
    for(const v of plan){
     const weight=title(v.lot).weight;
     need(transfer.run(v.recipient,v.lot,actor,v.revision).changes===1,'stale_owner_or_revision');
     audit.run(id,v.lot,actor,v.recipient,weight);
    }
    q('UPDATE fixture_batches SET assigned_at=? WHERE id=?').run(now,id);
    return fmt(b,now);
   });
  },
  title
 };
}
module.exports={autoAssignmentRehearsal};
