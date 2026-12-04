import assert from 'node:assert/strict';
import { entryPlan } from './entry.mjs';
import { emptySave } from './rpg-core.mjs';
const fresh = emptySave(), done = { ...emptySave(), tutorial: { done: true, skipped: false, step: 11 } };
// the Descent Gate: straight into Dawnmere at the mouth spawn, never the tutorial, save untouched, returns to the gate
const g = entryPlan('?from=crossroads&entry=vale', fresh);
assert.deepEqual([g.vale, g.gate, g.spawn, g.guide, g.resetTut, g.back], [true, true, 'mouth', false, false, 'vale']);
assert.deepEqual(fresh.tutorial, { done: false, skipped: false, step: 0 }, 'entryPlan never writes the save');
assert.equal(entryPlan('?entry=vale&tut', fresh).guide, false, '?tut cannot pull a gate entry into the tutorial');
assert.equal(entryPlan('?entry=vale&tut', fresh).resetTut, false);
assert.equal(entryPlan('?entry=vale&poi=ashwick', fresh).spawn, 'saved');
// the Ember Stair (unchanged): ruin + tutorial until done/skipped
const s = entryPlan('?from=crossroads', fresh);
assert.deepEqual([s.vale, s.spawn, s.guide, s.back], [false, 'ruin', true, 'ruin']);
assert.equal(entryPlan('?from=crossroads', done).guide, false);
assert.equal(entryPlan('?tut', done).guide, true); assert.equal(entryPlan('?tut', done).resetTut, true);
// a reload after climbing out (?world=1) resumes in the world at the saved spot
const w = entryPlan('?world=1', fresh); assert.deepEqual([w.vale, w.gate, w.spawn, w.guide, w.back], [true, false, 'saved', false, 'ruin']);
assert.equal(entryPlan(new URLSearchParams('entry=vale'), null).vale, true);
console.log('undercroft entry ok');
