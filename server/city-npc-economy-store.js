'use strict';
// Isolated optional fictional NPC ledger. Only the resident work authority
// can write a completed duty. No player account, wallet, purchase, or API.
const {DatabaseSync}=require('node:sqlite');
const {initialEconomy,validEconomy,applyCompletedDuty,publicEconomy}=require('../client/js/city-npc-economy-core.mjs');
const MAX_JSON=24576;
function createNpcEconomyStore({filename=':memory:',db:supplied=null}={}){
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
  function completedDuty(receipt){
   db.exec('BEGIN IMMEDIATE');
   try{const next=applyCompletedDuty(load(),receipt);if(next.ok)put.run(encode(next.state));db.exec('COMMIT');return next.ok;}
   catch(e){db.exec('ROLLBACK');throw e;}
  }
  return Object.freeze({completedDuty,snapshot:()=>publicEconomy(load()),close(){if(!supplied)db.close();}});
 }catch(e){if(!supplied)db.close();throw e;}
}
module.exports={createNpcEconomyStore};
