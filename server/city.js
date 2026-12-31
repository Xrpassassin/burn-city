const RaccoonCompanion = require('./raccoon-companion');
const ChickenCompanion = require('./chicken-companion');   // optional Chicken Run companion flock (lazy DB deps, see server/chicken-companion.js)
// Burn City "city" presence + chat channel (WebSocket ?mode=city). Separate from the game rooms.
// Presence: clients send {t:'p',x,y,z,r,…,pm,sh} (sh = CB1 ship state while flying in City airspace, snapshot index 15) (<=5/s accepted; pm = player model, 'g' Gas Mask Guy | 'm' Hover Mage); server broadcasts one compact snapshot at 3 Hz, only when something changed.
// Chat: signed-in (XAMAN) accounts only, stored in the social SQLite (channel 'CITY'), same clean()/profanity mask,
// same rate limit as social chat (8 / 30 s), bans + admin hide honoured (admin hide/ban go through /admin/social/*).
const { MOONWALK } = require('../client/js/emote-core.mjs');
const { starlineEvent } = require('../client/js/starline-pods-core.mjs');
const PlayerLook = require('./player-look');   // shared body allow-list ('m' reaper default)
const Fleet = require('./space-fleet');   // ship-state field + airport pad uniqueness + docking ports (SPACE_FLEET=0 = off)
const Fish = require('./fish'), Pay = require('./payments'), { db, clean } = require('./social'), Nft = require('./nft'), Scam = require('./scam'), Hate = require('./hate'), Flair = require('./flair'), Eco = require('./eco');
Flair.init({ rpc: Eco.rpc, pools: () => (Eco.data() || {}).pools || [] });
const MAX = 60, CH = 'CITY', OWNER = process.env.OWNER_ACCT || Buffer.from('ck5iUjRHdzlkOUpSTGRrYjRyQWhrV0RjSnlLUmszOUZvQQ==', 'base64').toString();
// Original server-side free City jetpack allowlist: owner and Gnasty. The restored BURN
// exemption is centralized in jetpack.js with other configured exemptions and paid grants.
const JETSET = new Set([OWNER, Buffer.from('ckR0VUVNRlZEaTNLN1RVUUFRTGk2eHhhMVdDZXI4NGRjQQ==', 'base64').toString()]);
const Jetpack = require('./jetpack');
const hasJet = a => !!(a && (JETSET.has(a) || Jetpack.ownsCity(a)));
const q = s => db.prepare(s);
const st = {
  getP: q('SELECT name, banned, created FROM profiles WHERE acct=?'),
  insP: q('INSERT OR IGNORE INTO profiles(acct,name,created,last_seen) VALUES(?,?,?,?)'),
  seen: q('UPDATE profiles SET last_seen=? WHERE acct=?'),
  ins: q('INSERT INTO chat(channel,acct,body,created) VALUES(?,?,?,?)'),
  recent: q(`SELECT c.id,c.acct,c.body,c.created,pr.name FROM chat c JOIN profiles pr ON pr.acct=c.acct WHERE c.channel=? AND c.hidden=0 AND pr.banned=0 ORDER BY c.id DESC LIMIT 30`),
};
const rooms = new Map();
let nextCityId = 1;
const buckets = new Map();
function rate(key, n, ms) { const t = Date.now(), a = (buckets.get(key) || []).filter(x => t - x < ms); if (a.length >= n) return true; a.push(t); buckets.set(key, a); return false; }
setInterval(() => { const t = Date.now(); for (const [k, a] of buckets) if (!a.some(x => t - x < 600e3)) buckets.delete(k); }, 600e3).unref();
const ADJ = ['Ember', 'Neon', 'Ash', 'Blaze', 'Cinder', 'Volt', 'Frost', 'Nova', 'Pyro', 'Spark'], NOUN = ['Fox', 'Runner', 'Owl', 'Wolf', 'Drifter', 'Moth', 'Hawk', 'Lynx'];
const num = v => (typeof v === 'number' && isFinite(v)) ? Math.max(-2000, Math.min(2000, Math.round(v * 10) / 10)) : 0;
// The fight layout rides on the welcome frame. A 64KB cap dropped the next
// wanted or curb message while that frame was still buffered.
const send = (ws, o) => { if (ws.readyState === 1 && ws.bufferedAmount < 768e3) ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
const { roomKey } = require('./city-room');
const { makeWanted, infamousEnabled, infamousStreetsEnabled, infamousPulseEnabled } = require('./city-wanted');
const InfamousEvents = require('./infamous-events');
const { makeNpcTakedown, npcTakedownEnabled } = require('./city-npc-takedown');   // NPCs knocked out + sent to hospital (shared)
const { useEco } = require('./city-blockers');
useEco(() => { try { return Eco.data(); } catch { return null; } });
const { makeCityVehicles } = require('./city-vehicle-claim');
const { makeCarjack, carjackEnabled, roadTest: carjackRoad } = require('./city-carjack');
const { makeResidents } = require('./city-residents');
const { makeSharedTraffic, sharedTrafficPolicy, createBaseTrafficContinuity } = require('./city-shared-traffic');
const BaseTraffic = createBaseTrafficContinuity();
// Optional fictional civic receipt, shared beyond an empty room's lifetime.
const { createCivicRoomBridge } = require('./city-civic-bridge');
// Additional opt-in for the two named AION routines only. Existing NPC world
// client claims/private greetings never feed this authoritative memory.
let routineStore=null;
if(process.env.CITY_SHARED_RESIDENT_ROUTINE_PERSIST==='1'&&process.env.CITY_SHARED_RESIDENT_ROUTINE==='1'&&
   process.env.CITY_SHARED_RESIDENT==='1'&&process.env.CITY_CIVIC_SIM==='1'&&process.env.NPC_SHARED_MEMORY!=='0'&&
   infamousEnabled('xrpl')&&infamousStreetsEnabled()){
  try{
    routineStore=require('./city-resident-routine-store').createCityRoutineStore({
      filename:require('path').join(require('./config').DATA_DIR,'npc-city-routines.db')});
  }catch(e){console.warn('[city-aion] durable routine store unavailable',e.message);}
}
const {namedResidentPolicy,namedResidentWithdrawalPolicy}=require('./city-residents-policy');
const namedCitywide=infamousEnabled('xrpl')&&infamousStreetsEnabled();
const namedRelease=namedResidentPolicy('xrpl',namedCitywide,process.env);
const namedWithdrawal=namedResidentWithdrawalPolicy('xrpl',namedCitywide,process.env);
const Civic = createCivicRoomBridge({enabled:namedRelease.civic,routineStore});
// Explicit game-only NPC payroll preview. No player/account integration.
// Disabled unless the original shared civic officer authority is available.
let npcEconomy=null,economySnapshotWarning=false;
if(process.env.CITY_AION_ECONOMY==='1'&&namedRelease.residents&&namedRelease.civic&&process.env.CITY_SHARED_RESIDENT_OFFICER==='1'){
  try{npcEconomy=require('./city-npc-economy-store').createNpcEconomyStore({
    filename:require('path').join(require('./config').DATA_DIR,'npc-city-economy.db'),
    stockPreview:process.env.CITY_SHARED_RESIDENT_MART_STOCK==='1'&&process.env.CITY_SHARED_RESIDENT_MART_VISIT==='1'&&process.env.CITY_INFAMOUS_CURB!=='0',
    storagePreview:process.env.CITY_SHARED_RESIDENT_MART_LOCKER==='1'});}
  catch{console.warn('[city-aion] NPC economy preview unavailable');}
}
function npcEconomyField(room){
  if(!room.npcEconomy)return {};
  try{if(room.npcEconomy.snapshotBundle)return room.npcEconomy.snapshotBundle();const state=room.npcEconomy.snapshot();return state?{aionEconomy:state}:{};}
  catch{if(!economySnapshotWarning){economySnapshotWarning=true;console.warn('[city-aion] NPC economy snapshot unavailable');}return {};}
}
const { canonicalNpcProfile } = require('./npc-world.mjs');
// Nearby AMM tube traffic (server/amm-nearby-watch.js): players report the pools around them ({t:'ammn',a:[amm...]}),
// and validated swaps eco.js already streams for those pools are relayed back ({t:'ammx',x:[...]}) so nearby buildings get live ships.
const { createNearbyWatch } = require('./amm-nearby-watch');
const ecoPools = () => { try { return (Eco.data() || {}).pools || []; } catch { return []; } };
const Nearby = process.env.AMM_NEARBY === '0' ? null : createNearbyWatch({
  known: () => new Set(ecoPools().filter(p => p.amm).map(p => p.amm)),
  covered: () => ecoPools().filter(p => p.amm).map(p => p.amm),   // eco.js subscribes every city pool (core + promoted shards)
  recent: () => { try { return Eco._recent() || []; } catch { return []; } },
});
if (Nearby && typeof Eco.onTrades === 'function') Eco.onTrades(list => { for (const rec of list) Nearby.onTrade(rec, (c, o) => { if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); }); });
function roomOf(key) {
  let room = rooms.get(key);
  if (!room) {
    room = { key, clients: new Map(), dirty: false, channel: key === 'xrpl' ? CH : CH + ':' + key };
    if (infamousEnabled(key)) {
      room.wanted = makeWanted(room.clients, o => {
        if (!o.active) { room.vehicles?.release(o.id,Date.now()); room.carjack?.release(o.id,Date.now()); }
        const payload = JSON.stringify(o);
        for (const c of room.clients.values()) send(c.ws, payload);
      }, () => { room.dirty = true; }, { skill:true, onEvent:(type,data)=>InfamousEvents.emit(type,{room:key,...data}), reply:(c,event)=>send(c.ws,event), knownNpc:id=>!!canonicalNpcProfile(id), citywide:infamousStreetsEnabled(), canDrive:c=>!!room.vehicles?.driver(c.id)||!!room.carjack?.driver(c.id), residentPreview:()=>!!room.residents||!!room.movingTraffic?.interaction, confrontResident:(id,pos,now)=>Civic.confront(room,id,pos,now), contactCourier:(id,pos,now)=>Civic.contact(room,id,pos,now), pulse:infamousPulseEnabled() });
    }
    if (npcTakedownEnabled()) room.npcKo = makeNpcTakedown({ clients: room.clients, broadcast: o => { const payload = JSON.stringify(o); for (const c of room.clients.values()) send(c.ws, payload); },
      reply: (c, o) => send(c.ws, o), wanted: () => room.wanted || null, driver: c => room.vehicles?.driver(c.id) || room.carjack?.driver(c.id) || null, onEvent: (type, data) => InfamousEvents.emit(type, { room: key, ...data }) });
    if (key==='xrpl' && room.wanted?.citywide && process.env.CITY_INFAMOUS_CURB!=='0') {
      room.vehicles = makeCityVehicles({mark:()=>{ room.dirty=true; }, startWanted:(c,n,activeOnly)=>room.wanted.carStolen(c,n,activeOnly)});
      // INFAMOUS carjacking of moving traffic (server/city-carjack.js). Kill switch CITY_CARJACK=0.
      if (carjackEnabled()) room.carjack = makeCarjack({ clients: room.clients, wanted: () => room.wanted, mark: () => { room.dirty = true; },
        broadcast: o => { const payload = JSON.stringify(o); for (const c of room.clients.values()) send(c.ws, payload); },
        npcKo: () => room.npcKo || null, curbDriver: c => !!room.vehicles?.driver(c.id),
        onRoad: p => { try { return carjackRoad(require('./city-blockers').ensure().full)(p); } catch { return true; } },
        onEvent: (type, data) => InfamousEvents.emit(type, { room: key, ...data }) });
    }
    if(key==='xrpl' && room.wanted?.citywide && namedRelease.residents){
      if(npcEconomy)room.npcEconomy={
        snapshot:()=>npcEconomy.snapshot(),
        completedDuty:receipt=>{const ok=npcEconomy.completedDuty(receipt);if(ok)room.npcEconomyDirty=true;return ok;},
        ...(npcEconomy.settleMartArrival?{snapshotBundle:()=>npcEconomy.snapshotBundle(),settleMartArrival:arrival=>{const ok=npcEconomy.settleMartArrival(arrival);if(ok)room.npcEconomyDirty=true;return ok;}}:{}),
        ...(npcEconomy.settleMartLockerReturn?{settleMartLockerReturn:receipt=>{const ok=npcEconomy.settleMartLockerReturn(receipt);if(ok)room.npcEconomyDirty=true;return ok;}}:{})
      };
      room.residents=makeResidents(()=>{room.dirty=true;},{officer:process.env.CITY_SHARED_RESIDENT_OFFICER==='1',social:process.env.CITY_SHARED_RESIDENT_SOCIAL==='1',routine:namedRelease.routine,withdrawal:namedWithdrawal,routineStore,economy:room.npcEconomy,westCrossing:process.env.CITY_SHARED_RESIDENT_WEST_CROSSING==='1'&&!!room.vehicles,martVisit:process.env.CITY_SHARED_RESIDENT_MART_VISIT==='1'&&!!room.vehicles&&!!room.npcEconomy,nwCrossing:namedRelease.civic&&process.env.CITY_SHARED_RESIDENT_NW_CROSSING==='1'&&process.env.MARKET_HOLOGRAM==='0'&&!!room.vehicles&&process.env.CITY_SHARED_RESIDENT_WEST_CROSSING!=='1'&&process.env.CITY_SHARED_RESIDENT_MART_VISIT!=='1',leaseRows:at=>room.vehicles?.snapshot(at)||[],movingRows:()=>{if(!room.movingTraffic)return {enabled:false,rows:[]};const p=room.movingTraffic.baseDriver?room.movingTraffic.packet?.():null;return {enabled:true,rows:p?.movingTraffic??null,at:p?.movingTrafficAt};}});
    }
    // Base street presence is independent of Wanted; only the existing explicit
    // interaction preview still needs a citywide Wanted authority.
    const trafficPolicy=sharedTrafficPolicy(key,!!room.wanted?.citywide,process.env);
    if(trafficPolicy?.baseDriver) room.movingTraffic=BaseTraffic.attach(room,Date.now());
    else if(trafficPolicy) room.movingTraffic=makeSharedTraffic(()=>{room.dirty=true;},{...trafficPolicy,leaseRows:at=>room.vehicles?.snapshot(at)||[]});
    rooms.set(key, room);
  }
  return room;
}

function attach(ws, url, pass, ip, routes) {
  const room = roomOf(roomKey(url, routes));
  const clients = room.clients;
  const bcast = o => { const s = JSON.stringify(o); for (const c of clients.values()) send(c.ws, s); };
  const mark = () => { room.dirty = true; };
  if (clients.size >= MAX || [...clients.values()].filter(c => c.ip === ip).length >= 6) { send(ws, { t: 'e', e: 'city_full' }); return ws.close(); }
  const id = nextCityId++; let acct = null, name, og = false;
  if (pass && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(pass.acct)) {
    const t = Date.now(); st.insP.run(pass.acct, 'burner-' + pass.acct.slice(1, 6), t, t); st.seen.run(t, pass.acct);
    const p = st.getP.get(pass.acct); if (!p.banned) { acct = pass.acct; name = p.name; og = Flair.isOg(p.created); }
  }
  if (!acct) name = ADJ[(Math.random() * ADJ.length) | 0] + NOUN[(Math.random() * NOUN.length) | 0] + '-' + (100 + ((Math.random() * 900) | 0));
  const c = { id, ws, ip, acct, name, og, fl: 0, guest: !acct, x: 0, y: 0, z: 0, r: 0, seen: false, win: Date.now(), msgs: 0 };
  clients.set(id, c); mark();
  if (acct) c.fl = Flair.tier(acct, v => { c.fl = v; mark(); });
  c.nft = acct ? Nft.charFor(acct) : null; if (c.nft) bcast({ t: 'n', m: { [id]: c.nft } });
  { const all = {}; for (const o of clients.values()) if (o.nft) all[o.id] = o.nft; if (Object.keys(all).length) send(ws, { t: 'n', m: all }); }
  const civic=Civic.welcome(room,Date.now());
  send(ws, { t: 'w', id, room: room.key, name, guest: c.guest, ...(room.npcKo ? { npcKo: room.npcKo.snapshot() } : {}), ...(room.wanted ? { wantedPreview: true, wantedCitywide: room.wanted.citywide, ...(room.wanted.citywide ? { fightLayout: room.wanted.layout() } : {}) } : {}), ...(room.vehicles ? { curbVehicles: true, cv:room.vehicles.snapshot(Date.now()) } : {}), ...(room.carjack ? { carjack: true, cj: room.carjack.snapshot() } : {}), ...(room.residents?{residents:room.residents.snapshot(),...(room.residents.social?{residentSocial:true}:{})}:{}), ...npcEconomyField(room), ...(room.movingTraffic?.packet()||{}), ...(civic?{civic}:{}), canChat: !!acct, jet: hasJet(acct), msgs: st.recent.all(room.channel).reverse().map(m => ({ id: m.id, acct: m.acct, name: m.name, b: m.body, ts: m.created })) });
  ws.on('message', d => {
    const n = Date.now(); if (n - c.win > 1000) { c.win = n; c.msgs = 0; } if (++c.msgs > 6) return;
    let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return;
    if(m.t==='civic')return; // server-to-client receipt only; no client write route
    if(m.t==='civic-support'){
      const seq=Civic.support(room,c,m,n);
      if(['dex','calloway'].includes(m.npc)&&Number.isSafeInteger(m.causeSeq)&&m.causeSeq>0)send(ws,{t:'civic-support-result',npc:m.npc,causeSeq:m.causeSeq,seq:seq||null});
      return;
    }
    if (m.t === 'cv') {
      if (!room.vehicles || typeof m.id!=='string' || rate('curb:'+c.id, 6, 6000)) return;
      if (m.op==='release' && room.carjack?.driver(id)?.id===m.id) { room.carjack.release(id,n); return; }
      if (m.op==='release' && room.vehicles.driver(id)?.bay.id===m.id) room.vehicles.release(id,n);
      if (m.op==='claim'||m.op==='claim-active') {
        const granted=room.vehicles.claim(c,m.id,n,room.wanted.position(c)||c,m.op==='claim-active');
        if(granted&&room.residents)room.wanted.invalidateResidentPose(c);
        const handoffDirection=granted?room.vehicles.driver(id)?.handoff?.dir:null;
        send(ws,{t:'cv',op:granted?'granted':'denied',id:m.id,...([-1,1].includes(handoffDirection)?{handoffDirection}:{})});
      }
      return;
    }
    if (m.t === 'cj') {
      if (!room.carjack || m.op !== 'jack' || rate('cj:'+c.id, 4, 6000)) return;
      const r = room.carjack.jack(c, m, n);
      if (r?.ok && room.residents) room.wanted.invalidateResidentPose(c);
      send(ws, { t: 'cj', op: r?.ok ? 'granted' : 'denied', id: r?.ok ? r.id : (typeof m.id === 'string' ? m.id : null), ...(r?.ok ? {} : { why: String(r) }), rq: Number.isSafeInteger(m.rq) ? m.rq : 0 });
      return;
    }
    if (m.t==='p' && Number.isInteger(m.layoutV) && m.layoutV >= 0 && m.layoutV <= 0xFFFFFFFF) c.layoutV = m.layoutV;
    let cvChecked=false;
    if(m.t==='p' && room.carjack?.driver(id)){
      // Jacked car: same rule as a curb lease (no drive pose until the seat animation, bounded speed / turn per tick).
      if(m.cv===undefined || m.sh || m.b || m.j || m.md!=='w')return;
      const v=room.carjack.move(c,m.cv,n,pose=>room.wanted.roam(c,{...m,x:pose.x,y:0,z:pose.z,md:'w'},n)!==false);
      if(!v){
        const q=room.carjack.driver(id);
        if(q&&n>=q.claimedAt+1300)send(ws,{t:'cv',op:'correct',id:q.id,pose:[q.x,q.z,q.yaw]});
        return;
      }
      m.x=v.x;m.y=0;m.z=v.z;
      cvChecked=true;
    }
    else     if(m.t==='p' && room.vehicles?.driver(id)){
      // The door/step-out animation moves the local avatar only. Until the first
      // accepted drive pose, Stand down must use the original curb position.
      if(m.cv===undefined || m.sh || m.b || m.j || m.md!=='w')return;
      const existing=room.vehicles.driver(id);
      const v=room.vehicles.move(c,m.cv,n,pose=>
        (!room.movingTraffic||room.movingTraffic.clearLeaseMove(existing.bay.id,existing,pose,n))&&
        (!room.residents||room.residents.clearLeaseMove(existing.bay.id,existing,pose,n))&&
        room.wanted.roam(c,{...m,x:pose.x,y:0,z:pose.z,md:'w'},n)!==false);
      if(!v){
        const q=room.vehicles.driver(id);
        // Only reconcile a connected driver's own predicted visual; never an observer.
        if(n>=q.claimedAt+1300)send(ws,{t:'cv',op:'correct',id:q.bay.id,pose:[q.x,q.z,q.yaw]});
        return;
      }
      m.x=v.x;m.y=0;m.z=v.z;
      cvChecked=true;
    }
    if (m.t === 'nko') { room.npcKo?.handle(c, m, n); return; }
    if (m.t === 'wanted') { if(!(room.vehicles&&m.op==='take-parked-car'))room.wanted?.handle(c, m, n); return; }
    if (m.t === 'p' && room.wanted?.input(c,m.wd,n)) return;
    if (m.t==='p' && !cvChecked && room.wanted?.roam(c,m,n)===false) return;
    // No state-mutating city actions during a contest. Citywide INFAMOUS is part of the shared city,
    // so chat, NFT looks and AMM watch (social / read-only) keep working while Wanted.
    if (room.wanted?.position(c) && !(room.wanted.citywide && ['p','c','nft','ammn'].includes(m.t))) return;
    if (m.t === 'dock' || m.t === 'undock') { Fleet.dock(c, m, clients, o => send(ws, o)); return; }   // multi-ship docking ports (server/space-fleet.js)
    if (m.t === 'p') { c.x = num(m.x); c.y = num(m.y); c.z = num(m.z); c.r = Math.round((+m.r || 0) * 100) / 100; c.b = m.b ? 1 : 0; c.bt = Fish.BOATS.some(v => v.id === m.bt) ? m.bt : 'skiff'; if (c.acct && c.bt !== 'skiff') { if (!c.btOk || c.btOk.id !== c.bt || n - c.btOk.t > 30e3) { let own = false; try { own = Fish.get(c.acct).boats.includes(c.bt); } catch (e) { } c.btOk = { id: c.bt, t: n, ok: own }; } if (!c.btOk.ok) c.bt = 'skiff'; }   /* signed-in: only show a boat class the server says this wallet owns */ c.md = ['w', 'f', 'b'].includes(m.md) ? m.md : 'f'; c.j = (hasJet(acct) && m.j) ? 1 : 0; if (m.k && c.k === undefined) { try { c.k = !!(c.acct && Pay.owned(c.acct).includes('drone_burncoin')); } catch (e) { c.k = false; } } else if (!m.k) c.k = undefined; c.pm = PlayerLook.authorizedPm(m.pm, c.acct); c.rc = m.rc ? 1 : 0; c.rn = Math.max(1, Math.min(5, (m.rn | 0) || 1));   /* raccoons the client shows (1 per RACC NFT, max 5); clamped below to the verified count */ c.cc = m.cc ? 1 : 0;   /* Chicken Companion opt-in; only re-broadcast for verified Roost chicken owners (server/chicken-companion.js) */   /* Raccoon Companion opt-in; only re-broadcast for verified RACC holders (server/raccoon-companion.js) */ c.sh = Fleet.shipState(m.sh, c, clients);   /* flying CB1 in City airspace: [x,y,z,yaw,pitch,pad] (server/space-fleet.js) */
      if(m.em===MOONWALK.id&&c.md==='w'&&!c.b&&!c.j&&c.acct&&Pay.hasItem(c.acct,MOONWALK.item)){
        if(!c.emHeld)c.emUntil=n+MOONWALK.duration*1000;
        c.emHeld=true;
      }else{c.emHeld=false;c.emUntil=0} c.seen = true; c.posAt = n; Civic.notePassivePose(room,c,m,n); mark(); }
    else if (m.t === 'fs') {   // fishing pose others can see: 0 off | 1 waiting | 2 bite | 3 reeling, bobber spot, rod look
      if (rate('fs:' + room.key + ':' + c.id, 12, 10e3)) return; const s = [0, 1, 2, 3].includes(m.s) ? m.s : 0; c.fs = s ? [s, num(m.x), num(m.z), Math.max(0, Math.min(3, m.rd | 0))] : 0; mark(); }
    else if (m.t === 'fc') {   // a catch: signed-in players show the server-landed fish; guests a generic one
      if (rate('fc:' + room.key + ':' + c.id, 1, 4e3)) return; let f = null;
      if (c.acct) { const L = Fish.lastLanded(c.acct); if (!L || Date.now() - L.t > 15e3 || L.shown) return; L.shown = 1; f = { sp: L.id, kg: L.kg, r: L.r }; }
      else f = { sp: 'minnow', kg: 0.2, r: 0 };
      const s = JSON.stringify({ t: 'fc', pid: id, ...f }); for (const o of clients.values()) if (o.id !== id) send(o.ws, s); }
    else if (m.t === 'sl') {   // personal Starline pod: cosmetic depart/arrive so nearby clients can play the same bay animation
      const ev = starlineEvent(m); if (!ev || rate('sl:' + c.id, 4, 10e3)) return;
      const s = JSON.stringify({ t: 'sl', pid: id, op: ev.op, bay: ev.bay, dest: ev.dest });
      for (const o of clients.values()) if (o.id !== id) send(o.ws, s); }
    else if (m.t === 'ab') {   // AEGIS Response Ops relay: a beacon hold heartbeat (h) or stabilization (s); cosmetic only, no rewards server-side
      if (rate('ab:' + room.key + ':' + c.id, 14, 10e3) || typeof m.k !== 'string' || !/^w\d{1,10}-[0-2]$/.test(m.k)) return;
      const s = JSON.stringify({ t: 'ab', pid: id, name: c.name, k: m.k, h: m.h ? 1 : 0, s: m.s ? 1 : 0 }); for (const o of clients.values()) if (o.id !== id) send(o.ws, s); }
    else if (m.t === 'ammn') { if (!Nearby || room.key !== 'xrpl') return; if (c.ammnAt && n - c.ammnAt < 1500) return; c.ammnAt = n; const acc = Nearby.setInterest(c, Array.isArray(m.a) ? m.a.slice(0, 40) : []); const rec = Nearby.recentFor(c); send(ws, { t: 'ammx', a: acc.length, ...(rec.length ? { x: rec } : {}) }); }
    else if (m.t === 'nft') { if (!c.acct || rate('nft:' + room.key + ':' + c.id, 4, 60e3)) return; c.nft = Nft.charFor(c.acct); bcast({ t: 'n', m: { [id]: c.nft } }); }
    else if (m.t === 'c') {
      if (!c.acct) return send(ws, { t: 'e', e: 'sign_in_with_xaman' });
      const p = st.getP.get(c.acct); if (!p || p.banned) return send(ws, { t: 'e', e: 'banned' });
      if (rate('chat:' + c.acct, 8, 30e3)) return send(ws, { t: 'e', e: 'slow_down' });
      if (Scam.muted(c.acct) || Scam.muted('ip:' + c.ip)) return send(ws, { t: 'e', e: 'muted' });
      if (rate('chatip:' + c.ip, 12, 30e3)) return send(ws, { t: 'e', e: 'slow_down' });
      if (Hate.muted(c.acct)) return send(ws, { t: 'e', e: 'muted' });
      if (Hate.hit(clean(m.b, 280))) { Hate.report(c.acct, clean(m.b, 280)); return send(ws, { t: 'e', e: 'message_removed' }); }
      const sc = Scam.scrub(clean(m.b, 280).replace(/\n/g, ' ')); if (sc.reasons.length) { Scam.strike(c.acct); Scam.strike('ip:' + c.ip); }
      if (sc.blocked) return send(ws, { t: 'e', e: 'blocked_scam' });
      const text = clean(sc.text, 280); if (!text) return;
      const mid = Number(st.ins.run(room.channel, c.acct, text, n).lastInsertRowid);
      bcast({ t: 'c', id: mid, pid: id, acct: c.acct, name: p.name, b: text, ts: n });
    }
  });
  ws.on('close', () => { Fleet.release(c); const now=Date.now(); room.vehicles?.release(id,now,true); room.carjack?.release(id,now); room.wanted?.disconnect(id); Nearby?.remove(c); clients.delete(id); if (!clients.size && rooms.get(room.key)===room) { BaseTraffic.detach(room,now); rooms.delete(room.key); } else mark(); });
}
setInterval(() => {
  for (const room of rooms.values()) {
    const clients = room.clients;
    for (const c of clients.values()) if (c.emUntil && c.emUntil <= Date.now()) { c.emUntil = 0; room.dirty = true; }
    const now=Date.now();
    room.wanted?.tick(now); room.npcKo?.tick(now);
    room.residents?.tick(now);
    room.movingTraffic?.tick(now);
    if(room.vehicles){
      room.vehicles.tick(now);
      for(const c of clients.values())if(room.vehicles.driver(c.id)&&!room.wanted.position(c))room.vehicles.release(c.id,now);
    }
    if(room.carjack){
      room.carjack.tick(now);
      for(const c of clients.values())if(room.carjack.driver(c.id)&&!room.wanted.position(c))room.carjack.release(c.id,now);
    }
    const civic=Civic.packet(room,now);
    if(civic){const payload=JSON.stringify(civic);for(const c of clients.values())send(c.ws,payload);}
    // Welcome carries the initial snapshot. A new committed fictional duty
    // sends one bounded update, not the ledger on every movement packet.
    if(room.npcEconomyDirty&&now>=(room.npcEconomyRetryAt||0)){
      const field=npcEconomyField(room);
      if(field.aionEconomy){room.npcEconomyDirty=false;const payload=JSON.stringify({t:'aion-economy',room:room.key,...field});for(const c of clients.values())send(c.ws,payload);}
      else room.npcEconomyRetryAt=now+5000;
    }
    if (!room.dirty) continue;
    room.dirty = false;
    const p = [...clients.values()].filter(c => c.seen).map(c => { const a=room.wanted?.position(c)||c; return [c.id, c.name, c.guest ? 1 : 0, a.x, a.y, a.z, c.r, c.b ? 1 : 0, c.k ? 1 : 0, c.md || 'f', c.j ? 1 : 0, c.fs || 0, (c.fl || 0) | (c.og ? 4 : 0), c.bt || 'skiff', c.pm || PlayerLook.DEFAULT_PM, c.sh || 0]; });
    const emotes = {}, rc = {}, cc = {}, rn = {};
    for (const c of clients.values()) if (c.rc && c.seen && RaccoonCompanion.showsCompanion(c.acct)) { rc[c.id] = 1; const k = Math.min(c.rn || 1, RaccoonCompanion.companionCount ? RaccoonCompanion.companionCount(c.acct) : 1); if (k > 1) rn[c.id] = k; }   /* rn: extra raccoons (one per RACC NFT, max 5); old clients ignore it and show one */
    for (const c of clients.values()) if (c.cc && c.seen) { const flock = ChickenCompanion.showsFlock(c.acct); if (flock) cc[c.id] = flock; }
    for (const c of clients.values()) if (c.emUntil > Date.now()) emotes[c.id] = MOONWALK.id;
    const snap = JSON.stringify({ t: 's', n: clients.size, room: room.key, p, emotes, ...(Object.keys(rc).length ? { rc } : {}), ...(Object.keys(rn).length ? { rn } : {}), ...(Object.keys(cc).length ? { cc } : {}), ...(room.wanted ? { wanted:room.wanted.roster(now), ...(room.wanted.chases?.() ? { wch:room.wanted.chases() } : {}) } : {}), ...(room.vehicles ? { cv:room.vehicles.snapshot(now) } : {}), ...(room.carjack ? { cj:room.carjack.snapshot() } : {}), ...(room.residents?{residents:room.residents.snapshot(),...(room.residents.social?{residentSocial:true}:{})}: {}), ...(room.movingTraffic?.packet()||{}) });
    for (const c of clients.values()) send(c.ws, snap);
  }
}, 333).unref();
setInterval(() => { for (const room of rooms.values()) for (const c of room.clients.values()) if (c.acct) { const v = Flair.tier(c.acct, t => { c.fl = t; room.dirty = true; }); if (v !== c.fl) { c.fl = v; room.dirty = true; } } }, 120e3).unref();
setInterval(() => { for (const room of rooms.values()) { const m = {}; let any = false; for (const c of room.clients.values()) if (c.acct) { const n = Nft.charFor(c.acct); if ((n?.id || null) !== (c.nft?.id || null)) { c.nft = n; m[c.id] = n; any = true; } } if (any) { const s = JSON.stringify({ t: 'n', m }); for (const c of room.clients.values()) send(c.ws, s); } } }, 60e3).unref();
module.exports = { Nearby, attach, roomKey, roomCount: () => rooms.size, count: () => { let n = 0; for (const room of rooms.values()) n += room.clients.size; return n; } };
