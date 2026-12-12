import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battlefield, battlefieldStyle } from './battlefields.mjs';
import { SECTORS } from '../space/war-core.mjs';

test('each playable sector has a unique map name and three named posts', () => {
  const names = new Set(), styles = new Set();
  for (const sector of SECTORS) {
    const f = battlefield(sector.id);
    if (sector.home) { assert.equal(f,null); continue; }
    assert.ok(f?.name && f.terrain && !names.has(f.name),sector.id);
    names.add(f.name);
    styles.add(f.style);
    const post = battlefieldStyle(f.style).posts;
    assert.deepEqual(Object.keys(post),['A','B','C']);
    assert.equal(new Set(Object.values(post)).size,3);
  }
  assert.equal(styles.size,3);
  assert.equal(battlefield('constructor'),null);
  assert.equal(battlefield(null),null);
});
