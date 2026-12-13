'use strict';
// Purchase principal earmarks, not reward receipts. No signing or pool transfers.
const LEGACY_POLICY=Object.freeze({version:1,imgPlxBps:7000,imgXrpBps:3000});
const POLICY_V2=Object.freeze({version:2,pair:'IMG/RLUSD',imgPlxBps:0,imgXrpBps:0,imgRlusdBps:9900,operatingReserveBps:100,automaticDepositsEnabled:false});
// v3: monthly IMG/RLUSD plan (no PLX, no copytrading). Reserve is configurable (ESTATE_XRP_RESERVE_BPS, default 100).
const MP=require('./estate-monthly-config'); // no npm deps: loaded by bare CI gate jobs
const reserveBps=(()=>{try{return MP.monthlyConfig().reserveBps;}catch{return 100;}})();
const POLICY=Object.freeze({version:3,pair:'IMG/RLUSD',imgPlxBps:0,imgXrpBps:0,imgRlusdBps:10000-reserveBps,operatingReserveBps:reserveBps,
 plx:false,copytrading:false,cadence:'monthly',profitSplitBps:Object.freeze({imgBurn:1000,imgRlusdRedeposit:1000,holders:8000}),automaticDepositsEnabled:false});
const HASH=/^[A-F0-9]{64}$/;
function splitEstateCapital(drops,version=POLICY.version,env=process.env){
 if(typeof drops!=='string'||!/^[1-9]\d*$/.test(drops))throw new TypeError('positive_purchase_drops_required');
 if(version===3)return MP.splitPurchase(drops,MP.monthlyConfig(env));
 const total=BigInt(drops);
 if(version===2){const reserve=(total*100n+9999n)/10000n;return Object.freeze({purchaseDrops:drops,imgPlxDrops:'0',imgXrpDrops:'0',imgRlusdDrops:(total-reserve).toString(),operatingReserveDrops:reserve.toString()});}
 if(version!==1)throw Error('unsupported_capital_policy');
 const plx=total*7000n/10000n;
 return Object.freeze({purchaseDrops:total.toString(),imgPlxDrops:plx.toString(),imgXrpDrops:(total-plx).toString()});
}
function createEstateCapitalAllocation(db,{policyVersion=POLICY.version}={}){
 if(![1,2,3].includes(policyVersion))throw Error('unsupported_capital_policy');
 db.exec(`CREATE TABLE IF NOT EXISTS estate_capital_allocations(
  purchase_tx TEXT PRIMARY KEY,property_id TEXT NOT NULL UNIQUE,buyer TEXT NOT NULL,
  purchase_drops TEXT NOT NULL,img_plx_drops TEXT NOT NULL,img_xrp_drops TEXT NOT NULL,
  policy_version INTEGER NOT NULL CHECK(policy_version IN (1,2,3)),
  state TEXT NOT NULL CHECK(state='awaiting_liquidity_execution'),created_at INTEGER NOT NULL
 );`);
 require('./estate-schema-upgrade').extendCheck(db,'estate_capital_allocations','CHECK(policy_version=1)','CHECK(policy_version IN (1,2,3))');
 require('./estate-schema-upgrade').extendCheck(db,'estate_capital_allocations','CHECK(policy_version IN (1,2))','CHECK(policy_version IN (1,2,3))');
 for(const name of ['img_rlusd_drops','operating_reserve_drops'])if(!db.prepare('PRAGMA table_info(estate_capital_allocations)').all().some(r=>r.name===name))db.exec(`ALTER TABLE estate_capital_allocations ADD COLUMN ${name} TEXT NOT NULL DEFAULT '0'`);
 const get=db.prepare('SELECT * FROM estate_capital_allocations WHERE purchase_tx=?');
 // Called inside the verified ownership settlement transaction. All values come
 // from the just-persisted ownership, not from quote/client input.
 function record(ownership){
  const hash=ownership?.purchase_tx;
  if(!HASH.test(hash||''))throw Error('settled_purchase_required');
  const saved=db.prepare('SELECT * FROM estate_property_ownership WHERE purchase_tx=?').get(hash);
  if(!saved||saved.property_id!==ownership.property_id||saved.acct!==ownership.acct||saved.purchase_amount_drops!==ownership.purchase_amount_drops)throw Error('settled_purchase_required');
  const prior=get.get(hash);
  if(prior&&prior.policy_version===3){if(prior.property_id!==saved.property_id||prior.buyer!==saved.acct||prior.purchase_drops!==String(saved.purchase_amount_drops))throw Error('capital_allocation_conflict');return prior;}
  const split=splitEstateCapital(String(saved.purchase_amount_drops),prior?.policy_version||policyVersion);
  if(prior){if(prior.property_id!==saved.property_id||prior.buyer!==saved.acct||prior.purchase_drops!==split.purchaseDrops||prior.img_plx_drops!==split.imgPlxDrops||prior.img_xrp_drops!==split.imgXrpDrops||(prior.img_rlusd_drops||'0')!==(split.imgRlusdDrops||'0')||(prior.operating_reserve_drops||'0')!==(split.operatingReserveDrops||'0'))throw Error('capital_allocation_conflict');return prior;}
  db.prepare("INSERT INTO estate_capital_allocations(purchase_tx,property_id,buyer,purchase_drops,img_plx_drops,img_xrp_drops,policy_version,state,created_at,img_rlusd_drops,operating_reserve_drops) VALUES(?,?,?,?,?,?,?,'awaiting_liquidity_execution',?,?,?)").run(hash,saved.property_id,saved.acct,split.purchaseDrops,split.imgPlxDrops,split.imgXrpDrops,policyVersion,saved.purchased_at,split.imgRlusdDrops||'0',split.operatingReserveDrops||'0');
  return get.get(hash);
 }
 function reservedDrops(){
  return require('./estate-liquidity-runtime').estateGuardReserve(db);
 }
 function state(buyer){
  const rows=buyer?db.prepare('SELECT property_id,purchase_tx,purchase_drops,img_plx_drops,img_xrp_drops,img_rlusd_drops,operating_reserve_drops,policy_version,state FROM estate_capital_allocations WHERE buyer=? ORDER BY property_id').all(buyer):[];
  const hasJobs=!!db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_liquidity_jobs'").get();
  return {capitalAllocationPolicy:POLICY,capitalAllocations:rows.map(({purchase_tx,...r})=>{
   const positions=hasJobs?db.prepare('SELECT pair,state,note,data_json FROM estate_liquidity_jobs WHERE purchase_tx=?').all(purchase_tx).filter(p=>p.state!=='manually_migrated'):[];
   const historic=r.policy_version===1;
   const split=r.policy_version===3&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_v4_splits'").get()&&
    db.prepare('SELECT plx_drops,xrp_drops,rlusd_drops FROM estate_v4_splits WHERE purchase_tx=?').get(purchase_tx);
   if(split){
    // Policy v4 split (flag): IMG/PLX 90%, IMG/XRP 5%, IMG/RLUSD 5% (small legs folded into IMG/PLX).
    const legs=[...db.prepare('SELECT state,note,xrp_remaining_drops FROM estate_v4_deposits WHERE purchase_tx=?').all(purchase_tx),
     ...(db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_mp_deposits'").get()?db.prepare('SELECT state,note,xrp_remaining_drops FROM estate_mp_deposits WHERE source=?').all(purchase_tx):[])];
    const fundingLegs=[['IMG/PLX',split.plx_drops],['IMG/XRP',split.xrp_drops],['IMG/RLUSD',split.rlusd_drops]]
     .filter(([,drops])=>/^\d+$/.test(drops)&&BigInt(drops)>0n).map(([pair,drops])=>({pair,drops}));
    return {...r,pool:fundingLegs.map(x=>x.pair).join(' · '),fundingLegs,fundingState:fundingLegs.length&&legs.length===fundingLegs.length&&legs.every(l=>l.state==='deposited')?'invested':legs.some(l=>l.note)?'held':legs.length?'in_progress':'pending',
     uninvestedXrpDrops:legs.reduce((n,l)=>n+BigInt(l.xrp_remaining_drops),0n).toString()};
   }
   if(r.policy_version===3){
    const dep=db.prepare("SELECT 1 FROM sqlite_master WHERE name='estate_mp_deposits'").get()?db.prepare('SELECT state,note,xrp_remaining_drops FROM estate_mp_deposits WHERE source=?').get(purchase_tx):null;
    return {...r,pool:'IMG/RLUSD',fundingState:!dep?'pending':dep.state==='deposited'?'invested':dep.note?'held':'in_progress',
     uninvestedXrpDrops:dep?dep.xrp_remaining_drops:r.img_rlusd_drops};
   }
   return {...r,fundingState:historic?'legacy_retired_review':positions.some(p=>p.note==='img_rlusd_activation_required')?'awaiting_pool':positions.some(p=>p.note)?'review_needed':positions.length===1&&positions.every(p=>p.state==='invested')?'invested':positions.length?'in_progress':'pending',
    pool:historic?'Retired historical allocation (not active liquidity)':'IMG/RLUSD',
    uninvestedXrpDrops:positions.length?positions.reduce((n,p)=>n+BigInt(JSON.parse(p.data_json).cash),0n).toString():(BigInt(r.purchase_drops)-BigInt(r.operating_reserve_drops)).toString()};
  })};
 }
 return {record,reservedDrops,state};
}
module.exports={POLICY,POLICY_V2,LEGACY_POLICY,splitEstateCapital,createEstateCapitalAllocation};
