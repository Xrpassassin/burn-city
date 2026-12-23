'use strict';
const { posix } = require('node:path');

function publicModes(env = process.env) {
  const production = env.FLY_APP_NAME === 'burn-city-game';
  const enabled = value => value === '1' || (!production && value !== '0');
  return Object.freeze({
    homefront: enabled(env.HOMEFRONT_PUBLIC),
    blacktide: enabled(env.BLACKTIDE_PUBLIC),
    'eternal-grind': enabled(env.ETERNAL_GRIND_PUBLIC),
  });
}

function classify(rawPath) {
  let p;
  try { p = decodeURIComponent(rawPath).toLowerCase(); } catch { return null; }
  p = posix.normalize(p).replace(/\/$/, '') || '/';
  if (/^\/api\/homefront(?:\/|$)/.test(p)) return { mode: 'homefront', api: true };
  if (/^\/api\/bt(?:\/|$)/.test(p)) return { mode: 'blacktide', api: true };
  if (p === '/arena/homefront.html') return { mode: 'homefront', api: false };
  if (/^\/blacktide(?:\/|$)/.test(p)) return { mode: 'blacktide', api: false };
  if (/^\/dungeon(?:\/|$)/.test(p)) return { mode: 'eternal-grind', api: false };
  return null;
}

function handlePublicModeGate({req,res,url,json,headers,modes}) {
  if (url.pathname === '/api/experience-availability' && req.method === 'GET') {
    json(res, 200, modes);
    return true;
  }
  const target = classify(url.pathname);
  if (!target || modes[target.mode]) return false;
  if (target.api) {
    json(res, 503, { error: 'mode_paused', mode: target.mode });
    return true;
  }
  const name = {homefront:'Homefront',blacktide:'Blacktide','eternal-grind':'Eternal Grind'}[target.mode];
  res.writeHead(503, {...headers, 'content-type':'text/html; charset=utf-8', 'cache-control':'no-store'});
  res.end(req.method === 'HEAD' ? undefined :
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + name + ' is paused · BURN City</title><main><h1>' + name +
    ' is paused</h1><p>This mode is closed for now. Your existing progress has not been reset.</p>' +
    '<p><a href="/">Return to BURN City</a></p></main></html>');
  return true;
}

module.exports = { publicModes, handlePublicModeGate };
