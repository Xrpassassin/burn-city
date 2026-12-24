'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),{EventEmitter}=require('node:events');
const Module=require('node:module'),{DatabaseSync}=require('node:sqlite'),{setTimeout:sleep}=require('node:timers/promises');
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE profiles(acct TEXT PRIMARY KEY,name TEXT,last_seen INTEGER,created INTEGER,banned INTEGER DEFAULT 0); CREATE TABLE chat(id INTEGER PRIMARY KEY,channel TEXT,acct TEXT,body TEXT,created INTEGER,hidden INTEGER DEFAULT 0)');
const stub={
 './fish':{BOATS:[]}, './payments':{}, './jetpack':{ownsCity:()=>false,allowsFreeCity:acct=>acct!=='rpUaH8G4H1o1np8YBDHZMHGYJwyoR6EgST'},
 './social':{db,clean:(s,max)=>String(s||'').slice(0,max)},
 './nft':{charFor:()=>null}, './scam':{muted:()=>false,scrub:text=>({text,reasons:[]})}, './hate':{muted:()=>false,hit:()=>false},
 './flair':{init(){},isOg:()=>false,tier:()=>0}, './eco':{data:()=>null}
};
const original=Module._load;
let City;
try{
 Module._load=function(request,parent,isMain){
  if(parent?.filename.endsWith('/server/city.js')&&Object.hasOwn(stub,request))return stub[request];
  return original.call(this,request,parent,isMain);
 };
 City=require('../server/city');
}finally{Module._load=original;}
const good={landingCities:['solana','sui']};
class Socket extends EventEmitter {
 readyState=1;bufferedAmount=0; inbox=[];
 send(raw){this.inbox.push(JSON.parse(raw));}
 write(m){this.emit('message',JSON.stringify(m));}
 close(){this.readyState=3;this.emit('close');}
}
function open(room,ip,acct,routes=good){
 const ws=new Socket();
 City.attach(ws,new URL('https://fixture.test/?mode=city&city='+room),acct?{acct}:null,ip,routes);
 return ws;
}
test('separate presence and chat via the real room handler, then release all room objects',async()=>{
 const other='rGF1o7dsC776Hov8qKkPCN1wkVh18sz5bf';
 const earth=open('xrpl','earth'), sol=open('solana','sol',other), solPeer=open('solana','solPeer'), sui=open('sui','sui');
 assert.deepEqual([earth,sol,solPeer,sui].map(s=>s.inbox.find(m=>m.t==='w').room),['xrpl','solana','solana','sui']);
 sol.write({t:'p',x:128,y:1,z:8});
 sol.write({t:'c',b:'Solara test hello'});
 await sleep(420);
 assert.ok(solPeer.inbox.some(m=>m.t==='s'&&m.p.some(row=>row[3]===128)));
 assert.ok(solPeer.inbox.some(m=>m.t==='c'&&m.b==='Solara test hello'));
 for(const s of [earth,sui]){
  assert.ok(!s.inbox.some(m=>m.t==='s'&&m.p.some(row=>row[3]===128)));
  assert.ok(!s.inbox.some(m=>m.t==='c'));
 }
 const rejoined=open('solana','rejoined'), denied=open('sui','not-enabled',null,{landingCities:[]});
 assert.ok(rejoined.inbox.find(m=>m.t==='w').msgs.some(m=>m.b==='Solara test hello'));
 assert.equal(denied.inbox.find(m=>m.t==='w').room,'xrpl');
 assert.deepEqual(denied.inbox.find(m=>m.t==='w').msgs,[]);
 for(const s of [earth,sol,solPeer,sui,rejoined,denied])s.close();
 assert.equal(City.count(),0);assert.equal(City.roomCount(),0);
});
test('repeated city switches remain bounded after warmup',()=>{
 const travel=(n)=>{
  for(let i=0;i<n;i++){
   for(const room of ['xrpl','solana','sui']){
    const s=open(room,'fixture');s.write({t:'p',x:4,y:1,z:8});s.close();
   }
  }
 };
 travel(100);global.gc?.();const before=process.memoryUsage();
 travel(1000);global.gc?.();const after=process.memoryUsage();
 assert.equal(City.count(),0);assert.equal(City.roomCount(),0);
 if(global.gc)assert.ok(after.heapUsed-before.heapUsed<4*1024*1024,'server heap grew after disconnects');
 console.log('3000 city sessions:',JSON.stringify({heapDelta:after.heapUsed-before.heapUsed,rssDelta:after.rss-before.rss,rooms:City.roomCount()}));
});
