import assert from 'node:assert/strict';
import {tackleStock, TACKLE_FLOOR_ELEVATION} from './shop-fitouts.mjs';
import {SHOP_WALLS,SHOP_FURNITURE} from './walk-in-shop-core.mjs';
const parts=tackleStock({box:(...def)=>({kind:'box',def}),cyl:(...def)=>({kind:'cyl',def})});
// The visual boards clear the existing .18m shore plane, without changing the
// walking/collision layout. The underlying slab is merely a visible finish.
const floor=parts[0].def;assert.equal(floor[0],8.3);assert.equal(floor[2],6.64);
assert.equal(floor[4]+floor[1]/2,TACKLE_FLOOR_ELEVATION);
assert.ok(TACKLE_FLOOR_ELEVATION>.18&&TACKLE_FLOOR_ELEVATION<.21);
// Front facade detail stays flush to the existing side walls and never narrows
// the open doorway. Roof and furniture collision dimensions remain separate.
const facade=parts.filter(p=>p.kind==='box'&&p.def[5]>3.50);
assert.equal(facade.length,22);
for(const {def:[w,h,d,x,y,z]} of facade){
 assert.ok(Math.abs(x)-w/2>=1.21-1e-8,'detail encroaches on door');
 assert.ok(Math.abs(x)+w/2<4.18+1e-8,'detail exceeds front wall');
 assert.ok(z-d/2>=3.48&&z+d/2<=3.58,'detail must remain a flush finish');
 assert.ok(y-h/2>=0&&y+h/2<3.1,'detail must remain within wall height');
}
const rods=parts.filter(p=>p.kind==='cyl'&&p.def[5]<-3);
assert.equal(rods.length,18);
for(const {def:[rt,rb,h,x,y,z]} of rods){
 const r=Math.max(rt,rb);assert.ok(Math.abs(x)+r<1.7&&z-r>-3.18&&z+r<-2.58,'display must stay in inaccessible gap behind counter');
 assert.ok(y-h/2>1.65&&y+h/2<3.3);
}
assert.equal(SHOP_WALLS.length,7);assert.equal(SHOP_FURNITURE.length,3);
console.log('Tackle facade, shoreline floor and rod display stay within architectural bounds.');
