import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createEstateYardEditor} from './estates-yard-editor.mjs';
const cells=new Map();
for(let x=0;x<4;x++)for(let z=0;z<4;z++)cells.set(x+':'+z,{x,z,level:x===3?1:0});
const seed={id:'original',kind:'planter',x:0,z:0,rotation:0};
const make=()=>createEstateYardEditor({yard:{cells},level:0,defaults:[seed]});

test('a preview never places anything; occupied and locked squares reject confirmation',()=>{
 const e=make();
 assert.ok(e.choose('fence'));
 e.tap(0,0);
 assert.equal(e.snapshot().ghost.valid,false);
 assert.equal(e.confirm(),false);
 e.tap(2,1);
 assert.equal(e.confirm(),false,'2-cell fence reaches locked expansion');
 e.rotate();
 assert.equal(e.snapshot().ghost.valid,true);
 assert.equal(e.snapshot().props.length,1);
 assert.ok(e.confirm());
 assert.equal(e.snapshot().props.length,2);
 assert.ok(e.remove());
 assert.ok(e.undo());
 assert.equal(e.snapshot().props.length,2);
 assert.ok(e.redo());
 assert.equal(e.snapshot().props.length,1);
});

test('moving an upgrade piece preserves its original id; cancel and undo restore the layout',()=>{
 const e=make();
 e.select(seed.id);
 assert.equal(e.remove(),false);
 assert.ok(e.move());
 e.tap(1,1);e.rotate();
 assert.deepEqual(e.snapshot().props,[seed]);
 e.cancel();
 assert.deepEqual(e.snapshot().draft.moves,[]);
 assert.ok(e.move());
 e.tap(1,1);e.rotate();
 assert.ok(e.confirm());
 assert.deepEqual(e.snapshot().props,[{...seed,x:1,z:1,rotation:90}]);
 assert.ok(e.undo());
 assert.deepEqual(e.snapshot().props,[seed]);
 assert.ok(e.redo());
 assert.deepEqual(e.snapshot().draft.moves,[{id:seed.id,x:1,z:1,rotation:90}]);
});

test('Clear Lot removes only player placements and one Undo restores the entire build',()=>{
 const e=make();
 for(const x of [1,2]){
  assert.ok(e.choose('block'));e.tap(x,0);assert.ok(e.confirm());
 }
 const full=e.snapshot().props;
 assert.ok(e.clearPlaced());
 assert.deepEqual(e.snapshot().props,[seed]);
 assert.equal(e.clearPlaced(),false);
 assert.ok(e.undo());
 assert.deepEqual(e.snapshot().props,full);
 assert.ok(e.redo());
 assert.deepEqual(e.snapshot().props,[seed]);
});


test('copy keeps the placed piece orientation but uses a fresh identity and one undo',()=>{
 const e=make();e.select(seed.id);assert.equal(e.duplicate(),false,'upgrade defaults are not copied');
 assert.ok(e.choose('fence'));e.rotate();e.tap(1,0);assert.ok(e.confirm());
 const original=e.snapshot().selection;
 assert.ok(e.snapshot().canDuplicate);assert.ok(e.duplicate());
 assert.equal(e.snapshot().ghost.rotation,90);assert.equal(e.snapshot().ghost.kind,'fence');
 assert.equal(e.snapshot().ghost.x,null);assert.notEqual(e.snapshot().ghost.id,original.id);
 assert.equal(e.duplicate(),false,'cannot start another preview');
 e.tap(1,0);assert.equal(e.confirm(),false);e.tap(3,0);assert.equal(e.confirm(),false);
 e.tap(2,0);assert.equal(e.snapshot().ghost.valid,true);assert.equal(e.snapshot().props.length,2);
 assert.ok(e.confirm());const copied=e.snapshot().selection;
 assert.notEqual(copied.id,original.id);assert.equal(copied.rotation,90);assert.deepEqual(e.snapshot().props[1],original);
 assert.ok(e.undo());assert.deepEqual(e.snapshot().props,[seed,original]);assert.ok(e.redo());assert.deepEqual(e.snapshot().props,[seed,original,copied]);
 e.select(copied.id);assert.ok(e.duplicate());e.cancel();assert.deepEqual(e.snapshot().props,[seed,original,copied]);
});
