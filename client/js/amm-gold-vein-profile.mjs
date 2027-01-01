// Visual-only, immutable AMM material profile. Gold means VERIFIED permanent
// lock of AMM LP token supply; not a currency's burned supply, custody escrow,
// or an estimated figure from a stale explorer.
// With a circular bar, cross-section area grows with locked fraction: radius
// grows as sqrt(verified share). A full lock leaves a visible activity-colour rim.
export function verifiedGoldFraction(share) {
 return typeof share==='number'&&Number.isFinite(share)&&share>=0&&share<=1?share:0;
}
export function goldCoreRadiusFraction(share) {
 return 0.88*Math.sqrt(verifiedGoldFraction(share));
}
const clamp01=x=>Math.min(1,Math.max(0,Number.isFinite(x)?x:0));
export function easeProfile(t) {
 const u=clamp01(t);return u*u*(3-2*u);
}
// The helix starts tangent-compatible with its bridge and gradually settles
// toward the tower facade, never crossing its reserved support radius.
export function towerHelixRadius(start,buildingSafeRadius,u) {
 if(!(start>0)||!(buildingSafeRadius>0))return 0;
 const lower=Math.min(start,Math.max(buildingSafeRadius+.12,start*.91));
 return start+(lower-start)*easeProfile((clamp01(u)-.18)/.82);
}
// Both activity shell and gold vein shrink together in the last part of the
// spiral; no hard shoulder at the join.
export function towerStreamTaper(u) { return 1-.66*easeProfile((clamp01(u)-.26)/.74); }
export function towerStreamOpacity(u) { return 1-easeProfile((clamp01(u)-.72)/.28); }

/** Every pool gets its own spiral at both endpoints, even on crowded towers.
 * A repeating radial lane separates overlapping wraps without turning the
 * spiral into an ever-expanding starburst as degree increases.
 */
export function towerSpiralLane(index) {
 const i=Math.max(0,Math.floor(Number(index)||1)-1);
 return {ring:i%6,layer:Math.floor(i/6),radialOffset:(i%6)*.32+Math.floor(i/6)*.14,
  turns:1.04+(i%3)*.08};
}
/** The join begins pixel-identically to the rail and gradually gains the
 * tower-side illumination profile over the first 30% of the helix.
 */
export function towerJunctionGradient(u) { return easeProfile(clamp01(u)/.30); }
export function towerJunctionOpacity(railOpacity,helixOpacity,u) {
 const blend=towerJunctionGradient(u);
 return (railOpacity+(helixOpacity-railOpacity)*blend)*towerStreamOpacity(u);
}

// Entry requirements apply to the visible gold vein, not the factual LP
// share, AMM balance, pricing, or whether a holder can withdraw tokens.
// TVL is both reserves valued in XRP units (not raw XRP reserve alone).
export const GOLD_RAIL_MIN_LOCKED_XRP=2500;
export const GOLD_RAIL_MIN_LOCK_PCT=15;
export const GOLD_RAIL_STALE_MS=6*3600e3;
// ECO market pass is every 15 minutes; full reserve read is hourly.
export const GOLD_RAIL_VALUE_STALE_MS=30*60e3;
export const GOLD_RAIL_RESERVE_STALE_MS=2*3600e3;
// Capture only actual priced rows in this specific ECO publication. A live
// publication flag on its own cannot bless old pool values omitted in a
// malformed response. Both the initial /data.js and incremental API carry
// the server's same warm/live status; older API responses fail closed.
export function railValuationSnapshot(eco){
 const values=new Map();
 if(Array.isArray(eco?.pools)){
  for(const p of eco.pools)if(p?.amm&&p.tvl_priced===true&&Number.isFinite(p.tvl_xrp)&&p.tvl_xrp>=0&&Number.isFinite(p.tvl_verified_at)&&p.tvl_verified_at>0)values.set(p.amm,{value:p.tvl_xrp,reserveAt:p.tvl_verified_at});
 }else if(eco?.pools&&typeof eco.pools==='object'){
  for(const [id,p] of Object.entries(eco.pools))if(p?.tvl_priced===true&&Number.isFinite(p.tvl_xrp)&&p.tvl_xrp>=0&&Number.isFinite(p.tvl_verified_at)&&p.tvl_verified_at>0)values.set(id,{value:p.tvl_xrp,reserveAt:p.tvl_verified_at});
 }
 return {live:eco?.live===true&&(!Object.hasOwn(eco,'warming')||eco.warming===false),ts:typeof eco?.ts==='string'?Date.parse(eco.ts):NaN,values};
}
export function freshRailValuation(pool,snapshot,now){
 const quote=snapshot?.values?.get(pool?.amm);
 return snapshot?.live===true&&Number.isFinite(snapshot.ts)&&Number.isFinite(now)&&snapshot.ts<=now&&now-snapshot.ts<=GOLD_RAIL_VALUE_STALE_MS&&!!quote&&quote.value===pool.tvl_xrp&&quote.reserveAt===pool.tvl_verified_at&&quote.reserveAt<=now&&quote.reserveAt<=snapshot.ts+1000&&now-quote.reserveAt<=GOLD_RAIL_RESERVE_STALE_MS;
}
export function goldRailEligibility(pool,record,now=Date.now(),fixture=false,valuation=null){
 const staleAt=record?.t_ms??Date.parse(record?.ts);
 const fresh=fixture===true||Number.isFinite(staleAt)&&Number.isFinite(now)&&staleAt<=now&&now-staleAt<=GOLD_RAIL_STALE_MS;
 const p=record?.locked_pct;
 const verified=!!pool?.amm&&record?.amm===pool.amm&&record.status==='verified'&&fresh&&typeof p==='number'&&Number.isFinite(p)&&p>=0&&p<=100;
 const priced=!!pool&&!pool.gone&&pool.tvl_priced!==false&&(pool.a==='XRP'||pool.b==='XRP'||pool.tvl_priced===true)&&typeof pool.tvl_xrp==='number'&&Number.isFinite(pool.tvl_xrp)&&pool.tvl_xrp>=0;
 // Existing verified feed floors the percentage, so neither 14.999% nor
 // a rounded explorer balance is rounded up into a gold rail.
 const valued=fixture===true||freshRailValuation(pool,valuation,now);
 const share=verified?p/100:null,lockedXrp=verified&&priced&&valued?pool.tvl_xrp*share:null;
 const eligible=share!==null&&p>=GOLD_RAIL_MIN_LOCK_PCT&&lockedXrp!==null&&lockedXrp>=GOLD_RAIL_MIN_LOCKED_XRP;
 const forever=eligible&&p>=95&&pool.tvl_xrp>=5000;
 return {verified,share,lockedXrp,eligible,forever,goldShare:eligible?share:0,reason:!verified?'Fresh verified permanent LP share unavailable':!priced?'Pool value not priced or pool unavailable':!valued?'Live valuation or reserve read unavailable or stale':p<GOLD_RAIL_MIN_LOCK_PCT?'Permanent LP share below 15%':lockedXrp<GOLD_RAIL_MIN_LOCKED_XRP?'Locked value below 2,500 XRP equivalent':'Eligible'};
}

// Small activity pulse for a real two-sided swap, not a balance-only change,
// historical replay, debug/demo event or malformed relay. A repeated valid
// swap resets the same bounded envelope; no new mesh, particle or timer.
export function isFreshRailSwap(e,pool,now=Date.now()){
 if(!pool?.amm||e?.pool?.amm!==pool.amm||e.type!=='trade'||e.demo||e.replay||!(e.validated===true||e.relay===1)||!(/^[A-Fa-f0-9]{64}$/).test(e.hash||'')||typeof e.xrp!=='number'||!(e.xrp>0)||!Number.isFinite(e.xrp))return false;
 if(!((e.from===pool.a&&e.to===pool.b)||(e.from===pool.b&&e.to===pool.a)))return false;
 const t=e.when instanceof Date?e.when.getTime():e.when;
 return typeof t==='number'&&Number.isFinite(t)&&Number.isFinite(now)&&t<=now+2000&&now-t<=30000;
}
export function railSwapPulse(t,at){
 if(!Number.isFinite(at)||!Number.isFinite(t)||t<at||t-at>=.9)return 0;
 const elapsed=t-at;
 return elapsed<.08?elapsed/.08:(1-(elapsed-.08)/.82)**2;
}
