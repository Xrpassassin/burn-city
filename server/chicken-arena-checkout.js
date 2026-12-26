'use strict';
const {isValidClassicAddress}=require('xrpl');
const {CATALOG,CURRENCY,ISSUER,ROOST_SIGN_MINUTES}=require('./chicken-arena-catalog');
const {value}=require('./estate-liquidity-ledger');
const ORDER=/^RC[A-F0-9]{24}$/;
const safeLink=url=>{
 try{const u=new URL(url);return u.protocol==='https:'&&['xaman.app','xumm.app'].includes(u.hostname)&&!u.port&&!u.username&&!u.password?u.href:null;}
 catch{return null;}
};
const result=(status,body)=>({status,body});
const fail=(status,error)=>result(status,{error});
function createChickenCheckout({store,ledger,sdk,salesEnabled=()=>false,product={},pending=new Map(),otherOrders=()=>[]}){
 const {catalog=()=>CATALOG,currency=CURRENCY,issuer=ISSUER,recipient=ISSUER,orderId=ORDER,ticker='BLACK',
    grains=false,amountFor=(sku,data)=>data.levels===undefined&&Object.hasOwn(catalog(),sku??'')?catalog()[sku].amount:null}=product;
 const issuedRetries=new Map();
 function serial(acct,fn){
   if(pending.has(acct))return Promise.resolve(fail(409,'wallet_checkout_busy'));
   const work=Promise.resolve().then(fn).finally(()=>pending.delete(acct));pending.set(acct,work);return work;
 }
 async function run({acct,action,data={}}){
   if(!isValidClassicAddress(acct)||acct===issuer||acct===recipient)return fail(401,'wallet_required');
   if(action==='status'){
     const order=store.ordersFor(acct).find(r=>!r.paid&&!r.expired)??null;
     const link=order&&!order.signed&&Date.now()<order.displayUntil&&salesEnabled(acct)?safeLink(store.signingLink(acct,order.id)):null;
     return result(200,{enabled:salesEnabled(acct),catalog:catalog(),recipient,birds:store.birdsFor?.(acct).map(b=>({...b,skillXp:store.skillXpForOwned(acct,b.id)}))??[],order,link});
   }
   if(action==='wardrobe'){
    const outcome=store.setWardrobe(acct,data.id,data.patch,data.revision);
    return result(outcome.status==='saved'?200:outcome.status==='stale'?409:outcome.status==='not_found'?404:400,outcome);
   }
   if(action!=='quote'&&action!=='check')return fail(404,'not_found');
   if(action==='quote'&&!salesEnabled(acct))return fail(409,'roost_checkout_disabled');
   const quoteAmount=action==='quote'?amountFor(data.sku,data):null;
   if(action==='quote'&&!quoteAmount)return fail(400,grains?'invalid_skill_levels':'unknown_rooster');
   if(action==='check'&&!orderId.test(data.id??''))return fail(400,'invalid_order');
   return serial(acct,async()=>{
    const client=await ledger();
    const request=q=>client.request(q);
    const head=async()=>{
     const r=(await request({command:'ledger',ledger_index:'validated'})).result;
     const seq=Number(r?.ledger_index??r?.ledger?.ledger_index);
     if(r?.validated!==true||!Number.isSafeInteger(seq)||seq<=0)throw Error('validated_ledger_unavailable');
     return seq;
    };
    if(action==='quote'){
     const active=store.ordersFor(acct).find(row=>!row.paid&&!row.expired);
     let current=await head();
     if(active){
       const resolved=await store.resolve(acct,active.id,request);
       if(resolved.status==='paid')return result(200,resolved);
       if(resolved.status!=='expired'){
          const link=store.signingLink(acct,active.id);
          return result(200,{order:active,link:!active.signed&&current<active.lastLedger&&Date.now()<active.displayUntil?safeLink(link):null});
       }
       current=await head();
     }
     if(otherOrders(acct).some(r=>!r.paid&&!r.expired))return fail(409,'other_roost_order_pending');
     const amount=quoteAmount;
     if(grains){
      const rec=(await request({command:'account_lines',account:recipient,peer:issuer,ledger_index:current})).result;
      const iss=(await request({command:'account_info',account:issuer,ledger_index:current})).result;
      if(rec?.validated!==true||Number(rec.ledger_index)!==current||rec.account!==recipient||rec.marker||
         iss?.validated!==true||Number(iss.ledger_index)!==current||iss.account_data?.Account!==issuer||
         ![undefined,1000000000].includes(iss.account_data.TransferRate))return fail(503,'kyc3_receive_unavailable');
      const receiving=rec.lines?.find(l=>l.account===issuer&&l.currency===currency);
      if(!receiving||receiving.freeze||receiving.freeze_peer||receiving.deep_freeze||receiving.deep_freeze_peer||
         value(receiving.limit).minus(value(receiving.balance)).lt(value(amount)))return fail(503,'kyc3_receive_unavailable');
     }
     const acctInfo=(await request({command:'account_info',account:acct,ledger_index:current})).result;
     if(acctInfo?.validated!==true||Number(acctInfo.ledger_index)!==current||acctInfo.account_data?.Account!==acct)return fail(503,'wallet_ledger_unavailable');
     const lines=(await request({command:'account_lines',account:acct,peer:issuer,ledger_index:current})).result;
     if(lines?.validated!==true||Number(lines.ledger_index)!==current||lines.account!==acct||!Array.isArray(lines.lines)||lines.marker)return fail(503,'wallet_ledger_unavailable');
     const line=lines.lines.find(x=>x.account===issuer&&x.currency===currency);
     if(!line||line.freeze||line.freeze_peer||line.deep_freeze||line.deep_freeze_peer||value(line.balance).lt(value(amount)))return fail(409,grains?'kyc3_balance_required':'black_balance_required');
     if(!salesEnabled(acct))return fail(409,'roost_checkout_disabled');
     const q=store.quote(acct,data.sku,{sequence:acctInfo.account_data.Sequence,validatedLedger:current,bird:data.bird,levels:data.levels});
     if(!q?.order)return fail(q.status==='not_found'?404:409,q.status??'roost_quote_unavailable');
     const payload=store.signRequestFor(acct,q.order.id,current);
     if(!payload)return result(200,{order:q.order,link:safeLink(store.signingLink(acct,q.order.id))});
     // Unique provider identifier excludes multi-instance issuance of different
     // quotes; a link is never returned until the ownership store binds it.
     const session=await sdk().payload.create({...payload,options:{...payload.options,expire:ROOST_SIGN_MINUTES},
      custom_meta:{identifier:q.order.id,instruction:grains?`The Roost: apply ${Object.entries(q.order.levels??{[q.order.sku]:1}).map(([key,n])=>`+${n} ${key==='speed'?'running':key}`).join(', ')} to your selected chicken for ${q.order.price} KYC3 paid to the Estates wallet. No prize. The XRP network fee is separate.`:`The Roost: buy a ${q.order.sku} chicken for ${catalog()[q.order.sku].amount} ${ticker}, returned to its issuer. The XRP network fee is separate.`}});
     const link=safeLink(session?.next?.always);
     const boundLink=link&&typeof session.uuid==='string'&&new URL(link).pathname.toLowerCase()===('/sign/'+session.uuid.toLowerCase());
     if(!boundLink||!store.bindPayload(acct,q.order.id,session.uuid,link))return fail(503,'wallet_signing_unavailable');
     return result(200,{order:q.order,link});
    }
    const id=data.id,s=store.signingStatus(acct,id);
    if(!s)return fail(404,'not_found');
    let match=await store.resolve(acct,id,request);
    if(match.status!=='pending')return result(200,match);
    if(s.hash){
     match=await store.settle(acct,id,s.hash);
     if(match.status!=='pending')return result(200,match);
    }
    if(!s.uuid||!salesEnabled(acct))return result(200,{status:'pending'});
    const order=store.ordersFor(acct).find(row=>row.id===id);
    const current=await head();
    if(!order||order.paid||order.expired||current>=order.lastLedger)return result(200,{status:'pending'});
    const approval=await sdk().payload.get(s.uuid);
    if(approval?.meta?.resolved===true&&approval.meta.signed===false)return result(200,{status:'declined_wait_for_ledger'});
    const signature=store.stageSigned(acct,id,approval,100);
    if(!signature||!salesEnabled(acct))return result(200,{status:'pending'});
    // Resubmitting the same checked blob is idempotent on XRPL. The persisted
    // hash always wins; never create a replacement after an ambiguous submit.
    const now=Date.now(),prior=issuedRetries.get(signature.hash)??0;
    for(const [hash,when] of issuedRetries)if(now-when>120000)issuedRetries.delete(hash);
    if(now-prior>10000){
     issuedRetries.set(signature.hash,now);
     try{await request({command:'submit',tx_blob:signature.blob,fail_hard:false});}catch{}
    }
    match=await store.settle(acct,id,signature.hash);
    return result(200,match);
   });
 }
 return {run};
}
module.exports={createChickenCheckout,safeLink};
