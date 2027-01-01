'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const zones=require('../client/data/estates-yard-zones-v1.json');
const catalog=require('../client/data/estate-catalog.json');
const {buildEstatesIslandScene}=require('../client/js/estates-island-scene.mjs');
const {unpackEstateYard}=require('../client/js/estates-yard-zones.mjs');
const {estateUpgradeExteriorParts}=require('../client/js/estates-tycoon-architecture.mjs');
const {
  defaultUpgradePropsFor,
  resolveUpgradeMoves,
  transformUpgradeParts,
  isMovableYardUpgrade,
}=require('../client/js/estates-yard-upgrades.mjs');
const {createEstateYardStore}=require('./estate-shared-yard');

const scene=buildEstatesIslandScene({catalog,seed:20261024});
const lotById=new Map(scene.lots.filter(l=>l.propertyId).map(l=>[l.propertyId,l]));

function findFreeSpot(yard,level,w,d,avoid=new Set()){
  for(const cell of yard.cells.values()){
    if(cell.level>level)continue;
    let ok=true;
    for(let dx=0;dx<w;dx++)for(let dz=0;dz<d;dz++){
      const k=(cell.x+dx)+':'+(cell.z+dz),c=yard.cells.get(k);
      if(!c||c.level>level||avoid.has(k)){ok=false;break;}
    }
    if(ok)return {x:cell.x,z:cell.z};
  }
  return null;
}

test('upgrade prop catalog picks standalone yard fixtures and excludes flat-roof gardens',()=>{
  const starter=lotById.get('starter-01');
  const mansion=lotById.get('mansion-01');
  const apartment=lotById.get('apartment-01');
  assert.equal(isMovableYardUpgrade(starter,'roof-garden'),true);
  assert.equal(isMovableYardUpgrade(mansion,'roof-garden'),false);
  assert.equal(isMovableYardUpgrade(apartment,'roof-garden'),false);
  assert.equal(isMovableYardUpgrade(starter,'security-upgrade'),false);
  assert.equal(isMovableYardUpgrade(starter,'privacy-fence'),false);
  assert.equal(isMovableYardUpgrade(starter,'fire-pit'),true);
  assert.equal(isMovableYardUpgrade(starter,'garden-pond'),true);
});

test('Phase 3A store: upgrade-prop move persistence, boundary/collision checks, enlargement preserves coords, transfer & clear',()=>{
  const dir=mkdtempSync(join(tmpdir(),'estates-yard-p3-')),dbPath=join(dir,'qa.db');
  let db=new DatabaseSync(dbPath),level=0;
  const propertyId='starter-01';
  const lot=lotById.get(propertyId),yard=unpackEstateYard(zones,propertyId);
  const unlocked=['fire-pit','custom-sign'];
  try{
    db.exec(`CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL);
      INSERT INTO estate_property_ownership VALUES('${propertyId}','ownerA');`);
    // Simulate a legacy DB table created without upgrade_moves_json to verify safe additive migration.
    db.exec(`CREATE TABLE estate_shared_yard_lots(
      property_id TEXT PRIMARY KEY NOT NULL,revision INTEGER NOT NULL,grid_version INTEGER NOT NULL,props_json TEXT NOT NULL
    );`);
    const baseCell=[...yard.cells.values()].find(c=>c.level===0);
    const legacyProp={id:'yard-legacy',kind:'block',x:baseCell.x,z:baseCell.z,rotation:0};
    db.prepare('INSERT INTO estate_shared_yard_lots VALUES(?,?,?,?)').run(propertyId,1,1,JSON.stringify([legacyProp]));

    let store=createEstateYardStore({db,levelFor:()=>level,upgradesFor:()=>unlocked,lotsById:lotById});
    const initial=store.state(propertyId,'ownerA');
    assert.equal(initial.ok,true);
    assert.deepEqual(initial.props,[legacyProp],'legacy placed coordinates preserved');
    assert.deepEqual(initial.upgradeMoves,[]);
    assert.equal(initial.upgradeDefaults.length,2);

    const sign=initial.upgradeDefaults.find(u=>u.itemId==='custom-sign');
    const pit=initial.upgradeDefaults.find(u=>u.itemId==='fire-pit');
    const signSpot=findFreeSpot(yard,0,sign.d,sign.w,new Set([baseCell.x+':'+baseCell.z]));
    assert.ok(signSpot,'starter-01 level 0 has room for rotated custom-sign');

    // Locked/unowned upgrade rejected.
    assert.equal(store.save({propertyId,acct:'ownerA',version:1,revision:1,props:[legacyProp],
      upgradeMoves:[{id:'upg-garden-pond',x:signSpot.x,z:signSpot.z,rotation:0}]}).error,'invalid_upgrade_move');
    // Out-of-bounds / road / neighbor lot rejected.
    assert.equal(store.save({propertyId,acct:'ownerA',version:1,revision:1,props:[legacyProp],
      upgradeMoves:[{id:sign.id,x:999,z:999,rotation:0}]}).error,'upgrade_out_of_bounds');
    // Locked level-1 expansion rejected at level 0.
    const l1Cell=[...yard.cells.values()].find(c=>c.level===1);
    assert.equal(store.save({propertyId,acct:'ownerA',version:1,revision:1,props:[legacyProp],
      upgradeMoves:[{id:sign.id,x:l1Cell.x,z:l1Cell.z,rotation:0}]}).error,'upgrade_out_of_bounds');
    // Collision with placed prop rejected.
    assert.equal(store.save({propertyId,acct:'ownerA',version:1,revision:1,
      props:[legacyProp,{id:'yard-blk',kind:'block',x:signSpot.x,z:signSpot.z,rotation:0}],
      upgradeMoves:[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]}).error,'upgrade_collision');
    // Owner-only write enforcement.
    assert.equal(store.save({propertyId,acct:'visitor',version:1,revision:1,props:[legacyProp],
      upgradeMoves:[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]}).error,'property_owner_required');

    // Valid move persists cleanly alongside legacy prop.
    const moved=store.save({propertyId,acct:'ownerA',version:1,revision:1,props:[legacyProp],
      upgradeMoves:[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]});
    assert.equal(moved.ok,true);
    assert.equal(moved.revision,2);
    assert.deepEqual(moved.upgradeMoves,[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]);

    // Placing a new prop on top of the persisted moved upgrade (omitting upgradeMoves) is rejected!
    assert.equal(store.save({propertyId,acct:'ownerA',version:1,revision:2,
      props:[legacyProp,{id:'yard-hit',kind:'block',x:signSpot.x,z:signSpot.z,rotation:0}]}).error,'upgrade_collision');

    // Omitting upgradeMoves preserves existing moved upgrade.
    const savedNoMoves=store.save({propertyId,acct:'ownerA',version:1,revision:2,props:[legacyProp]});
    assert.equal(savedNoMoves.ok,true);
    assert.deepEqual(savedNoMoves.upgradeMoves,[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]);

    // Durability across SQLite restart & signed-out visitor visibility.
    db.close();db=new DatabaseSync(dbPath);
    store=createEstateYardStore({db,levelFor:()=>level,upgradesFor:()=>unlocked,lotsById:lotById});
    const publicWorld=store.world();
    assert.equal(publicWorld.enabled,true);
    assert.equal(publicWorld.yards.length,1);
    assert.deepEqual(publicWorld.yards[0].props,[legacyProp]);
    assert.deepEqual(publicWorld.yards[0].upgradeMoves,[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]);
    assert.equal(JSON.stringify(publicWorld).includes('ownerA'),false,'never leak owner wallet');

    // Upgrade yard to level 3: expands buildable area while preserving all existing coordinates (zero shift!).
    level=3;
    const occ=new Set([baseCell.x+':'+baseCell.z]);
    for(let dx=-1;dx<=sign.d;dx++)for(let dz=-1;dz<=sign.w;dz++)occ.add((signSpot.x+dx)+':'+(signSpot.z+dz));
    const pitSpot=findFreeSpot(yard,3,pit.w,pit.d,occ);
    assert.ok(pitSpot,'level 3 unlocks enough space for fire-pit');
    assert.deepEqual(store.state(propertyId,'ownerA').props,[legacyProp]);
    assert.deepEqual(store.state(propertyId,'ownerA').upgradeMoves,[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90}]);

    const afterLevel=store.save({propertyId,acct:'ownerA',version:1,revision:3,props:[legacyProp],
      upgradeMoves:[{id:sign.id,x:signSpot.x,z:signSpot.z,rotation:90},{id:pit.id,x:pitSpot.x,z:pitSpot.z,rotation:180}]});
    assert.equal(afterLevel.ok,true,'afterLevel failed: '+afterLevel.error+' pitSpot='+JSON.stringify(pitSpot));
    assert.equal(afterLevel.revision,4);

    // Transform helper moves only the targeted upgrade parts and preserves unmoved parts bit-for-bit.
    const rawParts=estateUpgradeExteriorParts(lot,unlocked);
    const transformed=transformUpgradeParts(rawParts,lot,yard,afterLevel.upgradeMoves);
    const rawSign=rawParts.find(p=>p.id==='custom-sign');
    const movedSign=transformed.find(p=>p.id==='custom-sign');
    assert.ok(movedSign.x!==rawSign.x||movedSign.z!==rawSign.z);
    assert.ok(Math.abs(movedSign.ry-Math.PI/2)<1e-6);

    // Transfer ownership: old owner blocked, new owner inherits placed props + repositioned upgrades.
    db.exec(`UPDATE estate_property_ownership SET acct='ownerB' WHERE property_id='${propertyId}'`);
    assert.equal(store.save({propertyId,acct:'ownerA',version:1,revision:4,props:[]}).error,'property_owner_required');
    const inherited=store.state(propertyId,'ownerB');
    assert.equal(inherited.ok,true);
    assert.deepEqual(inherited.props,[legacyProp]);
    assert.equal(inherited.upgradeMoves.length,2);

    // New owner can Clear Lot (removes placed props only; preserves settled moved upgrades).
    const cleared=store.save({propertyId,acct:'ownerB',version:1,revision:4,props:[]});
    assert.equal(cleared.ok,true);
    assert.deepEqual(cleared.props,[]);
    assert.equal(cleared.upgradeMoves.length,2,'clear preserves upgrades');
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('HTTP roundtrip: owner saves upgrade move, signed-out GET /api/estates/yards sees it, non-owner gets 403',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'estates-yard-http-'));
  const propertyId='starter-01',owner='rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV',guest='rwfnp2k2jU8VeFbkK85AJqu2NyAjtiaEpb';
  const child=spawn(process.execPath,['-e',`
    const Pay=require('./server/payments'),{server}=require('./server/server');
    const auth=require('./server/auth-sessions'),[propertyId,owner,guest]=process.argv.slice(1);
    Pay.sdb.prepare('INSERT OR IGNORE INTO estate_property_ownership VALUES(?,?,?,?,?,?)')
      .run(propertyId,owner,'C'.repeat(64),75000000,25,Date.now());
    Pay.sdb.prepare(\`INSERT OR IGNORE INTO estate_tycoon_orders (order_id,property_id,buyer,item_id,price_drops,share_delta,before_upgrade_drops,created_at,expires_at,status,payment_tx,ledger_index,settled_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)\`)
      .run('tycoon_'+'a'.repeat(40),propertyId,owner,'custom-sign',3000000,1,0,Date.now(),Date.now()+60000,'settled','D'.repeat(64),100,Date.now());
    const sign=acct=>{const {sid,exp}=auth.create(acct,{trusted:true});return Pay.sign({acct,sid,exp,tr:1});};
    const ready=()=>process.send({port:server.address().port,tokens:{owner:sign(owner),guest:sign(guest)}});
    if(server.listening)ready();else server.once('listening',ready);
  `,propertyId,owner,guest],{
    env:{...process.env,DATA_DIR:dir,PORT:'0',DRY_RUN:'true',BURN_JOB_IN_SERVER:'false',
      ESTATES_SHARED_YARDS_ENABLED:'1',XRPL_NETWORK:'testnet',XRPL_WSS:'ws://127.0.0.1:1'},
    stdio:['ignore','inherit','inherit','ipc'],
  });
  try{
    const meta=await new Promise((resolve,reject)=>{
      const t=setTimeout(()=>reject(Error('server timeout')),20000);
      child.once('message',m=>{clearTimeout(t);resolve(m);});
      child.once('exit',code=>{clearTimeout(t);reject(Error('exited '+code));});
    });
    const base='http://127.0.0.1:'+meta.port;
    const stateRes=await fetch(base+'/api/estates/yard?propertyId='+propertyId,{headers:{authorization:'Bearer '+meta.tokens.owner}});
    assert.equal(stateRes.status,200);
    const st=await stateRes.json();
    assert.equal(st.ok,true);
    assert.equal(st.upgradeDefaults.length,1);
    const sign=st.upgradeDefaults[0];
    const yard=unpackEstateYard(zones,propertyId);
    const spot=findFreeSpot(yard,st.level,sign.d,sign.w);
    assert.ok(spot);

    // Non-owner rejected with 403.
    const bad=await fetch(base+'/api/estates/yard',{method:'POST',headers:{authorization:'Bearer '+meta.tokens.guest,'content-type':'application/json'},
      body:JSON.stringify({propertyId,version:1,revision:0,props:[],upgradeMoves:[{id:sign.id,x:spot.x,z:spot.z,rotation:90}]})});
    assert.equal(bad.status,403);

    // Owner saves upgrade move + placed block.
    const blockCell=[...yard.cells.values()].find(c=>c.level<=st.level&&(c.x<spot.x||c.x>=spot.x+sign.d||c.z<spot.z||c.z>=spot.z+sign.w));
    const saveRes=await fetch(base+'/api/estates/yard',{method:'POST',headers:{authorization:'Bearer '+meta.tokens.owner,'content-type':'application/json'},
      body:JSON.stringify({propertyId,version:1,revision:0,props:[{id:'yard-1',kind:'block',x:blockCell.x,z:blockCell.z,rotation:0}],
        upgradeMoves:[{id:sign.id,x:spot.x,z:spot.z,rotation:90}]})});
    assert.equal(saveRes.status,200);
    const saved=await saveRes.json();
    assert.equal(saved.revision,1);
    assert.deepEqual(saved.upgradeMoves,[{id:sign.id,x:spot.x,z:spot.z,rotation:90}]);

    // Signed-out visitor sees both placed prop and moved upgrade prop without any wallet token.
    const pub=await (await fetch(base+'/api/estates/yards')).json();
    assert.equal(pub.enabled,true);
    const row=pub.yards.find(y=>y.propertyId===propertyId);
    assert.ok(row);
    assert.equal(row.props.length,1);
    assert.deepEqual(row.upgradeMoves,[{id:sign.id,x:spot.x,z:spot.z,rotation:90}]);
  }finally{
    if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}
    rmSync(dir,{recursive:true,force:true});
  }
});
