import {test} from 'node:test';
import assert from 'node:assert/strict';
import civic from '../../server/city-civic-sim.js';
import { projectCivicChronicle,makeCivicChronicle,civicBulletinPoint,civicBulletinDistance } from './civic-precinct-chronicle.mjs';
import { makeCivicPrecinctChannel } from './civic-precinct-channel.mjs';
const {createCivicSim}=civic;
const copy=o=>JSON.parse(JSON.stringify(o));
const at=1_800_000_000_000;
const sim=()=>createCivicSim({now:at});
function accept(s,seq,kind,target,when=at+seq){
  assert.equal(s.accept({seq,at:when,kind,target}).ok,true);
  return s.publicSnapshot();
}
const dex=(s=sim())=>accept(s,1,'resident-confront','dex');
const project=s=>projectCivicChronicle('xrpl',s);
test('actual accepted reducer snapshots project exact named events, causes, dates, and district recovery',()=>{
  const s=sim(),initial=project(s.publicSnapshot());assert.ok(initial.available);
  assert.deepEqual(initial.rows,[]);assert.deepEqual(initial.districts.map(d=>[d.id,d.condition,d.strain,d.causeSeq]),[
    ['civic-plaza','calm',0,null],['ring-road','calm',0,null]
  ]);
  const first=project(dex(s));
  assert.deepEqual(first.rows.map(e=>[e.id,e.seq,e.title,e.subject,e.district,e.at]),[
    ['event:1',1,'Resident confrontation','Dex','civic-plaza',at+1]
  ]);
  assert.equal(first.districts[0].causeSeq,1);assert.equal(first.districts[0].strain,12);assert.equal(first.districts[0].label,'Uneasy');
  const second=project(accept(s,2,'courier-stop','xrp-courier-1'));
  assert.deepEqual(second.rows.map(e=>e.title),['Courier stopped','Resident confrontation']);
  assert.equal(second.districts[1].causeSeq,2);
  assert.equal(s.advance(at+30_001).ok,true);
  const after=project(s.publicSnapshot());
  assert.deepEqual(after.rows.map(e=>[e.id,e.seq,e.kind,e.at]),[
    ['recovery:civic-plaza:1',1,'district-calm',at+30_001],
    ['recovery:ring-road:2',2,'district-calm',at+10_002],
    ['event:2',2,'courier-stop',at+2],
    ['event:1',1,'resident-confront',at+1]
  ]);
  assert.equal(after.rows[0].reason,'District strain returned to calm following event #1.');
  assert.ok(after.rows.every(e=>e.atText.endsWith(' UTC')));
  assert.ok(after.districts.every(d=>d.strain===0&&d.causeSeq===null));
  assert.ok(Object.isFrozen(after.rows)&&Object.isFrozen(after.rows[0]));
});
test('strict closed projection rejects malformed or invented history, arbitrary identity, wrong room and timestamps',()=>{
 const good=dex();
 assert.equal(projectCivicChronicle('solana',good),null);
 for(const mutate of [
  s=>{s.history[0].target='unknown';},s=>{s.history[0].target={toString:'unsafe'};},
  s=>{s.history[0].district={toString:'unsafe'};},s=>{s.history[0].id='wallet:fake';},
  s=>{s.history[0].account='rPRIVATE';},s=>{s.history[0].at=s.updatedAt+1;},
  s=>{s.history[0].kind='token-transfer';},s=>{s.history.push(copy(s.history[0]));},
  s=>{s.districts[0].condition='calm';},s=>{s.districts[0].cause='event:9';},
  s=>{s.districts[1].cause='event:1';s.districts[1].strain=4;s.districts[1].condition='stirred';},
  s=>{s.history=[];},s=>{s.history[0].kind='district-calm';s.history[0].id='recovery:civic-plaza:1';s.history[0].target=null;s.history[0].cause='event:1';},
  s=>{s.revision=0;},s=>{s.updatedAt=Infinity;},s=>{s.districts.push(s.districts[0]);},
 ]) {
  const bad=copy(good);mutate(bad);assert.equal(project(bad),null,JSON.stringify(bad));
 }
});
test('actual server chronology remains valid under compaction, repeated events, interleaved districts and recovery',()=>{
 const s=sim();let now=at,seed=42;
 for(let seq=1;seq<=500;seq++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;now+=seed%45_000;
   const courier=seed%3===0;
   const snap=accept(s,seq,courier?'courier-stop':'resident-confront',courier?'xrp-courier-1':seed%2?'dex':'calloway',now);
   const out=project(snap);assert.ok(out,'real reducer projection at '+seq);
   assert.equal(out.rows.length,snap.history.length);assert.ok(out.rows.length<=32);
   assert.deepEqual(out.rows.map(r=>r.id),snap.history.map(e=>e.id).reverse());
   assert.equal(out.lastSeq,snap.lastSeq);assert.equal(out.updatedAt,snap.updatedAt);
 }
});
test('receipt expires, invalidates malformed history, prevents stale or same-revision conflict from renewing, and restores on true receipt',()=>{
 const s=sim(),a=dex(s),h=makeCivicChronicle(),views=[];
 const unsubscribe=h.subscribe(v=>views.push(v));
 assert.equal(h.ingest('xrpl',a,10),true);assert.equal(views.length,2);
 assert.equal(h.ingest('xrpl',copy(a),100),true);assert.equal(views.length,2,'heartbeat does not rerender');
 const conflicting=copy(a);conflicting.history[0].target='calloway';
 assert.equal(h.ingest('xrpl',conflicting,14_900),false);
 assert.equal(h.read(15_100).available,false,'conflicting revision did not renew');
 assert.equal(h.ingest('xrpl',a,15_101),true);
 const malformed=copy(a);malformed.history[0].cause='made up';
 assert.equal(h.ingest('xrpl',malformed,15_102),false);assert.equal(h.read(15_103).available,false);
 assert.equal(h.ingest('xrpl',sim().publicSnapshot(),15_104),false,'old snapshot cannot restore');
 assert.equal(h.ingest('xrpl',a,15_105),true);
 h.clear();assert.equal(views.at(-1).available,false);
 assert.equal(h.ingest('xrpl',sim().publicSnapshot(),0),true,'new generation can start empty');
 unsubscribe();const before=views.length;h.clear();assert.equal(views.length,before);
});
test('chronicle subscription shares the existing trusted XRPL civic socket; offline/disabled/other-world clear',()=>{
 let now=0;const s=sim(),first=dex(s),socket={},other={},views=[];
 const c=makeCivicPrecinctChannel({enabled:true,clock:()=>now});c.subscribeChronicle(v=>views.push(v));
 c.start('xrpl',socket);
 assert.equal(c.accept(socket,{t:'civic',room:'xrpl',civic:first}),false);
 assert.equal(c.accept(other,{t:'w',room:'xrpl',civic:first}),false);
 assert.equal(c.accept(socket,{t:'w',room:'xrpl',civic:first}),true);
 assert.equal(views.at(-1).rows[0].subject,'Dex');
 const malformed=copy(first);malformed.history[0].target='made-up';
 assert.equal(c.accept(socket,{t:'civic',room:'xrpl',civic:malformed}),true,'legacy sign has own narrow validation');
 assert.equal(views.at(-1).available,false,'chronicle unavailable for malformed event');
 now++;assert.equal(c.accept(socket,{t:'civic',room:'xrpl',civic:first}),true);
 assert.equal(views.at(-1).available,true);
 assert.equal(c.suspend(socket),true);assert.equal(views.at(-1).available,false);
 assert.equal(c.accept(socket,{t:'civic',room:'xrpl',civic:first}),false);
 c.start('xrpl',other);assert.equal(c.accept(socket,{t:'w',room:'xrpl',civic:first}),false);
 assert.equal(c.accept(other,{t:'w',room:'xrpl',civic:first}),true);
 c.start('sui',other);assert.equal(views.at(-1).available,false);
 assert.equal(c.accept(other,{t:'w',room:'sui',civic:first}),false);
 const disabled=makeCivicPrecinctChannel({enabled:false,clock:()=>0}),off=[];
 disabled.subscribeChronicle(v=>off.push(v));disabled.start('xrpl',socket);
 assert.equal(disabled.accept(socket,{t:'w',room:'xrpl',civic:first}),false);assert.deepEqual(off,[{available:false}]);
});
test('actual station frontage offers a bounded passive grounded XRPL prompt only',()=>{
 const p=civicBulletinPoint({door:{x:10,z:20},yaw:0});
 assert.deepEqual(p,{x:13.5,z:21});
 const q={...p,y:0},ok={enabled:true,scene:'xrpl',room:'xrpl',mode:'explore',grounded:true,blocked:false};
 assert.equal(civicBulletinDistance(p,q,ok),0);
 for(const bad of [{enabled:false},{scene:'sui'},{room:'solana'},{mode:'orbit'},{grounded:false},{blocked:true}])assert.equal(civicBulletinDistance(p,q,{...ok,...bad}),null);
 assert.equal(civicBulletinDistance(p,{...q,x:18.01},ok),null);
 assert.equal(civicBulletinDistance(p,{...q,y:4},ok),null);
 assert.equal(civicBulletinPoint({door:null,yaw:0}),null);
});

test('actual support offers and already-checked receipts are tied to current incident and never invent a settled district',async()=>{
 const {civicSupportOffer}=await import('./civic-precinct-chronicle.mjs');const s=sim();
 assert.equal(civicSupportOffer(project(s.publicSnapshot()),'dex'),null);
 const first=dex(s);assert.deepEqual(civicSupportOffer(project(first),'dex'),{kind:'offer',causeSeq:1});assert.equal(civicSupportOffer(project(first),'calloway'),null);
 assert.equal(civicSupportOffer(project(first),'dex',{passive:false}),null,'active player cannot receive an offer');
 assert.deepEqual(civicSupportOffer(project(first),'dex',{passive:true}),{kind:'offer',causeSeq:1});
 assert.equal(s.accept({seq:2,at:at+4000,kind:'resident-support',target:'dex',causeSeq:1}).ok,true);
 const receipt=s.publicSnapshot(),view=project(receipt);assert.ok(view);assert.equal(view.districts[0].strain,8);assert.equal(view.rows[0].causeSeq,1);assert.match(view.rows[0].reason,/event #1.*by 4/);
 assert.deepEqual(civicSupportOffer(view,'dex'),{kind:'settled',causeSeq:1,seq:2});
 assert.equal(civicSupportOffer(view,'dex',{passive:false}),null,'active player cannot see action or settled control');assert.equal(civicSupportOffer(view,'calloway'),null);
 const malformed=copy(receipt);malformed.history[1].cause='event:2';assert.equal(project(malformed),null);
 const old=sim();dex(old);old.advance(at+10002);assert.deepEqual(civicSupportOffer(project(old.publicSnapshot()),'dex',{passive:true}),{kind:'offer',causeSeq:1},'offer remains available after first natural decay');old.advance(at+20002);assert.equal(civicSupportOffer(project(old.publicSnapshot()),'dex'),null);
});
