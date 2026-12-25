import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {shipNeonEnabled,LEGACY_SHIP_PALETTE,NEON_SHIP_PALETTE,shipIsWhale,shipLegacyClass,shipVisualClass,shipNaturalScale,shipWhaleScale,installShipNeon,selfPaymentLoop,shipDirection,shipEstimated,LOOP_LABEL,LOOP_NOTE} from './amm-ship-neon.mjs';
import {clampShipScale} from './amm-tube-core.mjs';
const pool={tvl_xrp:1e5};
const make=(xrp,opts={})=>({pool,xrp,kind:'OfferCreate',arb:false,hops:1,...opts});
test('actual trade type palette, whale loop green and rollback legacy',()=>{
 const events=[make(1),make(501),make(9,{hops:3}),make(8,{arb:true,kind:'Payment'}),make(4000),make(4000,{arb:true,kind:'Payment',hops:3})];
 assert.deepEqual(events.map(e=>shipVisualClass(e,500,true)),['swap','big','route','arb','whale','arb']);
 assert.deepEqual(events.map(e=>shipVisualClass(e,500,false)),['swap','big','route','arb','whale','whale']);
 assert.deepEqual(events.map(e=>shipLegacyClass(e,500)),['swap','big','route','arb','whale','whale']);
 assert.equal(shipVisualClass(make(8,{arb:true}),500,true),'swap','no green on unqualified non-Payment');
 assert.equal(selfPaymentLoop(make(8,{arb:'true',kind:'Payment'})),false);
 assert.equal(new Set(Object.values(NEON_SHIP_PALETTE)).size,5);
 assert.equal(NEON_SHIP_PALETTE.arb,0x21ff65);assert.equal(LEGACY_SHIP_PALETTE.arb,0xffc64a);
 assert.equal(shipIsWhale(make(2999)),false);assert.equal(shipIsWhale(make(3000)),true);
 assert.equal(shipNeonEnabled(new URLSearchParams('')),true);assert.equal(shipNeonEnabled(new URLSearchParams('tx-neon=0')),false);
 assert.match(LOOP_LABEL,/possible arbitrage/);assert.match(LOOP_NOTE,/does not establish profit or automated trading/);
});
test('value-derived original bounded scale independent of palette and route',()=>{
 let last=0;
 for(const xrp of [.0001,.01,1,10,100,501,3000,1e12]){
  const e=make(xrp),sc=shipNaturalScale(xrp),natural=shipWhaleScale(sc,shipIsWhale(e));
  assert.equal(sc,Math.min(4,Math.max(.45,.45+.55*Math.log10(1+xrp))));
  assert.ok(natural>=last&&natural<=5);last=natural;
  assert.equal(clampShipScale(natural,1.4),clampShipScale(shipWhaleScale(sc,shipIsWhale({...e,kind:'Payment',arb:true})),1.4));
 }
 assert.ok(clampShipScale(shipNaturalScale(.01),1.4)<clampShipScale(shipNaturalScale(501),1.4));
});
test('emission uses existing shader material only; rollback does nothing',()=>{
 const off={onBeforeCompile:()=>{},customProgramCacheKey:()=>''},orig=off.onBeforeCompile;
 assert.equal(installShipNeon(off,false),off);assert.equal(off.onBeforeCompile,orig);
 const on={};assert.equal(installShipNeon(on,true),on);
 const shader={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <emissivemap_fragment>'};
 on.onBeforeCompile(shader);
 assert.ok(shader.vertexShader.includes('attribute float shipAccent;'));
 assert.ok(shader.vertexShader.includes('vShipAccent = shipAccent;'));
 assert.ok(shader.vertexShader.includes('varying float vShipAccent;'));
 assert.ok(shader.fragmentShader.includes('varying float vShipAccent;'));
 assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance += diffuseColor.rgb * vShipAccent * 0.65;'));
 assert.equal(on.customProgramCacheKey(),'amm-ship-neon-v2');
 const app=readFileSync(new URL('./app.js',import.meta.url),'utf8');
 assert.match(app,/new THREE.InstancedMesh\(hoverGeo,installShipNeon\(/);
 assert.ok(app.includes("g.setAttribute('shipAccent',new THREE.BufferAttribute(new Float32Array(n).fill(accent),1))"));
 assert.ok(app.includes('.translate(-.15,-.12,.5),.6,.6,.7,1)'));
 assert.ok(app.includes('.translate(-.15,-.12,-.5),.6,.6,.7,1)'));
 assert.match(app,/cars\.setColorAt\(i,SHIPC\[visualKind\]\)/);
 assert.match(app,/window\.__cityEvent\('swap',e,kind\)/,'gameplay retains existing class');
 assert.match(app,/sc:GLASS_TUBES\?clampShipScale\(sc0,b.r\):sc0/);
 assert.match(app,/c\.getPoint\(uu,_v\);c\.getTangent\(uu,_t\);if\(!s.fwd\)_t.negate\(\)/);
 const live=readFileSync(new URL('./live.js',import.meta.url),'utf8');
 assert.match(live,/const arb=tx\.TransactionType==='Payment'&&tx\.Account===tx\.Destination,hops=touched.size/);
 const relay=readFileSync(new URL('../../server/eco.js',import.meta.url),'utf8');
 assert.match(relay,/const arb = tx\.TransactionType === 'Payment' && tx\.Account === tx\.Destination, hops = touched.size/);
});

test('ship direction must be justified by one valid pool leg and never conflict',()=>{
 const p={a:'XRP',b:'BURN'};
 assert.equal(shipDirection({from:'XRP',to:'BURN'},p),true);
 assert.equal(shipDirection({from:'BURN',to:'XRP'},p),false);
 assert.equal(shipDirection({to:'BURN'},p),true);
 assert.equal(shipDirection({from:'BURN'},p),false);
 assert.equal(shipDirection({from:'unknown',to:'BURN'},p),true);
 assert.equal(shipDirection({from:'unknown',to:'unknown'},p),null);
 assert.equal(shipDirection({from:'XRP',to:'XRP'},p),null);
 assert.equal(shipDirection({},{}),null);
 assert.equal(shipDirection({from:'XRP'}, {a:'XRP',b:'XRP'}),null);
 assert.equal(shipEstimated({},p),false);
 assert.equal(shipEstimated({estimate:true},p),true);
 assert.equal(shipEstimated({},{a:'IMM',b:'BURN'}),true);
 assert.equal(shipEstimated({estimate:false},{a:'IMM',b:'BURN'}),false);
 const app=readFileSync(new URL('./app.js',import.meta.url),'utf8');
 assert.match(app,/if\(TX_NEON&&observed===null\)\{if\(wh&&!e.replay\)whaleToast\(e,-1,b.p\);if\(window.__cityEvent&&!e.replay\)window.__cityEvent\('swap',e,kind\);return\}/,'unknown direction retains real event dispatch, but does not create a ship');
});
