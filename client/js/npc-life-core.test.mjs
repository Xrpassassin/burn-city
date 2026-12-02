import assert from 'node:assert/strict';
import { npcProfile,createNpcMind,learnNpc,saveNpcMind,chooseNpcPlace,npcRoutine,npcRecall,LIFE_LIMITS } from './npc-life-core.mjs';
const p=npcProfile('resident-1'),m=createNpcMind(p),other=createNpcMind(npcProfile('resident-2'));
assert.deepEqual(p,npcProfile('resident-1'),'stable identity across reloads');
assert.notDeepEqual(p,npcProfile('resident-2'),'different personalities');
assert.equal(npcProfile('__proto__'),null);
const choices=[{id:'shop:coffee',x:0,z:0},{id:'shop:arcade',x:10,z:0}];
const favorite=chooseNpcPlace(m,choices);const alternate=choices.find(c=>c!==favorite);
const now=Date.now();
for(let i=0;i<5;i++)learnNpc(m,'blocked',favorite.id,now+i*120001);
assert.equal(chooseNpcPlace(m,choices).id,alternate.id,'experience changes future destination decisions');
assert.equal(other.places.size,0,'minds do not share learned state');
assert.match(npcRecall(m),/quieter route|unsettled/);
learnNpc(m,'help','spawn',now+1000000,'local-player');
learnNpc(m,'greeting','spawn',now+1200000,'local-player');
assert.match(npcRecall(m),/again|You again/);
assert.equal(learnNpc(m,'greeting','spawn',now+1200001,'local-player'),false,'hold/repeated frame cannot farm learning');
const saved=saveNpcMind(m),reloaded=createNpcMind(p,saved);
assert.deepEqual([...reloaded.places],[...m.places]);assert.deepEqual([...reloaded.relationships],[...m.relationships]);
assert.equal(learnNpc(reloaded,'greeting','spawn',now+1200002,'local-player'),false,'dedupe survives reload');
for(let i=0;i<100;i++){learnNpc(m,'visit','shop:'+i,now+i*1500000,'resident-'+i);}
assert.equal(m.episodes.length,LIFE_LIMITS.episodes);assert.equal(m.places.size,LIFE_LIMITS.places);assert.equal(m.relationships.size,LIFE_LIMITS.relationships);
const damaged=createNpcMind(p,{v:1,episodes:[{kind:'danger',place:'<script>',at:1}],places:[['bad',{}]],relationships:[['__proto__',Infinity]]});
assert.equal(damaged.episodes.length,0);assert.equal(damaged.places.size,0);assert.equal(damaged.relationships.size,0);
const routine=new Set();for(let i=0;i<80;i++){const mind=createNpcMind(npcProfile('resident-'+i));routine.add(JSON.stringify(npcRoutine(mind,700,choices,{id:'home:'+i,x:i,z:0})));}
assert.ok(routine.size>1,'individual destination choices');
assert.ok(new Set(Array.from({length:80},(_,i)=>npcProfile('resident-'+i).wake)).size>30,'staggered individual routines');
assert.equal(chooseNpcPlace(m,[{...choices[0],closed:true}]),null);
console.log('NPC lives: unique personalities, adaptive preferences, bonds, persistence, bounds and routines passed');
