import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CIVILIZATIONS} from '../client/js/universe-catalog.mjs';
import {cityShareUrl,chooseUniverseEntry,readHome,saveHome,HOME_KEY} from '../client/js/universe-entry.mjs';

test('every catalog city has a clean stable URL with no session or camera state',()=>{
 for(const c of CIVILIZATIONS){
  const link=new URL(cityShareUrl('https://example.test/preview/?city=solana&wallet=abc&cam=other#jump',c.id));
  assert.equal(link.href,'https://example.test/preview/?city='+c.id);
 }
 assert.equal(cityShareUrl('https://example.test','../../elsewhere'),null);
});

test('explicit deep links win without overwriting home, including an explicit BURN City override',()=>{
 assert.deepEqual(chooseUniverseEntry('?city=solana',{home:'base',restored:true}),{city:'solana',notice:null,wave:false,load:true});
 assert.deepEqual(chooseUniverseEntry('?city=base',{home:'solana'}),{city:'base',notice:null,wave:true,load:true});
 assert.equal(chooseUniverseEntry('?city=xrpl',{home:'sui'}).load,false);
 assert.equal(chooseUniverseEntry('',{home:'sui'}).city,'sui');
 for(const id of ['avalanche','bnb','constructor','https://bad.test']){
  const start=chooseUniverseEntry('?city='+encodeURIComponent(id),{home:'solana'});
  assert.equal(start.city,null);assert.match(start.notice,/BURN City/);
 }
});

test('saved home cannot hijack an experience return or a shared camera link',()=>{
 for(const p of ['game=chicken-run','mode=explore','view=BURN','cam=1,2,3','replay=1','from=airport']){
  assert.equal(chooseUniverseEntry('?'+p,{home:'sui'}).city,null,p);
 }
 assert.equal(chooseUniverseEntry('',{home:'sui',restored:true}).city,null);
 assert.equal(chooseUniverseEntry('?universe=pilot&universeWave=2').load,true);
});

test('home changes only by explicit save and unavailable storage fails closed',()=>{
 const map=new Map();
 const get=()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)});
 assert.equal(readHome(get),'xrpl');
 assert.ok(saveHome('solana',get));assert.equal(readHome(get),'solana');
 chooseUniverseEntry('?city=sui',{home:readHome(get)});
 assert.equal(readHome(get),'solana');
 assert.equal(saveHome('bnb',get),false);
 assert.equal(map.get(HOME_KEY),'solana');
 assert.ok(saveHome('xrpl',get));assert.equal(map.size,0);
 assert.equal(readHome(()=>{throw Error('off');}),'xrpl');
 assert.equal(saveHome('solana',()=>{throw Error('off');}),false);
});
