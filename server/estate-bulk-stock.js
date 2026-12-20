'use strict';
// Server-issued inventory for offline batch rehearsal. Counts are monotonic and let
// the existing layout renderer reconstruct exact lots, without allocating a scene in SQL.
const TOTAL_PER_TIER=1000;
const DISTRICTS=Object.freeze({trailer:['cedar-trailer-parks','Cedar Trailer Parks'],apartment:['crosswind-commons','Crosswind Apartments'],
 starter:['maple-home-district','Maple Starter Homes'],family:['willow-home-district','Willow Family Homes'],mansion:['crescent-mansion-district','Crescent Mansion District']});
const TIERS=Object.keys(DISTRICTS);
const LEGACY=Object.freeze({trailer:10,apartment:3,starter:10,family:6,mansion:4});
const STOCK_LOW=4, STOCK_TARGET=12;
function property(tier,n){
 const [district,label]=DISTRICTS[tier],code=String(n).padStart(4,'0');
 return {id:tier+'-'+code,tier,address:label+' '+code,district,layout:{version:1,ordinal:n}};
}
function demandEntries(demand,max){
 if(!demand||typeof demand!=='object'||Array.isArray(demand))throw Error('invalid_batch_demand');
 const entries=Object.entries(demand).sort(([a],[b])=>a.localeCompare(b));
 if(!entries.length||!entries.every(([tier,n])=>Object.hasOwn(LEGACY,tier)&&Number.isSafeInteger(n)&&n>0&&n<=TOTAL_PER_TIER))
  throw Error('invalid_batch_demand');
 const total=entries.reduce((s,[,n])=>s+n,0);
 if(total<1||total>max)throw Error('invalid_batch_demand');
 return entries;
}
function createEstateBulkStock(db,legacy){
 const original=Object.fromEntries(TIERS.map(tier=>[tier,[...legacy.values()].filter(p=>p.tier===tier)]));
 if(TIERS.some(t=>original[t].length!==LEGACY[t]))throw Error('legacy_estate_layout_changed');
 db.exec(`CREATE TABLE IF NOT EXISTS estate_bulk_stock (
  tier TEXT PRIMARY KEY,released_total INTEGER NOT NULL CHECK(released_total BETWEEN 0 AND 1000)
 )`);
 const get=db.prepare('SELECT released_total FROM estate_bulk_stock WHERE tier=?');
 const grow=db.prepare(`INSERT INTO estate_bulk_stock(tier,released_total) VALUES(?,?)
  ON CONFLICT(tier) DO UPDATE SET released_total=max(released_total,excluded.released_total)`);
 const count=tier=>Math.max(LEGACY[tier],get.get(tier)?.released_total||0);
 const unavailable=db.prepare(`SELECT property_id FROM estate_property_ownership UNION
  SELECT r.property_id FROM estate_sale_reservations r LEFT JOIN estate_xaman_payment_payloads p ON p.reservation_id=r.reservation_id
   WHERE (r.status='reserved' AND r.expires_at>?) OR (r.status IN ('reserved','expired') AND p.payload_uuid IS NOT NULL)`);
 const blocked=now=>new Set(unavailable.all(now).map(r=>r.property_id));
 function available(tier,taken){
  const out=original[tier].map(p=>p.id).filter(id=>!taken.has(id));
  for(let n=LEGACY[tier]+1;n<=count(tier);n++){const id=property(tier,n).id;if(!taken.has(id))out.push(id);}
  return out;
 }
 function replenish(tier,taken,needed=0){
  const list=available(tier,taken),before=count(tier),left=list.length-needed;
  const add=left<STOCK_LOW?Math.min(TOTAL_PER_TIER-before,STOCK_TARGET-left):0;
  if(add>0){
   grow.run(tier,before+add);
   for(let n=before+1;n<=before+add;n++){const id=property(tier,n).id;if(!taken.has(id))list.push(id);}
  }
  return list;
 }
 return {
  // Both methods below that can write run inside the same BEGIN IMMEDIATE as the caller.
  ensureStock(now){const taken=blocked(now);return Object.fromEntries(TIERS.map(t=>{const free=replenish(t,taken).length;return [t,{released:count(t),available:free}];}));},
  select(entries,now){const taken=blocked(now);return entries.flatMap(([tier,n])=>{
   const ids=replenish(tier,taken,n);
   if(ids.length<n)throw Error('estate_district_capacity');
   return ids.slice(0,n);
  });},
  selectConnectedCedar(quantity,now){
   // Offline only. Re-read availability inside the caller's BEGIN IMMEDIATE.
   const {buildEstateExpansion,ESTATE_LOTS_PER_BLOCK}=require('../client/js/estates-expansion-layout.mjs');
   const {planCedarFootprint}=require('../client/js/estates-expansion-dev-areas.mjs');
   const excludedIds=[...blocked(now)],before=count('trailer');
   for(let total=Math.max(before,LEGACY.trailer+quantity);;total=Math.min(TOTAL_PER_TIER,total+ESTATE_LOTS_PER_BLOCK)){
    const expansion=buildEstateExpansion({released:{trailer:total}});
    const plan=planCedarFootprint({expansion,quantity,excludedIds,availableIds:expansion.properties.map(p=>p.id)});
    if(plan.ok){
     const last=Number(plan.propertyIds.at(-1).slice(-4));
     if(last>before)grow.run('trailer',last);
     return plan.propertyIds;
    }
    if(total===TOTAL_PER_TIER)throw Error('estate_district_capacity');
   }
  },
  find(id){
   const m=/^(trailer|apartment|starter|family|mansion)-(\d{4})$/.exec(id);
   if(!m)return null;const ordinal=+m[2],tier=m[1];
   return ordinal>LEGACY[tier]&&ordinal<=count(tier)?property(tier,ordinal):null;
  },
 };
}
module.exports={createEstateBulkStock,demandEntries,TOTAL_PER_TIER};
