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
test('a chain city loads as its own world without a preview gate',async()=>{
 assert.equal(await loadPlanetCity('?universe=pilot',async()=>{throw new Error('no');}),null);
 const ok=await loadPlanetCity('?city=solana',async()=>({ok:true,json:async()=>sample}));
 assert.equal(ok.profile.planet,'Solara');assert.ok(ok.graph.pools.length);
 const offline=await loadPlanetCity('?planetary=1&city=sui',async()=>{throw new Error('down');});
 assert.equal(offline.profile.planet,'Suiren');
 assert.equal(offline.offline,true);
 assert.equal(offline.graph.nodes[0].symbol,'SUI');
});
test('solar travel uses a direct city route and returns to BURN City by leaving it',()=>{
 assert.equal(planetUrl('https://example.com/?pos=5&game=test&q=low&planetary=1','sui','starline').href,'https://example.com/?q=low&city=sui&arrival=starline');
 assert.equal(planetUrl('https://example.com/?city=sui&q=low','xrpl','orbit').href,'https://example.com/?q=low&arrival=orbit');
 assert.equal(planetUrl('https://example.com/','unlisted','starline'),null);
});
