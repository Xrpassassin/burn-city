import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildEstatesIslandScene} from './estates-island-scene.mjs';
import {planEstateYards,yardHasCell} from './estates-yard-grid.mjs';
import {composeEstateYardProps} from './estates-yard-props.mjs';

const catalog=JSON.parse(readFileSync(new URL('../data/estate-catalog.json',import.meta.url)));
const scene=buildEstatesIslandScene({catalog});
const yards=planEstateYards(scene);

test('all 33 real plots gain connected, disjoint land at every existing prestige level',()=>{
  assert.equal(yards.size,33);
  const seen=new Set();
  for(const [id,yard] of yards) {
    const lot=scene.lots.find(l=>l.propertyId===id);
    assert.deepEqual(yard.origin,{x:lot.position.x,z:lot.position.z});
    const cells=[...yard.cells.values()];
    for(const {x,z,level} of cells) {
      const wx=x+yard.origin.x,wz=z+yard.origin.z;
      const k=wx+':'+wz;
      assert.ok(!seen.has(k),id+' shares cell '+k);
      seen.add(k);
      if(level>0) {
        assert.ok([[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz])=>yardHasCell(yard,x+dx,z+dz,level)));
        assert.equal(yardHasCell(yard,x,z,level-1),false);
      }
      assert.equal(yardHasCell(yard,x,z,5),true);
      for(const road of scene.roads) {
        const w=road.orientation==='x'?road.dimensions.length:road.dimensions.width;
        const d=road.orientation==='x'?road.dimensions.width:road.dimensions.length;
        assert.ok(wx>=road.position.x+w/2+1||wx+1<=road.position.x-w/2-1||
                  wz>=road.position.z+d/2+1||wz+1<=road.position.z-d/2-1,id+' crowds '+road.id);
      }
      for(const dx of [0,1]) for(const dz of [0,1])
        assert.ok(((wx+dx)/138.5)**2+((wz+dz)/148.5)**2<=1);
    }
    for(let level=1;level<=5;level++) {
      assert.ok(cells.filter(c=>c.level===level).length>=30,id+' gains too little usable space');
      const connected=new Set(cells.filter(c=>c.level===0).map(c=>c.x+':'+c.z));
      const queue=[...connected];
      for(let i=0;i<queue.length;i++) {
        const [x,z]=queue[i].split(':').map(Number);
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const k=(x+dx)+':'+(z+dz);
          if(!connected.has(k)&&yardHasCell(yard,x+dx,z+dz,level)) {
            connected.add(k);
            queue.push(k);
          }
        }
      }
      assert.equal(connected.size,cells.filter(c=>c.level<=level).length);
    }
  }
  assert.deepEqual(planEstateYards(buildEstatesIslandScene({catalog})),yards);
});

test('moving or rotating an upgrade prop preserves its identity, does not duplicate it, and respects level and collision',()=>{
  const yard=yards.get('trailer-01');
  const [first,second]=[...yard.cells.values()].filter(c=>c.level===0&&yardHasCell(yard,c.x,c.z+1,0));
  const firstRing=[...yard.cells.values()].find(c=>c.level===1);
  const defaults=[{id:'upgrade-1-bench',kind:'bench',x:first.x,z:first.z,rotation:90}];
  const move={id:defaults[0].id,x:second.x,z:second.z,rotation:270,kind:'block'};
  const next=composeEstateYardProps({yard,level:0,defaults,moves:[move]});
  assert.deepEqual(next,[{...defaults[0],x:second.x,z:second.z,rotation:270}]);
  const block={id:'new-block',kind:'block',x:firstRing.x,z:firstRing.z,rotation:0};
  assert.equal(composeEstateYardProps({yard,level:0,defaults,placed:[block]}),null);
  assert.equal(composeEstateYardProps({yard,level:1,defaults,placed:[block]}).length,2);
  assert.equal(composeEstateYardProps({yard,level:1,defaults,placed:[block,block]}),null);
  assert.equal(composeEstateYardProps({yard,level:1,defaults,placed:[block,{...block,id:'different'}]}),null);
  assert.equal(composeEstateYardProps({yard,level:1,defaults,moves:[{...move,id:'unknown'}]}),null);
  assert.equal(composeEstateYardProps({yard,level:1,defaults,moves:[{...move,x:1000}]}),null);
  assert.equal(composeEstateYardProps({yard,level:1,defaults,placed:[{...block,kind:'constructor'}]}),null);
  assert.equal(composeEstateYardProps({yard,level:Infinity,defaults}),null);
});
