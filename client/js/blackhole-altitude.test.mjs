import assert from 'node:assert/strict';
import { blackHoleAltitude } from './blackhole-altitude.mjs';
const spot=(f,R,verified=true)=>blackHoleAltitude({rooftop:100,radius:R,fraction:f,verified});
assert.equal(spot(0,2),114);
assert.equal(spot(0.965,4.4)>spot(0.6,3.8),true);
assert.equal(spot(0.6,3.8)>spot(0.1,2.2),true);
assert.equal(spot(0.965,4.4,false),116.4);
assert.equal(spot(5,4.5),spot(1,4.5));
assert.equal(spot(-1,4.5),spot(0,4.5));
// rooftop floor for the dive's close-up band (1.45 R): big unverified holes are lifted, small/verified ones unchanged
assert.equal(spot(0,48,false),100+1.5*48+8);
assert.equal(spot(0.965,47.8),100+47.8+12+50*Math.pow(0.965,0.8));
for (const [f,R,v] of [[0,48,false],[0.01,37.2,true],[0.1,39.8,true],[1,10.4,false],[0,2,false]]) assert.ok(spot(f,R,v)-1.45*R>108,`band clears roof ${f} ${R}`);
console.log('blackhole-altitude: all tests passed');
