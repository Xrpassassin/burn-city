import test from 'node:test';
import assert from 'node:assert/strict';
import { plazaStreetLinks } from './city-street-links.mjs';
import { buildGraph, findJunctions, LIMIT, distToStreet } from './traffic-core.mjs';
const center={x:0,z:0};
const inner={type:'ring',c:center,r:40},outer={type:'ring',c:center,r:62};
const existing={type:'line',a:{x:62,z:0},b:{x:130,z:0}};
const streets=[inner,outer,existing];
const fixture={inner,outer,streets,plaza:{x:0,z:52}};
test('deterministic local streets maintain separation and plaza arrival',()=>{
  const links=plazaStreetLinks(fixture);
  assert.equal(links.length,2);
  assert.deepEqual(plazaStreetLinks(fixture),links);
  for(const link of links){
    assert.ok(distToStreet(link,0,52)>=14);
    assert.ok(distToStreet(existing,link.b.x,link.b.z)>=17);
    assert.ok(Math.abs(Math.hypot(link.a.x,link.a.z)-40)<.001);
    assert.ok(Math.abs(Math.hypot(link.b.x,link.b.z)-62)<.001);
  }
  assert.ok(Math.hypot(links[0].b.x-links[1].b.x,links[0].b.z-links[1].b.z)>85);
});
test('existing traffic graph can travel from the collector to plaza streets and back',()=>{
  const links=plazaStreetLinks(fixture), all=streets.concat(links);
  const g=buildGraph(all,findJunctions(all));
  const road=si=>g.lanes.filter(l=>l.kind==='road'&&l.street===si);
  function reachable(start,dest){
    const visited=new Set(), open=[...start];
    while(open.length){const l=open.pop();if(visited.has(l))continue;visited.add(l);
      if(dest.includes(l))return true;open.push(...l.outs);
    }return false;
  }
  assert.equal(g.juncs.filter(j=>j.s.includes(0)).length,2);
  for(let i=streets.length;i<all.length;i++){
    assert.equal(road(i).length,2);
    assert.ok(road(i).every(l=>l.limit===LIMIT.quarter&&!l.dead));
  }
  assert.ok(reachable(road(2),road(0)));
  assert.ok(reachable(road(0),road(2)));
});
test('blocked or malformed sites fail closed instead of paving through an obstacle',()=>{
  assert.deepEqual(plazaStreetLinks({...fixture,colliders:[{x:0,z:0,r:70}]}),[]);
  assert.deepEqual(plazaStreetLinks({...fixture,outer:{...outer,r:41}}),[]);
});
