import { chainCity } from './chain-city.mjs';

const cityList = value => Array.isArray(value) && value.every(id => typeof id === 'string' && id.length > 0);

async function readRoutes() {
  // Keep the original first deadline. Only a transport failure gets a second GET.
  for (const ms of [12000, 4000]) {
    const signal = AbortSignal.timeout(ms);
    let response;
    try {
      response = await fetch('/api/universe/routes', { cache: 'no-store', signal });
    } catch (error) {
      if (error instanceof TypeError || error?.name === 'TimeoutError' || signal.aborted) continue;
      return null;
    }
    if (!response.ok) return null;
    try {
      const data = await response.json();
      if (data === false) return false;
      if (!cityList(data?.landingCities) ||
          (data.railCities !== undefined && !cityList(data.railCities)) ||
          (data.fullCityPreview !== undefined && !cityList(data.fullCityPreview))) return null;
      return data;
    } catch {
      if (!signal.aborted) return null;
    }
  }
  return null;
}

let pending;
export function universeRoutes() {
  return pending ||= readRoutes();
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
