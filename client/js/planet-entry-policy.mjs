import { chainCity } from './chain-city.mjs';

let pending;
export function universeRoutes() {
  return pending ||= fetch('/api/universe/routes', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
    .then(r => r.ok ? r.json() : null).catch(() => null);
}

export function enabledPlanet(id, routes) {
  return !!chainCity(id) && Array.isArray(routes?.landingCities) && routes.landingCities.includes(id);
}

export function visitSharedWorld(href, origin, base) {
  const loc = new URL(base);
  const dest = new URL(href, loc);
  if (!['https:', 'http:'].includes(loc.protocol) || dest.origin !== loc.origin) return null;
  dest.searchParams.delete('fromCity');
  if (chainCity(origin)) dest.searchParams.set('fromCity', origin);
  return dest.href;
}

export function returnToOrigin(base, crossroads) {
  const from = new URL(base);
  const home = new URL('../', from);
  if (crossroads === 'vale' || crossroads === 'ruin') home.searchParams.set('crossroads', crossroads);
  const origin = from.searchParams.get('fromCity');
  if (chainCity(origin)) home.searchParams.set('city', origin);
  if (from.searchParams.get('from') === 'starline') home.searchParams.set('from', 'starline');
  return home.href;
}
