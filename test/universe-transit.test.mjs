import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STATION,railPoint,canBoard} from '../client/js/universe-transit-core.mjs';
import {DESTINATIONS,destination,STARLINE_WALLET,WALLET_CITY} from '../client/js/starline-destinations.mjs';
import {BODIES} from '../client/js/space-roam-core.mjs';
import {landingBodies} from '../client/js/universe-flight.mjs';
import {MOUTH} from '../client/undercroft/dawnmere-gen.mjs';
import {applyArrival,boardRows,buttonPlaces,planetPosition,planOf,resolveWorlds} from '../client/js/starline-travel-core.mjs';
import {BAYS,bayLocal,claimBay,flightOffset,starlineEvent} from '../client/js/starline-pods-core.mjs';
test('rail carries a personal pod up and back to a station',()=>{
 const s=railPoint(0), mid=railPoint(.5), e=railPoint(1);
 assert.ok(mid.y>s.y+25);
 assert.deepEqual([s.x,s.z],[STATION.x,STATION.z]);
 assert.ok(Math.hypot(s.x-e.x,s.z-e.z)<1e-6);
});
test('boarding is on foot, near the station, and unavailable in a conflicting experience',()=>{
 const x={mode:'explore',player:STATION,blocked:false,riding:false};
 assert.equal(canBoard(x),true);
 for(const o of [{mode:'fly'},{blocked:true},{riding:true},{player:{x:0,z:0}}])assert.equal(canBoard({...x,...o}),false);
});
test('every Starline world uses a solar-system body and a real entry',()=>{
 // Wallet City pod stop is off for now (?starlinewallet=1 re-enables it).
 const ids=['burn-city','solana','sui','ethereum','base','meme-planet','ithren','space'];
 assert.equal(STARLINE_WALLET,false);
 assert.deepEqual(DESTINATIONS.map(d=>d.id),ids);
 for(const d of DESTINATIONS){
  assert.equal(typeof d.name,'string');
  assert.ok(planetPosition(d.planet), d.id+' planet');
  assert.ok(d.spawn&&Number.isFinite(d.spawn.x)&&Number.isFinite(d.spawn.z), d.id+' spawn');
  const plan=planOf({...d,label:d.name});
  assert.equal(plan.ok,true,d.id);
 }
 assert.equal(destination('ithren').spawn.z,MOUTH.z);
 assert.equal(destination('ithren').spawn.x,MOUTH.x);
 const worlds=resolveWorlds();
 assert.equal(worlds.length,DESTINATIONS.length);
 assert.ok(worlds.every(w=>BODIES.some(b=>b.id===w.planet)||landingBodies.some(b=>b.id===w.planet)));
 assert.equal(resolveWorlds([{id:'later',name:'Later City',planet:'not-a-body',entry:'href',href:'/?city=later',spawn:{x:1,z:2}}]).length,0);
 const buttons=buttonPlaces([{id:'solana',label:'Sol City',planet:'Solara',symbol:'SOL'}],worlds);
 assert.equal(buttons.filter(b=>b.label==='Sol City').length,1);
 assert.equal(buttons.some(b=>b.label==='Meme Planet'),true);
 assert.equal(buttons.some(b=>b.label==='BURN City'),false);
 assert.equal(planOf({id:'avalanche',name:'Avalanche City',entry:'href',href:'/?city=avalanche',label:'Avalanche City'}).kind,'navigate');
 const rows=boardRows(worlds,[{id:'solana',label:'Sol City',planet:'Solara',symbol:'SOL'}]);
 assert.equal(rows[0].gate,'SOL');
 assert.equal(rows[0].next,undefined);
 // ?starlinepods=0 keeps the old timetable board (universe-transit-classic.mjs).
 assert.match(boardRows(worlds,[{id:'solana',label:'Sol City',planet:'Solara',symbol:'SOL'}],{timetable:true})[0].next,/^\+\d+m$/);
 assert.match(readFileSync(new URL('../client/js/app.js',import.meta.url),'utf8'),/starlinepods'\)==='0'\?'\.\/universe-transit-classic\.mjs'/);
 assert.ok(rows.some(r=>r.name==='Ithren'&&r.place==='Dawnmere Vale'));
});
test('Chain cities reuse their dedicated public pilot landing bodies',()=>{
 const worlds=resolveWorlds();
 for(const [id,place,x,y,z] of [['solana','Solara',-4300,920,-3240],['sui','Suiren',4250,-100,-2380],['ethereum','Argent',-6650,1800,-4300],['base','Bluehaven',6450,950,-4850]]){
  const d=destination(id);
  assert.equal(d.entry,'pilot');
  assert.equal(d.place,place);
  assert.equal(d.spawn.x,-610);
  assert.equal(d.spawn.z,590);
  const plan=planOf(d);
  assert.deepEqual(plan,{ok:true,kind:'pilot',id});
  const body=landingBodies.find(b=>b.id===d.planet);
  assert.equal(body.city,id);
  assert.deepEqual([planetPosition(d.planet).x,planetPosition(d.planet).y,planetPosition(d.planet).z],[x,y,z]);
  assert.equal(body.name,place);
 }
 const pilot=[{id:'solana',label:'Sol City',planet:'Solara',symbol:'SOL'},{id:'sui',label:'Sui City',planet:'Suiren',symbol:'SUI'}];
 const buttons=buttonPlaces(pilot,worlds);
 assert.equal(buttons.filter(b=>b.label==='Sol City').length,1);
 assert.equal(buttons.filter(b=>b.label==='Sui City').length,1);
 assert.equal(buttons.find(b=>b.label==='Sol City').pilot,true);
 const alone=buttonPlaces([],worlds);
 assert.equal(planOf(alone.find(b=>b.id==='solana')).kind,'pilot');
 assert.equal(planOf(alone.find(b=>b.id==='sui')).kind,'pilot');
 const rows=boardRows(worlds,pilot);
 assert.equal(rows.filter(r=>r.name==='Sol City').length,1);
 assert.equal(rows.filter(r=>r.name==='Sui City').length,1);
 assert.ok(rows.some(r=>r.place==='Solara')&&rows.some(r=>r.place==='Suiren'));
 const vec=(x,y,z)=>({x,y,z,set(a,b,c){this.x=a;this.y=b;this.z=c;},copy(v){this.set(v.x,v.y,v.z);}});
 const carry={mode:'explore',fp:false,skate:true,jet:true,jetFly:false,airborne:false,player:vec(1,0,2),camera:vec(1,3,8),playerY:0,camY:3};
 const skate={active:true,state:{pos:vec(1,0,2),vel:vec(1,0,0),air:true,grind:{}}};
 const jet={on:false,fly:false,v:vec()};
 let mode='orbit';
 assert.equal(applyArrival(carry,destination('solana').spawn,{getMode:()=>mode,setMode(m){mode=m;},camera:{position:vec()},player:{pos:vec(),vel:vec()},avatar:{position:vec()},skate,jet,jetButton:{style:{},classList:{add(){}},setAttribute(){}},ground:()=>0}),true);
 assert.equal(mode,'explore');
 assert.equal(skate.active,true);
 assert.equal(skate.state.grind,null);
 assert.equal(jet.on,true);
 assert.deepEqual([skate.state.pos.x,skate.state.pos.z],[-610,590]);
});
test('arrival keeps skate, jetpack, fly and orbit',()=>{
 const vec=(x,y,z)=>({x,y,z,set(a,b,c){this.x=a;this.y=b;this.z=c;},copy(v){this.set(v.x,v.y,v.z);}});
 const carry={mode:'explore',fp:true,skate:true,jet:true,jetFly:true,airborne:true,player:vec(0,4,0),camera:vec(0,7,6),playerY:4,camY:18};
 const player={pos:vec(0,4,0),vel:vec(1,1,1),fp:false,onGround:true};
 const camera={position:vec(9,9,9)};
 const skate={active:false,toggle(on){this.active=on;},state:{pos:vec(),vel:vec(),air:false,grind:{}}};
 const jet={on:false,fly:false,v:vec(1,1,1)};
 let mode='orbit',sets=0;
 const city={getMode:()=>mode,setMode(m){sets++;mode=m;},camera,player,avatar:{position:vec(),visible:true},skate,jet,jetButton:{style:{},classList:{add(){}},setAttribute(){}},ground:()=>1};
 assert.equal(applyArrival(carry,{x:20,z:30},city),true);
 assert.equal(mode,'explore');
 assert.equal(sets,1);
 assert.equal(player.fp,true);
 assert.equal(player.pos.y>1,true);
 assert.equal(skate.active,true);
 assert.equal(skate.state.grind,null);
 assert.deepEqual([skate.state.pos.x,skate.state.pos.z],[20,30]);
 assert.equal(jet.on,true);
 assert.equal(jet.fly,true);
 assert.equal(camera.position.x,20);
 const flyCam={position:vec(0,40,0)};
 let flySets=0;
 assert.equal(applyArrival({...carry,mode:'fly'},{x:8,z:9},{getMode:()=>'fly',setMode(){flySets++;},camera:flyCam,ground:()=>0}),true);
 assert.equal(flySets,0);
 assert.equal(flyCam.position.y,18);
 const orbit={target:vec(0,3,0)},orbitCam={position:vec(4,10,6)};
 applyArrival({mode:'orbit',player:vec(0,0,0),camera:vec(4,10,6)},{x:10,z:12},{getMode:()=>'orbit',setMode(){},camera:orbitCam,orbit,ground:()=>0});
 assert.deepEqual([orbit.target.x,orbit.target.z],[10,12]);
 assert.deepEqual([orbitCam.position.x,orbitCam.position.z],[14,18]);
});
test('personal pods never make a rider wait, and events stay cosmetic',()=>{
 assert.equal(BAYS,4);
 assert.equal(bayLocal(0).x < bayLocal(3).x,true);
 const open=claimBay([null,null,null,null],{prefer:2});
 assert.equal(open,2);
 assert.equal(claimBay(['remote','remote','remote','remote']).bay ?? claimBay(['remote','remote','remote','remote']),0);
 const kept=claimBay(['local','remote','remote','remote'],{protect:0});
 assert.notEqual(kept,0);
 const out=flightOffset('depart',1), back=flightOffset('arrive',1);
 assert.ok(out.z< -40 && out.y>8);
 assert.ok(Math.abs(back.z)<1e-6 && back.y<1e-6);
 assert.deepEqual(starlineEvent({op:'depart',bay:1,dest:'solana'}),{op:'depart',bay:1,dest:'solana'});
 assert.equal(starlineEvent({op:'depart',bay:8,dest:'solana'}),null);
 assert.equal(starlineEvent({op:'wait',bay:0,dest:'solana'}),null);
 assert.equal(starlineEvent({op:'arrive',bay:0,dest:'Next train'}),null);
});
test('Wallet City stop stays off unless ?starlinewallet=1, and comes back whole',async()=>{
 assert.equal(destination('wallet-city'),null);
 assert.ok(!buttonPlaces([],resolveWorlds()).some(p=>p.id==='wallet-city'));
 assert.ok(!boardRows(resolveWorlds(),[]).some(r=>r.id==='wallet-city'));
 assert.equal(planOf({...WALLET_CITY,label:WALLET_CITY.name}).kind,'wallet');
 const prev=globalThis.location;
 globalThis.location={search:'?starlinewallet=1'};
 try{
  const on=await import('../client/js/starline-destinations.mjs?starlinewallet=1');
  assert.equal(on.STARLINE_WALLET,true);
  assert.deepEqual(on.DESTINATIONS.map(d=>d.id),['burn-city','solana','sui','ethereum','base','meme-planet','wallet-city','ithren','space']);
 }finally{ if(prev===undefined)delete globalThis.location; else globalThis.location=prev; }
 const travel=readFileSync(new URL('../client/js/starline-travel.mjs',import.meta.url),'utf8');
 assert.match(travel,/STARLINE_WALLET \? arriveWallet\(/);
});
