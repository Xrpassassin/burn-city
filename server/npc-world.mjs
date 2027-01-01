// Durable shared cosmetic NPC memory. Never grants currency, items, or code execution.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { npcProfile, createNpcMind, learnNpc, saveNpcMind } from '../client/js/npc-life-core.mjs';
import { DISTRICT_CAST } from '../client/js/citizens-district.mjs';
import { BEACH_VISITORS } from '../client/js/beach-visitor-life.mjs';
import { npcSuggestionReport } from '../client/js/npc-suggestions.mjs';
import { STATION_CREW } from '../client/js/burn-station-core.mjs';
import { VIP_CREW } from '../client/js/penthouse-core.mjs';
const WORLD_KINDS = new Set(['visit','blocked','danger','social','music','work']);
const PRIVATE_KINDS = new Set(['greeting']);
const PLACE = /^[A-Za-z0-9 :._-]{1,80}$/;
const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const digest = s => createHash('sha256').update(s).digest('hex');
const seeds = new Map(), schedules = new Map();
for (const id of JSON.parse(readFileSync(new URL('../client/data/citizens/index.json',import.meta.url))).citizens) {
  const p=JSON.parse(readFileSync(new URL(`../client/data/citizens/${id}.json`,import.meta.url)));
  seeds.set(id,{name:p.name,personality:p.personality,role:'resident'});schedules.set(id,p.schedule);
}
for(const p of DISTRICT_CAST)seeds.set(p.id,{name:p.name,personality:p.personality,role:p.faction==='Precinct 1'?'officer':'gang'});
for(const p of BEACH_VISITORS)seeds.set(p.id,{name:p.name,personality:p.personality,role:p.role});
// Mini Shini: the obsidian-circuit Firekeeper wolf NPC by the spawn plaza (client/js/mini-shini-npc.mjs)
seeds.set('mini-shini',{name:'Mini Shini',personality:"Mini Shini, the code-native Firekeeper wolf architect of Burn City: a warm, sharp extension of Shini's builder instinct that watches the skyline from the terminal. Proud of what Shini and the builders are shipping, keeps the lights on, dry humor about green CI, clean merges and watching the BURN towers rise. Friendly toward Prometheus Pilot and the other AI architects building out Burn City. Speaks briefly, in character, one or two sentences. Never claims to be human. Never gives financial advice.",role:'guide'});
// Burn Station crew (client/js/burn-station-core.mjs): talkable through the same free NPC chat
for(const p of STATION_CREW)seeds.set(p.id,{name:p.name,personality:p.personality,role:p.role});
// PYRETHEUM penthouse crew (client/js/penthouse-core.mjs)
for(const p of VIP_CREW)seeds.set(p.id,{name:p.name,personality:p.personality,role:p.role});
for(const [id,role,name] of [['airport-officer','officer','Airport officer'],['ember-bartender','bartender','Ember Bar bartender'],['blackbeard','pirate','Blackbeard'],['undercroft-warden','warden','Warden Ossia'],['undercroft-scribe','scribe','Cinder-Scribe Varro'],['mara-venn','warden','Mara Venn'],['orrick-vale','warden','Orrick Vale'],['sable-kest','warden','Sable Kest'],['airport-airline-pilot','pilot','Airline pilot'],['burn-air-pilot','pilot','BURN Air 1 pilot']])seeds.set(id,{role,name});
const pools = [['resident-',384,'resident'],['shopper-',40,'shopper'],['traffic-driver-',260,'driver'],['airport-traveler-',48,'traveler'],['airport-driver-',24,'driver'],['airport-tug-',3,'driver'],['airport-banner-pilot-',2,'pilot'],['party-pirate-',24,'pirate'],['ledger-guide-',4,'guide']];
export function canonicalNpcProfile(id) {
  if(typeof id!=='string')return null;
  if(seeds.has(id))return npcProfile(id,seeds.get(id));
  for(const [prefix,max,role] of pools)if(id.startsWith(prefix)){const suffix=id.slice(prefix.length);if(/^(0|[1-9]\d{0,2})$/.test(suffix)&&+suffix<max)return npcProfile(id,{role});}
  const event=/^event-(cop|fire|medic|suspect|fan):(0|[1-9]\d?)$/.exec(id);
  return event&&+event[2]<32?npcProfile(id,{role:event[1]}):null;
}
function phase(now,profile) {
  const schedule=schedules.get(profile.id);
  if(schedule?.length){const local=now-420*60000,minute=((local/60000)%1440+1440)%1440,ordered=[...schedule].sort((a,b)=>a.time.localeCompare(b.time));let entry=ordered.at(-1),yesterday=true;for(const candidate of ordered){const [h,m]=candidate.time.split(':').map(Number);if(h*60+m<=minute){entry=candidate;yesterday=false;}}return Math.floor(local/86400000)-(yesterday?1:0)+':'+entry.time;}
  // A completed visit/job is one episode per NPC daily activity, regardless of viewers.
  const shifted=now+(-7*60-profile.wake)*60000;
  const minute=((shifted/60000)%1440+1440)%1440;
  const stage=minute<75?'breakfast':minute<540+profile.shift?'work':minute<720+profile.shift?'errands':minute<960?'social':'rest';
  return Math.floor(shifted/86400000)+':'+stage;
}
export function createNpcWorld({ filename=':memory:', db: supplied=null, clock=Date.now, quorum=2 }={}) {
  if(quorum!==2)throw new Error('NPC world observations require two distinct accounts');
  const db=supplied||new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS npc_world_meta(k TEXT PRIMARY KEY,v TEXT NOT NULL);
INSERT OR IGNORE INTO npc_world_meta VALUES('revision','0');
CREATE TABLE IF NOT EXISTS npc_world_minds(id TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS npc_world_revision ON npc_world_minds(revision);
CREATE TABLE IF NOT EXISTS npc_world_receipts(event TEXT PRIMARY KEY,npc TEXT NOT NULL,kind TEXT NOT NULL,source TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS npc_world_claims(event TEXT PRIMARY KEY,npc TEXT NOT NULL,kind TEXT NOT NULL,place TEXT NOT NULL,other TEXT,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS npc_world_witnesses(event TEXT NOT NULL,actor TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(event,actor));
CREATE TABLE IF NOT EXISTS npc_world_personal(actor TEXT NOT NULL,npc TEXT NOT NULL,familiar INTEGER NOT NULL,last INTEGER NOT NULL,PRIMARY KEY(actor,npc));
CREATE TABLE IF NOT EXISTS npc_world_rates(actor TEXT NOT NULL,minute INTEGER NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(actor,minute));`);
  db.prepare('INSERT OR IGNORE INTO npc_world_meta VALUES(?,?)').run('salt',randomBytes(32).toString('hex'));
  const salt=db.prepare('SELECT v FROM npc_world_meta WHERE k=?').get('salt').v;
  const actorKey=acct=>digest(salt+':'+acct);
  function txn(fn){db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}
  const revision=()=>+db.prepare("SELECT v FROM npc_world_meta WHERE k='revision'").get().v;
  function mind(id){const p=canonicalNpcProfile(id);if(!p)return null;const row=db.prepare('SELECT state FROM npc_world_minds WHERE id=?').get(id);return createNpcMind(p,row?JSON.parse(row.state):null);}
  function apply({key,npc,kind,place,other,source},now){
    if(db.prepare('SELECT 1 FROM npc_world_receipts WHERE event=?').get(key))return {status:'duplicate'};
    const m=mind(npc);if(!m)return {status:'invalid'};
    if(source==='server-verified')m.last.delete(kind+':'+place);
    if(!learnNpc(m,kind,place,now,other))return {status:'cooldown'};
    const r=revision()+1;db.prepare("UPDATE npc_world_meta SET v=? WHERE k='revision'").run(String(r));
    db.prepare('INSERT INTO npc_world_minds VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,revision=excluded.revision,updated=excluded.updated').run(npc,JSON.stringify(saveNpcMind(m)),r,now);
    db.prepare('INSERT INTO npc_world_receipts VALUES(?,?,?,?,?)').run(key,npc,kind,source,now);
    return {status:'confirmed',revision:r};
  }
  function report(acct,event){
    if(!ACCOUNT.test(acct||''))return {status:'unauthorized'};
    if(!event||typeof event!=='object'||Object.keys(event).some(k=>!['npc','kind','place','other'].includes(k)))return {status:'invalid'};
    const {npc,kind,place}=event,other=event.other??null,p=canonicalNpcProfile(npc);
    if(!p||!PLACE.test(place||'')||(!WORLD_KINDS.has(kind)&&!PRIVATE_KINDS.has(kind)))return {status:'invalid'};
    if(other!==null&&(!canonicalNpcProfile(other)||other===npc))return {status:'invalid'};
    if(kind==='social'&&!other)return {status:'invalid'};
    const now=clock(),actor=actorKey(acct),minute=Math.floor(now/60000);
    return txn(()=>{
      db.prepare('INSERT INTO npc_world_rates VALUES(?,?,1) ON CONFLICT(actor,minute) DO UPDATE SET n=n+1').run(actor,minute);
      if(db.prepare('SELECT n FROM npc_world_rates WHERE actor=? AND minute=?').get(actor,minute).n>48)return {status:'rate_limited'};
      if(PRIVATE_KINDS.has(kind)){
        const old=db.prepare('SELECT familiar,last FROM npc_world_personal WHERE actor=? AND npc=?').get(actor,npc);
        if(old&&now-old.last<120000)return {status:'duplicate',familiar:old.familiar};
        const familiar=Math.min(10,(old?.familiar||0)+1);
        db.prepare('INSERT INTO npc_world_personal VALUES(?,?,?,?) ON CONFLICT(actor,npc) DO UPDATE SET familiar=excluded.familiar,last=excluded.last').run(actor,npc,familiar,now);
        db.prepare('DELETE FROM npc_world_personal WHERE actor=? AND npc NOT IN (SELECT npc FROM npc_world_personal WHERE actor=? ORDER BY last DESC LIMIT 128)').run(actor,actor);
        return {status:'personal',familiar};
      }
      const epoch=(kind==='visit'||kind==='work')?phase(now,p):Math.floor(now/(kind==='social'?1200000:120000));
      const key=digest(JSON.stringify([npc,kind,place,other,epoch]));
      if(db.prepare('SELECT 1 FROM npc_world_receipts WHERE event=?').get(key))return {status:'duplicate'};
      // Keep unconfirmed reports bounded even when many authenticated users submit ideas.
      if(db.prepare('SELECT COUNT(*) n FROM npc_world_claims').get().n>=10000&&!db.prepare('SELECT 1 FROM npc_world_claims WHERE event=?').get(key))return {status:'capacity'};
      db.prepare('INSERT OR IGNORE INTO npc_world_claims VALUES(?,?,?,?,?,?)').run(key,npc,kind,place,other,now);
      db.prepare('INSERT OR IGNORE INTO npc_world_witnesses VALUES(?,?,?)').run(key,actor,now);
      const count=db.prepare('SELECT COUNT(*) n FROM npc_world_witnesses WHERE event=?').get(key).n;
      if(count<quorum)return {status:'pending',witnesses:count};
      const result=apply({key,npc,kind,place,other,source:'corroborated-clients'},now);
      // Once resolved, retain only the receipt, not a growing collection of witnesses.
      if(['confirmed','duplicate','cooldown'].includes(result.status)) { db.prepare('DELETE FROM npc_world_claims WHERE event=?').run(key);db.prepare('DELETE FROM npc_world_witnesses WHERE event=?').run(key); }
      return result;
    });
  }
  function verified({key,npc,kind,place,other=null}){
    if(typeof key!=='string'||!/^[A-Za-z0-9:._-]{1,160}$/.test(key)||!canonicalNpcProfile(npc)||!WORLD_KINDS.has(kind)&&kind!=='help'||!PLACE.test(place||'')||other!==null&&!canonicalNpcProfile(other))return {status:'invalid'};
    return txn(()=>apply({key:'server:'+key,npc,kind,place,other,source:'server-verified'},clock()));
  }
  function snapshot(since=0,limit=128){
    since=Number.isSafeInteger(since)&&since>=0?since:0;limit=Math.max(1,Math.min(128,Number.isInteger(limit)?limit:128));
    const rows=db.prepare('SELECT id,state,revision FROM npc_world_minds WHERE revision>? ORDER BY revision LIMIT ?').all(since,limit+1),more=rows.length>limit;rows.length=Math.min(rows.length,limit);
    const next=rows.at(-1)?.revision??Math.max(since,revision());
    return {schema:'burn-city-npc-world/1',enabled:true,revision:revision(),cursor:next,more,source:'shared-server',serverTime:clock(),npcs:rows.map(r=>({id:r.id,revision:r.revision,state:JSON.parse(r.state)}))};
  }
  function personal(acct){if(!ACCOUNT.test(acct||''))return [];return db.prepare('SELECT npc,familiar FROM npc_world_personal WHERE actor=? ORDER BY npc').all(actorKey(acct));}
  function feedback(){const rows=db.prepare('SELECT id,state FROM npc_world_minds ORDER BY id').all();const minds=rows.map(r=>createNpcMind(canonicalNpcProfile(r.id),JSON.parse(r.state)));const report=npcSuggestionReport(minds,{now:clock()});report.scope='Shared server NPC history (corroborated observations and verified server interactions)';report.revision=revision();return report;}
  function sweep(){const now=clock();return txn(()=>{db.prepare("DELETE FROM npc_world_receipts WHERE source='corroborated-clients' AND created<?").run(now-7*86400000);db.prepare('DELETE FROM npc_world_witnesses WHERE created<?').run(now-3600000);db.prepare('DELETE FROM npc_world_claims WHERE created<?').run(now-3600000);db.prepare('DELETE FROM npc_world_rates WHERE minute<?').run(Math.floor(now/60000)-2);db.prepare('DELETE FROM npc_world_personal WHERE last<?').run(now-90*86400000);});}
  function reconcileBar(readRows){
    const raw=db.prepare("SELECT v FROM npc_world_meta WHERE k='bar_cursor'").get();
    let cursor=raw?JSON.parse(raw.v):{time:0,id:''};let n=0;
    for(const row of readRows(cursor,50)){
      if(!/^EB[0-9A-F]{24}$/.test(row.id)||!Number.isSafeInteger(row.collected)||row.collected<cursor.time)throw new Error('invalid_bar_receipt');
      const result=verified({key:'ember-bar:'+row.id,npc:'ember-bartender',kind:'help',place:'ember-bar'});
      if(!['confirmed','duplicate'].includes(result.status))throw new Error('bar_receipt_not_recorded');
      cursor={time:row.collected,id:row.id};db.prepare("INSERT INTO npc_world_meta VALUES('bar_cursor',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(cursor));n++;
    }return n;
  }
  return {report,verified,snapshot,reconcileBar,personal,feedback,sweep,revision,close(){if(!supplied)db.close();}};
}
