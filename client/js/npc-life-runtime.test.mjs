import assert from 'node:assert/strict';
const data=new Map(),handlers=new Map();
globalThis.window={localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},addEventListener:(k,f)=>handlers.set(k,f)};
globalThis.document={hidden:false,addEventListener(){}};
const {npcLife,npcObserve,flushNpcLives,cityNpcNavigation}=await import('./npc-life.mjs');
const {createCitizenLives}=await import('./npc-city-routines.mjs');
const city={streets:[{type:'line',a:{x:-30,z:-12},b:{x:30,z:-12}}],colliders:[{x:0,z:0,r:3,h:4}]};
const life={spawn:{x:-15,z:0},shops:[{id:'coffee',door:{x:15,z:0},yaw:0},{id:'arcade',door:{x:15,z:15},yaw:0}]};
window.__city=city;
const routines=createCitizenLives(city,life);
const crowd=Array.from({length:40},(_,i)=>({x:0,z:0,n:{x:-15,z:i*.3-6},hidden:false,still:2}));
for(let i=0;i<crowd.length;i++)assert.equal(routines.attach(crowd[i],'simulation-'+i,{role:'resident'}),true);
assert.equal(new Set(crowd.map(a=>a.mind)).size,40);
assert.ok(new Set(crowd.map(a=>a.home.x.toFixed(2))).size>20,'each citizen has a personal neighborhood anchor');
const nav=cityNpcNavigation();
for(let frame=0;frame<1800;frame++){
  for(const a of crowd){routines.tick(a,.05,frame*50,{id:'shop:coffee',x:15,z:0});a.x=a.n.x;a.z=a.n.z;assert.ok(nav.free(a));}
  nav.pump(5);
}
assert.ok(crowd.every(a=>a.arrived),'independent routes arrive around a real obstruction');
assert.ok(crowd.every(a=>a.mind.places.get('shop:coffee')?.visits===1),'record actual arrivals exactly once');
// Witnesses learn an incident; citizens beyond perception range do not.
window.__cityEvents={active:[{type:'fire',x:crowd[0].x,z:crowd[0].z}]};
const distant={x:500,z:500,hidden:false,still:0,mind:npcLife('distant-resident')};
routines.perceive([...crowd,distant],100000);
assert.equal(crowd[0].mind.mood,'wary');assert.equal(distant.mind.episodes.length,0);
const one=npcLife('persistent-pirate',{role:'pirate'});npcObserve(one,'music','party-ship');
assert.equal(flushNpcLives(),true);assert.ok(data.get('burn-city:aion:lives:v1').includes('persistent-pirate'));
assert.equal(npcLife('persistent-pirate'),one,'adapters share the same canonical character');
const reloaded = await import('./npc-life.mjs?reload-test');
assert.deepEqual(reloaded.npcLife('persistent-pirate').episodes,one.episodes,'batched browser save restores after reload');
assert.equal(npcLife('__proto__'),null);
// Complete pending batched save and test graceful quota failures.
window.localStorage.setItem=()=>{throw new Error('quota');};npcObserve(one,'visit','ember-bar');assert.equal(flushNpcLives(),false);
console.log('NPC runtime: 40 individual lives navigate and learn, local persistence and quota fallback passed');

