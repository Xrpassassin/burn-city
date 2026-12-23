'use strict';
const { universeRelease } = require('./universe-release');
const { chainCities } = require('../client/js/chain-city.mjs');
const configured = new Set(chainCities().map(city => city.id));

function roomKey(url, routes = universeRelease().routes) {
  let id = '';
  try {
    const query = new URL(String(url || ''), 'http://x').searchParams;
    if (query.getAll('city').length === 1) id = query.get('city');
  } catch { /* default home room */ }
  return configured.has(id) && routes?.landingCities?.includes(id) ? id : 'xrpl';
}
module.exports = { roomKey };
