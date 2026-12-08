'use strict';
const path=require('node:path');
const {createChickenCheckout}=require('./chicken-arena-checkout');
const {openOwnership}=require('./chicken-arena-ownership');
const {SKILLS,ASSET,DEST,KYC3_LEVEL_PRICE,normalizeSkillLevels,priceForSkills}=require('./chicken-arena-skill-orders');
const ACTIONS=new Map([['/api/roost-flock','status'],['/api/roost-flock/quote','quote'],['/api/roost-flock/check','check'],['/api/roost-flock/wardrobe','wardrobe'],['/api/roost-flock/train/quote','skillQuote'],['/api/roost-flock/train/check','skillCheck']]);
const TRUSTED=new Set(['wss://xrplcluster.com','wss://s1.ripple.com','wss://s2.ripple.com']);
function createRoostFlockHttp({config,pay,env=process.env}){
 const mainnet=()=>config.NETWORK==='mainnet'&&TRUSTED.has(String(config.XRPL_WSS).replace(/\/$/,''));
 const pilot=new Set(String(env.ROOST_CHECKOUT_PILOT_WALLETS??'').split(',').map(a=>a.trim()).filter(Boolean));
 const eligible=(mode,acct)=>mode==='pilot'?pilot.has(acct):mode==='1'&&env.ROOST_CHECKOUT_PROVIDER_VERIFIED==='1';
 const common=()=>mainnet()&&config.DRY_RUN===false&&!!config.XUMM_KEY&&!!config.XUMM_SECRET;
 const enabled=acct=>common()&&eligible(env.ROOST_BLACK_CHECKOUT,acct);
 const validSkillPrice=()=>KYC3_LEVEL_PRICE;
 const skillsEnabled=acct=>common()&&eligible(env.ROOST_KYC3_SKILL_CHECKOUT,acct)&&!!validSkillPrice();
 let service;
 const get=()=>{
  if(!service){
   const store=openOwnership({file:path.join(config.DATA_DIR,'roost-owned-birds.db'),network:'mainnet',skillPrice:validSkillPrice,
    lookupValidatedTx:async hash=>(await (await pay.ledger()).request({command:'tx',transaction:hash,api_version:2})).result});
   const pending=new Map();
   const sale=createChickenCheckout({store,ledger:pay.ledger,sdk:pay.sdk,salesEnabled:enabled,pending,otherOrders:store.skillOrders.ordersFor});
   const skills=store.skillOrders;
   const prime=createChickenCheckout({store:{...skills,quote(acct,sku,{bird,...context}){
       const out=skills.quote(acct,bird,sku,context);
       if(!out.id)return out;
       return {...out,order:skills.ordersFor(acct).find(o=>o.id===out.id)};
     }},ledger:pay.ledger,sdk:pay.sdk,salesEnabled:skillsEnabled,pending,otherOrders:store.ordersFor,
     product:{currency:ASSET.currency,issuer:ASSET.issuer,recipient:DEST,orderId:/^RS[A-F0-9]{24}$/,ticker:'KYC3',grains:true,
       amountFor:(sku,data)=>priceForSkills(validSkillPrice(),normalizeSkillLevels(sku,data.levels)),
       catalog:()=>Object.fromEntries(SKILLS.map(s=>[s,{amount:validSkillPrice()}]))}});
   service={sale,prime,store};
  }
  return service;
 };
 async function handle(req,res,url,{json,gate,ip,body,who}){
  if(!url.pathname.startsWith('/api/roost-flock'))return false;
  const action=ACTIONS.get(url.pathname);
  res.setHeader('Cache-Control','no-store');
  if(!action){json(res,404,{error:'not_found'});return true;}
  if((action==='status'?'GET':'POST')!==req.method){json(res,405,{error:'method_not_allowed'});return true;}
  const acct=who()?.acct;
  if(!mainnet()||(action==='status'&&!acct)){
   json(res,action==='status'?200:409,{enabled:enabled(acct),birds:[],walletRequired:!acct});return true;
  }
  if(!acct){json(res,401,{error:'wallet_required'});return true;}
  if(gate(`roost-flock:ip:${ip}`,90,60000)||gate(`roost-flock:${acct}:${action}`,action.toLowerCase().endsWith('quote')?5:35,60000)){
   json(res,429,{error:'slow_down'});return true;
  }
  try {
   const data=action==='status'?{}:await body();
   if(!data||typeof data!=='object'||Array.isArray(data)){json(res,400,{error:'invalid_request'});return true;}
   if(action.startsWith('skill')&&(!/^RC[A-F0-9]{24}$/.test(data.bird??'')&&action==='skillQuote')){
    json(res,400,{error:'invalid_bird'});return true;
   }
   const {sale,prime}=get();
   if(action==='status'){
    const r=await sale.run({acct,action});
    const ready=await prime.run({acct,action});
    json(res,r.status,{...r.body,account:acct,skills:{enabled:ready.body.enabled,price:validSkillPrice(),
      order:ready.body.order,link:ready.body.link}});return true;
   }
   const r=action.startsWith('skill')?await prime.run({acct,action:action==='skillQuote'?'quote':'check',data}):await sale.run({acct,action,data});
   json(res,r.status,r.body);
  }catch{json(res,503,{error:'roost_checkout_unavailable'});}
  return true;
 }
 return {handle, followersFor: (acct,request) => mainnet() && acct ? get().store.followersFor(acct,request) : []};
}
module.exports={createRoostFlockHttp};
