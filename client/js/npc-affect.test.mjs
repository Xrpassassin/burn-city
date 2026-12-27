import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveNpcAffect,resetNpcAffect,stepNpcAffect,npcAffectChatLabel } from './npc-affect.mjs';
import { createNpcMind,learnNpc,npcProfile } from './npc-life-core.mjs';
const now=1_000_000;
const ev=(kind,age=0)=>({kind,at:now-age});
const mind=(courage,patience,episodes)=>({_shared:true,profile:{courage,patience},episodes,revision:1});
test('same accepted events cause distinct individual stress and poses',()=>{
 const e=[ev('danger',2000),ev('danger',1000),ev('danger')];
 const frightened=mind(.15,.8,e), angry=mind(.9,.1,e), focused=mind(.9,.9,e);
 assert.equal(deriveNpcAffect(frightened,now).affect,'frightened');
 assert.equal(deriveNpcAffect(angry,now).affect,'angry');
 assert.equal(deriveNpcAffect(focused,now).affect,'focused');
 assert.ok(deriveNpcAffect(frightened,now).stress>deriveNpcAffect(focused,now).stress);
 for(const m of [frightened,angry,focused]){
  const a={mind:m}; for(let n=0;n<100;n++)stepNpcAffect(a,now,.016,true);
  assert.ok(a.affectVisual.values[5]>.95);assert.deepEqual(a.affectVisual.sample,deriveNpcAffect(m,now));
 }
 const f={mind:frightened},g={mind:focused};for(let n=0;n<80;n++){stepNpcAffect(f,now,.016,true);stepNpcAffect(g,now,.016,true);}
 assert.ok(f.affectVisual.values[1]>.1);assert.ok(g.affectVisual.values[1]<-.06);
});
test('canonical accepted danger/help and old memories decay; no state mutation',()=>{
 const m=createNpcMind(npcProfile('dex'));m._shared=true;
 assert.ok(learnNpc(m,'danger','spawn',now-1000));const before=JSON.stringify(m.episodes);const a=deriveNpcAffect(m,now);
 assert.equal(a.affect,'uneasy');assert.equal(JSON.stringify(m.episodes),before);
 assert.ok(learnNpc(m,'help','spawn',now));assert.ok(deriveNpcAffect(m,now).stress<a.stress);
 assert.equal(deriveNpcAffect(m,now+21*60_000).affect,'calm');
});
test('no local or queued memories, no future/unknown event, bounded deterministic',()=>{
 const e=[ev('danger',-1),ev('bogus'),{kind:'danger',at:NaN}];assert.deepEqual(deriveNpcAffect(mind(.5,.5,e),now),{stress:0,affect:'calm'});
 const local={...mind(.5,.5,[ev('danger')]),_shared:false};assert.equal(deriveNpcAffect(local,now).affect,'calm');assert.equal(stepNpcAffect({mind:local},now,.05,true),null);
 const m=mind(.3,.3,[...Array.from({length:20},()=>ev('danger')),...Array.from({length:16},()=>ev('work'))]);
 assert.equal(deriveNpcAffect(m,now).stress,0);
 assert.deepEqual(deriveNpcAffect(mind(.5,.5,[ev('help'),ev('social')]),now),{stress:0,affect:'content'});
});
test('per-agent sample cache, revision updates, eased recovery, loss and pooled reset',()=>{
 const m=mind(.3,.3,[ev('danger')]),a={mind:m};
 const first=stepNpcAffect(a,now,.05,true);assert.equal(first.sample.affect,'uneasy');assert.ok(first.values[5]>0&&first.values[5]<1);
 const same=stepNpcAffect(a,now+500,.05,true);assert.equal(same.sample,first.sample);assert.equal(same.next,now+1000);
 const old=first.sample;m.episodes.push(ev('danger'));m.revision++;
 const next=stepNpcAffect(a,now+501,.05,true);assert.notEqual(next.sample,old);assert.ok(next.sample.stress>old.stress);
 for(let n=0;n<100;n++)stepNpcAffect(a,now+501,.05,false);
 assert.equal(a.affectVisual.values[5],0); // priority poses do not compete
 for(let n=0;n<100;n++)stepNpcAffect(a,now+501,.05,true);
 assert.ok(a.affectVisual.values[5]>.99);
 for(let n=0;n<100;n++)stepNpcAffect(a,null,.05,true);
 assert.equal(a.affectVisual,undefined); // offline recovers
 stepNpcAffect(a,now+501,.05,true);resetNpcAffect(a);assert.equal(a.affectVisual,undefined);
});

test('chat label is the exact current accepted visible actor sample, never a guessed or stale mood',()=>{
 const m=mind(.3,.3,[ev('danger'),ev('danger'),ev('danger')]),a={mind:m,authorityBound:true,slot:{root:{visible:true}}};
 assert.equal(npcAffectChatLabel(a),'');stepNpcAffect(a,now,.05,false);
 assert.equal(npcAffectChatLabel(a),'Mood: Frightened');assert.equal(a.affectVisual.values[5],0,'chat pose still has priority');
 for(const flag of ['hidden','local','stale','missing','invisible','unknown']){
  const b={...a,affectVisual:{...a.affectVisual},slot:{root:{visible:true}}};
  if(flag==='hidden')b.hidden=true;if(flag==='local')b.authorityBound=false;if(flag==='stale')b.affectVisual.revision--;if(flag==='missing')delete b.affectVisual;if(flag==='invisible')b.slot.root.visible=false;if(flag==='unknown')b.affectVisual.sample={affect:'untrusted'};
  assert.equal(npcAffectChatLabel(b),'',flag);
 }
 m.episodes.push(...Array.from({length:8},()=>ev('help')));m.revision++;assert.equal(npcAffectChatLabel(a),'');stepNpcAffect(a,now,.05,false);assert.equal(npcAffectChatLabel(a),'Mood: Content');
 stepNpcAffect(a,now+21*60_000,.05,false);assert.equal(npcAffectChatLabel(a),'');
});
