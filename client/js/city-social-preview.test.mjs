import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lowStreetWalkerCounts,socialResidentSlots,sharedSocialReceipt,sharedSocialPair,sharedSocialActivity,sharedResidentRequired,sharedResidentRow,sharedResidentChatAvailable,pickNear,sharedSocialRows,preserveSocialLocal,restoreSocialLocal} from './citizens-core.mjs';
import {npcProfile} from './npc-life-core.mjs';
import {makeSharedHelpPresentation} from './shared-help-presentation.mjs';
import {stepSharedSocialMotion} from './citizens-motion.mjs';
const ids=['resident-19','resident-123'];
const calm=[
 ['resident-19',7,0,54,0,0,2,'normal','rest','idle'],
 ['resident-123',15,0,54,0,0,3,'normal','rest','idle']
];
const hold=[
 ['resident-19',10,0,54,Math.PI/2,0,4,'normal','social','meeting'],
 ['resident-123',11.6,0,54,-Math.PI/2,0,5,'normal','social','meeting']
];
test('reserve exactly two existing crowd slots with canonical models, including low tier',()=>{
 for(const count of [39,40,42,100,123,124,140,320]){
  const slots=socialResidentSlots(count,10);
  assert.equal(slots.length,2);
  assert.deepEqual(slots.map(s=>s[1]),ids);
  assert.equal(slots[0][0],19);
  assert.ok(slots[1][0]<count&&slots[1][0]!==19);
  assert.equal(slots[1][0]%10,123%10,'same model modulo as the full crowd');
  if(count>123)assert.equal(slots[1][0],123);
  const locals=Array.from({length:count},(_,i)=>'resident-'+i),next=locals.slice();
  for(const [slot,id] of slots)next[slot]=id;
  assert.equal(next.length,count);assert.equal(new Set(next).size,count);
 }
 assert.deepEqual(socialResidentSlots(19,10),[]);
 assert.deepEqual(socialResidentSlots(40,0),[]);
});
test('paired authority never falls back offline, flag-off restores ordinary cosmetic NPCs',()=>{
 assert.equal(sharedSocialReceipt(undefined,true,true,true),true);
 assert.equal(sharedSocialReceipt(true,undefined,false,false),true);
 assert.equal(sharedSocialReceipt(true,true,true,false),true);
 assert.equal(sharedSocialReceipt(true,false,true,true),false);
 assert.equal(sharedResidentRequired(ids[0],null,true,true),true);
 assert.equal(sharedResidentRequired(ids[0],null,true,false),false);
 assert.equal(sharedResidentChatAvailable(ids[0],{},calm,true,true),false);
 // A reserved low-quality slot is not available under its displaced cosmetic ID either.
 assert.equal(sharedResidentChatAvailable('resident-33',{sharedSocialId:ids[1]},calm,true,true),false);
 assert.equal(sharedResidentChatAvailable('resident-33',{sharedSocialId:ids[1]},null,true,false),true);
 assert.equal(sharedResidentChatAvailable('calloway',{authorityBound:true,hidden:false},[['calloway',-9,0,54,0,0,1,'normal']],true,true),true);
});
test('only the exact bounded valid pair may be rendered; no orphan meeting',()=>{
 assert.deepEqual(sharedSocialPair(calm),calm);assert.deepEqual(sharedSocialPair(hold),hold);
 assert.equal(sharedSocialPair(hold.map(r=>[...r.slice(0,3),60,...r.slice(4)])),null,'former asphalt lane is no longer valid');
 assert.equal(sharedSocialPair([hold[0]]),null);
 assert.equal(sharedSocialPair([...hold,hold[0]]),null);
 assert.equal(sharedSocialPair([[...hold[0].slice(0,8),'work','meeting'],hold[1]]),null);
 assert.equal(sharedSocialPair([[...hold[0].slice(0,5),1,...hold[0].slice(6)],hold[1]]),null);
 assert.equal(sharedSocialPair([hold[0],[...hold[1].slice(0,1),10.1,...hold[1].slice(2)]]),null);
 assert.equal(sharedSocialPair([hold[0],[...hold[1].slice(0,9),'fake']]),null);
 assert.equal(sharedSocialPair([null,hold[1]]),null);
 assert.equal(sharedSocialActivity(hold[0],ids[0]),'Meeting Rowan');
 assert.equal(sharedSocialActivity(hold[1],ids[1]),'Meeting Morgan');
 assert.equal(npcProfile(ids[0]).name,'Morgan Gray');assert.equal(npcProfile(ids[1]).name,'Rowan Gray');
 assert.equal(sharedSocialActivity([...hold[0].slice(0,8),'work','walking'],ids[0]),'Plaza grounds shift');
 assert.deepEqual(pickNear([{x:1,z:0},{x:5,z:0,sharedSocial:true}],0,0,1,10),[1]);
});

test('social-only welcome fence leaves baseline resident rows unchanged, no stale pair',()=>{
 const named=['dex',4,0,54,0,0,1,'normal'],mixed=[named,...hold];
 assert.deepEqual(sharedSocialRows(mixed,true),[named]);
 assert.equal(sharedSocialPair(sharedSocialRows(mixed,true)),null);
 assert.equal(sharedSocialRows(null,true),null);
 assert.equal(sharedSocialRows(mixed,false),mixed);
 assert.equal(sharedSocialPair(sharedSocialRows(mixed,false))[1],hold[1]);
});
test('actual renderer helper preserves and restores reserved low slot without changing its local mind',()=>{
 const slot=socialResidentSlots(40,10)[1][0];
 const profile=npcProfile('resident-'+slot),mind={profile};
 const actor={i:slot,model:'trekker',mind,n:{x:42,z:9,yaw:.7},x:42,y:0,z:9,yaw:.7,hidden:false,init:true,walkWeight:.3,v:.4,ph:.6,still:0};
 const local={...actor,n:{...actor.n}};
 preserveSocialLocal(actor);
 actor.n.x=11.6;actor.n.z=54;actor.x=11.6;actor.z=54;actor.yaw=-Math.PI/2;actor.walkWeight=0;actor.v=0;actor.hidden=true;
 preserveSocialLocal(actor); // transient absence/reconnect must not overwrite baseline
 assert.equal(actor.mind,mind);assert.equal(actor.i,slot);
 assert.equal(restoreSocialLocal(actor),true);
 assert.deepEqual(actor,local);
 assert.equal(restoreSocialLocal(actor),false);
 const disabled={i:slot,model:'trekker',x:1,z:2,yaw:0};
 preserveSocialLocal(disabled);disabled.n={x:11.6,z:54,yaw:-Math.PI/2};
 assert.equal(restoreSocialLocal(disabled),true);assert.equal('n' in disabled,false);
});

test('street-level proportional rounding cannot exceed native low-tier forty-walker budget',()=>{
 for(const lengths of [Array(41).fill(1),Array(100).fill(1),[0,12,60,3,8,2,105,1],Array.from({length:120},(_,i)=>i+1)]){
   const counts=lowStreetWalkerCounts(lengths);
   const cap=counts.reduce((a,b)=>a+b,0),pair=socialResidentSlots(cap,10);
   assert.equal(cap,40);
   assert.deepEqual(counts,lowStreetWalkerCounts(lengths));
   assert.ok(counts.every((n,i)=>Number.isInteger(n)&&n>=0&&(!n||lengths[i]>0)));
   const total=lengths.reduce((a,b)=>a+b,0);
   assert.ok(counts.every((n,i)=>Math.abs(n-40*lengths[i]/total)<1));
   assert.deepEqual(pair,[[19,'resident-19'],[33,'resident-123']]);
 }
 assert.deepEqual(lowStreetWalkerCounts([0,NaN,-1]),[0,0,0]);
});

test('autonomous decision receipt is typed, paired and cannot invent an orphan or fake reason',()=>{
 const deferred=hold.map((r,i)=>[...r.slice(0,5),1,r[6],'normal','social','defer',8,ids[0],i?'partner-deferred':'nearby-disturbance']);
 assert.deepEqual(sharedSocialPair(deferred),deferred);
 assert.deepEqual(deferred.map(r=>sharedSocialActivity(r,r[0])),['Taking space · plaza','Giving Morgan space']);
 assert.equal(sharedSocialPair([deferred[0],hold[1]]),null);
 for(const bad of [
  [deferred[0],deferred[1].map((v,i)=>i===10?9:v)],
  [deferred[0],deferred[1].map((v,i)=>i===11?ids[1]:v)],
  [deferred[0],deferred[1].map((v,i)=>i===12?'fake-reason':v)],
  [deferred[0],deferred[1].map((v,i)=>i===8?'work':v)]
 ]) assert.equal(sharedSocialPair(bad),null);
});

test('NPC help receipts admit only exact helper, target and phase; ordinary and player support remain distinct',()=>{
 const helping=['resident-19',6.1,0,54,-Math.PI/2,1,40,'normal','work','help-approach',9,'dex','nearby-distress'];
 const other=['resident-123',14,0,54,0,1,41,'normal','work','walking'];
 assert.deepEqual(sharedSocialPair([helping,other]),[helping,other]);
 assert.equal(sharedSocialActivity(helping,helping[0]),'Going to check on Dex');
 assert.equal(sharedSocialPair([helping,hold[1]]),null,'no orphan meeting');
 assert.equal(sharedSocialPair([helping.map((v,i)=>i===11?'calloway':v),other]),null);
 assert.equal(sharedSocialPair([helping.map((v,i)=>i===0?'resident-123':v),other]),null);
 assert.equal(sharedSocialPair([helping.map((v,i)=>i===9?'help-check':v),other]),null,'check must hold at exact stand-off');
 const check=helping.map((v,i)=>i===1?5.8:i===5?0:i===9?'help-check':v);
 assert.ok(sharedSocialPair([check,other]));assert.equal(sharedSocialActivity(check,check[0]),'Checking on Dex');
 const someone=['dex',4,0,54,Math.PI/2,0,50,'reassured',9,'npc-help','resident-19'];
 assert.equal(sharedResidentRow([someone],'dex'),someone);
 assert.equal(sharedResidentRow([someone.map((v,i)=>i===10?'resident-123':v)],'dex'),null);
 assert.equal(sharedResidentRow([someone.map((v,i)=>i===9?'fake':v)],'dex'),null);
 assert.equal(sharedResidentRow([someone.slice(0,9)],'dex')[7],'reassured','existing player support stays valid');
});

const returnFixture=(phase,rev,x=7,seq=2,stage='rest')=>phase.startsWith('help-')?
 ['resident-19',x,0,54,phase==='help-approach'?-Math.PI/2:Math.PI/2,phase==='help-check'?0:1,rev,'normal',stage,phase,seq,'dex','learned-help']:
 ['resident-19',x,0,54,Math.PI/2,phase==='walking'?1:0,rev,'normal',stage,phase];
const returnPair=(h,dexState='normal')=>[h,calm[1],['dex',4,0,54,0,0,10,dexState,...(dexState==='startled'?[99]:[])]];
function realReturnLatch(){
 const b=makeSharedHelpPresentation(),opts={enabled:true};
 const h=returnFixture('help-check',20,5.8);
 b.offer(returnPair(h),100,opts);
 assert.equal(b.activity(h,5.8,5.8,100),null);
 b.offer(returnPair(returnFixture('help-return',21,6.1)),200,opts);
 b.offer(returnPair(returnFixture('help-return',22,6.8)),202,opts);
 const endpoint=returnFixture('idle',23,7);
 b.offer(returnPair(endpoint),205,opts);
 return {b,opts,endpoint};
}
test('real coalesced return keeps only its activity while original physical easing and authoritative revision stay identical',()=>{
 const {b,endpoint}=realReturnLatch(),a={x:5.8,z:54},control={...a},receipt=JSON.stringify(endpoint);
 const heard=[];
 for(const [i,dt] of [.033,.35,.267,.4,.42].entries()){
  const old=a.x;stepSharedSocialMotion(a,endpoint[1],endpoint[3],dt);stepSharedSocialMotion(control,endpoint[1],endpoint[3],dt);
  const v=b.activity(endpoint,old,a.x,205+i*300);
  assert.deepEqual(a,control);assert.equal(JSON.stringify(endpoint),receipt);
  assert.ok(a.x-old<=1.8*dt+1e-9);if(v)heard.push(v);
 }
 assert.ok(heard.length>=2);assert.ok(heard.every(v=>v.revision===22&&v.seq===2));
 assert.equal(b.activity(endpoint,7,7,1500),null);
});
test('visual return requires a genuine same-event check and real movement, expires, and resets/rejects stale or new incident',()=>{
 const {b,opts,endpoint}=realReturnLatch();
 assert.equal(b.activity(endpoint,5.8,5.8,206),null);
 assert.equal(b.activity(endpoint,5.8,6,2200),null);
 for(const disrupt of [
  x=>x.offer(null,206,opts),
  x=>x.offer(returnPair(endpoint),206,{enabled:false}),
  x=>x.offer(returnPair(endpoint),206,{enabled:true,welcome:true}),
  x=>x.offer(returnPair(returnFixture('idle',19)),206,opts),
  x=>x.offer(returnPair(returnFixture('help-approach',24,7,3)),206,opts),
  x=>x.offer(returnPair(endpoint,'startled'),206,opts),
  x=>x.offer(returnPair(returnFixture('idle',24,7,'unused','work')),206,opts),
  x=>x.offer(returnPair(returnFixture('idle',24,6.7)),206,opts),
 ]){
  const {b,endpoint}=realReturnLatch();disrupt(b);assert.equal(b.activity(endpoint,5.8,6.1,207),null);
 }
 const stale=realReturnLatch();stale.b.offer(returnPair(returnFixture('help-check',20,5.8)),206,opts);
 stale.b.activity(returnFixture('help-check',20,5.8),5.8,5.8,206);
 stale.b.offer(returnPair(returnFixture('help-return',22,6.8)),207,opts);stale.b.offer(returnPair(endpoint),208,opts);
 assert.equal(stale.b.activity(endpoint,5.8,6.1,209),null,'repeated lower revisions cannot re-arm after a stale receipt');
 const same=realReturnLatch();same.b.offer(returnPair(returnFixture('idle',23,7.1)),206,opts);
 assert.equal(same.b.activity(endpoint,5.8,6.1,207),null,'conflicting same revision fails closed');
 const fresh=makeSharedHelpPresentation();fresh.offer(returnPair(returnFixture('help-return',22,6.8)),202,opts);
 fresh.offer(returnPair(endpoint),205,opts);assert.equal(fresh.activity(endpoint,5.8,6.1,207),null);
});

function approachPair(h,state='reassured',seq=h[10]){
 const d=['dex',4,0,54,Math.PI/2,0,10,state,...(state==='reassured'?[seq,'npc-help','resident-19']:[])];
 return [h,calm[1],d];
}
function approachFixture(){
 const b=makeSharedHelpPresentation(),opts={enabled:true};
 // Real received approach rows can be delivered between two rendered frames.
 const r1=returnFixture('help-approach',20,6.8),r2=returnFixture('help-approach',21,6.1);
 b.offer(approachPair(r1,'startled'),100,opts);
 b.offer(approachPair(r2,'startled'),200,opts);
 const endpoint=returnFixture('help-check',22,5.8);
 b.offer(approachPair(endpoint),250,opts);
 return {b,opts,r1,r2,endpoint};
}
test('coalesced approach presents the accepted inward movement frame without relabeling its check authority or replaying poses',()=>{
 const {b,endpoint}=approachFixture(),a={x:7,z:54},control={...a},receipt=JSON.stringify(endpoint);
 const old=a.x;const moved=stepSharedSocialMotion(a,endpoint[1],endpoint[3],.7);stepSharedSocialMotion(control,endpoint[1],endpoint[3],.7);
 assert.ok(moved>1.19&&moved<=1.8*.7);assert.deepEqual(a,control);assert.equal(JSON.stringify(endpoint),receipt);
 assert.equal(endpoint[9],'help-check');assert.equal(endpoint[6],22);
 assert.deepEqual(b.approachActivity(endpoint,old,a.x,300),{revision:21,seq:2});
 // The final walking frame may reach the check point. Thereafter actual
 // stationary checking, not a fabricated buffered activity, is visible.
 const prior=a.x;stepSharedSocialMotion(a,endpoint[1],endpoint[3],.7);
 assert.equal(b.approachActivity(endpoint,prior,a.x,1000),null);
 assert.equal(b.activity(endpoint,prior,a.x,1000),null);
});
test('coalesced approach requires exact source, accepted matching target, inward movement, freshness and unchanged authority',()=>{
 const {b,endpoint}=approachFixture();
 assert.equal(b.approachActivity(endpoint,6,6,300),null);
 assert.equal(b.approachActivity(endpoint,6,6.2,300),null);
 assert.equal(b.approachActivity(endpoint,7,5.5,300),null);
 assert.equal(b.approachActivity(endpoint,7,6.1,2020),null);
 assert.equal(b.approachActivity(endpoint.map((v,i)=>i===6?23:v),7,6.1,300),null);
 for(const disrupt of [
  s=>s.b.offer(null,260,s.opts),
  s=>s.b.offer(approachPair(s.endpoint),260,{enabled:false}),
  s=>s.b.offer(approachPair(s.endpoint),260,{enabled:true,welcome:true}),
  s=>s.b.offer(approachPair(s.r2,'startled'),260,s.opts), // stale revision
  s=>s.b.offer(approachPair(s.endpoint,'normal'),260,s.opts),
  s=>s.b.offer(approachPair(s.endpoint,'reassured',3),260,s.opts),
  s=>s.b.offer(approachPair(returnFixture('help-return',24,6.1),'normal'),260,s.opts),
 ]){const s=approachFixture();disrupt(s);assert.equal(s.b.approachActivity(s.endpoint,7,6.1,270),null);}
 const noSource=makeSharedHelpPresentation();noSource.offer(approachPair(endpoint),250,{enabled:true});
 assert.equal(noSource.approachActivity(endpoint,7,6.1,300),null);
 const aged=makeSharedHelpPresentation(),opts={enabled:true},r=returnFixture('help-approach',21,6.1);
 aged.offer(approachPair(r,'startled'),100,opts);aged.offer(approachPair(r,'startled'),1850,opts);
 aged.offer(approachPair(endpoint),1950,opts);
 assert.equal(aged.approachActivity(endpoint,7,6.1,1951),null,'duplicate source does not extend age');
});

test('coalesced approach rejects a wrong heading, off-lane target, and repeated same event after a confirmed check',()=>{
 const opts={enabled:true},endpoint=returnFixture('help-check',22,5.8),r=returnFixture('help-approach',21,6.1);
 for(const rows of [
  approachPair(r.map((v,i)=>i===4?Math.PI/2:v),'startled'),
  approachPair(r,'startled').map(q=>q[0]==='dex'?q.map((v,i)=>i===3?55.2:v):q)
 ]){
  const b=makeSharedHelpPresentation();b.offer(rows,100,opts);b.offer(approachPair(endpoint),150,opts);
  assert.equal(b.approachActivity(endpoint,7,6.1,151),null);
 }
 const {b}=approachFixture(),later=returnFixture('help-approach',24,6.1,2),check=returnFixture('help-check',25,5.8,2);
 b.offer(approachPair(later,'startled'),300,opts);b.offer(approachPair(later,'startled'),310,opts);
 b.offer(approachPair(check),350,opts);
 assert.equal(b.approachActivity(check,7,6.1,360),null);
});

test('coalesced approach accepts the exact still-startled target in first check, then only same-event reassurance',()=>{
 const b=makeSharedHelpPresentation(),opts={enabled:true},r=returnFixture('help-approach',21,6.1),endpoint=returnFixture('help-check',22,5.8);
 b.offer(approachPair(r,'startled'),100,opts);b.offer(approachPair(endpoint,'startled'),200,opts);
 assert.deepEqual(b.approachActivity(endpoint,7,6.1,250),{revision:21,seq:2});
 b.offer(approachPair(endpoint),300,opts);
 assert.deepEqual(b.approachActivity(endpoint,6.1,5.9,350),{revision:21,seq:2});
 const wrong=makeSharedHelpPresentation();
 wrong.offer(approachPair(r,'startled'),100,opts);
 wrong.offer(approachPair(endpoint,'startled').map(q=>q[0]==='dex'?q.map((v,i)=>i===6?v+1:v):q),200,opts);
 assert.equal(wrong.approachActivity(endpoint,7,6.1,250),null);
 wrong.offer(approachPair(endpoint),300,opts);
 assert.equal(wrong.approachActivity(endpoint,7,6.1,350),null);
});

test('a directly presented real approach never masks a later actual check',()=>{
 const b=makeSharedHelpPresentation(),opts={enabled:true},r=returnFixture('help-approach',21,6.1),endpoint=returnFixture('help-check',22,5.8);
 b.offer(approachPair(r,'startled'),100,opts);
 assert.equal(b.approachActivity(r,7,6.1,150),null,'existing direct activity is already rendered');
 b.offer(approachPair(endpoint),200,opts);
 assert.equal(b.approachActivity(endpoint,6.1,5.8,250),null,'do not replace the real check after direct movement');
});
