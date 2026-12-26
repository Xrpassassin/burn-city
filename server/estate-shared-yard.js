'use strict';
const zones=require('../client/data/estates-yard-zones-v1.json');
const catalog=require('../client/data/estate-catalog.json');
const {buildEstatesIslandScene}=require('../client/js/estates-island-scene.mjs');
const {unpackEstateYard,SHARED_YARD_LIMIT}=require('../client/js/estates-yard-zones.mjs');
const {composeEstateYardProps}=require('../client/js/estates-yard-props.mjs');
const {defaultUpgradePropsFor,resolveUpgradeMoves}=require('../client/js/estates-yard-upgrades.mjs');

let cachedLots=null;
function defaultLotsById(){
  if(!cachedLots){
    const scene=buildEstatesIslandScene({catalog,seed:20261024});
    cachedLots=new Map(scene.lots.filter(l=>l.propertyId).map(l=>[l.propertyId,l]));
  }
  return cachedLots;
}

function parseJsonArray(text){
  if(typeof text!=='string'||!text)return [];
  try{const v=JSON.parse(text);return Array.isArray(v)?v:[];}catch{return [];}
}

function createEstateYardStore({db,levelFor,upgradesFor=()=>[],lotsById=null}){
  const lots=lotsById||defaultLotsById();
  const yards=new Map(Object.keys(zones.plots).map(id=>[id,unpackEstateYard(zones,id)]));
  db.exec(`CREATE TABLE IF NOT EXISTS estate_shared_yard_lots(
    property_id TEXT PRIMARY KEY NOT NULL,
    revision INTEGER NOT NULL, grid_version INTEGER NOT NULL, props_json TEXT NOT NULL,
    upgrade_moves_json TEXT NOT NULL DEFAULT '[]'
  )`);
  // Additive migration for existing databases created before Phase 3A.
  const cols=db.prepare('PRAGMA table_info(estate_shared_yard_lots)').all();
  if(!cols.some(c=>c.name==='upgrade_moves_json')){
    db.exec("ALTER TABLE estate_shared_yard_lots ADD COLUMN upgrade_moves_json TEXT NOT NULL DEFAULT '[]'");
  }
  // Previous local previews keyed builds to a wallet. Import only layouts
  // that were visible during the one-time migration, never dormant archives.
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='estate_shared_yards'").get()){
    db.exec('BEGIN IMMEDIATE');
    try{
      db.exec(`CREATE TABLE IF NOT EXISTS estate_shared_yard_migrations (name TEXT PRIMARY KEY)`);
      const mark=db.prepare("INSERT OR IGNORE INTO estate_shared_yard_migrations VALUES('lot-bound-layouts-v1')");
      if(mark.run().changes===1)db.exec(`INSERT OR IGNORE INTO estate_shared_yard_lots
        (property_id,revision,grid_version,props_json,upgrade_moves_json)
        SELECT y.property_id,y.revision,y.grid_version,y.props_json,'[]' FROM estate_shared_yards y
        JOIN estate_property_ownership o ON o.property_id=y.property_id AND o.acct=y.owner`);
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const owner=db.prepare('SELECT acct FROM estate_property_ownership WHERE property_id=?');
  const get=db.prepare('SELECT * FROM estate_shared_yard_lots WHERE property_id=?');
  const all=db.prepare(`SELECT y.property_id,y.revision,y.props_json,y.upgrade_moves_json FROM estate_shared_yard_lots y
    JOIN estate_property_ownership o ON o.property_id=y.property_id
    WHERE y.grid_version=? ORDER BY y.property_id`);
  const put=db.prepare(`INSERT INTO estate_shared_yard_lots (property_id,revision,grid_version,props_json,upgrade_moves_json)
    VALUES(?,?,?,?,?)
    ON CONFLICT(property_id) DO UPDATE SET revision=excluded.revision,
      grid_version=excluded.grid_version,props_json=excluded.props_json,upgrade_moves_json=excluded.upgrade_moves_json`);
  const fail=error=>({ok:false,error});
  const unlockedFor=id=>{
    try{const list=upgradesFor(id);return Array.isArray(list)?list:[];}catch{return [];}
  };
  function state(propertyId,acct){
    if(!yards.has(propertyId))return fail('unknown_property');
    if(!acct||owner.get(propertyId)?.acct!==acct)return fail('property_owner_required');
    const level=levelFor(propertyId),row=get.get(propertyId);
    if(row&&row.grid_version!==zones.version)return fail('yard_grid_changed');
    const yard=yards.get(propertyId),lot=lots.get(propertyId);
    const unlocked=unlockedFor(propertyId);
    const upgradeDefaults=lot?defaultUpgradePropsFor(lot,yard,unlocked):[];
    const storedMoves=row?parseJsonArray(row.upgrade_moves_json):[];
    // Filter out any legacy move for an upgrade no longer unlocked so the editor stays valid.
    const allowedIds=new Set(upgradeDefaults.map(d=>d.id));
    const upgradeMoves=storedMoves.filter(m=>m&&allowedIds.has(m.id));
    return {ok:true,propertyId,level,version:zones.version,revision:row?.revision??0,
      props:row?parseJsonArray(row.props_json):[],
      upgradeMoves,upgradeDefaults};
  }
  function save({propertyId,acct,version,revision,props,upgradeMoves}){
    if(version!==zones.version)return fail('yard_grid_changed');
    if(!Number.isSafeInteger(revision)||revision<0||!Array.isArray(props)||props.length>SHARED_YARD_LIMIT)
      return fail('invalid_yard');
    if(upgradeMoves!==undefined&&!Array.isArray(upgradeMoves))
      return fail('invalid_yard');
    db.exec('BEGIN IMMEDIATE');
    let committed=false;
    try{
      const current=state(propertyId,acct);
      if(!current.ok)return current;
      if(revision!==current.revision)return fail('yard_revision_conflict');
      const yard=yards.get(propertyId),lot=lots.get(propertyId);
      const placed=composeEstateYardProps({yard,level:current.level,placed:props});
      if(!placed)return fail('invalid_yard');
      const targetMoves=upgradeMoves===undefined?current.upgradeMoves:upgradeMoves;
      let nextMoves=targetMoves;
      if(lot&&(targetMoves.length>0||upgradeMoves!==undefined)){
        const checked=resolveUpgradeMoves({
          lot,yard,level:current.level,
          unlockedItemIds:unlockedFor(propertyId),
          upgradeMoves:targetMoves,
          placed,
        });
        if(!checked.ok)return fail(checked.error);
        nextMoves=checked.moves;
      }else if(!lot&&targetMoves.length>0){
        return fail('invalid_upgrade_move');
      }
      put.run(propertyId,revision+1,version,JSON.stringify(placed),JSON.stringify(nextMoves));
      db.exec('COMMIT');
      committed=true;
      return {...current,revision:revision+1,props:placed,upgradeMoves:nextMoves};
    }finally{
      if(!committed)db.exec('ROLLBACK');
    }
  }
  function world(){
    return {enabled:true,version:zones.version,
      yards:all.all(zones.version).map(r=>{
        const entry={propertyId:r.property_id,revision:r.revision,props:parseJsonArray(r.props_json)};
        const moves=parseJsonArray(r.upgrade_moves_json);
        if(moves.length)entry.upgradeMoves=moves;
        return entry;
      })};
  }
  return {state,save,world};
}
module.exports={createEstateYardStore};
