import { verifiedSupplyFraction } from './verified-supply-visual.mjs';
import { verifiedEcosystemSupplyFraction } from './verified-ecosystem-supply-visual.mjs';

// Read-only game presentation. These are authored visual beats, not projectile or combat simulation.
export const CINDER_SECTOR = 'burn-drift';
export const CINDER_CYCLE = 46000;
export const CINDER_BEATS = Object.freeze([1600, 4200, 7100]);
export const CINDER_VISUAL_MS = 1900;
// Preview snapshot supplied by the owner: token burn progress, not LP lock progress.
export const CINDER_PREVIEW_RATE = 966364;
export const CINDER_SHARED_POLL_MS = 1000;
export const CINDER_ASSIST_LEAD_MS = 2600;
export const CINDER_ACTIVE_MS = CINDER_BEATS.at(-1) + CINDER_VISUAL_MS;
const MILLION = 1000000;
const validRate = n => Number.isInteger(n) && n >= 0 && n <= MILLION;
const IDENTITIES = Object.freeze({
  BURN: 'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000',
  IMM: 'rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP-IMM',
  XRPyro: 'rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va-58525079726F0000000000000000000000000',
});
export const CINDER_DISTRICTS = Object.freeze(Object.keys(IDENTITIES));
export function cinderLanes(records, now) {
  const out = [];
  for (const name of CINDER_DISTRICTS) {
    const r = records?.[name];
    if (r?.issuer_keys_disabled !== true || r.issuer + '-' + r.currency !== IDENTITIES[name]) continue;
    const supply = r.supply_reconciliation;
    const fraction = name === 'BURN' ? verifiedSupplyFraction(supply, IDENTITIES[name], now)
      : verifiedEcosystemSupplyFraction(supply, name, now);
    if (fraction === null) continue;
    out.push({ name, rate: Math.round(fraction * MILLION), ledger: supply.ledger_index });
  }
  return out;
}

function roll(battleTime, round, index) {
  let h = (battleTime ^ Math.floor(battleTime / 4294967296) ^ Math.imul(round + 1, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return Math.floor(((h ^ (h >>> 16)) >>> 0) * MILLION / 4294967296);
}

export function cinderScene(battle, time, idleMs) {
  if (!battle || battle.s !== CINDER_SECTOR || !Number.isSafeInteger(time) ||
      !Number.isSafeInteger(battle.at) || !Number.isSafeInteger(battle.last) ||
      battle.at <= 0 || battle.at > time || battle.last < battle.at || battle.last > time ||
      !['escort', 'board', 'core', 'escape'].includes(battle.ph)) return null;
  const until = battle.ph === 'escape' ? battle.boomAt : battle.last + idleMs;
  if (!Number.isSafeInteger(until) || until <= time) return null;
  return { id: CINDER_SECTOR + ':' + battle.at, at: battle.at, until };
}

export function cinderSample(scene, time) {
  if (!scene || !Number.isFinite(time) || time < scene.at || time >= scene.until) return null;
  const elapsed = time - scene.at, round = Math.floor(elapsed / CINDER_CYCLE), phase = elapsed % CINDER_CYCLE;
  const index = CINDER_BEATS.findIndex(start => phase >= start && phase < start + CINDER_VISUAL_MS);
  if (index < 0) return null;
  const lanes = scene.lanes;
  const lane = Array.isArray(lanes) && lanes.length ? lanes[(round + index) % lanes.length] : null;
  if (!lane || !CINDER_DISTRICTS.includes(lane.name) || !validRate(lane.rate)) return null;
  const guided = scene.sharedAssist === true && scene.assistBeat === index && scene.assistRound === round && (round + index) % 3 !== 1;
  return { round, index, ...(guided && { guided }), district: lane.name, rate: lane.rate, cleared: roll(scene.at, round, index) < lane.rate, kind: (round + index) % 3 === 1 ? 'barrage' : 'debris', t: (phase - CINDER_BEATS[index]) / CINDER_VISUAL_MS };
}

// One shared, pre-announced debris beat per round. Never affects barrage or player state.
export function cinderSharedTarget(scene, time) {
  if (!scene?.sharedAssist || scene.assistBeat != null || !Number.isSafeInteger(scene.at) ||
      !Number.isFinite(time) || time < scene.at || time >= scene.until) return -1;
  const round = Math.floor((time - scene.at) / CINDER_CYCLE);
  const base = scene.at + round * CINDER_CYCLE;
  return CINDER_BEATS.findIndex((beat, index) => {
    const start = base + beat;
    return time + CINDER_ASSIST_LEAD_MS <= start && start + CINDER_VISUAL_MS <= scene.until &&
      (round + index) % 3 !== 1 && cinderSample(scene, start) !== null;
  });
}
