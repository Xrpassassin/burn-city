// Describe the operator's configured route, never imply that a deposit cleared.
const bps=n=>Number.isInteger(n)&&n>=0&&n<=10000;
const pct=n=>String(n/100)+'%';

export function estateFundingRoute(s) {
 const unknown='Current funding route could not be verified. Review the purchase terms before paying.';
 const p=s?.capitalAllocationPolicy, plan=s?.monthlyPlan, v4=plan?.policyV4;
 if(!p||![2,3].includes(p.version))return unknown;
 if(v4?.enabled===true){
  const x=v4.splitBps;
  if(p.version!==3||!Number.isSafeInteger(v4.startedMs)||v4.startedMs<=0||!x||
     ![x.imgPlx,x.imgXrp,x.imgRlusd,p.operatingReserveBps,p.imgRlusdBps].every(bps)||
     x.imgPlx+x.imgXrp+x.imgRlusd!==10000||p.operatingReserveBps+p.imgRlusdBps!==10000)return unknown;
  return 'New primary sales: XRP goes to the Estates treasury. '+pct(p.operatingReserveBps)+
   ' is set aside for XRP operating costs. The target split of the rest is '+
   pct(x.imgPlx)+' IMG/PLX, '+pct(x.imgXrp)+' IMG/XRP, and '+pct(x.imgRlusd)+' IMG/RLUSD. '+
   'Small portions below swap minimums can roll into IMG/PLX. This is the configured route, not proof that a specific deposit cleared.';
 }
 // v3 requires the service's current status; the older imgRlusd flag alone
 // describes a separate legacy worker and cannot confirm the current route.
 const reserve=p.version===2?(p.operatingReserveBps??100):p.operatingReserveBps;
 const pool=p.version===2?(p.imgRlusdBps??9900):p.imgRlusdBps;
 if(!bps(reserve)||!bps(pool)||reserve+pool!==10000||(p.version===3&&v4?.enabled!==false))return unknown;
 const enabled=p.version===3?plan?.enabled===true:s.imgRlusdFundingEnabled===true;
 return 'New purchases: '+pct(pool)+' allocated to IMG/RLUSD; '+pct(reserve)+' retained for XRP operating costs. '+
  (enabled?'This is the configured route, not proof that a specific deposit cleared.':'Automatic routing is not confirmed active; do not assume a pool deposit has been made.');
}

export function estatePayoutRoute(s) {
 const v4=s?.monthlyPlan?.policyV4;
 if(v4?.enabled===true&&v4.polluxPayoutsEnabled===true){
  const mode=v4.polluxXrp?.payoutAsset;
  return 'Pollux rewards from PLX/IMG are separate from purchase funding. '+
   (mode==='img'?'Eligible XRP rewards are normally converted to IMG; wallet eligibility and trustline rules can affect delivery.':
    mode==='xrp'?'Eligible XRP rewards are paid in XRP.':'The XRP reward delivery route is not confirmed.')+
   ' Payments are not guaranteed.';
 }
 return 'Rewards are separate from purchase funding. No payment is guaranteed.';
}
