'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {encodeAccountID}=require('xrpl');
const {scanHolders,createHolders,CATALOG}=require('../server/wallet-city-holders');
const wallet=i=>encodeAccountID(Buffer.alloc(20,i));
const hash='9'.repeat(64);
const tip={index:108800400,hash,time:Math.floor(Date.now()/1000)-946684800};
const [issuer,currency]=CATALOG.BURN,A=wallet(240),B=wallet(241);
const line=(account,balance,c=currency)=>({account,balance,currency:c});
const reply=(lines,extra={})=>({validated:true,ledger_index:tip.index,ledger_hash:hash,account:issuer,lines,...extra});
test('holder scan pins all pages, keeps only positive balances for this issue, and ranks exact decimals',async()=>{
 const query=async(m,p)=>{
  assert.equal(p.ledger_hash,hash);assert.equal(p.account,issuer);
  return !p.marker?reply([line(A,'-1.000000000000001'),line(wallet(1),'625'),line(wallet(2),'-3','IMG'),line(wallet(3),'0')],{marker:{page:2}}):
   reply([line(B,'-1000000000000002e-15'),line(wallet(4),'-42e-20')]);
 };
 const s=await scanHolders(CATALOG.BURN,tip,'fixture',AbortSignal.timeout(5000),{query});
 assert.deepEqual(s.rows.map(r=>[r.address,r.balance,r.rank]),[[B,'1000000000000002e-15',1],[A,'1.000000000000001',2],[wallet(4),'42e-20',3]]);
 for(const opts of [
  {query:async()=>reply([],{ledger_hash:'0'.repeat(64)})},
  {query:async()=>reply([],{marker:'repeated'})},
  {query:async()=>reply([line(A,'-5'),line(A,'-5')])},
  {maxPages:1,query:async()=>reply([],{marker:'incomplete'})},
 ])await assert.rejects(scanHolders(CATALOG.BURN,tip,'fixture',AbortSignal.timeout(5000),opts),/holder_/);
});
test('published holder directory pages and searches locally, pins pagination and retains the last complete scan',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wc-holders-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B};
 const query=async(m,p)=>m==='ledger'?{validated:true,ledger_index:tip.index,ledger:{close_time:tip.time,ledger_hash:hash}}:
  p.account===CATALOG.IMM[0]?reply([{account:wallet(6),balance:'-900',currency:'IMM'}],{account:CATALOG.IMM[0]}):p.marker?reply(Array.from({length:7},(_,i)=>line(wallet(i+51),'-'+(i+51)))):reply(Array.from({length:50},(_,i)=>line(wallet(i+1),'-'+(i+1))),{marker:'next'});
 const opts={env,dir,history:false,catalog:{BURN:CATALOG.BURN,IMM:CATALOG.IMM},logger:{info(){},warn(){}}};
 const index=createHolders({...opts,query});
 const ask=(o={},instance=index)=>instance.read(new URLSearchParams({market:'BURN',...o}));
 assert.deepEqual(ask(),[503,{error:'holder_snapshot_unavailable'}]);
 await index.refresh();assert.equal(ask()[1].total,57);
 const coverage=ask({view:'coverage'})[1];
 assert.deepEqual(coverage.markets.map(r=>[r.market,r.holders,r.ledger]),[['BURN',57,tip.index],['IMM',1,tip.index]]);
 assert.ok(!JSON.stringify(coverage).includes(wallet(6)));assert.equal(ask()[1].rows[0].address,wallet(57));
 assert.equal(ask()[1].next,true);assert.equal(ask({page:1})[1].rows.length,17);
 assert.equal(ask({q:wallet(6)})[1].rows[0].rank,52);
 assert.deepEqual(ask({view:'wallet',address:wallet(6)})[1].positions.map(x=>[x.market,x.balance,x.ledger]),[['BURN','6',tip.index],['IMM','900',tip.index]]);
 assert.equal(ask({view:'wallet',address:'bad'})[0],400);
 assert.equal(ask({ledger:tip.index-1})[0],409);assert.equal(ask({market:'../BURN'})[0],400);
 assert.equal(ask({page:'-1'})[0],400);assert.equal(ask({q:'.*'})[0],400);
 assert.equal((await fs.stat(path.join(dir,'private/holders/BURN.json'))).mode&0o777,0o600);
 index.stop();
 const offline=createHolders({...opts,query:async()=>{throw Error('RPC down');}});
 await offline.refresh();assert.equal(ask({},offline)[1].total,57);offline.stop();
});
test('Diamond Hands requires a complete 30+ day checkpoint and keeps only balances with at least 90% retained',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wc-diamond-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const env={FLY_APP_NAME:'burn-city-game',WALLET_CITY_ALLOWED_ACCOUNTS:A+','+B};
 const old={index:tip.index-675000,hash:'8'.repeat(64),time:tip.time-31*86400};
 const query=async(m,p)=>{
  if(m==='ledger'){const v=p.ledger_index==='validated'?tip:old;return {validated:true,ledger_index:v.index,ledger:{close_time:v.time,ledger_hash:v.hash}};}
  if(p.ledger_hash===old.hash)return reply([line(A,'-100'),line(B,'-100'),line(wallet(5),'-2')],{ledger_index:old.index,ledger_hash:old.hash});
  return reply([line(A,'-90'),line(B,'-89.9999'),line(wallet(2),'-250')]);
 };
 const index=createHolders({env,dir,catalog:{BURN:CATALOG.BURN},query,logger:{warn(){},info(){}}});t.after(()=>index.stop());
 const req=(o={})=>index.read(new URLSearchParams({market:'BURN',view:'diamond',...o}));
 await index.refresh();
 const [status,data]=req();assert.equal(status,200);assert.equal(data.days,31);
 assert.deepEqual(data.rows.map(r=>[r.address,r.balance,r.previous]),[[A,'90','100']]);
 assert.equal(req({baseline:old.index+1})[0],409);
});
test('fresh positive balances appear automatically only after comparable completed scans and expire after seven days',()=>{
 const {captureArrivals}=require('../server/wallet-city-holders');
 const stamp=(ledger,day,addresses)=>({ledger,as_of:new Date(Date.UTC(2026,11,day)).toISOString(),rows:addresses.map((address,i)=>({address,rank:i+1,balance:'10'}))});
 const a=captureArrivals(stamp(100,1,[A]));
 assert.equal(a.rows[0].appeared_at,undefined);
 const b=captureArrivals(stamp(200,2,[A,B]),a);
 assert.equal(b.compared_ledger,100);assert.equal(b.rows[0].appeared_at,undefined);assert.equal(b.rows[1].appeared_ledger,200);
 const c=captureArrivals(stamp(300,3,[A,B,wallet(4)]),b);
 assert.deepEqual(c.rows.map(r=>r.appeared_ledger),[undefined,200,300]);
 const d=captureArrivals(stamp(900,10,[A,B,wallet(4)]),c);
 assert.deepEqual(d.rows.map(r=>r.appeared_ledger),[undefined,undefined,300]);
});
test('holder roster stays ecosystem-first and new exact assets are opt-in without ticker matches',()=>{
 const {approvedExtras,priorityKeys,ARCHIVE,COMMUNITY,COMMUNITY_ASSETS}=require('../server/wallet-city-roster');
 const env=rows=>({WALLET_CITY_ECOSYSTEM_ASSETS:JSON.stringify(rows)});
 assert.deepEqual(priorityKeys(),['BURN','RACC','IMM','IMG','XRPyro','FUSE','DRGN','OURO','FIRE']);
 assert.deepEqual(COMMUNITY,['CHICKEN','KYC','KYC3','RED ROOSTER','BLACK','OPULENCE']);
 assert.deepEqual(ARCHIVE,['BOP','RLUSD']);
 for(const key of COMMUNITY){assert.deepEqual(CATALOG[key],COMMUNITY_ASSETS[key]);}
 assert.notEqual(CATALOG.KYC[0],CATALOG.KYC3[0]);
 assert.equal(CATALOG.KYC[1],'KYC');
 assert.equal(CATALOG.KYC3[1],'4B59433300000000000000000000000000000000');
 assert.deepEqual(CATALOG.OPULENCE,['rs5wxrBTSErywDDfPs5NY4Zorrca5QMGVd','4F70756C656E6365000000000000000000000000']);
 assert.deepEqual(approvedExtras(env([['ALIAS',...CATALOG.OPULENCE]]),CATALOG),{});
 assert.equal(Object.keys(approvedExtras(env([['EXTRA1',A,'NEW'],['EXTRA2',A,'EX2'],['EXTRA3',A,'EX3']]),CATALOG)).length,3);
 assert.deepEqual(approvedExtras(env([['KYC',A,'NEW']]),CATALOG),{});
 assert.deepEqual(approvedExtras(env([['ALT',...CATALOG.KYC3]]),CATALOG),{});
 assert.deepEqual(approvedExtras(env([['NEWTOKEN',A,'NEW']]),CATALOG),{NEWTOKEN:[A,'NEW']});
 for(const row of [['FIRE',A,'FAK'],['NEW','not_an_address','NEW'],['OTHER',...CATALOG.FIRE],['NATIVE',A,'XRP'],['ALL',A,'NEW']])
  assert.deepEqual(approvedExtras(env([row]),CATALOG),{});
});
