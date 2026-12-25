'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {makeResidents,checkedRoute,ROUTES}=require('./city-residents');
test('both actual preview corridors and footprints are clear',()=>{for(const route of ROUTES)assert.equal(checkedRoute({route}),true,route.id);});
test('room shared revisions, bounded route, idle and no duplicate dirty snapshots',()=>{
  let marked=0,v=1,valid=true;
  const a=makeResidents(()=>marked++,{now:1000,view:()=>({v}),map:()=>valid,blocked:()=>false});
  const start=a.snapshot()[0];assert.deepEqual(start.slice(0,4),['calloway',-9,0,54]);
  a.tick(1000);assert.equal(marked,1);
  a.tick(2875);assert.equal(a.snapshot()[0][1],-7.5);assert.ok(a.snapshot()[0][6]>start[6]);
  a.tick(4750);assert.equal(a.snapshot()[0][1],-6);assert.equal(a.snapshot()[0][5],0);
  const calloway=a.snapshot()[0],dex=a.snapshot()[1],n=marked;
  a.tick(5000);assert.deepEqual(a.snapshot()[0],calloway);assert.ok(a.snapshot()[1][6]>dex[6]);assert.equal(marked,n+1,'one shared dirty notification even when one actor changes');
  a.tick(5350);const rested=marked;a.tick(5500);assert.equal(marked,rested,'both resting produces no duplicate dirty snapshot');
  a.tick(8000);assert.ok(a.snapshot()[0][1]<-6);assert.equal(a.snapshot()[0][5],1);
  const copy=a.snapshot();copy[0][1]=999;assert.notEqual(a.snapshot()[0][1],999);
  valid=false;v++;a.tick(8100);assert.deepEqual(a.snapshot(),[]);
  const bad=marked;a.tick(8101);assert.equal(marked,bad);
  valid=true;v++;a.tick(8200);assert.equal(a.snapshot()[0][0],'calloway');
});
test('blocked or unmapped corridor fails closed',()=>{
  assert.equal(checkedRoute({map:()=>false,blocked:()=>false}),false);
  assert.equal(checkedRoute({map:()=>true,blocked:()=>true}),false);
});
test('shared confrontation validates the actual current resident, freezes only its route, then recovers continuously',()=>{
  let v=1,valid=true,wall=false;
  const a=makeResidents(()=>{}, {now:1000,view:()=>({v}),map:()=>valid,blocked:()=>wall});
  a.tick(2875);const before=a.snapshot()[0];assert.equal(before[1],-7.5);
  const near={x:-7.5,y:0,z:55.2};
  assert.equal(a.confront('fake',near,2875),false);
  assert.equal(a.confront('calloway',{x:90,y:0,z:55.2},2875),false);
  assert.equal(a.confront('calloway',{...near,y:2},2875),false);
  wall=true;assert.equal(a.confront('calloway',near,2875),false);wall=false;
  assert.equal(a.confront('calloway',near,2875),true);
  const hit=a.snapshot()[0];assert.equal(hit[7],'startled');assert.equal(hit[1],before[1]);assert.equal(hit[5],0);assert.equal(hit[4],0);assert.ok(hit[6]>before[6]);
  assert.equal(a.confront('calloway',near,3200),false);
  a.tick(6374);assert.deepEqual(a.snapshot()[0],hit);
  a.tick(6375);const recovery=a.snapshot()[0];assert.equal(recovery[7],'normal');assert.equal(recovery[1],before[1]);assert.equal(recovery[5],1);
  a.tick(6875);assert.ok(a.snapshot()[0][1]>recovery[1]);assert.ok(a.snapshot()[0][1]-recovery[1]<.5);
  valid=false;v++;assert.equal(a.confront('calloway',near,7000),false);assert.deepEqual(a.snapshot(),[]);
});

test('Dex uses separate mapped trail and reaction state, unknown IDs never act',()=>{
  let v=1,hideDex=false;
  const a=makeResidents(()=>{}, {now:1000,view:()=>({v}),map:pos=>!hideDex||pos.x<0,blocked:()=>false});
  const row=id=>a.snapshot().find(r=>r[0]===id);
  assert.deepEqual(a.snapshot().map(r=>r[0]),['calloway','dex']);
  assert.deepEqual(row('dex').slice(0,4),['dex',4,0,54]);
  a.tick(3100);const beforeDex=row('dex'),beforeCall=row('calloway');
  assert.equal(beforeDex[1],4);assert.equal(beforeDex[3],55.8);
  const near={x:2.8,y:0,z:55.8};
  assert.equal(a.confront('unknown',near,3100),false);
  assert.equal(a.confront('calloway',near,3100),false);
  assert.equal(a.confront('dex',{...near,y:3},3100),false);
  assert.equal(a.confront('dex',near,3100),true);
  const startled=row('dex');
  assert.equal(startled[7],'startled');assert.equal(startled[5],0);
  assert.deepEqual(startled.slice(1,4),beforeDex.slice(1,4));
  assert.deepEqual(row('calloway'),beforeCall,'other named resident does not react');
  a.tick(3600);assert.deepEqual(row('dex'),startled);assert.ok(row('calloway')[6]>beforeCall[6]);
  a.tick(6600);assert.equal(row('dex')[7],'normal');assert.equal(row('dex')[3],beforeDex[3]);
  a.tick(7100);assert.ok(row('dex')[3]>beforeDex[3]);assert.ok(row('dex')[3]-beforeDex[3]<.5);
  hideDex=true;v++;a.tick(7200);assert.ok(row('calloway'));assert.equal(row('dex'),undefined);
  assert.equal(a.confront('dex',near,7210),false);
  hideDex=false;v++;a.tick(7300);assert.ok(row('dex'));
  assert.equal(a.snapshot().length,2);
});

test('optional named municipal officer stays on own checked beat, only acknowledges accepted nearby shared resident event and resumes',()=>{
  const {OFFICER_ROUTE}=require('./city-residents');
  assert.equal(checkedRoute({route:OFFICER_ROUTE}),true);
  assert.ok(ROUTES.every(r=>r.z0<OFFICER_ROUTE.z0&&r.z1<OFFICER_ROUTE.z0),'separate route, not overlapping shared residents');
  let v=1,wall=false,valid=true;
  const a=makeResidents(()=>{}, {now:1000,view:()=>({v}),map:()=>valid,blocked:(from,to)=>wall&&from.z===59&&to.z!==59,officer:true});
  const row=id=>a.snapshot().find(r=>r[0]===id),id=OFFICER_ROUTE.id;
  assert.equal(a.snapshot().length,3);assert.equal(makeResidents(()=>{}, {now:1000}).snapshot().length,2);
  a.tick(2000); const before=row(id),call=row('calloway'),pos={x:call[1],y:0,z:55.2};
  assert.equal(before[7],'normal');assert.equal(before[5],1);
  assert.equal(a.confront(id,{x:before[1],y:0,z:59},2000),false,'officer is not a confrontation target');
  assert.equal(a.confront('calloway',{...pos,x:100},2000),false);assert.deepEqual(row(id),before);
  assert.equal(a.confront('calloway',pos,2000),true);
  const ack=row(id);assert.equal(ack[7],'acknowledging');assert.equal(ack[5],0);assert.deepEqual(ack.slice(1,4),before.slice(1,4));assert.equal(ack[4],Math.atan2(call[1]-ack[1],call[3]-ack[3]));assert.ok(ack[6]>before[6]);
  a.tick(3000);const dex=row('dex');assert.equal(a.confront('dex',{x:dex[1]-1,y:0,z:dex[3]},3000),true);assert.deepEqual(row(id),ack,'second incident does not retarget or extend duty');
  a.tick(5499);assert.deepEqual(row(id),ack);
  a.tick(5500);const resumed=row(id);assert.equal(resumed[7],'normal');assert.equal(resumed[5],1);assert.deepEqual(resumed.slice(1,4),ack.slice(1,4));
  a.tick(6000);assert.ok(row(id)[1]>resumed[1]&&row(id)[1]-resumed[1]<=.5);
  wall=true;const c=row('calloway');assert.equal(a.confront('calloway',{x:c[1],y:0,z:c[3]+1},6000),true);assert.equal(row(id)[7],'normal','blocked officer line is not acknowledged');
  valid=false;v++;a.tick(6100);assert.deepEqual(a.snapshot(),[],'invalid layout hides all authoritative rows');
});

test('optional paired residents publish one canonical authoritative meeting, separate lanes and normal work recovery',()=>{
  const ids=['resident-19','resident-123'];
  const start=Date.UTC(2026,11,25,7); // midnight Arizona; both take rest on the plaza lanes.
  let v=1,blocked=false,marked=0;
  const a=makeResidents(()=>marked++,{now:start,view:()=>({v}),map:()=>true,blocked:(from,to)=>blocked&&from.x>=11, social:true});
  const rows=()=>a.snapshot().filter(r=>ids.includes(r[0]));
  assert.equal(a.social,true);
  assert.deepEqual(rows().map(r=>[r[0],r[1],r[3],r[8],r[9]]),[['resident-19',7,54,'rest','idle'],['resident-123',15,54,'rest','idle']]);
  assert.equal(a.confront(ids[0],{x:7,y:0,z:54},start),false,'no combat action added');
  assert.equal(makeResidents(()=>{},{now:start}).social,false);
  assert.deepEqual(makeResidents(()=>{},{now:start}).snapshot().map(r=>r[0]),['calloway','dex']);
  let t=Date.UTC(2026,11,26,4,12); // 21:12 Arizona, exact existing schedule overlap.
  let prev=rows();
  for(let i=0;i<=20;i++){
    a.tick(t+i*250);const pair=rows();
    assert.ok(pair[1][1]-pair[0][1]>=1.59);
    for(let j=0;j<2;j++)assert.ok(Math.abs(pair[j][1]-prev[j][1])<=.8,'checked bounded movement, including room clock gap');
    prev=pair;
  }
  assert.deepEqual(rows().map(r=>[r[0],r[1],r[3],r[4],r[5],r[7],r[8],r[9]]),[
    ['resident-19',10,54,Math.PI/2,0,'normal','social','meeting'],
    ['resident-123',11.6,54,-Math.PI/2,0,'normal','social','meeting']
  ]);
  const hold=rows();a.tick(t+5500);assert.deepEqual(rows(),hold,'held meeting does not invent revisions');
  const work=Date.UTC(2026,11,26,17); // 10:00 Arizona, both canonical work schedules.
  a.tick(work);assert.ok(rows().every(r=>r[8]==='work'&&r[9]!=='meeting'));
  for(let i=1;i<=20;i++)a.tick(work+i*250);
  assert.ok(rows().some((r,i)=>r[1]!==hold[i][1]));
  assert.equal(a.confront(ids[1],{x:rows()[1][1],y:0,z:54},work+5000),false);
  blocked=true;v++;const before=marked;a.tick(work+5250);
  assert.deepEqual(rows(),[],'blocked Rowan lane removes both authoritative actors');
  assert.ok(a.snapshot().some(r=>r[0]==='calloway'));
  assert.ok(marked>before);assert.equal(a.social,true,'capability retained during pair absence');
  blocked=false;v++;a.tick(work+5500);assert.equal(rows().length,2);
  assert.ok(rows()[1][1]-rows()[0][1]>=1.59);
});

test('civic witness stays on actual checked route, observes one accepted event then resumes without a jump',()=>{
  const {OBSERVE_MS}=require('./city-residents');
  const {cityBlocked}=require('./city-blockers');
  // Every pair of positions on both actual routes remains within the witness
  // radius, mapped, with an open plaza sightline. No new route is authored.
  for(let x=-9;x<=-6;x+=.25)for(let z=54;z<=57.5;z+=.25){
    assert.ok(Math.hypot(4-x,z-54)<16);
    assert.equal(cityBlocked({x,y:0,z:54},{x:4,y:0,z}),false);
  }
  const a=makeResidents(()=>{}, {now:1000});
  const row=id=>a.snapshot().find(r=>r[0]===id),pos=r=>({x:r[1],y:0,z:r[3]});
  a.tick(3100);const before=row('calloway'),target=row('dex');
  assert.equal(a.observeIncident('dex',1,3100),false,'no accepted incident');
  assert.equal(a.confront('dex',pos(target),3100),true);
  assert.equal(a.observeIncident('dex',0,3100),false,'no actual sequence');
  assert.equal(a.observeIncident('dex',14,3100),true);
  const witness=row('calloway');
  assert.deepEqual(witness.slice(1,4),before.slice(1,4));
  assert.equal(witness[4],Math.atan2(target[1]-witness[1],target[3]-witness[3]));
  assert.deepEqual(witness.slice(7),['observing',14]);assert.equal(witness[5],0);
  assert.equal(a.snapshot().length,2);assert.equal(a.observeIncident('dex',14,3100),false);
  a.tick(3100+OBSERVE_MS-1);assert.deepEqual(row('calloway'),witness);
  a.tick(3100+OBSERVE_MS);const resume=row('calloway');assert.equal(resume[7],'normal');
  assert.deepEqual(resume.slice(1,4),witness.slice(1,4));assert.equal(resume[5],1);
  a.tick(3100+OBSERVE_MS+500);assert.ok(row('calloway')[1]>resume[1]&&row('calloway')[1]-resume[1]<=.5);
  assert.equal(row('calloway').length,8,'cause cleared after observation');
});

test('witness observation neither retargets nor blocks a real direct confrontation; obstructed view fails closed',()=>{
  let wall=false;const a=makeResidents(()=>{}, {now:1000,view:()=>({v:1}),map:()=>true,blocked:(from,to)=>wall&&Math.abs(from.x-to.x)>9});
  const row=id=>a.snapshot().find(r=>r[0]===id),pos=r=>({x:r[1],y:0,z:r[3]});
  a.tick(2000);wall=true;assert.equal(a.confront('dex',pos(row('dex')),2000),true);
  assert.equal(a.observeIncident('dex',1,2000),false,'blocked line prevents witness response');
  assert.equal(row('calloway')[7],'normal');wall=false;
  a.tick(6000);assert.equal(a.confront('dex',pos(row('dex')),6000),true);
  assert.equal(a.observeIncident('dex',2,6000),true);const witness=row('calloway');
  a.tick(6900);assert.equal(a.confront('calloway',pos(witness),6900),true,'normal action supersedes watching');
  const startled=row('calloway');assert.equal(startled[7],'startled');assert.deepEqual(startled.slice(1,4),witness.slice(1,4));
  assert.equal(a.observeIncident('calloway',3,6900),false,'already-startled source is never re-routed');
  a.tick(10400);assert.deepEqual(row('calloway').slice(1,4),witness.slice(1,4));
});
