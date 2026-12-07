'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildTrails,EXCHANGES}=require('../server/wallet-city-trails');
const A='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',B='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv',
 C='rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY',D='rrrrrrrrrrrrrrrrrrrrBZbvji',X=Object.keys(EXCHANGES)[0];
const hash=n=>n.toString(16).toUpperCase().padStart(64,'0');
const at='2026-12-07T00:00:00Z';
const pay=(from,to,n,ledger,index,more={})=>({from,to,hash:hash(n),ledger,index,at,kind:'XRP transfer',unit:'XRP',amount:'1.000001',...more});
const sale={wallet:A,xrp:'12.2',token:'100',hash:hash(1),side:'Sell',ledger:101,index:8,at};
const market={pool:D,swap_scope:{pool:D,first_ledger:100,last_ledger:110},major_swaps:[sale]};
const build=(payments,markets={BURN:market})=>buildTrails({markets,payments,first:100,last:110});

test('follows exact ledger order, verifies direction, and stops before shared-exchange outflows',async()=>{
 const payments=[
    pay(X,D,9,109,1),pay(A,X,8,104,4),pay(A,C,7,101,7),
    pay(B,C,6,101,9),pay(B,X,4,102,4,{kind:'Activation'}),
    pay(A,B,2,101,9),pay(A,B,2,101,9),pay(B,C,5,102,3,{unit:'TOKEN'}),
 ];
 const [trail]=build(payments);
 assert.equal(trail.stop,'exchange');
 assert.deepEqual(trail.hops.map(h=>h.hash),[hash(2),hash(4)]);
 const {trailEdges}=await import('../client/js/wallet-city-trails.mjs');
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const edges=trailEdges({...trail,hops:[...trail.hops,pay(X,C,9,109,1)]},EXCHANGES);
 assert.equal(edges.length,3);
 assert.deepEqual(edges.map(e=>[e.source,e.destination,e.unit]),[[D,A,'XRP'],[A,B,'XRP'],[B,X,'XRP']]);
 const graph=cityGraph({markets:{BURN:{leaders:[{key:D,role:'Pool'}]}},edges,exchanges:EXCHANGES},{focus:'BURN'});
 assert.equal(graph.wallets.get(X).role,'service');
 assert.equal(graph.wallets.get(D).role,'pool');
 assert.deepEqual(graph.routes.map(r=>[r.kind,r.trailStep]),[['saleXrp',0],['xrp',1],['activation',2]]);
 assert.deepEqual(graph.routes.map(r=>r.receipt.slice(-64)),[hash(1),hash(2),hash(4)]);
});
test('no capture is not zero, malformed/old rows do not become a trail, and loops terminate',()=>{
 const bogus=[pay(A,B,2,99,4),pay(A,C,3,110,null),pay(A,C,4,111,1),pay(A,C,5,109,1,{unit:'BURN'}),pay(A,C,6,104,1,{amount:'0'})];
 const [only]=build(bogus);assert.equal(only.stop,'sample');assert.deepEqual(only.hops,[]);
 assert.deepEqual(build(bogus,{BURN:{...market,swap_scope:{...market.swap_scope,last_ledger:109}}}),[]);
 const [loop]=build([pay(A,B,2,101,11),pay(B,A,3,104,2),pay(A,X,4,105,1)]);
 assert.equal(loop.stop,'loop');assert.equal(loop.hops.length,2);
 const [pool]=build([pay(A,D,2,102,0),pay(D,B,3,104,2)]);
 assert.equal(pool.stop,'pool');assert.equal(pool.hops.length,1);
});
test('caps the path at three transfers and preserves priority market coverage',()=>{
 const E='rrrrrrrrrrrrrrrrrprq1kK5y8';
 const sets={FUSE:market,IMM:market,BURN:market};
 const list=build([pay(A,B,2,102,0),pay(B,C,3,102,1),pay(C,E,4,102,2),pay(E,X,5,102,3)],sets);
 assert.deepEqual(list.map(r=>r.market),['BURN','IMM','FUSE']);
 assert.ok(list.every(r=>r.hops.length===3&&r.stop==='limit'));
});
test('trails are included only after the normal private access check',()=>{
 const {createWalletCity}=require('../server/wallet-city');
 const [trail]=build([pay(A,X,2,105,0)]);
 const report={markets:{BURN:{leaders:[]}},edges:[],xrp_trails:[trail]};
 const env={WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B,WALLET_CITY_REPORT_B64:Buffer.from(JSON.stringify(report)).toString('base64')};
 const handle=createWalletCity({dir:'/nonexistent/wc-fixture',env,verifyToken:(key)=>({acct:key.startsWith('ok.')?A:C}),
   holders:{markets:()=>[],read:()=>[503,{}]}});
 const serve=(route,token)=>{
  let found;
  const req={method:'GET',headers:token?{authorization:'Bearer '+token+'.'+'X'.repeat(43)}:{}};
  assert.equal(handle(req,{},new URL('https://localhost'+route),(res,status,body)=>found={status,body}),true);
  return found;
 };
 assert.deepEqual(serve('/api/wallet-city/report'),{status:401,body:{error:'sign_in_required'}});
 assert.deepEqual(serve('/api/wallet-city/report','bad'),{status:403,body:{error:'not_approved'}});
 assert.deepEqual(serve('/api/wallet-city/access','ok'),{status:200,body:{allowed:true}});
 assert.deepEqual(serve('/api/wallet-city/report','ok'),{status:200,body:{...report,exchanges:EXCHANGES}});
});
test('hourly refresh collects a sale trail through validated preexisting reads and drops stale trails',async()=>{
 const {ASSETS,buildSnapshot}=require('../server/wallet-city-refresh');
 const tip=101000,time=400000,[issuer,currency]=ASSETS.BURN;
 const snapshot={ledger_index:100999,edges:[],xrp_trails:[{stale:true}],markets:Object.fromEntries(
  Object.entries(ASSETS).map(([key,[issuer,currency]])=>[key,{issuer,currency,leaders:[],movement_only:true,...(key==='BURN'&&{pool:B})}]))};
 const xrp=(account,from,to)=>({ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:from},FinalFields:{Account:account,Balance:to}}});
 const token=(account,from,to)=>({ModifiedNode:{LedgerEntryType:'RippleState',PreviousFields:{Balance:{value:from}},FinalFields:{LowLimit:{issuer:account},HighLimit:{issuer},Balance:{currency,value:to}}}});
 const swap={hash:hash(1),validated:true,ledger_index:tip-1,tx_json:{Account:A,TransactionType:'OfferCreate',Fee:'12',date:time-4},
  meta:{TransactionResult:'tesSUCCESS',TransactionIndex:4,AffectedNodes:[
   xrp(A,'8000000','8999988'),xrp(B,'9000000','8000000'),token(A,'30','25'),token(B,'500','505')]}};
 const sent={hash:hash(2),validated:true,ledger_index:tip,tx_json:{Account:A,Destination:X,TransactionType:'Payment',date:time,DestinationTag:118},
  meta:{TransactionResult:'tesSUCCESS',TransactionIndex:1,delivered_amount:'100001',AffectedNodes:[]}};
 const reads=new Set();
 const query=async(method,p)=>{
   if(method==='ledger'){const n=p.ledger_index==='validated'?tip:p.ledger_index;return {validated:true,ledger_index:n,ledger:{close_time:time-(tip-n)*4,ledger_hash:hash(99)}};}
   if(method==='account_lines'){const asset=Object.values(ASSETS).find(a=>a[0]===p.account);return {validated:true,ledger_index:tip,lines:[{account:A,currency:asset[1],balance:'-25'}]};}
   if(method==='account_tx'){reads.add(p.account); return {ledger_index_min:p.ledger_index_min,ledger_index_max:p.ledger_index_max,transactions:p.account===B?[swap]:p.account===A?[sent]:[]};}
   throw Error('unsupported fixture method');
 };
 const r=await buildSnapshot(snapshot,{query,expand:async()=>[],env:{}});
 assert.equal(r.xrp_trails.length,1);
 assert.equal(r.xrp_trails[0].stop,'exchange');
 assert.equal(r.xrp_trails[0].hops[0].amount,'0.100001');
 assert.equal(r.xrp_trails[0].hops[0].tag,undefined);
 assert.equal(reads.has(X),false);
});
