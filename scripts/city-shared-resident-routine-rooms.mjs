// Local actual protocol: two passive peers see the server own both goals.
// No client-supplied NPC action, pose or memory is accepted.
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {sharedResidentRow,validSharedRoutine} from '../client/js/citizens-core.mjs';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382');
assert.equal(origin.protocol,'http:');assert.equal(origin.hostname,'127.0.0.1');
const mode=process.argv[3]||'on';assert.ok(['on','off'].includes(mode));
const delay=ms=>new Promise(r=>setTimeout(r,ms)),peers=[];
function connect(key){
  const ws=new WebSocket(origin.origin.replace(/^http/,'ws')+'/?mode=city&city='+key);
  const c={ws,messages:[],error:null};peers.push(c);
  ws.on('message',data=>{const m=JSON.parse(data);c.messages.push(m);if(m.residents)c.latest={m,at:Date.now()};});
  ws.on('error',e=>c.error=e);return c;
}
async function find(c,pred,timeout=25000){
  const until=Date.now()+timeout;while(Date.now()<until){
    if(c.error)throw c.error;
    const m=c.messages.find(pred);if(m)return m;await delay(35);
  }assert.fail('missing actual shared routine receipt '+JSON.stringify(c.messages.slice(-3)));
}
const send=(c,m)=>c.ws.send(JSON.stringify(m)),row=(m,id)=>sharedResidentRow(m?.residents,id);
try{
  for(const key of ['solana','sui']){
    const c=connect(key),w=await find(c,m=>m.t==='w');
    assert.equal(w.room,key);assert.equal(Object.hasOwn(w,'residents'),false);c.ws.close();
  }
  const peers2=[connect('xrpl'),connect('xrpl')],welcomes=await Promise.all(peers2.map(c=>find(c,m=>m.t==='w')));
  for(const w of welcomes){
    assert.equal(w.room,'xrpl');assert.deepEqual(w.residents.map(r=>r[0]),['calloway','dex']);
    assert.ok(w.residents.every(r=>mode==='on'?validSharedRoutine(r):r.length===8));
  }
  if(mode==='on'){
    const actor=connect('xrpl'),w=await find(actor,m=>m.t==='w'),layoutV=w.fightLayout.v;
    const at={x:2.8,y:0,z:55.8},pose={t:'p',...at,r:0,md:'w',layoutV};
    send(actor,pose);await find(actor,m=>m.t==='s'&&m.p.some(r=>r[0]===w.id&&r[3]===at.x&&r[5]===at.z));
    // A passive peer cannot manufacture a decision from a direct action.
    send(actor,{t:'wanted',op:'resident-confront',npc:'dex',layoutV});
    await delay(650);
    assert.ok(!actor.messages.some(m=>m.t==='wanted'&&m.active&&m.why==='resident-confront'));
    send(actor,pose);send(actor,{t:'wanted',op:'street-start',origin:at,layoutV});
    await find(actor,m=>m.t==='wanted'&&m.id===w.id&&m.active&&m.why==='street-start');
    send(actor,pose);await find(actor,m=>m.t==='s'&&m.wanted?.some(r=>r[0]===w.id&&r[6]===layoutV));
    const before=Math.max(w.civic?.lastSeq||0,...actor.messages.filter(m=>m.civic).map(m=>m.civic.lastSeq));
    let ready=null,lastPose=Date.now(),deadline=Date.now()+25000;
    while(Date.now()<deadline){
      const m=actor.latest?.m,d=row(m,'dex'),a=row(m,'calloway');
      // Real role-preferred ends guarantee the next choice differs from
      // the ordinary cold preference; keep the ordinary room pose fresh.
      if(d?.[7]==='normal'&&d[3]>=56.5&&d[9]===1&&d[10]==='role-preference'&&
        a?.[7]==='normal'&&a[1]<-7.7&&a[9]===0&&Date.now()-actor.latest.at<450){ready={d,a};break;}
      if(Date.now()-lastPose>750){send(actor,pose);lastPose=Date.now();}
      await delay(45);
    }
    assert.ok(ready,'both independent actual goals reached the preferred lane');
    send(actor,pose);send(actor,{t:'wanted',op:'resident-confront',npc:'dex',layoutV});
    await find(actor,m=>m.t==='wanted'&&m.id===w.id&&m.active&&m.why==='resident-confront');
    const cause=await find(actor,m=>m.civic?.lastSeq>before&&m.civic.history.some(e=>e.seq===m.civic.lastSeq&&e.kind==='resident-confront'&&e.target==='dex'));
    const seq=cause.civic.lastSeq;
    const observed=await Promise.all(peers2.map(c=>find(c,m=>row(m,'dex')?.[7]==='startled'&&row(m,'dex')[6]>ready.d[6]&&row(m,'calloway')?.[7]==='observing'&&row(m,'calloway')?.[8]===seq)));
    for(const id of ['dex','calloway'])assert.deepEqual(row(observed[0],id),row(observed[1],id));
    const selected=await Promise.all(peers2.map(c=>find(c,m=>row(m,'dex')?.[7]==='normal'&&row(m,'dex')[10]==='recent-disturbance'&&row(m,'dex')[6]>row(observed[0],'dex')[6])));
    assert.deepEqual(row(selected[0],'dex'),row(selected[1],'dex'));
    assert.equal(row(selected[0],'dex')[9],0);assert.equal(row(selected[0],'dex')[11],seq);
    const later=await Promise.all(peers2.map(c=>find(c,m=>row(m,'calloway')?.[7]==='normal'&&row(m,'calloway')[10]==='recent-disturbance'&&row(m,'calloway')[6]>row(observed[0],'calloway')[6])));
    assert.deepEqual(row(later[0],'calloway'),row(later[1],'calloway'));assert.equal(row(later[0],'calloway')[9],1);assert.equal(row(later[0],'calloway')[11],seq);
    const after=await Promise.all(peers2.map(c=>find(c,m=>row(m,'dex')?.[7]==='normal'&&row(m,'dex')[3]<row(observed[0],'dex')[3]-1&&row(m,'calloway')?.[7]==='normal'&&row(m,'calloway')[1]>row(observed[0],'calloway')[1]+1)));
    assert.deepEqual(row(after[0],'dex'),row(after[1],'dex'));assert.deepEqual(row(after[0],'calloway'),row(after[1],'calloway'));
    for(const [i,c] of peers2.entries()){
      assert.ok(c.messages.some(m=>m.civic?.history?.some(e=>e.seq===seq&&e.kind==='resident-confront'&&e.target==='dex')));
      assert.ok(!c.messages.some(m=>m.t==='wanted'&&m.id===welcomes[i].id&&m.active));
      assert.ok(!c.messages.some(m=>m.civic?.lastSeq>seq),'no fabricated follow-on civic event');
    }
    const newcomer=connect('xrpl'),fresh=await find(newcomer,m=>m.t==='w');assert.ok(fresh.residents.every(validSharedRoutine));
    assert.ok(fresh.civic.history.some(e=>e.seq===seq),'late join receives same room history');
    // The late join receives current (not a reset initial) actor revisions.
    for(const r of fresh.residents)assert.ok(r[6]>=row(after[0],r[0])[6]);
    console.log('shared AION actual civic cause, separate new goals and movements',JSON.stringify({seq,ready,observed:observed[0].residents,selected:selected[0].residents,later:later[0].residents,after:after[0].residents,late:fresh.residents}));
  }
  console.log('Shared resident AION routine '+mode+' verified.');
}finally{peers.forEach(c=>c.ws.close());}
