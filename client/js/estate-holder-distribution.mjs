// Offline planning only. Server-verified inventory and trustline snapshots must replace
// the example data before any offers could be sent. This module never sends anything.
export const HOLDER_COUNTS=Object.freeze([10,25,50,100,150]);
export const MAX_ASSIGNMENTS=150;
const WALLET=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const CURRENCY=/^(?:[A-Za-z0-9]{3}|[0-9A-F]{40})$/;
const LOT=/^[a-z0-9]+(?:-[a-z0-9]+)+$/i;
const cmpText=(a,b)=>a<b?-1:a>b?1:0;
const no=error=>({ok:false,error});

function decimal(value){
 if(typeof value!=='string'||value.length>88)return null;
 const m=/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,3}))?$/.exec(value);
 if(!m)return null;
 const digits=(m[1]+(m[2]||'')).replace(/^0+/,'');
 const exponent=Number(m[3]||0)-(m[2]||'').length;
 if(!digits||Math.abs(exponent)>256)return null;
 return {digits,order:digits.length+exponent};
}
function byBalance(a,b){
 if(a.amount.order!==b.amount.order)return b.amount.order-a.amount.order;
 const n=Math.max(a.amount.digits.length,b.amount.digits.length);
 return cmpText(b.amount.digits.padEnd(n,'0'),a.amount.digits.padEnd(n,'0'))||cmpText(a.wallet,b.wallet);
}

export function makeHolderDistribution({owner,snapshot,lots,mode,top,selected=[],perHolder=1,overrides={}}={}){
 if(!WALLET.test(owner??'')||!Array.isArray(lots)||!['top','selected'].includes(mode)||
    !Number.isSafeInteger(perHolder)||perHolder<1||perHolder>MAX_ASSIGNMENTS||
    !overrides||typeof overrides!=='object'||Array.isArray(overrides))return no('invalid_plan');
 const {issuer,currency,ledgerIndex,complete,rows}=snapshot??{};
 if(complete!==true||!WALLET.test(issuer??'')||!CURRENCY.test(currency??'')||!Number.isSafeInteger(ledgerIndex)||
    ledgerIndex<1||!Array.isArray(rows))return no('snapshot_incomplete');
 const ranked=[],seen=new Set();
 for(const row of rows){
  if(row?.kind!=='wallet'||row.issuer!==issuer||row.currency!==currency||
     row.wallet===owner||row.wallet===issuer||!WALLET.test(row.wallet??''))continue;
  const amount=decimal(row.balance);
  if(!amount)continue;
  if(seen.has(row.wallet))return no('duplicate_holder');
  seen.add(row.wallet);ranked.push({wallet:row.wallet,amount});
 }
 ranked.sort(byBalance);
 let targets;
 if(mode==='top'){
  if(!HOLDER_COUNTS.includes(top))return no('invalid_group');
  if(ranked.length<top)return {...no('not_enough_holders'),available:ranked.length};
  targets=ranked.slice(0,top).map(x=>x.wallet);
 }else{
  if(!Array.isArray(selected)||!selected.length||selected.length>MAX_ASSIGNMENTS||new Set(selected).size!==selected.length||
     selected.some(x=>!seen.has(x)))return no('invalid_selection');
  targets=selected.slice();
 }
 const keys=Object.keys(overrides),targetSet=new Set(targets);
 if(keys.some(k=>!targetSet.has(k)||!Number.isSafeInteger(overrides[k])||overrides[k]<1||overrides[k]>MAX_ASSIGNMENTS))
  return no('invalid_count_override');
 const counts=targets.map(k=>Object.hasOwn(overrides,k)?overrides[k]:perHolder);
 const needed=counts.reduce((sum,n)=>sum+n,0);
 const seenLots=new Set(),available=[];
 for(const lot of lots){
  if(typeof lot?.id!=='string'||lot.id.length>80||!LOT.test(lot.id)||seenLots.has(lot.id))return no('invalid_inventory');
  seenLots.add(lot.id);
  if(lot.owner===owner&&lot.available===true)available.push(lot.id);
 }
 if(needed>MAX_ASSIGNMENTS||needed>available.length)return {...no(needed>MAX_ASSIGNMENTS?'plan_limit':'insufficient_lots'),needed,available:Math.min(available.length,MAX_ASSIGNMENTS)};
 available.sort(cmpText);
 let next=0;
 const assignments=targets.map((wallet,i)=>({wallet,propertyIds:available.slice(next,next+=counts[i])}));
 return {ok:true,issuer,currency,ledgerIndex,assignments,assignedCount:needed,remaining:available.length-needed,previewOnly:true};
}
