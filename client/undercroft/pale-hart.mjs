// Pale Hart interior rules: room rent, sleep-until-morning, and the walkable inn cell.
// Pure data + functions (no DOM, no three.js) so Node can test them.
// Gold and the rented-night flag live on the local RPG save only. No server economy.
import { gossip } from './ashwick-life.mjs';

export const RENT_GOLD = 10;
export const DOOR_OUT = 3.35; // metres in front of the exterior door (house local +Z)
export const REST_MIN = 1;
export const REST_MAX = 12;
export const REST_SEC = 1; // one in-game hour of rest ≈ one real second
export const WELL_HOURS = 6;
export const WELL_XP = 0.1;
export const WELL_ST = 0.1;
export const BUFF_MS = 15 * 60 * 1000; // real-time, the world clock does not move

// Interior is larger than the exterior shell (an Oblivion cell). Origin is the inn POI.
// x east, z south, y up. hx/hz are half-extents of the walkable floor.
export const ROOM = { hx: 7.2, hz: 5.7, h: 3.4 };

export const SPOTS = {
  exit: { x: 0, z: 4.95, r: 1.35 },
  spawn: { x: 0.15, z: 3.15, yaw: Math.PI },
  keeper: { id: 'odran', x: -1.9, z: -3.65, yaw: 0.2, r: 1.85 },
  bard: { id: 'senn', x: 1.7, z: -3.05, yaw: -2.55, r: 1.55 },
  millie: { id: 'millie', x: -3.55, z: 0.15, yaw: 1.15, r: 1.65 },
  harl: { id: 'harl', x: 3.45, z: 0.55, yaw: -1.35, r: 1.65 },
  bed: { x: 4.25, z: -3.15, r: 1.4 },
  hearth: { x: 0, z: -4.85 },
};

// Solid furniture in local metres. The player (radius r) cannot enter these.
export const BLOCKS = [
  { id: 'bar', minX: -3.2, maxX: -0.75, minZ: -4.25, maxZ: -2.75 },
  { id: 'hearth', minX: -1.2, maxX: 1.2, minZ: -5.55, maxZ: -4.25 },
  { id: 'tableL', minX: -4.7, maxX: -2.4, minZ: -0.85, maxZ: 1.2 },
  { id: 'tableR', minX: 2.15, maxX: 4.55, minZ: -0.45, maxZ: 1.55 },
  { id: 'bed', minX: 4.75, maxX: 6.75, minZ: -4.45, maxZ: -2.35 },
];

export const PATRONS = ['millie', 'harl'];

export function rentOf(save) {
  const w = (save && save.world) || {};
  return { rented: !!w.hartRent, freeUsed: !!w.hartFree };
}

function letterGrantsNight(save, st) {
  const l = save && save.ashwick && save.ashwick.letter;
  return !!(l && l.s === 'done' && l.c === 'sealed' && !st.freeUsed);
}

// What Odran will say about a room, without spending anything.
export function offerRent(save) {
  const st = rentOf(save);
  const gold = (save && save.hero && save.hero.gold) || 0;
  if (st.rented) return { ok: false, reason: 'already', cost: 0, gold, line: 'The alcove is already yours. The bed is made, and the latch holds. Sleep when you like.' };
  if (letterGrantsNight(save, st)) return { ok: true, reason: 'free', cost: 0, gold, line: 'You left that letter sealed. Tonight at the Pale Hart is on the house, as I said. The alcove bed is yours.' };
  if (gold < RENT_GOLD) return { ok: false, reason: 'poor', cost: RENT_GOLD, gold, line: `A bed until morning is ${RENT_GOLD} gold. You have ${gold}. The fire is free; the room is not.` };
  return { ok: true, reason: 'pay', cost: RENT_GOLD, gold, line: `Ten gold sees you to morning. Clean straw in the alcove, a latch on the curtain, and the hearth keeps. No one will turn you out before first light.` };
}

export function rentLabel(save) {
  const o = offerRent(save);
  if (o.reason === 'already') return 'About my room';
  if (o.reason === 'free') return 'Rent a room (on the house)';
  return `Rent a room (${RENT_GOLD} gold)`;
}

export function rentChoices(save) {
  const o = offerRent(save);
  if (o.reason === 'already') return { line: o.line, choices: [{ id: 'close', label: 'I will sleep soon.' }] };
  if (o.reason === 'poor') return { line: o.line, choices: [{ id: 'pay', label: `Pay ${RENT_GOLD} gold`, dis: true, why: `You have ${o.gold} gold.` }, { id: 'close', label: 'Another time.' }] };
  if (o.reason === 'free') return { line: o.line, choices: [{ id: 'pay', label: 'Take the key.' }, { id: 'close', label: 'Not tonight.' }] };
  return { line: o.line, choices: [{ id: 'pay', label: `Pay ${RENT_GOLD} gold.` }, { id: 'close', label: 'Not tonight.' }] };
}

// Spend gold (or the owed free night) and mark the room rented. Refuses a short purse.
export function applyRent(save) {
  const o = offerRent(save);
  const st = rentOf(save);
  if (!o.ok) return { ...o, state: st };
  if (!save.world || typeof save.world !== 'object') save.world = {};
  if (o.cost > 0 && save.hero) save.hero.gold = Math.max(0, (save.hero.gold || 0) - o.cost);
  if (o.reason === 'free') save.world.hartFree = true;
  save.world.hartRent = true;
  const line = o.reason === 'free'
    ? 'The key is on the nail. Sleep well, and speak nothing of the letter.'
    : `Counted. ${o.cost} gold. The alcove is yours until morning.`;
  return { ok: true, reason: o.reason, cost: o.cost, gold: (save.hero && save.hero.gold) || 0, line, state: rentOf(save) };
}

const clampH = h => Math.max(REST_MIN, Math.min(REST_MAX, h));

// Rest does not touch the world clock. `slept` is the hours actually spent (an early wake
// passes a smaller number than `chosen`). 12 h restores missing H/M/S fully; 6 h or more
// grants a local Well Rested buff.
export function applyRest(save, opts = {}) {
  const st = rentOf(save);
  const hour = (save && save.world && save.world.hour) || 0;
  if (!st.rented) return { ok: false, reason: 'norent', hour, slept: 0, frac: 0, well: false, buff: null, state: st };
  const chosen = clampH(Number.isFinite(+opts.chosen) ? +opts.chosen : REST_MIN);
  const slept = Math.max(0, Math.min(chosen, Number.isFinite(+opts.slept) ? +opts.slept : chosen));
  const frac = slept / REST_MAX;
  const heal = (cur, max) => {
    const c = +cur || 0, m = Math.max(c, +max || 0);
    return Math.min(m, c + Math.max(0, m - c) * frac);
  };
  if (!save.world || typeof save.world !== 'object') save.world = {};
  save.world.hartRent = false;
  let buff = null;
  if (slept >= WELL_HOURS) {
    const now = Number.isFinite(+opts.now) ? +opts.now : 0;
    save.world.hartRestedUntil = now + (Number.isFinite(+opts.buffMs) ? +opts.buffMs : BUFF_MS);
    buff = { xp: WELL_XP, st: WELL_ST, until: save.world.hartRestedUntil };
  }
  return {
    ok: true, hour, chosen, slept, frac, well: slept >= WELL_HOURS, buff, state: rentOf(save),
    hp: heal(opts.hp, opts.hpM), mp: heal(opts.mp, opts.mpM), st: heal(opts.st, opts.stM),
    line: slept >= WELL_HOURS ? 'You wake well rested. The road will feel lighter for a while.' : 'You wake. The fire is still burning.',
  };
}

// Active Well Rested buff, or null. Does not move the clock.
export function restedBuff(save, now) {
  const until = save && save.world && +save.world.hartRestedUntil;
  if (!until || !(now < until)) return null;
  return { xp: WELL_XP, st: WELL_ST, until };
}

// One existing gossip line for a patron, so the tap says something the village would say.
export function patronLine(save, id, day = 0) {
  const lines = gossip(save, { day, id: id || 'millie' });
  return lines.length ? lines[0] : '';
}

// Exterior door, just south of the facade in the house's yaw (three.js Y, local +Z faces out).
export function exteriorDoor(inn, yaw = 0.15) {
  const y = Number.isFinite(+yaw) ? +yaw : 0;
  return { x: inn.x + Math.sin(y) * DOOR_OUT, z: inn.z + Math.cos(y) * DOOR_OUT, yaw: y };
}

function overlaps(b, x, z, r) {
  return x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r;
}

// Keep the player inside the cell and out of the furniture. x/z are world metres.
export function collideRoom(x, z, r = 0.4, ox = x, oz = z, origin = { x: 0, z: 0 }) {
  let lx = x - origin.x, lz = z - origin.z;
  const plx = ox - origin.x, plz = oz - origin.z;
  const limX = ROOM.hx - r, limZ = ROOM.hz - r;
  const clamp = (v, a) => v < -a ? -a : v > a ? a : v;
  if (Math.abs(lx) > limX) lx = Math.abs(plx) <= limX ? plx : clamp(lx, limX);
  if (Math.abs(lz) > limZ) lz = Math.abs(plz) <= limZ ? plz : clamp(lz, limZ);
  for (const b of BLOCKS) {
    if (!overlaps(b, lx, lz, r)) continue;
    const wasX = overlaps(b, plx, lz, r), wasZ = overlaps(b, lx, plz, r);
    if (!overlaps(b, plx, plz, r)) {
      if (wasX && !wasZ) lz = plz;
      else if (wasZ && !wasX) lx = plx;
      else { lx = plx; lz = plz; }
    } else { lx = plx; lz = plz; }
  }
  return [origin.x + lx, origin.z + lz];
}
