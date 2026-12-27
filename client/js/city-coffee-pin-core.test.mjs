import test from 'node:test';import A from 'node:assert/strict';import {readFileSync} from 'node:fs';import {coffeePinSite,COFFEE_PIN} from './city-coffee-pin-core.mjs';
const raw=readFileSync(new URL('../data.js',import.meta.url),'utf8'),eco=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
const a=COFFEE_PIN.canonical,s=Math.sin(a.yaw),c=Math.cos(a.yaw),spot={p:{x:a.x-s*6.3,z:a.z-c*6.3},rx:s,rz:c};
const base={scene:'xrpl',tier:'low',eco,legacy:COFFEE_PIN.legacy,spots:[spot],free:()=>true,surface:()=>true};
test('exact low XRPL legacy identity on current layout selects existing surveyed west slot',()=>{const r=coffeePinSite(base);A.equal(r.site,spot);A.equal(r.pose,a);A.equal(r.claim.r,6.4);A.ok(Math.hypot(r.claim.x-a.x,r.claim.z-a.z)-4.5<1e-9);});
test('wrong scene, tier, layout, legacy, missing or ambiguous slot, blocked plot all preserve baseline',()=>{for(const delta of [{scene:'sui'},{tier:'medium'},{tier:'high'},{eco:{nodes:[],pools:[]}},{legacy:a},{spots:[]},{spots:[spot,spot]},{free:()=>false},{surface:()=>false}])A.equal(coffeePinSite({...base,...delta}),null);});
