'use strict';
const {isValidClassicAddress:valid}=require('xrpl');
const {EXCHANGES}=require('./wallet-city-trails');
const hash=/^https:\/\/xrpscan\.com\/tx\/[a-f0-9]{64}$/i;
const money=/^-?\d{1,24}(?:\.\d{1,6})?$/;
const MAX_WALLETS=5;
function lineage(report,root,issuer,currency){
 const stop=new Set([issuer,...Object.keys(EXCHANGES)]);
 for(const m of Object.values(report?.markets||{})){
  for(const a of [m?.pool,m?.swap_scope?.pool,m?.pair_scope?.pool])if(a)stop.add(a);
  for(const r of m?.leaders||[])if(['Pool','Issuer','Exchange'].includes(r.role))stop.add(r.key);
 }
 const validWallet=k=>typeof k==='string'&&valid(k)&&!stop.has(k);
 if(!validWallet(root))return null;
 const parents=new Map(),children=new Map(),seen=new Set();
 for(const e of report?.edges||[]){
  if(e?.kind!=='Activation'||e.unit!=='XRP'||!hash.test(e.receipt)||!validWallet(e.source)||!validWallet(e.destination)||e.source===e.destination)continue;
  const id=e.receipt.toLowerCase()+'|'+e.source+'|'+e.destination;
  if(seen.has(id))continue;
  seen.add(id);
  if(!parents.has(e.destination))parents.set(e.destination,new Map());
  parents.get(e.destination).set(e.source,e.receipt);
 }
 for(const [child,origins] of parents)if(origins.size===1){
  const [parent,receipt]=origins.entries().next().value;
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push([child,receipt]);
 }
 const rows=new Map([[root,{wallet:root,relation:'selected',depth:0}]]);
 let parent=root,depth=0;
 while(parents.get(parent)?.size===1){
  const [k,receipt]=parents.get(parent).entries().next().value;
  if(rows.has(k))break;
  rows.set(k,{wallet:k,relation:'ancestor',depth:++depth,receipt,from:k,to:parent});parent=k;
 }
 const frontier=[[root,0]];
 for(let i=0;i<frontier.length;i++){
  const [k,d]=frontier[i];
  for(const [wallet,receipt] of (children.get(k)||[]).sort((a,b)=>a[0].localeCompare(b[0]))){
   if(rows.has(wallet))continue;
   rows.set(wallet,{wallet,relation:'descendant',depth:d+1,receipt,from:k,to:wallet});frontier.push([wallet,d+1]);
  }
 }
 const members=[...rows.values()].sort((a,b)=>a.depth-b.depth||
  Number(b.relation==='ancestor')-Number(a.relation==='ancestor')||a.wallet.localeCompare(b.wallet));
 return {issue:{issuer,currency},members,observed:members.length,scanLimit:MAX_WALLETS,
  ambiguous:[...rows.keys()].some(k=>parents.get(k)?.size>1)};
}
const parse=n=>{
 if(typeof n!=='string'||!money.test(n))return null;
 const [a,b='']=n.replace(/^-/,'').split('.');
 return (BigInt(a)*1000000n+BigInt(b.padEnd(6,'0')))*(n.startsWith('-')?-1n:1n);
};
const fmt=n=>{
 const a=n<0n?-n:n,f=String(a%1000000n).padStart(6,'0').replace(/0+$/,'');
 return (n<0n?'-':'')+String(a/1000000n)+(f?'.'+f:'');
};
function summarize(scope,readings,ledger){
 let realized=0n,open=0n,rc=0,oc=0,limited=0;
 const members=scope.members.map((m,i)=>{
  if(i>=scope.scanLimit){limited++;return {...m,status:'not_scanned'};}
  const d=readings[i];
  if(d?.wallet!==m.wallet||d.ledger!==ledger){limited++;return {...m,status:'unavailable'};}
  const t=d.tokens?.find(t=>t.issuer===scope.issue.issuer&&t.currency===scope.issue.currency);
  const absent=!t&&d.complete_history&&d.balances_verified;
  const r=parse(t?.realized_xrp),o=parse(t?.unrealized_xrp);
  const safeRealized=t?.reconciled&&d.history_clean===true?r:null;
  const safeOpen=t?.reconciled&&d.balances_verified&&d.history_clean===true?o:null;
  const partial=!(d.complete_history&&d.balances_verified&&(absent||t?.reconciled&&d.history_clean===true&&
   Number(t.unmatched_sale_units)===0&&Number(t.unknown_held_units)===0&&(t.status==='former'||safeOpen!==null)));
  if(partial)limited++;
  if(safeRealized!==null){realized+=safeRealized;rc++;}
  if(safeOpen!==null){open+=safeOpen;oc++;}
  return {...m,status:partial?'partial':absent?'no_observed_position':'covered',
   realized_xrp:safeRealized===null?null:fmt(safeRealized),unrealized_xrp:safeOpen===null?null:fmt(safeOpen),
   unmatched_sale_units:t?.unmatched_sale_units??null,unknown_held_units:t?.unknown_held_units??null};
 });
 return {members,observed:scope.observed,scan_limit:scope.scanLimit,scanned:members.filter(m=>m.status!=='unavailable'&&m.status!=='not_scanned').length,ambiguous:scope.ambiguous,limited,realized_wallets:rc,unrealized_wallets:oc,
  realized_xrp:rc?fmt(realized):null,unrealized_xrp:oc?fmt(open):null};
}
module.exports={lineage,summarize};
