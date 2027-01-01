'use strict';
// Offline project-park title rehearsal. Never import from a production route.
// Actor strings in this harness stand in for verified wallet approvals.
const {randomUUID}=require('node:crypto');
const wallet=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const lotId=/^[A-Z0-9]{2,16}-[0-9]{4}$/;
const day=24*60*60*1000;
function need(ok,reason){if(!ok)throw new Error(reason);}

function openGiftRehearsal(db,{recipientCap=5,now=Date.now}={}){
 need(Number.isSafeInteger(recipientCap)&&recipientCap>0,'invalid_cap');
 db.exec(`
   PRAGMA busy_timeout=5000;
   PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS rehearsal_lots (
     id TEXT PRIMARY KEY, sponsor TEXT NOT NULL, owner TEXT NOT NULL,
     revision INTEGER NOT NULL DEFAULT 0, weight INTEGER NOT NULL,
     blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1))
   );
   CREATE TABLE IF NOT EXISTS rehearsal_gifts (
     id TEXT PRIMARY KEY, lot TEXT NOT NULL REFERENCES rehearsal_lots(id),
     sender TEXT NOT NULL, recipient TEXT NOT NULL, revision INTEGER NOT NULL,
     expires INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
       CHECK(status IN ('pending','accepted','cancelled','declined','expired'))
   );
   CREATE UNIQUE INDEX IF NOT EXISTS rehearsal_one_pending
     ON rehearsal_gifts(lot) WHERE status='pending';
   CREATE TABLE IF NOT EXISTS rehearsal_transfers (
     ordinal INTEGER PRIMARY KEY, gift TEXT NOT NULL UNIQUE REFERENCES rehearsal_gifts(id),
     lot TEXT NOT NULL REFERENCES rehearsal_lots(id), sender TEXT NOT NULL,
     recipient TEXT NOT NULL, weight INTEGER NOT NULL, accepted_at INTEGER NOT NULL
   );
 `);
 const q=sql=>db.prepare(sql);
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const out=fn();db.exec('COMMIT');return out;}
  catch(error){db.exec('ROLLBACK');throw error;}
 }
 function clock(){
  const t=now();
  need(Number.isSafeInteger(t)&&t>=0&&t<=Number.MAX_SAFE_INTEGER-day,'invalid_clock');
  return t;
 }
 const title=id=>q('SELECT * FROM rehearsal_lots WHERE id=?').get(id);
 const lookup=id=>q('SELECT * FROM rehearsal_gifts WHERE id=?').get(id);
 function requireOpen(id,t){
  const g=lookup(id);
  need(g?.status==='pending','gift_not_pending');
  need(g.expires>t,'gift_expired');
  return g;
 }
 return {
  seedLot({id,sponsor,owner=sponsor,weight=1,blocked=false}){
   need(lotId.test(id)&&wallet.test(sponsor)&&wallet.test(owner)
     &&Number.isSafeInteger(weight)&&weight>=1,'invalid_fixture');
   q('INSERT INTO rehearsal_lots(id,sponsor,owner,weight,blocked) VALUES (?,?,?,?,?)')
    .run(id,sponsor,owner,weight,Number(blocked));
  },
  offer({lot,actor,recipient,revision,ttl=day}){
   need(wallet.test(actor)&&wallet.test(recipient)&&actor!==recipient,'invalid_destination');
   need(Number.isSafeInteger(ttl)&&ttl>0&&ttl<=day,'invalid_expiry');
   return atomic(()=>{
    const t=clock(),l=title(lot);
    need(l?.owner===actor&&l.revision===revision,'wrong_or_stale_owner');
    need(!l.blocked,'lot_has_conflict');
    q("UPDATE rehearsal_gifts SET status='expired' WHERE lot=? AND status='pending' AND expires<=?").run(lot,t);
    need(!q("SELECT 1 FROM rehearsal_gifts WHERE lot=? AND status='pending'").get(lot),'gift_already_open');
    const id=randomUUID();
    q('INSERT INTO rehearsal_gifts(id,lot,sender,recipient,revision,expires) VALUES (?,?,?,?,?,?)')
     .run(id,lot,actor,recipient,revision,t+ttl);
    return lookup(id);
   });
  },
  close({id,actor,decline=false}){
   return atomic(()=>{
    const g=requireOpen(id,clock());
    need(actor===(decline?g.recipient:g.sender),'wallet_not_authorized');
    q('UPDATE rehearsal_gifts SET status=? WHERE id=?').run(decline?'declined':'cancelled',id);
    return lookup(id);
   });
  },
  accept({id,actor}){
   return atomic(()=>{
    const t=clock(),g=requireOpen(id,t);
    need(actor===g.recipient,'recipient_did_not_accept');
    const l=title(g.lot);
    need(l?.owner===g.sender&&l.revision===g.revision,'wrong_or_stale_owner');
    need(!l.blocked,'lot_has_conflict');
    need(q('SELECT COUNT(*) AS n FROM rehearsal_lots WHERE owner=?').get(actor).n<recipientCap,'recipient_at_cap');
    const moved=q('UPDATE rehearsal_lots SET owner=?, revision=revision+1 WHERE id=? AND owner=? AND revision=? AND blocked=0')
     .run(actor,l.id,g.sender,g.revision);
    need(moved.changes===1,'wrong_or_stale_owner');
    q("UPDATE rehearsal_gifts SET status='accepted' WHERE id=?").run(id);
    q('INSERT INTO rehearsal_transfers(gift,lot,sender,recipient,weight,accepted_at) VALUES(?,?,?,?,?,?)')
     .run(id,l.id,g.sender,actor,l.weight,t);
    return q('SELECT * FROM rehearsal_transfers WHERE gift=?').get(id);
   });
  },
  title,
  history:()=>q('SELECT * FROM rehearsal_transfers ORDER BY ordinal').all()
 };
}
module.exports={openGiftRehearsal};
