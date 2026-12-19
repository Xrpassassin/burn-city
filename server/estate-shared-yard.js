'use strict';
const zones=require('../client/data/estates-yard-zones-v1.json');
const {unpackEstateYard,SHARED_YARD_LIMIT}=require('../client/js/estates-yard-zones.mjs');
const {composeEstateYardProps}=require('../client/js/estates-yard-props.mjs');

function createEstateYardStore({db,levelFor}){
  const yards=new Map(Object.keys(zones.plots).map(id=>[id,unpackEstateYard(zones,id)]));
  db.exec(`CREATE TABLE IF NOT EXISTS estate_shared_yards(
    property_id TEXT NOT NULL, owner TEXT NOT NULL,
    revision INTEGER NOT NULL, grid_version INTEGER NOT NULL, props_json TEXT NOT NULL, PRIMARY KEY(property_id,owner)
  )`);
  const owner=db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?');
  const get=db.prepare('SELECT * FROM estate_shared_yards WHERE property_id=? AND owner=?');
  const all=db.prepare(`SELECT y.property_id,y.revision,y.props_json FROM estate_shared_yards y
    JOIN estate_property_ownership o ON o.property_id=y.property_id AND o.acct=y.owner
    WHERE y.grid_version=? ORDER BY y.property_id`);
  const put=db.prepare(`INSERT INTO estate_shared_yards VALUES(?,?,?,?,?)
    ON CONFLICT(property_id,owner) DO UPDATE SET revision=excluded.revision,
      grid_version=excluded.grid_version,props_json=excluded.props_json`);
  const fail=error=>({ok:false,error});
  function state(propertyId,acct){
    if(!yards.has(propertyId))return fail('unknown_property');
    if(!acct||owner.get(propertyId)?.acct!==acct)return fail('property_owner_required');
    const level=levelFor(propertyId),row=get.get(propertyId,acct);
    if(row&&row.grid_version!==zones.version)return fail('yard_grid_changed');
    return {ok:true,propertyId,level,version:zones.version,revision:row?.revision??0,
      props:row?JSON.parse(row.props_json):[]};
  }
  function save({propertyId,acct,version,revision,props}){
    if(version!==zones.version)return fail('yard_grid_changed');
    if(!Number.isSafeInteger(revision)||revision<0||!Array.isArray(props)||props.length>SHARED_YARD_LIMIT)
      return fail('invalid_yard');
    db.exec('BEGIN IMMEDIATE');
    let committed=false;
    try{
      const current=state(propertyId,acct);
      if(!current.ok)return current;
      if(revision!==current.revision)return fail('yard_revision_conflict');
      const placed=composeEstateYardProps({yard:yards.get(propertyId),level:current.level,placed:props});
      if(!placed)return fail('invalid_yard');
      put.run(propertyId,acct,revision+1,version,JSON.stringify(placed));
      db.exec('COMMIT');
      committed=true;
      return {...current,revision:revision+1,props:placed};
    }finally{
      if(!committed)db.exec('ROLLBACK');
    }
  }
  function world(){
    return {enabled:true,version:zones.version,
      yards:all.all(zones.version).map(r=>({propertyId:r.property_id,revision:r.revision,props:JSON.parse(r.props_json)}))};
  }
  return {state,save,world};
}
module.exports={createEstateYardStore};
