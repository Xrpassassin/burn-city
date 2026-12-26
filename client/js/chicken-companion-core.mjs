// Chicken Run companion follower: pure follow / flock-slot / gating math (no three.js), shared by the runtime
// (chicken-companion.mjs) and the unit tests. Reuses the Raccoon Companion follow step so both companions
// walk, catch up, idle and snap the same way; the chicken slots sit on the player's LEFT so a player with
// both companions on never has them overlap (the raccoon follows behind-right).

import { FOLLOW, followSlot, playerForward, playerRight } from './raccoon-companion-core.mjs';
export { createFollowState, stepFollow, localCompanionHidden, remoteCompanionHidden } from './raccoon-companion-core.mjs';

export const MAX_FOLLOWERS = 4;
export const FINISH_COLORS = Object.freeze([0xe9c68d, 0x293048, 0xad743f, 0xa9362d]);   // natural, midnight, copper, ember
export const CHICKEN_KEY = 'bc-chicken-companion';

// Slot offsets per flock index: behind-left, then a loose V further back and out to the left.
const SLOTS = Object.freeze([
  { back: 1.2, side: -0.85 },
  { back: 1.95, side: -1.5 },
  { back: 2.05, side: -0.3 },
  { back: 2.8, side: -1.05 },
]);

export function chickenFollowConfig(index = 0) {
  const s = SLOTS[Math.max(0, Math.min(SLOTS.length - 1, index | 0))];
  return { ...FOLLOW, back: s.back, side: s.side };
}

export function chickenSlot(px, pz, yaw, index = 0) {
  return followSlot(px, pz, yaw, chickenFollowConfig(index));
}

// Keep the slot math honest: side < 0 means the player's left.
export function slotIsLeft(px, pz, yaw, slot) {
  const r = playerRight(yaw);
  return (slot.x - px) * r.x + (slot.z - pz) * r.z < 0;
}
export { playerForward };

// Local preference: { account, on } in localStorage, only honoured for the account that saved it.
export function readPreference(storage, account) {
  if (!account) return false;
  try { const v = JSON.parse((storage ?? globalThis.localStorage)?.getItem(CHICKEN_KEY)); return !!(v && v.account === account && v.on === true); }
  catch { return false; }
}
export function writePreference(storage, account, on) {
  try {
    const st = storage ?? globalThis.localStorage;
    if (!account || !on) st?.removeItem(CHICKEN_KEY);
    else st?.setItem(CHICKEN_KEY, JSON.stringify({ account, on: true }));
  } catch {}
}

// Gate: shows only when the connected, signed-in wallet owns a Chicken Run chicken (server-verified) and opted in.
export function chickenAllowed({ account, token, owner, on }) {
  return !!(account && token && owner && on);
}

export function cleanFinishes(value) {
  return Array.isArray(value) ? value.slice(0, MAX_FOLLOWERS).filter(n => Number.isInteger(n) && n >= 0 && n < FINISH_COLORS.length) : [];
}

// Server snapshot map cc: { <peer id>: [finish, ...] }. Missing / malformed -> none.
export function peerChickenFlock(cc, id) {
  if (!cc || typeof cc !== 'object' || Array.isArray(cc)) return [];
  return cleanFinishes(cc[id]);
}
