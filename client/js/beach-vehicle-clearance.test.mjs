import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBeachCityInvariants} from './beach-city-invariants.mjs';
import {BEACH_PEDESTRIAN,BEACH_DISPLAY,beachBoxDistance,beachFleetSlots,certifyBeachDisplayClearance} from './beach-vehicle-clearance.mjs';
import {createBeachVisitorWorld,BEACH_VISITORS} from './beach-visitor-life.mjs';
import {followBeachRoute} from './beach-traffic-route.mjs';
const parse=name=>{const s=readFileSync(new URL('../'+name,import.meta.url),'utf8');return JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1));};
const invariant=buildBeachCityInvariants(parse('data.js'),parse('launchpad.js'));
const g=invariant.preEstatePlacement.geometry;
const point=(u,v)=>({x:g.origin.x+u*g.side.x+v*g.dir.x,z:g.origin.z+u*g.side.z+v*g.dir.z});
test('exact rectangle distances handle overlap, touch, parallel and rotated edge geometry',()=>{
 const a={x:0,z:0,yaw:0,width:2,len:4};
 assert.equal(beachBoxDistance(a,{...a,x:1}),0);
 assert.equal(beachBoxDistance(a,{...a,x:2}),0);
 assert.equal(beachBoxDistance(a,{...a,x:3}),1);
 assert.equal(beachBoxDistance(a,{...a,z:6}),2);
 assert.equal(beachBoxDistance(a,{...a,x:4,z:5,yaw:Math.PI/2}),Math.sqrt(1**2+2**2));
 assert.equal(beachBoxDistance(a,{...a, width:NaN}),null);
});
test('actual published beach old corridor permits a grazed corner; corrected full body is clear across entire decorative sweep',()=>{
 assert.equal(BEACH_PEDESTRIAN.halfWidth+BEACH_PEDESTRIAN.radius,2);
 assert.equal(BEACH_DISPLAY.arrival.len,4);assert.equal(BEACH_DISPLAY.arrival.width,2.2);assert.equal(beachFleetSlots().length,5);
 const old=certifyBeachDisplayClearance(g,{halfWidth:1.78}),next=certifyBeachDisplayClearance(g);
 assert.ok(old.arrivalClearance<0&&!old.arrivalClear,'old allowed center space intersects the swept chassis+body');
 assert.ok(next.arrivalClearance>.08&&next.arrivalClearance<.1&&next.arrivalClear);
 assert.ok(next.parkedClear&&next.parkedClearance>3.8);
 assert.equal(next.sweepCount,g.route.length-1);assert.equal(next.parkedCount,5);assert.deepEqual(next,invariant.displayVehicles);assert.equal(invariant.authority,false);
 // Independent dense samples of the actual interpolation corroborate exact
 // sweep lower bound; this does not replace the analytic proof above.
 const corridor={...point(0,(BEACH_PEDESTRIAN.minZ+BEACH_PEDESTRIAN.maxZ)/2),yaw:Math.atan2(g.dir.x,g.dir.z),width:2*BEACH_PEDESTRIAN.halfWidth,len:BEACH_PEDESTRIAN.maxZ-BEACH_PEDESTRIAN.minZ};
 let dense=Infinity;
 for(let i=0;i<=2048;i++){const p=followBeachRoute(g.route,i/2048);
  const car={...p,len:BEACH_DISPLAY.arrival.len,width:BEACH_DISPLAY.arrival.width};
  dense=Math.min(dense,beachBoxDistance(corridor,car)-BEACH_PEDESTRIAN.radius);
  assert.ok(Math.abs(beachBoxDistance(corridor,car)-beachBoxDistance(corridor,{...car,yaw:car.yaw+Math.PI}))<1e-10);
 }
 assert.ok(dense>=next.arrivalClearance-1e-10&&dense-next.arrivalClearance<.005);
});
test('bad entrant into protected pedestrian corridor fails closed; malformed route not admitted',()=>{
 const bad=structuredClone(g);bad.route.push(point(0,12));
 const blocked=certifyBeachDisplayClearance(bad);
 assert.ok(blocked.parkedClear&&!blocked.arrivalClear&&blocked.arrivalClearance<=0);
 for(const route of [[],[g.origin,g.origin],[g.origin,{x:Infinity,z:0}]])assert.equal(certifyBeachDisplayClearance({...g,route}),null);
 assert.equal(certifyBeachDisplayClearance({...g,dir:{x:0,z:0}}),null);
 assert.equal(certifyBeachDisplayClearance({...g,side:{x:-g.side.x,z:-g.side.z}}),null);
});
test('actual named lane centers and routes remain, full avatar footprint stays within walkway even during separation',()=>{
 const w=createBeachVisitorWorld({...g,isDry:()=>true});
 assert.equal(w.profiles.length,3);
 for(const p of BEACH_VISITORS){assert.ok(w.segment(w.point(p.lane,2.8),w.point(p.lane,Math.max(...p.stops))));}
 for(const sign of [-1,1]){
  assert.ok(w.safe(w.point(sign*1.57,3)));
  assert.equal(w.safe(w.point(sign*1.77,3)),false);
  assert.equal(w.segment(w.point(sign*1.15,3),w.point(sign*1.77,3)),false);
 }
});
