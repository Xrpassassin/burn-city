import { visitSharedWorld } from './planet-entry-policy.mjs';
// Browser side of Starline departures. Wallet City is opened through its existing
// button only. PR #856 is still open, so this file reapplies locomotion after that
// opener instead of editing wallet-city files.
import { destination } from './starline-destinations.mjs';
import { CARRY_KEY, applyArrival, packCarry, planOf } from './starline-travel-core.mjs';

export function saveCarry(carry, returnSpawn) {
  const packed = packCarry(carry, returnSpawn);
  if (!packed) return null;
  try { sessionStorage.setItem(CARRY_KEY, JSON.stringify(packed)); } catch { /* private mode */ }
  return packed;
}

export function takeCarry(maxAge = 30 * 60 * 1000) {
  try {
    const raw = sessionStorage.getItem(CARRY_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(CARRY_KEY);
    const carry = JSON.parse(raw);
    if (!carry || !Number.isFinite(carry.t) || Date.now() - carry.t > maxAge) return null;
    return carry;
  } catch { return null; }
}

export function bootCarry(search, city) {
  const query = new URLSearchParams(search || '');
  if (query.get('from') !== 'starline') return false;
  const carry = takeCarry();
  if (!carry) return false;
  const home = destination('burn-city');
  const at = carry.returnSpawn || home?.spawn;
  if (!at) return false;
  return applyArrival(carry, at, city);
}

export async function departWorld(place, carry, { launch, focus, notify, returnSpawn, originCity } = {}) {
  const plan = planOf(place);
  if (!plan.ok) return plan;
  if (plan.kind === 'navigate') {
    saveCarry(carry, returnSpawn);
    location.assign(visitSharedWorld(plan.href, originCity, location.href) || plan.href);
    return { ok: true, left: true };
  }
  if (plan.kind === 'launch') {
    const packed = saveCarry(carry, returnSpawn);
    if (plan.destination === 'free-flight') window.__starlineCarry = packed;
    const ok = !!launch?.(plan.destination);
    if (!ok && plan.href) {
      location.assign(plan.href);
      return { ok: true, left: true };
    }
    if (!ok) window.__starlineCarry = null;
    return ok ? { ok: true, held: true } : { ok: false, reason: 'launch' };
  }
  if (plan.kind === 'place' || plan.kind === 'wallet') {
    focus?.({ x: plan.spawn.x, z: plan.spawn.z, y: plan.spawn.y, carry }, 'arrive');
    if (plan.kind === 'wallet') {
      const btn = document.getElementById('walletCityBtn');
      if (!btn) {
        notify?.('Sign in with Xaman to open Wallet City. You are at the Starline bay.');
        return { ok: false, reason: 'sign-in', placed: true };
      }
      btn.click();
      const again = () => focus?.({ x: plan.spawn.x, z: plan.spawn.z, y: plan.spawn.y, carry }, 'arrive');
      setTimeout(again, 700);
      setTimeout(again, 1800);
    }
    return { ok: true, placed: true };
  }
  return { ok: false, reason: 'no-entry' };
}
