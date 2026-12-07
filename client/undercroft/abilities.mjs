// Hotbar abilities for the Undercroft / Dawnmere RPG: martial skills with cooldowns next to Firebolt / Heal.
// Pure data + cooldown bookkeeping (node-testable) and a tiny DOM mount for the desktop action bar and the touch cluster.
// Kill switch: ?abilities=0 (no keys, no buttons, nothing changes in combat). Cooldowns are runtime-only: nothing is saved,
// so old and new saves load unchanged.
export const ABILITIES = {
  cleave: { n: 'Cleave', sn: 'Cleave', ic: '🌀', key: '5', alt: 'z', cd: 8, stMul: 1.25, dmg: 1.35, arc: 1.45, reach: .55, melee: true,
    d: 'A wide heavy sweep that strikes every foe in front of you.' },
  rally: { n: 'Second Wind', sn: 'Wind', ic: '💨', key: '6', alt: 'v', cd: 30, stPct: .5, hpPct: .12,
    d: 'Catch your breath: restore half your stamina and some health.' },
  // talents v1 (talents.mjs 'b_cry'): hidden and refused until the talent is learned
  warcry: { n: 'War Cry', sn: 'Cry', ic: '☠', key: '7', alt: 't', cd: 25, r: 5.5, stag: 1.1, buff: 8, dmgK: .15, talent: 'warcry',
    d: 'A roar that staggers every foe around you; your blows land 15% harder for 8 s.' },
};
export const ORDER = ['cleave', 'rally', 'warcry'];
// talent hooks (talents.mjs abilityMods): { cleaveCd, cleaveDmg, rallyCd, rallyHp, warcry } set by game.js every frame
let MODS = {};
export function setMods(m) { MODS = m || {}; }
export const mods = () => MODS;
export const cdOf = id => { const A = ABILITIES[id]; return A ? Math.max(1, A.cd + (MODS[id + 'Cd'] || 0)) : 0; };
export const learned = id => { const A = ABILITIES[id]; return !!A && (!A.talent || !!MODS[A.talent]); };

export function enabledFor(search = '') { try { return new URLSearchParams(search).get('abilities') !== '0'; } catch (e) { return true; } }
export const ON = enabledFor(typeof location !== 'undefined' ? location.search : '');

export function keyAbility(k) { for (const id of ORDER) { const A = ABILITIES[id]; if (k === A.key || k === A.alt) return id; } return null; }

export function createCooldowns() { const left = {}; for (const id of ORDER) left[id] = 0; return left; }
export function tick(cd, dt) { for (const id in cd) cd[id] = Math.max(0, cd[id] - dt); }
export function frac(cd, id) { const A = ABILITIES[id]; return A && cd[id] > 0 ? Math.min(1, cd[id] / cdOf(id)) : 0; }
export function start(cd, id) { cd[id] = cdOf(id); }

// Why an ability can't fire right now (null = go). ctx: { canAct, ranged, heavy, st, stCost, hp, hpMax, stMax }
export function blocked(cd, id, ctx) {
  const A = ABILITIES[id]; if (!A) return 'unknown';
  if (!learned(id)) return 'locked';
  if (cd[id] > 0) return 'cooldown';
  if (A.melee && !ctx.canAct) return 'busy';   // Second Wind is instant: usable mid-swing
  if (A.melee && (ctx.ranged || !ctx.heavy)) return 'weapon';
  if (A.melee && ctx.st < ctx.stCost * A.stMul) return 'stamina';
  if (id === 'rally' && ctx.st >= ctx.stMax * .98 && ctx.hp >= ctx.hpMax * .98) return 'full';
  return null;
}
export const REASON = { locked: 'is a talent you have not learned yet (Menu \u203a Talents, Blade)', cooldown: 'is not ready yet', weapon: 'needs a melee weapon', stamina: 'needs more stamina', full: 'is not needed: you are fresh', busy: '' };

// Second Wind amounts (capped at the pool maximums)
export function rally(P, S) { const A = ABILITIES.rally, st = Math.min(S.st - P.st, S.st * A.stPct), hp = Math.min(S.hp - P.hp, S.hp * (A.hpPct + (MODS.rallyHp || 0))); P.st += st; P.hp += hp; return { st, hp }; }

// Melee overrides used by resolveSwing for a Cleave swing
export function swingMods(ab) { const A = ab && ABILITIES[ab]; return A && A.melee ? { arc: A.arc, reach: A.reach, dmg: A.dmg + (id => MODS[id + 'Dmg'] || 0)(ab), pierce: true } : null; }
// War Cry: foes it reaches (alive, within r) and the damage multiplier while its buff lasts
export const cryTargets = (P, foes) => foes.filter(e => e.alive && Math.hypot(e.x - P.x, e.z - P.z) - (e.r || .5) <= ABILITIES.warcry.r);
export const cryMul = left => left > 0 ? 1 + ABILITIES.warcry.dmgK : 1;

// ---------------------------------------------------------------- HUD: desktop #acts icons + touch #combat buttons
export function mountHotbar(doc, onUse) {
  if (!doc || !ON) return null; const els = {};
  const acts = doc.getElementById('acts'), combat = doc.getElementById('combat');
  for (const id of ORDER) {
    const A = ABILITIES[id];
    if (acts) { const d = doc.createElement('div'); d.className = 'ic ab'; d.id = 'ab_' + id; d.title = `${A.n} (${A.key}): ${A.d}`; d.innerHTML = `${A.ic}<div class="cd"></div><small>${A.key} ${A.sn}</small>`; acts.appendChild(d); els[id] = [d]; }
    if (combat) { const b = doc.createElement('div'); b.className = 'tb ab'; b.id = 'abT_' + id; b.title = A.n; b.innerHTML = `${A.ic}<div class="cd"></div>`; b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); onUse(id); }); combat.appendChild(b); (els[id] = els[id] || []).push(b); }
  }
  if (!doc.getElementById('abCss')) { const s = doc.createElement('style'); s.id = 'abCss'; s.textContent =
    '#acts .ic.ab{border-color:#8aa3b8}#acts .ic.ab.rdy{box-shadow:inset 0 0 0 1px #000,0 0 0 1px #000,0 0 10px #ffd27a88}' +
    '#combat .tb.ab{width:38px;height:38px;font-size:16px}#abT_cleave{right:104px;bottom:6px}#abT_rally{right:104px;bottom:50px}#abT_warcry{right:104px;bottom:94px}.ab.lock{display:none!important}' +
    '.ab.flash{animation:abf .35s}@keyframes abf{0%{filter:brightness(2.2)}100%{filter:none}}'; doc.head.appendChild(s); }
  return {
    update(cd) { for (const id of ORDER) { const p = Math.round(frac(cd, id) * 100) + '%', lk = !learned(id); for (const el of els[id] || []) { if (el.classList.contains('lock') !== lk) el.classList.toggle('lock', lk); const c = el.querySelector('.cd'); if (c) c.style.setProperty('--p', p); el.classList.toggle('rdy', !(cd[id] > 0)); } } },
    flash(id) { for (const el of els[id] || []) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } },
  };
}
