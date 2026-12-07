'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {encodeAccountID}=require('xrpl');
const {collector,page,exchangePage}=require('../server/wallet-city-chicken');
const {createWalletCity}=require('../server/wallet-city');
const {EXCHANGES,buildTrails}=require('../server/wallet-city-trails');
const {createHolders,CATALOG}=require('../server/wallet-city-holders');
const who=n=>encodeAccountID(Buffer.alloc(20,n));
const [A,B,C,D,E,Y,Z]=[1,2,3,4,5,6,7].map(who);
const X=Object.keys(EXCHANGES)[0],hash=n=>n.toString(16).toUpperCase().padStart(64,'0');
const [issuer,currency]=CATALOG.CHICKEN,asset={issuer,currency,leaders:[]};
const scope={last_ledger:120,first_ledger:100,as_of:'2026-12-07T00:00:00Z',pool_complete:false,wallets_scanned:3,wallet_histories_complete:2};
const e=(n,from,to,kind='XRP transfer',amount='1.000001')=>({ledger:100+n,index:1,from,to,unit:'XRP',kind,amount,hash:hash(n),at:scope.as_of});
const ask=(q={})=>new URLSearchParams({market:'CHICKEN',...q});
test('CHICKEN uses bounded exact-asset observations, follows funding but never expands across exchange accounts',()=>{
 const c=collector();
 c.add(A,'buy',e(1,D,A));c.add(A,'buy',e(2,D,A));c.add(B,'sent',e(3,B,A));
 c.add(D,'lp',{...e(4),index:-1});c.add(issuer,'sent',e(4));
 c.observeFunding([e(4,X,A,'Activation'),e(5,A,C,'Activation'),e(6,C,D,'Activation'),e(7,D,E,'Activation'),e(8,X,Y,'Activation'),e(9,E,Z,'Activation')]);
 const data=c.read(scope);
 const [status,body]=page(data,ask({q:A}),asset);
 assert.equal(status,200);assert.equal(body.rows[0].roles.buy.hash,hash(2));
 assert.deepEqual(body.rows[0].funding.map(f=>f.hash),[hash(5),hash(4)]);
 assert.ok(data.rows.some(r=>r.address===E));assert.ok(!data.rows.some(r=>r.address===Y||r.address===Z||r.address===issuer));
 assert.equal(page(data,ask({ledger:119}),asset)[0],409);assert.equal(page(data,ask({market:'IMM'}),asset)[0],400);
 const pool=D, sale={wallet:A,xrp:'5',token:'100',side:'Sell',ledger:104,index:3,hash:hash(14),at:scope.as_of};
 const trails=buildTrails({markets:{CHICKEN:{swap_scope:{pool,first_ledger:100,last_ledger:120},major_swaps:[sale]}},payments:[e(10,A,X)],first:100,last:120});
 assert.equal(trails[0].market,'CHICKEN');assert.equal(trails[0].stop,'exchange');
});
test('exchange grouping counts distinct senders and exact drops, not exchange outflows or unrelated deposits',()=>{
 const c=collector();c.add(A,'sell',e(1));
 c.observeExchanges([e(5,A,X,'XRP transfer','1.000001'),e(5,A,X),e(6,A,X,'XRP transfer','2.000001'),e(7,B,X),e(8,C,X),e(9,X,C),e(10,A,Z)],new Map([[B,'123']]));
 const data=c.read(scope),[status,top]=exchangePage(data,ask(),asset);
 assert.equal(status,200);assert.deepEqual(top.groups,[{destination:X,exchange:'Uphold',transactions:3,senders:2,xrp:'4.000003'}]);
 assert.deepEqual(exchangePage(data,ask({destination:X}),asset)[1].rows.map(r=>r.from),[B,A,A]);
 assert.equal(exchangePage(data,ask({destination:Y}),asset)[0],400);
});
test('supplemental directory is private and not dumped in the main authenticated report',()=>{
 const c=collector();c.add(A,'sell',e(1));c.observeExchanges([e(2,A,X)],null);
 const report={markets:{CHICKEN:asset},edges:[],chicken_activity:c.read(scope)};
 const env={WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,WALLET_CITY_REPORT_B64:Buffer.from(JSON.stringify(report)).toString('base64')};
 const handle=createWalletCity({env,dir:'/nonexistent/wc-fixture',verifyToken:k=>({acct:k.startsWith('ok.')?A:C}),holders:{markets:()=>[],read:()=>[503,{}]}});
 const request=(route,auth)=>{
  let result;const authorization=auth?'Bearer '+auth+'.'+'a'.repeat(43):undefined;
  handle({method:'GET',headers:{authorization}},null,new URL('https://localhost'+route),(_r,status,body)=>result={status,body});return result;
 };
 for(const view of ['actors','exchanges']){
  const route='/api/wallet-city/holders?market=CHICKEN&view='+view;
  assert.equal(request(route).status,401);assert.equal(request(route,'bad').status,403);assert.equal(request(route,'ok').status,200);
 }
 const body=request('/api/wallet-city/report','ok').body;
 assert.equal(body.chicken_activity,undefined);assert.equal(body.chicken_activity_available,true);assert.equal(body.exchanges[X],'Uphold');
});
test('co-holdings rank by exact positive holder overlap, exposes intersecting wallets and pins ledgers',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wc-chicken-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B};
 const tip={validated:true,ledger_index:123456,ledger:{close_time:846000000,ledger_hash:hash(92)}};
 const catalog={CHICKEN:CATALOG.CHICKEN,BURN:CATALOG.BURN,IMM:CATALOG.IMM};
 const holdings={CHICKEN:[[A,'-1'],[B,'-10'],[C,'0']],BURN:[[A,'-200'],[B,'-10'],[C,'-500']],IMM:[[A,'-900000'],[B,'70']]};
 const query=async(method,p)=>{
  if(method==='ledger')return tip;
  const [name,[account,code]]=Object.entries(catalog).find(([,id])=>id[0]===p.account);
  return {validated:true,ledger_index:tip.ledger_index,ledger_hash:tip.ledger.ledger_hash,account,
    lines:holdings[name].map(([account,balance])=>({account,balance,currency:code}))};
 };
 const h=createHolders({env,dir,catalog,query,history:false,logger:{info(){},warn(){}}});t.after(()=>h.stop());
 await h.refresh();
 const [status,data]=h.read(ask({view:'coholdings'}));assert.equal(status,200);assert.equal(data.total,2);
 assert.deepEqual(data.rows.map(r=>[r.market,r.holders]),[['BURN',2],['IMM',1]]);
 const [ok,matching]=h.read(ask({view:'coholdings',other:'BURN'}));assert.equal(ok,200);
 assert.deepEqual(matching.rows.map(r=>r.address),[A,B]);
 assert.equal(h.read(ask({view:'coholdings',other:'BURN',baseline:0}))[0],409);
});
test('hourly refresh passes CHICKEN holder activity into the private exchange directory and Follow XRP without extra scans',async()=>{
 const {ASSETS,buildSnapshot}=require('../server/wallet-city-refresh');
 const pool=D,tip=101000,time=400000;
 const s={ledger_index:tip-1,edges:[],markets:Object.fromEntries(
  Object.entries(ASSETS).map(([key,[issuer,currency]])=>[key,{issuer,currency,movement_only:true,leaders:[]}]))};
 const xrp=(account,from,to)=>({ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:from},FinalFields:{Account:account,Balance:to}}});
 const issued=(account,from,to)=>({ModifiedNode:{LedgerEntryType:'RippleState',PreviousFields:{Balance:{value:from}},
  FinalFields:{LowLimit:{issuer:account},HighLimit:{issuer},Balance:{currency,value:to}}}});
 const sale={hash:hash(1),validated:true,ledger_index:tip-1,tx_json:{Account:A,TransactionType:'OfferCreate',Fee:'12',date:time-4},
  meta:{TransactionResult:'tesSUCCESS',TransactionIndex:4,AffectedNodes:[xrp(A,'8000000','8999988'),xrp(pool,'9000000','8000000'),issued(A,'30','25'),issued(pool,'500','505')]}};
 const readers=new Map();
 const query=async(method,p)=>{
  if(method==='ledger'){const n=p.ledger_index==='validated'?tip:p.ledger_index;return {validated:true,ledger_index:n,ledger:{close_time:time-(tip-n)*4,ledger_hash:hash(94)}};}
  if(method==='account_lines'){
   const found=Object.values(ASSETS).find(a=>a[0]===p.account);
   return {validated:true,ledger_index:tip,lines:[{account:A,balance:'-25',currency:found?.[1]??currency}]};
  }
  if(method==='amm_info'&&p.asset2?.issuer===issuer)return {validated:true,ledger_index:tip,amm:{account:pool}};
  if(method==='account_tx'){readers.set(p.account,(readers.get(p.account)||0)+1);return {ledger_index_min:p.ledger_index_min,ledger_index_max:p.ledger_index_max,transactions:p.account===pool?[sale]:[]};}
  throw Error('offline fixture');
 };
 const result=await buildSnapshot(s,{env:{},query,expand:async({onPayment,first})=>{
  onPayment('CHICKEN',{...e(2,A,B,'Token transfer'),unit:'TOKEN',date:time,ledger:tip});
  onPayment('CHICKEN',{...e(3,B,X),date:time,ledger:tip});
  onPayment('CHICKEN',{...e(4,A,X),date:time,ledger:tip});
  return [['CHICKEN',{...asset,pool,movement_only:true,first_ledger:first,last_ledger:tip,wallets_scanned:2,wallet_histories_complete:1},[]]];
 }});
 assert.ok(result.chicken_activity.rows.find(r=>r.address===A).roles.sell);
 assert.equal(result.chicken_activity.rows.find(r=>r.address===B).roles.received.hash,hash(2));
 assert.equal(result.chicken_activity.deposits.length,2);
 assert.equal(result.xrp_trails.find(t=>t.market==='CHICKEN').stop,'exchange');
 assert.equal(readers.get(pool),1);assert.equal(readers.get(X),undefined);assert.equal(readers.get(B),undefined);
});
