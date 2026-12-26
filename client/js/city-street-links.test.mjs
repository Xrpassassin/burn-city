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

test('regional preview attaches nested district streets and the airport to the main graph',async()=>{
 const {connectedStreetPreview}=await import('./city-street-links.mjs');
 const {findJunctions,buildGraph}=await import('./traffic-core.mjs');
 const c={x:0,z:0}, district={x:0,z:-175};
 const streets=[{type:'ring',c,r:62},{type:'ring',c:district,r:25},{type:'ring',c:district,r:42},
  {type:'line',a:{x:0,z:-62},b:{x:0,z:-133}}];
 const links=connectedStreetPreview({streets,hub:c,airport:{x:0,z:-335}});
 assert.deepEqual(links.map(r=>r.tag),['district-access','airport-approach']);
 assert.deepEqual(links[1].a,{x:0,z:-335});
 assert.deepEqual(links[1].b,{x:0,z:-217});
 const roads=[...streets,...links],g=buildGraph(roads,findJunctions(roads));
 function route(from,to){
  const stack=g.lanes.filter(l=>l.kind==='road'&&l.street===from),seen=new Set(stack);
  while(stack.length){const lane=stack.pop();if(lane.kind==='road'&&lane.street===to)return true;
    for(const next of lane.outs)if(!seen.has(next)){seen.add(next);stack.push(next);}
  }
  return false;
 }
 assert.ok(route(0,5)&&route(5,0),'airport has actual lane routes both ways');
 assert.ok(route(0,1)&&route(1,0),'short district outlet is wired in both directions');
 const barred=connectedStreetPreview({streets,hub:c,airport:{x:0,z:-335},isWet:(_,z)=>z<-260});
 assert.deepEqual(barred.map(r=>r.tag),['district-access'],'never cross water to force a connection');
 assert.equal(connectedStreetPreview({streets,hub:c}).length,1);
});
