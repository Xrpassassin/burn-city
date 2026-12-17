// Deterministic estate cart preview. The browser never locks inventory, grants
// property, prices a real payment or treats planned lots as sale stock.
const LOT=/^(?:trailer|apartment|starter|family|mansion|cabin)-[0-9]{2,8}$/;
const TIERS=['trailer','apartment','starter','family','mansion'];
const TIER=new Set(TIERS), HOMES=new Set(['starter','family','mansion']);
const DROPS=1000000n;
const parcelTier=id=>id.startsWith('cabin-')?'starter':id.split('-')[0];
export const BULK_MAX=1000;
export function selectEstateLots(lots,{mode='quantity',tier=null,district=null,quantity=1}={},unavailable=[]){
 if(!['quantity','all-homes','all-district'].includes(mode)||
  (mode==='quantity'&&(!TIER.has(tier)||!Number.isSafeInteger(quantity)||quantity<1||quantity>BULK_MAX))||
  (mode==='all-district'&&(typeof district!=='string'||!district.trim()))||
  (district!=null&&(typeof district!=='string'||district.length>60)))return {ok:false,error:'invalid_selection'};
 const busy=new Set(unavailable), seen=new Set(),candidates=[];
 for(const lot of Array.isArray(lots)?lots:[]){
  if(typeof lot?.id!=='string'||!LOT.test(lot.id)||!TIER.has(lot.tier)||parcelTier(lot.id)!==lot.tier||
   (district!=null&&district!==lot.district))continue;
  if(seen.has(lot.id))return {ok:false,error:'catalog_conflict'};
  seen.add(lot.id);
  if(lot.released!==true||busy.has(lot.id))continue;
  if(mode==='quantity'&&lot.tier!==tier||mode==='all-homes'&&!HOMES.has(lot.tier))continue;
  candidates.push(lot);
 }
 // Order by immutable numeric parcel order, including grandfathered two-digit IDs.
 candidates.sort((a,b)=>TIERS.indexOf(a.tier)-TIERS.indexOf(b.tier)||
  Number(a.id.split('-')[1])-Number(b.id.split('-')[1])||a.id.localeCompare(b.id));
 if(!candidates.length||mode==='quantity'&&candidates.length<quantity)return {ok:false,error:'insufficient_available',available:candidates.length};
 if(mode!=='quantity'&&candidates.length>BULK_MAX)return {ok:false,error:'selection_too_large',available:candidates.length};
 return {ok:true,ids:(mode==='quantity'?candidates.slice(0,quantity):candidates).map(x=>x.id)};
}
export function estimateEstateCart(lots,tiers,ids){
 if(!Array.isArray(lots)||!Array.isArray(tiers)||!Array.isArray(ids)||!ids.length||ids.length>BULK_MAX||
  ids.some(id=>typeof id!=='string'||!LOT.test(id))||new Set(ids).size!==ids.length)return {ok:false,error:'invalid_cart'};
 const byId=new Map(),byTier=new Map(),wanted=new Set(ids);
 for(const p of lots){
  if(!p||typeof p.id!=='string')continue;
  if(byId.has(p.id)&&wanted.has(p.id))return {ok:false,error:'catalog_conflict'};
  byId.set(p.id,p);
 }
 for(const t of tiers){
  if(!TIER.has(t?.id))continue;
  if(byTier.has(t.id))return {ok:false,error:'catalog_conflict'};
  byTier.set(t.id,t);
 }
 let total=0n,shares=0n;
 const groups=Object.create(null);
 for(const id of ids){
  const lot=byId.get(id),tier=byTier.get(lot?.tier);
  if(lot?.released!==true||!tier||parcelTier(id)!==tier.id||!Number.isSafeInteger(tier.price)||tier.price<1||
   !Number.isSafeInteger(tier.shareUnits)||tier.shareUnits<1)return {ok:false,error:'unavailable_lot',id};
  const row=groups[tier.id]??={tier:tier.id,count:0,unitPriceXrp:tier.price};
  row.count++;total+=BigInt(tier.price)*DROPS;shares+=BigInt(tier.shareUnits);
 }
 return {ok:true,count:ids.length,totalDrops:total.toString(),totalXrp:(total/DROPS).toString(),
  shareUnits:shares.toString(),groups:Object.values(groups),estimateOnly:true};
}
