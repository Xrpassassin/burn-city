'use strict';
const {isValidClassicAddress}=require('xrpl');
const {EXCHANGES}=require('./wallet-city-trails');
const {COMMUNITY_ASSETS}=require('./wallet-city-roster');
const SHA=/^[0-9A-F]{64}$/;
const MAX_ROWS=1720, MAX_FUNDING=650, PAGE=35;
const byTime=(a,b)=>b.ledger-a.ledger||b.index-a.index||a.hash.localeCompare(b.hash);
const valid=e=>Number.isSafeInteger(e?.ledger)&&e.ledger>0&&Number.isSafeInteger(e.index)&&e.index>=0&&SHA.test(e.hash||'');
function collector(){
 const participants=new Map(),funding=new Map(),deposits=new Map();
 let truncated=false;
 const add=(address,role,event)=>{
  if(!valid(event)||!isValidClassicAddress(address)||address===COMMUNITY_ASSETS.CHICKEN[0])return;
  if(!participants.has(address)){
   if(participants.size>=MAX_ROWS){truncated=true;return;}
   participants.set(address,{address,roles:{}});
  }
  const record=participants.get(address).roles;
  const previous=record[role];
  if(!previous||byTime(event,previous)<0)record[role]={ledger:event.ledger,index:event.index,hash:event.hash};
 };
 function observeFunding(events,holders,stopAddresses=new Set()){
  // Attach activation receipts only to addresses already related to the token.
  // Traverse the sample as a funding tree, never as common ownership.
  const list=[...new Map(events.filter(e=>e.kind==='Activation'&&e.unit==='XRP'&&valid(e)&&
    isValidClassicAddress(e.from)&&isValidClassicAddress(e.to)&&e.from!==e.to).map(e=>[e.hash,e])).values()].sort(byTime);
  const isBoundary=a=>Object.hasOwn(EXCHANGES,a)||stopAddresses.has(a);
  let frontier=new Set([...participants.keys(),...holders?.keys()||[]].filter(a=>!isBoundary(a)));
  const visited=new Set(frontier);
  for(let i=0;i<3&&frontier.size;i++){
   const next=new Set();
   for(const e of list){
    if(funding.has(e.hash)||!frontier.has(e.from)&&!frontier.has(e.to))continue;
    if(funding.size>=MAX_FUNDING){truncated=true;return;}
    funding.set(e.hash,{from:e.from,to:e.to,hash:e.hash,ledger:e.ledger,index:e.index,at:e.at,amount:e.amount});
    for(const a of [e.from,e.to]){
     add(a,a===e.to?'activated':'funder',e);
     if(!visited.has(a)&&!isBoundary(a)){visited.add(a);next.add(a);}
    }
   }
   frontier=next;
  }
 }
 function observeExchanges(events,holders){
  for(const e of [...events].sort(byTime)){
   if(!valid(e)||e.kind!=='XRP transfer'&&e.kind!=='Activation'||e.unit!=='XRP'||
      !Object.hasOwn(EXCHANGES,e.to)||Object.hasOwn(EXCHANGES,e.from)||!isValidClassicAddress(e.from)||
      !participants.has(e.from)&&!holders?.has(e.from)||!/^\d{1,15}(?:\.\d{1,6})?$/.test(e.amount||'')||deposits.has(e.hash))continue;
   if(deposits.size>=MAX_FUNDING){truncated=true;return;}
   deposits.set(e.hash,{from:e.from,to:e.to,hash:e.hash,at:e.at,amount:e.amount,ledger:e.ledger,index:e.index});
  }
 }
 return {add,observeFunding,observeExchanges,read(scope){
  return {...scope,truncated,rows:[...participants.values()].sort((a,b)=>a.address.localeCompare(b.address)),funding:[...funding.values()],deposits:[...deposits.values()]};
 }};
}
function page(data,params,asset){
 const p=params.get('page')??'0',search=params.get('q')??'',pin=params.get('ledger');
 if(params.get('market')!=='CHICKEN'||!/^(?:0|[1-9]\d{0,3})$/.test(p)||!/^[a-z0-9]{0,35}$/i.test(search))return [400,{error:'invalid_actor_query'}];
 if(!Array.isArray(data?.rows)||!Array.isArray(data?.funding)||!asset||asset.issuer!==COMMUNITY_ASSETS.CHICKEN[0]||asset.currency!==COMMUNITY_ASSETS.CHICKEN[1])return [503,{error:'actor_snapshot_unavailable'}];
 if(pin!==null&&pin!==String(data.last_ledger))return [409,{error:'actor_snapshot_changed'}];
 const rows=search?data.rows.filter(r=>r.address.toLowerCase().includes(search.toLowerCase())):data.rows;
 const offset=Number(p)*PAGE,slice=rows.slice(offset,offset+PAGE);
 return [200,{issuer:asset.issuer,currency:asset.currency,as_of:data.as_of,first_ledger:data.first_ledger,last_ledger:data.last_ledger,
  pool_complete:data.pool_complete,wallets_scanned:data.wallets_scanned,wallet_histories_complete:data.wallet_histories_complete,
  truncated:data.truncated,total:data.rows.length,matches:rows.length,page:Number(p),next:offset+PAGE<rows.length,
  rows:slice.map(r=>({...r,funding:data.funding.filter(e=>e.from===r.address||e.to===r.address).slice(0,12)}))}];
}
const drops=amount=>{const [a,b='']=amount.split('.');return BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'));};
const xrp=n=>String(n/1000000n)+(n%1000000n?'.'+String(n%1000000n).padStart(6,'0').replace(/0+$/,''):'');
function exchangePage(data,params,asset){
 const raw=params.get('page')??'0',dest=params.get('destination'),pin=params.get('ledger');
 if(params.get('market')!=='CHICKEN'||!/^(?:0|[1-9]\d{0,3})$/.test(raw)||dest!==null&&!Object.hasOwn(EXCHANGES,dest))
  return [400,{error:'invalid_exchange_query'}];
 if(!data||!asset||asset.issuer!==COMMUNITY_ASSETS.CHICKEN[0]||asset.currency!==COMMUNITY_ASSETS.CHICKEN[1])
  return [503,{error:'actor_snapshot_unavailable'}];
 if(pin!==null&&pin!==String(data.last_ledger))return [409,{error:'actor_snapshot_changed'}];
 const groups=new Map(),rows=Array.isArray(data.deposits)?data.deposits:[];
 for(const e of rows){
  if(!Object.hasOwn(EXCHANGES,e.to))continue;
  if(!groups.has(e.to))groups.set(e.to,{destination:e.to,exchange:EXCHANGES[e.to],addresses:new Set(),transactions:0,sum:0n});
  const g=groups.get(e.to);g.addresses.add(e.from);g.transactions++;g.sum+=drops(e.amount);
 }
 const offset=Number(raw)*PAGE,matched=dest===null?[]:rows.filter(e=>e.to===dest);
 return [200,{first_ledger:data.first_ledger,last_ledger:data.last_ledger,truncated:data.truncated,
   page:Number(raw),next:offset+PAGE<matched.length,rows:matched.slice(offset,offset+PAGE),
   groups:[...groups.values()].map(({addresses,sum,...r})=>({...r,senders:addresses.size,xrp:xrp(sum)}))}];
}
module.exports={collector,page,exchangePage};
