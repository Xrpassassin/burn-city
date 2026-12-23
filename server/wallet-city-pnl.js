'use strict';
const {isValidClassicAddress: address}=require('xrpl');
const {burnReceipts}=require('./wallet-city-burns');
const {readCache}=require('./read-cache');
const {lineage,summarize}=require('./wallet-city-lineage');
const {asUnits,textUnits}=require('./wallet-city-expansion');
const {isBlackholedInfo}=require('../client/js/goldlock.js');
const {MARKET_ASSETS,HOSTS,rpc,safeTip}=require('./wallet-city-refresh');

const SHA=/^[a-f0-9]{64}$/i, EPOCH=946684800, MAX_TOKENS=160;
const key=(issuer,currency)=>issuer+':'+currency;
const lp=c=>/^03[A-F0-9]{38}$/.test(c);
const native=o=>typeof o==='string'&&/^\d{1,18}$/.test(o);
const asset=(o,id)=>o?.issuer===id.issuer&&o?.currency===id.currency;
const cut=x=>x>0n?x:0n;
const magnitude=x=>x<0n?-x:x;
function xrp(n){
 const a=magnitude(n), f=String(a%1000000n).padStart(6,'0').replace(/0+$/,'');
 return (n<0n?'-':'')+String(a/1000000n)+(f?'.'+f:'');
}
const date=t=>Number.isSafeInteger(t)&&t>=0&&t<1e10?new Date((EPOCH+t)*1000).toISOString():null;
function currencyName(c){
 if(!/^[A-Fa-f0-9]{40}$/.test(c))return /^[A-Za-z0-9?$@%]{3}$/.test(c)?c:'Issued token';
 if(lp(c))return 'LP token';
 const s=Buffer.from(c,'hex').toString('ascii').replace(/\x00+$/,'');
 return /^[a-zA-Z0-9 _.-]{1,20}$/.test(s)?s:c.slice(0,12)+'…';
}
function validCurrency(c){return typeof c==='string'&&/^(?:[A-Za-z0-9?$@%]{3}|[A-F0-9]{40})$/.test(c)&&c!=='XRP'&&!/^0+$/.test(c);}
function normalizedRow(row,wallet){
 const t=row?.tx_json||row?.tx,m=row?.meta,hash=(row?.hash||t?.hash||'').toUpperCase(),ledger=row?.ledger_index??t?.ledger_index;
 if(!t||row?.validated!==true||!SHA.test(hash)||!Number.isSafeInteger(ledger)||ledger<1||
    !Number.isSafeInteger(m?.TransactionIndex)||m.TransactionIndex<0||!Array.isArray(m.AffectedNodes))return null;
 const moves=new Map(),makerOffers=[];let x=0n,birth=false;
 for(const w of m.AffectedNodes){
  const n=w?.ModifiedNode||w?.CreatedNode||w?.DeletedNode,f=n?.FinalFields||n?.NewFields;
  if(!f)continue;
  const p=n.PreviousFields||{};
  if(n.LedgerEntryType==='AccountRoot'&&f.Account===wallet){
   if(w.CreatedNode)birth=true;
   if(native(p.Balance)&&native(f.Balance)&&!w.DeletedNode)x=BigInt(f.Balance)-BigInt(p.Balance);
  }
  if(m.TransactionResult!=='tesSUCCESS')continue;
  if(n.LedgerEntryType==='Offer'&&f.Account===wallet&&(w.ModifiedNode||w.DeletedNode)&&
    (p.TakerPays!==undefined||p.TakerGets!==undefined))makerOffers.push(f);
  if(n.LedgerEntryType!=='RippleState')continue;
  const low=f.LowLimit?.issuer,high=f.HighLimit?.issuer,c=f.Balance?.currency;
  const issuer=low===wallet?high:high===wallet?low:null;
  if(!address(issuer||'')||!validCurrency(c)||issuer===wallet)continue;
  const sign=low===wallet?1n:-1n,old=w.CreatedNode?0n:asUnits(p.Balance?.value??f.Balance.value),next=w.DeletedNode?0n:asUnits(f.Balance.value);
  if(old===null||next===null)continue;
  const before=cut(old*sign),after=cut(next*sign);
  if(before!==after)moves.set(key(issuer,c),{issuer,currency:c,before,after,delta:after-before});
 }
 const fee=t.Account===wallet?(native(t.Fee)?BigInt(t.Fee):null):0n;
 const only=moves.size===1?[...moves.values()][0]:null;
 let trade=null;
 // Require the transaction's exact XRP pair, or a changed offer owned by
 // this wallet, as well as this wallet's matching net balance movements.
 if(only&&fee!==null&&!birth&&!lp(only.currency)&&m.TransactionResult==='tesSUCCESS'){
  const delivered=m.delivered_amount??m.DeliveredAmount;
  const gross=x+fee,buy=only.delta>0n;
  const match=(give,get)=>buy?native(give)&&asset(get,only):asset(give,only)&&native(get);
  const own=t.Account===wallet&&(t.TransactionType==='OfferCreate'?match(t.TakerGets,t.TakerPays):
   t.TransactionType==='Payment'&&t.Destination===wallet&&match(t.SendMax,delivered));
  const maker=t.Account!==wallet&&['OfferCreate','Payment'].includes(t.TransactionType)&&makerOffers.some(o=>match(o.TakerGets,o.TakerPays));
  if((own||maker)&&gross!==0n&&((gross<0n)===buy))
   trade={gross:magnitude(gross),fee,side:only.delta>0n?'buy':'sell'};
 }
 return {hash,ledger,index:m.TransactionIndex,date:date(t.date),moves,trade,birth};
}
function calculate(wallet, rows, positives, options){
 return calculateNormalized(rows.map(raw=>normalizedRow(raw,wallet)),positives,options);
}
function calculateNormalized(rows, positives, {catalog=MARKET_ASSETS, birthProven=false,focusIssue=null}={}){
 const records=new Map(), labels=new Map(Object.entries(catalog).map(([name,[i,c]])=>[key(i,c),name]));
 const all=new Set(), sorted=[];
 for(const row of rows){
  if(!row)continue;
  const order=row.ledger+':'+row.index;
  if(all.has(order))continue;
  all.add(order);sorted.push(row);
 }
 sorted.sort((a,b)=>a.ledger-b.ledger||a.index-b.index);
 const get=(id,m)=>{
  let r=records.get(id);
  if(!r){r={id,issuer:m.issuer,currency:m.currency,label:labels.get(id)||currencyName(m.currency),
    units:0n,lots:[],head:0, matched:0n,unmatched:0n, realized:0n,bought:0n,sold:0n,seen:false,last_sale:null,last_exit:null,gap:false};records.set(id,r);}
  return r;
 };
 const unknown=(r,units)=>{r.units=units;r.lots=units?[{units,cost:null}]:[];r.head=0;};
 const take=(r,q)=>{
  let remaining=q,cost=0n,known=0n;
  for(;remaining&&r.head<r.lots.length;){
   const lot=r.lots[r.head],part=remaining<lot.units?remaining:lot.units;
   if(lot.cost!==null){const n=part===lot.units?lot.cost:lot.cost*part/lot.units;cost+=n;known+=part;lot.cost-=n;}
   lot.units-=part;remaining-=part;if(!lot.units)r.head++;
  }
  r.units-=q;return {cost,known};
 };
 for(const row of sorted)for(const [id,m] of row.moves){
  if(focusIssue&&!asset(m,focusIssue))continue;
  const r=get(id,m);
  if(r.units!==m.before){if(r.seen||birthProven)r.gap=true;unknown(r,m.before);}
  r.seen=true;r.last_exit=null;
  const q=magnitude(m.delta),s=row.trade;
  if(m.delta>0n){r.units+=q;r.lots.push({units:q,cost:s?.side==='buy'?s.gross+s.fee:null});if(s?.side==='buy')r.bought+=s.gross+s.fee;}
  else {
   const {cost,known}=take(r,q);
   if(s?.side==='sell'){
    const proceeds=s.gross-s.fee;
    r.sold+=proceeds;r.matched+=known;r.unmatched+=q-known;
    r.realized+=proceeds*known/q-cost;r.last_sale=row.hash;
    if(m.before>0n&&m.after===0n&&proceeds>0n)r.last_exit={hash:row.hash,ledger:row.ledger,at:row.date,token:textUnits(q),xrp:xrp(proceeds),_units:q};
   }
  }
 }
 if(positives)for(const [id,m] of positives)if(!focusIssue||asset(m,focusIssue))get(id,m);
 const output=[];
 for(const r of records.values()){
  const held=positives?(positives.get(r.id)?.units||0n):null;
  if(held!==null&&held!==r.units){if(r.seen||birthProven)r.gap=true;unknown(r,held);}
  let known=0n,cost=0n;for(const l of r.lots.slice(r.head))if(l.cost!==null){known+=l.units;cost+=l.cost;}
  output.push({
   label:r.label,issuer:r.issuer,currency:r.currency,
   status:held===null?'unverified':held?'held':'former',balance:held===null?null:textUnits(held),
   realized_xrp:r.matched?xrp(r.realized):null,bought_xrp:xrp(r.bought),sold_xrp:xrp(r.sold),last_sale:r.last_sale,
   matched_sale_units:textUnits(r.matched),unmatched_sale_units:textUnits(r.unmatched),
   known_held_units:held===null?null:textUnits(known),
   unknown_held_units:held===null?null:textUnits(held-known),reconciled:!r.gap,
   _held:held,_known:known,_cost:cost,_exit:held===0n&&!r.gap?r.last_exit:null,
  });
 }
 output.sort((a,b)=>Number(b.status==='held')-Number(a.status==='held')||Number(b.realized_xrp!==null)-Number(a.realized_xrp!==null)||
   a.label.localeCompare(b.label)||a.issuer.localeCompare(b.issuer)||a.currency.localeCompare(b.currency));
 return {tokens:output.slice(0,MAX_TOKENS),total:output.length,transactions:sorted.length,first:sorted[0]?.date||null};
}

async function buildWalletPnl(wallet,{query=rpc,hosts=HOSTS,signal=AbortSignal.timeout(22500),maxPages=12,quotes=8,pinned=null,focusIssue=null,verifyBurns=false}={}){
 let tip=pinned?.tip,host=pinned?.host;
 if(!tip)for(const candidate of hosts){
  try{tip=safeTip(await query('ledger',{ledger_index:'validated'},candidate,signal));host=candidate;break;}catch{}
 }
 if(!tip)throw Error('pnl_no_ledger');
 const h={account:wallet,ledger_index_min:-1,ledger_index_max:tip.index,limit:180,forward:false};
 const l={account:wallet,ledger_hash:tip.hash,limit:400};
 const history=async()=>{
  const seen=new Set(),rows=[],burns=new Map(),exitBurns=new Map();let complete=false,birth=false,invalid=false,moves=0;
  for(let i=0;i<maxPages&&!signal.aborted;i++){
   let r;try{r=await query('account_tx',h,host,signal);}catch{break;}
   if(r.account!==wallet||r.validated!==true||!Array.isArray(r.transactions)||r.transactions.length>180||
    !Number.isSafeInteger(r.ledger_index_min)||!Number.isSafeInteger(r.ledger_index_max)||r.ledger_index_max!==tip.index)break;
   if(verifyBurns&&focusIssue)for(const b of burnReceipts(r.transactions,[focusIssue.issuer,focusIssue.currency],1,tip.index)){
    if(b.wallet===wallet)burns.set(b.receipt,b);
   }
   // Store only the accounting moves; raw metadata stays local to one RPC page.
   for(const raw of r.transactions){
    const row=normalizedRow(raw,wallet);
    if(!row||row.ledger>tip.index){invalid=true;continue;}
    // Keep only compact direct-return evidence from this raw page, not raw metadata.
    if(!focusIssue){
     const d=raw.meta?.delivered_amount??raw.meta?.DeliveredAmount;
     if(address(d?.issuer||'')&&validCurrency(d?.currency))
      for(const b of burnReceipts([raw],[d.issuer,d.currency],1,tip.index))if(b.wallet===wallet){
       const id=key(d.issuer,d.currency);
       if(!exitBurns.has(id))exitBurns.set(id,new Map());
       exitBurns.get(id).set(b.receipt,b);
      }
    }
    moves+=row.moves.size;
    if(moves>25000)throw Error('pnl_move_budget');
    if(row.birth)birth=true;
    rows.push(row);
   }
   if(r.marker==null){complete=true;break;}
   const marker=JSON.stringify(r.marker);if(!marker||marker.length>1024||seen.has(marker))break;seen.add(marker);h.marker=r.marker;
  }
  return {rows,birthProven:complete&&birth&&!invalid,complete,cleanTail:!invalid,burns,exitBurns};
 };
 const balances=async()=>{
  const out=new Map(),seen=new Set();
  for(let i=0;i<12&&!signal.aborted;i++){
   let r;try{r=await query('account_lines',l,host,signal);}catch{return null;}
   if(r.account!==wallet||r.validated!==true||r.ledger_index!==tip.index||r.ledger_hash?.toUpperCase()!==tip.hash||
     !Array.isArray(r.lines)||r.lines.length>400)return null;
   for(const x of r.lines){
    const n=asUnits(x.balance);
    if(n===null||n<=0n||!validCurrency(x.currency)||!address(x.account)||x.account===wallet)continue;
    const id=key(x.account,x.currency);if(out.has(id))return null;
    out.set(id,{issuer:x.account,currency:x.currency,units:n});
   }
   if(r.marker==null)return out;
   const marker=JSON.stringify(r.marker);if(!marker||marker.length>1024||seen.has(marker))return null;seen.add(marker);l.marker=r.marker;
  }
  return null;
 };
 const [scanned,held]=await Promise.all([history(),balances()]);
 if(!scanned.complete&&!scanned.rows.length&&!held)throw Error('pnl_no_history');
 const result=calculateNormalized(scanned.rows,held,{birthProven:scanned.birthProven,focusIssue});
 if(!scanned.cleanTail)for(const r of result.tokens)r._exit=null;
 const tracked=new Set(Object.values(MARKET_ASSETS).map(([i,c])=>key(i,c)));
 const exits=result.tokens.filter(r=>r._exit).sort((a,b)=>Number(tracked.has(key(b.issuer,b.currency)))-Number(tracked.has(key(a.issuer,a.currency))));
 const heldQuotes=result.tokens.filter(r=>r._known>0n&&r.reconciled);
 const marked=focusIssue?heldQuotes.slice(0,quotes):[...exits.slice(0,Math.ceil(quotes/2)),...heldQuotes,...exits.slice(Math.ceil(quotes/2))].slice(0,quotes);
 await Promise.all(marked.map(async r=>{
  if(signal.aborted)return;
  const issue={issuer:r.issuer,currency:r.currency};
  if(r._exit){
   const returns=[...(scanned.exitBurns.get(key(r.issuer,r.currency))?.values()||[])];
   if(returns.length)try{
    const ledger=await query('account_info',{account:r.issuer,signer_lists:true,ledger_index:tip.index},host,signal);
    if(ledger?.validated===true&&ledger.ledger_index===tip.index&&ledger.account_data?.Account===r.issuer&&!ledger.account_data.AMMID&&isBlackholedInfo(ledger)){
     const q=returns.reduce((sum,b)=>sum+asUnits(b.amount),0n);
     r._exit.verified_burn={amount:textUnits(q),count:returns.length,receipt:returns[0].receipt};
    }
   }catch{}
  }
  try{
   const v=await query('amm_info',{asset:{currency:'XRP'},asset2:issue,ledger_index:tip.index},host,signal);
   if(v.validated!==true||v.ledger_index!==tip.index||v.amm?.asset_frozen||v.amm?.asset2_frozen)return;
   const a=[v.amm?.amount,v.amm?.amount2],coin=a.find(native),token=a.find(x=>asset(x,issue));
   let reserve=asUnits(token?.value);
   if(!coin||BigInt(coin)<=0n||!reserve||reserve<=0n)return;
   if(r._known>0n)r.unrealized_xrp=xrp(BigInt(coin)*r._known/reserve-r._cost);
   if(r._exit)r.ghost_xrp=xrp(BigInt(coin)*r._exit._units/reserve);
  }catch{}
 }));
 const receipts=[...scanned.burns.values()].sort((a,b)=>b.ledger-a.ledger||(b.index??0)-(a.index??0));
 const burn=receipts.length?{amount:textUnits(receipts.reduce((n,b)=>n+asUnits(b.amount),0n)),count:receipts.length,
   receipt:receipts[0].receipt,last:tip.index,source:'wallet_scan'}:null;
 return {wallet,ledger:tip.index,as_of:date(tip.time),complete_history:scanned.birthProven,balances_verified:held!==null,
  transactions:result.transactions,history_from:result.first,total_tokens:result.total,
  ...(focusIssue&&{history_clean:scanned.cleanTail}),...(burn&&{burn}),
  tokens:result.tokens.map(({_held,_known,_cost,_exit,...r})=>{
    const {_units,...exit}=_exit||{}, {ghost_xrp,...token}=r;
    return {...token,unrealized_xrp:r.unrealized_xrp??null,exit:_exit?{...exit,ghost_xrp:ghost_xrp??null}:null};
  })};
}

function createWalletPnl({env=process.env,build=buildWalletPnl,query=rpc,hosts=HOSTS,now=Date.now}={}){
 const active=new Map(),bySession=new Map(),cache=readCache(8,768*1024);
 return async (wallet,session,request)=>{
  if(env.FLY_APP_NAME!=='burn-city-game'||env.WALLET_CITY_PNL==='0')return [404,{error:'not_found'}];
  if(!address(wallet||''))return [400,{error:'invalid_wallet'}];
  const {report,market}=request||{};
  const issue=request&&report?.markets&&Object.hasOwn(report.markets,market)?report.markets[market]:null;
  if(request&&(!address(issue?.issuer||'')||!validCurrency(issue?.currency)))return [400,{error:'invalid_chain_market'}];
  const scope=request?lineage(report,wallet,issue.issuer,issue.currency):null;
  if(request&&!scope)return [400,{error:'invalid_chain_wallet'}];
  const cacheKey=scope?JSON.stringify([wallet,market,scope,report.ledger_index]):wallet;
  const old=cache.get(cacheKey),at=now();
  if(old&&at-old.at<90000)return [200,old.value];
  if(active.has(cacheKey))return active.get(cacheKey);
  if(active.size>=2||((bySession.get(session)??-Infinity)+18000>at))return [429,{error:'pnl_busy'}];
  bySession.delete(session);bySession.set(session,at);if(bySession.size>24)bySession.delete(bySession.keys().next().value);
  const current=Promise.resolve().then(async()=>{
   if(!scope)return build(wallet);
   const signal=AbortSignal.timeout(21500);
   let pinned;
   for(const host of hosts){try{pinned={tip:safeTip(await query('ledger',{ledger_index:'validated'},host,signal)),host};break;}catch{}}
   if(!pinned)throw Error('chain_pnl_no_ledger');
   const readings=[];
   for(const m of scope.members.slice(0,scope.scanLimit)){
    if(signal.aborted)break;
    try{readings.push(await build(m.wallet,{query,hosts,signal,pinned,focusIssue:scope.issue,maxPages:3,quotes:1}));}
    catch{readings.push(null);}
   }
   if(!readings.some(d=>d?.ledger===pinned.tip.index))throw Error('chain_pnl_no_history');
   return {wallet,market,...scope.issue,ledger:pinned.tip.index,activation_snapshot_ledger:report.ledger_index??null,...summarize(scope,readings,pinned.tip.index)};
  }).then(value=>{
   cache.set(cacheKey,{at:now(),value});
   return [200,value];
  }).catch(()=>[503,{error:'pnl_unavailable'}]).finally(()=>active.delete(cacheKey));
  active.set(cacheKey,current);return current;
 };
}
module.exports={calculate,buildWalletPnl,createWalletPnl,normalizedRow};
