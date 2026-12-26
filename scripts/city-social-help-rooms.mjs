// Local-only actual server protocol: the two existing passive peers observe
// an ordinary opted-in fictional confrontation and real NPC-to-NPC recovery.
import assert from 'node:assert/strict';
import {writeFileSync,renameSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import WebSocket from 'ws';
import {sharedSocialPair,sharedResidentRow} from '../client/js/citizens-core.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382');
assert.equal(origin.protocol,'http:');assert.equal(origin.hostname,'127.0.0.1');assert.ok(origin.port);
const clock=process.env.SOCIAL_CLOCK_FILE;assert.ok(clock?.startsWith('/tmp/'));
const delay=ms=>new Promise(r=>setTimeout(r,ms)),peers=[];
const minute=n=>{writeFileSync(clock+'.next',String(n));renameSync(clock+'.next',clock);};
function connect(){const ws=new WebSocket(origin.origin.replace(/^http/,'ws')+'/?mode=city&city=xrpl'),p={ws,messages:[],error:null};peers.push(p);ws.on('message',d=>{const m=JSON.parse(d);p.messages.push(m);if(m.t==='s')p.latest={m,at:Date.now()};});ws.on('error',e=>p.error=e);return p;}
async function find(p,fn,timeout=25000){const end=Date.now()+timeout;while(Date.now()<end){if(p.error)throw p.error;const r=p.messages.find(fn);if(r)return r;await delay(35);}assert.fail('Missing actual help receipt '+JSON.stringify(p.messages.slice(-3)));}
const send=(p,m)=>p.ws.send(JSON.stringify(m)),row=(m,id)=>sharedResidentRow(m.residents,id),pair=m=>sharedSocialPair(m.residents);
async function trigger(stage){
 const a=connect(),w=await find(a,m=>m.t==='w'),layoutV=w.fightLayout.v,at={x:2.8,y:0,z:55.8},pose={t:'p',...at,r:0,md:'w',layoutV};
 send(a,pose);await find(a,m=>m.t==='s'&&m.p.some(r=>r[0]===w.id&&r[3]===at.x&&r[5]===at.z));
 send(a,{t:'wanted',op:'street-start',origin:at,layoutV});await find(a,m=>m.t==='wanted'&&m.id===w.id&&m.active&&m.why==='street-start');
 send(a,pose);await find(a,m=>m.t==='s'&&m.wanted?.some(r=>r[0]===w.id&&r[6]===layoutV));
 const prior=Math.max(w.civic?.lastSeq||0,...a.messages.filter(m=>m.civic).map(m=>m.civic.lastSeq));
 // Both people naturally enter a short, clear part of their existing lanes.
 // Do not manufacture a position, turn, incident, or new actor.
 let ready=null,lastPose=Date.now();const deadline=Date.now()+25000;
 while(Date.now()<deadline){const m=a.latest?.m,d=row(m||{},'dex'),h=row(m||{},'resident-19');
  if(d?.[7]==='normal'&&d[3]>=54&&d[3]<=55&&h?.[8]===stage&&h[1]>=7&&h[1]<=8.1&&h.length===10&&Date.now()-a.latest.at<450){ready={dex:d,morgan:h};break;}
  if(Date.now()-lastPose>750){send(a,pose);lastPose=Date.now();}
  await delay(80);
 }
 assert.ok(ready,'actual helper and distressed resident reach natural clear segment');
 console.log('actual help input admission',JSON.stringify({stage,ready,wanted:a.messages.filter(m=>m.t==='wanted').slice(-3)}));
 send(a,pose);send(a,{t:'wanted',op:'resident-confront',npc:'dex',layoutV});
 await find(a,m=>m.t==='wanted'&&m.id===w.id&&m.active&&m.why==='resident-confront');
 const civic=await find(a,m=>m.t==='civic'&&m.civic.lastSeq>prior&&m.civic.history.some(e=>e.seq===m.civic.lastSeq&&e.kind==='resident-confront'&&e.target==='dex'));
 return {a,seq:civic.civic.lastSeq,cause:civic.civic.history.find(e=>e.seq===civic.civic.lastSeq),ready};
}
async function verifyColdRest(passive){
 const event=await trigger('rest'),seq=event.seq;
 try{
  const startled=await Promise.all(passive.map(p=>find(p,m=>row(m,'dex')?.[7]==='startled'&&row(m,'dex')[6]>event.ready.dex[6])));
  assert.deepEqual(row(startled[0],'dex'),row(startled[1],'dex'));
  const recovered=await Promise.all(passive.map(p=>find(p,m=>row(m,'dex')?.[7]==='normal'&&row(m,'dex')[6]>row(startled[0],'dex')[6]&&row(m,'resident-19')?.[8]==='rest')));
  for(const [i,p] of passive.entries()){
   assert.ok(p.messages.some(m=>m.civic?.history?.some(e=>e.seq===seq&&e.kind==='resident-confront'&&e.target==='dex')));
   assert.ok(!p.messages.some(m=>row(m,'resident-19')?.[10]===seq||row(m,'dex')?.[8]===seq&&row(m,'dex')[9]==='npc-help'),'same actual rest incident before relationship learning must not generate help');
   assert.equal(row(recovered[i],'resident-19')[1],7);assert.equal(row(recovered[i],'resident-19')[9],'idle');
  }
  console.log('actual cold rest chose ordinary idle',JSON.stringify({seq,sourceBefore:event.ready,returned:recovered.map(m=>row(m,'resident-19'))}));
  return seq;
 }finally{event.a.ws.close();}
}
async function verify(passive,stage,reason){
 const event=await trigger(stage),seq=event.seq;
 try{
 const match=(m,phase)=>row(m,'resident-19')?.[9]===phase&&row(m,'resident-19')?.[10]===seq&&!!pair(m);
 const starts=await Promise.all(passive.map(p=>find(p,m=>match(m,'help-approach'))));
 assert.deepEqual(row(starts[0],'resident-19'),row(starts[1],'resident-19'));
 assert.equal(row(starts[0],'resident-19')[12],reason);
 const checked=await Promise.all(passive.map(p=>find(p,m=>match(m,'help-check')&&row(m,'dex')?.[7]==='reassured'&&row(m,'dex')?.[8]===seq&&row(m,'dex')?.[9]==='npc-help')));
 assert.deepEqual(row(checked[0],'resident-19'),row(checked[1],'resident-19'));
 assert.deepEqual(row(checked[0],'dex'),row(checked[1],'dex'));
 assert.deepEqual(row(checked[0],'dex').slice(8),[seq,'npc-help','resident-19']);
 assert.equal(row(checked[0],'resident-19')[1],5.8);
 const returned=await Promise.all(passive.map(p=>find(p,m=>row(m,'resident-19')?.length===10&&row(m,'resident-19')[6]>row(checked[0],'resident-19')[6]&&row(m,'dex')?.[7]==='normal')));
 for(const p of passive){
  const steps=p.messages.map(m=>row(m,'resident-19')).filter(r=>r?.[10]===seq);
  assert.ok(steps.length>5&&steps.some(r=>r[9]==='help-return')&&steps.some(r=>r[9]==='help-approach'&&r[5]===1));
  for(let i=1;i<steps.length;i++)assert.ok(Math.abs(steps[i][1]-steps[i-1][1])<=.6,'bounded existing pedestrian pace');
  assert.ok(steps.every(r=>r[1]>=5.8&&r[1]<=8.5&&r[3]===54));
  assert.ok(p.messages.filter(m=>m.t==='civic'&&m.civic.lastSeq>=seq).every(m=>m.civic.history.filter(e=>e.seq===seq).every(e=>e.kind==='resident-confront')),'no manufactured support event');
 }
 console.log('actual NPC help',JSON.stringify({stage,reason,cause:event.cause,sourceBefore:event.ready,helper:row(checked[0],'resident-19'),recipient:row(checked[0],'dex'),returned:returned.map(m=>row(m,'resident-19'))}));
 return seq;
 }finally{event.a.ws.close();}
}
// Prime the existing room through exactly the same genuine accepted work
// incident as the standalone protocol test. Native clients remain connected
// and observe its authoritative recovery; no memory/position is injected.
export async function primeWorkHelp(){
 try{
  minute(600);
  const passive=[connect(),connect()],welcomes=await Promise.all(passive.map(p=>find(p,m=>m.t==='w')));
  const work=await verify(passive,'work','nearby-distress');
  for(const [i,p] of passive.entries())assert.ok(!p.messages.some(m=>m.t==='wanted'&&m.id===welcomes[i].id&&m.active),'priming observers never join INFAMOUS');
  minute(0);
  return work;
 }finally{peers.splice(0).forEach(p=>p.ws.close());}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{
 minute(0);const passive=[connect(),connect()],welcomes=await Promise.all(passive.map(p=>find(p,m=>m.t==='w')));
 const cold=await verifyColdRest(passive);
 minute(600);
 const work=await verify(passive,'work','nearby-distress');assert.ok(work>cold);
 minute(0);
 const rest=await verify(passive,'rest','learned-help');assert.ok(rest>work);
 for(const [i,p] of passive.entries())assert.ok(!p.messages.some(m=>m.t==='wanted'&&m.id===welcomes[i].id&&m.active),'passive observers never join INFAMOUS');
 console.log('actual successful work help changed next rest decision; same two passive room clients');
}finally{peers.forEach(p=>p.ws.close());minute(0);}
