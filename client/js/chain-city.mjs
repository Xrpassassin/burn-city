// Shared BURN City template for chain cities. The rows live on DESTINATIONS.
// Adding a city is one entry there. This module only reads that list.
import { DESTINATIONS, destination } from './starline-destinations.mjs';

export const HOME_CURRENCY = Object.freeze({ code: 'XRP', label: 'XRP', placeholder: false });

export function chainCities() {
  return DESTINATIONS.filter(d => d.city);
}

export function chainCity(id) {
  const row = destination(id);
  return row?.city ? row : null;
}

// Client hook for the chain-payment work. placeholder means no balance or
// charge is available yet. Do not call a payment API from here.
export function getCityCurrency(cityId) {
  if (cityId == null || cityId === '' || cityId === 'xrpl' || cityId === 'burn-city') return HOME_CURRENCY;
  const row = chainCity(cityId);
  const code = String(row?.city.currency || '').trim();
  if (!code) return null;
  return Object.freeze({ code, label: code, placeholder: true });
}

export function cityProfile(id) {
  const row = chainCity(id);
  if (!row) return null;
  const theme = row.city.theme;
  return Object.freeze({
    id: row.id,
    label: row.name,
    chain: row.city.chain,
    planet: row.city.planet,
    color: theme.color,
    accent: theme.accent,
    theme,
    dataSource: row.city.dataSource,
    estateIslandId: row.city.estateIslandId,
    currency: getCityCurrency(row.id),
    sharedWorlds: row.city.sharedWorlds,
  });
}

// One Ithren world and one space. Room and save keys are the existing ones.
// They never include a city id or a chain, so Sol, Sui and BURN City share them.
const WORLD_ROOMS = Object.freeze({
  ithren: Object.freeze({ room: 'ithren', save: 'bcUndercroftRPG', mode: 'ithren' }),
  space: Object.freeze({ room: 'sys:burn', save: 'burn-city.orbital-frontier.v1', mode: 'space' }),
});

export function sharedWorldIds(cityId) {
  const key = cityId === 'xrpl' ? 'burn-city' : cityId;
  const row = destination(key);
  const ids = row?.city?.sharedWorlds || row?.sharedWorlds;
  return Array.isArray(ids) ? ids : null;
}

export function sharedRoomsFor(cityId) {
  const ids = sharedWorldIds(cityId);
  if (!ids) return null;
  const rooms = [];
  for (const id of ids) {
    const dest = destination(id);
    const spec = WORLD_ROOMS[id];
    if (!dest || !spec) return null;
    rooms.push(Object.freeze({
      id,
      room: spec.room,
      save: spec.save,
      mode: spec.mode,
      entry: dest.entry,
      href: dest.href || null,
    }));
  }
  return Object.freeze(rooms);
}

const hex = n => '#' + (Number(n) >>> 0).toString(16).padStart(6, '0');

export function applyCityTheme(profile) {
  if (!profile?.theme || typeof document === 'undefined') return;
  const root = document.documentElement;
  const { color, accent } = profile.theme;
  root.dataset.chainCity = profile.id;
  root.dataset.estateIsland = profile.estateIslandId;
  root.style.setProperty('--bc-ember', hex(color));
  root.style.setProperty('--bc-ember-hot', hex(accent));
  root.style.setProperty('--bc-heat', hex(accent));
  root.style.setProperty('--bc-ember-grad', `linear-gradient(180deg,${hex(accent)} 0%,${hex(color)} 55%,${hex(color)} 100%)`);
  const brand = document.querySelector('#hud .brand');
  if (brand) {
    for (const node of brand.childNodes) {
      if (node.nodeType === 3 && node.textContent.trim()) { node.textContent = profile.label.toUpperCase(); break; }
    }
  }
  const hdr = document.querySelector('#hud .hdr');
  if (hdr && !document.getElementById('cityCurrency') && profile.currency) {
    const el = document.createElement('span');
    el.id = 'cityCurrency';
    el.dataset.placeholder = profile.currency.placeholder ? 'true' : 'false';
    el.dataset.currency = profile.currency.code;
    el.textContent = profile.currency.label;
    el.title = 'Entry currency placeholder. Chain payments are not connected yet. Market figures stay in USD.';
    el.style.cssText = 'margin-left:8px;font:700 12px/1 var(--bc-font-display,sans-serif);letter-spacing:.08em;color:var(--bc-ember,#fff)';
    hdr.append(el);
  }
  labelChainMenu(profile);
}

export function labelChainMenu(profile) {
  if (!profile?.label || typeof document === 'undefined') return;
  const sub = document.querySelector('#bcMoveGamesPanel .bc-mg-sub');
  if (sub) sub.textContent = profile.label + ' uses the same games and movement as BURN City.';
  const back = document.querySelector('#bcMoveGamesPanel [data-game=city]');
  const strong = back?.querySelector('strong');
  const small = back?.querySelector('small');
  if (strong) strong.textContent = profile.label;
  if (small) small.textContent = 'Stay in this city';
}

export function mountChainCity(profile) {
  applyCityTheme(profile);
  const api = Object.assign(Object.create(null), profile, { getCityCurrency });
  globalThis.__chainCity = api;
  globalThis.getCityCurrency = getCityCurrency;
  globalThis.sharedRoomsFor = sharedRoomsFor;
  return api;
}

export function orbitPalette(cityId) {
  return chainCity(cityId)?.city.theme.orbit || null;
}
