// Exercise real server restarts with the same isolated game-only DB, actual
// socket admission, canonical checked route, and no injected state or poses.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import WebSocket from 'ws';
import {sharedResidentRow} from '../client/js/citizens-core.mjs';
const port=Number(process.argv[2]||8385);assert.ok(Number.isInteger(port)&&port>1024&&port<65536);
const origin='http://127.0.0.1:'+port,delay=ms=>new Promise(r=>setTimeout(r,ms)),peers=[];
const data=()=>{const dir=mkdtempSync(join(tmpdir(),'aion-routine-restart-'));writeFileSync(join(dir,'.isolated-routine-test'),'isolated-aion-routine-restart\n');return dir;};
const off=data(),on=data();let child=null,listenLog='';
async function start(dir,enabled,routine='1'){
  listenLog='';
  child=spawn(process.execPath,['scripts/city-routine-persistence-preview-server.cjs'],{env:{...process.env,
    DATA_DIR:dir,PORT:String(port),DRY_RUN:'true',BURN_JOB_IN_SERVER:'false',XRPL_WSS:'ws://127.0.0.1:1',
    CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1',CITY_SHARED_RESIDENT:'1',CITY_SHARED_RESIDENT_ROUTINE:routine,
    CITY_SHARED_RESIDENT_ROUTINE_PERSIST:enabled?'1':'0',CITY_CIVIC_SIM:'1',NPC_SHARED_MEMORY:'1',BURN_UNIVERSE_PILOT:'1'
  },stdio:['ignore','pipe','pipe']});
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{listenLog=(listenLog+b).slice(-3000);});
  for(let i=0;i<80;i++){if(child.exitCode!==null||child.signalCode!==null)throw Error('preview process exited '+listenLog);try{if((await fetch(origin+'/health')).ok)return;}catch{}await delay(250);}
  throw Error('preview startup timeout '+listenLog);
}
async function stop(){
  if(!child)return;
  const c=child;child=null;if(c.exitCode!==null||c.signalCode!==null)return;
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>{c.kill('SIGKILL');reject(Error('preview shutdown timeout'));},5000);
    c.once('exit',()=>{clearTimeout(t);resolve();});c.kill('SIGTERM');});
}
function connect(key='xrpl'){
  const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+key),o={ws,messages:[],error:null};peers.push(o);
  ws.on('message',p=>{const m=JSON.parse(p);o.messages.push(m);if(m.residents)o.latest={m,at:Date.now()};});ws.on('error',e=>o.error=e);return o;
}
const row=(m,id)=>sharedResidentRow(m?.residents,id),send=(c,m)=>c.ws.send(JSON.stringify(m));
async function find(c,fn,ms=20000){
  const until=Date.now()+ms;while(Date.now()<until){if(c.error)throw c.error;const m=c.messages.find(fn);if(m)return m;await delay(35);}
  assert.fail('missing actual routine receipt '+JSON.stringify(c.messages.slice(-3)));
}
async function closeRoom(){
  await Promise.all(peers.splice(0).map(c=>new Promise((resolve,reject)=>{
    if(c.ws.readyState===WebSocket.CLOSED)return resolve();
    const timeout=setTimeout(()=>{c.ws.terminate();reject(Error('peer close timeout'));},5000);
    c.ws.once('close',()=>{clearTimeout(timeout);resolve();});c.ws.close();
  })));
  for(let i=0;i<40;i++){const h=await(await fetch(origin+'/health')).json();if(h.rooms===0&&h.players===0)return;await delay(50);}
  assert.fail('actual room not empty');
}
async function confront(seq,{initial=false}={}){
  const actor=connect(),w=await find(actor,m=>m.t==='w'),layoutV=w.fightLayout.v;
  const at={x:2.8,y:0,z:55.8},pose={t:'p',...at,r:0,md:'w',layoutV};send(actor,pose);
  await find(actor,m=>m.t==='s'&&m.p.some(r=>r[0]===w.id&&r[3]===at.x&&r[5]===at.z));
  send(actor,{t:'wanted',op:'street-start',origin:at,layoutV});await find(actor,m=>m.t==='wanted'&&m.id===w.id&&m.why==='street-start'&&m.active);
  send(actor,pose);await find(actor,m=>m.t==='s'&&m.wanted?.some(r=>r[0]===w.id&&r[6]===layoutV));
  let ready,lastPose=Date.now(),activatedAt=Date.now(),until=Date.now()+25000;
  while(Date.now()<until){
    const m=actor.latest?.m,d=row(m,'dex'),c=row(m,'calloway');
    if(d?.[7]==='normal'&&(!initial||(d[3]>=56.5&&d[9]===1&&d[10]==='role-preference'&&c?.[7]==='normal'&&c[1]<-7.7&&c[9]===0))&&Date.now()-actor.latest.at<400){
      // Ordinary action throttle, not a new admission bypass.
      if(Date.now()-activatedAt<650){await delay(40);continue;}ready=d;break;
    }
    if(Date.now()-lastPose>750){send(actor,pose);lastPose=Date.now();}
    await delay(40);
  }
  assert.ok(ready,'actual named resident available for ordinary action');
  send(actor,pose);send(actor,{t:'wanted',op:'resident-confront',npc:'dex',layoutV});
  await find(actor,m=>m.t==='wanted'&&m.id===w.id&&m.why==='resident-confront'&&m.active);
  const cause=await find(actor,m=>m.civic?.lastSeq===seq&&m.civic.history.some(e=>e.seq===seq&&e.kind==='resident-confront'&&e.target==='dex'));
  console.log('actual persisted causal event',JSON.stringify({seq,before:ready,history:cause.civic.history}));
  return cause.civic.history.find(e=>e.seq===seq&&e.kind==='resident-confront');
}
async function resetPeers(cause){
  const clients=[connect(),connect()],welcome=await Promise.all(clients.map(c=>find(c,m=>m.t==='w')));
  for(const w of welcome){
    assert.equal(w.civic.lastSeq,cause.seq);assert.deepEqual(w.civic.history.find(e=>e.id===cause.id),cause);
    const d=row(w,'dex'),c=row(w,'calloway');
    assert.equal(d[7],'normal');assert.equal(d[9],0);assert.equal(d[10],'recent-disturbance');assert.equal(d[11],cause.seq);
    assert.equal(d[3],54);assert.equal(d[5],0);
    assert.equal(c[7],'normal');assert.equal(c[9],1);assert.equal(c[10],'recent-disturbance');assert.equal(c[11],cause.seq);
  }
  assert.equal(row(welcome[0],'calloway')[1],-9,'canonical checked spawn, no stale position');
  const moved=await Promise.all(clients.map(c=>find(c,m=>row(m,'calloway')?.[1]>-8&&row(m,'calloway')?.[11]===cause.seq)));
  assert.deepEqual(row(moved[0],'calloway'),row(moved[1],'calloway'));
  assert.equal(row(moved[0],'dex')[3],54);
  for(const [i,c] of clients.entries())assert.ok(!c.messages.some(m=>m.t==='wanted'&&m.id===welcome[i].id&&m.active));
  console.log('same restored choice and actual movement for two passive clients',JSON.stringify({cause:cause.seq,welcome:welcome[0].residents,moved:moved[0].residents}));
}
try{
  await start(off,false);const c=connect(),w=await find(c,m=>m.t==='w');
  assert.equal(w.civic.lastSeq,0);assert.equal(row(w,'dex')[9],1);
  await closeRoom();await stop();assert.equal(existsSync(join(off,'npc-city-routines.db')),false,'persistence flag off creates no store');
  await start(off,true,'0');const legacy=connect(),lw=await find(legacy,m=>m.t==='w');assert.ok(lw.residents.every(r=>r.length===8));
  await closeRoom();await stop();assert.equal(existsSync(join(off,'npc-city-routines.db')),false,'persistence cannot open store without named routine preview');
  await start(on,true);
  for(const key of ['solana','sui']){const peer=connect(key),w=await find(peer,m=>m.t==='w');assert.equal(w.room,key);assert.equal(Object.hasOwn(w,'residents'),false);assert.equal(Object.hasOwn(w,'civic'),false);}
  await closeRoom();const observers=[connect(),connect()];await Promise.all(observers.map(c=>find(c,m=>m.t==='w')));
  const cause=await confront(1,{initial:true});
  await Promise.all(observers.map(c=>find(c,m=>row(m,'dex')?.[7]==='startled'&&row(m,'calloway')?.[7]==='observing'&&row(m,'calloway')[8]===1)));
  await closeRoom();await resetPeers(cause);await closeRoom();
  assert.ok(existsSync(join(on,'npc-city-routines.db')),'actual isolated game store created');
  // Real child process exits, a new process starts using the SAME directory.
  await stop();await start(on,true);
  await resetPeers(cause);
  const next=await confront(2);assert.equal(next.seq,2);
  await closeRoom();
  console.log('room deletion and actual process restart preserve causal decision memory; next sequence increments');
}finally{for(const c of peers)c.ws.terminate();await stop();rmSync(off,{recursive:true,force:true});rmSync(on,{recursive:true,force:true});}
