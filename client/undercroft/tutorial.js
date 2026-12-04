// Guided first-run of Vael Ithren. Skippable. Completing (or skipping and walking the exit) climbs into Dawnmere.
import * as UI from './ui.js';
import * as MAP from './ruin-map.mjs';
import { wx } from './world.js';

function keys(touch) {
  return {
    move: touch ? '<b>Left stick</b> to move, <b>drag</b> the right side to look' : '<b>WASD</b> to move, <b>click</b> the view and move the mouse to look',
    attack: touch ? '<b>⚔ Attack</b> — tap to strike, hold for a heavy blow' : '<b>LMB</b> to attack (hold for a heavy blow)',
    block: touch ? '<b>🛡 Block</b> — hold to guard; release just as a blow lands for a perfect block' : '<b>RMB</b> to block (time it just before a hit to stagger the foe)',
    dodge: touch ? '<b>Double-tap or swipe</b> the right side to roll (or tap ➶)' : '<b>Space</b> to roll / dodge',
    spell: touch ? '<b>🔥 Firebolt</b> spends Magicka' : '<b>1</b> or <b>Q</b> to cast Firebolt',
    bow: touch ? 'Swap to a bow with <b>⇄</b>, then <b>hold Attack</b> to draw and release to loose' : 'Swap to a bow with <b>X</b>, then <b>hold LMB</b> to draw and release to loose',
    lock: touch ? 'At a locked chest, follow the prompt to pick the tumblers' : 'Use a locked chest (<b>E</b>) and set each tumbler in the sweet zone',
    puzzle: 'In the sanctum, light the pedestals in the right order to open the lumen gate',
    loot: 'Open a chest and <b>equip</b> something from the inventory (☰ or Tab)',
    boss: 'Wake the Hollow King in the throne — watch the tells, dodge, and strike',
    climb: 'The way out is open. Climb the stair and step into the light of Ithren',
  };
}

export const STEPS = ['move', 'attack', 'block', 'dodge', 'spell', 'bow', 'lock', 'puzzle', 'loot', 'boss', 'climb'];

const HINT = {
  move: 'Take a few steps and look around.',
  attack: 'Land a blow on the risen dead — or practice a swing.',
  block: 'Raise your guard, then lower it.',
  dodge: 'Roll once.',
  spell: 'Loose a Firebolt.',
  bow: 'Draw and loose an arrow (a hunting bow is granted if you have none).',
  lock: 'Pick the lock on a chest, or skip if you have no picks and come back.',
  puzzle: 'Solve the pedestal puzzle, or press on if it is already open.',
  loot: 'Take loot from a chest, or equip an item.',
  boss: 'Face the Hollow King — or return when you are ready.',
  climb: 'Walk to the stair and climb out of the ruin.',
};

export function shouldGuide(save) {
  if (!save || !save.tutorial) return true;
  if (save.tutorial.done || save.tutorial.skipped) return false;
  return true;
}

export function start(G, { touch } = {}) {
  if (!shouldGuide(G.save)) { G.tut = null; UI.tutorial(null); return; }
  G.tut = { i: G.save.tutorial.step || 0, flags: {}, touch: !!touch, grantedBow: false };
  show(G);
}

export function skip(G) {
  G.save.tutorial.skipped = true;
  G.save.tutorial.done = true;
  G.save.tutorial.step = STEPS.length;
  G.tut = null;
  UI.tutorial(null);
  UI.msg('Tutorial skipped. The ruin is yours — the stair still climbs to Dawnmere.', 'b');
}

export function note(G, ev) {
  if (!G.tut) return;
  G.tut.flags[ev] = true;
  if (ev === 'moved' || ev === 'looked') maybe(G);
}

function stepId(G) { return STEPS[Math.min(G.tut.i, STEPS.length - 1)]; }

function ready(G) {
  const f = G.tut.flags, id = stepId(G), room = MAP.roomAt(G.W && G.W.grid, G.player.x, G.player.z);
  if (id === 'move') return !!(f.moved && f.looked);
  if (id === 'attack') return !!f.attacked;
  if (id === 'block') return !!f.blocked;
  if (id === 'dodge') return !!f.dodged;
  if (id === 'spell') return !!f.spell;
  if (id === 'bow') return !!f.bow;
  if (id === 'lock') return !!(f.lock || (G.save.ruin.chests && (G.save.ruin.chests.vault || G.save.ruin.chests.hall)));
  if (id === 'puzzle') return !!(f.puzzle || G.save.ruin.solved);
  if (id === 'loot') return !!(f.loot || f.equip || Object.keys(G.save.ruin.chests || {}).length);
  if (id === 'boss') return !!(f.boss || G.save.ruin.slain || G.save.ruin.boss);
  if (id === 'climb') return !!(f.climb);
  return false;
}

function maybe(G) {
  if (!G.tut) return;
  while (G.tut.i < STEPS.length - 1 && ready(G)) {
    G.tut.i++;
    G.save.tutorial.step = G.tut.i;
    G.tut.flags = {};
    if (STEPS[G.tut.i] === 'bow') grantBow(G);
    if (STEPS[G.tut.i] === 'climb') {
      G.save.tutorial.done = true;
      UI.banner('The way into the light', 'Climb the stair at the mouth of the ruin');
    }
  }
  show(G);
}

function grantBow(G) {
  if (!G.tut || G.tut.grantedBow) return;
  const R = G.R || null;
  // game.js will honour G.tutNeedBow once
  G.tutNeedBow = true;
  G.tut.grantedBow = true;
}

function show(G) {
  if (!G.tut) { UI.tutorial(null); return; }
  const id = stepId(G), n = G.tut.i + 1, k = keys(G.tut.touch);
  const body = `<div class="tut-k">A first lesson · ${n} / ${STEPS.length}</div><b>${k[id]}</b><div class="tut-h">${HINT[id]}</div><button type="button" class="tut-skip" id="tutSkip">Skip tutorial</button>`;
  UI.tutorial(body);
  const b = document.getElementById('tutSkip');
  if (b) b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); skip(G); };
}

export function tick(G, dt, inp) {
  if (!G.tut) return;
  const P = G.player, f = G.tut.flags;
  if (Math.hypot(inp.f || 0, inp.r || 0) > .25) f.moved = true;
  if (G.tutLookAcc == null) G.tutLookAcc = 0;
  // look is accumulated by game.js via note('looked')
  if (P.state === 'attack' || P.attacking) f.attacked = true;
  if (P.blocking || P.state === 'blockhit') f.blocked = true;
  if (P.state === 'dodge') f.dodged = true;
  if (P.state === 'cast' && P.cast && P.cast.kind === 'fire') f.spell = true;
  if (P.state === 'aim' || (P.kind === 'bow' && (P.state === 'attack' || inp.light))) f.bow = true;
  if (G.modal === 'lock') f.lock = true;
  if (G.save.ruin.solved) f.puzzle = true;
  const room = G.W && MAP.roomAt(G.W.grid, P.x, P.z);
  if (room && room.id === 'arena') f.boss = true;
  maybe(G);
}

export function onEvent(G, ev) {
  if (!G.tut && ev !== 'exit') return;
  if (G.tut) {
    if (ev === 'lockdone') G.tut.flags.lock = true;
    if (ev === 'loot') G.tut.flags.loot = true;
    if (ev === 'equip') G.tut.flags.equip = true;
    if (ev === 'puzzle') G.tut.flags.puzzle = true;
    if (ev === 'boss') G.tut.flags.boss = true;
    if (ev === 'bow') G.tut.flags.bow = true;
    maybe(G);
  }
}

export function canClimb(save) {
  if (!save) return false;
  if (save.tutorial && (save.tutorial.done || save.tutorial.skipped)) return true;
  if (save.ruin && (save.ruin.slain || save.ruin.boss)) return true;
  return false;
}
