import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTS, TILE, SERVICES, walkStation, nearbyService, isWalkable } from './pilot-station-core.mjs';

test('three distinct stations have connected, usable services and walkable spawns', () => {
  assert.equal(new Set(Object.values(PORTS).map(p=>p.cells.map(c=>[c.x,c.z].join(':')).join('|'))).size, 3);
  for (const p of Object.values(PORTS)) {
    assert.ok(isWalkable(p, p.start.x, p.start.z));
    assert.deepEqual(Object.keys(p.terminals).sort(), Object.keys(SERVICES).sort());
    const queue = [[Math.round(p.start.x / TILE), Math.round(p.start.z / TILE)]], seen = new Set();
    while (queue.length) {
      const [x,z] = queue.shift(), k = [x,z].join(':');
      if (seen.has(k) || !isWalkable(p, x*TILE, z*TILE)) continue;
      seen.add(k); queue.push([x+1,z],[x-1,z],[x,z+1],[x,z-1]);
    }
    assert.equal(seen.size,p.cells.length);
    for(const s of Object.values(p.terminals)) assert.equal(nearbyService(p,s.x,s.z)?.id,s.id);
  }
});
test('walking slides along station boundary and cannot leave sealed rooms', () => {
  for(const p of Object.values(PORTS)) {
    let state = p.start;
    for(let i=0;i<80;i++) {
      state=walkStation(p,state,{x:1,z:0,run:true},.075);
      assert.ok(isWalkable(p,state.x,state.z));
    }
    assert.ok(Math.abs(state.x-p.start.x)<TILE);
    const moved=walkStation(p,p.start,{x:0,z:1},.05);
    assert.ok(moved.z>p.start.z);
  }
});
