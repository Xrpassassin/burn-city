// City role people (event crews, suspects, show fans, airport travellers) are played by the scanned citizens.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const here = new URL('./', import.meta.url), read = f => readFileSync(new URL(f, here), 'utf8');
const { ROLE_LOOKS, realLook, addRealPerson, NPCS_CLASSIC } = await import('./npc-real-looks.mjs');
const models = JSON.parse(readFileSync(new URL('../assets/citizens/models.json', here), 'utf8')).models.map(m => m.id);

// 1. every role used by events.js / airport.js has a look, and every look is a real scan on disk
for (const role of ['cop', 'fire', 'medic', 'suspect', 'fan', 'traveler']) {
  assert.ok(ROLE_LOOKS[role]?.length, 'look for ' + role);
  for (const l of ROLE_LOOKS[role]) {
    assert.ok(models.includes(l.model), role + ' model ' + l.model + ' in models.json');
    for (const ext of ['.gltf', '.far.json', '.far.bin', '.far.webp']) readFileSync(new URL('../assets/citizens/' + l.model + ext, here));
    if (l.tint) assert.ok(l.tint.length === 3 && l.tint.every(v => v > .5 && v < 2.6), role + ' tint sane');
  }
}
assert.equal(realLook('cop', 3).model, 'patrol-officer');
assert.equal(realLook('nobody', 1), null);
// 2. stable per seed, varied across a crowd (a street show of 10 fans uses >= 5 scans)
assert.deepEqual(realLook('fan', 41), realLook('fan', 41));
const fans = new Set(Array.from({ length: 10 }, (_, i) => realLook('fan', i * 7919 + 11).model));
assert.ok(fans.size >= 5, 'fans mix scans: ' + [...fans]);
for (let i = 0; i < 50; i++) { const t = realLook('traveler', i).tint; assert.ok(t.every(v => v > 1.5 && v < 2.2), 'civilian tint near neutral'); }
// 3. no citizens module (node) -> null (caller keeps its primitive figure)
assert.equal(NPCS_CLASSIC, false);
assert.equal(addRealPerson('cop', 1, { x: 0, z: 0 }), null);
globalThis.window = { __cityCitizens: { ready: true, addExtra: spec => ({ ...spec, remove() {} }) } };
const got = addRealPerson('fire', 2, { x: 4, z: 5, yaw: 1 });
assert.equal(got.model, 'army-officer'); assert.equal(got.x, 4); assert.equal(got.yaw, 1); assert.ok(got.tint);
globalThis.window = { __cityCitizens: { ready: false, addExtra: () => ({}) } };
assert.equal(addRealPerson('cop', 1, { x: 0, z: 0 }), null, 'not before the crowd is up');
delete globalThis.window;

// 4. wiring: citizens draws extras in the crowd's pools (one shared far program, same near budget), owners sync + remove
const cit = read('citizens.mjs'), ev = read('events.js'), ap = read('airport.js');
assert.match(cit, /CC\.addExtra = /);
assert.match(cit, /EXTRA_CAP/);
assert.match(cit, /pickNear\(pool, cx, cz, B\.near, B\.nearR/, 'extras share the near budget');
assert.match(cit, /customProgramCacheKey = \(\) => 'vat-shared'/, 'still one far program');
assert.equal((cit.match(/customProgramCacheKey/g) || []).length, 1);
assert.match(cit, /step \/ F\.stride/, 'extras walk cycle from distance covered');
assert.match(cit, /extras\.delete\(a\)/);
assert.match(ev, /addRealPerson\(kind/);
assert.match(ev, /p\.real\.remove\(\)/);
assert.match(ev, /p\.limb && !p\.real/, 'no CPU limb posing under a real body');
assert.match(ap, /addRealPerson\('traveler'/);
assert.match(ap, /dropReal\(p\)/);
assert.match(ap, /bagIM\.setColorAt/, 'suitcases share the travellers program (instance colours)');
assert.match(read('npc-real-looks.mjs'), /get\('npcs'\) === 'classic'/);
for (const f of ['citizens.mjs', 'events.js', 'airport.js', 'npc-real-looks.mjs']) assert.doesNotMatch(read(f), /new THREE\.(Point|Spot|Directional)Light\([^)]*\)[^;]*;[^\n]*extra/i);
console.log('npc-real-looks: ok');
