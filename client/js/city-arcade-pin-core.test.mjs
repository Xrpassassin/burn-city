import test from 'node:test';
import A from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arcadePinSite,ARCADE_PIN,sameArcadePose} from './city-arcade-pin-core.mjs';
import {layoutShops,shopPropFootprints} from './cityprops-core.mjs';
import {arcadeApproach,arcadeDistance,ARCADE_USE_RADIUS} from './arcade-cabinet-core.mjs';
const raw=readFileSync(new URL('../data.js',import.meta.url),'utf8'),eco=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
const a=ARCADE_PIN.canonical,s=Math.sin(a.yaw),c=Math.cos(a.yaw),spot={p:{x:a.x-s*6.3,z:a.z-c*6.3},rx:s,rz:c};
const base={scene:'xrpl',tier:'low',eco,legacy:ARCADE_PIN.legacy,spots:[spot],free:()=>true,surface:()=>true};
test('existing medium/high physical anchor and all cabinet positions derive from the same pose',()=>{
 const pin=arcadePinSite(base);
 A.equal(pin.site,spot);A.equal(pin.pose,a);A.equal(pin.claim.r,6.4);A.ok(Math.abs(Math.hypot(pin.claim.x-a.x,pin.claim.z-a.z)-4.5)<1e-9);
 const layout=layoutShops([{...pin.pose,id:'arcade'}]);
 A.equal(layout.arcade.length,3);A.deepEqual(layout.arcade.at(-1),ARCADE_PIN.cabinet);A.deepEqual(arcadeApproach(layout.arcade.at(-1)),ARCADE_PIN.approach);
 A.ok(Math.hypot(ARCADE_PIN.approach.x+27.916917635446982,ARCADE_PIN.approach.z-94.38665871865763)<1e-9);
 const props=shopPropFootprints(layout);
 A.ok(props.every(p=>arcadeDistance(ARCADE_PIN.approach,{x:p.x,y:0,z:p.z})>p.r+ARCADE_USE_RADIUS));
});
test('only exact XRPL low legacy is eligible; mismatch or unavailable target preserves existing shop',()=>{
 for(const delta of [{scene:'sui'},{tier:'medium'},{tier:'high'},{eco:{nodes:[],pools:[]}},{legacy:a},{spots:[]},{spots:[null,{}, {p:{x:NaN,z:0},rx:0,rz:1}]},{spots:[spot,spot]},{free:()=>false},{surface:()=>false},{legacy:{...base.legacy,yaw:.2}},{legacy:{x:NaN,z:0,yaw:0}}])A.equal(arcadePinSite({...base,...delta}),null);
 A.ok(sameArcadePose(a,{...a}));A.equal(sameArcadePose(a,{...a,z:a.z+.01}),false);
});
