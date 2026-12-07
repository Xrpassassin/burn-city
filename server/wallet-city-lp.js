'use strict';
const {isValidClassicAddress: address}=require('xrpl');
const {asUnits,textUnits}=require('./wallet-city-expansion');
const {HOSTS,MARKET_ASSETS,rpc,safeTip}=require('./wallet-city-refresh');
const EPOCH=946684800, WIDTH=12;

function poolScope(report,pool){
 if(!address(pool||''))return null;
 const known=[];
 for(const [market,m] of Object.entries(report?.markets||{})){
  // Pool must be a verified report pool, not whatever address is in the URL.
  if(![m?.pool,m?.swap_scope?.pool,m?.pair_scope?.pool].includes(pool))continue;
  const a=Object.hasOwn(MARKET_ASSETS,market)?MARKET_ASSETS[market]:[m.issuer,m.currency];
  if(address(a[0]||'')&&typeof a[1]==='string'&&/^(?:[A-Za-z0-9]{3}|[A-F0-9]{40})$/.test(a[1]))known.push({market,issuer:a[0],currency:a[1]});
 }
 return known.length?known:null;
}
const pairAsset=(v,catalog)=>typeof v==='string'&&/^\d+$/.test(v)? {currency:'XRP',label:'XRP'}:
 v&&address(v.issuer||'')&&typeof v.currency==='string'?{issuer:v.issuer,currency:v.currency,
  label:catalog.get(v.issuer+':'+v.currency)??(v.currency.length===3?v.currency:v.currency.slice(0,8)+'…')}:null;
function share(n,total){
 const a=n*100000000n/total,b=String(a%1000000n).padStart(6,'0').replace(/0+$/,'');
 return String(a/1000000n)+(b?'.'+b:'');
}

async function fetchPoolHolders(pool,scope,{query=rpc,hosts=HOSTS,signal=AbortSignal.timeout(13000),pages=8,width=WIDTH,allowXrpPair=false}={}){
 let host,tip,amm,pair,lp,issued;
 const byPair=allowXrpPair&&pool===null&&scope.length===1&&address(scope[0]?.issuer||'');
 if(!byPair&&!address(pool||''))throw Error('lp_unknown_pool');
 const catalog=new Map([...Object.entries(MARKET_ASSETS).map(([key,[i,c]])=>[i+':'+c,key]),...scope.map(s=>[s.issuer+':'+s.currency,s.market])]);
 for(const candidate of hosts){
  try{
   const t=safeTip(await query('ledger',{ledger_index:'validated'},candidate,signal));
   const params=byPair?{asset:{currency:scope[0].currency,issuer:scope[0].issuer},asset2:{currency:'XRP'}}:{amm_account:pool};
   const r=await query('amm_info',{...params,ledger_index:t.index},candidate,signal);
   const a=r.amm,l=a?.lp_token,n=asUnits(l?.value),p=[pairAsset(a?.amount,catalog),pairAsset(a?.amount2,catalog)];
   if(r.validated!==true||r.ledger_index!==t.index||!address(a?.account||'')||!byPair&&a.account!==pool||l?.issuer!==a.account||byPair&&!p.some(v=>v?.currency==='XRP'&&!v.issuer)||
      !/^03[A-F0-9]{38}$/.test(l?.currency||'')||n===null||n<=0n||p.some(v=>!v)||
      !scope.every(s=>p.some(v=>v.issuer===s.issuer&&v.currency===s.currency)))continue;
   pool=a.account;host=candidate;tip=t;amm=a;pair=p;lp=l;issued=n;break;
  }catch{}
 }
 if(!amm)throw Error('lp_pool_unavailable');
 const map=new Map(),markers=new Set(),args={account:pool,ledger_hash:tip.hash,limit:400};
 let complete=false,read=0;
 for(let i=0;i<pages&&!signal.aborted;i++){
  let r;try{r=await query('account_lines',args,host,signal);}catch{break;}
  if(r.validated!==true||r.ledger_index!==tip.index||r.ledger_hash?.toUpperCase()!==tip.hash||r.account!==pool||
     !Array.isArray(r.lines)||r.lines.length>400)throw Error('lp_wrong_page');
  read++;
  for(const l of r.lines){
   if(l.currency!==lp.currency)continue;
   const n=asUnits(l.balance);
   // The pool issues its LP token. Positive balances from the *pool's*
   // perspective are not LP units held by the counterparty.
   if(n===null||n>=0n)continue;
   if(!address(l.account||'')||l.account===pool||map.has(l.account)||-n>issued)throw Error('lp_invalid_balance');
   map.set(l.account,-n);
  }
  if(r.marker==null){complete=true;break;}
  const marker=JSON.stringify(r.marker);
  if(!marker||marker.length>1024||markers.has(marker))throw Error('lp_invalid_cursor');
  markers.add(marker);args.marker=r.marker;
 }
 if(!read)throw Error('lp_no_pages');
 const holders=[...map].sort((a,b)=>a[1]===b[1]?a[0].localeCompare(b[0]):a[1]>b[1]?-1:1);
 return {pool,ledger:tip.index,as_of:new Date((EPOCH+tip.time)*1000).toISOString(),pair,
  lp_currency:lp.currency,issued:textUnits(issued),complete,observed_holders:holders.length,
  rows:holders.slice(0,Math.min(50,width)).map(([wallet,balance])=>({wallet,balance:textUnits(balance),share_pct:share(balance,issued)}))};
}
function createPoolHolders({env=process.env,build=fetchPoolHolders,now=Date.now}={}){
 const pending=new Map(),saved=new Map();let began=-Infinity;
 return async function(pool,report){
  if(env.FLY_APP_NAME!=='burn-city-game'||env.WALLET_CITY_LP==='0')return [404,{error:'not_found'}];
  const scope=poolScope(report,pool);if(!scope)return [404,{error:'unknown_pool'}];
  const cacheKey=pool+'|'+scope.map(v=>v.issuer+':'+v.currency).sort().join('|');
  const at=now(),old=saved.get(cacheKey);
  if(old&&at-old.at<90000)return [200,old.data];
  if(pending.has(cacheKey))return pending.get(cacheKey);
  if(pending.size>=2||at-began<1000)return [429,{error:'lp_busy'}];
  began=at;
  const work=Promise.resolve().then(()=>build(pool,scope)).then(data=>{
   saved.delete(cacheKey);saved.set(cacheKey,{at:now(),data});if(saved.size>12)saved.delete(saved.keys().next().value);
   return [200,data];
  },()=>[503,{error:'lp_unavailable'}]).finally(()=>pending.delete(cacheKey));
  pending.set(cacheKey,work);return work;
 };
}
module.exports={createPoolHolders,fetchPoolHolders,poolScope};
