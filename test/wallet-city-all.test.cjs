'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {syntheticReport,W}=require('./wallet-city-synthetic.cjs');
const load=()=>import('../client/js/wallet-city-all.mjs');
const hash=n=>n.toString(16).padStart(64,'0');
const receipt=n=>'https://xrpscan.com/tx/'+hash(n);
test('All tracking combines sampled movement and trades across markets without doubling XRP or losing quote legs',async()=>{
 const {allTracking,TRACKING_LAYERS}=await load(),s=syntheticReport();
 const base={kind:'XRP transfer',unit:'XRP',source:W(1),destination:W(2),amount:'12',receipt:receipt(44)};
 s.edges.push({...base,market:'BURN'},{...base,market:'IMM'},{...base,market:'IMM',kind:'Activation'});
 s.markets.IMM.swap_scope={pool:W(7)};
 s.markets.IMM.major_swaps=[{wallet:W(1),side:'Buy',token:'200',xrp:'12',hash:hash(98),at:'2026-12-05T18:00:00Z'}];
 s.markets.IMM.actor_categories={providers:[{wallet:W(5),receipt:hash(99),count:2}]};
 s.markets.IMG.burn_scope={burners:[{wallet:W(5),receipt:hash(100),amount:'2'}]};
 s.edges.push({...base,market:'BURN',receipt:'https://example.com/forged'});
 const f=allTracking(s);
 const e=f.rows.find(r=>r.receipt===receipt(44));assert.equal(f.rows.filter(r=>r.receipt===receipt(44)).length,1);
 assert.equal(e.kind,'Activation');assert.deepEqual(e.markets,['BURN','IMM']);assert.equal(TRACKING_LAYERS[e.kind],'Funding');
 const legs=f.rows.filter(r=>r.receipt===receipt(98));
 assert.deepEqual(legs.map(r=>[r.kind,r.source,r.destination,r.unit]),[
  ['AMM buy',W(7),W(1),'IMM'],['XRP buy cost',W(1),W(7),'XRP']]);
 assert.equal(f.rows.find(r=>r.receipt===receipt(99)).amount,undefined,'do not invent an LP amount');
 assert.equal(f.rows.find(r=>r.receipt===receipt(100)).kind,'Burn summary');
 assert.ok(!f.report.edges.some(r=>r.kind==='Burn summary'));
 assert.ok(!f.rows.some(r=>r.receipt.includes('example.com')));
 assert.ok(!s.markets.IMM.leaders.some(l=>l.key===W(7)),'original report and mode are unchanged');
});
test('the movement list retains every receipt even when the map caps route density',async()=>{
 const {allTracking}=await load(),s=syntheticReport();
 s.edges=Array.from({length:35},(_,i)=>({market:'IMM',source:W(1),destination:W(2),unit:'XRP',kind:'XRP transfer',amount:'1',receipt:receipt(i)}));
 const f=allTracking(s);
 assert.equal(f.rows.length,35);
 assert.equal(f.report.edges.length,3);
});

test('same-wallet connections link only positive indexed holdings, never a payment-only district or another address',async()=>{
 const {linkedHoldingsReport,heldBuildingPairs}=await import('../client/js/wallet-city-held-links.mjs');
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const s=syntheticReport();s.holder_markets=['BURN','IMM','IMG'];
 const key=W(3),positives=[{market:'BURN',balance:'42',ledger:101000},{market:'IMM',balance:'3e-5',ledger:101001},
   {market:'IMG',balance:'0',ledger:101002},{market:'INVALID',balance:'99',ledger:101002}];
 const x=linkedHoldingsReport(s,key,'Wolf',positives);
 assert.deepEqual(x.positions.map(r=>r.market),['BURN','IMM']);
 assert.deepEqual(x.report.edges,[]);
 const graph=cityGraph(x.report);
 assert.equal(graph.sites.length,2);
 const [[a,b]]=heldBuildingPairs(graph,key,'IMM');
 assert.equal(a.market,'IMM');assert.equal(b.market,'BURN');assert.equal(a.key,b.key);
 assert.deepEqual(heldBuildingPairs(graph,W(2)),[]);
 assert.deepEqual(heldBuildingPairs(cityGraph(s),key),[],'a token transfer alone does not prove a positive holding');
 assert.equal(linkedHoldingsReport(s,key,'Wolf',[positives[0]]),null);
});
