// Read-only local archive. Importing cannot add labels, monuments or alter live rankings.
const account=v=>typeof v==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f\d]{64}$/i.test(v);
const number=v=>typeof v==='string'&&/^\d{1,80}(?:\.\d{1,120})?$/.test(v);
const xrp=v=>typeof v==='string'&&/^-?\d{1,24}(?:\.\d{1,6})?$/.test(v);
const int=(v,lo=0,hi=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
export function historyArchive(raw,markets){
 if(raw?.kind!=='wallet-city-history-v1'||typeof raw.token!=='string'||!Object.hasOwn(markets,raw.token))throw Error('Unknown history token');
 const {token,issuer,currency,first,last,windows,issuer_windows,pool_accounts,swaps,burn_receipts,observed_sellers,observed_burners,sellers,burners}=raw;
 const m=markets[token];
 if(!account(issuer)||m.issuer!==issuer||m.currency!==currency||!int(first,1)||!int(last,first,first+11999)||
   !int(windows,1,32)||!int(issuer_windows,0,windows)||!Array.isArray(pool_accounts)||pool_accounts.length<1||
   pool_accounts.length>windows||!pool_accounts.every(account)||!int(swaps,0,38400)||!int(burn_receipts,0,38400)||
   !int(observed_sellers,0,swaps)||!int(observed_burners,0,burn_receipts)||
   !Array.isArray(sellers)||sellers.length!==Math.min(observed_sellers,30)||!Array.isArray(burners)||burners.length!==Math.min(observed_burners,30))throw Error('Invalid history coverage');
 const valid=(r,max,seen)=>account(r?.wallet)&&!seen.has(r.wallet)&&hash(r.receipt)&&int(r.ledger,first,last)&&int(r.count,1,max)&&(seen.add(r.wallet),true);
 const s=new Set(),b=new Set();
 if(!sellers.every(r=>valid(r,swaps,s)&&xrp(r.sold_xrp)&&!r.sold_xrp.startsWith('-')&&xrp(r.bought_xrp)&&!r.bought_xrp.startsWith('-')&&xrp(r.net_xrp))||
   !burners.every(r=>valid(r,burn_receipts,b)&&number(r.amount)))throw Error('Invalid archived row');
 return {token,issuer,currency,first,last,windows,issuer_windows,pool_accounts,swaps,burn_receipts,observed_sellers,observed_burners,sellers,burners};
}
