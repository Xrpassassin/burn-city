'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const zones=require('../client/data/estates-yard-zones-v1.json');
const {unpackEstateYard,SHARED_YARD_LIMIT}=require('../client/js/estates-yard-zones.mjs');
const {createEstateYardStore}=require('./estate-shared-yard');

test('including all 33 yards, each verified level adds connected space without any overlap',()=>{
  assert.equal(Object.keys(zones.plots).length,33);
  const world=new Set();
  for(const id of Object.keys(zones.plots)){
    const {origin,cells}=unpackEstateYard(zones,id);
    const counts=new Array(6).fill(0);
    for(const cell of cells.values()){
      counts[cell.level]++;
      const k=(cell.x+origin.x)+':'+(cell.z+origin.z);
      assert(!world.has(k),id+' overlaps '+k);world.add(k);
    }
    assert(counts.every(n=>n>0),id+' must grow at every verified level');
    for(let level=0;level<=5;level++){
      const start=[...cells.values()].find(c=>c.level===0),seen=new Set([start.x+':'+start.z]),list=[start];
      for(const c of list)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const k=(c.x+dx)+':'+(c.z+dz),next=cells.get(k);
        if(!seen.has(k)&&next?.level<=level){seen.add(k);list.push(next);}
      }
      assert.equal(list.length,counts.slice(0,level+1).reduce((a,b)=>a+b,0),id+' at '+level);
    }
  }
});

test('owner-only save, overlaps and locked cells rejected, durable reload, upgrade preserves build, stale edit rejected',()=>{
  const dir=mkdtempSync(join(tmpdir(),'estates-yard-')),path=join(dir,'qa.db');
  let db=new DatabaseSync(path),level=0;
  try{
    db.exec("CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL); INSERT INTO estate_property_ownership VALUES('trailer-01','owner')");
    const propertyId='trailer-01',yard=unpackEstateYard(zones,propertyId),levelFor=()=>level;
    const cells=[...yard.cells.values()];
    const base=cells.filter(c=>c.level===0),expansion=cells.find(c=>c.level===1);
    const piece=(cell,id='yard-1')=>({id,kind:'block',x:cell.x,z:cell.z,rotation:0});
    const first=piece(base[0]),second=piece(expansion,'yard-2');
    let store=createEstateYardStore({db,levelFor});
    const save={propertyId,acct:'owner',revision:0,version:1,props:[first]};
    assert.equal(store.save({...save,acct:'visitor'}).error,'property_owner_required');
    assert.equal(store.save({...save,version:2}).error,'yard_grid_changed');
    assert.equal(store.save({...save,props:[second]}).error,'invalid_yard');
    assert.equal(store.save({...save,props:[first,{...first,id:'overlap'}]}).error,'invalid_yard');
    assert.equal(store.save({...save,props:[{...first,x:1000}]}).error,'invalid_yard');
    assert.equal(store.save({...save,props:Array(SHARED_YARD_LIMIT+1).fill(first)}).error,'invalid_yard');
    assert.equal(store.save(save).revision,1);
    assert.equal(store.save(save).error,'yard_revision_conflict');
    db.close();db=new DatabaseSync(path);
    store=createEstateYardStore({db,levelFor});
    assert.deepEqual(store.world().yards,[{propertyId,revision:1,props:[first]}]);
    level=1;
    assert.deepEqual(store.state(propertyId,'owner').props,[first]);
    assert.equal(store.save({...save,revision:1,props:[first,second]}).revision,2);
    db.exec("UPDATE estate_property_ownership SET acct='new-owner'");
    assert.deepEqual(store.world().yards,[{propertyId,revision:2,props:[first,second]}]);
    assert.equal(store.save({...save,revision:2}).error,'property_owner_required');
    assert.deepEqual(store.state(propertyId,'new-owner').props,[first,second]);
    assert.equal(store.save({...save,acct:'new-owner',revision:1,props:[]}).error,'yard_revision_conflict');
    assert.equal(store.save({...save,acct:'new-owner',revision:2,props:[]}).revision,3);
    assert.deepEqual(store.world().yards,[{propertyId,revision:3,props:[]}]);
    db.exec("UPDATE estate_property_ownership SET acct='owner'");
    assert.deepEqual(store.state(propertyId,'owner').props,[],'an old layout must not reappear');
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('one-time preview migration imports only the layout visible to the current owner',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(`CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL);
      INSERT INTO estate_property_ownership VALUES('trailer-01','current'),('trailer-02','current');
      CREATE TABLE estate_shared_yards(property_id TEXT,owner TEXT,revision INTEGER,grid_version INTEGER,props_json TEXT,
        PRIMARY KEY(property_id,owner));
      INSERT INTO estate_shared_yards VALUES('trailer-01','former',8,1,'[]'),('trailer-01','current',2,1,'[]'),('trailer-02','former',7,1,'[]');`);
    const read=()=>createEstateYardStore({db,levelFor:()=>0});
    assert.equal(read().state('trailer-01','current').revision,2);
    assert.equal(read().save({propertyId:'trailer-01',acct:'current',version:1,revision:2,props:[]}).revision,3);
    db.exec("UPDATE estate_property_ownership SET acct='former'");
    assert.equal(read().state('trailer-01','former').revision,3,'no archived draft replaces the lot');
    assert.equal(read().state('trailer-02','former').revision,0,'a dormant archive cannot appear after restarting');
  }finally{db.close();}
});

test('rollout defaults to the production game only and retains an explicit off switch',()=>{
  const {sharedEstateYardsEnabled:enabled}=require('./estate-shared-yard-release');
  const prod={env:{FLY_APP_NAME:'burn-city-game'},network:'mainnet',dryRun:false};
  assert.equal(enabled(prod),true);
  assert.equal(enabled({...prod,env:{}}),false);
  assert.equal(enabled({...prod,env:{FLY_APP_NAME:'burn-city-preview'}}),false);
  assert.equal(enabled({...prod,network:'testnet'}),false);
  assert.equal(enabled({...prod,dryRun:true}),false);
  assert.equal(enabled({...prod,env:{...prod.env,ESTATES_SHARED_YARDS_ENABLED:'0'}}),false);
  assert.equal(enabled({...prod,env:{...prod.env,ESTATES_SHARED_YARDS_ENABLED:'yes'}}),false);
  assert.equal(enabled({env:{ESTATES_SHARED_YARDS_ENABLED:'1'},network:'testnet',dryRun:true}),true);
});
