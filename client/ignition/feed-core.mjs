// Input contract for the future operator-published feed. No network, wallet or RPC in this module.
const address = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const code = /^(?:[0-9A-F]{40}|[A-Za-z0-9]{3})$/;
const hash = /^[A-Fa-f0-9]{64}$/;
const states = new Set(['waiting_funding','in_review','pool_confirmed','skipped']);
export const STATUS_LABELS = Object.freeze({
  waiting_funding:'Waiting for funding', in_review:'In review',
  pool_confirmed:'Pool confirmed', skipped:'Not paired'
});
function utc(value) {
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))throw Error('Invalid UTC timestamp');
  const ms=Date.parse(value);
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,19)!==value.slice(0,19))throw Error('Invalid UTC timestamp');
  return ms;
}
function asset(value) {
  if(typeof value?.currency!=='string'||!code.test(value.currency)||value.currency==='XRP'||value.currency==='0'.repeat(40)||
    typeof value.issuer!=='string'||!address.test(value.issuer))throw Error('Invalid asset');
  return {currency:value.currency,issuer:value.issuer};
}
const tokenId=({issuer,currency})=>issuer+':'+currency;
export function normalizeFeed(value,now=Date.now()) {
  if(value?.version!==1||!Array.isArray(value.launches)||value.launches.length>500)throw Error('Unsupported feed');
  if(value.state==='not_connected'){
    if(value.asOf!==null||value.igniteAsset!==null||value.launches.length)throw Error('Unconnected feed has activity');
    return {state:'not_connected',rows:[],stale:false,asOf:null,igniteAsset:null};
  }
  if(value.state!=='connected')throw Error('Unsupported feed state');
  const asOf=utc(value.asOf),igniteAsset=value.igniteAsset===null?null:asset(value.igniteAsset);
  if(asOf>now+120000)throw Error('Feed is dated in the future');
  const assets=new Set(),launches=new Set(),pools=new Set();
  const rows=value.launches.map(raw=>{
    const token=asset(raw);
    if(!states.has(raw.status)||typeof raw.ticker!=='string'||!/^\b[A-Za-z0-9][A-Za-z0-9._-]{0,17}$/.test(raw.ticker)||
       typeof raw.launchTx!=='string'||!hash.test(raw.launchTx))throw Error('Invalid launch record');
    const observedAt=utc(raw.observedAt),launchTx=raw.launchTx.toUpperCase(),pairId=tokenId(token);
    if((igniteAsset&&pairId===tokenId(igniteAsset))||assets.has(pairId)||launches.has(launchTx)||observedAt>asOf)throw Error('Conflicting launch record');
    assets.add(pairId);launches.add(launchTx);
    let poolTx=null;
    if(raw.status==='pool_confirmed'){
      if(!igniteAsset||typeof raw.poolTx!=='string'||!hash.test(raw.poolTx))throw Error('Missing pool confirmation');
      poolTx=raw.poolTx.toUpperCase();
      if(pools.has(poolTx))throw Error('Duplicate pool confirmation');
      pools.add(poolTx);
    }else if(raw.poolTx!=null)throw Error('Unconfirmed pool supplied a transaction');
    return {...token,ticker:raw.ticker,status:raw.status,observedAt,launchTx,poolTx};
  });
  if([...pools].some(tx=>launches.has(tx)))throw Error('Launch and pool receipts must be distinct');
  rows.sort((a,b)=>b.observedAt-a.observedAt||a.launchTx.localeCompare(b.launchTx));
  return {state:'connected',rows,asOf,stale:now-asOf>15*60e3,igniteAsset};
}
export function entryTotals(rows) {
  return {all:rows.length,queue:rows.filter(r=>r.status==='waiting_funding'||r.status==='in_review').length,
    pool:rows.filter(r=>r.status==='pool_confirmed').length};
}
export function filterRows(rows,filter) {
  if(filter==='queue')return rows.filter(r=>r.status==='waiting_funding'||r.status==='in_review');
  if(filter==='pool')return rows.filter(r=>r.status==='pool_confirmed');
  return rows;
}
export function ledgerTxUrl(tx) {
  if(typeof tx!=='string'||!hash.test(tx))throw Error('Invalid transaction hash');
  return 'https://xrpscan.com/tx/'+tx.toUpperCase();
}
