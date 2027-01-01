// Fictional City NPC credits. No player/wallet, exchange, payout or real
// currency state. Pure deterministic transfers; callers must own the actual
// work/visit evidence. Current server integrates only completed civic duties.
export const AION_ECONOMY_SCHEMA='burn-city-aion-economy/1';
export const AION_MART_STOCK_SCHEMA='burn-city-aion-mart-stock/1',AION_MART_SKU='mart-supplies-pack',MART_STOCK_INITIAL=8;
export const NPC_IDS=Object.freeze(['calloway','dex','rowan-hale']);
export const SHOP_PRICES=Object.freeze({coffee:4,mart:6,arcade:9});
export const INITIAL_RESERVE=100_000, DUTY_SALARY=30, DUTY_CASH=6;
const JOURNAL_LIMIT=32, shops=Object.keys(SHOP_PRICES);
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const int=(x,min=0,max=INITIAL_RESERVE)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const time=x=>int(x,0,Number.MAX_SAFE_INTEGER-1_000_000);
const seq=x=>int(x,1,Number.MAX_SAFE_INTEGER-1_000_000);
const clone=x=>JSON.parse(JSON.stringify(x));
const account=()=>({bank:0,cash:0,earned:0,spent:0,lastVisit:null});
export function initialEconomy(){
 return {version:1,revision:0,reserve:INITIAL_RESERVE,accounts:Object.fromEntries(NPC_IDS.map(id=>[id,account()])),
  businesses:Object.fromEntries(shops.map(id=>[id,0])),lastDuty:null,journal:[]};
}
function dutyOk(r){
 return exact(r,['npc','seq','target','startedAt','completedAt'])&&r.npc==='rowan-hale'&&seq(r.seq)&&['calloway','dex'].includes(r.target)&&
  time(r.startedAt)&&time(r.completedAt)&&r.completedAt-r.startedAt>=3000&&r.completedAt-r.startedAt<=60000;
}
function visitOk(r){
 return exact(r,['npc','shop','method','visitSeq','arrivedAt'])&&NPC_IDS.includes(r.npc)&&shops.includes(r.shop)&&
  ['bank','cash'].includes(r.method)&&seq(r.visitSeq)&&time(r.arrivedAt);
}
function journalOk(r){
 if(!exact(r,['revision','kind','amount','bank','cash','receipt'])||!seq(r.revision)||!int(r.amount,1)||!int(r.bank)||!int(r.cash)||r.bank+r.cash!==r.amount)return false;
 if(r.kind==='salary')return dutyOk(r.receipt)&&r.amount===DUTY_SALARY&&r.bank===DUTY_SALARY-DUTY_CASH&&r.cash===DUTY_CASH;
 return r.kind==='purchase'&&visitOk(r.receipt)&&r.amount===SHOP_PRICES[r.receipt.shop]&&r[r.receipt.method]===r.amount;
}
export function validEconomy(s){
 if(!exact(s,['version','revision','reserve','accounts','businesses','lastDuty','journal'])||s.version!==1||
  !int(s.revision,0,Number.MAX_SAFE_INTEGER-1_000_000)||!int(s.reserve)||!exact(s.accounts,NPC_IDS)||!exact(s.businesses,shops)||
  !(s.lastDuty===null||dutyOk(s.lastDuty))||!Array.isArray(s.journal)||s.journal.length>JOURNAL_LIMIT)return false;
 let earned=0,spent=0,cash=0,bank=0,business=0;
 for(const id of NPC_IDS){const a=s.accounts[id];
  if(!exact(a,['bank','cash','earned','spent','lastVisit'])||!['bank','cash','earned','spent'].every(k=>int(a[k]))||
   a.bank+a.cash!==a.earned-a.spent||a.lastVisit!==null&&(!visitOk(a.lastVisit)||a.lastVisit.npc!==id))return false;
  earned+=a.earned;spent+=a.spent;bank+=a.bank;cash+=a.cash;
 }
 for(const id of shops){if(!int(s.businesses[id]))return false;business+=s.businesses[id];}
 if(earned!==INITIAL_RESERVE-s.reserve||spent!==business||s.reserve+bank+cash+business!==INITIAL_RESERVE)return false;
 if(s.revision===0)return s.journal.length===0&&s.lastDuty===null&&earned===0&&NPC_IDS.every(id=>s.accounts[id].lastVisit===null);
 if(s.journal.length!==Math.min(JOURNAL_LIMIT,s.revision))return false;
 let rev=s.revision-s.journal.length;
 for(const r of s.journal)if(!journalOk(r)||r.revision!==++rev)return false;
 const lastSalary=s.journal.findLast(x=>x.kind==='salary');
 if(lastSalary&&JSON.stringify(lastSalary.receipt)!==JSON.stringify(s.lastDuty))return false;
 for(const id of NPC_IDS){const p=s.journal.findLast(x=>x.kind==='purchase'&&x.receipt.npc===id);
  if(p&&JSON.stringify(p.receipt)!==JSON.stringify(s.accounts[id].lastVisit))return false;}
 return s.lastDuty!==null&&s.accounts['rowan-hale'].earned>0&&s.accounts.calloway.earned===0&&s.accounts.dex.earned===0;
}
const fail=(reason)=>({ok:false,reason});
function append(s,record){s.revision++;s.journal.push({revision:s.revision,...record});if(s.journal.length>JOURNAL_LIMIT)s.journal.shift();return {ok:true,state:s};}
export function applyCompletedDuty(from,receipt){
 if(!validEconomy(from)||!dutyOk(receipt))return fail('invalid');
 const prior=from.lastDuty;
 // An accepted authority sequence may restart with a host; its actual
 // start and completion clock must strictly advance. Replays cannot earn
 // again even after their journal entry expires.
 if(prior&&(receipt.startedAt<=prior.startedAt||receipt.completedAt<=prior.completedAt)||from.accounts[receipt.npc].lastVisit?.arrivedAt>=receipt.completedAt)return fail('duplicate-or-stale');
 if(from.reserve<DUTY_SALARY)return fail('reserve-exhausted');
 const s=clone(from),a=s.accounts[receipt.npc];s.reserve-=DUTY_SALARY;
 a.bank+=DUTY_SALARY-DUTY_CASH;a.cash+=DUTY_CASH;a.earned+=DUTY_SALARY;s.lastDuty=clone(receipt);
 return append(s,{kind:'salary',amount:DUTY_SALARY,bank:DUTY_SALARY-DUTY_CASH,cash:DUTY_CASH,receipt:clone(receipt)});
}
// Future canonical server route/visit planner supplies eligible stores.
// This choice is never a purchase and no client is a settlement authority.
const preferences={calloway:'coffee',dex:'arcade','rowan-hale':'coffee'};
const needs={meal:['coffee','mart'],supplies:['mart'],recreation:['arcade']};
export function chooseNpcShop(state,{npc,eligible,need}={}){
 if(!validEconomy(state)||!NPC_IDS.includes(npc)||!Object.hasOwn(needs,need)||!Array.isArray(eligible)||
  eligible.length>shops.length||new Set(eligible).size!==eligible.length||eligible.some(id=>!shops.includes(id)))return null;
 const a=state.accounts[npc],rank=needs[need];
 const options=eligible.filter(id=>rank.includes(id)).map(shop=>{
  const price=SHOP_PRICES[shop],method=a.cash>=price?'cash':a.bank>=price?'bank':null;
  return method?{shop,method,price,reason:shop===preferences[npc]?'personal-preference':'current-need',
   score:10-rank.indexOf(shop)+(shop===preferences[npc]?2:0)}:null;
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.shop.localeCompare(b.shop));
 if(!options.length)return null;
 const {score,...choice}=options[0];return choice;
}
// Pure future transfer for an already physically verified shop arrival.
// No live caller exists until server and renderer share canonical shop doors
// and routes. The persistent payroll store deliberately exposes no shop write.
export function applyVerifiedShopVisit(from,receipt){
 if(!validEconomy(from)||!visitOk(receipt))return fail('invalid');
 const a=from.accounts[receipt.npc],prior=a.lastVisit,price=SHOP_PRICES[receipt.shop];
 if(prior&&receipt.arrivedAt<=prior.arrivedAt||from.lastDuty&&receipt.arrivedAt<from.lastDuty.completedAt)return fail('duplicate-or-stale');
 if(a[receipt.method]<price)return fail('insufficient');
 const s=clone(from),next=s.accounts[receipt.npc];
 next[receipt.method]-=price;next.spent+=price;next.lastVisit=clone(receipt);s.businesses[receipt.shop]+=price;
 return append(s,{kind:'purchase',amount:price,bank:receipt.method==='bank'?price:0,cash:receipt.method==='cash'?price:0,receipt:clone(receipt)});
}
export function publicEconomy(state){return validEconomy(state)?{schema:AION_ECONOMY_SCHEMA,currency:'city-credits',shopAuthority:false,state:clone(state)}:null;}
export function readPublicEconomy(raw){return exact(raw,['schema','currency','shopAuthority','state'])&&raw.schema===AION_ECONOMY_SCHEMA&&raw.currency==='city-credits'&&raw.shopAuthority===false?publicEconomy(raw.state):null;}

// Read-only owned-item receipt, separate from the v1 economy schema and no
// client purchase capability. Reject mismatched economy/stock snapshots.
export function readPublicMartStock(raw,economy){
 if(!exact(raw,['schema','currency','shop','sku','npc','stock','owned','unitPrice','automaticAcquisition','publicPurchaseAuthority'])||
 raw.schema!==AION_MART_STOCK_SCHEMA||raw.currency!=='city-credits'||raw.shop!=='mart'||raw.sku!==AION_MART_SKU||raw.npc!=='rowan-hale'||
 raw.unitPrice!==SHOP_PRICES.mart||raw.automaticAcquisition!==true||raw.publicPurchaseAuthority!==false||
 !int(raw.stock,0,MART_STOCK_INITIAL)||!int(raw.owned,0,MART_STOCK_INITIAL)||raw.stock+raw.owned!==MART_STOCK_INITIAL)return null;
 const e=readPublicEconomy(economy);
 if(!e||e.state.businesses.mart!==raw.owned*SHOP_PRICES.mart)return null;
 return Object.freeze({...raw});
}
