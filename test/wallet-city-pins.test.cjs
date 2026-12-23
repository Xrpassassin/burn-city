'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
test('pins respect exact asset identities and add separate ancestry and payment receipts',async()=>{
 const {overlayPins}=await import('../client/js/wallet-city-pins.mjs');
 const {cityGraph,traceWallet}=await import('../client/js/wallet-city-core.mjs');
 const a='r'+('a'.repeat(27)),b='r'+('b'.repeat(27)),c='r'+('c'.repeat(27)),issuer='r'+('d'.repeat(27)),other='r'+('e'.repeat(27));
 const holdings=[{issuer,currency:'ABC',balance:'2.25'},{issuer:other,currency:'ABC',balance:'999'}];
 const r={markets:{ABC:{issuer,currency:'ABC',leaders:[]}},edges:[]};
 const file={kind:'wallet-city-pins-v1',ledger:120,wallets:[{wallet:a,holdings},{wallet:b,holdings:[]}],edges:[
 {seed:a,from:b,to:a,kind:'Activation',hash:'A'.repeat(64),amount:null,ledger:100},
 {seed:a,from:c,to:b,kind:'Activation',hash:'B'.repeat(64),amount:'20',ledger:90},
 {from:a,to:b,kind:'XRP transfer',hash:'C'.repeat(64),amount:'7',ledger:105},
 {from:a,to:b,kind:'Token transfer',hash:'D'.repeat(64),issuer:other,currency:'ABC',amount:'7',ledger:109},
 {seed:a,from:c,to:a,kind:'Activation',hash:'bad',amount:'7',ledger:110}
 ]};
 const o=overlayPins(r,file);
 assert.equal(o.pinned,1);assert.equal(o.links,3);assert.equal(r.edges.length,0);
 const g=cityGraph(o.report);
 assert.deepEqual(g.routes.map(x=>x.kind),['activation','activation','xrp']);
 assert.match(g.routes[0].receipt,/\/tx\//);
 assert.ok(traceWallet(g,a).wallets.has(c));
 assert.equal(g.wallets.get(a).assets.ABC.balance,'2.25');
});
