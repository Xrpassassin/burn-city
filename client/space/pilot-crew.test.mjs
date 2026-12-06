import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CREW_ROSTER, WING_CAPACITY, createWing, hirePilot, releasePilot, setWingOrder,
  pilotProgress, awardWingXp, unlockPilotSkill, wingContribution,
} from './pilot-crew.mjs';

test('hiring spends whole game credits, refuses duplicates and enforces the wing limit', () => {
  const empty = createWing();
  const [first, second, third, fourth, fifth] = CREW_ROSTER;
  for (const credits of [first.cost - 1, Infinity, NaN, -20, first.cost + .5]) {
    assert.equal(hirePilot(empty, first.id, credits).ok, false);
  }
  const hired = hirePilot(empty, first.id, 400);
  assert.equal(hired.credits, 400 - first.cost);
  assert.equal(hired.wing.pilots[0].id, first.id);
  assert.equal(empty.pilots.length, 0);
  assert.equal(hirePilot(hired.wing, first.id, 400).error, 'already-hired');
  const pair = hirePilot(hired.wing, second.id, 400).wing;
  assert.equal(hirePilot(pair, third.id, 400, 2).error, 'wing-full');
  const next = hirePilot(hirePilot(pair, third.id, 400).wing, fourth.id, 400).wing;
  assert.equal(next.pilots.length, WING_CAPACITY);
  assert.equal(hirePilot(next, fifth.id, 400).error, 'wing-full');
  assert.equal(hirePilot(releasePilot(next, first.id), fifth.id, 400).ok, true);
});

test('engage, defend, mine and retreat change actual fleet contributions', () => {
  const wing = createWing({ pilots: [{ id: 'rook-sato' }, { id: 'mara-vale' }, { id: 'tess-flint' }] });
  const escort = wingContribution(wing, 'all');
  const engage = wingContribution(setWingOrder(wing, 'engage'), 'all');
  const defend = wingContribution(setWingOrder(wing, 'defend'), 'all');
  const mine = wingContribution(setWingOrder(wing, 'mine'), 'all');
  const retreat = wingContribution(setWingOrder(wing, 'retreat'), 'all');
  assert.ok(engage.damage > escort.damage && engage.guard < escort.guard);
  assert.ok(defend.guard > escort.guard && defend.damage < escort.damage);
  assert.ok(mine.mining > escort.mining && mine.damage < escort.damage);
  assert.equal(retreat.damage + retreat.guard + retreat.mining, 0);
  assert.equal(engage.pilots.length, wing.pilots.length);
});

test('crew earn engagement XP, learn role branches, and apply gated effects', () => {
  const rookie = hirePilot(createWing(), 'rook-sato', 70).wing;
  assert.equal(unlockPilotSkill(rookie, 'rook-sato', 'afterburn').error, 'level-required');
  const trained = awardWingXp(rookie, 105);
  assert.deepEqual(pilotProgress(trained.pilots[0]), { xp: 105, level: 3, skillPoints: 2, nextLevelXp: 200 });
  assert.equal(unlockPilotSkill(trained, 'rook-sato', 'afterburn').error, 'prerequisite-required');
  assert.equal(unlockPilotSkill(trained, 'rook-sato', 'survey').error, 'wrong-role');
  const foundation = unlockPilotSkill(trained, 'rook-sato', 'focus-fire').wing;
  const upgraded = unlockPilotSkill(foundation, 'rook-sato', 'afterburn');
  assert.equal(upgraded.ok, true);
  assert.equal(pilotProgress(upgraded.wing.pilots[0]).skillPoints, 0);
  assert.equal(unlockPilotSkill(upgraded.wing, 'rook-sato', 'formation').error, 'not-enough-skill-points');
  assert.ok(wingContribution(upgraded.wing).damage > wingContribution(rookie).damage);
  assert.equal(awardWingXp(setWingOrder(rookie, 'retreat'), 300).pilots[0].xp, 0);
  assert.equal(awardWingXp(rookie, 300, 'mining').pilots[0].xp, 0);
  assert.equal(awardWingXp(setWingOrder(rookie, 'mine'), 300, 'mining').pilots[0].xp, 300);
});

test('saved rosters ignore invalid configuration, unearned skills, and duplicate crew', () => {
  const restored = createWing({
    order: '__proto__',
    pilots: [
      { id: 'invalid' },
      { id: 'iva-basalt', xp: 200, skills: ['bulwark', 'screen', 'deep-core', 'screen', 'formation'] },
      { id: 'iva-basalt', xp: 710 },
      { id: 'oren-ash', xp: '710', skills: ['survey', 'formation'] },
    ],
  });
  assert.equal(restored.order, 'escort');
  assert.deepEqual(restored.pilots.map(p => ({ id: p.id, xp: p.xp, skills: p.skills })), [
    { id: 'iva-basalt', xp: 200, skills: ['formation', 'screen'] },
    { id: 'oren-ash', xp: 0, skills: [] },
  ]);
  assert.deepEqual(createWing(JSON.parse(JSON.stringify(restored))), restored);
});

test('late-tree training consumes two points and wing bonuses have a global ceiling', () => {
  const wing = createWing({ order: 'defend', pilots: [
    { id: 'iva-basalt', xp: 330, skills: ['formation', 'screen', 'bulwark'] },
    { id: 'mara-vale', xp: 330, skills: ['formation', 'screen', 'bulwark'] },
    { id: 'rook-sato', xp: 330, skills: ['formation', 'intercept'] },
  ] });
  assert.equal(pilotProgress(wing.pilots[0]).skillPoints, 0);
  assert.equal(wingContribution(wing).guard, .55);
  assert.equal(awardWingXp(wing, Number.MAX_SAFE_INTEGER).pilots[0].xp, 710);
  assert.equal(pilotProgress(awardWingXp(wing, Number.MAX_SAFE_INTEGER).pilots[0]).nextLevelXp, null);
  const miners = createWing({ order: 'mine', pilots: [
    { id: 'tess-flint', xp: 710, skills: ['formation', 'survey', 'deep-core'] },
    { id: 'oren-ash', xp: 710, skills: ['formation', 'survey', 'deep-core'] },
  ] });
  assert.equal(wingContribution(miners, 'mining').mining, .65);
});
