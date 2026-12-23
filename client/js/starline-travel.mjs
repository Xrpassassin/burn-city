import { visitSharedWorld } from './planet-entry-policy.mjs';
// Browser side of Starline departures. Wallet City is off for now (?starlinewallet=1
// re-enables it, see starline-destinations.mjs); when on, placement is
// window.__city.jumpWalletDistrict (PR #856). This file reapplies the carried
// movement mode after that jump and does not edit wallet-city files.
import { destination, STARLINE_WALLET } from './starline-destinations.mjs';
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

function carriedMode(carry) {
  return carry?.mode === 'fly' || carry?.mode === 'orbit' || carry?.mode === 'explore' ? carry.mode : 'explore';
}

function reapplyCarry(carry, focus, at) {
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return;
  focus?.({ x: at.x, y: at.y, z: at.z, carry }, 'arrive');
}

function arriveWallet(plan, carry, focus, notify) {
  const spawn = plan.spawn || { x: 0, y: 0, z: 0 };
  const mode = carriedMode(carry);
  if (window.__city?.getMode?.() !== mode) window.__setBurnMode?.(mode);
  const jumped = window.__city?.jumpWalletDistrict?.({
    x: spawn.x, z: spawn.z, inner: spawn.inner ?? 0, outer: spawn.outer ?? 18,
  }) === true;
  const city = window.__city;
  const here = mode === 'fly' ? city?.C?.position : mode === 'orbit' ? city?.orbit?.target : city?.P?.pos;
  reapplyCarry(carry, focus, here || spawn);
  const btn = document.getElementById('walletCityBtn');
  if (btn) {
    btn.click();
    const again = () => {
      const now = window.__city?.getMode?.() === 'fly' ? window.__city?.C?.position
        : window.__city?.getMode?.() === 'orbit' ? window.__city?.orbit?.target : window.__city?.P?.pos;
      reapplyCarry(carry, focus, now || here || spawn);
    };
    setTimeout(again, 700);
    setTimeout(again, 1800);
  } else if (!jumped) notify?.('Sign in with Xaman to open Wallet City.');
  return { ok: jumped, placed: true, reason: jumped ? undefined : 'jump' };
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
  if (plan.kind === 'place') {
    focus?.({ x: plan.spawn.x, z: plan.spawn.z, y: plan.spawn.y, carry }, 'arrive');
    return { ok: true, placed: true };
  }
  if (plan.kind === 'wallet') return STARLINE_WALLET ? arriveWallet(plan, carry, focus, notify) : { ok: false, reason: 'wallet-off' };
  return { ok: false, reason: 'no-entry' };
}
