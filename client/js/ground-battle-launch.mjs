// Space → ground entry point (Dec 10, 2026). The space side (capital battles, the war map, anything that ends in "drop to the
// surface") calls ONE function and never builds a Conquest URL itself:
//
//   const handled = await window.__groundBattleLaunch?.({ sector, faction, foe, from, flight });
//   if (!handled) { /* fall back to your own route */ }
//
//   sector  war sector id (war-core SECTOR, e.g. 'burn-drift'); home sectors are refused
//   faction the pilot's faction ('league' | 'corsairs' | 'covenant'); empty/unknown = a practice battle (renown only)
//   foe     who they fight ('vorr', 'lattice', or another faction); default = the server's pick (war) / the Vorr (practice)
//   from    where they come from, for the landing scene ('capital' = after a flagship fell, 'war' = the war map, …)
//   flight  optional current flight pose {x,y,z,…}: stored so "Return to orbit" puts them back where they left
//
// Resolves true when the page is navigating to the battle, false when it could not (Conquest off with ?conquest=0, bad or home
// sector, server refused: daily cap, not a member, no enemy) so the caller can fall back. A war battle asks the server for a
// token first (war-battle-start; the territory result goes through it); practice battles need no token. Installed by
// city-space.mjs when the space layer loads. Pure helper `groundBattleUrl` is exported for tests.
import { SECTOR, POWERS } from '../space/war-core.mjs';

const OFF = (() => { try { return new URLSearchParams(location.search).get('conquest') === '0'; } catch { return false; } })();
// Battlefront assaults (client/conquest/battlefront-*.mjs): launches open the linked Galactic Assault (?bf=1). ?battlefront=0 on the
// City URL (or the server's BATTLEFRONT=0, read from the war view when the caller passes it as opts.battlefront === false) = the Incursion.
const BF_OFF = (() => { try { return new URLSearchParams(location.search).get('battlefront') === '0'; } catch { return false; } })();
const FROM = /^[a-z][a-z0-9-]{0,15}$/;

// the Conquest URL for a launch (no network); base = the page URL it resolves against
export function groundBattleUrl(base, { sector, me, foe, token = null, defend = false, bonus = 0, from = '', orbit = '', bf = false } = {}) {
  const u = new URL('./conquest/', base);
  u.searchParams.set('sector', sector); u.searchParams.set('me', me); u.searchParams.set('foe', foe);
  if (token) { u.searchParams.set('token', token); if (defend) u.searchParams.set('defend', '1'); if (bonus) u.searchParams.set('bonus', String(bonus | 0)); }
  if (from && FROM.test(from)) u.searchParams.set('from', from);
  if (orbit) u.searchParams.set('orbit', orbit);
  // Battlefront: a flagship already destroyed in space (from=capital) arrives with its reactor down (link r): the ship
  // invasion is skipped and the ground defenders' reinforcements are cut from the start
  if (bf) { u.searchParams.set('bf', '1'); if (from === 'capital') u.searchParams.set('link', 'r'); }
  return u.href;
}
// which battle a launch asks for (pure): null = refuse
export function launchPlan({ sector, faction, foe, from } = {}) {
  const sec = SECTOR[sector]; if (!sec || sec.home) return null;
  const member = !!POWERS[faction]?.joinable;
  const enemy = POWERS[foe] && foe !== faction ? foe : null;
  return { sector, war: member, me: member ? faction : 'league', foe: enemy || (member ? null : 'vorr'), from: FROM.test(from || '') ? from : '' };
}

export function installGroundBattleLaunch({ go = href => location.assign(href) } = {}) {
  if (typeof window === 'undefined') return null;
  let busy = false;
  async function launch(opts = {}) {
    if (OFF || busy) return false;
    const plan = launchPlan(opts); if (!plan) return false;
    busy = true;
    try {
      const net = await import('../space/gof-net.mjs');
      let q = { sector: plan.sector, me: plan.me, foe: plan.foe || 'vorr', from: plan.from };
      if (plan.war) {
        const f = opts.flight, r = await net.op({ op: 'war-battle-start', sector: plan.sector, ...(f && Number.isFinite(f.x) ? { x: f.x, y: f.y, z: f.z } : {}) });
        if (!r?.ok || !r.battle?.token) { busy = false; return false; }
        const b = r.battle; q = { sector: b.sector, me: b.me, foe: b.foe, token: b.token, defend: !!b.defend, bonus: b.bonus | 0, from: plan.from };
      }
      let orbit = '';
      if (opts.flight) { try { const o = await import('../space/orbit-return.mjs'); orbit = o.beginOrbitDescent(o.orbitStorage(), plan.sector, opts.flight) || ''; } catch { /* no return point */ } }
      go(groundBattleUrl(location.href, { ...q, orbit, bf: !BF_OFF && opts.battlefront !== false && !q.defend }));
      return true;
    } catch { busy = false; return false; }
  }
  window.__groundBattleLaunch = launch;
  return launch;
}
