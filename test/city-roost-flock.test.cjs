'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const {applyFlockRequest,startFlockFeed,publicFlock}=require('../server/city-roost-flock');
const {MAX_FOLLOWERS,FEED_MS,FEED_COOLDOWN_MS}=require('../client/js/roost-city-flock-core.mjs');
const bird='RC'+'A'.repeat(24);
const player=acct=>({acct,md:'w',seen:true,rfGround:true});
test('unsigned guests cannot publish owned birds or feed',()=>{
 const c=player(null);
 applyFlockRequest(c,[4,bird],1000,()=>{throw Error('ownership query executed');});
 assert.equal(publicFlock(c,1000),null);assert.equal(startFlockFeed(c,1000),false);
});
test('only authenticated player ownership and finish codes are published, with hard cap',()=>{
 const c=player('owner');let reads=0;
 const read=(acct,request)=>{reads++;assert.equal(acct,'owner');assert.deepEqual(request,[MAX_FOLLOWERS,bird]);
  return Array.from({length:9},()=>({finish:'midnight',id:'private',owner:acct,name:'private'}));};
 applyFlockRequest(c,[4,bird],1000,read);
 assert.deepEqual(publicFlock(c,1100),[[1,1,1,1],0]);
 applyFlockRequest(c,[4,bird],7000,read);assert.equal(reads,1);
 applyFlockRequest(c,[999,bird],7100,read);assert.equal(publicFlock(c,7100),null);
 applyFlockRequest(c,[1,bird],12000,()=>[]);assert.equal(publicFlock(c,12000),null);
});
test('feed is bounded, foot-only, cosmetic and stops after the roster is removed',()=>{
 const c=player('owner');const read=()=>[{finish:'copper'}];
 applyFlockRequest(c,[1,bird],1000,read);
 assert.equal(startFlockFeed(c,1100),true);
 assert.deepEqual(publicFlock(c,1100),[[2],FEED_MS]);
 assert.equal(startFlockFeed(c,1101),false);
 assert.deepEqual(publicFlock(c,3500),[[2],0]);
 c.md='b';applyFlockRequest(c,[1,bird],4000,read);assert.equal(publicFlock(c,4000),null);
 assert.equal(startFlockFeed(c,1100+FEED_COOLDOWN_MS),false);
 c.md='w';assert.equal(startFlockFeed(c,1100+FEED_COOLDOWN_MS),true);
 applyFlockRequest(c,null,8700,read);assert.equal(publicFlock(c,8800),null);
});

test('a second city socket sees the verified flock, feed toss, and removal',async()=>{
 const {EventEmitter}=require('node:events'),{mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
 const dir=mkdtempSync(join(tmpdir(),'city-flock-'));
 process.env.DATA_DIR=dir;
 process.env.DRY_RUN='true';
 process.env.XRPL_WSS='ws://127.0.0.1:1';
 const {Wallet}=require('xrpl');
 const {DatabaseSync}=require('node:sqlite');
 const {openOwnership}=require('../server/chicken-arena-ownership');
 require('../server/eco').rpc=async()=>({lines:[]}); // Keep holder flair offline in this presence test.
 const {attach}=require('../server/city');
 const owner=Wallet.generate().classicAddress,foreign=Wallet.generate().classicAddress;
 const file=join(dir,'roost-owned-birds.db');
 const store=openOwnership({file,network:'mainnet',lookupValidatedTx:async()=>null});
 const db=new DatabaseSync(file);
 const rows=[[bird,owner,'midnight'],['RC'+'B'.repeat(24),owner,'copper'],['RC'+'C'.repeat(24),foreign,'ember']];
 for(const [id,acct,finish] of rows){
  db.prepare('INSERT INTO roost_orders(id,buyer,sku,account_sequence,first_ledger,last_ledger,created_at,display_until,tx_hash) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id,acct,'deluxe',1,1,100,1,100,id.padEnd(64,'D'));
  db.prepare('INSERT INTO roost_birds(id,owner,sku,finish,acquired_at) VALUES(?,?,?,?,?)').run(id,acct,'deluxe',finish,1);
 }
 const fake=()=>Object.assign(new EventEmitter(),{readyState:1,bufferedAmount:0,out:[],send(d){this.out.push(JSON.parse(d));},close(){this.emit('close');}});
 const host=fake(),watcher=fake();
 const req=new URL('http://localhost/?mode=city'),send=(ws,m)=>ws.emit('message',JSON.stringify(m));
 const snap=()=>watcher.out.findLast(m=>m.t==='s');
 const wait=async fn=>{for(let i=0;i<75;i++){const r=fn();if(r)return r;await new Promise(ok=>setTimeout(ok,20));}assert.fail('snapshot never arrived');};
 try{
  attach(host,req,{acct:owner},'127.0.0.1',store.followersFor);
  attach(watcher,req,null,'127.0.0.2',store.followersFor);
  const id=host.out.find(m=>m.t==='w').id,guest=watcher.out.find(m=>m.t==='w').id;
  const stand={t:'p',x:5,y:0,z:5,md:'w',rfg:1};
  send(watcher,{...stand,rf:[4,bird]});
  send(host,{...stand,rf:[4,rows[2][0]]});
  const s=await wait(()=>snap()?.flocks?.[id]&&snap());
  assert.deepEqual(s.flocks[id],[[1,2],0]);assert.equal(s.flocks[guest],undefined);
  assert.ok(!JSON.stringify(s.flocks).includes(owner)&&!JSON.stringify(s.flocks).includes(bird));
  send(host,{t:'rf'});
  assert.ok(await wait(()=>snap()?.flocks?.[id]?.[1]>0));
  send(host,{...stand,md:'b',b:1,rf:[4,bird]});
  await wait(()=>snap()&&!snap().flocks[id]);
  assert.deepEqual(store.followersFor(owner,[1,rows[2][0]]),[]);
  assert.deepEqual(store.followersFor(owner,[1,bird]).map(o=>o.finish),['midnight']);
 }finally{host.close();watcher.close();db.close();store.close();rmSync(dir,{recursive:true,force:true});}
});
