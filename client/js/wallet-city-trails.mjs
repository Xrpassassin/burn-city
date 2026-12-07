import {receiptUrl} from './wallet-city-core.mjs';

const url = h => receiptUrl('https://xrpscan.com/tx/'+h);
const account = a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
const positioned = r => Number.isSafeInteger(r?.ledger) && r.ledger>0 && Number.isSafeInteger(r.index) && r.index>=0;
const valid = r => positioned(r) && url(r.hash) && typeof r.amount === 'string' &&
  /^\d+(?:\.\d+)?$/.test(r.amount) && Number.isFinite(+r.amount) && +r.amount > 0 && Number.isFinite(Date.parse(r.at));
const after = (a,b) => a.ledger>b.ledger || a.ledger===b.ledger && a.index>b.index;
const short = key => key.slice(0,7)+'…'+key.slice(-5);
export function trailEdges(trail,exchanges={}){
  const {market,sale,hops}=trail||{};
  if(!valid(sale)||!account(sale.wallet)||!account(sale.pool)||sale.wallet===sale.pool||Object.hasOwn(exchanges,sale.wallet)||
    typeof market!=='string'||!Array.isArray(hops)||hops.length>3)return [];
  const row = (r,source,destination,kind,detail,i) => ({
    market, source, destination, kind, unit:'XRP', amount:r.amount, time:r.at,
    source_name:i===0?market+'/XRP AMM':short(source),destination_name:short(destination),
    receipt:url(r.hash), detail, trailStep:i,
  });
  const rows=[row(sale,sale.pool,sale.wallet,'XRP sale receipt','Verified AMM sale · gross XRP before network fee. Ledger '+sale.ledger+'.',0)];
  let previous=sale, start=sale.wallet;
  const visited=new Set([start]), receipts=new Set([sale.hash.toUpperCase()]);
  for(const hop of hops){
    if(!valid(hop)||!account(hop.to)||hop.to===start||hop.from!==start||!after(hop,previous)||
       !['Activation','XRP transfer'].includes(hop.kind)||receipts.has(hop.hash.toUpperCase()))break;
    rows.push(row(hop,hop.from,hop.to,hop.kind,'Observed later payment · not proven to use the same XRP. Ledger '+hop.ledger+'.',rows.length));
    receipts.add(hop.hash.toUpperCase());
    if(Object.hasOwn(exchanges,hop.to)||visited.has(hop.to)||hop.to===sale.pool)break;
    visited.add(hop.to);previous=hop;start=hop.to;
  }
  return rows;
}
