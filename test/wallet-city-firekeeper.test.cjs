'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {decodeAccountID,encodeAccountID}=require('xrpl');
const {FIREKEEPER,COLS}=require('../server/nft-collections');
const {hasFirekeeper,marketOverview,ROUTE}=require('../server/wallet-city-firekeeper');
const {createWalletCity}=require('../server/wallet-city');
const {MARKET_ASSETS}=require('../server/wallet-city-refresh');
const wallet=n=>encodeAccountID(Buffer.alloc(20,n));
const [A,B,G,H,F,N]=[51,52,53,54,55,56].map(wallet);
const hash='A'.repeat(64),idx=108870000,epoch=946684800,clock=Date.UTC(2026,11,7),close=clock/1000-epoch;
const tip=(t=close)=>({validated:true,ledger_index:idx,ledger:{close_time:t,ledger_hash:hash}});
function nft(Issuer=FIREKEEPER.issuer,NFTokenTaxon=FIREKEEPER.taxon,serial=11){
 const scrambled=(NFTokenTaxon^((Math.imul(384160001,serial)+2459)>>>0))>>>0;
 const hex=(v,n)=>v.toString(16).padStart(n,'0');
 return {Issuer,NFTokenTaxon,NFTokenID:('00080000'+Buffer.from(decodeAccountID(Issuer)).toString('hex')+hex(scrambled,8)+hex(serial,8)).toUpperCase()};
}
const page=(rows,more={})=>({validated:true,ledger_hash:hash,ledger_index:idx,account:F,account_nfts:rows,...more});
test('ownership uses an exact Firekeeper token on a recent validated mainnet ledger',async()=>{
 assert.equal(COLS[FIREKEEPER.issuer+':'+FIREKEEPER.taxon].key,'fk');
 const fn=(rows,options={})=>hasFirekeeper(F,{now:()=>clock,query:async(method,p)=>{
  if(method==='ledger')return options.tip||tip();
  assert.equal(method,'account_nfts');assert.equal(p.account,F);assert.equal(p.ledger_hash,hash);
  return page(rows,options.page);
 }});
 assert.equal(await fn([nft()]),true);
 assert.equal(await fn([nft(FIREKEEPER.issuer,589),nft(N,1)]),false);
 assert.equal(await fn([{...nft(N,1),Issuer:FIREKEEPER.issuer}]),false);
 for(const bad of [{validated:false},{ledger_index:idx-1},{ledger_hash:'F'.repeat(64)},{account:N}]){
  assert.equal(await fn([nft()],{page:bad}),false);
 }
 assert.equal(await fn([nft()],{tip:tip(close-120)}),false);
});
test('paginated ownership stays pinned; malformed or endlessly paginated replies grant nothing',async()=>{
 const calls=[];
 const ok=await hasFirekeeper(F,{now:()=>clock,query:async(method,p)=>{
  if(method==='ledger')return tip();
  calls.push(p);
  return p.marker?page([nft()]):page([nft(FIREKEEPER.issuer,589)],{marker:{next:1}});
 }});
 assert.equal(ok,true);assert.equal(calls.length,2);
 assert.equal(calls[1].ledger_hash,hash);
 assert.equal(await hasFirekeeper(F,{now:()=>clock,query:async method=>method==='ledger'?tip():page([],{marker:'repeat'})}),false);
});
const sample={refresh_source:'validated_hourly',ledger_index:idx,chicken_activity:{secret:'owner evidence'},xrp_trails:[{secret:'private rails'}],
 edges:[{secret:'private edges'}],markets:{BURN:{issuer:MARKET_ASSETS.BURN[0],currency:MARKET_ASSETS.BURN[1],leaders:[{key:A,label:'private guest'}],
 swap_scope:{first_ledger:idx-80,last_ledger:idx,as_of:new Date(clock).toISOString(),complete:true,pool:G},
 major_swaps:[{side:'Buy',xrp:'5.000001',wallet:A,hash},{side:'Sell',xrp:'0.1',wallet:B,hash}]},
 CHICKEN:{issuer:'invalid',leaders:[],currency:MARKET_ASSETS.CHICKEN[1],swap_scope:{last_ledger:idx},major_swaps:[{side:'Sell',xrp:'666'}]}}};
test('public market projection cannot serialize private evidence or stale/mismatched rows',()=>{
 const rows=marketOverview(sample),burn=rows.find(r=>r.market==='BURN'),chicken=rows.find(r=>r.market==='CHICKEN');
 assert.deepEqual(burn.market_sample,{as_of:new Date(clock).toISOString(),complete:true,buy_rows:1,sell_rows:1,gross_xrp:'5.100001'});
 assert.equal(chicken.market_sample,undefined);
 assert.ok(!rows.some(r=>r.market==='OPULENCE'), 'invite-only district is not added to Firekeeper Edition');
 assert.equal(marketOverview({...sample,ledger_index:idx+1}).find(r=>r.market==='BURN').market_sample,undefined);
 const text=JSON.stringify(rows);
 for(const never of [A,B,G,hash,'private','edges','wallet','secret'])assert.ok(!text.includes(never));
});
test('NFT ownership is independent of existing members, revokes without a positive cache, and never opens the private report',async()=>{
 let owner=F,checks=0;
 const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_AUTO_REFRESH:'0',WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,
  WALLET_CITY_GUEST_ACCOUNT:G,WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS:H,WALLET_CITY_REPORT_B64:Buffer.from(JSON.stringify(sample)).toString('base64')};
 const auth={owner:A,owner2:B,guest:G,extra:H,fire:F,next:N};
 const handle=createWalletCity({env,dir:'/unused/firekeeper-fixture',verifyToken:t=>({acct:auth[t.split('.')[0]]}),
  checkFirekeeper:async a=>{checks++;return a===owner;},holders:{markets:()=>[],read:()=>[503,{}]}});
 const req=async(p,who,method='GET')=>new Promise((resolve,reject)=>{
  const result=handle({method,headers:who?{authorization:'Bearer '+who+'.'+'x'.repeat(43)}:{}},null,new URL('https://localhost'+p),
   (_res,status,body)=>resolve({status,body}));
  if(!result)reject(Error('unhandled'));
 });
 assert.equal((await req(ROUTE)).status,401);
 assert.equal((await req(ROUTE,'fire','POST')).status,404);
 assert.equal(checks,0);
 for(const who of ['owner','owner2','guest','extra'])assert.equal((await req('/api/wallet-city/report',who)).status,200);
 assert.equal(checks,0);
 const passed=await req(ROUTE,'fire');assert.equal(passed.status,200);assert.equal(passed.body.edition,'firekeeper');
 assert.deepEqual(Object.keys(passed.body),['allowed','edition','markets']);
 for(const privatePath of ['/access','/report','/holders?market=CHICKEN&view=actors','/holders?market=CHICKEN&view=exchanges','/holders?market=OPULENCE','/holders?view=coverage'])
  assert.equal((await req('/api/wallet-city'+privatePath,'fire')).status,403);
 assert.equal(checks,1);
 owner=N;
 assert.equal((await req(ROUTE+'?check=1','fire')).status,403);
 assert.deepEqual(await req(ROUTE+'?check=1','next'),{status:200,body:{allowed:true}});
 assert.equal((await req('/api/wallet-city/report','guest')).status,200);
 assert.equal(checks,3);
});
