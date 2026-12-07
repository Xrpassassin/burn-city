import {allTracking} from './wallet-city-all.mjs';
import {receiptUrl} from './wallet-city-core.mjs';

export const ECO_COLORS=Object.freeze({holder:0x86edb9,trader:0xffbf77,both:0xede08a});
export function ecoDistrict(report,asset,holderData,traderData,mode='both',only=null,scan=null){
 const {market,issuer,currency}=asset;
 const record=report.markets?.[market];
 const verified=record?.issuer===issuer&&record.currency===currency?record:null;
 const matches=d=>d?.market===market&&d.issuer===issuer&&d.currency===currency;
 const holders=matches(holderData)?holderData.rows.slice(0,50):[],traders=matches(traderData)?traderData.rows.slice(0,50):[];
 const positions=new Map(), leaders=new Map();
 for(const [key,rows] of [['holder',holders],['trader',traders]])for(const row of rows){
  const r=positions.get(row.address)||{};r[key]=row;positions.set(row.address,r);
 }
 for(const [key,r] of positions){
  if(mode!=='both'&&!r[mode])continue;
  leaders.set(key,{key,balance:r.holder?.balance,holdingRank:r.holder?.rank,traderRank:r.trader?.rank});
 }
 const ranked=new Set(leaders.keys());
 const saved=new Map((verified?.leaders||[]).map(r=>[r.key,r]));
 for(const row of leaders.values()){
  const known=saved.get(row.key);
  if(known?.role==='Pool'||known?.role==='Issuer')row.role=known.role;
 }
 const live=only&&matches(scan)&&scan.wallet===only?scan:null;
 const pool=verified?.swap_scope?.pool||verified?.pair_scope?.pool||verified?.pool;
 if(live?.pair?.pool&&!leaders.has(live.pair.pool))leaders.set(live.pair.pool,{key:live.pair.pool,role:'Pool',label:market+'/'+live.pair.quote+' AMM'});
 if(pool)leaders.set(pool,{...leaders.get(pool),key:pool,role:'Pool',label:saved.get(pool)?.label||market+' AMM'});
 // Use actual indexed receipts, never connections suggested by ranks.
 const unique=verified?allTracking(report).rows.filter(e=>e.markets.includes(market)&&receiptUrl(e.receipt)):[];
 const match=unique.filter(e=>(only?e.source===only||e.destination===only:ranked.has(e.source)||ranked.has(e.destination)));
 const rows=[...new Map([...match,...(live?.movements||[])].filter(r=>receiptUrl(r.receipt)).map(e=>[
  [e.receipt,e.source,e.destination,e.unit,e.kind==='Burn summary'?'burn':'flow'].join('|'),e
 ])).values()].sort((a,b)=>String(b.time||'').localeCompare(String(a.time||'')));
 const drawable=rows.filter(e=>e.destination).slice(0,60).map(e=>({...e,market}));
 const endpoints=new Set(drawable.flatMap(e=>[e.source,e.destination]));
 const exchanges=Object.fromEntries(Object.entries({...report.exchanges,...live?.exchanges}).filter(([key])=>endpoints.has(key)||ranked.has(key)));
 return {positions,holders,traders,rows,report:{as_of:report.as_of,ledger_index:report.ledger_index,refresh_source:report.refresh_source,
  markets:{[market]:{...verified,issuer,currency,ecosystem_ranks:true,leaders:[...leaders.values()]}},edges:drawable,exchanges}};
}
