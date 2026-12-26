'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {collectExpanded,PROJECTS,IMG,flowDelta,textUnits,exhausted}=require('./wallet-city-expansion');
const {MAX_MARKETS,BOP,COMMUNITY_ASSETS,approvedExtras}=require('./wallet-city-roster');
const {collector:chickenCollector}=require('./wallet-city-chicken');
const {buildTrails}=require('./wallet-city-trails');
const {collectBurns,poolQuote,markExitBurns}=require('./wallet-city-burns');
const {isPoolDeposit,summarizeActors,tokenPairSwaps}=require('./wallet-city-categories');
const {isValidClassicAddress}=require('xrpl');
const MAX=128*1024, HOUR=3600000, EPOCH=946684800;
const MAX_CHICKEN_BYTES=256*1024, MAX_CACHE=MAX+MAX_CHICKEN_BYTES;
const SCOPE_REVISION=13;
const HOSTS=['https://s2.ripple.com','https://s1.ripple.com'];
const ASSETS=Object.freeze({
 BURN:['rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd','4255524E00000000000000000000000000000000'],
 IMM:['rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP','IMM'],
 XRPyro:['rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va','58525079726F0000000000000000000000000000'],
 FUSE:['rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt','4655534500000000000000000000000000000000'],
});
const MARKET_ASSETS=Object.freeze({...ASSETS,...PROJECTS,
 ...COMMUNITY_ASSETS,
 BOP,
 IMG,
});
const SHA=/^[A-Fa-f\d]{64}$/;
const DEC=/^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i;
const positive=v=>typeof v==='string'&&DEC.test(v)&&Number.isFinite(+v)&&+v>0;
const short=a=>a.slice(0,7)+'…'+a.slice(-5);
const iso=n=>new Date((n+EPOCH)*1000).toISOString();
function enabled(env,check=isValidClassicAddress) {
 const a=String(env.WALLET_CITY_ALLOWED_ACCOUNTS||'').split(',').map(x=>x.trim());
 return env.FLY_APP_NAME==='burn-city-game'&&env.WALLET_CITY_AUTO_REFRESH!=='0'&&
   a.length===2&&a[0]!==a[1]&&a.every(check);
}
async function rpc(method,params,host,signal) {
 if(!HOSTS.includes(host))throw Error('wallet_rpc_host');
 const s=AbortSignal.any([AbortSignal.timeout(11000),signal]);
 const res=await fetch(host,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,params:[params]}),redirect:'error',signal:s});
 if(!res.ok||!res.body)throw Error('wallet_rpc_http');
 const stream=res.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;if(size>4194304)throw Error('wallet_rpc_size');chunks.push(Buffer.from(value));}}
 finally{await stream.cancel().catch(()=>{});}
 const parsed=JSON.parse(Buffer.concat(chunks,size)).result;
 if(parsed?.status!=='success')throw Error('wallet_rpc_result');
 return parsed;
}
function safeTip(r){
 const index=r?.ledger_index, l=r?.ledger;
 if(r?.validated!==true||!Number.isSafeInteger(index)||index<1||!Number.isSafeInteger(l?.close_time)||l.close_time<0||!SHA.test(l?.ledger_hash||''))throw Error('wallet_ledger');
 return {index,time:l.close_time,hash:l.ledger_hash.toUpperCase()};
}
async function mapBounded(items,n,read){
 const out=Array(items.length);let i=0;
 await Promise.all(Array.from({length:Math.min(items.length,n)},async()=>{while(i<items.length){const j=i++;out[j]=await read(items[j]);}}));
 return out;
}
function payment(row,[issuer,currency]){
 const t=row?.tx_json||row?.tx,m=row?.meta,h=row?.hash||t?.hash;
 if(row?.validated!==true||t?.TransactionType!=='Payment'||m?.TransactionResult!=='tesSUCCESS'||
    !SHA.test(h||'')||!isValidClassicAddress(t.Account)||!isValidClassicAddress(t.Destination)||t.Account===t.Destination||
    (t.Paths!=null&&(!Array.isArray(t.Paths)||t.Paths.length))||!Number.isSafeInteger(t.date)||t.date<0)return null;
 const d=m.delivered_amount??m.DeliveredAmount, cap=t.SendMax;
 let amount,unit,kind;
 if(typeof d==='string'&&/^\d{1,18}$/.test(d)&&BigInt(d)>0n&&(cap==null||typeof cap==='string'&&/^\d+$/.test(cap))){
  amount=dropsText(BigInt(d));
  unit='XRP';
  kind=Array.isArray(m.AffectedNodes)&&m.AffectedNodes.some(x=>x.CreatedNode?.LedgerEntryType==='AccountRoot'&&x.CreatedNode?.NewFields?.Account===t.Destination)?'Activation':'XRP transfer';
 }else if(d?.issuer===issuer&&d.currency===currency&&positive(d.value)&&(cap==null||cap?.issuer===issuer&&cap?.currency===currency)){
  amount=d.value;unit='TOKEN';kind='Token transfer';
 }else return null;
 const tag=Number.isSafeInteger(t.DestinationTag)&&t.DestinationTag>=0?t.DestinationTag:null;
 return {from:t.Account,to:t.Destination,amount,kind,unit,hash:h.toUpperCase(),date:t.date,tag,ledger:row.ledger_index??t.ledger_index,index:m.TransactionIndex};
}
function deltas(nodes,who,[issuer,currency]) {
 let x=0n,y=0;
 for(const wrapped of nodes){
  const n=wrapped?.ModifiedNode||wrapped?.CreatedNode||wrapped?.DeletedNode;
  if(!n)continue;
  const after=n.FinalFields||n.NewFields||{},before=n.PreviousFields||{};
  if(n.LedgerEntryType==='AccountRoot'&&after.Account===who&&
    /^\d{1,18}$/.test(after.Balance||'')&&/^\d{1,18}$/.test(before.Balance||'')){
   x+=BigInt(after.Balance)-BigInt(before.Balance);
  }
  if(n.LedgerEntryType!=='RippleState'||after.Balance?.currency!==currency)continue;
  const a=after.LowLimit?.issuer,b=after.HighLimit?.issuer;
  if(!((a===who&&b===issuer)||(b===who&&a===issuer)))continue;
  const next=wrapped.DeletedNode?0:Number(after.Balance.value);
  const prev=wrapped.CreatedNode?0:Number(before.Balance?.value??after.Balance.value);
  if(Number.isFinite(next)&&Number.isFinite(prev))y+=(next-prev)*(a===who?1:-1);
 }
 return [x,y];
}
function discoverPool(rows,pool,asset,cutoff,close,observe=()=>{},includeClean=false){
 const trades=new Map(),liquidity=new Map(),seen=new Set(),swaps=[],deposits=[],exitSales=new Map();
 for(const row of rows){
  const t=row?.tx_json||row?.tx,m=row?.meta,h=(row?.hash||t?.hash||'').toUpperCase(),who=t?.Account;
  if(row?.validated!==true||m?.TransactionResult!=='tesSUCCESS'||!SHA.test(h)||seen.has(h)||t.date<cutoff||t.date>close||
     !Number.isSafeInteger(t.date)||!isValidClassicAddress(who)||who===pool||who===asset[0]||!Array.isArray(m.AffectedNodes))continue;
  seen.add(h);
  const position={ledger:row.ledger_index??t.ledger_index,index:m.TransactionIndex};
  if(isPoolDeposit(t,m,pool,asset)){deposits.push({...position,wallet:who,hash:h});observe(who,'lp',{...position,hash:h});}
  if(['AMMDeposit','AMMWithdraw'].includes(t.TransactionType)){
   const touched=m.AffectedNodes.some(x=>{const n=x.ModifiedNode||x.CreatedNode||x.DeletedNode;return n?.LedgerEntryType==='AMM'&&(n.FinalFields||n.NewFields)?.Account===pool;});
   if(touched)liquidity.set(who,(liquidity.get(who)||0)+1);
  }
  if(!['Payment','OfferCreate'].includes(t.TransactionType))continue;
  const [px,pt]=deltas(m.AffectedNodes,pool,asset),[tx,tt]=deltas(m.AffectedNodes,who,asset);
  if(!/^\d{1,18}$/.test(t.Fee||''))continue;
  const ax=tx+BigInt(t.Fee);
  if(!px||!ax||!pt||!tt||Math.sign(Number(px))===Math.sign(pt)||Math.sign(Number(ax))===Math.sign(tt)||
      Math.sign(Number(px))===Math.sign(Number(ax))||Math.sign(pt)===Math.sign(tt))continue;
  const a=px<0n?-px:px,b=ax<0n?-ax:ax;trades.set(who,(trades.get(who)||0n)+(a<b?a:b));
  // Only attribute clean two-sided fills. Mixed order-book/path trades are omitted.
  const pd=flowDelta(m,pool,asset),wd=flowDelta(m,who,asset);
  if(px+ax===0n&&pd!==0n&&pd+wd===0n&&Math.sign(Number(ax))!==Math.sign(Number(wd))){
   const trade={side:wd>0n?'Buy':'Sell',wallet:who,token:textUnits(wd),xrp:dropsText(a),hash:h,at:iso(t.date),drops:a,fee:BigInt(t.Fee),...position};
   swaps.push(trade);observe(who,trade.side.toLowerCase(),trade);
   if(wd<0n&&Number.isSafeInteger(position.ledger)&&Number.isSafeInteger(position.index)&&exhausted(m,who,asset,-wd)){
    const prior=exitSales.get(who);
    if(!prior||trade.ledger>prior.ledger||trade.ledger===prior.ledger&&trade.index>prior.index)exitSales.set(who,trade);
   }
  }
 }
 const major=side=>swaps.filter(s=>s.side===side).sort((a,b)=>a.drops===b.drops?a.hash.localeCompare(b.hash):a.drops>b.drops?-1:1)
  .slice(0,4).map(({drops,fee,...s})=>s);
 return {trades,liquidity,major_swaps:[...major('Buy'),...major('Sell')],actor_categories:summarizeActors(swaps,deposits),exitSales:[...exitSales.values()],...(includeClean&&{clean_swaps:swaps.map(({drops,fee,...s})=>s)})};
}
function graveyard(sales,holdings,tip){
 if(!holdings?.complete)return null;
 const rows=sales.filter(t=>!holdings.map.has(t.wallet)).sort((a,b)=>b.ledger-a.ledger||b.index-a.index||a.hash.localeCompare(b.hash));
 return {ledger:tip.index,as_of:iso(tip.time),wallets:rows.slice(0,8).map(({drops,fee,side,...r})=>r)};
}
// Require a complete recent scan and the sale itself on the wallet side. A
// later refill and transfer/burn must not leave an obsolete sinkhole behind.
function remainsExited(sale,scan,asset,tip,checkedThrough=null){
 if(!scan?.complete)return false;
 let witnessed=false;
 for(const row of scan.rows){
  const t=row?.tx_json||row?.tx,m=row?.meta,l=row?.ledger_index??t?.ledger_index,i=m?.TransactionIndex;
  if(row?.validated!==true||!Number.isSafeInteger(l)||l>tip||!Number.isSafeInteger(i)||!m||!Array.isArray(m.AffectedNodes))return false;
  const hash=String(row.hash||t?.hash||'').toUpperCase();
  if(l===sale.ledger&&i===sale.index&&hash===sale.hash.toUpperCase())witnessed=true;
  const after=checkedThrough==null?(l>sale.ledger||l===sale.ledger&&i>sale.index):l>checkedThrough;
  if(after&&m.TransactionResult==='tesSUCCESS'&&flowDelta(m,sale.wallet,asset)!==0n)return false;
 }
 return witnessed||Number.isSafeInteger(checkedThrough);
}
const dropsText=q=>String(q/1000000n)+(q%1000000n?'.'+String(q%1000000n).padStart(6,'0').replace(/0+$/,''):'');
function toEdge(m,e){
 return {market:m,kind:e.kind,source:e.from,destination:e.to,source_name:short(e.from),destination_name:short(e.to),amount:e.amount,
   unit:e.unit==='TOKEN'?m:e.unit,receipt:'https://xrpscan.com/tx/'+e.hash,
   detail:'Validated '+iso(e.date)+(e.tag==null?'':' · destination tag '+e.tag)+(e.kind==='XRP transfer'?' · not verified sale proceeds':'')};
}
function sampleEvents(events){
 const grouped={'Token transfer':[],'Activation':[],'XRP transfer':[]};
 for(const e of events.values())grouped[e.kind].push(e);
 return Object.entries(grouped).flatMap(([k,v])=>v.sort((a,b)=>+b.amount- +a.amount||b.date-a.date||a.hash.localeCompare(b.hash)).slice(0,k==='Activation'?5:12));
}
async function buildSnapshot(seed,{query=rpc,signal=AbortSignal.timeout(180000),expand=collectExpanded,env=process.env}={}){
 // Every market and historical seed is kept private. RPC windows query only public addresses
 // observed for the four issuer-pinned core assets, never the authorization allowlist.
 const get=async(method,p)=>{
   for(const host of HOSTS){if(signal.aborted)throw Error('wallet_refresh_timeout');
     try{return await query(method,p,host,signal);}catch{}}
   throw Error('wallet_rpc_unavailable');
 };
 const tip=safeTip(await get('ledger',{ledger_index:'validated'}));
 if(Number.isSafeInteger(seed.ledger_index)&&tip.index<=seed.ledger_index)throw Error('wallet_stale_tip');
 const cutoff=tip.time-86400;let lo=Math.max(1,tip.index-90000), hi=tip.index;
 if(safeTip(await get('ledger',{ledger_index:lo})).time>=cutoff)throw Error('wallet_history_span');
 while(lo+1<hi){
  const next=Math.floor((lo+hi)/2);
  const point=safeTip(await get('ledger',{ledger_index:next}));
  if(point.index!==next)throw Error('wallet_wrong_ledger');
  if(point.time<cutoff)lo=next;else hi=next;
 }
 const extra=approvedExtras(env,MARKET_ASSETS);
 const retired=new Set(Object.entries(seed.markets).filter(([name,m])=>m.configured_extra&&
  (!Object.hasOwn(extra,name)||m.issuer!==extra[name][0]||m.currency!==extra[name][1])).map(([name])=>name));
 const first=hi, baseEdges=seed.edges.filter(e=>!Object.hasOwn(ASSETS,e.market)&&!retired.has(e.market));
 const quoteResults=new Map(), trailPayments=new Map(), chickenPayments=new Map(), chicken=chickenCollector();
 let chickenScope=null;
 const markets=Object.fromEntries(Object.entries(seed.markets).filter(([k])=>!retired.has(k)).map(([k,v])=>[k,{...v}]));
 // Reuse paginated wallet queries across districts in the same turn to avoid rate/CPU spikes.
 const pending=new Map();
 async function wallet(a) {
   if(pending.has(a))return pending.get(a);
   const task=scanWallet(a);pending.set(a,task);return task;
 }
 async function scanWallet(account){
  let best={rows:[],complete:false,ok:false};
  for(const host of HOSTS){
   const params={account,ledger_index_min:first,ledger_index_max:tip.index,limit:180,forward:false};
   const rows=[];let ok=false;
   for(let j=0;j<2;j++){
    if(signal.aborted)throw Error('wallet_refresh_timeout');
    let r;
    try{r=await query('account_tx',params,host,signal);}catch{break;}
    if(!Array.isArray(r?.transactions)||!Number.isSafeInteger(r.ledger_index_min)||!Number.isSafeInteger(r.ledger_index_max)||
       r.ledger_index_min>first||r.ledger_index_max<tip.index)break;
    ok=true;rows.push(...r.transactions);
    if(!r.marker)return {rows,complete:true,ok:true};
    params.marker=r.marker;
   }
   if(rows.length>best.rows.length||ok&&!best.ok)best={rows,complete:false,ok};
   if(ok)return best;
  }
  return best;
 }
 const balanceSnapshots=new Map();
 async function holdings(issuer,currency){
  for(const host of HOSTS){
   const p={account:issuer,ledger_index:tip.index,limit:400}, map=new Map();
   let ok=false, complete=false;
   for(let i=0;i<12;i++){
    if(signal.aborted)throw Error('wallet_refresh_timeout');
    let r;try{r=await query('account_lines',p,host,signal);}catch{break;}
    if(!Array.isArray(r?.lines)||r.validated!==true||r.ledger_index!==tip.index)break;
    ok=true;
    for(const l of r.lines){const v=typeof l?.balance==='string'&&l.balance.startsWith('-')?l.balance.slice(1):'';
     if(l?.currency===currency&&positive(v)&&isValidClassicAddress(l.account))map.set(l.account,v);}
    if(!r.marker){complete=true;break;}
    p.marker=r.marker;
   }
   if(ok&&map.size){const snapshot={map,complete};balanceSnapshots.set(issuer+':'+currency,snapshot);return snapshot;}
  }
  throw Error('wallet_holder_history');
 }
 // Markets run sequentially; four wallet reads at most are live at once.
 for(const [name,asset] of Object.entries(ASSETS)){
  const prior=seed.markets[name]; if(prior?.movement_only!==true||prior.issuer!==asset[0]||prior.currency!==asset[1])throw Error('wallet_seed_market');
  const {map,complete:holdersComplete}=await holdings(...asset);
  const pool=isValidClassicAddress(prior.pool)?prior.pool:null;
  const ranks=[...map].filter(([a])=>a!==pool).sort((a,b)=>+b[1]- +a[1]||a[0].localeCompare(b[0])).slice(0,12).map(x=>x[0]);
  // Revisit previously identified large traders and LP wallets, preserving that selection
  // without passing old turnover metrics off as fresh data.
  const previousMarketActors=prior.leaders.filter(x=>isValidClassicAddress(x.key)&&(x.watched_market_actor===true||positive(x.turnover_xrp)||(Number.isInteger(x.lp_events)&&x.lp_events>0))).slice(0,8).map(x=>x.key);
  const poolRows=pool?await wallet(pool):{rows:[],complete:false,ok:false};
  const {trades,liquidity,major_swaps,actor_categories,exitSales}=discoverPool(poolRows.rows,pool,asset,cutoff,tip.time);
  const active=[...trades.keys()].sort((a,b)=>trades.get(a)===trades.get(b)?a.localeCompare(b):trades.get(a)>trades.get(b)?-1:1).slice(0,8);
  const lp=[...liquidity.keys()].sort((a,b)=>liquidity.get(b)-liquidity.get(a)||a.localeCompare(b)).slice(0,4);
  const liquid=[...new Set([...active,...lp,...previousMarketActors])].slice(0,8);
  const focus=[...new Set([...ranks,...liquid,asset[0]])];
  const scanned=await mapBounded(focus,4,wallet);
  if(scanned.filter(x=>x.ok).length<Math.ceil(focus.length*.75))throw Error('wallet_history_coverage');
  const events=new Map();
  for(const info of scanned)for(const row of info.rows){
   const e=payment(row,asset);
   if(e&&e.date>=cutoff&&e.date<=tip.time){
    if(e.unit==='XRP'&&e.from!==pool)trailPayments.set(e.hash,{...e,at:iso(e.date)});
    if(e.from!==pool&&e.to!==pool)events.set(e.hash,e);
   }
  }
  markets[name]={movement_only:true,issuer:asset[0],currency:asset[1],pool,observed_holders:map.size,holders_complete:holdersComplete,
    pool_history_complete:poolRows.complete,wallets_scanned:focus.length,wallet_histories_complete:scanned.filter(s=>s.complete).length,observed_transfers:events.size,first_ledger:first,last_ledger:tip.index,
    leaders:focus.map(key=>({key,label:short(key),balance:map.get(key)??(holdersComplete?'0':undefined),role:key===asset[0]?'Issuer':'Wallet',watched_market_actor:liquid.includes(key),turnover_xrp:trades.has(key)?dropsText(trades.get(key)):undefined,lp_events:liquidity.get(key)}))};
  if(poolRows.ok)markets[name].graveyard=graveyard(exitSales,{map,complete:holdersComplete},tip);
  if(poolRows.ok)Object.assign(markets[name],{major_swaps,actor_categories,swap_scope:{pool,first_ledger:first,last_ledger:tip.index,as_of:iso(tip.time),complete:poolRows.complete}});
  else if(prior.swap_scope&&Array.isArray(prior.major_swaps))Object.assign(markets[name],{major_swaps:prior.major_swaps,actor_categories:prior.actor_categories,swap_scope:prior.swap_scope});
  for(const e of sampleEvents(events))baseEdges.push(toEdge(name,e));
 }
 const marketAssets={...MARKET_ASSETS,...extra};
 const more=await expand({get,holdings,wallet,mapBounded,tip,cutoff,first,payment,env,extra,onPayment(name,e){
  if(name!=='CHICKEN')return;
  if(e.unit==='TOKEN'){
   chicken.add(e.from,'sent',e);
   chicken.add(e.to,'received',e);
  }else if(e.unit==='XRP'){
   const row={...e,at:iso(e.date)};
   trailPayments.set(e.hash,row);chickenPayments.set(e.hash,row);
  }
 }});
 for(const [name,market,movement] of more){
  if(!Object.hasOwn(markets,name)&&Object.keys(markets).length>=MAX_MARKETS)continue;
  const filtered=baseEdges.filter(e=>e.market!==name);
  if(filtered.length+movement.length>500||Buffer.byteLength(JSON.stringify({markets:{...markets,[name]:market},edges:[...filtered,...movement]}))>MAX-4096)continue;
  markets[name]=market;
  if(name==='CHICKEN')chickenScope={first_ledger:first,last_ledger:tip.index,as_of:iso(tip.time),pool_complete:false,
    wallets_scanned:market.wallets_scanned,wallet_histories_complete:market.wallet_histories_complete};
  baseEdges.length=0;baseEdges.push(...filtered,...movement);
 }
 // Refresh trades independently of the historical address-book and project movements.
 for(const [name,asset] of Object.entries(marketAssets)){
  if(Object.hasOwn(ASSETS,name)||!Object.hasOwn(markets,name))continue;
  const old=retired.has(name)?null:seed.markets[name],m=markets[name];
  if(!m.quote_name&&old?.swap_scope&&Array.isArray(old.major_swaps))Object.assign(m,{major_swaps:old.major_swaps,actor_categories:old.actor_categories,swap_scope:old.swap_scope});
  if(name==='RLUSD'&&Number.isFinite(Date.parse(old?.swap_scope?.as_of))&&tip.time+EPOCH-Date.parse(old.swap_scope.as_of)/1000<86400)continue;
  try{
   const [issuer,currency]=asset;
   const p=await get('amm_info',{asset:{currency:'XRP'},asset2:{issuer,currency},ledger_index:tip.index});
   if(p.validated!==true||p.ledger_index!==tip.index||!isValidClassicAddress(p.amm?.account))continue;
   quoteResults.set(name,p);
   const pool=p.amm.account,h=await wallet(pool);
   if(!h.ok)continue;
   const {major_swaps,actor_categories,exitSales}=discoverPool(h.rows,pool,asset,cutoff,tip.time,name==='CHICKEN'?chicken.add:undefined);
   if(name==='CHICKEN'&&m.last_ledger===tip.index&&m.issuer===issuer&&m.currency===currency)
    chickenScope={first_ledger:first,last_ledger:tip.index,as_of:iso(tip.time),pool_complete:h.complete,
     wallets_scanned:m.wallets_scanned,wallet_histories_complete:m.wallet_histories_complete};
   let verified=balanceSnapshots.get(asset.join(':'));
   if(!verified&&(exitSales.length||seed.markets[name]?.graveyard?.wallet_history_verified===true&&seed.markets[name].graveyard.wallets?.length)&&name!=='RLUSD')try{verified=await holdings(...asset);}catch{}
   m.graveyard=name==='RLUSD'?null:graveyard(exitSales,verified,tip);
   Object.assign(m,{major_swaps,actor_categories,swap_scope:{pool,first_ledger:first,last_ledger:tip.index,as_of:iso(tip.time),complete:h.complete}});
  }catch{/* Keep the older trade coverage if the pool endpoint fails. */}
 }
 for(const [name,m] of Object.entries(markets)){
  if(!m.quote_name||!m.pool||!marketAssets[m.quote_name]||!marketAssets[name])continue;
  const h=await wallet(m.pool);
  if(!h.ok)continue;
  m.pair_swaps=tokenPairSwaps(h.rows,m.pool,marketAssets[name],marketAssets[m.quote_name],cutoff,tip.time);
  m.pair_scope={pool:m.pool,quote_name:m.quote_name,first_ledger:first,last_ledger:tip.index,complete:h.complete};
 }
 for(const [name,data] of Object.entries(markets))if(!retired.has(name)&&seed.markets[name]?.burn_scope) data.burn_scope=seed.markets[name].burn_scope;
 const burnEvidence=new Map();
 for(const [name,burn_scope] of await collectBurns({tip,get,first,markets,assets:marketAssets,quoteResults,evidence:burnEvidence}))markets[name].burn_scope=burn_scope;
 // Never describe a stale snapshot's zero balance as current.
 for(const m of Object.values(markets))if(m.graveyard?.ledger!==tip.index)delete m.graveyard;
 // Reuse pool quotes; spend no more than four extra requests per hourly refresh.
 let quoteLookups=0,exitWalletLookups=0;
 for(const [name,m] of Object.entries(markets)){
  if(!m.graveyard||!marketAssets[name])continue;
  const id=marketAssets[name], candidates=[];
  const prior=seed.markets[name]?.graveyard, carry=prior?.wallet_history_verified===true&&prior.ledger===seed.ledger_index&&prior.ledger>=first&&prior.ledger<tip.index;
  const fresh=m.graveyard.wallets, rows=[...fresh.map(s=>[s,null])];
  if(carry)for(const s of prior.wallets||[]){
   const snapshot=balanceSnapshots.get(id.join(':'));
   if(snapshot?.complete&&!snapshot.map.has(s.wallet)&&!fresh.some(x=>x.wallet===s.wallet))rows.push([s,prior.ledger]);
  }
  for(const [sale,checkedThrough] of rows){
   if(candidates.length>=8)break;
   if(signal.aborted)break;
   if(!pending.has(sale.wallet)){if(exitWalletLookups>=12)continue;exitWalletLookups++;}
   try{
    const recent=await wallet(sale.wallet);
    if(remainsExited(sale,recent,id,tip.index,checkedThrough))candidates.push(sale);
   }catch{}
  }
  const saved=seed.markets[name],sameIssue=saved?.issuer===id[0]&&saved?.currency===id[1]&&m.issuer===id[0]&&m.currency===id[1]&&!retired.has(name);
  const proof=new Map((m.burn_scope?.burners||[]).map(({wallet,...b})=>[wallet,b]));
  for(const [wallet,b] of burnEvidence.get(name)||[])proof.set(wallet,b);
  m.graveyard.wallets=markExitBurns(candidates,proof,sameIssue?prior?.wallets:[]);m.graveyard.wallet_history_verified=true;
  if(!m.graveyard.wallets.length)continue;
  try{
   const cached=m.burn_scope?.quote;
   if(cached?.ledger===tip.index){m.graveyard.quote=cached;continue;}
   const quote=quoteResults.get(name);
   if(!quote&&quoteLookups>=4)continue;
   if(!quote)quoteLookups++;
   const value=poolQuote(quote||await get('amm_info',{asset:{currency:'XRP'},asset2:{issuer:id[0],currency:id[1]},ledger_index:tip.index}),tip,id);
   if(value)m.graveyard.quote=value;
  }catch{}
 }
 // Prioritize the map over the optional trade feed if approaching the private snapshot limit.
 const estimate=()=>Buffer.byteLength(JSON.stringify({markets,edges:baseEdges}));
 for(const m of Object.values(markets).reverse()){
  if(estimate()<MAX-4096)break;
  delete m.actor_categories;delete m.burn_scope;delete m.pair_swaps;delete m.pair_scope;
 }
 for(const m of Object.values(markets).reverse()){
  if(estimate()<MAX-4096)break;
  delete m.major_swaps;delete m.swap_scope;
  if(estimate()>=MAX-4096)delete m.graveyard;
 }
 const {xrp_trails:_oldTrails,chicken_activity:_oldActivity,...previous}=seed;
 const next={...previous,markets,edges:baseEdges,as_of:iso(tip.time),ledger_index:tip.index,ledger_hash:tip.hash,refresh_source:'validated_hourly',refresh_scope_revision:SCOPE_REVISION};
 if(Buffer.byteLength(JSON.stringify(next),'utf8')>MAX||baseEdges.length>500)throw Error('wallet_snapshot_size');
 const trails=[];
 for(const trail of buildTrails({markets,payments:trailPayments.values(),first,last:tip.index})){
  if(Buffer.byteLength(JSON.stringify({...next,xrp_trails:[...trails,trail]}),'utf8')<=MAX)trails.push(trail);
 }
 if(trails.length)next.xrp_trails=trails;
 if(chickenScope){
  const events=[...chickenPayments.values(),...trailPayments.values()];
  const chickenHolders=balanceSnapshots.get(COMMUNITY_ASSETS.CHICKEN.join(':'))?.map;
  const boundaries=new Set(Object.values(markets).flatMap(m=>[m?.pool,m?.swap_scope?.pool,m?.issuer]).filter(Boolean));
  chicken.observeFunding(events,chickenHolders,boundaries);
  chicken.observeExchanges(events,chickenHolders);
  const index=chicken.read(chickenScope);
  while(Buffer.byteLength(JSON.stringify(index),'utf8')>=MAX_CHICKEN_BYTES-64&&index.rows.length){
   index.truncated=true;
   if(index.rows.length>170)index.rows.length=Math.floor(index.rows.length*.8);
   else if(index.funding.length>80)index.funding.length=Math.floor(index.funding.length*.8);
   else if(index.deposits.length>80)index.deposits.length=Math.floor(index.deposits.length*.8);
   else index.rows.length=Math.floor(index.rows.length*.8);
  }
  if(Buffer.byteLength(JSON.stringify(index),'utf8')<MAX_CHICKEN_BYTES-64)next.chicken_activity=index;
 }
 return next;
}
function readCache(filename,seed,now){
 try{
  const fd=fs.openSync(filename,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  let value;
  try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size>MAX_CACHE)return null;value=JSON.parse(fs.readFileSync(fd,'utf8'));}
  finally{fs.closeSync(fd);}
  if(value?.refresh_source!=='validated_hourly'||!Number.isSafeInteger(value.ledger_index)||value.ledger_index<seed.ledger_index||
    !SHA.test(value.ledger_hash||'')||!Number.isFinite(Date.parse(value.as_of))||Date.parse(value.as_of)>now+60000||
    !value.markets||Object.keys(value.markets).length>MAX_MARKETS||!Array.isArray(value.edges)||value.edges.length>500||
    !Object.keys(seed.markets).every(k=>Array.isArray(value.markets[k]?.leaders))||
    !Object.entries(ASSETS).every(([k,a])=>value.markets[k]?.issuer===a[0]&&value.markets[k]?.currency===a[1]))return null;
  return value;
 }catch{return null;}
}
function publish(filename,next){
 const dir=path.dirname(filename);fs.mkdirSync(dir,{recursive:true,mode:0o700});
 if(!fs.lstatSync(dir).isDirectory())throw Error('wallet_snapshot_dir');
 const tmp=path.join(dir,'.wc-'+crypto.randomBytes(8).toString('hex'));
 let fd;
 try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(next));fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,filename);}
 finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch{}}
}
function createRefresh({env=process.env,dir,getSeed,run=buildSnapshot,now=Date.now,logger=console,setTimer=setTimeout,clearTimer=clearTimeout}){
 const file=path.join(dir,'private','wallet-city-refresh.json');let stopped=false,timer,latest=null,ongoing;
 function schedule(delay){timer=setTimer(async()=>{await refresh();if(!stopped&&enabled(env))schedule(HOUR);},delay);timer?.unref?.();}
 async function attempt(){
  const seed=getSeed();
  if(!seed||!Object.keys(ASSETS).every(k=>seed.markets?.[k]?.movement_only===true)||!Number.isSafeInteger(seed.ledger_index))return false;
  latest=latest??readCache(file,seed,now());
  const old=latest&&latest.ledger_index>=seed.ledger_index?latest:seed;
  if(old!==seed&&old.refresh_scope_revision===SCOPE_REVISION&&now()-Date.parse(old.as_of)<HOUR*.92)return false;
  const next=await run(old,{env});
  if(stopped||!enabled(env)||!Number.isSafeInteger(next.ledger_index)||next.ledger_index<=old.ledger_index)return false;
  publish(file,next);latest=next;
  logger.info('[wallet-city] refreshed validated ecosystem snapshot at ledger '+next.ledger_index);return true;
 }
 function refresh(){
  if(stopped||!enabled(env))return Promise.resolve(false);
  if(ongoing)return ongoing;
  ongoing=Promise.resolve().then(attempt).catch(()=>{logger.warn('[wallet-city] refresh unavailable; retaining last verified snapshot');return false;}).finally(()=>{ongoing=null;});
  return ongoing;
 }
 if(enabled(env))schedule(12000);
 return {read(seed){if(!enabled(env)||!seed)return seed;latest=latest??readCache(file,seed,now());return latest&&latest.ledger_index>=seed.ledger_index?latest:seed;},
   refresh,stop(){stopped=true;if(timer)clearTimer(timer);}};
}
module.exports={ASSETS,MARKET_ASSETS,rpc,safeTip,HOSTS,createRefresh,buildSnapshot,payment,sampleEvents,enabled,readCache,discoverPool,graveyard,remainsExited};
