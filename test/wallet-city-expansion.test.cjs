'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {collectExpanded,estateEvents,flowDelta}=require('../server/wallet-city-expansion');
const {payment,MARKET_ASSETS}=require('../server/wallet-city-refresh');
const cfg=require('../server/estate-monthly-config');
const A='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',B='rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv';
const IMG={issuer:cfg.IMG_ISSUER,currency:'IMG'},RL={issuer:cfg.RLUSD_ISSUER,currency:cfg.RLUSD_HEX};
const root=(t,h='A')=>({validated:true,hash:h.repeat(64),tx_json:{Account:A,date:220000,...t},meta:{TransactionResult:'tesSUCCESS',AffectedNodes:[]}});
const line=(token,previous,after)=>({ModifiedNode:{LedgerEntryType:'RippleState',FinalFields:{LowLimit:{issuer:A},HighLimit:{issuer:token.issuer},Balance:{currency:token.currency,value:after}},PreviousFields:{Balance:{value:previous}}}});
test('Estate LP rails require verified two-asset pool and actual treasury balance changes',()=>{
 const dep=root({TransactionType:'AMMDeposit',Asset:RL,Asset2:IMG});
 dep.meta.AffectedNodes=[line(IMG,'100.000000000000001','90'),line(RL,'4','3.1')];
 assert.equal(flowDelta(dep.meta,A,[IMG.issuer,IMG.currency])<0n,true);
 const off=root({TransactionType:'AMMDeposit',Asset:RL,Asset2:{currency:'XRP'}},'B');off.meta.AffectedNodes=dep.meta.AffectedNodes;
 const pay=root({TransactionType:'Payment',Account:B,Destination:cfg.IMG_RLUSD_POOL},'C');
 pay.meta.delivered_amount={issuer:RL.issuer,currency:RL.currency,value:'123'};
 const args={rows:[dep,off,pay],treasury:A,pool:cfg.IMG_RLUSD_POOL,cutoff:218000,close:221000,payment};
 const edges=estateEvents(args);
 assert.deepEqual(edges.map(x=>[x.market,x.kind,x.amount,x.source,x.destination]),[
  ['IMG','LP deposit','10.000000000000001',A,cfg.IMG_RLUSD_POOL],['RLUSD','LP deposit','0.9',A,cfg.IMG_RLUSD_POOL]]);
 assert.equal(estateEvents({...args,pool:null}).length,0);
});
test('scope never asks for RLUSD holder lists or infers a Dragon Proof reserve',async()=>{
 const calls=[];
 const [issuer,currency]=MARKET_ASSETS.KYC;
 const transfer=root({TransactionType:'Payment',Account:issuer,Destination:B});
 transfer.meta.delivered_amount={issuer,currency,value:'3.5'};
 const entries=await collectExpanded({treasury:A,env:{},tip:{index:18,time:220000},cutoff:200000,first:17,payment,
  get:async(method,p)=>{calls.push([method,p]);return {validated:true,ledger_index:18,amm:{account:cfg.IMG_RLUSD_POOL},lines:[]};},
  holdings:async(i)=>{assert.notEqual(i,RL.issuer);return {map:new Map([[B,'20']]),complete:true};},
  wallet:async()=>({ok:true,complete:true,rows:[transfer]}),mapBounded:async(a,n,fn)=>Promise.all(a.map(fn))});
 assert.deepEqual(entries.map(x=>x[0]),['IMG','RLUSD','CHICKEN','KYC','KYC3','RED ROOSTER','BLACK','OPULENCE','DRGN','RACC','OURO','FIRE','BOP']);
 assert.deepEqual(calls.filter(x=>x[0]==='account_lines').map(x=>x[1].account),[A]);
 const [kyc,kyc3]=['KYC','KYC3'].map(key=>entries.find(x=>x[0]===key));
 assert.equal(kyc[2][0].amount,'3.5');
 assert.equal(kyc3[2].length,0);
 assert.deepEqual(calls.filter(([method,p])=>method==='amm_info'&&p.asset2?.issuer===issuer).map(([,p])=>p.asset2.currency),[currency]);
 assert.match(entries.find(x=>x[0]==='DRGN')[1].scope_label,/not yet confirmed/);
});

test('Opulence binds holder reads, XRP AMM discovery and transfer receipts to the exact issue',async()=>{
 const [issuer,currency]=MARKET_ASSETS.OPULENCE, lookalike='rBABYLoNQ7cGMaU99vePpKFFYukiNWXwej';
 const pool='rar875UMyfhSgk9ueHuKDSUTv2YUwTJQVb', seen=[];
 const row=(i,h)=>{const tx=root({TransactionType:'Payment',Account:i,Destination:B},h);tx.meta.delivered_amount={issuer:i,currency,value:'42'};return tx;};
 const entries=await collectExpanded({treasury:null,env:{},tip:{index:18,time:220000},cutoff:200000,first:17,payment,
  get:async(method,p)=>{seen.push([method,p]);return {validated:true,ledger_index:18,amm:{account:pool}};},
  holdings:async(i,c)=>{if(i!==issuer)throw Error('not needed');assert.equal(c,currency);return {map:new Map([[B,'42'],[pool,'99']]),complete:true};},
  wallet:async()=>({ok:true,complete:true,rows:[row(issuer,'D'),row(lookalike,'E')]}),mapBounded:async(a,n,fn)=>Promise.all(a.map(fn))});
 const [[name,report,edges]]=entries;
 assert.equal(name,'OPULENCE');
 assert.deepEqual([report.issuer,report.currency,report.pool],[issuer,currency,pool]);
 assert.deepEqual(report.leaders.map(x=>x.key),[B,issuer]);
 assert.match(edges[0].receipt,/D{64}$/);
 assert.equal(edges.length,1);
 assert.deepEqual(seen,[['amm_info',{asset:{currency:'XRP'},asset2:{issuer,currency},ledger_index:18}]]);
});
