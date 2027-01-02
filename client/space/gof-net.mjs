// Thin client for /api/space/gof (server/space-gof.mjs owns every credit, cargo unit, mission, faction and saga choice).
// One shared view, change listeners, a guest id shared with NPC chat (bc_npc_guest) and the Xaman token when signed in.
const listeners = new Set();
let view = null, inflight = null, lastErr = null;
export function guestId() {
  try {
    let g = localStorage.getItem('bc_npc_guest');
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(g || '')) { const a = new Uint8Array(12); crypto.getRandomValues(a); g = 'g' + [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 20); localStorage.setItem('bc_npc_guest', g); }
    return g;
  } catch { return ''; }
}
const token = () => { try { return localStorage.getItem('bcToken') || ''; } catch { return ''; } };
function headers() { const h = { 'content-type': 'application/json', 'x-bc-guest': guestId() }; const t = token(); if (t) h.authorization = 'Bearer ' + t; return h; }
function publish(v) { if (!v) return; view = v; for (const f of listeners) try { f(view); } catch (e) { console.warn('gof listener', e); } }
export const gofView = () => view;
export const onGof = f => { listeners.add(f); return () => listeners.delete(f); };
export const lastError = () => lastErr;
export async function refresh() {
  if (inflight) return inflight;
  inflight = fetch('/api/space/gof', { headers: headers(), cache: 'no-store', credentials: 'omit' }).then(r => r.json()).then(j => { if (j?.view) publish(j.view); lastErr = j?.ok ? null : j?.error; return view; })
    .catch(e => { lastErr = 'offline'; return view; }).finally(() => { inflight = null; });
  return inflight;
}
// op({ op:'trade', ... }) → server result ({ ok, reason, node, ... }); the view updates either way
export async function op(body) {
  try {
    const r = await fetch('/api/space/gof', { method: 'POST', headers: headers(), body: JSON.stringify(body), cache: 'no-store', credentials: 'omit' });
    const j = await r.json().catch(() => ({ ok: false, error: 'bad_reply' }));
    if (j.view) publish(j.view);
    lastErr = j.ok ? null : (j.reason || j.error || 'error');
    return j;
  } catch { lastErr = 'offline'; return { ok: false, reason: 'offline' }; }
}
// Transient, opt-in arcade scene action; never changes the economy view or last trade error.
export async function cinderAssist(body) {
  const r = await fetch('/api/space/gof', { method: 'POST', headers: headers(), body: JSON.stringify(body),
    cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) });
  return r.json();
}
export const REASONS = Object.freeze({ credits: 'Not enough credits', hold_full: 'Cargo hold is full', not_docked: 'Dock first', not_sold_here: 'Not sold here', not_enough: 'You don\'t have that many',
  cooldown: 'Too soon, try again in a moment', daily_cap: 'Daily limit reached (resets at midnight Arizona time)', rep_low: 'Your reputation is too low', members_only: 'Faction members only',
  too_many: 'You already have 3 missions', not_ready: 'Not finished yet', wrong_system: 'That station is in another system', hostile: 'They refuse to let you dock', no_gate: 'No gate to that system',
  locked: 'Locked', not_at_home: 'Join at the faction\'s home station', maxed: 'Already maxed', no_shipyard: 'No shipyard here', locked_hull: 'Own the previous hull on its line first', offline: 'Station link offline', closed: 'Trade network closed', slow_down: 'Slow down a moment',
  bad_transfer: 'Choose upgrades from the ship you are flying for a new hull', loadout_changed: 'The loadout or quote changed. Review it before continuing',
  incompatible_mounts: 'The new hull has fewer hardpoints. Clear any weapons beyond its hardpoint count, or leave the weapon upgrades on this ship',
  weapon_already_fitted: 'That weapon already occupies a hardpoint', last_weapon: 'Keep at least one weapon fitted',
  too_far: 'Get closer to the convoy', already_raided: 'That convoy was already hit on this run', too_soon: 'Still fighting: down the escorts first', no_raid: 'No raid in progress', bad_mode: 'Not possible right now',
  switch_cooldown: 'One faction switch a day: you can join another faction later', not_member: 'Only their faction flies with them', bad_leader: 'No such squad leader', bad_pos: 'Lost your position, try again',
  bad_sector: 'No ground battle in that sector', no_enemy: 'Nobody contests this sector right now', no_battle: 'That battle already ended', battle_short: 'Battle too short to count', expired: 'Battle report expired' });
// Faction War public map + my rank (server/space-gof.mjs /api/space/gof/war)
export async function warFetch() {
  try { const r = await fetch('/api/space/gof/war', { headers: headers(), cache: 'no-store', credentials: 'omit' }); const j = await r.json(); return j?.ok ? j.war : null; } catch { return null; }
}
export const why = r => REASONS[r] || String(r || 'Not possible right now').replace(/_/g, ' ');
