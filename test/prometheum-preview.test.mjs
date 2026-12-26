import test from 'node:test';
import assert from 'node:assert/strict';
import {TOWER,STATIONS,stepPlayer,nearbyStation,readTelemetry,normalizeHealth,normalizeRelease,proposalDraft} from '../client/prometheum/core.mjs';
test('movement constrained to deck, central hologram and station collision',()=>{
 let p={...TOWER.spawn};for(let i=0;i<100;i++)p=stepPlayer(p,0,1,.1);
 assert.ok(Math.hypot(p.x,p.z)<=TOWER.roomRadius-.45);
 p={x:0,z:9};for(let i=0;i<100;i++)p=stepPlayer(p,0,-1,.1);assert.ok(p.z>=3.1);
 assert.equal(nearbyStation({x:-7,z:7}).id,'proposals');
 assert.ok(STATIONS.every(s=>Math.hypot(s.x,s.z)<TOWER.roomRadius));
});
test('telemetry uses only fixed GET routes without credentials, redirects, mutations',async()=>{
 const hits=[];const data=await readTelemetry({now:()=>123,fetcher:async(path,opts)=>{hits.push([path,opts]);return {ok:true,json:async()=>path==='/health'?{ok:true,rooms:2,players:9}:{commit:'123456789abcdef',source:'github-volume'}};}});
 assert.deepEqual(hits.map(h=>h[0]),['/health','/api/deploy-version']);
 assert.ok(hits.every(h=>h[1].method==='GET'&&h[1].credentials==='omit'&&h[1].redirect==='error'));
 assert.deepEqual(data,{health:{rooms:2,players:9},release:{source:'github-volume',commit:'123456789abcdef'},checkedAt:123});
});
test('failed or malformed telemetry never fabricates figures',async()=>{
 assert.equal(normalizeHealth({ok:true,players:-1,rooms:2}),null);
 assert.equal(normalizeRelease({source:'<script>',commit:'not sha'}),null);
 const r=await readTelemetry({fetcher:async()=>{throw Error('unavailable');}});
 assert.equal(r.health,null);assert.equal(r.release,null);
});
test('citizen suggestions are bounded inert drafts without execution authority',()=>{
 assert.equal(proposalDraft('a','short'),null);
 assert.equal(proposalDraft('NPC station','x'.repeat(1001)),null);
 const d=proposalDraft('New arena','Please add another arena for NPCs; <script>ignored</script>');
 assert.equal(d.mayExecute,false);assert.equal(d.requiresOwnerApproval,true);assert.equal(d.status,'local-draft');
 assert.ok(d.description.includes('<script>ignored</script>'));
});
test('NPC feed reuses existing public endpoint; truncates untrusted display data',async()=>{
 const {readNpcIdeas,normalizeNpcIdeas}=await import('../client/prometheum/core.mjs');
 assert.equal(normalizeNpcIdeas({suggestions:[]}),null);
 const result=await readNpcIdeas(async(path,opts)=>{assert.equal(path,'/api/npcs/suggestions');assert.equal(opts.method,'GET');assert.equal(opts.credentials,'omit');return {ok:true,json:async()=>({schema:'burn-city-npc-suggestions/1',suggestions:[{npc:{name:'Dex'},request:'<img src=x onerror=alert(1)>',secret:'not exposed'}]})};});
 assert.deepEqual(result,[{name:'Dex',request:'<img src=x onerror=alert(1)>'}]);
});
test('original geometry constructs both modes and disposes resources',async()=>{
 const THREE=await import('../client/vendor/three/build/three.module.min.js');
 const {createPrometheum}=await import('../client/prometheum/scene.mjs');
 for(const interior of [false,true]){
   const o=createPrometheum(THREE,{interior});let meshes=0;o.root.traverse(n=>{if(n.isMesh){meshes++;assert.ok(n.geometry);}});
   assert.ok(meshes>30&&meshes<300);const scene=new THREE.Scene();scene.add(o.root);o.dispose();assert.equal(scene.children.length,0);
 }
});
