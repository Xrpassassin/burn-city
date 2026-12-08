import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityGraph,loadPlanetCity,planetUrl} from '../client/js/planet-city.mjs';
const cap=1e8;
const sample={chain:'solana',asOf:Date.now(),native:{id:'solana',symbol:'SOL',name:'Solana',marketCapUsd:cap},projects:[
 {id:'a',symbol:'SAME',name:'First',marketCapUsd:cap},
 {id:'b',symbol:'SAME',name:'Second',marketCapUsd:cap},
 {id:'u',symbol:'NO',name:'Unknown',marketCapUsd:null}],
 pools:[{id:'one',a:'solana',b:'a',liquidityUsd:2000,volume24hUsd:300},
 {id:'two',a:'a',b:'b',liquidityUsd:2000,volume24hUsd:100},
 {id:'unknown',a:'a',b:'u',liquidityUsd:100000}]};
test('separate asset IDs and engine geometry anchors; no synthetic market data',()=>{
 const g=cityGraph(sample,'solana');
 assert.equal(g.nodes[0].name,'XRP');assert.equal(g.nodes[0].symbol,'SOL');
 assert.equal(g.nodes.filter(n=>!n.scenery).length,3);
 assert.equal(g.nodes.filter(n=>n.scenery).length,6);
 assert.deepEqual(g.pools.map(p=>[p.a,p.b]),[['XRP','BURN'],['BURN','XRPyro']]);
 assert.equal(g.pools[1].volumeUsd,100);
 assert.equal(g.nodes[1].key,undefined);
 assert.equal(cityGraph(sample,'sui'),null);
});
test('full city entry is opt-in by query and by route capability; failures are attributed',async()=>{
 let calls=0;
 assert.equal(await loadPlanetCity('?city=solana',()=>{calls++;}),null);assert.equal(calls,0);
 const denied=await loadPlanetCity('?planetary=1&city=solana',async()=>({ok:true,json:async()=>({fullCityPreview:[]})}));assert.equal(denied,null);
 const results=[{ok:true,json:async()=>({fullCityPreview:['solana']})},{ok:true,json:async()=>sample}];
 const ok=await loadPlanetCity('?planetary=1&city=solana',async()=>results.shift());
 assert.equal(ok.profile.planet,'Solara');assert.ok(ok.graph.pools.length);
});
test('solar travel uses direct city route, dropping stale position and other game state',()=>{
 assert.equal(planetUrl('https://example.com/?pos=5&game=test&q=low','sui','starline').href,'https://example.com/?q=low&planetary=1&city=sui&arrival=starline');
 assert.equal(planetUrl('https://example.com/','unlisted','starline'),null);
});
