// Draft eligibility and requests only. No role grants, offers, payouts or live quotes.
export const DEV_MIN_XRP=75;
const DEV_MIN_DROPS=75000000n;
const CLASSIC=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const CODE=/^(?:[A-Za-z0-9]{3}|[0-9A-Fa-f]{40})$/;
const HASH=/^[0-9A-Fa-f]{64}$/;
const drops=value=>typeof value==='string'&&/^(?:0|[1-9][0-9]{0,17})$/.test(value)?BigInt(value):null;

// The live caller must supply authoritative receipt records, not values from a
// form. A batch is counted once by its actual payment hash, not once per lot.
export function readEstateDevSpend(buyer,receipts){
 if(!CLASSIC.test(buyer??'')||!Array.isArray(receipts))return null;
 const distinct=new Map();
 for(const receipt of receipts){
  if(receipt?.buyer!==buyer||receipt.kind!=='primary'||receipt.state!=='settled'||
     receipt.currency!=='XRP'||receipt.validated!==true)continue;
  const amount=drops(receipt.amountDrops);
  if(amount===null||amount===0n||!HASH.test(receipt.hash??''))return null;
  const id=receipt.hash.toUpperCase();
  if(distinct.has(id)&&distinct.get(id)!==amount)return null;
  distinct.set(id,amount);
 }
 return [...distinct.values()].reduce((sum,v)=>sum+v,0n).toString();
}

export function reviewEstateProjectFunding({count,plannedDrops='0',settledPrimaryDrops='0',route='xrp',issuer='',currency='',acknowledged=false}={}){
 const planned=drops(plannedDrops),prior=drops(settledPrimaryDrops);
 if(!Number.isSafeInteger(count)||count<0||count>150||planned===null||prior===null||
    (count===0)!==(planned===0n)||!['xrp','request_project_token','request_payout_token'].includes(route))return {ok:false,error:'invalid_plan'};
 const meetsDevMinimum=prior>=DEV_MIN_DROPS,wouldMeetDevMinimum=prior+planned>=DEV_MIN_DROPS;
 const result={ok:true,route,meetsDevMinimum,wouldMeetDevMinimum,settledPrimaryDrops,
  roleGranted:false,approvalGranted:false,previewOnly:true};
 if(route==='xrp')return result;
 if(route==='request_project_token'&&count===0)return {ok:false,error:'new_purchase_required'};
 if(route==='request_project_token'?!wouldMeetDevMinimum:!meetsDevMinimum)
  return {ok:false,error:'minimum_not_met'};
 issuer=String(issuer).trim();currency=String(currency).trim();
 if(!CLASSIC.test(issuer)||!CODE.test(currency)||currency.toUpperCase()==='XRP'||/^0{40}$/.test(currency))
  return {ok:false,error:'invalid_asset'};
 if(acknowledged!==true)return {ok:false,error:'review_required'};
 return {...result,asset:{issuer,currency:currency.length===40?currency.toUpperCase():currency},
  ...(route==='request_project_token'?{plannedNetSplitBps:{projectPlx:5000,imgPlx:4500,imgXrp:250,imgRlusd:250}}:{})};
}
