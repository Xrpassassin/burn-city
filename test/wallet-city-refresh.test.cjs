'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createRefresh,buildSnapshot,payment,enabled}=require('../server/wallet-city-refresh');
const A='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',B='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv';
const H='A'.repeat(64);
const names={
 BURN:['rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd','4255524E00000000000000000000000000000000'],
 IMM:['rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP','IMM'],
 XRPyro:['rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va','58525079726F0000000000000000000000000000'],
 FUSE:['rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt','4655534500000000000000000000000000000000']
};
const seed={markets:Object.fromEntries(Object.entries(names).map(([k,[issuer,currency]])=>[k,{issuer,currency,movement_only:true,leaders:[]}])),edges:[{market:'CHICKEN',kind:'Activation'}],ledger_index:100999};
seed.markets.CHICKEN={leaders:[{key:B,label:'historical private entry'}]};
const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B};
function fixture(delivered,add={}){
 return {validated:true,hash:H,tx_json:{TransactionType:'Payment',Account:A,Destination:B,date:400000,...add},
  meta:{TransactionResult:'tesSUCCESS',delivered_amount:delivered,AffectedNodes:[]}};
}
test('only the canonical app with exactly two validated accounts runs the refresh',()=>{
 assert.equal(enabled(env),true);
 for(const change of [{FLY_APP_NAME:'pirate'},{FLY_APP_NAME:''},{WALLET_CITY_AUTO_REFRESH:'0'},
  {WALLET_CITY_ALLOWED_ACCOUNTS:A},{WALLET_CITY_ALLOWED_ACCOUNTS:A+','+A},{WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B+',invalid'}]){
  assert.equal(enabled({...env,...change}),false);
 }
});
test('validated delivered amounts are exact and unsupported paths do not become direct movement',()=>{
 assert.equal(payment(fixture('500001',{Amount:'900000'}),names.BURN).amount,'0.500001');
 const issued={issuer:names.BURN[0],currency:names.BURN[1],value:'0.001234567890123'};
 assert.equal(payment(fixture(issued),names.BURN).amount,issued.value);
 assert.equal(payment(fixture(issued),names.IMM),null);
 assert.equal(payment(fixture('500000',{Paths:[[{currency:'USD'}]]}),names.BURN),null);
 assert.equal(payment({...fixture('500000'),validated:false},names.BURN),null);
 const automatic=fixture('1000000');automatic.meta.AffectedNodes=[{CreatedNode:{LedgerEntryType:'AccountRoot',NewFields:{Account:B}}}];
 assert.equal(payment(automatic,names.BURN).kind,'Activation');
});
function rpcForFixture({failHistory=false}={}){
 const index=101000,t=400000;
 return async(method,p)=>{
  if(method==='ledger'){const n=p.ledger_index==='validated'?index:p.ledger_index;return {validated:true,ledger_index:n,ledger:{close_time:t-(index-n)*4,ledger_hash:H}};}
  if(method==='account_lines'){const token=Object.values(names).find(x=>x[0]===p.account);return {validated:true,ledger_index:index,lines:[{account:A,currency:token[1],balance:'-23'}]};}
  if(method==='account_tx'&&!failHistory)return {ledger_index_min:p.ledger_index_min,ledger_index_max:p.ledger_index_max,transactions:p.account===A?[fixture('1230000'),fixture('1230000')]:[]};
  throw Error('fixture service unavailable');
 };
}
test('refresh uses one validated ledger range, deduplicates receipts, and keeps the other markets',async()=>{
 const fresh=await buildSnapshot(seed,{query:rpcForFixture()});
 assert.equal(fresh.ledger_index,101000);
 assert.deepEqual(fresh.markets.CHICKEN,seed.markets.CHICKEN);
 assert.ok(fresh.edges.some(e=>e.market==='CHICKEN'));
 assert.equal(fresh.edges.filter(e=>e.market==='IMM').length,1);
 assert.equal(fresh.markets.BURN.wallet_histories_complete,2);
 assert.equal(fresh.markets.FUSE.leaders[0].balance,'23');
 await assert.rejects(buildSnapshot(seed,{query:rpcForFixture({failHistory:true})}),/coverage/);
});
test('non-overlapping scheduler persists last good report privately across restarts and failures',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bc-wc-refresh-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let delay,requests=0,logs=[];
 const validNow=Date.parse('2000-01-07T00:00:00Z');
 const snapshot=await buildSnapshot(seed,{query:rpcForFixture()});
 const options={env,dir,getSeed:()=>seed,setTimer:(cb,d)=>{delay=d;return {unref(){}};},
 clearTimer:()=>{},now:()=>validNow,logger:{warn:s=>logs.push(s),info:s=>logs.push(s)}};
 const live=createRefresh({...options,run:async()=>{requests++;return snapshot;}});
 assert.equal(delay,12000);
 const a=live.refresh(),b=live.refresh();assert.equal(a,b);
 assert.equal(await a,true);assert.equal(requests,1);assert.equal(live.read(seed).ledger_index,101000);
 const file=path.join(dir,'private','wallet-city-refresh.json');
 assert.equal(fs.statSync(file).mode&0o777,0o600);live.stop();
 const offline=createRefresh({...options,run:async()=>{throw Error('private fixture marker');}});
 assert.equal(offline.read(seed).ledger_index,101000);assert.equal(await offline.refresh(),false);
 assert.equal(offline.read(seed).ledger_index,101000);
 assert.ok(logs.every(x=>!x.includes('private fixture marker')));
 offline.stop();
});
test('major swap feed identifies both directions from matched pool and wallet deltas, excludes mixed fills and LP',()=>{
 const {discoverPool,graveyard}=require('../server/wallet-city-refresh');
 const [issuer,currency]=names.BURN;
 const XRP=(who,old,next)=>({ModifiedNode:{LedgerEntryType:'AccountRoot',PreviousFields:{Balance:old},FinalFields:{Account:who,Balance:next}}});
 const token=(who,old,next)=>({ModifiedNode:{LedgerEntryType:'RippleState',PreviousFields:{Balance:{value:old}},FinalFields:{LowLimit:{issuer:who},HighLimit:{issuer},Balance:{value:next,currency}}}});
 const sample=(i,buy,kind='OfferCreate',mixed=false,end=false)=>({
  hash:String(i).repeat(64),validated:true,ledger_index:100+i,tx_json:{Account:A,TransactionType:kind,Fee:'12',date:400000},
  meta:{TransactionResult:'tesSUCCESS',TransactionIndex:i,AffectedNodes:[
   XRP(A,'8000000',buy?'6999988':'8999988'),XRP(B,'9000000',buy?'10000000':'8000000'),
   token(A,end?'5':'30',buy?'35':end?'0':'25'),token(B,'500',buy?(mixed?'494':'495'):'505'),
  ]}
 });
 const rows=[sample(1,true),sample(2,false),sample(1,true),sample(3,true,'OfferCreate',true),sample(4,false,'AMMWithdraw')];
 const result=discoverPool(rows,B,names.BURN,390000,420000);
 assert.deepEqual(result.exitSales,[]);
 const exited=discoverPool([sample(5,false,'OfferCreate',false,true)],B,names.BURN,390000,420000);
 assert.deepEqual(exited.exitSales.map(x=>[x.wallet,x.token,x.xrp,x.ledger]),[[A,'5','1',105]]);
 assert.deepEqual(result.major_swaps.map(s=>[s.side,s.token,s.xrp,s.hash[0]]),[['Buy','5','1','1'],['Sell','5','1','2']]);
});

test('sell-out requires exact positive-to-zero line and no positive balance at the pinned holdings snapshot',()=>{
 const {exhausted,asUnits}=require('../server/wallet-city-expansion');
 const {graveyard}=require('../server/wallet-city-refresh');
 const [issuer,currency]=names.BURN;
 const make=(prior,after,code=currency)=>({AffectedNodes:[{ModifiedNode:{LedgerEntryType:'RippleState',
  PreviousFields:{Balance:{value:prior}},FinalFields:{LowLimit:{issuer},HighLimit:{issuer:A},Balance:{currency:code,value:after}}}}]});
 assert.equal(exhausted(make('-10','0'),A,names.BURN,asUnits('10')),true);
 for(const meta of [make('-10','-0.00001'),make('10','0'),make(undefined,'0'),make('-10','0','USD')]){
  assert.equal(exhausted(meta,A,names.BURN,asUnits('10')),false);
 }
 const tip={index:202,time:410000},sale={wallet:A,token:'10',xrp:'2',ledger:200,index:9,hash:'A'.repeat(64),side:'Sell',drops:2000000n,fee:12n};
 assert.equal(graveyard([sale],{map:new Map(),complete:false},tip),null);
 assert.deepEqual(graveyard([sale],{map:new Map([[A,'0.01']]),complete:true},tip).wallets,[]);
 assert.equal(graveyard([sale],{map:new Map(),complete:true},tip).wallets[0].xrp,'2');
});

test('a sinkhole persists only while verified wallet history proves no subsequent token movement',()=>{
 const {remainsExited}=require('../server/wallet-city-refresh');
 const [issuer,currency]=names.BURN;
 const sale={wallet:A,ledger:199,index:1,hash:'A'.repeat(64)};
 const row=(ledger,index,before,after,hash='B'.repeat(64))=>({
  hash,validated:true,ledger_index:ledger,meta:{TransactionResult:'tesSUCCESS',TransactionIndex:index,
   AffectedNodes:[{ModifiedNode:{LedgerEntryType:'RippleState',PreviousFields:{Balance:{value:before}},
    FinalFields:{LowLimit:{issuer},HighLimit:{issuer:A},Balance:{value:after,currency}}}}]},
 });
 const exit=row(199,1,'-5','0',sale.hash),refill=row(199,2,'0','-5'),out=row(200,1,'-5','0');
 assert.ok(remainsExited(sale,{complete:true,rows:[exit]},names.BURN,201));
 assert.equal(remainsExited(sale,{complete:true,rows:[out,refill,exit]},names.BURN,201),false);
 assert.equal(remainsExited(sale,{complete:false,rows:[exit]},names.BURN,201),false);
 assert.equal(remainsExited(sale,{complete:true,rows:[]},names.BURN,250),false);
 assert.ok(remainsExited(sale,{complete:true,rows:[]},names.BURN,250,220));
 assert.equal(remainsExited(sale,{complete:true,rows:[row(230,1,'0','-5')]},names.BURN,250,220),false);
});
