// Local-only protocol fixture. The city server accepts its ordinary fictional
// ground pose, opt-in and confrontation; no direct NPC event/position injection.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {writeFileSync,renameSync} from 'node:fs';
import WebSocket from 'ws';
import {sharedSocialPair} from '../client/js/citizens-core.mjs';
const ids=['resident-19','resident-123'],delay=ms=>new Promise(r=>setTimeout(r,ms));
const safeOrigin=value=>{const o=new URL(value);assert.equal(o.protocol,'http:');assert.equal(o.hostname,'127.0.0.1');assert.ok(o.port);return o.origin;};
function connect(origin){const ws=new WebSocket(safeOrigin(origin).replace(/^http/,'ws')+'/?mode=city&city=xrpl'),peer={ws,messages:[],error:null};ws.on('message',d=>{const m=JSON.parse(d);peer.messages.push(m);if(m.t==='s')peer.latest={m,at:Date.now()};});ws.on('error',e=>peer.error=e);return peer;}
async function find(peer,match,timeout=20000){
 const until=Date.now()+timeout;
 while(Date.now()<until){if(peer.error)throw peer.error;const v=peer.messages.find(match);if(v)return v;await delay(35);}
 assert.fail('missing actual decision receipt '+JSON.stringify(peer.messages.slice(-3)));
}
const send=(peer,row)=>peer.ws.send(JSON.stringify(row));
export async function createDecisionTrigger(origin){
 const actor=connect(origin);
 try{
  const w=await find(actor,m=>m.t==='w'),layoutV=w.fightLayout.v;
  const at={x:2.8,y:0,z:55.8},pose={t:'p',...at,r:0,md:'w',layoutV};
  send(actor,pose);
  await find(actor,m=>m.t==='s'&&m.p.some(r=>r[0]===w.id&&r[3]===at.x&&r[5]===at.z));
  send(actor,{t:'wanted',op:'street-start',origin:at,layoutV});
  await find(actor,m=>m.t==='wanted'&&m.id===w.id&&m.active&&m.why==='street-start');
  send(actor,pose);
  await find(actor,m=>m.t==='s'&&m.wanted?.some(r=>r[0]===w.id&&r[6]===layoutV));
  const prior=Math.max(w.civic?.lastSeq||0,...actor.messages.filter(m=>m.civic).map(m=>m.civic.lastSeq));
  // Dex's existing moving route passes behind a real plaza obstacle. Wait
  // for the naturally unobstructed part of that route, not an injected pose.
  const deadline=Date.now()+15000;
  let seen=null,lastPose=Date.now();
  while(Date.now()<deadline){
    const m=actor.latest?.m,r=m?.residents?.find(q=>q[0]==='dex');
    // Keep the ordinary ground pose current while waiting. Admission must
    // be based on the latest usable roster marker, not an earlier snapshot.
    // At the north endpoint Dex is resting or moving into the clear segment,
    // not about to walk behind the plaza obstacle between wire and input.
    if(r?.[7]==='normal'&&r[3]>=54&&r[3]<=54.8&&
       (r[5]===0||Math.cos(r[4])<0)&&m.wanted?.some(q=>q[0]===w.id&&q[6]===layoutV)&&Date.now()-actor.latest.at<450){seen=r;break;}
    if(Date.now()-lastPose>750){send(actor,pose);lastPose=Date.now();}
    await delay(80);
  }
  assert.ok(seen,'actual Dex visible on unobstructed segment');
  console.log('actual decision input admission',JSON.stringify({source:seen,roster:actor.latest.m.wanted?.find(q=>q[0]===w.id),poseAge:Date.now()-lastPose,snapshotAge:Date.now()-actor.latest.at}));
  send(actor,pose);send(actor,{t:'wanted',op:'resident-confront',npc:'dex',layoutV});
  const accepted=await find(actor,m=>m.t==='wanted'&&m.id===w.id&&m.active&&m.why==='resident-confront');
  const event=await find(actor,m=>m.t==='civic'&&m.civic.lastSeq>prior&&m.civic.history.some(e=>e.seq===m.civic.lastSeq&&e.kind==='resident-confront'&&e.target==='dex'));
  assert.equal(accepted.heat,2);
  return {actor,sourceBefore:seen,seq:event.civic.lastSeq,event:event.civic.history.find(e=>e.seq===event.civic.lastSeq),close:()=>actor.ws.close()};
 }catch(e){actor.ws.close();throw e;}
}
const same=(a,b)=>assert.deepEqual(a,b);
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const origin=safeOrigin(process.argv[2]||'http://127.0.0.1:8382'),clock=process.env.SOCIAL_CLOCK_FILE;
 assert.ok(clock?.startsWith('/tmp/'));const minute=n=>{writeFileSync(clock+'.next',String(n));renameSync(clock+'.next',clock);};
 const peers=[];let trigger;
 try{
  minute(0);peers.push(connect(origin),connect(origin));
  const welcomes=await Promise.all(peers.map(p=>find(p,m=>m.t==='w')));
  minute(1272);
  const rows=(m)=>sharedSocialPair(m.residents);
  const stable=await Promise.all(peers.map(p=>find(p,m=>rows(m)?.every(r=>r[9]==='meeting'))));
  same(rows(stable[0]),rows(stable[1]));
  trigger=await createDecisionTrigger(origin);
  const deferred=await Promise.all(peers.map(p=>find(p,m=>rows(m)?.every(r=>r[9]==='defer'&&r[10]===trigger.seq))));
  same(rows(deferred[0]),rows(deferred[1]));
  const originRows=rows(deferred[0]);
  same(originRows.map(r=>r.slice(10)),[[trigger.seq,ids[0],'nearby-disturbance'],[trigger.seq,ids[0],'partner-deferred']]);
  const away=await Promise.all(peers.map(p=>find(p,m=>rows(m)?.every(r=>r[9]==='defer'&&r[10]===trigger.seq&&r[5]===0&&r[1]===(r[0]===ids[0]?7:15)))));
  same(rows(away[0]),rows(away[1]));
  const restored=await Promise.all(peers.map(p=>find(p,m=>rows(m)?.every(r=>r[9]==='meeting'&&r[6]>rows(away[0])[1][6]))));
  same(rows(restored[0]),rows(restored[1]));
  for(const [i,p] of peers.entries()){
    const trace=p.messages.filter(m=>rows(m)?.every(r=>r[9]==='defer'&&r[10]===trigger.seq)).map(m=>rows(m));
    assert.ok(trace.length>5,'actual route progression');
    for(let k=1;k<trace.length;k++)for(let j=0;j<2;j++)assert.ok(Math.abs(trace[k][j][1]-trace[k-1][j][1])<=.8,'ordinary bounded authoritative walking');
    assert.ok(trace.every(pair=>pair[1][1]-pair[0][1]>=1.59&&pair.every(r=>r[3]===54)),'existing checked separate lanes');
    assert.ok(!p.messages.some(m=>m.t==='wanted'&&m.id===welcomes[i].id&&m.active),'passive observer never joins INFAMOUS');
  }
  console.log('actual paired decision',JSON.stringify({cause:trigger.event,sourceBefore:trigger.sourceBefore,decision:originRows,quiet:rows(away[0]),restored:rows(restored[0]),passive:true}));
 }finally{trigger?.close();peers.forEach(p=>p.ws.close());minute(0);}
}
